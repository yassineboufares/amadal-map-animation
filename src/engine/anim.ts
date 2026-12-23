/* Keyframes and curves. The preview, the graph editor and the exporter all evaluate motion here. */
import type { Ease, Key, Track } from './types';
import { uid } from './types';

const B = (p: [number, number, number, number]): Ease => ({ k: 'bezier', p });
export const EASES: { id: string; name: string; e: Ease }[] = [
  { id: 'linear', name: 'Linear', e: B([0, 0, 1, 1]) },
  { id: 'in', name: 'Ease in', e: B([.42, 0, 1, 1]) },
  { id: 'out', name: 'Ease out', e: B([0, 0, .58, 1]) },
  { id: 'inout', name: 'Ease in out', e: B([.42, 0, .58, 1]) },
  { id: 'easy', name: 'Easy ease', e: B([.333, 0, .667, 1]) },
  { id: 'cinematic', name: 'Smooth cinematic', e: B([.6, 0, .12, 1]) },
  { id: 'through', name: 'Pass through', e: { k: 'smooth' } },
  { id: 'hold', name: 'Hold', e: { k: 'hold' } },
];
export const copyEase = (e: Ease): Ease => e.k === 'bezier' ? { k: 'bezier', p: [...e.p] } : e.k === 'free' ? { k: 'free', o: [...e.o], i: [...e.i] } : { k: e.k };
export const ease = (id: string): Ease => copyEase(EASES.find(x => x.id === id)!.e);
export function easeId(e: Ease) {
  if (e.k === 'free') return 'custom'; if (e.k !== 'bezier') return e.k === 'smooth' ? 'through' : 'hold';
  return EASES.find(x => x.e.k === 'bezier' && x.e.p.every((n, i) => Math.abs(n - e.p[i]) < .005))?.id ?? 'custom';
}
const cubic = (a: number, b: number, s: number) => ((1 - 3 * b + 3 * a) * s + (3 * b - 6 * a)) * s * s + 3 * a * s;
/** Where along a 0..1 curve time x falls. */
function solve(x1: number, x2: number, x: number) { let lo = 0, hi = 1, s = x; for (let i = 0; i < 40; i++) { const v = cubic(x1, x2, s); if (Math.abs(v - x) < 1e-9) break; if (v < x) lo = s; else hi = s; s = (lo + hi) / 2; } return s; }
export function bezier([x1, y1, x2, y2]: number[], x: number) { if (x <= 0) return 0; if (x >= 1) return 1; return cubic(y1, y2, solve(x1, x2, x)); }

/** Change from the first key, `u` of the way (0..1) through a segment lasting `dt` and moving by `dv`. */
function change(e: Ease, dt: number, dv: number, u: number) {
  if (e.k === 'hold') return u >= 1 ? dv : 0; if (e.k === 'smooth') return dv * u;
  if (e.k === 'bezier') return dv * bezier(e.p, u);
  if (u <= 0) return 0; if (u >= 1) return dv; const s = solve(e.o[0], 1 - e.i[0], u), a = e.o[1] * e.o[0] * dt, b = dv - e.i[1] * e.i[0] * dt, r = 1 - s;
  return 3 * r * r * s * a + 3 * r * s * s * b + s * s * s * dv;
}
export const segCurve = (e: Ease, dt: number, dv: number, u: number) => change(e, dt, dv, u) / dv;

/** Any curve written as influence and speed, which is how both graphs edit it. */
export function toFree(e: Ease, dt: number, dv: number): Extract<Ease, { k: 'free' }> {
  if (e.k === 'free') return { k: 'free', o: [...e.o], i: [...e.i] }; const v = dv / dt; if (e.k !== 'bezier') return { k: 'free', o: [1 / 3, v], i: [1 / 3, v] };
  const [x1, y1, x2, y2] = e.p, flatO = x1 < .001 && Math.abs(y1) < .001, flatI = 1 - x2 < .001 && Math.abs(1 - y2) < .001;
  if (flatO && flatI) return { k: 'free', o: [1 / 3, v], i: [1 / 3, v] };   // a straight line
  // a handle resting on its key has no length, so it takes a short one along the curve
  return { k: 'free', o: flatO ? [.02, slopeAt(e, dt, dv, 0)] : [Math.max(.001, x1), y1 / Math.max(.001, x1) * v], i: flatI ? [.02, slopeAt(e, dt, dv, 1)] : [Math.max(.001, 1 - x2), (1 - y2) / Math.max(.001, 1 - x2) * v] };
}
const slopeAt = (e: Ease, dt: number, dv: number, u: number) => { const h = 1e-3; return (u ? dv - change(e, dt, dv, 1 - h) : change(e, dt, dv, h)) / (h * dt); };
/** Slope a "pass through" key takes, limited so the curve never overshoots its keys. */
function throughSlope(k: Key[], j: number) {
  if (j <= 0 || j >= k.length - 1) return 0; const a = (k[j].v - k[j - 1].v) / (k[j].t - k[j - 1].t), b = (k[j + 1].v - k[j].v) / (k[j + 1].t - k[j].t); return a * b <= 0 ? 0 : 2 * a * b / (a + b);
}
export function segAt<V>(k: Key<V>[], t: number) { let a = 0, b = k.length - 1; while (b - a > 1) { const m = (a + b) >> 1; if (k[m].t <= t) a = m; else b = m; } return a; }
export function sampleNum(tr: Track, t: number): number {
  const k = tr.keys; if (!k.length) return tr.base; if (t <= k[0].t || k.length === 1) return k[0].v; if (t >= k[k.length - 1].t) return k[k.length - 1].v;
  const i = segAt(k, t), a = k[i], b = k[i + 1], dt = b.t - a.t, u = (t - a.t) / dt;
  if (a.e.k === 'smooth') { const m0 = throughSlope(k, i) * dt, m1 = throughSlope(k, i + 1) * dt, u2 = u * u, u3 = u2 * u; return (2 * u3 - 3 * u2 + 1) * a.v + (u3 - 2 * u2 + u) * m0 + (3 * u2 - 2 * u3) * b.v + (u3 - u2) * m1; }
  return a.v + change(a.e, dt, b.v - a.v, u);
}
/** The curve leaving key i, in influence and speed, with "pass through" resolved. */
export function freeOf(k: Key[], i: number) { const a = k[i], b = k[i + 1]; if (a.e.k === 'smooth') return { k: 'free' as const, o: [1 / 3, throughSlope(k, i)] as [number, number], i: [1 / 3, throughSlope(k, i + 1)] as [number, number] }; return toFree(a.e, b.t - a.t, b.v - a.v); }
/** Rate of change, measured on the real curve. `side` picks which side of a key to read. */
export function speed(f: (t: number) => number, t: number, h = 1 / 2000) { return (f(t + h) - f(t - h)) / (2 * h); }

/** Colours travel as whole numbers (0xRRGGBB) and blend channel by channel. */
export const hexNum = (h: string) => parseInt(h.slice(1), 16) || 0, numHex = (n: number) => '#' + Math.round(n).toString(16).padStart(6, '0');
export function sampleColor(tr: Track, t: number): string {
  const k = tr.keys; if (!k.length) return numHex(tr.base); if (t <= k[0].t || k.length === 1) return numHex(k[0].v); if (t >= k[k.length - 1].t) return numHex(k[k.length - 1].v);
  const i = segAt(k, t), a = k[i], b = k[i + 1], f = Math.min(1, Math.max(0, change(a.e, b.t - a.t, 1, (t - a.t) / (b.t - a.t)))), m = (s: number) => { const x = a.v >> s & 255, y = b.v >> s & 255; return Math.round(x + (y - x) * f) << s; };
  return numHex(m(16) | m(8) | m(0));
}

// ---------- editing
export function setKey(tr: Track<any>, t: number, v: any, e: Ease = ease('inout')): string {
  const i = tr.keys.findIndex(k => Math.abs(k.t - t) < 1 / 125); if (i >= 0) { tr.keys[i].v = v; return tr.keys[i].id; }
  const before = [...tr.keys].reverse().find(k => k.t < t), id = uid(); let ne = before ? copyEase(before.e) : e; if (ne.k === 'free') ne = ease('inout');
  tr.keys.push({ id, t, v, e: ne }); tr.keys.sort((a, b) => a.t - b.t); return id;
}
/** Removes keys. The last one to go leaves its value behind. */
export function dropKeys(tr: Track<any>, ids: Set<string>) { const left = tr.keys.filter(k => !ids.has(k.id)); if (!left.length && tr.keys.length) tr.base = tr.keys[0].v; tr.keys = left; }
/** The same motion backwards: keys swap places in time and every curve is mirrored. */
export function reverseKeys(tr: Track<any>, ids: Set<string>) {
  const at = tr.keys.map((k, i) => ids.has(k.id) ? i : -1).filter(i => i >= 0); if (at.length < 2) return; const pick = at.map(i => tr.keys[i]), a = pick[0].t, b = pick[pick.length - 1].t, lastE = pick[pick.length - 1].e;
  const flip = (e: Ease): Ease => e.k === 'bezier' ? { k: 'bezier', p: [1 - e.p[2], 1 - e.p[3], 1 - e.p[0], 1 - e.p[1]] } : e.k === 'free' ? { k: 'free', o: [e.i[0], -e.i[1]], i: [e.o[0], -e.o[1]] } : copyEase(e);
  const n = pick.length, es = pick.map(k => k.e); pick.forEach((k, i) => { k.t = a + b - k.t; k.e = i > 0 ? flip(es[i - 1]) : lastE; }); void n; tr.keys.sort((x, y) => x.t - y.t);
}
/** Stretches or squeezes the time between keys around `pivot`. Speeds follow, so the shape stays the same. */
export function scaleKeys(tr: Track<any>, ids: Set<string>, pivot: number, f: number, max: number) { for (const k of tr.keys) if (ids.has(k.id)) { k.t = Math.min(max, Math.max(0, pivot + (k.t - pivot) * f)); if (k.e.k === 'free') { k.e.o[1] /= f; k.e.i[1] /= f; } } tr.keys.sort((a, b) => a.t - b.t); tr.keys = tr.keys.filter((k, i, l) => !i || k.t - l[i - 1].t > 1e-4); }
export function shiftKeys(anim: Record<string, Track> | undefined, d: number) { if (anim) for (const tr of Object.values(anim)) for (const k of tr.keys) k.t += d; }
/** Moves a handle of the curve between keys i and i + 1. The handle on the far side of the key follows, unless the key is broken. */
export function setHandle(keys: Key[], i: number, side: 'o' | 'i', influence: number, sp: number) {
  const inf = Math.min(1, Math.max(.001, influence)), e = freeOf(keys, i); e[side] = [inf, sp]; keys[i].e = e; const at = side === 'o' ? i : i + 1, other = side === 'o' ? i - 1 : i + 1;
  if (!keys[at].br && other >= 0 && other < keys.length - 1 && keys[other].e.k !== 'hold') { const q = freeOf(keys, other); q[side === 'o' ? 'i' : 'o'][1] = sp; keys[other].e = q; }
}
