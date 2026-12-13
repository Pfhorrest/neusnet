import { describe, expect, it } from 'vitest';
import { canonicalizeJson } from '../../src/canonicalization/jcs.js';
import {
  createIdentityDocument,
  type CreateIdentityDocumentInput,
  type IdentityDocument,
} from '../../src/identity/identity-document.js';
import { encodeNid1, generateKeypair, type Keypair } from '../../src/identity/keypair.js';
import {
  EMPTY_RECOVERY_POLICY,
  countRecoveryPolicySignatures,
  hashRecoveryPolicy,
  normalizeRecoveryPolicy,
  recoveryPolicyChangePayload,
  recoveryPolicyOf,
  resolveRecoveryPolicyHistory,
  signRecoveryPolicyChange,
  type RecoveryPolicy,
  type RecoveryPolicyHistory,
} from '../../src/identity/recovery-policy.js';

const key = (n: number): Keypair => generateKeypair(new Uint8Array(32).fill(n));
const id = (kp: Keypair): string => encodeNid1(kp.publicKey);

const OWNER = key(71);
const SUCCESSOR = key(72);
const R3 = key(73);
const R4 = key(74);
const R5 = key(75);
const STRANGER = key(76);

// Printed from the keys above and pinned, so the hash vectors below are
// checked against identifiers that do not depend on this test's own code.
const OWNER_ID = 'nid1GFKfRLPKHYRyARLSTc4p94vukKPMFAkSrQT5j55WYoy2';
const R3_ID = 'nid192CudvFbL7Tyw2RkWC7NU1ehdNBSjy8FEG1TsJaN8wgz';
const R4_ID = 'nid14ap9kAPdHiV82d8D73mrtEgwGxBbUxJgyFr1fRGLhide';
const R5_ID = id(R5);
const STRANGER_ID = id(STRANGER);

const T = 1_700_000_000;

describe('test fixtures', () => {
  it('derive the pinned identifiers', () => {
    expect(id(OWNER)).toBe(OWNER_ID);
    expect(id(R3)).toBe(R3_ID);
    expect(id(R4)).toBe(R4_ID);
  });
});

describe('normalizeRecoveryPolicy (identity.md §5.2, §6.2)', () => {
  it('sorts the keys and defaults the threshold to 1 when keys are present', () => {
    expect(normalizeRecoveryPolicy({ recovery_keys: [R3_ID, R4_ID] })).toEqual({
      recovery_keys: [R4_ID, R3_ID],
      recovery_threshold: 1,
    });
  });

  it('represents no keys as the empty policy, with effective threshold 0', () => {
    expect(normalizeRecoveryPolicy({})).toEqual(EMPTY_RECOVERY_POLICY);
    expect(normalizeRecoveryPolicy({ recovery_keys: [] })).toEqual(EMPTY_RECOVERY_POLICY);
    expect(normalizeRecoveryPolicy({ recovery_keys: [], recovery_threshold: 0 })).toEqual(
      EMPTY_RECOVERY_POLICY,
    );
    expect(EMPTY_RECOVERY_POLICY).toEqual({ recovery_keys: [], recovery_threshold: 0 });
  });

  it.each([
    ['a positive threshold with no keys', { recovery_threshold: 1 }],
    ['a threshold of 0 with keys', { recovery_keys: [R3_ID], recovery_threshold: 0 }],
    ['a threshold above the key count', { recovery_keys: [R3_ID], recovery_threshold: 2 }],
    ['a fractional threshold', { recovery_keys: [R3_ID, R4_ID], recovery_threshold: 1.5 }],
    ['a repeated key', { recovery_keys: [R3_ID, R3_ID] }],
    ['a key that is not a nid1 identifier', { recovery_keys: ['did:plc:abc'] }],
  ])('rejects %s', (_why, input) => {
    expect(() => normalizeRecoveryPolicy(input)).toThrow();
  });
});

describe('recoveryPolicyOf', () => {
  it('reads the effective policy an identity document declares', () => {
    const base = { neusnet_version: 1 as const, type: 'identity' as const, id: OWNER_ID };
    expect(recoveryPolicyOf({ ...base, timestamp: T })).toEqual(EMPTY_RECOVERY_POLICY);
    expect(recoveryPolicyOf({ ...base, timestamp: T, recovery_keys: [R4_ID, R3_ID] })).toEqual({
      recovery_keys: [R4_ID, R3_ID],
      recovery_threshold: 1,
    });
  });
});

describe('hashRecoveryPolicy (identity.md §6.2)', () => {
  // Known answers computed independently in Python: SHA-256 over
  // "neusnet-recovery-policy-v1\0" and the JCS form of
  // {"identity", "recovery_keys", "recovery_threshold"}.
  it.each([
    [[], 0, 'sha256:58d194fbf70e92d840afbefa7892fe33be7298dc436661a40e9542848d54947f'],
    [[R3_ID], 1, 'sha256:1907fd7a06e3bb0616dfc02daf5c1d120ac34d4245a6596ed0aac40e47851c33'],
    [[R4_ID, R3_ID], 1, 'sha256:022da2db46a5badf95609e4ee8007168d2790519e9aae42689a1081b5a5809e9'],
    [[R4_ID, R3_ID], 2, 'sha256:5c691fe90bc08f31dc03dc5f24108852fc40eab82a808566206f5e25d81345e8'],
  ])('keys %j, threshold %d', (recovery_keys, recovery_threshold, expected) => {
    expect(hashRecoveryPolicy(OWNER_ID, { recovery_keys, recovery_threshold })).toBe(expected);
  });

  it('hashes the empty policy with an empty key array and threshold 0', () => {
    expect(hashRecoveryPolicy(OWNER_ID, EMPTY_RECOVERY_POLICY)).toBe(
      'sha256:58d194fbf70e92d840afbefa7892fe33be7298dc436661a40e9542848d54947f',
    );
  });

  it('treats the keys as a set: their order does not change the hash', () => {
    expect(
      hashRecoveryPolicy(OWNER_ID, { recovery_keys: [R3_ID, R4_ID], recovery_threshold: 2 }),
    ).toBe(hashRecoveryPolicy(OWNER_ID, { recovery_keys: [R4_ID, R3_ID], recovery_threshold: 2 }));
  });

  it('binds the hash to the logical identity', () => {
    const policy = { recovery_keys: [R3_ID], recovery_threshold: 1 };
    expect(hashRecoveryPolicy(OWNER_ID, policy)).not.toBe(hashRecoveryPolicy(STRANGER_ID, policy));
  });

  it('rejects an invalid policy rather than hashing it', () => {
    expect(() =>
      hashRecoveryPolicy(OWNER_ID, { recovery_keys: [R3_ID], recovery_threshold: 2 }),
    ).toThrow();
  });
});

describe('recovery-policy change payload and signatures (identity.md §6.2)', () => {
  const previousHash = 'sha256:' + 'ab'.repeat(32);
  const payload = recoveryPolicyChangePayload({
    identity: OWNER_ID,
    previous_policy_hash: previousHash,
    policy: { recovery_keys: [R3_ID, R4_ID], recovery_threshold: 2 },
    timestamp: T,
  });

  it('builds the specified payload, with the new policy normalized', () => {
    // Expected JCS form computed independently in Python.
    expect(canonicalizeJson(payload)).toBe(
      `{"identity":"${OWNER_ID}","neusnet_version":1,"previous_policy_hash":"${previousHash}",` +
        `"recovery_keys":["${R4_ID}","${R3_ID}"],"recovery_threshold":2,"timestamp":1700000000,` +
        '"type":"recovery_policy_change"}',
    );
  });

  it('rejects a malformed previous-policy hash or timestamp', () => {
    const base = { identity: OWNER_ID, policy: EMPTY_RECOVERY_POLICY, timestamp: T };
    expect(() =>
      recoveryPolicyChangePayload({ ...base, previous_policy_hash: 'sha256:xyz' }),
    ).toThrow();
    expect(() =>
      recoveryPolicyChangePayload({ ...base, previous_policy_hash: previousHash, timestamp: 1.5 }),
    ).toThrow();
  });

  it('counts each authorized key with a valid signature once', () => {
    const r3 = signRecoveryPolicyChange(payload, R3.secretKey);
    const r4 = signRecoveryPolicyChange(payload, R4.secretKey);
    expect(r3.recovery_key).toBe(R3_ID);
    const authorized = [R3_ID, R4_ID];
    expect(countRecoveryPolicySignatures(payload, [r3, r4], authorized)).toBe(2);
    expect(countRecoveryPolicySignatures(payload, [r3, r3, r3], authorized)).toBe(1);
  });

  it('ignores keys that are not authorized and signatures that do not verify', () => {
    const r3 = signRecoveryPolicyChange(payload, R3.secretKey);
    const stranger = signRecoveryPolicyChange(payload, STRANGER.secretKey);
    const forged = { recovery_key: R4_ID, signature: r3.signature };
    expect(countRecoveryPolicySignatures(payload, [r3, stranger, forged], [R3_ID, R4_ID])).toBe(1);
  });

  it('binds each signature to the whole payload, including its timestamp', () => {
    const r3 = signRecoveryPolicyChange(payload, R3.secretKey);
    const later = { ...payload, timestamp: T + 1 };
    expect(countRecoveryPolicySignatures(later, [r3], [R3_ID])).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// Policy history (identity.md §5.3, §6.2)
// ---------------------------------------------------------------------------

type PolicyFields = Pick<CreateIdentityDocumentInput, 'recovery_keys' | 'recovery_threshold'>;

function document(
  signer: Keypair,
  timestamp: number,
  fields: Omit<CreateIdentityDocumentInput, 'id' | 'timestamp'> = {},
): IdentityDocument {
  return createIdentityDocument({ id: id(signer), timestamp, ...fields }, signer.secretKey);
}

/** A document changing `from` to `to`, signed by `signer` and authorized by `quorum`. */
function change(
  signer: Keypair,
  timestamp: number,
  from: PolicyFields,
  to: PolicyFields,
  quorum: readonly Keypair[],
  extra: Omit<CreateIdentityDocumentInput, 'id' | 'timestamp'> = {},
): IdentityDocument {
  const previous = hashRecoveryPolicy(OWNER_ID, normalizeRecoveryPolicy(from));
  const payload = recoveryPolicyChangePayload({
    identity: OWNER_ID,
    previous_policy_hash: previous,
    policy: normalizeRecoveryPolicy(to),
    timestamp,
  });
  const signatures = quorum.map((k) => signRecoveryPolicyChange(payload, k.secretKey));
  return document(signer, timestamp, {
    ...extra,
    ...to,
    recovery_policy_previous_hash: previous,
    ...(signatures.length > 0 ? { recovery_policy_signatures: signatures } : {}),
  });
}

const ONE_KEY: PolicyFields = { recovery_keys: [R3_ID] };
const TWO_KEYS_BOTH: PolicyFields = { recovery_keys: [R3_ID, R4_ID], recovery_threshold: 2 };
const OTHER_KEY: PolicyFields = { recovery_keys: [R5_ID] };
const EMPTY: PolicyFields = {};

function resolve(
  documents: readonly IdentityDocument[],
  credentials = [OWNER_ID],
): RecoveryPolicyHistory {
  return resolveRecoveryPolicyHistory({ identity: OWNER_ID, credentials, documents });
}

function acceptedPolicy(
  documents: readonly IdentityDocument[],
  credentials = [OWNER_ID],
): RecoveryPolicy {
  const history = resolve(documents, credentials);
  if (history.status !== 'accepted') throw new Error(`expected accepted, got ${history.status}`);
  return history.policy;
}

describe('resolveRecoveryPolicyHistory — establishing a policy', () => {
  it('reports no history when there are no documents', () => {
    expect(resolve([])).toEqual({ status: 'none' });
  });

  it('accepts the first document’s policy on the primary signature alone', () => {
    const history = resolve([document(OWNER, T, ONE_KEY)]);
    expect(history).toMatchObject({
      status: 'accepted',
      policy: { recovery_keys: [R3_ID], recovery_threshold: 1 },
      hash: hashRecoveryPolicy(OWNER_ID, normalizeRecoveryPolicy(ONE_KEY)),
    });
  });

  it('treats a first document without recovery fields as establishing the empty policy', () => {
    expect(acceptedPolicy([document(OWNER, T)])).toEqual(EMPTY_RECOVERY_POLICY);
  });

  it('keeps the policy when later documents leave it unchanged', () => {
    const history = resolve([
      document(OWNER, T, ONE_KEY),
      document(OWNER, T + 10, { ...ONE_KEY, display_name: 'Alice' }),
    ]);
    expect(history).toMatchObject({ status: 'accepted', rejected: [] });
  });

  it('cannot establish the history when the earliest known document refers to an earlier policy', () => {
    const history = resolve([change(OWNER, T + 10, ONE_KEY, OTHER_KEY, [R3])]);
    expect(history.status).toBe('unverified');
  });

  it('treats different first documents with the same timestamp as contested', () => {
    const history = resolve([document(OWNER, T, ONE_KEY), document(OWNER, T, OTHER_KEY)]);
    expect(history.status).toBe('contested');
  });
});

describe('resolveRecoveryPolicyHistory — changes from a nonempty policy', () => {
  it('accepts a change authorized by the previous policy’s quorum', () => {
    const docs = [document(OWNER, T, ONE_KEY), change(OWNER, T + 10, ONE_KEY, OTHER_KEY, [R3])];
    expect(acceptedPolicy(docs)).toEqual(normalizeRecoveryPolicy(OTHER_KEY));
  });

  it('requires the previous threshold, not the new one', () => {
    const start = document(OWNER, T, TWO_KEYS_BOTH);
    const halfSigned = change(OWNER, T + 10, TWO_KEYS_BOTH, ONE_KEY, [R3]);
    const history = resolve([start, halfSigned]);
    expect(history).toMatchObject({
      status: 'accepted',
      policy: normalizeRecoveryPolicy(TWO_KEYS_BOTH),
      rejected: [{ reason: 'insufficient-recovery-signatures' }],
    });
    const fullySigned = change(OWNER, T + 10, TWO_KEYS_BOTH, ONE_KEY, [R3, R4]);
    expect(acceptedPolicy([start, fullySigned])).toEqual(normalizeRecoveryPolicy(ONE_KEY));
  });

  it('does not let a newly added key authorize its own addition', () => {
    const docs = [
      document(OWNER, T, ONE_KEY),
      change(OWNER, T + 10, ONE_KEY, { recovery_keys: [R3_ID, R4_ID] }, [R4]),
    ];
    expect(acceptedPolicy(docs)).toEqual(normalizeRecoveryPolicy(ONE_KEY));
  });

  it('retains the previous policy when a change carries no recovery signatures at all', () => {
    const unsigned = document(OWNER, T + 10, {
      ...OTHER_KEY,
      recovery_policy_previous_hash: hashRecoveryPolicy(OWNER_ID, normalizeRecoveryPolicy(ONE_KEY)),
    });
    expect(resolve([document(OWNER, T, ONE_KEY), unsigned])).toMatchObject({
      status: 'accepted',
      policy: normalizeRecoveryPolicy(ONE_KEY),
      rejected: [{ reason: 'missing-recovery-signatures' }],
    });
  });

  it('retains the previous policy when a change omits the previous-policy hash', () => {
    expect(
      resolve([document(OWNER, T, ONE_KEY), document(OWNER, T + 10, OTHER_KEY)]),
    ).toMatchObject({
      status: 'accepted',
      policy: normalizeRecoveryPolicy(ONE_KEY),
      rejected: [{ reason: 'missing-previous-hash' }],
    });
  });

  it('retains the previous policy when a change names a policy it does not know', () => {
    const docs = [document(OWNER, T, ONE_KEY), change(OWNER, T + 10, OTHER_KEY, EMPTY, [R5])];
    expect(resolve(docs)).toMatchObject({
      status: 'accepted',
      policy: normalizeRecoveryPolicy(ONE_KEY),
      rejected: [{ reason: 'unknown-previous-policy' }],
    });
  });

  it('requires the quorum even to remove every recovery key', () => {
    const start = document(OWNER, T, ONE_KEY);
    expect(acceptedPolicy([start, change(OWNER, T + 10, ONE_KEY, EMPTY, [])])).toEqual(
      normalizeRecoveryPolicy(ONE_KEY),
    );
    expect(acceptedPolicy([start, change(OWNER, T + 10, ONE_KEY, EMPTY, [R3])])).toEqual(
      EMPTY_RECOVERY_POLICY,
    );
  });

  it('binds the recovery signatures to the document’s timestamp', () => {
    const signedForLater = change(OWNER, T + 20, ONE_KEY, OTHER_KEY, [R3]);
    const replayedEarlier = document(OWNER, T + 10, {
      ...OTHER_KEY,
      recovery_policy_previous_hash: signedForLater.recovery_policy_previous_hash!,
      recovery_policy_signatures: signedForLater.recovery_policy_signatures!,
    });
    expect(acceptedPolicy([document(OWNER, T, ONE_KEY), replayedEarlier])).toEqual(
      normalizeRecoveryPolicy(ONE_KEY),
    );
  });
});

describe('resolveRecoveryPolicyHistory — the empty policy is reversible (identity.md §6.2)', () => {
  it('lets the primary credential alone re-establish a policy, linked to the empty policy', () => {
    const docs = [
      document(OWNER, T, ONE_KEY),
      change(OWNER, T + 10, ONE_KEY, EMPTY, [R3]),
      change(OWNER, T + 20, EMPTY, OTHER_KEY, []),
    ];
    expect(acceptedPolicy(docs)).toEqual(normalizeRecoveryPolicy(OTHER_KEY));
  });

  it('accepts a change from an initial empty policy with the previous-policy hash and no signatures', () => {
    const docs = [document(OWNER, T), change(OWNER, T + 10, EMPTY, ONE_KEY, [])];
    expect(acceptedPolicy(docs)).toEqual(normalizeRecoveryPolicy(ONE_KEY));
  });

  it('still requires the previous-policy hash when the previous policy was empty', () => {
    expect(resolve([document(OWNER, T), document(OWNER, T + 10, ONE_KEY)])).toMatchObject({
      status: 'accepted',
      policy: EMPTY_RECOVERY_POLICY,
      rejected: [{ reason: 'missing-previous-hash' }],
    });
  });

  it('rejects recovery signatures on a change from an empty policy, which has no keys to sign', () => {
    const docs = [document(OWNER, T), change(OWNER, T + 10, EMPTY, ONE_KEY, [R3])];
    expect(resolve(docs)).toMatchObject({
      status: 'accepted',
      policy: EMPTY_RECOVERY_POLICY,
      rejected: [{ reason: 'signatures-not-allowed' }],
    });
  });

  it('does not treat a return to an earlier policy, and a later change from it, as a conflict', () => {
    const docs = [
      document(OWNER, T, ONE_KEY),
      change(OWNER, T + 10, ONE_KEY, EMPTY, [R3]),
      change(OWNER, T + 20, EMPTY, ONE_KEY, []),
      change(OWNER, T + 30, ONE_KEY, OTHER_KEY, [R3]),
    ];
    expect(acceptedPolicy(docs)).toEqual(normalizeRecoveryPolicy(OTHER_KEY));
  });
});

describe('resolveRecoveryPolicyHistory — competing changes (identity.md §6.2)', () => {
  it('treats two different changes authorized from the same policy as contested', () => {
    const docs = [
      document(OWNER, T, TWO_KEYS_BOTH),
      change(OWNER, T + 10, TWO_KEYS_BOTH, ONE_KEY, [R3, R4]),
      change(OWNER, T + 20, TWO_KEYS_BOTH, OTHER_KEY, [R3, R4]),
    ];
    const history = resolve(docs);
    expect(history.status).toBe('contested');
    if (history.status !== 'contested') return;
    expect(history.from?.hash).toBe(
      hashRecoveryPolicy(OWNER_ID, normalizeRecoveryPolicy(TWO_KEYS_BOTH)),
    );
    expect(history.candidates).toEqual(
      expect.arrayContaining([
        normalizeRecoveryPolicy(ONE_KEY),
        normalizeRecoveryPolicy(OTHER_KEY),
      ]),
    );
  });

  it('treats competing changes from an empty policy as contested too', () => {
    const docs = [
      document(OWNER, T),
      change(OWNER, T + 10, EMPTY, ONE_KEY, []),
      change(OWNER, T + 20, EMPTY, OTHER_KEY, []),
    ];
    expect(resolve(docs).status).toBe('contested');
  });

  it('does not treat a re-issued copy of a transition already taken as a competing change', () => {
    const docs = [
      document(OWNER, T, ONE_KEY),
      change(OWNER, T + 10, ONE_KEY, OTHER_KEY, [R3]),
      change(OWNER, T + 20, OTHER_KEY, TWO_KEYS_BOTH, [R5]),
      change(OWNER, T + 30, ONE_KEY, OTHER_KEY, [R3]),
    ];
    expect(acceptedPolicy(docs)).toEqual(normalizeRecoveryPolicy(TWO_KEYS_BOTH));
  });

  it('ignores an unauthorized change from an earlier policy rather than calling it a conflict', () => {
    const docs = [
      document(OWNER, T, ONE_KEY),
      change(OWNER, T + 10, ONE_KEY, OTHER_KEY, [R3]),
      change(OWNER, T + 20, ONE_KEY, TWO_KEYS_BOTH, [STRANGER]),
    ];
    expect(resolve(docs)).toMatchObject({
      status: 'accepted',
      policy: normalizeRecoveryPolicy(OTHER_KEY),
      rejected: [{ reason: 'insufficient-recovery-signatures' }],
    });
  });
});

describe('resolveRecoveryPolicyHistory — which documents count', () => {
  it('follows the rotation chain: a successor’s documents come after its predecessor’s, whatever their timestamps', () => {
    const docs = [
      document(OWNER, T + 100, ONE_KEY),
      change(SUCCESSOR, T + 1, ONE_KEY, OTHER_KEY, [R3]),
    ];
    expect(acceptedPolicy(docs, [OWNER_ID, id(SUCCESSOR)])).toEqual(
      normalizeRecoveryPolicy(OTHER_KEY),
    );
  });

  it('ignores documents from credentials outside the chain', () => {
    const docs = [document(OWNER, T, ONE_KEY), change(STRANGER, T + 10, ONE_KEY, OTHER_KEY, [R3])];
    expect(acceptedPolicy(docs)).toEqual(normalizeRecoveryPolicy(ONE_KEY));
  });

  it('ignores documents whose signature does not verify', () => {
    const forged = { ...document(OWNER, T + 10, OTHER_KEY), display_name: 'tampered' };
    expect(acceptedPolicy([document(OWNER, T, ONE_KEY), forged])).toEqual(
      normalizeRecoveryPolicy(ONE_KEY),
    );
  });

  it('gives the same result whatever order the documents arrive in', () => {
    const docs = [
      document(OWNER, T, ONE_KEY),
      change(OWNER, T + 10, ONE_KEY, EMPTY, [R3]),
      change(OWNER, T + 20, EMPTY, OTHER_KEY, []),
      document(OWNER, T + 30, { ...OTHER_KEY, display_name: 'Alice' }),
    ];
    const expected = resolve(docs);
    expect(resolve([...docs].reverse())).toEqual(expected);
    expect(resolve([docs[2]!, docs[0]!, docs[3]!, docs[1]!])).toEqual(expected);
  });

  it('accepts a caller-supplied verifier for identity documents on other substrates', () => {
    const history = resolveRecoveryPolicyHistory({
      identity: OWNER_ID,
      credentials: [OWNER_ID],
      documents: [document(OWNER, T, ONE_KEY)],
      verify: () => false,
    });
    expect(history).toEqual({ status: 'none' });
  });
});
