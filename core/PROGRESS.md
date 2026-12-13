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

| Module                    | Status  | Notes                                                                              |
| ------------------------- | ------- | ---------------------------------------------------------------------------------- |
| `canonicalization/jcs.ts` | current | RFC 8785 via `canonicalize` (identity.md §4.2).                                    |
| `encoding/base58.ts`      | current | Bitcoin alphabet for `nid1` identifiers (identity.md §2).                          |
| `encoding/base64url.ts`   | current | Unpadded RFC 4648 §5 for signatures (identity.md §4.3).                            |
| `encoding/base36.ts`      | current | IPNS-name presentation.                                                            |
| `identity/keypair.ts`     | current | Ed25519 keypairs and `nid1` identifiers (identity.md §2–§3).                       |
| `identity/signing.ts`     | current | JCS-over-everything-but-`signature` signing and verification (identity.md §4).     |
| `identity/ipns.ts`        | partial | Name derivation is reusable; path helpers still use `endorsements.json` (Phase 6). |

### Identity (roadmap Phase 2)

| Module                          | Status  | Notes                                                                                                              |
| ------------------------------- | ------- | ------------------------------------------------------------------------------------------------------------------ |
| `identity/identity-document.ts` | partial | `avatar` is still a structured reference; recovery-policy history fields are missing.                              |
| `identity/rotation.ts`          | partial | Rotation payload lacks `recovery_policy`; recovery keys are caller-supplied; no recovery-over-standard precedence. |
| `identity/linked-clusters.ts`   | partial | Mutual-link clustering is reusable; its remapping still targets legacy rating records (Phase 6).                   |
| `identity/platform-binding.ts`  | partial | Mutual-attestation logic is reusable; not yet integrated with identity resolution.                                 |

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

## Next steps

Following the roadmap's sequence:

1. **Phase 2:** recovery-policy normalization, hashing, and history; the
   `recovery_policy` digest in rotation payloads; recovery-over-standard
   precedence; canonical identity resolution through accepted chains.
2. **Phase 3:** the unified review record, category normalization,
   hash-category generation, and stable review identifiers.
3. **Phase 4:** identity-aware current-review selection.
4. **Phase 5:** the new trust graph and α/δ aggregation.
5. **Phase 6:** linked-identity aggregation over reviews, the review index,
   and the IPNS path helpers.
