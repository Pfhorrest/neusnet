import { describe, expect, it } from 'vitest';
import {
  SHA256_DIGEST_PATTERN,
  taggedJcsSha256Hex,
} from '../../src/canonicalization/tagged-digest.js';

// Known answers computed independently in Python (hashlib.sha256 over the tag,
// a NUL byte, and json.dumps(sort_keys=True, separators=(",", ":"),
// ensure_ascii=False), which coincides with RFC 8785 JCS for these inputs).
describe('taggedJcsSha256Hex', () => {
  it.each([
    [
      { b: 2, a: 'x' },
      '7bed89972c81008c302ecf2f300573e267d7abe52379ec96c31113eda0fe6f4d', // over {"a":"x","b":2}
    ],
    [
      { body: 'café' },
      'be88ac56629495d8ad90c73f6685b52097c3624d9ac83e534ee2d74eedf7a6e6', // UTF-8, not escaped
    ],
  ])('matches an independently computed digest for %j', (value, expected) => {
    expect(taggedJcsSha256Hex('neusnet-test-v1', value)).toBe(expected);
  });

  it('includes the NUL separator after the tag', () => {
    // SHA-256 over the same bytes without the separator gives 08690b84...
    expect(taggedJcsSha256Hex('neusnet-test-v1', { a: 'x', b: 2 })).not.toBe(
      '08690b8459a7515e070d3035e8bdd8f0907d7c2add4e4f6f335b0a0adad2cd1a',
    );
  });

  it('separates domains: the same value under two tags gives unrelated digests', () => {
    expect(taggedJcsSha256Hex('neusnet-a-v1', { a: 1 })).not.toBe(
      taggedJcsSha256Hex('neusnet-b-v1', { a: 1 }),
    );
  });

  it('rejects a tag containing NUL, which would make the separation ambiguous', () => {
    expect(() => taggedJcsSha256Hex('bad\0tag', {})).toThrow();
  });
});

describe('SHA256_DIGEST_PATTERN', () => {
  it('accepts only sha256: followed by 64 lowercase hex digits', () => {
    expect(SHA256_DIGEST_PATTERN.test('sha256:' + 'a'.repeat(64))).toBe(true);
    expect(SHA256_DIGEST_PATTERN.test('sha256:' + 'A'.repeat(64))).toBe(false);
    expect(SHA256_DIGEST_PATTERN.test('sha256:' + 'a'.repeat(63))).toBe(false);
    expect(SHA256_DIGEST_PATTERN.test('a'.repeat(64))).toBe(false);
  });
});
