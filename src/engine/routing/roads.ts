/* Road routing in the browser, from the same OpenStreetMap vector tiles the street map uses.
   Two passes: a coarse one over the main roads finds the way, a fine one follows it on detailed tiles.
   That keeps a cross-country trip to tens of tiles instead of thousands. No turn restrictions: the tiles do not carry them. */
import { VectorTile } from '@mapbox/vector-tile';
import { PbfReader } from 'pbf';
import type { LngLat } from '../types';

export type RoadMode = 'car' | 'bike' | 'foot' | 'rail';
export interface RoadStats { tiles: number; bytes: number; nodes: number; edges: number; ms: number; detail: number }
export interface RoadResult { path: LngLat[]; meters: number; seconds: number; stats: RoadStats; snapped: [number, number]; ferry: boolean }
export type RouteFail = 'offline' | 'none' | 'long';
export class RouteError extends Error { code: RouteFail; constructor(code: RouteFail, msg: string) { super(msg); this.code = code; } }
export type TileGetter = (z: number, x: number, y: number, signal?: AbortSignal) => Promise<ArrayBuffer | null>;

const RAD = Math.PI / 180, EARTH = 40075016.7;
export const metres = (a: LngLat, b: LngLat) => { const x = (b[0] - a[0]) * RAD * Math.cos((a[1] + b[1]) * RAD / 2), y = (b[1] - a[1]) * RAD; return Math.hypot(x, y) * 6371008.8; };
const mx = (lng: number) => (lng + 180) / 360, my = (lat: number) => { const s = Math.sin(lat * RAD); return .5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI); };
const ll = (x: number, y: number): LngLat => [x * 360 - 180, Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) / RAD];

/** km/h by road class. Missing means that mode may not use it. */
const SPEED: Record<RoadMode, Record<string, number>> = {
  car: { motorway: 112, trunk: 88, primary: 72, secondary: 60, tertiary: 48, minor: 28, service: 14, track: 9, ferry: 24 },
  bike: { trunk: 13, primary: 15, secondary: 17, tertiary: 18, minor: 18, service: 15, track: 12, path: 13, ferry: 24 },
  foot: { trunk: 3.4, primary: 4, secondary: 4.4, tertiary: 4.7, minor: 5, service: 5, track: 4.8, path: 5, ferry: 24 },
  rail: { rail: 90, transit: 35 },
};
const FOOT_ONLY = new Set(['pedestrian', 'footway', 'steps', 'corridor', 'platform', 'bridleway']);

/** A road graph in flat arrays. Edges are stored once per allowed direction. */
class Graph {
  x: number[] = []; y: number[] = []; head: number[] = []; next: number[] = []; to: number[] = []; sec: number[] = []; len: number[] = []; kind: number[] = [];
  private at = new Map<number, number>(); private q: number;
  constructor(q: number) { this.q = q; }
  node(x: number, y: number) { const k = Math.round(x * this.q) * 67108864 + Math.round(y * this.q); let n = this.at.get(k); if (n === undefined) { n = this.x.length; this.at.set(k, n); this.x.push(x); this.y.push(y); this.head.push(-1); } return n; }
  edge(a: number, b: number, kmh: number, one: number, kind: number) {
    if (a === b) return; const lat = Math.atan(Math.sinh(Math.PI * (1 - (this.y[a] + this.y[b])))), m = Math.hypot(this.x[a] - this.x[b], this.y[a] - this.y[b]) * EARTH * Math.cos(lat), s = m / (kmh / 3.6);
    if (one >= 0) this.arc(a, b, s, m, kind); if (one <= 0) this.arc(b, a, s, m, kind);
  }
  private arc(a: number, b: number, s: number, m: number, k: number) { this.to.push(b); this.sec.push(s); this.len.push(m); this.kind.push(k); this.next.push(this.head[a]); this.head[a] = this.to.length - 1; }
}
interface Line { p: Float64Array; kmh: number; one: number; kind: number; deck: number; cls: string }

function readTile(buf: ArrayBuffer, z: number, x: number, y: number, mode: RoadMode, out: Line[]) {
  const L = new VectorTile(new PbfReader(new Uint8Array(buf))).layers.transportation; if (!L) return;
  const n = 2 ** z;
  for (let i = 0; i < L.length; i++) {
    const f = L.feature(i); if (f.type !== 2) continue; const p = f.properties, raw = String(p.class ?? ''), cls = raw.replace('_construction', '!').replace(/^raceway$/, '!'), sub = String(p.subclass ?? '');
    let kmh = SPEED[mode][cls]; if (!kmh) continue; if (p.access === 'no') continue;
    if (mode === 'rail' && (p.service || sub === 'funicular')) continue; if (mode === 'car' && FOOT_ONLY.has(sub)) continue; if (mode === 'foot' && p.foot === 'no') continue; if (mode === 'bike' && (p.bicycle === 'no' || sub === 'steps')) continue;
    if (p.ramp) kmh = Math.min(kmh, mode === 'car' ? 50 : kmh); if (mode === 'car' && p.expressway) kmh *= 1.1;
    const one = mode === 'foot' || mode === 'rail' ? 0 : +(p.oneway ?? 0), ext = f.extent;
    // tiles overlap slightly; every line is cut at the tile's own edge so neighbours meet at the same point
    for (const g of f.loadGeometry()) {
      let run: number[] = []; const flush = () => { if (run.length > 3) out.push({ p: Float64Array.from(run), kmh, one, kind: cls === 'ferry' ? 1 : 0, deck: p.brunnel === 'bridge' ? 1 + +(p.layer ?? 0) : p.brunnel === 'tunnel' ? -1 + +(p.layer ?? 0) : +(p.layer ?? 0), cls }); run = []; };
      for (let j = 1; j < g.length; j++) {
        const a = g[j - 1], b = g[j], c = clip(a.x, a.y, b.x, b.y, ext); if (!c) { flush(); continue; }
        const X = (v: number) => (x + v / ext) / n, Y = (v: number) => (y + v / ext) / n;
        if (!run.length || c[4]) { flush(); run.push(X(c[0]), Y(c[1])); } run.push(X(c[2]), Y(c[3])); if (c[5]) flush();
      }
      flush();
    }
  }
}
/** Liang-Barsky clip to 0..e. Returns the piece and whether its start or end was moved. */
function clip(ax: number, ay: number, bx: number, by: number, e: number): [number, number, number, number, boolean, boolean] | null {
  let t0 = 0, t1 = 1; const dx = bx - ax, dy = by - ay;
  for (const [p, q] of [[-dx, ax], [dx, e - ax], [-dy, ay], [dy, e - ay]]) { if (p === 0) { if (q < 0) return null; continue; } const r = q / p; if (p < 0) { if (r > t1) return null; if (r > t0) t0 = r; } else { if (r < t0) return null; if (r < t1) t1 = r; } }
  if (t0 >= t1) return null; return [ax + dx * t0, ay + dy * t0, ax + dx * t1, ay + dy * t1, t0 > 0, t1 < 1];
}

/** Joins lines into a graph. Simplified tiles drop the shared point at some junctions, so crossings and T-junctions are found again here. */
function build(lines: Line[], z: number): Graph {
  const px = 1 / (2 ** z * 4096), g = new Graph(1 / (px * 1.01)), tol = px * (z >= 14 ? 3.2 : z >= 12 ? 5 : 7), cell = 1 / (2 ** z * 64);
  type Seg = { l: number; i: number }; const segs: Seg[] = [], grid = new Map<number, number[]>(), key = (a: number, b: number) => a * 67108864 + b, cuts = new Map<number, { t: number; x: number; y: number }[]>();
  lines.forEach((l, li) => { for (let i = 0; i < l.p.length - 2; i += 2) { const s = segs.push({ l: li, i }) - 1, ax = l.p[i], ay = l.p[i + 1], bx = l.p[i + 2], by = l.p[i + 3], n = Math.max(1, Math.ceil(Math.max(Math.abs(bx - ax), Math.abs(by - ay)) / cell * 2)); let last = -1; for (let k = 0; k <= n; k++) { const c = key(Math.floor((ax + (bx - ax) * k / n) / cell), Math.floor((ay + (by - ay) * k / n) / cell)); if (c === last) continue; last = c; let a = grid.get(c); if (!a) grid.set(c, a = []); if (a[a.length - 1] !== s) a.push(s); } } });
  const cut = (s: number, t: number, x: number, y: number) => { let a = cuts.get(s); if (!a) cuts.set(s, a = []); a.push({ t, x, y }); };
  // loose ends onto a neighbouring line
  const ends = new Map<number, number>(); lines.forEach((l, li) => { for (const e of [0, l.p.length - 2]) { const x = l.p[e], y = l.p[e + 1], cx = Math.floor(x / cell), cy = Math.floor(y / cell); let best = tol, bs = -1, bt = 0; const seen = new Set<number>();
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const s of grid.get(key(cx + i, cy + j)) ?? []) { if (seen.has(s)) continue; seen.add(s); const q = segs[s]; if (q.l === li) continue; const p = lines[q.l].p, ax = p[q.i], ay = p[q.i + 1], dx = p[q.i + 2] - ax, dy = p[q.i + 3] - ay, L = dx * dx + dy * dy; if (!L) continue; const t = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / L)), d = Math.hypot(ax + dx * t - x, ay + dy * t - y); if (d < best) { best = d; bs = s; bt = t; } }
    if (bs >= 0) { cut(bs, bt, x, y); ends.set(li * 2 + (e ? 1 : 0), 1); } } });
  // plain crossings on the same level
  const done = new Set<number>(), M = segs.length;
  for (const a of grid.values()) for (let i = 0; i < a.length; i++) for (let j = i + 1; j < a.length; j++) {
    const s = segs[a[i]], r = segs[a[j]]; if (s.l === r.l) continue; const A = lines[s.l], B = lines[r.l]; if (A.deck !== B.deck || A.cls === 'motorway' || B.cls === 'motorway' || A.kind || B.kind) continue;
    const k = Math.min(a[i], a[j]) * M + Math.max(a[i], a[j]); if (done.has(k)) continue; done.add(k);
    const p = A.p, q = B.p, ax = p[s.i], ay = p[s.i + 1], rx = p[s.i + 2] - ax, ry = p[s.i + 3] - ay, cx = q[r.i], cy = q[r.i + 1], sx = q[r.i + 2] - cx, sy = q[r.i + 3] - cy, den = rx * sy - ry * sx; if (!den) continue;
    const t = ((cx - ax) * sy - (cy - ay) * sx) / den, u = ((cx - ax) * ry - (cy - ay) * rx) / den; if (t < 0 || t > 1 || u < 0 || u > 1) continue; const X = ax + rx * t, Y = ay + ry * t; cut(a[i], t, X, Y); cut(a[j], u, X, Y);
  }
  segs.forEach((s, i) => { const l = lines[s.l], p = l.p; let a = g.node(p[s.i], p[s.i + 1]); for (const c of (cuts.get(i) ?? []).sort((m, n) => m.t - n.t)) { const b = g.node(c.x, c.y); g.edge(a, b, l.kmh, l.one, l.kind); a = b; } g.edge(a, g.node(p[s.i + 2], p[s.i + 3]), l.kmh, l.one, l.kind); });
  return g;
}

/** Splits a graph into its connected parts, so a route never starts on an isolated scrap of road. */
function parts(g: Graph) { const n = g.x.length, id = new Int32Array(n).fill(-1), size: number[] = []; const und: number[][] = Array.from({ length: n }, () => []); for (let a = 0; a < n; a++) for (let e = g.head[a]; e >= 0; e = g.next[e]) { und[a].push(g.to[e]); und[g.to[e]].push(a); } for (let s = 0; s < n; s++) { if (id[s] >= 0) continue; const c = size.length, st = [s]; id[s] = c; let k = 0; while (st.length) { const a = st.pop()!; k++; for (const b of und[a]) if (id[b] < 0) { id[b] = c; st.push(b); } } size.push(k); } return { id, size }; }
/** Nearest nodes to a place, best first. */
function nearest(g: Graph, p: LngLat, max: number, k = 24) { const x = mx(p[0]), y = my(p[1]), s = EARTH * Math.cos(p[1] * RAD), out: { n: number; d: number }[] = []; let worst = max; for (let i = 0; i < g.x.length; i++) { const d = Math.hypot(g.x[i] - x, g.y[i] - y) * s; if (d >= worst) continue; out.push({ n: i, d }); if (out.length > k * 4) { out.sort((a, b) => a.d - b.d); out.length = k; worst = out[k - 1].d; } } return out.sort((a, b) => a.d - b.d).slice(0, k); }

/** Seconds lost waiting for a ferry, so a bridge wins wherever there is one. */
const BOARD = 1800;
/** A* on travel time. Starting and ending off the road costs walking time, so the nearest sensible road wins. */
function search(g: Graph, A: { n: number; d: number }[], B: { n: number; d: number }[], mode: RoadMode) {
  const n = g.x.length, dist = new Float64Array(n).fill(Infinity), via = new Int32Array(n).fill(-1), from = new Int32Array(n).fill(-1), done = new Uint8Array(n), goal = new Map(B.map(b => [b.n, b.d])), top = Math.max(...Object.values(SPEED[mode])) * 1.1 / 3.6, off = mode === 'foot' ? 1 : mode === 'rail' ? .6 : 2.2;
  const bx = B.reduce((s, b) => s + g.x[b.n], 0) / B.length, by = B.reduce((s, b) => s + g.y[b.n], 0) / B.length, cos = Math.min(Math.cos(ll(0, by)[1] * RAD), ...A.map(a => Math.cos(ll(0, g.y[a.n])[1] * RAD))), slack = Math.max(...B.map(b => Math.hypot(g.x[b.n] - bx, g.y[b.n] - by))), h = (i: number) => Math.max(0, Math.hypot(g.x[i] - bx, g.y[i] - by) - slack) * EARTH * cos * .98 / top;
  // binary heap of node ids ordered by estimated total
  const heap: number[] = [], pri: number[] = []; const push = (i: number, p: number) => { let c = heap.length; heap.push(i); pri.push(p); while (c) { const u = (c - 1) >> 1; if (pri[u] <= p) break; heap[c] = heap[u]; pri[c] = pri[u]; c = u; } heap[c] = i; pri[c] = p; };
  const pop = () => { const r = heap[0], i = heap.pop()!, p = pri.pop()!; if (heap.length) { let c = 0; for (;;) { let l = c * 2 + 1; if (l >= heap.length) break; if (l + 1 < heap.length && pri[l + 1] < pri[l]) l++; if (pri[l] >= p) break; heap[c] = heap[l]; pri[c] = pri[l]; c = l; } heap[c] = i; pri[c] = p; } return r; };
  for (const a of A) { const s = a.d / off; if (s < dist[a.n]) { dist[a.n] = s; push(a.n, s + h(a.n)); } }
  let best = Infinity, end = -1;
  while (heap.length) { if (pri[0] >= best) break; const a = pop(); if (done[a]) continue; done[a] = 1; const gd = goal.get(a); if (gd !== undefined && dist[a] + gd / off < best) { best = dist[a] + gd / off; end = a; } for (let e = g.head[a]; e >= 0; e = g.next[e]) { const b = g.to[e], board = g.kind[e] && !(via[a] >= 0 && g.kind[via[a]]) ? BOARD : 0, d = dist[a] + g.sec[e] + board; if (d < dist[b]) { dist[b] = d; from[b] = a; via[b] = e; push(b, d + h(b)); } } }
  if (end < 0) return null; const ids: number[] = []; let m = 0, s = 0, ferry = false; for (let i = end; i >= 0; i = from[i]) { ids.push(i); if (via[i] >= 0) { m += g.len[via[i]]; s += g.sec[via[i]]; if (g.kind[via[i]]) { ferry = true; if (!(via[from[i]] >= 0 && g.kind[via[from[i]]])) s += BOARD; } } } ids.reverse();
  return { path: ids.map(i => ll(g.x[i], g.y[i])), meters: m, seconds: s, ferry };
}

type T3 = [number, number, number];
/** Tiles inside an ellipse around both ends. */
function ellipse(a: LngLat, b: LngLat, z: number, widen: number, floor: number): T3[] { const n = 2 ** z, ax = mx(a[0]) * n, ay = my(a[1]) * n, bx = mx(b[0]) * n, by = my(b[1]) * n, d = Math.hypot(ax - bx, ay - by), lim = Math.max(d * widen, d + floor), r = lim / 2 + 1, cx = (ax + bx) / 2, cy = (ay + by) / 2, out: T3[] = []; for (let x = Math.floor(cx - r); x <= cx + r; x++) for (let y = Math.max(0, Math.floor(cy - r)); y <= Math.min(n - 1, cy + r); y++) { const px = Math.min(Math.max(ax, x), x + 1), py = Math.min(Math.max(ay, y), y + 1), qx = Math.min(Math.max(bx, x), x + 1), qy = Math.min(Math.max(by, y), y + 1); if (Math.hypot(px - ax, py - ay) + Math.hypot(qx - bx, qy - by) <= lim + 1 || (ax >= x && ax < x + 1 && ay >= y && ay < y + 1)) out.push([z, x, y]); } return out; }
/** Tiles a path runs through, plus those it nearly touches. */
function along(path: LngLat[], z: number, pad: number): T3[] { const n = 2 ** z, s = new Map<string, T3>(), put = (x: number, y: number) => { for (const i of [-pad, pad]) for (const j of [-pad, pad]) { const a = Math.floor(x + i), b = Math.floor(y + j); s.set(a + '/' + b, [z, a, b]); } }; for (let i = 1; i < path.length; i++) { const x0 = mx(path[i - 1][0]) * n, y0 = my(path[i - 1][1]) * n, x1 = mx(path[i][0]) * n, y1 = my(path[i][1]) * n, k = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 4)); for (let j = 0; j <= k; j++) put(x0 + (x1 - x0) * j / k, y0 + (y1 - y0) * j / k); } return [...s.values()]; }
/** Point `m` metres along a path, and the index before it. */
function cutAt(path: LngLat[], m: number) { let d = 0; for (let i = 1; i < path.length; i++) { const s = metres(path[i - 1], path[i]); if (d + s >= m) return i; d += s; } return path.length - 1; }

/** Removes points that change the line by less than `tol` metres. */
export function thin(p: LngLat[], tol: number): LngLat[] { if (p.length < 3) return p; const keep = new Uint8Array(p.length), st: [number, number][] = [[0, p.length - 1]]; keep[0] = keep[p.length - 1] = 1; while (st.length) { const [a, b] = st.pop()!, c = Math.cos(p[a][1] * RAD) * 111195, ax = p[a][0] * c, ay = p[a][1] * 111195, dx = p[b][0] * c - ax, dy = p[b][1] * 111195 - ay, L = dx * dx + dy * dy; let w = tol, k = -1; for (let i = a + 1; i < b; i++) { const x = p[i][0] * c - ax, y = p[i][1] * 111195 - ay, t = L ? Math.min(1, Math.max(0, (x * dx + y * dy) / L)) : 0, d = Math.hypot(x - dx * t, y - dy * t); if (d > w) { w = d; k = i; } } if (k > 0) { keep[k] = 1; st.push([a, k], [k, b]); } } return p.filter((_, i) => keep[i]); }

export async function findRoad(a: LngLat, b: LngLat, mode: RoadMode, get: TileGetter, on: (stage: string, f: number) => void = () => {}, signal?: AbortSignal): Promise<RoadResult> {
  const t0 = Date.now(), d = metres(a, b), st: RoadStats = { tiles: 0, bytes: 0, nodes: 0, edges: 0, ms: 0, detail: 14 };
  if (d > (mode === 'car' || mode === 'rail' ? 4e6 : mode === 'bike' ? 6e5 : 1.2e5)) throw new RouteError('long', mode === 'car' || mode === 'rail' ? 'This trip is longer than 4,000 km. Add a stop in between.' : mode === 'bike' ? 'Bicycle routes work up to 600 km between stops. Add a stop in between.' : 'Walking routes work up to 120 km between stops. Add a stop in between.');
  const run = async (tiles: T3[], from: LngLat, to: LngLat, stage: string, snap: number) => {
    const lines: Line[] = []; let i = 0, ok = 0, bad = 0;
    await Promise.all(Array.from({ length: 6 }, async () => { while (i < tiles.length) { const [z, x, y] = tiles[i++]; signal?.throwIfAborted(); let buf: ArrayBuffer | null = null; try { buf = await get(z, x, y, signal); } catch (e) { signal?.throwIfAborted(); bad++; continue; } ok++; st.tiles++; if (buf) { st.bytes += buf.byteLength; readTile(buf, z, x, y, mode, lines); } on(stage, (ok + bad) / tiles.length); } }));
    if (bad && bad > tiles.length * .1) throw new RouteError('offline', 'The road data could not be downloaded. Check the connection and try again.');
    if (!lines.length) return null; const g = build(lines, tiles[0][0]); st.nodes = Math.max(st.nodes, g.x.length); st.edges = Math.max(st.edges, g.to.length);
    const pt = parts(g), big = (l: { n: number; d: number }[]) => l.filter(q => pt.size[pt.id[q.n]] > 40), A = big(nearest(g, from, snap, 60)), B = big(nearest(g, to, snap, 60)); if (!A.length || !B.length) return null;
    return { r: search(g, A, B, mode), da: A[0].d, db: B[0].d };
  };
  // ---- the way, on main roads
  const minorZ = mode === 'car' ? 12 : 13; let guide: LngLat[] | null = null;
  if (d > 9000) {
    const gz = d < 5e4 ? minorZ - (mode === 'car' ? 0 : 1) : d < 1.6e5 ? 11 : d < 5e5 ? 9 : d < 1.4e6 ? 8 : 7, snap = d < 5e4 ? 3000 : d < 1.6e5 ? 8000 : 3e4;
    for (const [w, f] of [[1.15, 1.2], [1.5, 3], [2.2, 5]]) { const r = await run(ellipse(a, b, gz, w, f), a, b, 'Finding the way', snap); if (r?.r) { guide = r.r.path; break; } }
    if (!guide) throw new RouteError('none', mode === 'rail' ? 'No connected railway was found between these places on the map.' : 'No connected road was found between these places. They may be on different islands, or the roads may not be mapped.');
  }
  // ---- the same way in detail
  const fine = async (g: LngLat[] | null, from: LngLat, to: LngLat, z: number, label: string) => { for (const pad of g ? [.3, 1, 2] : [0, 1, 2]) { const tiles = g ? along([from, ...g, to], z, pad) : ellipse(from, to, z, 1.3 + pad * .5, 1 + pad * 1.5); const r = await run(tiles, from, to, label, 2500); if (r?.r) return { ...r.r, da: r.da, db: r.db }; } return null; };
  let path: LngLat[], meters: number, seconds: number, ferry: boolean, snapped: [number, number];
  const glen = guide ? guide.reduce((s, p, i) => i ? s + metres(guide![i - 1], p) : 0, 0) : 0;
  if (!guide || glen < 7e4) { const r = await fine(guide, a, b, 14, 'Following the road'); if (!r) throw new RouteError('none', 'No connected road was found between these places.'); ({ path, meters, seconds, ferry } = r); snapped = [r.da, r.db]; }
  else {
    // towns at both ends in full detail, the long middle in a lighter one
    const z = st.detail = glen < 3e5 ? 12 : 11, i = cutAt(guide, 7000), rev = [...guide].reverse(), j = guide.length - 1 - cutAt(rev, 7000);
    const mid = await fine(guide.slice(Math.max(0, i - 1), j + 2), guide[i], guide[j], z, 'Following the road'); if (!mid) throw new RouteError('none', 'The road could not be followed all the way.');
    const m0 = mid.path[0], m1 = mid.path[mid.path.length - 1], s = await fine(guide.slice(0, i + 1), a, m0, 14, 'Leaving town'), e = await fine(guide.slice(j), m1, b, 14, 'Arriving'); if (!s || !e) throw new RouteError('none', 'No road connects one of these places to the main road.');
    path = [...s.path, ...mid.path, ...e.path]; meters = s.meters + mid.meters + e.meters; seconds = s.seconds + mid.seconds + e.seconds; ferry = s.ferry || mid.ferry || e.ferry; snapped = [s.da, e.db];
  }
  path = thin(path.filter((p, i) => !i || metres(path[i - 1], p) > .3), glen > 3e5 ? 12 : glen > 7e4 ? 6 : 1.5).map(p => [Math.round(p[0] * 1e6) / 1e6, Math.round(p[1] * 1e6) / 1e6]);
  st.ms = Date.now() - t0; return { path, meters, seconds, stats: st, snapped, ferry };
}
