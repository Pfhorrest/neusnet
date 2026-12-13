import { canonicalizeJson } from '../canonicalization/jcs.js';
import { SHA256_DIGEST_PATTERN } from '../canonicalization/tagged-digest.js';
import { NID1_PREFIX, encodeNid1, generateKeypair, isValidNid1 } from './keypair.js';
import {
  hashRecoveryPolicy,
  normalizeRecoveryPolicy,
  type RecoveryPolicy,
} from './recovery-policy.js';
import { signObject, verifyNativeSignature, type SignatureVerifier } from './signing.js';

/** Fields shared by both forms of key rotation declaration (identity.md §6.1, §6.3). */
interface RotationBase {
  neusnet_version: 1;
  type: 'key_rotation';
  old_id: string;
  new_id: string;
  timestamp: number;
  /** The new credential's consent, over the same payload as every other signature. */
  new_signature: string;
}

/** A standard rotation: signed by both the old and the new credential (§6.1). */
export interface StandardRotation extends RotationBase {
  recovery_policy: null;
  old_signature: string;
}

/** One recovery key's signature on a recovery rotation (§6.3). */
export interface RecoverySignature {
  recovery_key: string;
  signature: string;
}

/**
 * A recovery rotation: authorized by a quorum of the identity's recovery
 * keys instead of the old credential (§6.3). `recovery_policy` is the
 * `sha256:` digest of the exact policy whose keys authorize it.
 */
export interface RecoveryRotation extends RotationBase {
  recovery_policy: string;
  recovery_signatures: RecoverySignature[];
}

export type KeyRotation = StandardRotation | RecoveryRotation;

/** How a rotation was authorized. */
export type RotationAuthority = 'standard' | 'recovery';

/**
 * The fields every signature on a rotation covers (identity.md §6.1, "What
 * is signed"): the declaration without any of its signature fields.
 * `signObject` alone is not enough here, since it excludes only a field
 * named `signature`, and a rotation carries `old_signature`,
 * `new_signature`, and `recovery_signatures`.
 */
export interface RotationPayload {
  neusnet_version: 1;
  type: 'key_rotation';
  old_id: string;
  new_id: string;
  recovery_policy: string | null;
  timestamp: number;
}

/** The common signed payload of a rotation declaration (identity.md §6.1). */
export function rotationPayload(rotation: {
  old_id: string;
  new_id: string;
  recovery_policy: string | null;
  timestamp: number;
}): RotationPayload {
  return {
    neusnet_version: 1,
    type: 'key_rotation',
    old_id: rotation.old_id,
    new_id: rotation.new_id,
    recovery_policy: rotation.recovery_policy,
    timestamp: rotation.timestamp,
  };
}

function signPayload(payload: RotationPayload, secretKey: Uint8Array): string {
  return signObject(payload, secretKey).signature;
}

function fail(message: string): never {
  throw new Error(`validateKeyRotation: ${message}`);
}

function identifier(value: unknown, what: string): string {
  if (typeof value !== 'string' || value.length === 0) {
    fail(`${what} must be a non-empty string, got ${JSON.stringify(value)}`);
  }
  if (value.startsWith(NID1_PREFIX) && !isValidNid1(value)) {
    fail(`${what} looks like a nid1 identifier but is not a valid one: ${JSON.stringify(value)}`);
  }
  return value;
}

function nonEmptyString(value: unknown, what: string): string {
  if (typeof value !== 'string' || value.length === 0) {
    fail(`${what} must be a non-empty string`);
  }
  return value;
}

/**
 * Validate and return a key rotation declaration per identity.md §6.1 and
 * §6.3.
 *
 * Checks shape only; whether the signatures hold is {@link verifyKeyRotation}.
 * A declaration carries exactly one authorization form: `old_signature`
 * with `recovery_policy: null` (standard), or `recovery_signatures` with
 * the `sha256:` digest of the authorizing policy in `recovery_policy`
 * (recovery). Never both, since it would be ambiguous which one the
 * declaration stands on.
 */
export function validateKeyRotation(value: unknown): KeyRotation {
  if (typeof value !== 'object' || value === null) {
    fail(`expected an object, got ${JSON.stringify(value)}`);
  }
  const obj = value as Record<string, unknown>;

  if (obj.neusnet_version !== 1)
    fail(`"neusnet_version" must be 1, got ${JSON.stringify(obj.neusnet_version)}`);
  if (obj.type !== 'key_rotation')
    fail(`"type" must be "key_rotation", got ${JSON.stringify(obj.type)}`);
  const oldId = identifier(obj.old_id, '"old_id"');
  const newId = identifier(obj.new_id, '"new_id"');
  if (oldId === newId) fail('a key cannot be rotated to itself');
  if (typeof obj.timestamp !== 'number' || !Number.isInteger(obj.timestamp)) {
    fail(`"timestamp" must be an integer, got ${JSON.stringify(obj.timestamp)}`);
  }
  const newSignature = nonEmptyString(obj.new_signature, '"new_signature"');

  const hasOld = obj.old_signature !== undefined;
  const hasRecovery = obj.recovery_signatures !== undefined;
  if (hasOld === hasRecovery) {
    fail(
      'a rotation must carry exactly one of "old_signature" (standard) or "recovery_signatures" (recovery)',
    );
  }

  const base = {
    neusnet_version: 1 as const,
    type: 'key_rotation' as const,
    old_id: oldId,
    new_id: newId,
    timestamp: obj.timestamp,
    new_signature: newSignature,
  };

  if (hasOld) {
    if (obj.recovery_policy !== null) {
      fail('a standard rotation must carry "recovery_policy": null');
    }
    return {
      ...base,
      recovery_policy: null,
      old_signature: nonEmptyString(obj.old_signature, '"old_signature"'),
    };
  }

  if (typeof obj.recovery_policy !== 'string' || !SHA256_DIGEST_PATTERN.test(obj.recovery_policy)) {
    fail(
      `a recovery rotation's "recovery_policy" must be "sha256:" and 64 lowercase hex digits, got ${JSON.stringify(obj.recovery_policy)}`,
    );
  }
  if (!Array.isArray(obj.recovery_signatures) || obj.recovery_signatures.length === 0) {
    fail('"recovery_signatures" must be a non-empty array');
  }
  const recoverySignatures = obj.recovery_signatures.map((entry: unknown): RecoverySignature => {
    if (typeof entry !== 'object' || entry === null)
      fail('each recovery signature must be an object');
    const e = entry as Record<string, unknown>;
    if (typeof e.recovery_key !== 'string' || !isValidNid1(e.recovery_key)) {
      fail(`"recovery_key" must be a valid nid1 identifier, got ${JSON.stringify(e.recovery_key)}`);
    }
    return {
      recovery_key: e.recovery_key,
      signature: nonEmptyString(e.signature, 'a recovery "signature"'),
    };
  });
  return {
    ...base,
    recovery_policy: obj.recovery_policy,
    recovery_signatures: recoverySignatures,
  };
}

/** Check whether a value is a valid key rotation declaration, without throwing. */
export function isValidKeyRotation(value: unknown): value is KeyRotation {
  try {
    validateKeyRotation(value);
    return true;
  } catch {
    return false;
  }
}

/** How a declaration is authorized: `standard` if it carries `old_signature`, otherwise `recovery`. */
export function rotationAuthority(rotation: KeyRotation): RotationAuthority {
  return 'old_signature' in rotation ? 'standard' : 'recovery';
}

/**
 * Create a standard rotation (identity.md §6.1) from the old key to the
 * new one, signed by both. The identifiers are derived from the keys, so
 * they cannot be mismatched.
 */
export function createStandardRotation(
  input: { timestamp: number },
  oldSecretKey: Uint8Array,
  newSecretKey: Uint8Array,
): StandardRotation {
  const payload = rotationPayload({
    old_id: encodeNid1(generateKeypair(oldSecretKey).publicKey),
    new_id: encodeNid1(generateKeypair(newSecretKey).publicKey),
    recovery_policy: null,
    timestamp: input.timestamp,
  });
  return validateKeyRotation({
    ...payload,
    old_signature: signPayload(payload, oldSecretKey),
    new_signature: signPayload(payload, newSecretKey),
  }) as StandardRotation;
}

/**
 * Create a recovery rotation (identity.md §6.3) for `old_id`, whose
 * primary key is presumed lost or compromised, signed by the given
 * recovery keys and by the new key.
 *
 * `recovery_policy` is the digest of the policy being invoked, from
 * `hashRecoveryPolicy(canonicalIdentity, policy)`. Whether that policy is
 * the accepted one, and whether enough of its keys signed, is decided by
 * {@link verifyKeyRotation}.
 */
export function createRecoveryRotation(
  input: { old_id: string; recovery_policy: string; timestamp: number },
  recoverySecretKeys: readonly Uint8Array[],
  newSecretKey: Uint8Array,
): RecoveryRotation {
  const payload = rotationPayload({
    old_id: input.old_id,
    new_id: encodeNid1(generateKeypair(newSecretKey).publicKey),
    recovery_policy: input.recovery_policy,
    timestamp: input.timestamp,
  });
  return validateKeyRotation({
    ...payload,
    recovery_signatures: recoverySecretKeys.map((secretKey) => ({
      recovery_key: encodeNid1(generateKeypair(secretKey).publicKey),
      signature: signPayload(payload, secretKey),
    })),
    new_signature: signPayload(payload, newSecretKey),
  }) as RecoveryRotation;
}

export interface VerifyKeyRotationOptions {
  /**
   * The recovery policy accepted for the identity being recovered, and that
   * identity's canonical identifier (identity.md §6.5), which the policy
   * hash is bound to. Required to verify a recovery rotation. Determine it
   * from the identity's history with `resolveRecoveryPolicyHistory`, or let
   * `resolveIdentities` do the whole job.
   */
  recovery?: { identity: string; policy: RecoveryPolicy };
  /** Signature check for the old and new credentials, if they aren't native (default: native `nid1`). */
  verify?: SignatureVerifier;
}

/**
 * Whether a rotation declaration is properly authorized (identity.md §6.1,
 * §6.3).
 *
 * - **Standard:** both the old and the new credential signed the payload.
 * - **Recovery:** following §6.3's procedure, the declaration names the
 *   accepted policy (its `recovery_policy` digest matches), that policy is
 *   nonempty, at least `recovery_threshold` of its **distinct** keys signed,
 *   and the new credential signed.
 *
 * Recovery signatures are counted, not required: an entry from a key
 * outside the policy, or whose signature does not verify, is ignored
 * rather than invalidating the declaration (`recovery_signatures` lies
 * outside what the signatures cover, so a relay could append entries), and
 * a key counts once however many times it appears.
 */
export function verifyKeyRotation(
  rotation: KeyRotation,
  options?: VerifyKeyRotationOptions,
): boolean {
  const verify = options?.verify ?? verifyNativeSignature;
  const payload = rotationPayload(rotation);
  const holds = (signature: string, signerId: string, check: SignatureVerifier): boolean =>
    check({ ...payload, signature }, signerId);

  if (!holds(rotation.new_signature, rotation.new_id, verify)) return false;

  if ('old_signature' in rotation) {
    return holds(rotation.old_signature, rotation.old_id, verify);
  }

  const recovery = options?.recovery;
  if (recovery === undefined) return false;
  let policy: RecoveryPolicy;
  let expectedHash: string;
  try {
    policy = normalizeRecoveryPolicy(recovery.policy);
    expectedHash = hashRecoveryPolicy(recovery.identity, policy);
  } catch {
    return false;
  }
  // §6.3: "An empty recovery policy cannot authorize a recovery rotation."
  if (policy.recovery_keys.length === 0) return false;
  if (rotation.recovery_policy !== expectedHash) return false;

  const authorized = new Set(policy.recovery_keys);
  const counted = new Set<string>();
  for (const { recovery_key, signature } of rotation.recovery_signatures) {
    if (counted.has(recovery_key) || !authorized.has(recovery_key)) continue;
    if (holds(signature, recovery_key, verifyNativeSignature)) counted.add(recovery_key);
  }
  return counted.size >= policy.recovery_threshold;
}

export type SuccessorResult =
  | { status: 'none' }
  | { status: 'rotated'; newId: string; authority: RotationAuthority; declaration: KeyRotation }
  | { status: 'contested'; authority: RotationAuthority; candidates: string[] };

/**
 * Find the successor of `oldId` among rotation declarations **which the
 * caller must already have verified** ({@link verifyKeyRotation}), applying
 * the precedence rules of identity.md §6.1:
 *
 * 1. A recovery rotation outranks any standard rotation from the same old
 *    credential, regardless of timestamps.
 * 2. Recovery rotations naming the same successor are compatible.
 * 3. Recovery rotations naming different successors are contested; they
 *    are not decided by timestamp.
 * 4. Without a recovery rotation, standard rotations naming different
 *    successors are contested.
 *
 * Several declarations naming the same successor are not a conflict. The
 * earliest of them is reported as `declaration`.
 *
 * Rule 5 (a recovered identity cannot be redirected by the retired
 * credential's standard rotation) follows from rule 1. The specification's
 * further statement that a retired credential cannot start a competing
 * branch after its successor "has been accepted" depends on what a client
 * accepted earlier; this function has no such state, so a standard
 * rotation issued later from the same credential makes the identity
 * contested under rule 4 (recorded in PROGRESS.md).
 */
export function resolveSuccessor(
  oldId: string,
  verifiedRotations: readonly KeyRotation[],
): SuccessorResult {
  const relevant = verifiedRotations.filter((r) => r.old_id === oldId);
  const recovery = relevant.filter((r) => rotationAuthority(r) === 'recovery');
  const authority: RotationAuthority = recovery.length > 0 ? 'recovery' : 'standard';
  const pool = recovery.length > 0 ? recovery : relevant;
  if (pool.length === 0) return { status: 'none' };

  const newIds = [...new Set(pool.map((r) => r.new_id))].sort();
  if (newIds.length > 1) return { status: 'contested', authority, candidates: newIds };

  const [earliest] = [...pool].sort(
    (a, b) => a.timestamp - b.timestamp || compareStrings(canonicalizeJson(a), canonicalizeJson(b)),
  );
  // Safe: `pool` is non-empty here.
  return { status: 'rotated', newId: earliest!.new_id, authority, declaration: earliest! };
}

function compareStrings(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

export interface IdentityChain {
  /** The credential the chain currently ends at: the last one reached without ambiguity. */
  currentId: string;
  /** Every credential on the way, starting with the one asked about. */
  chain: string[];
  /** How each step was authorized: `authorities[i]` is the step from `chain[i]` to `chain[i + 1]`. */
  authorities: RotationAuthority[];
  /** Set if the chain stopped because `at` has competing successors. */
  contested?: { at: string; candidates: string[] };
  /** Set if the chain stopped because it looped back on itself. */
  cyclic?: true;
}

/**
 * Follow rotations forward from `startId` as far as they unambiguously go
 * (identity.md §6.1, "Chains and competing rotations"). As with
 * {@link resolveSuccessor}, the rotations must already be verified.
 */
export function resolveIdentityChain(
  startId: string,
  verifiedRotations: readonly KeyRotation[],
): IdentityChain {
  const chain = [startId];
  const authorities: RotationAuthority[] = [];
  let current = startId;
  for (;;) {
    const successor = resolveSuccessor(current, verifiedRotations);
    if (successor.status === 'none') return { currentId: current, chain, authorities };
    if (successor.status === 'contested') {
      return {
        currentId: current,
        chain,
        authorities,
        contested: { at: current, candidates: successor.candidates },
      };
    }
    if (chain.includes(successor.newId)) {
      return { currentId: current, chain, authorities, cyclic: true };
    }
    chain.push(successor.newId);
    authorities.push(successor.authority);
    current = successor.newId;
  }
}
