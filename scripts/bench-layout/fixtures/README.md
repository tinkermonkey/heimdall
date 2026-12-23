# Layout benchmark fixtures

The graphs `npm run bench:layout` lays out (tinkermonkey/heimdall #787). They are the layout loop's Stage 3 scaling
fixtures, copied so Heimdall measures its own engines without the loop (set aside until it is revamped). Test and tooling
only: nothing here is part of the published package.

## Provenance

Copied from [tinkermonkey/heimdall-layout-loop](https://github.com/tinkermonkey/heimdall-layout-loop) `main` at
`0c5e48c` (2026-12-22); the suite (which engine runs which fixtures), the budgets and the pinned drags are read from the same
commit: `scripts/lib/layout-stages.mjs` (`scaling`), `headless-scaling.mjs`, `headless-scaling-run.mjs`,
`galaxy-scaling.mjs`, `card-profiles.mjs` and `stage1-metrics.mjs` (`PINNED_DRAGS`). "Last changed" is the loop commit that
last touched the file.

| File here | Loop path | Last changed | Nodes | Edges |
|---|---|---|---|---|
| `mixed-random.json` | `fixtures/large/mixed-random.json` | `2c8d437` | 1000 | 1500 |
| `multi-community.json` | `fixtures/large/multi-community.json` | `2c8d437` | 1200 | 2408 |
| `multi-community-capture.json` | `fixtures/large/multi-community-capture.json` | `4d38dda` | 400 | 808 |
| `dense-cluster.json` | `fixtures/pathological/dense-cluster/dense-cluster.json` | `2c8d437` | 150 | 6174 |
| `long-chain.json` | `fixtures/pathological/long-chain/long-chain.json` | `2c8d437` | 500 | 499 |
| `disconnected.json` | `fixtures/pathological/disconnected/disconnected.json` | `2c8d437` | 120 | 155 |
| `mixed-size-hub.json` | `fixtures/pathological/mixed-size-hub/mixed-size-hub.json` | `c4254d0` | 160 | 359 |
| `sitemap-150.json` | `fixtures/page-map-scaling/sitemap-150.json` | `9835049` | 143 | 167 |
| `forest-149.json` | `fixtures/galaxy-scaling/forest-149.json` | `9d1de16` | 835 | 686 |
| `forest-400.json` | `fixtures/galaxy-scaling/forest-400.json` | `9d1de16` | 2108 | 1708 |
| `gbif-chiroptera.json` | `fixtures/galaxy-scaling/gbif-chiroptera.json` | `9d1de16` | 2130 | 2129 |
| `gbif-rodentia.json` | `fixtures/galaxy-scaling/gbif-rodentia.json` | `9d1de16` | 6852 | 6851 |
| `long-chain-3000.json` | `fixtures/galaxy-scaling/long-chain-3000.json` | `9d1de16` | 3000 | 2999 |
| `wide-star-2000.json` | `fixtures/galaxy-scaling/wide-star-2000.json` | `9d1de16` | 2001 | 2000 |

Four more loop fixtures are in `src/utils/__tests__/fixtures/pinned-measures/` (#786), which the benchmark reads from
there rather than from a second copy: `star.json` (`fixtures/pathological/star/star.json`), `spec-all.json`
(`fixtures/spec/all.json`), `spec-structural-all.json` (`fixtures/spec/structural/all.json`) and `sitemap-500.json`
(`fixtures/page-map-scaling/sitemap-500.json`). Its README has their provenance.

The GBIF fixtures are the GBIF Backbone Taxonomy (orders Chiroptera and Rodentia, DOI 10.15468/39omei), licence CC BY
4.0, attribution required, as in the loop.

## Format

The format of `pinned-measures/`: only what the layouts read, in the loop's own order (the order is part of the input:
ties break on it).

```json
{ "source": "…loop path…", "what": "…", "nodes": ["id", …], "edges": [["source", "target"], …] }
```

- `pages` (sitemap-150 only): the nodes drawn as pages, and each edge carries a third element, its label (`contains`,
  `navigatesTo`), which the page-map layout reads.
- `weights` (wide-star-2000 only): `{ id: weight }`, the satellites' weights, which size galaxy's bodies.
- Dropped: titles, labels, ranks, types and the metadata the loop's judges read (about 0.9 MB here against 3.3 MB there).
  Every edge is a plain edge: the galaxy and radial-tree fixtures' edges are all structural in the loop (unlabelled, or `contains`), and the
  `source` and `target` the engines take are the loop's `sourceId` and `targetId`. The one thing the trimming costs is the loop's `labelled`
  card profile (each card as wide as its label), which orthogonal is not run at here: `narrow` (48 x 20) and `wide` (280 x 20) are.

## What reads which

`scripts/bench-layout/suite.mjs` lists each engine's fixtures and says where the loop does not define one (force and
force-clustered are reported but not gated there, radial-tree and compound have no scaling fixtures in it).
