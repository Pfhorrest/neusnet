import { isCategoryIdentifier } from '../reviews/category.js';
import type { CurrentReview } from '../reviews/current-review.js';
import { inferences, type Inference, type InferenceRule } from './inference.js';
import {
  entityKey,
  knownParticipants,
  reviewPremises,
  rootReviewerPremises,
  triangleKey,
  type Premise,
  type RatingTriangle,
} from './triangle.js';

/**
 * A client's local review graph (reviews.md §3–§4): its premises, every
 * triangle they derive through the four inference rules, and every way each
 * triangle is inferred. Derivations and aggregates are computed from it by
 * `derivation.ts` and `aggregate.ts`.
 */
export interface ReviewGraph {
  /** Every triangle that has at least one derivation, in canonical order. */
  readonly triangles: readonly RatingTriangle[];
  /** Whether the triangle has at least one derivation. */
  has(triangle: RatingTriangle): boolean;
  /** The premise that is the triangle itself, if there is one (§4.3). */
  premiseOf(triangle: RatingTriangle): Premise | undefined;
  /**
   * Every inference of the triangle from two derivable triangles, in
   * canonical order. An inference that takes the triangle itself as an input
   * is left out: no derivation could use it without depending on its own
   * result (§4.3).
   */
  inferencesOf(triangle: RatingTriangle): readonly Inference[];
}

/** An inference between triangles numbered by their position in {@link GraphIndex.triangles}. */
export interface IndexedInference {
  rule: InferenceRule;
  inputs: readonly [number, number];
}

/** The numbered form of a {@link ReviewGraph} that derivation counting works on. */
export interface GraphIndex {
  triangles: readonly RatingTriangle[];
  ids: ReadonlyMap<string, number>;
  premises: readonly (Premise | undefined)[];
  inferences: readonly (readonly IndexedInference[])[];
}

const INDEXES = new WeakMap<ReviewGraph, GraphIndex>();

/**
 * The numbered form of a graph from {@link buildReviewGraph}. Not part of the
 * package's public API.
 *
 * @throws If the graph was not built by {@link buildReviewGraph}.
 */
export function graphIndex(graph: ReviewGraph): GraphIndex {
  const index = INDEXES.get(graph);
  if (!index) throw new Error('graphIndex: the graph was not built by buildReviewGraph');
  return index;
}

const RULE_ORDER: readonly InferenceRule[] = [
  'user-affinity',
  'category-affinity',
  'user-transitivity',
  'category-transitivity',
];

const pair = (a: string, b: string): string => JSON.stringify([a, b]);

/**
 * Triangles already combined with everything before them, indexed by the
 * entities that the four rules match on.
 */
class PartnerIndex {
  readonly #byTargetDimension = new Map<string, RatingTriangle[]>();
  readonly #byReviewerTarget = new Map<string, RatingTriangle[]>();
  readonly #byReviewerDimension = new Map<string, RatingTriangle[]>();

  add(triangle: RatingTriangle): void {
    const reviewer = entityKey(triangle.reviewer);
    const target = entityKey(triangle.target);
    const push = (map: Map<string, RatingTriangle[]>, key: string): void => {
      const list = map.get(key);
      if (list) list.push(triangle);
      else map.set(key, [triangle]);
    };
    push(this.#byTargetDimension, pair(target, triangle.dimension));
    push(this.#byReviewerTarget, pair(reviewer, target));
    push(this.#byReviewerDimension, pair(reviewer, triangle.dimension));
  }

  /** Every indexed triangle that some rule could combine with `triangle`, by key. */
  partners(triangle: RatingTriangle): Map<string, RatingTriangle> {
    const reviewer = entityKey(triangle.reviewer);
    const target = entityKey(triangle.target);
    const { dimension } = triangle;
    const lists = [
      // Rule 1: the same target and dimension.
      this.#byTargetDimension.get(pair(target, dimension)),
      // Rule 2: the same reviewer and target.
      this.#byReviewerTarget.get(pair(reviewer, target)),
      // Rule 3: the target user's ratings, or ratings of the reviewer, in the dimension.
      this.#byReviewerDimension.get(pair(target, dimension)),
      this.#byTargetDimension.get(pair(reviewer, dimension)),
      // Rule 4: the reviewer's ratings of the dimension as a category, or in the target category.
      this.#byReviewerTarget.get(pair(reviewer, entityKey({ kind: 'category', id: dimension }))),
      triangle.target.kind === 'category'
        ? this.#byReviewerDimension.get(pair(reviewer, triangle.target.id))
        : undefined,
    ];
    const found = new Map<string, RatingTriangle>();
    for (const list of lists) {
      for (const partner of list ?? []) found.set(triangleKey(partner), partner);
    }
    return found;
  }
}

function checkPremise(premise: Premise): void {
  const { strength, triangle } = premise;
  if (!Number.isFinite(strength) || strength < -1 || strength > 1) {
    throw new RangeError(
      `buildReviewGraph: premise strength ${String(strength)} is not in [-1, 1]`,
    );
  }
  if (!isCategoryIdentifier(triangle.dimension)) {
    throw new Error(
      `buildReviewGraph: ${JSON.stringify(triangle.dimension)} is not a category identifier`,
    );
  }
}

/**
 * Builds the review graph of a set of premises (§3–§4): every triangle that
 * the four inference rules derive from them, and every inference of each.
 * The result does not depend on the premises' order.
 *
 * @throws If two premises are the same triangle, or a premise's strength is
 *   not in [-1, 1] or its dimension is not a category identifier.
 */
export function buildReviewGraph(premises: Iterable<Premise>): ReviewGraph {
  const premiseByKey = new Map<string, Premise>();
  for (const premise of premises) {
    checkPremise(premise);
    const key = triangleKey(premise.triangle);
    if (premiseByKey.has(key)) {
      throw new Error(`buildReviewGraph: two premises are the triangle ${key}`);
    }
    premiseByKey.set(key, premise);
  }

  // Saturate: combine each new triangle once with every earlier one.
  const known = new Map<string, RatingTriangle>();
  const queue: RatingTriangle[] = [];
  const inferred = new Map<string, Map<string, Inference>>();
  const discover = (triangle: RatingTriangle, key: string): void => {
    if (known.has(key)) return;
    known.set(key, triangle);
    queue.push(triangle);
  };
  for (const [key, premise] of premiseByKey) discover(premise.triangle, key);
  const partners = new PartnerIndex();
  // The loop also visits triangles that `discover` adds while it runs.
  for (const triangle of queue) {
    for (const partner of partners.partners(triangle).values()) {
      for (const inference of inferences(triangle, partner)) {
        const resultKey = triangleKey(inference.result);
        const inputKeys = inference.inputs.map(triangleKey);
        if (inputKeys.includes(resultKey)) continue;
        let ways = inferred.get(resultKey);
        if (!ways) inferred.set(resultKey, (ways = new Map<string, Inference>()));
        ways.set(JSON.stringify([inference.rule, ...inputKeys]), inference);
        discover(inference.result, resultKey);
      }
    }
    partners.add(triangle);
  }

  // Number the triangles in canonical order, and refer to them by number.
  const keys = [...known.keys()].sort();
  const ids = new Map(keys.map((key, id) => [key, id]));
  // Safe: every key came from `known`, and every input of an inference is known.
  const triangles = Object.freeze(keys.map((key) => known.get(key)!));
  const idOf = (triangle: RatingTriangle): number => ids.get(triangleKey(triangle))!;
  const numbered = keys.map((key) =>
    [...(inferred.get(key)?.values() ?? [])]
      .map(({ rule, inputs }): IndexedInference => ({
        rule,
        inputs: [idOf(inputs[0]), idOf(inputs[1])],
      }))
      .sort(
        (x, y) =>
          RULE_ORDER.indexOf(x.rule) - RULE_ORDER.indexOf(y.rule) ||
          x.inputs[0] - y.inputs[0] ||
          x.inputs[1] - y.inputs[1],
      ),
  );
  const index: GraphIndex = {
    triangles,
    ids,
    premises: keys.map((key) => premiseByKey.get(key)),
    inferences: numbered,
  };
  // Safe: every number refers to a triangle.
  const listed = numbered.map((list, id) =>
    Object.freeze(
      list.map(({ rule, inputs }): Inference => ({
        rule,
        inputs: [triangles[inputs[0]]!, triangles[inputs[1]]!],
        result: triangles[id]!,
      })),
    ),
  );

  const graph: ReviewGraph = {
    triangles,
    has: (triangle) => ids.has(triangleKey(triangle)),
    premiseOf: (triangle) => premiseByKey.get(triangleKey(triangle)),
    inferencesOf: (triangle) => {
      const id = ids.get(triangleKey(triangle));
      return id === undefined ? [] : (listed[id] ?? []);
    },
  };
  INDEXES.set(graph, index);
  return graph;
}

/** What {@link buildLocalReviewGraph} needs. */
export interface LocalReviewGraphInput {
  /** Current reviews, from `selectCurrentReviews`. */
  reviews: Iterable<CurrentReview>;
  /** The local user's canonical identity. */
  localUser: string;
  /** Other users the client knows, by canonical identity, besides those the reviews name. */
  users?: Iterable<string>;
  /** Other dimensions the client knows, besides those the reviews name. */
  dimensions?: Iterable<string>;
}

/**
 * Builds a client's local review graph (§3.5): the rating triangles of the
 * current numerical reviews, together with the virtual root reviewer's
 * synthetic premises for every known user and dimension. Users and
 * dimensions are known from the reviews (see `knownParticipants`) and from
 * the optional lists.
 *
 * @throws As {@link buildReviewGraph} and `rootReviewerPremises` do.
 */
export function buildLocalReviewGraph(input: LocalReviewGraphInput): ReviewGraph {
  const reviews = [...input.reviews];
  const known = knownParticipants(reviews);
  return buildReviewGraph([
    ...reviewPremises(reviews),
    ...rootReviewerPremises({
      localUser: input.localUser,
      users: [...known.users, ...(input.users ?? [])],
      dimensions: [...known.dimensions, ...(input.dimensions ?? [])],
    }),
  ]);
}
