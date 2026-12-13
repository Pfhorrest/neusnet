/**
 * Category identifiers (reviews.md §6): the root category, hash categories,
 * and ordinary categories in canonical form.
 *
 * Canonical form depends on Unicode data (§6.3). This module uses the
 * JavaScript runtime's: its NFKC normalization, case mappings, and character
 * properties all come from one Unicode version (17.0 on Node.js 26). An
 * identifier using characters newer than the runtime's Unicode version is
 * rejected rather than guessed at, which is what §6.3 prescribes.
 */

/** The root category: the empty string (§6.1). */
export const ROOT_CATEGORY = '';

/** The reserved form of a hash category, the dimension of a post (§2.2, §6.2). */
export const HASH_CATEGORY_PATTERN = /^#sha256:[0-9a-f]{64}$/;

const CHANGES_WHEN_CASEFOLDED = /\p{Changes_When_Casefolded}/u;
const EACH_CODE_POINT = /./gsu;

function foldCodePoint(character: string): string {
  if (!CHANGES_WHEN_CASEFOLDED.test(character)) return character;
  const viaUppercase = character.toUpperCase().replace(EACH_CODE_POINT, (c) => c.toLowerCase());
  // Cherokee lowercase letters fold to their uppercase counterparts, which were encoded first.
  return viaUppercase === character ? character.toUpperCase() : viaUppercase;
}

/** Apply `step` until the text stops changing. Two rounds suffice for every Unicode 17.0 character. */
function untilStable(text: string, step: (text: string) => string): string {
  let current = text;
  for (let round = 0; round < 8; round++) {
    const next = step(current);
    if (next === current) return current;
    current = next;
  }
  throw new Error(`category normalization did not stabilize for ${JSON.stringify(text)}`);
}

/**
 * Locale-independent full case folding: Unicode's `toCasefold`, from the C
 * and F entries of CaseFolding.txt, up to canonical equivalence.
 *
 * JavaScript has no case-folding function, so this derives one from the
 * runtime's case mappings. A character that changes when case folded maps to
 * the lowercase of its uppercase or, for Cherokee, to its uppercase,
 * repeatedly until stable (ẞ → ß → ss). For every character in Unicode 13.0,
 * NFKC of the result equals NFKC of Python's `str.casefold()`, which
 * implements CaseFolding.txt directly (checked with Node.js 26.15). A few
 * characters stay composed where CaseFolding.txt decomposes them (U+01F0 ǰ,
 * for example); NFKC makes the two identical.
 */
export function caseFold(text: string): string {
  return untilStable(text, (s) => s.replace(EACH_CODE_POINT, foldCodePoint));
}

/** NFKC and case folding, repeated until neither changes the text (§6.2). */
function foldAndNormalize(text: string): string {
  return untilStable(text.normalize('NFKC'), (s) => caseFold(s).normalize('NFKC'));
}

const ORDINARY_SHAPE = /^[\p{L}\p{N}\p{M}]+(?:-[\p{L}\p{N}\p{M}]+)*$/u;

/**
 * Whether `value` is an ordinary category identifier in canonical form
 * (§6.2): NFKC-normalized and case folded, made of letters, numbers, and
 * combining marks in hyphen-separated words. The root category and hash
 * categories are not ordinary categories.
 *
 * Receivers validate with this and reject what fails. They must not
 * normalize a received identifier instead (§6.3, §6.4).
 */
export function isCanonicalCategory(value: string): boolean {
  return ORDINARY_SHAPE.test(value) && foldAndNormalize(value) === value;
}

/** Whether `value` is a hash category in the reserved form (§2.2). */
export function isHashCategory(value: string): boolean {
  return HASH_CATEGORY_PATTERN.test(value);
}

/**
 * Whether `value` identifies a category: the root category, a hash category,
 * or a canonical ordinary category (§6.1, §6.4). These are the valid review
 * dimensions and category targets.
 */
export function isCategoryIdentifier(value: string): boolean {
  return value === ROOT_CATEGORY || isHashCategory(value) || isCanonicalCategory(value);
}

const REMOVED = /[\p{Default_Ignorable_Code_Point}\p{Quotation_Mark}]/gu;
const DISALLOWED = /[^\p{L}\p{N}\p{M}\p{P}\p{White_Space}]/u;
const EDGE_SEPARATORS = /^[\p{White_Space}\p{Pd}]+|[\p{White_Space}\p{Pd}]+$/gu;
const EDGE_PUNCTUATION = /^\p{P}|\p{P}$/u;
const SEPARATORS = /[\p{White_Space}\p{P}]+/gu;

/**
 * Turn what a user typed into a canonical ordinary category identifier
 * (§6.2), for a client creating a record. Empty input is the root category,
 * which is chosen only by supplying the empty string itself.
 *
 * - The text is NFKC-normalized and case folded: `Funny` → `funny`.
 * - Apostrophes and quotation marks are removed, and so are invisible
 *   (default-ignorable) characters: `bob’s burgers` → `bobs-burgers`.
 * - Runs of whitespace and punctuation inside the text become one hyphen:
 *   `will.i.am` → `will-i-am`, `bits&bobs` → `bits-bobs`.
 * - Whitespace and dashes at either end are dropped.
 *
 * @throws If the input contains symbols or emoji, which categories cannot
 *   hold (§6.2); if it starts or ends with other punctuation, as in `C#` or
 *   `.NET`, where dropping it would change the meaning rather than mark a
 *   word boundary; or if nothing usable is left.
 */
export function normalizeCategoryInput(input: string): string {
  if (input === ROOT_CATEGORY) return ROOT_CATEGORY;
  let text = foldAndNormalize(input).replace(REMOVED, '');
  const disallowed = DISALLOWED.exec(text);
  if (disallowed !== null) {
    throw new Error(
      `normalizeCategoryInput: categories cannot contain symbols, emoji, or control characters, got ${JSON.stringify(disallowed[0])} in ${JSON.stringify(input)}`,
    );
  }
  text = text.replace(EDGE_SEPARATORS, '');
  if (EDGE_PUNCTUATION.test(text)) {
    throw new Error(
      `normalizeCategoryInput: punctuation at the start or end of ${JSON.stringify(input)} does not separate words; remove it or spell it out`,
    );
  }
  const canonical = foldAndNormalize(text.replace(SEPARATORS, '-'));
  if (canonical === '') {
    throw new Error(
      `normalizeCategoryInput: ${JSON.stringify(input)} contains no letters or numbers (the root category is chosen only by the empty string itself)`,
    );
  }
  if (!isCanonicalCategory(canonical)) {
    throw new Error(
      `normalizeCategoryInput: ${JSON.stringify(input)} has no canonical form, got ${JSON.stringify(canonical)}`,
    );
  }
  return canonical;
}
