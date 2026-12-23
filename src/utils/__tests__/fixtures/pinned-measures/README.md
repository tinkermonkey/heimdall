# Pinned-measure fixtures

Four graphs for `orthogonalPinnedMeasures.test.ts` (tinkermonkey/heimdall #786): the graphs the layout loop's Stage 3
runs its pinned measures on, so a number measured here is the number the loop reads. Test-only: nothing in this folder
is part of the published package.

## Provenance

Copied from [tinkermonkey/heimdall-layout-loop](https://github.com/tinkermonkey/heimdall-layout-loop), where each was
last changed at commit `9835049`; the measures are ported from `scripts/lib/stage1-metrics.mjs` as on that repo's `main` at
`0c5e48c` (2026-12-22), the card sizes from `scripts/lib/card-profiles.mjs`, the page-map engine from
`scripts/lib/page-map-engine.mjs`.

| File | Loop source | Nodes | Edges | Drawn as |
|---|---|---|---|---|
| `star.json` | `fixtures/pathological/star/star.json` | 401 | 400 | `orthogonalLayout`, no flags (a hub of 400 leaves) |
| `spec-all.json` | `fixtures/spec/all.json` | 192 | 1393 | `orthogonalLayout`, no flags (the DR spec's whole layer graph) |
| `spec-structural-all.json` | `fixtures/spec/structural/all.json` | 192 | 427 | `orthogonalLayout`, no flags (its structural edges only) |
| `sitemap-500.json` | `fixtures/page-map-scaling/sitemap-500.json` | 582 | 644 | the page-map subclass (`viewWrap` 4, `contains` structural, `navigatesTo` navigation), as `navMapAcceptance.test.ts` |

## Format

Trimmed to what the layout reads, in the loop's own order (the order is part of the input: ties break on it):

```json
{ "source": "…loop path…", "what": "…", "nodes": ["id", …], "pages": ["id", …], "edges": [["source", "target", "label"], …] }
```

`pages` is present for the page map only (the nodes drawn as pages); an edge's `label` is kept for the page map only
(`contains`, `navigatesTo`), the one fixture whose engine reads it. Everything else in the loop's files (titles,
types, the metadata its judges read) is dropped: about 130 KB for the four.

## Cards

`default` is the loop's 138 x 30 card. `narrow` is the smallest card GraphCanvas renders, 48 x 20; its cell pitch is
132 x 104 against the default's 222 x 114. #607 was filed at the narrow cards, #622 and #623 at the default.

## Scenarios

- **#607** (`star`, narrow): the third of four drags, each fed at the last drag's output with every node pinned: `n10` by
  (140, 60), `n144` by (-414, -193), `n361` by (132, -32). The loop's rng seeds the order from the node and profile
  counts; the three drags are what it picked. Also its leaf drop (`pinnedDragOf(…, 'leaf-drop')`): a leaf dropped between
  the hub and its fan, the geometry the issue is about, which main's cold layout no longer puts n361 in.
- **#622** (`spec-all`, `sitemap-500`, default): the hub dropped into the bottom row, half a column right of the lowest leaf:
  `api.operation` on spec/all, `p141` on sitemap-500 (`pinnedDragOf(…, 'hub-drop')`). Every fixture at the default cards
  also gets the loop's first drag, the 11th node by (140, 60), and a leaf drop.
- **#623** (default): from the hub drop's output, every node pinned, then one node removed (the middle id of the sorted ids)
  or three added unpinned (copies of the first node, each joined by an edge copied from the first edge to the node at
  `sorted[(i * 7) % length]`). The count is the pinned nodes placed more than half a pixel from their pin.

## The issues' numbers and main's

The issues were measured at `55aedba`, `b57e93d`, `92968b8` and `1c28f4a2` (2026-12-12 to 2026-12-14). The helpers
reproduce them exactly on those commits, which is how the port was checked:

| | Issue | Reproduced there | `main` (`c032ece6`) |
|---|---|---|---|
| #607 n361 drag, star@narrow: gap | 29.3 pitches (59.2 on later main) | 29.31 (3048 px), 59.23 (6160 px) | 0.00 |
| #607: pins moved | 397 | 397 | 0 |
| #622 spec/all hub drop: gap | 1.40 (160 px) | 1.40 (160 px) | 0.49 (56 px) |
| #622 sitemap-500 hub drop: gap | 1.47 (168 px) | 1.47 (168 px) | 0.00 |
| #623 star, 3 added: pins moved | 400 | 400 | 0 |
| #623 sitemap-500, 3 added | 464 | 464 | 0 |
| #623 spec/structural/all, 1 removed | 24 | 24 | 0 |
| #623 spec/all, 1 removed | 55 | 55 | 0 |
| #623 spec/all, 3 added | not reported | 0 (at 92968b8) | **10** |

Main moved on between the filing and this test: channel-path routing (#629, 587) bused the star's hub fan and snapped
the drops onto the rows that were already there, and a later page-map change stopped sitemap-500's additions moving
pins. Spec/all gains one defect in the other direction, 10 pins moving when three nodes are added: that test is
`it.fails` against the 0 bar, with a ceiling test at 10 beside it.

## Running time

Layouts dominate (spec/all takes about 2.3 s cold, 5.8 s for the hub drop, 0.9 s for a still re-run); the file runs in
about 36 s on its own, in a worker beside the other test files.
