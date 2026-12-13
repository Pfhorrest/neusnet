# neusnet-core: Implementation Progress

Status tracker for the reference implementation, measured against the
**current** specifications in [`../spec/`](../spec/):
[`reviews.md`](../spec/reviews.md), [`identity.md`](../spec/identity.md), and
[`hosting.md`](../spec/hosting.md). Start with
[`../DEVELOPMENT-ROADMAP.md`](../DEVELOPMENT-ROADMAP.md) for context; this file
records what is built, what is tested, what was decided, and what is next.

Keep this file in step with the code. A fresh contributor should be able to
tell from it which protocol is current, which modules implement it, and what
remains, without reconstructing the history.

The previous version of this file described the legacy prototype (separate
rating records, post metadata, version chains, endorsement lists). It is
preserved in Git history: `git show ff45700:core/PROGRESS.md`.

**Last updated:** 2026-12-13

---

## Verification baseline (roadmap Phase 0)

Measured on 2026-12-13 against `main` at commit `ff45700`, before any
changes, with Node.js 26.15.0 and npm 11.21.3 on macOS (arm64):

| Command                 | Result                                                                                                    |
| ----------------------- | --------------------------------------------------------------------------------------------------------- |
| `npm ci`                | 147 packages installed from the lockfile                                                                  |
| `npm test`              | 24 test files, **669 tests passed**                                                                       |
| `npm run typecheck`     | clean                                                                                                     |
| `npm run lint`          | clean                                                                                                     |
| `npm run format:check`  | clean                                                                                                     |
| `npm run test:coverage` | statements 99.15% (1053/1062), branches 97.3% (794/816), functions 100% (172/172), lines 99.57% (929/933) |
| `npm run build`         | clean                                                                                                     |

Notes:

- The old progress file reported 668 tests in one place and 669 in another;
  669 is the actual count at `ff45700`.
- These are results for the **legacy** test suite. Passing them does not
  establish conformance with the current specifications.
- `npm audit` reports 10 advisories, all in development tooling, none in the
  four runtime dependencies: one critical (`cross-spawn`, exploitable only on
  Windows) and nine moderate (`minimatch` via `eslint` and
  `typescript-eslint`). `npm audit fix` resolves them by updating the
  lockfile; that has not been applied here, so the lockfile still matches
  `main`.
- There is no CI configuration (`.github/workflows/` does not exist). The
  results above are local runs, not an automated CI result.

---

## Module status against the current specifications

Legend: **current** = implements the current spec and is tested against it ·
**partial** = reusable, but some current requirements are missing ·
**legacy** = implements the earlier protocol and is not a partial version of
its current equivalent · **not started**

### Foundations

| Module                              | Status  | Notes                                                                                             |
| ----------------------------------- | ------- | ------------------------------------------------------------------------------------------------- |
| `canonicalization/jcs.ts`           | current | RFC 8785 via `canonicalize` (identity.md §4.2).                                                   |
| `encoding/base58.ts`                | current | Bitcoin alphabet for `nid1` identifiers (identity.md §2).                                         |
| `encoding/base64url.ts`             | current | Unpadded RFC 4648 §5 for signatures (identity.md §4.3).                                           |
| `encoding/base36.ts`                | current | IPNS-name presentation.                                                                           |
| `identity/keypair.ts`               | current | Ed25519 keypairs and `nid1` identifiers (identity.md §2–§3).                                      |
| `identity/signing.ts`               | current | JCS-over-everything-but-`signature` signing and verification (identity.md §4).                    |
| `identity/ipns.ts`                  | partial | Name derivation is reusable; path helpers still use `endorsements.json` (Phase 6).                |
| `canonicalization/tagged-digest.ts` | current | Domain-separated SHA-256 over JCS (`tag \0 JCS(value)`), shared by every digest the specs define. |

### Identity (roadmap Phase 2)

| Module                            | Status  | Notes                                                                                                                                                              |
| --------------------------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `identity/identity-document.ts`   | current | identity.md §5.2: `avatar` as an absolute URI, sorted `recovery_keys`, and the recovery-policy change fields.                                                      |
| `identity/recovery-policy.ts`     | current | §6.2: normalization, the canonical empty policy, the policy hash, change payloads and signatures, and the verified policy history.                                 |
| `identity/rotation.ts`            | current | §6.1, §6.3: `recovery_policy` in the signed payload, recovery signatures checked against the accepted policy, and the precedence rules.                            |
| `identity/identity-resolution.ts` | current | §6.1, §6.5: canonical identity, current credential, credential rank, and reviewer-role revocation for every credential, from in-memory declarations and documents. |
| `identity/linked-clusters.ts`     | partial | Mutual-link clustering is reusable; its remapping still targets legacy rating records (Phase 6).                                                                   |
| `identity/platform-binding.ts`    | partial | Mutual-attestation logic is reusable; not yet integrated with identity resolution.                                                                                 |

### Reviews and graph (roadmap Phases 3–5)

| Module                                 | Status      | Notes                                                         |
| -------------------------------------- | ----------- | ------------------------------------------------------------- |
| Unified review record (reviews.md §2)  | not started | Replaces `ratings/rating-record.ts` and `metadata/post.ts`.   |
| Category normalization (reviews.md §6) | not started | Replaces `ratings/tags.ts`.                                   |
| Current-review selection (§2.3–§2.4)   | not started |                                                               |
| Trust graph and aggregation (§3–§5)    | not started | Replaces `ratings/trust-graph.ts` and `ratings/aggregate.ts`. |

### Hosting (roadmap Phase 6)

| Module                         | Status      | Notes                                   |
| ------------------------------ | ----------- | --------------------------------------- |
| Review index (hosting.md §6.6) | not started | Replaces `hosting/endorsement-list.ts`. |

### Legacy modules

These implement the earlier protocol. They remain in the source tree and in
the package exports only so the existing suite keeps passing while the
replacements are built; none of them is a partial implementation of its
current equivalent (roadmap §3). Remove them once their replacements land.

| Module                          | Superseded by                                                            |
| ------------------------------- | ------------------------------------------------------------------------ |
| `ratings/rating-record.ts`      | the unified review record (one dimension, one value per record)          |
| `ratings/rating-collection.ts`  | nothing: peers exchange individual signed review records                 |
| `ratings/tags.ts`               | category normalization (no encoded hierarchy; reserved `#` namespace)    |
| `ratings/trust-graph.ts`        | the four inference rules and derivation-based aggregation                |
| `ratings/aggregate.ts`          | derivation-based aggregation (no separate post-version chain)            |
| `ratings/channels.ts`           | reconsider as a client feature; not a protocol component                 |
| `metadata/post.ts`              | posts as hash-category review records with a body                        |
| `metadata/version-history.ts`   | supersedence of review records (reviews.md §2.3)                         |
| `metadata/content-identity.ts`  | `target_hash` and external content identifiers (role to be reconsidered) |
| `metadata/content-reference.ts` | media referenced from the review body                                    |
| `hosting/endorsement-list.ts`   | the review index (`review-index.json`)                                   |

---

## Interpretations

Where the specifications leave a detail open, the code chooses as follows.
Each is worth confirming with the specification's author; the ones most
likely to need a spec change are repeated under "Questions" below.

**Identity (Phase 2)**

1. **What an identity document's signature covers.** Every field except
   `signature`, including `recovery_policy_signatures` and `linked_ids`
   (identity.md §5.2, "over all other fields").
2. **The timestamp in a recovery-policy change payload** (§6.2) is the
   timestamp of the identity document carrying the change. A quorum's
   signatures then authorize one change in one document and cannot be
   replayed into a later one.
3. **Ordering a policy history.** Documents are ordered by their signer's
   position in the rotation chain, then by timestamp, then by canonical JSON.
   This mirrors credential precedence for reviews: a successor's documents
   follow its predecessor's whatever their timestamps.
4. **Competing policy changes.** A change validly authorized from a policy
   that has since been replaced makes the history `contested`, unless it
   repeats the change actually taken from that policy. §6.2 forbids
   choosing between them by timestamp.
5. **An explicit empty `recovery_keys` array** is accepted when validating,
   since omitting it is only a "should". `createIdentityDocument` omits it.
6. **Recovery-policy signatures require `recovery_policy_previous_hash`**:
   validation rejects a document that has the first without the second.
7. **Standard rotations carry `"recovery_policy": null` explicitly**, so the
   signed payload has the same fields in both forms.
8. **No memory of earlier acceptance.** §6.1 says a retired credential cannot
   start a competing branch once its successor "has been accepted". The
   resolver keeps no record of what was accepted earlier, so a later
   competing standard rotation makes the identity contested (rule 4). A
   client that persists accepted state can apply the stricter rule on top.
9. **Merges.** If two identities' chains both rotate into the same
   credential, it joins neither. Both chains stop there (`sharedSuccessor`),
   and the credential starts an identity of its own. The specification does
   not define merges.
10. **Loops.** A chain that leads into a loop is followed until it would
    repeat a credential, as §6.1 says. A loop that no chain leads into, or
    that several chains lead into, joins none of them, and each of its
    credentials stands alone (`cyclic`): such a loop has no earliest
    credential to be canonical.
11. **A contested recovery revokes nothing.** Reviewer-role revocation (§6.5)
    applies once a recovery rotation is accepted. Recovery rotations that
    leave the identity contested do not revoke the credential they rotate
    from.

## Questions for the specification

1. **IPNS name encoding.** identity.md §5.3 describes the IPNS name as a
   base32 SHA-256 multihash. libp2p, and `deriveIpnsName` here, use the
   _identity_ multihash of the Ed25519 public key, conventionally written in
   base36 (`k51qzi5uqu5d…`). Which is intended?
2. **The empty recovery policy can let a key thief win, not just contest.**
   §6.2 already notes that a compromised primary credential can establish a
   recovery policy while the policy is empty. Combined with rule 1 of §6.1,
   the thief can do more than contest the identity: they can register their
   own recovery keys under the stolen credential and issue a recovery
   rotation, which outranks the owner's standard rotation away from that
   credential. Is that intended? One alternative: a policy established from
   the empty state cannot authorize a recovery rotation of the credential
   that established it.
3. **Merges and loops.** Are interpretations 9 and 10 above what is
   intended, or should the specification define them?

## Next steps

Following the roadmap's sequence:

1. **Phase 3:** the unified review record, category normalization,
   hash-category generation, and stable review identifiers.
2. **Phase 4:** identity-aware current-review selection, using
   `resolveIdentities` for canonical identifiers, credential rank, and
   reviewer-role revocation.
3. **Phase 5:** the new trust graph and α/δ aggregation.
4. **Phase 6:** linked-identity aggregation over reviews, the review index,
   and the IPNS path helpers.
5. **Housekeeping:** add CI that runs the six checks above; apply
   `npm audit fix` to the development dependencies; delete each legacy
   module once its replacement lands.
