/* Editing a scene in time: recording changes as keyframes, cutting, trimming, moving, closing gaps. Everything here works on a scene directly, so the interface and the tests use the same code. */
import type { Cam, Channel, Key, Layer, LngLat, MotionClip, RouteLayer, Scene, Track } from './types';
import { channels, clamp, uid } from './types';
import { ease, sampleScene, setKey, wrap } from './camera';
import { sampleNum, shiftKeys } from './anim';
import { CHANS, clipAt, cutCamera, insertKey, lastEnd, moved, type Chan } from './motion';

const EPS = 1 / 125, near = (from: number, to: number) => from + wrap(to - from);
/** Pieces shorter than this cannot be made. */
export const LEAST = 1 / 60;
export interface Put { own: string; ch: string; id: string }

// ---------- automatic keyframes
const CLOSE: Record<Chan, number> = { pos: 1e-6, zoom: 1e-4, bearing: 1e-3, pitch: 1e-3, roll: 1e-3, fov: 1e-3 };
/** The camera properties in which two cameras differ. */
export function differ(a: Cam, b: Cam): Chan[] { return CHANS.filter(ch => ch === 'pos' ? Math.abs(wrap(a.lng - b.lng)) > CLOSE.pos || Math.abs(a.lat - b.lat) > CLOSE.pos : Math.abs(ch === 'bearing' ? wrap(a.bearing - b.bearing) : a[ch] - b[ch]) > CLOSE[ch]); }
/** The last moment before t at which the camera did something: a keyframe, or a movement that began or ended. */
export function lastEvent(s: Scene, t: number) { let e = 0; for (const ch of channels(s.cam)) for (const k of s.cam[ch]!.keys) if (k.t < t - EPS) e = Math.max(e, k.t); for (const m of s.moves ?? []) if (!m.hidden) for (const q of [m.start, m.start + m.dur]) if (q < t - EPS) e = Math.max(e, q); return e; }
/** Writes the wanted camera into the scene at time t, and only the properties that changed.
    A property without any animation first gets a keyframe with its old value, so what was already there stays as it was. */
export function recordCam(x: Scene, read: Scene, t: number, want: Cam, which: Chan[]): Put[] {
  const out: Put[] = [], cur = sampleScene(read, t), at0 = lastEvent(read, t), old = sampleScene(read, at0); delete x.cam.auto;
  const write = (own: string, ch: string, tr: Track<any>, v: any, before: any) => { if (!tr.keys.length && t > EPS && before !== undefined) setKey(tr, at0, before, ease('inout')); out.push({ own, ch, id: setKey(tr, t, v, ease('inout')) }); };
  for (const ch of which) {
    const id = clipAt(read, ch, t), clip = id && x.moves?.find(m => m.id === id);
    if (clip) {
      // the change belongs to the movement that is running, on top of what it already does
      const s = clip.src + (t - clip.start), adj = clip.adj ??= {}, put = (n: string, d: number) => { const tr = adj[n] ??= { base: 0, keys: [] }, was = sampleNum(tr, s); if (!tr.keys.length) tr.keys.push({ id: uid(), t: Math.min(clip.src, s - LEAST), v: 0, e: ease('inout') }); out.push({ own: clip.id, ch: n, id: setKey(tr, s, was + d, ease('inout')) }); };
      if (ch === 'pos') { const a = wrap(want.lng - cur.lng), b = want.lat - cur.lat; if (Math.abs(a) > 1e-7) put('lng', a); if (Math.abs(b) > 1e-7) put('lat', b); } else put(ch, ch === 'bearing' ? wrap(want.bearing - cur.bearing) : want[ch] - cur[ch]); continue;
    }
    if (ch === 'pos' && x.cam.lock) continue;
    // after a movement its result is already the starting point, unless something else happened since
    const e = lastEnd(read, ch, t), anchor = e === null || at0 > e + EPS;
    if (ch === 'pos') { if (x.cam.lng && x.cam.lat) { for (const n of ['lng', 'lat'] as const) if (Math.abs(n === 'lng' ? wrap(want.lng - cur.lng) : want.lat - cur.lat) > 1e-7) write('cam', n, x.cam[n]!, n === 'lng' ? near(before(x.cam.lng, t, cur.lng), want.lng) : want.lat, anchor ? old[n] : undefined); } else write('cam', 'pos', x.cam.pos, [wrap(want.lng), want.lat] as LngLat, anchor ? [old.lng, old.lat] : undefined); }
    else write('cam', ch, x.cam[ch], ch === 'bearing' ? near(before(x.cam.bearing, t, cur.bearing), want.bearing) : want[ch], anchor ? old[ch] : undefined);
    if (x.cam[ch].keys.length === 1 && t <= EPS && !moved(read, ch)) x.cam[ch].base = structuredClone(x.cam[ch].keys[0].v) as never;
  }
  return out;
}
const before = (tr: Track, t: number, or: number) => { const k = tr.keys.filter(k => k.t < t - EPS).at(-1) ?? tr.keys[0]; return k ? k.v + Math.round((or - k.v) / 360) * 360 : or; };

// ---------- cutting: a piece only hides what lies outside it, so nothing is lost and nothing changes on screen
const fresh = (l: Layer) => { for (const tr of Object.values(l.anim ?? {})) for (const k of tr.keys) k.id = uid(); return l; };
export const plainCopy = <T,>(v: T): T => JSON.parse(JSON.stringify(v));
export function splitLayerAt(x: Scene, id: string, t: number): string | null {
  const i = x.layers.findIndex(l => l.id === id), a = x.layers[i]; if (!a || a.locked || t < a.start + LEAST - 1e-6 || t > a.start + a.dur - LEAST + 1e-6) return null;
  a.row ??= a.id; const b = fresh(plainCopy(a)), cut = t - a.start, rest = a.dur - cut; b.id = uid(); b.start = t; b.dur = rest; b.cutIn = (a.cutIn ?? 0) + cut; a.dur = cut; a.cutOut = (a.cutOut ?? 0) + rest; x.layers.splice(i + 1, 0, b); return b.id;
}
export function splitMoveAt(x: Scene, id: string, t: number): string | null {
  const i = x.moves?.findIndex(m => m.id === id) ?? -1, a = x.moves?.[i]; if (!a || a.locked || t < a.start + LEAST - 1e-6 || t > a.start + a.dur - LEAST + 1e-6) return null;
  a.row ??= a.id; const b = plainCopy(a), cut = t - a.start; b.id = uid(); b.start = t; b.dur = a.dur - cut; b.src = a.src + cut; a.dur = cut; x.moves!.splice(i + 1, 0, b); return b.id;
}
/** Cuts the given elements, movements and, with 'cam', the camera itself. Without a list it cuts everything that is not locked. */
export function splitAt(x: Scene, t: number, ids?: string[]): string[] {
  const out: string[] = []; for (const l of [...x.layers]) if (!ids || ids.includes(l.id)) { const n = splitLayerAt(x, l.id, t); if (n) out.push(n); } for (const m of [...(x.moves ?? [])]) if (!ids || ids.includes(m.id)) { const n = splitMoveAt(x, m.id, t); if (n) out.push(n); } if (!ids || ids.includes('cam')) if (cutCamera(x, t)) out.push('cam'); return out;
}
const timed = (l: Layer) => l.type === 'route' || !!l.anim && Object.keys(l.anim).length > 0;
/** Moves one end of an element. Ends made by a cut give back what was hidden, up to the end of the source. */
export function trimLayer(l: Layer, side: 'l' | 'r', to: number) {
  if (side === 'l') { to = Math.min(to, l.start + l.dur - LEAST); const d = to - l.start, hid = l.cutIn ?? 0; if (hid > 0 || timed(l)) { const n = hid + d; l.cutIn = Math.max(0, n) || undefined; if (n < 0) { /* before the source: it simply starts earlier */ } } l.start = to; l.dur -= d; }
  else { const n = Math.max(LEAST, to - l.start), d = n - l.dur, hid = l.cutOut ?? 0; if (hid > 0 || timed(l)) l.cutOut = Math.max(0, hid - d) || undefined; l.dur = n; }
}
export function trimMove(m: MotionClip, side: 'l' | 'r', to: number) {
  if (side === 'l') { to = Math.min(to, m.start + m.dur - LEAST); const d = to - m.start; if (m.src + d < 0) { const more = -(m.src + d); m.len += more; m.src = 0; for (const tr of Object.values(m.adj ?? {})) for (const k of tr.keys) k.t += more; } else m.src += d; m.start = to; m.dur -= d; }
  else { m.dur = Math.max(LEAST, to - m.start); if (m.src + m.dur > m.len) m.len = m.src + m.dur; }
}
/** Plays the same part faster or slower. Keyframes, animations and legs keep their place in it. */
export function stretchLayer(l: Layer, dur: number, from = l.start) {
  const f = Math.max(LEAST, dur) / l.dur, a = l.start; for (const tr of Object.values(l.anim ?? {})) for (const k of tr.keys) { k.t = from + (k.t - a) * f; if (k.e.k === 'free') { k.e.o[1] /= f; k.e.i[1] /= f; } }
  l.start = from; l.dur *= f; if (l.cutIn) l.cutIn *= f; if (l.cutOut) l.cutOut *= f; l.inDur *= f; l.outDur *= f; for (const q of l.fx ?? []) { q.at *= f; q.dur *= f; } if (l.type === 'route') for (const g of l.legs ?? []) { g.dur *= f; g.wait *= f; }
}
export function stretchMove(m: MotionClip, dur: number, from = m.start) { const f = Math.max(LEAST, dur) / m.dur; m.start = from; m.dur *= f; m.src *= f; m.len *= f; m.in *= f; m.out *= f; for (const tr of Object.values(m.adj ?? {})) for (const k of tr.keys) { k.t *= f; if (k.e.k === 'free') { k.e.o[1] /= f; k.e.i[1] /= f; } } }
export function moveLayerTo(l: Layer, to: number) { const d = to - l.start; l.start = to; shiftKeys(l.anim, d); }

// ---------- removing
/** Whatever pointed at a removed piece points at another piece of the same element, or lets go. */
function letGo(x: Scene, gone: Map<string, string | undefined>) {
  const other = (id: string) => { const row = gone.get(id); return row ? x.layers.find(l => l.row === row)?.id : undefined; };
  if (x.cam.lock && gone.has(x.cam.lock.id)) { const n = other(x.cam.lock.id); if (n) x.cam.lock.id = n; else delete x.cam.lock; } if (x.cam.auto && gone.has(x.cam.auto)) { const n = other(x.cam.auto); if (n) x.cam.auto = n; else delete x.cam.auto; }
  for (const m of x.moves ?? []) if (m.route && gone.has(m.route)) m.route = other(m.route) ?? m.route;
}
/** Removes elements and movements. `close` moves later pieces on the same row forward to fill the gap. */
export function removeItems(x: Scene, ids: string[], close = false) {
  const dead = [...x.layers.filter(l => ids.includes(l.id) && !l.locked).map(l => ({ id: l.id, row: l.row, a: l.start, d: l.dur, move: false })), ...(x.moves ?? []).filter(m => ids.includes(m.id) && !m.locked).map(m => ({ id: m.id, row: m.row, a: m.start, d: m.dur, move: true }))].sort((a, b) => b.a - a.a); if (!dead.length) return 0;
  // an element that a movement follows leaves its place behind only when nothing of it remains
  const gone = new Map(dead.filter(d => !d.move).map(d => [d.id, d.row])), set = new Set(dead.map(d => d.id)); x.layers = x.layers.filter(l => !set.has(l.id)); if (x.moves) x.moves = x.moves.filter(m => !set.has(m.id)); letGo(x, gone);
  if (close) for (const d of dead) if (d.row) { if (d.move) { for (const m of x.moves!) if (m.row === d.row && m.start >= d.a + d.d - 1e-4 && !m.locked) m.start -= d.d; } else for (const l of x.layers) if (l.row === d.row && l.start >= d.a + d.d - 1e-4 && !l.locked) moveLayerTo(l, l.start - d.d); } return dead.length;
}
/** Takes a stretch of time out of the whole scene. Locked rows stay where they are. */
export function extract(x: Scene, a: number, b: number) {
  a = Math.max(0, a); b = Math.min(x.dur, b); const d = b - a; if (d < LEAST || x.dur - d < .1) return false; splitAt(x, a); splitAt(x, b);
  const inside = (s: number, n: number) => s >= a - 1e-4 && s + n <= b + 1e-4; removeItems(x, [...x.layers.filter(l => inside(l.start, l.dur)).map(l => l.id), ...(x.moves ?? []).filter(m => inside(m.start, m.dur)).map(m => m.id)]);
  for (const l of x.layers) if (!l.locked && l.start >= b - 1e-4) moveLayerTo(l, l.start - d); for (const m of x.moves ?? []) if (!m.locked && m.start >= b - 1e-4) m.start -= d;
  for (const ch of channels(x.cam)) { const tr = x.cam[ch] as Track<any>; tr.keys = (tr.keys as Key<any>[]).filter(k => k.t <= a + 1e-4 || k.t >= b - 1e-4); const at = tr.keys.find(k => Math.abs(k.t - a) < 1e-4); if (at && a > 1e-4) at.e = { k: 'hold' }; for (const k of tr.keys) if (k.t >= b - 1e-4) k.t -= a > 1e-4 ? d - LEAST : d; }
  x.marks = x.marks?.filter(m => m.t < a || m.t >= b).map(m => m.t >= b ? { ...m, t: m.t - d } : m); x.dur -= d; for (const l of x.layers) if (l.start + l.dur > x.dur + 1e-4 && l.start < x.dur) l.dur = Math.max(LEAST, x.dur - l.start); return true;
}

// ---------- copies
export function copyOf(l: Layer): Layer { const c = fresh(plainCopy(l)); c.id = uid(); delete c.row; return c; }
export const copyOfMove = (m: MotionClip): MotionClip => { const c = plainCopy(m); c.id = uid(); delete c.row; for (const tr of Object.values(c.adj ?? {})) for (const k of tr.keys) k.id = uid(); return c; };
/** Makes the scene long enough for everything in it, and stretches what already ran to its end. */
export function reach(x: Scene, end: number) { end = Math.ceil(end * 100 - 1e-6) / 100; if (end <= x.dur + 1e-6) return; const was = x.dur; x.dur = end; for (const l of x.layers) if (!l.cutOut && l.type !== 'route' && Math.abs(l.start + l.dur - was) < .02) l.dur = end - l.start; }
export const firstRoute = (x: Scene, sel?: Layer): RouteLayer | undefined => (sel?.type === 'route' ? sel : x.layers.find(l => l.type === 'route' && !l.hidden)) as RouteLayer | undefined;
/** Every keyframed channel a movement was changed by hand in. */
export const adjusted = (m: MotionClip): Channel[] => Object.keys(m.adj ?? {}).filter(k => m.adj![k].keys.length) as Channel[];
export { insertKey };
