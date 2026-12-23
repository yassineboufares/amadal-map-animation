import type { Cam, CameraTracks, Channel, Ease, Key, LngLat, Scene, Track } from './types';
import { CHANNELS, clamp, uid } from './types';

export const RE = 6371008.8;
export const DEG = Math.PI / 180;
export const DEFAULT_FOV = 36.87;

// ---------- easing
export const EASES: { id: string; name: string; e: Ease }[] = [
  { id: 'linear', name: 'Linear', e: { k: 'bezier', p: [0, 0, 1, 1] } },
  { id: 'in', name: 'Ease in', e: { k: 'bezier', p: [.42, 0, 1, 1] } },
  { id: 'out', name: 'Ease out', e: { k: 'bezier', p: [0, 0, .58, 1] } },
  { id: 'inout', name: 'Ease in out', e: { k: 'bezier', p: [.42, 0, .58, 1] } },
  { id: 'cinematic', name: 'Smooth cinematic', e: { k: 'bezier', p: [.6, 0, .12, 1] } },
  { id: 'through', name: 'Pass through', e: { k: 'smooth' } },
  { id: 'hold', name: 'Hold', e: { k: 'hold' } },
];
export const copyEase = (e: Ease): Ease => e.k === 'bezier' ? { k: 'bezier', p: [...e.p] } : { k: e.k };
export const ease = (id: string): Ease => copyEase(EASES.find(x => x.id === id)!.e);
export function easeId(e: Ease) {
  if (e.k !== 'bezier') return e.k === 'smooth' ? 'through' : 'hold';
  return EASES.find(x => x.e.k === 'bezier' && x.e.p.every((n, i) => Math.abs(n - e.p[i]) < .005))?.id ?? 'custom';
}
export function bezier([x1, y1, x2, y2]: number[], x: number) {
  if (x <= 0) return 0; if (x >= 1) return 1;
  const f = (a: number, b: number, s: number) => ((1 - 3 * b + 3 * a) * s + (3 * b - 6 * a)) * s * s + 3 * a * s;
  let lo = 0, hi = 1, s = x;
  for (let i = 0; i < 24; i++) { const v = f(x1, x2, s); if (Math.abs(v - x) < 1e-6) break; if (v < x) lo = s; else hi = s; s = (lo + hi) / 2; }
  return f(y1, y2, s);
}

// ---------- positions
export const vec = (lng: number, lat: number): [number, number, number] => { const c = Math.cos(lat * DEG); return [c * Math.cos(lng * DEG), c * Math.sin(lng * DEG), Math.sin(lat * DEG)]; };
export const wrap = (lng: number) => ((lng + 180) % 360 + 360) % 360 - 180;
export function angle(a: LngLat, b: LngLat) { const p = vec(...a), q = vec(...b); return Math.acos(clamp(p[0] * q[0] + p[1] * q[1] + p[2] * q[2], -1, 1)); }
/** Great-circle point between a and b. */
export function slerp(a: LngLat, b: LngLat, f: number): LngLat {
  const w = angle(a, b); if (w < 1e-9) return [a[0], a[1]];
  const p = vec(...a), q = vec(...b), s = Math.sin(w);
  if (s < 1e-6) return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
  const m = Math.sin((1 - f) * w) / s, n = Math.sin(f * w) / s;
  const x = p[0] * m + q[0] * n, y = p[1] * m + q[1] * n, z = p[2] * m + q[2] * n;
  return [Math.atan2(y, x) / DEG, Math.atan2(z, Math.hypot(x, y)) / DEG];
}
export function heading(a: LngLat, b: LngLat) {
  const dl = (b[0] - a[0]) * DEG, p = a[1] * DEG, q = b[1] * DEG;
  return Math.atan2(Math.sin(dl) * Math.cos(q), Math.cos(p) * Math.sin(q) - Math.sin(p) * Math.cos(q) * Math.cos(dl)) / DEG;
}

// ---------- sampling
function segment<V>(keys: Key<V>[], t: number) { let i = 0; while (i < keys.length - 2 && t >= keys[i + 1].t) i++; return i; }
/** Curve through the keys that never stops at them (Hermite, no overshoot). */
function smooth(ts: number[], vs: number[], i: number, u: number) {
  const slope = (j: number) => {
    if (j <= 0 || j >= ts.length - 1) return 0;
    const a = (vs[j] - vs[j - 1]) / (ts[j] - ts[j - 1]), b = (vs[j + 1] - vs[j]) / (ts[j + 1] - ts[j]);
    return a * b <= 0 ? 0 : 2 * a * b / (a + b);
  };
  const h = ts[i + 1] - ts[i], m0 = slope(i) * h, m1 = slope(i + 1) * h, u2 = u * u, u3 = u2 * u;
  return (2 * u3 - 3 * u2 + 1) * vs[i] + (u3 - 2 * u2 + u) * m0 + (-2 * u3 + 3 * u2) * vs[i + 1] + (u3 - u2) * m1;
}
export function sampleNum(tr: Track, t: number): number {
  const k = tr.keys; if (!k.length) return tr.base;
  if (t <= k[0].t || k.length === 1) return k[0].v; if (t >= k[k.length - 1].t) return k[k.length - 1].v;
  const i = segment(k, t), a = k[i], b = k[i + 1], u = (t - a.t) / (b.t - a.t);
  if (a.e.k === 'hold') return a.v;
  if (a.e.k === 'smooth') return smooth(k.map(x => x.t), k.map(x => x.v), i, u);
  return a.v + (b.v - a.v) * bezier(a.e.p, u);
}
export function samplePos(cam: CameraTracks, t: number): LngLat {
  const k = cam.pos.keys; if (!k.length) return cam.pos.base;
  if (t <= k[0].t || k.length === 1) return k[0].v; if (t >= k[k.length - 1].t) return k[k.length - 1].v;
  const i = segment(k, t), a = k[i], b = k[i + 1], u = (t - a.t) / (b.t - a.t);
  if (a.e.k === 'hold') return a.v;
  if (a.e.k === 'smooth') {
    const ts = k.map(x => x.t), xs: number[] = []; let last = k[0].v[0];
    for (const q of k) { last += wrap(q.v[0] - last); xs.push(last); }
    // vector form, so a bend in the path keeps its flow in both directions
    const tan = (v: number[], j: number) => j <= 0 || j >= v.length - 1 ? 0 : (v[j + 1] - v[j - 1]) / (ts[j + 1] - ts[j - 1]);
    const her = (v: number[]) => { const h = b.t - a.t, u2 = u * u, u3 = u2 * u; return (2 * u3 - 3 * u2 + 1) * v[i] + (u3 - 2 * u2 + u) * h * tan(v, i) + (-2 * u3 + 3 * u2) * v[i + 1] + (u3 - u2) * h * tan(v, i + 1); };
    return [her(xs), her(k.map(x => x.v[1]))];
  }
  let f = bezier(a.e.p, u);
  if (cam.linkPan) {
    // equal screen speed while zooming: distance covered follows the scale, not the clock
    const z0 = sampleNum(cam.zoom, a.t), z1 = sampleNum(cam.zoom, b.t), z = sampleNum(cam.zoom, t);
    if (Math.abs(z1 - z0) > .3 && z >= Math.min(z0, z1) - 1e-6 && z <= Math.max(z0, z1) + 1e-6)
      f = (2 ** (z0 - z) - 1) / (2 ** (z0 - z1) - 1);
  }
  return slerp(a.v, b.v, clamp(f, 0, 1));
}
export function sampleCam(c: CameraTracks, t: number): Cam {
  const [lng, lat] = samplePos(c, t);
  return { lng: wrap(lng), lat: clamp(lat, -84, 84), zoom: sampleNum(c.zoom, t), bearing: sampleNum(c.bearing, t), pitch: clamp(sampleNum(c.pitch, t), 0, 85), roll: sampleNum(c.roll, t), fov: c.fov };
}
/** Camera including a camera-move transition from the scene before. */
export function sceneCam(s: Scene, prev: Scene | undefined, t: number): Cam {
  const b = sampleCam(s.cam, t);
  if (s.trans.kind !== 'move' || !prev || t >= s.trans.dur) return b;
  const a = sampleCam(prev.cam, prev.dur), f = bezier([.45, 0, .2, 1], t / s.trans.dur);
  const w = angle([a.lng, a.lat], [b.lng, b.lat]);
  const need = Math.log2(1.6 / Math.max(w, 1e-6)) + .4, lift = Math.max(0, Math.min(a.zoom, b.zoom) - need);   // rise until both ends fit
  const mix = (x: number, y: number) => x + (y - x) * f;
  const zoom = mix(a.zoom, b.zoom) - lift * Math.sin(Math.PI * f) ** 1.2;
  let g = f; const dz = b.zoom - a.zoom;
  if (lift < .2 && Math.abs(dz) > .3) g = (2 ** (a.zoom - zoom) - 1) / (2 ** -dz - 1);
  const [lng, lat] = slerp([a.lng, a.lat], [b.lng, b.lat], clamp(g, 0, 1));
  return { lng, lat, zoom, bearing: a.bearing + wrap(b.bearing - a.bearing) * f, pitch: mix(a.pitch, b.pitch), roll: mix(a.roll, b.roll), fov: mix(a.fov, b.fov) };
}

// ---------- editing
export const chanValue = (c: Cam, ch: Channel): number | LngLat => ch === 'pos' ? [c.lng, c.lat] : c[ch];
export function setKey(tr: Track<any>, t: number, v: any, e: Ease = ease('inout')) {
  const i = tr.keys.findIndex(k => Math.abs(k.t - t) < 1 / 60);
  if (i >= 0) { tr.keys[i].v = v; return tr.keys[i].id; }
  const before = [...tr.keys].reverse().find(k => k.t < t), id = uid();
  tr.keys.push({ id, t, v, e: before ? copyEase(before.e) : e }); tr.keys.sort((a, b) => a.t - b.t); return id;
}
export const hasKeys = (c: CameraTracks) => CHANNELS.some(ch => c[ch].keys.length);
export function keyTimes(c: CameraTracks) { return [...new Set(CHANNELS.flatMap(ch => c[ch].keys.map(k => Math.round(k.t * 1000) / 1000)))].sort((a, b) => a - b); }

// ---------- scale: everything is measured on a 1080-high frame
export const radiusPx = (zoom: number) => 512 * 2 ** zoom / (2 * Math.PI);
export const camDist = (fov: number) => 540 / Math.tan(fov * DEG / 2);
export const altitude = (c: Cam) => camDist(c.fov) * Math.cos(c.pitch * DEG) / radiusPx(c.zoom) * RE;
export const zoomForAltitude = (m: number, c: Cam) => Math.log2(camDist(c.fov) * Math.cos(c.pitch * DEG) / m * RE * 2 * Math.PI / 512);
export function fitZoom(b: number[], aspect: number, fill = .62) {
  const lat = (b[1] + b[3]) / 2, w = Math.max(b[2] - b[0], .02) * DEG * Math.max(.2, Math.cos(lat * DEG)), h = Math.max(b[3] - b[1], .02) * DEG;
  const r = Math.min(1080 * aspect * fill / w, 1080 * fill / h);
  return clamp(Math.log2(r * 2 * Math.PI / 512), .6, 14);
}

export interface Projector { (lng: number, lat: number, h?: number): { x: number; y: number; vis: number; k: number } | null }
/** Projects a place to frame pixels, relative to the frame centre at 1080 height. */
export function projector(c: Cam, ground: number): Projector {
  const R = radiusPx(c.zoom), d = camDist(c.fov), U = vec(c.lng, c.lat), sl = Math.sin(c.lng * DEG), cl = Math.cos(c.lng * DEG), sp = Math.sin(c.lat * DEG), cp = Math.cos(c.lat * DEG);
  const E = [-sl, cl, 0], N = [-sp * cl, -sp * sl, cp], sb = Math.sin(c.bearing * DEG), cb = Math.cos(c.bearing * DEG), st = Math.sin(c.pitch * DEG), ct = Math.cos(c.pitch * DEG), sr = Math.sin(c.roll * DEG), cr = Math.cos(c.roll * DEG);
  const R0 = R * (1 + ground / RE);
  // camera position in globe units, for the horizon test
  const up = d * ct, back = d * st, cam = [0, 1, 2].map(i => (U[i] * (R0 + up) - (E[i] * sb + N[i] * cb) * back) / R);
  const c2 = Math.hypot(...cam), tangent = Math.sqrt(Math.max(1e-12, c2 * c2 - 1));
  return (lng, lat, h = 0) => {
    const p = vec(lng, lat), m = 1 + h / RE;
    const rx = p[0] * R * m - U[0] * R0, ry = p[1] * R * m - U[1] * R0, rz = p[2] * R * m - U[2] * R0;
    const x = rx * E[0] + ry * E[1], y = rx * N[0] + ry * N[1] + rz * N[2], z = rx * U[0] + ry * U[1] + rz * U[2];
    const X = x * cb - y * sb, Y = x * sb + y * cb, sy = Y * ct + z * st, depth = d - (z * ct - Y * st);
    if (depth < d * .02) return null;
    const k = d / depth, a = X * k, b = -sy * k;
    // visible when nearer than the horizon, or lifted above it
    const dx = p[0] * m - cam[0], dy = p[1] * m - cam[1], dz = p[2] * m - cam[2], len = Math.hypot(dx, dy, dz);
    const along = -(dx * cam[0] + dy * cam[1] + dz * cam[2]) / len, near2 = c2 * c2 - along * along;
    const vis = len <= tangent * .985 || near2 > 1 || along < 0 ? 1 : clamp((tangent * 1.0 - len) / (tangent * .015), 0, 1);
    return { x: a * cr + b * sr, y: -a * sr + b * cr, vis, k };
  };
}
