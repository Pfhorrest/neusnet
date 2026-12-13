import { describe, expect, it } from 'vitest';
import { createIdentityDocument } from '../../src/identity/identity-document.js';
import { resolveIdentities } from '../../src/identity/identity-resolution.js';
import { encodeNid1, generateKeypair, type Keypair } from '../../src/identity/keypair.js';
import { hashRecoveryPolicy, normalizeRecoveryPolicy } from '../../src/identity/recovery-policy.js';
import { createRecoveryRotation, createStandardRotation } from '../../src/identity/rotation.js';
import {
  formsRatingTriangle,
  reviewState,
  selectCurrentReviews,
  shareableRecords,
  type ReviewSelection,
} from '../../src/reviews/current-review.js';
import {
  createReviewRecord,
  reviewId,
  type CreateReviewInput,
  type ReviewRecord,
} from '../../src/reviews/review-record.js';

const key = (n: number): Keypair => generateKeypair(new Uint8Array(32).fill(n));
const id = (k: Keypair): string => encodeNid1(k.publicKey);
const A = key(101);
const B = key(102);
const C = key(103);
const BOB = key(104);
const RECOVERY = key(105);
const E = key(106);
const T = 1_700_000_000;

function review(signer: Keypair, fields: Partial<CreateReviewInput> = {}): ReviewRecord {
  return createReviewRecord(
    {
      target_type: 'content',
      target: 'https://example.com/a',
      dimension: '',
      value: 0.5,
      timestamp: T,
      public: true,
      ...fields,
    },
    signer.secretKey,
  );
}

function standard(
  from: Keypair,
  to: Keypair,
  timestamp = T,
): ReturnType<typeof createStandardRotation> {
  return createStandardRotation({ timestamp }, from.secretKey, to.secretKey);
}

/** A's identity with RECOVERY registered, recovered to `to` (identity.md §6.3). */
function recoveredTo(to: Keypair): Parameters<typeof resolveIdentities>[0] {
  const policy = normalizeRecoveryPolicy({ recovery_keys: [id(RECOVERY)] });
  return {
    rotations: [
      createRecoveryRotation(
        { old_id: id(A), recovery_policy: hashRecoveryPolicy(id(A), policy), timestamp: T + 500 },
        [RECOVERY.secretKey],
        to.secretKey,
      ),
    ],
    documents: [
      createIdentityDocument(
        { id: id(A), timestamp: T - 1000, recovery_keys: [id(RECOVERY)] },
        A.secretKey,
      ),
    ],
  };
}

function currentRecords(selection: ReviewSelection): ReviewRecord[] {
  return [...selection.current.values()].map(({ record }) => record);
}

describe('reviewState and formsRatingTriangle — the states of a review (reviews.md §2.3)', () => {
  it('treats a numerical value, a body, or both as active', () => {
    expect(reviewState(review(A))).toBe('active');
    expect(reviewState(review(A, { value: 0 }))).toBe('active');
    expect(reviewState(review(A, { value: null, body: 'kept' }))).toBe('active');
  });

  it('treats a null value without a body as a withdrawal', () => {
    expect(reviewState(review(A, { value: null }))).toBe('withdrawn');
  });

  it('forms a rating triangle only from a numerical value, zero included', () => {
    expect(formsRatingTriangle(review(A, { value: 0 }))).toBe(true);
    expect(formsRatingTriangle(review(A, { value: null, body: 'kept' }))).toBe(false);
  });
});

describe('selectCurrentReviews — records of one credential', () => {
  it('takes the strictly later timestamp, in either order', () => {
    const older = review(A);
    const newer = review(A, { value: -0.5, timestamp: T + 10 });
    for (const records of [
      [older, newer],
      [newer, older],
    ]) {
      expect(currentRecords(selectCurrentReviews({ records }))).toEqual([newer]);
    }
  });

  it('keeps the record encountered first when timestamps are equal', () => {
    const first = review(A);
    const second = review(A, { value: -0.5 });
    expect(currentRecords(selectCurrentReviews({ records: [first, second] }))).toEqual([first]);
    expect(currentRecords(selectCurrentReviews({ records: [second, first] }))).toEqual([second]);
  });

  it('takes records whole: a newer record without a body drops the body', () => {
    const withBody = review(A, { body: 'Because.' });
    const without = review(A, { timestamp: T + 10 });
    const [current] = currentRecords(selectCurrentReviews({ records: [withBody, without] }));
    expect(current).not.toHaveProperty('body');
  });

  it('keeps different targets and dimensions apart', () => {
    const records = [
      review(A),
      review(A, { dimension: 'funny' }),
      review(A, { target: 'https://example.com/b' }),
      review(BOB),
    ];
    expect(selectCurrentReviews({ records }).current.size).toBe(4);
  });

  it('keys each current review by its review identifier', () => {
    const record = review(A, { dimension: 'funny' });
    const [entry] = selectCurrentReviews({ records: [record] }).current;
    expect(entry?.[0]).toBe(reviewId(record));
    expect(entry?.[1]).toMatchObject({ id: reviewId(record), record, state: 'active' });
  });
});

describe('selectCurrentReviews — credential precedence after a standard rotation (§2.3)', () => {
  const identities = resolveIdentities({ rotations: [standard(A, B, T + 200)] });

  it("lets a successor's migrated record win while keeping its original timestamp", () => {
    const predecessors = review(A, { timestamp: T + 100 });
    const migrated = review(B, { value: 0.9, timestamp: T });
    for (const records of [
      [predecessors, migrated],
      [migrated, predecessors],
    ]) {
      const selection = selectCurrentReviews({ records, identities });
      expect(currentRecords(selection)).toEqual([migrated]);
      const current = selection.current.get(reviewId(predecessors, identities.canonicalId));
      expect(current?.tuple.reviewer).toBe(id(A));
    }
  });

  it("keeps a predecessor's latest record while the successor has issued none", () => {
    const older = review(A);
    const latest = review(A, { timestamp: T + 300 });
    const selection = selectCurrentReviews({ records: [older, latest], identities });
    expect(currentRecords(selection)).toEqual([latest]);
    expect(selection.revoked).toEqual([]);
  });

  it('follows a longer chain to the latest credential that has issued a version', () => {
    const chain = resolveIdentities({ rotations: [standard(A, B), standard(B, C, T + 10)] });
    const fromA = review(A, { timestamp: T + 50 });
    const fromB = review(B, { timestamp: T + 10 });
    expect(
      currentRecords(selectCurrentReviews({ records: [fromB, fromA], identities: chain })),
    ).toEqual([fromB]);
  });
});

describe('selectCurrentReviews — recovery revokes predecessors as reviewers (identity.md §6.5)', () => {
  const identities = resolveIdentities(recoveredTo(B));

  it('never accepts a revoked credential’s record, whatever its timestamp', () => {
    const late = review(A, { dimension: 'funny', timestamp: T + 9999 });
    const selection = selectCurrentReviews({ records: [late], identities });
    expect(selection.current.size).toBe(0);
    expect(selection.revoked).toEqual([
      { id: reviewId(late, identities.canonicalId), record: late, represented: false },
    ]);
  });

  it('classifies a revoked record as represented when a successor-signed version is current', () => {
    const old = review(A);
    const reissued = review(B);
    const late = review(A, { dimension: 'funny', timestamp: T + 9999 });
    const selection = selectCurrentReviews({ records: [old, late, reissued], identities });
    expect(currentRecords(selection)).toEqual([reissued]);
    expect(selection.revoked.map(({ record, represented }) => [record, represented])).toEqual([
      [old, true],
      [late, false],
    ]);
  });

  it('still resolves a revoked credential as the target of others’ reviews', () => {
    const ofOldId = review(BOB, { target_type: 'user', target: id(A) });
    const ofNewId = review(BOB, {
      target_type: 'user',
      target: id(B),
      value: -1,
      timestamp: T + 10,
    });
    const selection = selectCurrentReviews({ records: [ofOldId, ofNewId], identities });
    expect(currentRecords(selection)).toEqual([ofNewId]);
    expect([...selection.current.values()][0]?.tuple.target).toBe(id(A));
  });

  it('does not attribute a losing branch’s records to the recovered identity (identity.md §6.1)', () => {
    const contest = recoveredTo(B);
    const withHijack = resolveIdentities({
      ...contest,
      rotations: [...contest.rotations, standard(A, E, T + 600)],
    });
    const fromHijacker = review(E);
    const selection = selectCurrentReviews({ records: [fromHijacker], identities: withHijack });
    expect([...selection.current.values()][0]?.tuple.reviewer).toBe(id(E));
  });
});

describe('selectCurrentReviews — user targets (§2.3)', () => {
  const identities = resolveIdentities({ rotations: [standard(A, B)] });

  it('treats reviews of a predecessor and of its successor as one review', () => {
    const ofA = review(BOB, { target_type: 'user', target: id(A) });
    const ofB = review(BOB, { target_type: 'user', target: id(B), timestamp: T + 10 });
    const selection = selectCurrentReviews({ records: [ofA, ofB], identities });
    expect(currentRecords(selection)).toEqual([ofB]);
  });

  it('does not canonicalize a content target that happens to look like a user identifier', () => {
    const records = [
      review(BOB, { target: id(A) }),
      review(BOB, { target: id(B), timestamp: T + 10 }),
    ];
    expect(selectCurrentReviews({ records, identities }).current.size).toBe(2);
  });
});

describe('visibility and sharing (§2.4)', () => {
  it('lets a newer private record suppress sharing the older public one', () => {
    const shared = review(A);
    const hidden = review(A, { value: -1, timestamp: T + 10, public: false });
    const selection = selectCurrentReviews({ records: [shared, hidden] });
    expect(currentRecords(selection)).toEqual([hidden]);
    expect(shareableRecords(selection)).toEqual([]);
  });

  it('does not let a public record win over a newer private one merely by being public', () => {
    const hidden = review(A, { timestamp: T + 10, public: false });
    const shared = review(A, { value: -1 });
    expect(currentRecords(selectCurrentReviews({ records: [hidden, shared] }))).toEqual([hidden]);
  });

  it('shares a public withdrawal so peers can learn of it', () => {
    const shared = review(A, { body: 'Because.' });
    const withdrawal = review(A, { value: null, timestamp: T + 10 });
    const selection = selectCurrentReviews({ records: [shared, withdrawal] });
    expect([...selection.current.values()][0]?.state).toBe('withdrawn');
    expect(shareableRecords(selection)).toEqual([withdrawal]);
  });

  it('shares again once a later public record follows the private one', () => {
    const records = [
      review(A),
      review(A, { timestamp: T + 10, public: false }),
      review(A, { value: 1, timestamp: T + 20 }),
    ];
    expect(shareableRecords(selectCurrentReviews({ records }))).toEqual([records[2]]);
  });
});
