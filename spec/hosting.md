# Neusnet Specification: Content Hosting and Distribution

*Working draft — design phase*

This document specifies how Neusnet review records, referenced content, identity documents, and discovery information are hosted, retrieved, and distributed across the network. It is a companion to [reviews.md](reviews.md) (Review Protocol), [identity.md](identity.md) (Identity), [README.md](../README.md) (overview and motivation), and [client-recommendations.md](../client-recommendations.md) (client implementation recommendations).

---

## 1. Design Principles

**No single hosting substrate is required.** Neusnet records and referenced content can be hosted on [IPFS](https://ipfs.tech), [BitTorrent](https://www.bittorrent.org), conventional web servers, or any other addressable storage system. The review protocol defines the logical identity and signed contents of a review independently of the storage location of the review record itself.

**Target identifiers may also specify retrieval mechanisms.** A review identifies its target using the `target_type` and `target` fields. For Neusnet-native entities, such as users, categories, and other reviews, the target identifier is interpreted through Neusnet's identity and review mechanisms. For external content, the identifier may itself be a URI that specifies or implies how the content can be located and retrieved: an HTTPS URL, IPFS URI, BitTorrent magnet URI, or platform-specific identifier, for example. The identifier names the target; its scheme and the relevant client integration determine how to retrieve it.

**Review records and their targets are distinct.** A review is a signed Neusnet record. Its target may be another Neusnet post, an external resource, a user, or a category. A Neusnet post is itself a review record; it does not require a separate post-metadata object. External content remains at its original identifier and does not need to be imported into Neusnet before it can be rated, tagged, or forwarded.

**Immutable addressing is preferred where practical.** Content-addressed storage — where an identifier is based on a cryptographic digest of the addressed data — provides integrity guarantees that mutable server-hosted content cannot. Clients should prefer immutable references, such as IPFS CIDs or BitTorrent info hashes, where appropriate, and treat mutable references such as HTTPS URLs and IPNS names with suitable caution.

**Distribution is a social act.** Review records and content remain available because participants retain and re-serve them. There is no central Neusnet content delivery network or mandatory hosting provider. Availability depends on whether someone continues to host a resource. The trust graph can inform what content a client chooses to preserve, but an aggregate rating does not guarantee that any particular peer will host something.

**Discovery is distinct from authority.** Peers can relay and cache signed records without becoming their authors or endorsers. The original review signature establishes the reviewer's authorship and endorsement. A relay's role is to make the record available, not to alter its meaning or lend it additional authority.

**Interoperability over replacement.** Neusnet does not require participants to abandon existing platforms. Client integrations can apply Neusnet ratings, tags, and posts to content from other systems, while hosting and transport mechanisms make Neusnet's own records available. These are related but distinct uses of other protocols.

---

## 2. Substrate Taxonomy

Hosting and distribution mechanisms fall into three broad categories:

| Category | Examples | Primary role |
|---|---|---|
| **Storage and retrieval** | IPFS, BitTorrent, HTTPS | Hosting signed review records and referenced content |
| **Peer-to-peer discovery and transport** | libp2p PubSub, Matrix, XMPP | Exchanging records, notifications, and synchronization information |
| **Publication indexes and feeds** | Signed review indexes, RSS, Atom | Discovering published records or making selected content discoverable |

These categories are not mutually exclusive. A deployment may use several mechanisms simultaneously, and a particular resource may be reachable through more than one mechanism.

Other protocols, including ActivityPub, AT Protocol, and NNTP, can also be adapted to carry Neusnet records. They are primarily discussed in [client-recommendations.md](../client-recommendations.md) because their most immediate use is integrating Neusnet with existing content and discussion systems. An adapter may additionally use their storage, event, or publication facilities to distribute Neusnet data, but the review protocol does not depend on any such adapter.

The review protocol does not require a particular storage or transport substrate. It requires that clients be able to identify targets, verify signed review records, and apply the record identity and supersedence rules.

---

## 3. Native Decentralized Storage

### 3.1 IPFS

**IPFS (InterPlanetary File System)** is a preferred hosting substrate for native Neusnet records and any content users choose to host there. Its central feature is content addressing: an IPFS Content Identifier (CID) is based on a cryptographic hash of the addressed data, together with information identifying how that data is represented.

This means:

- A CID identifies particular addressed data rather than a server location. Any reachable peer that has the data can provide it.
- A client can verify that retrieved data matches its CID.
- Changing the addressed data produces a different CID.
- Identical underlying content produces the same CID when added using the same addressing and encoding parameters.
- A CID does not guarantee that anyone will continue hosting the data. Availability still depends on reachable providers retaining it.

IPFS content addressing and CID structure are described in the [IPFS documentation](https://docs.ipfs.tech/concepts/content-addressing/).

#### What is hosted on IPFS

A deployment may store the following as IPFS objects:

- **Signed review records**, including ratings, tags, and posts. Each particular signed record can have its own CID.
- **Content payloads** that users choose to host, including images, audio, video, documents, archives, and other media.
- **Identity documents**, with each published version represented by a distinct CID.
- **Public review indexes**, with each published snapshot represented by a distinct CID.
- **Key rotation declarations**, which are independently retrievable signed records.

A Neusnet post is a review record. Its `body` is part of that signed record, not a separate post-metadata file. A post's logical identifier is derived from its review identity tuple, as specified in `reviews.md` §2.6. That identifier remains stable when the post is edited or superseded, while the CID of the particular signed record changes.

If a review record is stored on IPFS, its CID is a retrieval identifier for that particular record. It is not a replacement for the logical `review:` identifier used when targeting the post in the review graph.

#### IPNS and mutable identity directories

**IPNS (InterPlanetary Name System)** provides mutable, cryptographically verifiable pointers to IPFS paths. An IPNS name can remain stable while the CID to which it resolves changes.

For native Neusnet identities, the IPNS name is derived from the user's public key according to `identity.md` §5.3. The IPNS name points to a per-user directory containing the user's identity document, public review index, and key rotation declarations:

```text
ipns://<user's IPNS name>/
├── identity.json
├── review-index.json
└── rotations/
    └── <rotation-record>.json
```

The identity document and public review index are retrieved from their respective paths under that directory.

IPNS is used for this mutable identity-directory pointer. It is not used as a stable identifier for individual Neusnet posts or review records. Those records have their own logical review identifiers and may additionally have content-addressed retrieval locations.

IPNS records published through the Distributed Hash Table can take time to propagate and resolve. Clients should not rely on an IPNS update as the sole mechanism for timely notification of a new review or post. They may use a separate gossip or notification channel to announce new records and updated directory contents.

IPFS supports **IPNS over PubSub**, which can accelerate publication and resolution for peers subscribed to the relevant topics. In Kubo this functionality is experimental and is not enabled by default. It depends on an initial discovery step and should be treated as an optional optimization, not a universal or guaranteed delivery mechanism. See the [IPNS documentation](https://docs.ipfs.tech/concepts/ipns/) and [IPFS builder best practices](https://docs.ipfs.tech/how-to/best-practices-for-ipfs-builders/).

### 3.2 BitTorrent

**BitTorrent** is a viable alternative or complement to IPFS for hosting content, particularly large files such as video, audio, and document archives. Its swarm model is well-suited to popular content that many peers want simultaneously.

A Neusnet review may target a BitTorrent **magnet URI**, such as:

```text
magnet:?xt=urn:btih:<info-hash>
```

BitTorrent v2 also supports magnet URIs using the `btmh` topic and a multihash-formatted info hash. The magnet URI identifies the torrent metadata needed to retrieve the content; the torrent's piece hashes provide integrity checks for the downloaded data. See [BEP 9: Extension for Peers to Send Metadata Files](https://www.bittorrent.org/beps/bep_0009.html).

The magnet URI is the content target itself. It does not need to appear inside a separate Neusnet metadata file or content-reference object.

BitTorrent is less convenient than IPFS for small individual records, especially when the overhead of creating and distributing torrent metadata is significant relative to the payload. The recommended pattern is:

- Use ordinary transport or IPFS for small signed review records and identity information.
- Use IPFS for small and medium content payloads where convenient.
- Use BitTorrent for large media files or other content that benefits from swarm distribution.
- Where possible, provide an IPFS reference alongside a magnet URI so clients have an alternative retrieval method.

A torrent's info hash is not the same field as a Neusnet review's optional `target_hash`. The former identifies the torrent metadata; the latter is a signed assertion about the exact content payload the reviewer encountered.

A magnet URI can be a direct review target. It can also be embedded as a media source in an HTML post body, but ordinary browser media elements cannot retrieve BitTorrent content from a magnet URI without client support. A Neusnet client that supports BitTorrent media sources would need to resolve the magnet URI through a BitTorrent implementation and provide the retrieved media to its renderer.

### 3.3 External Media Referenced by Post Bodies

A Neusnet post can include text and embedded media in its `body`. The body is part of the signed review record; the media payloads it references can remain hosted separately.

This is distinct from a Forward post that targets an external media resource. In a Forward post, the external resource is the post's target and the body comments on it. In an embedded-media post, the media is part of the presentation of the post itself, alongside its textual content.

When `body_format` is `text/html`, or identifies a Markdown format that supports raw HTML, a post can use ordinary HTML media elements to reference external resources. For example:

```html
<p>A short introduction to the video:</p>
<video controls>
  <source src="ipfs://<cid>" type="video/webm">
  <source src="https://example.org/video.webm" type="video/webm">
  <source src="magnet:?xt=urn:btih:<info-hash>" type="video/webm">
</video>
```

The example illustrates several possible references to the same media. It does not imply that every browser can resolve every URI scheme natively.

An ordinary browser can generally retrieve HTTP or HTTPS media directly. An `ipfs://` reference requires a native protocol handler, a client-provided resolver, or translation through an IPFS HTTP gateway. A BitTorrent magnet URI requires a BitTorrent-capable client or resolver. Neusnet clients may provide these facilities so that authors can use canonical content identifiers in their posts without hard-coding a particular gateway or server.

HTML's `<source>` element can offer alternative media resources, including alternatives selected by media type or browser capabilities. Browsers can try sources sequentially when a format is unsupported or a source fails, but source-selection behavior is not a universal substitute for protocol-specific retrieval and fallback logic. A Neusnet client may provide additional resolution and fallback behavior where necessary.

For images, `<picture>` and `<source>` can provide alternative formats, sizes, and media-condition variants, with an `<img>` fallback. These elements are useful for responsive and format-specific image selection; clients should not assume they guarantee retry against another mirror whenever a chosen server is unavailable.

The review record's optional `target_hash` applies to the review's target, not automatically to every media resource referenced from its body. Authors who want verifiable, immutable media references should prefer content-addressed identifiers such as IPFS CIDs. A client may independently verify those identifiers when retrieving the media.

Clients must treat HTML bodies as untrusted input. They should sanitize markup before rendering, disable executable scripts and unsafe active content, and provide user controls over remote resource loading. A valid Neusnet signature authenticates the record's signer; it does not make the HTML or its referenced resources safe. The body-format and rendering requirements are specified in `reviews.md` §2.7.

### 3.4 Pinning and Preservation

Content on IPFS remains available only while at least one reachable peer retains it. Pinning instructs an IPFS node to preserve selected data rather than treating it as disposable cache.

Clients should provide configurable pinning and retention policies. These policies should distinguish review records from large referenced payloads.

**Review records** are graph evidence. A current public rating or tag may matter whether its value is positive, negative, zero, or null. Negative reviews can help push content below a visibility threshold; zero-valued reviews are active evidence; and records from reviewers with negative affinity can still contribute useful evidence through sign reversal. A client should not discard or refuse to relay a valid current public review merely because its value or the reviewer's affinity is negative.

A reasonable default is to retain current public review records that contribute to the local graph, together with current null-valued records that preserve the latest known state of a review. A null-valued record with no body does not create a rating triangle, but it may be necessary to prevent an older signed version from being resurrected. Historical superseded records need not be retained or exchanged by default, though clients may preserve them for auditing or recovery.

When resources are limited, a client may prioritize which records to cache or pin and may provide only a partial view of the graph. It should not present such a view as complete. In particular, a client that discards current records or tombstones may later rediscover stale versions and must take care not to treat them as current merely because the superseding record has been forgotten locally.

#### Derivation distance and retention priority

The review protocol assigns each derivation a distance and a corresponding distance weight:

`w(d, δ) = 1` when `d = 0`

`w(d, δ) = δ^d` when `d > 0`

Here, `d` is the derivation's distance and `δ` is the evaluator's configured distance-weighting parameter. Direct evidence has weight 1, while more distant derivations receive progressively less weight when `δ` is below 1.

A client may use these weights as one signal when deciding which derivations to explore and which supporting review records to cache or pin. It may also offer a configurable **minimum distance-weight threshold**, `ε`, in the range [0, 1]. Under this policy, derivations with `w(d, δ) >= ε` are considered sufficiently close to receive priority for computation and preservation. The comparison is inclusive.

This threshold is a local resource-management policy, not a new protocol aggregation parameter. It does not replace or change `δ`, and it need not be the same across clients. Setting `ε = 0` disables this cutoff: even derivations with zero distance weight remain eligible for priority. A higher threshold favors nearer derivations.

The relationship between the two settings has some useful consequences:

- When `δ = 1`, every distance layer has weight 1, so a threshold in [0, 1] does not exclude derivations based on distance.
- When `δ = 0`, only distance-zero derivations have positive weight. A positive threshold therefore prioritizes only direct derivations, while a threshold of zero also includes more distant derivations with zero weight.
- For intermediate values of `δ`, the threshold corresponds to a maximum distance beyond which derivations no longer qualify, subject to the chosen values of `δ` and `ε`.

Distance is a property of a derivation in the context of a particular evaluator, target, and dimension. It is not an intrinsic property of an individual review record. The same record may support many derivations at different distances and in different parts of the graph. Its local usefulness therefore depends on which views and aggregates the client is trying to support.

A client can use the greatest distance weight among the currently known relevant derivations supported by a record as one practical measure of that record's local priority. It may also consider how many useful derivations the record supports, which views the user cares about, and the cost of retaining or retrieving the record. These are local heuristics; they do not establish a universal ranking of records.

A distance-weight threshold should not be treated as proof that a record is permanently useless. The graph is open-ended: newly discovered records may create new derivations, including shorter or otherwise more useful ones that depend on a record the client had previously considered unimportant. Clients should avoid irreversibly discarding records solely because no currently known derivation involving them meets the threshold.

A tombstone does not create a rating triangle or support a derivation, so it has no distance weight of its own. When a client uses a distance-weight threshold to decide what to retain, a tombstone should normally inherit the retention priority of the review state it supersedes. If that prior state would have qualified for retention under the client's threshold, the tombstone should be retained in its place. If the prior state would not have qualified, the client may prune the tombstone along with the superseded state. This priority can be carried forward through a sequence of superseding tombstones.

A client that uses a threshold to omit derivations from its local calculations is calculating with a restricted set of derivations. Such results are partial and should be treated accordingly. This matters especially because the aggregation formula's shared normalizer includes all represented distance layers, including layers whose direct distance weight is zero. Excluding derivations or entire layers can therefore affect an aggregate through normalization as well as by omitting their direct weighted contributions. The threshold does not authorize a client to silently redefine the aggregation formula.

A client may also use its local distance-weight policy as one consideration when choosing which current public records to advertise in its optional review index. Such a choice is a publisher's local availability policy, not a statement that unadvertised records are unimportant or irrelevant to other users. A different client's graph, interests, and `δ` setting may make those records useful to it.

**Referenced media and other large payloads** can be handled separately. A client may use its visibility threshold, selected categories, explicit user choices, file-size limits, and storage availability to decide which payloads to retrieve and pin. A post can remain available as a signed review record even when the client defers retrieving its embedded media.

**Identity documents and key rotation declarations** should be retained when needed to identify users and verify their identity history.

A client may also support remote pinning services such as [Pinata](https://pinata.cloud) or other IPFS pinning providers. This can help keep selected content available while a user's own device is offline. Remote pinning should remain user-configurable; a client should not choose a service or disclose the user's content to one without the user's knowledge.

Pinning is a storage and availability decision, not a protocol-level guarantee. A client may unpin material when it is no longer useful, when storage is constrained, or when the user changes their retention preferences.

A pinning set is a natural default source for deciding what to include in a published review index, but the two are not identical. A client may pin records it does not advertise, advertise records it does not locally pin, or choose not to publish an index at all.

---

## 4. Conventional HTTP Hosting and Retrieval

Any content available at an HTTP or HTTPS URI can be a Neusnet content target. Plain web hosting is the most widely available and easiest substrate to integrate with, and it enables Neusnet to begin working over the existing internet without requiring content to migrate.

A review can target an external HTTP or HTTPS URI directly. In this case, the target identifier also tells the client how to attempt retrieval: it can issue an ordinary web request to the URI, subject to the server's access controls and availability.

HTTP can also host Neusnet's own signed records, identity documents, and public review indexes. A deployment could publish a user's review records as static JSON files and provide an index that lists the records and their retrieval URIs. This permits a relatively simple hosting arrangement without requiring IPFS, BitTorrent, or a continuously running peer-to-peer service.

Clients and hosting services may use stable paths or content-addressed filenames for individual signed review records. The logical review identifier remains the identity used by the review graph; the HTTP URI is only a retrieval location for a particular record or version.

Clients should:

- Treat ordinary HTTP and HTTPS targets as potentially mutable and dependent on the origin server's availability.
- Verify a `target_hash` against retrieved bytes when the required content is available.
- Distinguish a failed retrieval from an invalid review: a valid signed review may refer to content that is temporarily or permanently unavailable.
- Consider caching content locally when useful and permitted.
- Offer users a way to preserve important content through IPFS, BitTorrent, or another durable hosting substrate.

HTTP cache validators such as ETags may help clients avoid unnecessary transfers, but they are not substitutes for the cryptographic `target_hash` when verifying a particular content snapshot.

Plain HTTP hosting is appropriate for early experimentation, for reviewing external content, and for publishers who control their own servers and accept the availability tradeoffs. It can also host Neusnet records and indexes, but it is not recommended as the sole hosting strategy for material intended to remain available independently of one server.

---

## 5. Peer-to-Peer Discovery and Transport

### 5.1 Matrix

**Matrix** is a decentralized, federated protocol for real-time communication. Its rooms provide shared event histories replicated among participating homeservers. Matrix can serve as a gossip and notification substrate for Neusnet.

A Neusnet client could publish custom Matrix events containing:

- A complete signed public review record.
- A URI or CID from which a signed review record can be retrieved.
- An announcement that a peer's public review index or identity directory has been updated.
- Other application-specific discovery information.

Review records are signed by their original reviewers. The Matrix event's server-level signature and federation history do not replace the Neusnet review signature. A receiving client must validate the enclosed review record using the Neusnet identity and review protocols, just as it would if the record had arrived through another transport.

Matrix rooms maintain event graphs and synchronize room data through federation. Clients should not assume that a room provides one universally authoritative linear ordering of Neusnet records. The review protocol's own tuple and timestamp rules determine which record is current, irrespective of the order in which Matrix events or other copies arrive. See the [Matrix specification](https://spec.matrix.org/latest/).

Matrix can provide useful access controls through room membership and room permissions. A client may choose to use private or invite-only rooms for exchanging records among a selected peer group. It may also use a user's trust relationships to help decide which rooms to join or which peers to invite.

However, Matrix room membership is not itself a Neusnet review or trust-graph relationship. Joining a room, being invited to one, or receiving an event from a room does not automatically establish affinity with its members. Likewise, Matrix room permissions do not grant moderators any authority over Neusnet content or another user's personal feed.

Matrix is an optional delivery and synchronization mechanism. Clients should retain other ways to discover records and recover after being offline or missing events.

### 5.2 XMPP

**XMPP (Extensible Messaging and Presence Protocol)** is a federated messaging protocol with a publish-subscribe extension, [XEP-0060](https://xmpp.org/extensions/xep-0060.html), that provides a mechanism for broadcasting structured information to subscribers.

XMPP PubSub nodes could serve as gossip channels for signed review records, record retrieval URIs, public-review-index updates, and other discovery notifications. Depending on the service's supported features, events may carry their payload directly or notify subscribers that new data is available elsewhere.

XEP-0060 supports configurable node access models and optional persistence of published items. Clients must not assume that every PubSub service retains all published items or supports every optional feature. A client that relies on XMPP for notification should still have a way to retrieve missed records and reconcile its local cache.

XMPP is a viable alternative to Matrix for deployments that prefer XMPP infrastructure. Neither protocol is required by the Neusnet review or identity protocols.

### 5.3 libp2p Publish-Subscribe

Where a deployment already uses libp2p, its publish-subscribe protocols can provide a peer-to-peer gossip mechanism without relying on a messaging service such as Matrix or XMPP.

A topic can be used to announce newly issued review records, changes to a public review index, or other discovery events. The announcement may carry the full signed record or a reference through which peers can retrieve it.

PubSub is a dissemination mechanism, not a durable storage guarantee. Peers may be offline, fail to receive a message, or join a topic after an announcement has already propagated. A deployment should pair real-time gossip with a way to request records and reconcile missed updates.

The peer-discovery mechanism is also separate from PubSub itself: a peer must first discover and connect to other peers capable of exchanging messages on the relevant topic. See the [libp2p PubSub documentation](https://libp2p.io/docs/pubsub/).

---

## 6. Review Record Discovery and Exchange

### 6.1 Review Record Exchange

Peers exchange original signed review records. The review protocol defines each individual review record as its wire-format unit; it does not require a separate `review_collection` envelope or distinguish an owner's own reviews from records cached from other reviewers.

A transport may batch multiple records into one message or response for efficiency, but each record remains independently identifiable and verifiable.

The recommended default is to exchange the **complete current public review records** that match a peer's request or synchronization criteria, rather than making the recipient first retrieve a list of identifiers and then separately fetch every record. This gives the recipient the signed content it needs to validate the review and incorporate it into the local graph.

The `body` field means that records can vary significantly in size. Many ratings and tags will be small, but posts may contain longer text in different supported formats, including plain text, Markdown, and HTML. Implementations should therefore:

- Avoid assuming that every record is small enough to fit into one message or batch.
- Support transport-level streaming, chunking, or separate transfer of unusually large records.
- Where necessary, allow a peer to advertise a retrieval URI and let the recipient fetch the complete signed record separately.
- Never treat an incomplete record or an unsigned projection of a record as though it were the complete signed review.

The transport does not change the contents of a review record. Relays must preserve the original signed record so that recipients can verify its signature and reviewer identity.

Private review records and derived information that depends on them must never be transmitted. Public null-valued records must be exchanged when they are the current record for a review tuple, even when they contain no body. Such records may be necessary to inform peers that an earlier public rating, tag, or post has been withdrawn.

### 6.2 Cached Review Distribution

Peers may serve not only their own current public review records but also **cached copies of review records** they have retrieved from other peers. This allows a client to obtain useful graph information from nearby or trusted peers without first contacting every original reviewer.

A peer that caches a record is a relay, not the author of that record. It does not acquire the reviewer's authority or endorsement merely by preserving or forwarding the record.

A client can use two complementary approaches:

- **Fast approximate mode:** Cached records from proximal peers are available immediately and provide a useful working approximation of the graph.
- **Lazy reconciliation:** The client contacts more distant peers and, where appropriate, original reviewers to discover newer records and update its local view.

All exchanged records retain their original signatures. A valid signature establishes that the record was signed by the identified reviewer, but does not establish that the record is the newest one or that a peer has supplied every relevant record.

When a client discovers multiple records for the same logical review tuple, it must apply the credential-precedence, recovery-revocation, and timestamp rules in `reviews.md` §2.3. In particular, records signed by predecessor and successor credentials may have different precedence even when their timestamps suggest the opposite ordering. Clients must not prefer a record merely because it was received more recently from a peer.

The default exchange can focus on each review's newest known record, with older history available when requested or when a client has a particular reason to retain it. A client may cache historical records for auditing or recovery, but only the newest eligible record determines the current review.

Cached review distribution gives peers a way to provide useful local approximations of a broader graph. Clients should still treat aggregates as provisional: a cache may be incomplete or stale, and no peer can prove that it has supplied every relevant record or derivation.

Clients may prioritize which peers to contact based on their own trust graphs. They should not, however, treat a review as useless or discard it merely because its value is negative or its reviewer has negative affinity. Negative contributions, zero-valued contributions, and records from negatively rated users can all play important roles in the inference and aggregation rules.

Clients may also use local derivation-distance policies, as described in §3.4, when prioritizing the retrieval, caching, or exchange of records. Such policies depend on the client's own graph, settings, and interests; they do not establish a universal measure of a record's importance to other peers.

A client may retain records needed for supersedence and retraction even when they do not currently support a derivation above its local threshold. If it applies its threshold to long-term retention, however, current tombstones should inherit the retention priority of the review state they supersede, as described in §3.4. A client may retain a tombstone provisionally when it does not yet know the predecessor state, but this does not create a blanket exemption from the retention policy.

### 6.3 Discovering Referenced Content

A review record can introduce a content target that a client has not encountered before. The target identifier may itself provide a retrieval mechanism, or may require a client-specific resolver.

Clients should attempt retrieval using the target's supported scheme or integration:

- An IPFS CID can be retrieved from reachable IPFS providers.
- A BitTorrent magnet URI can be used to discover and retrieve the corresponding torrent.
- An HTTP or HTTPS URI can be fetched from the referenced server, subject to access restrictions.
- A platform-specific URI or identifier can be retrieved through the relevant client's integration or adapter.
- Other identifiers may require an application-specific resolver.

If a review includes a `target_hash`, clients can verify retrieved content against that signed assertion. The hash does not locate the content or prove that it remains available.

A Neusnet post targeting an external URI is a reference to that resource. The post's own body is contained in its signed review record; the external resource remains separately hosted.

When a supported body format embeds or references external media, those references are additional resource identifiers. A client can resolve them using the same storage and retrieval mechanisms described in this document. Their availability is independent of the availability of the Neusnet post record itself.

### 6.4 Identity Document Discovery

When a client encounters a Neusnet user identifier, it may lazily resolve that user's identity document using the mechanism specified in `identity.md`.

For a native Neusnet identity, the user's IPNS name resolves to the directory containing:

- `identity.json`
- `review-index.json` (the public review index)
- `rotations/`

The identity document provides the information needed to identify and present the user. The public review index provides an additional discovery path for records the publisher has chosen to make available.

Identity-document discovery is not a prerequisite for accepting a review record. A client can validate and compute with a review using its `reviewer` identifier and signature even if the user's profile information has not yet been retrieved. However, resolving accepted rotation history is necessary before a client can reliably compare records issued under predecessor and successor credentials.

Clients should not automatically crawl every item associated with every known user. Discovery should be guided by user preferences, graph relationships, local resource limits, and the content the client is currently trying to retrieve.

### 6.5 Notifications and Reconciliation

Gossip and messaging protocols can notify peers that new review records or updated discovery information are available.

A notification can carry the complete signed record or identify where the recipient can retrieve it. Notifications are useful for reducing discovery latency, but should not be treated as durable proof that the recipient has received every update.

A peer may be offline, join a room or topic after an event was published, or use a transport that does not retain old events. Clients therefore need a way to reconcile their local cache against peers, public review indexes, or other discovery sources after reconnecting.

Where a transport supports persistent event history, clients may use it to recover missed updates. Where it does not, clients can use notifications as prompts to request current records.

Notifications do not determine review supersedence. The review protocol's record identity, credential-precedence, and timestamp rules remain authoritative.

### 6.6 Public Review Index

A **public review index** is an optional, signed list of published review records and their retrieval locations. It is primarily useful when a hosting arrangement does not provide peer-to-peer discovery or another way to enumerate a user's available records.

For example, a user might publish their Neusnet records as individual JSON files on an ordinary HTTPS server. Another client that knows the user's identity could retrieve a single signed index from a well-known location and use it to discover the HTTPS URIs of the user's published review records. Without an index or a separate API, the client might know where the user's identity document is hosted but have no standardized way to discover the individual records.

When peers already exchange review records directly through gossip or another peer-to-peer synchronization mechanism, a separate index is generally unnecessary. The records themselves convey their contents and target identifiers, including any external media URIs embedded in supported body formats. The index is a fallback publication and discovery mechanism, not an alternative source of review authority and not a required part of peer-to-peer exchange.

The index is not a rating and does not create an inference rule. It advertises record availability. A resource's presence in an index does not necessarily mean that its publisher has numerically rated it positively; the publisher may have retained or hosted it for archival, caching, or other practical reasons.

A public review index is a signed JSON object:

```json
{
  "neusnet_version": 1,
  "type": "review_index",
  "owner": "<publisher's user identifier>",
  "generated": 0,
  "entries": [
    {
      "review_id": "review:<digest>",
      "record_uri": "https://example.org/reviews/<record>.json",
      "record_hash": "sha256:<hexdigest>"
    }
  ],
  "signature": "<signature over all other fields>"
}
```

**`neusnet_version`** — integer. Must be `1`.

**`type`** — string. Must be `"review_index"`.

**`owner`** — string. The Neusnet user identifier of the publisher of this index. The publisher may be the original author of all listed reviews, or may be a host or relay making signed records available. The index signature establishes who is advertising the retrieval locations; it does not replace the original reviewer's signature on each listed record.

**`generated`** — integer. Unix timestamp indicating when this snapshot of the index was produced. Peers may use it to assess freshness and decide whether to request an updated copy.

**`entries`** — array. Each entry identifies one logical review and a location from which a particular signed record can be retrieved.

- **`review_id`** — the stable logical review identifier derived from the review's identity tuple, as specified in `reviews.md` §2.6. This identifies the logical review independently of any particular signed version.
- **`record_uri`** — required URI through which the particular signed review record can be retrieved. This may be an HTTPS URI, IPFS URI, or another supported retrieval location. It identifies a particular retrievable record version, not the logical review across all its versions.
- **`record_hash`** — optional string. A cryptographic digest of the exact serialized record bytes available at `record_uri`, expressed as `algorithm:hexdigest`. A client may use it to verify that the retrieved representation matches the indexed version. The review's own signature must still be verified independently.

The index should list current public review records that the publisher makes available, including current null-valued records with no body when they supersede older public records. Such records may be essential to prevent an older rating, tag, or post from being resurrected.

A recipient that retrieves a record from an index must validate its signature and apply the review protocol's supersedence rules. The index does not make a record current or override a newer record obtained elsewhere. A stale index may point to records that have since been superseded; clients must reconcile them with any newer versions they know.

**`signature`** — string. Cryptographic signature over all other fields in JCS canonical form, using the publisher's identity-substrate signing algorithm (see `identity.md` §4).

For native Neusnet identities, the index is discoverable under the user's IPNS directory:

```text
ipns://<user's IPNS name>/review-index.json
```

A pinning set is a natural default source for constructing a public review index: a client will often want to advertise the review records it has deliberately retained and is prepared to serve. But pinning and publishing are separate choices. A client may publish only a selected subset of its pinning set, include records it can serve without locally pinning them, or decline to publish an index altogether. The index should not automatically disclose every item in a local cache or every resource the user has privately accessed.

A publisher may use local retention policies, including a derivation-distance threshold, as one consideration when selecting records for publication. Because that policy reflects the publisher's own graph and preferences, the index should not be presented as an exhaustive list of all records that could be useful to every recipient. Removing a record from an index does not retract the underlying review or guarantee that other peers delete copies they already have.

The index describes review records, not every external content payload referenced by those records. The review records and their bodies already contain the target identifiers and media references needed to locate that content. Separate content-preservation and provider-discovery mechanisms handle the payloads themselves.

A publisher should update the index when the advertised set changes and may periodically republish it so peers can assess freshness. Debouncing rapid changes and refreshing at least daily are reasonable implementation defaults, not protocol requirements.

The index is most useful when peers cannot otherwise enumerate or discover the publisher's available records. It is optional and should not duplicate peer-to-peer review exchange when that exchange already provides adequate discovery.

---

## 7. Open Questions

**7.1 Peer synchronization protocol.** The review protocol defines signed review records and how current records supersede older versions, but does not yet define a complete peer synchronization protocol. A future specification may need to define requests for records by reviewer, target, or review identifier; efficient change discovery; cursors or other incremental synchronization mechanisms; and how peers negotiate large record transfers.

**7.2 Public review index evolution.** The current public review index format provides a signed snapshot of advertised records. Future implementations may need conventions for list size limits, removal and expiration of entries, pagination, and more efficient partial updates. A resource's removal from an index should not be interpreted as a retraction of its underlying review or as a guarantee that all peers delete their copies.

**7.3 External identifier conventions.** Different platforms and content systems expose identifiers with different stability, canonicalization, and retrieval properties. The review protocol permits supported content identifiers but does not define a universal normalization scheme for every external platform. Specific adapters will need to document their identifier conventions and how they resolve content.

**7.4 Alternative platform transports.** ActivityPub, AT Protocol, NNTP, and syndication formats may be adapted to carry Neusnet records as well as exposing external content to Neusnet clients. Such adapters would need to define record serialization, signature preservation, privacy handling, and synchronization semantics. They should not be assumed to provide peer-to-peer review exchange merely because they can publish or federate content.

**7.5 Matrix room conventions.** If Matrix is used as a gossip substrate, conventions for room structure, custom event types, and access control need further specification. A client may seed rooms from its peer relationships, but room membership should remain a transport choice rather than an implicit Neusnet trust relationship.

**7.6 Pinning and preservation policy.** The protocol does not dictate which resources clients preserve or for how long. Implementation experience will be needed to establish useful defaults for storage limits, large media, remote pinning, cache expiration, derivation-distance thresholds, and the relationship between a user's local pinning choices and the resources they advertise through a public review index.