import type { InferenceRule } from './inference.js';
import { graphIndex, type GraphIndex, type ReviewGraph } from './review-graph.js';
import { triangleKey, type Premise, type RatingTriangle } from './triangle.js';

/**
 * Derivations (reviews.md §4): how a triangle follows from premises through
 * the four inference rules, with each derivation's strength and distance.
 *
 * A derivation is a tree whose leaves are premises and whose other nodes are
 * inferences. It must be acyclic (§4.3): no inference may depend, directly or
 * indirectly, on the triangle it derives. Here that means no triangle occurs
 * twice on any path from the derived triangle down to a premise. The same
 * premise or derived triangle may still support several branches, and each
 * branch then contributes its own strength (§4.3, §5.6).
 */

/** A derivation: a premise on its own, or an inference from two derivations. */
export type Derivation = PremiseDerivation | InferenceDerivation;

/** A premise as a derivation of its own triangle: distance 0 (§4.5, §5.2). */
export interface PremiseDerivation {
  kind: 'premise';
  triangle: RatingTriangle;
  premise: Premise;
  /** The premise's strength. */
  strength: number;
  distance: 0;
}

/** An inference node (§4.3): one application of one rule to two derivations. */
export interface InferenceDerivation {
  kind: 'inference';
  rule: InferenceRule;
  triangle: RatingTriangle;
  /** The derivations of the rule's two inputs, in the order the rule names them. */
  inputs: readonly [Derivation, Derivation];
  /** The product of the inputs' strengths (§3.3, §4.5). */
  strength: number;
  /** One more than the greater of the inputs' distances (§4.5). */
  distance: number;
}

/** A product of strengths, without the negative zero that `-0.5 * 0` gives. */
function product(a: number, b: number): number {
  const result = a * b;
  return result === 0 ? 0 : result;
}

function checkMaxDistance(name: string, maxDistance: number): void {
  if (!(Number.isInteger(maxDistance) || maxDistance === Infinity) || maxDistance < 0) {
    throw new RangeError(
      `${name}: maxDistance must be a non-negative integer or Infinity, not ${String(maxDistance)}`,
    );
  }
}

/** Limits on which derivations to consider. */
export interface DerivationLimits {
  /** Consider only derivations of at most this distance. Default: no limit. */
  maxDistance?: number;
}

function* enumerate(
  index: GraphIndex,
  id: number,
  ancestors: ReadonlySet<number>,
  depthLeft: number,
): Generator<Derivation, void, undefined> {
  // Safe: `id` numbers a triangle of the index.
  const triangle = index.triangles[id]!;
  const premise = index.premises[id];
  if (premise) {
    yield { kind: 'premise', triangle, premise, strength: premise.strength, distance: 0 };
  }
  if (depthLeft === 0) return;
  const below = new Set(ancestors).add(id);
  for (const { rule, inputs } of index.inferences[id] ?? []) {
    const [a, b] = inputs;
    if (below.has(a) || below.has(b)) continue;
    for (const first of enumerate(index, a, below, depthLeft - 1)) {
      for (const second of enumerate(index, b, below, depthLeft - 1)) {
        yield {
          kind: 'inference',
          rule,
          triangle,
          inputs: [first, second],
          strength: product(first.strength, second.strength),
          distance: 1 + Math.max(first.distance, second.distance),
        };
      }
    }
  }
}

/**
 * Every distinct valid derivation of a triangle (§4.3, §4.4), one at a time,
 * each with its explicit provenance, strength, and distance. A premise is
 * yielded first as its own derivation, then each inference in turn, with its
 * inputs' derivations in every combination. The order is fixed by the graph,
 * not by the order in which records were found (§5.7).
 *
 * Derivation counts grow very fast (see `countDerivations`), so take only as
 * many as you need, or set `maxDistance`.
 *
 * @throws If `maxDistance` is not a non-negative integer or `Infinity`.
 */
export function derivationsOf(
  graph: ReviewGraph,
  triangle: RatingTriangle,
  limits: DerivationLimits = {},
): IterableIterator<Derivation> {
  const { maxDistance = Infinity } = limits;
  checkMaxDistance('derivationsOf', maxDistance);
  const index = graphIndex(graph);
  const id = index.ids.get(triangleKey(triangle));
  const none: Derivation[] = [];
  return id === undefined ? none.values() : enumerate(index, id, new Set(), maxDistance);
}

/**
 * The derivations at one distance from the triangle being evaluated (§5.3):
 * how many there are (`N_d`) and the sum of their strengths (`S_d`).
 */
export interface DistanceLayer {
  distance: number;
  /** `N_d`, the number of distinct derivations at this distance. */
  count: number;
  /** `S_d`, the signed sum of their strengths. */
  sum: number;
}

/**
 * Groups derivations into distance layers (§5.3), in order of distance,
 * leaving out distances with no derivations.
 */
export function distanceLayers(
  derivations: Iterable<Pick<Derivation, 'strength' | 'distance'>>,
): DistanceLayer[] {
  const layers = new Map<number, DistanceLayer>();
  for (const { strength, distance } of derivations) {
    const layer = layers.get(distance);
    if (layer) {
      layer.count += 1;
      layer.sum += strength;
    } else {
      layers.set(distance, { distance, count: 1, sum: strength });
    }
  }
  return [...layers.values()].sort((a, b) => a.distance - b.distance);
}

/** Limits on a derivation count. */
export interface DerivationSearchLimits extends DerivationLimits {
  /**
   * The most search states to visit in all. Past it, the search stops at the
   * greatest distance it had finished counting. Default 100,000.
   */
  maxSearchStates?: number;
}

/** The result of {@link countDerivations}. */
export interface DerivationCount {
  /** Each distance with at least one counted derivation, in order. */
  layers: DistanceLayer[];
  /** Every derivation of at most this distance is counted. */
  searchedDistance: number;
  /**
   * Whether every derivation is counted. When false, the limits left some
   * out, and the count is partial (§5.7).
   */
  complete: boolean;
}

/** Derivation counts by distance, for one triangle below some ancestors. */
interface Tally {
  counts: number[];
  sums: number[];
  /** Whether the distance bound may have left derivations out. */
  cut: boolean;
}

/** Thrown inside a search that would visit more states than it may. */
class OverBudget extends Error {}

class Counter {
  readonly #index: GraphIndex;
  readonly #memo = new Map<string, Tally>();
  #statesLeft: number;

  constructor(index: GraphIndex, statesLeft: number) {
    this.#index = index;
    this.#statesLeft = statesLeft;
  }

  get statesLeft(): number {
    return this.#statesLeft;
  }

  /**
   * Counts the derivations of triangle `id` that avoid `ancestors` (in
   * increasing order) and reach at most `depthLeft` steps further.
   */
  tally(id: number, ancestors: readonly number[], depthLeft: number): Tally {
    const key = `${String(id)}:${ancestors.join(',')}`;
    const known = this.#memo.get(key);
    if (known) return known;
    if (this.#statesLeft === 0) throw new OverBudget();
    this.#statesLeft -= 1;

    const tally: Tally = { counts: [], sums: [], cut: false };
    const premise = this.#index.premises[id];
    if (premise) {
      tally.counts[0] = 1;
      tally.sums[0] = premise.strength;
    }
    const below = [...ancestors, id].sort((a, b) => a - b);
    for (const { inputs } of this.#index.inferences[id] ?? []) {
      const [a, b] = inputs;
      if (below.includes(a) || below.includes(b)) continue;
      if (depthLeft === 0) {
        tally.cut = true;
        continue;
      }
      const first = this.tally(a, below, depthLeft - 1);
      const second = this.tally(b, below, depthLeft - 1);
      if (
        (first.cut && (second.cut || second.counts.length > 0)) ||
        (second.cut && first.counts.length > 0)
      ) {
        tally.cut = true;
      }
      first.counts.forEach((firstCount, firstDistance) => {
        second.counts.forEach((secondCount, secondDistance) => {
          const distance = 1 + Math.max(firstDistance, secondDistance);
          // Safe: a tally has a sum wherever it has a count.
          const sum = product(first.sums[firstDistance]!, second.sums[secondDistance]!);
          tally.counts[distance] = (tally.counts[distance] ?? 0) + firstCount * secondCount;
          tally.sums[distance] = (tally.sums[distance] ?? 0) + sum;
        });
      });
    }
    this.#memo.set(key, tally);
    return tally;
  }
}

/**
 * Counts every distinct valid derivation of a triangle by distance (§5.3),
 * without listing them: the same layers as `distanceLayers` gives for every
 * derivation from {@link derivationsOf}, found far faster. Strength is a
 * product and distance a maximum, so the derivations through one inference
 * can be counted from its inputs' counts by distance alone.
 *
 * The search counts derivations up to distance 0, then 1, then 2, and so on,
 * until it has counted them all, reached `maxDistance`, or would visit more
 * than `maxSearchStates` states. A count it stops short of finishing is
 * marked incomplete, and keeps the layers of the greatest distance it had
 * finished (§5.7). The counts are floating-point numbers, exact up to 2^53.
 *
 * @throws If a limit is not a non-negative integer (`maxDistance` may also
 *   be `Infinity`) or `maxSearchStates` is 0.
 */
export function countDerivations(
  graph: ReviewGraph,
  triangle: RatingTriangle,
  limits: DerivationSearchLimits = {},
): DerivationCount {
  const { maxDistance = Infinity, maxSearchStates = 100_000 } = limits;
  checkMaxDistance('countDerivations', maxDistance);
  if (!Number.isSafeInteger(maxSearchStates) || maxSearchStates < 1) {
    throw new RangeError(
      `countDerivations: maxSearchStates must be a positive integer, not ${String(maxSearchStates)}`,
    );
  }
  const index = graphIndex(graph);
  const id = index.ids.get(triangleKey(triangle));
  if (id === undefined) return { layers: [], searchedDistance: 0, complete: true };

  let result: DerivationCount | undefined;
  let statesLeft = maxSearchStates;
  for (let depth = 0; depth <= maxDistance; depth++) {
    const counter = new Counter(index, statesLeft);
    let tally: Tally;
    try {
      tally = counter.tally(id, [], depth);
    } catch (error) {
      if (error instanceof OverBudget) break;
      throw error;
    }
    statesLeft = counter.statesLeft;
    const layers: DistanceLayer[] = [];
    tally.counts.forEach((count, distance) => {
      // Safe: a tally has a sum wherever it has a count.
      layers.push({ distance, count, sum: tally.sums[distance]! });
    });
    result = { layers, searchedDistance: depth, complete: !tally.cut };
    if (result.complete) break;
  }
  // Safe: distance 0 needs only one state, and there is always at least one.
  return result!;
}
