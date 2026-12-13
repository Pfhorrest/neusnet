import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, concatBytes, utf8ToBytes } from '@noble/hashes/utils.js';
import { canonicalizeJson } from './jcs.js';

/**
 * A SHA-256 digest in the `sha256:<64 lowercase hex digits>` form used for
 * recovery-policy hashes (identity.md §6.2–§6.3).
 */
export const SHA256_DIGEST_PATTERN = /^sha256:[0-9a-f]{64}$/;

/**
 * The domain-separated digest construction shared by the protocol's derived
 * identifiers:
 *
 * ```text
 * SHA-256( UTF8("<tag>\0") || UTF8(JCS(value)) )
 * ```
 *
 * returned as lowercase hexadecimal. The tag names what is being hashed, and
 * the NUL byte ends it, so a digest computed for one purpose can never be
 * mistaken for one computed for another. Used with the tags
 * `neusnet-recovery-policy-v1` (identity.md §6.2), `neusnet-hash-category-v1`
 * (reviews.md §2.2), and `neusnet-review-id-v1` (reviews.md §2.6).
 *
 * @throws If `tag` contains a NUL character (it would make the separation
 *   ambiguous), or if `value` has no canonical JSON form.
 */
export function taggedJcsSha256Hex(tag: string, value: unknown): string {
  if (tag.includes('\0')) {
    throw new Error('taggedJcsSha256Hex: the tag must not contain a NUL character');
  }
  const bytes = concatBytes(utf8ToBytes(`${tag}\0`), utf8ToBytes(canonicalizeJson(value)));
  return bytesToHex(sha256(bytes));
}
