import { describe, expect, it } from 'vitest';
import {
  countDerivations,
  derivationsOf,
  distanceLayers,
  type Derivation,
  type DistanceLayer,
} from '../../src/graph/derivation.js';
import type { InferenceRule } from '../../src/graph/inference.js';
import {
  buildLocalReviewGraph,
  buildReviewGraph,
  type ReviewGraph,
} from '../../src/graph/review-graph.js';
import {
  ROOT_REVIEWER,
  reviewPremises,
  triangleKey,
  type GraphEntity,
  type Premise,
  type RatingTriangle,
} from '../../src/graph/triangle.js';
import type { ReviewRecord } from '../../src/reviews/review-record.js';
import { CHECKED_GRAPHS, WORKED_EXAMPLE } from './graphs.js';
import {
  ALICE,
  BOB,
  CAROL,
  R,
  category,
  content,
  current,
  describeTriangle,
  graphOf,
  idOf,
  review,
  userOf,
} from './helpers.js';

const alice = userOf(ALICE);
const bob = userOf(BOB);
const carol = userOf(CAROL);
const post = content('post');

const RULE: Record<InferenceRule, string> = {
  'user-affinity': 'Rule1',
  'category-affinity': 'Rule2',
  'user-transitivity': 'Rule3',
  'category-transitivity': 'Rule4',
};

/** A derivation written out: premises as triangles, inferences as `RuleN(input, input)`. */
function shape(derivation: Derivation): string {
  if (derivation.kind === 'premise') return describeTriangle(derivation.triangle);
  const [first, second] = derivation.inputs;
  return `${RULE[derivation.rule]}(${shape(first)}, ${shape(second)})`;
}

/** Each derivation as `shape = strength at distance`. */
function written(derivations: Iterable<Derivation>): string[] {
  return [...derivations].map(
    (d) => `${shape(d)} = ${String(Number(d.strength.toFixed(9)))} at ${String(d.distance)}`,
  );
}

function premisesOf(derivation: Derivation): Premise[] {
  if (derivation.kind === 'premise') return [derivation.premise];
  return derivation.inputs.flatMap(premisesOf);
}

/** Whether no triangle occurs twice on any path from the root down to a premise (§4.3). */
function acyclic(derivation: Derivation, above: ReadonlySet<string> = new Set()): boolean {
  const key = triangleKey(derivation.triangle);
  if (above.has(key)) return false;
  if (derivation.kind === 'premise') return true;
  const below = new Set(above).add(key);
  return derivation.inputs.every((input) => acyclic(input, below));
}

function expectLayers(
  actual: readonly DistanceLayer[],
  expected: readonly (readonly [number, number, number])[],
): void {
  expect(actual.map(({ distance, count }) => [distance, count])).toEqual(
    expected.map(([distance, count]) => [distance, count]),
  );
  actual.forEach(({ sum }, i) => {
    expect(sum).toBeCloseTo(expected[i]?.[2] ?? Number.NaN, 12);
  });
}

describe('derivationsOf — the worked example (reviews.md §5.6)', () => {
  const graph = graphOf(WORKED_EXAMPLE);
  const query = R(alice, content('review-y'), 'important');

  it("finds the example's four derivations, and one through Alice's own category rating", () => {
    expect(written(derivationsOf(graph, query)).sort()).toEqual(
      [
        // The direct rating.
        'R(Alice, review-y, "important") = 0.2 at 0',
        // Explicit trust in Bob.
        'Rule3(R(Alice, Bob, "important"), R(Bob, review-y, "important")) = 0.5 at 1',
        // Inferred affinity for Bob.
        'Rule3(Rule1(R(Alice, review-x, "important"), R(Bob, review-x, "important")), R(Bob, review-y, "important")) = 0.4 at 2',
        // Category propagation.
        'Rule4(R(Alice, review-y, "philosophy"), R(Alice, [philosophy], "important")) = 0.72 at 1',
        // Bob's affinity for Alice carries her rating of `philosophy` to Bob,
        // whose agreement with her then implies an affinity for him.
        'Rule3(Rule1(R(Alice, [philosophy], "important"), Rule3(Rule1(R(Bob, review-x, "important"), R(Alice, review-x, "important")), R(Alice, [philosophy], "important"))), R(Bob, review-y, "important")) = 0.256 at 4',
      ].sort(),
    );
  });

  it('keeps the direct rating as a separate derivation at distance 0 (§4.2, §5.2)', () => {
    const [first] = derivationsOf(graph, query);
    expect(first).toEqual({
      kind: 'premise',
      triangle: query,
      premise: graph.premiseOf(query),
      strength: 0.2,
      distance: 0,
    });
  });

  it('multiplies in a premise once for each branch it supports (§4.3)', () => {
    const longest = [...derivationsOf(graph, query)].find(({ distance }) => distance === 4);
    if (!longest) throw new Error('expected a derivation at distance 4');
    const premises = premisesOf(longest);
    expect(premises.map(({ triangle }) => describeTriangle(triangle))).toEqual([
      'R(Alice, [philosophy], "important")',
      'R(Bob, review-x, "important")',
      'R(Alice, review-x, "important")',
      'R(Alice, [philosophy], "important")',
      'R(Bob, review-y, "important")',
    ]);
    expect(premises.reduce((product, { strength }) => product * strength, 1)).toBeCloseTo(
      longest.strength,
      15,
    );
  });

  it('records which signed review each premise is (§4.1)', () => {
    const ids = new Set(current(WORKED_EXAMPLE).map(({ id }) => id));
    for (const derivation of derivationsOf(graph, query)) {
      for (const premise of premisesOf(derivation)) {
        expect(premise.kind === 'review' && ids.has(premise.review.id)).toBe(true);
      }
    }
  });
});

describe('derivationsOf — what §4 requires of derivations', () => {
  it('counts each independent derivation of one triangle separately (§4.2, §4.4)', () => {
    const graph = graphOf([
      review(ALICE, bob, 'd', 0.6),
      review(ALICE, content('review-x'), 'd', 1),
      review(BOB, content('review-x'), 'd', 0.5),
      review(ALICE, content('review-y'), 'd', -1),
      review(BOB, content('review-y'), 'd', 0.25),
    ]);
    expect(written(derivationsOf(graph, R(alice, bob, 'd'))).sort()).toEqual(
      [
        'R(Alice, Bob, "d") = 0.6 at 0',
        'Rule1(R(Alice, review-x, "d"), R(Bob, review-x, "d")) = 0.5 at 1',
        'Rule1(R(Alice, review-y, "d"), R(Bob, review-y, "d")) = -0.25 at 1',
        'Rule1(R(Alice, review-x, "d"), Rule3(Rule1(R(Bob, review-y, "d"), R(Alice, review-y, "d")), R(Alice, review-x, "d"))) = -0.25 at 3',
        'Rule1(R(Alice, review-y, "d"), Rule3(Rule1(R(Bob, review-x, "d"), R(Alice, review-x, "d")), R(Alice, review-y, "d"))) = 0.5 at 3',
      ].sort(),
    );
  });

  it('uses shared evidence in both branches, and measures distance by the longest (§4.3, §4.5)', () => {
    const graph = graphOf([
      review(ALICE, content('review-x'), 'd', 0.5),
      review(BOB, content('review-x'), 'd', -0.8),
    ]);
    const [derivation, ...others] = derivationsOf(graph, R(alice, alice, 'd'));
    if (!derivation) throw new Error('expected a derivation');
    expect(others).toEqual([]);
    expect(written([derivation])).toEqual([
      'Rule3(Rule1(R(Alice, review-x, "d"), R(Bob, review-x, "d")), Rule1(R(Bob, review-x, "d"), R(Alice, review-x, "d"))) = 0.16 at 2',
    ]);
    // Three inferences on four premises, two of them repeated, but the
    // longest branch has two steps.
    expect(premisesOf(derivation)).toHaveLength(4);
  });

  it('rejects derivations that depend on their own result (§4.3)', () => {
    // Alice and Bob rate each other, so Rule 3 gives R(Alice, Alice), and
    // Rule 1 on the post gives R(Alice, Bob) from Alice's own rating. Either
    // would derive Alice's rating of the post from itself.
    const graph = graphOf([
      review(ALICE, bob, 'd', 1),
      review(BOB, alice, 'd', 0.5),
      review(BOB, post, 'd', -0.5),
      review(ALICE, post, 'd', 1),
    ]);
    expect(graph.has(R(alice, alice, 'd'))).toBe(true);
    expect(written(derivationsOf(graph, R(alice, post, 'd')))).toEqual([
      'R(Alice, post, "d") = 1 at 0',
      'Rule3(R(Alice, Bob, "d"), R(Bob, post, "d")) = -0.5 at 1',
    ]);
  });

  it('counts a zero-strength derivation, without a negative zero (§4.6)', () => {
    const graph = graphOf([
      review(ALICE, bob, 'important', -1),
      review(BOB, content('review-z'), 'important', 0),
    ]);
    const [derivation] = derivationsOf(graph, R(alice, content('review-z'), 'important'));
    expect(derivation?.distance).toBe(1);
    expect(Object.is(derivation?.strength, 0)).toBe(true);
  });

  it('makes no derivation from a null value, or from a withdrawn rating (§4.6)', () => {
    const query = R(alice, content('review-z'), 'important');
    for (const records of [
      [
        review(ALICE, bob, 'important', 1),
        review(BOB, content('review-z'), 'important', null, 'Hmm.'),
      ],
      [
        review(ALICE, bob, 'important', 1),
        review(BOB, content('review-z'), 'important', 0.5),
        review(BOB, content('review-z'), 'important', null),
      ],
    ]) {
      const graph = graphOf(records);
      expect([...derivationsOf(graph, query)]).toEqual([]);
      expect(countDerivations(graph, query)).toEqual({
        layers: [],
        searchedDistance: 0,
        complete: true,
      });
    }
  });

  it('lists derivations in the same order whatever order the records came in (§5.7)', () => {
    const query = R(alice, content('review-y'), 'important');
    const expected = written(derivationsOf(graphOf(WORKED_EXAMPLE), query));
    const reversed = graphOf([...WORKED_EXAMPLE].reverse());
    expect(written(derivationsOf(reversed, query))).toEqual(expected);
    expect(countDerivations(reversed, query)).toEqual(
      countDerivations(graphOf(WORKED_EXAMPLE), query),
    );
  });

  it('stops at maxDistance, and checks it', () => {
    const graph = graphOf(WORKED_EXAMPLE);
    const query = R(alice, content('review-y'), 'important');
    expect(written(derivationsOf(graph, query, { maxDistance: 0 }))).toEqual([
      'R(Alice, review-y, "important") = 0.2 at 0',
    ]);
    expect([...derivationsOf(graph, query, { maxDistance: 2 })]).toHaveLength(4);
    for (const maxDistance of [-1, 1.5, Number.NaN]) {
      expect(() => derivationsOf(graph, query, { maxDistance })).toThrow(RangeError);
    }
    expect([...derivationsOf(graph, R(bob, alice, 'philosophy'))]).toEqual([]);
  });
});

describe('the independent calculation (test/graph/independent_check.py)', () => {
  for (const { name, graph, query, maxDistance, layers } of CHECKED_GRAPHS) {
    it(`agrees on "${name}"`, () => {
      const limits = maxDistance === undefined ? {} : { maxDistance };
      const listed = [...derivationsOf(graph, query, limits)];
      expectLayers(distanceLayers(listed), layers);
      const counted = countDerivations(graph, query, limits);
      expectLayers(counted.layers, layers);
      expect(counted.complete).toBe(maxDistance === undefined);
      for (const derivation of listed) expect(acyclic(derivation)).toBe(true);
      expect(new Set(listed.map(shape)).size).toBe(listed.length);
    });
  }
});

/** A deterministic pseudo-random generator (mulberry32). */
function generator(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

describe('countDerivations — the same layers as listing every derivation', () => {
  const signers = [ALICE, BOB, CAROL];
  const targets: GraphEntity[] = [alice, bob, carol, post, content('other'), category('a')];
  const dimensions = ['', 'a', 'b'];
  const values = [-1, -0.5, 0, 0.5, 1];

  for (let seed = 1; seed <= 12; seed++) {
    it(`agrees on random graph ${String(seed)}`, () => {
      const random = generator(seed);
      const pick = <T>(items: readonly T[]): T => items[Math.floor(random() * items.length)] as T;
      const records: ReviewRecord[] = [];
      for (let i = 0; i < 6; i++) {
        records.push(review(pick(signers), pick(targets), pick(dimensions), pick(values)));
      }
      const withRoot = seed % 3 === 0;
      const graph = withRoot
        ? buildLocalReviewGraph({ reviews: current(records), localUser: idOf(ALICE) })
        : graphOf(records);
      let compared = 0;
      // Up to 30 of the graph's triangles, spread through it.
      const step = Math.ceil(graph.triangles.length / 30);
      for (const triangle of graph.triangles.filter((_, i) => i % step === 0)) {
        const counted = countDerivations(graph, triangle, { maxDistance: 3 });
        const total = counted.layers.reduce((sum, { count }) => sum + count, 0);
        if (total > 1000) continue;
        const listed = [...derivationsOf(graph, triangle, { maxDistance: 3 })];
        expect(listed).toHaveLength(total);
        const layers = distanceLayers(listed);
        expect(layers.map(({ distance, count }) => [distance, count])).toEqual(
          counted.layers.map(({ distance, count }) => [distance, count]),
        );
        layers.forEach(({ sum }, i) => {
          expect(sum).toBeCloseTo(counted.layers[i]?.sum ?? Number.NaN, 9);
        });
        for (const derivation of listed) {
          expect(acyclic(derivation)).toBe(true);
          const product = premisesOf(derivation).reduce((p, { strength }) => p * strength, 1);
          expect(derivation.strength).toBeCloseTo(product, 12);
        }
        expect(new Set(listed.map(shape)).size).toBe(listed.length);
        if (counted.complete) {
          expect([...derivationsOf(graph, triangle)]).toHaveLength(total);
        }
        compared += 1;
      }
      expect(compared).toBeGreaterThan(0);
    }, 30_000);
  }
});

describe('countDerivations — limits and partial results (§5.7)', () => {
  const graph = graphOf(WORKED_EXAMPLE);
  const query = R(alice, content('review-y'), 'important');

  it('counts everything when it can, and says so', () => {
    const counted = countDerivations(graph, query);
    expect(counted.complete).toBe(true);
    expect(counted.layers.map(({ distance }) => distance)).toEqual([0, 1, 2, 4]);
  });

  it('marks a count partial when maxDistance cuts derivations off', () => {
    expect(countDerivations(graph, query, { maxDistance: 0 })).toEqual({
      layers: [{ distance: 0, count: 1, sum: 0.2 }],
      searchedDistance: 0,
      complete: false,
    });
    const upTo2 = countDerivations(graph, query, { maxDistance: 2 });
    expect(upTo2.layers.map(({ distance, count }) => [distance, count])).toEqual([
      [0, 1],
      [1, 2],
      [2, 1],
    ]);
    expect(upTo2).toMatchObject({ searchedDistance: 2, complete: false });
  });

  it('keeps the deepest finished distance when the search runs out of states', () => {
    expect(countDerivations(graph, query, { maxSearchStates: 1 })).toEqual({
      layers: [{ distance: 0, count: 1, sum: 0.2 }],
      searchedDistance: 0,
      complete: false,
    });
  });

  it('checks its limits', () => {
    for (const limits of [
      { maxDistance: -1 },
      { maxDistance: 0.5 },
      { maxSearchStates: 0 },
      { maxSearchStates: 1.5 },
      { maxSearchStates: Infinity },
    ]) {
      expect(() => countDerivations(graph, query, limits)).toThrow(RangeError);
    }
  });

  it('rejects a graph it did not build', () => {
    const imitation: ReviewGraph = { ...graph };
    expect(() => countDerivations(imitation, query)).toThrow('not built by buildReviewGraph');
  });
});

describe('derivations through the virtual root reviewer (§3.5)', () => {
  it("connects the local user to another user's ratings", () => {
    const graph = buildLocalReviewGraph({
      reviews: [],
      localUser: idOf(ALICE),
      users: [idOf(BOB)],
    });
    expect(written(derivationsOf(graph, R(alice, bob, '')))).toEqual([
      'Rule3(R(Alice, Ω, ""), R(Ω, Bob, "")) = 1 at 1',
    ]);
  });

  it("lets Alice's opinion of Bob shape the root reviewer's view of Alice", () => {
    const graph = buildLocalReviewGraph({
      reviews: current([review(ALICE, bob, 'cats', 0.8)]),
      localUser: idOf(ALICE),
    });
    expect(
      written(derivationsOf(graph, R(ROOT_REVIEWER, alice, 'cats'), { maxDistance: 1 })),
    ).toEqual([
      'R(Ω, Alice, "cats") = 1 at 0',
      'Rule1(R(Ω, Bob, "cats"), R(Alice, Bob, "cats")) = 0.8 at 1',
    ]);
  });

  it('gives each known user a separate baseline derivation between two dimensions', () => {
    const graph = buildLocalReviewGraph({
      reviews: [],
      localUser: idOf(ALICE),
      users: [idOf(BOB), idOf(CAROL)],
      dimensions: ['cats'],
    });
    const query = R(ROOT_REVIEWER, category('cats'), '');
    expect(written(derivationsOf(graph, query, { maxDistance: 1 })).sort()).toEqual(
      [
        'Rule2(R(Ω, Alice, "cats"), R(Ω, Alice, "")) = 1 at 1',
        'Rule2(R(Ω, Bob, "cats"), R(Ω, Bob, "")) = 1 at 1',
        'Rule2(R(Ω, Carol, "cats"), R(Ω, Carol, "")) = 1 at 1',
      ].sort(),
    );
  });

  it('gives hundreds of millions of derivations with two users, two dimensions, and no reviews', () => {
    const graph = buildLocalReviewGraph({
      reviews: [],
      localUser: idOf(ALICE),
      users: [idOf(BOB)],
      dimensions: ['cats'],
    });
    const query: RatingTriangle = R(alice, bob, '');
    const partial = countDerivations(graph, query);
    expect(partial).toMatchObject({ searchedDistance: 9, complete: false });
    const counted = countDerivations(graph, query, { maxSearchStates: 1_000_000 });
    expect(counted.complete).toBe(true);
    expect(counted.layers.map(({ distance, count }) => [distance, count])).toEqual([
      [1, 1],
      [2, 1],
      [3, 4],
      [4, 10],
      [5, 167],
      [6, 1514],
      [7, 54_683],
      [8, 969_369],
      [9, 9_738_026],
      [10, 44_284_322],
      [11, 152_417_624],
      [12, 78_921_514],
    ]);
    expect(counted.layers.reduce((sum, { count }) => sum + count, 0)).toBe(286_387_235);
    // Every premise has strength +1, so every derivation does too.
    for (const { count, sum } of counted.layers) expect(sum).toBe(count);
  });
});

describe('distanceLayers — derivations grouped by distance (§5.3)', () => {
  it('counts and sums each distance, in order', () => {
    expect(
      distanceLayers([
        { strength: 0.5, distance: 2 },
        { strength: -1, distance: 0 },
        { strength: 0.25, distance: 2 },
      ]),
    ).toEqual([
      { distance: 0, count: 1, sum: -1 },
      { distance: 2, count: 2, sum: 0.75 },
    ]);
    expect(distanceLayers([])).toEqual([]);
  });

  it('keeps every premise of the graph it is given', () => {
    const premises = reviewPremises(current([review(ALICE, post, '', 0.5)]));
    const graph = buildReviewGraph(premises);
    expect(distanceLayers(derivationsOf(graph, R(alice, post, '')))).toEqual([
      { distance: 0, count: 1, sum: 0.5 },
    ]);
  });
});
