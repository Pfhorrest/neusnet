import { isValidNid1 } from '../identity/keypair.js';
import { ROOT_CATEGORY, isCategoryIdentifier } from '../reviews/category.js';
import type { CurrentReview } from '../reviews/current-review.js';

/**
 * Rating triangles (reviews.md §1.4, §3.1): the reviewer, target, and
 * dimension of a numerical review, the graph entities that fill those roles,
 * and the premises that derivations start from: current numerical reviews
 * and the virtual root reviewer's synthetic triangles (§3.5, §4.3).
 */

/** A user node: a canonical user identity, or the virtual root reviewer Ω (§3.5). */
export type GraphUser = { kind: 'user'; id: string } | { kind: 'root-reviewer' };

/** An entity in the target role: a user node, content, or a category (§1.1, §3.1). */
export type GraphEntity =
  GraphUser | { kind: 'content'; id: string } | { kind: 'category'; id: string };

/**
 * The virtual root reviewer Ω (§3.5): a node of a client's local graph
 * computation, not a user identifier. It cannot sign or be published.
 */
export const ROOT_REVIEWER: Readonly<{ kind: 'root-reviewer' }> = Object.freeze({
  kind: 'root-reviewer',
});

/** The user node of a canonical user identity. */
export function graphUser(id: string): GraphUser {
  return { kind: 'user', id };
}

/**
 * A rating triangle R(r, t, d) (§3.1): a reviewer, a target, and a
 * dimension. Its strength is not part of it: each derivation of the
 * triangle has its own strength (§4.2).
 */
export interface RatingTriangle {
  reviewer: GraphUser;
  target: GraphEntity;
  /** A category identifier: the root category, an ordinary category, or a hash category. */
  dimension: string;
}

/** A string that identifies an entity, for use in maps and sets. */
export function entityKey(entity: GraphEntity): string {
  return entity.kind === 'root-reviewer' ? 'root-reviewer' : `${entity.kind}:${entity.id}`;
}

/** Whether two entities are the same graph node. */
export function sameEntity(a: GraphEntity, b: GraphEntity): boolean {
  return entityKey(a) === entityKey(b);
}

/** A string that identifies a triangle by its three roles, for use in maps and sets. */
export function triangleKey(triangle: RatingTriangle): string {
  return JSON.stringify([
    entityKey(triangle.reviewer),
    entityKey(triangle.target),
    triangle.dimension,
  ]);
}

/**
 * A leaf of a derivation (§4.3): a current review with a numerical value,
 * or a synthetic triangle of the virtual root reviewer.
 */
export type Premise = ReviewPremise | RootReviewerPremise;

/** A current numerical review as a premise. */
export interface ReviewPremise {
  kind: 'review';
  triangle: RatingTriangle;
  /** The review's value, which is its strength as a premise (§4.5). */
  strength: number;
  /** The current review: its identifier and signed record are the premise's provenance. */
  review: CurrentReview;
}

/** A synthetic triangle of the virtual root reviewer (§3.5): not a review record. */
export interface RootReviewerPremise {
  kind: 'root-reviewer';
  triangle: RatingTriangle;
  /** Synthetic premises have strength +1 (§3.5, §4.5). */
  strength: 1;
}

function triangleOf({ tuple }: CurrentReview): RatingTriangle {
  const reviewer = graphUser(tuple.reviewer);
  const { dimension } = tuple;
  switch (tuple.target_type) {
    case 'user':
      return { reviewer, target: graphUser(tuple.target), dimension };
    case 'content':
      return { reviewer, target: { kind: 'content', id: tuple.target }, dimension };
    case 'category':
      return { reviewer, target: { kind: 'category', id: tuple.target }, dimension };
  }
}

/**
 * The rating triangles of current reviews (§3.1): one premise for each
 * current review with a numerical value, whose strength is that value. A
 * null-valued review forms no triangle, whatever body it keeps (§4.6).
 *
 * Reviewers and user targets are the canonical identities that
 * `selectCurrentReviews` put in each review's tuple, so the credentials of
 * one logical user are one graph node.
 */
export function reviewPremises(reviews: Iterable<CurrentReview>): ReviewPremise[] {
  const premises: ReviewPremise[] = [];
  for (const review of reviews) {
    const { value } = review.record;
    if (value === null) continue;
    premises.push({ kind: 'review', triangle: triangleOf(review), strength: value, review });
  }
  return premises;
}

/** The users and dimensions a client knows (§3.5). */
export interface GraphParticipants {
  /** Canonical user identities. */
  users: Set<string>;
  /** Category identifiers usable as dimensions, always including the root category. */
  dimensions: Set<string>;
}

/**
 * The users and dimensions that current reviews make known (§3.5): their
 * reviewers and user targets, and their dimensions and category targets,
 * together with the root category. Reviews without a numerical value count
 * too: they are valid records.
 */
export function knownParticipants(reviews: Iterable<CurrentReview>): GraphParticipants {
  const users = new Set<string>();
  const dimensions = new Set<string>([ROOT_CATEGORY]);
  for (const { tuple } of reviews) {
    users.add(tuple.reviewer);
    dimensions.add(tuple.dimension);
    if (tuple.target_type === 'user') users.add(tuple.target);
    if (tuple.target_type === 'category') dimensions.add(tuple.target);
  }
  return { users, dimensions };
}

/** What {@link rootReviewerPremises} needs. */
export interface RootReviewerInput {
  /** The local user's canonical identity. */
  localUser: string;
  /** Other known users' canonical identities. The local user is always known. */
  users: Iterable<string>;
  /** Known dimensions. The root category is always known. */
  dimensions: Iterable<string>;
}

function synthetic(
  reviewer: GraphUser,
  target: GraphEntity,
  dimension: string,
): RootReviewerPremise {
  return { kind: 'root-reviewer', triangle: { reviewer, target, dimension }, strength: 1 };
}

/**
 * The virtual root reviewer's synthetic premises (§3.5): R(Ω, u, d; +1) for
 * every known user u in every known dimension d, and R(l, Ω, d; +1) for the
 * local user l in every known dimension. Other users' connections to Ω are
 * their own clients' business.
 *
 * @throws If a user is not a valid `nid1` identifier or a dimension is not a
 *   category identifier.
 */
export function rootReviewerPremises(input: RootReviewerInput): RootReviewerPremise[] {
  const users = new Set([input.localUser, ...input.users]);
  const dimensions = new Set([ROOT_CATEGORY, ...input.dimensions]);
  for (const user of users) {
    if (!isValidNid1(user)) {
      throw new Error(`rootReviewerPremises: ${JSON.stringify(user)} is not a user identifier`);
    }
  }
  for (const dimension of dimensions) {
    if (!isCategoryIdentifier(dimension)) {
      throw new Error(
        `rootReviewerPremises: ${JSON.stringify(dimension)} is not a category identifier`,
      );
    }
  }
  const premises: RootReviewerPremise[] = [];
  for (const dimension of dimensions) {
    for (const user of users) premises.push(synthetic(ROOT_REVIEWER, graphUser(user), dimension));
    premises.push(synthetic(graphUser(input.localUser), ROOT_REVIEWER, dimension));
  }
  return premises;
}
