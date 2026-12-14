import { describe, expect, it } from 'vitest';
import * as api from '../src/index.js';

// The package entry point must expose the public API. Types can't be checked
// at runtime, but every runtime export a user is documented to call can.
describe('public API (src/index.ts)', () => {
  const functions = [
    // encoding / canonicalization
    'encodeBase58',
    'decodeBase58',
    'encodeBase64Url',
    'decodeBase64Url',
    'canonicalizeJson',
    // identity
    'generateKeypair',
    'encodeNid1',
    'decodeNid1',
    'isValidNid1',
    'signObject',
    'verifyObject',
    'encodeBase36',
    'decodeBase36',
    'bytesToSign',
    'verifyNativeSignature',
    'createIdentityDocument',
    'createIdentityLink',
    'isValidIdentityDocument',
    'validateIdentityDocument',
    'verifyIdentityDocument',
    'verifyIdentityLink',
    'verifyMutualLink',
    'extractNeusnetIds',
    'normalizeProfileUrl',
    'verifyPlatformBinding',
    'deriveIpnsName',
    'identityDocumentPath',
    'endorsementListPath',
    'rotationDeclarationPath',
    'applyIdentityMapping',
    'computeIdentityMapping',
    'computeLinkedClusters',
    'createRecoveryRotation',
    'createStandardRotation',
    'isValidKeyRotation',
    'resolveIdentityChain',
    'resolveSuccessor',
    'validateKeyRotation',
    'verifyKeyRotation',
    'rotationAuthority',
    'rotationPayload',
    'resolveIdentities',
    'taggedJcsSha256Hex',
    'normalizeRecoveryPolicy',
    'recoveryPolicyOf',
    'recoveryPoliciesEqual',
    'hashRecoveryPolicy',
    'recoveryPolicyChangePayload',
    'signRecoveryPolicyChange',
    'countRecoveryPolicySignatures',
    'resolveRecoveryPolicyHistory',
    // reviews
    'caseFold',
    'nfkcCasefold',
    'isCanonicalCategory',
    'isCategoryIdentifier',
    'isHashCategory',
    'normalizeCategoryInput',
    'createPost',
    'createReviewRecord',
    'hashCategory',
    'isValidReviewRecord',
    'reviewId',
    'reviewKind',
    'validateReviewRecord',
    'verifyReviewRecord',
    'formsRatingTriangle',
    'reviewState',
    'selectCurrentReviews',
    'shareableRecords',
    // trust graph
    'entityKey',
    'graphUser',
    'knownParticipants',
    'reviewPremises',
    'rootReviewerPremises',
    'sameEntity',
    'triangleKey',
    'inferCategoryAffinity',
    'inferThroughCategory',
    'inferThroughUser',
    'inferUserAffinity',
    'inferences',
    'buildLocalReviewGraph',
    'buildReviewGraph',
    'countDerivations',
    'derivationsOf',
    'distanceLayers',
    'aggregateLayers',
    'evaluateRating',
    'passesThreshold',
    // metadata
    'validateContentReference',
    'isValidContentReference',
    'validatePostMetadata',
    'isValidPostMetadata',
    'createPostMetadata',
    'computeTrustLevel',
    'contentIdentityMatches',
    'contentReferencesMatch',
    'buildVersionHistory',
    'verifyNativeAuthorSignature',
    // ratings
    'normalizeTag',
    'normalizeTagComponent',
    'isValidTag',
    'tagComponents',
    'matchesTagQuery',
    'validateRatingRecord',
    'isValidRatingRecord',
    'createRatingRecord',
    'supersedes',
    'validateRatingCollection',
    'isValidRatingCollection',
    'buildTrustGraph',
    'resolveLatestRatings',
    'derivedAffinity',
    'directAffinity',
    'compositeAffinity',
    'confidence',
    'effectiveAffinity',
    'effectivePostScore',
    'meetsVisibilityThreshold',
    'createEndorsementList',
    'isValidEndorsementList',
    'validateEndorsementList',
    'verifyEndorsementList',
    'createChannel',
    'discoverTopLevelTags',
    'matchesChannel',
    'postMatchesChannel',
    'suggestCrossHierarchyInclusions',
    'aggregatePostRatings',
    'buildTrustGraphFromPosts',
  ] as const;

  it.each(functions)('exports the function %s', (name) => {
    expect(typeof (api as Record<string, unknown>)[name]).toBe('function');
  });

  it('exports its constants and error classes', () => {
    expect(api.NID1_PREFIX).toBe('nid1');
    expect(api.BASE58_ALPHABET).toHaveLength(58);
    expect(api.EMPTY_RECOVERY_POLICY).toEqual({ recovery_keys: [], recovery_threshold: 0 });
    expect(api.SHA256_DIGEST_PATTERN.test('sha256:' + '0'.repeat(64))).toBe(true);
    expect(api.ROOT_CATEGORY).toBe('');
    expect(api.HASH_CATEGORY_PATTERN.test('#sha256:' + '0'.repeat(64))).toBe(true);
    expect(api.REVIEW_ID_PATTERN.test('review:' + '0'.repeat(64))).toBe(true);
    expect(api.CORE_DIMENSIONS).toEqual(['true', 'good', 'important', 'new']);
    expect(new api.UnrecognizedVersionError(2)).toBeInstanceOf(Error);
    expect(new api.CategoryInputError('symbol', 'C++', '+', 'message')).toBeInstanceOf(Error);
    expect(api.ROOT_REVIEWER).toEqual({ kind: 'root-reviewer' });
  });
});
