# Neusnet Development Handoff and Roadmap

*Implementation handoff — December 14, 2026*

## Purpose

This document is an entry point for developers and coding agents beginning work on Neusnet without prior project context.

Neusnet's protocol specifications have undergone a substantial redesign and are now established enough to guide implementation. Work to bring the TypeScript core into alignment with those specifications is underway, and the first substantial implementation milestones have been merged into `main`.

The immediate engineering objective is to complete and verify the foundational identity and review-record implementation, build the new trust graph and aggregation engine, and then develop the storage, networking, and client layers needed to make Neusnet a functioning system.

This document describes the current state, identifies which existing components are reusable, and recommends a development sequence. It is guidance for implementation, not an additional normative protocol specification.

---

## 1. Source of Truth and Recommended Reading Order

The following documents have different roles.

### Project overview

**[`README.md`](README.md)**

The main introduction to Neusnet: its purpose, design philosophy, user-facing concepts, and intended applications. It describes the broad architecture and should be the starting point for understanding the project.

### Normative protocol specifications

The three documents in [`spec/`](spec/) define the current protocol:

1. **[`spec/reviews.md`](spec/reviews.md)** — the central Review Protocol. Defines the unified review record, its values and fields, categories, hash categories, stable review identifiers, supersedence, graph inference, derivations, aggregation, virtual root reviewer, and visibility thresholds.
2. **[`spec/identity.md`](spec/identity.md)** — user identifiers, signing and verification, identity documents, recovery keys, key rotation, identity continuity, and voluntary identity linking.
3. **[`spec/hosting.md`](spec/hosting.md)** — storage, retrieval, publication indexes, peer-to-peer exchange, preservation, and discovery.

These documents should be read together. In particular, identity resolution affects review identity and supersedence, while hosting determines how signed records are made available without changing their protocol meaning.

The root-level [`client-recommendations.md`](client-recommendations.md) describes recommended client behavior and interface patterns. It is guidance rather than a normative protocol specification. A client may implement only a subset of these recommendations without violating the protocol.

### Development conventions

**[`core/CONTRIBUTING.md`](core/CONTRIBUTING.md)** contains useful guidance on test-first development, validating behavior against external standards, TypeScript conventions, and keeping network/storage concerns out of the pure-logic core.

Its general development practices should be retained.

**Current documentation status:** `core/PROGRESS.md` has been rewritten as a module-by-module tracker against the current specifications. It is the best source for detailed implementation status and reported verification results. `core/README.md` still contains examples from the legacy protocol and should not yet be treated as an accurate guide to the current API.

---

## 2. Current Project Status

### Specifications

The protocol design has reached a substantial milestone:

- The earlier separation between ratings, posts, and metadata has been replaced by one unified review model.
- The review graph and its four inference rules, derivation semantics, aggregation formula, virtual root reviewer, and visibility behavior have been specified.
- Identity continuity, recovery, key rotation, and voluntary identity linking have been incorporated into the model.
- Hosting, publication indexes, peer exchange, and preservation have been specified at the protocol-design level.
- The main open questions are recorded in the relevant specifications rather than being silently delegated to implementation.

The specifications are ready to guide implementation. This does not mean every implementation detail or future product decision has been settled. Where the documents identify open questions, implementers should avoid inventing protocol behavior without documenting the decision and, when it changes normative semantics, consulting the project owner.

### Existing code

The repository contains a TypeScript reference implementation in [`core/`](core/).

It is a pure-logic library, not a complete Neusnet node or application. It has no network transport, persistent database or file store, IPFS/IPNS client, peer synchronization service, or user-facing client.

The first implementation milestones against the current specifications have been merged into `main`:

- Phase 0 established a reproducible local verification baseline.
- Phase 2 implemented the current identity-document, recovery-policy, rotation, and identity-resolution foundations.
- Phase 3 implemented the unified signed review record and category foundation.
- Phase 4 implemented identity-aware selection of current reviews and the corresponding public/private sharing selection.

These phases have received substantial test coverage. Some targeted correctness fixes, regression tests, and specification clarifications identified during review remain outstanding; see the phase descriptions below and [`core/PROGRESS.md`](core/PROGRESS.md).

### The central implementation gap

The largest missing component is now the **current trust graph and aggregation engine**.

The old `ratings/trust-graph.ts` and `ratings/aggregate.ts` implement the previous model, in which ratings of posts, their authors, and their tags are combined through an effective-affinity calculation. They are not a suitable foundation for the current graph.

The current protocol instead builds rating triangles from current numerical review records, applies four specific inference rules, retains distinct derivations with explicit provenance, and aggregates their strengths according to distance and the α/δ parameters. The virtual root reviewer supplies synthetic local premises that bootstrap a useful graph for new users.

Phase 5 must implement those semantics directly from [`spec/reviews.md`](spec/reviews.md). Until it is complete, the core does not yet implement the central curation mechanism that distinguishes Neusnet.

---

## 3. Existing Code: What to Keep, Adapt, or Replace

The following assessment reflects the implementation work merged into `main` through Phases 2–4.

### Foundations

| Module | Current status |
|---|---|
| `core/src/canonicalization/jcs.ts` | Implemented. Provides JSON Canonicalization Scheme support. |
| `core/src/canonicalization/tagged-digest.ts` | Implemented. Provides domain-separated SHA-256 digests over JCS values. |
| `core/src/encoding/base58.ts` | Implemented. Used for native user identifiers. |
| `core/src/encoding/base64url.ts` | Implemented. Used for signature encoding. |
| `core/src/encoding/base36.ts` | Implemented. Used for IPNS-name presentation. |
| `core/src/identity/keypair.ts` | Implemented. Ed25519 keypairs and native `nid1` identifiers. |
| `core/src/identity/signing.ts` | Implemented. Generic signing and verification using JCS. |
| `core/src/identity/ipns.ts` | Partial. Name derivation is implemented; well-known path helpers still need to move to the current review-index path. |

These modules were deliberately written as pure TypeScript computations, avoiding Node-specific `Buffer` dependencies in the source. That is a useful architectural property to preserve.

They should still be checked against the current specification and external standards as part of conformance work. Existing tests should not be treated as proof that every detail remains correct.

### Current identity implementation

| Module | Current status |
|---|---|
| `core/src/identity/identity-document.ts` | Implemented against the current schema, including the URI avatar and recovery-policy fields. |
| `core/src/identity/recovery-policy.ts` | Implemented. Handles policy normalization and hashing, empty policies, policy-change payloads and signatures, and policy-history resolution. |
| `core/src/identity/rotation.ts` | Implemented. Handles standard and recovery rotation declarations and the recovery-policy digest in the signed payload. |
| `core/src/identity/identity-resolution.ts` | Implemented, with a targeted cycle-detection correction and regression tests still required. |
| `core/src/identity/linked-clusters.ts` | Partial. Mutual-link clustering is reusable, but its remapping still needs to operate on the current review model. |
| `core/src/identity/platform-binding.ts` | Partial. The mutual-attestation logic is reusable but is not yet fully integrated with identity resolution. |

The identity implementation has been substantially updated, but it should not be considered entirely closed until the outstanding correctness and history-resolution tests described under Phase 2 have been completed.

### Current review implementation

| Module | Current status |
|---|---|
| `core/src/reviews/review-record.ts` | Implemented. Current review wire format, validation, signing and verification, post hash categories, and stable review identifiers. |
| `core/src/reviews/category.ts` | Implemented, with the agreed Unicode normalization and edge-punctuation behavior still requiring the corresponding specification/code alignment. |
| `core/src/reviews/current-review.ts` | Implemented. Selects the current record for each logical review tuple using identity resolution, credential precedence, recovery revocation, and timestamps; also determines which records are safe to share. |

These modules replace the earlier rating-record and separate post-metadata implementations. The old data model should not be reintroduced as the basis for new features.

### Not yet implemented against the current protocol

| Component | Required work |
|---|---|
| Trust graph and aggregation | Replace the old graph and aggregate algorithms with the four inference rules, explicit derivations, the virtual root reviewer, and α/δ aggregation. |
| Linked-identity graph integration | Adapt voluntary linked-identity aggregation to current reviewers, user targets, and graph nodes. |
| Review index | Implement the current `review_index` schema, validation, signing, and verification. |
| Hosting path helpers | Update the IPNS well-known path to `review-index.json`; support legacy discovery only as a compatibility option if desired. |
| Persistent local storage | Provide a local way to save, load, and reconcile signed records and identity history. |
| Networking and clients | Provide retrieval, publication, peer synchronization, and user-facing interfaces in later phases. |

### Legacy modules

The following modules still implement the earlier protocol. They remain in the source tree while the replacements are developed, but they should not be mistaken for partial implementations of the current model.

| Module | Intended disposition |
|---|---|
| `ratings/rating-record.ts` | Replaced by the unified review record. |
| `ratings/rating-collection.ts` | No replacement required; peers exchange individual signed reviews. |
| `ratings/tags.ts` | Replaced by current category normalization. |
| `ratings/trust-graph.ts` | Replace with the four inference rules and derivation-based graph. |
| `ratings/aggregate.ts` | Replace with derivation-based aggregation. |
| `ratings/channels.ts` | Reconsider as a client feature under the current category model; not a protocol component. |
| `metadata/post.ts` | Replaced by posts as hash-category review records with a body. |
| `metadata/version-history.ts` | Replaced by review-record supersedence. |
| `metadata/content-identity.ts` | Reconsider its role in light of `target_hash` and external content identifiers. |
| `metadata/content-reference.ts` | Reconsider individual uses; current post bodies reference separately hosted media directly. |
| `hosting/endorsement-list.ts` | Replaced by the current review index. |

Because the project has not yet established a functioning interoperable network, there is no specified compatibility layer or migration path for old prototype records. Do not assume that the old and new wire formats should be supported interchangeably merely because both use `neusnet_version: 1`. Preserve the old implementation in Git history, but prioritize the current specifications.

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

Category normalization must use the canonicalization procedure specified in `reviews.md`. User-input conveniences are distinct from validation of received canonical identifiers. In particular, punctuation at the beginning or end of a category input must not silently disappear and turn a name such as `C#` or `C++` into an unrelated category such as `c`; users should enter an explicit name such as `c-sharp` or `c-plus-plus`.

### Identity and continuity

A raw signed record always retains its actual signer identifier and signature. Clients separately resolve the canonical logical identity through accepted rotation history.

For current-review selection:

- Successor-signed records take precedence over predecessor-signed records in an ordinary rotation, regardless of timestamps.
- Within one eligible credential, the timestamp determines which version is current.
- A recovery rotation revokes all predecessor credentials in the reviewer role, regardless of their apparent timestamps.
- A predecessor user identifier remains a valid target identifier and resolves to the recovered logical user.
- A recovery-policy history is provisional relative to the documents currently known. When earlier historical documents arrive, clients must re-evaluate the policy history and any subsequent recovery rotations that depended on it.
- Identity resolution is based on the currently known set of valid, authorized rotation declarations, not on a remembered first-accepted choice. Competing valid standard rotations to different successors leave the identity contested; a valid recovery rotation has the specified precedence over a competing standard rotation.

Voluntarily linked identities are distinct from rotated identities. Their aggregation is a viewer-controlled client interpretation and does not change the protocol's stable review identifiers.

### Trust graph and aggregation

Only the four inference rules in `reviews.md` produce derived rating triangles:

1. User affinity through a shared target and dimension.
2. Category affinity through a shared user and target.
3. Transitivity through a user.
4. Transitivity through a category.

There is no target-to-target inference.

Every distinct valid derivation is retained as separate evidence. Its strength is calculated by multiplying its input strengths. Its distance is the maximum number of inference steps along any branch back to an original review record or synthetic root-reviewer premise.

Intermediate derived triangles are not aggregated before further inference.

The final aggregate applies the specified α/δ formula to all distinct derivations, including zero-strength derivations. Null-valued reviews are not derivations.

### Virtual root reviewer

The virtual root reviewer, represented by `Ω`, is a synthetic local graph participant that provides a positive starting point for users who have not yet issued their own reviews.

For every known real user and every known dimension, the client supplies a synthetic premise:

`R(Ω, user, dimension; +1)`

For the local user's own logical identity, the client also supplies:

`R(local_user, Ω, dimension; +1)`

These premises:

- Exist locally and are not signed, persisted, or distributed as review records.
- Have strength `+1` and distance `0`.
- Participate in all four ordinary inference rules without special restrictions.
- Include the root category, ordinary categories, and known hash categories.
- Can introduce additional derivations when a client discovers new users or dimensions.

The synthetic baseline is not an objective or complete view of the network. It is a positive prior over the users and dimensions currently known to a client, and ordinary reviews can reinforce, attenuate, or reverse the resulting relationships.

Do not implement the virtual root reviewer as a real identity, an anonymous network account, a fifth inference rule, or a special class of trust edge.

### Hosting and publication

The protocol does not require a specific hosting substrate. IPFS, BitTorrent, HTTPS, and alternative transport mechanisms can all be used where appropriate.

The public review index is optional and is not a rating or endorsement. New native publications use `review-index.json`; clients may support the legacy `endorsements.json` path during a compatibility period.

Pinning and publication are separate decisions. A pinning set is a natural default source for an index but is not required to match it.

A tombstone should normally inherit the retention priority of the review state it supersedes rather than receiving a blanket exemption from distance-based retention policies.

---

## 5. Recommended Development Roadmap

The following sequence minimizes dependencies and gives the project testable milestones. The order is a recommendation, not a requirement that every task be completed by one agent or in one branch.

**Current milestone status:** Phase 0 is complete. The Phase 2–4 implementation work has been merged into `main`, with the targeted follow-up work below still outstanding. Phase 1 documentation cleanup is partially complete. Phase 5 is the next major implementation milestone.

### Phase 0 — Establish a trustworthy baseline

<sub>Status: Complete.</sub>

The baseline verification was run and recorded in [`core/PROGRESS.md`](core/PROGRESS.md), including the legacy test-suite results before the new implementation work.

The baseline established the available verification commands and documented the absence of automated CI. Future implementation work should continue to report actual test counts, coverage, type checking, linting, formatting, and build results rather than assuming earlier results still apply.

### Phase 1 — Repair the development documentation

<sub>Status: Partially complete.</sub>

Completed:

- Replaced the stale `core/PROGRESS.md` with a module-by-module tracker against the current specifications.
- Recorded baseline and subsequent verification results.
- Documented which modules implement the current model and which remain legacy.

Remaining:

- Update the root README's project-status statements to reflect the implementation progress and next milestone.
- Rewrite `core/README.md` so it describes the current API, or clearly label its existing examples as legacy until the replacement API is documented.
- Update `core/package.json`'s description when the package's intended current scope is established.
- Keep the progress tracker synchronized with completed work, verification results, and newly resolved implementation decisions.
- Preserve the test-first and external-standard verification practices in `core/CONTRIBUTING.md`.

An implementation agent should be able to determine what is built, what is incomplete, and what is next from the progress file without having to reconstruct the development history.

### Phase 2 — Finish the identity foundation

<sub>Status: Initial implementation merged; targeted correctness and specification follow-ups remain.</sub>

The current identity modules and recovery-policy machinery have been implemented and merged. Before treating this phase as closed, address the following items identified during review:

- **Authorized-edge cycle detection:** Identity-graph topology, predecessor relationships, and cycle detection must use only rotation declarations whose full authorization has been established. A recovery declaration with a valid new-credential signature but an invalid or unavailable recovery quorum must not create a graph edge or influence cycle detection.
- **Regression tests for provisional policy history:** Test a client that initially has only a successor's documents and provisionally resolves the policy history, then receives earlier predecessor documents that invalidate a policy change and any recovery rotation that depended on it. The resulting identity resolution must be recalculated accordingly.
- **Deterministic, set-based rotation resolution:** Clarify `identity.md` §6.1 to match the implementation: resolution depends on the currently known set of valid declarations, not remembered first-acceptance state. Competing valid standard rotations to different successors remain contested.
- **Merges and loops:** Document the selected conservative interpretations for shared successors and cyclic histories so that independent implementations reach the same deterministic result.
- **Empty recovery policy:** Preserve the specified reversible behavior. The primary credential can establish a new policy from an empty state, and the newly established recovery keys can authorize a recovery rotation of that same credential. This is an intentional security consequence of choosing an empty policy, not an invalid identity.
- **IPNS derivation specification:** Correct `identity.md` §5.3 to match the verified Ed25519/libp2p implementation: use the identity multihash for the small Ed25519 public-key protobuf, wrap it in a CIDv1 using the `libp2p-key` codec, and use an appropriate base36 representation. Keep the independently verified test vector.

Tests should continue to cover standard and recovery rotations, policy changes, empty-policy transitions, competing rotations, signature validity, identity merges and loops, and recovery-history limitations.

This phase does not need to implement actual IPNS retrieval. Identity history can initially be supplied to pure verification functions as an in-memory collection of signed documents and declarations.

### Phase 3 — Implement the unified review record

<sub>Status: Initial implementation merged; category-normalization alignment remains.</sub>

The current review-record module and its tests are implemented. It provides:

- A TypeScript representation of the current `review` wire format.
- Validation and construction/signing helpers.
- Signature-verification integration with the identity layer.
- Validation of target types, categories, values, optional fields, and body formats.
- Correct distinction between numeric zero and `null`.
- Support for private and public records.
- Validation of `target_hash` where applicable.
- Hash-category generation for posts, using the exact initial review contents.
- Stable `review:` identifier generation from canonical logical identity tuples.

The category module also exists, but the normalization decisions confirmed during review need to be incorporated consistently into both code and specification:

- Use Unicode **NFKC_Casefold** for canonical ordinary category identifiers, including removal of default-ignorable characters.
- Reject punctuation at the beginning or end of a user-entered category rather than silently stripping it.
- Continue to convert internal whitespace and punctuation separators to hyphens where the normalizer can do so unambiguously.
- Update `reviews.md` §6.2 and the tests to describe and verify the exact canonicalization behavior and its Unicode-version assumptions.

For post edits, tests must confirm that the original hash category remains unchanged. For successor migration, tests must confirm that the new credential preserves the same hash category and logical review identity.

Do not adapt the previous `RatingRecord` shape into the new format by simply renaming its fields. The old rating map and the new one-value-per-review record represent different semantics.

### Phase 4 — Implement identity-aware review supersedence

<sub>Status: Initial implementation merged.</sub>

The current-review selection module is implemented.

It accounts for:

- Canonical reviewer identity.
- Canonicalized user targets, but not content or category targets.
- Successor credential precedence.
- Recovery revocation of predecessor credentials in the reviewer role.
- Timestamp precedence within an eligible credential.
- Equal-timestamp behavior.
- Whole-record replacement, rather than field-by-field merging.
- Private-record suppression of older local versions.
- Public tombstones and their retraction semantics.

The implementation keeps original signed records intact. Logical canonicalization is an interpretation for comparison and graph construction, not a rewrite of the wire record.

The identity-resolution follow-ups in Phase 2 must be completed because current-review selection depends on the resolver's accepted identity chains and credential-revocation decisions.

### Phase 5 — Build the new trust graph

<sub>Status: Next major implementation milestone; not started.</sub>

This is likely the largest technical component of the core.

The old `trust-graph.ts` should be treated as a separate algorithm, not a base to retrofit. It calculates effective affinity around posts, authors, and tags. The new model derives rating triangles from current reviews and combines all valid derivations.

Recommended internal separation:

1. Construct original rating triangles from current numerical reviews selected by Phase 4.
2. Generate the local synthetic premises for the virtual root reviewer as specified in `reviews.md` §3.5.
3. Implement the four inference rules independently and test each against the specification.
4. Build derivations with explicit provenance and acyclic structure.
5. Calculate each derivation's strength and distance.
6. Enumerate all distinct valid derivations without prematurely aggregating intermediate results.
7. Apply the α/δ aggregation formula to the resulting contributions.

Tests should cover:

- All four inference rules, including role alignment and directionality.
- Direct versus inferred contributions.
- Multiple independent derivations of the same triangle.
- Shared evidence used in separate branches.
- Synthetic root-reviewer premises and their participation in all four rules.
- The local user's baseline relationship to the root reviewer.
- Category-affinity derivations introduced by the root reviewer's synthetic reviews.
- Changes to the graph when new users or categories become known.
- Cyclic derivation rejection.
- Zero-strength derivations and null-valued exclusions.
- Derivation distance using maximum branch depth.
- Every endpoint and combination of α and δ, including zero-weight layers and null aggregates.
- Root-category visibility comparisons.

The virtual root reviewer is not a network identity and does not issue signed records. Its synthetic triangles have strength `+1` and distance `0`, participate in all four existing rules, and are generated locally. Do not add a fifth inference rule or exempt these premises from Rules 1 or 2.

The reference implementation should prioritize correctness and comprehensible provenance over premature optimization. Derivation counts can grow rapidly. Resource limits and partial-result behavior can be introduced after the exact small-graph semantics are well tested.

### Phase 6 — Adapt linked identities and hosting objects

<sub>Status: Not started.</sub>

Once review identity and graph construction work:

- Adapt linked-identity aggregation to remap canonical reviewers, user targets, and relevant graph nodes without changing stable review IDs.
- Implement the current `review_index` schema, validation, signing, and verification.
- Update IPNS well-known path helpers to use `review-index.json`.
- Support the legacy `endorsements.json` path only as a discovery compatibility option.
- Provide pure helpers for identity-history archive validation and recovery-policy history where useful.

Do not make the pure core responsible for fetching files or publishing IPNS names. Those operations belong to a storage or networking layer.

### Phase 7 — Build a minimal end-to-end local implementation

<sub>Status: Not started.</sub>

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

<sub>Status: Not started.</sub>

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

The current documentation should accurately distinguish normative protocol design, implementation status, and client guidance.

| Document | Current role and maintenance |
|---|---|
| `README.md` | Main project overview. Keep the project-status banner and final status section current as implementation milestones are merged. Avoid changing the conceptual pitch merely because internal modules have been completed. |
| `DEVELOPMENT-ROADMAP.md` | Implementation handoff and milestone tracker. Update phase statuses and outstanding work as changes are merged. |
| `spec/reviews.md` | Normative source for review records, graph behavior, virtual root reviewer, and aggregation. |
| `spec/identity.md` | Normative source for signing, identity continuity, rotation, and recovery. |
| `spec/hosting.md` | Normative source for record discovery, hosting, publication indexes, and synchronization. |
| `client-recommendations.md` | Retain as non-mandatory client guidance. |
| `core/README.md` | Still needs to be rewritten as a guide to the current core API. Until then, clearly label its existing examples as belonging to the legacy implementation. |
| `core/PROGRESS.md` | Current module-by-module implementation tracker. Keep it synchronized with code, verification results, and settled interpretations. |
| `core/CONTRIBUTING.md` | Retain its test-first and standards-verification guidance. Update its progress-tracking references and any paths affected by reorganizing the core. |
| `core/package.json` | Update the package description and export surface as the current implementation takes shape. |

Do not let the normative specifications and implementation status drift apart. A fresh contributor should be able to tell which protocol is current, which code implements it, what is tested, and what remains by reading the repository's own documentation.

---

## 10. Next Recommended Milestone

The next major delivery should be a **conforming, in-memory implementation of the trust graph and aggregation model**, integrated with the identity and review foundations already in place.

It should demonstrate that independently generated native identities can issue and verify the current review format, that identity rotations are interpreted correctly, and that a client can calculate aggregates from the four specified inference rules, the virtual root reviewer, and the α/δ formula.

The graph implementation should expose enough derivation provenance to explain why a particular rating was produced. Tests should assert the actual derivation set as well as final aggregate values.

Once that is working, the project will have implemented the core curation mechanism described by its specifications. It will then be much easier to build storage, synchronization, and UI layers around stable interfaces.

The project's earlier implementation work is not wasted: it has established a useful TypeScript toolchain, cryptographic dependencies, encoding helpers, test conventions, and experience with identity verification. The current implementation builds on those foundations while following the unified review protocol.