"""Independent check of the trust-graph expectations in test/graph/*.test.ts.

Run with: python3 test/graph/independent_check.py

This is a separate, deliberately plain calculation of spec/reviews.md
§3-§5, written from the specification rather than from the TypeScript code:

- the four rules are applied to every ordered pair of triangles until no new
  triangle appears;
- derivations are listed one by one as explicit trees, never using a triangle
  below itself, and every tree is checked afterwards to have no triangle
  twice on any path from its root down to a leaf (§4.3);
- the alpha/delta aggregate is computed from the trees' strengths and
  distances (§5.3).

The TypeScript implementation finds the rules' partners through indexes and
counts derivations by distance without listing them. The two agree on every
graph below; the tests hard-code these results.

It uses only the Python standard library and reads and writes no files.
"""

import itertools
import json
import math

OMEGA = ("omega",)


def user(name):
    return ("user", name)


def content(name):
    return ("content", name)


def category(name):
    return ("category", name)


def is_user(entity):
    return entity[0] in ("user", "omega")


# The four rules of §3.2. Each takes an ordered pair and returns the inferred
# triangle that belongs to the first input, or None.


def rule1(x, y):
    """User affinity: R(u1,t,d) and R(u2,t,d), u1 != u2, give R(u1,u2,d)."""
    (u1, t1, d1), (u2, t2, d2) = x, y
    if t1 == t2 and d1 == d2 and u1 != u2:
        return (u1, u2, d1)
    return None


def rule2(x, y):
    """Category affinity: R(r,t,c1) and R(r,t,c2), c1 != c2, give R(r,c1,c2)."""
    (r1, t1, c1), (r2, t2, c2) = x, y
    if r1 == r2 and t1 == t2 and c1 != c2:
        return (r1, category(c1), c2)
    return None


def rule3(x, y):
    """Transitivity through a user: R(u1,u2,d) and R(u2,t,d) give R(u1,t,d)."""
    (u1, u2, d1), (v, t, d2) = x, y
    if is_user(u2) and u2 == v and d1 == d2:
        return (u1, t, d1)
    return None


def rule4(x, y):
    """Transitivity through a category: R(r,t,c1) and R(r,c1,c2) give R(r,t,c2)."""
    (r1, t, c1), (r2, c, c2) = x, y
    if r1 == r2 and c == category(c1):
        return (r1, t, c2)
    return None


RULES = {1: rule1, 2: rule2, 3: rule3, 4: rule4}


def closure(premises):
    """Every derivable triangle, and every (rule, input, input) that infers each."""
    known = set(premises)
    while True:
        found = set()
        for x, y in itertools.product(known, repeat=2):
            for rule in RULES.values():
                result = rule(x, y)
                if result is not None and result not in known:
                    found.add(result)
        if not found:
            break
        known |= found
    producers = {t: [] for t in known}
    for x, y in itertools.product(known, repeat=2):
        for number, rule in RULES.items():
            result = rule(x, y)
            if result is not None:
                producers[result].append((number, x, y))
    return known, producers


def trees_of(t, ancestors, premises, producers, depth):
    """Every derivation tree of t, at most `depth` deep, using none of `ancestors` below t.

    A tree is ("premise", t, strength) or ("rule", number, t, left, right).
    """
    found = []
    if t in premises:
        found.append(("premise", t, premises[t]))
    if depth == 0:
        return found
    below = ancestors | {t}
    for number, x, y in producers[t]:
        if x in below or y in below:
            continue
        for left in trees_of(x, below, premises, producers, depth - 1):
            for right in trees_of(y, below, premises, producers, depth - 1):
                found.append(("rule", number, t, left, right))
    return found


def strength(tree):
    if tree[0] == "premise":
        return tree[2]
    return strength(tree[3]) * strength(tree[4])


def distance(tree):
    if tree[0] == "premise":
        return 0
    return 1 + max(distance(tree[3]), distance(tree[4]))


def acyclic(tree, above=frozenset()):
    """Whether no triangle occurs twice on any path from the root to a leaf."""
    t = tree[1] if tree[0] == "premise" else tree[2]
    if t in above:
        return False
    if tree[0] == "premise":
        return True
    return acyclic(tree[3], above | {t}) and acyclic(tree[4], above | {t})


def derivations(premises, query, max_distance):
    known, producers = closure(premises)
    if query not in known:
        return known, []
    trees = trees_of(query, frozenset(), premises, producers, max_distance)
    assert all(acyclic(tree) for tree in trees)
    assert len(set(trees)) == len(trees)
    return known, trees


def layers(trees):
    table = {}
    for tree in trees:
        d = distance(tree)
        count, total = table.get(d, (0, 0.0))
        table[d] = (count + 1, total + strength(tree))
    return sorted((d, n, s) for d, (n, s) in table.items())


def aggregate(table, alpha, delta):
    """§5.3, written out term by term."""
    represented = [(d, n, s) for d, n, s in table if n > 0]
    if not represented:
        return None
    m = max(n ** (1 - alpha) for _, n, _ in represented)
    numerator = 0.0
    denominator = 0.0
    for d, n, s in represented:
        w = 1.0 if d == 0 else delta**d
        numerator += w * (s / n**alpha / m)
        denominator += w
    if denominator == 0:
        return None
    return numerator / denominator


def world(records, users=(), local=None, dimensions=()):
    """Premises: the records, and the root reviewer's for the users and dimensions."""
    premises = {(r, t, d): v for r, t, d, v in records}
    if local is not None:
        for d in dimensions:
            for u in users:
                premises[(OMEGA, user(u), d)] = 1.0
            premises[(user(local), OMEGA, d)] = 1.0
    return premises


ALICE, BOB, CAROL = user("alice"), user("bob"), user("carol")
X, Y, Z, POST = content("review-x"), content("review-y"), content("review-z"), content("post")

GRAPHS = {
    # §5.6: Alice evaluating ReviewY in `important`.
    "worked example": (
        world(
            [
                (ALICE, Y, "important", 0.2),
                (ALICE, BOB, "important", 1.0),
                (BOB, Y, "important", 0.5),
                (ALICE, X, "important", 1.0),
                (BOB, X, "important", 0.8),
                (ALICE, Y, "philosophy", 0.9),
                (ALICE, category("philosophy"), "important", 0.8),
            ]
        ),
        (ALICE, Y, "important"),
    ),
    # §5.6, explicit neutrality.
    "neutrality": (
        world([(ALICE, BOB, "important", 1.0), (BOB, Z, "important", 0.0)]),
        (ALICE, Z, "important"),
    ),
    # One premise in two branches.
    "shared evidence": (
        world([(ALICE, X, "d", 0.5), (BOB, X, "d", -0.8)]),
        (ALICE, ALICE, "d"),
    ),
    # A direct rating and two shared targets.
    "independent derivations": (
        world(
            [
                (ALICE, BOB, "d", 0.6),
                (ALICE, X, "d", 1.0),
                (BOB, X, "d", 0.5),
                (ALICE, Y, "d", -1.0),
                (BOB, Y, "d", 0.25),
            ]
        ),
        (ALICE, BOB, "d"),
    ),
    # Ratings that lead back to themselves.
    "cycles": (
        world(
            [
                (ALICE, BOB, "d", 1.0),
                (BOB, ALICE, "d", 0.5),
                (BOB, POST, "d", -0.5),
                (ALICE, POST, "d", 1.0),
            ]
        ),
        (ALICE, POST, "d"),
    ),
    # §5.8: a root-category preference for `philosophy`.
    "root visibility": (
        world(
            [
                (ALICE, BOB, "philosophy", 1.0),
                (BOB, POST, "philosophy", 0.5),
                (ALICE, category("philosophy"), "", 0.8),
            ]
        ),
        (ALICE, POST, ""),
    ),
    "root disfavor": (
        world(
            [
                (ALICE, BOB, "philosophy", 1.0),
                (BOB, POST, "philosophy", 0.5),
                (ALICE, category("philosophy"), "", -0.8),
            ]
        ),
        (ALICE, POST, ""),
    ),
    # §3.5: the root reviewer in the root category alone.
    "root reviewer": (
        world([], users=["alice", "bob"], local="alice", dimensions=[""]),
        (ALICE, BOB, ""),
    ),
    "root reviewer, Bob rates a post": (
        world([(BOB, POST, "", 1.0)], users=["alice", "bob"], local="alice", dimensions=[""]),
        (ALICE, POST, ""),
    ),
    "root reviewer, three users": (
        world(
            [(BOB, POST, "", 1.0)],
            users=["alice", "bob", "carol"],
            local="alice",
            dimensions=[""],
        ),
        (ALICE, POST, ""),
    ),
    # §3.5: Rule 1 between the root reviewer and Alice, up to distance 1.
    "root reviewer, Rule 1": (
        world(
            [(ALICE, BOB, "cats", 0.8)],
            users=["alice", "bob"],
            local="alice",
            dimensions=["", "cats"],
        ),
        (OMEGA, ALICE, "cats"),
        1,
    ),
    # §3.5: one baseline category affinity for each known user, up to distance 1.
    "root reviewer, category baseline": (
        world([], users=["alice", "bob", "carol"], local="alice", dimensions=["", "cats"]),
        (OMEGA, category("cats"), ""),
        1,
    ),
    # Over 10^54 derivations in all, so only those up to distance 4.
    "root reviewer, mixed reviews": (
        world(
            [(BOB, POST, "", -0.5), (CAROL, BOB, "", 0.5), (ALICE, CAROL, "", 1.0)],
            users=["alice", "bob", "carol"],
            local="alice",
            dimensions=[""],
        ),
        (ALICE, POST, ""),
        4,
    ),
}

SETTINGS = [(alpha, delta) for alpha in (0, 0.5, 1) for delta in (0, 0.5, 1)]


def main():
    results = {}
    for name, (premises, query, *limit) in GRAPHS.items():
        # No acyclic tree is deeper than the number of triangles, so the
        # default bound leaves nothing out.
        max_distance = limit[0] if limit else len(closure(premises)[0])
        known, trees = derivations(premises, query, max_distance)
        table = layers(trees)
        results[name] = {
            "triangles": len(known),
            "max distance": max_distance if limit else None,
            "layers": [[d, n, round(s, 12)] for d, n, s in table],
            "aggregates": {
                f"alpha={a} delta={d}": (None if r is None else round(r, 12))
                for (a, d) in SETTINGS
                for r in [aggregate(table, a, d)]
            },
        }
    print(json.dumps(results, indent=2))


if __name__ == "__main__":
    main()
