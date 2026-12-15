import { sameEntity, triangleKey, type RatingTriangle } from './triangle.js';

/**
 * The four inference rules of reviews.md §3.2. Each combines two rating
 * triangles that share two entities in the required roles and infers one or
 * two triangles. No other pair of triangles infers anything (§3.2, "No
 * Other Pairwise Inferences"): in particular, there is no target-to-target
 * inference.
 *
 * The rules decide which triangles follow. The strength of an inferred
 * triangle is the product of its inputs' strengths (§3.3); each derivation
 * carries its own (see `derivation.ts`).
 */

/** One of the four inference rules (§3.2). */
export type InferenceRule =
  /** Rule 1: user affinity through a shared target and dimension. */
  | 'user-affinity'
  /** Rule 2: category affinity through a shared user and target. */
  | 'category-affinity'
  /** Rule 3: transitivity through a user. */
  | 'user-transitivity'
  /** Rule 4: transitivity through a category. */
  | 'category-transitivity';

/**
 * One application of a rule that infers one triangle. The inputs are in the
 * order the rule names them, read from the result: for Rules 1 and 2, the
 * first input is the result's reviewer's rating (Rule 1) or the rating in
 * the result's target category (Rule 2).
 */
export interface Inference {
  rule: InferenceRule;
  inputs: readonly [RatingTriangle, RatingTriangle];
  result: RatingTriangle;
}

/**
 * Rule 1, user affinity through a shared target and dimension (§3.2):
 * R(u1, t, d; a) and R(u2, t, d; b), where u1 and u2 are different users,
 * infer R(u1, u2, d; a × b) and R(u2, u1, d; a × b). The virtual root
 * reviewer counts as a user (§3.5).
 *
 * @returns The two inferred triangles, or none if the rule does not apply.
 */
export function inferUserAffinity(first: RatingTriangle, second: RatingTriangle): RatingTriangle[] {
  if (
    first.dimension !== second.dimension ||
    !sameEntity(first.target, second.target) ||
    sameEntity(first.reviewer, second.reviewer)
  ) {
    return [];
  }
  const { dimension } = first;
  return [
    { reviewer: first.reviewer, target: second.reviewer, dimension },
    { reviewer: second.reviewer, target: first.reviewer, dimension },
  ];
}

/**
 * Rule 2, category affinity through a shared user and target (§3.2):
 * R(r, t, c1; a) and R(r, t, c2; b), where c1 and c2 are different
 * categories, infer R(r, c1, c2; a × b) and R(r, c2, c1; a × b). The root
 * category takes part like any other.
 *
 * @returns The two inferred triangles, or none if the rule does not apply.
 */
export function inferCategoryAffinity(
  first: RatingTriangle,
  second: RatingTriangle,
): RatingTriangle[] {
  if (
    first.dimension === second.dimension ||
    !sameEntity(first.reviewer, second.reviewer) ||
    !sameEntity(first.target, second.target)
  ) {
    return [];
  }
  const { reviewer } = first;
  return [
    { reviewer, target: { kind: 'category', id: first.dimension }, dimension: second.dimension },
    { reviewer, target: { kind: 'category', id: second.dimension }, dimension: first.dimension },
  ];
}

/**
 * Rule 3, transitivity through a user (§3.2): R(u1, u2, d; a) and
 * R(u2, t, d; b) infer R(u1, t, d; a × b). The rule is directed: the first
 * triangle must be the relationship with the user u2, whose own rating is
 * the second, in the same dimension.
 *
 * @returns The inferred triangle, or none if the rule does not apply.
 */
export function inferThroughUser(
  relationship: RatingTriangle,
  rating: RatingTriangle,
): RatingTriangle[] {
  if (
    relationship.dimension !== rating.dimension ||
    !sameEntity(relationship.target, rating.reviewer)
  ) {
    return [];
  }
  return [{ reviewer: relationship.reviewer, target: rating.target, dimension: rating.dimension }];
}

/**
 * Rule 4, transitivity through a category (§3.2): R(r, t, c1; a) and
 * R(r, c1, c2; b) infer R(r, t, c2; a × b). The rule is directed: the first
 * triangle is the rating in c1, and the second is the same reviewer's
 * rating of the category c1 in c2.
 *
 * @returns The inferred triangle, or none if the rule does not apply.
 */
export function inferThroughCategory(
  rating: RatingTriangle,
  relationship: RatingTriangle,
): RatingTriangle[] {
  if (
    !sameEntity(rating.reviewer, relationship.reviewer) ||
    relationship.target.kind !== 'category' ||
    relationship.target.id !== rating.dimension
  ) {
    return [];
  }
  return [{ reviewer: rating.reviewer, target: rating.target, dimension: relationship.dimension }];
}

const RULES: readonly (readonly [
  InferenceRule,
  (first: RatingTriangle, second: RatingTriangle) => RatingTriangle[],
])[] = [
  ['user-affinity', inferUserAffinity],
  ['category-affinity', inferCategoryAffinity],
  ['user-transitivity', inferThroughUser],
  ['category-transitivity', inferThroughCategory],
];

/**
 * Every inference from the two triangles `a` and `b` (§3.2), each inferring
 * one triangle. Rules 3 and 4 are tried with the operands either way round,
 * since they are directed. Rules 1 and 2 infer two triangles from one pair;
 * each is listed with the inputs in its own order, and swapping the operands
 * of these symmetric rules gives the same two inferences, not new ones
 * (§4.3).
 */
export function inferences(a: RatingTriangle, b: RatingTriangle): Inference[] {
  const found: Inference[] = [];
  const orders =
    triangleKey(a) === triangleKey(b) ? [[a, b] as const] : [[a, b] as const, [b, a] as const];
  for (const [rule, infer] of RULES) {
    for (const inputs of orders) {
      // The first result of a symmetric rule is the one its first input belongs to.
      const [result] = infer(...inputs);
      if (result) found.push({ rule, inputs, result });
    }
  }
  return found;
}
