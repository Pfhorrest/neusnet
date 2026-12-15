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

  it('does not accept a recovery rotation the new credential did not sign', () => {
    const forged = {
      ...recovery(A_ID, B, [RK1_ID], [RK1]),
      new_signature: recovery(A_ID, C, [RK1_ID], [RK1]).new_signature,
    };
    const resolver = resolveIdentities({ rotations: [forged], documents: [registered] });
    expect(resolver.canonicalId(B_ID)).toBe(B_ID);
  });

  it('does not take a recovery policy from a document that fails its signature or is malformed', () => {
    const tampered = { ...registered, timestamp: registered.timestamp + 1 };
    const resolver = resolveIdentities({
      rotations: [recovery(A_ID, B, [RK1_ID], [RK1])],
      documents: [tampered, { id: A_ID } as unknown as IdentityDocument],
    });
    expect(resolver.canonicalId(B_ID)).toBe(B_ID);
  });

  it('accepts a recovery rotation whose policy several documents repeat', () => {
    const resolver = resolveIdentities({
      rotations: [recovery(A_ID, B, [RK1_ID], [RK1])],
      documents: [registered, document(A, T - 50, { recovery_keys: [RK1_ID] })],
    });
    expect(resolver.canonicalId(B_ID)).toBe(A_ID);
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


describe('resolveIdentities — recovery rotations that would close a loop (identity.md §6.1, §6.3)', () => {
  // B rotated to A. A's recovery rotation back to B can only be judged
  // against the policy of the chain that reaches A, so until it is
  // authorized it must not make the history loop (regression).
  const expectPlainChain = (resolver: ReturnType<typeof resolveIdentities>): void => {
    for (const credential of [A_ID, B_ID]) {
      const resolved = resolver.resolve(credential);
      expect(resolved).toMatchObject({
        canonicalId: B_ID,
        chain: [B_ID, A_ID],
        currentId: A_ID,
        authorities: ['standard'],
        revokedAsReviewer: false,
      });
      expect(resolved.cyclic).toBeUndefined();
    }
  };

  it('does not let a recovery rotation with no established policy close a loop', () => {
    expectPlainChain(
      resolveIdentities({
        rotations: [standard(B, A), recovery(A_ID, B, [RK1_ID], [RK1], B_ID, T + 10)],
      }),
    );
  });

  it('does not let a recovery rotation signed by keys outside its policy close a loop', () => {
    expectPlainChain(
      resolveIdentities({
        rotations: [standard(B, A), recovery(A_ID, B, [RK1_ID], [RK2], B_ID, T + 10)],
        documents: [document(B, T - 100, { recovery_keys: [RK1_ID] })],
      }),
    );
  });

  it('does not let a recovery rotation authorized for another canonical identity close a loop', () => {
    // RK1 signed, but for A as the canonical identity; in the chain B → A it is B.
    expectPlainChain(
      resolveIdentities({
        rotations: [standard(B, A), recovery(A_ID, B, [RK1_ID], [RK1], A_ID, T + 10)],
        documents: [document(A, T - 100, { recovery_keys: [RK1_ID] })],
      }),
    );
  });

  it('still reports the loop when the recovery rotation is authorized', () => {
    const resolver = resolveIdentities({
      rotations: [standard(B, A), recovery(A_ID, B, [RK1_ID], [RK1], B_ID, T + 10)],
      documents: [document(B, T - 100, { recovery_keys: [RK1_ID] })],
    });
    for (const credential of [A_ID, B_ID]) {
      expect(resolver.resolve(credential)).toMatchObject({
        canonicalId: B_ID,
        chain: [B_ID, A_ID],
        currentId: A_ID,
        authorities: ['standard'],
        revokedAsReviewer: false,
        cyclic: true,
      });
    }
  });

  it('follows a chain into a loop that an authorized recovery rotation closes', () => {
    const resolver = resolveIdentities({
      rotations: [
        standard(D, B),
        standard(B, A, T + 10),
        recovery(A_ID, B, [RK1_ID], [RK1], D_ID, T + 20),
      ],
      documents: [document(D, T - 100, { recovery_keys: [RK1_ID] })],
    });
    expect(resolver.resolve(A_ID)).toMatchObject({
      canonicalId: D_ID,
      chain: [D_ID, B_ID, A_ID],
      currentId: A_ID,
      cyclic: true,
    });
  });

  // A → B and C → A are recovery rotations, B → C a standard one. Each
  // recovery rotation is authorized by a policy of the identity it names
  // (A's and B's), so either A or B could be the earliest credential.
  const aToB = (canonical: string): KeyRotation =>
    recovery(A_ID, B, [RK1_ID], [RK1], canonical, T + 10);
  const bPolicy = document(B, T - 100, { recovery_keys: [RK2_ID] });

  it('starts both chains when recovery rotations lead each way and no chain leads in', () => {
    const rotations = [
      aToB(A_ID),
      standard(B, C, T + 20),
      recovery(C_ID, A, [RK2_ID], [RK2], B_ID),
      standard(C, E, T + 40), // outranked by C's recovery rotation, so E stands alone
    ];
    const documents = [document(A, T - 100, { recovery_keys: [RK1_ID] }), bPolicy];
    const resolver = resolveIdentities({ rotations, documents });
    expect(resolver.resolve(A_ID)).toMatchObject({
      canonicalId: A_ID,
      chain: [A_ID],
      sharedSuccessor: { at: A_ID, successor: B_ID },
    });
    expect(resolver.resolve(C_ID)).toMatchObject({
      canonicalId: B_ID,
      chain: [B_ID, C_ID],
      sharedSuccessor: { at: C_ID, successor: A_ID },
    });
    expect(resolver.resolve(E_ID)).toMatchObject({ canonicalId: E_ID, chain: [E_ID] });
    const reversed = resolveIdentities({
      rotations: [...rotations].reverse(),
      documents: [...documents].reverse(),
    });
    for (const credential of [A_ID, B_ID, C_ID, E_ID]) {
      expect(reversed.resolve(credential)).toEqual(resolver.resolve(credential));
    }
  });

  it('continues a chain that leads into such a history before starting another', () => {
    // D → A leads in. A → B and C → A are both authorized for D's identity;
    // C → A is only plausible once A → B is.
    const resolver = resolveIdentities({
      rotations: [
        standard(D, A),
        aToB(D_ID),
        standard(B, C, T + 20),
        recovery(C_ID, A, [RK1_ID], [RK1], D_ID, T + 30),
      ],
      documents: [document(A, T - 100, { recovery_keys: [RK1_ID] })],
    });
    expect(resolver.resolve(C_ID)).toMatchObject({
      canonicalId: D_ID,
      chain: [D_ID, A_ID, B_ID, C_ID],
      authorities: ['standard', 'recovery', 'standard'],
      cyclic: true,
    });
    expect(resolver.resolve(A_ID).revokedAsReviewer).toBe(true);
    expect(resolver.resolve(B_ID).revokedAsReviewer).toBe(false);
  });
});

describe('resolveIdentities — accepted given the documents available (identity.md §6.2, §8.1)', () => {
  const rk1 = normalizeRecoveryPolicy({ recovery_keys: [RK1_ID] });
  const rk2 = normalizeRecoveryPolicy({ recovery_keys: [RK2_ID] });

  it('keeps a recovered successor apart while the policy that would authorize it is unknown', () => {
    // A → B by recovery, with none of A's documents available. B registers
    // RK2 and is recovered to C under it.
    const fromA = recovery(A_ID, B, [RK1_ID], [RK1], A_ID, T + 10);
    const fromB = recovery(B_ID, C, [RK2_ID], [RK2], B_ID, T + 30);
    const bDocument = document(B, T + 20, { recovery_keys: [RK2_ID] });

    const provisional = resolveIdentities({ rotations: [fromA, fromB], documents: [bDocument] });
    expect(provisional.resolve(A_ID)).toMatchObject({
      canonicalId: A_ID,
      chain: [A_ID],
      revokedAsReviewer: false,
    });
    expect(provisional.resolve(C_ID)).toMatchObject({
      canonicalId: B_ID,
      chain: [B_ID, C_ID],
      authorities: ['recovery'],
    });
    expect(provisional.resolve(B_ID).revokedAsReviewer).toBe(true);

    // A's document registering RK1 turns up. A → B is now authorized, so B
    // joins A's identity; B's own policy was never authorized by RK1, so
    // B → C no longer is.
    const complete = resolveIdentities({
      rotations: [fromA, fromB],
      documents: [bDocument, document(A, T - 100, { recovery_keys: [RK1_ID] })],
    });
    expect(complete.resolve(B_ID)).toMatchObject({
      canonicalId: A_ID,
      chain: [A_ID, B_ID],
      authorities: ['recovery'],
      revokedAsReviewer: false,
    });
    expect(complete.resolve(A_ID).revokedAsReviewer).toBe(true);
    expect(complete.resolve(C_ID)).toMatchObject({ canonicalId: C_ID, chain: [C_ID] });
    expect(complete.recoveryPolicy(B_ID)).toMatchObject({
      status: 'accepted',
      policy: rk1,
      rejected: [{ document: bDocument, reason: 'missing-previous-hash' }],
    });
  });

  it('accepts a successor’s policy provisionally, and rejects it once an earlier policy turns up', () => {
    // A → B by standard rotation, with none of A's documents available.
    // B's document is the earliest known, so it sets the chain's first
    // policy, RK2, and B is recovered to C under it.
    const toB = standard(A, B, T + 10);
    const bDocument = document(B, T + 20, { recovery_keys: [RK2_ID] });
    const toC = recovery(B_ID, C, [RK2_ID], [RK2], A_ID, T + 30);

    const provisional = resolveIdentities({ rotations: [toB, toC], documents: [bDocument] });
    expect(provisional.resolve(C_ID)).toMatchObject({
      canonicalId: A_ID,
      chain: [A_ID, B_ID, C_ID],
      authorities: ['standard', 'recovery'],
    });
    expect(provisional.recoveryPolicy(A_ID)).toMatchObject({ status: 'accepted', policy: rk2 });

    // A's earlier document registering RK1 turns up. RK1 never authorized
    // B's change, so the change is rejected, and so is the recovery that
    // relied on it: C is no longer A's successor.
    const complete = resolveIdentities({
      rotations: [toB, toC],
      documents: [bDocument, document(A, T - 100, { recovery_keys: [RK1_ID] })],
    });
    expect(complete.resolve(B_ID)).toMatchObject({
      canonicalId: A_ID,
      chain: [A_ID, B_ID],
      currentId: B_ID,
      authorities: ['standard'],
      revokedAsReviewer: false,
    });
    expect(complete.resolve(C_ID)).toMatchObject({ canonicalId: C_ID, chain: [C_ID] });
    expect(complete.recoveryPolicy(A_ID)).toMatchObject({
      status: 'accepted',
      policy: rk1,
      rejected: [{ document: bDocument, reason: 'missing-previous-hash' }],
    });
  });
});

describe('resolveIdentities — random histories', () => {
  /** A small seeded generator (mulberry32), so that a failure can be reproduced. */
  const generator = (seed: number): (() => number) => {
    let state = seed >>> 0;
    return () => {
      state = (state + 0x6d2b79f5) >>> 0;
      let t = state;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };
  const credentials = [A, B, C, D, E];
  const policyKeys = [RK1, RK2];
  const JUNK = key(89); // a recovery key no document ever registers

  function randomHistory(random: () => number): {
    rotations: KeyRotation[];
    documents: IdentityDocument[];
  } {
    const pick = <T>(items: readonly T[]): T =>
      // Safe: every list passed here is non-empty.
      items[Math.floor(random() * items.length)]!;
    const rotations: KeyRotation[] = [];
    const count = 1 + Math.floor(random() * 6);
    for (let i = 0; i < count; i++) {
      const from = pick(credentials);
      const to = pick(credentials.filter((other) => other !== from));
      const timestamp = T + 10 * Math.floor(random() * 3);
      if (random() < 0.5) {
        rotations.push(standard(from, to, timestamp));
      } else {
        const signer = pick(policyKeys);
        rotations.push(
          recovery(id(from), to, [id(signer)], [signer], id(pick(credentials)), timestamp),
        );
      }
    }
    const documents = credentials
      .filter(() => random() < 0.4)
      .map((signer) => document(signer, T - 100, { recovery_keys: [id(pick(policyKeys))] }));
    return { rotations, documents };
  }

  function shuffled<T>(items: readonly T[], random: () => number): T[] {
    const result = [...items];
    for (let i = result.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      // Safe: i and j are both indexes of `result`.
      [result[i], result[j]] = [result[j]!, result[i]!];
    }
    return result;
  }

  const answers = (resolver: ReturnType<typeof resolveIdentities>): unknown[] =>
    credentials.map((credential) => resolver.resolve(id(credential)));

  it('resolves each history the same way whatever order it arrives in', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const random = generator(seed);
      const { rotations, documents } = randomHistory(random);
      const expected = answers(resolveIdentities({ rotations, documents }));
      const actual = answers(
        resolveIdentities({
          rotations: shuffled(rotations, random),
          documents: shuffled(documents, random),
        }),
      );
      expect(actual, `seed ${String(seed)}`).toEqual(expected);
    }
  });

  it('is unaffected by a recovery rotation that no recovery policy authorizes', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const random = generator(seed);
      const { rotations, documents } = randomHistory(random);
      const from = credentials[Math.floor(random() * credentials.length)]!;
      const others = credentials.filter((other) => other !== from);
      const to = others[Math.floor(random() * others.length)]!;
      const junk = recovery(id(from), to, [id(JUNK)], [JUNK], id(to));
      expect(
        answers(resolveIdentities({ rotations: [...rotations, junk], documents })),
        `seed ${String(seed)}`,
      ).toEqual(answers(resolveIdentities({ rotations, documents })));
    }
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
