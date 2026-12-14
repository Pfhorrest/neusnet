import { buildReviewGraph, type ReviewGraph } from '../../src/graph/review-graph.js';
import {
  graphUser,
  reviewPremises,
  type GraphEntity,
  type GraphUser,
  type Premise,
  type RatingTriangle,
} from '../../src/graph/triangle.js';
import { encodeNid1, generateKeypair, type Keypair } from '../../src/identity/keypair.js';
import { selectCurrentReviews, type CurrentReview } from '../../src/reviews/current-review.js';
import { createReviewRecord, type ReviewRecord } from '../../src/reviews/review-record.js';

/** Shared fixtures for the trust-graph tests. */

const key = (n: number): Keypair => generateKeypair(new Uint8Array(32).fill(n));
export const ALICE = key(201);
export const BOB = key(202);
export const CAROL = key(203);
export const DAVE = key(204);

export const idOf = (signer: Keypair): string => encodeNid1(signer.publicKey);
export const userOf = (signer: Keypair): GraphUser => graphUser(idOf(signer));
export const content = (name: string): GraphEntity => ({
  kind: 'content',
  id: `https://example.com/${name}`,
});
export const category = (id: string): GraphEntity => ({ kind: 'category', id });

/** The triangle R(reviewer, target, dimension). */
export function R(reviewer: GraphUser, target: GraphEntity, dimension: string): RatingTriangle {
  return { reviewer, target, dimension };
}

let clock = 1_700_000_000;

/** A signed public review by `signer` of an entity, later than every earlier one. */
export function review(
  signer: Keypair,
  target: GraphEntity,
  dimension: string,
  value: number | null,
  body?: string,
): ReviewRecord {
  if (target.kind === 'root-reviewer') throw new Error('nobody can review the root reviewer');
  clock += 1;
  return createReviewRecord(
    {
      target_type: target.kind,
      target: target.id,
      dimension,
      value,
      timestamp: clock,
      public: true,
      ...(body === undefined ? {} : { body }),
    },
    signer.secretKey,
  );
}

/** The current reviews among some records. */
export function current(records: readonly ReviewRecord[]): CurrentReview[] {
  return [...selectCurrentReviews({ records }).current.values()];
}

/** The graph of some records' current numerical reviews, without the root reviewer. */
export function graphOf(
  records: readonly ReviewRecord[],
  extra: readonly Premise[] = [],
): ReviewGraph {
  return buildReviewGraph([...reviewPremises(current(records)), ...extra]);
}

/** The same graph entities, named for test failure messages. */
export function describeTriangle(triangle: RatingTriangle): string {
  const names = new Map([
    [idOf(ALICE), 'Alice'],
    [idOf(BOB), 'Bob'],
    [idOf(CAROL), 'Carol'],
    [idOf(DAVE), 'Dave'],
  ]);
  const name = (entity: GraphEntity): string => {
    switch (entity.kind) {
      case 'root-reviewer':
        return 'Ω';
      case 'user':
        return names.get(entity.id) ?? entity.id;
      case 'content':
        return entity.id.replace('https://example.com/', '');
      case 'category':
        return `[${entity.id}]`;
    }
  };
  return `R(${name(triangle.reviewer)}, ${name(triangle.target)}, ${JSON.stringify(triangle.dimension)})`;
}
