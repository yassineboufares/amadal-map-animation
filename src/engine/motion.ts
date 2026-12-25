/* Camera movements as clips. Every clip works on what lies below it, so movements can overlap, follow each other and be cut without the camera ever jumping.

   How one camera property gets its value at time t:
   1. Keyframes always mean what they say: the value on screen at that moment.
   2. While clips run, each one works on the value below it. The clip that starts last wins when two of them want the same property.
   3. When clips end, their result stays, and the next keyframe takes over from there. */
import { isDraft } from 'immer';
import type { Aim, Cam, Channel, Ease, Key, LngLat, MotionClip, RouteLayer, Scene, Track } from './types';
import { channels, clamp, uid } from './types';
import { ease, sampleNum, segCurve, bezier } from './anim';
import { DEG, angle, attach, fitZoom, radiusPx, samplePos, sampleScene0, slerp, vec, wrap } from './camera';
import { RE } from './camera';
import { routePath } from './routes';

export type Chan = Exclude<Channel, 'lng' | 'lat'>;
export const CHANS: Chan[] = ['pos', 'zoom', 'bearing', 'pitch', 'roll', 'fov'];
type Num = { to: (from: Cam, c: MotionClip) => number } | { by: (u: number, c: MotionClip, from: Cam) => number } | { track: (s: Scene, c: MotionClip, t: number, from: Cam) => number | null };
type Pos = { to: (c: MotionClip, from: Cam) => LngLat | null } | { go: (u: number, c: MotionClip, from: Cam) => { head: number; ang: number } } | { spin: (u: number, c: MotionClip) => number } | { track: (s: Scene, c: MotionClip, t: number) => LngLat | null };
export interface Kind {
  id: string; name: string; note: string; dur: number; ease: string; dir?: [string, string]; needs?: 'route' | 'two'; in?: number;
  /** Properties it moves unless told otherwise, and further ones that can be switched on. */ use: Chan[]; more?: Chan[];
  pos?: Pos; zoom?: Num; bearing?: Num; pitch?: Num; roll?: Num; fov?: Num;
  /** Values to arrive at, worked out once when the movement is added. */ v?: (m: { from: Cam; target?: Aim; other?: Aim; aspect: number; route?: RouteLayer }) => MotionClip['v'];
}
const aim = (c: MotionClip): LngLat | null => c.target ? [c.target.lng, c.target.lat] : null, near = (from: number, to: number) => from + wrap(to - from);
const toZoom: Num = { to: (f, c) => c.v.zoom ?? f.zoom }, toPitch: Num = { to: (f, c) => c.v.pitch ?? f.pitch }, toAim: Pos = { to: aim };
/** Closer than now, whatever the place needs, so moving in never turns into moving out. */
const closer = (from: Cam, t: Aim | undefined, aspect: number, k = 0) => { const z = t?.bbox ? fitZoom(t.bbox, aspect) : 8.4; return Math.round((from.zoom > z - .6 ? from.zoom + 2.2 : z + k) * 100) / 100; };
const ride = (r: RouteLayer | undefined, k = 1.2) => { if (!r) return 6; const p = r.pts; let w = routePath(r).total; if (!w) for (let i = 1; i < p.length; i++) w += angle([p[i - 1].lng, p[i - 1].lat], [p[i].lng, p[i].lat]) * 1.25; return Math.round(clamp(Math.log2(6.5 / Math.max(w / Math.max(1, p.length - 1), 1e-5)) + k, 2.5, 14) * 100) / 100; };
/** Where the followed element is, averaged over a moment either side so bends stay smooth. */
const rider = (smooth: number) => (s: Scene, c: MotionClip, t: number): LngLat | null => { if (!c.route) return null; const sum = [0, 0, 0]; let any = false; for (let i = -6; i <= 6; i++) { const p = attach.at(s, c.route, t + i / 6 * smooth); if (!p) continue; any = true; const v = vec(p[0], p[1]), w = 1 - Math.abs(i) / 7; for (let j = 0; j < 3; j++) sum[j] += v[j] * w; } return any ? [Math.atan2(sum[1], sum[0]) / DEG, Math.atan2(sum[2], Math.hypot(sum[0], sum[1])) / DEG] : null; };
const course = (smooth: number, k: number): Num => ({ track: (s, c, t, f) => { if (!c.route) return null; let x = 0, y = 0; for (let i = -6; i <= 6; i++) { const h = attach.course(s, c.route, t + i / 6 * smooth); if (h === null) continue; const w = 1 - Math.abs(i) / 7; x += Math.sin(h * DEG) * w; y += Math.cos(h * DEG) * w; } return x || y ? f.bearing + wrap(Math.atan2(x, y) / DEG - f.bearing) * k : null; } });
const lift = (from: Cam, to: LngLat | null, z1: number) => { if (!to) return 0; const w = angle([from.lng, from.lat], to); return Math.max(0, Math.min(from.zoom, z1) - (Math.log2(1.6 / Math.max(w, 1e-6)) + .4)); };
const hump = (u: number) => Math.sin(Math.PI * clamp(u, 0, 1)) ** 1.2;

/** Slow, uneven movement between about -1 and 1. */
const shake = (t: number, k: number) => Math.sin(t * 1.7 + k * 1.9) * .5 + Math.sin(t * 2.9 + k * 4.1) * .3 + Math.sin(t * 5.3 + k * 2.7) * .16, edge = (u: number) => clamp(Math.min(u, 1 - u) * 6, 0, 1);
/** A smooth curve: start, two handles, end. */
export const curveAt = (p: LngLat[], u: number): LngLat => { const v = 1 - u, a = v * v * v, b = 3 * v * v * u, c = 3 * v * u * u, d = u * u * u, x0 = p[0][0], x = (i: number) => x0 + wrap(p[i][0] - x0); return [wrap(a * x0 + b * x(1) + c * x(2) + d * x(3)), a * p[0][1] + b * p[1][1] + c * p[2][1] + d * p[3][1]]; };
const bend = (c: MotionClip, t: number) => { const u = clamp((t - c.start + c.src) / Math.max(.01, c.len), 0, 1); return !c.ease ? u : c.ease.k === 'bezier' ? bezier(c.ease.p, u) : u; };
const drawnPath = (f: Cam): LngLat[] => { const s = 500 / radiusPx(f.zoom) / DEG, a = (x: number, y: number): LngLat => { const h = f.bearing * DEG, X = x * Math.cos(h) + y * Math.sin(h), Y = -x * Math.sin(h) + y * Math.cos(h); return [wrap(f.lng + X * s / Math.max(.2, Math.cos(f.lat * DEG))), clamp(f.lat + Y * s, -80, 80)]; }; return [[f.lng, f.lat], a(.7, .1), a(1, .9), a(.2, 1.3)]; };
export const KINDS: Kind[] = [
  { id: 'deep', name: 'Deep zoom', note: 'Dives from where you are down to a place', dur: 5, ease: 'cinematic', use: ['pos', 'zoom'], more: ['pitch', 'bearing'], pos: toAim, zoom: toZoom, pitch: toPitch, bearing: { by: (u, c) => 14 * u * c.dir }, v: m => ({ zoom: closer(m.from, m.target, m.aspect), pitch: Math.max(46, m.from.pitch) }) },
  { id: 'reveal', name: 'Earth reveal', note: 'Rises until the whole globe appears', dur: 6, ease: 'cinematic', use: ['zoom', 'pitch'], more: ['bearing'], zoom: toZoom, pitch: toPitch, bearing: { to: () => 0 }, v: () => ({ zoom: 1.7, pitch: 0 }) },
  { id: 'orbit', name: 'Orbit', note: 'Circles around the target', dur: 6, ease: 'gentle', dir: ['Clockwise', 'Reverse'], use: ['pos', 'bearing', 'pitch'], pos: toAim, bearing: { by: (u, c) => -(c.v.turn ?? 180) * c.dir * u }, pitch: toPitch, v: m => ({ turn: 120, pitch: Math.max(50, m.from.pitch) }) },
  { id: 'flyover', name: 'Fly over', note: 'Glides across the land in the direction you look', dur: 8, ease: 'linear', dir: ['Forward', 'Backward'], use: ['pos', 'pitch'], more: ['bearing'], pos: { go: (u, c, f) => ({ head: f.bearing + (c.dir < 0 ? 180 : 0), ang: u * 1500 / radiusPx(f.zoom) }) }, pitch: toPitch, bearing: { by: (u, c) => 10 * u * c.dir }, v: m => ({ pitch: Math.max(66, m.from.pitch) }) },
  { id: 'push', name: 'Push in', note: 'Slow move closer', dur: 5, ease: 'inout', use: ['zoom'], more: ['pos'], pos: toAim, zoom: { by: u => .9 * u } },
  { id: 'pull', name: 'Pull back', note: 'Slow move away', dur: 5, ease: 'inout', use: ['zoom'], zoom: { by: u => -.9 * u } },
  { id: 'tilt', name: 'Tilt reveal', note: 'Tips the view up towards the horizon', dur: 4, ease: 'cinematic', use: ['pitch'], more: ['zoom'], pitch: toPitch, zoom: { by: u => .3 * u }, v: m => ({ pitch: m.from.pitch < 55 ? 66 : 80 }) },
  { id: 'follow', name: 'Follow the traveller', note: 'Keeps the plane, car or ship in the middle', dur: 6, ease: 'inout', needs: 'route', in: 1, use: ['pos'], more: ['zoom', 'pitch', 'bearing'], pos: { track: rider(.35) }, zoom: toZoom, pitch: toPitch, bearing: course(1.2, .35), v: m => ({ zoom: ride(m.route, .6), pitch: 50 }) },
  { id: 'travel', name: 'Fly to', note: 'Lifts off, crosses the map and lands', dur: 6, ease: 'cinematic', needs: 'two', use: ['pos', 'zoom'], more: ['pitch', 'bearing'], pos: { to: c => c.other ? [c.other.lng, c.other.lat] : aim(c) }, zoom: { track: () => null }, pitch: toPitch, bearing: { to: () => 0 }, v: m => ({ zoom: m.other?.bbox ? fitZoom(m.other.bbox, m.aspect) : Math.max(6.5, Math.min(m.from.zoom, 9)), pitch: 48, rise: 1 }) },
  { id: 'pan', name: 'Cinematic pan', note: 'Slides sideways across the frame', dur: 6, ease: 'inout', dir: ['To the right', 'To the left'], use: ['pos'], pos: { go: (u, c, f) => ({ head: f.bearing + 90 * c.dir, ang: u * 900 / radiusPx(f.zoom) }) } },
  { id: 'spin', name: 'Globe rotation', note: 'The Earth turns below you', dur: 8, ease: 'linear', dir: ['Eastward', 'Westward'], use: ['pos'], more: ['zoom', 'pitch'], pos: { spin: (u, c) => 100 * u * c.dir }, zoom: toZoom, pitch: toPitch, v: m => ({ zoom: Math.min(m.from.zoom, 1.9), pitch: 0 }) },
  { id: 'crane', name: 'Crane up', note: 'Rises from the ground and looks down', dur: 6, ease: 'cinematic', use: ['zoom', 'pitch'], more: ['bearing'], zoom: { by: u => -1.6 * u }, pitch: toPitch, bearing: { by: (u, c) => 12 * u * c.dir }, v: () => ({ pitch: 20 }) },
  { id: 'spiral', name: 'Spiral down', note: 'Turns while it dives to the target', dur: 6, ease: 'cinematic', dir: ['Clockwise', 'Reverse'], use: ['pos', 'zoom', 'bearing', 'pitch'], pos: toAim, zoom: toZoom, bearing: { by: (u, c) => -(c.v.turn ?? 200) * c.dir * u }, pitch: toPitch, v: m => ({ zoom: closer(m.from, m.target, m.aspect), pitch: 56, turn: 200 }) },
  { id: 'snap', name: 'Snap zoom', note: 'A fast punch in, for impact', dur: 1, ease: 'snap', use: ['zoom'], more: ['pos'], pos: toAim, zoom: { by: u => 2.2 * u } },
  { id: 'drift', name: 'Slow drift', note: 'Barely moves, good under narration', dur: 10, ease: 'linear', dir: ['Right', 'Left'], use: ['zoom', 'bearing'], zoom: { by: u => .22 * u }, bearing: { by: (u, c) => 7 * u * c.dir } },
  { id: 'horizon', name: 'Look to the horizon', note: 'Raises the view until the sky appears', dur: 6, ease: 'inout', use: ['pitch', 'zoom'], pitch: toPitch, zoom: { by: u => .5 * u }, v: () => ({ pitch: 82 }) },
  { id: 'dolly', name: 'Dolly zoom', note: 'The background stretches, the target stays', dur: 5, ease: 'inout', dir: ['Stretch', 'Squeeze'], use: ['fov', 'pitch'], more: ['pos'], pos: toAim, fov: { to: (f, c) => c.dir > 0 ? Math.max(62, f.fov) : Math.min(16, f.fov) }, pitch: toPitch, v: m => ({ pitch: Math.max(60, m.from.pitch) }) },
  { id: 'bank', name: 'Banked turn', note: 'Leans into a curve like an aircraft', dur: 7, ease: 'gentle', dir: ['To the right', 'To the left'], use: ['roll', 'bearing', 'pitch'], more: ['zoom', 'pos'], pos: toAim, roll: { by: (u, c) => 14 * hump(u) * c.dir }, bearing: { by: (u, c) => (c.v.turn ?? 90) * u * c.dir }, pitch: toPitch, zoom: { by: u => .4 * u }, v: m => ({ pitch: Math.max(60, m.from.pitch), turn: 90 }) },
  { id: 'chase', name: 'Chase the traveller', note: 'Sits behind it and turns with the road', dur: 6, ease: 'inout', needs: 'route', in: 1.2, use: ['pos', 'bearing', 'pitch'], more: ['zoom'], pos: { track: rider(.6) }, bearing: course(.9, .85), pitch: toPitch, zoom: toZoom, v: m => ({ zoom: ride(m.route), pitch: 64 }) },
  { id: 'bird', name: 'Above the traveller', note: 'Straight down, moving with it', dur: 6, ease: 'inout', needs: 'route', in: 1, use: ['pos', 'pitch'], more: ['zoom'], pos: { track: rider(.5) }, pitch: toPitch, zoom: toZoom, v: m => ({ zoom: ride(m.route), pitch: 0 }) },
  { id: 'hand', name: 'Handheld', note: 'Small uneven movements, as if someone holds the camera', dur: 6, ease: 'linear', use: ['pos', 'bearing', 'roll', 'pitch'], pos: { go: (u, c, f) => { const t = u * c.len, x = shake(t, 1) - shake(0, 1), y = shake(t, 2) - shake(0, 2); return { head: Math.atan2(x, y) / DEG, ang: Math.hypot(x, y) * 26 * edge(u) / radiusPx(f.zoom) }; } }, bearing: { by: (u, c) => (shake(u * c.len, 3)) * 1.5 * edge(u) }, roll: { by: (u, c) => shake(u * c.len, 4) * 1.4 * edge(u) }, pitch: { by: (u, c) => shake(u * c.len, 5) * 1.1 * edge(u) } },
  { id: 'arc', name: 'Parallax arc', note: 'Slides sideways while it keeps looking at the place', dur: 7, ease: 'gentle', dir: ['To the right', 'To the left'], use: ['pos', 'bearing', 'pitch'], more: ['zoom'], pos: { go: (u, c, f) => ({ head: f.bearing + 90 * c.dir - 24 * u * c.dir, ang: u * 420 / radiusPx(f.zoom) }) }, bearing: { by: (u, c) => -48 * u * c.dir }, pitch: toPitch, zoom: { by: u => .35 * u }, v: m => ({ pitch: Math.max(58, m.from.pitch) }) },
  { id: 'lookback', name: 'Look back', note: 'Flies on, then turns around to show where it came from', dur: 7, ease: 'inout', dir: ['Over the right', 'Over the left'], use: ['pos', 'bearing', 'pitch', 'zoom'], pos: { go: (u, _c, f) => ({ head: f.bearing, ang: u * 900 / radiusPx(f.zoom) }) }, bearing: { by: (u, c) => 180 * smooth((u - .35) / .6) * c.dir }, pitch: toPitch, zoom: { by: u => -.7 * u }, v: () => ({ pitch: 70 }) },
  { id: 'whiplook', name: 'Whip look', note: 'Snaps round to another side, swings past it and settles', dur: 1.6, ease: 'linear', dir: ['To the right', 'To the left'], use: ['bearing'], more: ['pitch'], bearing: { by: (u, c) => (c.v.turn ?? 75) * c.dir * (u >= 1 ? 1 : 1 - Math.exp(-7 * u) * Math.cos(u * 11) * (1 - u)) }, pitch: toPitch, v: m => ({ turn: 75, pitch: m.from.pitch }) },
  { id: 'path', name: 'Drawn path', note: 'Follows a curve you shape on the map, looking at a place', dur: 8, ease: 'inout', use: ['pos', 'bearing', 'pitch'], more: ['zoom'], pos: { track: (_s, c, t) => c.path ? curveAt(c.path, bend(c, t)) : null }, bearing: { track: (_s, c, t, f) => { if (!c.path) return null; const u = bend(c, t), p = curveAt(c.path, u), q = c.target ? [c.target.lng, c.target.lat] : curveAt(c.path, Math.min(1, u + .03)), o = c.target ? p : curveAt(c.path, Math.max(0, u - .03)); const dx = wrap(q[0] - o[0]) * Math.cos(p[1] * DEG), dy = q[1] - o[1]; return Math.hypot(dx, dy) < 1e-7 ? null : f.bearing + wrap(Math.atan2(dx, dy) / DEG - f.bearing); } }, pitch: toPitch, zoom: toZoom, in: .8, v: m => ({ pitch: Math.max(55, m.from.pitch), zoom: m.from.zoom }) },
  { id: 'hold', name: 'Locked shot', note: 'The camera stands still, whatever else is moving it', dur: 4, ease: 'linear', use: ['pos', 'zoom', 'bearing', 'pitch', 'roll'], pos: { go: () => ({ head: 0, ang: 0 }) }, zoom: { to: f => f.zoom }, bearing: { to: f => f.bearing }, pitch: { to: f => f.pitch }, roll: { to: f => f.roll } },
];
const KIND = new Map(KINDS.map(k => [k.id, k]));
export const kindOf = (c: { kind: string }) => KIND.get(c.kind) ?? KINDS[4];
export const EASE_OF: Record<string, Ease> = { gentle: { k: 'bezier', p: [.3, .05, .7, .95] }, snap: { k: 'bezier', p: [.8, 0, .1, 1] } };
const easeBy = (id: string) => EASE_OF[id] ?? ease(id);

export function makeClip(kind: string, m: { from: Cam; target?: Aim; other?: Aim; aspect: number; route?: RouteLayer; start: number; dur?: number; power?: number; dir?: 1 | -1 }): MotionClip {
  const k = KIND.get(kind)!, dur = m.dur ?? k.dur; return { id: uid(), name: k.name, kind, start: m.start, dur, src: 0, len: dur, power: m.power ?? 1, dir: m.dir ?? 1, ease: easeBy(k.ease), weight: 1, in: k.in ?? 0, out: 0, target: m.target, other: m.other, route: k.needs === 'route' ? m.route?.id : undefined, v: k.v?.(m) ?? {}, use: [...k.use], ...(kind === 'path' ? { path: drawnPath(m.from) } : {}) };
}

// ---------- evaluation
interface V extends MotionClip { end: number; no: number; from?: Cam; ids: string[] }
interface Cluster { S: number; E: number; clips: V[] }
interface Rig { s: Scene; clips: V[]; by: Partial<Record<Chan, Cluster[]>>; base: Map<string, (t: number) => any>; rides: boolean }
const rigs = new WeakMap<object, { moves: any; layers: any; lock: any; r: Rig }>();
const has = (c: MotionClip, ch: Chan) => c.use.includes(ch) && !!kindOf(c)[ch] || !!c.adj?.[ch]?.keys.length;
const twin = (c: MotionClip) => JSON.stringify([c.kind, c.len, c.power, c.dir, c.ease, c.weight, c.in, c.out, c.target, c.other, c.route, c.path, c.v, c.use, c.adj, !!c.hidden]);
export const liveMoves = (s: Scene) => { const m = s.moves ?? [], solo = m.some(c => c.solo); return m.filter(c => !c.hidden && (!solo || c.solo)); };
function rig(s: Scene): Rig {
  const fresh = isDraft(s), hit = fresh ? undefined : rigs.get(s.cam); if (hit && hit.moves === s.moves && (!hit.r.rides || hit.layers === s.layers)) return hit.r;
  const clips: V[] = []; for (const c of liveMoves(s).map(c => ({ ...c })).sort((a, b) => a.start - b.start)) {
    // pieces that still lie next to each other play as the one movement they were cut from
    const a = clips.find(a => Math.abs(a.end - c.start) < 1e-4 && Math.abs(a.src + a.dur - c.src) < 1e-4 && twin(a) === twin(c)); if (a) { a.dur += c.dur; a.end = a.start + a.dur; a.ids.push(c.id); continue; } clips.push({ ...c, end: c.start + c.dur, no: clips.length, ids: [c.id] }); }
  const by: Rig['by'] = {}; for (const ch of CHANS) { const cs: Cluster[] = []; for (const c of clips) { if (!has(c, ch)) continue; const l = cs[cs.length - 1]; if (l && c.start <= l.E + 1e-6) { l.clips.push(c); l.E = Math.max(l.E, c.end); } else cs.push({ S: c.start, E: c.end, clips: [c] }); } by[ch] = cs; }
  const r: Rig = { s, clips, by, base: new Map(), rides: clips.some(c => c.route) || !!s.cam.lock }; if (!fresh) rigs.set(s.cam, { moves: s.moves, layers: s.layers, lock: s.cam.lock, r }); return r;
}
const anchorEase = (): Ease => ease('inout'), smooth = (x: number) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
/** The keyframes that count after a group of clips has ended at E with value v. */
function after(tr: Track<any>, E: number, v: any): Track<any> { const k = tr.keys.filter(k => k.t > E + 1e-6); return { base: v, keys: k.length ? [{ id: '', t: E, v, e: anchorEase() } as Key<any>, ...k] : [] }; }
/** The camera without clips, from the end of cluster j on. */
function baseOf(r: Rig, ch: Chan, j: number): (t: number) => any {
  const key = ch + j, hit = r.base.get(key); if (hit) return hit; const s = r.s, c = s.cam; let f: (t: number) => any;
  if (j === 0) f = ch === 'pos' ? t => { const q = c.lock ? sampleScene0(s, t) : null; return q ? [q.lng, q.lat] : samplePos(c, t, u => val(r, 'zoom', u)); } : ch === 'bearing' && c.lock?.turn ? t => sampleScene0(s, t).bearing : t => sampleNum(c[ch], t);
  else {
    const E = r.by[ch]![j - 1].E, v = val(r, ch, E);
    if (ch === 'pos') {
      if (c.lock) f = t => { const q = sampleScene0(s, t); return slerp(v, [q.lng, q.lat], smooth(t - E)); };
      else if (c.lng && c.lat) { const n = c.lng.keys.find(k => k.t > E + 1e-6), a = after(c.lng, E, n ? near(n.v, v[0]) : v[0]), b = after(c.lat, E, v[1]); f = t => [sampleNum(a, t), sampleNum(b, t)]; }
      else { const p = { ...c, pos: after(c.pos, E, v), lng: undefined, lat: undefined }; f = t => samplePos(p, t, u => val(r, 'zoom', u)); }
    } else { const n = c[ch].keys.find(k => k.t > E + 1e-6), a = after(c[ch], E, ch === 'bearing' && n ? near(n.v, v) : v); f = t => sampleNum(a, t); if (ch === 'bearing' && c.lock?.turn) f = t => { const q = sampleScene0(s, t).bearing; return v + wrap(q - v) * smooth(t - E); }; }
  }
  r.base.set(key, f); return f;
}
/** Value of one property. `below` stops under a clip, which gives the state that clip starts from. */
function val(r: Rig, ch: Chan, t: number, below?: V): any {
  const cs = r.by[ch]!; let j = -1; for (let i = 0; i < cs.length; i++) if (cs[i].S <= t + 1e-9) j = i; else break;
  if (j < 0) return baseOf(r, ch, 0)(t); const q = cs[j]; if (t > q.E + 1e-9) return baseOf(r, ch, j + 1)(t);
  let v = baseOf(r, ch, j)(t); for (const c of q.clips) { if (below && c.no >= below.no || c.start > t + 1e-9) break; v = apply(r, c, ch, v, Math.min(t, c.end)); } return v;
}
const fromOf = (r: Rig, c: V): Cam => { if (c.from) return c.from; const g = (ch: Chan) => val(r, ch, c.start, c), z: any = { zoom: g('zoom'), bearing: g('bearing'), pitch: g('pitch'), roll: g('roll'), fov: g('fov'), lng: 0, lat: 0 }; c.from = z; const p = g('pos'); z.lng = p[0]; z.lat = p[1]; return z; };
const curve = (c: MotionClip, u: number) => { const e = c.ease ?? anchorEase(); u = clamp(u, 0, 1); return e.k === 'bezier' ? bezier(e.p, u) : e.k === 'smooth' ? u : e.k === 'hold' ? (u >= 1 ? 1 : 0) : segCurve(e, 1, 1, u); };
/** How much of the clip counts, with its blending back out. */
const amount = (c: MotionClip, s: number) => c.weight * (c.out > 0 ? smooth((c.len - s) / c.out) : 1);
/** Share of the way to a goal, for a piece that may have been cut from a longer movement. */
const share = (w: number, w0: number) => w0 >= .9999 ? (w >= .9999 ? 1 : 0) : (w - w0) / (1 - w0);
function apply(r: Rig, c: V, ch: Chan, v: any, t: number): any {
  const s = c.src + (t - c.start), u = clamp(s / c.len, 0, 1), u0 = clamp(c.src / c.len, 0, 1), k: any = c.use.includes(ch) ? kindOf(c)[ch] : undefined, a = amount(c, s), a0 = c.src > 0 ? amount(c, c.src) : 0; let out = v;
  if (k) {
    const f = fromOf(r, c), w = (x: number, am: number) => curve(c, x) * am, blend = () => c.src > 1e-6 ? smooth((s - c.src) / Math.max(.4, c.in)) * a : (c.in > 0 ? smooth(s / c.in) : 1) * a;
    if (ch === 'pos') {
      if (k.to) { const to = k.to(c, f) as LngLat | null; if (to) { let g = share(w(u, a), c.src > 0 ? w(u0, a0) : 0); const zc = c.use.includes('zoom') && !c.v.rise && kindOf(c).zoom as any; if (zc && a > .999 && c.src < 1e-6) { const z0 = f.zoom, z1 = zc.to ? zc.to(f, c) : zc.by ? z0 + zc.by(1, c, f) * c.power : z0; if (Math.abs(z1 - z0) > .3) g = (2 ** (-(z1 - z0) * curve(c, u)) - 1) / (2 ** (z0 - z1) - 1); } out = slerp(v, to, clamp(g, -.2, 1.2)); } }
      else if (k.go) { const x = k.go(curve(c, u), c, f), y = k.go(curve(c, u0), c, f); out = step(v, x.head, (x.ang * a - y.ang * a0) * c.power); }
      else if (k.spin) out = [v[0] + (k.spin(curve(c, u), c) * a - k.spin(curve(c, u0), c) * a0) * c.power, v[1]];
      else { const p = k.track(r.s, c, t); if (p) out = slerp(v, p, blend()); }
    } else if (k.to) { let to = k.to(f, c) as number; if (ch === 'pitch' && c.power !== 1) to = clamp(f.pitch + (to - f.pitch) * c.power, 0, 85); if (ch === 'bearing') to = near(v, to); out = v + (to - v) * share(w(u, a), c.src > 0 ? w(u0, a0) : 0); }
    else if (k.by) { const x = k.by(curve(c, u), c, f) * a, y = c.src > 0 ? k.by(curve(c, u0), c, f) * a0 : 0; out = v + (x - y) * c.power; }
    else if (ch === 'zoom' && c.kind === 'travel') { const goal = (kindOf(c).pos as any).to(c, f), z1 = c.v.zoom ?? f.zoom, up = lift(f, goal, z1) * (c.v.rise ?? 1), z = (x: number) => -up * hump(x); out = v + (z1 - v) * share(w(u, a), c.src > 0 ? w(u0, a0) : 0) + (z(curve(c, u)) * a - (c.src > 0 ? z(curve(c, u0)) * a0 : 0)); }
    else { const x = k.track(r.s, c, t, f); if (x !== null) out = v + (ch === 'bearing' ? wrap(x - v) : x - v) * blend(); }
  }
  const z = c.adj; if (z) { if (ch === 'pos') { for (const [i, n] of ['lng', 'lat'].entries()) if (z[n]?.keys.length) { out = [out[0], out[1]]; out[i] += sampleNum(z[n], s) - (c.src > 0 ? sampleNum(z[n], c.src) : 0); } if (z.pos?.keys.length) { const d = samplePair(z.pos, s), d0 = c.src > 0 ? samplePair(z.pos, c.src) : [0, 0]; out = [out[0] + d[0] - d0[0], out[1] + d[1] - d0[1]]; } } else if (z[ch]?.keys.length) out += sampleNum(z[ch], s) - (c.src > 0 ? sampleNum(z[ch], c.src) : 0); }
  return out;
}
function samplePair(tr: Track<LngLat>, t: number): LngLat { const part = (i: 0 | 1) => sampleNum({ base: tr.base[i], keys: tr.keys.map(k => ({ ...k, v: k.v[i], e: k.e.k === 'free' ? anchorEase() : k.e })) }, t); return [part(0), part(1)]; }
/** The point `ang` radians away in direction `head`. */
function step(p: LngLat, head: number, ang: number): LngLat { const h = head * DEG, la = p[1] * DEG, s = Math.sin(la) * Math.cos(ang) + Math.cos(la) * Math.sin(ang) * Math.cos(h), y = Math.asin(clamp(s, -1, 1)); return [p[0] + Math.atan2(Math.sin(h) * Math.sin(ang) * Math.cos(la), Math.cos(ang) - Math.sin(la) * s) / DEG, clamp(y / DEG, -84, 84)]; }

/** The camera of a scene that has movements. */
export function motionCam(s: Scene, t: number): Cam {
  const r = rig(s), p = val(r, 'pos', t); return { lng: wrap(p[0]), lat: clamp(p[1], -84, 84), zoom: clamp(val(r, 'zoom', t), .3, 17.5), bearing: val(r, 'bearing', t), pitch: clamp(val(r, 'pitch', t), 0, 85), roll: val(r, 'roll', t), fov: clamp(val(r, 'fov', t), 5, 120) };
}
/** The clip that a hand-made change of this property belongs to at time t, if one is running. */
export function clipAt(s: Scene, ch: Chan, t: number): string | null { if (!s.moves?.length) return null; const q = rig(s).by[ch]!.find(q => t > q.S + 1e-6 && t <= q.E + 1e-6); if (!q) return null; const c = [...q.clips].reverse().find(c => c.start < t - 1e-6 && t <= c.end + 1e-6); if (!c) return null; const own = s.moves.filter(m => c.ids.includes(m.id)); return (own.find(m => t > m.start + 1e-6 && t <= m.start + m.dur + 1e-6) ?? own[0]).id; }
/** End of the last clip before t that moves this property. */
export function lastEnd(s: Scene, ch: Chan, t: number): number | null { if (!s.moves?.length) return null; const q = rig(s).by[ch]!.filter(q => q.E <= t + 1e-6); return q.length ? q[q.length - 1].E : null; }
/** Whether anything moves this property at all. */
export const moved = (s: Scene, ch: Chan) => !!s.moves?.length && rig(s).by[ch]!.length > 0;

// ---------- turning movements into keyframes
type Hermite = { t: number; v: number; m: number };
/** Fits smooth curves to a function, close enough that the eye sees no difference. */
export function fit(f: (t: number) => number, a: number, b: number, tol: number, fps = 60): Key[] {
  const h = 1 / 960, slope = (t: number, side: -1 | 1) => side > 0 ? (f(t + h) - f(t)) / h : (f(t) - f(t - h)) / h, segs: { p: Hermite; q: Hermite }[] = [];
  const go = (x: number, y: number, deep: number) => { const p = { t: x, v: f(x), m: slope(x, 1) }, q = { t: y, v: f(y), m: slope(y, -1) }, d = y - x; let bad = 0; for (let i = 1; i < 12; i++) { const u = i / 12, u2 = u * u, u3 = u2 * u, z = (2 * u3 - 3 * u2 + 1) * p.v + (u3 - 2 * u2 + u) * d * p.m + (3 * u2 - 2 * u3) * q.v + (u3 - u2) * d * q.m; bad = Math.max(bad, Math.abs(z - f(x + d * u))); } const mid = Math.round((x + y) / 2 * fps) / fps; if (bad > tol && deep < 7 && mid > x + 1.5 / fps && mid < y - 1.5 / fps) { go(x, mid, deep + 1); go(mid, y, deep + 1); } else segs.push({ p, q }); };
  go(a, b, 0); const keys: Key[] = segs.map(s => ({ id: uid(), t: s.p.t, v: s.p.v, e: { k: 'free', o: [1 / 3, s.p.m], i: [1 / 3, s.q.m] } })); keys.push({ id: uid(), t: b, v: f(b), e: anchorEase() }); return keys;
}
/** Replaces movements by keyframes that give the same picture. */
export function bake(s: Scene, ids: string[]) {
  const all = s.moves ?? [], r = rig({ ...s, moves: all.map(m => ({ ...m })), cam: { ...s.cam } }), pick = r.clips.filter(c => c.ids.some(i => ids.includes(i))), put: [string, Track<any>][] = [], strip: [string[], Chan][] = [], cam = s.cam;
  for (const ch of CHANS) for (const q of r.by[ch]!) { if (!q.clips.some(c => pick.includes(c))) continue; const f = (t: number) => val(r, ch, clamp(t, q.S, q.E));
    if (ch === 'pos') { let last = f(q.S)[0]; const lng = new Map<number, number>(), L = (t: number) => { const k = Math.round(t * 1e6), x = f(t)[0]; if (!lng.has(k)) lng.set(k, near(last, x)); return lng.get(k)!; }; void L; const base = f(q.S)[0]; put.push(['lng', { base: 0, keys: unwrap(fit(t => near(base, f(t)[0]), q.S, q.E, 2e-4 * 40 / 2 ** Math.max(0, val(r, 'zoom', q.E) - 2))) }], ['lat', { base: 0, keys: fit(t => f(t)[1], q.S, q.E, 2e-4 * 40 / 2 ** Math.max(0, val(r, 'zoom', q.E) - 2)) }]); last = 0; }
    else put.push([ch, { base: 0, keys: fit(f, q.S, q.E, ch === 'zoom' ? .004 : .06) }]);
    for (const c of q.clips) strip.push([c.ids, ch]); }
  if (put.some(p => p[0] === 'lng') && !cam.lng) splitTracks(s, r);
  for (const [n, tr] of put) { const old = (cam as any)[n] as Track, a = tr.keys[0].t, b = tr.keys[tr.keys.length - 1].t; for (const t of [a, b]) insertKey(old, t); const next = old.keys.find(k => k.t > b + 1e-6); if (next && (n === 'bearing' || n === 'lng')) { const d = near(next.v, tr.keys[tr.keys.length - 1].v) - tr.keys[tr.keys.length - 1].v; for (const k of tr.keys) k.v += d; }
    old.keys = [...old.keys.filter(k => k.t < a - 1e-6 || k.t > b + 1e-6), ...tr.keys].sort((x, y) => x.t - y.t); }
  for (const [ids2, ch] of strip) for (const m of s.moves!) if (ids2.includes(m.id)) { m.use = m.use.filter(x => x !== ch); if (m.adj) { delete m.adj[ch]; if (ch === 'pos') { delete m.adj.lng; delete m.adj.lat; } } }
  const gone = new Set(pick.flatMap(c => c.ids)); s.moves = s.moves!.filter(m => !gone.has(m.id)); if (put.some(p => p[0] === 'lng' || p[0] === 'bearing')) delete cam.lock; delete cam.auto;
}
const unwrap = (k: Key[]) => { let l = k[0]?.v ?? 0; for (const q of k) { q.v = near(l, q.v); l = q.v; } return k; };
/** Gives position its own longitude and latitude keyframes without changing the path. */
function splitTracks(s: Scene, r: Rig, tol = (_a: number, _b: number) => .002) {
  const c = s.cam, k = c.pos.keys; c.lng = { base: c.pos.base[0], keys: [] }; c.lat = { base: c.pos.base[1], keys: [] }; if (k.length < 2) { for (const q of k) { c.lng.keys.push({ id: uid(), t: q.t, v: q.v[0], e: anchorEase() }); c.lat.keys.push({ id: uid(), t: q.t, v: q.v[1], e: anchorEase() }); } return; }
  const cam = { ...c, lng: undefined, lat: undefined }, f = (t: number) => samplePos(cam, t, u => val(r, 'zoom', u)); let last = f(k[0].t)[0]; for (let i = 0; i < k.length - 1; i++) { const a = k[i].t, b = k[i + 1].t, x0 = last, A = fit(t => near(x0, f(t)[0]), a, b, tol(a, b)), B = fit(t => f(t)[1], a, b, tol(a, b)); unwrap(A); last = A[A.length - 1].v; for (const [tr, q] of [[c.lng, A], [c.lat, B]] as const) { if (tr.keys.length) tr.keys.pop(); tr.keys.push(...q); } }
}

// ---------- exact cuts
/** Puts a key on a curve without changing its shape. Returns its id. `norm` is for colours and places, whose curves run from 0 to 1. */
export function insertKey(tr: Track<any>, t: number, read?: (t: number) => any): string | null {
  const k = tr.keys; if (!k.length) return null; const old = k.find(q => Math.abs(q.t - t) < 1e-4); if (old) return old.id; const num = typeof k[0].v === 'number' && !read;
  const v = read ? read(t) : sampleNum(tr, t), id = uid(), i = k.findIndex(q => q.t > t); if (i <= 0) { const e = i === 0 ? { k: 'hold' as const } : anchorEase(); k.push({ id, t, v, e }); k.sort((a, b) => a.t - b.t); return id; }
  const a = k[i - 1], b = k[i], dt = b.t - a.t; if (a.e.k === 'hold') { k.splice(i, 0, { id, t, v, e: { k: 'hold' } }); return id; }
  if (a.e.k === 'smooth' && num) { for (const j of [i - 2, i - 1, i]) if (k[j]?.e.k === 'smooth' && k[j + 1]) k[j].e = freeSmooth(k, j); } if (a.e.k === 'smooth') { k.splice(i, 0, { id, t, v, e: { k: 'smooth' } }); return id; }
  // places run in kilometres along the way, colours from 0 to 1
  const km = !num && Array.isArray(a.v), dv = num ? b.v - a.v : km ? angle(a.v, b.v) * RE / 1000 : 1, e = a.e, P = e.k === 'bezier' ? [[0, 0], [e.p[0] * dt, e.p[1] * dv], [e.p[2] * dt, e.p[3] * dv], [dt, dv]] : [[0, 0], [e.o[0] * dt, e.o[0] * dt * e.o[1]], [dt - e.i[0] * dt, dv - e.i[0] * dt * e.i[1]], [dt, dv]];
  let lo = 0, hi = 1; const x = t - a.t, X = (s: number) => { const r = 1 - s; return 3 * r * r * s * P[1][0] + 3 * r * s * s * P[2][0] + s * s * s * dt; }; for (let n = 0; n < 60; n++) { const m = (lo + hi) / 2; if (X(m) < x) lo = m; else hi = m; } const s = (lo + hi) / 2, L = (p: number[], q: number[]) => [p[0] + (q[0] - p[0]) * s, p[1] + (q[1] - p[1]) * s];
  const p01 = L(P[0], P[1]), p12 = L(P[1], P[2]), p23 = L(P[2], P[3]), p012 = L(p01, p12), p123 = L(p12, p23), m = L(p012, p123), h = (p: number[], q: number[], d: number): [number, number] => { const w = q[0] - p[0]; return w < 1e-9 ? [0, 0] : [w / d, (q[1] - p[1]) / w]; }, f = num || km ? 1 : m[1] || 1e-9, g = num || km ? 1 : 1 - m[1] || 1e-9, sc = (z: [number, number], w: number): [number, number] => [z[0], z[1] / w];
  a.e = { k: 'free', o: sc(h(P[0], p01, x), f), i: sc(h(p012, m, x), f) }; k.splice(i, 0, { id, t, v, e: { k: 'free', o: sc(h(m, p123, dt - x), g), i: sc(h(p23, P[3], dt - x), g) } }); return id;
}
const freeSmooth = (k: Key[], i: number): Ease => { const m = (j: number) => { if (j <= 0 || j >= k.length - 1) return 0; const a = (k[j].v - k[j - 1].v) / (k[j].t - k[j - 1].t), b = (k[j + 1].v - k[j].v) / (k[j + 1].t - k[j].t); return a * b <= 0 ? 0 : 2 * a * b / (a + b); }; return { k: 'free', o: [1 / 3, m(i)], i: [1 / 3, m(i + 1)] }; };
/** Cuts the camera itself: every property that moves gets a keyframe here, and the motion stays as it was. */
export function cutCamera(s: Scene, t: number) {
  const c = s.cam, old = plain(c), read = { ...s, cam: old, moves: undefined } as Scene; let n = 0;
  const inside = (tr: Track<any>) => tr.keys.length > 1 && t > tr.keys[0].t + 1e-4 && t < tr.keys[tr.keys.length - 1].t - 1e-4;
  for (const ch of ['zoom', 'bearing', 'pitch', 'roll', 'fov'] as const) if (inside(c[ch]) && insertKey(c[ch], t)) n++;
  if (c.lng && c.lat) { for (const ch of ['lng', 'lat'] as const) if (inside(c[ch]!) && insertKey(c[ch]!, t)) n++; }
  else if (inside(c.pos)) {
    n++; insertKey(c.pos, t, u => samplePos(old, u)); let off = 0; const k = old.pos.keys, i = k.findIndex(q => q.t > t), a = k[Math.max(0, i - 2)].t, b = k[Math.min(k.length - 1, i + 1)].t;
    for (let j = 1; j < 60; j++) { const u = a + (b - a) * j / 60; off = Math.max(off, angle(samplePos(c, u), samplePos(old, u)) * radiusPx(sampleNum(old.zoom, u))); }
    // a path that bends through its points cannot take one more without changing, so it goes on as longitude and latitude
    if (off > .4) { c.pos = plain(old.pos); splitTracks(s, rig(read), (x, y) => 60 / radiusPx(Math.max(sampleNum(old.zoom, x), sampleNum(old.zoom, y))) * .3); insertKey(c.lng!, t); insertKey(c.lat!, t); }
  } return n;
}
const plain = <T,>(v: T): T => JSON.parse(JSON.stringify(v));
attach.motion = motionCam;
