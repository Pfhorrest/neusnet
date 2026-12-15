/**
 * Category identifiers (reviews.md §6): the root category, hash categories,
 * and ordinary categories in canonical form.
 *
 * The canonical form of an ordinary category is Unicode's NFKC_Casefold
 * (§6.2), which depends on Unicode data (§6.3). This module takes that data
 * from the JavaScript runtime: its NFKC normalization, case mappings, and
 * character properties all come from one Unicode version (17.0 on Node.js
 * 26). An identifier using characters newer than the runtime's Unicode
 * version is rejected rather than guessed at, which is what §6.3 prescribes.
 */

/** The root category: the empty string (§6.1). */
export const ROOT_CATEGORY = '';

/** The reserved form of a hash category, the dimension of a post (§2.2, §6.2). */
export const HASH_CATEGORY_PATTERN = /^#sha256:[0-9a-f]{64}$/;

const EACH_CODE_POINT = /./gsu;
const CHANGES_WHEN_CASEFOLDED = /\p{Changes_When_Casefolded}/u;
const DEFAULT_IGNORABLE = /\p{Default_Ignorable_Code_Point}/gu;

function foldCodePoint(character: string): string {
  const changes = CHANGES_WHEN_CASEFOLDED.test(character);
  const decomposed = character.normalize('NFD');
  if (!changes && decomposed === character) return character;
  const viaUppercase = character.toUpperCase().replace(EACH_CODE_POINT, (c) => c.toLowerCase());
  if (!changes) {
    // Folding leaves the decomposition alone. A small letter with no
    // precomposed capital, such as ΐ (U+0390), folds to that decomposition.
    return viaUppercase.normalize('NFD') === decomposed ? viaUppercase : character;
  }
  // Cherokee small letters fold to their capitals, which were encoded first.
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
 * Unicode's full, locale-independent case folding, `toCasefold`: each
 * character becomes its C or F mapping in CaseFolding.txt, so `ẞ` becomes
 * `ss` and `ΐ` (U+0390) its decomposition.
 *
 * JavaScript has no case-folding function, so this derives one from the
 * runtime's case mappings and its Changes_When_Casefolded property. A
 * character that changes when folded becomes the lowercase of its uppercase
 * (for Cherokee, its uppercase), repeatedly until stable (ẞ → ß → ss). Any
 * other character stays as it is or, if it is a small letter without a
 * precomposed capital, becomes its decomposition. The tests compare the
 * result for every code point with the runtime's own Unicode data.
 */
export function caseFold(text: string): string {
  return untilStable(text, (s) => s.replace(EACH_CODE_POINT, foldCodePoint));
}

/** The NFKC_Casefold mapping of one character: NFKC, case folding, and removal of default ignorables, until stable. */
function nfkcCasefoldCodePoint(character: string): string {
  return untilStable(character, (s) =>
    caseFold(s.normalize('NFKC')).replace(DEFAULT_IGNORABLE, ''),
  );
}

/**
 * Unicode's NFKC_Casefold of `text`, in the form that identifier caseless
 * matching uses: toNFKC_Casefold(NFD(text)) (the Unicode Standard, §3.13,
 * "Default Case Algorithms"). It applies NFKC normalization and full case
 * folding and removes default-ignorable code points, such as the soft hyphen,
 * the zero-width joiner, and variation selectors. Its result is the canonical
 * form of an ordinary category (reviews.md §6.2).
 *
 * Each character of the decomposed text is replaced by its NFKC_Casefold
 * mapping (NFKC, then case folding, then removal of default ignorables,
 * repeated until stable), and the whole result is normalized to NFC.
 * Canonically equivalent texts therefore always give the same result.
 */
export function nfkcCasefold(text: string): string {
  return text.normalize('NFD').replace(EACH_CODE_POINT, nfkcCasefoldCodePoint).normalize('NFC');
}

const ORDINARY_SHAPE = /^[\p{L}\p{N}\p{M}]+(?:-[\p{L}\p{N}\p{M}]+)*$/u;

/**
 * Whether `value` is an ordinary category identifier in canonical form
 * (§6.2): unchanged by {@link nfkcCasefold}, and made of letters, numbers,
 * and combining marks in hyphen-separated words. The root category and hash
 * categories are not ordinary categories.
 *
 * Receivers validate with this and reject what fails. They must not
 * normalize a received identifier instead (§6.3, §6.4).
 */
export function isCanonicalCategory(value: string): boolean {
  return ORDINARY_SHAPE.test(value) && nfkcCasefold(value) === value;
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

/** Why {@link normalizeCategoryInput} refused an input. */
export type CategoryInputProblem =
  'symbol' | 'edge-punctuation' | 'no-letters' | 'no-canonical-form';

/**
 * Thrown by {@link normalizeCategoryInput}. The message is written for the
 * person who typed the input; `problem` and `character` let a client explain
 * the same thing in its own words.
 */
export class CategoryInputError extends Error {
  /** What is wrong with the input. */
  readonly problem: CategoryInputProblem;
  /** The input, as given. */
  readonly input: string;
  /** The offending character, for `symbol` and `edge-punctuation`. */
  readonly character: string | undefined;

  constructor(
    problem: CategoryInputProblem,
    input: string,
    character: string | undefined,
    message: string,
  ) {
    super(message);
    this.name = 'CategoryInputError';
    this.problem = problem;
    this.input = input;
    this.character = character;
  }
}

const QUOTATION_MARKS = /\p{Quotation_Mark}/gu;
const DISALLOWED = /[^\p{L}\p{N}\p{M}\p{P}\p{White_Space}]/u;
const EDGE_SEPARATORS = /^[\p{White_Space}\p{Pd}]+|[\p{White_Space}\p{Pd}]+$/gu;
const EDGE_PUNCTUATION = /^\p{P}|\p{P}$/u;
const SEPARATORS = /[\p{White_Space}\p{P}]+/gu;
const SPELL_IT_OUT =
  'Remove it, or spell it out in words: "c-sharp" for "C#", "c-plus-plus" for "C++", or "dot-net" for ".NET".';

/** A character as an error message shows it: `"#" (U+0023)`. */
function shown(character: string): string {
  // Safe: callers pass one code point matched by a regular expression.
  const codePoint = character.codePointAt(0)!;
  return `${JSON.stringify(character)} (U+${codePoint.toString(16).toUpperCase().padStart(4, '0')})`;
}

/**
 * Turn what a user typed into a canonical ordinary category identifier
 * (§6.2), for a client creating a record. Empty input is the root category,
 * which is chosen only by supplying the empty string itself.
 *
 * - The text gets its canonical form, {@link nfkcCasefold}: `Funny` →
 *   `funny`, `Straße` → `strasse`. This also removes invisible
 *   (default-ignorable) characters such as the soft hyphen.
 * - Apostrophes and quotation marks are removed: `bob’s burgers` →
 *   `bobs-burgers`.
 * - Runs of whitespace and punctuation inside the text become one hyphen:
 *   `will.i.am` → `will-i-am`, `bits&bobs` → `bits-bobs`.
 * - Whitespace and dashes at either end are dropped.
 *
 * @throws {CategoryInputError} If the input contains symbols, emoji, or
 *   control characters, which categories cannot hold (§6.2), as in `C++`;
 *   if it starts or ends with other punctuation, as in `C#` or `.NET`, where
 *   dropping the punctuation would change the name rather than mark a word
 *   boundary; or if nothing usable is left. The message suggests a
 *   spelled-out name such as `c-sharp` or `c-plus-plus`.
 */
export function normalizeCategoryInput(input: string): string {
  if (input === ROOT_CATEGORY) return ROOT_CATEGORY;
  let text = nfkcCasefold(input).replace(QUOTATION_MARKS, '');
  const disallowed = DISALLOWED.exec(text);
  if (disallowed !== null) {
    throw new CategoryInputError(
      'symbol',
      input,
      disallowed[0],
      `${JSON.stringify(input)} contains ${shown(disallowed[0])}, and category names cannot contain symbols, emoji, or control characters. ${SPELL_IT_OUT}`,
    );
  }
  text = text.replace(EDGE_SEPARATORS, '');
  const edge = EDGE_PUNCTUATION.exec(text);
  if (edge !== null) {
    throw new CategoryInputError(
      'edge-punctuation',
      input,
      edge[0],
      `${JSON.stringify(input)} ${edge.index === 0 ? 'starts' : 'ends'} with ${shown(edge[0])}. Punctuation at the start or end of a category name is part of the name, not a break between words, so it is neither dropped nor turned into a hyphen. ${SPELL_IT_OUT}`,
    );
  }
  const canonical = nfkcCasefold(text.replace(SEPARATORS, '-'));
  if (canonical === '') {
    throw new CategoryInputError(
      'no-letters',
      input,
      undefined,
      `${JSON.stringify(input)} contains no letters or numbers. The root category is chosen only by the empty string itself.`,
    );
  }
  if (!isCanonicalCategory(canonical)) {
    throw new CategoryInputError(
      'no-canonical-form',
      input,
      undefined,
      `${JSON.stringify(input)} has no canonical category form (it became ${JSON.stringify(canonical)}).`,
    );
  }
  return canonical;
}
