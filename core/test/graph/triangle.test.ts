import { describe, expect, it } from 'vitest';
import {
  ROOT_REVIEWER,
  entityKey,
  graphUser,
  knownParticipants,
  reviewPremises,
  rootReviewerPremises,
  sameEntity,
  triangleKey,
} from '../../src/graph/triangle.js';
import { resolveIdentities } from '../../src/identity/identity-resolution.js';
import { createStandardRotation } from '../../src/identity/rotation.js';
import { selectCurrentReviews } from '../../src/reviews/current-review.js';
import { reviewId } from '../../src/reviews/review-record.js';
import {
  ALICE,
  BOB,
  CAROL,
  DAVE,
  R,
  category,
  content,
  current,
  idOf,
  review,
  userOf,
} from './helpers.js';

describe('graph entities and triangle keys (reviews.md §3.1, §3.5)', () => {
  it('keeps the root reviewer apart from every user, and each kind of entity apart', () => {
    expect(sameEntity(ROOT_REVIEWER, userOf(ALICE))).toBe(false);
    expect(sameEntity(userOf(ALICE), graphUser(idOf(ALICE)))).toBe(true);
    expect(entityKey({ kind: 'content', id: 'x' })).not.toBe(
      entityKey({ kind: 'category', id: 'x' }),
    );
    expect(entityKey(ROOT_REVIEWER)).toBe('root-reviewer');
    expect(Object.isFrozen(ROOT_REVIEWER)).toBe(true);
  });

  it('keys a triangle by its three roles', () => {
    const triangle = R(userOf(ALICE), userOf(BOB), 'cats');
    expect(triangleKey(triangle)).toBe(triangleKey(R(userOf(ALICE), userOf(BOB), 'cats')));
    expect(triangleKey(triangle)).not.toBe(triangleKey(R(userOf(BOB), userOf(ALICE), 'cats')));
    expect(triangleKey(triangle)).not.toBe(triangleKey(R(userOf(ALICE), userOf(BOB), '')));
  });
});

describe('reviewPremises — rating triangles of current reviews (§3.1, §4.6)', () => {
  it('makes one premise of each numerical review, whatever its target', () => {
    const records = [
      review(ALICE, content('post'), 'cats', 0.5),
      review(ALICE, userOf(BOB), '', -1),
      review(ALICE, category('cats'), 'important', 1),
    ];
    const premises = reviewPremises(current(records));
    expect(premises.map(({ triangle, strength }) => [triangle, strength])).toEqual([
      [R(userOf(ALICE), content('post'), 'cats'), 0.5],
      [R(userOf(ALICE), userOf(BOB), ''), -1],
      [R(userOf(ALICE), category('cats'), 'important'), 1],
    ]);
    expect(premises.map(({ kind }) => kind)).toEqual(['review', 'review', 'review']);
    expect(premises.map(({ review: { id } }) => id)).toEqual(records.map((r) => reviewId(r)));
  });

  it('keeps a zero value, which is explicit neutrality', () => {
    const [premise] = reviewPremises(current([review(BOB, content('z'), 'important', 0)]));
    expect(premise?.strength).toBe(0);
  });

  it('makes no triangle of a null value, with or without a body', () => {
    const records = [
      review(BOB, content('z'), 'important', null, 'No opinion yet.'),
      review(BOB, content('y'), 'important', 0.5),
      review(BOB, content('y'), 'important', null),
    ];
    expect(reviewPremises(current(records))).toEqual([]);
  });

  it('names reviewers and user targets by their canonical identities', () => {
    // Dave is Bob's successor credential, so Dave's reviews are Bob's.
    const identities = resolveIdentities({
      rotations: [
        createStandardRotation({ timestamp: 1_600_000_000 }, BOB.secretKey, DAVE.secretKey),
      ],
    });
    const records = [review(DAVE, content('post'), '', 1), review(ALICE, userOf(DAVE), '', 0.5)];
    const selection = selectCurrentReviews({ records, identities });
    expect(reviewPremises(selection.current.values()).map(({ triangle }) => triangle)).toEqual([
      R(userOf(BOB), content('post'), ''),
      R(userOf(ALICE), userOf(BOB), ''),
    ]);
  });
});

describe('knownParticipants — users and dimensions the reviews make known (§3.5)', () => {
  it('collects reviewers, user targets, dimensions, and category targets', () => {
    const known = knownParticipants(
      current([
        review(ALICE, userOf(BOB), 'cats', 1),
        review(CAROL, category('dogs'), 'important', null, 'Undecided.'),
      ]),
    );
    expect([...known.users].sort()).toEqual([idOf(ALICE), idOf(BOB), idOf(CAROL)].sort());
    expect([...known.dimensions].sort()).toEqual(['', 'cats', 'dogs', 'important']);
  });

  it('always knows the root category', () => {
    expect(knownParticipants([])).toEqual({ users: new Set(), dimensions: new Set(['']) });
  });
});

describe('rootReviewerPremises — the synthetic baseline triangles (§3.5)', () => {
  const alice = userOf(ALICE);
  const bob = userOf(BOB);

  it('rates every known user in every known dimension, and connects the local user to Ω', () => {
    const premises = rootReviewerPremises({
      localUser: idOf(ALICE),
      users: [idOf(BOB)],
      dimensions: ['cats'],
    });
    expect(premises.map(({ triangle }) => triangle)).toEqual([
      R(ROOT_REVIEWER, alice, ''),
      R(ROOT_REVIEWER, bob, ''),
      R(alice, ROOT_REVIEWER, ''),
      R(ROOT_REVIEWER, alice, 'cats'),
      R(ROOT_REVIEWER, bob, 'cats'),
      R(alice, ROOT_REVIEWER, 'cats'),
    ]);
    for (const premise of premises) {
      expect(premise).toMatchObject({ kind: 'root-reviewer', strength: 1 });
    }
  });

  it('counts each user and dimension once, the local user and root category included', () => {
    const premises = rootReviewerPremises({
      localUser: idOf(ALICE),
      users: [idOf(ALICE), idOf(BOB), idOf(BOB)],
      dimensions: ['', 'cats', 'cats', '#sha256:' + 'a'.repeat(64)],
    });
    expect(premises).toHaveLength(3 * 3);
    expect(rootReviewerPremises({ localUser: idOf(ALICE), users: [], dimensions: [] })).toEqual([
      { kind: 'root-reviewer', triangle: R(ROOT_REVIEWER, alice, ''), strength: 1 },
      { kind: 'root-reviewer', triangle: R(alice, ROOT_REVIEWER, ''), strength: 1 },
    ]);
  });

  it('rejects users and dimensions that are not identifiers', () => {
    expect(() => rootReviewerPremises({ localUser: 'alice', users: [], dimensions: [] })).toThrow(
      '"alice" is not a user identifier',
    );
    expect(() =>
      rootReviewerPremises({ localUser: idOf(ALICE), users: [], dimensions: ['Cats'] }),
    ).toThrow('"Cats" is not a category identifier');
  });
});
