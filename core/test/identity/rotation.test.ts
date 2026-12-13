import { describe, expect, it } from 'vitest';
import { canonicalizeJson } from '../../src/canonicalization/jcs.js';
import { encodeNid1, generateKeypair } from '../../src/identity/keypair.js';
import {
  hashRecoveryPolicy,
  normalizeRecoveryPolicy,
  type RecoveryPolicy,
} from '../../src/identity/recovery-policy.js';
import {
  createRecoveryRotation,
  createStandardRotation,
  isValidKeyRotation,
  resolveIdentityChain,
  resolveSuccessor,
  rotationPayload,
  validateKeyRotation,
  verifyKeyRotation,
  type KeyRotation,
  type RecoveryRotation,
} from '../../src/identity/rotation.js';

const key = (n: number): ReturnType<typeof generateKeypair> =>
  generateKeypair(new Uint8Array(32).fill(n));
const OLD = key(61);
const NEW = key(62);
const NEWER = key(63);
const RECOVERY_1 = key(64);
const RECOVERY_2 = key(65);
const RECOVERY_3 = key(66);
const id = (kp: ReturnType<typeof generateKeypair>): string => encodeNid1(kp.publicKey);
// Pinned so the known-answer vectors below don't depend on this file's own code.
const OLD_ID = 'nid18bcRzB3v6PxbbtkVCiX9ceW2whwakA6gX7qvSYbeMHLq';
const NEW_ID = 'nid1HnQFUEqUAkeAqU1PZZCbd4UfFAQhJDSYy7Qkd8DkfBJC';
const NEWER_ID = id(NEWER);
const R1 = id(RECOVERY_1);
const R2 = id(RECOVERY_2);
const R3 = id(RECOVERY_3);

const T = 1_700_000_000;

// The policy registered for OLD's logical identity: any two of three keys.
const POLICY: RecoveryPolicy = normalizeRecoveryPolicy({
  recovery_keys: [R1, R2, R3],
  recovery_threshold: 2,
});
// Computed independently in Python (see recovery-policy.test.ts for the construction).
const POLICY_HASH = 'sha256:66f782e422844b09c64c5b3c5fa2a1bd3e093c67d8625d0498a12a39a91bd849';
const RECOVERY = { identity: OLD_ID, policy: POLICY };

function recoveryRotation(
  signers: readonly ReturnType<typeof generateKeypair>[],
  newKey = NEW,
  timestamp = T,
): RecoveryRotation {
  return createRecoveryRotation(
    { old_id: OLD_ID, recovery_policy: POLICY_HASH, timestamp },
    signers.map((k) => k.secretKey),
    newKey.secretKey,
  );
}

describe('test fixtures', () => {
  it('derive the pinned identifiers and policy hash', () => {
    expect(id(OLD)).toBe(OLD_ID);
    expect(id(NEW)).toBe(NEW_ID);
    expect(hashRecoveryPolicy(OLD_ID, POLICY)).toBe(POLICY_HASH);
  });
});

describe('createStandardRotation / validateKeyRotation (identity.md §6.1)', () => {
  it('derives both identifiers from the keys, so they cannot be mismatched', () => {
    const rotation = createStandardRotation({ timestamp: T }, OLD.secretKey, NEW.secretKey);
    expect(rotation).toMatchObject({
      neusnet_version: 1,
      type: 'key_rotation',
      old_id: OLD_ID,
      new_id: NEW_ID,
      recovery_policy: null,
    });
  });

  it('produces a declaration that validates and verifies', () => {
    const rotation = createStandardRotation({ timestamp: T }, OLD.secretKey, NEW.secretKey);
    expect(() => validateKeyRotation(rotation)).not.toThrow();
    expect(verifyKeyRotation(rotation)).toBe(true);
  });

  it('refuses to rotate a key to itself', () => {
    expect(() => createStandardRotation({ timestamp: T }, OLD.secretKey, OLD.secretKey)).toThrow();
  });
});

describe('rotationPayload — what every rotation signature covers (identity.md §6.1)', () => {
  // Known answers: the JCS forms computed independently in Python.
  it('includes recovery_policy: null for a standard rotation', () => {
    const rotation = createStandardRotation({ timestamp: T }, OLD.secretKey, NEW.secretKey);
    expect(canonicalizeJson(rotationPayload(rotation))).toBe(
      `{"neusnet_version":1,"new_id":"${NEW_ID}","old_id":"${OLD_ID}","recovery_policy":null,` +
        '"timestamp":1700000000,"type":"key_rotation"}',
    );
  });

  it('includes the recovery-policy digest for a recovery rotation', () => {
    expect(canonicalizeJson(rotationPayload(recoveryRotation([RECOVERY_1, RECOVERY_2])))).toBe(
      `{"neusnet_version":1,"new_id":"${NEW_ID}","old_id":"${OLD_ID}","recovery_policy":"${POLICY_HASH}",` +
        '"timestamp":1700000000,"type":"key_rotation"}',
    );
  });

  it('excludes every signature field', () => {
    const rotation = recoveryRotation([RECOVERY_1]);
    expect(Object.keys(rotationPayload(rotation)).sort()).toEqual([
      'neusnet_version',
      'new_id',
      'old_id',
      'recovery_policy',
      'timestamp',
      'type',
    ]);
  });

  it('produces stable signatures over that payload (regression vector; Ed25519 is deterministic)', () => {
    const rotation = createStandardRotation({ timestamp: T }, OLD.secretKey, NEW.secretKey);
    expect(rotation.old_signature).toBe(
      createStandardRotation({ timestamp: T }, OLD.secretKey, NEW.secretKey).old_signature,
    );
    expect(rotation.old_signature).toMatch(/^[A-Za-z0-9_-]{86}$/);
  });
});

describe('validateKeyRotation — shape', () => {
  const standard = createStandardRotation({ timestamp: T }, OLD.secretKey, NEW.secretKey);
  const recovery = recoveryRotation([RECOVERY_1]);

  it('accepts both forms of declaration', () => {
    expect(() => validateKeyRotation(standard)).not.toThrow();
    expect(() => validateKeyRotation(recovery)).not.toThrow();
  });

  it('rejects a declaration that carries both authorization forms (it would be ambiguous which applies)', () => {
    expect(() =>
      validateKeyRotation({ ...standard, recovery_signatures: recovery.recovery_signatures }),
    ).toThrow();
  });

  it('rejects a declaration that carries neither authorization form', () => {
    const { old_signature: _o, ...bare } = standard as KeyRotation & { old_signature: string };
    expect(() => validateKeyRotation(bare)).toThrow();
  });

  it('requires recovery_policy to be null on a standard rotation', () => {
    const { recovery_policy: _p, ...missing } = standard;
    expect(() => validateKeyRotation(missing)).toThrow();
    expect(() => validateKeyRotation({ ...standard, recovery_policy: POLICY_HASH })).toThrow();
  });

  it('requires a recovery rotation to name the policy that authorizes it', () => {
    expect(() => validateKeyRotation({ ...recovery, recovery_policy: null })).toThrow();
    expect(() => validateKeyRotation({ ...recovery, recovery_policy: 'sha256:abc' })).toThrow();
    const { recovery_policy: _p, ...missing } = recovery;
    expect(() => validateKeyRotation(missing)).toThrow();
  });

  it('rejects old_id equal to new_id', () => {
    expect(() => validateKeyRotation({ ...standard, new_id: standard.old_id })).toThrow();
  });

  it('rejects a wrong version, type, or non-integer timestamp', () => {
    expect(() => validateKeyRotation({ ...standard, neusnet_version: 2 })).toThrow();
    expect(() => validateKeyRotation({ ...standard, type: 'identity' })).toThrow();
    expect(() => validateKeyRotation({ ...standard, timestamp: 1.5 })).toThrow();
  });

  it('rejects missing or empty identifiers and a missing new_signature', () => {
    expect(() => validateKeyRotation({ ...standard, old_id: '' })).toThrow();
    expect(() => validateKeyRotation({ ...standard, new_id: undefined })).toThrow();
    expect(() => validateKeyRotation({ ...standard, new_signature: undefined })).toThrow();
    expect(() => validateKeyRotation({ ...standard, old_signature: 42 })).toThrow();
  });

  it('rejects a recovery declaration with an empty, malformed, or non-nid1 recovery_signatures entry', () => {
    expect(() => validateKeyRotation({ ...recovery, recovery_signatures: [] })).toThrow();
    expect(() =>
      validateKeyRotation({ ...recovery, recovery_signatures: [{ recovery_key: R1 }] }),
    ).toThrow();
    expect(() =>
      validateKeyRotation({
        ...recovery,
        recovery_signatures: [{ recovery_key: 'did:plc:x', signature: 'sig' }],
      }),
    ).toThrow();
    expect(() => validateKeyRotation({ ...recovery, recovery_signatures: 'nope' })).toThrow();
    expect(() => validateKeyRotation({ ...recovery, recovery_signatures: ['nope'] })).toThrow();
  });

  it('rejects an identifier that claims to be nid1 but is malformed', () => {
    expect(() => validateKeyRotation({ ...standard, old_id: 'nid1not-valid!!' })).toThrow();
  });

  it('rejects null and non-object input', () => {
    expect(() => validateKeyRotation(null)).toThrow();
    expect(isValidKeyRotation('nope')).toBe(false);
    expect(isValidKeyRotation(standard)).toBe(true);
  });
});

describe('verifyKeyRotation — standard rotation', () => {
  const rotation = createStandardRotation({ timestamp: T }, OLD.secretKey, NEW.secretKey);

  it('requires BOTH signatures: whoever controls the new key also controlled the old one', () => {
    const forgedOld = createStandardRotation({ timestamp: T }, NEWER.secretKey, NEW.secretKey);
    expect(verifyKeyRotation({ ...rotation, old_signature: forgedOld.old_signature })).toBe(false);
    const forgedNew = createStandardRotation({ timestamp: T }, OLD.secretKey, NEWER.secretKey);
    expect(verifyKeyRotation({ ...rotation, new_signature: forgedNew.new_signature })).toBe(false);
  });

  it('does not verify if any signed field is altered', () => {
    expect(verifyKeyRotation({ ...rotation, new_id: NEWER_ID })).toBe(false);
    expect(verifyKeyRotation({ ...rotation, timestamp: T + 1 })).toBe(false);
  });

  it('cannot verify non-native identifiers with the native check alone', () => {
    expect(verifyKeyRotation({ ...rotation, old_id: 'did:plc:old' })).toBe(false);
  });

  it('uses a caller-supplied verifier for other substrates', () => {
    const odd = { ...rotation, old_id: 'did:plc:old', new_id: 'did:plc:new' };
    expect(verifyKeyRotation(odd, { verify: () => true })).toBe(true);
    expect(verifyKeyRotation(odd, { verify: () => false })).toBe(false);
  });
});

describe('verifyKeyRotation — recovery rotation (identity.md §6.3)', () => {
  const twoOfThree = recoveryRotation([RECOVERY_1, RECOVERY_2]);

  it('verifies when the named policy is the accepted one, its quorum signed, and the new key consented', () => {
    expect(verifyKeyRotation(twoOfThree, { recovery: RECOVERY })).toBe(true);
  });

  it('fails when fewer than the threshold signed', () => {
    expect(verifyKeyRotation(recoveryRotation([RECOVERY_1]), { recovery: RECOVERY })).toBe(false);
  });

  it('fails when the declaration names a different policy than the accepted one', () => {
    const changed = normalizeRecoveryPolicy({ recovery_keys: [R1, R2, R3], recovery_threshold: 1 });
    expect(verifyKeyRotation(twoOfThree, { recovery: { identity: OLD_ID, policy: changed } })).toBe(
      false,
    );
  });

  it('binds the policy to the logical identity being recovered', () => {
    expect(
      verifyKeyRotation(twoOfThree, { recovery: { identity: NEWER_ID, policy: POLICY } }),
    ).toBe(false);
  });

  it('counts a recovery key at most once, however many times its signature is listed', () => {
    const only = recoveryRotation([RECOVERY_1]) as KeyRotation & {
      recovery_signatures: { recovery_key: string; signature: string }[];
    };
    const padded = {
      ...only,
      recovery_signatures: [...only.recovery_signatures, ...only.recovery_signatures],
    };
    expect(verifyKeyRotation(padded, { recovery: RECOVERY })).toBe(false);
  });

  it('ignores signatures from keys outside the policy, without invalidating the declaration', () => {
    // recovery_signatures sits outside what the signatures cover, so anyone
    // relaying a declaration could append entries (identity.md §6.3 step 4).
    const withStranger = recoveryRotation([RECOVERY_1, RECOVERY_2, NEWER]);
    expect(verifyKeyRotation(withStranger, { recovery: RECOVERY })).toBe(true);
    expect(verifyKeyRotation(recoveryRotation([RECOVERY_1, NEWER]), { recovery: RECOVERY })).toBe(
      false,
    );
  });

  it('ignores an entry whose signature is invalid, without invalidating the declaration', () => {
    const base = twoOfThree as KeyRotation & {
      recovery_signatures: { recovery_key: string; signature: string }[];
    };
    const spoiled = {
      ...base,
      recovery_signatures: [
        ...base.recovery_signatures,
        { recovery_key: R3, signature: base.new_signature }, // not R3's signature
      ],
    };
    expect(verifyKeyRotation(spoiled, { recovery: RECOVERY })).toBe(true);
  });

  it('needs the new key to have consented too', () => {
    const other = recoveryRotation([RECOVERY_1, RECOVERY_2], NEWER);
    expect(
      verifyKeyRotation(
        { ...twoOfThree, new_signature: other.new_signature },
        { recovery: RECOVERY },
      ),
    ).toBe(false);
  });

  it('does not verify if the declaration was altered after the recovery keys signed', () => {
    expect(verifyKeyRotation({ ...twoOfThree, new_id: NEWER_ID }, { recovery: RECOVERY })).toBe(
      false,
    );
    expect(verifyKeyRotation({ ...twoOfThree, timestamp: T + 1 }, { recovery: RECOVERY })).toBe(
      false,
    );
  });

  it('cannot verify without being told the accepted policy', () => {
    expect(verifyKeyRotation(twoOfThree)).toBe(false);
  });

  it('cannot be authorized by an empty policy, even one whose hash matches (identity.md §6.3)', () => {
    const empty = normalizeRecoveryPolicy({});
    const emptyHash = hashRecoveryPolicy(OLD_ID, empty);
    const claimed = createRecoveryRotation(
      { old_id: OLD_ID, recovery_policy: emptyHash, timestamp: T },
      [RECOVERY_1.secretKey],
      NEW.secretKey,
    );
    expect(verifyKeyRotation(claimed, { recovery: { identity: OLD_ID, policy: empty } })).toBe(
      false,
    );
  });

  it('rejects rather than throws when given a policy that is not valid', () => {
    const impossible = { recovery_keys: POLICY.recovery_keys, recovery_threshold: 4 };
    expect(
      verifyKeyRotation(recoveryRotation([RECOVERY_1, RECOVERY_2]), {
        recovery: { identity: OLD_ID, policy: impossible },
      }),
    ).toBe(false);
  });
});

describe('resolveSuccessor — precedence among verified rotations (identity.md §6.1)', () => {
  const oldToNew = createStandardRotation({ timestamp: T }, OLD.secretKey, NEW.secretKey);
  const oldToNewer = createStandardRotation({ timestamp: T + 1 }, OLD.secretKey, NEWER.secretKey);
  const recoveredToNewer = recoveryRotation([RECOVERY_1, RECOVERY_2], NEWER, T - 1000);
  const recoveredToNew = recoveryRotation([RECOVERY_1, RECOVERY_2], NEW);

  it('an identity nobody has rotated has no successor', () => {
    expect(resolveSuccessor(OLD_ID, [])).toEqual({ status: 'none' });
  });

  it('finds the successor named by a standard rotation', () => {
    expect(resolveSuccessor(OLD_ID, [oldToNew])).toEqual({
      status: 'rotated',
      newId: NEW_ID,
      authority: 'standard',
      declaration: oldToNew,
    });
  });

  it('ignores rotations of other identities', () => {
    const newToNewer = createStandardRotation({ timestamp: T }, NEW.secretKey, NEWER.secretKey);
    expect(resolveSuccessor(OLD_ID, [newToNewer])).toEqual({ status: 'none' });
  });

  it('rule 1: a recovery rotation outranks a standard one from the same credential, regardless of timestamps', () => {
    expect(resolveSuccessor(OLD_ID, [oldToNew, recoveredToNewer])).toMatchObject({
      status: 'rotated',
      newId: NEWER_ID,
      authority: 'recovery',
    });
  });

  it('rule 2: recovery rotations naming the same successor are compatible', () => {
    const again = recoveryRotation([RECOVERY_2, RECOVERY_3], NEWER, T + 50);
    expect(resolveSuccessor(OLD_ID, [recoveredToNewer, again, oldToNew])).toMatchObject({
      status: 'rotated',
      newId: NEWER_ID,
      authority: 'recovery',
    });
  });

  it('rule 3: recovery rotations naming different successors are contested, not decided by timestamp', () => {
    expect(resolveSuccessor(OLD_ID, [recoveredToNewer, recoveredToNew, oldToNew])).toEqual({
      status: 'contested',
      authority: 'recovery',
      candidates: [NEW_ID, NEWER_ID].sort(),
    });
  });

  it('rule 4: without a recovery rotation, standard rotations naming different successors are contested', () => {
    expect(resolveSuccessor(OLD_ID, [oldToNew, oldToNewer])).toEqual({
      status: 'contested',
      authority: 'standard',
      candidates: [NEW_ID, NEWER_ID].sort(),
    });
  });

  it('is unaffected by the same rotation being present twice', () => {
    expect(resolveSuccessor(OLD_ID, [oldToNew, oldToNew])).toMatchObject({
      status: 'rotated',
      newId: NEW_ID,
    });
  });
});

describe('resolveIdentityChain — following verified rotations', () => {
  const oldToNew = createStandardRotation({ timestamp: T }, OLD.secretKey, NEW.secretKey);
  const newToNewer = createStandardRotation({ timestamp: T + 100 }, NEW.secretKey, NEWER.secretKey);

  it('an unrotated identity is its own chain', () => {
    expect(resolveIdentityChain(OLD_ID, [])).toEqual({
      currentId: OLD_ID,
      chain: [OLD_ID],
      authorities: [],
    });
  });

  it('follows a chain of rotations to the current credential, recording how each step was authorized', () => {
    expect(resolveIdentityChain(OLD_ID, [newToNewer, oldToNew])).toEqual({
      currentId: NEWER_ID,
      chain: [OLD_ID, NEW_ID, NEWER_ID],
      authorities: ['standard', 'standard'],
    });
  });

  it('stops at the last uncontested credential when a fork is reached', () => {
    const newToFork = createStandardRotation(
      { timestamp: T + 200 },
      NEW.secretKey,
      key(70).secretKey,
    );
    const result = resolveIdentityChain(OLD_ID, [oldToNew, newToNewer, newToFork]);
    expect(result.currentId).toBe(NEW_ID);
    expect(result.chain).toEqual([OLD_ID, NEW_ID]);
    expect(result.contested).toEqual({ at: NEW_ID, candidates: [NEWER_ID, id(key(70))].sort() });
  });

  it('terminates on a cycle (A rotates to B, B back to A) and says so', () => {
    const newBackToOld = createStandardRotation(
      { timestamp: T + 50 },
      NEW.secretKey,
      OLD.secretKey,
    );
    const result = resolveIdentityChain(OLD_ID, [oldToNew, newBackToOld]);
    expect(result.cyclic).toBe(true);
    expect(result.chain).toEqual([OLD_ID, NEW_ID]);
  });
});
