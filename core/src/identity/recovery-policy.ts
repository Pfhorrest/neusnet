import { canonicalizeJson } from '../canonicalization/jcs.js';
import { SHA256_DIGEST_PATTERN, taggedJcsSha256Hex } from '../canonicalization/tagged-digest.js';
import {
  isValidIdentityDocument,
  verifyIdentityDocument,
  type IdentityDocument,
  type RecoveryPolicySignature,
  type SignatureVerifier,
} from './identity-document.js';
import { encodeNid1, generateKeypair, isValidNid1 } from './keypair.js';
import { signObject, verifyNativeSignature } from './signing.js';

/**
 * Recovery policies (identity.md §6.2): the recovery keys registered for a
 * logical identity and the threshold of them needed to authorize a
 * recovery rotation (§6.3) or a further policy change.
 *
 * Everything here is pure computation over documents the caller has
 * already retrieved. Retrieving the identity-history archive (§5.3) is a
 * storage concern, not this module's.
 */

/**
 * A normalized recovery policy. Keys are distinct `nid1` identifiers in
 * lexicographic order. The threshold is between 1 and the key count, or `0`
 * for the empty policy, which has no keys.
 */
export interface RecoveryPolicy {
  readonly recovery_keys: readonly string[];
  readonly recovery_threshold: number;
}

/**
 * The empty policy: no recovery keys, effective threshold `0` (§6.2). It is
 * what an identity document without recovery fields declares. It cannot
 * authorize a recovery rotation (§6.3), and while it is in force the
 * primary credential alone can establish a new policy.
 */
export const EMPTY_RECOVERY_POLICY: RecoveryPolicy = Object.freeze({
  recovery_keys: Object.freeze([]),
  recovery_threshold: 0,
});

/**
 * Normalize a policy as identity.md §6.2 does before hashing: the keys are
 * treated as a set and sorted, and an omitted threshold defaults to `1`
 * when keys are present. No keys is the empty policy.
 *
 * @throws If a key is not a valid `nid1` identifier or is repeated, or if
 *   the threshold is not an integer from 1 to the key count (or 0/omitted
 *   when there are no keys).
 */
export function normalizeRecoveryPolicy(input: {
  readonly recovery_keys?: readonly string[] | undefined;
  readonly recovery_threshold?: number | undefined;
}): RecoveryPolicy {
  const keys = [...(input.recovery_keys ?? [])];
  for (const key of keys) {
    if (!isValidNid1(key)) {
      throw new Error(
        `normalizeRecoveryPolicy: recovery keys must be nid1 identifiers, got ${JSON.stringify(key)}`,
      );
    }
  }
  if (new Set(keys).size !== keys.length) {
    throw new Error('normalizeRecoveryPolicy: a recovery key is listed more than once');
  }
  keys.sort();

  const threshold = input.recovery_threshold;
  if (keys.length === 0) {
    if (threshold !== undefined && threshold !== 0) {
      throw new Error('normalizeRecoveryPolicy: a threshold requires at least one recovery key');
    }
    return EMPTY_RECOVERY_POLICY;
  }
  const effective = threshold ?? 1;
  if (!Number.isInteger(effective) || effective < 1 || effective > keys.length) {
    throw new Error(
      `normalizeRecoveryPolicy: the threshold must be an integer from 1 to ${keys.length}, got ${JSON.stringify(threshold)}`,
    );
  }
  return { recovery_keys: keys, recovery_threshold: effective };
}

/** The effective recovery policy an identity document declares (identity.md §5.2). */
export function recoveryPolicyOf(document: IdentityDocument): RecoveryPolicy {
  return normalizeRecoveryPolicy(document);
}

/** Whether two policies have the same keys and threshold. */
export function recoveryPoliciesEqual(a: RecoveryPolicy, b: RecoveryPolicy): boolean {
  const x = normalizeRecoveryPolicy(a);
  const y = normalizeRecoveryPolicy(b);
  return (
    x.recovery_threshold === y.recovery_threshold &&
    x.recovery_keys.length === y.recovery_keys.length &&
    x.recovery_keys.every((key, i) => key === y.recovery_keys[i])
  );
}

function requireIdentity(identity: string, caller: string): void {
  if (identity.length === 0) {
    throw new Error(`${caller}: the logical identity identifier must not be empty`);
  }
}

/**
 * The recovery-policy hash of identity.md §6.2:
 *
 * ```text
 * SHA-256( UTF8("neusnet-recovery-policy-v1\0")
 *          || UTF8(JCS({ identity, recovery_keys, recovery_threshold })) )
 * ```
 *
 * written as `sha256:<lowercase hex>`. `identity` is the canonical
 * identifier of the logical identity (§6.5): the earliest credential of its
 * accepted rotation chain, even when a successor publishes the change. The
 * empty policy hashes as an empty key array with threshold `0`.
 */
export function hashRecoveryPolicy(identity: string, policy: RecoveryPolicy): string {
  requireIdentity(identity, 'hashRecoveryPolicy');
  const normalized = normalizeRecoveryPolicy(policy);
  return (
    'sha256:' +
    taggedJcsSha256Hex('neusnet-recovery-policy-v1', {
      identity,
      recovery_keys: normalized.recovery_keys,
      recovery_threshold: normalized.recovery_threshold,
    })
  );
}

/** What each recovery-policy signature covers (identity.md §6.2). */
export interface RecoveryPolicyChangePayload {
  neusnet_version: 1;
  type: 'recovery_policy_change';
  identity: string;
  previous_policy_hash: string;
  recovery_keys: string[];
  recovery_threshold: number;
  timestamp: number;
}

/**
 * Build the payload a previous policy's recovery keys sign to authorize a
 * change to `policy` (identity.md §6.2).
 *
 * `timestamp` is the timestamp of the identity document that carries the
 * change. The specification shows the field without saying which
 * timestamp it holds; binding it to the document means a quorum's
 * signatures authorize one change at one time and cannot be replayed into
 * a later document. (Recorded in PROGRESS.md as an interpretation.)
 */
export function recoveryPolicyChangePayload(input: {
  identity: string;
  previous_policy_hash: string;
  policy: RecoveryPolicy;
  timestamp: number;
}): RecoveryPolicyChangePayload {
  requireIdentity(input.identity, 'recoveryPolicyChangePayload');
  if (!SHA256_DIGEST_PATTERN.test(input.previous_policy_hash)) {
    throw new Error(
      `recoveryPolicyChangePayload: previous_policy_hash must be "sha256:" and 64 lowercase hex digits, got ${JSON.stringify(input.previous_policy_hash)}`,
    );
  }
  if (!Number.isInteger(input.timestamp)) {
    throw new Error('recoveryPolicyChangePayload: timestamp must be an integer');
  }
  const policy = normalizeRecoveryPolicy(input.policy);
  return {
    neusnet_version: 1,
    type: 'recovery_policy_change',
    identity: input.identity,
    previous_policy_hash: input.previous_policy_hash,
    recovery_keys: [...policy.recovery_keys],
    recovery_threshold: policy.recovery_threshold,
    timestamp: input.timestamp,
  };
}

/** Sign a recovery-policy change as one recovery key (identity.md §5.2, §6.2). */
export function signRecoveryPolicyChange(
  payload: RecoveryPolicyChangePayload,
  recoverySecretKey: Uint8Array,
): RecoveryPolicySignature {
  return {
    recovery_key: encodeNid1(generateKeypair(recoverySecretKey).publicKey),
    signature: signObject(payload, recoverySecretKey).signature,
  };
}

/**
 * How many **distinct** keys among `authorizedKeys` have a valid signature
 * over `payload` in `signatures`. Entries from other keys, and signatures
 * that do not verify, are ignored; a key counts once however often it is
 * listed.
 */
export function countRecoveryPolicySignatures(
  payload: RecoveryPolicyChangePayload,
  signatures: readonly RecoveryPolicySignature[],
  authorizedKeys: readonly string[],
): number {
  const authorized = new Set(authorizedKeys);
  const counted = new Set<string>();
  for (const { recovery_key, signature } of signatures) {
    if (counted.has(recovery_key) || !authorized.has(recovery_key)) continue;
    if (verifyNativeSignature({ ...payload, signature }, recovery_key)) counted.add(recovery_key);
  }
  return counted.size;
}

// ---------------------------------------------------------------------------
// History
// ---------------------------------------------------------------------------

/** Why a document's change to the recovery policy was not accepted. */
export type PolicyChangeRejection =
  /** The policy differs from the accepted one, but the document does not say which policy it changes. */
  | 'missing-previous-hash'
  /** The previous-policy hash matches no policy in the accepted history. */
  | 'unknown-previous-policy'
  /** The previous policy was nonempty, and the document carries no recovery signatures. */
  | 'missing-recovery-signatures'
  /** The previous policy was nonempty, and too few of its keys validly signed. */
  | 'insufficient-recovery-signatures'
  /** The previous policy was empty, so it has no keys that could sign; signatures are not allowed. */
  | 'signatures-not-allowed';

/** A document whose policy change was not accepted. Its other contents may still be valid profile information. */
export interface RejectedPolicyChange {
  document: IdentityDocument;
  reason: PolicyChangeRejection;
}

/** One accepted step in the policy history. */
export interface PolicyTransition {
  /** The hash of the policy changed from; absent for the document establishing the first policy. */
  from?: string;
  /** The hash of the policy changed to. */
  to: string;
  policy: RecoveryPolicy;
  document: IdentityDocument;
}

/**
 * The outcome of {@link resolveRecoveryPolicyHistory}.
 *
 * - `none`: no usable identity document; no policy has been established.
 * - `accepted`: the policy currently in force, how it got there, and which
 *   attempted changes were rejected.
 * - `contested`: two different changes were validly authorized from the
 *   same policy (or the first documents disagree), and the specification
 *   forbids choosing between them by timestamp (§6.2). `from` is absent
 *   when the conflict is between first documents.
 * - `unverified`: the earliest available document already changes an
 *   earlier policy that is not available, so the history cannot be
 *   established (§6.2: treat the proposed policy as unverified).
 */
export type RecoveryPolicyHistory =
  | { status: 'none' }
  | {
      status: 'accepted';
      policy: RecoveryPolicy;
      hash: string;
      transitions: PolicyTransition[];
      rejected: RejectedPolicyChange[];
    }
  | {
      status: 'contested';
      from?: { policy: RecoveryPolicy; hash: string };
      candidates: RecoveryPolicy[];
      transitions: PolicyTransition[];
      rejected: RejectedPolicyChange[];
    }
  | { status: 'unverified'; document: IdentityDocument };

export interface ResolveRecoveryPolicyHistoryInput {
  /** The canonical identifier of the logical identity (identity.md §6.5). */
  identity: string;
  /**
   * The identity's accepted rotation chain, earliest credential first.
   * Documents signed by any other identifier are ignored.
   */
  credentials: readonly string[];
  /** Current and historical identity documents, in any order. */
  documents: readonly IdentityDocument[];
  /** Signature check for the documents, if they are not native `nid1` identities. */
  verify?: SignatureVerifier;
}

/**
 * Verify the sequence of recovery-policy changes in an identity's
 * documents and return the policy in force (identity.md §5.3, §6.2).
 *
 * Documents that are malformed, do not verify, or were signed outside
 * `credentials` are ignored. The rest are ordered by the position of their
 * signer in the rotation chain and then by timestamp, the same precedence
 * reviews follow (reviews.md §2.3), so a successor's documents follow its
 * predecessor's whatever their self-reported timestamps. The first
 * establishes the initial policy on its primary signature alone. After
 * that, a document declaring a different policy must name the accepted
 * policy's hash and be authorized by it: by a quorum of its keys if it is
 * nonempty, or, if it is empty, by the primary signature alone with no
 * recovery signatures. A document declaring the accepted policy needs no
 * authorization. A change that is not authorized leaves the policy as it
 * was and is reported in `rejected`.
 *
 * A change validly authorized from a policy that is no longer current is
 * a competing change, unless it repeats the successor actually taken from
 * that policy, and makes the history `contested`.
 *
 * The result is a function of the set of documents, not of their order.
 * It is not proof that the history is complete (identity.md §8.1).
 */
export function resolveRecoveryPolicyHistory(
  input: ResolveRecoveryPolicyHistoryInput,
): RecoveryPolicyHistory {
  const { identity } = input;
  requireIdentity(identity, 'resolveRecoveryPolicyHistory');
  const position = new Map(input.credentials.map((credential, i) => [credential, i]));
  const verifyOptions = input.verify === undefined ? undefined : { verify: input.verify };

  const seen = new Set<string>();
  const usable: { document: IdentityDocument; position: number; key: string }[] = [];
  for (const document of input.documents) {
    if (!isValidIdentityDocument(document)) continue;
    const at = position.get(document.id);
    if (at === undefined || !verifyIdentityDocument(document, verifyOptions)) continue;
    const key = canonicalizeJson(document);
    if (seen.has(key)) continue;
    seen.add(key);
    usable.push({ document, position: at, key });
  }
  usable.sort(
    (a, b) =>
      a.position - b.position ||
      a.document.timestamp - b.document.timestamp ||
      (a.key < b.key ? -1 : a.key > b.key ? 1 : 0),
  );

  const [first, ...rest] = usable;
  if (first === undefined) return { status: 'none' };
  if (first.document.recovery_policy_previous_hash !== undefined) {
    return { status: 'unverified', document: first.document };
  }

  const initial = recoveryPolicyOf(first.document);
  const rivals = rest.filter(
    (other) =>
      other.position === first.position &&
      other.document.timestamp === first.document.timestamp &&
      other.document.recovery_policy_previous_hash === undefined &&
      !recoveryPoliciesEqual(recoveryPolicyOf(other.document), initial),
  );
  if (rivals.length > 0) {
    const candidates = [initial];
    for (const rival of rivals) {
      const policy = recoveryPolicyOf(rival.document);
      if (!candidates.some((c) => recoveryPoliciesEqual(c, policy))) candidates.push(policy);
    }
    return { status: 'contested', candidates, transitions: [], rejected: [] };
  }

  let current = { policy: initial, hash: hashRecoveryPolicy(identity, initial) };
  const transitions: PolicyTransition[] = [
    { to: current.hash, policy: current.policy, document: first.document },
  ];
  const known = new Map<string, RecoveryPolicy>([[current.hash, current.policy]]);
  const rejected: RejectedPolicyChange[] = [];

  for (const { document } of rest) {
    const policy = recoveryPolicyOf(document);
    if (recoveryPoliciesEqual(policy, current.policy)) continue;

    const previousHash = document.recovery_policy_previous_hash;
    if (previousHash === undefined) {
      rejected.push({ document, reason: 'missing-previous-hash' });
      continue;
    }
    const from = known.get(previousHash);
    if (from === undefined) {
      rejected.push({ document, reason: 'unknown-previous-policy' });
      continue;
    }
    const problem = authorizationProblem(identity, document, from, previousHash, policy);
    if (problem !== undefined) {
      rejected.push({ document, reason: problem });
      continue;
    }

    const hash = hashRecoveryPolicy(identity, policy);
    if (previousHash === current.hash) {
      transitions.push({ from: previousHash, to: hash, policy, document });
      known.set(hash, policy);
      current = { policy, hash };
      continue;
    }

    // Validly authorized, but from a policy that has already been changed.
    const taken = transitions
      .filter((transition) => transition.from === previousHash)
      .map((transition) => transition.policy);
    if (taken.some((p) => recoveryPoliciesEqual(p, policy))) continue; // a re-issue, not a rival
    return {
      status: 'contested',
      from: { policy: from, hash: previousHash },
      candidates: [...taken, policy],
      transitions,
      rejected,
    };
  }

  return { status: 'accepted', policy: current.policy, hash: current.hash, transitions, rejected };
}

function authorizationProblem(
  identity: string,
  document: IdentityDocument,
  from: RecoveryPolicy,
  previousHash: string,
  to: RecoveryPolicy,
): PolicyChangeRejection | undefined {
  const signatures = document.recovery_policy_signatures;
  if (from.recovery_keys.length === 0) {
    // An empty policy has no keys to sign; the document's own primary
    // signature, already verified, is the authorization (§6.2).
    return signatures === undefined ? undefined : 'signatures-not-allowed';
  }
  if (signatures === undefined) return 'missing-recovery-signatures';
  const payload = recoveryPolicyChangePayload({
    identity,
    previous_policy_hash: previousHash,
    policy: to,
    timestamp: document.timestamp,
  });
  return countRecoveryPolicySignatures(payload, signatures, from.recovery_keys) >=
    from.recovery_threshold
    ? undefined
    : 'insufficient-recovery-signatures';
}
