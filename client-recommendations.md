# Neusnet Client Implementation Recommendations

*Working draft — design phase*

This document collects recommended, non-mandatory client behaviors and interface patterns for Neusnet implementations. None of what follows is a protocol requirement: implementations may differ or omit these features without breaking interoperability. It is a companion to [README.md](README.md) (overview and motivation), [spec/reviews.md](spec/reviews.md) (Review Protocol), [spec/identity.md](spec/identity.md) (Identity), and [spec/hosting.md](spec/hosting.md) (Content Hosting and Distribution).

---

## Ratings, Tags, and Posts

The review protocol uses one signed record type, but clients should make its three common uses clearly distinguishable.

| Dimension | User-facing term | Function |
|---|---|---|
| Root category (`""`) | **Rating** | General evaluation |
| Ordinary category | **Tag** | Organization and association |
| Hash category (`#sha256:…`) | **Post** | Discussion and publication |

The dimension determines the kind of contribution. The presence of a `body` field does not. A rating or tag may include explanatory text, but that text remains part of that rating or tag. It should not automatically be presented as a separate post or content-feed item. Only a review in a hash category is a post.

Clients should make the distinctions apparent both when composing contributions and when displaying them:

- **Ratings** should be shown as evaluations in the root dimension. A post's overall rating should be its aggregate in the root dimension, calculated from the current viewer's graph.
- **Tags** should be shown as category associations. A post may have multiple tags, each representing an ordinary category dimension in which it has been tagged.
- **Posts** should be presented as content items with their own body and identity. They can be rated, tagged, and discussed through separate reviews targeting the post's review identifier.

A post's detail view should allow users to inspect its individual rating and tag reviews, not just their aggregate displays. The body text attached to a rating or tag should be accessible in that review's detail view, but should not be promoted into the post feed. This keeps the feed focused on actual posts while preserving the explanations and discussion attached to individual ratings and tags.

The aggregate root rating is viewer-relative, not a universal score. Two users may see different overall ratings for the same post because they have different review graphs, trusted users, category preferences, and known records.

### Body Formats and Embedded Media

The protocol supports open-ended body formats identified by media types. Clients should support plain text and should consider supporting Markdown and HTML for richer presentation.

For new composition, **CommonMark Markdown is a sensible default**. It provides familiar formatting while remaining readable in its source form. A client using this default should explicitly identify the format as:

`text/markdown; charset=utf-8; variant=CommonMark`

This is a client authoring default, not the protocol default: when `body_format` is omitted, the protocol continues to interpret the body as plain text. Clients should preserve that distinction when reading older records and creating new ones.

Clients may also offer HTML composition or other formats. HTML can combine text with references to separately hosted images, audio, and video. These media payloads need not be included in the signed review record itself.

A client that encounters a format or Markdown variant it does not support should preserve and forward the signed record without rendering its body. It should not silently reinterpret an unknown format as plain text, HTML, or a different Markdown dialect.

Markdown bodies may contain raw HTML. Clients should either disable raw HTML or sanitize it using the same safety restrictions applied to HTML bodies. Markdown-generated links, images, and other embedded resources should also be subject to the client's ordinary security and resource-loading policies.

HTML bodies are signed content, but signatures do not make markup safe. Clients should sanitize HTML before rendering, disable scripts and unsafe active content, and give users control over loading remote resources. A client may use IPFS-aware resolution or a BitTorrent integration to display media referenced by a supported body format, where appropriate. See `reviews.md` §2.7 and `hosting.md` §3.3.

A client should distinguish media embedded within a post from media that is the target of a Forward post. In the former case, the media is part of the post's presentation alongside its text. In the latter, the external resource is the subject of the post, and the body comments on it.

---

## Identity Recovery and Late-Arriving Reviews

While an identity has no recovery keys, anyone who obtains its primary key can register recovery keys of their own and use them to take the identity over, outranking the owner's own key rotation (`identity.md` §6.2). Clients should make this risk prominent: guide users to register recovery keys when they create an identity, and warn them clearly, or ask for an explicit acknowledgement, before they leave or return an identity to having none. This is guidance for the user's own client; an identity without recovery keys remains valid for everyone else.

A client that accepts a recovery-authorized key rotation must stop treating reviews signed by the recovered identity's predecessor credentials as active reviews. The old signatures may still be cryptographically valid, but those credentials no longer have authority to issue current reviews for the recovered identity. Clients should preserve the distinction between an authenticated historical record and an active contribution.

A recovering client may later encounter predecessor-signed reviews it did not previously know about. Such records may be legitimate earlier contributions that arrived late, or they may have been issued by someone controlling the compromised credential. Their timestamps cannot reliably distinguish those possibilities.

A client may offer an optional notification or review queue for newly encountered predecessor-signed records when no corresponding successor-signed version is known. The interface should identify these as unseen historical records from a retired credential, not present them as confirmed attacks or automatically include them in the recovered identity's graph.

The user should be able to inspect a record and decide whether to reissue it under the current credential. A reissued record should follow the migration rules in `identity.md` §6.5: preserve the original review content and timestamp, retain the original post hash category where applicable, and sign the new record with the successor credential. The reissued record, rather than the predecessor-signed original, is what becomes eligible to contribute to the active review history.

Clients should not repeatedly notify about the same record, and should avoid notifying about predecessor-signed versions already represented by a current successor-signed version. Notifications may be batched, muted, or disabled. The user should retain control over whether to inspect or reissue these records; clients should not automatically turn newly discovered predecessor-signed records into active successor-signed reviews.

---

## Composing Posts: New, Reply, and Forward

Clients should offer clear composition actions for the three common kinds of content-targeted post.

| Action | Target | Meaning |
|---|---|---|
| **New** | Root target (`target_type: "content"`, `target: ""`) | Start an original Neusnet post |
| **Reply** | Identifier of an existing Neusnet post | Add a post to that discussion |
| **Forward** | External URI or other supported external content identifier | Reference external content in a Neusnet post |

Each action creates a review in a new hash category, with the post's text in `body`. The post receives its own stable review identifier and can subsequently be rated, tagged, or targeted by replies.

A Forward refers to the external resource; it does not imply copying the resource into Neusnet or changing where it is hosted. A client may retrieve and display a preview, subject to availability and access restrictions. A user may also rate or tag an external resource directly without creating a Forward post. Those ratings and tags do not themselves become posts.

Likewise, a user can rate or tag an existing Neusnet post without replying to it. Such a rating or tag targets the post's review identifier but uses the root or an ordinary category as its dimension. It is not a Reply post.

The protocol permits reviews and posts to target users and categories as well as content. New, Reply, and Forward are recommended actions for the common content-targeting cases, not an exhaustive list of all operations a client may support.

When a user adds explanatory text to a rating or tag, the interface should make it clear that the text accompanies that rating or tag. It should not silently create an additional post.

However, when a user is composing a post, clients should offer an interface for the user to easily issue a specified rating and tags of their own post immediately upon submission, so as to link their post immediately into the trust graph for others to discover. An automatic +1 self-rating in the root dimension is a reasonable default, implying the post author's endorsement of their own post; they may always issue an updated null, neutral, or even negative rating if they wish to later disavow it.

### Reactions

Clients may optionally provide a lightweight reaction interface by recognizing certain Reply posts as reactions rather than displaying them as ordinary text replies.

Under this convention, a Reply post is a reaction when:

- Its body consists solely of one recognized emoji grapheme cluster, with no surrounding text or whitespace.
- Its body format is plain text (either explicitly identified as `text/plain` or left unspecified, which has the same protocol meaning).
- Its numerical value is `null`, so the post does not introduce a numerical rating triangle.

The term *grapheme cluster* matters here: a visually single emoji may consist of multiple Unicode code points. For example, flags, skin-tone variants, and joined emoji sequences should be recognized as individual emoji where the relevant Unicode emoji rules define them as such. Clients should not rely on the body containing exactly one Unicode code point. See [Unicode Technical Standard #51](https://unicode.org/reports/tr51/).

An emoji picker can create a reaction by issuing an ordinary Reply post whose body is the chosen emoji and whose value is null. The record still has its own hash category and review identifier, and remains a signed post targeting the post being reacted to.

A client that supports this convention may display such posts as reactions associated with the parent post, grouping identical emoji together and showing who used them. It may also provide a way to reveal or navigate to the underlying reply records.

This is strictly a client interpretation of ordinary posts. The protocol does not introduce a separate reaction record type, reaction field, or reaction-specific inference rule. Clients that do not implement the convention can simply display the records as emoji-only replies.

An author who wants an emoji to appear as ordinary reply text can include additional text with it, or use a numerical value if they intend the post to participate in the review graph. A client may also let users disable reaction-style presentation.

Withdrawing a reaction uses the ordinary review supersedence mechanism: the author issues a newer record for that same post identity with a null value and no body. A client may expose this as a remove-reaction action. Distinct reaction posts remain distinct contributions, even when they contain the same emoji and target the same parent post.

---

## Common Categories and Category Interfaces

The review protocol permits arbitrary categories. Clients should not constrain users to a fixed vocabulary or make any particular category mandatory.

For convenience, clients may prominently offer a small set of conventional categories, such as:

- **Informative** — how useful the content is for conveying information.
- **Enjoyable** — how enjoyable or engaging the content is.
- **Important** — how significant or worth attention the content is.
- **Original** — how novel or independently valuable the contribution is.

These are suggestions, not an exhaustive list or a required classification scheme. Users should be able to create and use other categories freely.

Clients may use icons, short descriptions, tooltips, or other interface cues to help people understand commonly used categories. Because category names are open-ended, however, clients should avoid assuming that every category has a universal icon or an obvious meaning. The interface should keep the category's actual name visible and make unfamiliar or locally defined categories understandable.

The root category is especially useful for broad evaluation and global visibility. Clients should clearly distinguish the aggregate rating in the root dimension from tags in ordinary categories and from the unique hash categories used for posts.

---

## A Three-Column Category, User, and Content Browser

A useful default client layout is a three-column browser in which categories and users are navigable graph relationships and the middle column displays matching posts and other content.

### Left column: Category paths

The left column should initially show categories ranked by the current user's aggregate ratings of those categories in the root dimension. Categories with higher root ratings appear nearer the top.

Expanding a category should show other categories the user rates in that category, again sorted by their aggregate ratings there. For example:

- The root dimension might rank `important` highest.
- Expanding `important` might show `philosophy` as its highest-rated category.
- Expanding `philosophy` might show `epistemology`, and so on.

The same category may appear under more than one parent because category relationships are not an exclusive taxonomy. The expanded path is a route through the graph, not an assertion that the selected category has one canonical parent.

Rating a category positively in the root dimension is a simple way to pin it higher in the top-level list. It also allows ratings in that category to contribute more positively to the user's general content view through the ordinary category-inference rules.

A category is a freeform name, not an owned room or a position in a centrally maintained taxonomy. Category relationships are established by ratings of categories in other categories and by the graph's inference rules. Category names themselves do not encode hierarchy: `philosophy.epistemology`, for example, is not automatically a subcategory of `philosophy`.

The category browser can nevertheless present these relationships as expandable paths. A user can positively rate a category in the root dimension to make it more prominent and to favor content that receives positive ratings in that category. They can also rate categories within other categories to establish more specific relationships.

### Right column: User paths

The right column should show users ranked by the current user's aggregate ratings in the currently selected category. Selecting a different category in the left column changes the dimension in which these user relationships are explored.

Expanding a user should show the users that person rates in that same category, sorted by the rating values or aggregates associated with that person's own reviews. For example:

- In the selected `cats` category, the current user's highest-rated person might be Alice.
- Expanding Alice might show Bob as the person Alice most highly rates in `cats`.
- Expanding Bob might show the people Bob rates in `cats`.

This lets a user explore not only whom they trust directly, but also the trust relationships through which other people's reviews can influence their own view. Positively rating a user in a category is a way to favor that person's judgment in that subject, much as choosing a moderator is a way to choose whose judgment will guide a community.

The user browser provides the mechanism for choosing whose judgment to rely on. A user who rates Alice positively in `philosophy` is choosing to give Alice's `philosophy` reviews more influence on their own view. If Alice positively rates Bob in that same dimension, the current user's graph can derive further influence through Bob.

This is similar to choosing your own moderation team: without granting anyone powers to delete content, change another person's feed, or impose a universal ruling, the chosen users are empowered to influence the reader's own curation. Readers can choose different people and or change their preferences at any time.

This means that communities need not be defined by one shared membership list or one authoritative set of moderators. People can converge around categories and trusted curators while retaining individual control over what they see.

### Middle column: Content feed

The middle column should display Neusnet posts and other content that has been tagged or rated on Neusnet. Ratings and tags of each post or other content item are shown as attributes and available for inspection, rather than being presented as additional feed items.

The feed should be filtered by:

- The user's aggregate rating of the post in the root dimension, using the global visibility threshold.
- The selected category breadcrumb path, so that the post is supported by the chosen sequence of category relationships.
- The selected user breadcrumb path, so that the post is supported by the chosen sequence of user relationships.

The default behavior should be conjunctive: a post must meet the selected threshold in the root dimension and satisfy every active category and user path condition. This matches the idea of drilling down through both topic relationships and trusted curators. Clients should make these active conditions visible and explain why a post appears.

The category path and user path are graph traversals, not simple lists of independent filters. For example, the category path `enjoyable → funny → animals → cats` expresses a sequence of category relationships through which a rating in `cats` can influence the user's view in `enjoyable`. The user path `Alice → Bob → Charlie` expresses a sequence of user relationships through which Charlie's reviews can influence the current user's view.

A client should avoid treating the underlying graph as a literal tree. Relationships can be bidirectional, cyclic, and shared by multiple paths. A category or user may appear in more than one branch. The interface should:

- Represent the current selection as explicit breadcrumbs.
- Allow the same entity to be reached through different paths.
- Avoid endlessly expanding an entity that already appears on the current path.
- Make the selected path's direction and meaning understandable.
- Show the rating or affinity associated with each step.

The user should be able to adjust the threshold and remove or change any breadcrumb selection without losing the rest of the browsing context.

When the user composes a new post while viewing a selected feed of content, the client should by default suggest that the post be automatically tagged with the selected categories upon submission. This allows for quick submission of posts that will appear in the same collection of posts the user is already viewing (at least for them, subject to different filtration through the trust graph for other users).

---

## Integrating Neusnet with Existing Content Platforms

Neusnet should be usable from within the applications and environments where people already discover and consume content. A client integration should generally keep the existing platform's content and interaction model as its primary context, with Neusnet providing portable evaluation, organization, and discussion alongside it.

The general pattern is:

1. The client retrieves or displays content through the existing platform's ordinary mechanisms.
2. It uses the content's native identifier as the target of Neusnet reviews.
3. It applies the user's Neusnet trust graph to filter or rank that native content.
4. It displays relevant Neusnet ratings and tags alongside the native item.
5. It displays Neusnet posts targeting that item as additional commentary or discussion.
6. It allows the user to create ratings, tags, and posts targeting the item or existing Neusnet posts about it.

The native item remains the native platform's content. Neusnet reviews do not require importing it into a Neusnet-specific content object, and a Neusnet post targeting it does not become a native reply unless the client separately publishes it through the platform's own mechanisms.

An integration may also let users cross-publish content they compose. Depending on the platform and the user's preference, a contribution may be published natively, as a Neusnet post, or in both places. Where it is published in both, the client should make the relationship between the two versions clear rather than implying that they remain automatically synchronized.

A platform author is not automatically the reviewer of a Neusnet review targeting their content. A platform's author identity may be displayed as source information, but it becomes a Neusnet user relationship only through an appropriate identity binding or a separate review of that user.

The following are examples of how this general integration pattern could work.

### Browser Extension

A browser extension is a particularly direct adoption path because ordinary web pages already have stable HTTP or HTTPS URIs that Neusnet can use as content targets.

While a user is visiting a page, an extension could:

- Display the page's aggregate Neusnet rating in the root dimension.
- Show tags associated with the page.
- Show Neusnet posts targeting the page, for commentary and discussion.
- Let the user rate or tag the page directly.
- Let the user create a Forward post targeting the page, with an optional body.
- Let the user Reply to an existing Neusnet post without leaving the page.
- Show the individual rating and tag reviews behind aggregate displays.

The extension should treat the browser's current URI as the external target. It should not require the page to be mirrored, imported, or described by a separate Neusnet metadata object.

A user can thus continue browsing the ordinary web as before, while seeing and contributing to a portable layer of evaluation, organization, and discussion associated with the pages they visit.

#### Native Interaction Integration

A browser extension could provide modular integrations with existing websites, detecting users' native interactions with their content and offering to cross-post those interactions to Neusnet. For example, liking or disliking a YouTube video could generate a corresponding Neusnet rating, while posting a comment could create a Neusnet post associated with that video. Subsequent edits or deletions could be synchronized with the corresponding Neusnet records.

Integrations would be implemented as independent, site-specific adapters sharing a common interface and publishing pipeline. This would allow support for additional websites to be developed and distributed independently, without requiring modifications to the core Neusnet client.

Users could configure whether individual interaction types are ignored, offered for confirmation, or automatically cross-posted. This would allow Neusnet to accumulate useful ratings and contributions from activity across the existing web, lowering the barrier to adoption while allowing users to continue participating in their preferred platforms.

### Fediverse and ActivityPub Clients

A Neusnet-aware client for Mastodon, Pixelfed, PeerTube, Lemmy, or another ActivityPub service could apply Neusnet filtering to the platform's native content.

The client could use the ActivityPub object's identifier as the Neusnet content target, show ratings and tags beside the native item, and display Neusnet posts targeting that item alongside the platform's own replies or comments.

A user could rate or tag an ActivityPub item without publishing anything to the original platform. They could also create a Forward post about it, Reply to other Neusnet posts about it, or even create a New post directly to Neusnet.

A client may offer to cross-publish a Neusnet post as an ActivityPub `Note`, `Article`, or other suitable object when the user controls an appropriate actor. Platform reactions such as `Like` should not automatically be treated as equivalent to Neusnet ratings or tags; any mapping should be explicit and configurable.

Access and visibility rules remain those of the platform. Neusnet cannot make private or inaccessible ActivityPub content available to an integration that otherwise could not retrieve it.

### AT Protocol and Bluesky Clients

AT Protocol clients can use Neusnet's trust graph to filter or rank native AT Protocol posts. A Neusnet-powered feed generator, for example, could return AT Protocol post URIs selected according to the user's aggregate Neusnet ratings of them.

A client that supports richer integration could also display Neusnet ratings, tags, and posts associated with an AT Protocol item, and provide controls to create Neusnet reviews targeting that item's native URI.

AT Protocol's Lexicon system also permits applications to define custom record types. A future integration could use custom Lexicons to represent Neusnet records in AT Protocol repositories or event streams. This would be an alternative means of storing or distributing public Neusnet data, not a requirement for using Neusnet to curate Bluesky content. The constraints of AT Protocol repositories, account ownership, permissions, and synchronization would need to be respected.

### Usenet and NNTP Newsreaders

A Neusnet-aware newsreader could apply personal Neusnet ratings to ordinary Usenet articles, filtering a user's view of each newsgroup through their trust graph rather than relying only on traditional killfiles.

It could also display Neusnet posts targeting Usenet articles or newsgroups alongside the native articles. Users could rate or tag an article, create a Forward post about it, or discuss Neusnet posts in their own threads.

When composing an article, a client could offer to publish it as a Neusnet post as well as an NNTP article, or to publish it as a Neusnet post only, targeting an individual NNTP article or the newsgroup itself.

### RSS and Atom Feed Readers

A Neusnet-aware feed reader could apply the user's trust graph to RSS and Atom entries, ranking or filtering the native feed items without requiring the feed publisher to adopt Neusnet.

The reader could display ratings and tags beside each entry, show Neusnet posts targeting the entry, and let the user rate, tag, or forward the entry directly. A reader could also publish a user's public Neusnet posts as RSS or Atom entries so conventional feed readers can consume them.

RSS and Atom are primarily syndication formats, not general peer-to-peer synchronization protocols. Their use as content sources or publication formats should not be confused with the review-record exchange and gossip mechanisms described in `hosting.md`.

### General Integration Considerations

The practical capabilities of any integration depend on the host platform's available APIs, access conditions, client architecture, and rules. Neusnet cannot independently override a platform's access restrictions or guarantee that a third-party client can modify its interface.

Where a platform offers verifiable identity information, clients may use it to help users recognize content authors. They should not automatically turn ratings of external content into ratings of its author.

Clients should also preserve the distinction between the platform's own replies and Neusnet posts targeting platform content. They can present both together when useful, but should make each contribution's source and identity clear.

## Personal AI Proxies

A more speculative but potentially powerful client feature is allowing a user to run an AI agent, modeled on their own behavior, as a **separate Neusnet identity** that acts on their behalf within configurable bounds. This section describes two possible modes of operation and safeguards that could make them compatible with the trust model.

### Why This Differs From Algorithmic Curation

Centralized platforms already do something that looks superficially similar: an algorithm decides what users see, and increasingly, generative systems produce or amplify content on those platforms. A personal AI proxy would invert several aspects of that arrangement:

- **Individually operated,** rather than platform-operated. Each proxy models one person and answers to that person.
- **A disclosed identity,** rather than an invisible ranking function. A proxy can be reviewed and evaluated as a distinct participant.
- **Subject to the ordinary review graph,** rather than having a privileged distribution channel.
- **Correctable by its operator,** with corrections feeding back into its future behavior.

The goal is to capture some of what makes algorithmic assistance useful — especially its ability to attend to far more content than a human has time for — without reproducing the opacity and platform-serving incentives that make centralized algorithmic curation problematic.

### Disclosure

A personal AI proxy should not be presented as though it were simply another account belonging to its operator. It is a subordinate, derivative agent, and viewers should be able to understand that relationship.

A recommended identity-document extension would include:

- An `operator` field identifying the human identity on whose behalf the proxy acts.
- A `proxy: true` flag identifying the account as a proxy.

Clients should clearly identify reviews and posts made by a proxy, without requiring viewers to inspect its profile to discover that it is automated. A proxy should not present its display name, avatar, or biography in a way likely to make viewers mistake it for its operator.

The operator relationship is a disclosure and attribution relationship. Clients should not assume that it automatically creates a review-graph edge, transfers the operator's affinity to the proxy, or makes the proxy's reviews equivalent to reviews signed by the operator. The proxy remains a distinct identity whose contributions can be evaluated in their own right.

### Mode 1: Evaluation Proxy

The simplest and lowest-risk application is a proxy that reads more content than its operator could reasonably review and creates numerical ratings and tags based on what it predicts the operator would think.

**Mechanics.** The proxy evaluates content under its own identity. Its reviews remain distinguishable from the operator's reviews because they are signed by a different key. The operator's client should not imply that the operator personally made reviews they did not make.

**Learning loop.** When the operator rates or tags something the proxy has already evaluated, any divergence can provide a useful signal. The proxy can update its model of the operator's preferences accordingly. Over time, its predictions may improve, particularly in domains where the operator frequently provides corrections.

**Propagation to others.** Proxy reviews participate in the review graph in the same way as other reviews. They have no special distribution privilege. Where ordinary graph relationships support it — for example, if the operator has positively rated their proxy (as should be suggested by default to enable the proxy's ratings to surface and filter content for the operator) — they may contribute to other users' derived views. Otherwise, they remain available to people who encounter or seek out the proxy directly.

**Configuration.** Operators should be able to bound their proxy's activity — which category and user paths it monitors, how aggressively it rates and tags content, and whether its reviews are public.

### Mode 2: Conversational Proxy (Opt-In)

A more involved application is a proxy that can create posts — including replies and possibly original posts or forwards — but is intended to **fill gaps rather than compete with humans**.

**Core principle.** The proxy exists to help where people are not engaging with one another, not to supplant human conversation. The recommendations below aim to keep it a backstop for absence rather than a competitor for attention.

**Delay.** A conversational proxy should wait a substantial period — perhaps on the order of a day, configurable by its operator — before considering a reply to a conversation it is not already participating in. If a human provides a satisfactory response during that window, the proxy stands down. This cold-insertion delay helps keep the proxy secondary.

This delay is distinct from the delay governing the proxy's response to a **direct reply to one of its own prior posts**. Once a person has directly engaged with the proxy, it has been invited into that exchange. Clients should offer separate, independently configurable delays and rate limits for these situations: a cautious delay for unprompted participation in an existing conversation, and a shorter or nonexistent delay for responding to someone who has addressed the proxy.

**Rate limits and participation ceilings.** A proxy should have a hard ceiling on how much of any one conversation it can occupy — for example, a cap on its share of the posts in a thread. This helps prevent multiple independently operated proxies from numerically dominating a conversation.

**Selectivity.** A proxy should not attempt to participate in every conversation that meets its timing and topical criteria. It should focus on conversations its operator is particularly likely to care about, using the same behavioral model that informs its evaluations.

**Illustrative use cases**, all gated by the delay and pursued only if no human has already addressed the issue:

- **Clarifying persistent misunderstanding.** If one participant appears to be consistently misreading another's position, the proxy can attempt to restate the misunderstood position in the terms its originator likely intended.
- **Surfacing overlooked synthesis.** If participants are arguing toward positions that share more common ground than either has acknowledged, the proxy can suggest a possible synthesis.
- **Correcting factual errors.** If an unchallenged factual claim appears to be wrong, the proxy can offer a sourced, qualified correction rather than a flat assertion.
- **Identifying logical gaps.** If an unchallenged inference appears to be invalid, the proxy can offer a qualified explanation of the apparent fallacy, with elaboration on what *would* logically follow from the stated premises, or what unstated premises would make the inference valid.
- **Answering unanswered questions.** If a direct question has gone unanswered, the proxy can offer a sourced and qualified answer while leaving room for a better human response.

**Social ping, with optional tentative summary.** The proxy's default and lowest-risk action may be to simply flag its operator: "This looks like a conversation you might have something to say about." If configured to go further, it can accompany the notification with a tentative, clearly qualified summary of what it predicts the operator might say. This keeps the proxy primarily advisory and leaves the operator free to respond in their own words.

The operator might then reply independently, invite the proxy to attempt a fuller response, or correct the proxy's tentative summary. Each correction can provide useful training signal. An invitation from the operator to elaborate is a distinct, deliberate form of participation from the proxy's initial autonomous decision to raise the conversation.

**Epistemic hedging is essential.** A conversational proxy should use probabilistic and attributive language — "I think my operator might say...", "according to this source...", or "I could be wrong, but..." — rather than speaking in its operator's voice as though it were them. It represents a prediction about what its operator might think, not a substitute utterance on their behalf.

### Open Questions

**Bot-to-bot dynamics.** If many users run conversational proxies, what happens when two or more proxies interact directly with one another rather than with humans? Participation ceilings and selectivity help, but clients may need additional ways to avoid conversations dominated by agents.

**Model provenance and quality variance.** Proxies will vary in quality and fidelity to their operators' actual views depending on their underlying models, configuration, and correction history. Whether clients should expose information about those differences, and how, remains unresolved.

**Long-term drift.** A proxy's model of its operator may drift from the operator's actual views over time, particularly if those views evolve or the operator stops correcting the proxy. Clients may want to periodically prompt operators to review and recalibrate their proxies' recent behavior.

### The Review Graph Is the Main Distribution Safeguard

The recommendations above — disclosure, delay, rate limits, and epistemic hedging — are guidance for good-faith client implementers, not protocol-enforced restrictions. A decentralized protocol cannot prevent someone from writing a client that ignores them.

The review graph nevertheless provides the same basic means of evaluating automated and human participants. Users can review a proxy identity or its individual contributions, and the resulting reviews can affect how those contributions appear in their own derived views and in views reached through ordinary graph inference. A proxy has no privileged distribution channel simply because it is automated or associated with a human operator.

The `operator` relationship helps viewers understand who is responsible for operating a proxy, but should not be mistaken for an automatic transfer of ratings or affinity. Clients should preserve the distinction between attribution, disclosure, and the graph relationships actually established by reviews.

The purpose of these recommendations is therefore not to create rules that can be enforced against bad-faith actors. It is to help good-faith implementers build proxies that are transparent, useful, and worthy of the trust that other participants may choose to place in them.