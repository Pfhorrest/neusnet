/**
 * neusnet-core: reference implementation of the neusnet protocol's
 * substrate-independent core. Everything here is pure computation — no
 * network, storage, or UI.
 *
 * Modules are grouped by the layer of the specification they implement:
 * encoding and canonicalization (the byte-level plumbing), identity
 * (spec/identity.md), and reviews with the trust graph and aggregate
 * ratings built from them (spec/reviews.md). The post-metadata, ratings,
 * and hosting exports at the end are a legacy prototype of the earlier
 * protocol, kept only until their replacements from spec/reviews.md and
 * spec/hosting.md land (see PROGRESS.md, "Legacy modules").
 */

// Encoding and canonicalization
export { BASE58_ALPHABET, decodeBase58, encodeBase58 } from './encoding/base58.js';
export { BASE36_ALPHABET, decodeBase36, encodeBase36 } from './encoding/base36.js';
export { decodeBase64Url, encodeBase64Url } from './encoding/base64url.js';
export { canonicalizeJson } from './canonicalization/jcs.js';
export { SHA256_DIGEST_PATTERN, taggedJcsSha256Hex } from './canonicalization/tagged-digest.js';

// Identity (identity.md)
export {
  NID1_PREFIX,
  decodeNid1,
  encodeNid1,
  generateKeypair,
  isValidNid1,
  type Keypair,
} from './identity/keypair.js';
export {
  bytesToSign,
  signObject,
  verifyNativeSignature,
  verifyObject,
  type SignatureVerifier,
} from './identity/signing.js';
export {
  createIdentityDocument,
  createIdentityLink,
  isValidIdentityDocument,
  validateIdentityDocument,
  verifyIdentityDocument,
  verifyIdentityLink,
  verifyMutualLink,
  type CreateIdentityDocumentInput,
  type IdentityDocument,
  type IdentityLink,
  type ProfileLink,
  type RecoveryPolicySignature,
  type VerifyOptions,
} from './identity/identity-document.js';
export {
  extractNeusnetIds,
  normalizeProfileUrl,
  verifyPlatformBinding,
  type PlatformBindingResult,
  type VerifyPlatformBindingInput,
} from './identity/platform-binding.js';
export {
  deriveIpnsName,
  endorsementListPath,
  identityDocumentPath,
  rotationDeclarationPath,
} from './identity/ipns.js';
// Legacy: operates on the legacy rating records; to be adapted in roadmap Phase 6.
export {
  applyIdentityMapping,
  computeIdentityMapping,
  computeLinkedClusters,
  type AggregationMode,
  type ApplyIdentityMappingInput,
  type LinkedCluster,
} from './identity/linked-clusters.js';
export {
  EMPTY_RECOVERY_POLICY,
  countRecoveryPolicySignatures,
  hashRecoveryPolicy,
  normalizeRecoveryPolicy,
  recoveryPoliciesEqual,
  recoveryPolicyChangePayload,
  recoveryPolicyOf,
  resolveRecoveryPolicyHistory,
  signRecoveryPolicyChange,
  type PolicyChangeRejection,
  type PolicyTransition,
  type RecoveryPolicy,
  type RecoveryPolicyChangePayload,
  type RecoveryPolicyHistory,
  type RejectedPolicyChange,
  type ResolveRecoveryPolicyHistoryInput,
} from './identity/recovery-policy.js';
export {
  createRecoveryRotation,
  createStandardRotation,
  isValidKeyRotation,
  resolveIdentityChain,
  resolveSuccessor,
  rotationAuthority,
  rotationPayload,
  validateKeyRotation,
  verifyKeyRotation,
  type IdentityChain,
  type KeyRotation,
  type RecoveryRotation,
  type RecoverySignature,
  type RotationAuthority,
  type RotationPayload,
  type StandardRotation,
  type SuccessorResult,
  type VerifyKeyRotationOptions,
} from './identity/rotation.js';
export {
  resolveIdentities,
  type IdentityResolver,
  type ResolveIdentitiesInput,
  type ResolvedIdentity,
} from './identity/identity-resolution.js';

// Reviews (spec/reviews.md)
export {
  CategoryInputError,
  HASH_CATEGORY_PATTERN,
  ROOT_CATEGORY,
  caseFold,
  isCanonicalCategory,
  isCategoryIdentifier,
  isHashCategory,
  nfkcCasefold,
  normalizeCategoryInput,
  type CategoryInputProblem,
} from './reviews/category.js';
export {
  REVIEW_ID_PATTERN,
  createPost,
  createReviewRecord,
  hashCategory,
  isValidReviewRecord,
  reviewId,
  reviewKind,
  validateReviewRecord,
  verifyReviewRecord,
  type CreatePostInput,
  type CreateReviewInput,
  type PostOrigin,
  type ReviewKind,
  type ReviewRecord,
  type ReviewTuple,
  type TargetType,
  type VerifyReviewOptions,
} from './reviews/review-record.js';
export {
  formsRatingTriangle,
  reviewState,
  selectCurrentReviews,
  shareableRecords,
  type CurrentReview,
  type ReviewSelection,
  type ReviewState,
  type RevokedReviewRecord,
  type SelectCurrentReviewsInput,
} from './reviews/current-review.js';

// Trust graph and aggregate ratings (spec/reviews.md §3–§5)
export {
  ROOT_REVIEWER,
  entityKey,
  graphUser,
  knownParticipants,
  reviewPremises,
  rootReviewerPremises,
  sameEntity,
  triangleKey,
  type GraphEntity,
  type GraphParticipants,
  type GraphUser,
  type Premise,
  type RatingTriangle,
  type ReviewPremise,
  type RootReviewerInput,
  type RootReviewerPremise,
} from './graph/triangle.js';
export {
  inferCategoryAffinity,
  inferThroughCategory,
  inferThroughUser,
  inferUserAffinity,
  inferences,
  type Inference,
  type InferenceRule,
} from './graph/inference.js';
export {
  buildLocalReviewGraph,
  buildReviewGraph,
  type LocalReviewGraphInput,
  type ReviewGraph,
} from './graph/review-graph.js';
export {
  countDerivations,
  derivationsOf,
  distanceLayers,
  type Derivation,
  type DerivationCount,
  type DerivationLimits,
  type DerivationSearchLimits,
  type DistanceLayer,
  type InferenceDerivation,
  type PremiseDerivation,
} from './graph/derivation.js';
export {
  aggregateLayers,
  evaluateRating,
  passesThreshold,
  type AggregationSettings,
  type EvaluationSettings,
  type RatingEvaluation,
  type ThresholdComparison,
} from './graph/aggregate.js';

// ---------------------------------------------------------------------------
// Legacy prototype of the earlier protocol (metadata.md and ratings.md, both
// since replaced by spec/reviews.md and spec/hosting.md). Kept exported only
// until the replacements land; see PROGRESS.md, "Legacy modules".
// ---------------------------------------------------------------------------

// Post metadata (metadata.md)
export {
  isValidContentReference,
  validateContentReference,
  type ContentReference,
} from './metadata/content-reference.js';
export {
  UnrecognizedVersionError,
  computeTrustLevel,
  createPostMetadata,
  isValidPostMetadata,
  validatePostMetadata,
  type CreatePostMetadataInput,
  type PostMetadata,
  type TrustLevel,
} from './metadata/post.js';
export { contentIdentityMatches, contentReferencesMatch } from './metadata/content-identity.js';
export {
  buildVersionHistory,
  verifyNativeAuthorSignature,
  type AuthorSignatureVerifier,
  type BuildVersionHistoryInput,
  type VersionHistory,
} from './metadata/version-history.js';

// Ratings and the trust graph (ratings.md)
export {
  isValidTag,
  matchesTagQuery,
  normalizeTag,
  normalizeTagComponent,
  tagComponents,
  type MatchesTagQueryOptions,
} from './ratings/tags.js';
export {
  CORE_DIMENSIONS,
  createRatingRecord,
  isValidRatingRecord,
  supersedes,
  validateRatingRecord,
  type CreateRatingRecordInput,
  type ItemType,
  type RatingRecord,
} from './ratings/rating-record.js';
export {
  isValidRatingCollection,
  validateRatingCollection,
  type RatingCollection,
} from './ratings/rating-collection.js';
export {
  buildTrustGraph,
  compositeAffinity,
  confidence,
  derivedAffinity,
  directAffinity,
  effectiveAffinity,
  effectivePostScore,
  meetsVisibilityThreshold,
  resolveLatestRatings,
  type AffinityOptions,
  type BuildTrustGraphInput,
  type NodeType,
  type PostInfo,
  type TrustGraph,
} from './ratings/trust-graph.js';
export {
  createEndorsementList,
  isValidEndorsementList,
  validateEndorsementList,
  verifyEndorsementList,
  type CreateEndorsementListInput,
  type EndorsementEntry,
  type EndorsementList,
  type VerifyEndorsementListOptions,
} from './hosting/endorsement-list.js';
export {
  createChannel,
  discoverTopLevelTags,
  matchesChannel,
  postMatchesChannel,
  suggestCrossHierarchyInclusions,
  type Channel,
  type CreateChannelOptions,
  type DiscoverTopLevelTagsOptions,
  type SuggestOptions,
  type SuggestionCandidate,
} from './ratings/channels.js';
export {
  aggregatePostRatings,
  buildTrustGraphFromPosts,
  type AggregatePostRatingsInput,
  type AggregatedPostRatings,
  type BuildTrustGraphFromPostsInput,
} from './ratings/aggregate.js';
