# neusnet Client Implementation Recommendations

*Working draft — design phase*

This document collects recommended, non-mandatory client behaviors and interface patterns for neusnet implementations. None of what follows is a protocol requirement: implementations may differ or omit these features without breaking interoperability. It is a companion to [README.md](README.md) (overview and motivation), [spec/reviews.md](spec/reviews.md) (Layer 1: Review Protocol), [spec/identity.md](spec/identity.md) (Layer 2: Identity), and [spec/hosting.md](spec/hosting.md) (Layer 3: Content Hosting and Distribution).

---

## Review and Content Discovery

Peers should exchange signed public review records, including records they have retrieved from other peers. Since review records are intended to be small, clients should generally prefer exchanging the matching records themselves rather than only exchanging identifiers that require a second round of fetching. Relays and caches should preserve the original signed records rather than rewriting or re-signing them.

A client can use these records to build a local view of the review graph, while retrieving the referenced content separately when needed. A review may refer to content hosted elsewhere, to another review, to a user, or to a category. Clients should not require externally hosted content to be imported into a separate neusnet post or metadata object before it can be reviewed.

In an IPFS deployment, clients can consider pinning records and content that they find useful (e.g. positively rated):

- **Review records** are generally small and useful to retain for graph traversal and discussion. Clients may pin the current public records they rely on, subject to storage limits and the user's retention preferences.
- **Referenced content** may be much larger. Clients might pin it only above a configurable endorsement threshold, below a configurable file-size limit, or when the user explicitly requests it.
- **Remote pinning** can help keep selected content available while a user's own device is offline. Which service to use and what to pin should remain user-configurable; a client should not choose a remote service on the user's behalf.

Conversely, content retrieved and processed but found unhelpful (e.g. negatively rated) can eventually be unpinned or garbage-collected. Users contribute by reviewing and sharing content; they are not obligated to host everything they have encountered indefinitely.

An endorsement or pinning policy is a local client choice. It should not be confused with a protocol-level guarantee that positively reviewed content will remain available.

## Cached Review Distribution

Proximal peers can serve not only their own current public review records but also **cached copies of review records** they have retrieved from other peers. This can give a client a useful approximation of a broader graph without requiring it to crawl outward hop by hop before it has enough information to be useful.

A client can operate in two modes simultaneously:

- **Fast approximate mode:** cached review records from proximal peers are available immediately and provide a useful working approximation of the graph.
- **Lazy verification mode:** the client contacts more distant peers and, where appropriate, the original reviewers to discover newer records and update its local view.

All review records are signed by their original reviewers. A relay can therefore forward a record without being able to alter its signed contents undetectably. Clients should nevertheless distinguish authenticity from freshness and completeness: a valid signature does not prove that a cached record is the newest one, or that a peer has provided every relevant record.

When a client discovers conflicting versions of the same review, it should apply the review protocol's timestamp and supersedence rules rather than trusting whichever peer supplied a record most recently. Peers may cache and redistribute records, but should preserve their original signatures and identity.

The default exchange can focus on each review's newest known record, with older history available when requested or when a client has a particular reason to retain it. This keeps routine synchronization lightweight while allowing clients to support historical views where useful.

## Channels as Saved Views

A **channel** is a persistent, user-defined view over the review graph. It may focus on a category, a group of related categories, or a more elaborate combination of review and content filters. Channels are useful as a primary navigation and discovery mechanism, but they are not separate network locations or containers into which content is published.

Categories are freeform names, not a hierarchical tag system. A category's relationship to another category is expressed through reviews and the graph's ordinary inference rules, not by shared spelling, punctuation, or a parent-child naming convention. Clients should therefore avoid treating a category such as `philosophy.epistemology` as a subcategory of `philosophy` merely because of its name.

A useful channel interface might offer:

**Category-based views.** Users can create channels around categories they care about, including categories they have encountered through other people's reviews. A channel may include content reviewed in a particular dimension, or use inferred relationships between categories to broaden or narrow its scope. Clients should make the active criteria understandable and let users adjust them rather than silently expanding a channel's meaning.

**Combinations of filters.** Users may want a channel to combine several categories, thresholds, content types, or other local criteria. Clients should expose how these criteria combine — for example, whether several selected categories are required together or whether any one of them is sufficient. The channel definition is a local saved query, not a new kind of network object.

**Category discovery.** Clients can offer a browsable index of categories found in the review graph, especially categories receiving positive reviews in users' root-category views. Relationships inferred between categories can help suggest related topics. Suggestions should explain why a category is being recommended and let the user accept, ignore, or dismiss it.

**Local organization.** Users may arrange, group, rename, or nest their own channels for navigation convenience. Such an arrangement is a personal interface choice; it does not create a corresponding hierarchy in the shared category system.

The root dimension (the empty category name) is the general-purpose view used for global visibility. Users can express broad category preferences there, while using other dimensions for more specific evaluations and discussions. A channel can make those different views accessible without turning categories into mandatory sections or communities.

## Composing Reviews and Comments

Clients should make it easy to contribute from the context in which a user encounters content, while keeping the underlying review model clear.

A review may carry a numerical value, a written comment, or both. A comment-only review uses its own synthetic dimension so that a reviewer can leave multiple independent comments on the same target. A review using an ordinary category dimension can also include a comment, allowing the reviewer to combine a category association, a numerical evaluation if desired, and written discussion in one contribution.

A client composing a contribution from within a channel might therefore:

- Offer the channel's category as a convenient dimension for a review, without making that choice mandatory.
- Make the distinction between a numerical review, a comment-only contribution, and a combined review clear.
- Let users reply to an existing review by creating a new review that targets that review.
- Allow users to review or discuss external content directly, using its content identifier rather than requiring a neusnet copy.

**Standalone posts** use the same review mechanism. An opening contribution that is not a comment on pre-existing content targets the root target — the empty content identifier — and includes a comment-only review. The resulting review has its own stable review identifier and can itself be discussed, reviewed, or categorized by later reviews.

The distinction between creating a standalone post and categorizing that post is important. A comment-only opening contribution does not automatically acquire a category merely because it was composed while viewing a channel. A user who wants to associate it with a category can make a separate review targeting the new review's identifier, using that category as its dimension. A client may streamline this workflow, but should not obscure that these are distinct reviews.

Likewise, composing a comment in a channel does not mean that the channel is a network room to which the comment is posted. The channel is the user's saved view; the resulting review is an ordinary contribution to the shared review graph.

## Common Categories and Category Interfaces

The review protocol permits arbitrary categories. Clients should not constrain users to a fixed vocabulary or make any particular category mandatory.

For convenience, clients may prominently offer a small set of conventional categories, such as:

- **Informative** — how useful the content is for conveying information.
- **Enjoyable** — how enjoyable or engaging the content is.
- **Important** — how significant or worth attention the content is.
- **Original** — how novel or independently valuable the contribution is.

These are suggestions, not an exhaustive list or a required classification scheme. Users should be able to create and use other categories freely.

The root category is especially useful for broad preferences and general visibility. Positive or negative reviews in the root category can affect what rises into a user's general view, while reviews in other categories let users express more specific judgments. Clients should clearly distinguish the aggregate ratings for each specific category from the overall rating in the root category.

## Personal AI Proxies

A more speculative but potentially powerful client feature is allowing a user to run an AI agent, modeled on their own behavior, as a **separate neusnet identity** that acts on their behalf within configurable bounds. This section describes two possible modes of operation and safeguards that could make them compatible with the trust model.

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

Clients should clearly identify reviews and other contributions made by a proxy, without requiring viewers to inspect its profile to discover that it is automated. A proxy should not present its display name, avatar, or biography in a way likely to make viewers mistake it for its operator.

The operator relationship is a disclosure and attribution relationship. Clients should not assume that it automatically creates a review-graph edge, transfers the operator's affinity to the proxy, or makes the proxy's reviews equivalent to reviews signed by the operator. The proxy remains a distinct identity whose contributions can be evaluated in their own right.

### Mode 1: Evaluation Proxy

The simplest and lowest-risk application is a proxy that reads more content than its operator could reasonably review and creates numerical reviews based on what it predicts the operator would think.

**Mechanics.** The proxy evaluates content under its own identity. Its reviews remain distinguishable from the operator's reviews because they are signed by a different key. The operator's client should not imply that the operator personally made reviews they did not make.

**Learning loop.** When the operator reviews something the proxy has already evaluated, any divergence can provide a useful signal. The proxy can update its model of the operator's preferences accordingly. Over time, its predictions may improve, particularly in domains where the operator frequently provides corrections.

**Propagation to others.** Proxy reviews participate in the review graph in the same way as other reviews. They have no special distribution privilege. Where ordinary graph relationships support it, such as if the operator has a positive rating of their proxy (the suggested default, to enable the proxy's ratings to surface and filter content for the operator), they may contribute to other users' derived views. Otherwise, they remain available to people who encounter or seek out the proxy directly.

**Configuration.** Operators should be able to bound their proxy's activity — which channels or categories it monitors, how aggressively it reviews content, and whether its reviews are public.

### Mode 2: Conversational Proxy (Opt-In)

A more involved application is a proxy that can create comments and replies, and possibly standalone contributions, but is intended to **fill gaps rather than compete with humans**.

**Core principle.** The proxy exists to help where people are not engaging with one another, not to supplant human conversation. The recommendations below aim to keep it a backstop for absence rather than a competitor for attention.

**Delay.** A conversational proxy should wait a substantial period — perhaps on the order of a day, configurable by its operator — before considering a response to a conversation it is not already participating in. If a human provides a satisfactory response during that window, the proxy stands down. This cold-insertion delay helps keep the proxy secondary.

This delay is distinct from the delay governing a proxy's response to a **direct reply to one of its own prior contributions**. Once a person has directly engaged with the proxy, it has been invited into that exchange. Clients should offer separate, independently configurable delays and rate limits for these situations: a cautious delay for unprompted participation in an existing conversation, and a shorter or nonexistent delay for responding to someone who has addressed the proxy.

**Rate limits and participation ceilings.** A proxy should have a hard ceiling on how much of any one conversation it can occupy — for example, a cap on its share of the messages in a thread. This helps prevent multiple independently operated proxies from numerically dominating a conversation.

**Selectivity.** A proxy should not attempt to participate in every conversation that meets its timing and topical criteria. It should focus on conversations its operator is particularly likely to care about, using the same behavioral model that informs its evaluations.

**Illustrative use cases**, all gated by the delay and pursued only if no human has already addressed the issue:

- **Clarifying persistent misunderstanding.** If one participant appears to be consistently misreading another's position, the proxy can attempt to restate the misunderstood position in the terms its originator likely intended.
- **Surfacing overlooked synthesis.** If participants are arguing toward positions that share more common ground than either has acknowledged, the proxy can suggest a possible synthesis.
- **Correcting factual errors.** If an unchallenged factual claim appears to be wrong, the proxy can offer a sourced, qualified correction rather than a flat assertion.
- **Identify logical gaps.** If an unchallenged inference appears to be invalid, the proxy can offer a qualified explanation of the apparent fallacy, with elaboration on what *would* logically follow from the stated premises, or what unstated premises would make the inference valid.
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