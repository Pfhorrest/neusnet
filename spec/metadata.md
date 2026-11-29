# neusnet Specification Layer 2: Content Metadata

*Working draft — design phase*

This document specifies the neusnet content metadata format — the atomic unit of a neusnet post. It is a companion to [README.md](../README.md) (overview and motivation), [ratings.md](ratings.md) (Layer 1: Rating Protocol), [identity.md](identity.md) (Layer 3: Identity), [hosting.md](hosting.md) (Layer 4: Content Hosting and Distribution), and [client-recommendations.md](client-recommendations.md) (client implementation recommendations).

The examples in this document use [IPFS](https://ipfs.tech)/IPNS terminology (CIDs, IPNS names) as the reference implementation. All concepts generalize to other hosting substrates; see Section 2 for the abstract model, and identity.md §2.1 for identity substrates other than native neusnet keypairs.

---

## 1. Purpose and Role

Every neusnet post is represented by a small **metadata file**: a JSON document identifying the post, its author, its place in the conversation graph, and where its content can be retrieved. The metadata file is designed to be lightweight enough that clients can retrieve and index many of them cheaply, deferring retrieval of actual content payloads until the user chooses to read a post.

The metadata file is the object that gets pinned, gossiped, and indexed. Content payloads — text, images, audio, video, and other media — live separately, referenced by the metadata file but not embedded in it (except for short inline text, as described in Section 4).

Categorizations and evaluations of posts are expressed through rating records, not through fields in the metadata file. This keeps the metadata focused on identifying and describing the post, while allowing its categories and evaluations to be supplied independently by its author and other users. See ratings.md for the rating format and inference rules.

The `author` field records authorship and provenance. It does not by itself create a rating or an automatic graph relationship between the author and the post. An author may publish a completely unrated post; any ratings they issue for their own post are separate, ordinary rating records (ratings.md §3.5).

---

## 2. Identifiers: Stable ID and Version Identifier

Every neusnet post has two distinct identifiers serving different purposes.

**The stable identifier** (`id`) is an author-controlled address that persists across all edits. It is the anchor of a post's identity over its lifetime. The stable identifier:

- Is declared once at first publication and never changes across versions.
- Is what clients navigate to in order to find the current version of a post.
- Is the anchor from which canonical version history is constructed (see Section 5).

**The version identifier** is the content-addressed identifier of a specific metadata file — for example, an IPFS CID on IPFS-based deployments, or an equivalent immutable identifier on other substrates. The version identifier:

- Changes with every edit, uniquely identifying each revision.
- Is what rating records reference as their `target`, with `target_type` set to `post` (ratings.md §2.1). This permanently records which exact version of a post was rated.
- Is what `parents` fields in reply posts reference, recording which exact version(s) were being replied to.
- Is what `previous` fields reference to form the version chain.

Clients aggregate ratings across the versions of a post by building its canonical version history from the stable `id` (see Section 5.2) and then combining the ratings of the versions in that history, deduplicated by rater and destination (ratings.md §2.6).

### 2.1 Stable Identifier Forms

The stable identifier may take different forms depending on the hosting substrate:

| Substrate | Stable identifier form |
|-----------|----------------------|
| IPFS/IPNS | IPNS name (e.g. `ipns://k51qzi5...`) |
| [AT Protocol](https://atproto.com) | AT URI (e.g. `at://did:plc:abc.../app.bsky.feed.post/xyz`) |
| [Nostr](https://nostr.com) | Replaceable event identifier |
| HTTP | A canonical URL the author demonstrably controls |
| Other | Any stable, author-controlled address |

The stable identifier must be genuinely author-controlled: the author must be able to update what it points to, and no other party should be able to do so. This property is what makes the canonical version history trustworthy (see Section 5.2).

---

## 3. Metadata File Schema

A metadata file is a JSON object. Fields marked **required** must be present in every valid metadata file. Fields marked **optional** may be omitted, subject to the conditions described below.

```json
{
  "neusnet_version": 1,
  "type":           "post",
  "id":             "<stable identifier>",
  "author":         "<user identifier>",
  "signer":         "<user identifier of a third-party signer>",
  "subject":        "<string>",
  "summary":        "<string>",
  "content":        [ <content-reference>, "..." ],
  "parents":        [ "<version identifier of parent post>", "..." ],
  "previous":       "<version identifier of previous version of this post>",
  "timestamp":      <unix timestamp, integer seconds>,
  "signature":      "<cryptographic signature>"
}
```

### Required Fields

**`neusnet_version`** — integer. The version of the neusnet metadata format this file conforms to. Must be `1` for files conforming to this specification. Clients encountering an unrecognized version number should treat the file as opaque and not attempt to interpret it.

**`type`** — string. Must be `"post"`. Distinguishes post metadata files from identity documents and other neusnet JSON objects.

**`id`** — string. The stable identifier for this post (see Section 2). Must be present in every version of the post and must not change between versions.

**`author`** — string. The identifier of the person or account to whom the post is attributed (see identity.md). It must be present in author-signed and third-party-attested metadata files. It may be omitted only for unsigned bridged posts that have no author attribution.

For author-signed metadata, the `author` identifies the signer. For third-party-attested metadata, it identifies the claimed original author, while `signer` identifies the introducer who signed the metadata file. The distinction is important: the author is the person to whom the content is attributed, whereas the signer is the party who cryptographically attests to this particular metadata file.

**`content`** — array of one or more content reference objects (see Section 4). Must contain at least one entry.

**`timestamp`** — integer. Unix timestamp (seconds since epoch) of when this version was published.

### Optional Fields

**`signer`** — string. The user identifier of the party whose key produced the metadata file's `signature`, when that party is not the named `author`.

For ordinary author-signed metadata, this field may be omitted; when omitted, the signer is assumed to be the `author`. It may also be explicitly included with the same identifier as `author`.

For third-party-attested metadata, this field is required and must identify the introducer or other third party who signed the file. It must differ from `author`. The signature must verify against the identity identified by `signer`.

If `signature` is absent, `signer` must also be absent. An unsigned metadata file cannot make a cryptographic claim about who signed it.

**`subject`** — string. A short human-readable title. Analogous to an HTML document's `<title>`. Recommended for top-level posts and link aggregation posts; may be omitted for short replies where the content speaks for itself.

**`summary`** — string. A short human-readable excerpt or description for feed previews. Analogous to an HTML `<meta name="description">`. Recommended when content is a long document or an external URL. May be omitted when inline content is present and short enough to display directly.

At least one of `subject`, `summary`, or short inline content should be present so clients have something to display in feed views without fetching the full payload. This is a client recommendation, not a protocol requirement.

**`parents`** — array of strings. Optional; omitted or empty for top-level posts. The version identifiers of the metadata files of the posts this post is replying to. Each reference is to the specific version being replied to, not the stable identifier — permanently recording the exact content the reply was responding to.

A post may have more than one parent. This is the normal and expected way to represent a reply that directly addresses multiple prior posts at once — for example, a post synthesizing or contrasting the positions of several interlocutors in a conversation, or a reply directed jointly at two branches of a discussion that had diverged. Clients should treat the discussion structure formed by `parents` references as a directed graph rather than a tree: a post may have multiple parents, and a single post may in turn be the parent of many replies. Clients rendering threaded views should account for a post appearing under more than one parent, rather than assuming each post has exactly one place in a single hierarchy.

**`previous`** — string. The version identifier of the immediately preceding version of this post's own metadata file. Omitted in the first published version. Forms a backwards-linked chain that clients can traverse to reconstruct version history. On hosting substrates with native versioning (e.g. IPFS/IPNS), this field is redundant but included for clients that do not query native version history. On substrates without native versioning, this field is the primary mechanism for version chain traversal.

**`signature`** — string. Cryptographic signature over all other fields in JCS canonical form ([RFC 8785](https://www.rfc-editor.org/rfc/rfc8785): keys sorted, no insignificant whitespace). For author-signed metadata, it uses the author's private key. For third-party-attested metadata, it uses the private key corresponding to `signer`. The `signer` field, when present, is included in the signed data so that the claimed signer cannot be changed without invalidating the signature. Unsigned posts are permitted in limited circumstances (see Section 6); unsigned posts must omit this field entirely rather than including an empty or null value.

### Field Length Guidance

No hard limits are specified at the protocol level for subject length, summary length, or inline content length. These are intentionally left as client implementation decisions — different clients may serve different contexts (mobile, desktop, archival, lightweight readers) with legitimately different constraints. Clients may truncate fields for display and may decline to propagate metadata files they consider excessively large.

As informal guidance: `subject` is analogous to an email subject line or HTML `<title>` and works best under 200 characters; `summary` is analogous to a meta description and works best under 500 characters. These are recommendations for authors and client implementors, not protocol requirements.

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

**`hash`** — string. Optional but strongly recommended when `uri` is a mutable or non-content-addressed reference (HTTPS, IPNS, etc.). A cryptographic digest of the content payload, expressed as `algorithm:hexdigest` (e.g. `sha256:abc123...`, `blake3:def456...`). Serves two purposes: integrity verification (confirming that retrieved content matches what the author published) and content identity confirmation across posts (Section 4.3), which enables the aggregation described in Section 6.2 even when immutable URIs are not used. For IPFS CID references, this field is redundant but may be included for cross-substrate compatibility. Recommended algorithm: SHA-256 for broad interoperability; [BLAKE3](https://github.com/BLAKE3-team/BLAKE3) for performance in implementations where it is available.

**`inline_content`** — string. Present only when `uri` is `inline:` (see Section 4.2).

### 4.1 URI Types and Mutability

Content URIs fall into two categories with importantly different trust properties:

**Immutable URIs** — the content at this URI is permanently fixed and cannot be changed after publication. The URI is typically a content-addressed hash of the content itself.

| URI form | Example |
|----------|---------|
| IPFS CID | `ipfs://bafybeig...` |
| Inline marker | `inline:` |
| [BitTorrent](https://www.bittorrent.org) magnet | `magnet:?xt=urn:btih:...` |

**Mutable URIs** — the content at this URI may change after publication. The author (or a server operator) may alter what is served at this address without any record of the change in the neusnet metadata file.

| URI form | Example | Notes |
|----------|---------|-------|
| IPNS name | `ipns://k51qzi5...` | Mutable IPFS pointer |
| HTTPS URL | `https://example.com/post` | Server-controlled |
| Other HTTP | `http://...` | Server-controlled |

This list is not exhaustive; other URI schemes may be used as neusnet deployments evolve.

Clients should warn users when a content reference uses a mutable URI, as the content may have changed since the post was published and since any ratings were given. Immutable URIs are strongly preferred for content payloads. (Note that mutable URIs are appropriate and expected for the post's `id` field — that is their purpose — but content payload URIs should be immutable wherever possible.)

### 4.2 Inline Content

For short text posts, content may be embedded directly in the metadata file by setting `uri` to `inline:` and including an `inline_content` field:

```json
{
  "uri":            "inline:",
  "mime_type":      "text/plain",
  "inline_content": "The actual text of the post goes here."
}
```

Inline content eliminates a separate content fetch for short posts. There is no hard size limit in the protocol; clients may apply their own limits and may decline to display or propagate metadata files they consider excessively large.

---

### 4.3 Content Identity

Some mechanisms in this specification need to know whether two metadata files refer to the **same content** — most importantly, whether a third-party introduction may have its ratings aggregated with the author's own version (Section 6.2, ratings.md §2.6). Content identity is confirmed only by evidence that cannot be silently changed after the fact. Two content references confirm the same content if any of the following holds:

- **Matching immutable URI.** Both are the same immutable URI (Section 4.1): the same IPFS content address (compared exactly — CIDs are case-sensitive), or magnet links naming the same BitTorrent infohash (compared case-insensitively, ignoring other parameters such as display name and trackers).
- **Matching hash.** Both carry a `hash` field with the same algorithm and the same digest, each compared case-insensitively. Hashes using different algorithms are never compared.
- **Identical inline content.** Both are `inline:` references whose `inline_content` is identical, compared exactly with no Unicode normalization (consistent with identity.md §4.2). Every inline reference has the same `uri`, so the text itself is the only possible evidence. To confirm identity between an inline reference and a non-inline one, the inline reference must carry an explicit `hash`.

A match between *mutable* URIs (HTTPS, IPNS) does **not** confirm identity on its own — the server can change what it serves at that address. A URI whose scheme is not recognized as immutable is treated as mutable.

Two metadata files confirm the same content if any reference in one confirms the same content as any reference in the other. A single match suffices because a file's references are mirrors of one content (Section 4).

---

## 5. Version History and Integrity

### 5.1 Publishing an Edit

When an author publishes a revised version of a post:

1. They produce a new metadata file with the same `id`, updated fields, a new `timestamp`, and a `previous` field pointing to the prior version's identifier.
2. They sign the new metadata file with their author key.
3. They publish it to their hosting substrate, obtaining a new version identifier.
4. They update their stable `id` pointer to the new version.

Prior versions remain accessible at their original version identifiers as long as any peer retains them. Clients should not discard cached prior versions merely because a newer version exists.

Publishing or editing a metadata file does not automatically create or update any rating. If the author wishes to rate their own post, they issue a separate rating record targeting the relevant version. The rating record is subject to the ordinary supersession and aggregation rules in ratings.md; authorship itself does not create a graph relationship.

### 5.2 Canonical Version History

The canonical version history of a post is scoped to a single author. Its inputs are the stable `id`; what that `id` currently resolves to (the **current version** — resolution itself is the hosting layer's job, see hosting.md); and the set of metadata files the client knows of, each keyed by its version identifier.

A metadata file is **author-signed** if its signature verifies against the identity identified by its `author` field. For this purpose, `signer` identifies the signing identity when present; when `signer` is omitted, the `author` is the signer. Thus, a valid file whose `signer` differs from `author` is not author-signed, even though it is cryptographically signed. (For native `nid1` identifiers this is a direct Ed25519 check; for other identity substrates, per identity.md §2.1, verification follows that substrate's rules.)

The history is constructed as follows:

1. Resolve the stable `id` to obtain the current version's metadata file. (If the file's own `id` differs from the one resolved, the pointer and the file disagree and there is no history to build.)
2. Walk backwards from the current version through its `previous` links, visiting each metadata file that claims this `id`. The walk ends at a file the client does not yet have (which it should fetch, and may extend the history afterwards); at a file claiming a different `id` (not a version of this post, so its links are not followed); or at a file already visited (a cycle — impossible with content-addressed identifiers, but untrusted data can claim anything).
3. Identify the **canonical author**: the `author` of the first author-signed version on this walk, beginning with the current version itself. If no version on the walk is author-signed, the post has no canonical author and no canonical history (see below).
4. The **canonical version history** is the author-signed versions on the walk whose `author` is the canonical author, newest first. Other versions on the walk are skipped, *but the walk continues through them*, so a third-party introduction or unrelated file in the middle of a chain does not truncate the author's own history. Versions signed by any other key are excluded regardless of their `id` or content.

**Posts with no canonical author.** A bridged post whose author has not joined neusnet (Section 6.3) has no author-signed version and therefore no canonical history. The current version then acts as the **anchor**: it is not anomalous, and other files are categorized and content identity is confirmed relative to it. The **claimed author** is the canonical author when one exists, and otherwise the `author` of the current version (if it names one).

**Discovering anomalous files.** Any metadata file that claims the `id` but is not in the canonical version history (and is not the anchor) is **anomalous**. This specification does not say how a client comes to know of such files; typically they turn up as the `target` of a rating record, or via gossip or an endorsement list, and the client fetches them. Each is categorized by comparing its `author` field with the claimed author, and by verifying its signature (if any):

| Category | Author field | Signature and signer | Treatment |
|----------|-------------|----------------------|-----------|
| **Canonical version** | Canonical author | Valid signature by canonical author | In history; ratings included in aggregate |
| **Memory-holed version** | Claimed author | Valid signature by claimed author | Not in chain (skipped by `previous`); ratings still included in aggregate |
| **Third-party introduction** | Claimed author | Valid signature by a different signer | Not in chain; ratings aggregate if content identity is confirmed (Section 6.2) |
| **Unsigned copy** | Claimed author | No signature | Not in chain; treated like a third-party introduction — ratings aggregate if content identity is confirmed |
| **False claimant** | A different author, or none | Any valid signature, or no signature | Excluded from aggregate; shown only if directly linked, clearly flagged |

A file with a present but invalid signature is invalid metadata and must not be accepted as a valid author-signed version, introduction, or copy.

"False claimant" describes the *claim*, not the claimant's intent: a file naming a different author — or no author — for an `id` that belongs to someone else is categorized the same way whether it is plagiarism, a mistake, or an unattributed duplicate, because the protocol cannot tell them apart. How it is signed does not change this: a rival signing as themselves is the clearest case, but an introducer attributing the post to someone else conflicts with the canonical author just as much.

The `signer` field identifies the party making a third-party attestation. Whether to trust or credit that introducer depends on the client's treatment of that identity and its ratings; the mere existence of a valid signature does not establish that the introduction's content attribution is accurate.

The key properties of this model:

- An author cannot erase community response to their own words by memory-holing a version — those ratings still count.
- A plagiarist who posts someone else's content under a different author identity gains affinity only from ratings explicitly given to their version. This is a social problem the protocol cannot fully solve, but the protocol does not amplify it: the true author's canonical history is unaffected by the plagiarist's post.
- Third-party introductions (where the `author` names the true author but the signer is an introducer) are a legitimate and expected pattern, not fraud, and are handled separately in Section 6.

Clients must:

- Build the canonical version history as the primary record for any post.
- Collect anomalous posts separately and categorize them per the table above.
- Verify lazily that any directly-linked post appears in the canonical version history of its claimed `id`, and flag it clearly if it does not.
- Display memory-holed versions and false claimants in version history views, but visually distinguished from canonical versions and from each other.

### 5.3 Aggregating Scores Across Versions

The rules for aggregating ratings across versions of a post — including deduplication by rater and destination, treatment of memory-holed versions, and inclusion of third-party introduction ratings — are specified in ratings.md §2.6, which is the authoritative location for all rating computation logic.

### 5.4 Disavowal

An author who wishes to disavow a post may publish a new version with a `subject` of `"[retracted]"`, a minimal valid `content` array (for example, one `inline:` reference containing an empty string), and a `previous` field pointing to the prior version. This does not delete prior versions — content-addressed storage is immutable — but records the author's explicit disavowal in the canonical version chain and signals to clients that the author no longer endorses the content.

To express a general graph-level disavowal as well, the author may separately issue a `-1` rating of the new version in the root category (`destination: ""`). This is an ordinary rating record, not a field in the metadata file. It contributes negative evidence to the post's global visibility aggregate according to ratings.md.

---

## 6. Unsigned and Bridged Posts

### 6.1 Trust Levels

Every metadata file has a trust level determined by the relationship between its `author` field, its `signer` field (if present), and its `signature`:

| Status | Condition | Meaning |
|--------|-----------|---------|
| **Author-verified** | Signature verifies against `author` (with `signer` omitted or equal to `author`) | The named author cryptographically attests to this metadata file |
| **Third-party attested** | `author` names the attributed author; `signer` identifies a different party; signature verifies against `signer` | An introducer cryptographically attests to this metadata file; authorship is attributed but unverified |
| **Unverified** | No `signature` field and no `signer` field | No cryptographic attestation of any kind |

Clients must display trust level visibly and consistently. Author-verified posts are the default expected form. Third-party attested and unverified posts should carry clear indicators.

A metadata file with an invalid signature is not merely unverified; it is invalid and must be rejected.

### 6.2 Third-Party Introductions

A third-party introduction is a metadata file where the `author` field names the true author of the content but the `signature` is from a different party, identified by `signer`. This is a legitimate and expected pattern — it is how external content ([Bluesky](https://bsky.social) posts, web articles, etc.) enters the neusnet graph before or instead of the original author posting it themselves.

Third-party introductions are not part of any post's canonical version history (Section 5.2), since they are not signed by the canonical author. Their ratings may nonetheless be included in the aggregate score for a post when content identity is confirmed (Section 4.3: matching immutable URIs, hash fields, or identical inline content) between the introduction and an author-signed version of the post — the full aggregation rules are specified in ratings.md §2.6.

This content-matching aggregation applies only to third-party introductions — and to unsigned copies (Section 5.2), which are treated the same way — where the `author` field names the claimed author. It does not apply to false claimants (a different author, or none, is named), however they are signed, even if their content happens to match. An introduction is confirmed only against an author-signed version of the post (or, for a post with no author-signed version, the anchor); one introduction cannot vouch for another.

A signature establishes who created and signed the introduction's metadata, not whether the content attribution is correct. Client trust in the introducer and confirmation of content identity are separate considerations.

When the original author later publishes their own author-verified post for the same `id`, clients should:

- Promote that post to canonical status.
- Aggregate ratings from any prior third-party introductions of the same content, per ratings.md §2.6.
- Display clearly which ratings came from the introduction period and which from after author verification.

The `author` field is attribution and provenance, not an automatic graph relationship. Ratings of a post do not automatically become ratings of its named author. The author may independently rate their own post, but that is an ordinary rating record and has no special status beyond its rater, target, and destination.

### 6.3 Bridged Posts

Posts originating on other platforms participate in the neusnet graph through third-party introductions or, preferably, through the original author publishing their own author-verified metadata file.

For bridged posts:

- The `id` field should be the platform's native stable identifier (e.g. an AT Protocol URI, a canonical URL the author demonstrably controls).
- The `author` field should name the original author. If the author has a neusnet identity, use their neusnet user identifier. If not, a platform-scoped identifier (e.g. `at://did:plc:abc123`) may be used as an attribution hint, with the understanding that this does not establish a verified neusnet identity or an author-signed post.
- The metadata file should be signed by the introducer, with the introducer's identifier in `signer`, making it third-party attested.
- The `content` array should include a URI pointing to the original content location.

When a bridged post's original author establishes a neusnet identity, they may publish their own author-verified metadata file for the same `id`. Clients should prefer author-verified metadata files over third-party-attested ones for the same `id`.

---

## 7. Open Questions

**7.1 Third-party attestation scope.** A third-party introducer's signature covers the metadata file's fields, including its claimed author, content references, and timestamp. However, the semantic claim being made by the attestation could be more precisely specified. For example, does the introducer assert only that they created this metadata record, that they retrieved the content from the referenced URI at the stated time, or that they also verified particular content bytes or a hash? A more precise attestation convention, possibly including a content hash snapshot or retrieval timestamp, would strengthen the integrity guarantees of introductions and make content identity confirmation (Section 6.2) more robust.

---

## Appendix A: Minimal Valid Metadata File

A top-level post with short inline text and no subject:

```json
{
  "neusnet_version": 1,
  "type":        "post",
  "id":          "ipns://k51qzi5uqu5dh6lfh0....",
  "author":      "npub1abc123...",
  "content":     [
    {
      "uri":            "inline:",
      "mime_type":      "text/plain",
      "inline_content": "Hello, neusnet."
    }
  ],
  "timestamp":   1740000000,
  "signature":   "sig1abc..."
}
```

## Appendix B: Full-Featured Metadata File

A reply post with redundant content references, edit history, and summary:

```json
{
  "neusnet_version": 1,
  "type":        "post",
  "id":          "ipns://k51qzi5uqu5dh6lfh0....",
  "author":      "npub1abc123...",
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
  "parents":     ["<version identifier of parent post>"],
  "previous":    "<version identifier of prior version of this post>",
  "timestamp":   1740003600,
  "signature":   "sig1abc..."
}
```

## Appendix C: Multi-Parent Synthesis Reply

A post replying jointly to two prior posts by different authors — for example, summarizing and reconciling the positions of two interlocutors in a conversation:

```json
{
  "neusnet_version": 1,
  "type":      "post",
  "id":        "ipns://k51qzi5uqu5dh6lfh1....",
  "author":    "nid1F3sAqQpLzFtKmVbRwXcNyHjDgEoIuPe...",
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
    "ipns://k51qzi5uqu5dh6lfh0.../version/abc",
    "ipns://k51qzi5uqu5dh6lfh2.../version/def"
  ],
  "timestamp": 1740003800,
  "signature": "sig1abc..."
}
```

This post has two entries in `parents`, one for each post it is directly responding to. Clients traversing the discussion graph should display this post as a reply to both, rather than forcing a choice of a single parent.

## Appendix D: Third-Party-Attested Bridged Post

A Bluesky post introduced to neusnet by a third party, signed by the introducer rather than the original author — per §6.3, this is the preferred form for a bridged post (over a genuinely unsigned one), and per §6.1's trust-level table it is **third-party attested**, not unverified: `author` names the original poster, while `signer` identifies the introducer whose signature is included:

```json
{
  "neusnet_version": 1,
  "type":        "post",
  "id":          "at://did:plc:abc123.../app.bsky.feed.post/xyz",
  "author":      "at://did:plc:abc123...",
  "signer":      "nid1IntroducerPublicKey...",
  "subject":     "Interesting thread on trust graphs",
  "content":     [
    {
      "uri":       "https://bsky.app/profile/abc123.bsky.social/post/xyz",
      "mime_type": "text/html"
    }
  ],
  "timestamp":   1740007200,
  "signature":   "sig_of_introducer..."
}
```
