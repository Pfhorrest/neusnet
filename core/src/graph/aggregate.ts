import {
  countDerivations,
  type DerivationCount,
  type DerivationSearchLimits,
  type DistanceLayer,
} from './derivation.js';
import type { ReviewGraph } from './review-graph.js';
import type { RatingTriangle } from './triangle.js';

/**
 * Aggregate ratings (reviews.md §5): the α/δ combination of every derivation
 * of a triangle, layer by distance layer, and the threshold comparisons that
 * decide global visibility (§5.8).
 */

/** The two aggregation parameters (§5.3), each in [0, 1]. */
export interface AggregationSettings {
  /** α: 0 sums the derivations in each distance layer, 1 averages them. */
  alpha: number;
  /** δ: the weight of each further distance layer; 0 counts only distance 0. */
  delta: number;
}

function checkUnitInterval(name: string, value: number): void {
  if (!Number.isFinite(value) || value < 0 || value > 1) {
    throw new RangeError(`${name} must be in [0, 1], not ${String(value)}`);
  }
}

/**
 * The aggregate of the derivations in some distance layers (§5.3), or null
 * when there is none to aggregate (§5.5):
 *
 * - `C_d = S_d / N_d^α` for each layer with `N_d > 0`;
 * - `M = max(N_d^(1 - α))` over those layers, zero-weight layers included;
 * - `A_d = C_d / M`, weighted by `w(0) = 1` and `w(d) = δ^d` for `d > 0`;
 * - `R = Σ w(d) A_d / Σ w(d)`, which is null when `Σ w(d)` is 0.
 *
 * Layers with no derivations are left out, so no power of 0 is taken.
 * Layers at the same distance are added together.
 *
 * @throws If α or δ is not in [0, 1], or a layer's distance is not a
 *   non-negative integer or its count is negative.
 */
export function aggregateLayers(
  layers: Iterable<DistanceLayer>,
  settings: AggregationSettings,
): number | null {
  const { alpha, delta } = settings;
  checkUnitInterval('aggregateLayers: alpha', alpha);
  checkUnitInterval('aggregateLayers: delta', delta);
  const represented = new Map<number, { count: number; sum: number }>();
  for (const { distance, count, sum } of layers) {
    if (!Number.isSafeInteger(distance) || distance < 0) {
      throw new RangeError(
        `aggregateLayers: distance must be a non-negative integer, not ${String(distance)}`,
      );
    }
    if (!(count >= 0)) {
      throw new RangeError(`aggregateLayers: count must not be negative, not ${String(count)}`);
    }
    if (count === 0) continue;
    const layer = represented.get(distance);
    if (layer) {
      layer.count += count;
      layer.sum += sum;
    } else {
      represented.set(distance, { count, sum });
    }
  }
  if (represented.size === 0) return null;

  let normalizer = 0;
  for (const { count } of represented.values()) {
    normalizer = Math.max(normalizer, count ** (1 - alpha));
  }
  let weighted = 0;
  let totalWeight = 0;
  for (const [distance, { count, sum }] of [...represented].sort(([a], [b]) => a - b)) {
    const weight = distance === 0 ? 1 : delta ** distance;
    weighted += weight * (sum / count ** alpha / normalizer);
    totalWeight += weight;
  }
  if (totalWeight === 0) return null;
  const aggregate = weighted / totalWeight;
  return aggregate === 0 ? 0 : aggregate;
}

/** Aggregation parameters and limits on the derivation search. */
export interface EvaluationSettings extends AggregationSettings, DerivationSearchLimits {}

/** An aggregate rating, with the derivation count it came from. */
export interface RatingEvaluation extends DerivationCount {
  /**
   * The aggregate (§5.3), or null when no derivation contributes (§5.5).
   * When the count is not complete, it is partial (§5.7).
   */
  value: number | null;
}

/**
 * Evaluates how a reviewer regards a target in a dimension (§5): the
 * aggregate of every derivation of the triangle in the graph, counted by
 * `countDerivations` within the settings' limits. The reviewer is usually
 * the local user, or the virtual root reviewer for an unpersonalized view.
 *
 * @throws As `aggregateLayers` and `countDerivations` do.
 */
export function evaluateRating(
  graph: ReviewGraph,
  triangle: RatingTriangle,
  settings: EvaluationSettings,
): RatingEvaluation {
  checkUnitInterval('evaluateRating: alpha', settings.alpha);
  checkUnitInterval('evaluateRating: delta', settings.delta);
  const count = countDerivations(graph, triangle, settings);
  return { ...count, value: aggregateLayers(count.layers, settings) };
}

/**
 * A threshold comparison (§5.8). The normative default is `'>='`, an
 * inclusive minimum; `'<='` is an inclusive maximum, and `'>'` and `'<'`
 * are the exclusive comparisons.
 */
export type ThresholdComparison = '>=' | '<=' | '>' | '<';

/**
 * Whether an aggregate passes a threshold (§5.8). For the comparison only, a
 * null aggregate counts as 0: it passes `>= 0` and `<= 0`, and fails `> 0`
 * and `< 0`. For global visibility, compare the target's aggregate in the
 * root category with the default `'>='`.
 *
 * @throws If the threshold is not in [-1, 1].
 */
export function passesThreshold(
  aggregate: number | null,
  threshold: number,
  comparison: ThresholdComparison = '>=',
): boolean {
  if (!Number.isFinite(threshold) || threshold < -1 || threshold > 1) {
    throw new RangeError(`passesThreshold: threshold must be in [-1, 1], not ${String(threshold)}`);
  }
  const value = aggregate ?? 0;
  switch (comparison) {
    case '>=':
      return value >= threshold;
    case '<=':
      return value <= threshold;
    case '>':
      return value > threshold;
    case '<':
      return value < threshold;
  }
}
