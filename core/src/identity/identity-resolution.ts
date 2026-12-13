import { canonicalizeJson } from '../canonicalization/jcs.js';
import { isValidIdentityDocument, type IdentityDocument } from './identity-document.js';
import {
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
   * credential it already contains, or `id` lies on a loop that no single
   * chain leads into, which has no earliest credential to belong to.
   */
  cyclic?: true;
  /**
   * Set if the chain stops at `at` because `successor` is also claimed by
   * another identity's chain. identity.md does not define merging two
   * identities, so this one does not continue into it.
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
 * 1. A declaration counts if it is well formed and every signature on it
 *    that does not depend on a recovery policy holds: both credentials' for
 *    a standard rotation, the new credential's for a recovery rotation.
 * 2. A credential is placed once every credential rotating into it has
 *    been. No counted declaration leads into the first credential of a
 *    logical identity, which is its canonical identifier.
 * 3. At each credential, the recovery rotations from it are verified
 *    against the recovery policy accepted for its identity so far, from the
 *    documents of the credentials already in the chain (§6.2, §6.3), and
 *    `resolveSuccessor` applies the precedence rules to pick its successor,
 *    if any.
 * 4. A successor joins the chain only if no other identity's chain also
 *    rotates into it (merges are not defined by identity.md). A successor
 *    that is contested, loses to a recovery rotation, or is claimed by two
 *    chains starts an identity of its own.
 * 5. Where the history loops, a chain that leads into the loop is followed
 *    until it would repeat a credential (§6.1). A loop that no chain, or
 *    more than one, leads into joins no chain, and each of its credentials
 *    stands alone, flagged `cyclic`.
 *
 * Histories without loops are resolved in time linear in their size. Each
 * loop costs a pass over the credentials still unplaced.
 */
export function resolveIdentities(input: ResolveIdentitiesInput): IdentityResolver {
  const options = input.verify === undefined ? {} : { verify: input.verify };
  const verifyCredential = input.verify ?? verifyNativeSignature;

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
  const seen = new Set<string>();
  for (const value of input.rotations) {
    let declaration: KeyRotation;
    try {
      declaration = validateKeyRotation(value);
    } catch {
      continue;
    }
    const key = canonicalizeJson(declaration);
    if (seen.has(key)) continue;
    seen.add(key);
    const holds =
      rotationAuthority(declaration) === 'standard'
        ? verifyKeyRotation(declaration, options)
        : verifyCredential(
            { ...rotationPayload(declaration), signature: declaration.new_signature },
            declaration.new_id,
          );
    if (!holds) continue;
    append(outgoing, declaration.old_id, declaration);
    const from = predecessors.get(declaration.new_id) ?? new Set<string>();
    predecessors.set(declaration.new_id, from.add(declaration.old_id));
  }
  const successorsOf = (id: string): string[] => [
    ...new Set((outgoing.get(id) ?? []).map((declaration) => declaration.new_id)),
  ];

  const credentials = [...new Set([...outgoing.keys(), ...predecessors.keys()])];
  /** How many of each credential's predecessors have not been placed yet. */
  const waiting = new Map(credentials.map((id) => [id, predecessors.get(id)?.size ?? 0]));
  const ready = credentials.filter((id) => waiting.get(id) === 0);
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

  /** Pick the successor of `id`, the end of `chain`, and claim it for the chain. */
  const decide = (id: string, chain: Chain): void => {
    let policy: RecoveryPolicy | null | undefined;
    const verified = (outgoing.get(id) ?? []).filter((declaration) => {
      if (rotationAuthority(declaration) === 'standard') return true; // fully verified above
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

  /** Let the credentials `id` rotates to know it has been placed. */
  const release = (id: string): void => {
    for (const next of successorsOf(id)) {
      // Safe: every successor has an entry, counting its distinct predecessors.
      const left = waiting.get(next)! - 1;
      waiting.set(next, left);
      if (left === 0 && !placement.has(next)) ready.push(next);
    }
  };

  /** Place `id` in the one chain that claims it, or start a new one, and decide its successor. */
  const place = (id: string): void => {
    const claimants = (claims.get(id) ?? []).map((claim) => ({ id, claim }));
    claims.delete(id);
    const [only] = claimants;
    let chain: Chain;
    if (only !== undefined && claimants.length === 1) {
      chain = extendChain(only.claim, id);
    } else {
      rejectClaims(claimants);
      chain = startChain(id);
    }
    decide(id, chain);
    release(id);
  };

  /**
   * Called when every credential not yet placed waits on another one: the
   * history loops. Handles each loop that nothing unplaced outside it leads
   * into. Returns `false` once everything is placed.
   */
  const breakLoops = (): boolean => {
    const unplaced = credentials.filter((id) => !placement.has(id));
    if (unplaced.length === 0) return false;
    const components = stronglyConnectedComponents(unplaced, (id) =>
      successorsOf(id).filter((next) => !placement.has(next)),
    );
    const entryless = components.filter((component) => {
      const members = new Set(component);
      return component.every((id) =>
        [...(predecessors.get(id) ?? [])].every((p) => placement.has(p) || members.has(p)),
      );
    });
    // These loops do not lead into each other, so the order they are handled in does not matter.
    for (const loop of entryless) {
      const entering = loop.flatMap((id) => (claims.get(id) ?? []).map((claim) => ({ id, claim })));
      const [only] = entering;
      if (only !== undefined && entering.length === 1) {
        place(only.id); // follow the one chain that leads in (§6.1)
        continue;
      }
      rejectClaims(entering);
      for (const id of loop) {
        claims.delete(id);
        startChain(id).cyclic = true;
      }
      for (const id of loop) release(id);
    }
    return true;
  };

  do {
    for (let id = ready.pop(); id !== undefined; id = ready.pop()) place(id);
  } while (breakLoops());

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

function append<K, V>(map: Map<K, V[]>, key: K, value: V): void {
  const list = map.get(key);
  if (list === undefined) map.set(key, [value]);
  else list.push(value);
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
