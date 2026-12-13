import { describe, expect, it } from 'vitest';
import {
  createIdentityDocument,
  type CreateIdentityDocumentInput,
  type IdentityDocument,
} from '../../src/identity/identity-document.js';
import { resolveIdentities } from '../../src/identity/identity-resolution.js';
import { encodeNid1, generateKeypair, type Keypair } from '../../src/identity/keypair.js';
import {
  hashRecoveryPolicy,
  normalizeRecoveryPolicy,
  recoveryPolicyChangePayload,
  signRecoveryPolicyChange,
} from '../../src/identity/recovery-policy.js';
import {
  createRecoveryRotation,
  createStandardRotation,
  type KeyRotation,
  type StandardRotation,
} from '../../src/identity/rotation.js';

const key = (n: number): Keypair => generateKeypair(new Uint8Array(32).fill(n));
const id = (kp: Keypair): string => encodeNid1(kp.publicKey);

const A = key(81);
const B = key(82);
const C = key(83);
const E = key(84); // an attacker's key, or simply a competing successor
const RK1 = key(85);
const RK2 = key(86);
const D = key(88);
const A_ID = id(A);
const B_ID = id(B);
const C_ID = id(C);
const E_ID = id(E);
const D_ID = id(D);
const RK1_ID = id(RK1);
const RK2_ID = id(RK2);

const T = 1_700_000_000;

function document(
  signer: Keypair,
  timestamp: number,
  fields: Omit<CreateIdentityDocumentInput, 'id' | 'timestamp'> = {},
): IdentityDocument {
  return createIdentityDocument({ id: id(signer), timestamp, ...fields }, signer.secretKey);
}

function standard(from: Keypair, to: Keypair, timestamp = T): StandardRotation {
  return createStandardRotation({ timestamp }, from.secretKey, to.secretKey);
}

/** A recovery rotation of `oldId` for logical identity `canonical`, invoking `keys` with threshold 1. */
function recovery(
  oldId: string,
  to: Keypair,
  keys: readonly string[],
  signers: readonly Keypair[],
  canonical = A_ID,
  timestamp = T,
): KeyRotation {
  const policy = normalizeRecoveryPolicy({ recovery_keys: keys });
  return createRecoveryRotation(
    { old_id: oldId, recovery_policy: hashRecoveryPolicy(canonical, policy), timestamp },
    signers.map((k) => k.secretKey),
    to.secretKey,
  );
}

describe('resolveIdentities — identities without rotations', () => {
  it('resolves an identifier nobody has rotated to itself', () => {
    expect(resolveIdentities({ rotations: [] }).resolve(A_ID)).toEqual({
      id: A_ID,
      canonicalId: A_ID,
      chain: [A_ID],
      currentId: A_ID,
      rank: 0,
      authorities: [],
      revokedAsReviewer: false,
    });
  });
});

describe('resolveIdentities — standard rotations (identity.md §6.1, §6.5)', () => {
  it('makes the earliest credential canonical and the latest current', () => {
    const resolver = resolveIdentities({ rotations: [standard(B, C, T + 10), standard(A, B)] });
    for (const [credential, rank] of [
      [A_ID, 0],
      [B_ID, 1],
      [C_ID, 2],
    ] as const) {
      expect(resolver.resolve(credential)).toMatchObject({
        canonicalId: A_ID,
        chain: [A_ID, B_ID, C_ID],
        currentId: C_ID,
        rank,
        revokedAsReviewer: false,
      });
    }
    expect(resolver.canonicalId(C_ID)).toBe(A_ID);
  });

  it('ignores a declaration whose signatures do not verify', () => {
    const forged = { ...standard(A, B), old_signature: standard(E, B).old_signature };
    expect(resolveIdentities({ rotations: [forged] }).canonicalId(B_ID)).toBe(B_ID);
  });

  it('ignores a value that is not a valid declaration', () => {
    const resolver = resolveIdentities({ rotations: [{ type: 'key_rotation' } as never] });
    expect(resolver.canonicalId(A_ID)).toBe(A_ID);
  });

  it('does not merge across a contested fork, but keeps each branch’s own continuity (§6.6)', () => {
    const resolver = resolveIdentities({
      rotations: [standard(A, B), standard(A, C), standard(B, D, T + 10)],
    });
    expect(resolver.resolve(A_ID)).toMatchObject({
      canonicalId: A_ID,
      chain: [A_ID],
      contested: { at: A_ID, candidates: [B_ID, C_ID].sort() },
    });
    expect(resolver.canonicalId(B_ID)).toBe(B_ID);
    expect(resolver.canonicalId(C_ID)).toBe(C_ID);
    expect(resolver.canonicalId(D_ID)).toBe(B_ID);
  });

  it('does not merge two identities that rotate into the same successor', () => {
    const resolver = resolveIdentities({ rotations: [standard(A, C), standard(B, C, T + 10)] });
    expect(resolver.resolve(C_ID)).toMatchObject({ canonicalId: C_ID, chain: [C_ID] });
    expect(resolver.resolve(A_ID)).toMatchObject({
      chain: [A_ID],
      sharedSuccessor: { at: A_ID, successor: C_ID },
    });
    expect(resolver.resolve(B_ID)).toMatchObject({
      chain: [B_ID],
      sharedSuccessor: { at: B_ID, successor: C_ID },
    });
  });
});

describe('resolveIdentities — histories that loop (identity.md §6.1)', () => {
  it('follows a chain into a loop and stops before the credential that would repeat', () => {
    const resolver = resolveIdentities({
      rotations: [standard(D, A), standard(A, B), standard(B, A, T + 10)],
    });
    expect(resolver.resolve(B_ID)).toMatchObject({
      canonicalId: D_ID,
      chain: [D_ID, A_ID, B_ID],
      cyclic: true,
    });
  });

  it('keeps the credentials of a loop no chain leads into apart', () => {
    const resolver = resolveIdentities({ rotations: [standard(A, B), standard(B, A, T + 10)] });
    expect(resolver.resolve(A_ID)).toMatchObject({
      canonicalId: A_ID,
      chain: [A_ID],
      cyclic: true,
    });
    expect(resolver.resolve(B_ID)).toMatchObject({
      canonicalId: B_ID,
      chain: [B_ID],
      cyclic: true,
    });
  });

  it('does not let two chains that lead into the same loop claim it', () => {
    const resolver = resolveIdentities({
      rotations: [standard(D, A), standard(E, B), standard(A, B), standard(B, A, T + 10)],
    });
    expect(resolver.resolve(A_ID)).toMatchObject({ chain: [A_ID], cyclic: true });
    expect(resolver.resolve(B_ID)).toMatchObject({ chain: [B_ID], cyclic: true });
    expect(resolver.resolve(D_ID)).toMatchObject({
      chain: [D_ID],
      sharedSuccessor: { at: D_ID, successor: A_ID },
    });
    expect(resolver.resolve(E_ID)).toMatchObject({
      chain: [E_ID],
      sharedSuccessor: { at: E_ID, successor: B_ID },
    });
  });

  it('follows a chain through nested loops until it is contested', () => {
    const resolver = resolveIdentities({
      rotations: [
        standard(D, A),
        standard(A, B),
        standard(B, A, T + 10),
        standard(B, C, T + 10),
        standard(C, B, T + 20),
      ],
    });
    expect(resolver.resolve(B_ID)).toMatchObject({
      canonicalId: D_ID,
      chain: [D_ID, A_ID, B_ID],
      contested: { at: B_ID, candidates: [A_ID, C_ID].sort() },
    });
    expect(resolver.resolve(C_ID)).toMatchObject({
      canonicalId: C_ID,
      chain: [C_ID],
      sharedSuccessor: { at: C_ID, successor: B_ID },
    });
  });
});

describe('resolveIdentities — recovery rotations (identity.md §6.1, §6.3, §6.5)', () => {
  const registered = document(A, T - 100, { recovery_keys: [RK1_ID] });

  it('lets a recovery rotation outrank the compromised credential’s standard rotation', () => {
    const hijack = standard(A, E, T + 50);
    const recovered = recovery(A_ID, B, [RK1_ID], [RK1], A_ID, T + 10);
    const resolver = resolveIdentities({ rotations: [hijack, recovered], documents: [registered] });
    expect(resolver.resolve(B_ID)).toMatchObject({
      canonicalId: A_ID,
      chain: [A_ID, B_ID],
      authorities: ['recovery'],
    });
    // The losing branch is not part of the recovered identity (§6.1).
    expect(resolver.canonicalId(E_ID)).toBe(E_ID);
  });

  it('revokes every credential before the recovery for the reviewer role, but not the ones after', () => {
    const resolver = resolveIdentities({
      rotations: [recovery(A_ID, B, [RK1_ID], [RK1]), standard(B, C, T + 10)],
      documents: [registered],
    });
    expect(resolver.resolve(A_ID).revokedAsReviewer).toBe(true);
    expect(resolver.resolve(B_ID).revokedAsReviewer).toBe(false);
    expect(resolver.resolve(C_ID).revokedAsReviewer).toBe(false);
  });

  it('does not accept a recovery rotation when no recovery policy was registered', () => {
    const resolver = resolveIdentities({
      rotations: [recovery(A_ID, B, [RK1_ID], [RK1])],
      documents: [document(A, T - 100)],
    });
    expect(resolver.canonicalId(B_ID)).toBe(B_ID);
    expect(resolver.resolve(A_ID).revokedAsReviewer).toBe(false);
  });

  it('does not accept a recovery rotation without the identity’s documents to establish its policy', () => {
    const resolver = resolveIdentities({ rotations: [recovery(A_ID, B, [RK1_ID], [RK1])] });
    expect(resolver.canonicalId(B_ID)).toBe(B_ID);
  });

  it('does not accept a recovery rotation invoking keys other than the accepted policy’s', () => {
    const resolver = resolveIdentities({
      rotations: [recovery(A_ID, B, [RK2_ID], [RK2])],
      documents: [registered],
    });
    expect(resolver.canonicalId(B_ID)).toBe(B_ID);
  });

  it('verifies a later recovery against the policy as changed by a successor, hashed for the canonical identity', () => {
    const previous = normalizeRecoveryPolicy({ recovery_keys: [RK1_ID] });
    const next = normalizeRecoveryPolicy({ recovery_keys: [RK2_ID] });
    const previousHash = hashRecoveryPolicy(A_ID, previous);
    const payload = recoveryPolicyChangePayload({
      identity: A_ID,
      previous_policy_hash: previousHash,
      policy: next,
      timestamp: T + 20,
    });
    const changedBySuccessor = document(B, T + 20, {
      recovery_keys: [RK2_ID],
      recovery_policy_previous_hash: previousHash,
      recovery_policy_signatures: [signRecoveryPolicyChange(payload, RK1.secretKey)],
    });
    const documents = [registered, changedBySuccessor];

    const viaNewPolicy = resolveIdentities({
      rotations: [standard(A, B, T + 10), recovery(B_ID, C, [RK2_ID], [RK2], A_ID, T + 30)],
      documents,
    });
    expect(viaNewPolicy.resolve(C_ID)).toMatchObject({
      canonicalId: A_ID,
      chain: [A_ID, B_ID, C_ID],
      authorities: ['standard', 'recovery'],
    });
    expect(viaNewPolicy.resolve(A_ID).revokedAsReviewer).toBe(true);
    expect(viaNewPolicy.resolve(B_ID).revokedAsReviewer).toBe(true);
    expect(viaNewPolicy.recoveryPolicy(A_ID)).toMatchObject({ status: 'accepted', policy: next });

    const viaOldPolicy = resolveIdentities({
      rotations: [standard(A, B, T + 10), recovery(B_ID, C, [RK1_ID], [RK1], A_ID, T + 30)],
      documents,
    });
    expect(viaOldPolicy.canonicalId(C_ID)).toBe(C_ID);
  });

  it('treats recovery rotations to different successors as contested', () => {
    const resolver = resolveIdentities({
      rotations: [recovery(A_ID, B, [RK1_ID], [RK1]), recovery(A_ID, C, [RK1_ID], [RK1])],
      documents: [registered],
    });
    expect(resolver.resolve(A_ID).contested).toEqual({ at: A_ID, candidates: [B_ID, C_ID].sort() });
    expect(resolver.resolve(A_ID).revokedAsReviewer).toBe(false);
  });
});

describe('resolveIdentities — determinism', () => {
  it('gives the same answers whatever order rotations and documents arrive in', () => {
    const rotations = [
      standard(A, E, T + 50),
      recovery(A_ID, B, [RK1_ID], [RK1], A_ID, T + 10),
      standard(B, C, T + 60),
    ];
    const documents = [document(A, T - 100, { recovery_keys: [RK1_ID] }), document(B, T + 70)];
    const forward = resolveIdentities({ rotations, documents });
    const backward = resolveIdentities({
      rotations: [...rotations].reverse(),
      documents: [...documents].reverse(),
    });
    for (const credential of [A_ID, B_ID, C_ID, E_ID]) {
      expect(backward.resolve(credential)).toEqual(forward.resolve(credential));
    }
  });

  it('gives the same answers for looping histories whatever order they arrive in', () => {
    const rotations = [
      standard(D, A),
      standard(E, C),
      standard(A, B),
      standard(B, A, T + 10),
      standard(B, C, T + 10),
      standard(C, B, T + 20),
    ];
    const orders = [
      rotations,
      [...rotations].reverse(),
      [...rotations.slice(3), ...rotations.slice(0, 3)],
    ];
    const answers = orders.map((order) => {
      const resolver = resolveIdentities({ rotations: order });
      return [A_ID, B_ID, C_ID, D_ID, E_ID].map((credential) => resolver.resolve(credential));
    });
    expect(answers[1]).toEqual(answers[0]);
    expect(answers[2]).toEqual(answers[0]);
  });

  it('accepts a caller-supplied verifier for other substrates', () => {
    const resolver = resolveIdentities({ rotations: [standard(A, B)], verify: () => false });
    expect(resolver.canonicalId(B_ID)).toBe(B_ID);
  });
});
