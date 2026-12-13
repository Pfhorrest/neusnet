import {
  resolveIdentities,
  type IdentityResolver,
  type ResolvedIdentity,
} from '../identity/identity-resolution.js';
import { reviewId, type ReviewRecord, type ReviewTuple } from './review-record.js';

/**
 * Current-review selection (reviews.md §2.3–§2.4, identity.md §6.5): which
 * record is current for each logical review, given the records a client
 * holds and the identity history it has verified.
 */

/**
 * The state of a logical review that has a current record (§2.3). A review
 * with no eligible record has no state at all.
 *
 * - `active`: the record has a numerical value, a body, or both.
 * - `withdrawn`: the record has `value: null` and no body. It is kept as
 *   the newest state so that older content is not resurrected.
 */
export type ReviewState = 'active' | 'withdrawn';

/** The state a record gives its logical review when it is current (§2.3). */
export function reviewState(record: ReviewRecord): ReviewState {
  return record.value !== null || record.body !== undefined ? 'active' : 'withdrawn';
}

/**
 * Whether a current record forms a rating triangle for inference and
 * aggregation (§2.3): only a numerical value does, so a null-valued record
 * does not, whatever body it keeps.
 */
export function formsRatingTriangle(record: ReviewRecord): boolean {
  return record.value !== null;
}

/** The current record of one logical review. */
export interface CurrentReview {
  /** The review identifier, derived from the canonical tuple (§2.6). */
  id: string;
  /** The logical identity tuple, with the reviewer and any user target canonicalized (§2.3). */
  tuple: ReviewTuple;
  /** The current record, unmodified: records are taken whole, never merged. */
  record: ReviewRecord;
  state: ReviewState;
}

/**
 * A record signed by a credential that a recovery rotation has revoked in
 * the reviewer role (identity.md §6.5). It may be kept as historical
 * material, but it is never a current review.
 */
export interface RevokedReviewRecord {
  /** The identifier of the logical review it would belong to. */
  id: string;
  record: ReviewRecord;
  /**
   * Whether an eligible credential has a current record for the same
   * logical review. A client that tells the user about unseen historical
   * reviews from a retired credential tells them only about unrepresented
   * ones (§6.5).
   */
  represented: boolean;
}

/** The result of {@link selectCurrentReviews}. */
export interface ReviewSelection {
  /** The current record of each logical review, by review identifier. */
  current: Map<string, CurrentReview>;
  /** Records whose signer is revoked in the reviewer role, in input order. */
  revoked: RevokedReviewRecord[];
}

export interface SelectCurrentReviewsInput {
  /**
   * Review records, in the order they were encountered, whose shape and
   * signature the caller has already checked (`validateReviewRecord`,
   * `verifyReviewRecord`).
   */
  records: readonly ReviewRecord[];
  /** The verified identity history. Omit it when no identity has rotated. */
  identities?: IdentityResolver;
}

/**
 * Select the current record of each logical review (reviews.md §2.3).
 *
 * Records are grouped by logical review: the reviewer, and the target when
 * it is a user, resolve to their canonical identities, so records signed by
 * different credentials of one identity, or aimed at different credentials
 * of one user, are versions of the same review. Within a group:
 *
 * 1. Records signed by a credential revoked in the reviewer role are not
 *    eligible, whatever their timestamps (identity.md §6.5). They are
 *    returned in `revoked`.
 * 2. A record signed by a later credential in the chain takes precedence
 *    over one signed by an earlier credential, whatever their timestamps, so
 *    a successor's migrated record wins while keeping its original
 *    timestamp.
 * 3. Between records of the same credential, a strictly later timestamp
 *    wins. Equal timestamps establish no order, and the record encountered
 *    first is kept, as §2.3 allows.
 *
 * Visibility plays no part in precedence (§2.4): a newer private record is
 * current, and it suppresses sharing an older public one. Use
 * {@link shareableRecords} to decide what to send to peers.
 */
export function selectCurrentReviews(input: SelectCurrentReviewsInput): ReviewSelection {
  const identities = input.identities ?? resolveIdentities({ rotations: [] });
  const signers = new Map<string, ResolvedIdentity>();
  const signerOf = (credential: string): ResolvedIdentity => {
    let resolved = signers.get(credential);
    if (resolved === undefined) {
      resolved = identities.resolve(credential);
      signers.set(credential, resolved);
    }
    return resolved;
  };

  const chosen = new Map<string, { review: CurrentReview; rank: number }>();
  const revoked: { id: string; record: ReviewRecord }[] = [];
  for (const record of input.records) {
    const id = reviewId(record, identities.canonicalId);
    const signer = signerOf(record.reviewer);
    if (signer.revokedAsReviewer) {
      revoked.push({ id, record });
      continue;
    }
    const incumbent = chosen.get(id);
    if (incumbent !== undefined) {
      const later =
        signer.rank > incumbent.rank ||
        (signer.rank === incumbent.rank && record.timestamp > incumbent.review.record.timestamp);
      if (!later) continue;
    }
    const tuple: ReviewTuple = {
      reviewer: signer.canonicalId,
      target_type: record.target_type,
      target: record.target_type === 'user' ? identities.canonicalId(record.target) : record.target,
      dimension: record.dimension,
    };
    chosen.set(id, {
      review: { id, tuple, record, state: reviewState(record) },
      rank: signer.rank,
    });
  }

  const current = new Map([...chosen].map(([id, { review }]) => [id, review]));
  return {
    current,
    revoked: revoked.map(({ id, record }) => ({ id, record, represented: current.has(id) })),
  };
}

/**
 * The records a client may share with peers (reviews.md §2.4, §7): the
 * current record of each logical review, if it is public. A newer private
 * record is current, so the older public record it replaced is not shared
 * either; a public withdrawal is shared, so peers learn of it.
 */
export function shareableRecords(selection: ReviewSelection): ReviewRecord[] {
  return [...selection.current.values()]
    .filter(({ record }) => record.public)
    .map(({ record }) => record);
}
