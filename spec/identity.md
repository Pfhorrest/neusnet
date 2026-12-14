# Neusnet Specification: Identity

*Working draft — design phase*

This document specifies the Neusnet identity model: how users are identified, how their signatures are verified, and how identity persists, rotates, and optionally presents itself to other users. It is a companion to [README.md](../README.md) (overview and motivation), [reviews.md](reviews.md) (Review Protocol), [hosting.md](hosting.md) (Content Hosting and Distribution), and [client-recommendations.md](../client-recommendations.md) (client implementation recommendations).

---

## 1. Design Principles

Identity in Neusnet is built on three principles:

**Minimum viable identity is a verifiable credential.** A user who generates an [Ed25519](https://ed25519.cr.yp.to) keypair and never publishes anything else has a valid native Neusnet identity. No registration, username database, or central authority is required. The public key is the identifier; the private key is the credential.

**Richer identity is optional and user-controlled.** Users may publish a hosted identity document containing a display name, avatar, profile text, and links to other accounts. This is a convenience layer on top of the identity credential, not a requirement.

**Multiple identities are supported.** A user may maintain any number of independent identities — one for professional discourse, one for personal use, one for a specific community. Whether and how to link these identities is entirely at the user's discretion. The protocol provides a voluntary linking mechanism but does not require or encourage it.

An identity is distinct from the content and reviews associated with it. A review is signed by its reviewer, and the review's target may be content, a user, or a category. Knowing who controls an external content account can help clients attribute content to its operator, but it does not turn a review of that content into a review of the operator.

Identity continuity, voluntary identity linking, and proxy-operator relationships are also distinct concepts:

- **Key rotation** establishes continuity between successive credentials for one logical identity.
- **Voluntary linking** lets users declare that multiple otherwise independent identities belong to them.
- **Proxy operation** identifies an automated identity acting on behalf of another identity without merging the two.

These relationships have different implications for signature verification, presentation, and trust-graph computation.

---

## 2. User Identifiers

A native Neusnet user identifier is the **Base58-encoded Ed25519 public key** of the user's keypair, prefixed with `nid1` to namespace it from other Base58-encoded identifiers. The Base58 encoding uses Bitcoin's alphabet (`123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz`):

```text
nid1<Base58-encoded 32-byte Ed25519 public key>
```

Example:

```text
nid1F3sAqQpLzFtKmVbRwXcNyHjDgEoIuPe...
```

The identifier:

- Appears in the `reviewer` field of review records.
- Appears in the `id` field of the user's identity document.
- May appear in the `target` field of a review whose `target_type` is `"user"`.
- Is the stable handle by which other users recognize and review the person or entity.
- Is derived entirely from the public key — no registration or allocation is required.

The identifier is self-authenticating: for native identities, a client can obtain the public key directly from the identifier and use it to verify signatures without first retrieving an identity document.

Display names are not unique and must never be used as primary identifiers in client interfaces. Clients should display the user identifier alongside or below the display name wherever impersonation risk is meaningful.

A user identifier identifies the credential, not necessarily a legal person. Neusnet supports pseudonymous identities, multiple identities controlled by one person, and automated identities. Clients should not infer more about a user's real-world identity than the available attestations establish.

### 2.1 Alternative Identity Substrates

Neusnet can support identities rooted in other cryptographic identity systems, provided that the integration defines how Neusnet records and identity documents are signed and how their signatures are verified.

Examples include:

| Substrate | Identifier form | Notes |
|---|---|---|
| [AT Protocol](https://atproto.com) | `did:plc:...`, `did:web:...` | Uses DIDs as stable account identifiers; public signing keys are discoverable through DID resolution |
| [Nostr](https://nostr.com) | `npub1...` | Bech32-encoded secp256k1 public key; uses Schnorr signatures |
| [W3C DID](https://www.w3.org/TR/did-core/) | `did:key:...`, `did:web:...`, and others | Signature keys and resolution behavior depend on the DID method |

An AT Protocol DID, rather than an `at://` URI, is the user's canonical identity identifier. An `at://` URI addresses a repository or a record within one; it is appropriate as a content target, not as a substitute for the user's DID. See the [AT URI specification](https://atproto.com/specs/at-uri-scheme) and [AT Protocol identity documentation](https://atproto.com/guides/identity).

Likewise, a Nostr `npub` is a human-readable encoding of a public key, not a separate credential or signature scheme. The underlying public key and the Nostr signing conventions determine how signatures are verified. See [NIP-19](https://github.com/nostr-protocol/nips/blob/master/19.md).

These examples are possible identity anchors, not automatic guarantees of complete Neusnet interoperability. An integration must specify:

- How to resolve the identifier to the relevant public verification key.
- How a Neusnet record's exact signed contents are bound to a signature under that system.
- How signature encodings are represented in Neusnet records.
- How historical signatures are verified after the external system rotates or replaces keys.
- How the identity's continuity and current credential are determined.

A substrate's ordinary login or authentication mechanism is not necessarily sufficient. For example, an OAuth account identifier by itself does not provide a key with which to verify arbitrary Neusnet review signatures. A user may use such a service to authenticate to a client or link an external account to a Neusnet identity, but it is not a complete Neusnet signing identity without an additional verifiable credential mechanism.

Clients should display a clear indication of the identity substrate where relevant, so other users can understand the credential and its verification assumptions.

### 2.2 External Platform Identity Binding

Users who have accounts on platforms that provide no native cryptographic identity or convenient interoperable signature mechanism — traditional forums, Reddit, Twitter/X, phpBB installations, and similar — can still link those accounts to a Neusnet identity through a mutual attestation convention requiring no platform-specific protocol support.

The binding works in two directions simultaneously, and is considered verified only when both are present.

**Direction 1 — Platform → Neusnet (the key token)**

The user publishes their Neusnet user identifier as a parseable token in their platform profile bio, or in the body of a designated post (such as a pinned post, profile post, or introductory thread post).

The token format is:

```text
[neusnet:<user-identifier>]
```

For a native Neusnet identity, for example:

```text
[neusnet:nid1F3sAqQpLzFtKmVbRwXcNyHjDgEoIuPe...]
```

This token asserts: "whoever controls this platform account also controls this Neusnet identity." Any client that can retrieve the profile or designated post can extract the claimed identifier.

**Direction 2 — Neusnet → platform (the links claim)**

The user includes the URL of their platform profile in the `links` array of their Neusnet identity document, signed with their Neusnet identity credential.

For example:

```json
"links": [
  { "url": "https://reddit.com/user/exampleuser", "label": "Reddit" }
]
```

This asserts that the Neusnet identity also claims control of the linked platform account.

**Verification procedure**

A client verifying a claimed binding between a platform account and a Neusnet identity should:

1. Retrieve the platform profile or designated post and extract the `[neusnet:<user-identifier>]` token.
2. Resolve and validate the indicated Neusnet identity.
3. Retrieve the identity document and confirm that its `links` array contains the platform profile URL.
4. Confirm that the URLs refer to the same platform account, using the platform's own canonical URL or account-resolution conventions where necessary.

If both claims agree, the binding is verified. A unilateral claim in either direction alone — a key token in a bio with no corresponding `links` entry, or a `links` entry pointing to a profile with no matching key token — should be displayed as unverified.

This is a mutual self-attestation, not a cryptographic endorsement by the platform itself. It establishes that the party able to control the platform profile has also demonstrated control of the Neusnet identity, and that the Neusnet identity has signed a claim linking back to the profile. It does not prove a legal identity or guarantee that the binding will remain valid if either account is compromised or the profile information changes.

Clients may display when and how a binding was last checked. If the platform profile becomes unavailable, a previously verified binding may become unverifiable rather than necessarily being disproven.

**Implications for attribution and reviews**

A verified binding lets a client associate content published under the platform account with the corresponding Neusnet identity for attribution and navigation.

It does **not** mean that reviews of the platform's content become reviews of the user who published it. A review targeting a webpage or platform post remains a review of that content. It does not create a user-affinity relationship with the author.

To review the account operator as a person or entity, a reviewer must issue a separate review with `target_type: "user"` and the verified Neusnet identity as its target.

Without a verified binding, clients may still display the platform's own author attribution, but should not connect that attribution to a Neusnet user identity merely because the names or profile information appear similar.

---

## 3. Keypair Generation and Storage

### 3.1 Key Generation

A native Neusnet keypair is a standard Ed25519 keypair:

- **Private key:** a 32-byte cryptographically secure seed.
- **Public key:** the corresponding 32-byte Ed25519 public key, derived deterministically from the private key.

Key generation must use a cryptographically secure random number generator. Client software must not generate keys from weak entropy sources.

The public key is encoded as the native Neusnet identifier specified in Section 2. The private seed must never be included in the identifier or in any published identity document.

### 3.2 Private Key Storage

The private key must be stored securely. Client software should:

- Encrypt the private key at rest using a user-supplied passphrase or an appropriate operating-system credential store.
- Where passphrase encryption is used, prefer a memory-hard key derivation function such as [Argon2id](https://datatracker.ietf.org/doc/html/rfc9106) and authenticated encryption such as [AES-256-GCM](https://csrc.nist.gov/pubs/sp/800/38/d/final).
- Use fresh, correctly generated nonces for authenticated encryption.
- Never transmit the private key over any network connection.
- Warn users clearly that loss of the private key without registered recovery keys means permanent loss of that identity.

Clients should encourage users to maintain secure backups of their private keys and explain the consequences of losing both the primary credential and any usable recovery credentials.

### 3.3 Recovery Keys

At identity creation, users are strongly encouraged to generate and register one or more **recovery keypairs** — independent Ed25519 keypairs stored separately from the primary key, such as on paper, a hardware token, or with trusted contacts.

Recovery keys are registered by including their public identifiers in the user's identity document (Section 5). A sufficient quorum of recovery keys, determined by the `recovery_threshold` field, can authorize a rotation declaration (Section 6.3) to migrate the identity to a new primary credential if the original is lost or compromised.

For this version of the recovery mechanism, recovery keys are native `nid1`-identified Ed25519 keys, regardless of the identity substrate used by the primary identity.

Loss of the primary credential with no registered recovery keys, or without a sufficient quorum of recovery keys available, is permanent loss of that identity unless the external identity substrate provides its own recovery or rotation mechanism.

Users should treat recovery-key distribution as a security-critical decision. A recovery key held by a third party is only as trustworthy as that party. If a sufficient quorum of recovery keys is compromised simultaneously with the primary credential, an attacker could issue a fraudulent recovery rotation and seize control of the identity.

Higher thresholds and broader key distribution increase resilience against individual key loss but also increase the attack surface for coordinated compromise. There is no universally correct answer; users should choose a configuration that reflects their own threat model.

---

## 4. Signatures

### 4.1 Signature Algorithm

The native Neusnet signature algorithm is **Ed25519**, as specified in [RFC 8032](https://www.rfc-editor.org/rfc/rfc8032).

For users on alternative identity substrates, the integration must specify the signature algorithm and verification procedure associated with that identity. The identity identifier alone does not establish that a signature over a Neusnet object is valid.

The signature scheme must authenticate the exact Neusnet object contents. A platform's ordinary account-login proof, session cookie, or authentication token is not a substitute for a signature on a review record or identity document.

### 4.2 Canonicalization

Before signing, the object to be signed — a review record, identity document, identity-link record, recovery-policy authorization, or rotation declaration — is serialized to its canonical form using **JCS — JSON Canonicalization Scheme ([RFC 8785](https://www.rfc-editor.org/rfc/rfc8785))**:

- Object keys are sorted lexicographically at all levels.
- Insignificant whitespace is omitted.
- Numbers use their canonical JSON representation.
- Unicode string data is preserved exactly as given. JCS performs no Unicode normalization.

This last point has a practical consequence: two strings that a human would consider identical but that differ in their underlying Unicode representation — for instance, `é` as a single precomposed code point versus `e` followed by a combining acute accent — produce different canonical forms and therefore different signatures.

The protocol places no general normalization requirement on free-text identity fields. Client implementations that want to avoid silent divergence, such as two apparently identical display names producing different stored strings, should normalize user-entered text to a consistent form — NFC is the conventional choice — at input time, before the object is constructed and signed.

This is distinct from the NFKC normalization specified for ordinary category identifiers in `reviews.md` §6. Category normalization is a deliberate protocol-level rule for that particular field, not a general property of JCS.

For ordinary signed objects, all signature fields are excluded from the object before canonicalization and signing. All other fields are included.

Rotation declarations and recovery-policy authorizations are special cases because they may contain several signatures. Their signature fields are all excluded when constructing the common payload specified in their respective sections.

### 4.3 Signature Encoding

The 64-byte Ed25519 signature is encoded as a **Base64url** string ([RFC 4648](https://www.rfc-editor.org/rfc/rfc4648) §5, without padding) and stored in the relevant `signature` field.

Signatures from alternative substrates use the encoding conventions specified by their identity integration.

### 4.4 Verification

To verify a signature on a review record or identity document:

1. Extract and set aside all signature fields.
2. Serialize the remaining fields to JCS canonical form.
3. Resolve the signer's public verification key from the `reviewer` or `id` field, respectively. For a native `nid1` identifier, decode the public key directly from the identifier. For an alternative identity, use the resolution mechanism specified by that identity substrate.
4. Verify the signature over the canonical serialization using the applicable algorithm.

A record whose signature does not verify must be treated as invalid and discarded. Clients must not display it as an authenticated contribution, propagate it as valid evidence, or compute with it in the review graph.

An identity document is not required to verify a native review record because the native public key is already present in the reviewer identifier.

For alternative identity substrates, clients must follow the substrate-specific procedure for resolving the signing key. If the method allows keys to rotate, implementations must account for the possibility that the currently published key is not the key that was authorized when an older record was signed. The method's integration profile must specify how historical signatures are checked.

---

## 5. Identity Documents

An identity document is an optional hosted file that provides human-readable and machine-readable information about a user. It is not required for participation in the Neusnet network, but is recommended for users who want to be recognizable to others.

Identity documents do not establish a user's review history or define their trust-graph relationships. They provide information about the identity and may advertise links, recovery credentials, and other optional identity features.

### 5.1 Hosting

For native Neusnet identities, identity documents are hosted in the user's IPNS directory, with `identity.json` as the well-known path. The directory also contains the user's optional public review index, historical identity documents, and key rotation declarations.

Each updated identity document is a distinct signed object. The current version is published at `identity.json`; older versions should be preserved in the identity-history archive described in §5.3.

Clients that access an identity document should also lazily check for any rotation declarations associated with that identity (see Section 6.4). Identity documents, historical identity documents, and rotation declarations should be cached and retained according to local resource policies. They are small and may be important for identifying reviewers, resolving user-target references, verifying identity continuity, and interpreting linked identities. A client should not treat a user's negative rating or affinity as a reason to consider their identity information intrinsically invalid or useless.

For alternative identity substrates, identity-document discovery follows the relevant substrate or integration convention. The protocol does not require every alternative identity system to host a Neusnet identity document at an IPNS path.

### 5.2 Schema

An identity document is a signed JSON object:

```json
{
  "neusnet_version":             1,
  "type":                        "identity",
  "id":                           "<user identifier>",
  "display_name":                 "<string>",
  "bio":                          "<string>",
  "avatar":                       "<absolute URI>",
  "links":                        [ <link>, ... ],
  "status":                       "<string>",
  "recovery_keys":                ["<nid1... encoded public key>", "..."],
  "recovery_threshold":           <integer>,
  "recovery_policy_previous_hash": "<sha256 digest>",
  "recovery_policy_signatures":   [ <recovery policy signature>, ... ],
  "linked_ids":                   [ <identity link>, ... ],
  "aggregate_linked":             <boolean>,
  "proxy":                        <boolean>,
  "operator":                     "<user identifier>",
  "timestamp":                    <unix timestamp>,
  "signature":                    "<signature over all other fields>"
}
```

Optional fields should be omitted when unused rather than included with arbitrary null values.

**`neusnet_version`** — integer. Must be `1`.

**`type`** — string. Must be `"identity"`. Distinguishes identity documents from review records, review indexes, rotation declarations, and other Neusnet JSON objects.

**`id`** — string. The user identifier this document describes. Must match the identity credential that verifies the document's `signature`.

**`display_name`** — string. Optional. A human-readable name the user wishes to be known by. It is not unique or independently verified. Multiple users may use the same display name.

**`bio`** — string. Optional. A short free-text description of the user.

**`avatar`** — string. Optional. An absolute URI identifying an image to use as the user's avatar. It may use any retrieval scheme supported by the client, such as HTTPS or IPFS. The avatar is hosted separately from the signed identity document; the field contains a URI, not an embedded image. Clients should treat the retrieved image as untrusted media and may impose size, format, and safety restrictions. Square images are recommended.

**`links`** — array. Optional. A list of links to the user's presence elsewhere on the web. Each link is an object with:

- `url` — required absolute URI.
- `label` — optional human-readable label, such as `"Website"`, `"Reddit"`, or `"Bluesky"`.

Links are user-provided claims. They are not automatically verified. The external-platform identity-binding convention in Section 2.2 provides one way to verify that a linked platform account is controlled by the Neusnet identity.

**`status`** — string. Optional. A short free-text presence or status message, analogous to a chat platform's status field (for example, `"writing"`, `"away until Friday"`, or `"open to discussions about modal logic"`). Unlike `bio`, which describes the user in a relatively stable way, `status` is intended to be updated frequently and reflects the user's current state or availability.

Clients may display status alongside the user's display name in profile views, user browsers, and other social interfaces. There is no protocol-level mechanism for distinguishing online from offline presence. `status` is purely a user-published string, and its freshness is indicated by the identity document's `timestamp`.

**`recovery_keys`** — array of strings. Optional but strongly recommended. One or more `nid1`-encoded public keys of the user's registered recovery keypairs. Entries must be distinct and must be listed in lexicographic order by their encoded identifier. If the primary identity is also a native `nid1` identity, a recovery key must differ from the primary key. A single recovery key is the recommended default for most users.

The array may be omitted when no recovery keys have been registered. Once a recovery-key set has been established, changes to that set require the authorization described in §6.2.

**`recovery_threshold`** — integer. Optional. The minimum number of recovery-key signatures required to authorize a recovery rotation or a subsequent recovery-policy change (see Sections 6.2 and 6.3). Defaults to `1` if `recovery_keys` is present and this field is omitted.

The threshold must be at least `1` and must not exceed the number of registered `recovery_keys`. Supplying a threshold when no recovery keys are registered is invalid.

When no recovery keys are registered, both `recovery_keys` and `recovery_threshold` should be omitted. This represents an empty recovery policy, whose effective key set is empty and whose effective threshold is `0`.

**`recovery_policy_previous_hash`** — string. Optional. The hash of the previously accepted recovery policy, included when an identity document changes that policy. It is required whenever a previously published identity document established a policy state — including an empty policy — and the new document changes it. It is not required when the first identity document establishes the initial policy. It is calculated as specified in §6.2.

**`recovery_policy_signatures`** — array. Optional. A list of signatures by the previously registered recovery keys authorizing a change to `recovery_keys` or `recovery_threshold`. Each entry has:

- `recovery_key` — required `nid1` identifier of a recovery key in the previously accepted recovery policy.
- `signature` — required signature by that key over the recovery-policy-change payload defined in §6.2.

This field is required when an identity document changes a previously accepted, nonempty recovery policy. It must be omitted when the policy has not changed, when the first policy is being established, or when the previously accepted policy is empty. An empty previous policy has no recovery keys and an effective threshold of `0`, so it cannot provide recovery signatures; the current primary credential's ordinary identity-document signature authorizes the change from that state. The identity document's ordinary `signature` is always required.

**`linked_ids`** — array. Optional. A list of other Neusnet identities the user voluntarily declares as also belonging to them. See Section 7.

**`aggregate_linked`** — boolean. Optional. The user's preferred default for how other users' clients should treat their verified linked identities in trust-graph computation. `true` means the user prefers their linked identities to be treated as a single graph node for affinity purposes; `false` (the default if absent) means they prefer them treated as distinct nodes. Other users' clients may override this preference per their own settings; see Section 7.1.

**`proxy`** — boolean. Optional. Defaults to `false`. Must be `true` if this identity is an automated agent operating on behalf of another identity — for example, an AI system modeling a human user's rating and posting behavior (see `client-recommendations.md`, "Personal AI Proxies").

A proxy identity is structurally distinct from a voluntarily linked alternate identity. A proxy is a subordinate, derivative agent, not a peer account, and should be disclosed as such rather than presented as an equal identity. Clients should clearly and unambiguously mark contributions from a `proxy: true` identity as automated in every context where they appear, not only on the identity document itself.

The field is a self-declaration by the identity; the protocol cannot cryptographically establish whether an account is automated or whether a human operator has omitted the flag.

**`operator`** — string. Required if `proxy` is `true`, and not permitted otherwise. The user identifier of the human or other non-proxy identity this proxy acts on behalf of. It must differ from the proxy's own `id` and must identify a non-proxy identity.

The operator field discloses the relationship between the proxy and its operator. It does not make the operator the author or signer of the proxy's contributions, automatically transfer the operator's trust-graph relationships to the proxy, or merge the two identities. The proxy remains a distinct identity whose contributions can be evaluated in their own right.

The operator's own identity document may link to the proxy, but such acknowledgement is optional. The `proxy` and `operator` fields in the proxy's own identity document are the authoritative self-disclosure for this convention.

**`timestamp`** — integer. Unix timestamp of when this version of the identity document was published. It allows clients to distinguish successive versions, but it is self-reported and does not by itself establish the authority of recovery-key changes or resolve competing key rotations.

**`signature`** — string. Cryptographic signature over all other fields in JCS canonical form, using the applicable signing algorithm for the user's identity substrate (see Section 4). For native Neusnet identities this is Ed25519.

A newer identity document supersedes an older document for ordinary profile information when it has a strictly later timestamp. Documents with equal timestamps but different contents are conflicting versions; clients should not silently assume that one is authoritative.

An identity document that changes an established recovery policy without the required authorization must not replace the previously accepted recovery policy. Clients may still use its other valid profile information, but must retain the previous recovery policy as authoritative. The required authorization depends on the previous state: a nonempty policy requires its recovery quorum, while an empty policy has no recovery quorum and can be changed by the current primary credential's ordinary signature.

### 5.3 Identity Document Discovery and History

For a native Neusnet user identifier (`nid1...`), the address of that user's identity directory is derived deterministically from their public key.

**Step 1 — Derive the IPNS name from the keypair**

The IPNS name is the standard name of an Ed25519 key, as §3 of the [IPNS Record and Protocol specification](https://specs.ipfs.tech/ipns/ipns-record/) defines it:

1. Take the 32-byte Ed25519 public key.
2. Serialize it as a libp2p `PublicKey` protobuf message, with key type `Ed25519` (`1`) and data equal to the 32 public-key bytes. The result is 36 bytes: `08 01 12 20` followed by the key.
3. Wrap the serialized key, unhashed, in an `identity` multihash (code `0x00`, length `36`). A public key this small is inlined in the name rather than hashed; this is the IPNS default for Ed25519 keys.
4. Wrap the multihash in a CIDv1 with the `libp2p-key` multicodec (`0x72`).
5. Encode the CID with a case-insensitive multibase. Neusnet uses base36 (multibase prefix `k`).

This produces the user's IPNS name — the `k51qzi5...`-style identifier seen in examples throughout these documents. It is the native IPFS/IPNS name for an Ed25519 keypair, compatible with standard IPFS tooling. For example, the public key `cb311166beeedd9fb6af4cc8c2bf4ac471dcdde7a71ff032440747e084cf0cc8` (hex) has the IPNS name `k51qzi5uqu5dl8wlbw09j1cpr1i456yb3mv0r5wnpx3wz6qq8pnppkvgqdepc8`.

**Step 2 — Resolve the IPNS name to a directory**

The IPNS name resolves to an IPFS [UnixFS](https://github.com/ipfs/specs/blob/main/UNIXFS.md) directory object. Per-user documents are published as named paths under this directory root:

```text
ipns://<user's IPNS name>/
├── identity.json
├── identity-history/
│   ├── <identity-id>/
│   │   └── <document-content-hash>.json
│   └── <predecessor-identity-id>/
│       └── <document-content-hash>.json
├── review-index.json
└── rotations/
    └── <rotation-record>.json
```

The current identity document is retrieved at:

```text
ipns://<user's IPNS name>/identity.json
```

The optional public review index is retrieved at:

```text
ipns://<user's IPNS name>/review-index.json
```

The review index is an optional signed list of public review records and their retrieval locations, as specified in `hosting.md` §6.6. It is not a collection of positive endorsements and does not imply that all listed records have positive values.

**Historical identity documents**

Identity-document history is published under `identity-history/`. Each archived document is the original signed JSON identity document, preserved without rewriting its fields or signature.

The directory is organized by the identifier in each document's `id` field. Each document is stored under a filename derived from the hash of its exact serialized bytes, so multiple versions can coexist without relying on their timestamps as unique filenames.

For example:

```text
identity-history/
└── nid1<predecessor-public-key>/
    ├── <sha256-of-document-1>.json
    └── <sha256-of-document-2>.json
```

When publishing a new identity document, a client should move or copy the previously current document into the history archive before replacing `identity.json`.

When an identity rotates to a successor, the successor should publish the historical identity documents it has received or retained from every predecessor in the rotation chain. Each successor should copy forward the historical documents it knows, including the documents it inherited from earlier successors. This allows a client encountering the current identity for the first time to retrieve the available history of the identity's earlier credentials.

At minimum, the archive should include every known identity-document version needed to establish or verify changes to the recovery policy, including the documents that first registered recovery keys and the documents that subsequently changed them. Publishing all known previous identity-document versions is preferred.

Historical documents must remain signed by the credentials that originally issued them. A successor must not rewrite an old document to make it appear to have been signed by the successor.

The archive provides historical availability, not a cryptographic proof of completeness. A successor can publish the historical documents it has received or retained, but a client cannot infer from the directory alone that no document has been omitted. Nor does an old document's signature prove when it was first published. In particular, a compromised old credential could produce additional signed documents and claim that they belong to the earlier history. Recovery-policy authorization by the previously established quorum is what protects subsequent policy changes; an archive helps clients retrieve and validate that history but does not solve the general problem of proving historical completeness.

The public review index and identity-history archive serve different purposes. The review index advertises public review records; it does not replace the identity-document history needed to verify recovery-policy changes.

For alternative identity substrates, discovery follows the conventions of that substrate or the relevant Neusnet integration. For example:

- AT Protocol DIDs can be resolved through the AT Protocol DID-resolution mechanism. A Neusnet integration must define how an optional Neusnet identity document and its history are located.
- Nostr identities may publish identity information through Nostr profile metadata or a Neusnet-specific event convention.
- W3C DIDs are resolved through the resolution mechanism specified by the relevant DID method.

Clients encountering a user identifier for the first time should attempt identity-document discovery lazily. Retrieving an identity document is not required before displaying or computing with a valid review record that references the identifier. However, resolving the rotation history is necessary before a client can safely treat multiple credentials as one logical identity.

---

## 6. Key Rotation and Recovery

### 6.1 Key Rotation Declaration

A key rotation declaration is a signed record that establishes continuity from one identity credential to another. It enables a user to migrate their identity to a new primary keypair — for example, if their current key is compromised, or if they wish to upgrade their credential.

A standard rotation declaration has this form:

```json
{
  "neusnet_version": 1,
  "type":            "key_rotation",
  "old_id":          "<user identifier being retired>",
  "new_id":          "<user identifier taking over>",
  "recovery_policy": null,
  "timestamp":       <unix timestamp>,
  "old_signature":   "<signature by old credential>",
  "new_signature":   "<signature by new credential>"
}
```

A valid standard rotation declaration must be signed by **both** the old credential and the new credential. This proves that the party issuing the declaration controls both credentials and is asserting continuity between them. It does not independently prove that the old credential has not been compromised: someone who controls a compromised old key can sign a standard rotation to a new key they also control. The recovery mechanism exists to allow a previously registered recovery quorum to supersede such a standard rotation.

`old_id` and `new_id` must differ.

**What is signed**

Every signature on a rotation declaration — `old_signature`, `new_signature`, and each entry of `recovery_signatures` in a recovery rotation — is made over the JCS canonical form of the same fields:

```json
{
  "neusnet_version": 1,
  "type": "key_rotation",
  "old_id": "<old identifier>",
  "new_id": "<new identifier>",
  "recovery_policy": "<policy hash or null>",
  "timestamp": 0
}
```

No signature covers any other signature. The signature fields are all excluded from the common signed payload.

A standard rotation has `recovery_policy: null` and carries `old_signature`. A recovery rotation identifies the exact recovery policy used to authorize it and carries `recovery_signatures` instead. A declaration must not carry both `old_signature` and `recovery_signatures`. Both forms require a valid `new_signature`.

**Identity continuity**

Upon encountering an unambiguous valid rotation declaration, clients should:

- Treat the old and new identifiers as credentials belonging to the same logical identity.
- Resolve user references through the rotation history so that the old and new credentials are not presented as unrelated users.
- Recognize that reviews and other signed records issued under the old identifier remain attributable to the same logical identity, subject to the reviewer-credential acceptance rules in §6.5.
- Display a clear indicator that a rotation has occurred, including the timestamp and previous identifier, so users are aware the identity has a history under a different credential.

The original signed records must be preserved. A rotation does not rewrite the `reviewer` field of previously published review records or change their signatures. It changes how clients resolve the reviewer identity and determine which credential's records are authoritative for a logical review.

**Chains and competing rotations**

Rotations chain: if A rotates to B and B later rotates to C, the credentials belong to one logical identity, whose current credential is C.

Identity resolution depends only on the set of valid declarations and identity documents a client currently knows. It does not depend on the order in which the client discovered them, or on which successor it accepted before. Clients holding the same evidence must resolve an identity the same way. When a client learns of another declaration, it resolves the identity again from the enlarged set, which may change its earlier result; it must not keep a first-seen or previously accepted choice that would make its result differ from that of another client with the same evidence.

A recovery rotation counts only once it is established that the recovery policy of the chain that reaches its old credential authorizes it (§6.2, §6.3). Until then it has no effect: it does not extend a chain, contest it, or close a loop. Because recovery-policy history is conditional on the documents available (§8.1), a recovery rotation that is valid given the documents a client holds may become invalid when earlier documents are found, and the other way around.

A client follows the chain until it ends or until it reaches a point it cannot follow unambiguously:

- If valid declarations for the same `old_id` name different new identities, the identity is contested unless one declaration has the authority precedence described below. This holds even if the client had accepted one of the successors before it learned of the other declaration.
- Several valid declarations from the same `old_id` naming the same `new_id` do not create a conflict, although each declaration must still be independently validated.
- If a chain loops back on itself, traversal ends at the last identity before the repeated identifier. Clients should report the cycle as an invalid or contested identity history rather than continue indefinitely.

A user continuing an identity should therefore issue further rotations from the current endpoint of its chain. A later rotation from a retired credential does not silently redirect the identity, but it is not ignored either: it competes with the existing successor under these rules, leaving the identity contested unless recovery precedence decides between them.

**Merges and loops**

The protocol defines no way to merge identities. If two otherwise independent chains both rotate into the same successor, neither claims it: the two identities are not inferred to belong to the same person merely because they name the same successor. Each chain ends at the credential before the shared successor, and the successor begins a logical identity of its own.

Loops are resolved conservatively, without inventing a canonical identity the history does not establish:

- If exactly one chain leads into a loop, it is followed until it would repeat a credential, and the loop is reported as cyclic.
- A loop that no chain leads into has no unique earliest credential to serve as its canonical identity. Its credentials remain separate identities, each marked cyclic.
- If several independent chains lead into the same loop, none of them claims it. Each incoming chain ends at the credential before the loop, and the loop's credentials remain separate identities, each marked cyclic.

These rules concern loops of standard rotations, which are valid on their own signatures. A recovery rotation is judged within the chain that reaches its old credential, and its `recovery_policy` digest names that chain's canonical identity (§6.2). So an authorized recovery rotation that leads back to a credential already in its own chain ends that chain like any other repeated identifier: the chain stops before the repeated credential and is reported as cyclic.

**Precedence between standard and recovery rotations**

A valid recovery-authorized rotation takes precedence over a standard rotation when both name the same current `old_id` but different successors. Recovery exists specifically to allow the owner to regain control when the old primary credential may have been compromised; allowing the old credential's standard signature to override the recovery quorum would defeat that purpose.

The rules are:

1. A valid recovery-authorized rotation outranks any standard rotation from the same old credential, regardless of timestamps.
2. Multiple valid recovery-authorized rotations naming the same successor are compatible.
3. Multiple valid recovery-authorized rotations naming different successors leave the identity contested; clients must not choose among them based only on timestamps.
4. If there is no valid recovery-authorized rotation, competing standard rotations naming different successors remain contested.
5. Once a recovery-authorized successor is established, a competing standard declaration from the retired credential cannot redirect the identity elsewhere.

A losing standard-rotation branch is not part of the accepted identity history. Records signed by its proposed successor are not thereby attributed to the recovered logical identity.

A rotation declaration is itself content-addressable and should be propagated alongside the identity document.

### 6.2 Recovery Policy Changes

The `recovery_keys` and `recovery_threshold` fields in an identity document together define the identity's **recovery policy**. When no recovery keys are registered, the effective policy is an empty key set with threshold `0`, represented by omitting both fields from the identity document.

A change to an established recovery policy must be linked to the previously accepted policy state. The authority required to make that change depends on the previous policy:

- A **nonempty previous policy** requires authorization by its recovery quorum. This applies even when the proposed new policy is empty.
- An **empty previous policy** has no recovery keys and an effective threshold of `0`. It cannot provide recovery signatures, so a change from that state is authorized by the current primary credential's ordinary signature on the new identity document.

This makes an empty recovery policy reversible. It also means that while the policy is empty, control of the primary credential is sufficient to establish a new recovery policy. A user who chooses to remove all recovery keys is choosing to disable recovery protection until they establish a new policy; they are not permanently preventing re-establishment.

**Initial policy**

The first identity document may establish a nonempty recovery policy using the ordinary signature of the primary identity credential alone. There is no previous recovery policy or recovery quorum at that point.

If a previously published identity document has already established an empty policy, a later document may establish a nonempty policy using the primary credential's ordinary signature alone. Because a previous policy state exists, that update must include `recovery_policy_previous_hash` for the empty policy, but it must omit `recovery_policy_signatures`: an empty policy has no keys capable of signing.

Users should establish their initial recovery policy while they still control the primary credential. If the primary credential has already been compromised before recovery keys are registered, the attacker may be able to register keys of their own.

**Changes from a nonempty policy**

When an identity document changes a previously accepted, nonempty recovery policy, it must include enough distinct, valid signatures from the *previous* recovery keys to meet the previous `recovery_threshold`.

Each recovery-policy signature covers this payload:

```json
{
  "neusnet_version": 1,
  "type": "recovery_policy_change",
  "identity": "<canonical logical identity identifier>",
  "previous_policy_hash": "sha256:<digest>",
  "recovery_keys": ["<new recovery key>", "..."],
  "recovery_threshold": 2,
  "timestamp": 0
}
```

The `identity` field identifies the logical identity whose recovery policy is changing. For a rotated identity, this is the canonical identifier of the rotation chain, as defined in §6.5.

`previous_policy_hash` is calculated as:

```text
SHA-256(
    UTF8("neusnet-recovery-policy-v1\0")
    || UTF8(JCS({
         "identity": <canonical logical identity identifier>,
         "recovery_keys": <previous recovery-key identifiers in lexicographic order>,
         "recovery_threshold": <previous effective threshold>
       }))
)
```

For this calculation, an omitted `recovery_threshold` defaults to `1` when recovery keys are present. The array of recovery keys is treated as a set and sorted lexicographically by identifier before hashing.

When no recovery keys are registered, the effective policy is an empty key set with threshold `0`. The hash input in that case contains an empty `recovery_keys` array and `recovery_threshold: 0`, even though these fields are omitted from the identity document itself.

The new `recovery_keys` and `recovery_threshold` fields in the signed payload are the proposed replacement policy. They must be normalized in the same way. The identity document must include the same `previous_policy_hash` in `recovery_policy_previous_hash`; the recovery signatures in `recovery_policy_signatures` authorize the proposed values in that document.

The primary identity signature on the new identity document is always required. The recovery signatures authorize a policy change from a nonempty previous policy; they do not replace the identity document's ordinary signature.

A recovery-policy update from a nonempty previous policy must be authorized by the old policy, not the proposed new policy. This means:

- A key being removed from the recovery list must participate in authorizing its removal if it is part of the previous quorum.
- A newly added key cannot authorize its own addition.
- Changing the threshold requires the previous threshold to be satisfied.
- The same previous policy cannot authorize two different replacement policies without clients recognizing the resulting conflict.

A client must compare a proposed change with the last recovery policy it has accepted. If the policy is unchanged, no `recovery_policy_previous_hash` or `recovery_policy_signatures` are required. If a previously accepted, nonempty policy changes, the client verifies the previous-policy hash and signatures against that policy's keys and threshold. If the previous policy is empty, the client verifies the previous-policy hash but requires no recovery signatures; the primary identity signature authorizes the new policy.

An invalid or missing quorum must not replace a previously accepted nonempty policy, even if the rest of the identity document has a valid primary signature. A client that has not yet obtained the previously accepted policy cannot safely verify a subsequent change merely from the new identity document. It should retrieve the historical identity documents described in §5.3 and verify the sequence of policy changes. If it cannot establish that history, it must treat the proposed recovery policy as unverified rather than assuming the primary credential can authorize a change from a nonempty policy.

An accepted policy is accepted given the identity documents currently available; it is not proof that the history is complete (§8.1). A client may provisionally accept the policy established by the earliest document it has. If earlier documents later become available, it verifies the history again from the beginning. That can reject a policy change it accepted before, if the newly found earlier policy did not authorize it, and with it any recovery rotation that relied on the rejected policy.

Removing all registered recovery keys requires authorization by the existing quorum. Doing so leaves the identity with an empty recovery policy. If the user later wishes to register recovery keys again, the current primary credential can authorize that change, with `recovery_policy_previous_hash` linking it to the previously accepted empty policy. This is a deliberate consequence of making the empty state reversible: a compromised primary credential can re-establish a recovery policy while the policy is empty.

Combined with the precedence of recovery rotations (§6.1), this goes further than a contest. While the policy is empty, whoever controls the primary credential can register recovery keys and then use them to authorize a recovery rotation of that same credential, which takes precedence over a competing standard rotation by the legitimate owner. This is the intended consequence of having no recovery keys, comparable to leaving an account without a password: a weak configuration the user has chosen, not an invalid identity, and not a reason for other clients to reject its rotations. Clients should warn users prominently about the consequences of having no recovery keys, for example with setup guidance or an explicit acknowledgement. Such warnings do not change protocol validity.

If two different recovery-policy changes are both validly authorized from the same previous policy state but propose different successor policies, clients should treat the policy as contested rather than resolving the conflict by timestamp alone. For a nonempty previous policy, authorization means a valid previous recovery quorum; for an empty previous policy, it means a valid signature from the current primary credential. The same rule applies when two competing changes originate from an empty state: clients must not silently choose between them by timestamp.

### 6.3 Recovery Key Rotation

If the primary credential is lost but a sufficient quorum of recovery keys was registered, those recovery keys may collectively authorize a rotation declaration in place of the old credential.

A recovery rotation has this form:

```json
{
  "neusnet_version": 1,
  "type": "key_rotation",
  "old_id": "<user identifier being retired>",
  "new_id": "<user identifier taking over>",
  "recovery_policy": "sha256:<digest of the policy used>",
  "recovery_signatures": [
    {
      "recovery_key": "<nid1... encoded recovery public key>",
      "signature": "<signature by this recovery key>"
    }
  ],
  "new_signature": "<signature by new credential>",
  "timestamp": 0
}
```

The `recovery_policy` field identifies the exact recovery policy whose keys and threshold authorize the rotation. Its digest is calculated using the recovery-policy hash procedure in §6.2.

An empty recovery policy cannot authorize a recovery rotation. The policy must contain a nonempty recovery-key set and a threshold of at least `1`.

Clients verify a recovery declaration by:

1. Determining the previously accepted recovery policy for the logical identity being recovered, using the historical identity documents and policy-change authorizations available under §5.3.
2. Confirming that the declaration's `recovery_policy` digest matches that policy.
3. Counting the **distinct** authorized recovery keys that have a valid signature among the `recovery_signatures`.
4. Ignoring entries from keys that are not authorized or whose signatures do not verify. Since the array of recovery signatures is not itself covered by any signature, a relay could append entries; a key counts only once, however many times it is listed.
5. Confirming that the number of distinct valid authorized signatures meets or exceeds the policy's `recovery_threshold`.
6. Verifying `new_signature` against the new primary credential.

If all checks pass, the recovery rotation is valid and treated as an identity-continuity declaration. It also takes precedence over competing standard rotations from the same old credential, as specified in §6.1.

A recovery rotation is not authorized by the old primary credential. Its authority comes from the recovery keys registered for that identity before the loss or compromise of the primary credential.

### 6.4 Rotation Declaration Discovery

A rotation declaration is published under the `/rotations/` path of the **new** identity's IPNS directory:

```text
ipns://<new identity's IPNS name>/rotations/<rotation-record>.json
```

The filename should uniquely identify the declaration. A timestamp alone may not be sufficient because two competing declarations can have the same timestamp; a content-derived identifier or another collision-resistant naming convention is preferable.

The declaration goes under the new identity because the new credential is the one party that can always publish there. After a recovery rotation, the old credential is assumed to be unavailable, so the old identity's directory may no longer be updated.

A standard rotation may also be published under the old identity's `/rotations/` directory before the old credential is retired. This lets clients that still follow the old identity learn of it directly.

When a client encounters a new identity — for example, as the `reviewer` of a review record — it should lazily check that identity's `/rotations/` directory for declarations naming it as `new_id`. By following these declarations backward, the client can discover the identity's predecessor and reconstruct the chain.

A client that has encountered only an old identity does not need to discover a successor preemptively. The successor becomes relevant when the client encounters content or a review attributed to that successor; at that point, it can follow the successor's history backward. A separate mechanism for pushing successor information to every client that knows only the predecessor is not required.

Clients should cache and propagate valid rotation declarations alongside the associated identity documents and historical identity documents so that identity continuity can be reconstructed by other peers.

### 6.5 Identity Continuity and Review Supersedence

A valid, unambiguous rotation chain establishes that its identifiers belong to one logical user. The earliest identifier in the unambiguous chain is the **canonical identity identifier** for that logical identity.

For example, if A rotates to B and B later rotates to C, A is the canonical identity identifier and C is the current credential.

The original signed records remain unchanged. Their `reviewer` fields identify the credentials that actually signed them, and their signatures are always verified against those credentials. For graph computation and review identity, however, clients resolve each reviewer through the accepted rotation chain.

The same resolution applies when a user identifier appears as a review target with `target_type: "user"`. If User1 is succeeded by User2, a review targeting User1 and a review targeting User2 concern the same logical user. Clients should resolve both identifiers to the canonical identity when comparing logical review tuples, computing graph relationships, and deriving review identifiers.

The literal identifiers in signed records remain unchanged. Canonicalization is a client-side interpretation based on the verified rotation history; it does not alter or re-sign someone else's record.

**Standard rotation precedence**

For a standard rotation, records signed by the successor take precedence over records signed by its predecessor when both resolve to the same logical review tuple. This applies regardless of their timestamps.

If the successor has not issued a version of a particular review, the predecessor's latest known version may remain the current version for that tuple. This permits gradual migration of records after an ordinary, jointly authorized key rotation.

Within records signed by the same credential, the ordinary timestamp rules apply: a strictly later timestamp supersedes an earlier one, and equal timestamps do not establish an ordering.

The same precedence applies through longer rotation chains: records from a later successor take precedence over records from earlier predecessors for the same logical review tuple.

**Recovery rotation and predecessor revocation**

A recovery-authorized rotation has a stronger consequence. Because it is used when the old primary credential is presumed lost or compromised, **all predecessor credentials in the recovered identity's rotation chain are revoked for the reviewer role**.

Once a client accepts a recovery rotation:

- It must no longer accept review records signed by any predecessor credential as current reviews by that logical identity.
- This applies regardless of the predecessor records' timestamps, including records whose timestamps appear to predate the recovery.
- Records signed by the recovery successor, or by its later accepted successors, are the only records eligible to contribute as reviews by that logical identity.
- A predecessor's cryptographic signature may still be verified as a historical signature, but it no longer authorizes an active review contribution by the recovered identity.

This rule prevents a compromised predecessor from issuing further reviews, including reviews of targets the successor has never encountered. It avoids relying on timestamps to distinguish legitimate historical records from newly created records that the compromised credential has backdated.

**Migrating the known review history**

To preserve the user's known review history, the recovering client should reissue the latest known version of each review it wishes to retain under the new credential.

A migrated record:

- Uses the successor credential's identifier in `reviewer`.
- Retains the same `target_type`, `target`, and `dimension`.
- Retains the same `value`, `body`, `body_format`, `target_hash`, and `public` setting.
- Retains the original review timestamp rather than making the migrated review appear newly authored.
- Is signed with the successor credential.

For a post, the original hash category must be retained as its dimension. The successor is continuing the same logical post, not creating a new one.

The client should migrate the latest known version of each logical review tuple, including current null-valued records. This preserves deliberate withdrawals as well as active numerical reviews and bodies. Private records may also be migrated locally, but must remain private and must never be distributed to peers.

The migration is not an automatic replay of every historical record. Only the latest known version of each review tuple needs to be reissued. Older superseded versions remain historical records and do not need to be migrated.

A recovering client cannot migrate a review it does not know about. Consequently, a legitimate old review that was not available to the recovering client may cease to contribute after predecessor credentials are revoked. This is an intentional trade-off: after a recovery, clients prefer to exclude potentially forged contributions from a compromised credential rather than continue accepting all of its apparently historical records.

The successor's reissued records take precedence over any copies signed by predecessor credentials, even though the migrated records preserve the original timestamps. Records for which no successor-signed version exists are not accepted from revoked predecessor credentials.

There is no need to generate tombstones for every possible target and dimension to preempt hypothetical future reviews from the compromised credential. The credential revocation rule already prevents those records from contributing. Ordinary tombstones remain available for withdrawing reviews, but they are not a special recovery requirement.

**Late-arriving records from retired credentials**

A client may encounter a cryptographically valid review signed by a predecessor credential after accepting a recovery rotation, even though the recovering client did not previously know that review. Such a record may be a legitimate old contribution that arrived late, or it may have been issued by someone controlling the compromised credential. Its signature proves which credential signed it, but its timestamp cannot reliably distinguish those possibilities.

A client must not accept such a record as an active review from the recovered identity. It may preserve the record as historical material for inspection or auditing.

To avoid silently overlooking potentially legitimate contributions, a client may optionally notify the user when it newly encounters a predecessor-signed review for which no corresponding successor-signed version is known. The notification should describe it as an unseen historical review from a retired credential, not as proof of an attack or compromise. The user may inspect the record and choose whether to reissue its contents under the current credential. Only a new record signed by the successor becomes eligible to contribute to the active review history.

A client should not repeatedly notify for the same record, and should not notify about predecessor-signed versions already represented by a current successor-signed version. Clients may batch these notices and should provide a way to mute or disable them.

**Reviews targeting the recovered user**

Revoking predecessor credentials in the reviewer role does not revoke their use as identifiers of the user in the target role.

Reviews by other users that target an earlier identifier of the recovered user remain valid and apply to the same logical user after rotation. Clients resolve the target identifier through the accepted rotation chain, just as they resolve a predecessor identifier in the reviewer role.

For example, a review whose target is User1 remains a review of the same logical person after User1 recovers to User2. The reviewer does not need to issue a new review for the existing record to apply to User2.

A client may optionally offer to reissue its own reviews targeting the old identifier with the new identifier in `target`. Such a reissue can make the review more discoverable to clients that encounter the new identifier but have not yet encountered the predecessor's identity history. It is an ordinary update signed by the original reviewer; the recovering user cannot make it on that reviewer's behalf.

**Limitations of recovery history**

The archive and review migration process preserve the history known to the recovering client, not necessarily every review ever issued under the identity. Other peers may have records that the recovering client never received. After recovery, records signed by predecessor credentials are no longer accepted as active reviews, so such undiscovered records are excluded unless the user independently chooses to reissue them under the current credential after inspecting them.

This limitation is preferable to accepting arbitrary new contributions from a compromised credential. Peers can still retain old signed records for auditing or historical reference, but they do not contribute to the recovered identity's active reviewer history.

### 6.6 Identity Continuity and Review Identifiers

The stable identifier of a logical review must not change merely because its reviewer rotates credentials or because a review targets a predecessor rather than a successor identity.

The review identifier is therefore derived using the canonical identity identifier resolved from the rotation chain for both the reviewer and, when `target_type` is `"user"`, the target. The exact derivation is specified in `reviews.md` §2.6.

This allows replies, ratings, and tags targeting a review to remain attached to the same logical contribution after the reviewer's identity rotates.

The signed record continues to carry the actual credential identifier in `reviewer`. A newer record signed by a successor can therefore be verified using the successor's key while resolving to the same logical review identifier.

When a successor edits an existing post, it retains the original post's hash category as its dimension. The hash category is not recalculated using the successor's identity or the edited body. This preserves the post's identity and keeps existing replies and other references attached to it.

A new post created by a successor receives a new hash category according to the ordinary post-creation procedure in `reviews.md` §2.2. It is a new logical contribution even though it belongs to the same logical user.

If a rotation chain is contested, clients must not merge review histories across the contested fork. They may still recognize the shared predecessor and any unambiguous earlier history, but should not select a single canonical identity beyond the point of conflict.

---

## 7. Voluntary Identity Linking

A user who maintains multiple Neusnet identities may voluntarily declare them as linked by including identity-link records in each identity's `linked_ids` array.

An identity-link record has this form:

```json
{
  "linked_id": "<user identifier of the other identity>",
  "timestamp": 0,
  "signature": "<signature by the linking identity's credential>"
}
```

The signature is made by the linking identity — the owner of the document in which the record appears — over the JCS canonical form of the object containing only `linked_id` and `timestamp`. A link can therefore be checked on its own as well as through the identity document's signature.

An identity must not link to itself, and a document may hold at most one current link record per linked identity.

For a link to be considered **verified**, both identities must have declared the link:

- Identity A must include a valid signed link to B.
- Identity B must include a valid signed link to A.

A unilateral declaration is displayed as unverified. The mutual declarations establish that the controllers of both identities have consented to associate them as belonging to the same person or operator. They do not prove a legal identity.

A user may remove a link by omitting it from a newer identity document. Since mutual verification requires both declarations to be present, removal by either party makes the link unverified. A later link requires a new current declaration.

Linking is entirely voluntary. The protocol has no mechanism to detect or reveal unlinked identities belonging to the same person.

A verified identity link is not a key rotation. It does not establish that one identity replaces the other, and neither identity's signature key becomes valid for the other. The identities remain independently verifiable credentials.

### 7.1 Aggregation Preferences for Linked Identities

Whether verified linked identities are treated as a single node or as distinct nodes in the trust graph is governed by a two-layer preference system.

**Layer 1 — The identity owner's preference**

The `aggregate_linked` field in the identity document expresses the owner's preferred default.

- `true` means the owner prefers their verified linked identities to be treated as one graph node for affinity purposes.
- `false` (the default if absent) means the owner prefers them treated as distinct identities.

This preference applies to the mutually linked cluster as a whole. If any identity in a verified cluster sets `aggregate_linked: true`, clients should interpret that as the owner's preference for the cluster to be aggregated.

A cluster is the **connected component** of the mutual-link graph. If A and B mutually link, and B and C mutually link, all three form one cluster for this purpose, even though A and C have not separately declared a direct link to each other.

**Layer 2 — The viewer's client setting**

Each user's client may override the owner's preference categorically:

- **Respect owner preference** (default): aggregate or separate each verified cluster according to its members' `aggregate_linked` settings.
- **Always aggregate verified links:** treat all mutually verified linked identities as one node regardless of owner preference.
- **Always treat separately:** treat all identities as distinct nodes regardless of owner preference.

This gives identity owners a meaningful way to express their preferred presentation while preserving each viewer's ultimate control over their own graph computation.

**Supersedence when identities are aggregated**

When a client chooses to aggregate a verified linked-identity cluster, it treats all identities in that cluster as one reviewer for purposes of selecting current reviews.

For any given `(target_type, target, dimension)` tuple, the client considers the current records issued by all identities in the cluster and applies the ordinary timestamp supersedence rule across them:

- A strictly later timestamp supersedes an earlier record, even when the records were signed by different linked identities.
- If the newest record is a null-valued tombstone without a body, it suppresses the earlier contribution from the cluster.
- If a record is superseded by a newer record from another linked identity, it no longer contributes a separate rating triangle to the aggregated identity's graph.
- Equal timestamps do not establish an ordering; clients apply the same equal-timestamp handling described in `reviews.md` §2.3.

The underlying records remain independently signed and are not rewritten or deleted. Their original reviewer identifiers and individual review identifiers remain available for provenance, attribution, and references to particular contributions. Aggregation changes which current review contributes for the combined reviewer, not the original record's authorship or signature.

This is a reversible client-side interpretation. If a viewer later chooses to treat the identities separately, each identity's own current records can contribute independently again.

Rotated credentials are resolved into their logical identity before linked-identity aggregation is applied. Thus a rotation chain remains one logical identity regardless of whether the viewer elects to aggregate other, voluntarily linked identities with it.

This rule is distinct from key rotation. A rotation establishes that one credential succeeds another for the same logical identity, so successor credentials have unconditional precedence over predecessor credentials. Voluntary identity aggregation is optional and viewer-dependent; its member identities have no inherent predecessor-successor ordering, so their reviews are ordered by timestamp when the client treats them as one node.

---

## 8. Open Questions

**8.1 Historical completeness of recovery-policy records.**

A client that has previously seen an identity's recovery policy can verify subsequent changes against the previously accepted keys and threshold. A client encountering an identity for the first time can retrieve the historical identity documents published in `identity-history/` and verify the available sequence of policy changes.

The archive makes the relevant evidence available, but does not cryptographically prove that the archive is complete or that its contents form one globally consistent history. A publisher could omit documents or show different histories to clients that have not compared what they received. An append-only commitment, such as a hash chain or Merkle-tree log, could let a client that retained an earlier checkpoint verify that a later history extends it without changing the earlier entries. Such a commitment would not by itself prove that the first checkpoint was genuine, establish that nothing was omitted before that checkpoint, or prevent a publisher from showing incompatible histories to clients that never compare checkpoints. Detecting such forks would require clients to retain and exchange checkpoints or rely on independent witnesses.

The current archive convention is therefore a practical availability and verification mechanism, not a complete solution to historical completeness or authenticity. A stronger append-only commitment is deferred until there is a demonstrated need for the additional protocol state and checkpoint-sharing mechanisms.

**8.2 Alternative identity signing profiles.**

Alternative identity substrates can provide stable user identifiers and public verification keys, but their native signing formats are not necessarily designed to sign arbitrary Neusnet JSON objects directly.

A complete integration profile is needed for each supported substrate. It must define the exact signed payload, signature representation, key resolution, historical verification, and rotation behavior. The protocol should not imply full compatibility merely because an identity identifier can be resolved or used for login.