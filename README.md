# Neusnet

*A decentralized mechanism for user-sovereign evaluation, organization, and discussion.*

The name combines "new" with "Usenet" and is pronounced "news net" — evoking both the platform that inspired it and what it aspires to become.

> **Project status:** The protocol specifications are established, and implementation against them is underway. The TypeScript core now includes the native identity and recovery foundation, unified signed review records, category normalization, and identity-aware current-review selection. The trust graph and aggregation engine are the next major implementation milestone. Neusnet does not yet include a complete client or functioning interoperable network. See [`DEVELOPMENT-ROADMAP.md`](DEVELOPMENT-ROADMAP.md) for current status and next steps.

---

## What Is Neusnet?

Neusnet is a decentralized mechanism for **evaluating, organizing, and discussing anything with an identifiable presence on the internet**.

A user can rate a webpage, tag an article as informative, forward a video into a Neusnet feed, write an original post, or reply to someone else's post. These actions use the same basic kind of signed contribution, called a **review**.

Every review has a reviewer, a target, and a dimension. The dimension determines which of three familiar kinds of contribution it is:

| Dimension | Contribution | Main function |
|---|---|---|
| Root category (`""`) | **Rating** | Evaluation |
| Ordinary category, such as `informative` | **Tag** | Organization |
| Unique hash category, such as `#sha256:…` | **Post** | Discussion |

A rating evaluates its target in a general sense. A tag associates its target with a particular category. A post carries a body of its own and can begin or continue a discussion. Ratings and tags may also include explanatory text, but that text remains part of the rating or tag; it does not turn the contribution into a post.

Post bodies can be plain text, or rich alternatives such as Markdown or HTML, which may allow a post to combine textual content with embedded media hosted separately, such as images, audio, or video. A post can therefore contain media as part of its own presentation, or instead target an existing external resource and comment on it.

Posts use three natural composition actions, depending on what they target:

| Target | Action | Result |
|---|---|---|
| The empty root target | **New** | An original Neusnet post |
| Another Neusnet post | **Reply** | A reply in a Neusnet discussion |
| An external URI or supported content identifier | **Forward** | A reference to external content, with an optional accompanying note |

Forwarding does not require copying or relocating the original content. A Neusnet post can refer to a webpage, image, video, or platform-native post wherever it is hosted.

These distinctions are user-facing interpretations of one underlying review protocol, not separate network mechanisms. Reviews can also target users and categories, and posts can themselves receive ratings and tags.

This makes Neusnet useful in two complementary ways:

- **As a layer over the existing internet:** Users can evaluate, organize, and discuss content wherever it already lives, without its authors or hosting platforms needing to adopt Neusnet.
- **As a publishing and discussion network in its own right:** Users can create original posts and conversations directly on Neusnet, without first publishing somewhere else.

The latter is what makes Neusnet a potential alternative decentralized social platform. But it doesn't have to be the first thing that attracts people to it. Someone can get value from Neusnet while continuing to use all their existing websites and social platforms exactly as before.

The network's distinguishing feature is how it uses reviews: they form a decentralized **trust graph** through which people can borrow and combine the judgments of others they trust, while retaining control over their own feeds and filters.

---

## Why This Exists

The early internet was a **pull medium**: you chose what to look for and went to find it. That was sometimes hard, but the tools kept improving. Hyperlinks, directories, webrings, and search engines made discovery progressively easier while leaving the initiative with the user.

**[Usenet](https://en.wikipedia.org/wiki/Usenet)** embodied this ethos at the infrastructure level. It distributed posts among independently operated servers, while users curated their own reading with *killfiles* — personal filters for authors or topics. This demonstrated a useful separation of responsibilities: distribution was the network's job, and curation was the reader's.

In 1996, **[PointCast](https://en.wikipedia.org/wiki/PointCast_(company))** popularized **push technology**, delivering news to users' desktops without their asking for it. Microsoft's Active Desktop, Netscape's Netcaster, and a wave of startups followed. The pitch was that content would simply arrive, and the analogy invoked, approvingly, was television. People who remembered what television was — a few broadcasters deciding what hundreds of millions of people would see — were not enthused. The branded push wave collapsed within a few years, and [RSS](https://www.rssboard.org/rss-specification) emerged as a lighter, user-controlled alternative.

But the underlying model survived under a different name. Today's feeds often work as push in all but branding: a platform, a government, a moderation team, or an opaque ranking system decides what you see, using criteria you may not be able to inspect or override without leaving the service.

Meanwhile, the spaces that remain pull-oriented tend to face a dilemma. Without centralized moderation they can drown in spam and abuse; with it, they often quietly recentralize around a small group of administrators or moderators whose decisions affect everyone in the community. These are not the only possible ways to organize online discussion, but they expose a tension between shared infrastructure, community governance, and individual choice.

**Neusnet is an attempt to recover what was lost — personal control over curation — at the scale and ease of the modern internet.**

But its approach need not begin by asking people to move their conversations to a new platform. A general-purpose way to evaluate, organize, and discuss existing content can be useful long before anyone has a reason to publish there natively. Neusnet can meet people where they already are, while making a more decentralized form of publishing available whenever they want it.

---

## Personal Curation Networks

Neusnet has no central taxonomy, official category owners, or universal moderation team. Its categories and user relationships instead let people construct their own overlapping communities and curation networks.

A category is an ordinary graph entity. Users can rate it in the root category to express its general relevance, and can tag other categories in it to express more specific relationships. The relationship between two categories is not determined by their names or a fixed hierarchy; it is expressed through reviews and the graph's inference rules.

Rating `important` positively in the root category can make that category more prominent and give content associated with it more influence on global visibility. A positive tagging of `philosophy` in `important`, by extension, can then cause content rated positively in `philosophy` to be surfaced more readily in the user's general feed.

The same principle applies to users. Rating Alice positively in a selected category expresses trust in her judgments in that area. Her ratings can then influence what the current user sees in that category. Alice herself rating Bob positively in the same category can then extend Bob's influence to the user who rated Alice.

(Relationships between users and between categories also emerge automatically through patterns of reviews that imply such relationships, such as two users agreeing or disagreeing in their tagging of the same content in the same dimensions, or one user tagging content in two categories with the same or opposite sign.)

This is a form of **choosing your own moderation team**. Instead of accepting one administrator's or platform's decisions about what everyone should see, users choose whose judgments they want to rely on, in which subjects, and to what degree. Their chosen curators influence their own feeds through the ordinary trust graph.

These people are not moderators in the sense of having authority to delete content or control other users' access. Their influence is voluntary and personal: each reader chooses which relationships to trust, and can change those choices at any time. Different people can build different curation networks around the same categories without needing to split a centralized community or win control of its administration.

It is as though every user is their own "server owner" who can delegate to selected staff the power to curate content from an unmoderated common pool. But those "staff" are, in turn, akin to owners of their own servers, and the work they do as staff of others is just what they already do curating their own. Every "server owner" is just borrowing and aggregating the judgements made by select fellow "owners" curating their own "servers", and nobody is actually subservient to anybody else.

This allows Neusnet to wholeheartedly allow for freedom of speech, but with the important caveat that nobody is obligated to listen. No moderator or algorithm can fully stop anyone from saying anything, but the trust graph can sink toxic content below the visibility threshold of people who wouldn't want to see it.

---

## A Gradual Adoption Path

Neusnet was originally conceived as an alternative decentralized discussion platform with a different approach to curation and moderation. It can still become that. But the unified review model suggests a more gradual and broadly useful way to introduce it.

A user does not have to migrate their online life to Neusnet to begin using it. They can start by reviewing things they already encounter:

- A browser extension can let them rate, tag, or comment on any webpage.
- An integrated social-platform client can apply a personal trust graph to native content and show Neusnet ratings, tags, and posts alongside it.
- A newsreader or feed reader can apply the same curation to Usenet articles or RSS/Atom entries.
- Reviews can be shared with other Neusnet users, whose trust graphs can incorporate them.
- Those same users can create posts and replies, building discussions around material that remains hosted elsewhere.

This makes Neusnet useful even when the content itself is distributed across platforms that have no connection to Neusnet.

Over time, users may want to publish original contributions directly to the network. They can do so without needing a separate publishing protocol: a post targeting the root target is already an original post, and replies to it are ordinary posts targeting its review identifier.

The result is a potential path from a decentralized rating, tagging, and commenting layer to a standalone discussion platform — without requiring that transition for adoption to begin. It evokes the origins of platforms like [Reddit](https://www.reddit.com) as link aggregators with comment sections before their evolution into standalone discussion platforms in their own right.

It also creates a natural incentive for existing platforms and clients to integrate. They can gain portable ratings, organization, personal curation, and cross-platform discussion without having to replace their own hosting or social features.

---

## How It Works: A Trust Graph as Curation Engine

Each user maintains a collection of signed reviews. Public reviews may be shared for other people's graph calculations; private reviews are intended to remain local and influence only their owner's view. The privacy limits of that arrangement are described below.

The graph contains three kinds of entities:

- **Users**, who issue reviews and can themselves be reviewed.
- **Content**, which can be reviewed, including Neusnet posts and external resources.
- **Categories**, which can be used as review dimensions and can themselves be reviewed.

Every numerical review connects a reviewer, a target, and a dimension. Certain combinations of two reviews imply additional relationships, which can in turn be used to derive further relationships.

For example, when two users rate the same target in the same dimension, their ratings imply an affinity between those users in that dimension. Similar ratings produce positive affinity; opposing ratings produce negative affinity.

Other rules allow affinity to propagate through users and categories. A user can explicitly rate another user, and that relationship can influence how the second user's ratings affect the first user's view. A user can also express relationships between categories, allowing information to propagate from one category into another.

The resulting graph lets users borrow and combine the judgments of other people without relying on a single platform-wide ranking system.

These affinities propagate through the graph:

- Reviews from people with positive affinity can increase an item's aggregate score; reviews from people with negative affinity can decrease it.
- Opposing relationships can reverse the direction of influence, producing effects such as the enemy-of-my-enemy phenomenon.
- Influence can propagate transitively through the graph, with clients discovering and processing more distant reviews as bandwidth, storage, and computing resources allow.

The calculation distinguishes direct evidence from inferred evidence, and offers two configurable parameters: one governing how multiple derivations at a given distance combine, and another governing how much influence more distant derivations receive. A client can expose these as separate advanced controls or present a simpler combined setting.

Each user also controls a **visibility threshold**: content whose aggregate rating falls below this threshold is excluded from their default feed. The default is an inclusive minimum threshold of zero, meaning that content with a net-positive aggregate is shown by default, while explicitly neutral or unrated content also passes. Users who want to see more critical or controversial material can lower the threshold, while users who want a more selective feed can raise it.

The threshold is a default for what is surfaced, not a restriction on what can be accessed. Explicit search and direct navigation are intended to remain separate from feed filtering.

The trust graph does not automatically infer an author's identity from an external webpage or post. Users can explicitly review other users, and clients may integrate with platforms that provide verifiable identity information, but a rating of external content does not by itself assert anything about its author.

### One Kind of Contribution: The Review

The fundamental Neusnet operation is a **review**: one user makes a signed contribution concerning one target.

A review's three roles are:

1. The **reviewer** — the user issuing the contribution.
2. The **target** — the content, user, or category being reviewed.
3. The **dimension** — the category in which the contribution is made.

The dimension determines whether the review functions as a rating, tag, or post.

#### Ratings: Evaluation

A review in the root category — the empty string `""` — is a **rating**. Its numerical value expresses the reviewer's general evaluation of the target.

Ratings help answer questions such as: Is this worth attention? Is this person trustworthy? Is this contribution good overall? Ratings in the root category provide the general signal used for global visibility.

#### Tags: Organization

A review in an ordinary category is a **tag**. Its numerical value expresses how positively or negatively the reviewer associates the target with that category.

A tag can classify an article as informative, associate a post with philosophy, or indicate that a video is funny. The same mechanism also permits more nuanced or negative associations: a reviewer might regard something as only slightly informative, or actively associate it with a category in a negative way.

Categories are freeform. Neusnet does not impose a fixed vocabulary or a hierarchy. Users can create and use categories of their own, and can review categories themselves to express relationships and preferences.

#### Posts: Discussion

A review in a unique **hash category** is a **post**. Its `body` contains the post's content. The hash category gives the post a unique identity, allowing multiple posts by the same reviewer about the same target to coexist, and separating freeform commentary from numerical evaluation in any particular ordinary category.

A post can target:

- The root target, creating an original opening post.
- Another Neusnet post, creating a reply.
- An external URI or other supported content identifier, forwarding that content into Neusnet.

The post itself can subsequently be rated and tagged through separate reviews targeting its identifier.

A rating or tag may also include a `body` with an explanation or other text. That text belongs to the rating or tag and can be viewed with it, but does not automatically make it a post or a separate item in the content feed.

This is how Neusnet brings evaluation, organization, and discussion together without requiring three unrelated protocol mechanisms.

### What Can Be Reviewed

The object of a review is intentionally general.

- **External content** — webpages, articles, images, videos, platform-native posts, and other resources identified by URIs, content hashes, platform IDs, or other supported identifiers.
- **Neusnet posts** — original posts, replies, and forwards. Posts can be rated, tagged, and discussed just like other content.
- **The root target** — a special target representing no preexisting content, used for original opening posts.
- **Users** — explicit positive or negative evaluations of a user by identifier, independent of any particular contribution.
- **Categories** — reviews of categories themselves, allowing users to express preferences and relationships between categories.

A review of a mutable external URI may optionally include a cryptographic hash identifying the exact bytes the reviewer encountered. This helps distinguish different snapshots served at the same address without making them separate logical targets.

No Neusnet metadata object, special introduction, or participation by the original publisher is required before external content can be rated or tagged. A browser extension, for example, could let users rate or tag the page they're viewing and publish those reviews directly to the Neusnet network. A user who wants the page to appear as a post in a Neusnet feed can also forward it.

### Suggested Categories

Inspired by [Slashdot](https://slashdot.org)'s moderation categories, Neusnet supports many independent dimensions of organization and evaluation. It does not impose a fixed set of categories, but clients may offer conventional defaults.

Suggested defaults include:

| Category | Positive association | Negative association |
|---|---|---|
| `informative` | Useful information, explanatory value | Misleading, uninformative |
| `enjoyable` | Pleasant, entertaining, worthwhile | Unpleasant, tiresome |
| `important` | Significant, deserving attention | Trivial, not worth the time |
| `original` | Novel, inventive, distinctive | Derivative, redundant |

The practical point is that users can weight these categories differently. Someone who primarily wants accurate, useful information can favor `informative` and `important`. Someone who wants a pleasant reading experience can favor `enjoyable`. An old but significant article can be strongly associated with `important` without being especially `original`; a novel but frivolous post can score the reverse.

Users can also invent categories for their own interests or communities, such as `funny`, `technically-sound`, `legally-significant`, or anything else they find useful.

These are ordinary categories, and users can rate categories themselves to express preferences and relationships between them.

### Filters Are a Default, Not a Lock

Visibility thresholds and affinity-based filtering are intended as defaults for a general feed, not as rules that prohibit access. A client can be designed so that:

- Following a link to a low-rated item attempts to retrieve it rather than silently applying the feed filter.
- Explicitly searching for content by a downrated user, or reviewing a downrated category, bypasses the default feed filter.
- Filtering controls what is surfaced unsolicited, rather than deciding what the user is permitted to read.

This distinction matters in practice: a highly rated review may rebut an item your feed normally hides, and a researcher may deliberately search a category they usually suppress. The design aims to model preferences, not permissions.

---

## Architecture: Separable Components

Neusnet is designed as a set of separable components, each of which can in principle be swapped out for alternatives. This is deliberate: the project's ideas should be able to interoperate with other decentralized systems, not compete with them.

### Reviews

The review protocol is the central component. A review is a signed record identifying its reviewer, target, dimension, optional numerical value, optional body text and body format, timestamp, and visibility.

The dimension determines whether a review functions as a rating, tag, or post. Each record is signed by the reviewer's private key, making changes detectable and tying the record to that identity. Records may be marked public (shared with peers and used in others' graph calculations) or private (intended to remain local and used only in the owner's view). This can let users make sensitive reviews — political, personal, or adult — without publishing the reviews themselves. It does not, however, hide the fact that the user fetched the content; see [Design Goals and Limits](#design-goals-and-limits).

The review component is **platform-agnostic**. Target identifiers can be anything supported by the client: a URL, content hash, magnet link, platform-native post ID, user identifier, category, or another Neusnet review. This means the Neusnet trust graph can in principle be applied as a curation and discussion layer on top of existing platforms. A browser extension or integration with an existing social client is a natural early application.

*Specified in detail in [reviews.md](spec/reviews.md).*

### Identity

Users can be identified by a stable, verifiable identifier used to verify signatures on reviews and other signed records. One self-sovereign option is a **cryptographic keypair**: the public key identifies the user and the private key signs their contributions, without requiring a central registry to issue the identity.

Other identity mechanisms are possible and may be preferable in some deployments. AT Protocol (Bluesky's underlying protocol) provides a decentralized identity layer based on DIDs (Decentralized Identifiers) that could serve the same function while also enabling tighter integration with the Bluesky ecosystem. Other DID-based systems, or even federated identity providers, could plug into the same slot. The core requirement is that an identifier be stable and verifiable.

A major adversarial threat to a trust-graph system is the **Sybil attack**: one actor creating many identities to flood the graph with coordinated reviews. The design hopes to limit the influence of new or weakly connected identities because their ratings have zero influence until the graph gives them weight, which requires actually producing reviews that real humans find valuable. Coordinated inauthentic behavior remains a risk, and decay alone does not bound it. How much a cluster can accumulate through genuine endorsements, including from a single respectable account that vouches for many others, depends on the aggregation rules. These mitigations require adversarial testing.

#### Presence Information

An optional `status` field in an identity document can publish a short free-text presence signal — "writing", "away", "open to discussion" — updated as frequently as the user likes. This is not binary online/offline presence detection, which would require centralized infrastructure, but it can give viewers useful context.

Clients can display that status inline in the user browser, alongside the ratings and user relationships that already determine its ordering. Presence information does not require a separate buddy-list mechanism.

*Specified in detail in [identity.md](spec/identity.md).*

### Content Hosting and Distribution

This component concerns how Neusnet records and referenced resources are stored, retrieved, and distributed. It is separate from the client integrations that apply Neusnet reviews to content on existing platforms.

Neusnet does not require one universal hosting substrate. IPFS is a preferred option for content-addressed storage of signed review records, identity documents, and media. BitTorrent can complement it for large media payloads. Ordinary HTTPS can host or retrieve both external content and Neusnet's own signed records.

Peers can exchange complete signed public review records, including records cached from other peers. Matrix, XMPP, or libp2p PubSub can provide optional gossip and notification channels. Where a hosting arrangement lacks peer-to-peer discovery, an optional signed public review index can list the retrieval URIs of records made available by a publisher. A client's pinning set is a natural default source for such an index, but pinning and publishing remain independent choices.

Embedded media in HTML post bodies is hosted separately from the signed review record. Clients resolve the referenced media using the URI schemes and storage systems they support.

*Specified in detail in [hosting.md](spec/hosting.md).*

---

## Client Implementation Recommendations

Recommended (non-mandatory) client behaviors and interface patterns — including rating/tag/post presentation, New/Reply/Forward composition actions, the three-column category/user/content browser, integrations with existing websites and platforms, and user-operated AI proxy identities — are collected in [client-recommendations.md](client-recommendations.md).

---

## Design Goals and Limits

- **Personal curation, not global moderation.** Neusnet is designed so a rating or feed filter changes an individual's default view rather than globally removing an item from the protocol. This is not a guarantee that every host will serve every item or every client will display it.
- **Pseudonymity, not built-in anonymity.** Reviews may be signed with keys that are not linked to a legal identity, but signatures do not hide activity or network metadata. Private reviews are intended to stay local; they do not provide comprehensive protection against device access, network observation, or inference from other behavior. People who need strong anonymity require additional, appropriate protections beyond Neusnet.
- **Decentralization as a design direction, not an absolute guarantee.** Content-addressing can help verify content, but not ensure it remains hosted. A protocol without a global administrator can still depend in practice on popular clients, gateways, hosting providers, or social endorsement patterns.
- **A work in progress.** The core implementation exercises selected protocol primitives, but does not constitute a complete, interoperable network or production system. The specifications and implementation will need further review and real-world testing.

---

## Project Status and How to Get Involved

The [`core/`](core/) directory contains a TypeScript reference implementation of the foundational parts of the current protocol. Its implemented modules include native Ed25519 identities and signing, identity documents and recovery-policy handling, key rotation and identity resolution, the unified signed review format, category normalization, and identity-aware selection of current reviews.

The work implementing these foundations has been merged into `main`. The next major milestone is the new trust graph and aggregation engine, including the four inference rules, virtual root reviewer, derivation model, and α/δ aggregation. Some targeted identity and category-normalization corrections and associated specification clarifications also remain in progress.

The core is a pure-logic library, not a complete Neusnet node or application. It does not yet provide the new trust-graph implementation, a complete local client or persistent storage layer, peer synchronization, or a functioning interoperable network. The linked-identity and hosting components also still need to be adapted to the current review model.

[`core/PROGRESS.md`](core/PROGRESS.md) tracks implementation status at the module level, including verification results and outstanding work. [`DEVELOPMENT-ROADMAP.md`](DEVELOPMENT-ROADMAP.md) describes the broader development sequence and the current state of each milestone.

If any of this resonates with you — whether you're interested in the philosophy, cryptography, distributed-systems engineering, client UX, testing, or just want to argue about the design — contributions and discussion are welcome.

To get in touch, contact **Forrest Cameranesi** at [forrest@cameranesi.com](mailto:forrest@cameranesi.com).