/* Where a route runs and where its traveller is at any moment. Everything here is worked out from the saved line, so playback never asks for a route. */
import { RE, angle, bezier, slerp } from './camera';
import { ease, sampleNum, setKey } from './anim';
import type { Leg, LngLat, RouteLayer, Scene, Track, Transport } from './types';
import { clamp, lifeDur, lifeStart } from './types';

export const TRANSPORT: { id: Transport; name: string; mode: 'air' | 'road' | 'rail' | 'sea' }[] = [
  { id: 'plane', name: 'Plane', mode: 'air' }, { id: 'car', name: 'Car', mode: 'road' }, { id: 'bus', name: 'Bus', mode: 'road' }, { id: 'moto', name: 'Motorcycle', mode: 'road' },
  { id: 'bike', name: 'Bicycle', mode: 'road' }, { id: 'walk', name: 'On foot', mode: 'road' }, { id: 'train', name: 'Train', mode: 'rail' }, { id: 'ship', name: 'Ship', mode: 'sea' }];
export const travelMode = (t: Transport) => TRANSPORT.find(x => x.id === t)!.mode;

export interface Part { pts: LngLat[]; cum: number[]; total: number; arc: boolean; leg?: Leg; lod: Map<number, Int32Array> }
export interface Path { parts: Part[]; /** Share of the progress at which each part starts, with 1 at the end. */ at: number[]; total: number }
const cache = new WeakMap<object, { path: any; legs: any; mode: string; r: Path }>();
const part = (pts: LngLat[], arc: boolean, leg?: Leg): Part => { const cum = [0]; for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + angle(pts[i - 1], pts[i])); return { pts, cum, total: cum[cum.length - 1] || 0, arc, leg, lod: new Map() }; };
export function arcLine(a: LngLat, b: LngLat): LngLat[] { const n = clamp(Math.ceil(angle(a, b) * 180), 48, 220); return Array.from({ length: n + 1 }, (_, j) => slerp(a, b, j / n)); }
/** The line of one part. A road that has not been found has no line at all, rather than a made-up straight one. */
export function legLine(l: Pick<RouteLayer, 'pts'>, i: number, g: Leg): LngLat[] {
  const a: LngLat = [l.pts[i].lng, l.pts[i].lat], b: LngLat = [l.pts[i + 1].lng, l.pts[i + 1].lat]; if (g.path?.length) return g.path;
  if (g.src === 'flight' || g.src === 'drawn') { const s = [a, ...(g.via ?? []), b], out: LngLat[] = []; for (let k = 1; k < s.length; k++) { const q = arcLine(s[k - 1], s[k]); out.push(...(k > 1 ? q.slice(1) : q)); } return out; } return [];
}
export function routePath(l: RouteLayer): Path {
  const hit = cache.get(l.pts); if (hit && hit.path === l.path && hit.legs === l.legs && hit.mode === l.mode) return hit.r; let r: Path;
  if (l.legs) { const parts = l.legs.map((g, i) => part(legLine(l, i, g), g.src === 'flight', g)), n = parts.length || 1; r = { parts, at: [...parts.map((_, i) => i / n), 1], total: parts.reduce((a, p) => a + p.total, 0) }; }
  else {
    const P = l.pts.map(p => [p.lng, p.lat] as LngLat), parts = l.path?.length ? [part(l.path, false)] : P.length < 2 ? [part(P, false)] : P.slice(1).map((b, i) => part(arcLine(P[i], b), l.mode === 'arc')), total = parts.reduce((a, p) => a + p.total, 0) || 1e-9;
    let d = 0; r = { parts, at: [...parts.map(p => { const a = d / total; d += p.total; return a; }), 1], total };
  }
  cache.set(l.pts, { path: l.path, legs: l.legs, mode: l.mode, r }); return r;
}
/** Which part the traveller is on at progress f, and how far along it. */
export function locate(r: Path, f: number) { f = clamp(f, 0, 1); let i = 0; while (i < r.parts.length - 1 && f >= r.at[i + 1]) i++; const w = r.at[i + 1] - r.at[i]; return { i, d: (w > 0 ? clamp((f - r.at[i]) / w, 0, 1) : 1) * (r.parts[i]?.total ?? 0) }; }
export function along(p: Part, d: number): LngLat { if (p.pts.length < 2) return p.pts[0]; d = clamp(d, 0, p.total); let a = 0, b = p.cum.length - 1; while (b - a > 1) { const m = (a + b) >> 1; if (p.cum[m] <= d) a = m; else b = m; } return slerp(p.pts[a], p.pts[b], (d - p.cum[a]) / Math.max(1e-12, p.cum[b] - p.cum[a])); }
export function arcHeight(p: Part, d: number, h: number) { if (!p.arc || p.total <= 0) return 0; const u = clamp(d / p.total, 0, 1); return 4 * u * (1 - u) * p.total * RE * h * .5; }
export function routeAt(l: RouteLayer, f: number): { p: LngLat; h: number; i: number; d: number } {
  const r = routePath(l), { i, d } = locate(r, f), q = r.parts[i], s = l.pts[i] ?? l.pts[0]; if (!q || q.pts.length < 2) return { p: q?.pts[0] ?? [s?.lng ?? 0, s?.lat ?? 0], h: 0, i, d: 0 };
  return { p: along(q, d), h: arcHeight(q, d, q.leg?.height ?? l.height), i, d };
}
/** The point `m` radians away along the route, crossing from one part into the next. */
export function ahead(l: RouteLayer, i: number, d: number, m: number): { p: LngLat; h: number } | null {
  const r = routePath(l); let x = d + m; while (r.parts[i]) { const q = r.parts[i]; if (q.pts.length > 1) { if (x < 0 && i > 0 && r.parts[i - 1].pts.length > 1) { i--; x += r.parts[i].total; continue; } if (x > q.total && r.parts[i + 1]?.pts.length > 1) { x -= q.total; i++; continue; } x = clamp(x, 0, q.total); return { p: along(q, x), h: arcHeight(q, x, q.leg?.height ?? l.height) }; } return null; } return null;
}
/** Indices worth drawing when one pixel covers `m` metres. */
export function lod(p: Part, m: number): Int32Array {
  const k = Math.max(0, Math.floor(Math.log2(Math.max(1, m)))), n = p.pts.length; let r = p.lod.get(k); if (r) return r; if (n < 200 || k === 0) { r = Int32Array.from({ length: n }, (_, i) => i); p.lod.set(k, r); return r; }
  const tol = 2 ** k * .4, keep = new Uint8Array(n), st: [number, number][] = [[0, n - 1]]; keep[0] = keep[n - 1] = 1;
  while (st.length) { const [a, b] = st.pop()!, c = Math.cos(p.pts[a][1] * Math.PI / 180) * 111195, dx = (p.pts[b][0] - p.pts[a][0]) * c, dy = (p.pts[b][1] - p.pts[a][1]) * 111195, L = dx * dx + dy * dy; let w = tol, z = -1; for (let i = a + 1; i < b; i++) { const x = (p.pts[i][0] - p.pts[a][0]) * c, y = (p.pts[i][1] - p.pts[a][1]) * 111195, t = L ? clamp((x * dx + y * dy) / L, 0, 1) : 0, d = Math.hypot(x - dx * t, y - dy * t); if (d > w) { w = d; z = i; } } if (z > 0) { keep[z] = 1; st.push([a, z], [z, b]); } }
  r = Int32Array.from([...keep.keys()].filter(i => keep[i])); p.lod.set(k, r); return r;
}

// ---------- timing
/** A speed ramp brings its own slow ends, so under it the drawing runs evenly. */
export const drawOn = (l: RouteLayer, local: number) => { if (l.inAnim !== 'draw') return 1; const u = clamp(local / Math.max(.01, l.inDur), 0, 1); return l.fx?.some(x => x.k === 'ramp' && !x.off) ? u : bezier([.45, .05, .3, 1], u); };
/** 0 to 1 along the whole route at scene time t. */
export const progressAt = (l: RouteLayer, t: number) => l.anim?.progress ? clamp(sampleNum(l.anim.progress, t), 0, 1) : l.progress ?? drawOn(l, t - lifeStart(l));
export interface LegTime { from: number; to: number; dur: number; wait: number }
/** When each part starts and ends, read from the progress keyframes, so edits made on the timeline count too. */
export function legTimes(l: RouteLayer): LegTime[] {
  const n = l.legs?.length ?? 0, k = l.anim?.progress?.keys ?? [], out: LegTime[] = []; let last = lifeStart(l);
  for (let i = 0; i < n; i++) { const a = i / n + 1e-5, b = (i + 1) / n - 1e-5; let from = last, to = last; for (const q of k) if (q.v <= a) from = Math.max(from, q.t); const hit = k.find(q => q.v >= b && q.t >= from); to = hit ? hit.t : Math.max(from, k[k.length - 1]?.t ?? from); out.push({ from, to, dur: to - from, wait: from - last }); last = to; } return out;
}
/** Writes the progress keyframes from the wished durations and pauses of each part. */
export function timeLegs(l: RouteLayer) {
  const n = l.legs!.length, tr: Track = { base: 0, keys: [] }; let t = lifeStart(l); l.legs!.forEach((g, i) => { t += g.wait; const a = setKey(tr, t, i / n); tr.keys.find(k => k.id === a)!.e = g.ease ?? ease('easy'); t += g.dur; const b = setKey(tr, t, (i + 1) / n); tr.keys.find(k => k.id === b)!.e = ease('linear'); });
  l.anim = { ...l.anim, progress: tr }; l.inAnim = 'none'; l.inDur = .3; return t;
}
export const journeyEnd = (l: RouteLayer) => l.anim?.progress?.keys.at(-1)?.t ?? lifeStart(l) + lifeDur(l);
/** Changes how long one part or the pause before it lasts. Hand-made keyframes inside it are stretched, later ones move along. */
export function setLegTime(s: Scene, l: RouteLayer, i: number, x: { dur?: number; wait?: number }) {
  const T = legTimes(l)[i]; if (!T) return; const g = l.legs![i], w = x.wait === undefined ? T.wait : Math.max(0, x.wait), d = x.dur === undefined ? T.dur : Math.max(.2, x.dur), a0 = T.from - T.wait, dw = w - T.wait, dd = d - T.dur; g.wait = w; g.dur = d;
  const map = (t: number) => t <= a0 + 1e-6 ? t : t <= T.from + 1e-6 ? (T.wait > 1e-6 ? a0 + (t - a0) / T.wait * w : t + dw) : t <= T.to + 1e-6 ? a0 + w + (T.dur > 1e-6 ? (t - T.from) / T.dur * d : 0) : t + dw + dd;
  // a pause needs its own keyframe on both sides
  if (T.wait < 1e-6 && w > 0 && i > 0) { const k = l.anim!.progress.keys, q = k.find(k => Math.abs(k.t - T.from) < 1e-4); for (const z of k) if (z.t > T.from + 1e-4) z.t = map(z.t); if (q) { const e = q.e; q.e = ease('linear'); const id = setKey(l.anim!.progress, a0 + w, q.v); l.anim!.progress.keys.find(k => k.id === id)!.e = e; } }
  else for (const k of l.anim!.progress.keys) k.t = map(k.t);
  for (const [n, tr] of Object.entries(l.anim!)) if (n !== 'progress') for (const k of tr.keys) k.t = map(k.t);
  // the camera follows the same change when it was made for this journey
  if (s.cam.auto === l.id) for (const c of ['pos', 'zoom', 'bearing', 'pitch', 'roll'] as const) for (const k of s.cam[c].keys) k.t = map(k.t);
  l.dur = Math.max(.5, l.dur + dw + dd); const need = Math.round((l.start + l.dur) * 100) / 100; if (need > s.dur || Math.abs(s.dur - (need - dw - dd)) < .05) s.dur = need;
}
export const legMeters = (l: RouteLayer, i: number) => l.legs?.[i].meters ?? (routePath(l).parts[i]?.total ?? 0) * RE;
/** When the traveller reaches the last stop. */
export const arrival = (l: RouteLayer) => l.anim?.progress ? l.anim.progress.keys.at(-1)?.t ?? lifeStart(l) : l.inAnim === 'draw' ? lifeStart(l) + l.inDur : lifeStart(l);
