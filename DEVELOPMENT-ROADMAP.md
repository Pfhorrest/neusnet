# Neusnet Development Handoff and Roadmap

*Implementation handoff — December 9, 2026*

## Purpose

This document is an entry point for developers and coding agents beginning work on Neusnet without prior project context.

Neusnet's protocol specifications have undergone a substantial redesign and are now considered ready to guide implementation. The existing TypeScript core, however, was built against an earlier version of the protocol. It is a useful reference implementation of some underlying ideas and cryptographic primitives, but it is not an implementation of the current specifications.

The immediate engineering objective is therefore to bring the reference implementation into alignment with the current protocol, then build the storage, networking, and client layers needed to make it useful as a functioning system.

This document describes the current state, identifies which existing components are reusable, and recommends a development sequence. It is guidance for implementation, not an additional normative protocol specification.

---

## 1. Source of Truth and Recommended Reading Order

The following documents have different roles.

### Project overview

**[`README.md`](README.md)**

The main introduction to Neusnet: its purpose, design philosophy, user-facing concepts, and intended applications. It describes the broad architecture and should be the starting point for understanding the project.

### Normative protocol specifications

The three documents in [`spec/`](spec/) define the current protocol:

1. **[`spec/reviews.md`](spec/reviews.md)** — the central Review Protocol. Defines the unified review record, its values and fields, categories, hash categories, stable review identifiers, supersedence, graph inference, derivations, aggregation, and visibility thresholds.
2. **[`spec/identity.md`](spec/identity.md)** — user identifiers, signing and verification, identity documents, recovery keys, key rotation, identity continuity, and voluntary identity linking.
3. **[`spec/hosting.md`](spec/hosting.md)** — storage, retrieval, publication indexes, peer-to-peer exchange, preservation, and discovery.

These documents should be read together. In particular, identity resolution affects review identity and supersedence, while hosting determines how signed records are made available without changing their protocol meaning.

The root-level [`client-recommendations.md`](client-recommendations.md) describes recommended client behavior and interface patterns. It is guidance rather than a normative protocol specification. A client may implement only a subset of these recommendations without violating the protocol.

### Development conventions

**[`core/CONTRIBUTING.md`](core/CONTRIBUTING.md)** contains useful guidance on test-first development, validating behavior against external standards, TypeScript conventions, and keeping network/storage concerns out of the pure-logic core.

Its general development practices should be retained.

**Important:** `core/PROGRESS.md` and `core/README.md` currently describe the previous protocol model. They should not be treated as authoritative descriptions of the current implementation target until they have been rewritten.

---

## 2. Current Project Status

### Specifications

The protocol design has reached a substantial milestone:

- The earlier separation between ratings, posts, and metadata has been replaced by one unified review model.
- The review graph and its four inference rules, derivation semantics, aggregation formula, and visibility behavior have been specified.
- Identity continuity, recovery, key rotation, and voluntary identity linking have been incorporated into the model.
- Hosting, publication indexes, peer exchange, and preservation have been specified at the protocol-design level.
- The main open questions are recorded in the relevant specifications rather than being silently delegated to implementation.

The specifications are ready to guide a new reference implementation. This does not mean every implementation detail or future product decision has been settled. Where the documents identify open questions, implementers should avoid inventing protocol behavior without documenting the decision and, when it changes normative semantics, consulting the project owner.

### Existing code

The repository contains an early TypeScript reference implementation in [`core/`](core/).

It is a pure-logic library, not a complete Neusnet node or application. It has no network transport, persistent database or file store, IPFS/IPNS client, peer synchronization service, or user-facing client.

The existing source tree contains working implementations of:

- JSON canonicalization and binary encodings.
- Ed25519 keypair generation and native `nid1` identifiers.
- Signing and signature verification.
- Identity documents, platform-account binding, key rotation, and linked-identity handling.
- The earlier rating-record and rating-collection formats.
- The earlier post-metadata and version-history formats.
- The earlier trust-graph and post-rating calculations.
- An earlier endorsement-list publication format.
- Client-local category/channel helpers.

The existing tests were written primarily against the earlier specifications. They are useful as examples of test structure and implementation discipline, but passing those tests does not establish conformance with the current protocol.

### The central implementation gap

The current protocol is not simply an extension of the old rating and metadata model.

The previous implementation represents ratings and posts as separate types. Ratings identify a `rater`, an `item`, and a map of named rating dimensions. Posts have separate metadata objects identifying their `author`, tags, content references, and version history.

The current protocol instead uses one signed review record:

- The `reviewer` is a user.
- The `target` is content, a user, or a category.
- The `dimension` is a category.
- The dimension determines whether the review functions as a rating, tag, or post.
- A post's body is part of its signed review record.
- The review's stable identity is derived from its logical reviewer-target-dimension tuple.

This changes the data model, the graph model, and the way current records are selected. The old trust-graph implementation is consequently not a suitable foundation for incremental modifications to the new graph engine.

The recommended approach is to retain and adapt the useful low-level foundations while implementing the new review and graph models directly from the current specifications.

---

## 3. Existing Code: What to Keep, Adapt, or Replace

The following assessment is based on the checked-in source tree on `main` at the time of this handoff.

### Likely reusable foundations

| Existing module | Assessment |
|---|---|
| `core/src/canonicalization/jcs.ts` | Reusable. Provides JSON Canonicalization Scheme support. |
| `core/src/encoding/base58.ts` | Reusable for native user identifiers. |
| `core/src/encoding/base64url.ts` | Reusable for signature encoding. |
| `core/src/encoding/base36.ts` | Reusable for IPNS-name presentation. |
| `core/src/identity/keypair.ts` | Reusable for Ed25519 keypairs and `nid1` identifiers. |
| `core/src/identity/signing.ts` | Reusable generic signing and verification foundation. |
| `core/src/identity/ipns.ts` | The native Ed25519 IPNS-name derivation is useful. Its well-known path helpers need updating. |

These modules were deliberately written as pure TypeScript computations, avoiding Node-specific `Buffer` dependencies in the source. That is a useful architectural property to preserve.

They should still be checked against the current specification and external standards as part of the new implementation's conformance work. Existing tests should not be treated as proof that every detail remains correct.

### Identity modules needing substantial revision

| Existing module | Current status and required work |
|---|---|
| `identity-document.ts` | Partially reusable, but its schema does not yet implement the current recovery-policy history fields. Its `avatar` is currently a structured `ContentReference`, whereas the current identity specification defines it as an absolute URI string. |
| `rotation.ts` | Partially reusable, but the current recovery rotation includes a `recovery_policy` digest in its signed payload. The existing implementation does not. Its verifier accepts recovery credentials as caller-supplied configuration rather than reconstructing the accepted policy history. |
| `linked-clusters.ts` | The mutual-link and connected-component approach remains relevant. Its data remapping currently operates on the old `rater`, `item`, and post-author structures; it must be adapted to the new logical reviewer and target model. |
| `platform-binding.ts` | The mutual-attestation and token-extraction logic is conceptually reusable. It should be checked against the current identity specification and integrated with the new identity resolver. |

Several important identity rules have changed or become more precise since these modules were implemented.

The current implementation needs to account for:

- Empty recovery policies as a reversible state with effective threshold zero.
- `recovery_policy_previous_hash` and `recovery_policy_signatures`.
- Recovery-policy changes authorized by the previous policy's quorum, except when the previous policy is empty.
- The recovery-policy digest included in a recovery rotation's signed payload.
- Recovery-rotation precedence over a competing standard rotation.
- Canonical identity resolution through accepted rotation chains.
- Revocation of all predecessor credentials in the reviewer role after recovery.
- Preservation and optional user notification for previously unseen reviews signed by retired credentials.

The current rotation-chain resolver treats competing successor identifiers as contested without applying the specified precedence between standard and recovery rotations. That behavior must change.

### Modules that should be treated as legacy implementations

| Existing module | Why it does not implement the current protocol |
|---|---|
| `ratings/rating-record.ts` | Implements `type: "rating"` with `rater`, `item`, `item_type`, and a map of ratings. The current wire format is `type: "review"` with reviewer, target, target type, one dimension, and one value. |
| `ratings/rating-collection.ts` | Implements the old rating-collection envelope. The current protocol exchanges individual signed review records and does not require this wrapper. |
| `ratings/tags.ts` | Implements the previous hierarchical tag syntax, including dot-separated paths. Current ordinary categories are normalized strings without encoded hierarchy; hash categories occupy a separate reserved namespace. |
| `ratings/trust-graph.ts` | Implements the previous graph model based on ratings of posts, their authors, and their tags. It does not implement the current four triangle-inference rules or derivation-based aggregation. |
| `ratings/aggregate.ts` | Implements rating aggregation across separate post-metadata versions. The current model has no separate post-version metadata chain. |
| `ratings/channels.ts` | Implements client-local channel behavior based on the old hierarchical tag model. It should not be carried over as a protocol component without reconsidering its role under the current category model. |
| `metadata/post.ts` | Implements a separate post-metadata object. A current Neusnet post is a review record with a hash-category dimension and a body. |
| `metadata/version-history.ts` | Implements the previous post-metadata version chain. This is no longer the mechanism for editing or identifying Neusnet posts. |
| `metadata/content-identity.ts` | Implements matching between old content-reference and post-metadata structures. Its intended role should be reconsidered in light of `target_hash` and external content identifiers. |
| `metadata/content-reference.ts` | Its old uses should be reviewed individually. The current review body is a string; embedded media is referenced within the body, not represented by a separate metadata list. |
| `hosting/endorsement-list.ts` | Implements the earlier endorsement-list object and fields. The current specification defines a public `review_index` with review identifiers, retrieval URIs, and optional record hashes. |

The old `rating-record.ts`, `post.ts`, and `trust-graph.ts` are particularly important not to mistake for partially implemented versions of their current equivalents. They represent different protocol semantics.

Because the project has not yet established a functioning interoperable network, there is no specified compatibility layer or migration path for old prototype records. Do not assume that the old and new wire formats should be supported interchangeably merely because both use `neusnet_version: 1`. Preserve the old implementation in Git history, but prioritize the current specifications when rebuilding the package.

---

## 4. Current Protocol Concepts Developers Must Preserve

The following decisions are central to the current design. They should be treated as established requirements rather than reopened as implementation preferences.

### The unified review

The review is the sole fundamental signed contribution.

Its reviewer is always a user. Its target may be content, a user, or a category. Its dimension is always a category.

The dimension determines the user-facing function:

- Root category (`""`): rating.
- Ordinary category: tag.
- Hash category (`#sha256:…`): post.

A post's body is part of the review itself. No separate post-metadata object, author field, parent field, or version-chain object is needed.

### Values and current state

A review's value is a number in `[-1, +1]` or `null`.

- Numeric zero is an active, explicitly neutral value. It forms a rating triangle and counts in derivation aggregation.
- `null` means there is no numerical value. It does not form a rating triangle.
- A null-valued review may still retain a body.
- A null-valued review with no body is a tombstone representing the latest state of the review.

Private reviews affect only their owner's local graph and must not be distributed, including through derived results.

Peers exchange original signed public review records, not computed aggregates or inferred graph data.

### Categories and posts

Ordinary categories are normalized strings. There is no encoded category hierarchy or special category ownership.

The empty root category and the empty root target are distinct: one is a dimension, the other a content target.

Hash categories use the reserved `#` namespace. A post's hash category is generated once when the post is created and remains unchanged when that post is edited or migrated to a successor credential.

The stable review identifier is derived from the logical identity tuple, not the contents of a particular signed record.

### Identity and continuity

A raw signed record always retains its actual signer identifier and signature. Clients separately resolve the canonical logical identity through accepted rotation history.

For current-review selection:

- Successor-signed records take precedence over predecessor-signed records in an ordinary rotation, regardless of timestamps.
- Within one eligible credential, the timestamp determines which version is current.
- A recovery rotation revokes all predecessor credentials in the reviewer role, regardless of their apparent timestamps.
- A predecessor user identifier remains a valid target identifier and resolves to the recovered logical user.

Voluntarily linked identities are distinct from rotated identities. Their aggregation is a viewer-controlled client interpretation and does not change the protocol's stable review identifiers.

### Trust graph and aggregation

Only the four inference rules in `reviews.md` produce derived rating triangles:

1. User affinity through a shared target and dimension.
2. Category affinity through a shared user and target.
3. Transitivity through a user.
4. Transitivity through a category.

There is no target-to-target inference.

Every distinct valid derivation is retained as separate evidence. Its strength is calculated by multiplying its input strengths. Its distance is the maximum number of inference steps along any branch back to an original record.

Intermediate derived triangles are not aggregated before further inference.

The final aggregate applies the specified α/δ formula to all distinct derivations, including zero-strength derivations. Null-valued reviews are not derivations.

### Hosting and publication

The protocol does not require a specific hosting substrate. IPFS, BitTorrent, HTTPS, and alternative transport mechanisms can all be used where appropriate.

The public review index is optional and is not a rating or endorsement. New native publications use `review-index.json`; clients may support the legacy `endorsements.json` path during a compatibility period.

Pinning and publication are separate decisions. A pinning set is a natural default source for an index but is not required to match it.

A tombstone should normally inherit the retention priority of the review state it supersedes rather than receiving a blanket exemption from distance-based retention policies.

---

## 5. Recommended Development Roadmap

The following sequence minimizes dependencies and gives the project testable milestones. The order is a recommendation, not a requirement that every task be completed by one agent or in one branch.

### Phase 0 — Establish a trustworthy baseline

Before making code changes:

1. Start from the current `main` branch and create a dedicated implementation branch.
2. Read this document, the root README, all three current specifications, `client-recommendations.md`, and `core/CONTRIBUTING.md`.
3. Inspect the current package and source tree rather than assuming `PROGRESS.md` accurately describes them.
4. Run the existing verification commands from `core/`:
   - `npm ci`
   - `npm test`
   - `npm run typecheck`
   - `npm run lint`
   - `npm run format:check`
   - `npm run test:coverage`
   - `npm run build`
5. Record the actual results, including test count and coverage. Do not copy the claims in the old progress file without verifying them.

The current `PROGRESS.md` reports 668 passing tests in one place and 669 in another. This audit did not execute the test suite, so the current result needs to be established locally.

There is no visible `.github/workflows/` directory in the current repository tree. Consider adding CI once the baseline commands are reproducible, but do not mistake local test instructions for an automated CI result.

### Phase 1 — Repair the development documentation

Before substantial implementation work, replace the stale status information.

- Rewrite `core/PROGRESS.md` as a module-by-module status tracker against the current specifications.
- Rewrite `core/README.md` so its examples and references describe the current protocol, or explicitly label it as documentation for the legacy prototype until the replacement API exists.
- Update the root README's project-status section to reflect that the specification review is complete and implementation alignment is now the primary priority.
- Add a link to this handoff document from the root README.
- Update `core/package.json`'s description when the package's new scope is established.
- Preserve the test-first and external-standard verification practices in `core/CONTRIBUTING.md`.

An implementation agent should be able to determine what is built, what is incomplete, and what is next from the progress file without having to reconstruct the development history.

### Phase 2 — Finish the identity foundation

Adapt the existing identity modules before relying on them for review identity.

Work includes:

- Verify and preserve the existing JCS, Ed25519, Base58, Base64url, and `nid1` helpers.
- Bring identity-document validation and construction into exact agreement with `identity.md` §5.
- Change the avatar representation to the specified absolute URI string.
- Implement recovery-policy normalization and hashing, including the canonical empty policy.
- Implement recovery-policy history and previous-policy authorization, including reversible transitions from an empty policy.
- Add the recovery-policy digest to recovery-rotation records and their signed payloads.
- Verify recovery signatures against the previously accepted policy, rather than trusting an arbitrary caller-supplied set of keys.
- Implement the precedence of recovery rotations over competing standard rotations.
- Resolve the canonical logical identity and current credential through the accepted rotation chain.
- Keep voluntary linked-identity aggregation separate from key-rotation canonicalization.

Tests should cover standard and recovery rotations, policy changes, empty-policy transitions, competing rotations, signature validity, and recovery-history limitations.

This phase does not need to implement actual IPNS retrieval. Identity history can initially be supplied to pure verification functions as an in-memory collection of signed documents and declarations.

### Phase 3 — Implement the unified review record

Create a new review module based on `reviews.md` §2.

It should provide:

- A TypeScript representation of the current `review` wire format.
- Validation and construction/signing helpers.
- Signature-verification integration with the identity layer.
- Validation of target types, categories, values, optional fields, and body formats.
- Correct distinction between numeric zero and `null`.
- Support for private and public records.
- Validation of `target_hash` where applicable.
- Ordinary category normalization as specified in `reviews.md` §6.
- Hash-category generation for posts, using the exact initial review contents.
- Stable `review:` identifier generation from canonical logical identity tuples.

Do not adapt the previous `RatingRecord` shape into the new format by simply renaming its fields. The old rating map and the new one-value-per-review record represent different semantics.

For post edits, test that the original hash category remains unchanged. For successor migration, test that the new credential preserves the same hash category and logical review identity.

### Phase 4 — Implement identity-aware review supersedence

Before building the graph, implement reliable selection of the current record for each logical review tuple.

The selection process must account for:

- Canonical reviewer identity.
- Canonicalized user targets, but not content or category targets.
- Successor credential precedence.
- Recovery revocation of predecessor credentials in the reviewer role.
- Timestamp precedence within an eligible credential.
- Equal-timestamp behavior.
- Whole-record replacement, rather than field-by-field merging.
- Private-record suppression of older local versions.
- Public tombstones and their retraction semantics.

Keep the original signed records intact. Logical canonicalization is an interpretation for comparison and graph construction, not a rewrite of the wire record.

Also provide tests for migrated records that preserve their original timestamp while nevertheless taking precedence because they were signed by a successor credential.

Late-arriving predecessor-signed records after recovery must not silently re-enter the active graph. Their optional notification and reissue workflow is a client-level feature; the core should at least make it possible to classify them correctly.

### Phase 5 — Build the new trust graph

This is likely the largest technical component of the core.

The old `trust-graph.ts` should be treated as a separate algorithm, not a base to retrofit. It calculates effective affinity around posts, authors, and tags. The new model derives rating triangles from reviews and combines all valid derivations.

Recommended internal separation:

1. Construct original rating triangles from current numerical reviews.
2. Implement the four inference rules independently and test each against the specification.
3. Build derivations with explicit provenance and acyclic structure.
4. Calculate each derivation's strength and distance.
5. Enumerate all distinct valid derivations without prematurely aggregating intermediate results.
6. Apply the α/δ aggregation formula to the resulting contributions.

Tests should cover:

- All four inference rules, including role alignment and directionality.
- Direct versus inferred contributions.
- Multiple independent derivations of the same triangle.
- Shared evidence used in separate branches.
- Cyclic derivation rejection.
- Zero-strength derivations and null-valued exclusions.
- Derivation distance using maximum branch depth.
- Every endpoint and combination of α and δ, including zero-weight layers and null aggregates.
- Root-category visibility comparisons.

The reference implementation should prioritize correctness and comprehensible provenance over premature optimization. Derivation counts can grow rapidly. Resource limits and partial-result behavior can be introduced after the exact small-graph semantics are well tested.

### Phase 6 — Adapt linked identities and hosting objects

Once review identity and graph construction work:

- Adapt linked-identity aggregation to remap canonical reviewers, user targets, and relevant graph nodes without changing stable review IDs.
- Implement the current `review_index` schema, validation, signing, and verification.
- Update IPNS well-known path helpers to use `review-index.json`.
- Support the legacy `endorsements.json` path only as a discovery compatibility option.
- Provide pure helpers for identity-history archive validation and recovery-policy history where useful.

Do not make the pure core responsible for fetching files or publishing IPNS names. Those operations belong to a storage or networking layer.

### Phase 7 — Build a minimal end-to-end local implementation

Before implementing a complete decentralized network or a polished client, build a small working vertical slice.

A useful first milestone would be a command-line or local reference client that can:

1. Generate a native identity.
2. Create and sign reviews.
3. Save and load signed public review records locally.
4. Validate records and signatures.
5. Resolve identity rotations.
6. Select current reviews.
7. Calculate the user's trust graph and aggregates.
8. Show why a particular result was derived.

This would provide a practical integration test for the identity, review, and graph layers without prematurely introducing network complexity.

It should use a simple local file store initially. The storage interface can later be implemented by IPFS, HTTPS, or another substrate.

### Phase 8 — Add decentralized hosting, synchronization, and clients

After the local implementation is coherent:

- Implement retrieval and publication through one storage substrate, with IPFS/IPNS a natural first choice.
- Add content-addressed record storage and identity-history archives.
- Implement discovery through the optional signed review index.
- Add peer synchronization that exchanges original public signed records, not aggregates or derived triangles.
- Add cache reconciliation and handling of missed notifications.
- Implement preservation and retention policies, including tombstone priority.
- Develop a thin client that demonstrates the unified review model and graph-based feed.
- Treat browser-extension and existing-platform integrations as natural adoption paths after the underlying local workflow works.

Matrix, XMPP, and libp2p gossip are alternative or complementary distribution mechanisms. None is required for the first local end-to-end milestone.

---

## 6. Testing and Interoperability Expectations

The existing project uses a deliberate test-first approach. Continue that practice.

Every major protocol feature should have:

- Tests derived directly from normative specification examples.
- Negative tests for invalid or malformed records.
- Edge-case tests for all special values and boundary conditions.
- At least some known-answer tests checked against external standards or independently calculated values where cryptographic or encoding interoperability is involved.

In particular, the new review identifier, hash-category generation, recovery-policy hash, and signed rotation payload should have stable test vectors. These are easy places for different implementations to diverge while still appearing internally consistent.

The graph engine should have tests that make the expected derivation set explicit, not merely compare a final score. A final aggregate can sometimes conceal a missing or duplicated derivation whose effects happen to cancel or normalize away.

Where the same test depends on a decision made in this project's own specification, check that expectation against the other relevant specification sections and external standards where applicable. Do not assume that an existing test, example, or prior implementation is automatically correct.

A reproducible build, strict type checking, linting, and coverage are important, but a high coverage percentage is not a substitute for testing the protocol's actual semantics.

---

## 7. Design Boundaries and Deferred Ideas

The following should not be introduced as incidental implementation changes.

### Anonymous reviewers

The possibility of a shared anonymous reviewer identity has been discussed but deliberately tabled. The current protocol requires an identifiable reviewer credential that signs each review. Do not introduce an empty-string reviewer or an anonymous crowd identity without a separate design and specification revision.

### Wiki/version-control behavior

A possible future use of hash-category posts to form versioned documents or wiki-like structures has been discussed separately. It is not part of the current initial protocol specification and should not be assumed in the implementation.

### Stronger append-only identity history

The current identity-history archive provides historical availability but cannot prove that the history is complete or that all clients have been shown the same history. Stronger append-only commitments and witness/checkpoint exchange are deferred. Do not introduce a Merkle log or related mechanism without first establishing that the additional protocol complexity is justified.

### Sybil resistance and personhood

The trust graph does not provide proof of one-person-one-identity. The current specifications do not define a universal personhood, account-age, or Sybil-prevention mechanism. Do not invent a special identity weight or introduce an identity-registration authority as an implementation shortcut.

### Global moderation

Neusnet is intended to let each user choose their own curation and trust relationships. It is not a protocol for globally removing content or granting selected users universal moderation powers.

### Alternative identity integrations

The specifications allow alternative signing substrates but do not provide complete interoperability profiles for all of them. Native Ed25519/`nid1` support should be made correct and testable first. Additional identity integrations can follow independently.

---

## 8. Open Questions Already Recorded in the Specifications

These are known design questions, not reasons to postpone all implementation.

**Identity (`identity.md` §8):**
- Historical completeness and authenticity of recovery-policy history.
- Complete signing and verification profiles for alternative identity substrates.

**Reviews (`reviews.md` §8):**
- Rich-format rendering profiles.
- Category input normalization and Unicode-version compatibility.
- Recommended default α/δ settings.

**Hosting (`hosting.md` §7):**
- Peer synchronization protocol.
- Public review index evolution.
- External identifier conventions.
- Alternative platform transports.
- Matrix room conventions.
- Pinning and preservation policies.

Implementers should distinguish between open questions that block a particular feature and those that can remain deferred. For example, rich HTML rendering does not need to block record validation or graph computation; a core library can preserve a body and its format string without rendering it.

Where an unresolved question materially affects wire compatibility or graph semantics, document the choice before committing to it.

---

## 9. Documentation Maintenance

The current documentation should be brought into alignment with the new development phase.

Recommended updates:

| Document | Recommended action |
|---|---|
| `README.md` | Keep as the main project overview. Update the project-status and priority sections to say that the specification review is complete and the core needs to be rebuilt against the current model. Link to this handoff. Review the identity discussion so it does not imply that OAuth alone can provide a signing identity. |
| `spec/reviews.md` | Treat as the normative source for review records, graph behavior, and aggregation. |
| `spec/identity.md` | Treat as the normative source for signing, identity continuity, and recovery. |
| `spec/hosting.md` | Treat as the normative source for record discovery, hosting, and synchronization. |
| `client-recommendations.md` | Retain as non-mandatory client guidance. |
| `core/README.md` | Rewrite as a guide to the current core API once the new modules exist. Until then, clearly mark its existing examples as belonging to the legacy implementation. |
| `core/PROGRESS.md` | Replace the old status tracker with a current implementation checklist. Its current module mapping and references to `ratings.md` and `metadata.md` are obsolete. |
| `core/CONTRIBUTING.md` | Retain its test-first and standards-verification guidance. Update its progress-tracking references and any paths affected by reorganizing the core. |
| `core/package.json` | Update the package description and export surface as the current implementation takes shape. |

Do not let the normative specifications and the implementation status file drift apart again. A fresh contributor should be able to tell which protocol is current, which code implements it, what is tested, and what remains to be done by reading the repository's own documentation.

---

## 10. First Recommended Milestone

The first meaningful delivery should be a **conforming, in-memory reference implementation of the core protocol**, with tests, rather than an attempt to produce a full social application immediately.

It should demonstrate that independently generated native identities can issue and verify the current review format, that identity rotations are interpreted correctly, and that a client can calculate aggregates from the four specified inference rules and the α/δ formula.

Once that is working, it will be much easier to build storage, synchronization, and UI layers around stable interfaces.

The project's earlier implementation work is not wasted: it has already established a useful TypeScript toolchain, cryptographic dependencies, encoding helpers, test conventions, and experience with identity verification. The next phase should build on those lessons while following the current unified review protocol rather than trying to preserve the earlier data model.