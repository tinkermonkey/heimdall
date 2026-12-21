import { louvainCluster, type ClusterTreeNode } from './graphClustering.ts'
import { packClusters } from './graphPacking.ts'
import { cleanLayoutGraph } from './layoutInput.ts'

export interface LayoutNode {
  id: string
  x: number
  y: number
  width: number
  height: number
  pinned?: boolean
  /**
   * Optional point the center-gravity term pulls this node toward, instead
   * of the shared origin. Unset ⇒ {x:0,y:0}. (clusteredForceLayout() used
   * this before it switched to laying out each cluster separately; kept as
   * part of the public LayoutNode type.)
   */
  gravityTarget?: { x: number; y: number }
  /**
   * Multiplier on centerStrength for this node's gravity term. Unset ⇒ 1
   * (uniform gravity for every node).
   */
  gravityStrength?: number
}

export interface LayoutEdge {
  source: string
  target: string
}

export interface ForceLayoutOptions {
  iterations?: number
  springLength?: number
  springStrength?: number
  repulsion?: number
  damping?: number
  centerStrength?: number
  collisionStrength?: number
  /**
   * Extra breathing room kept clear around each node's own footprint, on top of what's needed to
   * just avoid overlap. This is what actually leaves room for an edge to be visible between two
   * connected nodes instead of their boxes settling nearly flush — with substantial cards
   * (renderNode content), the tightest-legal-packing default previously used left edges with
   * almost no visible line, reading as if edges were missing entirely.
   *
   * Defaults to each node's own width, which reads well for both compact chips and substantial
   * cards without extra configuration — a wider card asks for more clearance around itself.
   * Pass a fixed number to use the same margin for every node regardless of size, or 0 to go back
   * to the tightest legal packing.
   */
  nodeMargin?: number
}

// Where a node with no finite coordinates starts (GraphCanvas seeds the same circle).
const SEED_RADIUS = 120
// A node never moves further than this many spring lengths in one step.
const MAX_STEP_FACTOR = 2

interface Spring {
  src: LayoutNode
  tgt: LayoutNode
  /** Share of the spring's pull on the source end, and on the target end. */
  srcStrength: number
  tgtStrength: number
}

/**
 * The simulation's springs, one per edge, scaled by degree the way d3-force scales its links: an
 * edge's strength is springStrength / min(degree of its two ends), and the pull is shared between
 * the ends by their degrees (a hub takes a small share, a leaf a large one; two ends of equal
 * degree take it equally, each at springStrength / degree). The two ends' shares sum to twice the
 * strength (d3-force's sum to once), so a node's total stiffness stays between springStrength and
 * 2 * springStrength however many edges it has. With a flat strength per edge a node of
 * degree k has stiffness k * springStrength, and under the damped update below that diverges
 * once k passes about 4.35 / springStrength (109 at the defaults): a 400-leaf star's hub grew
 * 12x per step and every position ended NaN.
 *
 * forceLayout cleans its input first (layoutInput.ts), so a repeated edge is already merged and
 * self-loops and edges to an unknown id are gone; they are skipped here too, for a direct caller of
 * this function. Edges between two pinned nodes pull nothing.
 */
function buildSprings(
  edges: readonly LayoutEdge[],
  nodeMap: ReadonlyMap<string, LayoutNode>,
  springStrength: number
): Spring[] {
  const degree = new Map<string, number>()
  const known: Array<[LayoutNode, LayoutNode]> = []
  for (const edge of edges) {
    const src = nodeMap.get(edge.source)
    const tgt = nodeMap.get(edge.target)
    if (!src || !tgt || src === tgt) continue
    known.push([src, tgt])
    degree.set(src.id, (degree.get(src.id) ?? 0) + 1)
    degree.set(tgt.id, (degree.get(tgt.id) ?? 0) + 1)
  }
  const springs: Spring[] = []
  for (const [src, tgt] of known) {
    if (src.pinned && tgt.pinned) continue
    const ds = degree.get(src.id)!
    const dt = degree.get(tgt.id)!
    const strength = springStrength / Math.min(ds, dt)
    springs.push({ src, tgt, srcStrength: (strength * 2 * dt) / (ds + dt), tgtStrength: (strength * 2 * ds) / (ds + dt) })
  }
  return springs
}

function applySprings(
  springs: readonly Spring[],
  pos: Map<string, { x: number; y: number }>,
  vx: Map<string, number>,
  vy: Map<string, number>,
  restLength: (a: LayoutNode, b: LayoutNode) => number
): void {
  for (const { src, tgt, srcStrength, tgtStrength } of springs) {
    const ps = pos.get(src.id)!
    const pt = pos.get(tgt.id)!
    const dx = pt.x - ps.x || 0.1
    const dy = pt.y - ps.y || 0.1
    const dist = Math.max(Math.hypot(dx, dy), 1)
    const stretch = dist - restLength(src, tgt)
    const ux = dx / dist
    const uy = dy / dist
    if (!src.pinned) { vx.set(src.id, vx.get(src.id)! + ux * srcStrength * stretch); vy.set(src.id, vy.get(src.id)! + uy * srcStrength * stretch) }
    if (!tgt.pinned) { vx.set(tgt.id, vx.get(tgt.id)! - ux * tgtStrength * stretch); vy.set(tgt.id, vy.get(tgt.id)! - uy * tgtStrength * stretch) }
  }
}

/** The step (vx, vy) limited to length `max`; a step that is not finite is no step. */
function cappedStep(vx: number, vy: number, max: number): { x: number; y: number } {
  const speed = Math.hypot(vx, vy)
  if (!Number.isFinite(speed)) return { x: 0, y: 0 }
  if (speed <= max) return { x: vx, y: vy }
  const scale = max / speed
  return { x: vx * scale, y: vy * scale }
}

export function forceLayout(
  nodes: readonly LayoutNode[],
  edges: readonly LayoutEdge[],
  options: ForceLayoutOptions = {}
): Map<string, { x: number; y: number }> {
  // Duplicate ids, duplicate edges, self-loops and unplaced pins: see layoutInput.ts.
  const clean = cleanLayoutGraph(nodes, edges)
  return runForceLayout(clean.nodes, clean.edges, options)
}

/**
 * forceLayout on input that is already clean. clusteredForceLayout runs its passes through this, not
 * forceLayout: its macro pass repeats an edge on purpose (one per real cross-cluster edge, up to
 * MACRO_EDGE_CAP) so better-connected clusters pull harder, and cleaning would merge the repeats.
 */
function runForceLayout(
  input: readonly LayoutNode[],
  edges: readonly LayoutEdge[],
  options: ForceLayoutOptions
): Map<string, { x: number; y: number }> {
  const {
    iterations = 300,
    springLength = 160,
    springStrength = 0.04,
    repulsion = 8000,
    damping = 0.85,
    centerStrength = 0.005,
    collisionStrength = 0.3,
    nodeMargin,
  } = options

  if (input.length === 0) return new Map()

  // A node without finite coordinates is seeded on a circle (as GraphCanvas seeds nodes that carry
  // none) and is free, even if marked pinned: there is no position to hold, and a NaN would spread
  // to every node it meets.
  const nodes = input.map((n, i) => {
    if (Number.isFinite(n.x) && Number.isFinite(n.y)) return n
    const angle = (2 * Math.PI * i) / input.length
    return {
      ...n,
      x: Number.isFinite(n.x) ? n.x : Math.cos(angle) * SEED_RADIUS,
      y: Number.isFinite(n.y) ? n.y : Math.sin(angle) * SEED_RADIUS,
      pinned: false,
    }
  })

  // See ForceLayoutOptions.nodeMargin. undefined -> each node's own width; a number -> that
  // fixed margin for every node.
  const marginFor = (n: LayoutNode): number => nodeMargin ?? n.width

  // Rest length actually used for a given edge — never shorter than what the two connected
  // boxes' own footprints need to clear each other, plus their averaged margin. springLength
  // alone is a flat constant with no awareness of node size: fine for default-ish chip-sized
  // nodes (where it's already larger than two half-diagonals combined, so this is a no-op), but
  // for substantially larger nodes (e.g. card-style renderNode content) a 160px rest length can
  // be shorter than the boxes themselves — the spring then permanently pulls connected large
  // nodes into overlap, and the capped separation-pass post-process below can only partially
  // fight that every cycle, never fully winning for bushier graphs with several large nodes
  // competing around one hub.
  const restLength = (a: LayoutNode, b: LayoutNode): number =>
    Math.max(
      springLength,
      (Math.hypot(a.width, a.height) + Math.hypot(b.width, b.height)) / 2 * 1.1 + (marginFor(a) + marginFor(b)) / 2
    )

  const vx = new Map<string, number>(nodes.map(n => [n.id, 0]))
  const vy = new Map<string, number>(nodes.map(n => [n.id, 0]))
  const pos = new Map<string, { x: number; y: number }>(
    nodes.map(n => [n.id, { x: n.x, y: n.y }])
  )
  const nodeMap = new Map(nodes.map(n => [n.id, n]))
  const springs = buildSprings(edges, nodeMap, springStrength)
  // No node moves further than this in one step: a hub's springs, a dense overlap's collision
  // pushes or coincident nodes' repulsion can each grow a velocity past anything a layout means
  // by it, and an uncapped one only ever grows (see buildSprings).
  const maxStep = Math.max(springLength, 1) * MAX_STEP_FACTOR

  for (let iter = 0; iter < iterations; iter++) {
    // Repulsion between all node pairs
    for (let i = 0; i < nodes.length; i++) {
      for (let j = i + 1; j < nodes.length; j++) {
        const a = nodes[i]
        const b = nodes[j]
        if (a.pinned && b.pinned) continue
        const pa = pos.get(a.id)!
        const pb = pos.get(b.id)!
        const dx = pb.x - pa.x || 0.1
        const dy = pb.y - pa.y || 0.1
        const dist = Math.max(Math.hypot(dx, dy), 1)
        const force = repulsion / (dist * dist)
        const fx = (dx / dist) * force
        const fy = (dy / dist) * force
        if (!a.pinned) { vx.set(a.id, vx.get(a.id)! - fx); vy.set(a.id, vy.get(a.id)! - fy) }
        if (!b.pinned) { vx.set(b.id, vx.get(b.id)! + fx); vy.set(b.id, vy.get(b.id)! + fy) }

        // Collision: an extra corrective push for any pair currently closer than their combined
        // margin-padded footprints, proportional to the overlap depth — same idea as the
        // separationPass post-process below (which stays literal/unpadded — see resolveOverlaps),
        // but applied continuously as a soft force during the simulation, against padded
        // footprints so it also contributes to the "spread out" effect nodeMargin asks for,
        // instead of only in a fixed-budget pass at the end. Generic inverse-square repulsion
        // above has no notion of node size, so for large nodes (e.g. card-style renderNode
        // content) — especially several of them fanned out as siblings around one hub, which
        // aren't spring-connected to each other at all — it alone settles into an equilibrium
        // with real box overlap that repulsion never resolves on its own.
        const paddedWidthA = a.width + marginFor(a)
        const paddedWidthB = b.width + marginFor(b)
        const paddedHeightA = a.height + marginFor(a)
        const paddedHeightB = b.height + marginFor(b)
        const overlapX = (paddedWidthA + paddedWidthB) / 2 - Math.abs(dx)
        const overlapY = (paddedHeightA + paddedHeightB) / 2 - Math.abs(dy)
        if (overlapX > 0 && overlapY > 0) {
          const depth = Math.min(overlapX, overlapY) * collisionStrength
          const cfx = (dx / dist) * depth
          const cfy = (dy / dist) * depth
          if (!a.pinned) { vx.set(a.id, vx.get(a.id)! - cfx); vy.set(a.id, vy.get(a.id)! - cfy) }
          if (!b.pinned) { vx.set(b.id, vx.get(b.id)! + cfx); vy.set(b.id, vy.get(b.id)! + cfy) }
        }
      }
    }

    // Spring forces along edges
    applySprings(springs, pos, vx, vy, restLength)

    // Center gravity + damping + position update
    for (const node of nodes) {
      if (node.pinned) continue
      const p = pos.get(node.id)!
      const gx = node.gravityTarget?.x ?? 0
      const gy = node.gravityTarget?.y ?? 0
      const gStrength = node.gravityStrength ?? 1
      const step = cappedStep(
        (vx.get(node.id)! - (p.x - gx) * centerStrength * gStrength) * damping,
        (vy.get(node.id)! - (p.y - gy) * centerStrength * gStrength) * damping,
        maxStep
      )
      vx.set(node.id, step.x)
      vy.set(node.id, step.y)
      pos.set(node.id, { x: p.x + step.x, y: p.y + step.y })
    }
  }

  resolveOverlaps(nodes, springs, pos, vx, vy, { restLength, damping, maxStep })

  // Whatever the step cap let through, nothing non-finite leaves: a node falls back to where it
  // started.
  for (const n of nodes) {
    const p = pos.get(n.id)!
    if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) pos.set(n.id, { x: n.x, y: n.y })
  }

  return pos
}

// The main loop above treats nodes as points, so a pair can settle at force
// equilibrium while their rendered bounding boxes still overlap. This
// post-process resolves that without undoing the converged layout:
//
//   - each separation PASS nudges every currently-overlapping pair apart
//     along whichever axis needs the least movement to clear (split evenly
//     between the two nodes), capped to a small per-node distance so no
//     single correction is large enough to swing a node across a
//     neighboring edge — an earlier, uncapped version did exactly that,
//     trading one overlap for one extra edge crossing;
//   - separation passes are interleaved with spring-only RELAXATION steps
//     (spring force + damping, no repulsion/gravity) so edge lengths pull
//     back toward springLength between corrections, instead of drifting
//     across many consecutive separation-only passes;
//   - a final cleanup phase (clearOverlaps) repeats capped separation passes
//     (no more relaxation mixed in) until either no overlap remains or a
//     generous pass budget is exhausted. Capped passes keep the converged
//     layout where it is, but they can cycle without converging on a dense
//     graph (football: 80 and 82 pairs over and over), so what is left goes
//     to settleOverlaps' uncapped passes and, last, a nearest-free-spot move:
//     those guarantee no overlap, and in the rare case the capped passes did
//     not converge they may carry a node across an edge. Only nodes that
//     overlap move.
//
// FINAL_CLEANUP_MAX_PASSES is generous (well beyond what small/default-sized nodes ever need)
// because with substantially larger nodes (e.g. card-style renderNode content) a bushy topology
// can leave several nodes mutually overlapping at once — resolving one pair can nudge a third
// node into a new marginal overlap, so full convergence takes noticeably more passes than a
// single pair would. It's still bounded and each pass is O(n²) but cheap; the loop exits as soon
// as a pass finds nothing to fix, so this only costs extra time in that dense-overlap case, never
// in the common one. Past the budget the passes can be cycling (football: 80 and 82 pairs, over and
// over), so a larger budget stops helping; what is left goes to settleOverlaps, which ends with no
// pair overlapping (clearOverlaps runs both).
const OVERLAP_RESOLUTION_CYCLES = 40
const RELAXATION_STEPS_PER_CYCLE = 3
// Exported so other layout engines sharing separationPass (see below) use the same budget
// instead of an independent, easy-to-miss-when-tuning magic number of their own — galaxyLayout's
// own final cleanup loop hit the identical large-node non-convergence case this was raised for.
export const FINAL_CLEANUP_MAX_PASSES = 400
const SEPARATION_STEP_CAP = 6

function resolveOverlaps(
  nodes: readonly LayoutNode[],
  springs: readonly Spring[],
  pos: Map<string, { x: number; y: number }>,
  vx: Map<string, number>,
  vy: Map<string, number>,
  options: { restLength: (a: LayoutNode, b: LayoutNode) => number; damping: number; maxStep: number }
): void {
  for (let cycle = 0; cycle < OVERLAP_RESOLUTION_CYCLES; cycle++) {
    separationPass(nodes, pos)
    for (let r = 0; r < RELAXATION_STEPS_PER_CYCLE; r++) {
      relaxationStep(nodes, springs, pos, vx, vy, options)
    }
  }
  clearOverlaps(nodes, pos)
}

/**
 * Leaves no overlapping pair, for nodes that aren't pinned together: repeats capped separation
 * passes until one finds nothing to fix or FINAL_CLEANUP_MAX_PASSES have run, then settles what
 * is left (see settleOverlaps). Shared by every force engine's last step.
 */
export function clearOverlaps(nodes: readonly LayoutNode[], pos: Map<string, { x: number; y: number }>): void {
  for (let pass = 0; pass < FINAL_CLEANUP_MAX_PASSES; pass++) {
    if (!separationPass(nodes, pos)) return
  }
  settleOverlaps(nodes, pos)
}

const SETTLE_PASSES = 1500
// Each overlapping pair is pushed apart by this multiple of its overlap in total (split between the
// two nodes, or all on the free one of a pinned pair). Above 1, a push also covers part of the
// pushes of the pair's other neighbours that cancel it, which is what lets a dense, fully
// squeezed block of boxes open up; 1.5 clears football in about 700 passes where 1 needed over
// 3000, and moves nodes less than 2 does (which clears it in 30 passes, but moves one node 105 px).
const SETTLE_OVERSHOOT = 1.5
// Clear space left between two boxes a settling push has just separated, so the pair doesn't read
// as overlapping again through rounding.
const SETTLE_GAP = 0.01

const boxesOverlap = (a: LayoutNode, pa: { x: number; y: number }, b: LayoutNode, pb: { x: number; y: number }): boolean =>
  (a.width + b.width) / 2 - Math.abs(pb.x - pa.x) > 0 && (a.height + b.height) / 2 - Math.abs(pb.y - pa.y) > 0

/**
 * Resolves the overlaps that separationPass's capped passes leave, so that no pair of nodes overlaps
 * unless both are pinned. Those passes cap every push and spring-relaxation steps in between pull
 * connected nodes back into each other, so a dense, crowded set of boxes ends with pairs that
 * overlap and passes that swing between two states: on football (138 by 30 cards) 81 pairs, up to
 * 16 px deep, remained after 400 passes, and more passes alternated between 80 and 82. Two steps,
 * each moving only nodes that overlap, so the converged layout is kept everywhere else:
 *
 *   1. Uncapped passes that push every overlapping pair apart along its smaller-overlap axis by
 *      SETTLE_OVERSHOOT times its overlap, until none overlaps or `passes` have run. Each pass
 *      works from the positions the one before left; the pushes spread through a dense block as
 *      far as they have to, which is a few tens of px on football.
 *   2. A node still overlapping (a budget run out, or a squeeze between nodes that stay) is moved
 *      to the nearest spot of an outward spiral where its box overlaps none, which always
 *      exists. A placed node overlaps nothing, so one sweep leaves no pair overlapping.
 *
 * Returns whether no overlap is left; false only when two pinned nodes overlap.
 */
export function settleOverlaps(
  nodes: readonly LayoutNode[],
  pos: Map<string, { x: number; y: number }>,
  passes = SETTLE_PASSES
): boolean {
  const n = nodes.length
  const x = Float64Array.from(nodes, node => pos.get(node.id)!.x)
  const y = Float64Array.from(nodes, node => pos.get(node.id)!.y)
  const moveX = new Float64Array(n)
  const moveY = new Float64Array(n)
  let overlapping = true
  for (let pass = 0; pass < passes && overlapping; pass++) {
    overlapping = false
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        const a = nodes[i]
        const b = nodes[j]
        if (a.pinned && b.pinned) continue
        const dx = x[j] - x[i]
        const dy = y[j] - y[i]
        const overlapX = (a.width + b.width) / 2 - Math.abs(dx)
        const overlapY = (a.height + b.height) / 2 - Math.abs(dy)
        if (!(overlapX > 0 && overlapY > 0)) continue
        overlapping = true
        // Along the axis that needs the least movement, pushing the pair away from each other.
        const pushX = overlapX < overlapY ? (overlapX + SETTLE_GAP) * SETTLE_OVERSHOOT * (dx >= 0 ? 1 : -1) : 0
        const pushY = overlapX < overlapY ? 0 : (overlapY + SETTLE_GAP) * SETTLE_OVERSHOOT * (dy >= 0 ? 1 : -1)
        const share = a.pinned || b.pinned ? 1 : 0.5
        if (!a.pinned) { moveX[i] -= pushX * share; moveY[i] -= pushY * share }
        if (!b.pinned) { moveX[j] += pushX * share; moveY[j] += pushY * share }
      }
    }
    if (!overlapping) break
    for (let i = 0; i < n; i++) {
      x[i] += moveX[i]
      y[i] += moveY[i]
      moveX[i] = 0
      moveY[i] = 0
    }
  }
  nodes.forEach((node, i) => pos.set(node.id, { x: x[i], y: y[i] }))

  let clear = true
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const a = nodes[i]
      const b = nodes[j]
      if (!boxesOverlap(a, pos.get(a.id)!, b, pos.get(b.id)!)) continue
      if (a.pinned && b.pinned) { clear = false; continue }
      placeClear(b.pinned ? a : b, nodes, pos)
    }
  }
  return clear
}

/** Moves `node` to the nearest point of an outward spiral round its position where its box
 *  overlaps no other node's. */
function placeClear(node: LayoutNode, nodes: readonly LayoutNode[], pos: Map<string, { x: number; y: number }>): void {
  const from = pos.get(node.id)!
  const step = Math.max(Math.min(node.width, node.height) / 4, 1)
  // Past this radius every point is clear of every other node.
  let reach = Math.hypot(node.width, node.height)
  for (const other of nodes) {
    const p = pos.get(other.id)!
    reach = Math.max(reach, Math.hypot(p.x - from.x, p.y - from.y) + Math.hypot(other.width, other.height) + Math.hypot(node.width, node.height))
  }
  for (let ring = 1; ring * step <= reach + step; ring++) {
    const points = 8 * ring
    for (let k = 0; k < points; k++) {
      const angle = (2 * Math.PI * k) / points
      const at = { x: from.x + Math.cos(angle) * ring * step, y: from.y + Math.sin(angle) * ring * step }
      if (nodes.every(other => other === node || !boxesOverlap(node, at, other, pos.get(other.id)!))) {
        pos.set(node.id, at)
        return
      }
    }
  }
}

// One separation pass: for every currently-overlapping pair, push both
// nodes apart along whichever axis (x or y) needs the least movement to
// clear the overlap, split evenly, capped at SEPARATION_STEP_CAP per node.
// Returns whether any overlap was found (used for the final cleanup's
// early exit). All pairs are evaluated against the pass's STARTING
// positions and moves are applied afterward, so resolving one pair in a
// pass never skews another pair's overlap check within that same pass.
//
// Exported so other layout engines (e.g. galaxyLayout) can reuse the same
// box-overlap resolution instead of duplicating it.
export function separationPass(nodes: readonly LayoutNode[], pos: Map<string, { x: number; y: number }>): boolean {
  let anyOverlap = false
  const moves = new Map<string, { x: number; y: number }>(nodes.map(n => [n.id, { x: 0, y: 0 }]))

  for (let i = 0; i < nodes.length; i++) {
    for (let j = i + 1; j < nodes.length; j++) {
      const a = nodes[i]
      const b = nodes[j]
      if (a.pinned && b.pinned) continue
      const pa = pos.get(a.id)!
      const pb = pos.get(b.id)!
      const dx = pb.x - pa.x
      const dy = pb.y - pa.y
      const overlapX = (a.width + b.width) / 2 - Math.abs(dx)
      const overlapY = (a.height + b.height) / 2 - Math.abs(dy)
      if (overlapX <= 0 || overlapY <= 0) continue

      anyOverlap = true
      let pushX = 0
      let pushY = 0
      if (overlapX < overlapY) {
        pushX = (dx >= 0 ? 1 : -1) * overlapX
      } else {
        pushY = (dy >= 0 ? 1 : -1) * overlapY
      }
      let halfX = pushX / 2
      let halfY = pushY / 2
      const mag = Math.hypot(halfX, halfY)
      if (mag > SEPARATION_STEP_CAP) {
        const scale = SEPARATION_STEP_CAP / mag
        halfX *= scale
        halfY *= scale
      }

      if (a.pinned) {
        moves.get(b.id)!.x += halfX * 2
        moves.get(b.id)!.y += halfY * 2
      } else if (b.pinned) {
        moves.get(a.id)!.x -= halfX * 2
        moves.get(a.id)!.y -= halfY * 2
      } else {
        moves.get(a.id)!.x -= halfX
        moves.get(a.id)!.y -= halfY
        moves.get(b.id)!.x += halfX
        moves.get(b.id)!.y += halfY
      }
    }
  }

  for (const node of nodes) {
    if (node.pinned) continue
    const move = moves.get(node.id)!
    if (move.x === 0 && move.y === 0) continue
    const p = pos.get(node.id)!
    pos.set(node.id, { x: p.x + move.x, y: p.y + move.y })
  }
  return anyOverlap
}

/** Work done by a SeparationJob so far: separation passes run, and box pairs tested for overlap. */
export interface SeparationStats {
  passes: number
  pairChecks: number
}

// A grid cell's two indices are packed into one integer map key. Near the first box's cell they
// pack into a small integer (V8 hashes those fastest); a layout that spreads further switches to a
// wide packing, exact up to GRID_INDEX_LIMIT cells from the origin, past which a SeparationJob
// falls back to separationPass.
const SMALL_CELL_RANGE = 2 ** 14
const SMALL_KEY_STRIDE = 2 ** 15
const GRID_INDEX_LIMIT = 2 ** 25
const GRID_KEY_STRIDE = 2 * GRID_INDEX_LIMIT + 1

/**
 * Resumable equivalent of `for (pass < maxPasses) if (!separationPass(nodes, pos)) break`. When it
 * finishes, `pos` holds bit-for-bit what that loop leaves (the same overlapping pairs, pushed in
 * the same order, so floating-point sums match), but it doesn't test all n² pairs every pass:
 *
 *   - Two boxes overlap only if they sit in the same or adjacent cells of a uniform grid whose
 *     cell is at least the largest box, so the first pass tests only those pairs.
 *   - A pair neither of whose boxes moved in the previous pass overlaps now exactly when it did
 *     then, so every later pass re-tests only the previous pass's overlapping pairs plus the grid
 *     neighbours of the boxes that moved.
 *   - A pass that finds overlaps but moves nothing (pushes that cancel out, or are too small to
 *     change a coordinate) would repeat identically until the pass budget runs out, so the job
 *     stops there.
 *
 * Overlaps confined to a few boxes then cost about O(n) for the first pass and O(moving boxes)
 * per pass after it, instead of O(n²) per pass. `run(budget)` stops after the pass that reaches
 * `budget` pair checks and can be called again to continue, so a caller with a frame budget can
 * spread the work over frames; `pos` is updated after every pass. Inputs the grid can't
 * represent (non-finite or negative sizes or positions, duplicate ids, a coordinate range beyond
 * the grid's key space) fall back to separationPass itself.
 */
export class SeparationJob {
  readonly stats: SeparationStats = { passes: 0, pairChecks: 0 }
  private finished = false
  private plain = false
  private readonly n: number
  private readonly px: Float64Array
  private readonly py: Float64Array
  private readonly w: Float64Array
  private readonly h: Float64Array
  private readonly isPinned: Uint8Array
  private readonly cellX: Float64Array
  private readonly cellY: Float64Array
  private readonly cellW: number
  private readonly cellH: number
  private originX = 0
  private originY = 0
  private wide = false
  private readonly grid = new Map<number, number[]>()
  /** This pass's overlapping pairs (keys as in `overlapping`), in the order found. */
  private hits = new Float64Array(1024)
  private hitCount = 0
  private readonly isMover: Uint8Array
  private readonly mx: Float64Array
  private readonly my: Float64Array
  /** Pairs as i * n + j (i < j): numeric order is separationPass's loop order. */
  private overlapping: number[] = []
  /** Boxes the last pass moved; undefined before the first pass (test every adjacent pair). */
  private moved: number[] | undefined

  private readonly nodes: readonly LayoutNode[]
  private readonly pos: Map<string, { x: number; y: number }>
  private readonly maxPasses: number

  // No TypeScript parameter properties: scripts load this file through Node's type stripping,
  // which only erases types (see tsconfig.json's allowImportingTsExtensions note).
  constructor(nodes: readonly LayoutNode[], pos: Map<string, { x: number; y: number }>, maxPasses: number) {
    this.nodes = nodes
    this.pos = pos
    this.maxPasses = maxPasses
    const n = (this.n = nodes.length)
    this.px = new Float64Array(n)
    this.py = new Float64Array(n)
    this.w = new Float64Array(n)
    this.h = new Float64Array(n)
    this.isPinned = new Uint8Array(n)
    this.cellX = new Float64Array(n)
    this.cellY = new Float64Array(n)
    this.mx = new Float64Array(n)
    this.my = new Float64Array(n)
    this.isMover = new Uint8Array(n)
    let maxW = 0
    let maxH = 0
    const seen = new Set<string>()
    for (let i = 0; i < n; i++) {
      const node = nodes[i]
      const p = pos.get(node.id)
      const representable =
        p !== undefined && !seen.has(node.id) && Number.isFinite(p.x) && Number.isFinite(p.y) &&
        Number.isFinite(node.width) && Number.isFinite(node.height) && node.width >= 0 && node.height >= 0
      if (!representable) {
        this.plain = true
        break
      }
      seen.add(node.id)
      this.px[i] = p.x
      this.py[i] = p.y
      this.w[i] = node.width
      this.h[i] = node.height
      this.isPinned[i] = node.pinned ? 1 : 0
      maxW = Math.max(maxW, node.width)
      maxH = Math.max(maxH, node.height)
    }
    // Overlap needs |dx| < (wa + wb) / 2 <= the largest width (same for y), so with cells at least
    // that large every overlapping pair is at most one cell apart. The slack absorbs rounding.
    this.cellW = maxW * 1.01 + 1
    this.cellH = maxH * 1.01 + 1
    if (!this.plain && n > 0) {
      this.originX = Math.floor(this.px[0] / this.cellW)
      this.originY = Math.floor(this.py[0] / this.cellH)
      for (let i = 0; i < n && !this.plain; i++) if (!this.locate(i)) this.plain = true
      if (!this.plain) for (let i = 0; i < n; i++) this.insert(i)
    }
  }

  /** True once the loop this job replaces would have stopped. */
  get done(): boolean {
    return this.finished
  }

  /** Runs passes until done, or until the pass that brings this call's pair checks to `budget`.
   *  Returns `done`. */
  run(budget = Infinity): boolean {
    const startChecks = this.stats.pairChecks
    while (!this.finished && this.stats.pairChecks - startChecks < budget) {
      if (this.stats.passes >= this.maxPasses) {
        this.finished = true
        break
      }
      this.stats.passes++
      if (this.plain) {
        this.stats.pairChecks += (this.n * (this.n - 1)) / 2
        if (!separationPass(this.nodes, this.pos)) this.finished = true
        continue
      }
      this.pass()
    }
    return this.finished
  }

  private keyOf(cx: number, cy: number): number {
    return this.wide
      ? (cx + GRID_INDEX_LIMIT) * GRID_KEY_STRIDE + (cy + GRID_INDEX_LIMIT)
      : (cx - this.originX) * SMALL_KEY_STRIDE + (cy - this.originY)
  }

  /** Records the cell of box i's current position (switching to wide keys if it's beyond the
   *  small ones' reach); false if it's beyond the grid altogether. */
  private locate(i: number): boolean {
    const cx = Math.floor(this.px[i] / this.cellW)
    const cy = Math.floor(this.py[i] / this.cellH)
    if (!(Math.abs(cx) < GRID_INDEX_LIMIT - 1 && Math.abs(cy) < GRID_INDEX_LIMIT - 1)) return false
    if (Math.abs(cx - this.originX) >= SMALL_CELL_RANGE - 1 || Math.abs(cy - this.originY) >= SMALL_CELL_RANGE - 1) this.wide = true
    this.cellX[i] = cx
    this.cellY[i] = cy
    return true
  }

  private insert(i: number): void {
    const key = this.keyOf(this.cellX[i], this.cellY[i])
    const bucket = this.grid.get(key)
    if (bucket) bucket.push(i)
    else this.grid.set(key, [i])
  }

  private remove(i: number): void {
    const bucket = this.grid.get(this.keyOf(this.cellX[i], this.cellY[i]))!
    bucket.splice(bucket.indexOf(i), 1)
  }

  /** Tests pair (i, j), i < j, against current positions; records it if the boxes overlap. */
  private test(i: number, j: number): void {
    if (this.isPinned[i] && this.isPinned[j]) return
    this.stats.pairChecks++
    const { px, py, w, h } = this
    if ((w[i] + w[j]) / 2 - Math.abs(px[j] - px[i]) <= 0 || (h[i] + h[j]) / 2 - Math.abs(py[j] - py[i]) <= 0) return
    if (this.hitCount === this.hits.length) {
      const grown = new Float64Array(this.hits.length * 2)
      grown.set(this.hits)
      this.hits = grown
    }
    this.hits[this.hitCount++] = i * this.n + j
  }

  /** Tests box i against every box in its own and the 8 adjacent cells, except those `skip`
   *  rejects. */
  private testNeighbours(i: number, skip: (j: number) => boolean): void {
    const cx = this.cellX[i]
    const cy = this.cellY[i]
    for (let gx = cx - 1; gx <= cx + 1; gx++) {
      for (let gy = cy - 1; gy <= cy + 1; gy++) {
        const bucket = this.grid.get(this.keyOf(gx, gy))
        if (!bucket) continue
        for (const j of bucket) {
          if (j === i || skip(j)) continue
          if (i < j) this.test(i, j)
          else this.test(j, i)
        }
      }
    }
  }

  /** One pass, identical in effect to separationPass(nodes, pos). */
  private pass(): void {
    const { n, px, py, w, h, isPinned, mx, my } = this
    // Find this pass's overlapping pairs, each candidate pair tested once. Overlap depends only on
    // the pass's starting positions, so the order of testing doesn't matter.
    this.hitCount = 0
    const previouslyMoved = this.moved
    if (!previouslyMoved) {
      for (let i = 0; i < n; i++) this.testNeighbours(i, j => j < i)
    } else {
      const isMover = this.isMover
      for (const m of previouslyMoved) isMover[m] = 1
      // Pairs without a mover are unchanged; pairs with one are found from the mover (from the
      // lower-indexed one when both moved).
      for (const pair of this.overlapping) {
        let i = Math.floor(pair / n)
        if (i * n > pair) i--
        const j = pair - i * n
        if (!isMover[i] && !isMover[j]) this.test(i, j)
      }
      for (const m of previouslyMoved) this.testNeighbours(m, j => isMover[j] === 1 && j < m)
      for (const m of previouslyMoved) isMover[m] = 0
    }

    // Push the overlapping pairs apart in separationPass's (i, j) order, so the per-box sums are
    // accumulated in the same order and round identically.
    const hits = this.hits.subarray(0, this.hitCount).sort()
    const overlapping: number[] = []
    const touched: number[] = []
    for (let c = 0; c < hits.length; c++) {
      const pair = hits[c]
      let i = Math.floor(pair / n)
      if (i * n > pair) i--
      const j = pair - i * n
      overlapping.push(pair)
      // From here to the moves: separationPass's pair body, unchanged but for array storage.
      const dx = px[j] - px[i]
      const dy = py[j] - py[i]
      const overlapX = (w[i] + w[j]) / 2 - Math.abs(dx)
      const overlapY = (h[i] + h[j]) / 2 - Math.abs(dy)

      let pushX = 0
      let pushY = 0
      if (overlapX < overlapY) {
        pushX = (dx >= 0 ? 1 : -1) * overlapX
      } else {
        pushY = (dy >= 0 ? 1 : -1) * overlapY
      }
      let halfX = pushX / 2
      let halfY = pushY / 2
      const mag = Math.hypot(halfX, halfY)
      if (mag > SEPARATION_STEP_CAP) {
        const scale = SEPARATION_STEP_CAP / mag
        halfX *= scale
        halfY *= scale
      }

      touched.push(i, j)
      if (isPinned[i]) {
        mx[j] += halfX * 2
        my[j] += halfY * 2
      } else if (isPinned[j]) {
        mx[i] -= halfX * 2
        my[i] -= halfY * 2
      } else {
        mx[i] -= halfX
        my[i] -= halfY
        mx[j] += halfX
        my[j] += halfY
      }
    }

    // Apply exactly as separationPass does; remember who actually changed position.
    const moved: number[] = []
    for (const i of touched) {
      if (isPinned[i] || (mx[i] === 0 && my[i] === 0)) continue
      const x = px[i] + mx[i]
      const y = py[i] + my[i]
      mx[i] = 0
      my[i] = 0
      this.pos.set(this.nodes[i].id, { x, y })
      if (x === px[i] && y === py[i]) continue
      px[i] = x
      py[i] = y
      moved.push(i)
    }
    for (const i of touched) {
      mx[i] = 0
      my[i] = 0
    }

    this.overlapping = overlapping
    this.moved = moved
    // No overlap left: separationPass returns false and the loop ends. Overlaps but nothing moved:
    // every remaining pass would repeat this one exactly, so the end state is already reached.
    if (overlapping.length === 0 || moved.length === 0) {
      this.finished = true
      return
    }
    for (const i of moved) this.remove(i)
    const wasWide = this.wide
    for (const i of moved) {
      if (!this.locate(i)) {
        // Off the grid: finish with the plain all-pairs pass (pos is already up to date).
        this.plain = true
        return
      }
    }
    if (this.wide === wasWide) {
      for (const i of moved) this.insert(i)
    } else {
      // Keys changed packing: re-file everything.
      this.grid.clear()
      for (let i = 0; i < n; i++) this.insert(i)
    }
  }
}

/** Runs a SeparationJob to completion: separationPass until a pass finds no overlap, at most
 *  `maxPasses` times, with the same result but without all-pairs work per pass. */
export function separateUntilClear(nodes: readonly LayoutNode[], pos: Map<string, { x: number; y: number }>, maxPasses: number): SeparationStats {
  const job = new SeparationJob(nodes, pos, maxPasses)
  job.run()
  return job.stats
}

// One spring-only relaxation step: spring force + damping, no repulsion or
// center gravity — lets edge lengths pull back toward springLength between
// separation passes without reintroducing the repulsion that created the
// overlaps' original equilibrium.
function relaxationStep(
  nodes: readonly LayoutNode[],
  springs: readonly Spring[],
  pos: Map<string, { x: number; y: number }>,
  vx: Map<string, number>,
  vy: Map<string, number>,
  { restLength, damping, maxStep }: { restLength: (a: LayoutNode, b: LayoutNode) => number; damping: number; maxStep: number }
): void {
  applySprings(springs, pos, vx, vy, restLength)
  for (const node of nodes) {
    if (node.pinned) continue
    const p = pos.get(node.id)!
    const step = cappedStep(vx.get(node.id)! * damping, vy.get(node.id)! * damping, maxStep)
    vx.set(node.id, step.x)
    vy.set(node.id, step.y)
    pos.set(node.id, { x: p.x + step.x, y: p.y + step.y })
  }
}

/**
 * `positions` with any non-finite coordinate replaced by the node's own starting point (or 0 where
 * that is not finite either), so a layout engine's failure to settle a node draws it where it was
 * instead of putting NaN into the drawing's transforms, viewport fit and edge routes. Returns the
 * same map when every position is finite.
 */
export function finitePositions(
  positions: Map<string, { x: number; y: number }>,
  nodes: readonly { id: string; x: number; y: number }[]
): Map<string, { x: number; y: number }> {
  const isFinitePoint = (p: { x: number; y: number }): boolean => Number.isFinite(p.x) && Number.isFinite(p.y)
  let repaired: Map<string, { x: number; y: number }> | undefined
  for (const node of nodes) {
    const p = positions.get(node.id)
    if (!p || isFinitePoint(p)) continue
    repaired ??= new Map(positions)
    repaired.set(node.id, { x: Number.isFinite(node.x) ? node.x : 0, y: Number.isFinite(node.y) ? node.y : 0 })
  }
  return repaired ?? positions
}

// ─── Opt-in clustering: nested bubble-packing + a two-level force pass ────
//
// forceLayout() above treats every node as equally repelled from every
// other node, pulled toward one shared center — it spreads nodes evenly,
// which is the opposite of what a graph with real community structure
// wants for readability (see docs/layout-loop-design.md's clustering
// section). clusteredForceLayout() is strictly additive/opt-in: it doesn't
// change forceLayout()'s behavior for any existing caller, and is only
// reached if a caller explicitly chooses it (GraphCanvas's
// layout="force-clustered").
//
// Pipeline, reusing forceLayout() itself for both the micro and macro
// passes rather than writing new physics:
//   1. louvainCluster() derives a nested community dendrogram purely from
//      edge structure (graphClustering.ts) — the "bubbles containing
//      bubbles" hierarchy.
//   2. packClusters() (graphPacking.ts, d3-hierarchy) packs that whole
//      dendrogram into non-overlapping nested circles. Used as the seed:
//      each node's pack offset within its top-level cluster seeds the
//      micro pass, and each cluster's packed center seeds the macro pass.
//   3. Micro pass: forceLayout() runs once per top-level cluster, in that
//      cluster's own local frame, over its members and only its internal
//      edges. Each cluster's real footprint (radius) is measured from the
//      result.
//   4. Macro pass: forceLayout() runs on a coarsened graph of one
//      pseudo-node per cluster, sized to its measured footprint, with one
//      LayoutEdge per real cross-cluster edge (capped per pair), so
//      clusters connected by more edges pull harder together. Collision on
//      the footprint boxes keeps clusters from overlapping.
//   5. orientClusters() rotates/mirrors each cluster's local layout so its
//      nodes face the clusters they connect to, then every node is placed
//      at macro center + local offset.
//
// An earlier version ran the micro pass as one global simulation over all
// nodes and edges, gravity-biased toward each cluster's centroid. On dense
// modular graphs the cross-cluster springs and all-pairs repulsion beat
// that gravity and every cluster smeared across the drawing (football:
// 93% of cluster bubbles overlapping, community separation ~1.4).

export interface ClusteredLayoutOptions extends ForceLayoutOptions {
  /** Gap between sibling circles in the pack layout. See graphPacking.ts's PackOptions.padding. */
  clusterPadding?: number | ((depth: number) => number)
  /**
   * Overrides for the macro (cluster-to-cluster) force pass. Unset fields
   * fall back to a size-derived default — see MACRO_SPRING_LENGTH_FACTOR
   * below — not forceLayout()'s own defaults, which assume individual
   * node-sized (not cluster-sized) geometry.
   */
  macro?: ForceLayoutOptions
}

// Macro-pass defaults are derived from cluster size rather than reusing
// forceLayout()'s node-scale constants (springLength 160 / repulsion 8000)
// as-is: a cluster pseudo-node's diameter can be much larger than a single
// node's, and using node-scale constants unmodified would under-space
// clusters relative to their own size. These are a reasonable starting
// heuristic, not a tuned result — expected to be refined like any other
// forceLayout constant via this repo's normal PROPOSE loop
// (docs/layout-loop-design.md), not treated as final here.
const MACRO_SPRING_LENGTH_FACTOR = 1.2
const MACRO_MIN_SPRING_LENGTH = 160
const BASE_SPRING_LENGTH = 160
const BASE_REPULSION = 8000
const MACRO_EDGE_CAP = 8
// Default clear space between neighboring cluster footprints in the macro pass.
const MACRO_CLUSTER_GAP = 60

function collectLeafToTopCluster(topClusters: readonly ClusterTreeNode[]): Map<string, string> {
  const leafToTop = new Map<string, string>()
  const visit = (node: ClusterTreeNode, topId: string): void => {
    if (!node.children) {
      leafToTop.set(node.id, topId)
      return
    }
    for (const child of node.children) visit(child, topId)
  }
  for (const top of topClusters) visit(top, top.id)
  return leafToTop
}

export interface ClusteredLayoutResult {
  positions: Map<string, { x: number; y: number }>
  /**
   * Approximate bounding circle per top-level cluster (center + radius),
   * for optional visual rendering of bubble boundaries. Computed from
   * FINAL post-simulation node positions, not the pre-relaxation pack
   * geometry, so it actually contains the rendered nodes — a simple
   * centroid + max-member-reach circle, not a minimal enclosing circle,
   * which is enough for a boundary outline and keeps this deterministic
   * and cheap.
   */
  clusterBoundaries: Map<string, { x: number; y: number; r: number }>
}

export function clusteredForceLayout(
  rawNodes: readonly LayoutNode[],
  rawEdges: readonly LayoutEdge[],
  options: ClusteredLayoutOptions = {}
): ClusteredLayoutResult {
  // Duplicate ids, duplicate edges, self-loops and unplaced pins: see layoutInput.ts.
  const { nodes, edges } = cleanLayoutGraph(rawNodes, rawEdges)
  if (nodes.length === 0) return { positions: new Map(), clusterBoundaries: new Map() }

  const nodeMap = new Map(nodes.map(n => [n.id, n]))
  const tree = louvainCluster(nodes.map(n => n.id), edges)
  const radiusOf = (id: string): number => {
    const n = nodeMap.get(id)
    return n ? Math.hypot(n.width, n.height) / 2 : 20
  }
  const circles = packClusters(tree, { radiusOf, padding: options.clusterPadding })

  const topClusters = tree.children ?? []
  const leafToTop = collectLeafToTopCluster(topClusters)
  // A node Louvain left outside every top-level cluster (e.g. a single-node graph) is its own group.
  const groupOf = (id: string): string => leafToTop.get(id) ?? id
  // A pin needs coordinates to hold: a pinned node without finite ones is free (as in forceLayout).
  const isPin = (n: LayoutNode): boolean => Boolean(n.pinned) && Number.isFinite(n.x) && Number.isFinite(n.y)
  const membersByGroup = new Map<string, LayoutNode[]>()
  for (const n of nodes) {
    const g = groupOf(n.id)
    if (!membersByGroup.has(g)) membersByGroup.set(g, [])
    membersByGroup.get(g)!.push(n)
  }

  // Micro pass — each cluster on its own, in its own local frame, with only
  // its own internal edges. Running this as one global simulation (the
  // original design) let cross-cluster springs and all-pairs repulsion
  // outweigh the weak pull toward each cluster's centroid: on a dense,
  // modular graph (real/football.json, 179 of 613 edges cross clusters) the
  // pack's clean separation was erased and every cluster smeared across the
  // whole drawing. Laying clusters out independently is what makes the
  // layout "nested force within each bubble", and gives the macro pass each
  // cluster's real footprint instead of a pack radius the force pass then
  // outgrows (forceLayout's nodeMargin spacing is much looser than
  // d3.pack's tight packing).
  //
  // A cluster that holds pinned nodes can't be laid out in a local frame: a pin is an absolute
  // coordinate. It is laid out in the absolute frame instead, with the pins fixed, its other nodes
  // seeded round the pins and gravitating to their centroid, so the cluster forms around its
  // pins. Its macro pseudo-node is then fixed at the cluster's centre and the cluster is not
  // rotated or mirrored (see `fixed` below), so every pin lands where it was put and its cluster
  // is where its pins are. (The pins used to be laid out with their cluster as if free, then
  // restored to their coordinates afterwards, which left them apart from it.)
  const intraEdges = new Map<string, LayoutEdge[]>()
  for (const edge of edges) {
    if (!nodeMap.has(edge.source) || !nodeMap.has(edge.target)) continue
    const g = groupOf(edge.source)
    if (g !== groupOf(edge.target)) continue
    if (!intraEdges.has(g)) intraEdges.set(g, [])
    intraEdges.get(g)!.push(edge)
  }
  const local = new Map<string, Map<string, { x: number; y: number }>>()
  const footprint = new Map<string, number>()
  // Centre, in the drawing's own frame, of each cluster that holds a pin.
  const fixed = new Map<string, { x: number; y: number }>()
  for (const [g, members] of membersByGroup) {
    const groupCircle = circles.get(g)
    const pins = members.filter(isPin)
    let anchor = { x: 0, y: 0 }
    if (pins.length > 0) {
      anchor = { x: pins.reduce((sum, n) => sum + n.x, 0) / pins.length, y: pins.reduce((sum, n) => sum + n.y, 0) / pins.length }
    }
    const seeded = members.map(n => {
      const c = circles.get(n.id)
      const pinned = isPin(n)
      return {
        ...n,
        pinned,
        gravityTarget: pins.length > 0 ? anchor : undefined,
        gravityStrength: undefined,
        x: pinned ? n.x : anchor.x + (c && groupCircle && c !== groupCircle ? c.x - groupCircle.x : 0),
        y: pinned ? n.y : anchor.y + (c && groupCircle && c !== groupCircle ? c.y - groupCircle.y : 0),
      }
    })
    const pos = runForceLayout(seeded, intraEdges.get(g) ?? [], options)
    // Recenter on the bounding box so the macro pass's pseudo-node center
    // matches the drawn cluster.
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity
    for (const n of members) {
      const p = pos.get(n.id)!
      minX = Math.min(minX, p.x - n.width / 2)
      maxX = Math.max(maxX, p.x + n.width / 2)
      minY = Math.min(minY, p.y - n.height / 2)
      maxY = Math.max(maxY, p.y + n.height / 2)
    }
    const cx = (minX + maxX) / 2
    const cy = (minY + maxY) / 2
    if (pins.length > 0) fixed.set(g, { x: cx, y: cy })
    let r = 0
    for (const n of members) {
      const p = pos.get(n.id)!
      const q = { x: p.x - cx, y: p.y - cy }
      pos.set(n.id, q)
      r = Math.max(r, Math.hypot(q.x, q.y) + radiusOf(n.id))
    }
    local.set(g, pos)
    footprint.set(g, r)
  }

  // Macro pass — one pseudo-node per group, sized to its real micro-pass
  // footprint, seeded at its packed position.
  // A cluster with pins is fixed where its pins put it. The packed circles are in their own frame,
  // so the other clusters are seeded shifted by the mean offset of the fixed ones from their
  // circles, which starts them round the fixed clusters rather than across the drawing.
  let shiftX = 0
  let shiftY = 0
  for (const [g, center] of fixed) {
    const circle = circles.get(g) ?? { x: 0, y: 0 }
    shiftX += (center.x - circle.x) / fixed.size
    shiftY += (center.y - circle.y) / fixed.size
  }
  const macroNodes: LayoutNode[] = [...membersByGroup.keys()].map(g => {
    const circle = circles.get(g) ?? { x: 0, y: 0 }
    const r = footprint.get(g)!
    const center = fixed.get(g)
    return center
      ? { id: g, x: center.x, y: center.y, width: r * 2, height: r * 2, pinned: true }
      : { id: g, x: circle.x + shiftX, y: circle.y + shiftY, width: r * 2, height: r * 2 }
  })
  // One macro LayoutEdge per real cross-cluster edge, capped per cluster
  // pair. Real connections between two clusters should pull them together
  // harder, and forceLayout scales a spring by degree, so a repeated edge
  // softens its own spring instead of stacking on it: past the cap the
  // extra copies would only make the two pseudo-nodes' degree, and the cost
  // of every step, grow. A near-complete graph can put hundreds of real
  // edges between the same two clusters (measured: 564 on
  // pathological/dense-cluster); MACRO_EDGE_CAP is a no-op on every other
  // corpus fixture (measured max duplicate count elsewhere: 6).
  const macroEdgeCounts = new Map<string, number>()
  const macroEdges: LayoutEdge[] = []
  for (const edge of edges) {
    if (!nodeMap.has(edge.source) || !nodeMap.has(edge.target)) continue
    const a = groupOf(edge.source)
    const b = groupOf(edge.target)
    if (a === b) continue
    const pairKey = a < b ? `${a}\u0000${b}` : `${b}\u0000${a}`
    const count = macroEdgeCounts.get(pairKey) ?? 0
    if (count >= MACRO_EDGE_CAP) continue
    macroEdgeCounts.set(pairKey, count + 1)
    macroEdges.push({ source: a, target: b })
  }

  const maxClusterDiameter = macroNodes.reduce((max, n) => Math.max(max, n.width), 0)
  const macroSpringLength =
    options.macro?.springLength ?? Math.max(maxClusterDiameter * MACRO_SPRING_LENGTH_FACTOR, MACRO_MIN_SPRING_LENGTH)
  const macroScale = (macroSpringLength / BASE_SPRING_LENGTH) ** 2
  const macroOptions: ForceLayoutOptions = {
    iterations: options.macro?.iterations ?? 300,
    springLength: macroSpringLength,
    springStrength: options.macro?.springStrength ?? 0.04,
    repulsion: options.macro?.repulsion ?? BASE_REPULSION * macroScale,
    damping: options.macro?.damping ?? 0.85,
    centerStrength: options.macro?.centerStrength ?? 0.005,
    // forceLayout's default margin is each node's own width — for a cluster
    // pseudo-node that's its whole diameter, which would push clusters a
    // full cluster-width apart. A fixed gap keeps them distinct but close.
    nodeMargin: options.macro?.nodeMargin ?? MACRO_CLUSTER_GAP,
  }
  const macroPositions = runForceLayout(macroNodes, macroEdges, macroOptions)

  orientClusters(local, macroPositions, edges, groupOf, nodeMap, fixed)

  // Compose: each cluster's local layout translated to its macro position.
  const positions = new Map<string, { x: number; y: number }>()
  for (const [g, pos] of local) {
    const center = macroPositions.get(g)!
    for (const [id, p] of pos) positions.set(id, { x: center.x + p.x, y: center.y + p.y })
  }
  // The pins' own coordinates, exactly: composing a fixed cluster adds and subtracts its centre.
  for (const n of nodes) if (isPin(n)) positions.set(n.id, { x: n.x, y: n.y })

  // Macro spacing uses square boxes around each cluster's circle, so clusters
  // shouldn't overlap; this only resolves residue (a fixed cluster's own pins
  // overlapping its neighbours, a pair of pins that overlap each other stays).
  clearOverlaps(nodes.map(n => ({ ...n, pinned: isPin(n) })), positions)

  const clusterBoundaries = boundingCirclesByGroup(nodes, positions, leafToTop, radiusOf)
  return { positions, clusterBoundaries }
}

// Each cluster is laid out in isolation, so its internal arrangement ignores
// where its cross-cluster neighbors ended up. Rotating (and optionally
// mirroring) each cluster's local layout so nodes face the clusters they
// connect to shortens cross-cluster edges and removes crossings, without
// touching the cluster's internal shape. Greedy: one cluster at a time,
// others held fixed, a couple of sweeps.
const ORIENT_ANGLE_STEPS = 24
const ORIENT_SWEEPS = 2

function orientClusters(
  local: Map<string, Map<string, { x: number; y: number }>>,
  centers: Map<string, { x: number; y: number }>,
  edges: readonly LayoutEdge[],
  groupOf: (id: string) => string,
  nodeMap: Map<string, LayoutNode>,
  fixed: ReadonlyMap<string, unknown>
): void {
  // Cross-cluster edges grouped by the cluster on each end: [own node, other node, other cluster].
  const crossByGroup = new Map<string, Array<[string, string, string]>>()
  for (const edge of edges) {
    if (!nodeMap.has(edge.source) || !nodeMap.has(edge.target)) continue
    const a = groupOf(edge.source)
    const b = groupOf(edge.target)
    if (a === b) continue
    if (!crossByGroup.has(a)) crossByGroup.set(a, [])
    if (!crossByGroup.has(b)) crossByGroup.set(b, [])
    crossByGroup.get(a)!.push([edge.source, edge.target, b])
    crossByGroup.get(b)!.push([edge.target, edge.source, a])
  }
  const absolute = (g: string, id: string): { x: number; y: number } => {
    const c = centers.get(g)!
    const p = local.get(g)!.get(id)!
    return { x: c.x + p.x, y: c.y + p.y }
  }

  for (let sweep = 0; sweep < ORIENT_SWEEPS; sweep++) {
    for (const [g, cross] of crossByGroup) {
      // A cluster with pins stays as laid out around them.
      if (fixed.has(g)) continue
      const pos = local.get(g)!
      if (pos.size < 2) continue
      const c = centers.get(g)!
      const targets = cross.map(([own, other, otherGroup]) => ({ own, at: absolute(otherGroup, other) }))
      let best = { cos: 1, sin: 0, mirror: 1, cost: Infinity }
      for (const mirror of [1, -1]) {
        for (let step = 0; step < ORIENT_ANGLE_STEPS; step++) {
          const angle = (2 * Math.PI * step) / ORIENT_ANGLE_STEPS
          const cos = Math.cos(angle)
          const sin = Math.sin(angle)
          let cost = 0
          for (const { own, at } of targets) {
            const p = pos.get(own)!
            const px = p.x * mirror
            cost += Math.hypot(c.x + px * cos - p.y * sin - at.x, c.y + px * sin + p.y * cos - at.y)
          }
          // Strictly better only, so ties keep the unrotated layout.
          if (cost < best.cost - 1e-6) best = { cos, sin, mirror, cost }
        }
      }
      if (best.cos === 1 && best.mirror === 1) continue
      for (const [id, p] of pos) {
        const px = p.x * best.mirror
        pos.set(id, { x: px * best.cos - p.y * best.sin, y: px * best.sin + p.y * best.cos })
      }
    }
  }
}

// Simple (non-minimal) enclosing circle per top-level group: center is either the centroid of
// its members' final positions, or (see anchorToHead below) the group's own head node's
// position; radius = furthest member's own bounding radius plus its distance from that center.
// Cheap and deterministic; not as tight as a true minimal-enclosing-circle algorithm, which
// isn't needed just to draw a boundary outline.
//
// Exported so any layout engine that produces a "member -> top-level group" mapping can draw the
// same boundary-circle visual — clusteredForceLayout uses it for Louvain's top-level clusters
// (see above); GraphCanvas reuses it directly for galaxyLayout's root subtrees (each root's id ->
// itself, each descendant's id -> its root), since galaxyLayout itself has no "cluster" concept
// of its own to return one from.
export function boundingCirclesByGroup(
  nodes: readonly LayoutNode[],
  positions: Map<string, { x: number; y: number }>,
  leafToGroup: Map<string, string>,
  radiusOf: (id: string) => number,
  /**
   * When true, centers each circle on the group head's own position (`positions.get(topId)`) —
   * valid whenever `topId` is itself a real, positioned member of its own group, which galaxy's
   * leafToGroup always arranges (see galaxyGroupHeads). Falls back to the centroid if the head
   * has no position. Galaxy passes true: its groups radiate outward from one "sun" node rather
   * than spreading symmetrically, so a deep, lopsided subtree (a long one-directional chain, say)
   * can drift its members' average position well away from the sun itself — centering on the
   * centroid there would draw a circle over empty space nowhere near the node it's meant to
   * encircle. Louvain clusters (force-clustered) have no such single natural anchor, so that
   * caller leaves this false and keeps the centroid, which is the more space-efficient choice
   * when there's no specific node the circle needs to stay anchored to.
   */
  anchorToHead = false
): Map<string, { x: number; y: number; r: number }> {
  const membersByTop = new Map<string, LayoutNode[]>()
  for (const n of nodes) {
    const topId = leafToGroup.get(n.id)
    if (!topId) continue
    if (!membersByTop.has(topId)) membersByTop.set(topId, [])
    membersByTop.get(topId)!.push(n)
  }

  const boundaries = new Map<string, { x: number; y: number; r: number }>()
  for (const [topId, members] of membersByTop) {
    let cx: number
    let cy: number
    const headPos = anchorToHead ? positions.get(topId) : undefined
    if (headPos) {
      cx = headPos.x
      cy = headPos.y
    } else {
      cx = 0
      cy = 0
      for (const m of members) {
        const p = positions.get(m.id)
        if (!p) continue
        cx += p.x
        cy += p.y
      }
      cx /= members.length
      cy /= members.length
    }

    let r = 0
    for (const m of members) {
      const p = positions.get(m.id)
      if (!p) continue
      r = Math.max(r, Math.hypot(p.x - cx, p.y - cy) + radiusOf(m.id))
    }
    boundaries.set(topId, { x: cx, y: cy, r })
  }
  return boundaries
}
