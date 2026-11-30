# neusnet Specification Layer 2: Content Metadata

*Working draft — design phase*

This document specifies the neusnet content metadata format. It is a companion to [README.md](../README.md) (overview and motivation), [ratings.md](ratings.md) (Layer 1: Rating Protocol), [identity.md](identity.md) (Layer 3: Identity), [hosting.md](hosting.md) (Layer 4: Content Hosting and Distribution), and [client-recommendations.md](client-recommendations.md) (client implementation recommendations).

The examples in this document use [IPFS](https://ipfs.tech)/IPNS terminology (CIDs, IPNS names) as the reference implementation. All concepts generalize to other hosting substrates; see Section 2 for the abstract model, and identity.md §2.1 for identity substrates other than native neusnet keypairs.

---

## 1. Purpose and Role

Neusnet ratings can target **any identifiable content**, whether or not that content has a neusnet metadata file. A client can issue a rating directly against an identifier such as a URL, a platform-native content identifier, a content hash, or another reference supported by the client. The content does not need to be published through neusnet, introduced by another user, or described by a metadata file before it can be rated.

This document specifies an optional **content metadata file**: a signed JSON document that describes a content item, identifies its authors and signers, records its place in a conversation, and provides references through which its content can be retrieved. Metadata can provide useful structure and provenance, but it is not a prerequisite for participation in the rating graph.

A metadata file is lightweight enough that clients can retrieve and index many of them cheaply, deferring retrieval of actual content payloads until the user chooses to read them.

The metadata file describes the content item; the content payload itself may live elsewhere. Text, images, audio, video, and other media are generally referenced rather than embedded, except for short inline text as described in Section 4.

Metadata can be published by the content's authors or by third parties introducing content from elsewhere. These cases are distinguishable through the relationship between the `authors`, `signers`, and `signatures` fields (Section 6). A third-party introduction is an optional way to add structured information about external content, not a requirement for rating it.

---

## 2. Metadata Version Identifiers and Locators

Every metadata file has its own **metadata version identifier**: the content-addressed identifier of that exact metadata file. For example, this is an IPFS CID on IPFS-based deployments, or an equivalent immutable identifier on another substrate.

A metadata version identifier:
- Uniquely identifies one exact metadata file.
- Changes whenever the metadata file changes.
- Is what the `previous` field references when identifying a proposed predecessor version.
- Is what a `parents` entry references when a reply refers to a particular version represented by a metadata file.
- Can itself be used as the target identifier in a rating record when a user intends to rate that exact metadata-described version.

A metadata version identifier is not a persistent identifier for the broader content item. The relationship between versions is established by the signed `previous` relationships described in Section 5, not by a shared name or address.

### 2.1 Metadata Locators

A metadata file may include a `metadata_locators` array containing one or more addresses through which clients can attempt to discover metadata versions. A locator may be a mutable pointer, such as an IPNS name, or another address that resolves to or provides access to metadata.

A metadata locator is a **discovery address, not an identity**. It does not establish that two metadata files belong to the same version history, nor does it grant its controller authority over the metadata files it points to.

A locator:
- May be used to discover a currently advertised metadata version.
- May be changed or replaced in a successor metadata version, provided the successor is authorized under Section 5.
- May be shared by multiple independent metadata histories.
- May stop resolving or may resolve to a different metadata version over time.
- May be omitted entirely. Metadata can be distributed and discovered through peer exchange or other mechanisms without a mutable locator.

For example, an IPNS name can conveniently advertise a metadata version that its controller considers current. However, the IPNS private-key holder controls updates to that pointer independently of the metadata signers. Updating the pointer does not create a metadata version or authorize a successor version. Clients must verify the metadata signatures and predecessor relationships rather than treating the pointer's current destination as authoritative.

The signatures on a metadata file endorse the `metadata_locators` values contained in that file. They do not prove that the signers control the corresponding locator keys, unless that control is independently established. A pointer controller may redirect a locator to another metadata version, including one from an unrelated history. Such a redirection does not merge the histories or authorize the newly advertised version as a successor.

When multiple locators are provided, clients may try them independently and use whichever is available. They should retain and compare the metadata versions discovered through all of them rather than assuming every locator resolves to the same history.

### 2.2 Locator Forms

Metadata locators may take different forms depending on the hosting substrate:

| Substrate | Example locator |
|-----------|------------------|
| IPFS/IPNS | `ipns://k51qzi5...` |
| HTTP | `https://example.com/metadata.json` |
| Other | Any address through which metadata versions can be discovered |

A locator may resolve directly to a metadata file, to an index of metadata versions, or to a directory containing metadata. The precise retrieval mechanism depends on the hosting substrate and client capabilities.

A mutable locator is useful for finding a recently advertised version, but it is not a substitute for the signed version-history graph. A client that discovers a metadata version through a locator must still verify the metadata file and determine how it relates to other known versions.

---

## 3. Metadata File Schema

A metadata file is a JSON object. Fields marked **required** must be present in every valid metadata file. Fields marked **optional** may be omitted.

```json
{
  "neusnet_version": 1,
  "type":             "content",
  "authors":          ["<user identifier>", "..."],
  "signers":          ["<user identifier>", "..."],
  "signatures":       [
    {
      "signer":    "<user identifier>",
      "signature": "<cryptographic signature>"
    }
  ],
  "metadata_locators": ["<locator URI>", "..."],
  "subject":          "<string>",
  "summary":          "<string>",
  "content":          [ <content-reference>, "..." ],
  "parents":          ["<content identifier>", "..."],
  "previous":         "<metadata version identifier>",
  "timestamp":        <unix timestamp, integer seconds>
}
```

### Required Fields

**`neusnet_version`** — integer. The version of the neusnet metadata format this file conforms to. Must be `1` for files conforming to this specification. Clients encountering an unrecognized version number should treat the file as opaque and not attempt to interpret it.

**`type`** — string. Must be `"content"`. Distinguishes content metadata files from rating records, identity documents, and other neusnet JSON objects.

**`authors`** — array of user identifiers. Lists the people or identities claimed to have created the content. The array may be empty when the author is unknown or when the metadata publisher makes no authorship claim. Each listed author is verified individually by checking whether a valid signature from that identity appears in `signatures` (see Section 6). An author listed without a matching signature is an unverified attribution. Merely being listed as an author does not grant authority over subsequent metadata versions.

**`signers`** — nonempty array of user identifiers. Lists the people or identities that endorse this metadata version and have authority over its continuation. Every listed signer must have a valid signature in `signatures`.

The current `signers` list determines who must approve a successor version. A signer need not be listed as an author; signing grants version-continuation authority, not automatic authorship credit. Conversely, an author who is not a signer has no version-continuation authority merely by being named.

**`signatures`** — array of signature objects. Contains the cryptographic signatures endorsing this metadata version. Each entry identifies the signer whose key must verify the associated signature. See Section 3.1 for the exact signing and verification requirements, including the additional signatures required to authorize a successor version.

**`content`** — array of one or more content reference objects (see Section 4). Must contain at least one entry. All entries must refer to semantically identical content; they are mirrors, not alternatives.

**`timestamp`** — integer. Unix timestamp (seconds since epoch) of when this metadata version was published.

### Optional Fields

**`metadata_locators`** — array of strings. Each entry is a URI through which clients may attempt to discover metadata versions associated with this content history. Locators are discovery addresses, not identities or authorities. The array may be omitted or empty. A successor version may change the array, subject to the signature and predecessor rules in Section 5.

**`subject`** — string. A short human-readable title. Analogous to an HTML document's `<title>`. Recommended for top-level content and link aggregation; may be omitted for short replies where the content speaks for itself.

**`summary`** — string. A short human-readable excerpt or description for feed previews. Analogous to an HTML `<meta name="description">`. Recommended when content is a long document or an external URL. May be omitted when inline content is present and short enough to display directly.

At least one of `subject`, `summary`, or short inline content should be present so clients have something to display in feed views without fetching the full payload. This is a client recommendation, not a protocol requirement.

**`parents`** — array of strings. Optional; omitted or empty for top-level content. Identifies the content item or items this content replies to or otherwise derives from. Each entry is a content identifier. When referring to a particular version represented by a metadata file, the entry should be that metadata file's version identifier. When referring to external content without a metadata file, the entry may be the external content's own identifier.

A content item may have more than one parent. This is the normal and expected way to represent a reply that directly addresses multiple prior items at once — for example, a contribution synthesizing or contrasting the positions of several interlocutors in a conversation, or a reply directed jointly at two branches of a discussion that had diverged. Clients should treat the discussion structure formed by `parents` references as a directed graph rather than a tree: a content item may have multiple parents, and a single item may in turn be the parent of many replies. Clients rendering threaded views should account for an item appearing under more than one parent, rather than assuming each item has exactly one place in a single hierarchy.

**`previous`** — string. The metadata version identifier of the immediately preceding version from which this metadata version claims to succeed. Omitted when the metadata file begins an independent version history. Its meaning and authorization requirements are specified in Section 5.

A metadata file that describes external content may have its own metadata version history even when the external platform does not expose a corresponding version history. The `previous` field tracks the metadata versions, not necessarily the external platform's edit history.

### 3.1 Signatures

Each entry in `signatures` contains:

**`signer`** — the user identifier of the person or identity whose key produced the signature. It must resolve to a public key or other verification mechanism supported by identity.md.

**`signature`** — the signer's cryptographic signature over the metadata payload, using the signing method associated with that identity substrate.

All signatures on a metadata version are made over the same payload. For signing and verification, the metadata object is serialized in JCS canonical form ([RFC 8785](https://www.rfc-editor.org/rfc/rfc8785)) **with the entire `signatures` field omitted**. The `signers` array and every other field, including `previous` and `metadata_locators`, remain included. Thus, every signature endorses the same metadata content and the exact set of identities declared as the current signers. The signatures themselves are not part of the data being signed.

The two arrays have distinct meanings:

- `signers` declares the identities that currently have authority over the metadata version's continuation.
- `signatures` records the actual cryptographic endorsements of this version, including any predecessor signers whose signatures are required to authorize a change in the signer set.

The `authors` and `signers` arrays are sets for semantic purposes: their order has no meaning, and duplicate identifiers are not permitted. To ensure a consistent representation for signing, entries in each array must be ordered lexicographically by identifier. The `signatures` array must be ordered lexicographically by its `signer` field, and each signer may appear at most once.

**A metadata version must have a valid signature from every identity in its own `signers` array.** A missing or invalid signature from a declared signer makes the metadata version invalid.

When a metadata version claims a predecessor through `previous`, a valid transition additionally requires a valid signature from every signer of that predecessor. This is explained in Section 5. A predecessor signer who is not included in the successor's `signers` array still supplies a required signature on that successor; that signature approves the transition and the change in signer membership, but does not grant continuing authority over later versions.

A `signatures` entry may therefore belong to:
- A current signer listed in the metadata version's `signers` array.
- A signer of the claimed predecessor whose signature is required to approve the transition.

No other identity may be included as a signer of the metadata version. If a predecessor is not yet available, clients may defer determining whether additional signature entries correspond to its signers until the predecessor is obtained.

For a first version with no `previous` field, every signature must correspond to an identity in the `signers` array. For a successor whose predecessor is known, the required signature identities are the union of the predecessor's signers and the successor's signers. An identity appearing in both lists needs only one signature.

A metadata file with valid signatures from its own declared signers may still be retained as an independent metadata item when its `previous` claim cannot be verified. In that case, the claimed predecessor relationship must not be treated as an authorized version-history edge. A client should retain the unverified claim as information and clearly indicate that the relationship could not be established, rather than silently treating the file as a valid successor.

The signature mechanism and identity resolution rules are specified in identity.md §4. A signer's identity must be resolved independently of the authorship claims in the metadata file.

### Field Length Guidance

No hard limits are specified at the protocol level for author count, signer count, subject length, summary length, or inline content length. These are intentionally left as client implementation decisions — different clients may serve different contexts (mobile, desktop, archival, lightweight readers) with legitimately different constraints. Clients may truncate fields for display and may decline to propagate metadata files they consider excessively large.

As informal guidance: `subject` is analogous to an email subject line or HTML `<title>` and works best under 200 characters; `summary` is analogous to a meta description and works best under 500 characters. These are recommendations for publishers and client implementors, not protocol requirements.

---

## 4. Content References

The `content` field is an array of content reference objects. Multiple references are encouraged for redundancy — a client retrieves content from whichever reference it can reach first. All references in the array must point to semantically identical content; they are mirrors, not alternatives.

Each content reference object:

```json
{
  "uri":            "<content URI>",
  "mime_type":      "<MIME type string>",
  "size":           <size in bytes>,
  "hash":           "<algorithm:hexdigest>",
  "inline_content": "<string>"
}
```

**`uri`** — string. Required. The location or identifier of the content. See Section 4.1 for URI types and their mutability properties.

**`mime_type`** — string. Optional but strongly recommended. A standard MIME type (e.g. `text/plain`, `text/html`, `image/jpeg`, `video/mp4`, `audio/ogg`). Allows clients to make display and prefetch decisions before fetching content.

**`size`** — integer. Optional. Size of the content payload in bytes. Allows clients to make informed prefetch decisions, particularly for large media files. Should reflect the size of the raw content, not any transport encoding.

**`hash`** — string. Optional but strongly recommended when `uri` is a mutable or non-content-addressed reference (HTTPS, IPNS, etc.). A cryptographic digest of the content payload, expressed as `algorithm:hexdigest` (e.g. `sha256:abc123...`, `blake3:def456...`). Serves two purposes: integrity verification (confirming that retrieved content matches what the publisher described) and identification of the exact content snapshot described by the reference (Section 4.3). It can also allow direct ratings of an external content identifier to be associated with the matching metadata-described snapshot, as described in ratings.md §2.6. For IPFS CID references, this field is redundant but may be included for cross-substrate compatibility. Recommended algorithm: SHA-256 for broad interoperability; [BLAKE3](https://github.com/BLAKE3-team/BLAKE3) for performance in implementations where it is available.

**`inline_content`** — string. Present only when `uri` is `inline:` (see Section 4.2).

### 4.1 URI Types and Mutability

Content URIs fall into two categories with importantly different trust properties:

**Immutable URIs** — the content at this URI is permanently fixed and cannot be changed after publication. The URI is typically a content-addressed hash of the content itself.

| URI form | Example |
|----------|---------|
| IPFS CID | `ipfs://bafybeig...` |
| Inline marker | `inline:` |
| [BitTorrent](https://www.bittorrent.org) magnet | `magnet:?xt=urn:btih:...` |

**Mutable URIs** — the content at this URI may change after publication. The publisher (or a server operator) may alter what is served at this address without any record of the change in the metadata file.

| URI form | Example | Notes |
|----------|---------|-------|
| IPNS name | `ipns://k51qzi5...` | Mutable IPFS pointer |
| HTTPS URL | `https://example.com/post` | Server-controlled |
| Other HTTP | `http://...` | Server-controlled |

This list is not exhaustive; other URI schemes may be used as neusnet deployments evolve.

Clients should warn users when a content reference uses a mutable URI, as the content may have changed since the metadata was published and since any ratings were given. Immutable URIs are strongly preferred for content payloads. Mutable URIs may be appropriate for `metadata_locators`, where their purpose is to help clients find currently advertised metadata versions.

### 4.2 Inline Content

For short text content, it may be embedded directly in the metadata file by setting `uri` to `inline:` and including an `inline_content` field:

```json
{
  "uri":            "inline:",
  "mime_type":      "text/plain",
  "inline_content": "The actual text goes here."
}
```

Inline content eliminates a separate content fetch for short items. There is no hard size limit in the protocol; clients may apply their own limits and may decline to display or propagate metadata files they consider excessively large.

### 4.3 Content Identity and Rating Associations

Content references can establish that two metadata files describe the same **content payload**, or that a direct rating of an external identifier concerns the same payload described by a metadata file. They do not, by themselves, establish that two separate publications belong to the same logical item or version history.

Two content references confirm the same payload if any of the following holds:

- **Matching immutable URI.** Both are the same immutable URI (Section 4.1): the same IPFS content address (compared exactly — CIDs are case-sensitive), or magnet links naming the same BitTorrent infohash (compared case-insensitively, ignoring other parameters such as display name and trackers).
- **Matching hash.** Both carry a `hash` field with the same algorithm and the same digest. Hash algorithm names are compared case-insensitively; hexadecimal digests are also compared case-insensitively. Hashes using different algorithms are never compared.
- **Identical inline content.** Both are `inline:` references whose `inline_content` is identical, compared exactly with no Unicode normalization (consistent with identity.md §4.2). Every inline reference has the same `uri`, so the text itself is the only possible evidence. To confirm identity between an inline reference and a non-inline one, the inline reference must carry an explicit `hash`.

A match between *mutable* URIs (HTTPS, IPNS) does **not** confirm that they served the same payload at the relevant times. A URI whose scheme is not recognized as immutable is treated as mutable.

These checks establish identity of the referenced bytes, not necessarily identity of the broader publication. Two unrelated publications can contain identical bytes, and two unrelated metadata histories can describe the same URL and payload. Clients must not merge separate version histories merely because their content references match.

#### Associating Direct Ratings with Metadata Content

A user may rate external content directly, without first creating or retrieving a metadata file. A rating can later be associated with a metadata-described content snapshot when the rating's target identifier and optional target hash match a content reference.

For a direct rating to be associated with a particular content reference:

1. The rating's `target` must identify the same resource as the reference's `uri`, using the identifier's applicable comparison rules.
2. If the target is mutable, the rating must include a `target_hash`, and it must match the reference's `hash` using the same algorithm and digest. This establishes that the rating concerns the snapshot described by that reference rather than some other content that the mutable URI may have served.
3. If the target is an immutable content identifier, an exact match of the immutable identifier is sufficient to identify the snapshot; a matching hash may also be used as an additional integrity check.

Matching hashes alone do not associate ratings of unrelated target identifiers with one another. A hash establishes byte-for-byte payload identity, not identity of a publication or authority to merge its rating history with another publication.

Different hashes for the same mutable target identifier indicate different content snapshots at that identifier. They do not make the target identifiers unrelated, nor do they prevent ratings of those snapshots from being considered together as ratings of different versions of the same target. The version-history and rating-deduplication rules in ratings.md §2.6 determine how such records contribute to a particular branch aggregate.

A direct rating without a `target_hash` can still be a valid rating of its target identifier. However, if the target is mutable, clients cannot safely associate that rating with a particular metadata-described snapshot solely because a metadata file references the same URI. Such a rating remains an identifier-level rating unless other reliable evidence establishes the relevant snapshot.

A matching content reference does not merge metadata histories or establish a predecessor relationship. Ratings associated with a shared content snapshot may be relevant to more than one metadata history, but each history remains independently identified by its signed version relationships.

---

## 5. Version History and Integrity

Metadata versions are connected through their `previous` fields and the signatures authorizing those relationships. They do not need to share a stable identifier, metadata locator, content URI, or author list to be successive versions.

### 5.1 Publishing a Successor Version

When the signers publish a successor to an existing metadata version:

1. They produce a new metadata file with a `previous` field pointing to the exact immutable identifier of the preceding metadata version. They may update other fields, including `authors`, `signers`, `metadata_locators`, `content`, `parents`, and `subject`.
2. Every signer of the preceding version must sign the new metadata payload. Every identity listed in the new version's `signers` array must also sign it.
3. If a preceding signer is omitted from the new `signers` array, that signer's signature on the new version approves the transition and their removal from the continuing signer set.
4. If a new signer is added to the new `signers` array, that identity must sign the new version as well as the preceding signers.
5. The new metadata file is published to its hosting substrate, obtaining a new immutable metadata version identifier.
6. The new metadata version is made available to peers through the applicable discovery and distribution mechanisms. Any `metadata_locators` may be updated to advertise the new version.

The signatures required for a valid transition are therefore those of **the union of the preceding version's signers and the successor's signers**. An identity appearing in both lists signs only once.

This rule allows a signer group to change its membership, but never unilaterally. Every existing signer must approve the transition, including any signer being removed; every new signer must endorse the version they are joining.

The `authors` field is independent of this process. Authorship claims may change in a successor version if the required signers approve the change. An author who is not a signer does not need to approve a successor merely because they are listed as an author. A newly listed author is verified for that version only if their identity has a valid signature in `signatures`. A signer who is not listed as an author must still approve the transition and remains a continuing signer only if included in the successor's `signers` array.

If the preceding signers cannot unanimously approve a successor, the existing version remains the last version to which they all consented. A subset may publish an independent metadata file, but without a valid predecessor relationship it is not an authorized continuation of the shared history. It may begin its own version history by omitting `previous`.

Prior metadata versions remain accessible at their original immutable version identifiers as long as any peer retains them. Clients should retain known versions and make them available through peer exchange rather than discarding them merely because newer versions exist.

### 5.2 Constructing the Authorized Version-History Graph

A metadata version is a node in a directed graph. Its `previous` field makes a claim that another metadata version is its immediate predecessor. A valid, authorized predecessor relationship creates a directed edge from that predecessor to the successor.

An edge from metadata version B to metadata version A is established only when all of the following are true:

1. A's `previous` field identifies B's exact immutable metadata version identifier.
2. B is itself a valid metadata version, with valid signatures from every identity in B's `signers` array.
3. A has valid signatures from every identity in B's `signers` array.
4. A has valid signatures from every identity in its own `signers` array.
5. The signatures on A's metadata payload are valid under the signature rules in Section 3.1.

No matching stable identifier or metadata locator is required. The predecessor's signatures authorize the successor relationship and the successor's declared signer set; the successor's own signatures endorse the new metadata version.

A valid metadata version may have multiple authorized successors. For example, the signers of B may unanimously approve both A and C as separate successors. Each successor independently satisfies the signature requirements. This creates a branch in the version history rather than invalidating either version.

Because each metadata version has at most one `previous` field, each node has at most one predecessor. Assuming cycles are rejected, the resulting graph is a **forest of version-history trees**:

- A root is a valid metadata version with no established predecessor.
- A successor is connected to its predecessor by a valid authorized edge.
- A branch is a path through the tree from a root to a particular version.
- A version may have multiple authorized successors, each starting a separate branch that shares the earlier history.

A branch represents a distinct continuation of the content history. Branches descending from a shared ancestor are related through that ancestor, but neither branch is a successor of the other. A rating of their shared ancestor may contribute to both branches; a rating of a version unique to one branch does not automatically contribute to another branch.

#### Handling Missing or Invalid Predecessors

A client may encounter a metadata version whose `previous` field identifies a version it has not yet retrieved. It should treat the predecessor relationship as **unresolved**, attempt to discover the referenced version, and defer deciding whether the edge is valid.

If the predecessor is found but the required predecessor signatures are missing or invalid, the claimed edge is not established. The metadata version may still be retained as an independent item if its own declared signers have valid signatures. Clients should not silently connect it to the claimed predecessor or treat it as an authorized successor.

If a metadata version's `previous` field participates in a cycle, the cyclic relationship must not be used as a version-history edge. Content-addressed identifiers make genuine cycles impractical, but clients must still handle untrusted metadata defensively.

A metadata version whose predecessor relationship has not been established must not be treated as an ancestor or descendant of the referenced version merely because it names that version in `previous`.

### 5.3 History Identity, Branches, and Metadata Locators

The root metadata version identifier distinguishes one version-history tree from another. Two disconnected trees are independent histories, even if their metadata files:

- Claim the same authors.
- Refer to the same content URI or identical content bytes.
- Advertise the same metadata locator.
- Were published by the same signer or group of signers.

Conversely, two metadata versions with different metadata locators, content references, or author lists may belong to the same history if they are connected by valid authorized predecessor relationships.

A mutable metadata locator may point to a version in any one of these histories. Its resolution indicates what the locator controller currently advertises. It does not determine whether that version is an authorized successor to another version, nor does it invalidate other histories that claim the same locator.

A client that knows about two disconnected histories claiming the same locator must retain them as separate histories. It may indicate which one the locator currently resolves to, but must not use that fact to merge the histories or transfer ratings between them.

Clients should retain and share known branches, including branches not currently advertised by any locator. When distributing known metadata, clients should make it possible for peers to discover the tips of separate branches and retrieve their predecessor versions. A change in a mutable locator must not cause previously known branches to be discarded.

A client that discovers only one history cannot necessarily know that another history exists. New clients may learn of additional histories through peers, indexes, or other discovery mechanisms. The protocol does not guarantee that every client will discover every metadata version ever published.

### 5.4 Aggregating Ratings Across Versions and Branches

The rules for aggregating ratings across metadata versions and their branches are specified in ratings.md §2.6, which is the authoritative location for rating computation logic.

The governing principle is that ratings of versions along a particular branch contribute to that branch's aggregate:

- A rating of a root version contributes to every branch descending from that root.
- A rating of a shared ancestor contributes to every branch descending from that ancestor.
- A rating of a version unique to one branch contributes to that branch and its descendants, not to sibling branches.
- A rating of an exact metadata version identifies that version, not every other version that happens to share a locator or content reference.

Direct ratings of external content identifiers may also contribute to a branch when the target URI and optional target hash establish that the rating concerns a content snapshot referenced by a version on that branch (Section 4.3). Different hashes at the same mutable URI may correspond to different versions along the same branch. They do not, by themselves, connect separate metadata histories.

Confirmed third-party introductions may provide additional ratings of the same referenced content snapshot, subject to the content identity and authorship rules in Section 6.2 and the aggregation procedure in ratings.md §2.6.

The metadata file does not rewrite, replace, or merge original rating records. It supplies evidence that clients may use to associate certain ratings with a particular content snapshot and branch.

### 5.5 Disavowal

The authorized signers of a metadata version history who wish to disavow the content may publish a successor version with a `subject` such as `"[retracted]"` and an empty or minimal `content` array.

This does not delete prior versions — content-addressed storage is immutable — but records the signers' explicit disavowal in the history and signals to clients that they no longer endorse that continuation. A disavowal version must be signed by every signer of its predecessor, like any other successor.

A disavowal applies to the branch on which it is published. It does not retroactively disavow other branches that share an earlier ancestor. If the signers have authorized multiple branches, each branch has its own subsequent history and may be disavowed separately.

A metadata disavowal is not itself a rating record. Any author or signer wishing to express a negative rating of the content must issue an ordinary rating under ratings.md. Metadata publication does not automatically create or change ratings.

---

## 6. Authorship, Signers, and Third-Party Introductions

### 6.1 Distinguishing Authors and Signers

The `authors`, `signers`, and `signatures` fields make different claims:

- **`authors`** identifies the people or identities claimed to have created the content.
- **`signers`** identifies the people or identities that currently endorse the metadata version and have authority over its continuation.
- **`signatures`** records the identities that cryptographically endorsed this particular metadata version, including predecessor signers whose signatures authorize a change in the continuing signer set.

These roles often overlap, but they are not interchangeable.

A listed author is **verified for that metadata version** when a valid signature in `signatures` belongs to the same identity. This includes a predecessor signer who signs a successor to approve a transition, even if that signer is omitted from the successor's `signers` array. A listed author without a matching signature is an **unverified attribution**.

A signer who is not listed as an author is an endorser or publisher, not an author by virtue of signing. If that signer is omitted from a successor's `signers` array, their signature on the successor approves the transition but does not grant them continuing authority over later versions.

Clients should communicate these distinctions clearly and, where there are multiple authors, indicate verification status for each author individually. For example:

| Relationship | Meaning |
|--------------|---------|
| Listed as an author and has a valid matching signature | Author-verified for this version |
| Listed as an author but has no matching signature | Unverified attribution |
| Has a valid signature but is not listed as an author | Signer or endorser; not credited as an author |
| Neither listed as an author nor a signer | No authorship or signing claim is made |

A signature verifies that an identity endorsed the metadata as signed. It does not independently establish legal ownership, originality, or the factual truth of every claim made about the content.

The `signers` list, not the `authors` list, determines who must approve successor versions. An author who is not a signer has no version-continuation authority merely through attribution.

### 6.2 Third-Party Introductions

A third-party introduction is a metadata file that describes external content and names its claimed author or authors, but is signed by someone other than those authors. This is a legitimate and expected way for external content — such as [Bluesky](https://bsky.social) posts, web articles, or other platform content — to be described and introduced into neusnet.

Third-party introductions are optional. A user can rate the external content directly using its identifier without any metadata file or introduction.

A third-party introduction has its own metadata version history, governed by its own `previous` relationships and signer set. Its signers endorse that metadata history and control its continuation under Section 5. They do not thereby become authors, nor do they gain authority over an independently published metadata history for the same external content.

The ratings of a third-party introduction may nonetheless be associated with the same content snapshot as an author-verified metadata version when the content references establish a match under Section 4.3. Such an association does not merge the two metadata histories or make the introducer's signers part of the author's signer group. The full aggregation rules are specified in ratings.md §2.6.

When an author later publishes their own author-verified metadata for the same external content, clients should:
- Recognize the new author-verified metadata history independently of the introducer's history.
- Associate ratings from prior third-party introductions with the same content snapshot only when the target identifiers and hashes establish that relationship.
- Display clearly which metadata versions were published by third parties and which have author-verified authorship.
- Avoid treating the introducer's signers as members of the author's version-continuation group unless the author explicitly includes them in a jointly signed version history.

A third-party introduction may be confirmed against an author-verified content reference when the content identity evidence is sufficient. When no author-verified metadata exists, clients may use a selected introduction as a reference point for comparing other introductions, but one introduction cannot vouch for another merely by claiming the same authors or locator.

### 6.3 External Content and Bridging

Any content originating on another platform or elsewhere on the web may participate in the neusnet rating graph directly. A user may issue a rating whose target is the content's own identifier — for example, its URL, platform-native identifier, immutable content identifier, or another identifier supported by the client.

No metadata file is required. In particular:
- A user does not need to publish a neusnet content item in order to have external content rated.
- A third party does not need to create an introduction before someone can rate external content.
- The original author does not need to join neusnet or sign anything for users to rate the content.
- A client may rate content it can identify and retrieve even if it cannot construct or verify a metadata file for it.

Clients must use `target_type: "content"` for ratings of content identifiers, as specified in ratings.md. The identifier is treated as the content target; its interpretation and retrieval depend on the identifier scheme and the capabilities of the client.

For external content, a metadata file can optionally provide additional structure:
- `metadata_locators` may provide addresses through which the metadata itself can be discovered.
- `authors` may name the original author or authors using their available platform or neusnet identities.
- `signers` identifies the introducer or other publisher endorsing the metadata file.
- `content` references should include the original content location and, where possible, an immutable reference or content hash.
- `parents` may record the external item's place in a conversation or other content graph.

For bridged content:
- The metadata file should be signed by the introducer if the original author does not sign it.
- The `authors` field should name the original author or authors when they can be identified, while leaving them unverified unless their signatures are present.
- A platform-scoped identifier may be used for an author who has no neusnet identity, provided the client can resolve or display that identifier meaningfully.
- The `content` array should include a URI pointing to the original content location.

A bridge or introduction enriches the information available to clients; it does not create the underlying content's eligibility for rating. Clients must not infer that two different target identifiers refer to the same publication merely because a bridge associates them. Content identity and rating association remain subject to Section 4.3 and ratings.md §2.6.

---

## 7. Open Questions

**7.1 Third-party attestation scope.** The signature mechanism establishes which identities endorsed a metadata file, but the precise claims made by a third-party introduction could be specified more narrowly. For example, does the introducer attest simply that the metadata file accurately describes the content, or specifically that they retrieved the content at a given URI at a given timestamp and observed a particular hash? A more precise attestation schema, possibly including a content hash snapshot, would strengthen the integrity guarantees of the introduction mechanism.

---

## Appendix A: Minimal Valid Metadata File

A top-level content item with short inline text, one verified author, one signer, and no subject, parents, predecessor, or metadata locator:

```json
{
  "neusnet_version": 1,
  "type":        "content",
  "authors":     ["nid1abc123..."],
  "signers":     ["nid1abc123..."],
  "signatures":  [
    {
      "signer":    "nid1abc123...",
      "signature": "sig1abc..."
    }
  ],
  "content":     [
    {
      "uri":            "inline:",
      "mime_type":      "text/plain",
      "inline_content": "Hello, neusnet."
    }
  ],
  "timestamp": 1740000000
}
```

## Appendix B: Successor Version Changing the Signer Set

Suppose the preceding metadata version was signed by Alice and Bob, and a successor is to be signed by Bob and Carol. Alice is being removed from the continuing signer group, while Carol is being added.

The successor declares Bob and Carol in `signers`, but its `signatures` array includes all three identities. Alice's signature approves the transition that removes her; Bob's signature approves the successor and continues his authority; Carol's signature endorses the version she is joining.

```json
{
  "neusnet_version": 1,
  "type":        "content",
  "authors":     ["nid1alice...", "nid1bob...", "nid1carol..."],
  "signers":     [
    "nid1bob...",
    "nid1carol..."
  ],
  "signatures":  [
    {
      "signer":    "nid1alice...",
      "signature": "sig_alice..."
    },
    {
      "signer":    "nid1bob...",
      "signature": "sig_bob..."
    },
    {
      "signer":    "nid1carol...",
      "signature": "sig_carol..."
    }
  ],
  "metadata_locators": [
    "ipns://k51qzi5..."
  ],
  "subject":     "Revised joint statement",
  "content":     [
    {
      "uri":            "inline:",
      "mime_type":      "text/plain",
      "inline_content": "The revised content goes here."
    }
  ],
  "previous":    "<metadata version identifier signed by Alice and Bob>",
  "timestamp":  1740003600
}
```

All three signatures cover the same canonical metadata payload, with the entire `signatures` field omitted. The `signers` array containing Bob and Carol is included in that payload.

If Alice does not sign, this metadata file cannot be an authorized successor to the preceding version. Bob and Carol may still publish it as an independent metadata item, but they cannot claim that it continues the Alice-and-Bob history.

## Appendix C: Two Authorized Branches

The following illustrates a version-history tree in which the signers of A unanimously approve two different successors, B and C. D subsequently continues B.

```text
                  Version A
                 /         \
                /           \
         Version B       Version C
              |
              |
         Version D
```

The history contains two branches:

- A → B → D
- A → C

A rating of A may contribute to both branches. A rating of B or D contributes to the first branch, not the second. A rating of C contributes to the second branch, not the first.

The two branches remain related through their shared ancestor A, but neither is the canonical or exclusive continuation of the other. A metadata locator may advertise B, C, or D without invalidating the other branch.

## Appendix D: Third-Party-Introduced External Content

A Bluesky post introduced to neusnet by a third party, signed by the introducer rather than the original author. The `authors` field names the original poster, but that identity does not appear in `signatures`, so the authorship attribution is unverified. The introducer's signature verifies only that the introducer endorsed this metadata file; it does not verify the claimed authorship.

```json
{
  "neusnet_version": 1,
  "type":        "content",
  "authors":     ["at://did:plc:abc123..."],
  "signers":     ["nid1introducer..."],
  "signatures":  [
    {
      "signer":    "nid1introducer...",
      "signature": "sig_of_introducer..."
    }
  ],
  "metadata_locators": [
    "ipns://k51qzi5..."
  ],
  "subject":     "Interesting thread on trust graphs",
  "content":     [
    {
      "uri":       "https://bsky.app/profile/abc123.bsky.social/post/xyz",
      "mime_type": "text/html",
      "hash":      "sha256:9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08"
    }
  ],
  "timestamp":   1740007200
}
```

The original content can be rated directly using its AT URI even without this metadata file. A direct rating that includes the same target URI and matching `target_hash` can be associated with the content snapshot described here. The introduction supplies optional structure and a verifiable record of who published the metadata, while leaving the original author's attribution unverified.