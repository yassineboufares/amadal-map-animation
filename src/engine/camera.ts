import type { Cam, CameraTracks, Channel, Key, LngLat, Scene } from './types';
import { channels, clamp, uid } from './types';
import { sampleNum, segCurve, setKey } from './anim';
export { sampleNum, setKey } from './anim';

export const RE = 6371008.8;
export const DEG = Math.PI / 180;
export const DEFAULT_FOV = 36.87;

export { EASES, bezier, copyEase, ease, easeId } from './anim';
import { bezier } from './anim';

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
export function samplePos(cam: CameraTracks, t: number, zoomAt = (u: number) => sampleNum(cam.zoom, u)): LngLat {
  if (cam.lng && cam.lat) return [sampleNum(cam.lng, t), sampleNum(cam.lat, t)];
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
  const km = angle(a.v, b.v) * RE / 1000; let f = km < 1e-6 ? 0 : segCurve(a.e, b.t - a.t, km, u);
  if (cam.linkPan) {
    // equal screen speed while zooming: distance covered follows the scale, not the clock
    const z0 = zoomAt(a.t), z1 = zoomAt(b.t), z = zoomAt(t);
    if (Math.abs(z1 - z0) > .3 && z >= Math.min(z0, z1) - 1e-6 && z <= Math.max(z0, z1) + 1e-6)
      f = (2 ** (z0 - z) - 1) / (2 ** (z0 - z1) - 1);
  }
  return slerp(a.v, b.v, clamp(f, 0, 1));
}
export function sampleCam(c: CameraTracks, t: number): Cam {
  const [lng, lat] = samplePos(c, t);
  return { lng: wrap(lng), lat: clamp(lat, -84, 84), zoom: sampleNum(c.zoom, t), bearing: sampleNum(c.bearing, t), pitch: clamp(sampleNum(c.pitch, t), 0, 85), roll: sampleNum(c.roll, t), fov: clamp(sampleNum(c.fov, t), 5, 120) };
}
/** Set by the drawing code, which knows where routes and points are. */
export const attach: { at: (s: Scene, id: string, t: number) => LngLat | null; course: (s: Scene, id: string, t: number) => number | null; /** How far an event reaches around its middle, in kilometres. */ reach: (s: Scene, id: string, t: number) => number | null; motion: (s: Scene, t: number) => Cam } = { at: () => null, course: () => null, reach: () => null, motion: (s, t) => sampleScene0(s, t) };
/** The camera of one scene: its keyframes, the element it is locked to, and the movements stacked on it. */
export const sampleScene = (s: Scene, t: number): Cam => s.moves?.length ? attach.motion(s, t) : sampleScene0(s, t);
/** The same without movements. */
export function sampleScene0(s: Scene, t: number): Cam {
  const c = sampleCam(s.cam, t), k = s.cam.lock; if (!k) return c; const at = attach.at(s, k.id, t - k.delay); if (!at) return c;
  // averaged over a moment either side, so corners in the road do not shake the picture
  const n = k.smooth > .02 ? 8 : 0, sum = [0, 0, 0]; let sx = 0, sy = 0; for (let i = -n; i <= n; i++) { const q = t - k.delay + (n ? i / n * k.smooth : 0), w = 1 - Math.abs(i) / (n + 1), p = attach.at(s, k.id, q); if (!p) continue; const v = vec(p[0], p[1]); for (let j = 0; j < 3; j++) sum[j] += v[j] * w; if (k.turn > 0) { const h = attach.course(s, k.id, q); if (h !== null) { sx += Math.sin(h * DEG) * w; sy += Math.cos(h * DEG) * w; } } }
  const lng = Math.atan2(sum[1], sum[0]) / DEG, lat = Math.atan2(sum[2], Math.hypot(sum[0], sum[1])) / DEG; return { ...c, lng, lat, bearing: sx || sy ? c.bearing + Math.atan2(sx, sy) / DEG * k.turn : c.bearing };
}
const pace = (e: string | undefined, f: number) => e === 'late' ? f ** 1.8 : e === 'early' ? 1 - (1 - f) ** 1.8 : e === 'pause' ? f + Math.sin(f * Math.PI * 2) * .13 : e === 'rush' ? f - Math.sin(f * Math.PI * 2) * .13 : f;
/** Transitions in which the camera itself travels. The others mix pictures. */
export const CAM_TRANS = new Set(['move', 'match', 'orbit', 'geo', 'earth', 'through', 'zoom', 'doc', 'globe', 'terrain']);
/** The camera, including how it arrives from the scene before. */
export function sceneCam(s: Scene, prev: Scene | undefined, t: number): Cam {
  const b = sampleScene(s, t), k = s.trans.kind;
  if (!CAM_TRANS.has(k) || !prev || t >= s.trans.dur) return b;
  const a = sampleScene(prev, prev.dur - Math.max(0, prev.freeze ?? 0)), u = pace(s.trans.ease, t / s.trans.dur), p = s.trans.power ?? 1, mix = (x: number, y: number, g: number) => x + (y - x) * g, out = 1 - (1 - u) ** 3;
  if (k === 'doc') return { ...b, zoom: b.zoom - .22 * p * (1 - out) };
  if (k === 'zoom') return { ...b, zoom: b.zoom - 1.3 * p * (1 - out) };
  if (k === 'match') { const g = bezier([.5, 0, .2, 1], u); return { ...b, zoom: mix(a.zoom, b.zoom, g), bearing: a.bearing + wrap(b.bearing - a.bearing) * g, pitch: mix(a.pitch, b.pitch, g), roll: mix(a.roll, b.roll, g), fov: mix(a.fov, b.fov, g) }; }
  if (k === 'through') { if (u < .5) { const g = (u * 2) ** 3; return { ...a, zoom: Math.min(17, a.zoom + 4.5 * p * g), pitch: mix(a.pitch, a.pitch * .4, g) }; } const g = 1 - (2 - u * 2) ** 3; return { ...b, zoom: Math.max(.6, b.zoom - 3.5 * p * (1 - g)), pitch: mix(b.pitch * .4, b.pitch, g) }; }
  if (k === 'terrain') { const low = 4.6 * p, g = u < .5 ? (u * 2) ** 2.4 : 1 - (2 - u * 2) ** 2.4, c = u < .5 ? a : b, ahead = (u < .5 ? g : g - 1) * 900 * p / radiusPx(c.zoom + low * .25) / DEG, h = c.bearing * DEG, dip = u < .5 ? g : 1 - g; return { ...c, lng: wrap(c.lng + Math.sin(h) * ahead / Math.max(.2, Math.cos(c.lat * DEG))), lat: clamp(c.lat + Math.cos(h) * ahead, -80, 80), zoom: clamp(c.zoom + low * .5 * dip, .5, 16), pitch: mix(c.pitch, 80, dip), roll: c.roll + Math.sin(u * Math.PI * 2) * 6 }; }
  if (k === 'globe') { const e = bezier([.5, 0, .2, 1], u), top = Math.min(a.zoom, b.zoom, 2.1), side = s.trans.dir === -1 ? -1 : 1; let d = wrap(b.lng - a.lng); if (d * side < 0) d += 360 * side; const up = u < .5 ? bezier([.5, 0, .6, 1], u * 2) : 1 - bezier([.4, 0, .5, 1], u * 2 - 1); return { lng: wrap(a.lng + d * e), lat: mix(a.lat, b.lat, e), zoom: mix(u < .5 ? a.zoom : b.zoom, top, up), bearing: mix(a.bearing, a.bearing + wrap(b.bearing - a.bearing), e), pitch: mix(a.pitch, b.pitch, e) * (1 - up), roll: mix(a.roll, b.roll, e) + 10 * up * side, fov: mix(a.fov, b.fov, e) }; }
  // stays exactly where the last scene ended for a moment, so the map changes under a still camera
  const f = k === 'geo' ? bezier([.45, 0, .2, 1], clamp((u - .3) / .7, 0, 1)) : bezier([.45, 0, .2, 1], u);
  const w = angle([a.lng, a.lat], [b.lng, b.lat]), need = Math.log2(1.6 / Math.max(w, 1e-6)) + .4, lift = k === 'earth' ? Math.max(0, Math.min(a.zoom, b.zoom) - 1.3) : Math.max(0, Math.min(a.zoom, b.zoom) - need);   // rise until both ends fit
  const zoom = mix(a.zoom, b.zoom, f) - lift * Math.sin(Math.PI * f) ** (k === 'earth' ? .8 : 1.2);
  let g = f; const dz = b.zoom - a.zoom; if (lift < .2 && Math.abs(dz) > .3) g = (2 ** (a.zoom - zoom) - 1) / (2 ** -dz - 1); if (k === 'earth') g = clamp((f - .25) / .5, 0, 1) ** 2 * (3 - 2 * clamp((f - .25) / .5, 0, 1));
  const [lng, lat] = slerp([a.lng, a.lat], [b.lng, b.lat], clamp(g, 0, 1)), flat = k === 'earth' ? 1 - Math.sin(Math.PI * f) * .9 : 1;
  return { lng, lat, zoom, bearing: a.bearing + wrap(b.bearing - a.bearing) * f + (k === 'orbit' ? 360 * Math.round(Math.max(1, p)) * (s.trans.dir === 1 ? -1 : 1) * f : 0), pitch: mix(a.pitch, b.pitch, f) * flat, roll: mix(a.roll, b.roll, f), fov: mix(a.fov, b.fov, f) };
}

// ---------- editing
export const chanValue = (c: Cam, ch: Channel): number | LngLat => ch === 'pos' ? [c.lng, c.lat] : c[ch];
export const hasKeys = (c: CameraTracks) => channels(c).some(ch => c[ch]!.keys.length);
export function keyTimes(c: CameraTracks) { return [...new Set(channels(c).flatMap(ch => c[ch]!.keys.map(k => Math.round(k.t * 1000) / 1000)))].sort((a, b) => a - b); }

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
/** The same for a map that lies flat: Mercator, seen by the same lens from the same height. */
export function flatProjector(c: Cam, ground: number): Projector {
  const W = 512 * 2 ** c.zoom * Math.cos(c.lat * DEG), d = camDist(c.fov), my = (la: number) => Math.log(Math.tan(Math.PI / 4 + clamp(la, -85.05, 85.05) * DEG / 2)) / (2 * Math.PI), y0 = my(c.lat), up = W / (2 * Math.PI * RE * Math.cos(c.lat * DEG)), sb = Math.sin(c.bearing * DEG), cb = Math.cos(c.bearing * DEG), st = Math.sin(c.pitch * DEG), ct = Math.cos(c.pitch * DEG), sr = Math.sin(c.roll * DEG), cr = Math.cos(c.roll * DEG);
  return (lng, lat, h = 0) => { const x = wrap(lng - c.lng) / 360 * W, y = (my(lat) - y0) * W, z = (h - ground) * up, X = x * cb - y * sb, Y = x * sb + y * cb, sy = Y * ct + z * st, depth = d - (z * ct - Y * st); if (depth < d * .02) return null; const k = d / depth, a = X * k, b = -sy * k; return { x: a * cr + b * sr, y: -a * sr + b * cr, vis: 1, k }; };
}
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
