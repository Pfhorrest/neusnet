# Neusnet Specification: Review Protocol

*Working draft — design phase*

This document specifies the Neusnet review and trust graph protocol. It is a companion to [README.md](../README.md) (overview and motivation), [identity.md](identity.md) (Identity), [hosting.md](hosting.md) (Content Hosting and Distribution), and [client-recommendations.md](../client-recommendations.md) (client implementation recommendations).

Where the README describes *what* and *why*, this document describes *how*.

---

## 1. Fundamental Concepts

### 1.1 Entities, Categories, and Contributions

The Neusnet graph contains three kinds of entities:

- **Users** — identified by stable user identifiers (see `identity.md`).
- **Content** — anything identifiable that can be reviewed, including webpages, platform posts, media, and Neusnet reviews themselves.
- **Categories** — identified by normalized category names or by the reserved hash-category namespace (see Section 6).

These are all ordinary graph entities. No entity type has special ownership, authority, or taxonomy privileges.

The **root target** is a special content identifier: the empty string `""` in the target position. It represents the absence of any particular content being reviewed. A post targeting the root target is an original Neusnet post. The root target is not a separate entity type.

A **review** is a signed contribution made by one user concerning one target. It has one reviewer, one target, and one dimension. Its dimension determines which of three familiar kinds of contribution it represents:

- A review in the **root category**, whose identifier is the empty string `""`, is a **rating**. It expresses a general evaluation of the target.
- A review in an **ordinary category** is a **tag**. It associates the target with that category, positively or negatively.
- A review in a **hash category**, in the reserved `#` namespace, is a **post**. It has a body and is independently addressable as a contribution.

These are different uses of the same underlying review record, not separate protocol object types. The wire-format `type` remains `"review"`.

The dimension determines whether a review is a rating, tag, or post. The presence of a numerical value or a body does not change that classification:

- A rating may include a body explaining or qualifying the evaluation.
- A tag may include a body explaining or qualifying the classification.
- A post has a body that constitutes the content of the contribution. It may also include a numerical value, which participates in the inference rules like any other numerical review in a valid dimension.

A body accompanying a rating or tag does not turn that rating or tag into a post. It remains text belonging to that individual review.

A body is a text string whose interpretation is identified by the optional `body_format` field. The protocol does not restrict that field to a closed list of formats. Plain text, Markdown, and HTML are examples of supported formats, and implementations may support additional formats. Formats that reference separately hosted media can include those references in the body without including the media payloads in the review record itself.

A numerical rating value expresses the degree to which the reviewer evaluates or associates the target with the relevant category. Ratings in the root category provide general evaluation. Tags in ordinary categories provide more specific organization and association.

A post may target any eligible entity. When its target is content, three common cases correspond to familiar composition actions:

- The root target (`target_type: "content"`, `target: ""`) creates a **New** post.
- Another Neusnet post, identified by its review identifier, creates a **Reply**.
- An external URI or other supported external content identifier creates a **Forward**.

These action names are client-facing conventions. The protocol does not require a specific interface, and it continues to permit reviews and posts targeting users and categories.

A category is itself an entity and may be reviewed in another category. This allows users to express relationships between categories using the same mechanism used to organize and evaluate content and users. Categories may be associated with multiple other categories, and those associations may be positive, negative, or neutral.

There are no protocol-defined fixed ordinary categories. Every ordinary category is user-defined, and any category may be used to tag any eligible target. Clients may offer conventional defaults, but those defaults have no special status in the protocol.

The **root category** has a special protocol role. Its identifier is the empty string `""` in the dimension position. Ratings in the root category express general, rather than subject-specific, evaluation. The root category is still a category entity for purposes of the review graph and inference rules; its special role is in how clients interpret it for global visibility.

The root target and root category are distinct. The root target is an empty content identifier used in the target position; the root category is an empty category identifier used in the dimension position.

### 1.2 Review Values

A numerical review value is a real number in the range **[-1, +1]**:

- `+1` is the strongest positive evaluation or association.
- `-1` is the strongest negative evaluation or association.
- `0` is explicit neutrality.
- `null` means that the current review expresses no numerical value.

Zero and null are distinct. A zero is an active numerical value that expresses neutrality; null means that no numerical value is currently expressed.

A null-valued record can serve to retract a previously issued numerical value. It can also retain a body while withdrawing the numerical value that accompanied it. Null is therefore not reserved exclusively for retraction: its meaning is simply that the current review has no numerical value.

A missing review record means that the reviewer has not issued a review for this tuple. Like a current null-valued record, its absence supplies no active numerical value to inference or aggregation. Unlike a null-valued record, however, its absence is not an explicit update and cannot supersede an older record during synchronization.

A null-valued record that supersedes an earlier numerical value withdraws that value. It must be retained as the newest known state so that an older numerical value is not inadvertently resurrected when records are exchanged.

Clients may expose a simple multiple-choice interface (positive, negative, neutral, and null) or allow finer-grained values. The protocol accepts any numeric value in the permitted range.

An explicit zero is a genuine evidential contribution. It participates in inference like any other numerical value. Any valid derivation containing a zero-strength input has strength zero, but that derivation still counts as one contribution during aggregation. This distinguishes an explicitly neutral value from an absent or retracted numerical value.

### 1.3 Conventional Categories

Clients may offer conventional ordinary categories as defaults. The suggested defaults are:

- `informative`
- `enjoyable`
- `important`
- `original`

These are ordinary categories, not reserved protocol dimensions. Users may use other categories, review categories themselves, and express preferences about categories through ordinary ratings in the root category.

The root category serves as the mechanism for expressing global category preferences. There is one global threshold, applied to aggregate ratings in the root category. A user's preferences for particular categories are represented by ratings of those categories in the root category, rather than by a separate protocol-level filter-category mechanism.

### 1.4 The Unified Review Graph

Every numerical review connects three roles:

1. The **user** issuing the review, called the *reviewer*.
2. The **target** being reviewed.
3. The **category** in which the target is being reviewed, called the *dimension*.

These three roles form a conceptual **rating triangle**.

The *target* may be content, a user, or a category. The *reviewer* is always a user, and the *dimension* is always a category (either the root category, an ordinary category, or a hash category).

The role positions remain distinct even when an entity occupies more than one role, as when a user reviews themselves. A rating triangle is a conceptual three-role relationship, not a requirement that all three entity identifiers be different.

A post has a reviewer and target, and uses a unique hash category as its dimension. If its value is null, it does not create a numerical rating triangle. If it has a numerical value, that value creates a triangle and participates in inference like any other numerical review.

The graph is built from numerical rating triangles. Valid combinations of two triangles can imply additional, derived rating triangles. Those derived triangles can in turn participate in further inferences, creating derivations through users and categories.

There are no separate graph systems for ratings, tags, posts, trust, or taxonomy. These are different interpretations and uses of the same review operation and its resulting graph.

The graph is category-relative: the same entities may be related differently in different dimensions. Relationships between categories can also allow information to propagate from one category into another.

The root category participates in the same graph and inference rules. For example, a user may rate another user in the root category to express a general relationship, rate a post in the root category to express a general evaluation, or rate a category in the root category to express a general preference about that category.

To provide a useful starting graph even for users who have not yet issued any reviews, each client also constructs a **virtual root reviewer**, as specified in §3.5. This is a synthetic graph participant that supplies positive baseline relationships to known users in every known dimension. The local user has a corresponding virtual positive relationship to the root reviewer. These synthetic premises participate in the ordinary inference and aggregation process, but are not signed review records or a network identity.

The root target is also an ordinary content target for rating purposes. Ratings of it do not receive any special inheritance or propagation beyond what follows from the four ordinary inference rules.

---

## 2. Review Records

### 2.1 Record Schema

A review record is a signed data structure representing one user's current or historical rating, tag, or post concerning one target.

```json
{
  "neusnet_version": 1,
  "type":          "review",
  "reviewer":      "<user-identifier>",
  "target":        "<target-identifier>",
  "target_type":   "<content | user | category>",
  "target_hash":   "<algorithm:hexdigest>",
  "dimension":     "<root category | normalized category | hash category>",
  "value":         <number in [-1, +1] | null>,
  "body":          "<text>",
  "body_format":   "<media type with optional parameters>",
  "timestamp":     <unix timestamp, integer seconds>,
  "public":        <boolean>,
  "signature":     "<cryptographic signature over all other fields>"
}
```

**`neusnet_version`** — integer. Must be `1` for records conforming to this specification.

**`type`** — string. Must be `"review"`.

**`reviewer`** — the user identifier of the credential that signed and issued the review. The original identifier must remain in the signed record so that its signature can be verified against the actual signing credential. It is not necessarily the canonical identifier of the logical user after key rotation; clients resolve that relationship as described in §2.3 and `identity.md` §6.5.

**`target`** — the identifier of the entity being reviewed. Its interpretation depends on `target_type`.

**`target_type`** — identifies the target as one of the following:

- `"content"` — any identifiable content, including external webpages, platform-native posts, and Neusnet posts.
- `"user"` — a Neusnet user identity.
- `"category"` — a category, including the root category and valid hash categories.

The root target is represented by `target_type: "content"` and `target: ""`. It is the only content target represented by the empty string.

**`target_hash`** — optional string. A cryptographic hash of the exact content payload being reviewed, expressed as `algorithm:hexdigest` (see Section 2.5). It is permitted only when `target_type` is `"content"` and the target has an identifiable content payload. It identifies the particular content snapshot the reviewer evaluated, but is not part of the review's identity or supersedence key.

**`dimension`** — string. This determines whether the review is a rating, tag, or post:

- The empty string `""` identifies the root category and makes the review a rating.
- A canonical ordinary category name makes the review a tag.
- A synthetic identifier in the reserved `#` namespace makes the review a post.

The root and hash forms are special category identifiers. They are not ordinary category names.

**`value`** — required. A number in [-1, +1], or `null` to indicate that the current review expresses no numerical value. Null may withdraw a previously issued numerical value, but does not require the accompanying body to be removed.

**`body`** — optional string. The text accompanying the review. It may explain a rating or tag, or constitute the content of a post. Its format is specified by `body_format` below.

An active post must have a nonempty body. A later record may omit the body to withdraw the post while retaining its identity tuple and issuing a null value. A rating or tag may have a body, but that does not make it a post.

**`body_format`** — optional string. Identifies the media type of the `body`, including any format parameters. It is not restricted to a closed list of protocol-defined values. Common examples include:

- `"text/plain"` — plain text. This is the default when `body_format` is omitted.
- `"text/markdown; charset=utf-8; variant=CommonMark"` — Markdown using the CommonMark variant.
- `"text/html; charset=utf-8"` — HTML markup.

Other registered or application-specific media types may be used as implementations support them. The relevant media type defines how its body is to be interpreted and whether any parameters are required.

The field must be omitted when `body` is absent. If `body_format` is omitted, the body is interpreted as plain text. An explicit `"text/plain"` value has the same meaning as omission, and clients should normally omit the field for plain-text bodies.

A client that does not support a particular body format must not interpret it as another format or execute it as active content. It may preserve and forward a signed record with an unsupported body format without rendering that body.

**`timestamp`** — integer. Unix timestamp (seconds since epoch) at which this particular record was issued. Used to determine which record is current for a given logical review tuple when credential precedence does not decide the result. It is not used as a recency weight in aggregation.

**`public`** — boolean. If `false`, the record is private and is not transmitted to peers. It still affects the issuing user's local graph and aggregates. If `true`, the record is eligible for distribution to peers.

**`signature`** — a cryptographic signature over all other fields, using the user's private key. The exact signature scheme is specified in `identity.md`.

The raw tuple `(reviewer, target_type, target, dimension)` identifies the review as issued by a particular signing credential. For purposes of logical review identity and supersedence, clients resolve the reviewer and, when `target_type` is `"user"`, the target through any accepted unambiguous rotation history as described in §2.3. The resulting canonical tuple is used to compare records issued under predecessor and successor credentials.

A user may have only one current review for a given logical tuple, although historical superseded records may be retained. Voluntary aggregation of separately linked identities is a distinct, viewer-controlled operation described in `identity.md` §7.1; it does not alter the records' signatures or stable review identifiers.

A review record may be:

| Form | Dimension | Value | Body |
|---|---|---|---|
| Rating | Root category | Numeric | Optional |
| Tag | Ordinary category | Numeric | Optional |
| Post | Hash category | Numeric or `null` | Required and nonempty while active |
| Rating or tag with its numerical value withdrawn | Root or ordinary category | `null` | Optional; may be retained |
| Withdrawal of a contribution | Same dimension as the contribution | `null` | Omitted |

These examples describe common uses, not an exhaustive list of permitted combinations.

A review targeting the root target is a normal content-targeted review. It may be a rating, tag, or post depending on its dimension. A post targeting the root target is an original opening post. A rating or tag targeting the root target is an ordinary numerical review of that target. None of these receives special inheritance or propagation.

A null-valued record with a body retains that body as part of the current review while expressing no numerical value. A later record may remove the body while retaining the same tuple, thereby withdrawing the text too.

### 2.2 Hash Categories and Posts

A post has a body but does not use an ordinary category as its dimension. It needs a unique identity so that:

- Multiple independent posts by one user on the same target can coexist.
- An edit to one post supersedes that post rather than creating a new contribution.
- Other reviews can target the post as a specific contribution.
- Posts can serve as standalone opening contributions or replies in discussions.
- A post can forward external content into Neusnet without requiring that content to be copied or hosted by Neusnet.

To provide this identity without adding another field to the review tuple, while avoiding multiple concurrent numerically-valued reviews of the same category, posts use a reserved **hash category** namespace.

A hash category has this form:

```text
#sha256:<lowercase-hex-digest>
```

The digest is generated when the post is first created:

```text
SHA-256(
    UTF8("neusnet-hash-category-v1\0")
    || UTF8(JCS({
         "reviewer": <reviewer>,
         "target_type": <target_type>,
         "target": <target>,
         "timestamp": <initial timestamp>,
         "body": <initial body>
         [, "body_format": <initial body format>]
       }))
)
```

Where:

- `timestamp` is the Unix timestamp in seconds from the initial review record that creates the post.
- `body` is the exact initial body string encoded as represented in the JSON object, without Unicode normalization.
- `body_format` defaults to `"text/plain"` when omitted.
- When the initial body format is anything other than `"text/plain"`, the JCS object used for this hash calculation also includes `"body_format"` with the exact string value from the initial record. This includes formats such as HTML and Markdown. For the default plain-text format, the field is omitted from the hash input, preserving the existing derivation for plain-text posts.
- The `body_format` value is included as represented in the signed record. Clients should use consistent media type spelling and parameter ordering; different strings that happen to be semantically equivalent may produce different hash-category identifiers.
- `JCS` is the JSON Canonicalization Scheme specified by [RFC 8785](https://www.rfc-editor.org/rfc/rfc8785).
- The SHA-256 digest is encoded as lowercase hexadecimal.

The reviewer and target are included in the digest even though they are also part of the review identity tuple. This makes the hash category itself specific to the original contribution, rather than only to a piece of text published at a particular time.

The initial timestamp is used as a creation nonce. Two identical posts by the same reviewer on the same target, with the same body format, created in the same second produce the same hash category and therefore the same logical review. They are treated as the same contribution rather than separate posts. This is intentional: such contributions are presumed to be duplicates.

The hash category is calculated only when the post is first created. It is **not recalculated when the post is edited**. Every subsequent record updating that same post must retain the original hash category, even when the current body text, body format, or timestamp differs from the initial values. When an identity successor migrates or continues an existing post, it must likewise retain the original hash category rather than derive a new one from the successor's identifier.

The reserved prefix `#` cannot occur in a valid ordinary category identifier under the category normalization rules in Section 6. Clients can therefore recognize hash categories without confusing them with ordinary categories.

Hash categories are not ordinary user-facing categories. Clients should not:

- List them among the user's ordinary categories.
- Present them as available ordinary category choices.
- Treat them as ordinary topic preferences or category filters.

For posts whose target type is `"content"`, the target identifies the familiar composition action:

| Target | Common action | Meaning |
|---|---|---|
| Root target (`""`) | New | An original Neusnet post |
| Another Neusnet post's review identifier | Reply | A post in an existing Neusnet discussion |
| External URI or supported content identifier | Forward | A post referring to external content |

These action names are client-facing conventions, not additional wire-format fields. The protocol also permits a post to target a user or category, and clients may provide other ways to compose such contributions.

A Forward post refers to its external target. It does not require copying the external content into Neusnet or transferring responsibility for hosting it. A client may retrieve and display a preview, subject to the external resource's availability and access restrictions.

A rating or tag can also target a post's review identifier. Such a rating or tag is not itself a Reply post; only a review using a hash category is a post.

### 2.3 Review Identity and Supersedence

The logical identity of a review is the tuple:

`(canonical_reviewer, target_type, canonical_target, dimension)`

Here, `canonical_reviewer` is the earliest identifier in the reviewer's accepted, unambiguous rotation chain, or the literal `reviewer` identifier when no such rotation applies. `canonical_target` is the earliest identifier in the target's accepted, unambiguous rotation chain when `target_type` is `"user"`; for other target types, it is the literal `target` value. This resolution follows `identity.md` §6.5.

The signed record itself is never rewritten. Its `reviewer` field remains the identifier of the credential that actually signed it, and its `target` field remains the identifier originally included by its reviewer. Canonicalization is a client-side interpretation based on verified identity history.

A new record with the same logical tuple supersedes the previous record for that review. This applies equally to ratings, tags, and posts.

**Credential precedence**

When records for the same logical tuple were signed by different credentials in an accepted rotation chain, credential precedence is applied before timestamp comparison:

- A record signed by a later successor credential takes precedence over a record signed by any of its predecessors, regardless of their timestamps.
- If the latest credential in the chain has not issued a version of a particular review, the latest known record from an eligible predecessor may remain current after an ordinary standard rotation.
- Through a longer chain, records from the latest credential that has issued a version take precedence over records from earlier credentials.
- Within records signed by the same credential, the ordinary timestamp rules apply.

This allows a successor to take over the same logical review without changing its identity. A successor's migrated record can preserve the original review timestamp and still take precedence over the predecessor's record because credential succession, not timestamp, establishes that precedence.

**Recovery revocation**

A recovery-authorized rotation has a stronger consequence than a standard rotation. Once a client accepts a recovery rotation, all predecessor credentials in that recovered identity's rotation chain are revoked for the reviewer role, as specified in `identity.md` §6.5.

A review signed by one of those revoked credentials must not be accepted as a current review by the recovered identity, regardless of its timestamp or whether a successor-signed version is known. Such a record may be retained as historical material, but it does not create an active review or rating triangle. A client may optionally surface newly encountered predecessor-signed records for user inspection and possible reissue, as described in `identity.md` §6.5 and `client-recommendations.md`.

This restriction applies to the reviewer role only. A predecessor identifier used as a `target` with `target_type: "user"` is resolved to the canonical logical user and remains a valid target.

**Timestamp precedence within one credential**

When two records with the same logical tuple are signed by the same eligible credential, comparison is based on `timestamp`:

- A strictly later timestamp supersedes an earlier timestamp.
- Equal timestamps do not establish an ordering.
- A client may retain whichever equal-timestamp record it encountered first. Different clients may consequently disagree until the user issues a record with a clearly later timestamp.

Records are taken whole. A newer record replaces the previous record entirely; fields are not merged. For example, if a newer record omits a previously present body, that body is no longer part of the current review. If a newer record omits `body_format`, the body is interpreted as plain text.

For an initial post record, the timestamp is also the creation time used to generate its hash category. Subsequent records retain the same dimension but use a new timestamp. There is no separate stored creation timestamp.

There are therefore three relevant states for a given logical tuple:

1. **No record:** no eligible record is known for this tuple.
2. **Active review:** the current record contains a numerical value, a body, or both. An active post must have a nonempty body.
3. **No active contribution:** the current record has `value: null` and no body.

A null-valued record with a body is an active review, even though it supplies no numerical rating. If its dimension is the root category, it is a rating with retained text; if its dimension is an ordinary category, it is a tag with retained text; if its dimension is a hash category, it is a post.

A null-valued record without a body supplies no active rating, tag, or post, but is retained as the newest known state so that older content is not inadvertently resurrected.

Historical superseded records may be retained for auditing or recovery, but only the newest eligible record determines the current review. The normative default is to share and request only the newest known record for each logical tuple.

A client may additionally aggregate voluntarily linked identities for local graph computation and current-review selection, according to its settings and `identity.md` §7.1. This is a separate viewer-controlled grouping, not a key rotation. It does not change the canonical identifiers used to derive review IDs, rewrite records, or merge their signatures.

Only current reviews with a non-null numeric value form rating triangles for inference and aggregation. A null-valued record does not form a triangle, whether or not it retains a body.

### 2.4 Visibility and Privacy

Visibility determines whether a record may be distributed; it does not change the record's timestamp precedence.

A private review affects only the issuing user's local graph and calculations. It is not shared with peers. This applies equally to private ratings, private tags, private posts, and private records that withdraw earlier content.

A user's private numerical reviews may affect inferred relationships, derivations, and aggregates in that user's local graph. Those derived results must also remain private: clients must not transmit inferred relationships, derived rating triangles, derivation results, or aggregates that depend on private reviews.

Private post bodies and their embedded resource references must likewise not be transmitted, including through cached review collections, indexes, or discussion feeds. Clients should also avoid retrieving embedded private media in ways that disclose private content or activity to third parties without the user's knowledge.

Peers exchange original signed review records, not computed aggregates or inferred relationships. Each peer computes its own graph and derived results from the records it has received.

The virtual root reviewer and its synthetic rating triangles are also local graph inputs, not shared records. Clients generate them from their own currently known users, dimensions, and local user; they do not transmit them to peers.

Changing a previously public review to private does not recall copies that other peers have already received. If the newest record is private, the issuing client must not distribute it, and must not continue distributing an older public record for the same tuple.

Consequently:

- A newer private record suppresses future sharing of the earlier public record.
- Peers that already received the earlier public record may continue using it until they receive a newer public record.
- A private null-valued record that withdraws a previously public numerical value or body does not notify peers that it was withdrawn.
- To publicly withdraw a previously published numerical value or body, the user must issue a public record with `value: null`, retaining or omitting the body according to what they wish to keep.
- To make a review public again after a newer private record, the user must issue a new, later record with public visibility.

A public null-valued record informs peers that the current review no longer includes the withdrawn numerical value and/or body. Conforming clients must prefer it over an older active record once received. There is no guarantee that every peer will receive the update, or that peers will erase historical copies.

Visibility controls distribution, not precedence. A public record does not take precedence over a newer private record merely because it is public.

### 2.5 Target Hashes

A review may include an optional `target_hash` to identify the exact content snapshot the reviewer evaluated.

The hash is a cryptographic digest of the exact content payload bytes, expressed as `algorithm:hexdigest` (e.g. `sha256:abc123...`, `blake3:def456...`). It is signed as part of the review record.

Recommended algorithm: SHA-256 for broad interoperability; [BLAKE3](https://github.com/BLAKE3-team/BLAKE3) for performance in implementations where it is available.

The hash serves two purposes:

- It identifies the particular content snapshot the reviewer encountered at the target identifier.
- It allows a client to verify that retrieved bytes match the snapshot the reviewer claims to have reviewed.

The `target_hash` is **not part of the review identity tuple**. Different hashes do not create separate logical review tuples and do not prevent reviews of the same target identifier from being aggregated together.

For example, two users may review the same mutable URL with different `target_hash` values because they encountered different versions of the page. Their reviews still concern the same target identifier and may contribute to the same aggregate.

Likewise, if one reviewer later reviews that same target again with a different hash, the newer record supersedes the older record according to the ordinary tuple and timestamp rules. The hash changes the snapshot associated with the current review, not the identity of the review.

A matching hash does not automatically merge reviews of different target identifiers. It establishes that their payload bytes are identical, not that their logical targets or publication histories are identical. Clients must not silently aggregate reviews of different identifiers merely because they contain matching hashes.

A target hash is an assertion by the reviewer about the content they encountered. It does not prove that the reviewer retrieved or inspected the content. Clients can independently verify the hash only when they can retrieve the relevant content bytes.

For a review that itself is the target, `target_hash` may identify a particular signed record representing that review. The target identifier still identifies the logical review across its successive records; the hash identifies the particular record or snapshot being evaluated. The root target has no content payload and therefore has no applicable target hash.

A `target_hash` applies only to the review's target. It does not automatically identify or verify media resources referenced from an HTML body. Such resources should use their own content-addressed identifiers or other independently verifiable references where appropriate.

### 2.6 Review Identifiers and Reviews of Reviews

A review can itself be the target of another review. This allows ratings, tags, posts, replies, and further discussion to form a directed graph of reviews.

Every logical review has a deterministic identifier derived from its logical identity tuple:

```text
review:<lowercase-hex-digest>
```

The digest is generated as:

```text
SHA-256(
    UTF8("neusnet-review-id-v1\0")
    || UTF8(JCS({
         "reviewer": <canonical reviewer identifier>,
         "target_type": <target_type>,
         "target": <canonical target identifier, when target_type is "user"; otherwise literal target>,
         "dimension": <dimension>
       }))
)
```

`JCS` is the JSON Canonicalization Scheme specified by [RFC 8785](https://www.rfc-editor.org/rfc/rfc8785). The object contains exactly the four logical identity fields shown. For identities without an accepted rotation, the canonical reviewer and target are simply the literal identifiers in the signed record. The `target_hash`, `value`, `body`, `body_format`, `timestamp`, `public`, and `signature` fields are not included.

The canonical reviewer identifier is resolved through the accepted rotation chain, and the target is canonicalized in the same way only when `target_type` is `"user"`. Content and category target identifiers are not rewritten through user-identity rotation.

The review identifier is therefore stable when a review is edited or superseded, when its reviewer rotates credentials, or when a review targets a predecessor rather than successor identity. Replies and ratings of that review remain attached to the same logical contribution.

Voluntary linked identities are not canonicalized for this purpose. A viewer's choice to aggregate separately linked identities is a local graph interpretation and does not merge their review identifiers.

For example, if Alice creates a post targeting a webpage, its identifier is derived from:

- Alice's canonical user identifier.
- Target type `"content"`.
- The webpage's identifier.
- The hash category generated for the post.

Bob can then issue a review with target type `"content"` and that derived identifier as its target. If Alice later edits her post or rotates to a successor credential, Bob's review still points to the same logical contribution.

An original opening post is similarly addressable. It uses the root target, represented by `target_type: "content"` and `target: ""`, and its hash category. Other users can reply to its derived review identifier.

The review identifier is a logical identifier, not a content hash of the latest signed record. Each superseding record is still independently signed and may have its own content-addressed transport representation.

Clients must reject a review that directly targets itself. The protocol does not define a mechanism for creating cyclic review-target relationships.

### 2.7 Body Formats and Rendering

The `body` field contains the text accompanying a review or the content of a post. Its format is identified by `body_format` as specified in §2.1.

The protocol uses media types to identify body formats rather than enumerating a fixed set of permitted formats. This allows additional formats to be introduced and supported by clients without requiring a new review-record type or protocol version.

If `body_format` is omitted, the body is plain text (`text/plain`). Explicit `text/plain` has the same meaning. Other formats must be identified explicitly. For example:

- `text/markdown; charset=utf-8; variant=CommonMark` identifies a Markdown body using CommonMark.
- `text/html; charset=utf-8` identifies an HTML body.

The `text/markdown` media type is registered by [RFC 7763](https://www.rfc-editor.org/rfc/rfc7763). It uses a `charset` parameter and supports an optional `variant` parameter. The CommonMark variant is registered under the guidance in [RFC 7764](https://www.rfc-editor.org/rfc/rfc7764) and the [IANA Markdown Variants registry](https://www.iana.org/assignments/markdown-variants/markdown-variants.xhtml).

The `body` value remains a string in the JSON review record. The format identifier describes how that string is to be interpreted; it does not turn the field into a container for arbitrary binary data. Larger media payloads should be hosted separately and referenced from the body where the format supports such references.

The body is part of the signed review record. Its exact string representation, including markup, formatting syntax, and URI references, is covered by the review signature. The protocol does not require clients to normalize, rewrite, or canonicalize the body before signing or verifying the record.

#### Plain text

Plain-text bodies are suitable for ordinary explanations, comments, descriptions, and posts. Clients may apply their own presentation conventions for line breaks, links, and other formatting, but must not interpret plain text as executable markup.

#### Markdown

Markdown provides a convenient authoring format for formatted text while remaining readable in its source form. Clients may support a registered Markdown variant such as CommonMark, identified with an explicit media type and parameters.

Markdown variants can differ in syntax and rendering behavior. A client must interpret a body according to its stated variant rather than silently substituting a different Markdown dialect. If a client does not support the stated variant, it may preserve and forward the signed record without rendering its body.

CommonMark permits raw HTML in Markdown source. A client may disable raw HTML or render it only after applying the same safety restrictions it uses for HTML bodies. Markdown-generated links, images, and other rendered elements should likewise be subject to the client's ordinary resource-loading and security policies.

#### HTML

An HTML body can combine text and media references in one post. For example, it may contain:

- Text and headings.
- Links to external resources.
- Images referenced with `<img>` or responsive-image markup using `<picture>` and `<source>`.
- Audio or video elements containing one or more `<source>` references.
- Captions and other associated media resources.

The HTML is part of the Neusnet post, while the referenced media payloads may remain hosted independently. A post can therefore present text and media together without storing large media files inside the signed review record.

An HTML body may contain multiple alternative references to the same media resource. For example, a video may offer an IPFS reference and an HTTPS reference, or multiple formats through standard `<source>` elements. This lets clients use the source best suited to their retrieval capabilities and the user's environment.

The protocol does not guarantee that every browser can resolve every URI scheme used in an HTML body. For example, `ipfs://` references require an IPFS-aware protocol handler, client resolver, or gateway; BitTorrent magnet URIs require a BitTorrent-capable resolver. A Neusnet client may provide these capabilities or leave unsupported references available as links.

HTML's media-source selection features can help clients choose among supported formats and media variants. They are not a universal guarantee that a failed network request will fall back to another mirror. Clients may provide additional URI-resolution and retry behavior where useful.

#### Safe rendering and unsupported formats

All bodies are untrusted input, regardless of whether their signatures are valid. A signature establishes the identity of the reviewer; it does not establish that the body's contents are safe to render or execute.

Clients that render HTML, Markdown containing raw HTML, or other formats capable of producing active markup must apply a safe rendering policy. At a minimum, they should:

- Remove or disable scripts and event-handler attributes.
- Disable forms and other active content that can perform actions.
- Prevent untrusted content from accessing the client application's privileged context.
- Restrict embedded frames, objects, and other active embedded content.
- Provide user control over remote resource loading, especially when loading a resource could disclose the user's IP address, browsing activity, or other information.
- Resolve non-HTTP resource schemes only through explicitly supported handlers.

A client may support a safe subset of a format rather than every feature of that format. It should preserve the original signed body separately from any sanitized or transformed representation used for display.

Sanitization must not rewrite the signed record itself. The original body and its `body_format` remain the values covered by the signature. A client applies its rendering policy after verifying the record.

A client that does not support a body's format must not silently display that body as plain text, reinterpret it as HTML or Markdown, or execute it as active content. It may preserve and forward the signed record without rendering the body.

---

## 3. Inference Rules

### 3.1 Rating-Triangle Notation

For clarity, this specification uses the notation:

`R(r, t, d; v)`

to represent a rating triangle in which:

- `r` is the reviewer.
- `t` is the target.
- `d` is the dimension.
- `v` is the rating value or derived strength.

For example:

`R(Alice, Bob, philosophy; +0.8)`

means Alice rates Bob +0.8 in the dimension `philosophy`.

Likewise:

`R(Alice, philosophy, important; +0.7)`

means Alice evaluates the category `philosophy` +0.7 in the dimension `important`.

A valid rating triangle always has one reviewer role, one target role, and one dimension role. The reviewer is always a user, the dimension is always a category, and the target may be content, a user, or a category.

Only reviews with a non-null numeric `value` create rating triangles. A null-valued review does not create a numerical relationship, whether or not it contains a body.

The role of an entity in a triangle matters. Two triangles sharing the same entity identifiers do not necessarily form a valid inference: the roles those entities occupy must also match one of the inference rules below.

The root category is represented by the empty string in the dimension position. For example:

`R(Alice, philosophy, ""; +0.8)`

means Alice rates the category `philosophy` +0.8 in the root category.

### 3.2 The Four Valid Inference Rules

Only the following four rules produce inferred rating triangles. Each rule combines two valid rating triangles that share two entities in the required roles, producing one or two additional triangles.

The strength of each inferred triangle is the product of the strengths of the two input triangles.

#### Rule 1: User Affinity Through a Shared Target and Dimension

When two different users rate the same target in the same category, their ratings imply an affinity between those users in that category.

Given:

```text
R(u1, t, d; a)
R(u2, t, d; b)
```

where `u1` and `u2` are different users, infer:

```text
R(u1, u2, d; a × b)
R(u2, u1, d; a × b)
```

The inferred relationship is bidirectional because the two ratings establish agreement or disagreement but do not establish which user should influence the other more.

- Similar ratings imply positive affinity.
- Opposing ratings imply negative affinity.
- The magnitude reflects the degree of agreement or disagreement.

For example, two users who both rate a post positively in `philosophy` exhibit positive affinity in that category. If one rates it positively and the other negatively, the implied affinity is negative.

An inferred user relationship remains associated with the category in which the shared ratings occurred. It is not an unconditional relationship that must apply equally in every category.

#### Rule 2: Category Affinity Through a Shared User and Target

When the same user rates the same target in two different categories, their ratings imply an affinity between those categories in the context of that user.

Given:

```text
R(r, t, c1; a)
R(r, t, c2; b)
```

where `c1` and `c2` are different categories, infer:

```text
R(r, c1, c2; a × b)
R(r, c2, c1; a × b)
```

The inferred relationship is bidirectional. The two ratings establish an association between the categories but do not establish a direction of implication.

- Similar ratings imply positive affinity.
- Opposing ratings imply negative affinity.
- The magnitude reflects the degree of agreement or disagreement.

For example, if a user rates a review positively in `philosophy` and positively in `important`, that is evidence of a positive relationship between those categories for that user's ratings. If the ratings have opposing signs, the inferred relationship is negative.

The inferred triangles retain the shared user as their reviewer. The inference does not remove that user and turn the result into an unqualified, user-independent relationship between dimensions.

The root category is not exempt from this rule. If a user rates the same target in an ordinary category and in the root category, those ratings can imply an affinity between the ordinary category and the root category.

#### Rule 3: Transitivity Through a User

When one user rates another user in a category, and that second user rates a target in the same category, the first user's rating can propagate through the second user.

Given:

```text
R(u1, u2, d; a)
R(u2, t, d; b)
```

infer:

```text
R(u1, t, d; a × b)
```

This inference is directed. It transfers the second user's rating to the first user, weighted by the first user's relationship to the second user.

For example, if Alice rates Bob positively in `philosophy`, and Bob rates a post positively in `philosophy`, Alice receives a positive inferred rating of that post in `philosophy`.

The reverse inference does not follow automatically.

The user relationship may be explicit or inferred through Rule 1. In either case, its category/dimension role must align with the category in which the rating is being propagated.

#### Rule 4: Transitivity Through a Category

When a user rates a target in one category and also rates that category as a target in another category, the first rating can propagate into the second category.

Given:

```text
R(r, t, c1; a)
R(r, c1, c2; b)
```

infer:

```text
R(r, t, c2; a × b)
```

This inference is directed. A relationship from `c1` to `c2` permits propagation from `c1` into `c2`; it does not automatically permit propagation in the reverse direction.

For example, if Alice rates a post positively in `philosophy` and rates `philosophy` positively in `important`, Alice receives a positive inferred rating of that post in `important`.

The reverse inference does not follow automatically.

The category relationship may be explicit or inferred through Rule 2. In either case, its user/reviewer role must align with the user whose rating is being propagated.

The root category participates in this rule like any other category. For example, a positive rating of `philosophy` in the root category can carry positive ratings in `philosophy` into the root category. This is how a general preference for a category can influence the global visibility of targets associated with it.

#### No Other Pairwise Inferences

The four rules in §3.2 are exhaustive. Two rating triangles do not imply an additional rating merely because they share two entities or because the remaining vertices could be arranged into a structurally valid rating triangle.

In particular, **there is no target-to-target inference**.

If the same user rates two different targets in the same category, the ratings establish that the user associates both targets with that category. They do not establish a relationship between the targets themselves.

For example:

```text
R(Alice, Review1, important; +1)
R(Alice, Review2, important; +1)
```

does not imply either:

```text
R(Alice, Review1, Review2; ...)
```

or:

```text
R(Alice, Review2, Review1; ...)
```

Neither would be a meaningful inference from the original ratings. The fact that a resulting triangle might be structurally interpretable as a rating is not sufficient to make it semantically justified.

Role alignment is essential. For example:

```text
R(Alice, Bob, philosophy; +1)
R(Bob, philosophy, important; +1)
```

does not imply that Alice rates Bob in `important`, nor that Alice rates `philosophy` in `important`.

Although the two triangles share Bob and `philosophy`, those entities exchange their roles between the triangles. This is neither transitivity through a user nor transitivity through a category as defined by Rules 3 and 4.

More generally:

- Sharing a target and dimension permits the user-affinity inference in Rule 1.
- Sharing a category as both dimension and target in the roles required by Rule 4 permits transitivity through that category.
- Sharing a reviewer and target permits the category-affinity inference in Rule 2.
- Sharing a user as both reviewer and target in the roles required by Rule 3 permits transitivity through that user.
- Other combinations do not imply a rating.

These restrictions prevent unsupported substitutions of one role for another. The user who issued a review, the target being reviewed, and the category in which it is rated are not interchangeable.

### 3.3 Strength of Inferences

For every inference in §3.2, the inferred strength is the product of the strengths of the two input triangles.

For input strengths `a` and `b`:

`inferred_strength = a × b`

This applies equally to positive, negative, and zero strengths.

Examples:

| First rating | Second rating | Inferred strength |
|---:|---:|---:|
| `+1.0` | `+1.0` | `+1.0` |
| `+0.8` | `+0.5` | `+0.4` |
| `+0.8` | `-0.5` | `-0.4` |
| `-0.8` | `-0.5` | `+0.4` |
| `+0.7` | `0` | `0` |

A negative relationship reverses the sign of the subsequent contribution. Two negative relationships produce a positive contribution.

A zero-strength inferred triangle remains structurally valid and can participate in further inferences. Any derivation depending on it has strength zero. Such a derivation still counts as a contribution during aggregation, as specified in Section 5.

### 3.4 No Automatic Self-Rating

A review is an explicit contribution made by its reviewer. The protocol does not automatically create a rating triangle between a reviewer and a post they issue, nor does it automatically assign a category or numerical value to a post.

A user may explicitly rate their own post or any other review, and clients may facilitate the issuance of such ratings immediately upon submission of the post. But that is an ordinary review record and participates in inference and aggregation exactly like any other rating.

A post with a null value does not create an automatic graph relationship merely because it has a reviewer, target, and body. Its content can be rated by other users through separate reviews.

### 3.5 Virtual Root Reviewer

Each client constructs a **virtual root reviewer**, represented here by `Ω`, to provide a shared, unpersonalized starting point for its local trust graph.

`Ω` is a virtual user node used only during local graph computation. It is not a real Neusnet user identity, has no signing key or identity document, and cannot issue signed review records. It is not registered, published, or discoverable as a network participant. The symbol `Ω` is notation for this synthetic graph node, not a user identifier.

The virtual root reviewer is distinct from the root target and root category. It supplies a baseline for the reviewer relationships through which ratings and category associations propagate.

#### Synthetic baseline triangles

For every known real user `u` and every known category dimension `d`, the client supplies the following synthetic rating triangle:

```text
R(Ω, u, d; +1)
```

The set of known real users includes the local user's own logical identity. Accepted credential rotations are resolved so that predecessor and successor credentials belonging to one logical user do not create separate baseline users. The set includes other user identities the client currently knows through accepted identity information or valid review records.

For the local user's own logical identity `l`, the client also supplies one synthetic triangle in every known dimension:

```text
R(l, Ω, d; +1)
```

This second set of triangles is specific to the local user. A client does not generate corresponding synthetic reviews of `Ω` by every other known user. Another user's client independently generates that other user's own local connection to `Ω`.

A **known dimension** is any valid category identifier currently known to the client and usable in the dimension role. This includes the root category, ordinary categories, and hash categories. The root category is included even when the client has not yet discovered any ordinary categories.

These synthetic triangles are generated from the client's current local knowledge. They are not persisted as review records, included in review identifiers, subjected to review-record supersedence, or represented in the JSON wire format. They have no signature, timestamp, or public/private flag.

A client may materialize these triangles in its local graph or generate them lazily when needed. The resulting graph must be equivalent either way.

#### Participation in inference

Synthetic baseline triangles are valid input premises for all four inference rules in §3.2. They participate without special restrictions or exceptions:

- They can produce user affinities through Rule 1.
- They can produce category affinities through Rule 2.
- They can carry ratings through users by Rule 3.
- They can carry ratings through categories by Rule 4.

Every inference involving a synthetic triangle follows the same strength multiplication, derivation, distance, and aggregation rules as an inference involving ordinary review records. A synthetic triangle used as a leaf premise has strength `+1` and distance `0`. It is not itself an inferred triangle, and it does not count as a signed review record.

For example, a local user `Alice` initially has:

```text
R(Alice, Ω, cats; +1)
R(Ω, Bob, cats; +1)
```

Rule 3 derives:

```text
R(Alice, Bob, cats; +1)
```

Bob's actual reviews in `cats` can then propagate to Alice through that relationship. The same arrangement in the root category gives Alice access to Bob's general evaluations, while the arrangement in an ordinary category gives her access to Bob's category-specific tags and ratings.

The root reviewer itself is also affected by ordinary inference. For example, suppose Alice reviews Bob positively in `cats`:

```text
R(Alice, Bob, cats; +0.8)
R(Ω, Bob, cats; +1)
```

Rule 1 derives:

```text
R(Alice, Ω, cats; +0.8)
R(Ω, Alice, cats; +0.8)
```

The root reviewer's aggregate relationship with Alice can therefore incorporate Alice's expressed opinions of other users, in addition to the synthetic positive baseline that the root reviewer has for Alice. Positive and negative opinions about users can reinforce, attenuate, or reverse the baseline through the ordinary graph.

Likewise, because the root reviewer has a synthetic positive rating of each known user in every known dimension, Rule 2 produces positive baseline derivations between pairs of dimensions. For a pair of distinct dimensions `d1` and `d2`, each known user supplies a separate derivation:

```text
R(Ω, u, d1; +1)
R(Ω, u, d2; +1)
```

which implies:

```text
R(Ω, d1, d2; +1)
R(Ω, d2, d1; +1)
```

The local user's synthetic ratings of `Ω` likewise produce category-affinity derivations for that local user. Real reviews can establish additional category relationships, including negative relationships, and can influence the root reviewer's or local user's aggregates through the same inference rules.

These baseline derivations remain distinct. They are not collapsed into a single category relationship or discounted by a separate root-reviewer rule. Their effects are determined by the ordinary derivation and aggregation model, including the number of distinct derivations and the configured α and δ parameters.

Consequently, the baseline is a positive prior over the users and dimensions known to a particular client, not an assertion of objective or complete knowledge. Its influence can grow as the client discovers more users and categories, and actual reviews can make the resulting relationships more or less positive. Different clients may have different baseline graphs while they know different portions of the network.

When the client discovers another valid user or category, the corresponding synthetic baseline triangles become available and may introduce additional derivations. Clients must account for these changes when invalidating cached graph and aggregate results, as described in §5.7.

---

## 4. Derived Triangles and Derivations

### 4.1 Derived Rating Triangles

Applying one of the four rules in §3.2 to two valid rating triangles produces one or more **derived rating triangles**.

A derived triangle has the same three roles as an ordinary rating:

- A user/reviewer.
- A target.
- A category/dimension.

Its strength is the product of the strengths of the two input triangles.

A derived triangle is a graph structure, not a new review record. It is not signed by the user occupying its reviewer role, does not update that user's logical review tuple, and must never be represented to peers as though that user had explicitly issued it.

Every derived triangle retains the provenance of the input triangles from which it was inferred. If an input triangle is itself derived, its derivation is carried forward recursively.

Derived triangles may be used as inputs to further applications of the four inference rules. This allows relationships to propagate through multiple users and categories without introducing any additional inference rules.

### 4.2 Separate Derivations and Separate Evidence

Different valid derivations remain distinct even when they produce triangles with the same reviewer, target, and dimension.

An explicit review is never merged with inferred relationships into a single edge or averaged together with them to produce one effective direct relationship.

For example, Alice might:

- Explicitly rate Bob `+1` in `important`.
- Have a history of agreement and disagreement with Bob, implying an affinity through shared ratings in `important`.

These are separate sources of evidence. The explicit rating remains a direct rating triangle. The agreement history remains one or more derived triangles.

The inferred affinity does not reduce or dilute Alice's explicit rating of Bob. Both may contribute to Alice's evaluation of something Bob rates, through their respective derivations.

Likewise, multiple inferred relationships are not averaged into one edge before aggregation. Each distinct derivation retains its own strength and distance.

### 4.3 Derivation Graphs and Provenance

A **derivation** is a finite directed acyclic graph (DAG) showing how a rating triangle is obtained from input premises.

- Each **leaf** is either an original current review record with a non-null numeric value or a synthetic virtual-root-reviewer triangle defined in §3.5.
- Each **inference node** represents one application of one of the four rules in §3.2.
- Each inference node has two input triangles, which may themselves be original records, synthetic premises, or derived triangles.
- The root of the derivation is the resulting rating triangle.

A synthetic virtual-root-reviewer triangle is treated as a numerical input premise with its specified strength, but it is not a review record and has no signed-record provenance.

A derivation must be acyclic: no inference may depend, directly or indirectly, on the result it is being used to derive.

The same original review record or synthetic premise may support multiple branches of a derivation. Shared evidence is not deduplicated merely because it appears in more than one branch. If a premise's strength contributes to two separate input branches that are subsequently combined, its strength is multiplied into the resulting strength through both branches.

For example, if one original review is used in two distinct inference branches, and those branches are later combined, the shared review's strength may occur twice in the product. This is intentional: the review has played two distinct inferential roles.

A derivation is distinct when its underlying evidence and sequence of inference applications produce a distinct valid derivation graph. Swapping the operands of a symmetric inference rule does not create an additional derivation.

A single original review record or synthetic premise may participate in many different derivations, and may support multiple branches within one derivation. It is not globally consumed or reserved by the first derivation that uses it.

### 4.4 All Distinct Valid Derivations Contribute

All distinct valid derivations contribute, regardless of their length or the existence of shorter derivations producing the same rating triangle.

A longer derivation is not discarded merely because a shorter derivation also produces the same reviewer, target, and dimension.

This preserves the distinction between direct ratings and inferred evidence. An explicit rating can provide one derivation while numerous independent or overlapping inferred derivations provide additional evidence at greater distances.

For example:

- Alice's direct rating of Bob provides a derivation of a rating of Bob by Alice.
- Two ratings of the same target and dimension by Alice and Bob provide a separate derivation of an inferred relationship between them.
- A further rating by Bob can extend either derivation to a rating of another target by Alice.

The derivations remain separate contributions. Their distances determine how they are combined during aggregation in Section 5.

There is no shortest-path-only rule, and no single effective relationship is calculated for each ordered pair before aggregation.

### 4.5 Derivation Strength and Distance

The strength of a derivation is calculated recursively.

- An original review record with a numeric value has that recorded value as its strength.
- A synthetic virtual-root-reviewer premise has strength `+1`.
- An inference node has a strength equal to the product of the strengths of its two input triangles.

Thus, the strength of a complete derivation is the recursively calculated product implied by all of its inference nodes.

The **distance** of a derivation is the maximum number of inference steps along any branch from its resulting triangle back to an original review record or synthetic premise.

- An original review record has distance `0`.
- A synthetic virtual-root-reviewer premise has distance `0`.
- An inference node whose two inputs have distances `d1` and `d2` has distance `1 + max(d1, d2)`.

Distance therefore measures the length of the longest inferential chain supporting the result, not the number of distinct original reviews or synthetic premises in the derivation.

If a shared original review or synthetic premise supports multiple branches, it may occur at different depths along those branches. The derivation's distance is still determined by its longest branch.

Strength and distance are independent properties: strength is calculated by multiplication, while distance is calculated by maximum branch depth.

### 4.6 Zero-Strength and Null-Valued Reviews

A zero-strength numeric review is still a valid rating triangle. It may participate in inference and may form part of a structurally valid derivation.

A derivation whose strength is zero remains a valid derivation and contributes one unit to the count of derivations at its distance layer. Its signed contribution is zero, but it still affects the normalization of that layer during aggregation.

A null-valued review is different. It supplies no numerical rating. It does not form a triangle, cannot be used as an input to inference, and cannot support a derivation.

A rating or tag with a null value likewise does not form a triangle, even if it retains a body.

### 4.7 No Transmission of Derived Graph Data

Peers exchange signed review records, not derived triangles, inferred relationships, derivations, or aggregates.

Each client derives its own graph from the original records it has received and the synthetic virtual-root-reviewer premises it generates locally. This avoids treating another client's inferences as authoritative and allows each client to account for its own private reviews and configured preferences.

A derived result that depends on any private review remains private to the client that calculated it. Synthetic virtual-root-reviewer premises are likewise local and must not be transmitted as graph data or represented as signed records.

---

## 5. Aggregate Ratings

### 5.1 Overview

An aggregate rating estimates how an evaluator regards a target in a particular dimension, using all distinct valid derivations of that rating from the evaluator's currently known graph.

The calculation is dimension-specific. A rating of a target in another dimension is not direct evidence for the dimension currently being evaluated, although it may contribute to a valid derivation that carries a rating into the dimension being evaluated.

No computed aggregate is transmitted as a protocol rating. Each client derives aggregates locally from the review records, synthetic virtual-root-reviewer premises, and graph it currently knows.

**Intermediate derived triangles are not aggregated before further inference.** Every valid derivation is propagated through subsequent inference steps with its own strength and distance. α and δ are applied only when calculating the aggregate for the final reviewer, target, and dimension being evaluated.

This is important because aggregating an intermediate triangle could discard information about the separate strengths and distances of its supporting derivations. In particular, opposing derivations that aggregate to zero must remain distinct evidence when propagated further; they must not be collapsed into a zero-strength relationship that erases their evidential contribution.

### 5.2 Contributions

For an evaluator `A`, target `T`, and dimension `D`, an aggregate is built from all distinct valid derivations that produce a rating triangle:

`R(A, T, D; v)`

Each such derivation is one **contribution** to the aggregate.

For each contribution `p`:

- `v_p` is the strength of the resulting rating triangle, calculated recursively by multiplying strengths at each inference step.
- `d_p` is the derivation's distance, defined as the maximum number of inference steps along any branch from the resulting triangle to an original review record or synthetic virtual-root-reviewer premise.

A direct rating by the evaluator is a derivation with one original-record leaf and no inference nodes. It therefore has distance `0` and contributes its recorded value.

A synthetic virtual-root-reviewer premise is likewise a distance-zero contribution when its own reviewer, target, and dimension are the ones being aggregated. It can also support further inferred contributions at greater distances.

A derivation with one inference step has distance `1` if both inputs are original records or synthetic premises. A derivation with deeper branches has a distance equal to its longest branch.

Every distinct valid derivation contributes separately, even when multiple derivations produce the same rating triangle or share some of their original evidence or synthetic premises.

The same original review record or synthetic premise may therefore affect an aggregate through multiple derivations. Its strength is included in each derivation's recursively calculated value, and each derivation counts once in its distance layer.

### 5.3 Distance Layers and Aggregation Parameters

Two configurable parameters control aggregation:

- **α (alpha)** controls how the number of contributions within each distance layer affects that layer's contribution.
- **δ (delta)** controls how much influence more distant layers receive relative to nearer layers.

Both parameters are in [0, 1].

Increasing α corresponds to giving greater weight to averaging within a layer, rather than allowing large numbers of contributions to accumulate.

Decreasing δ corresponds to giving lesser weight to more distant derivations, rather than treating evidence at every distance with the same weight as the evaluator's own.

The default client interface should present a single inverse-binding control (increasing α decreases δ, and vice versa); advanced clients may expose α and δ separately.

For each distance layer `d`, calculate:

`S_d = Σ v_p` for all derivations `p` at distance `d`

`N_d = number of distinct derivations at distance d`

Here, `S_d` is the signed sum of derivation strengths, and `N_d` is the derivation count. Every distinct derivation counts exactly once, regardless of its strength.

Define the set of represented distance layers:

`L = {d | N_d > 0}`

If `L` is empty, there are no valid derivations and the aggregate is null.

For each layer in `L`, calculate:

`C_d = S_d / N_d^α`

Then calculate the shared normalizer:

`M = max(N_d^(1 - α))` over all layers `d` in `L`

Normalize each layer:

`A_d = C_d / M`

Define the distance weight:

`w(d, δ) = 1` when `d = 0`

`w(d, δ) = δ^d` when `d > 0`

(For all nonzero `δ`, `δ^d` would be `1` when `d = 0` anyway, but because `δ` can be set to `0` and `0^0` is ambiguous, we specially define `w(d, δ) = 1` in *all* cases where `d = 0`, including when `δ` is set to `0`.)

Finally, calculate the aggregate:

`R = [Σ (w(d, δ) × A_d)] / [Σ w(d, δ)]`

where both sums include only layers in `L`.

The shared normalizer is intentional: a large layer can affect the relative influence of all other layers. It is not a separate normalization performed independently for each distance layer.

The shared normalizer is calculated over every represented layer, including layers whose distance weight is zero. A layer with zero distance weight therefore contributes nothing directly to the final weighted sum, but can still affect the shared normalization when `α < 1`.

Only calculate powers for layers where `N_d > 0`; implementations must not rely on `0^0`.

If the denominator of the final expression is zero, the aggregate is null. This can occur when `δ = 0` and no distance-zero derivation exists, even if more distant derivations are available.

### 5.4 Parameter Behavior

The endpoints of α have useful interpretations:

- **α = 0:** contributions within each represented layer are summed before the shared normalization. Larger layers can exert greater influence because they contain more derivations.
- **α = 1:** each represented layer is effectively averaged by its derivation count before the shared normalization. The shared normalizer is 1, and each represented distance layer receives equal weight before δ is applied.
- **0 < α < 1:** intermediate behavior between summation and averaging.

The endpoints of δ determine distance weighting:

- **δ = 0:** only distance-zero evidence contributes directly. If no distance-zero derivation exists, the aggregate is null even if indirect derivations exist.
- **δ = 1:** every represented distance layer receives equal weight.
- **0 < δ < 1:** more distant layers receive progressively less weight.

The distance-zero layer has weight 1. The next layer has weight δ, the following layer δ², and so on.

The protocol permits α = 0 and δ = 0, including their combination. Implementations must handle these values without undefined arithmetic.

When `δ = 0`, represented layers at positive distances still participate in the shared normalizer. For `α < 1`, they may therefore diminish the final aggregate through normalization even though their direct distance weight is zero. When `α = 1`, the shared normalizer is 1, so those zero-weight layers have no effect on the result.

### 5.5 Null and Zero Aggregates

An aggregate is **null** when no usable contribution exists under the selected aggregation settings. This includes cases where:

- No relevant current numerical reviews are known.
- No valid derivation connects the evaluator to a relevant rating.
- All relevant numerical reviews have been withdrawn.
- Only derivations at distances with zero final distance weight exist, leaving the final denominator zero.

A numerical aggregate of zero is different: it means one or more valid derivations exist and their signed contributions balance to neutrality, or that the available derivations have zero strength.

In particular, a zero-strength derivation is not discarded. It counts toward `N_d`, and if it is the only derivation in a represented layer, that layer's signed sum is zero but its derivation count is one. The resulting aggregate is numerical zero, not null, provided the final distance-weight denominator is nonzero.

Likewise, two or more nonzero derivations may cancel in the signed sum while still counting separately in the denominator. For example, contributions of `+1` and `-1` in the same layer produce:

`S_d = 1 - 1 = 0`

`N_d = 2`

This is a numerical zero representing balanced evidence, not an absence of evidence.

Null must not be silently converted to a numerical zero in the underlying aggregation result. Clients may substitute zero when performing threshold comparisons, as specified in §5.8.

### 5.6 Worked Example

The following example is illustrative and non-normative.

Suppose Alice is evaluating `ReviewY` in `important`.

**Direct rating**

Alice has rated `ReviewY` +0.2 in `important`:

```text
R(Alice, ReviewY, important; +0.2)
```

This is a direct derivation:

- Strength: `+0.2`
- Distance: `0`
- Signed contribution: `+0.2`
- Derivation count: `1`

**Explicit trust in Bob**

Alice has also rated Bob +1 in `important`, and Bob has rated `ReviewY` +0.5 in `important`:

```text
R(Alice, Bob, important; +1.0)
R(Bob, ReviewY, important; +0.5)
```

This derives a rating of `ReviewY` by Alice:

- Derivation strength: `+1.0 × +0.5 = +0.5`
- Distance: `1`
- Signed contribution: `+0.5`
- Derivation count: `1`

**Inferred affinity for Bob**

Alice and Bob have both rated another review, `ReviewX`, in `important`:

```text
R(Alice, ReviewX, important; +1.0)
R(Bob, ReviewX, important; +0.8)
```

By Rule 1, these imply a bidirectional affinity of `+0.8` between Alice and Bob in `important`.

That inferred relationship can be used in a further derivation through Bob's rating of `ReviewY`:

```text
R(Bob, ReviewY, important; +0.5)
```

The resulting derivation has:

- Strength: `+1.0 × +0.8 × +0.5 = +0.4`
- Distance: `2`
- Signed contribution: `+0.4`
- Derivation count: `1`

This contribution remains separate from the explicit trust derivation at distance 1. The inferred affinity does not dilute Alice's explicit +1 rating of Bob.

If Alice and Bob had rated many shared reviews, each distinct valid derivation through a shared target and dimension could contribute separately at its own distance. α and δ determine how those contributions combine with one another and with nearer evidence.

**Category propagation**

Suppose Alice has also rated `ReviewY` +0.9 in `philosophy`, and rated `philosophy` +0.8 in `important`:

```text
R(Alice, ReviewY, philosophy; +0.9)
R(Alice, philosophy, important; +0.8)
```

By Rule 4, these imply a rating of `ReviewY` in `important` with:

- Derivation strength: `+0.9 × +0.8 = +0.72`
- Distance: `1`
- Signed contribution: `+0.72`
- Derivation count: `1`

This is another distinct derivation, even though it has the same evaluator, target, and dimension as the direct rating and the other derivations.

**Shared evidence in separate branches**

Suppose an original review record participates in two different inference branches, and those branches are later combined to derive a rating of `ReviewY`.

The shared record's strength is included in the strength calculation of each branch. When the branches are combined, the two branch strengths are multiplied. The shared record's strength therefore affects the resulting derivation through both branches.

This is intentional. The derivation is not reduced by deduplicating shared provenance, because the original review played two distinct inferential roles.

**Explicit neutrality**

Suppose Alice rates Bob +1 in `important`, and Bob rates another review, `ReviewZ`, exactly zero in `important`:

```text
R(Alice, Bob, important; +1.0)
R(Bob, ReviewZ, important; 0)
```

The resulting derivation has:

- Strength: `+1 × 0 = 0`
- Distance: `1`
- Signed contribution: `0`
- Derivation count: `1`

The zero-strength derivation therefore counts as evidence and moderates the aggregate toward neutrality.

A null-valued current review of `ReviewZ` would not contribute at all. It would mean Bob currently expresses no numerical rating of `ReviewZ`, rather than explicitly expressing neutrality.

### 5.7 Open-World and Provisional Results

The graph is open-ended. There is no global completeness test, and clients cannot establish that they have discovered every relevant record or derivation.

An aggregate is therefore provisional with respect to the records, synthetic root-reviewer premises, and graph currently known to the client.

Discovering a new review may:

- Introduce a new original rating contribution.
- Introduce a new direct or inferred derivation.
- Extend an existing derivation through another user or category.
- Change the strength of a derived triangle.
- Introduce additional derivations at new distances.
- Change the derivation count or signed sum in one or more distance layers.
- Change the set of synthetic root-reviewer premises by introducing a newly known user or category.
- Change aggregates for other targets, dimensions, or reviewers through further valid derivations.

These changes may cascade through multiple derivations, dimensions, targets, and reviewers. Discovering a user or category can therefore change aggregates even when no new review directly concerns the particular target being evaluated: it may add synthetic baseline premises and new derivations elsewhere in the graph.

Clients are responsible for invalidating cached results and recomputing derived values when relevant records, identity information, known dimensions, known users, or relationships change. The protocol does not prescribe a particular caching or recomputation implementation.

The number of valid derivations can grow rapidly as the graph expands. Clients may use resource limits and incremental computation, but a result that omits derivations because of such limits is partial with respect to the currently known graph and should be treated accordingly.

Different clients may temporarily calculate different aggregates because they know different portions of the graph or have explored different portions of its derivations. Given the same relevant records, identity resolution, known-user and known-dimension sets, synthetic root-reviewer premises, the same set of valid derivations, and the same settings, conforming clients should calculate the same result, allowing for ordinary floating-point tolerances.

The mathematical result should not depend on record-discovery order. Implementations should make derivation enumeration, derivation identity, and aggregation order-independent apart from negligible floating-point differences.

### 5.8 Global Visibility and Threshold

The root category is the universal dimension for global visibility and relevance.

A client's global view is determined by the aggregate rating of each candidate target in the root category:

`R(evaluator, target, ""; aggregate)`

The normative default comparison is an inclusive minimum threshold:

`aggregate >= threshold`

The threshold is in [-1, +1].

For threshold comparisons only, a null aggregate is treated as zero. This does not change the underlying aggregate from null to zero.

For example, with an inclusive minimum threshold:

| Threshold | Null aggregate |
|---|---|
| `-1` | Passes |
| `-0.5` | Passes |
| `0` | Passes |
| `+0.25` | Fails |
| `+1` | Fails |

An inclusive maximum threshold uses the same null-as-zero substitution:

`aggregate <= threshold`

Thus a null aggregate fails a maximum threshold of `-0.25`, but passes a maximum threshold of `+0.25`.

Clients may additionally support exclusive comparisons and intervals. Under those comparisons, null is still substituted with zero:

- `> 0` excludes both explicit zero and null.
- `< 0` excludes both explicit zero and null.
- `>= 0` includes both explicit zero and null.
- `<= 0` includes both explicit zero and null.

The global threshold applies to the root-category aggregate. There are no separate protocol-level global filters for individual categories, and no independent set of selected filter categories.

A category's rating in the root category expresses its general relevance or desirability. Because categories are targets and category relationships propagate through Rule 4, a positive root rating of a category can cause ratings of targets in that category to contribute positively to their root-category aggregates. A negative root rating can cause them to contribute negatively.

For example, a positive rating of `philosophy` in the root category can carry positive ratings in `philosophy` into the root category. A negative rating of `philosophy` in the root category can carry positive ratings in `philosophy` into negative contributions in the root category.

The root category also permits general ratings of users and content:

- A positive root rating of a user expresses general trust or favor toward that user, and can influence the propagation of that user's ratings through Rule 3.
- A negative root rating of a user expresses general distrust or disfavor and can reduce or reverse the influence of that user's ratings.
- A positive root rating of content directly contributes positive evidence toward its global visibility.
- A negative root rating of content directly contributes negative evidence toward its global visibility.

These are all ordinary ratings and inferences. No separate global trust, vote, or category-filter mechanism is required.

Because category preferences are expressed as ordinary ratings in the root category, they can be shared and discovered through the same network and trust graph as other reviews. They are not limited to a user's private client configuration.

A client may provide interfaces for users to discover, rate, and adjust categories in the root category, but those are client presentation choices. The protocol requires only the ordinary review records and aggregation rules.

---

## 6. Category Normalization

### 6.1 Category Identifiers

Ordinary categories are identified by normalized strings. The normalized identifier is globally shared: two users referring to the same normalized name refer to the same category, even if they intended different meanings or use the word differently.

Categories have no owners, creators with privileged control, authoritative definitions, or registration process. An ordinary category is simply the string used to refer to it. It becomes known to a client when a valid review record references it as a target or dimension.

There is no protocol-level alias, translation, or competing-definition mechanism. Users who disagree about whether a category applies to something may express that disagreement through their own reviews.

The empty string `""` is the unique root category identifier. It is the sole exception to the ordinary category normalization rules requiring a nonempty canonical identifier. It does not require a separate creation or registration process; it is simply the unique empty string, with the special root-category semantics defined in this specification.

The reserved hash-category namespace is not an ordinary category namespace. Hash categories are generated according to Section 2.2.

Hash categories are not ordinary user-facing topic categories. Clients should not present them as user-created topical categories or offer them as ordinary category choices.

### 6.2 Canonical Form

An ordinary canonical category identifier:

- Is unchanged by Unicode's NFKC_Casefold transformation, described below.
- Uses hyphens to separate words.
- Contains only Unicode letters, numbers, combining marks, and hyphens.
- Has no leading or trailing hyphen.
- Has no consecutive hyphens.
- Is not empty.

NFKC_Casefold is the transformation Unicode defines for comparing identifiers without regard to case or compatibility variants. It applies NFKC normalization and full, locale-independent case folding, and it removes default-ignorable code points, such as the soft hyphen, the zero-width joiner, and variation selectors, which are invisible or do not change how text looks (see UAX #31, Sections 2.3 and 5). The canonical form of a string X is toNFKC_Casefold(NFD(X)), as in the definition of identifier caseless matching in the Unicode Standard, Section 3.13, "Default Case Algorithms": each character of the NFD form of X is replaced by its NFKC_Casefold mapping (the `NFKC_CF` property in `DerivedNormalizationProps.txt` of the Unicode Character Database), and the result is normalized to NFC. An identifier is canonical only if it equals its canonical form. Clients use the same transformation to normalize user input; they must not substitute another combination of normalization and case folding.

Whitespace runs in user input are normalized to a single hyphen. Consecutive hyphens are collapsed, and leading or trailing hyphens are removed. If nonempty user input becomes empty after normalization (for example, because it consists only of whitespace, hyphens, or punctuation that the client removes), it must be rejected rather than interpreted as the root category. The root category is selected only when the user intentionally supplies or selects the empty identifier.

Punctuation, symbols, and emoji are not permitted in ordinary canonical category identifiers. Clients may offer user-facing normalization of punctuation where the intended word boundaries are clear, but must not silently assign arbitrary semantic meaning to punctuation.

Punctuation at the start or end of the input, as in `C#`, `.NET`, or `Yahoo!`, does not separate words; it is part of the name. Clients must not silently drop it or turn it into a hyphen, which would make `C#` the unrelated category `c`. They should reject such input and suggest removing the punctuation or spelling the name out in words, such as `c-sharp` for `C#`, `c-plus-plus` for `C++` (where `+` is a symbol, which is never permitted), or `dot-net` for `.NET`. Quotation marks and apostrophes are the exception: clients may remove them wherever they appear, as in the `bobs-burgers` example below.

Examples of intended normalization include:

| Input | Canonical form |
|---|---|
| `Funny` | `funny` |
| `Science Fiction` | `science-fiction` |
| `well-being` | `well-being` |
| `bob’s burgers` | `bobs-burgers` |
| `will.i.am` | `will-i-am` |
| `bits&bobs` | `bits-bobs` |
| `Straße` | `strasse` |
| `ﬁsh` | `fish` |

Examples of input that clients should reject, and names they might suggest instead:

| Input | Problem | Suggestion |
|---|---|---|
| `C#` | punctuation at the end | `c-sharp` |
| `C++` | symbols | `c-plus-plus` |
| `.NET` | punctuation at the start | `dot-net` |

The empty string is valid only as the root category identifier. An ordinary category identifier that cannot be normalized to a valid canonical form must be rejected.

The hash-category namespace is exactly the reserved `#` prefix followed by the hash function used (e.g. `sha256`), a colon (`:`), and a lowercase 64-character hexadecimal digest. It is never a valid ordinary category identifier.

### 6.3 Unicode Version Compatibility

Category normalization depends on Unicode data: NFKC_Casefold uses the normalization, case-folding, and default-ignorable data of a particular Unicode version. The protocol does not include a Unicode-version field in individual review records.

Clients must validate ordinary category identifiers using a Unicode version they support. A client may accept an identifier if it can establish that the identifier is canonical under a supported version.

If a client cannot validate an identifier under any Unicode version it supports, it must reject the record rather than store or forward an unvalidated category identifier.

Clients must not silently rewrite a received record's dimension category identifier during validation.

Consequently, older clients may reject identifiers that use characters or normalization behavior introduced in newer Unicode versions, while newer clients may be able to validate, retain, and share those records. This compatibility limitation does not require every client to adopt a single Unicode version in advance.

The empty string root identifier is not affected by Unicode normalization or case folding. Hash categories are validated according to their reserved format, not the ordinary category normalization procedure.

### 6.4 Canonical Record Values

Review records using ordinary categories as dimensions must contain canonical category identifiers. Clients should normalize user input before creating records.

Receivers must validate canonical identifiers and reject noncanonical values rather than silently normalizing them. This ensures that all clients interpret an accepted record as referring to the same dimension category.

The empty string is valid as the root dimension and must be preserved exactly.

A hash category is valid only if it conforms to the reserved format in Section 2.2.

### 6.5 No Encoded Hierarchy

Category identifiers do not encode hierarchy. Dots, prefixes, punctuation, and other string patterns have no structural meaning in the protocol.

A category relationship must be expressed through an ordinary review of one category as a target in another category, or inferred through the rules in Section 3.

Clients may present related categories in nested or hierarchical interfaces, but those structures are derived from graph relationships and remain client-side presentation choices.

There is no protocol-defined containment relation, taxonomy depth, parent category, or exclusive parent-child structure. A category may be related to multiple other categories, and those relationships may be bidirectionally positive or negative (such as `A iff B` or `A xor B`), or directed (such as `if A then B` without implying `if B then A`).

The root category does not introduce a separate hierarchy. It is simply the special global category in which general preferences and evaluations are expressed.

---

## 7. Wire Format

Review records are encoded as **JSON**. JSON is human-readable, widely supported, and easy to debug. The main costs — repeated field names and base64 encoding of binary signatures — are negligible for typical record sizes.

If compactness becomes important in a later version, **[CBOR](https://cbor.io)** is the recommended migration path. It uses a compatible data model and supports native binary values.

The review protocol defines the individual signed review record as its wire-format unit. It does not require a `review_collection` envelope or distinguish an owner's own reviews from cached reviews.

Transport implementations may batch multiple review records into a message or response for efficiency. Such batching is a transport-level choice and does not change the identity, provenance, visibility, or validation requirements of the individual records.

Every record retains its original `reviewer` and signature so that recipients can verify its authenticity. A recipient determines the current record for each logical review tuple according to §2.3, resolving accepted identity rotations before comparing records signed by different credentials. The review identifier derived from that tuple (Section 2.6) is used when a review itself is referenced as a target.

No batch or transport representation may contain a record with `public: false`. Private reviews and derived information that depends on them must never be transmitted.

The virtual root reviewer and its synthetic triangles have no wire representation. They are generated independently by each client from its local graph knowledge and must not be serialized or distributed as if they were signed review records.

---

## 8. Open Questions

**8.1 Rich-format rendering profiles.** The protocol allows open-ended body formats but does not prescribe a complete rendering profile for HTML, Markdown, or other rich formats. Clients will need safe defaults for supported syntax, embedded resources, styles, link behavior, and remote resource loading. Clients should not assume that a signed body is safe to render without format-appropriate restrictions.

**8.2 Category input normalization.** The canonical category format is specified in Section 6. Clients may provide convenient user-facing transformations of punctuation where the intended word boundaries are clear. Further implementation experience may help refine recommended input behavior without changing the canonical wire format.

**8.3 Default aggregation parameters.** The α and δ controls are configurable. Recommended defaults and user-interface presentation can be refined through client experimentation and community feedback.