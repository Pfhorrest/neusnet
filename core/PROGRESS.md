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

**Last updated:** 2026-12-14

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

### After roadmap Phases 2–4

Measured on 2026-12-13 on branch `implement-current-spec`, with the same
tools, after the commits that implement Phases 2–4:

| Command                 | Result                                                           |
| ----------------------- | ---------------------------------------------------------------- |
| `npm test`              | 30 test files, **945 tests passed**                              |
| `npm run typecheck`     | clean                                                            |
| `npm run lint`          | clean                                                            |
| `npm run format:check`  | clean                                                            |
| `npm run test:coverage` | statements 98.99%, branches 97.01%, functions 100%, lines 99.42% |
| `npm run build`         | clean                                                            |

Where Phase 2 deliberately changed identity behavior to match the current
specification, the tests that pinned the old behavior were updated: the
avatar format, recovery-key order, and rotation declarations (whose tests
were rewritten). One README example gained the new `authorities` field in
its expected output. The other legacy tests pass unchanged.

### After Forrest's review fixes

Measured on 2026-12-14 on branch `implement-current-spec` at commit
`4fc5a2d`, with the same tools, after the commits that address Forrest's
review of Phases 0–4:

| Command                 | Result                                                           |
| ----------------------- | ---------------------------------------------------------------- |
| `npm test`              | 30 test files, **997 tests passed**                              |
| `npm run typecheck`     | clean                                                            |
| `npm run lint`          | clean                                                            |
| `npm run format:check`  | clean                                                            |
| `npm run test:coverage` | statements 99.11%, branches 97.34%, functions 100%, lines 99.45% |
| `npm run build`         | clean                                                            |

The 52 new tests cover the identity resolver fix (interpretation 24) and
NFKC_Casefold (interpretations 12–14); five of them visit every code point.
The two lines of `reviews/category.ts` that no test reaches are safety
checks: they throw if normalization ever fails to settle or yields a name
that is not canonical.

### After roadmap Phase 5

Measured on 2026-12-14 on branch `implement-current-spec`, with the same
tools, after the commit that builds the trust graph:

| Command                 | Result                                                           |
| ----------------------- | ---------------------------------------------------------------- |
| `npm test`              | 35 test files, **1142 tests passed**                             |
| `npm run typecheck`     | clean                                                            |
| `npm run lint`          | clean                                                            |
| `npm run format:check`  | clean                                                            |
| `npm run test:coverage` | statements 99.19%, branches 97.31%, functions 100%, lines 99.48% |
| `npm run build`         | clean                                                            |

The 145 new tests cover the five `graph/` modules and their exports. The
modules have 99.66% statement and 97.07% branch coverage; the one line no
test reaches rethrows an unexpected error during a derivation count. The
expected derivations and aggregates were checked against an independent
calculation,
[`test/graph/independent_check.py`](test/graph/independent_check.py), which
applies the rules to every pair of triangles, lists every derivation as an
explicit tree, checks each for cycles, and aggregates them. It agrees with
the code on all 13 graphs it covers, for every combination of α and δ in
{0, 0.5, 1}. Run it with `python3 test/graph/independent_check.py`; it needs
only the Python standard library. The derivation counts of the largest graph
(286,387,235 derivations) were also confirmed with a separate Python count
that was not committed.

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
| `identity/ipns.ts`                  | partial | Name derivation matches identity.md §5.3; path helpers still use `endorsements.json` (Phase 6).   |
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

| Module                                             | Status  | Notes                                                                                                                                                                                                                           |
| -------------------------------------------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `reviews/review-record.ts` (reviews.md §2)         | current | The record, its validation, signing and verification, hash categories for posts, and `review:` identifiers. Replaces `ratings/rating-record.ts` and `metadata/post.ts`.                                                         |
| `reviews/category.ts` (reviews.md §6)              | current | Root, hash, and canonical ordinary categories in NFKC_Casefold form; full case folding; a user-input normalizer whose errors suggest spelled-out names. Tested against the Unicode 17.0 data files. Replaces `ratings/tags.ts`. |
| `reviews/current-review.ts` (reviews.md §2.3–§2.4) | current | The current record of each logical review, by credential precedence, recovery revocation, and timestamp; the records safe to share.                                                                                             |
| `graph/triangle.ts` (reviews.md §3.1, §3.5)        | current | Graph entities, including the virtual root reviewer Ω; rating triangles; premises from current numerical reviews; Ω's synthetic premises for the known users and dimensions.                                                    |
| `graph/inference.ts` (reviews.md §3.2)             | current | The four inference rules, one function each, and every inference between two triangles.                                                                                                                                         |
| `graph/review-graph.ts` (reviews.md §3–§4)         | current | A client's local graph: every derivable triangle and every inference of each, in canonical order, with or without the root reviewer.                                                                                            |
| `graph/derivation.ts` (reviews.md §4, §5.3)        | current | Derivations as explicit trees with strength and distance, listed one at a time; exact counts by distance layer without listing them; limits that mark a count partial (§5.7).                                                   |
| `graph/aggregate.ts` (reviews.md §5)               | current | The α/δ aggregate, `evaluateRating`, and threshold comparisons with null as zero. Replaces `ratings/trust-graph.ts` and `ratings/aggregate.ts`, which stay in place, unused by the new code, until they are deleted.            |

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
Forrest reviewed interpretations 1–23 on 2026-12-14 and accepted them all;
where the review changed the specification or the code, the entry says so.
Later interpretations still await review, and the ones most likely to need
a spec change are repeated under "Questions" below.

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
8. **No memory of earlier acceptance.** The resolver keeps no record of
   what was accepted earlier, so a later competing standard rotation makes
   the identity contested (rule 4). Forrest adopted this: identity.md §6.1
   now says resolution depends only on the declarations a client currently
   knows, and no longer says a retired credential cannot start a competing
   branch once its successor "has been accepted".
9. **Merges.** If two identities' chains both rotate into the same
   credential, it joins neither. Both chains stop there (`sharedSuccessor`),
   and the credential starts an identity of its own. Now stated in
   identity.md §6.1, "Merges and loops".
10. **Loops.** A chain that leads into a loop is followed until it would
    repeat a credential, as §6.1 says. A loop of standard rotations that no
    chain leads into, or that several chains lead into, joins none of them,
    and each of its credentials stands alone (`cyclic`): such a loop has no
    earliest credential to be canonical. Now stated in identity.md §6.1,
    "Merges and loops". For loops that recovery rotations close, see 24.
11. **A contested recovery revokes nothing.** Reviewer-role revocation (§6.5)
    applies once a recovery rotation is accepted. Recovery rotations that
    leave the identity contested do not revoke the credential they rotate
    from.

**Reviews (Phase 3)**

12. **Canonical category form. Settled by Forrest (question 5); now in
    reviews.md §6.2.** A canonical identifier is unchanged by Unicode's
    NFKC_Casefold, applied as `toNFKC_Casefold(NFD(X))`, the form that
    identifier caseless matching uses (Unicode §3.13). `nfkcCasefold`
    implements it; applying NFD first gives canonically equivalent inputs
    the same result. Unlike the earlier NFKC with case folding,
    NFKC_Casefold removes default-ignorable characters. The earlier code
    accepted 265 such invisible characters in canonical identifiers, among
    them variation selectors and the Hangul fillers (which are letters); it
    now rejects them, and the input normalizer removes them.
13. **Unicode data comes from the runtime and is tested against the Unicode
    17.0 data files.** JavaScript has no case-folding or NFKC_Casefold
    function. `caseFold` and `nfkcCasefold` derive them from the runtime's
    case mappings, NFKC, and character properties, which all come from one
    Unicode version (17.0 on Node.js 26), as §6.3 permits. For every code
    point, the tests compare them with the official tables in
    `test/fixtures/unicode/` (the C and F entries of CaseFolding.txt and the
    NFKC_Casefold property of DerivedNormalizationProps.txt, Unicode 17.0.0)
    and with the runtime's own Changes_When_Casefolded,
    Changes_When_NFKC_Casefolded, and case-insensitive matching data. Both
    match exactly. The table comparison runs when the runtime's Unicode
    version is 17.0; on other versions it is skipped and the runtime
    comparisons still run. This replaces a one-off comparison with Python's
    Unicode 13.0 `str.casefold()`. The new tests found that the earlier
    `caseFold` left 24 letters, such as ΐ (U+0390) and ǰ (U+01F0), composed
    where CaseFolding.txt decomposes them. No canonical form was affected,
    because NFKC recombines them.
14. **User-input normalization** (`normalizeCategoryInput`, a client
    convenience; receivers only validate). **Settled by Forrest (question
    4); now in reviews.md §6.2.** Apostrophes and quotation marks are
    removed (`bob’s` → `bobs`). Whitespace and punctuation inside the text
    become hyphens. Punctuation at the very start or end is rejected rather
    than dropped, because there it is part of the name rather than a
    boundary between words: `C#` would otherwise become `c`. Symbols and
    emoji are rejected. The error, a `CategoryInputError`, names the problem
    and the offending character, and its message suggests spelled-out names
    such as `c-sharp`, `c-plus-plus`, and `dot-net`.
15. **Unknown fields are rejected** in review records. The signature covers
    them, and clients could otherwise read the same signed record
    differently.
16. **Posts.** A post record with no body is a withdrawal, so its value must
    be `null`. A post body must not be the empty string. Ratings and tags may
    carry any body, including an empty one.
17. **`target_hash`** is `algorithm:hexdigest` in lowercase, with a
    whole number of bytes. For `sha256` and `blake3`, the two algorithms
    §2.5 names, the digest must be 64 hex digits. Other algorithm names are
    accepted.
18. **User identifiers** (`reviewer`, user targets) are valid `nid1`
    identifiers or other substrates' non-empty identifiers, the same rule
    rotation declarations use.
19. **`body_format`** must be a media type as RFC 9110 §8.3.1 defines it.
    `createReviewRecord` omits an explicit `text/plain`, as §2.1 recommends.

**Current-review selection (Phase 4)**

20. **Equal timestamps.** Between records of one credential with the same
    timestamp, the record encountered first (earlier in the input) stays
    current, as §2.3 allows. This is the only case where the input order
    affects the result.
21. **Revoked records.** A record signed by a credential that a recovery
    rotation revoked is never current. It is reported as `represented` when
    an eligible credential has a current record for the same logical
    review, which is when identity.md §6.5 says not to notify the user
    about it.
22. **Sharing.** `shareableRecords` returns the current record of each
    logical review if it is public, and nothing else: not superseded
    records and not revoked ones.
23. **Verification is the caller's.** `selectCurrentReviews` expects
    records that have already passed `validateReviewRecord` and
    `verifyReviewRecord`, since a client checks each record once, on
    arrival.

**Identity, after Forrest's review**

24. **A recovery rotation is judged in the chain that reaches it.** Its
    authority is the policy of the chain that reaches its old credential,
    and its digest names that chain's canonical identity (identity.md §6.2,
    §6.3), so `resolveIdentities` judges it only once that chain is known.
    This fixes the bug Forrest found: before, a recovery rotation whose new
    credential had signed it took part in loop detection even if no policy
    authorized it, so B → A (standard) and an unauthorized A → B (recovery)
    made both credentials `cyclic`. Now only declarations judged valid
    extend a chain, contest it, or close a loop. In detail:
    - A recovery rotation is ignored outright, like one with a bad
      signature, unless it could ever be authorized: its digest must be a
      nonempty policy that a verified document of its old credential, or
      of a credential before it, declares, hashed for one of those
      credentials, and a quorum of that policy's keys must have signed it.
      A rotation that fails this can therefore never affect the result.
    - Otherwise the credential it leads to waits until it is judged, so
      that an accepted recovery extends the chain. The exception is a
      credential that leads back to the rotation's old credential by
      standard rotations, where waiting would never end: it is placed
      first, and if the rotation is accepted later, the chain stops there,
      `cyclic`. So B → A (standard) with an authorized A → B (recovery)
      gives the one chain B → A, `cyclic`, with B canonical, rather than
      two separate `cyclic` credentials as for a loop of standard
      rotations: the recovery rotation is only authorized for canonical
      identity B.
    - In the rare history where recovery rotations lead each way between
      parts of it, so that no part can be judged first, the resolver
      places the credentials that no standard rotation within that part of
      the history leads into, preferring those a chain already leads into.
      Such a history has more than one consistent reading. This choice is
      deterministic and never merges two chains, but the specification
      does not state it.

    Tests: the regression case, its authorized counterpart, and 40 random
    histories checked for order independence and for being unaffected by
    a recovery rotation that no policy authorizes. A one-off run of 3,000
    random histories also passed both checks, and its histories without
    recovery rotations resolved exactly as before the fix.

**Trust graph (Phase 5)**

25. **A derivation is acyclic when no triangle occurs twice on any path.**
    §4.3 forbids an inference that depends, directly or indirectly, on the
    result it is used to derive. The code reads this per path: going from a
    derivation's result down to any premise, no triangle occurs twice. One
    premise or derived triangle may still support several branches, and
    each branch multiplies in its strength (§4.3). This reading also rules
    out the self-dependent cases of Rule 3 (`u1 = u2`) and Rule 4
    (`c1 = c2`), whose result is one of their inputs, so the graph leaves
    such inferences out. Question 7 asks whether this is the intended
    reading.
26. **When two derivations are the same.** Two derivations are distinct
    unless they are the same tree: the same premise, or the same rule
    applied to the same inputs with the same derivations below. The inputs
    of a symmetric rule are fixed by its result (Rule 1's `R(u1, u2, d)`
    takes `u1`'s rating first), so swapping operands never gives a second
    derivation (§4.3). Each triangle has at most one premise:
    `selectCurrentReviews` keeps one record per logical review, and no
    review can name Ω.
27. **Self-ratings take part like any other triangle.** The rules can
    derive triangles such as `R(Alice, Alice, d)`, for example when Alice
    and Bob rate each other, and nothing in §3.2 excludes them. Derivations
    can also route a user's own rating back to them. In the worked example
    of §5.6, a fifth derivation at distance 4 (strength 0.256) carries
    Alice's rating of `philosophy` to Bob through Bob's inferred affinity
    for Alice, and their agreement on it then implies an affinity between
    them. The code counts such derivations, as the rules allow. Question 8
    touches on whether they should count.
28. **Known users and dimensions.** `buildLocalReviewGraph` knows the
    local user, the users that current reviews name as reviewer or user
    target, the root category, the dimensions current reviews use, and the
    categories they rate, null-valued reviews included (§3.5). A category
    known only as a target counts because it is a valid identifier usable
    as a dimension. Callers can add users and dimensions known from
    elsewhere, such as identity documents. Credentials are already resolved
    to canonical identities by `selectCurrentReviews`.
29. **Any user node can be the evaluator, including Ω.** §3.5 speaks of
    Ω's aggregate relationship with Alice, so `evaluateRating` accepts any
    triangle.
30. **Counting derivations without listing them, and partial results.**
    Aggregation needs only each layer's count `N_d` and sum `S_d`. Strength
    is a product and distance a maximum, so the derivations through one
    inference can be counted from its inputs' counts and sums by distance.
    `countDerivations` gives the same layers as listing every derivation
    (tested on every test graph and on random graphs), without listing
    them. It searches with a growing distance bound and stops when it has
    counted everything, reaches `maxDistance`, or would exceed
    `maxSearchStates` (default 100,000, about a tenth of a second). A count
    that stops short is marked `complete: false` and covers every
    derivation up to `searchedDistance` (§5.7). Unlike stopping after the
    first N derivations, this cut-off does not depend on the order of the
    search. Counts are floating-point numbers, exact up to 2^53. The
    `complete` flag is conservative: it is false whenever the bound cut off
    an inference that acyclicity did not rule out, even if no derivation
    lies beyond it.
31. **Results do not depend on the order records arrive in.** The graph
    numbers triangles in a canonical order and sorts each triangle's
    inferences, so listing order and the order of floating-point sums are
    fixed (§5.7).
32. **Aggregation details.** Layers with no derivations are skipped, so no
    power of zero is taken (§5.3). Layers given separately for the same
    distance are added together. α and δ outside [0, 1] are rejected. A
    negative zero, as in `-0.5 × 0`, is returned as 0.
33. **Threshold comparisons.** `passesThreshold` offers `>=` (the
    default), `<=`, `>`, and `<`, counting null as zero (§5.8). An interval
    is two comparisons. Thresholds outside [-1, 1] are rejected.

## Questions for the specification

Forrest answered questions 1–5 on 2026-12-14; each of those entries records
the question and the decision. Questions 6–8 are new and still open.

1. **IPNS name encoding. Resolved: the specification was wrong.**
   identity.md §5.3 described the IPNS name as a base32 SHA-256 multihash,
   while libp2p, and `deriveIpnsName` here, use the _identity_ multihash of
   the Ed25519 public key, written in base36 (`k51qzi5uqu5d…`). §5.3 now
   follows the IPNS Record and Protocol specification (§3): the libp2p
   `PublicKey` protobuf, inlined in an identity multihash, in a CIDv1 with
   the `libp2p-key` multicodec, in base36. It also gives the existing test
   vector as a worked example, recomputed independently in Python.
2. **The empty recovery policy can let a key thief win, not just contest.
   Resolved: intended.** While an identity's recovery policy is empty, the
   holder of its primary key can register recovery keys and use them to
   issue a recovery rotation, which outranks the owner's standard rotation.
   Forrest accepts this as the consequence of having no recovery keys, like
   an account without a password, and declined the suggested restriction.
   identity.md §6.2 now says so, and `client-recommendations.md` asks
   clients to warn users who have no recovery keys. The code is unchanged.
3. **Merges and loops. Resolved: keep interpretations 9 and 10.**
   identity.md §6.1 now states both. Forrest also found the resolver bug
   that interpretation 24 fixes.
4. **Punctuation at the edge of a category name. Resolved: reject it, with
   helpful errors.** Applied mechanically, the punctuation examples of
   reviews.md §6.2 turned `C#` into `c`. Forrest agreed with rejecting
   punctuation at the start or end (interpretation 14) and asked for error
   text that suggests names such as `c-sharp` and `c-plus-plus`. reviews.md
   §6.2 now says so and gives examples.
5. **NFKC_Casefold. Resolved: use Unicode's NFKC_Casefold.** Forrest chose
   NFKC_Casefold, which also removes default-ignorable characters (UAX #31
   §2.3 and §5), for both validation and input normalization. reviews.md
   §6.2 now specifies it (interpretation 12), and the tests cover the full
   Unicode 17.0 case-folding and NFKC_Casefold data (interpretation 13).
6. **Recovery rotations that lead each way.** In a rare history, recovery
   rotations lead in both directions between two parts of it, so neither
   part's chain can be known before the other's, and the specification
   allows more than one consistent reading. The resolver picks one
   deterministically and never merges two chains (interpretation 24, last
   point). Since every client must resolve identities alike, should
   identity.md §6.1 state a rule for this case?
7. **What "acyclic" means for a derivation.** The code reads §4.3 per
   path: no triangle occurs twice between a derivation's result and any of
   its premises (interpretation 25). A stricter reading treats the whole
   derivation as one graph with a node for each triangle, so a triangle
   has one justification throughout it, and no chain of justifications may
   lead back to a triangle. Under that reading, a derivation could not use
   `R(Alice, Bob)` derived from `R(Bob, Alice)` in one branch and
   `R(Bob, Alice)` derived from `R(Alice, Bob)` in another; per path, it
   can. The two readings count different derivations. Should §4.3 say
   which it means?
8. **Derivation counts explode, and pull most aggregates toward zero.**
   Counting every distinct derivation (§4.4) is out of reach for all but
   tiny graphs, and the count changes the result:
   - With two users, two dimensions, and no reviews at all, the root
     reviewer's premises alone give `R(Alice, Bob, "")` 286,387,235
     derivations, up to distance 12. With one dimension, three users
     (Alice, Bob, Carol), and three reviews (Alice rates Carol +1, Carol
     rates Bob +0.5, Bob rates a post −0.5), Alice's rating of the post
     has more than 10^54 derivations by distance 14, and the count is
     still not finished.
   - The shared normalizer `M` is set by the largest layer, and the
     deepest layers are by far the largest. In the three-user example,
     with α = 0.5 and δ = 0.5, the aggregate is −0.375 counting up to
     distance 2, −0.076 up to 4, −0.0003 up to 6, and 0 to six decimal
     places from 8 on. With α = 0 it falls faster. With α = 1 and δ = 1 it
     drifts toward zero more slowly (−0.211 at 4, −0.093 at 8, −0.047 at
     15), because long derivations multiply many strengths below 1. Only
     α = 1 with δ < 1 settles (−0.243 with δ = 0.5).
   - So for most settings, the exact aggregate of any realistic graph is
     close to zero whatever the reviews say, and a partial result depends
     on how far the client searched. §5.7 expects clients that explored
     different portions of the derivations to disagree only temporarily;
     with resource limits, they would disagree for good.

   Options include a normative maximum distance, so that every client
   counts the same derivations; restricting which derivations count (for
   example, those that route a user's own rating back to them, as in
   interpretation 27); or normalizing by something other than the largest
   layer. A maximum distance is the smallest change, but alone it does not
   stop the largest layer from outweighing the nearer ones when α < 1.
   Which should the specification adopt?

## Next steps

Following the roadmap's sequence:

1. **Questions 7 and 8:** once Forrest decides how derivations should be
   bounded or counted, adjust `graph/derivation.ts` and the aggregation to
   match. Until then the trust graph follows the specification as written,
   within the search limits of interpretation 30.
2. **Phase 6:** linked-identity aggregation over reviews, the review index,
   and the IPNS path helpers.
3. **Housekeeping:** add CI that runs the six checks above; apply
   `npm audit fix` to the development dependencies; delete each legacy
   module once its replacement lands. `ratings/trust-graph.ts` and
   `ratings/aggregate.ts` now have theirs (the `graph/` modules), so they
   can go whenever Forrest agrees.
