import { describe, expect, it } from 'vitest';
import {
  HASH_CATEGORY_PATTERN,
  ROOT_CATEGORY,
  caseFold,
  isCanonicalCategory,
  isCategoryIdentifier,
  isHashCategory,
  normalizeCategoryInput,
} from '../../src/reviews/category.js';

const HASH = '#sha256:' + 'ab'.repeat(32);

describe('caseFold — full, locale-independent case folding', () => {
  it.each([
    ['ABC', 'abc'],
    ['ß', 'ss'],
    ['ẞ', 'ss'], // capital sharp s folds through ß
    ['ς', 'σ'], // final sigma
    ['ΣΑΣ', 'σασ'], // no final-sigma context in folding
    ['İ', 'i̇'], // capital I with dot above, without Turkic tailoring
    ['ı', 'ı'], // dotless i has no locale-independent folding
    ['ŉ', 'ʼn'],
    ['K', 'k'], // Kelvin sign
    ['Ω', 'ω'], // Ohm sign
    ['µ', 'μ'], // micro sign
    ['ſ', 's'], // long s
    ['ᾳ', 'αι'],
    ['ǅ', 'ǆ'],
    ['ﬀ', 'ff'],
    ['ꭰ', 'Ꭰ'], // Cherokee folds to its uppercase letters
    ['Ꭰ', 'Ꭰ'],
    ['42-x', '42-x'],
  ])('folds %j to %j', (input, expected) => {
    expect(caseFold(input)).toBe(expected);
  });
});

describe('isCanonicalCategory — reviews.md §6.2', () => {
  it.each([
    'funny',
    'science-fiction',
    'well-being',
    'strasse',
    'café',
    '42',
    'ılık',
    'Ꭰ',
    'i̇stanbul',
    'σασ',
  ])('accepts %j', (value) => {
    expect(isCanonicalCategory(value)).toBe(true);
  });

  it.each([
    ['', 'empty (the root is not an ordinary category)'],
    ['Funny', 'not case folded'],
    ['straße', 'not case folded'],
    ['ꭰ', 'Cherokee lowercase, which folds to uppercase'],
    ['café', 'not NFKC (decomposed)'],
    ['ﬁsh', 'not NFKC (ligature)'],
    ['science fiction', 'contains a space'],
    ['-funny', 'leading hyphen'],
    ['funny-', 'trailing hyphen'],
    ['well--being', 'consecutive hyphens'],
    ['c#', 'punctuation'],
    ['c++', 'symbols'],
    ['fun😀', 'emoji'],
    [HASH, 'a hash category'],
  ])('rejects %j (%s)', (value) => {
    expect(isCanonicalCategory(value)).toBe(false);
  });
});

describe('category identifiers', () => {
  it('recognizes the root, hash categories, and canonical ordinary categories', () => {
    expect(ROOT_CATEGORY).toBe('');
    expect(isCategoryIdentifier('')).toBe(true);
    expect(isCategoryIdentifier(HASH)).toBe(true);
    expect(isCategoryIdentifier('science-fiction')).toBe(true);
    expect(isCategoryIdentifier('Science Fiction')).toBe(false);
  });

  it('accepts only the exact reserved hash-category form (§2.2)', () => {
    expect(isHashCategory(HASH)).toBe(true);
    expect(HASH_CATEGORY_PATTERN.test(HASH)).toBe(true);
    expect(isHashCategory(HASH.toUpperCase())).toBe(false);
    expect(isHashCategory('#sha256:' + 'ab'.repeat(31))).toBe(false);
    expect(isHashCategory('#sha1:' + 'ab'.repeat(20))).toBe(false);
    expect(isHashCategory('sha256:' + 'ab'.repeat(32))).toBe(false);
  });
});

describe('normalizeCategoryInput — turning user input into a canonical identifier', () => {
  it.each([
    // The examples of reviews.md §6.2.
    ['Funny', 'funny'],
    ['Science Fiction', 'science-fiction'],
    ['well-being', 'well-being'],
    ['bob’s burgers', 'bobs-burgers'],
    ['will.i.am', 'will-i-am'],
    ['bits&bobs', 'bits-bobs'],
    // Further cases.
    ['  Science \t  Fiction  ', 'science-fiction'],
    ['-well--being-', 'well-being'],
    ['bits & bobs', 'bits-bobs'],
    ["rock 'n' roll", 'rock-n-roll'],
    ['"quoted" words', 'quoted-words'],
    ['Straße', 'strasse'],
    ['ΟΔΥΣΣΕΥΣ', 'οδυσσευσ'],
    ['ＦＵＬＬ　ＷＩＤＴＨ', 'full-width'],
    ['ﬁsh', 'fish'],
    ['café', 'café'],
    ['soft­hyphen', 'softhyphen'],
    ['Ⅻ', 'xii'],
    ['1st place', '1st-place'],
  ])('normalizes %j to %j', (input, expected) => {
    expect(normalizeCategoryInput(input)).toBe(expected);
    expect(isCanonicalCategory(expected)).toBe(true);
  });

  it('keeps the empty string as the root category', () => {
    expect(normalizeCategoryInput('')).toBe('');
  });

  it('rejects input that becomes empty rather than treating it as the root category', () => {
    for (const input of ['   ', '---', ' - ', '­']) {
      expect(() => normalizeCategoryInput(input)).toThrow(/no letters or numbers/);
    }
  });

  it('rejects symbols and emoji, which categories cannot contain', () => {
    for (const input of ['C++', 'fun 😀', '$money', 'a+b', 'tab\u0000']) {
      expect(() => normalizeCategoryInput(input)).toThrow(/symbols, emoji, or control/);
    }
  });

  it('rejects punctuation at the start or end, where it is not a word boundary', () => {
    for (const input of ['C#', '.NET', 'Yahoo!', '#hashtag', '!!!']) {
      expect(() => normalizeCategoryInput(input)).toThrow(/start or end/);
    }
  });
});
