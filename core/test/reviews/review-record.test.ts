import { describe, expect, it } from 'vitest';
import { resolveIdentities } from '../../src/identity/identity-resolution.js';
import { encodeNid1, generateKeypair } from '../../src/identity/keypair.js';
import { createStandardRotation } from '../../src/identity/rotation.js';
import {
  REVIEW_ID_PATTERN,
  createPost,
  createReviewRecord,
  hashCategory,
  isValidReviewRecord,
  reviewId,
  reviewKind,
  validateReviewRecord,
  verifyReviewRecord,
  type CreateReviewInput,
  type ReviewRecord,
} from '../../src/reviews/review-record.js';

const key = (n: number): ReturnType<typeof generateKeypair> =>
  generateKeypair(new Uint8Array(32).fill(n));
const ALICE = key(91);
const BOB = key(92);
const ALICE_NEXT = key(93);
const ALICE_ID = 'nid18ESb6S2iPPgUes97tCQJPn7PTNbkWtfQLGqKgFXyvwrr';
const BOB_ID = 'nid1Gymcte79ALGtFrWybRxqb7M7uRjnbjgaHjGgQf1v4qB8';
const ALICE_NEXT_ID = 'nid17LyztUYYUCeNUpKNJScdMoSWiU3DX8qWhUtBM7q8ytux';
const T = 1_700_000_000;
const HASH = '#sha256:' + 'ab'.repeat(32);
const SHA = 'sha256:' + 'cd'.repeat(32);

const RATING: CreateReviewInput = {
  target_type: 'content',
  target: 'https://example.com/a',
  dimension: '',
  value: 0.5,
  timestamp: T,
  public: true,
};

/** A record with some fields replaced, re-signed by Alice: tests shape checks, not signatures. */
function signed(fields: Partial<CreateReviewInput> = {}): ReviewRecord {
  return createReviewRecord({ ...RATING, ...fields }, ALICE.secretKey);
}

function withField(field: string, value: unknown): Record<string, unknown> {
  return { ...signed(), [field]: value };
}

describe('test fixtures', () => {
  it('derive the pinned identifiers from their seeds', () => {
    expect(encodeNid1(ALICE.publicKey)).toBe(ALICE_ID);
    expect(encodeNid1(BOB.publicKey)).toBe(BOB_ID);
    expect(encodeNid1(ALICE_NEXT.publicKey)).toBe(ALICE_NEXT_ID);
  });
});

describe('createReviewRecord and verifyReviewRecord — reviews.md §2.1', () => {
  it('signs a record whose reviewer is the signing key', () => {
    const record = signed();
    expect(record).toMatchObject({
      neusnet_version: 1,
      type: 'review',
      reviewer: ALICE_ID,
      ...RATING,
    });
    expect(verifyReviewRecord(record)).toBe(true);
    expect(validateReviewRecord(record)).toEqual(record);
  });

  it('detects any change to a signed field', () => {
    const record = signed();
    expect(verifyReviewRecord({ ...record, value: 0.6 })).toBe(false);
    expect(verifyReviewRecord({ ...record, public: false })).toBe(false);
    expect(verifyReviewRecord({ ...record, reviewer: BOB_ID })).toBe(false);
  });

  it('accepts a caller-supplied verifier for other identity substrates', () => {
    const record = { ...signed(), reviewer: 'did:plc:abc123' };
    expect(verifyReviewRecord(record, { verify: (_, signer) => signer === 'did:plc:abc123' })).toBe(
      true,
    );
  });

  it('distinguishes a value of zero from no value', () => {
    expect(signed({ value: 0 }).value).toBe(0);
    expect(signed({ value: null }).value).toBeNull();
    expect(() => validateReviewRecord({ ...signed(), value: undefined })).toThrow(/required/);
    const { value: _omitted, ...withoutValue } = signed();
    expect(() => validateReviewRecord(withoutValue)).toThrow(/required/);
  });

  it('keeps private records valid and marked private (§2.4)', () => {
    const record = signed({ public: false });
    expect(record.public).toBe(false);
    expect(verifyReviewRecord(record)).toBe(true);
  });

  it('omits an explicit plain-text body format, and keeps any other', () => {
    expect(signed({ body: 'plain', body_format: 'text/plain' })).not.toHaveProperty('body_format');
    const html = signed({ body: '<p>hi</p>', body_format: 'text/html; charset=utf-8' });
    expect(html.body_format).toBe('text/html; charset=utf-8');
  });

  it('classifies a review by its dimension', () => {
    expect(reviewKind({ dimension: '' })).toBe('rating');
    expect(reviewKind({ dimension: 'funny' })).toBe('tag');
    expect(reviewKind({ dimension: HASH })).toBe('post');
  });
});

describe('validateReviewRecord — shape', () => {
  it.each([
    ['an object', null],
    ['an object, not an array', []],
  ])('requires %s', (_, value) => {
    expect(() => validateReviewRecord(value)).toThrow(/expected an object/);
  });

  it('rejects fields the specification does not define', () => {
    expect(() => validateReviewRecord(withField('note', 'x'))).toThrow(/unknown field "note"/);
  });

  it.each([
    ['neusnet_version', 2, /neusnet_version/],
    ['type', 'rating', /"type"/],
    ['reviewer', '', /reviewer/],
    ['reviewer', 'nid1notvalid', /reviewer/],
    ['target_type', 'post', /target_type/],
    ['target', 42, /"target"/],
    ['dimension', 'Funny', /dimension/],
    ['dimension', 7, /dimension/],
    ['value', 1.5, /value/],
    ['value', -1.01, /value/],
    ['value', Number.NaN, /value/],
    ['value', '0.5', /value/],
    ['body', 5, /body/],
    ['timestamp', 1.5, /timestamp/],
    ['timestamp', '1700000000', /timestamp/],
    ['public', 'yes', /public/],
    ['signature', '', /signature/],
  ])('rejects %s = %j', (field, value, message) => {
    expect(() => validateReviewRecord(withField(field, value))).toThrow(message);
  });

  it('accepts the extremes of the value range', () => {
    expect(signed({ value: -1 }).value).toBe(-1);
    expect(signed({ value: 1 }).value).toBe(1);
  });

  it('accepts identifiers of other identity substrates', () => {
    expect(isValidReviewRecord(withField('reviewer', 'did:plc:abc123'))).toBe(true);
    expect(isValidReviewRecord(withField('value', 2))).toBe(false);
  });
});

describe('validateReviewRecord — targets', () => {
  it('accepts the root target as content (§2.1)', () => {
    expect(signed({ target: '' }).target).toBe('');
  });

  it('requires a user target to be a user identifier', () => {
    expect(signed({ target_type: 'user', target: BOB_ID }).target).toBe(BOB_ID);
    expect(() => signed({ target_type: 'user', target: '' })).toThrow(/user target/);
  });

  it('requires a category target to be canonical, the root, or a hash category', () => {
    for (const target of ['science-fiction', '', HASH]) {
      expect(signed({ target_type: 'category', target }).target).toBe(target);
    }
    expect(() => signed({ target_type: 'category', target: 'Science Fiction' })).toThrow(
      /category target/,
    );
  });
});

describe('validateReviewRecord — target hashes (§2.5)', () => {
  it('accepts lowercase algorithm:hexdigest for a content target', () => {
    expect(signed({ target_hash: SHA }).target_hash).toBe(SHA);
    expect(signed({ target_hash: 'blake3:' + '01'.repeat(32) }).target_hash).toMatch(/^blake3:/);
    expect(signed({ target_hash: 'sha3-512:' + '01'.repeat(64) }).target_hash).toMatch(/^sha3/);
  });

  it.each([
    'SHA256:' + 'cd'.repeat(32),
    'sha256:' + 'CD'.repeat(32),
    'sha256:' + 'cd'.repeat(31),
    'sha256:abc',
    'cd'.repeat(32),
    7,
  ])('rejects %j', (targetHash) => {
    expect(() => validateReviewRecord(withField('target_hash', targetHash))).toThrow(/target_hash/);
  });

  it('allows a target hash only for content targets other than the root', () => {
    expect(() => signed({ target: '', target_hash: SHA })).toThrow(/only for content/);
    expect(() => signed({ target_type: 'user', target: BOB_ID, target_hash: SHA })).toThrow(
      /only for content/,
    );
  });
});

describe('validateReviewRecord — bodies and posts (§2.1, §2.2)', () => {
  it('requires the body format to be a media type, and only alongside a body', () => {
    for (const format of [
      'text/markdown; charset=utf-8; variant=CommonMark',
      'text/x-a+b; q="1;2"',
    ]) {
      expect(signed({ body: 'x', body_format: format }).body_format).toBe(format);
    }
    for (const format of ['markdown', 'text/', 'text/html;', '']) {
      expect(() => signed({ body: 'x', body_format: format })).toThrow(/media type/);
    }
    expect(() => validateReviewRecord(withField('body_format', 'text/html'))).toThrow(/omitted/);
  });

  it('requires an active post to have a nonempty body', () => {
    expect(() => signed({ dimension: HASH, body: '' })).toThrow(/nonempty body/);
    expect(() => signed({ dimension: HASH })).toThrow(/withdrawal/);
    expect(signed({ dimension: HASH, body: 'text', value: null }).body).toBe('text');
  });

  it('accepts a withdrawn post: no body and a null value', () => {
    const withdrawn = signed({ dimension: HASH, value: null });
    expect(withdrawn).not.toHaveProperty('body');
  });

  it('lets a rating or tag carry a body without becoming a post', () => {
    const tag = signed({ dimension: 'funny', body: 'Because.' });
    expect(reviewKind(tag)).toBe('tag');
  });
});

describe('hashCategory — reviews.md §2.2', () => {
  const origin = {
    reviewer: ALICE_ID,
    target_type: 'content' as const,
    target: '',
    timestamp: T,
    body: 'Hello, neusnet',
  };

  it('matches an independently computed vector', () => {
    expect(hashCategory(origin)).toBe(
      '#sha256:fe1e48ea56fdb209b6d2e739ebac56b710285685a1745da56cb0663ab7f8a115',
    );
  });

  it('omits a plain-text body format from the hash input, and includes any other', () => {
    expect(hashCategory({ ...origin, body_format: 'text/plain' })).toBe(hashCategory(origin));
    expect(
      hashCategory({
        ...origin,
        body: '# Café ☕\n\nA "quoted" body',
        body_format: 'text/markdown; charset=utf-8; variant=CommonMark',
      }),
    ).toBe('#sha256:b560d1752077f49bc927036d56b306524ac5a712579b967c143cf84c6e21817b');
  });

  it('differs when any input differs, including the creation timestamp', () => {
    const base = hashCategory(origin);
    expect(hashCategory({ ...origin, timestamp: T + 1 })).not.toBe(base);
    expect(hashCategory({ ...origin, target: 'https://example.com/a' })).not.toBe(base);
    expect(hashCategory({ ...origin, reviewer: BOB_ID })).not.toBe(base);
    expect(hashCategory({ ...origin, body: 'Hello, neusnet!' })).not.toBe(base);
  });
});

describe('posts — creation, edits, and successor migration (roadmap Phase 3)', () => {
  const post = createPost(
    {
      target_type: 'content',
      target: '',
      value: null,
      body: 'Hello, neusnet',
      timestamp: T,
      public: true,
    },
    ALICE.secretKey,
  );

  it('derives the dimension from the initial record', () => {
    expect(post.dimension).toBe(hashCategory({ ...post, body: 'Hello, neusnet' }));
    expect(reviewKind(post)).toBe('post');
    expect(verifyReviewRecord(post)).toBe(true);
  });

  it('keeps the hash category and review identifier when the post is edited', () => {
    const edited = createReviewRecord(
      {
        ...RATING,
        target: '',
        dimension: post.dimension,
        value: null,
        body: 'Hello again',
        timestamp: T + 60,
      },
      ALICE.secretKey,
    );
    expect(edited.dimension).toBe(post.dimension);
    expect(reviewId(edited)).toBe(reviewId(post));
    expect(hashCategory({ ...edited, body: 'Hello again' })).not.toBe(post.dimension);
  });

  it('keeps the hash category and logical identity when a successor migrates the post', () => {
    const rotation = createStandardRotation(
      { timestamp: T + 100 },
      ALICE.secretKey,
      ALICE_NEXT.secretKey,
    );
    const resolver = resolveIdentities({ rotations: [rotation] });
    const migrated = createReviewRecord(
      {
        target_type: 'content',
        target: '',
        dimension: post.dimension,
        value: null,
        body: 'Hello, neusnet',
        timestamp: T,
        public: true,
      },
      ALICE_NEXT.secretKey,
    );
    expect(migrated.reviewer).toBe(ALICE_NEXT_ID);
    expect(migrated.dimension).toBe(post.dimension);
    expect(reviewId(migrated, resolver.canonicalId)).toBe(reviewId(post, resolver.canonicalId));
    expect(reviewId(migrated)).not.toBe(reviewId(post)); // literally, they are different credentials
  });
});

describe('reviewId — reviews.md §2.6', () => {
  it('matches independently computed vectors', () => {
    expect(
      reviewId({
        reviewer: ALICE_ID,
        target_type: 'content',
        target: 'https://example.com/a',
        dimension: 'science-fiction',
      }),
    ).toBe('review:89b394e9ccaed8201cd747b311a86e83ea198196ce91f3c3c5b4cb6c2714fdde');
    expect(
      reviewId({ reviewer: ALICE_ID, target_type: 'user', target: BOB_ID, dimension: '' }),
    ).toBe('review:5e84fe213938eea1372e4925cdae8b2eb07ed5e994676504cad7cf1ddeafa029');
  });

  it('ignores everything but the four tuple fields', () => {
    const a = signed({ value: 1, body: 'x', timestamp: T });
    const b = signed({ value: -1, timestamp: T + 5, public: false, target_hash: SHA });
    expect(reviewId(a)).toBe(reviewId(b));
    expect(reviewId(a)).toMatch(REVIEW_ID_PATTERN);
  });

  it('canonicalizes the reviewer always, and the target only for user targets', () => {
    const rename = (id: string): string => (id === BOB_ID ? ALICE_ID : id);
    const asUser = {
      reviewer: ALICE_ID,
      target_type: 'user' as const,
      target: BOB_ID,
      dimension: '',
    };
    expect(reviewId(asUser, rename)).toBe(reviewId({ ...asUser, target: ALICE_ID }));
    const asContent = { ...asUser, target_type: 'content' as const };
    expect(reviewId(asContent, rename)).toBe(reviewId(asContent));
    expect(reviewId({ ...asContent, reviewer: BOB_ID }, rename)).toBe(reviewId(asContent));
  });
});
