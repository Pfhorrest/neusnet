import { canonicalizeJson } from '../canonicalization/jcs.js';
import {
  isValidIdentityDocument,
  verifyIdentityDocument,
  type IdentityDocument,
} from './identity-document.js';
import {
  hashRecoveryPolicy,
  recoveryPoliciesEqual,
  recoveryPolicyOf,
  resolveRecoveryPolicyHistory,
  type RecoveryPolicy,
  type RecoveryPolicyHistory,
} from './recovery-policy.js';
import {
  resolveSuccessor,
  rotationAuthority,
  rotationPayload,
  validateKeyRotation,
  verifyKeyRotation,
  type KeyRotation,

  type RecoveryRotation,
  type RotationAuthority,
} from './rotation.js';
import { verifyNativeSignature, type SignatureVerifier } from './signing.js';

/**
 * Identity resolution (identity.md §6.1, §6.5): which logical identity each
 * credential belongs to, given the rotation declarations and identity
 * documents a client holds.
 *
 * The answer is a function of those sets alone, so clients holding the same
 * declarations and documents agree on it whatever order they received them
 * in. More history can change it (§8.1).
 */

export interface ResolveIdentitiesInput {
  /** Rotation declarations, in any order. Malformed or unverifiable ones are ignored. */
  rotations: readonly KeyRotation[];
  /**
   * Current and historical identity documents of any of the credentials, in
   * any order. Recovery rotations are verified against the recovery policy
   * these establish (§6.2, §6.3), so without them no recovery rotation is
   * accepted.
   */
  documents?: readonly IdentityDocument[];
  /** Signature check for credentials that are not native `nid1` identities. */
  verify?: SignatureVerifier;
}

/** What a credential resolves to. */
export interface ResolvedIdentity {
  /** The identifier asked about. */
  id: string;
  /** The canonical identity identifier: the earliest credential of the chain (§6.5). */
  canonicalId: string;
  /** The logical identity's credentials, earliest first. */
  chain: string[];
  /** The credential the chain currently ends at. */
  currentId: string;
  /**
   * The position of `id` in `chain`. For the same logical review, records
   * signed by a later credential take precedence (§6.5).
   */
  rank: number;
  /** How each step was authorized: `authorities[i]` is the step from `chain[i]` to `chain[i + 1]`. */
  authorities: RotationAuthority[];
  /**
   * Whether `id` is revoked in the reviewer role because a recovery
   * rotation follows it in the chain (§6.5). It remains an identifier of the
   * same user as a review target.
   */
  revokedAsReviewer: boolean;
  /** Set if the chain stops at `at` because it has competing successors (§6.1). */
  contested?: { at: string; candidates: string[] };
  /**
   * Set if the history loops back on itself (§6.1): the chain stops before a
   * credential it already contains, or `id` lies on a loop of standard
   * rotations that no single chain leads into, which has no earliest
   * credential to belong to.
   */
  cyclic?: true;
  /**
   * Set if the chain stops at `at` because `successor` belongs to, or is
   * also claimed by, another identity's chain. identity.md does not define
   * merging two identities, so this one does not continue into it.
   */
  sharedSuccessor?: { at: string; successor: string };
}

/** The result of {@link resolveIdentities}. */
export interface IdentityResolver {
  /** Resolve any identifier. One that no counted declaration mentions resolves to itself. */
  resolve: (id: string) => ResolvedIdentity;
  /** The canonical identity identifier of `id` (§6.5, §6.6). */
  canonicalId: (id: string) => string;
  /** The recovery-policy history of the logical identity `id` belongs to, over its whole chain (§6.2). */
  recoveryPolicy: (id: string) => RecoveryPolicyHistory;
}

interface Chain {
  readonly root: string;
  readonly credentials: string[];
  readonly authorities: RotationAuthority[];
  current: string;
  contested?: { at: string; candidates: string[] };
  cyclic?: true;
  sharedSuccessor?: { at: string; successor: string };
}

/** A chain whose end, `from`, rotated to a credential not yet placed. */
interface Claim {
  chain: Chain;
  from: string;
  authority: RotationAuthority;
}

/**
 * Resolve every credential the given declarations mention to its logical
 * identity (identity.md §6.1, §6.5).
 *
 * 1. A standard rotation counts if it is well formed and both credentials
 *    signed it: that establishes it on its own. A recovery rotation is
 *    authorized by the policy of the chain that reaches its old credential
 *    (§6.2, §6.3), so it can only be judged once that chain is known. Until
 *    then it is pending, and it counts only if the new credential signed it
 *    and it could be authorized at all: its digest must name a policy that
 *    a document of its old credential, or of a credential before it,
 *    declares, hashed for one of those credentials as the canonical
 *    identity, and a quorum of that policy's keys must have signed it. Any
 *    other recovery rotation is ignored, like a declaration whose
 *    signatures fail.
 * 2. A credential is placed once every credential rotating into it has
 *    been placed and its rotations judged. No counted declaration leads into
 *    the first credential of a logical identity, which is its canonical
 *    identifier.
 * 3. At each credential, its recovery rotations are judged against the
 *    policy accepted for its chain so far, from the documents of the
 *    credentials already in the chain, and `resolveSuccessor` applies the
 *    precedence rules to pick its successor, if any. Only declarations that
 *    hold here extend a chain or close a loop.
 * 4. A successor joins the chain only if no other identity's chain also
 *    rotates into it (merges are not defined by identity.md). A successor
 *    that is contested, loses to a recovery rotation, or is claimed by two
 *    chains starts an identity of its own. A chain whose successor is
 *    already in it stops there, flagged `cyclic` (§6.1).
 * 5. Where the history loops, so that every credential left waits on
 *    another one:
 *    - a credential stops waiting for a pending recovery rotation from a
 *      credential that it leads to by standard rotations, since that
 *      rotation cannot be judged before it is placed;
 *    - failing that, recovery rotations lead each way. In each group of
 *      credentials waiting on one another, the credentials, and loops of
 *      standard rotations, that no other standard rotation in the group
 *      leads into are placed: those that a chain leads into if there are
 *      any, otherwise all of them. A loop of standard rotations is followed
 *      if exactly one chain leads into it (§6.1); otherwise each of its
 *      credentials stands alone, flagged `cyclic`, since it has no
 *      earliest credential.
 *
 * Histories without loops are resolved in time linear in their size, apart
 * from checking which recovery rotations could be authorized. Each loop
 * costs a pass over the credentials still unplaced.
 */
export function resolveIdentities(input: ResolveIdentitiesInput): IdentityResolver {
  const options = input.verify === undefined ? {} : { verify: input.verify };

  const documentsBySigner = new Map<string, IdentityDocument[]>();
  for (const document of input.documents ?? []) {
    if (isValidIdentityDocument(document)) append(documentsBySigner, document.id, document);
  }
  const historyOf = (identity: string, credentials: readonly string[]): RecoveryPolicyHistory =>
    resolveRecoveryPolicyHistory({
      identity,
      credentials,
      documents: credentials.flatMap((credential) => documentsBySigner.get(credential) ?? []),
      ...options,
    });

  const outgoing = new Map<string, KeyRotation[]>();
  const predecessors = new Map<string, Set<string>>();
  const standardSuccessors = new Map<string, Set<string>>();
  const standardPredecessors = new Map<string, Set<string>>();
  for (const declaration of countDeclarations(input.rotations, documentsBySigner, options)) {
    append(outgoing, declaration.old_id, declaration);
    addTo(predecessors, declaration.new_id, declaration.old_id);
    if (rotationAuthority(declaration) === 'standard') {
      addTo(standardSuccessors, declaration.old_id, declaration.new_id);
      addTo(standardPredecessors, declaration.new_id, declaration.old_id);
    }
  }
  const successorsOf = (id: string): string[] => [
    ...new Set((outgoing.get(id) ?? []).map((declaration) => declaration.new_id)),
  ];

  const credentials = [...new Set([...outgoing.keys(), ...predecessors.keys()])];
  /** The credentials rotating into each one that it still waits on. */
  const waitingOn = new Map(credentials.map((id) => [id, new Set(predecessors.get(id))]));
  const ready = credentials.filter((id) => waitingOn.get(id)?.size === 0);
  const placement = new Map<string, { chain: Chain; rank: number }>();
  const claims = new Map<string, Claim[]>();

  const startChain = (id: string): Chain => {
    const chain: Chain = { root: id, credentials: [id], authorities: [], current: id };
    placement.set(id, { chain, rank: 0 });
    return chain;
  };

  const extendChain = ({ chain, authority }: Claim, id: string): Chain => {
    chain.credentials.push(id);
    chain.authorities.push(authority);
    chain.current = id;
    placement.set(id, { chain, rank: chain.credentials.length - 1 });
    return chain;
  };

  const rejectClaims = (rejected: readonly { id: string; claim: Claim }[]): void => {
    for (const { id, claim } of rejected) {
      claim.chain.sharedSuccessor = { at: claim.from, successor: id };
    }
  };

  /** Place `id` in the one chain that claims it, or start a new one. */
  const take = (id: string): Chain => {
    const claimants = (claims.get(id) ?? []).map((claim) => ({ id, claim }));
    claims.delete(id);
    const [only] = claimants;
    if (only !== undefined && claimants.length === 1) return extendChain(only.claim, id);
    rejectClaims(claimants);
    return startChain(id);
  };

  /** Judge the rotations from `id`, the end of `chain`, and claim its successor for the chain. */
  const decide = (id: string, chain: Chain): void => {
    let policy: RecoveryPolicy | null | undefined;
    const verified = (outgoing.get(id) ?? []).filter((declaration) => {
      if (rotationAuthority(declaration) === 'standard') return true; // established by its signatures
      if (policy === undefined) {
        const history = historyOf(chain.root, chain.credentials);
        policy = history.status === 'accepted' ? history.policy : null;
      }
      return (
        policy !== null &&
        verifyKeyRotation(declaration, { ...options, recovery: { identity: chain.root, policy } })
      );
    });
    const successor = resolveSuccessor(id, verified);
    if (successor.status === 'none') return;
    if (successor.status === 'contested') {
      chain.contested = { at: id, candidates: successor.candidates };
      return;
    }
    const owner = placement.get(successor.newId)?.chain;
    if (owner === chain) chain.cyclic = true;
    else if (owner !== undefined) chain.sharedSuccessor = { at: id, successor: successor.newId };
    else append(claims, successor.newId, { chain, from: id, authority: successor.authority });
  };

  /** Stop `id` waiting on `on`, and queue it once it waits on nothing. */
  const stopWaiting = (id: string, on: string): void => {
    // Safe: every credential has an entry.
    const waiting = waitingOn.get(id)!;
    if (waiting.delete(on) && waiting.size === 0 && !placement.has(id)) ready.push(id);
  };

  /** Let the credentials `id` rotates to know that its rotations have been judged. */
  const release = (id: string): void => {
    for (const next of successorsOf(id)) stopWaiting(next, id);
  };

  /**
   * A credential that leads by standard rotations to the old credential of a
   * pending recovery rotation into it must be placed before that rotation
   * can be judged, so it stops waiting for it. If the rotation is accepted
   * later, its successor is already placed and the chain stops there.
   * Returns whether any credential stopped waiting.
   */
  const deferBackwardRecoveries = (unplaced: readonly string[]): boolean => {
    let deferred = false;
    for (const id of unplaced) {
      // Safe: every credential has an entry.
      const pending = [...waitingOn.get(id)!].filter(
        (from) => standardSuccessors.get(from)?.has(id) !== true,
      );
      if (pending.length === 0) continue;
      const ahead = reach(id, (node) =>
        [...(standardSuccessors.get(node) ?? [])].filter((next) => !placement.has(next)),
      );
      for (const from of pending.filter((from) => ahead.has(from))) {
        stopWaiting(id, from);
        deferred = true;
      }
    }
    return deferred;
  };

  /**
   * When recovery rotations lead each way, there is no order in which to
   * judge them. In each group of credentials that wait on one another and
   * on nothing outside the group, place the starts: the credentials, and
   * loops of standard rotations, that no other standard rotation in the
   * group leads into. Those that a chain leads into go first, if there are
   * any. Every start is placed before any rotation from one is judged, so
   * the order they are handled in does not matter.
   */
  const placeStarts = (unplaced: readonly string[]): void => {
    const groups = stronglyConnectedComponents(unplaced, (id) =>
      successorsOf(id).filter(
        (next) => !placement.has(next) && waitingOn.get(next)?.has(id) === true,
      ),
    );
    const starts: string[][] = [];
    for (const group of groups) {
      const members = new Set(group);
      // Safe: every credential has an entry.
      if (group.some((id) => [...waitingOn.get(id)!].some((from) => !members.has(from)))) continue;
      const within = (ids: ReadonlySet<string> | undefined): string[] =>
        [...(ids ?? [])].filter((other) => members.has(other));
      const parts = stronglyConnectedComponents(group, (id) => within(standardSuccessors.get(id)));
      const sources = parts.filter((part) =>
        part.every((id) =>
          within(standardPredecessors.get(id)).every((from) => part.includes(from)),
        ),
      );
      const claimed = sources.filter((part) => part.some((id) => claims.has(id)));
      starts.push(...(claimed.length > 0 ? claimed : sources));
    }

    const placed: [string, Chain][] = [];
    const alone: string[] = [];
    for (const part of starts) {
      const entering = part.flatMap((id) => (claims.get(id) ?? []).map((claim) => ({ id, claim })));
      const [only] = entering;
      if (part.length === 1) {
        for (const id of part) placed.push([id, take(id)]);
      } else if (only !== undefined && entering.length === 1) {
        placed.push([only.id, take(only.id)]); // follow the one chain that leads into the loop (§6.1)
      } else {
        rejectClaims(entering);
        for (const id of part) {
          claims.delete(id);
          startChain(id).cyclic = true;
          alone.push(id);
        }
      }
    }
    for (const [id, chain] of placed) decide(id, chain);
    for (const id of [...placed.map(([id]) => id), ...alone]) release(id);
  };

  /** Called when every credential left waits on another one. Returns `false` once everything is placed. */
  const breakDeadlock = (): boolean => {
    const unplaced = credentials.filter((id) => !placement.has(id));
    if (unplaced.length === 0) return false;
    if (!deferBackwardRecoveries(unplaced)) placeStarts(unplaced);
    return true;
  };

  do {
    for (let id = ready.pop(); id !== undefined; id = ready.pop()) {
      const chain = take(id);
      decide(id, chain);
      release(id);
    }
  } while (breakDeadlock());

  const resolve = (id: string): ResolvedIdentity => {
    const placed = placement.get(id);
    if (placed === undefined) {
      return {
        id,
        canonicalId: id,
        chain: [id],
        currentId: id,
        rank: 0,
        authorities: [],
        revokedAsReviewer: false,
      };
    }
    const { chain, rank } = placed;
    const resolved: ResolvedIdentity = {
      id,
      canonicalId: chain.root,
      chain: [...chain.credentials],
      currentId: chain.current,
      rank,
      authorities: [...chain.authorities],
      revokedAsReviewer: chain.authorities.lastIndexOf('recovery') >= rank,
    };
    if (chain.contested !== undefined) {
      resolved.contested = { at: chain.contested.at, candidates: [...chain.contested.candidates] };
    }
    if (chain.cyclic === true) resolved.cyclic = true;
    if (chain.sharedSuccessor !== undefined)
      resolved.sharedSuccessor = { ...chain.sharedSuccessor };
    return resolved;
  };

  return {
    resolve,
    canonicalId: (id) => placement.get(id)?.chain.root ?? id,
    recoveryPolicy: (id): RecoveryPolicyHistory => {
      const { canonicalId, chain } = resolve(id);
      return historyOf(canonicalId, chain);
    },
  };
}


/**
 * The declarations {@link resolveIdentities} counts (its step 1): each
 * distinct, well-formed declaration whose signatures that do not depend on
 * a recovery policy hold, except recovery rotations that no policy could
 * authorize.
 *
 * Which credentials come before a recovery rotation's old credential is
 * decided by the standard rotations and by the recovery rotations already
 * found plausible, repeating until no more are. So a recovery rotation that
 * can never be authorized does not make another one count either.
 */
function countDeclarations(
  rotations: readonly KeyRotation[],
  documentsBySigner: ReadonlyMap<string, readonly IdentityDocument[]>,
  options: { verify?: SignatureVerifier },
): KeyRotation[] {
  const verifyCredential = options.verify ?? verifyNativeSignature;
  const counted: KeyRotation[] = [];
  let pending: RecoveryRotation[] = [];
  const seen = new Set<string>();
  for (const value of rotations) {
    let declaration: KeyRotation;
    try {
      declaration = validateKeyRotation(value);
    } catch {
      continue;
    }
    const key = canonicalizeJson(declaration);
    if (seen.has(key)) continue;
    seen.add(key);
    if ('old_signature' in declaration) {
      if (verifyKeyRotation(declaration, options)) counted.push(declaration);
    } else if (
      verifyCredential(
        { ...rotationPayload(declaration), signature: declaration.new_signature },
        declaration.new_id,
      )
    ) {
      pending.push(declaration);
    }
  }

  /** The nonempty policies the verified documents of each credential declare. */
  const declared = new Map<string, RecoveryPolicy[]>();
  const policiesOf = (credential: string): RecoveryPolicy[] => {
    let policies = declared.get(credential);
    if (policies === undefined) {
      policies = [];
      for (const document of documentsBySigner.get(credential) ?? []) {
        const policy = recoveryPolicyOf(document);
        if (policy.recovery_keys.length === 0) continue;
        if (policies.some((known) => recoveryPoliciesEqual(known, policy))) continue;
        if (verifyIdentityDocument(document, options)) policies.push(policy);
      }
      declared.set(credential, policies);
    }
    return policies;
  };

  const before = new Map<string, Set<string>>();
  for (const { old_id, new_id } of counted) addTo(before, new_id, old_id);
  // The canonical identity whose policy authorizes a recovery rotation is
  // its old credential or one before it, and the policy is one of their
  // documents' (§6.2, §6.3): the digest is that policy hashed for that
  // identity, and a quorum of the policy's keys signed.
  const couldBeAuthorized = (declaration: RecoveryRotation): boolean => {
    const lineage = [...reach(declaration.old_id, (id) => before.get(id) ?? [])];
    const policies = lineage.flatMap(policiesOf);
    return lineage.some((identity) =>
      policies.some(
        (policy) =>
          hashRecoveryPolicy(identity, policy) === declaration.recovery_policy &&
          verifyKeyRotation(declaration, { ...options, recovery: { identity, policy } }),
      ),
    );
  };
  for (;;) {
    const plausible = pending.filter(couldBeAuthorized);
    if (plausible.length === 0) return counted;
    for (const declaration of plausible) {
      counted.push(declaration);
      addTo(before, declaration.new_id, declaration.old_id);
    }
    pending = pending.filter((declaration) => !plausible.includes(declaration));
  }
}

function append<K, V>(map: Map<K, V[]>, key: K, value: V): void {
  const list = map.get(key);
  if (list === undefined) map.set(key, [value]);
  else list.push(value);
}


function addTo<K, V>(map: Map<K, Set<V>>, key: K, value: V): void {
  const set = map.get(key);
  if (set === undefined) map.set(key, new Set([value]));
  else set.add(value);
}

/** `start` and every node reachable from it by `next`. */
function reach(start: string, next: (node: string) => Iterable<string>): Set<string> {
  const reached = new Set([start]);
  for (const node of reached) for (const following of next(node)) reached.add(following);
  return reached;
}

/**
 * The strongly connected components of a directed graph, by Tarjan's
 * algorithm, without recursion so that a long history cannot exhaust the
 * call stack.
 */
function stronglyConnectedComponents(
  nodes: readonly string[],
  successorsOf: (node: string) => readonly string[],
): string[][] {
  interface Visit {
    node: string;
    index: number;
    low: number;
    successors: readonly string[];
    next: number;
  }
  const visits = new Map<string, Visit>();
  const stack: Visit[] = [];
  const onStack = new Set<Visit>();
  const components: string[][] = [];

  for (const start of nodes) {
    if (visits.has(start)) continue;
    const path: Visit[] = [];
    const enter = (node: string): void => {
      const index = visits.size;
      const visit: Visit = { node, index, low: index, successors: successorsOf(node), next: 0 };
      visits.set(node, visit);
      stack.push(visit);
      onStack.add(visit);
      path.push(visit);
    };
    enter(start);
    for (let visit = path[path.length - 1]; visit !== undefined; visit = path[path.length - 1]) {
      const successor = visit.successors[visit.next];
      if (successor !== undefined) {
        visit.next += 1;
        const seen = visits.get(successor);
        if (seen === undefined) enter(successor);
        else if (onStack.has(seen)) visit.low = Math.min(visit.low, seen.index);
        continue;
      }
      path.pop();
      const parent = path[path.length - 1];
      if (parent !== undefined) parent.low = Math.min(parent.low, visit.low);
      if (visit.low !== visit.index) continue;
      const component: string[] = [];
      for (let member = stack.pop(); member !== undefined; member = stack.pop()) {
        onStack.delete(member);
        component.push(member.node);
        if (member === visit) break;
      }
      components.push(component);
    }
  }
  return components;
}
