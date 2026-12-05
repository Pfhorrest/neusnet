# Neusnet Specification: Content Hosting and Distribution

*Working draft — design phase*

This document specifies how Neusnet review records, referenced content, identity documents, and discovery information are hosted, retrieved, and distributed across the network. It is a companion to [reviews.md](reviews.md) (Review Protocol), [identity.md](identity.md) (Identity), [README.md](../README.md) (overview and motivation), and [client-recommendations.md](../client-recommendations.md) (client implementation recommendations).

---

## 1. Design Principles

**No single hosting substrate is required.** Neusnet content can be hosted on [IPFS](https://ipfs.tech), [BitTorrent](https://www.bittorrent.org), conventional web servers, or any other addressable storage system. The review protocol identifies the target of a review independently of the mechanism used to retrieve that target. This allows different hosting substrates to coexist without changing the review graph.

**Review records and their targets are distinct.** A review is a signed Neusnet record. Its target may be another Neusnet post, an external resource, a user, or a category. A Neusnet post is itself a review record; it does not require a separate post-metadata object. External content remains at its original identifier and does not need to be imported into Neusnet before it can be rated, tagged, or forwarded.

**Immutable addressing is preferred where practical.** Content-addressed storage — where an identifier is based on a cryptographic digest of the addressed data — provides integrity guarantees that mutable server-hosted content cannot. Clients should prefer immutable references, such as IPFS CIDs or BitTorrent info hashes, where appropriate, and treat mutable references such as HTTPS URLs and IPNS names with suitable caution.

**Distribution is a social act.** Review records and content remain available because participants retain and re-serve them. There is no central Neusnet content delivery network or mandatory hosting provider. Availability depends on whether someone continues to host a resource. The trust graph can inform what content a client chooses to preserve and advertise, but an aggregate rating does not guarantee that any particular peer will host something.

**Discovery is distinct from authority.** Peers can relay, cache, and advertise signed records without becoming their authors or endorsers. The original review signature establishes the reviewer's endorsement. A relay's role is to make the record available, not to alter its meaning or lend it additional authority.

**Interoperability over replacement.** Neusnet does not require participants to abandon existing platforms. The hosting component is designed to interoperate with [ActivityPub](https://www.w3.org/TR/activitypub/), [AT Protocol](https://atproto.com), [NNTP](https://datatracker.ietf.org/doc/html/rfc3977), [RSS](https://www.rssboard.org/rss-specification), [Atom](https://datatracker.ietf.org/doc/html/rfc4287), [Matrix](https://matrix.org), [XMPP](https://xmpp.org), and ordinary HTTP, meeting users where they already are.

---

## 2. Substrate Taxonomy

Hosting and distribution substrates fall into four broad categories based on their roles:

| Category | Substrates | Primary role |
|---|---|---|
| **Native decentralized storage** | IPFS, BitTorrent | Hosting signed review records and referenced content |
| **Federated server protocols** | ActivityPub, AT Protocol, NNTP | External content sources and optional publishing targets |
| **Messaging and transport protocols** | Matrix, XMPP, libp2p PubSub | Review-record gossip, notifications, and synchronization |
| **Syndication formats** | RSS, Atom | Pull-based discovery of external content and optional publication of Neusnet posts |
| **Conventional web hosting** | HTTPS and other HTTP servers | External content retrieval and optional hosting of Neusnet records |

These categories are not mutually exclusive. A deployment may use several substrates simultaneously, and a particular resource may be reachable through more than one mechanism.

The review protocol does not require a particular transport or hosting substrate. It requires that clients be able to identify the target being reviewed and verify signed review records according to the protocol.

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
- **Endorsement lists**, with each published snapshot represented by a distinct CID.
- **Key rotation declarations**, which are independently retrievable signed records.

A Neusnet post is a review record. Its `body` is part of that signed record, not a separate post-metadata file. A post's logical identifier is derived from its review identity tuple, as specified in `reviews.md` §2.6. That identifier remains stable when the post is edited or superseded, while the CID of the particular signed record changes.

If a review record is stored on IPFS, its CID is a retrieval identifier for that particular record. It is not a replacement for the logical `review:` identifier used when targeting the post in the review graph.

Large media should generally be hosted as separate content and referenced by a Neusnet post or other supported content identifier. For example, a user can host a video on IPFS and create a Forward post targeting its CID, with a concise explanatory body. The review protocol does not define a separate binary-attachment or post-metadata format.

#### IPNS and mutable identity directories

**IPNS (InterPlanetary Name System)** provides mutable, cryptographically verifiable pointers to IPFS paths. An IPNS name can remain stable while the CID to which it resolves changes.

For native Neusnet identities, the IPNS name is derived from the user's public key according to `identity.md` §5.3. The IPNS name points to a per-user directory containing the user's identity document, endorsement list, and key rotation declarations:

```text
ipns://<user's IPNS name>/
├── identity.json
├── endorsements.json
└── rotations/
    └── <timestamp>.json
```

The identity document and endorsement list are retrieved from their respective paths under that directory. The key rotation declarations are published under `rotations/`, as specified in `identity.md`.

IPNS is used for this mutable identity-directory pointer. It is not used as a stable identifier for individual Neusnet posts or review records. Those records have their own logical review identifiers and may additionally have content-addressed retrieval locations.

IPNS records published through the Distributed Hash Table can take time to propagate and resolve. Clients should not rely on an IPNS update as the sole mechanism for timely notification of a new review or post. They may use a separate gossip or notification channel to announce new records and updated directory contents.

IPFS supports **IPNS over PubSub**, which can accelerate publication and resolution for peers subscribed to the relevant topics. In Kubo this functionality is experimental and is not enabled by default. It depends on an initial discovery step and should be treated as an optional optimization, not a universal or guaranteed delivery mechanism. See the [IPNS documentation](https://docs.ipfs.tech/concepts/ipns/) and [IPFS builder best practices](https://docs.ipfs.tech/how-to/best-practices-for-ipfs-builders/).

#### Pinning

Content on IPFS remains available only while at least one reachable peer retains it. Pinning instructs an IPFS node to preserve selected data rather than treating it as disposable cache.

Clients should provide a configurable pinning policy. A reasonable starting point is:

- **Review records:** Pin current public records that contribute to the client's useful local graph, especially records from peers the client positively rates in the relevant dimension. Records the client relies on for graph traversal may be worth preserving even when the reviewer is not positively rated.
- **Neusnet posts:** Since a post is itself a review record, pinning the post's signed record preserves its body and logical contribution. A new signed version of the post has a different CID and may need to be pinned separately.
- **Referenced content:** Consider pinning external content payloads that meet the user's visibility threshold or are otherwise explicitly selected for preservation. Apply configurable size limits and respect the user's storage preferences.
- **Identity documents:** Pin identity documents for users whose identities are relevant to the local graph or whose information the user wishes to retain.
- **Key rotation declarations:** Preserve rotation declarations needed to verify the identity history of users whose records are retained.
- **Endorsement lists:** Cache current endorsement lists from peers when useful for discovery, subject to freshness and storage limits.

A client may also support remote pinning services such as [Pinata](https://pinata.cloud) or other IPFS pinning providers. This can help keep selected content available while a user's own device is offline. Remote pinning should remain user-configurable; a client should not choose a service or disclose the user's content to one without the user's knowledge.

Pinning is a storage and availability decision, not a protocol-level guarantee. A client may unpin material when it is no longer useful, when storage is constrained, or when the user changes their retention preferences.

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

### 3.3 Client Pinning Policy

A client's pinning set determines which resources it helps keep available. The policy should be configurable and transparent.

| Resource | Recommended pinning consideration |
|---|---|
| Current public review records | Preserve records used by the local graph or useful for future graph traversal |
| Neusnet post records | Preserve posts that meet the user's visibility threshold or are explicitly selected |
| External content payloads | Preserve content that meets the user's visibility threshold, subject to size limits and user preferences |
| Identity documents | Preserve documents for relevant or positively rated users |
| Key rotation declarations | Preserve declarations needed to verify identities whose records are retained |
| Endorsement lists | Cache lists from peers useful for discovery, refreshing them as appropriate |

A client's pinning set may also serve as the basis for a published endorsement list (Section 8.6). The published list should be an intentional advertisement of resources the user is willing to make discoverable, not an automatic disclosure of every item stored in a local cache.

A pinned resource is not necessarily a numerical endorsement. Numerical judgments are expressed by signed reviews. The endorsement list is a separate availability and discovery signal: it tells peers what resources this user is prepared to help preserve or make retrievable.

---

## 4. Federated Server Protocols

### 4.1 ActivityPub and the Fediverse

**ActivityPub** is the W3C-standardized protocol underlying the Fediverse — [Mastodon](https://joinmastodon.org), [Pixelfed](https://pixelfed.org), [PeerTube](https://joinpeertube.org), [Misskey](https://misskey-hub.net), [Lemmy](https://join-lemmy.org), and many others. It defines how actors publish activities and how servers deliver and federate those activities to other actors and servers.

ActivityPub objects have globally unique identifiers, generally publicly dereferenceable URIs for public content. These identifiers provide a natural way for a Neusnet client to refer directly to external platform content. See the [ActivityPub specification](https://www.w3.org/TR/activitypub/).

#### Reading from the Fediverse

A Neusnet-aware client can retrieve ActivityPub content through the interfaces and access permissions available to it. It can use an ActivityPub object's `id` as the Neusnet content target, or another stable URI supported by the relevant integration.

The client does not need to ingest the ActivityPub object into a separate Neusnet post or metadata record. It can simply display the external content and let the user rate or tag it directly. If the user wants to publish a Neusnet post that brings the external item into a Neusnet feed, they can create a Forward post targeting that external identifier.

ActivityPub's own delivery and visibility rules continue to apply. A Neusnet client cannot retrieve private or otherwise inaccessible content merely because a Neusnet review refers to its identifier.

#### Publishing to the Fediverse

A client may cross-post a native Neusnet post to an ActivityPub actor the user controls. Depending on the post and the target service, it may be represented as an ActivityPub `Note`, `Article`, or other suitable object.

The cross-post is a publication on the external platform, not a second Neusnet review. Where the Neusnet post has a publicly resolvable URI, the cross-post should include a link back to it so that readers can find the original Neusnet contribution.

Changes made independently on either platform may cause the copies to diverge. Neusnet does not define a synchronization protocol for reconciling those edits.

ActivityPub `Like` and other reaction activities are not inherently equivalent to Neusnet ratings or tags. A client may offer an explicit integration mapping between them, but should not assume that every platform reaction expresses the same intent or meaning as a Neusnet numerical review.

#### Identity and attribution

An ActivityPub actor and the author of an external object are not automatically the reviewer of a Neusnet review that targets that object. A review of external content is a review of that content identifier. Any association between the external author and a Neusnet user identity must be established separately through the identity mechanisms and verification procedures described in `identity.md`.

### 4.2 AT Protocol and Bluesky

[AT Protocol](https://atproto.com) provides a decentralized identity and data network used by [Bluesky](https://bsky.social). Its custom feed feature allows third-party **feed generator** services to provide ranked lists of AT Protocol post URIs to Bluesky clients.

A Neusnet integration could implement an AT Protocol feed generator that applies a user's Neusnet trust graph to Bluesky posts. The feed generator would return the AT Protocol URIs of selected posts; the consuming Bluesky application would retrieve and hydrate those posts through its ordinary AT Protocol mechanisms.

This is a way to apply Neusnet curation to content already available through AT Protocol without requiring Bluesky to adopt the Neusnet review protocol itself. It does not make a Neusnet review record an AT Protocol record, nor does it automatically make native Neusnet posts appear in Bluesky. Native Neusnet posts would need to be cross-posted or otherwise represented as AT Protocol content before a Bluesky feed generator could return them as ordinary Bluesky posts.

The exact integration depends on the current AT Protocol feed-generator interfaces and the data a service is able to retrieve and index. See the [AT Protocol guide to custom feeds](https://atproto.com/guides/feeds).

### 4.3 NNTP and Usenet

**NNTP (Network News Transfer Protocol)** is the protocol that powered classic Usenet — the distributed discussion network that directly inspired Neusnet. NNTP remains specified and implementable even though public Usenet is no longer a central venue for online discussion.

A bridge between Neusnet and NNTP could map some concepts as follows:

| NNTP concept | Possible Neusnet relationship |
|---|---|
| Newsgroup | An ordinary category used by the bridge for tagging |
| Article | An external content target, or a Neusnet post when cross-published |
| Message-ID | A stable external content identifier |
| References | May identify a parent article for a bridged reply |
| From | Source article's author information; not the Neusnet reviewer |
| Subject | May be included in a bridged post's body or presentation |
| Server peering | Transport and discovery between NNTP servers |
| Killfile | Personal ratings and visibility filters, especially ratings of users |

This mapping is approximate, not a one-to-one protocol equivalence.

A newsgroup name may be mapped by a particular bridge to an ordinary Neusnet category, but this does not create a protocol-defined category or hierarchy. The bridge must document its naming and normalization conventions.

An article's `Message-ID` is a natural external content identifier. A Neusnet user can rate or tag the article directly, or create a Forward post targeting it.

NNTP's `References` header can contain a chain of message identifiers, whereas a Neusnet review has one target. A bridge can use the immediate parent article as the target of a Reply post when that relationship is unambiguous, but it cannot losslessly reproduce an arbitrary References chain as a single native review. A bridge that needs to preserve the complete ancestry must retain that information outside the Neusnet review record or use an adapter-specific representation.

The `From` header identifies the NNTP article's author. It does not make that person the reviewer of a Neusnet rating or tag. Likewise, a subject line has no dedicated equivalent in the Neusnet review schema; a bridge may include it in the post body or display it as adapter-provided presentation data.

NNTP scoring conventions may be used by an adapter to display or rank articles, but they are not automatically equivalent to Neusnet ratings. The Neusnet trust graph and its category-relative user relationships are additional curation mechanisms that NNTP itself does not define.

NNTP interoperability is a niche use case, but it is historically resonant and technically plausible. It is noted here as a potential bridge rather than a priority implementation target.

---

## 5. Messaging and Transport Protocols

Messaging protocols can help distribute review records and notify peers about new material. They are transport mechanisms, not authorities for the meaning or authenticity of Neusnet records.

### 5.1 Matrix

**Matrix** is a decentralized, federated protocol for real-time communication. Its rooms provide shared event histories replicated among participating homeservers. Matrix can serve as a gossip and notification substrate for Neusnet.

A Neusnet client could publish custom Matrix events containing:

- A complete signed public review record.
- A URI or CID from which a signed review record can be retrieved.
- An announcement that a peer's endorsement list or identity directory has been updated.
- Other application-specific discovery information.

Review records are already signed by their original reviewers. The Matrix event's server-level signature and federation history do not replace the Neusnet review signature. A receiving client must validate the enclosed review record using the Neusnet identity and review protocols, just as it would if the record had arrived through another transport.

Matrix rooms store events in an event graph, and homeservers maintain and synchronize room data through federation. Clients should not assume that the room provides one universally authoritative linear ordering of Neusnet records. The review protocol's own tuple and timestamp rules determine which review record is current, irrespective of the order in which Matrix events or other copies arrive. See the [Matrix specification](https://spec.matrix.org/latest/).

Matrix can provide useful access controls through room membership and room permissions. A client may choose to use private or invite-only rooms for exchanging records among a selected peer group. It may also use a user's trust relationships to help decide which rooms to join or which peers to invite.

However, Matrix room membership is not itself a Neusnet review or trust-graph relationship. Joining a room, being invited to one, or receiving an event from a room does not automatically establish affinity with its members. Likewise, Matrix room permissions do not grant moderators any authority over Neusnet content or another user's personal feed.

Matrix is best treated as an optional delivery and synchronization mechanism. Clients should retain other ways to discover records and recover after being offline or missing events.

### 5.2 XMPP

**XMPP (Extensible Messaging and Presence Protocol)** is a federated messaging protocol with a publish-subscribe extension, [XEP-0060](https://xmpp.org/extensions/xep-0060.html), that provides a mechanism for broadcasting structured information to subscribers.

XMPP PubSub nodes could serve as gossip channels for signed review records, record retrieval URIs, endorsement-list updates, and other discovery notifications. Depending on the service's supported features, events may carry their payload directly or notify subscribers that new data is available elsewhere.

XEP-0060 supports configurable node access models and optional persistence of published items. Clients must not assume that every PubSub service retains all published items or supports every optional feature. A client that relies on XMPP for notification should still have a way to retrieve missed records and reconcile its local cache.

XMPP is a viable alternative to Matrix for deployments that prefer XMPP infrastructure. Neither protocol is required by the Neusnet review or identity protocols.

### 5.3 libp2p Publish-Subscribe

Where a deployment already uses libp2p, its publish-subscribe protocols can provide a peer-to-peer gossip mechanism without relying on a messaging service such as Matrix or XMPP.

A topic can be used to announce newly issued review records, changes to an endorsement list, or other discovery events. The announcement may carry the full signed record or a reference through which peers can retrieve it.

PubSub is a dissemination mechanism, not a durable storage guarantee. Peers may be offline, fail to receive a message, or join a topic after an announcement has already propagated. A deployment should pair real-time gossip with a way to request records and reconcile missed updates.

The peer-discovery mechanism is also separate from PubSub itself: a peer must first discover and connect to other peers capable of exchanging messages on the relevant topic. See the [libp2p PubSub documentation](https://libp2p.io/docs/pubsub/).

---

## 6. Syndication Formats

### 6.1 RSS and Atom

**RSS** and **Atom** are pull-based syndication formats for publishing feeds of externally hosted content. They are useful discovery sources for Neusnet clients and can also be used to publish Neusnet posts to conventional feed readers.

#### Reading RSS and Atom as content sources

A Neusnet client can subscribe to any RSS or Atom feed and present its entries as external content in the client's own feed. When a user rates or tags an entry, the review can target the entry's external identifier directly. If the user wants to bring it into a Neusnet discussion, they can create a Forward post targeting that identifier.

For RSS, an item's `<link>` is generally the navigable URL for the item, while its optional `<guid>` is an identifier whose syntax is defined by the feed publisher. A GUID is not necessarily a URL. A client should prefer the link as a retrievable target when available, and may use a non-URL GUID as an opaque external identifier if its integration supports that convention.

For Atom, an entry's `<id>` is a permanent, unique identifier, but Atom processors must not assume it is dereferenceable. An appropriate alternate `<link>` is generally the retrieval URI when one is provided.

Feed title, summary, author, category, and publication-date fields can inform the client's display of the external item. They do not become Neusnet review fields, and an external feed's author does not automatically become the reviewer or a Neusnet user identity. See the [RSS 2.0 specification](https://www.rssboard.org/rss-specification) and [RFC 4287: The Atom Syndication Format](https://www.rfc-editor.org/rfc/rfc4287).

#### Publishing Neusnet posts as RSS or Atom

A client or hosting service can expose a user's public Neusnet posts as a standard RSS or Atom feed. This makes those posts discoverable by conventional feed readers without requiring those readers to implement the Neusnet review protocol.

A published feed entry should identify the Neusnet post and provide a link to a URI through which a reader can retrieve or view it. The post's logical `review:` identifier may be used as an opaque stable identifier where the feed format permits it, but a dereferenceable link is still needed for readers to open the post.

The feed should contain Neusnet posts, not every rating or tag review. A client may choose to provide separate feeds for other kinds of review activity, but those are distinct syndication views rather than the default content feed.

Syndication is an interoperability and discovery convenience. It does not replace the signed review record or make RSS or Atom responsible for Neusnet identity, rating, or trust-graph computation.

---

## 7. Plain HTTP

Any content available at a stable HTTP or HTTPS URI can be a Neusnet content target. Plain web hosting is the most widely available and easiest substrate to integrate with, and it enables Neusnet to begin working over the existing internet without requiring content to migrate.

A review can target the external URI directly. If the content is mutable, the reviewer may include the optional `target_hash` specified in `reviews.md` §2.5 to identify the exact bytes they encountered.

Clients should:

- Treat ordinary HTTP and HTTPS targets as potentially mutable and dependent on the origin server's availability.
- Verify a `target_hash` against retrieved bytes when the required content is available.
- Distinguish a failed retrieval from an invalid review: a valid signed review may refer to content that is temporarily or permanently unavailable.
- Consider caching content locally when useful and permitted.
- Offer users a way to preserve important content through IPFS, BitTorrent, or another durable hosting substrate.

HTTP cache validators such as ETags may help clients avoid unnecessary transfers, but they are not substitutes for the cryptographic `target_hash` when verifying a particular content snapshot.

Plain HTTP hosting is appropriate for early experimentation, for reviewing external content, and for publishers who control their own servers and accept the availability tradeoffs. It is not recommended as the sole hosting strategy for material intended to remain available independently of one server.

---

## 8. Content Discovery and Gossip

Hosting and discovery are related but distinct. A review can make a target known to a client without guaranteeing that the target's content is retrievable. Conversely, a client may discover externally hosted content through a platform feed or web link before encountering any Neusnet review of it.

Neusnet uses several complementary mechanisms for discovering review records and the content to which they refer.

### 8.1 Review Record Exchange

Peers exchange original signed review records. The review protocol defines each individual review record as its wire-format unit; it does not require a separate `review_collection` envelope or distinguish an owner's own reviews from records cached from other reviewers.

A transport may batch multiple records into one message or response for efficiency, but each record remains independently identifiable and verifiable.

The recommended default is to exchange the **complete current public review records** that match a peer's request or synchronization criteria, rather than making the recipient first retrieve a list of identifiers and then separately fetch every record. This gives the recipient the signed content it needs to validate the review and incorporate it into the local graph.

The `body` field means that records can vary significantly in size. Many ratings and tags will be small, but posts may contain longer text. Implementations should therefore:

- Avoid assuming that every record is small enough to fit into one message or batch.
- Support transport-level streaming, chunking, or separate transfer of unusually large records.
- Where necessary, allow a peer to advertise a retrieval URI and let the recipient fetch the complete signed record separately.
- Never treat an incomplete record or an unsigned projection of a record as though it were the complete signed review.

The transport does not change the contents of a review record. Relays must preserve the original signed record so that recipients can verify its signature and reviewer identity.

### 8.2 Cached Review Distribution

Peers may serve not only their own current public review records but also **cached copies of review records** they have retrieved from other peers. This allows a client to obtain useful graph information from nearby or trusted peers without first contacting every original reviewer.

A peer that caches a record is a relay, not the author of that record. It does not acquire the reviewer's authority or endorsement merely by preserving or forwarding the record.

A client can use two complementary approaches:

- **Fast approximate mode:** Cached records from proximal peers are available immediately and provide a useful working approximation of the graph.
- **Lazy reconciliation:** The client contacts more distant peers and, where appropriate, original reviewers to discover newer records and update its local view.

All exchanged records retain their original signatures. A valid signature establishes that the record was signed by the identified reviewer, but does not establish that the record is the newest one or that a peer has supplied every relevant record.

When a client discovers multiple records for the same review identity tuple, it must apply the timestamp and supersedence rules in `reviews.md` §2.3. It must not prefer a record merely because it was received more recently from a peer.

The default exchange can focus on each review's newest known record, with older history available when requested or when a client has a particular reason to retain it. A client may cache historical records for auditing or recovery, but only the newest known record determines the current review.

Cached review distribution gives peers a way to provide useful local approximations of a broader graph. Clients should still treat aggregates as provisional: a cache may be incomplete or stale, and no peer can prove that it has supplied every relevant review or derivation.

### 8.3 Discovering Referenced Content

A review record can introduce a content target that a client has not encountered before. The target identifier tells the client what resource is being reviewed, but does not itself guarantee that the content is available or specify a single retrieval method for every possible identifier.

Clients should attempt retrieval using the target's supported scheme or integration:

- An IPFS CID can be retrieved from reachable IPFS providers.
- A BitTorrent magnet URI can be used to discover and retrieve the corresponding torrent.
- An HTTP or HTTPS URI can be fetched from the referenced server, subject to access restrictions.
- An ActivityPub object URI or AT Protocol URI can be retrieved through the relevant platform's supported interfaces.
- Other identifiers may require an application-specific resolver or adapter.

If a review includes a `target_hash`, clients can verify retrieved content against that signed assertion. The hash does not locate the content or prove that it remains available.

A Neusnet post targeting an external URI is a reference to that resource. The post's own body is contained in its signed review record; the external resource remains separately hosted.

### 8.4 Identity Document Discovery

When a client encounters a Neusnet user identifier, it may lazily resolve that user's identity document using the mechanism specified in `identity.md`.

For a native Neusnet identity, the user's IPNS name resolves to the directory containing:

- `identity.json`
- `endorsements.json`
- `rotations/`

The identity document provides the information needed to identify and present the user. The endorsement list provides an additional discovery path for public review records and content that user has chosen to advertise.

Identity-document discovery is not a prerequisite for accepting a review record. A client can validate and compute with a review using its `reviewer` identifier and signature even if the user's profile information has not yet been retrieved.

Clients should not automatically crawl every item associated with every known user. Discovery should be guided by user preferences, graph relationships, local resource limits, and the content the client is currently trying to retrieve.

### 8.5 Notifications and Reconciliation

Gossip and messaging protocols can notify peers that new review records or updated discovery information are available.

A notification can carry the complete signed record or identify where the recipient can retrieve it. Notifications are useful for reducing discovery latency, but should not be treated as durable proof that the recipient has received every update.

A peer may be offline, join a channel after an event was published, or use a transport that does not retain old events. Clients therefore need a way to reconcile their local cache against peers, endorsement lists, or other discovery sources after reconnecting.

Where a transport supports persistent event history, clients may use it to recover missed updates. Where it does not, clients can use notifications as prompts to request current records.

Notifications do not determine review supersedence. The review protocol's record identity and timestamp rules remain authoritative.

### 8.6 Endorsement List Format

A user's pinning and preservation choices can be shared through a signed **endorsement list**. The list advertises resources the user is willing to help make available and gives peers a way to discover records and content they might otherwise not encounter.

The endorsement list is not a rating and does not create an inference rule. It is a discovery and availability signal. A resource's presence in an endorsement list does not necessarily mean that its owner has numerically rated it positively; the resource may have been pinned for caching, archival, or other practical reasons.

The list should contain only resources the user intentionally chooses to advertise. It should not automatically expose every item stored in a local cache or every resource the user has privately accessed.

A list is a signed JSON object:

```json
{
  "neusnet_version": 1,
  "type": "endorsement_list",
  "owner": "<user identifier>",
  "generated": 0,
  "entries": [
    {
      "kind": "review_record",
      "review_id": "review:<digest>",
      "record_uri": "ipfs://<cid>",
      "pinned_at": 0
    },
    {
      "kind": "content",
      "target": "<content identifier>",
      "target_hash": "sha256:<hexdigest>",
      "content_uri": "ipfs://<cid>",
      "pinned_at": 0
    }
  ],
  "signature": "<signature over all other fields>"
}
```

**`neusnet_version`** — integer. Must be `1`.

**`type`** — string. Must be `"endorsement_list"`.

**`owner`** — string. The user identifier of the person publishing this list. Must match the identity used to produce the `signature`.

**`generated`** — integer. Unix timestamp indicating when this snapshot of the endorsement list was produced. Peers may use it to assess freshness and decide whether to request an updated copy.

**`entries`** — array. Each entry describes a public resource the owner is advertising.

An entry with `kind: "review_record"` contains:

- **`review_id`** — the stable logical review identifier derived from the review's identity tuple, as specified in `reviews.md` §2.6. This identifies the logical review, including a Neusnet post, independently of any particular signed version.
- **`record_uri`** — optional URI through which the particular signed review record can be retrieved. This may be an IPFS URI or another supported retrieval location. It identifies a specific signed record, not the logical review across all its versions. If omitted, a peer may request the record through the owner's available peer-exchange mechanisms.
- **`pinned_at`** — integer. Unix timestamp indicating when the owner added this record to the advertised preservation set.

An entry with `kind: "content"` contains:

- **`target`** — the content identifier being advertised. This is the logical target identifier used by Neusnet reviews.
- **`target_hash`** — optional string. The hash of the exact content payload being preserved, using the `algorithm:hexdigest` format described in `reviews.md` §2.5.
- **`content_uri`** — optional URI through which the preserved content can be retrieved. This may differ from the logical target identifier; for example, the target may be an HTTPS URL while the advertised preserved copy is available through IPFS.
- **`pinned_at`** — integer. Unix timestamp indicating when the owner added this content to the advertised preservation set.

A recipient should distinguish the logical identifier from the retrieval URI. For a review record, the `review_id` identifies the logical review while `record_uri` locates a particular signed version. For external content, `target` identifies the content being reviewed while `content_uri` locates an available copy of the payload.

When a recipient retrieves a review record from an endorsement list, it must validate the record's signature and apply the review protocol's supersedence rules. The list itself does not make a record current or override a newer record obtained elsewhere.

**`signature`** — string. Cryptographic signature over all other fields in JCS canonical form, using the owner's identity-substrate signing algorithm (see `identity.md` §4).

The endorsement list is published at the following path under the user's IPNS directory root, as specified in `identity.md` §5.3:

```text
ipns://<user's IPNS name>/endorsements.json
```

This makes it discoverable by any peer that knows the user's identity identifier and can resolve the corresponding identity directory.

Clients should regenerate and republish their endorsement list when the advertised set changes, batching rapid changes with a short debounce delay. They should also republish periodically so peers can distinguish a current list from a stale one. The exact intervals are implementation choices; a reasonable starting point is to batch changes for approximately one minute and to publish a refreshed snapshot at least daily.

Peers may request endorsement lists from peers the client positively rates in the relevant dimension. For general discovery, clients can use the root dimension to identify peers whose overall judgmsent they tend to trust. For category-specific discovery, clients can use affinity in the selected category. There is no single category-independent affinity that must determine every discovery decision.

The list may include current public null-valued records with no body. These withdrawal records may be essential to prevent an older rating or post from being resurrected, so they shouldn't be discarded merely because they no longer contain active content.

A client may use newly discovered entries as candidates for retrieval and evaluation. Inclusion in a peer's endorsement list should not cause content to bypass the receiving user's own rating and visibility thresholds.

---

## 9. Open Questions

**9.1 Peer synchronization protocol.** The review protocol defines signed review records and how current records supersede older versions, but does not yet define a complete peer synchronization protocol. A future specification may need to define requests for records by reviewer, target, or review identifier; efficient change discovery; cursors or other incremental synchronization mechanisms; and how peers negotiate large record transfers.

**9.2 Endorsement list evolution.** The current endorsement-list format provides a signed snapshot of advertised resources. Future implementations may need conventions for list size limits, removal and expiration of entries, pagination, and more efficient partial updates. A resource's removal from a list should not be interpreted as a retraction of its underlying review or as a guarantee that all peers delete their copies.

**9.3 External identifier conventions.** Different platforms and content systems expose identifiers with different stability, canonicalization, and retrieval properties. The review protocol permits supported content identifiers but does not define a universal normalization scheme for every external platform. Specific adapters will need to document their identifier conventions and how they resolve content.

**9.4 ActivityPub bridge specification.** The ActivityPub integration described in Section 4.1 is high-level. A concrete bridge specification would need to define supported ActivityPub object and activity types, identifier handling, content visibility, cross-publication behavior, and optional mappings for platform reactions. This is complex enough to warrant its own future document.

**9.5 Matrix room conventions.** If Matrix is used as a gossip substrate, conventions for room structure, custom event types, and access control need further specification. A client may seed rooms from its peer relationships, but room membership should remain a transport choice rather than an implicit Neusnet trust relationship.

**9.6 Pinning and preservation policy.** The protocol does not dictate which resources clients preserve or for how long. Implementation experience will be needed to establish useful defaults for storage limits, large media, remote pinning, cache expiration, and the relationship between a user's local pinning choices and the resources they advertise to peers.