import { describe, expect, it } from 'vitest';
import { inferences } from '../../src/graph/inference.js';
import {
  buildLocalReviewGraph,
  buildReviewGraph,
  graphIndex,
  type ReviewGraph,
} from '../../src/graph/review-graph.js';
import { ROOT_REVIEWER, reviewPremises, type RatingTriangle } from '../../src/graph/triangle.js';
import { WORKED_EXAMPLE } from './graphs.js';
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
const post = content('post');

/** A deterministic shuffle. */
function shuffled<T>(items: readonly T[], seed: number): T[] {
  const result = [...items];
  let state = seed;
  for (let i = result.length - 1; i > 0; i--) {
    state = (state * 1_103_515_245 + 12_345) % 2_147_483_648;
    const j = state % (i + 1);
    // Safe: both indexes are in range.
    [result[i], result[j]] = [result[j]!, result[i]!];
  }
  return result;
}

function snapshot(graph: ReviewGraph): unknown {
  return graph.triangles.map((triangle) => ({
    triangle,
    premise: graph.premiseOf(triangle)?.strength,
    inferences: graph.inferencesOf(triangle),
  }));
}

describe('buildReviewGraph — every derivable triangle (reviews.md §3–§4)', () => {
  it('derives the triangles of the worked example (§5.6)', () => {
    const graph = graphOf(WORKED_EXAMPLE);
    expect(graph.triangles).toHaveLength(18);
    expect(graph.has(R(alice, bob, 'important'))).toBe(true);
    expect(graph.has(R(bob, alice, 'important'))).toBe(true);
    expect(graph.has(R(alice, content('review-y'), 'important'))).toBe(true);
    // No rule carries Bob's ratings into Alice's `philosophy`.
    expect(graph.has(R(bob, content('review-y'), 'philosophy'))).toBe(false);
  });

  it('infers nothing between two targets one user rates in one category (§3.2)', () => {
    const graph = graphOf([
      review(ALICE, content('review-1'), 'important', 1),
      review(ALICE, content('review-2'), 'important', 1),
    ]);
    expect(graph.triangles.map(describeTriangle)).toEqual([
      'R(Alice, review-1, "important")',
      'R(Alice, review-2, "important")',
    ]);
  });

  it('infers nothing from shared entities in exchanged roles (§3.2)', () => {
    const graph = graphOf([
      review(ALICE, bob, 'philosophy', 1),
      review(BOB, category('philosophy'), 'important', 1),
    ]);
    expect(graph.triangles).toHaveLength(2);
  });

  it('gives the premise of each leaf, and every inference of each triangle', () => {
    const records = [review(ALICE, bob, 'd', 1), review(BOB, post, 'd', -0.5)];
    const graph = graphOf(records);
    const [first, second] = current(records);
    expect(graph.premiseOf(R(alice, bob, 'd'))).toEqual({
      kind: 'review',
      triangle: R(alice, bob, 'd'),
      strength: 1,
      review: first,
    });
    expect(graph.premiseOf(R(bob, post, 'd'))).toMatchObject({ review: second });
    expect(graph.premiseOf(R(alice, post, 'd'))).toBeUndefined();
    expect(graph.inferencesOf(R(alice, post, 'd'))).toEqual([
      {
        rule: 'user-transitivity',
        inputs: [R(alice, bob, 'd'), R(bob, post, 'd')],
        result: R(alice, post, 'd'),
      },
    ]);
    expect(graph.inferencesOf(R(alice, post, 'other'))).toEqual([]);
    expect(graph.has(R(alice, post, 'other'))).toBe(false);
  });

  it('leaves out an inference that takes its own result as an input (§4.3)', () => {
    // Alice and Bob rate each other, so Alice "rates" herself, and that
    // self-rating would carry Alice's own rating of the post back to her.
    const graph = graphOf([
      review(ALICE, bob, 'd', 1),
      review(BOB, alice, 'd', 0.5),
      review(BOB, post, 'd', -0.5),
      review(ALICE, post, 'd', 1),
    ]);
    const selfDependent = inferences(R(alice, alice, 'd'), R(alice, post, 'd'));
    expect(selfDependent.map(({ result }) => result)).toEqual([R(alice, post, 'd')]);
    expect(graph.has(R(alice, alice, 'd'))).toBe(true);
    expect(graph.inferencesOf(R(alice, post, 'd'))).toEqual([
      {
        rule: 'user-transitivity',
        inputs: [R(alice, bob, 'd'), R(bob, post, 'd')],
        result: R(alice, post, 'd'),
      },
    ]);
  });

  it('does not depend on the order of the premises', () => {
    const premises = reviewPremises(current(WORKED_EXAMPLE));
    const expected = snapshot(buildReviewGraph(premises));
    for (const seed of [1, 2, 3]) {
      expect(snapshot(buildReviewGraph(shuffled(premises, seed)))).toEqual(expected);
    }
  });

  it('answers for triangles it does not have', () => {
    const graph = graphOf([]);
    expect(graph.triangles).toEqual([]);
    expect(graph.has(R(alice, post, ''))).toBe(false);
    expect(graph.premiseOf(R(alice, post, ''))).toBeUndefined();
    expect(graph.inferencesOf(R(alice, post, ''))).toEqual([]);
  });

  it('rejects two premises for one triangle, and invalid premises', () => {
    const [premise] = reviewPremises(current([review(ALICE, post, '', 0.5)]));
    if (!premise) throw new Error('expected a premise');
    expect(() => buildReviewGraph([premise, premise])).toThrow('two premises are the triangle');
    const invalid = (changes: {
      strength?: number;
      triangle?: RatingTriangle;
    }): (() => unknown) => {
      return () => buildReviewGraph([{ ...premise, ...changes }]);
    };
    expect(invalid({ strength: 1.5 })).toThrow(RangeError);
    expect(invalid({ strength: Number.NaN })).toThrow('premise strength NaN is not in [-1, 1]');
    expect(invalid({ triangle: R(alice, post, 'Cats') })).toThrow(
      '"Cats" is not a category identifier',
    );
  });

  it('keeps its numbered form private to graphs it built', () => {
    const graph = graphOf([review(ALICE, post, '', 0.5)]);
    expect(graphIndex(graph).triangles).toBe(graph.triangles);
    const imitation: ReviewGraph = { ...graph };
    expect(() => graphIndex(imitation)).toThrow('the graph was not built by buildReviewGraph');
  });
});

describe('buildLocalReviewGraph — reviews and the virtual root reviewer (§3.5)', () => {
  it('adds the baseline triangles for every user and dimension it knows', () => {
    const graph = buildLocalReviewGraph({
      reviews: current([review(BOB, post, 'cats', 1)]),
      localUser: idOf(ALICE),
      users: [idOf(CAROL)],
      dimensions: ['dogs'],
    });
    const synthetic = graph.triangles
      .filter((triangle) => graph.premiseOf(triangle)?.kind === 'root-reviewer')
      .map(describeTriangle)
      .sort();
    const expected = ['', 'cats', 'dogs'].flatMap((d) => [
      `R(Ω, Alice, ${JSON.stringify(d)})`,
      `R(Ω, Bob, ${JSON.stringify(d)})`,
      `R(Ω, Carol, ${JSON.stringify(d)})`,
      `R(Alice, Ω, ${JSON.stringify(d)})`,
    ]);
    expect(synthetic).toEqual(expected.sort());
    expect(graph.premiseOf(R(bob, post, 'cats'))?.kind).toBe('review');
  });

  it("connects the local user to other users' ratings through Ω (§3.5)", () => {
    const graph = buildLocalReviewGraph({
      reviews: current([review(BOB, post, 'cats', 1)]),
      localUser: idOf(ALICE),
    });
    expect(graph.inferencesOf(R(alice, bob, 'cats'))).toContainEqual({
      rule: 'user-transitivity',
      inputs: [R(alice, ROOT_REVIEWER, 'cats'), R(ROOT_REVIEWER, bob, 'cats')],
      result: R(alice, bob, 'cats'),
    });
    expect(graph.has(R(alice, post, 'cats'))).toBe(true);
  });

  it('rejects a local user that is not a user identifier', () => {
    expect(() => buildLocalReviewGraph({ reviews: [], localUser: 'alice' })).toThrow(
      'is not a user identifier',
    );
  });
});
