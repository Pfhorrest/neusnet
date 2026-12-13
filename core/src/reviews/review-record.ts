import { taggedJcsSha256Hex } from '../canonicalization/tagged-digest.js';
import { NID1_PREFIX, encodeNid1, generateKeypair, isValidNid1 } from '../identity/keypair.js';
import { signObject, verifyNativeSignature, type SignatureVerifier } from '../identity/signing.js';
import { ROOT_CATEGORY, isCategoryIdentifier, isHashCategory } from './category.js';

/**
 * The unified review record (reviews.md §2): one reviewer's rating, tag, or
 * post concerning one target, as a single signed record.
 */

/** What a review's target is (§2.1). */
export type TargetType = 'content' | 'user' | 'category';

/** What a review is, which its dimension decides (§2.1). */
export type ReviewKind = 'rating' | 'tag' | 'post';

/** A review record on the wire (reviews.md §2.1). */
export interface ReviewRecord {
  neusnet_version: 1;
  type: 'review';
  /** The credential that signed the record, not necessarily its canonical identity. */
  reviewer: string;
  target: string;
  target_type: TargetType;
  /** `algorithm:hexdigest` of the exact content reviewed; only for content targets other than the root. */
  target_hash?: string;
  /** `""` for a rating, an ordinary category for a tag, a hash category for a post. */
  dimension: string;
  /** In [-1, +1], or `null` for no numerical value. Zero is a value; `null` is not. */
  value: number | null;
  body?: string;
  /** Media type of `body`; omitted for plain text. */
  body_format?: string;
  /** Unix time, integer seconds. */
  timestamp: number;
  /** Private records (`false`) are never transmitted to peers (§2.4). */
  public: boolean;
  signature: string;
}

const FIELDS = new Set([
  'neusnet_version',
  'type',
  'reviewer',
  'target',
  'target_type',
  'target_hash',
  'dimension',
  'value',
  'body',
  'body_format',
  'timestamp',
  'public',
  'signature',
]);
const TARGET_TYPES = new Set<string>(['content', 'user', 'category']);

/** A digest written `algorithm:hexdigest`, both in lowercase (§2.5). */
const TARGET_HASH_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*:(?:[0-9a-f]{2})+$/;
/** Digest lengths for the algorithms §2.5 names. */
const DIGEST_HEX_LENGTHS: Readonly<Record<string, number>> = { sha256: 64, blake3: 64 };

const TOKEN = "[!#$%&'*+.^_`|~0-9A-Za-z-]+";
const QUOTED_STRING = '"(?:[\\t !#-\\[\\]-~]|\\\\[\\t -~])*"';
/** A media type with optional parameters (RFC 9110 §8.3.1). */
const MEDIA_TYPE = new RegExp(
  `^${TOKEN}/${TOKEN}(?:[ \\t]*;[ \\t]*${TOKEN}=(?:${TOKEN}|${QUOTED_STRING}))*$`,
);

/** The pattern of a review identifier (§2.6). */
export const REVIEW_ID_PATTERN = /^review:[0-9a-f]{64}$/;

function fail(message: string): never {
  throw new Error(`validateReviewRecord: ${message}`);
}

/** Whether `value` can identify a user: a valid `nid1` identifier, or another substrate's non-empty identifier. */
function isUserIdentifier(value: string): boolean {
  if (value.length === 0) return false;
  return !value.startsWith(NID1_PREFIX) || isValidNid1(value);
}

function isTargetHash(value: string): boolean {
  if (!TARGET_HASH_PATTERN.test(value)) return false;
  const separator = value.indexOf(':');
  const expected = DIGEST_HEX_LENGTHS[value.slice(0, separator)];
  return expected === undefined || value.length - separator - 1 === expected;
}

/**
 * Validate and return a review record per reviews.md §2.1, §2.2, §2.5, and
 * §6.4. Checks shape only; whether the signature holds is
 * {@link verifyReviewRecord}.
 *
 * Fields the specification does not define are rejected, since the
 * signature would cover them and different clients could read them
 * differently. Category identifiers must already be canonical: a receiver
 * rejects a noncanonical one rather than normalizing it (§6.4).
 */
export function validateReviewRecord(value: unknown): ReviewRecord {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    fail(`expected an object, got ${JSON.stringify(value)}`);
  }
  const obj = value as Record<string, unknown>;
  for (const key of Object.keys(obj)) {
    if (!FIELDS.has(key)) fail(`unknown field ${JSON.stringify(key)}`);
  }

  if (obj.neusnet_version !== 1) {
    fail(`"neusnet_version" must be 1, got ${JSON.stringify(obj.neusnet_version)}`);
  }
  if (obj.type !== 'review') fail(`"type" must be "review", got ${JSON.stringify(obj.type)}`);
  const { reviewer, target, target_type: targetType, dimension } = obj;
  if (typeof reviewer !== 'string' || !isUserIdentifier(reviewer)) {
    fail(`"reviewer" must be a user identifier, got ${JSON.stringify(reviewer)}`);
  }
  if (typeof targetType !== 'string' || !TARGET_TYPES.has(targetType)) {
    fail(
      `"target_type" must be "content", "user", or "category", got ${JSON.stringify(targetType)}`,
    );
  }
  if (typeof target !== 'string') fail(`"target" must be a string, got ${JSON.stringify(target)}`);
  if (targetType === 'user' && !isUserIdentifier(target)) {
    fail(`a user target must be a user identifier, got ${JSON.stringify(target)}`);
  }
  if (targetType === 'category' && !isCategoryIdentifier(target)) {
    fail(
      `a category target must be a canonical category identifier, got ${JSON.stringify(target)}`,
    );
  }
  if (typeof dimension !== 'string' || !isCategoryIdentifier(dimension)) {
    fail(
      `"dimension" must be "", a canonical category, or a hash category, got ${JSON.stringify(dimension)}`,
    );
  }

  const score = obj.value;
  if (score === undefined) fail('"value" is required (use null for no numerical value)');
  if (score !== null && (typeof score !== 'number' || !(score >= -1 && score <= 1))) {
    fail(`"value" must be a number from -1 to 1 or null, got ${JSON.stringify(score)}`);
  }

  const { body, body_format: bodyFormat, target_hash: targetHash } = obj;
  if (body !== undefined && typeof body !== 'string') fail('"body" must be a string');
  if (bodyFormat !== undefined) {
    if (body === undefined) fail('"body_format" must be omitted when there is no body');
    if (typeof bodyFormat !== 'string' || !MEDIA_TYPE.test(bodyFormat)) {
      fail(`"body_format" must be a media type, got ${JSON.stringify(bodyFormat)}`);
    }
  }
  if (isHashCategory(dimension)) {
    if (body === undefined && score !== null) {
      fail('a post without a body is a withdrawal, so its "value" must be null');
    }
    if (body === '') fail('an active post must have a nonempty body');
  }

  if (targetHash !== undefined) {
    if (targetType !== 'content' || target === '') {
      fail('"target_hash" is allowed only for content targets other than the root');
    }
    if (typeof targetHash !== 'string' || !isTargetHash(targetHash)) {
      fail(
        `"target_hash" must be "algorithm:hexdigest" in lowercase, got ${JSON.stringify(targetHash)}`,
      );
    }
  }

  if (typeof obj.timestamp !== 'number' || !Number.isSafeInteger(obj.timestamp)) {
    fail(`"timestamp" must be an integer, got ${JSON.stringify(obj.timestamp)}`);
  }
  if (typeof obj.public !== 'boolean')
    fail(`"public" must be a boolean, got ${JSON.stringify(obj.public)}`);
  if (typeof obj.signature !== 'string' || obj.signature.length === 0) {
    fail('"signature" must be a non-empty string');
  }

  const record: ReviewRecord = {
    neusnet_version: 1,
    type: 'review',
    reviewer,
    target,
    target_type: targetType as TargetType,
    dimension,
    value: score,
    timestamp: obj.timestamp,
    public: obj.public,
    signature: obj.signature,
  };
  if (targetHash !== undefined) record.target_hash = targetHash;
  if (body !== undefined) record.body = body;
  if (bodyFormat !== undefined) record.body_format = bodyFormat;

  // §2.6: a review must not target itself. Its identifier depends on its
  // target, so this cannot happen without a SHA-256 fixed point; checked
  // for completeness, with the literal reviewer.
  if (record.target_type === 'content' && record.target === reviewId(record)) {
    fail('a review cannot target itself');
  }
  return record;
}

/** Check whether a value is a valid review record, without throwing. */
export function isValidReviewRecord(value: unknown): value is ReviewRecord {
  try {
    validateReviewRecord(value);
    return true;
  } catch {
    return false;
  }
}

/** Whether a review is a rating, tag, or post, which its dimension decides (§2.1). */
export function reviewKind(review: { dimension: string }): ReviewKind {
  if (review.dimension === ROOT_CATEGORY) return 'rating';
  return isHashCategory(review.dimension) ? 'post' : 'tag';
}

/** Everything a review record holds except what is derived or signed. */
export interface CreateReviewInput {
  target_type: TargetType;
  target: string;
  dimension: string;
  value: number | null;
  timestamp: number;
  public: boolean;
  body?: string;
  body_format?: string;
  target_hash?: string;
}

/**
 * Create and sign a review record with a native Ed25519 key. The reviewer
 * is the key's own identifier, so the two cannot be mismatched. An explicit
 * `body_format: "text/plain"` is omitted, as §2.1 recommends.
 *
 * To edit a post or any other review, create a new record with the same
 * target and dimension and a later timestamp. For a post, use the hash
 * category it was created with: it is never recomputed (§2.2).
 *
 * @throws If the resulting record would not be valid.
 */
export function createReviewRecord(input: CreateReviewInput, secretKey: Uint8Array): ReviewRecord {
  const unsigned = {
    neusnet_version: 1,
    type: 'review',
    reviewer: encodeNid1(generateKeypair(secretKey).publicKey),
    target: input.target,
    target_type: input.target_type,
    ...(input.target_hash === undefined ? {} : { target_hash: input.target_hash }),
    dimension: input.dimension,
    value: input.value,
    ...(input.body === undefined ? {} : { body: input.body }),
    ...(input.body_format === undefined || input.body_format === 'text/plain'
      ? {}
      : { body_format: input.body_format }),
    timestamp: input.timestamp,
    public: input.public,
  };
  return validateReviewRecord(signObject(unsigned, secretKey));
}

/** The initial contents of a post, from which its hash category is derived (§2.2). */
export interface PostOrigin {
  reviewer: string;
  target_type: TargetType;
  target: string;
  /** The timestamp of the record that first creates the post. */
  timestamp: number;
  /** The exact initial body, without Unicode normalization. */
  body: string;
  /** The initial body format; omitted or `"text/plain"` for plain text. */
  body_format?: string | undefined;
}

/**
 * The hash category of a new post (reviews.md §2.2):
 *
 * ```text
 * "#sha256:" + hex(SHA-256( UTF8("neusnet-hash-category-v1\0")
 *     || UTF8(JCS({ reviewer, target_type, target, timestamp, body
 *                   [, body_format if not exactly "text/plain"] })) ))
 * ```
 *
 * Computed once, when the post is created. Edits and a successor's
 * migration keep it unchanged.
 */
export function hashCategory(origin: PostOrigin): string {
  const input: Record<string, string | number> = {
    reviewer: origin.reviewer,
    target_type: origin.target_type,
    target: origin.target,
    timestamp: origin.timestamp,
    body: origin.body,
  };
  if (origin.body_format !== undefined && origin.body_format !== 'text/plain') {
    input.body_format = origin.body_format;
  }
  return '#sha256:' + taggedJcsSha256Hex('neusnet-hash-category-v1', input);
}

/** What a new post holds: a review with a nonempty body, whose dimension is derived. */
export type CreatePostInput = Omit<CreateReviewInput, 'dimension' | 'body'> & { body: string };

/**
 * Create and sign the first record of a new post, deriving its hash
 * category from the record's own contents (§2.2). Later versions of the
 * post are ordinary {@link createReviewRecord} calls with that dimension.
 */
export function createPost(input: CreatePostInput, secretKey: Uint8Array): ReviewRecord {
  const dimension = hashCategory({
    reviewer: encodeNid1(generateKeypair(secretKey).publicKey),
    target_type: input.target_type,
    target: input.target,
    timestamp: input.timestamp,
    body: input.body,
    body_format: input.body_format,
  });
  return createReviewRecord({ ...input, dimension }, secretKey);
}

/** Options for {@link verifyReviewRecord}. */
export interface VerifyReviewOptions {
  /** Signature check for reviewers that are not native `nid1` identities. */
  verify?: SignatureVerifier;
}

/**
 * Whether the record's signature holds for its `reviewer` (§2.1). Whether
 * that credential may contribute reviews for its logical identity is a
 * separate question (identity.md §6.5): see `resolveIdentities`.
 */
export function verifyReviewRecord(record: ReviewRecord, options?: VerifyReviewOptions): boolean {
  return (options?.verify ?? verifyNativeSignature)(record, record.reviewer);
}

/** The logical identity tuple of a review (§2.1). */
export interface ReviewTuple {
  reviewer: string;
  target_type: TargetType;
  target: string;
  dimension: string;
}

/**
 * The stable identifier of a logical review (reviews.md §2.6):
 *
 * ```text
 * "review:" + hex(SHA-256( UTF8("neusnet-review-id-v1\0")
 *     || UTF8(JCS({ reviewer, target_type, target, dimension })) ))
 * ```
 *
 * `canonicalId` resolves user identifiers to their canonical identity; pass
 * `resolveIdentities(...).canonicalId`. It is applied to the reviewer, and
 * to the target only when the target is a user. Without it, identifiers are
 * taken literally, which is right for identities that have never rotated.
 */
export function reviewId(
  tuple: ReviewTuple,
  canonicalId: (id: string) => string = (id) => id,
): string {
  return (
    'review:' +
    taggedJcsSha256Hex('neusnet-review-id-v1', {
      reviewer: canonicalId(tuple.reviewer),
      target_type: tuple.target_type,
      target: tuple.target_type === 'user' ? canonicalId(tuple.target) : tuple.target,
      dimension: tuple.dimension,
    })
  );
}
