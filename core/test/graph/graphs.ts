import { buildLocalReviewGraph, type ReviewGraph } from '../../src/graph/review-graph.js';
import { ROOT_REVIEWER, type RatingTriangle } from '../../src/graph/triangle.js';
import type { ReviewRecord } from '../../src/reviews/review-record.js';
import {
  ALICE,
  BOB,
  CAROL,
  R,
  category,
  content,
  current,
  graphOf,
  idOf,
  review,
  userOf,
} from './helpers.js';

/**
 * The graphs of test/graph/independent_check.py, with the results it
 * computes. That script lists every derivation as an explicit tree and
 * aggregates them, independently of the TypeScript code.
 */
export interface CheckedGraph {
  name: string;
  graph: ReviewGraph;
  query: RatingTriangle;
  /** The greatest distance checked, when not every derivation could be listed. */
  maxDistance?: number;
  /** `[distance, N_d, S_d]` for each represented layer. */
  layers: readonly (readonly [number, number, number])[];
  /** The aggregate for α = 0, 0.5, 1 (outer) and δ = 0, 0.5, 1 (inner). */
  aggregates: readonly (number | null)[];
}

export const SETTINGS = [0, 0.5, 1].flatMap((alpha) =>
  [0, 0.5, 1].map((delta) => ({ alpha, delta })),
);

const alice = userOf(ALICE);
const bob = userOf(BOB);
const carol = userOf(CAROL);
const post = content('post');

function local(
  records: readonly ReviewRecord[],
  users: readonly string[],
  dimensions: readonly string[] = [],
): ReviewGraph {
  return buildLocalReviewGraph({
    reviews: current(records),
    localUser: idOf(ALICE),
    users,
    dimensions,
  });
}

/** §5.6: Alice evaluating ReviewY in `important`. */
export const WORKED_EXAMPLE = [
  review(ALICE, content('review-y'), 'important', 0.2),
  review(ALICE, bob, 'important', 1),
  review(BOB, content('review-y'), 'important', 0.5),
  review(ALICE, content('review-x'), 'important', 1),
  review(BOB, content('review-x'), 'important', 0.8),
  review(ALICE, content('review-y'), 'philosophy', 0.9),
  review(ALICE, category('philosophy'), 'important', 0.8),
];

const rootVisibility = (preference: number): ReviewRecord[] => [
  review(ALICE, bob, 'philosophy', 1),
  review(BOB, post, 'philosophy', 0.5),
  review(ALICE, category('philosophy'), '', preference),
];

export const CHECKED_GRAPHS: readonly CheckedGraph[] = [
  {
    name: 'worked example',
    graph: graphOf(WORKED_EXAMPLE),
    query: R(alice, content('review-y'), 'important'),
    layers: [
      [0, 1, 0.2],
      [1, 2, 1.22],
      [2, 1, 0.4],
      [4, 1, 0.256],
    ],
    aggregates: [
      0.1, 0.255448275862, 0.2595, 0.141421356237, 0.29155627192, 0.303820851174, 0.2,
      0.342620689655, 0.3665,
    ],
  },
  {
    name: 'neutrality',
    graph: graphOf([
      review(ALICE, bob, 'important', 1),
      review(BOB, content('review-z'), 'important', 0),
    ]),
    query: R(alice, content('review-z'), 'important'),
    layers: [[1, 1, 0]],
    aggregates: [null, 0, 0, null, 0, 0, null, 0, 0],
  },
  {
    name: 'shared evidence',
    graph: graphOf([
      review(ALICE, content('review-x'), 'd', 0.5),
      review(BOB, content('review-x'), 'd', -0.8),
    ]),
    query: R(alice, alice, 'd'),
    layers: [[2, 1, 0.16]],
    aggregates: [null, 0.16, 0.16, null, 0.16, 0.16, null, 0.16, 0.16],
  },
  {
    name: 'independent derivations',
    graph: graphOf([
      review(ALICE, bob, 'd', 0.6),
      review(ALICE, content('review-x'), 'd', 1),
      review(BOB, content('review-x'), 'd', 0.5),
      review(ALICE, content('review-y'), 'd', -1),
      review(BOB, content('review-y'), 'd', 0.25),
    ]),
    query: R(alice, bob, 'd'),
    layers: [
      [0, 1, 0.6],
      [1, 2, 0.25],
      [3, 2, 0.25],
    ],
    aggregates: [
      0.3, 0.232692307692, 0.183333333333, 0.424264068712, 0.309162503823, 0.224754689571, 0.6,
      0.417307692308, 0.283333333333,
    ],
  },
  {
    name: 'cycles',
    graph: graphOf([
      review(ALICE, bob, 'd', 1),
      review(BOB, alice, 'd', 0.5),
      review(BOB, post, 'd', -0.5),
      review(ALICE, post, 'd', 1),
    ]),
    query: R(alice, post, 'd'),
    layers: [
      [0, 1, 1],
      [1, 1, -0.5],
    ],
    aggregates: [1, 0.5, 0.25, 1, 0.5, 0.25, 1, 0.5, 0.25],
  },
  {
    name: 'root visibility',
    graph: graphOf(rootVisibility(0.8)),
    query: R(alice, post, ''),
    layers: [[2, 1, 0.4]],
    aggregates: [null, 0.4, 0.4, null, 0.4, 0.4, null, 0.4, 0.4],
  },
  {
    name: 'root disfavor',
    graph: graphOf(rootVisibility(-0.8)),
    query: R(alice, post, ''),
    layers: [[2, 1, -0.4]],
    aggregates: [null, -0.4, -0.4, null, -0.4, -0.4, null, -0.4, -0.4],
  },
  {
    name: 'root reviewer',
    graph: local([], [idOf(BOB)]),
    query: R(alice, bob, ''),
    layers: [[1, 1, 1]],
    aggregates: [null, 1, 1, null, 1, 1, null, 1, 1],
  },
  {
    name: 'root reviewer, Bob rates a post',
    graph: local([review(BOB, post, '', 1)], []),
    query: R(alice, post, ''),
    layers: [
      [2, 2, 2],
      [4, 1, 1],
      [5, 2, 2],
      [7, 7, 7],
    ],
    aggregates: [
      null,
      0.27619047619,
      0.428571428571,
      null,
      0.517033893373,
      0.611752360165,
      null,
      1,
      1,
    ],
  },
  {
    name: 'root reviewer, three users',
    graph: local([review(BOB, post, '', 1)], [idOf(CAROL)]),
    query: R(alice, post, ''),
    layers: [
      [2, 2, 2],
      [4, 1, 1],
      [5, 7, 7],
      [6, 5, 5],
      [7, 12, 12],
      [8, 6, 6],
    ],
    aggregates: [
      null,
      0.219298245614,
      0.458333333333,
      null,
      0.44364094051,
      0.635548341073,
      null,
      1,
      1,
    ],
  },
  {
    name: 'root reviewer, Rule 1',
    graph: local([review(ALICE, bob, 'cats', 0.8)], []),
    query: R(ROOT_REVIEWER, alice, 'cats'),
    maxDistance: 1,
    layers: [
      [0, 1, 1],
      [1, 1, 0.8],
    ],
    aggregates: [1, 0.933333333333, 0.9, 1, 0.933333333333, 0.9, 1, 0.933333333333, 0.9],
  },
  {
    name: 'root reviewer, category baseline',
    graph: local([], [idOf(BOB), idOf(CAROL)], ['cats']),
    query: R(ROOT_REVIEWER, category('cats'), ''),
    maxDistance: 1,
    layers: [[1, 3, 3]],
    aggregates: [null, 1, 1, null, 1, 1, null, 1, 1],
  },
  {
    name: 'root reviewer, mixed reviews',
    graph: local(
      [review(BOB, post, '', -0.5), review(CAROL, bob, '', 0.5), review(ALICE, carol, '', 1)],
      [],
    ),
    query: R(alice, post, ''),
    maxDistance: 4,
    layers: [
      [2, 6, -2.25],
      [3, 45, -8.03125],
      [4, 178, -14.16796875],
    ],
    aggregates: [
      null,
      -0.031485127408,
      -0.045785053839,
      null,
      -0.076351847442,
      -0.079393416391,
      null,
      -0.276648539214,
      -0.211022517426,
    ],
  },
];
