import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  CategoryInputError,
  HASH_CATEGORY_PATTERN,
  ROOT_CATEGORY,
  caseFold,
  isCanonicalCategory,
  isCategoryIdentifier,
  isHashCategory,
  nfkcCasefold,
  normalizeCategoryInput,
} from '../../src/reviews/category.js';

const HASH = '#sha256:' + 'ab'.repeat(32);


/** Each test that visits every code point gets this long (milliseconds). */
const EVERY_CODE_POINT = 60_000;

/** Every Unicode scalar value, as a one-character string. */
function* everyCodePoint(): Generator<string> {
  for (let codePoint = 0; codePoint <= 0x10ffff; codePoint++) {
    if (codePoint < 0xd800 || codePoint > 0xdfff) yield String.fromCodePoint(codePoint);
  }
}

/** A text's code points as `U+0041 U+030A`, for readable failures. */
function codePointsOf(text: string): string {
  return Array.from(text)
    .map((character) => {
      // Safe: Array.from splits a string into code points.
      const codePoint = character.codePointAt(0)!;
      return 'U+' + codePoint.toString(16).toUpperCase().padStart(4, '0');
    })
    .join(' ');
}

const UNICODE_DATA = new URL('../fixtures/unicode/', import.meta.url);

/** The data fields of a Unicode Character Database file, comments removed. */
function ucdFields(file: string): string[][] {
  return readFileSync(new URL(file, UNICODE_DATA), 'utf8')
    .split('\n')
    .map((line) => line.replace(/#.*/, '').trim())
    .filter((data) => data !== '')
    .map((data) => data.split(';').map((field) => field.trim()));
}

/** A mapping field of the Unicode Character Database (`0073 0073`) as text. */
function fromHex(field: string): string {
  if (field === '') return '';
  return String.fromCodePoint(...field.split(/\s+/).map((hex) => parseInt(hex, 16)));
}

/** Full case folding as CaseFolding.txt defines it: its C and F entries. */
function officialCaseFolding(): Map<number, string> {
  const folding = new Map<number, string>();
  for (const [code = '', status = '', mapping = ''] of ucdFields('CaseFolding-17.0.0.txt')) {
    if (status === 'C' || status === 'F') folding.set(parseInt(code, 16), fromHex(mapping));
  }
  return folding;
}

/** The NFKC_Casefold (NFKC_CF) mappings of DerivedNormalizationProps.txt. */
function officialNfkcCasefold(): Map<number, string> {
  const mappings = new Map<number, string>();
  for (const [range = '', property = '', mapping = ''] of ucdFields('NFKC_Casefold-17.0.0.txt')) {
    if (property !== 'NFKC_CF') continue;
    const [first = '', last = first] = range.split('..');
    for (let codePoint = parseInt(first, 16); codePoint <= parseInt(last, 16); codePoint++) {
      mappings.set(codePoint, fromHex(mapping));
    }
  }
  return mappings;
}

/** A small seeded generator (mulberry32), so that a failure can be reproduced. */
function generator(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe('caseFold — full, locale-independent case folding', () => {
  it.each([
    ['ABC', 'abc'],
    ['ß', 'ss'],
    ['ẞ', 'ss'], // capital sharp s folds through ß
    ['ς', 'σ'], // final sigma
    ['ΣΑΣ', 'σασ'], // no final-sigma context in folding
    ['İ', 'i\u0307'], // capital I with dot above, without Turkic tailoring
    ['ı', 'ı'], // dotless i has no locale-independent folding
    ['ŉ', 'ʼn'],
    ['K', 'k'], // Kelvin sign
    ['K', 'k'],
    ['Ω', 'ω'], // Ohm sign
    ['Ω', 'ω'],

    ['µ', 'μ'], // micro sign
    ['ſ', 's'], // long s
    ['ᾳ', 'αι'],
    ['ǅ', 'ǆ'],
    ['ﬀ', 'ff'],
    ['ꭰ', 'Ꭰ'], // Cherokee folds to its uppercase letters
    ['Ꭰ', 'Ꭰ'],
    ['ΐ', 'ι\u0308\u0301'], // ΐ has no precomposed capital, so it folds to its decomposition
    ['ǰ', 'j\u030C'], // ǰ likewise
    ['ι', 'ι'], // prosgegrammeni, a canonical equivalent of ι

    ['42-x', '42-x'],
  ])('folds %j to %j', (input, expected) => {
    expect(caseFold(input)).toBe(expected);
  });
});


describe('nfkcCasefold — Unicode NFKC_Casefold, the canonical form (§6.2)', () => {
  it.each([
    ['Funny', 'funny'],
    ['Straße', 'strasse'], // full case folding
    ['ＦＵＬＬ', 'full'], // compatibility (NFKC)
    ['ﬁsh', 'fish'],
    ['Ⅻ', 'xii'],
    ['㎏', 'kg'],
    ['ﾊﾟ', 'パ'], // halfwidth katakana and sound mark combine
    ['e\u0301', 'é'], // the result is in NFC
    ['soft\u00ADhyphen', 'softhyphen'], // default-ignorable characters are removed:
    ['zero\u200Dwidth', 'zerowidth'], // the zero-width joiner,
    ['x\uFE0F', 'x'], // a variation selector,
    ['a\u3164b', 'ab'], // and the Hangul filler, which is a letter
    ['ꭰ', 'Ꭰ'],
    ['', ''],
  ])('maps %j to %j', (input, expected) => {
    expect(nfkcCasefold(input)).toBe(expected);
  });

  it('decomposes first, so that canonically equivalent texts get the same result', () => {
    // U+0345 folds to ι, which no longer reorders with the acute accent:
    // identifier caseless matching therefore applies NFD before NFKC_Casefold.
    expect(nfkcCasefold('α\u0345\u0301')).toBe('άι');
    expect(nfkcCasefold('α\u0301\u0345')).toBe('άι');
    expect(nfkcCasefold('ᾴ')).toBe('άι');
  });

  it('is idempotent and respects canonical equivalence on random texts', () => {
    const pool = Array.from(
      'aAßẞİıΣσςᾳᾼKÅﬁⅫ㎏가ǅꭰᎠ①½ｶﾞéeǰΑΙ=- ' +
        '\u0345\u0301\u0308\u0313\u0300\u0327\u0338\u00AD\u200D\uFE0F\u3164\u1100\u1161\u11A8\u0390\u1FB4',
    );
    const random = generator(2026);
    for (let round = 0; round < 20_000; round++) {
      let text = '';
      const length = 1 + Math.floor(random() * 8);
      for (let i = 0; i < length; i++) {
        // Safe: the index is below the pool's length.
        text += pool[Math.floor(random() * pool.length)]!;
      }
      const result = nfkcCasefold(text);
      expect(nfkcCasefold(result), codePointsOf(text)).toBe(result);
      expect(nfkcCasefold(text.normalize('NFD')), codePointsOf(text)).toBe(result);
      expect(nfkcCasefold(text.normalize('NFC')), codePointsOf(text)).toBe(result);
    }
  });
});

describe('caseFold and nfkcCasefold agree with the runtime’s Unicode data at every code point', () => {
  it(
    'fold exactly the characters that Changes_When_Casefolded marks',
    () => {
      const property = /\p{Changes_When_Casefolded}/u;
      const mismatches: string[] = [];
      for (const character of everyCodePoint()) {
        // The property is defined on the canonical decomposition (Unicode §3.13).
        const decomposed = character.normalize('NFD');
        if ((caseFold(decomposed) !== decomposed) !== property.test(character)) {
          mismatches.push(codePointsOf(character));
        }
      }
      expect(mismatches).toEqual([]);
    },
    EVERY_CODE_POINT,
  );

  it(
    'fold a character that becomes one character to its case-insensitive equal, which stays put',
    () => {
      // Case-insensitive regular expressions use simple case folding
      // (ECMA-262 Canonicalize), taken from the same Unicode data.
      const mismatches: string[] = [];
      for (const character of everyCodePoint()) {
        const folded = caseFold(character);
        if (folded === character || Array.from(folded).length !== 1) continue;
        // Safe: `folded` is one code point.
        const pattern = new RegExp(`^\\u{${folded.codePointAt(0)!.toString(16)}}$`, 'iu');
        if (!pattern.test(character) || caseFold(folded) !== folded) {
          mismatches.push(codePointsOf(character));
        }
      }
      expect(mismatches).toEqual([]);
    },
    EVERY_CODE_POINT,
  );

  it(
    'change exactly the characters that Changes_When_NFKC_Casefolded marks, idempotently',
    () => {
      const property = /\p{Changes_When_NFKC_Casefolded}/u;
      const mismatches: string[] = [];
      for (const character of everyCodePoint()) {
        const result = nfkcCasefold(character);
        if (
          (result !== character) !== property.test(character) ||
          nfkcCasefold(result) !== result
        ) {
          mismatches.push(codePointsOf(character));
        }
      }
      expect(mismatches).toEqual([]);
    },
    EVERY_CODE_POINT,
  );
});

// The runtime's Unicode version must match the data files: newer versions
// assign more characters. Node.js 26 uses Unicode 17.0.
describe.runIf(process.versions.unicode === '17.0')(
  'caseFold and nfkcCasefold agree with the Unicode 17.0 data files at every code point',
  () => {
    it(
      'caseFold matches the C and F entries of CaseFolding.txt',
      () => {
        const official = officialCaseFolding();
        expect(official.size).toBe(1585);
        const mismatches: string[] = [];
        for (const character of everyCodePoint()) {
          // Safe: `character` is one code point.
          const expected = official.get(character.codePointAt(0)!) ?? character;
          if (caseFold(character) !== expected) mismatches.push(codePointsOf(character));
        }
        expect(mismatches).toEqual([]);
      },
      EVERY_CODE_POINT,
    );

    it(
      'nfkcCasefold matches the NFKC_Casefold property of DerivedNormalizationProps.txt',
      () => {
        const official = officialNfkcCasefold();
        expect(official.size).toBe(10583); // the section's "Total code points"
        const mismatches: string[] = [];
        for (const character of everyCodePoint()) {
          // Safe: `character` is one code point.
          const mapping = official.get(character.codePointAt(0)!) ?? character;
          // toNFKC_Casefold normalizes the mapped text to NFC.
          if (nfkcCasefold(character) !== mapping.normalize('NFC')) {
            mismatches.push(codePointsOf(character));
          }
        }
        expect(mismatches).toEqual([]);
      },
      EVERY_CODE_POINT,
    );
  },
);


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
    'αι',
    'ΐ', // ΐ, composed: the canonical form is in NFC
    'c-sharp',
    'c-plus-plus',
    'dot-net',

  ])('accepts %j', (value) => {
    expect(isCanonicalCategory(value)).toBe(true);
  });

  it.each([
    ['', 'empty (the root is not an ordinary category)'],
    ['Funny', 'not case folded'],
    ['straße', 'not case folded'],
    ['ꭰ', 'Cherokee lowercase, which folds to uppercase'],
    ['ᾳ', 'not case folded (it folds to αι)'],
    ['cafe\u0301', 'not NFC (decomposed)'],
    ['ﬁsh', 'not NFKC (ligature)'],
    ['a\u1160b', 'contains a Hangul filler, an invisible letter that NFKC_Casefold removes'],
    ['x\uFE0F', 'contains a variation selector, which NFKC_Casefold removes'],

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


/** The error `normalizeCategoryInput` throws for `input`. */
function refusal(input: string): CategoryInputError {
  try {
    normalizeCategoryInput(input);
  } catch (error) {
    if (error instanceof CategoryInputError) return error;
    throw error;
  }
  throw new Error(`expected ${JSON.stringify(input)} to be refused`);
}

describe('normalizeCategoryInput — turning user input into a canonical identifier', () => {
  it.each([
    // The examples of reviews.md §6.2.
    ['Funny', 'funny'],
    ['Science Fiction', 'science-fiction'],
    ['well-being', 'well-being'],
    ['bob’s burgers', 'bobs-burgers'],
    ['will.i.am', 'will-i-am'],
    ['bits&bobs', 'bits-bobs'],
    ['Straße', 'strasse'],
    ['ﬁsh', 'fish'],

    // Further cases.
    ['  Science \t  Fiction  ', 'science-fiction'],
    ['-well--being-', 'well-being'],
    ['bits & bobs', 'bits-bobs'],
    ["rock 'n' roll", 'rock-n-roll'],
    ['"quoted" words', 'quoted-words'],
    ['ΟΔΥΣΣΕΥΣ', 'οδυσσευσ'],
    ['ＦＵＬＬ\u3000ＷＩＤＴＨ', 'full-width'],
    ['cafe\u0301', 'caf\u00E9'],
    ['soft\u00ADhyphen', 'softhyphen'],
    ['zero\u200Dwidth', 'zerowidth'],
    ['Ａ\u3164Ｂ', 'ab'],
    ['Ⅻ', 'xii'],
    ['1st place', '1st-place'],
    // The spelled-out names that the errors below suggest.
    ['C Sharp', 'c-sharp'],
    ['C plus plus', 'c-plus-plus'],
    ['dot NET', 'dot-net'],

  ])('normalizes %j to %j', (input, expected) => {
    expect(normalizeCategoryInput(input)).toBe(expected);
    expect(isCanonicalCategory(expected)).toBe(true);
  });

  it('keeps the empty string as the root category', () => {
    expect(normalizeCategoryInput('')).toBe('');
  });

  it('rejects input that becomes empty rather than treating it as the root category', () => {
    for (const input of ['   ', '---', ' - ', '\u00AD', '“”']) {
      const error = refusal(input);
      expect(error.problem).toBe('no-letters');
      expect(error.character).toBeUndefined();
      expect(error.message).toMatch(/no letters or numbers/);
    }
  });

  it('rejects symbols, emoji, and control characters, suggesting names spelled out in words', () => {
    for (const input of ['C++', 'fun 😀', '$money', 'a+b', 'tab\u0000']) {
      const error = refusal(input);
      expect(error).toBeInstanceOf(Error);
      expect(error.name).toBe('CategoryInputError');
      expect(error.problem).toBe('symbol');
      expect(error.input).toBe(input);
      expect(error.message).toMatch(/cannot contain symbols, emoji, or control characters/);
      expect(error.message).toContain('"c-plus-plus" for "C++"');
    }
    const error = refusal('C++');
    expect(error.character).toBe('+');
    expect(error.message).toMatch(/^"C\\+\\+" contains "\\+" \(U\+002B\)/);
    expect(refusal('tab\u0000').message).toContain('(U+0000)');
  });

  it('rejects punctuation at the start or end, where it is not a word boundary', () => {
    for (const input of ['C#', '.NET', 'Yahoo!', '#hashtag', '!!!', 'Ｃ＃']) {
      const error = refusal(input);
      expect(error.problem).toBe('edge-punctuation');
      expect(error.message).toMatch(/at the start or end of a category name is part of the name/);
      expect(error.message).toContain('"c-sharp" for "C#"');
    }
    expect(refusal('C#')).toMatchObject({ character: '#', input: 'C#' });
    expect(refusal('C#').message).toMatch(/^"C#" ends with "#" \(U\+0023\)\./);
    expect(refusal('.NET').message).toMatch(/^"\\.NET" starts with "\\." \(U\+002E\)\./);
    expect(refusal('.NET').message).toContain('"dot-net" for ".NET"');
  });
});
