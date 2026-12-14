import { describe, expect, it } from 'vitest';
import {
  inferCategoryAffinity,
  inferThroughCategory,
  inferThroughUser,
  inferUserAffinity,
  inferences,
} from '../../src/graph/inference.js';
import { ROOT_REVIEWER } from '../../src/graph/triangle.js';
import { ALICE, BOB, CAROL, R, category, content, userOf } from './helpers.js';

const alice = userOf(ALICE);
const bob = userOf(BOB);
const carol = userOf(CAROL);
const post = content('post');
const review1 = content('review-1');
const review2 = content('review-2');
const philosophy = category('philosophy');

describe('Rule 1 — user affinity through a shared target and dimension (reviews.md §3.2)', () => {
  it('infers the affinity both ways between two users who rate one target in one dimension', () => {
    expect(inferUserAffinity(R(alice, post, 'philosophy'), R(bob, post, 'philosophy'))).toEqual([
      R(alice, bob, 'philosophy'),
      R(bob, alice, 'philosophy'),
    ]);
  });

  it('keeps the affinity in the dimension the ratings share', () => {
    const [ab] = inferUserAffinity(R(alice, post, 'cats'), R(bob, post, 'cats'));
    expect(ab?.dimension).toBe('cats');
  });

  it('needs the same target, the same dimension, and two different users', () => {
    expect(inferUserAffinity(R(alice, post, 'cats'), R(bob, review1, 'cats'))).toEqual([]);
    expect(inferUserAffinity(R(alice, post, 'cats'), R(bob, post, 'dogs'))).toEqual([]);
    expect(inferUserAffinity(R(alice, post, 'cats'), R(alice, post, 'cats'))).toEqual([]);
  });

  it('treats a content target and a category target of the same name as different targets', () => {
    expect(
      inferUserAffinity(R(alice, content('x'), ''), R(bob, { kind: 'category', id: 'x' }, '')),
    ).toEqual([]);
  });

  it('counts the virtual root reviewer as a user (§3.5)', () => {
    expect(inferUserAffinity(R(alice, bob, 'cats'), R(ROOT_REVIEWER, bob, 'cats'))).toEqual([
      R(alice, ROOT_REVIEWER, 'cats'),
      R(ROOT_REVIEWER, alice, 'cats'),
    ]);
  });
});

describe('Rule 2 — category affinity through a shared user and target (§3.2)', () => {
  it('infers the affinity both ways between two categories one user rates one target in', () => {
    expect(
      inferCategoryAffinity(R(alice, post, 'philosophy'), R(alice, post, 'important')),
    ).toEqual([R(alice, philosophy, 'important'), R(alice, category('important'), 'philosophy')]);
  });

  it('keeps the user as the reviewer of the affinity', () => {
    for (const triangle of inferCategoryAffinity(R(bob, post, 'a'), R(bob, post, 'b'))) {
      expect(triangle.reviewer).toEqual(bob);
    }
  });

  it('needs the same user, the same target, and two different categories', () => {
    expect(inferCategoryAffinity(R(alice, post, 'a'), R(bob, post, 'b'))).toEqual([]);
    expect(inferCategoryAffinity(R(alice, post, 'a'), R(alice, review1, 'b'))).toEqual([]);
    expect(inferCategoryAffinity(R(alice, post, 'a'), R(alice, post, 'a'))).toEqual([]);
  });

  it('includes the root category', () => {
    expect(inferCategoryAffinity(R(alice, post, 'cats'), R(alice, post, ''))).toEqual([
      R(alice, category('cats'), ''),
      R(alice, category(''), 'cats'),
    ]);
  });
});

describe('Rule 3 — transitivity through a user (§3.2)', () => {
  it("carries the second user's rating to the first", () => {
    expect(inferThroughUser(R(alice, bob, 'philosophy'), R(bob, post, 'philosophy'))).toEqual([
      R(alice, post, 'philosophy'),
    ]);
  });

  it('is directed: the reverse does not follow', () => {
    expect(inferThroughUser(R(bob, post, 'philosophy'), R(alice, bob, 'philosophy'))).toEqual([]);
  });

  it('needs the relationship and the rating in the same dimension', () => {
    expect(inferThroughUser(R(alice, bob, 'philosophy'), R(bob, post, 'important'))).toEqual([]);
  });

  it('needs the user rated in the first triangle to be the reviewer of the second', () => {
    expect(inferThroughUser(R(alice, carol, 'd'), R(bob, post, 'd'))).toEqual([]);
    expect(inferThroughUser(R(alice, post, 'd'), R(bob, post, 'd'))).toEqual([]);
  });

  it('connects the local user to other users through the root reviewer (§3.5)', () => {
    expect(
      inferThroughUser(R(alice, ROOT_REVIEWER, 'cats'), R(ROOT_REVIEWER, bob, 'cats')),
    ).toEqual([R(alice, bob, 'cats')]);
  });
});

describe('Rule 4 — transitivity through a category (§3.2)', () => {
  it('carries a rating in one category into another the user rates it in', () => {
    expect(
      inferThroughCategory(R(alice, post, 'philosophy'), R(alice, philosophy, 'important')),
    ).toEqual([R(alice, post, 'important')]);
  });

  it('is directed: a relationship from c1 to c2 does not carry ratings from c2 to c1', () => {
    expect(
      inferThroughCategory(R(alice, post, 'important'), R(alice, philosophy, 'important')),
    ).toEqual([]);
    expect(
      inferThroughCategory(R(alice, philosophy, 'important'), R(alice, post, 'philosophy')),
    ).toEqual([]);
  });

  it("needs the same user's relationship", () => {
    expect(
      inferThroughCategory(R(alice, post, 'philosophy'), R(bob, philosophy, 'important')),
    ).toEqual([]);
  });

  it('carries ratings into the root category, for global visibility (§5.8)', () => {
    expect(inferThroughCategory(R(alice, post, 'philosophy'), R(alice, philosophy, ''))).toEqual([
      R(alice, post, ''),
    ]);
  });

  it('needs the second triangle to rate the category, not content or a user of that name', () => {
    expect(
      inferThroughCategory(R(alice, post, 'philosophy'), R(alice, content('philosophy'), '')),
    ).toEqual([]);
  });
});

describe('inferences — every rule, either way round (§3.2, §4.3)', () => {
  it('lists each symmetric inference once per result, its own input first', () => {
    const a = R(alice, post, 'cats');
    const b = R(bob, post, 'cats');
    expect(inferences(a, b)).toEqual([
      { rule: 'user-affinity', inputs: [a, b], result: R(alice, bob, 'cats') },
      { rule: 'user-affinity', inputs: [b, a], result: R(bob, alice, 'cats') },
    ]);
    expect(inferences(b, a)).toEqual([
      { rule: 'user-affinity', inputs: [b, a], result: R(bob, alice, 'cats') },
      { rule: 'user-affinity', inputs: [a, b], result: R(alice, bob, 'cats') },
    ]);
  });

  it('tries the directed rules with the operands in both orders', () => {
    const relationship = R(alice, bob, 'd');
    const rating = R(bob, post, 'd');
    const expected = [
      { rule: 'user-transitivity', inputs: [relationship, rating], result: R(alice, post, 'd') },
    ];
    expect(inferences(relationship, rating)).toEqual(expected);
    expect(inferences(rating, relationship)).toEqual(expected);
  });

  it('finds no inference where the rules do not apply', () => {
    // No target-to-target inference (§3.2, "No Other Pairwise Inferences").
    expect(inferences(R(alice, review1, 'important'), R(alice, review2, 'important'))).toEqual([]);
    // Shared entities in exchanged roles.
    expect(inferences(R(alice, bob, 'philosophy'), R(bob, philosophy, 'important'))).toEqual([]);
  });

  it('applies several rules to one pair when the roles allow it', () => {
    // Alice rates Bob, and Bob rates Bob: Rules 1 and 3 both apply.
    const ab = R(alice, bob, 'd');
    const bb = R(bob, bob, 'd');
    expect(inferences(ab, bb)).toEqual([
      { rule: 'user-affinity', inputs: [ab, bb], result: R(alice, bob, 'd') },
      { rule: 'user-affinity', inputs: [bb, ab], result: R(bob, alice, 'd') },
      { rule: 'user-transitivity', inputs: [ab, bb], result: R(alice, bob, 'd') },
    ]);
  });

  it('tries a triangle with itself in one order only', () => {
    const self = R(alice, alice, 'd');
    expect(inferences(self, self)).toEqual([
      { rule: 'user-transitivity', inputs: [self, self], result: self },
    ]);
  });
});
