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

- **Key rotation** establishes continuity between successive credentials for one identity.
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

Recovery keys are registered by including their public identifiers in the user's identity document (Section 5). A sufficient quorum of recovery keys, determined by the `recovery_threshold` field, can authorize a rotation declaration (Section 6.2) to migrate the identity to a new primary credential if the original is lost or compromised.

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

Before signing, the object to be signed — a review record, identity document, identity-link record, or rotation declaration — is serialized to its canonical form using **JCS — JSON Canonicalization Scheme ([RFC 8785](https://www.rfc-editor.org/rfc/rfc8785))**:

- Object keys are sorted lexicographically at all levels.
- Insignificant whitespace is omitted.
- Numbers use their canonical JSON representation.
- Unicode string data is preserved exactly as given. JCS performs no Unicode normalization.

This last point has a practical consequence: two strings that a human would consider identical but that differ in their underlying Unicode representation — for instance, `é` as a single precomposed code point versus `e` followed by a combining acute accent — produce different canonical forms and therefore different signatures.

The protocol places no general normalization requirement on free-text identity fields. Client implementations that want to avoid silent divergence, such as two apparently identical display names producing different stored strings, should normalize user-entered text to a consistent form — NFC is the conventional choice — at input time, before the object is constructed and signed.

This is distinct from the NFKC normalization specified for ordinary category identifiers in `reviews.md` §6. Category normalization is a deliberate protocol-level rule for that particular field, not a general property of JCS.

For ordinary signed objects, all signature fields are excluded from the object before canonicalization and signing. All other fields are included.

Rotation declarations are a special case because they may contain several signatures. Their signature fields are all excluded when constructing the common payload described in Section 6.1.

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

For native Neusnet identities, identity documents are hosted in the user's IPNS directory, with `identity.json` as the well-known path. The directory also contains the user's optional public review index and key rotation declarations.

The identity document at that address may be updated over time; each version is a distinct content-addressed object.

Clients that access an identity document should also lazily check for any rotation declarations associated with that identity (see Section 6.3). Identity documents and rotation declarations should be cached and retained according to local resource policies. They are small and may be important for identifying reviewers, resolving user-target references, verifying identity continuity, and interpreting linked identities. A client should not treat a user's negative rating or affinity as a reason to consider their identity information intrinsically invalid or useless.

For alternative identity substrates, identity-document discovery follows the relevant substrate or integration convention. The protocol does not require every alternative identity system to host a Neusnet identity document at an IPNS path.

### 5.2 Schema

An identity document is a signed JSON object:

```json
{
  "neusnet_version":    1,
  "type":               "identity",
  "id":                 "<user identifier>",
  "display_name":       "<string>",
  "bio":                "<string>",
  "avatar":             "<absolute URI>",
  "links":              [ <link>, ... ],
  "status":             "<string>",
  "recovery_keys":      ["<nid1... encoded public key>", "..."],
  "recovery_threshold": <integer>,
  "linked_ids":         [ <identity link>, ... ],
  "aggregate_linked":   <boolean>,
  "proxy":              <boolean>,
  "operator":           "<user identifier>",
  "timestamp":          <unix timestamp>,
  "signature":          "<signature over all other fields>"
}
```

Optional fields should be omitted when unused rather than included with arbitrary null values.

**`neusnet_version`** — integer. Must be `1`.

**`type`** — string. Must be `"identity"`. Distinguishes identity documents from review records, review indexes, rotation declarations, and other Neusnet JSON objects.

**`id`** — string. The user identifier this document describes. Must match the identity whose credential verifies the document's `signature`.

**`display_name`** — string. Optional. A human-readable name the user wishes to be known by. It is not unique or independently verified. Multiple users may use the same display name.

**`bio`** — string. Optional. A short free-text description of the user.

**`avatar`** — string. Optional. An absolute URI identifying an image to use as the user's avatar. It may use any retrieval scheme supported by the client, such as HTTPS or IPFS. The avatar is hosted separately from the signed identity document; the field contains a URI, not an embedded image. Clients should treat the retrieved image as untrusted media and may impose size, format, and safety restrictions. Square images are recommended.

**`links`** — array. Optional. A list of links to the user's presence elsewhere on the web. Each link is an object with:

- `url` — required absolute URI.
- `label` — optional human-readable label, such as `"Website"`, `"Reddit"`, or `"Bluesky"`.

Links are user-provided claims. They are not automatically verified. The external-platform identity-binding convention in Section 2.2 provides one way to verify that a linked platform account is controlled by the Neusnet identity.

**`status`** — string. Optional. A short free-text presence or status message, analogous to a chat platform's status field (for example, `"writing"`, `"away until Friday"`, or `"open to discussions about modal logic"`). Unlike `bio`, which describes the user in a relatively stable way, `status` is intended to be updated frequently and reflects the user's current state or availability.

Clients may display status alongside the user's display name in profile views, user browsers, and other social interfaces. There is no protocol-level mechanism for distinguishing online from offline presence. `status` is purely a user-published string, and its freshness is indicated by the identity document's `timestamp`.

**`recovery_keys`** — array of strings. Optional but strongly recommended. One or more `nid1`-encoded public keys of the user's registered recovery keypairs. Entries must be distinct — a key listed twice must not count twice toward a threshold — and must differ from the identity's own key where the primary identity is also a native `nid1` identity. A single recovery key is the recommended default for most users.

**`recovery_threshold`** — integer. Optional. The minimum number of recovery-key signatures required to authorize a recovery rotation (see Section 6.2). Defaults to `1` if absent.

Users who want stronger recovery security may register multiple recovery keys and set a higher threshold. For example, `recovery_threshold: 2` with three registered keys requires any two to cooperate.

The threshold must be at least `1` and must not exceed the number of registered `recovery_keys`. Supplying a threshold when no recovery keys are registered is invalid.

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

A newer identity document supersedes an older document for ordinary profile information when it has a strictly later timestamp. Documents with equal timestamps but different contents are conflicting versions; clients should not silently assume that one is authoritative. The special problem of determining which identity document governs recovery-key authorization is discussed in Section 8.1.

### 5.3 Identity Document Discovery

For a native Neusnet user identifier (`nid1...`), the address of that user's identity directory is derived deterministically from their public key.

**Step 1 — Derive the IPNS name from the keypair**

1. Take the 32-byte Ed25519 public key.
2. Encode it as a `PublicKey` protobuf (key type `Ed25519`, data equal to the 32 public-key bytes).
3. Compute the SHA-256 multihash of the protobuf encoding.
4. Encode the result as a CIDv1 with codec `libp2p-key` and base32 encoding.

This produces the user's IPNS name — the `k51qzi5...`-style identifier seen in examples throughout these documents. This is the native IPFS/IPNS derivation for Ed25519 keypairs, compatible with standard IPFS tooling.

**Step 2 — Resolve the IPNS name to a directory**

The IPNS name resolves to an IPFS [UnixFS](https://github.com/ipfs/specs/blob/main/UNIXFS.md) directory object. Per-user documents are published as named paths under this directory root:

```text
ipns://<user's IPNS name>/
├── identity.json       ← identity document
├── review-index.json   ← public review index (see hosting.md §6.6)
└── rotations/          ← key rotation declarations
    └── <rotation-record>.json
```

The identity document is retrieved at:

```text
ipns://<user's IPNS name>/identity.json
```

The public review index is retrieved at:

```text
ipns://<user's IPNS name>/review-index.json
```

The review index is an optional signed list of public review records and their retrieval locations, as specified in `hosting.md` §6.6. It is not a collection of positive endorsements and does not imply that all listed records have positive values.

The name `review-index.json` is used for new publications because it describes the index's actual function. A client may check the former `endorsements.json` path as a transition aid, but new publishers should use `review-index.json`.

This directory structure means a single IPNS record anchors the documents associated with a native user identity. Adding future per-user document types requires only publishing to a new path under the same root, without changing the IPNS name or derivation formula.

For alternative identity substrates, discovery follows the conventions of that substrate or the relevant Neusnet integration. For example:

- AT Protocol DIDs can be resolved through the AT Protocol DID-resolution mechanism. A Neusnet integration must define how an optional Neusnet identity document is located.
- Nostr identities may publish identity information through Nostr profile metadata or a Neusnet-specific event convention.
- W3C DIDs are resolved through the resolution mechanism specified by the relevant DID method.

Clients encountering a user identifier for the first time should attempt identity-document discovery lazily. Retrieving an identity document is not required before displaying or computing with a valid review record that references the identifier.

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
  "timestamp":       <unix timestamp>,
  "old_signature":   "<signature by old credential>",
  "new_signature":   "<signature by new credential>"
}
```

A valid standard rotation declaration must be signed by **both** the old credential and the new credential. This proves that the new credential's controller also controlled the old credential at the time of rotation.

`old_id` and `new_id` must differ.

**What is signed**

Every signature on a rotation declaration — `old_signature`, `new_signature`, and each entry of `recovery_signatures` in a recovery rotation — is made over the JCS canonical form of the same five fields:

```json
{
  "neusnet_version": 1,
  "type": "key_rotation",
  "old_id": "<old identifier>",
  "new_id": "<new identifier>",
  "timestamp": 0
}
```

No signature covers any other signature. The signature fields are all excluded from the common signed payload.

A declaration carries exactly one of `old_signature` (a standard rotation) or `recovery_signatures` (a recovery rotation). A declaration carrying both is invalid, since it would be ambiguous which authorization mechanism it relies on. Both forms require a valid `new_signature`.

Upon encountering an unambiguous valid rotation declaration, clients should:

- Treat the old and new identifiers as credentials belonging to the same logical identity.
- Resolve user references through the rotation history so that the old and new identifiers are not presented as unrelated users.
- Recognize that reviews and other signed records issued under the old identifier remain attributable to the same identity.
- Display a clear indicator that a rotation has occurred, including the timestamp and the previous identifier, so users are aware the identity has a history under a different credential.

The original signed records must be preserved. A rotation does not rewrite the `reviewer` field of previously published review records, change their signatures, or alter their logical review identifiers.

**Chains and competing rotations**

Rotations chain: if A rotates to B and B later rotates to C, content signed under any of the three credentials belongs to one identity, whose current credential is C.

A client follows the chain until it ends or until it reaches a point it cannot follow unambiguously:

- If valid declarations for the same `old_id` name **different** new identities, the identity is **contested**. A compromised old credential can issue a rotation of its own, so competing valid rotations are a real possibility. Nothing in this specification says which declaration is authoritative. Clients must not silently pick one; they should mark the identity as contested and avoid merging identities beyond the fork.
- Several valid declarations naming the same `new_id` do not create a fork, although each declaration must still be independently authorized.
- If a chain loops back on itself, traversal ends at the last identity before the repeated identifier. Clients should report the cycle as an invalid or contested identity history rather than continue indefinitely.

A rotation declaration is itself content-addressable and should be propagated alongside the identity document.

### 6.2 Recovery Key Rotation

If the primary credential is lost but a sufficient quorum of recovery keys was registered, those recovery keys may collectively authorize a rotation declaration in place of the old credential.

A recovery rotation has this form:

```json
{
  "neusnet_version": 1,
  "type": "key_rotation",
  "old_id": "<user identifier being retired>",
  "new_id": "<user identifier taking over>",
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

Clients verify a recovery declaration by:

1. Determining the recovery keys and threshold authorized for `old_id`, using the identity document that the client treats as authoritative for that identity. Section 8.1 explains why this is not straightforward.
2. Counting the **distinct** authorized recovery keys that have a valid signature among the `recovery_signatures`.
3. Ignoring entries from keys that are not authorized or whose signatures do not verify. Since the array of recovery signatures is not itself covered by a signature, a relay could append entries. A key counts only once, however many times it is listed.
4. Confirming that the number of distinct valid authorized signatures meets or exceeds the `recovery_threshold`, defaulting to `1` if that field is absent.
5. Verifying `new_signature` against the new primary credential.

If all checks pass, the recovery rotation is valid and treated identically to a standard rotation for identity continuity.

A recovery rotation is not authorized by the old primary credential. Its authority comes from the recovery keys registered for that identity before the loss or compromise of the primary credential.

### 6.3 Rotation Declaration Discovery

A rotation declaration is published under the `/rotations/` path of the **new** identity's IPNS directory:

```text
ipns://<new identity's IPNS name>/rotations/<rotation-record>.json
```

The filename should uniquely identify the declaration. A timestamp alone may not be sufficient because two competing declarations can have the same timestamp; a content-derived identifier or another collision-resistant naming convention is preferable.

The declaration goes under the new identity because the new credential is the one party that can always publish there. After a recovery rotation, the old credential is assumed to be unavailable, so the old identity's directory may no longer be updated.

A standard rotation may also be published under the old identity's `/rotations/` directory before the old credential is retired. This lets clients that still follow the old identity learn of the rotation directly.

When a client accesses an identity document, it should lazily check the associated `/rotations/` directory for declarations naming that identity as `new_id`. A client that follows only the old identity, and finds no declaration there, may learn of a rotation through propagation instead: when it encounters the new identity (its content, its review records, or its public review index), it can read that identity's `/rotations/` directory and discover whom it succeeds.

Clients should cache and propagate valid rotation declarations alongside the associated identity documents so that identity continuity can be reconstructed by other peers.

### 6.4 Identity Continuity in the Review Graph

A valid, unambiguous rotation chain establishes that its identifiers belong to one logical user. Clients should not treat the old and new credentials as independent users merely because their identifiers differ.

The identifiers and signatures in existing review records remain unchanged. A review issued under an old credential is still verified using the rotation history and attributed to the same logical identity. A review issued under the new credential is likewise attributed to that identity.

For purposes of resolving user entities and displaying relationships, clients should recognize the rotation chain as one identity. However, identity continuity does not by itself rewrite a review's identity tuple or its derived `review:` identifier.

This creates an unresolved interaction with review supersedence: `reviewer` is part of the review identity tuple, so a review issued under a new identifier may not have the same tuple as an otherwise corresponding review issued under an old identifier. The same issue affects editing or continuing a post originally created under the old credential.

Clients must not silently treat two records with different review identifiers as the same signed record. The exact rules for cross-credential review supersedence and continuity of post identifiers require further specification (see Section 8.4).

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

Aggregation of linked identities does not change the underlying signed records or their original reviewer identifiers. It changes how the client interprets the corresponding user entities for graph computation. The exact treatment of multiple current reviews from different linked identities that collapse onto the same reviewer-target-dimension combination remains an open issue (see Section 8.5).

---

## 8. Open Questions

**8.1 Which identity document is authoritative for recovery keys?**

A recovery rotation is authorized by the recovery keys registered for the old identity — but the identity document that registers them is itself signed by the primary credential. A compromised primary credential can therefore publish a new document naming recovery keys of the attacker's choosing and then use those keys to "recover" the identity to itself.

"Use the most recent identity document" is not a safe answer, because the attacker can sign a new identity document after compromising the primary key.

One possible direction is to make recovery-key changes effective for authorizing rotations only after a grace period (for instance, 14–30 days) from when clients first observe the change, with the previous set remaining authoritative during that interval. This could give a legitimate owner time to notice a fraudulent change and act with the original recovery keys.

Other approaches could make changes to recovery keys require authorization from the existing recovery quorum, or establish a separately signed, append-only recovery-policy history. The right balance between initial setup, later flexibility, and resistance to primary-key compromise remains unresolved.

**8.2 Competing rotations.**

A compromised primary credential can issue a standard rotation to a key of the attacker's choosing, while the legitimate owner can answer with a recovery rotation. This can produce two valid declarations for the same `old_id`, naming different successors.

Timestamps cannot reliably arbitrate: they are self-reported, and an attacker can backdate a declaration.

One possible direction is for a recovery-authorized rotation to outrank a standard rotation, since recovery exists partly to handle compromise of the primary credential. Competing declarations of the same kind could remain contested until the user resolves them.

Section 6.1 currently requires clients not to choose silently. The reference implementation may report such a fork as `contested` and leave the policy to the client.

**8.3 Finding a successor from the old identity alone.**

Because a recovery rotation cannot be written under the old identity's directory when the old credential is lost, a client that tracks only the old identity and never encounters the new one has no direct way to learn of the rotation. It depends on propagation from peers or on encountering the new identity elsewhere.

One possible improvement would be for a new identity document to include a pointer to the identity it succeeds, allowing a client that encounters the new identity to confirm and cross-check the claim. Whether that is sufficient, or whether the old identity needs some additional discovery mechanism, remains open.

**8.4 Review identity and post continuity across key rotation.**

The review identity tuple includes the `reviewer` identifier, and a post's stable review identifier is derived from that tuple. When an identity rotates to a new credential, a new review issued under the new identifier may not share the tuple or identifier of an otherwise corresponding review issued under the old credential.

This raises several related questions:

- Should a new credential be able to update an existing review while retaining the old `reviewer` identifier?
- Should clients treat records from different credentials in one verified rotation chain as competing versions of the same logical review when their targets and dimensions match?
- How should a post created under the old credential retain its review identifier when edited after rotation?
- How should clients avoid counting duplicate reviews from the same logical user as separate contributions?

The identity specification establishes continuity of the user, but the precise cross-credential rules for review supersedence and post identity must be coordinated with `reviews.md`.

**8.5 Aggregation of linked identities and overlapping reviews.**

The `aggregate_linked` preference allows a client to treat a mutually linked identity cluster as one graph node. However, two identities in that cluster may have independently issued current reviews of the same target in the same dimension.

The protocol must eventually define whether these remain separate contributions when the identities are aggregated, whether one supersedes another under some rule, or whether the client should retain separate reviewer provenance while aggregating only affinity relationships.

This issue is distinct from key rotation: linked identities remain independent credentials, whereas rotated identifiers represent successive credentials for one identity.

**8.6 Alternative identity signing profiles.**

Alternative identity substrates can provide stable user identifiers and public verification keys, but their native signing formats are not necessarily designed to sign arbitrary Neusnet JSON objects directly.

A complete integration profile is needed for each supported substrate. It must define the exact signed payload, signature representation, key resolution, historical verification, and rotation behavior. The protocol should not imply full compatibility merely because an identity identifier can be resolved or used for login.