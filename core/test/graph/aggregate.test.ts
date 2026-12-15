import { describe, expect, it } from 'vitest';
import {
  aggregateLayers,
  evaluateRating,
  passesThreshold,
  type ThresholdComparison,
} from '../../src/graph/aggregate.js';
import type { DistanceLayer } from '../../src/graph/derivation.js';
import { CHECKED_GRAPHS, SETTINGS, WORKED_EXAMPLE } from './graphs.js';
import { ALICE, BOB, R, content, graphOf, review, userOf } from './helpers.js';

const alice = userOf(ALICE);
const bob = userOf(BOB);

const layer = (distance: number, count: number, sum: number): DistanceLayer => ({
  distance,
  count,
  sum,
});

/** The worked example's layers (§5.6, and one more derivation at distance 4). */
const WORKED: DistanceLayer[] = [
  layer(0, 1, 0.2),
  layer(1, 2, 1.22),
  layer(2, 1, 0.4),
  layer(4, 1, 0.256),
];

describe('aggregateLayers — the α/δ formula (reviews.md §5.3)', () => {
  it('averages each layer when α = 1, and weighs layers equally when δ = 1', () => {
    // A_d is each layer's mean: 0.2, 0.61, 0.4, 0.256.
    expect(aggregateLayers(WORKED, { alpha: 1, delta: 1 })).toBeCloseTo(
      (0.2 + 0.61 + 0.4 + 0.256) / 4,
      15,
    );
  });

  it('sums each layer when α = 0, against the largest layer', () => {
    // M = max N_d = 2, so A_d = S_d / 2.
    const expected = (0.1 + 0.61 + 0.2 + 0.128) / 4;
    expect(aggregateLayers(WORKED, { alpha: 0, delta: 1 })).toBeCloseTo(expected, 15);
  });

  it('weighs layer d by δ^d, and distance 0 by 1 even when δ = 0', () => {
    const weights = [1, 0.5, 0.25, 0.0625];
    const means = [0.2, 0.61, 0.4, 0.256];
    const expected =
      weights.reduce((total, w, i) => total + w * (means[i] ?? 0), 0) /
      weights.reduce((total, w) => total + w, 0);
    expect(aggregateLayers(WORKED, { alpha: 1, delta: 0.5 })).toBeCloseTo(expected, 15);
    expect(aggregateLayers(WORKED, { alpha: 1, delta: 0 })).toBe(0.2);
  });

  it('lets zero-weight layers shrink the result through the shared normalizer when α < 1', () => {
    // δ = 0 leaves only distance 0 weighted, but the two derivations at
    // distance 1 still make M = 2^(1 - α) (§5.3, §5.4).
    expect(aggregateLayers(WORKED, { alpha: 0, delta: 0 })).toBe(0.1);
    expect(aggregateLayers(WORKED, { alpha: 0.5, delta: 0 })).toBeCloseTo(0.2 / Math.SQRT2, 15);
    expect(aggregateLayers(WORKED, { alpha: 1, delta: 0 })).toBe(0.2);
  });

  it('is null without derivations, or without any weight (§5.5)', () => {
    for (const settings of SETTINGS) {
      expect(aggregateLayers([], settings)).toBeNull();
      expect(aggregateLayers([layer(0, 0, 0), layer(3, 0, 0)], settings)).toBeNull();
    }
    for (const alpha of [0, 0.5, 1]) {
      expect(aggregateLayers([layer(1, 4, 2), layer(2, 1, -1)], { alpha, delta: 0 })).toBeNull();
    }
  });

  it('is zero, not null, for zero-strength or balanced derivations (§5.5)', () => {
    for (const settings of SETTINGS.filter(({ delta }) => delta > 0)) {
      expect(aggregateLayers([layer(1, 1, 0)], settings)).toBe(0);
    }
    expect(aggregateLayers([layer(0, 2, 0)], { alpha: 0.5, delta: 0.5 })).toBe(0);
    expect(Object.is(aggregateLayers([layer(0, 1, -0)], { alpha: 1, delta: 1 }), 0)).toBe(true);
  });

  it('adds together layers at the same distance, in any order', () => {
    const split = [
      layer(4, 1, 0.256),
      layer(1, 1, 0.5),
      layer(0, 1, 0.2),
      layer(2, 1, 0.4),
      layer(1, 1, 0.72),
    ];
    for (const settings of SETTINGS) {
      expect(aggregateLayers(split, settings)).toBeCloseTo(
        aggregateLayers(WORKED, settings) ?? Number.NaN,
        15,
      );
    }
  });

  it('stays within [-1, 1]', () => {
    let state = 7;
    const random = (): number => {
      state = (state * 16_807) % 2_147_483_647;
      return state / 2_147_483_647;
    };
    for (let trial = 0; trial < 500; trial++) {
      const layers = [0, 1, 2, 3].map((distance) => {
        const count = Math.floor(random() * 5);
        return layer(distance, count, count * (2 * random() - 1));
      });
      const settings = { alpha: random(), delta: random() };
      const result = aggregateLayers(layers, settings);
      if (result !== null) {
        expect(Math.abs(result)).toBeLessThanOrEqual(1 + 1e-12);
      }
    }
  });

  it('rejects parameters outside [0, 1] and malformed layers', () => {
    for (const settings of [
      { alpha: -0.1, delta: 0.5 },
      { alpha: 1.1, delta: 0.5 },
      { alpha: 0.5, delta: Number.NaN },
      { alpha: 0.5, delta: 2 },
    ]) {
      expect(() => aggregateLayers(WORKED, settings)).toThrow(RangeError);
    }
    const settings = { alpha: 0.5, delta: 0.5 };
    expect(() => aggregateLayers([layer(-1, 1, 0)], settings)).toThrow('distance must be');
    expect(() => aggregateLayers([layer(0.5, 1, 0)], settings)).toThrow('distance must be');
    expect(() => aggregateLayers([layer(0, -1, 0)], settings)).toThrow('count must not be');
    expect(() => aggregateLayers([layer(0, Number.NaN, 0)], settings)).toThrow('count must not be');
  });
});

describe('evaluateRating — the independent calculation, every α and δ endpoint (§5.3, §5.4)', () => {
  for (const { name, graph, query, maxDistance, aggregates } of CHECKED_GRAPHS) {
    it(`agrees on "${name}"`, () => {
      SETTINGS.forEach((settings, i) => {
        const limits = maxDistance === undefined ? {} : { maxDistance };
        const { value } = evaluateRating(graph, query, { ...settings, ...limits });
        const expected = aggregates[i];
        if (expected === null || expected === undefined) expect(value).toBeNull();
        else expect(value).toBeCloseTo(expected, 11);
      });
    });
  }
});

describe('evaluateRating', () => {
  const graph = graphOf(WORKED_EXAMPLE);
  const query = R(alice, content('review-y'), 'important');

  it('returns the aggregate with the derivation count it came from', () => {
    const evaluation = evaluateRating(graph, query, { alpha: 1, delta: 1 });
    expect(evaluation).toMatchObject({ complete: true });
    expect(evaluation.value).toBeCloseTo(0.3665, 15);
    expect(evaluation.layers.map(({ distance, count }) => [distance, count])).toEqual([
      [0, 1],
      [1, 2],
      [2, 1],
      [4, 1],
    ]);
  });

  it('passes its limits to the search, and marks partial results', () => {
    const evaluation = evaluateRating(graph, query, { alpha: 1, delta: 1, maxDistance: 1 });
    expect(evaluation).toMatchObject({ searchedDistance: 1, complete: false });
    expect(evaluation.value).toBeCloseTo((0.2 + 0.61) / 2, 15);
  });

  it('is null for a target nothing connects the reviewer to', () => {
    expect(
      evaluateRating(graph, R(bob, content('nothing'), ''), { alpha: 0.5, delta: 0.5 }),
    ).toEqual({
      layers: [],
      searchedDistance: 0,
      complete: true,
      value: null,
    });
  });

  it('checks α and δ before searching', () => {
    expect(() => evaluateRating(graph, query, { alpha: 2, delta: 0.5 })).toThrow(
      'evaluateRating: alpha must be in [0, 1], not 2',
    );
    expect(() => evaluateRating(graph, query, { alpha: 0.5, delta: -1 })).toThrow(
      'evaluateRating: delta must be in [0, 1], not -1',
    );
  });
});

describe('passesThreshold — global visibility (§5.8)', () => {
  it('compares with an inclusive minimum by default, null counting as zero', () => {
    const table: [number, boolean][] = [
      [-1, true],
      [-0.5, true],
      [0, true],
      [0.25, false],
      [1, false],
    ];
    for (const [threshold, passes] of table) {
      expect(passesThreshold(null, threshold)).toBe(passes);
      expect(passesThreshold(0, threshold)).toBe(passes);
    }
    expect(passesThreshold(0.25, 0.25)).toBe(true);
    expect(passesThreshold(0.2499, 0.25)).toBe(false);
  });

  it('compares with an inclusive maximum, null counting as zero', () => {
    expect(passesThreshold(null, -0.25, '<=')).toBe(false);
    expect(passesThreshold(null, 0.25, '<=')).toBe(true);
    expect(passesThreshold(-0.25, -0.25, '<=')).toBe(true);
  });

  it('treats null as zero in exclusive comparisons too', () => {
    const cases: [ThresholdComparison, boolean][] = [
      ['>', false],
      ['<', false],
      ['>=', true],
      ['<=', true],
    ];
    for (const [comparison, passes] of cases) {
      expect(passesThreshold(null, 0, comparison)).toBe(passes);
      expect(passesThreshold(0, 0, comparison)).toBe(passes);
    }
    expect(passesThreshold(0.1, 0, '>')).toBe(true);
    expect(passesThreshold(-0.1, 0, '<')).toBe(true);
  });

  it('rejects thresholds outside [-1, 1]', () => {
    for (const threshold of [-1.5, 1.01, Number.NaN, Infinity]) {
      expect(() => passesThreshold(0.5, threshold)).toThrow(RangeError);
    }
  });

  it("decides a target's visibility from its root-category aggregate", () => {
    // Alice trusts Bob in `philosophy`, Bob likes a post there, and Alice
    // rates `philosophy` itself in the root category (§3.2 Rule 4, §5.8).
    const evaluate = (preference: number): number | null =>
      evaluateRating(
        graphOf([
          review(ALICE, bob, 'philosophy', 1),
          review(BOB, content('post'), 'philosophy', 0.5),
          review(ALICE, { kind: 'category', id: 'philosophy' }, '', preference),
        ]),
        R(alice, content('post'), ''),
        { alpha: 0.5, delta: 0.5 },
      ).value;
    expect(evaluate(0.8)).toBeCloseTo(0.4, 15);
    expect(passesThreshold(evaluate(0.8), 0.25)).toBe(true);
    expect(evaluate(-0.8)).toBeCloseTo(-0.4, 15);
    expect(passesThreshold(evaluate(-0.8), 0)).toBe(false);
    expect(passesThreshold(evaluate(-0.8), -0.25, '<=')).toBe(true);
  });
});
