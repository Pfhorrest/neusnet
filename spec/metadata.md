# neusnet Specification Layer 2: Content Metadata

*Working draft — design phase*

This document specifies the neusnet content metadata format. It is a companion to [README.md](../README.md) (overview and motivation), [ratings.md](ratings.md) (Layer 1: Rating Protocol), [identity.md](identity.md) (Layer 3: Identity), [hosting.md](hosting.md) (Layer 4: Content Hosting and Distribution), and [client-recommendations.md](client-recommendations.md) (client implementation recommendations).

The examples in this document use [IPFS](https://ipfs.tech)/IPNS terminology (CIDs, IPNS names) as the reference implementation. All concepts generalize to other hosting substrates; see Section 2 for the abstract model, and identity.md §2.1 for identity substrates other than native neusnet keypairs.

---

## 1. Purpose and Role

Neusnet ratings can target **any identifiable content**, whether or not that content has a neusnet metadata file. A client can issue a rating directly against an identifier such as a URL, a platform-native post identifier, a content hash, or another stable reference. The content does not need to be published through neusnet, introduced by another user, or described by a metadata file before it can be rated.

This document specifies an optional **content metadata file**: a signed JSON document that describes a content item, identifies its authors and signers, records its place in a conversation, and provides references through which its content can be retrieved. Metadata can provide useful structure and provenance, but it is not a prerequisite for participation in the rating graph.

A metadata file is lightweight enough that clients can retrieve and index many of them cheaply, deferring retrieval of actual content payloads until the user chooses to read them.

The metadata file describes the content item; the content payload itself may live elsewhere. Text, images, audio, video, and other media are generally referenced rather than embedded, except for short inline text as described in Section 4.

Metadata can be published by the content's authors or by third parties introducing content from elsewhere. These cases are distinguishable through the relationship between the `authors` and `signers` fields (Section 6). A third-party introduction is an optional way to add structured information about external content, not a requirement for rating it.

---

## 2. Identifiers: Stable ID and Version Identifier

A metadata file uses two distinct identifiers for the content it describes.

**The stable identifier** (`id`) identifies the logical content item described by the metadata. It is intended to remain the same across successive versions of that item. It is the anchor used to associate metadata versions and construct their version history.

The stable identifier may take different forms depending on the content and hosting substrate. For content published natively through neusnet, it will commonly be an author- or publisher-controlled address. For content originating elsewhere, it may be the platform's native stable identifier or a canonical URL. An external identifier need not be controlled by the person publishing the metadata.

**The metadata version identifier** is the content-addressed identifier of a specific metadata file — for example, an IPFS CID on IPFS-based deployments, or an equivalent immutable identifier on other substrates. It:
- Changes with every revision of the metadata file, uniquely identifying each version.
- Is what the `previous` field references to form a version chain.
- Is what a `parents` entry references when a reply refers to a particular version represented by a metadata file.
- Can itself be used as the target identifier in a rating record when a user intends to rate that specific metadata-described version.

The stable identifier and metadata version identifier serve different purposes. The stable identifier groups versions of the same logical content item; the metadata version identifier distinguishes a particular version.

Content can also be rated directly using its own identifier, without reference to a metadata version. A rating of an external URL or platform-native content identifier is valid whether or not a metadata file exists for it. If the same content is also represented by one or more metadata files, clients must not assume that different identifiers are interchangeable merely because a metadata file mentions them. Content identity and any resulting cross-identifier rating aggregation must be established according to Section 4.3 and the rules in ratings.md §2.6.

### 2.1 Stable Identifier Forms

The stable identifier may take different forms depending on the content and hosting substrate:

| Substrate | Stable identifier form |
|-----------|----------------------|
| IPFS/IPNS | IPNS name (e.g. `ipns://k51qzi5...`) |
| [AT Protocol](https://atproto.com) | AT URI (e.g. `at://did:plc:abc.../app.bsky.feed.post/xyz`) |
| [Nostr](https://nostr.com) | Event identifier or replaceable event address |
| HTTP | A canonical URL identifying the resource |
| Other | Any stable identifier appropriate to the content or platform |

For metadata describing content published natively through neusnet, the publisher should choose an identifier that remains under their control, or use a hosting arrangement that allows the authorized signers to publish successive versions. A mutable pointer is a convenient way to locate the current metadata version, but it is not itself proof that a version is authorized: clients must verify the signatures and version relationships.

For external content, the stable identifier may be assigned or controlled by the external platform. In that case it identifies the external item, but does not give the metadata publisher authority over the external platform's content or account.

---

## 3. Metadata File Schema

A metadata file is a JSON object. Fields marked **required** must be present in every valid metadata file. Fields marked **optional** may be omitted.

```json
{
  "neusnet_version": 1,
  "type":           "content",
  "id":             "<stable content identifier>",
  "authors":        ["<user identifier>", "..."],
  "signers":        [
    {
      "signer":    "<user identifier>",
      "signature": "<cryptographic signature>"
    }
  ],
  "subject":        "<string>",
  "summary":        "<string>",
  "content":        [ <content-reference>, "..." ],
  "parents":        [ "<content identifier>", "..." ],
  "previous":       "<metadata version identifier>",
  "timestamp":      <unix timestamp, integer seconds>
}
```

### Required Fields

**`neusnet_version`** — integer. The version of the neusnet metadata format this file conforms to. Must be `1` for files conforming to this specification. Clients encountering an unrecognized version number should treat the file as opaque and not attempt to interpret it.

**`type`** — string. Must be `"content"`. Distinguishes content metadata files from rating records, identity documents, and other neusnet JSON objects.

**`id`** — string. The stable identifier for the content item described by this metadata file (see Section 2). It must be present in every metadata version belonging to the same version history and must not change between those versions.

**`authors`** — array of user identifiers. Lists the people or identities claimed to have created the content. The array may be empty when the author is unknown or when the metadata publisher makes no authorship claim. Each listed author is verified individually by checking whether a valid signature from that same identity appears in `signers` (see Section 6). An author listed without a matching signature is an unverified attribution. Merely being listed as an author does not grant authority over subsequent metadata versions.

**`signers`** — nonempty array of signer objects. Every valid metadata file must have at least one signer. Each entry identifies one signer and contains that signer's cryptographic signature over the metadata file (see Section 3.1).

The signers are the people or identities that endorse the metadata version and have authority over its continuation. Every signer of a version must also sign every successor version in the same version history. A signer need not be listed as an author; signing grants version-continuation authority, not automatic authorship credit. Conversely, an author who is not a signer has no version-continuation authority merely by being named.

**`content`** — array of one or more content reference objects (see Section 4). Must contain at least one entry. All entries must refer to semantically identical content; they are mirrors, not alternatives.

**`timestamp`** — integer. Unix timestamp (seconds since epoch) of when this metadata version was published.

### Optional Fields

**`subject`** — string. A short human-readable title. Analogous to an HTML document's `<title>`. Recommended for top-level content and link aggregation; may be omitted for short replies where the content speaks for itself.

**`summary`** — string. A short human-readable excerpt or description for feed previews. Analogous to an HTML `<meta name="description">`. Recommended when content is a long document or an external URL. May be omitted when inline content is present and short enough to display directly.

At least one of `subject`, `summary`, or short inline content should be present so clients have something to display in feed views without fetching the full payload. This is a client recommendation, not a protocol requirement.

**`parents`** — array of strings. Optional; omitted or empty for top-level content. Identifies the content item or items this content replies to or otherwise derives from. Each entry is a content identifier. When referring to a particular version represented by a metadata file, the entry should be that metadata file's version identifier, not merely the stable identifier. When referring to external content without a metadata file, the entry may be the external content's own identifier.

A content item may have more than one parent. This is the normal and expected way to represent a reply that directly addresses multiple prior items at once — for example, a contribution synthesizing or contrasting the positions of several interlocutors in a conversation, or a reply directed jointly at two branches of a discussion that had diverged. Clients should treat the discussion structure formed by `parents` references as a directed graph rather than a tree: a content item may have multiple parents, and a single item may in turn be the parent of many replies. Clients rendering threaded views should account for an item appearing under more than one parent, rather than assuming each item has exactly one place in a single hierarchy.

**`previous`** — string. The metadata version identifier of the immediately preceding version in this metadata file's own version history. Omitted in the first version. Forms a backwards-linked chain that clients can traverse to reconstruct metadata version history. On hosting substrates with native versioning (e.g. IPFS/IPNS), this field may be redundant but is included for clients that do not query native version history.

A metadata file that describes external content may have its own metadata version history even when the external platform does not expose a corresponding version history. The `previous` field tracks the metadata versions, not necessarily the external platform's edit history.

### 3.1 Signatures

Each entry in `signers` contains:

**`signer`** — the user identifier of the person or identity signing this metadata version. It must resolve to a public key or other verification mechanism supported by identity.md.

**`signature`** — the signer's cryptographic signature over the metadata file, using the signing method associated with that identity substrate.

All signers sign the same metadata payload. For signing and verification, the metadata object is serialized in JCS canonical form ([RFC 8785](https://www.rfc-editor.org/rfc/rfc8785)). All signature values are excluded from the object before canonicalization, but the `signers` array and each `signer` identifier remain included. Thus, every signature endorses the same complete metadata, including the exact set of signers expected to endorse it. A signer cannot be added to or removed from the list without invalidating the other signatures.

The `authors` and `signers` arrays are sets for semantic purposes: their order has no meaning, and duplicate identifiers are not permitted. To ensure a consistent representation for signing, entries in each array must be ordered lexicographically by identifier. The `signers` array is ordered by the `signer` field.

Every listed signer must have a present and valid signature. A metadata file with a missing or invalid signature for any listed signer is invalid and must not be used or propagated as a valid metadata file.

The signature mechanism and identity resolution rules are specified in identity.md §4. In particular, a signer's identity must be resolved independently of the authorship claims in the metadata file.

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

**`hash`** — string. Optional but strongly recommended when `uri` is a mutable or non-content-addressed reference (HTTPS, IPNS, etc.). A cryptographic digest of the content payload, expressed as `algorithm:hexdigest` (e.g. `sha256:abc123...`, `blake3:def456...`). Serves two purposes: integrity verification (confirming that retrieved content matches what the publisher described) and content identity confirmation across metadata files (Section 4.3), which can enable the aggregation described in ratings.md §2.6 even when immutable URIs are not used. For IPFS CID references, this field is redundant but may be included for cross-substrate compatibility. Recommended algorithm: SHA-256 for broad interoperability; [BLAKE3](https://github.com/BLAKE3-team/BLAKE3) for performance in implementations where it is available.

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

Clients should warn users when a content reference uses a mutable URI, as the content may have changed since the metadata was published and since any ratings were given. Immutable URIs are strongly preferred for content payloads. (Note that mutable URIs may be appropriate for the metadata's `id` field when it serves as a pointer to the current metadata version; that is their purpose. Content payload URIs should be immutable wherever possible.)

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

### 4.3 Content Identity

Some mechanisms in this specification need to know whether two metadata files refer to the **same content** — most importantly, whether a third-party introduction may have its ratings aggregated with an author-verified version of the content (Section 6.2, ratings.md §2.6). Content identity is confirmed only by evidence that cannot be silently changed after the fact. Two content references confirm the same content if any of the following holds:

- **Matching immutable URI.** Both are the same immutable URI (Section 4.1): the same IPFS content address (compared exactly — CIDs are case-sensitive), or magnet links naming the same BitTorrent infohash (compared case-insensitively, ignoring other parameters such as display name and trackers).
- **Matching hash.** Both carry a `hash` field with the same algorithm and the same digest, each compared case-insensitively. Hashes using different algorithms are never compared.
- **Identical inline content.** Both are `inline:` references whose `inline_content` is identical, compared exactly with no Unicode normalization (consistent with identity.md §4.2). Every inline reference has the same `uri`, so the text itself is the only possible evidence. To confirm identity between an inline reference and a non-inline one, the inline reference must carry an explicit `hash`.

A match between *mutable* URIs (HTTPS, IPNS) does **not** confirm identity on its own — the server can change what it serves at that address. A URI whose scheme is not recognized as immutable is treated as mutable.

Two metadata files confirm the same content if any reference in one confirms the same content as any reference in the other. A single match suffices because a file's references are mirrors of one content (Section 4).

These checks establish identity of the referenced content payload, not necessarily identity of the broader logical item across different edits or publications. A stable `id` and valid `previous` chain establish metadata version history; content identity evidence can establish that separate metadata files or introductions refer to the same particular content. Neither a matching author name nor a matching mutable URL is sufficient by itself.

A direct rating target that is an immutable content identifier can be compared against matching content references under these rules. A direct rating target that is only a mutable URL cannot be assumed to identify the same snapshot as a metadata version merely because the metadata file references that URL. Clients must not merge ratings across identifiers without sufficient identity evidence and authorization under ratings.md.

---

## 5. Version History and Integrity

### 5.1 Publishing a New Version

When the authorized signers publish a revised version of a metadata-described content item:

1. They produce a new metadata file with the same `id`, updated fields, a new `timestamp`, and a `previous` field pointing to the prior metadata version's identifier.
2. Every signer of the preceding version must sign the new metadata file. Additional signers may be included, and each additional signer must also sign it.
3. The new metadata file is published to its hosting substrate, obtaining a new metadata version identifier.
4. Where the stable `id` serves as a mutable pointer to the current metadata version, the pointer is updated to the new version.
5. The new metadata version is made available to peers through the applicable discovery and distribution mechanisms.

The set of signers is cumulative across a version history: every successor must include and be signed by every signer of its immediate predecessor. New signers may be added, but existing signers cannot be removed from the version history under this specification.

The signer requirement is independent of the `authors` array. The authorship claims may change in a successor version if the signers approve that change. An author who is not a signer does not need to approve a successor merely because they are listed as an author. A newly listed author is verified only if that identity also signs the version. A signer who is not listed as an author must continue signing successors even though they receive no authorship credit from that field.

This is an intentionally strict consensus rule. If the signers cannot agree on a successor, the existing version remains the last jointly authorized version. A subset may publish an independent content item with a new stable identifier and, where appropriate, a `parents` reference to the last jointly approved version. It must not publish a purported successor under the shared identifier while omitting any prior signer.

The protocol does not define multiple simultaneous canonical branches of one metadata version history. A version history follows a single canonical `previous` chain. Independent continuations by a subset of the signers are separate content items, not competing branches of the same history.

Prior metadata versions remain accessible at their original version identifiers as long as any peer retains them. Clients should not discard cached prior versions merely because a newer version exists.

### 5.2 Canonical Version History

The canonical version history of a metadata-described content item is the chain of metadata files sharing the same stable `id`, connected by their `previous` fields, and authorized under the signer-continuity rule in Section 5.1.

The history is constructed as follows:

1. Resolve the stable `id` to obtain the current metadata version where the identifier serves as a current-version pointer. (If the identifier is an external platform identifier that does not resolve to metadata, clients must discover metadata versions through the available hosting and distribution mechanisms; the stable identifier alone does not establish which metadata version is current.)
2. Starting from the current or otherwise selected metadata version, walk backwards through its `previous` links. Every file must claim the same `id`. The walk ends at a file the client does not yet have (which it should fetch, and may extend the history afterwards); at a file claiming a different `id` (not a version of this item, so its links are not followed); or at a file already visited (a cycle — impossible with content-addressed identifiers, but untrusted data can claim anything).
3. Verify every metadata file's signatures. Each signer listed in a successor version must include every signer from the immediately preceding version, and each of those prior signers must have a valid signature on the successor. A file that omits a prior signer or lacks that signer's valid signature is not an authorized successor.
4. The canonical version history is the authorized sequence of metadata versions on this chain, newest first. Files that fail the signer-continuity requirement are not valid successors, even if a mutable pointer or another file's `previous` field points to them.

The `authors` field does not determine whether a version is authorized to continue the history. That authority comes from the preceding version's signer set. The authorship status of each version is determined independently by comparing its `authors` and `signers` fields (Section 6.1).

A file discovered outside the canonical `previous` chain may still be relevant. For example, it may be a version signed by the authorized signer group that is no longer linked from the current version, or it may be a third-party introduction. Such files must be categorized separately rather than silently inserted into the canonical chain.

**Content with no author-verified metadata version.** A content item may have metadata published only by third parties, with no listed author signing any version. In that case, there is no author-verified metadata version history. A client may use a selected third-party introduction as an anchor for comparing other introductions, but that does not make the introducer an author or give the introduction's signer authority over an independently published author-verified metadata history. If an author later publishes metadata for the same content identifier and signs it as an author, that publication can establish an author-verified history of its own; it is not a successor to the third-party introduction unless the introduction's signers also approve it as such.

**Discovering anomalous files.** Any metadata file that claims the same `id` but is not in the canonical version history may be discovered through ratings, gossip, hosting indexes, or an endorsement list. Each such file should be categorized by its relationship to the verified authorship claims and signer history:

| Category | Characteristics | Treatment |
|----------|-----------------|-----------|
| **Canonical version** | On the authorized `previous` chain | Included in the canonical version history |
| **Memory-holed version** | Signed by the authorized signer group for the relevant history, but no longer linked from the current `previous` chain | Not in the canonical chain; ratings may still be included in the content aggregate under ratings.md §2.6 |
| **Third-party introduction** | Names one or more claimed authors but is not signed by those authors; signed by an introducer or other third party | Not in the author-verified chain; ratings may be included only when content identity is confirmed (Section 6.2) |
| **False claimant** | Claims the same stable identifier while naming authors incompatible with the verified authorship of the content | Excluded from the canonical content aggregate; may be shown separately and clearly flagged |

"False claimant" describes the claim, not the claimant's intent: a file may misattribute content through plagiarism, mistake, or an unattributed duplicate. The protocol does not determine intent. A false claimant's file remains identifiable as a separate metadata object, but it must not be treated as an authorized version of the content merely because it uses the same `id`.

Because a valid metadata file must have at least one signer, there is no unsigned-copy status. A copy that is not signed by its claimed authors is either a third-party introduction or another noncanonical metadata file, depending on its relationship to the known content and its authorship claims.

The key properties of this model:

- An author or publisher group cannot erase community response to a prior authorized version merely by publishing a successor that omits it from the `previous` chain; ratings of memory-holed versions may still count under ratings.md §2.6.
- A third party can describe and introduce external content without needing the original author's participation, but the metadata makes clear that the authorship attribution is unverified.
- A subset of a jointly signing group cannot silently take over the shared version history. Any independent continuation must have a distinct stable identifier.
- A content item can be rated without metadata, so failure to obtain an author signature or third-party introduction does not prevent it from participating in the rating graph.

Clients must:
- Build the canonical version history from the stable identifier and authorized `previous` chain where such a history is available.
- Verify every signature and the signer-continuity requirement.
- Collect noncanonical metadata files separately and categorize them according to this section.
- Display verified and unverified author claims distinctly.
- Display memory-holed versions and false claimants in version-history views, visually distinguished from canonical versions and from each other.

### 5.3 Aggregating Scores Across Metadata Versions

The rules for aggregating ratings across metadata versions of a content item — including deduplication by rater, treatment of memory-holed versions, and inclusion of confirmed third-party introductions — are specified in ratings.md §2.6, which is the authoritative location for all rating computation logic.

A rating issued directly against an external content identifier does not automatically become a rating of a metadata version that references that identifier. Cross-identifier aggregation requires sufficient content identity evidence under Section 4.3 and must follow ratings.md §2.6. The metadata file does not rewrite, replace, or merge the original rating records.

### 5.4 Disavowal

The authorized signers of a metadata version history who wish to disavow the content may publish a new version with a `subject` such as `"[retracted]"` and an empty or minimal `content` array.

This does not delete prior versions — content-addressed storage is immutable — but records the signers' explicit disavowal in the version history and signals to clients that they no longer endorse the content. A disavowal version must be signed by every signer of the preceding version, like any other successor.

A metadata disavowal is not itself a rating record. Any author or signer wishing to express a negative rating of the content must issue an ordinary rating under ratings.md. Metadata publication does not automatically create or change ratings.

---

## 6. Authorship, Signers, and Third-Party Introductions

### 6.1 Distinguishing Authors and Signers

The `authors` and `signers` fields make two different claims:

- **`authors`** identifies the people or identities claimed to have created the content.
- **`signers`** identifies the people or identities that cryptographically endorse this metadata version and have authority over its continuation.

These roles often overlap, but they are not interchangeable.

A listed author is **verified for that metadata version** when a valid signature in `signers` belongs to the same identity. A listed author without a matching signature is an **unverified attribution**. A signer who is not listed as an author is an additional endorser or publisher, not an author by virtue of signing.

Clients should display these distinctions clearly and, where there are multiple authors, show verification status for each author individually. For example:

| Relationship | Meaning |
|--------------|---------|
| Listed as an author and has a valid matching signature | Author-verified for this version |
| Listed as an author but has no matching signature | Unverified attribution |
| Has a valid signature but is not listed as an author | Signer or endorser; not credited as an author |
| Neither listed as an author nor a signer | No authorship or signing claim is made |

A signature verifies that an identity endorsed the metadata as signed. It does not independently establish legal ownership, originality, or the factual truth of every claim made about the content.

The signer set also determines version-continuation authority. Every signer must sign every successor version, regardless of whether they are listed as an author. Authors who are not signers do not acquire that authority merely through attribution.

### 6.2 Third-Party Introductions

A third-party introduction is a metadata file that describes external content and names its claimed author or authors, but is signed by someone other than those authors. This is a legitimate and expected way for external content — such as [Bluesky](https://bsky.social) posts, web articles, or other platform content — to be described and introduced into neusnet.

Third-party introductions are optional. A user can rate the external content directly using its identifier without any metadata file or introduction.

A third-party introduction is not part of an author-verified version history merely because it names the same `id` or claimed authors. Its signer or signers endorse that introduction and control its own successor versions under Section 5.1. They do not thereby become authors, nor do they gain authority over an independently published author-verified history for the content.

The ratings of a third-party introduction may nonetheless be included in the aggregate score for the content when content identity is confirmed (Section 4.3) against an author-verified version. The full aggregation rules are specified in ratings.md §2.6.

This content-matching aggregation applies only to introductions whose authorship claims are compatible with the author-verified content. It does not apply to false claimants, even if their content happens to match. An introduction is confirmed against an author-verified version, or, when no author-verified version exists, against a selected anchor introduction. One introduction cannot vouch for another.

When an author later publishes their own author-verified metadata for the same content identifier, clients should:
- Recognize the new author-verified metadata history independently of the introducer's metadata history.
- Aggregate ratings from prior third-party introductions of the same content only when content identity is confirmed, per ratings.md §2.6.
- Display clearly which ratings were given to introductions and which were given to author-verified versions.
- Avoid treating the introducer's signers as members of the author's version-continuation group unless the author explicitly includes them in a jointly signed version history.

### 6.3 External Content and Bridging

Any content originating on another platform or elsewhere on the web may participate in the neusnet rating graph directly. A user may issue a rating whose target is the content's own identifier — for example, its URL, platform-native identifier, content hash, or another identifier supported by the client.

No metadata file is required. In particular:
- A user does not need to publish a neusnet post in order to have external content rated.
- A third party does not need to create an introduction before someone can rate external content.
- The original author does not need to join neusnet or sign anything for users to rate the content.
- A client may rate content it can identify and retrieve even if it cannot construct or verify a metadata file for it.

Clients must use `target_type: "content"` for ratings of content identifiers, as specified in ratings.md. The identifier is treated as the content target; its interpretation and retrieval depend on the identifier scheme and the capabilities of the client.

For external content, a metadata file can optionally provide additional structure:
- `id` may be the platform's native stable identifier or a canonical URL for the external item.
- `authors` may name the original author or authors using their available platform or neusnet identities.
- `signers` identifies the introducer or other publisher endorsing the metadata file.
- `content` references should include the original content location and, where possible, an immutable reference or content hash.
- `parents` may record the external item's place in a conversation or other content graph.

For bridged content:
- The metadata file should be signed by the introducer if the original author does not sign it.
- The `authors` field should name the original author or authors when they can be identified, while leaving them unverified unless their signatures are present.
- A platform-scoped identifier may be used for an author who has no neusnet identity, provided the client can resolve or display that identifier meaningfully.
- The `content` array should include a URI pointing to the original content location.

A bridge or introduction enriches the information available to clients; it does not create the underlying content's eligibility for rating. Clients must not infer that two different target identifiers refer to the same content merely because a bridge associates them. Content identity and cross-identifier rating aggregation remain subject to Section 4.3 and ratings.md §2.6.

---

## 7. Open Questions

**7.1 Third-party attestation scope.** The signature mechanism establishes which identities endorsed a metadata file, but the precise claims made by a third-party introduction could be specified more narrowly. For example, does the introducer attest simply that the metadata file accurately describes the content, or specifically that they retrieved the content at a given URI at a given timestamp and observed a particular hash? A more precise attestation schema, possibly including a content hash snapshot, would strengthen the integrity guarantees of the introduction mechanism and make content identity confirmation (Section 4.3) more robust.

---

## Appendix A: Minimal Valid Metadata File

A top-level content item with short inline text, one verified author, and no subject or parents:

```json
{
  "neusnet_version": 1,
  "type":        "content",
  "id":          "ipns://k51qzi5uqu5dh6lfh0....",
  "authors":     ["nid1abc123..."],
  "signers":     [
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

## Appendix B: Full-Featured Metadata File

A reply content item with redundant content references, edit history, summary, and multiple authors and signers:

```json
{
  "neusnet_version": 1,
  "type":        "content",
  "id":          "ipns://k51qzi5uqu5dh6lfh1....",
  "authors":     [
    "nid1abc123...",
    "nid1def456..."
  ],
  "signers":     [
    {
      "signer":    "nid1abc123...",
      "signature": "sig1abc..."
    },
    {
      "signer":    "nid1def456...",
      "signature": "sig1def..."
    }
  ],
  "subject":     "Re: The case for decentralized moderation",
  "summary":     "A counterargument focusing on the cold-start problem and Sybil resistance.",
  "content":     [
    {
      "uri":       "ipfs://bafybeig...",
      "mime_type": "text/html",
      "size":      142080,
      "hash":      "sha256:9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08"
    },
    {
      "uri":       "https://example.com/posts/counterargument.html",
      "mime_type": "text/html",
      "hash":      "sha256:9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08"
    }
  ],
  "parents":     ["<version identifier of parent content>"],
  "previous":    "<version identifier of prior metadata version>",
  "timestamp":   1740003600
}
```

Both listed authors have signed the metadata version, so both are verified authors for this version. Both signers must sign every successor version. If either signer cannot agree to a successor, the shared version history cannot continue under this identifier.

## Appendix C: Multi-Parent Synthesis Reply

A content item replying jointly to two prior items by different authors — for example, summarizing and reconciling the positions of two interlocutors in a conversation:

```json
{
  "neusnet_version": 1,
  "type":      "content",
  "id":        "ipns://k51qzi5uqu5dh6lfh1....",
  "authors":   ["nid1F3sAqQpLzFtKmVbRwXcNyHjDgEoIuPe..."],
  "signers":   [
    {
      "signer":    "nid1F3sAqQpLzFtKmVbRwXcNyHjDgEoIuPe...",
      "signature": "sig1abc..."
    }
  ],
  "subject":   "Re: The moderation debate — a synthesis",
  "summary":   "Both positions share more ground than the disagreement suggests.",
  "content":   [
    {
      "uri":            "inline:",
      "mime_type":      "text/plain",
      "inline_content": "You're both closer than you think. Alice's Sybil-resistance concern and Bob's cold-start concern are two sides of the same tradeoff..."
    }
  ],
  "parents":   [
    "ipfs://bafybeig.../version/abc",
    "at://did:plc:xyz.../app.bsky.feed.post/def"
  ],
  "timestamp": 1740003800
}
```

This content item has two entries in `parents`, one for each item it is directly responding to. One parent is referenced by a metadata version identifier; the other is referenced directly by its platform-native content identifier. Clients traversing the discussion graph should display this item as a reply to both, rather than forcing a choice of a single parent.

## Appendix D: Third-Party-Introduced External Content

A Bluesky post introduced to neusnet by a third party, signed by the introducer rather than the original author. The `authors` field names the original poster, but that identity does not appear in `signers`, so the authorship attribution is unverified. The introducer's signature verifies only that the introducer endorsed this metadata file; it does not verify the claimed authorship.

```json
{
  "neusnet_version": 1,
  "type":        "content",
  "id":          "at://did:plc:abc123.../app.bsky.feed.post/xyz",
  "authors":     ["at://did:plc:abc123..."],
  "signers":     [
    {
      "signer":    "nid1introducer...",
      "signature": "sig_of_introducer..."
    }
  ],
  "subject":     "Interesting thread on trust graphs",
  "content":     [
    {
      "uri":       "https://bsky.app/profile/abc123.bsky.social/post/xyz",
      "mime_type": "text/html"
    }
  ],
  "timestamp":   1740007200
}
```

The original content can be rated directly using its AT URI even without this metadata file. The introduction supplies optional structure and a verifiable record of who published the metadata, while leaving the original author's attribution unverified.