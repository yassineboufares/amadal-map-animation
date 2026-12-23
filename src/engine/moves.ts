/* Ready-made camera moves. Each one only writes ordinary keyframes, which stay fully editable. */
import { copyEase, ease, fitZoom, heading, keyTimes, sampleScene, setKey, angle, slerp } from './camera';
import { journeyEnd, legTimes, progressAt, routeAt, routePath } from './routes';
import type { Cam, CameraTracks, Ease, LngLat, RouteLayer, Scene } from './types';
import { channels, clamp } from './types';

export interface Target { name: string; lng: number; lat: number; bbox?: number[] }
export interface MoveCtx { from: Cam; target: Target; other?: Target; aspect: number; start: number; dur: number; power: number; dir: 1 | -1; route?: RouteLayer }
type K = { t: number; c: Partial<Cam>; e?: Ease };
export interface Move { id: string; name: string; note: string; dur: number; dir?: [string, string]; needs?: 'route' | 'two'; /** Rides on the route instead of writing positions. */ lock?: { delay: number; smooth: number; turn: number }; keys: (m: MoveCtx) => K[] }
const cine = () => ease('cinematic'), io = () => ease('inout'), lin = () => ease('linear'), thru = () => ease('through');
const tz = (m: MoveCtx) => m.target.bbox ? fitZoom(m.target.bbox, m.aspect) : Math.max(8.2, m.from.zoom);
const at = (p: { lng: number; lat: number }) => ({ lng: p.lng, lat: p.lat });

export const MOVES: Move[] = [
  { id: 'deep', name: 'Deep zoom', note: 'From space down to a place', dur: 6, keys: m => [{ t: 0, c: { lng: m.target.lng - 34 * m.dir, lat: m.target.lat * .55, zoom: 1.6, pitch: 0, bearing: 0, roll: 0 }, e: cine() }, { t: 1, c: { ...at(m.target), zoom: tz(m), pitch: 48 * m.power, bearing: 14 * m.dir * m.power, roll: 0 } }], dir: ['From west', 'From east'] },
  { id: 'reveal', name: 'Earth reveal', note: 'Rise from a place until the globe appears', dur: 6, keys: m => [{ t: 0, c: { ...at(m.target), zoom: tz(m), pitch: 55 * m.power, bearing: 20 * m.power * m.dir, roll: 0 }, e: cine() }, { t: 1, c: { ...at(m.target), zoom: 1.7, pitch: 0, bearing: 0, roll: 0 } }] },
  { id: 'orbit', name: 'Orbit', note: 'Circle around the target', dur: 8, dir: ['Clockwise', 'Reverse'], keys: m => { const p = Math.max(48, m.from.pitch); return [{ t: 0, c: { ...at(m.target), zoom: Math.max(m.from.zoom, m.target.bbox ? tz(m) : 7), pitch: p, bearing: m.from.bearing }, e: ease('linear') }, { t: 1, c: { bearing: m.from.bearing - 180 * m.power * m.dir, pitch: p } }]; } },
  { id: 'flyover', name: 'Fly over', note: 'Glide low across the landscape', dur: 8, dir: ['Forward', 'Backward'], keys: m => { const z = clamp(m.from.zoom, 7.5, 12), len = 900 / 2 ** (z - 5) * m.power, b = m.from.bearing * Math.PI / 180, go = (f: number): LngLat => [m.target.lng + Math.sin(b) * len * f * .02 / Math.cos(m.target.lat * Math.PI / 180), m.target.lat + Math.cos(b) * len * f * .02], a = go(-m.dir), z1 = go(m.dir); return [{ t: 0, c: { lng: a[0], lat: a[1], zoom: z, pitch: 66, bearing: m.from.bearing }, e: thru() }, { t: .5, c: { ...at(m.target), zoom: z + .15, pitch: 70, bearing: m.from.bearing + 5 * m.dir }, e: thru() }, { t: 1, c: { lng: z1[0], lat: z1[1], zoom: z, pitch: 66, bearing: m.from.bearing + 10 * m.dir } }]; } },
  { id: 'push', name: 'Push in', note: 'Slow move closer', dur: 5, keys: m => [{ t: 0, c: { ...m.from }, e: io() }, { t: 1, c: { ...m.from, zoom: m.from.zoom + .9 * m.power } }] },
  { id: 'pull', name: 'Pull back', note: 'Slow move away', dur: 5, keys: m => [{ t: 0, c: { ...m.from }, e: io() }, { t: 1, c: { ...m.from, zoom: Math.max(.5, m.from.zoom - .9 * m.power) } }] },
  { id: 'tilt', name: 'Tilt reveal', note: 'From straight down to the horizon', dur: 5, keys: m => [{ t: 0, c: { ...m.from, pitch: 0 }, e: cine() }, { t: 1, c: { ...m.from, pitch: clamp(68 * m.power, 20, 80), zoom: m.from.zoom + .3 } }] },
  { id: 'follow', name: 'Follow route', note: 'Travel along with a route', dur: 6, needs: 'route', keys: m => {
    const r = m.route!, n = 7, ks: K[] = []; let len = 0; for (let i = 1; i < r.pts.length; i++) len += angle([r.pts[i - 1].lng, r.pts[i - 1].lat], [r.pts[i].lng, r.pts[i].lat]);
    const z = clamp(Math.log2(2.6 / Math.max(len, 1e-4)) + 1.6 * m.power, 2, 12); let last = 0;
    for (let i = 0; i <= n; i++) { const f = i / n, p = routeAt(r, f).p, q = routeAt(r, Math.min(1, f + .08)).p, p0 = routeAt(r, Math.max(0, f - .08)).p; let h = heading(p0, q); if (i) h = last + ((h - last + 540) % 360 - 180); last = h; ks.push({ t: f, c: { lng: p[0], lat: p[1], zoom: z + (i === 0 || i === n ? .5 : 0), pitch: 52, bearing: h * .35 * m.power }, e: thru() }); } return ks; } },
  { id: 'travel', name: 'Point to point', note: 'Lift off, cross the map, land', dur: 6, needs: 'two', keys: m => {
    const a = m.target, b = m.other!, w = angle([a.lng, a.lat], [b.lng, b.lat]), mid = clamp(Math.log2(1.9 / Math.max(w, 1e-4)) + .6, 1.3, 9), za = a.bbox ? fitZoom(a.bbox, m.aspect) : Math.max(7, mid + 1.5), zb = b.bbox ? fitZoom(b.bbox, m.aspect) : Math.max(7, mid + 1.5), c = slerp([a.lng, a.lat], [b.lng, b.lat], .5);
    return [{ t: 0, c: { ...at(a), zoom: za, pitch: 45 * m.power, bearing: 0 }, e: ease('in') }, { t: .5, c: { lng: c[0], lat: c[1], zoom: mid, pitch: 12, bearing: 0 }, e: ease('out') }, { t: 1, c: { ...at(b), zoom: zb, pitch: 50 * m.power, bearing: 12 * m.dir } }]; } },
  { id: 'pan', name: 'Cinematic pan', note: 'Slide sideways across the frame', dur: 6, dir: ['To the right', 'To the left'], keys: m => { const half = 620 / (512 * 2 ** m.from.zoom / 360) * m.power, b = m.from.bearing * Math.PI / 180, o = (s: number) => ({ lng: m.from.lng + Math.cos(b) * half * s / Math.cos(m.from.lat * Math.PI / 180), lat: clamp(m.from.lat - Math.sin(b) * half * s, -80, 80) }); return [{ t: 0, c: { ...m.from, ...o(-m.dir) }, e: io() }, { t: 1, c: { ...m.from, ...o(m.dir) } }]; } },
  { id: 'spin', name: 'Globe rotation', note: 'The Earth turns slowly in space', dur: 10, dir: ['Eastward', 'Westward'], keys: m => { const z = Math.min(m.from.zoom, 1.9), lat = clamp(m.from.lat, -35, 35), a = m.from.lng; return [0, 1, 2].map(i => ({ t: i / 2, c: { lng: a + i * 60 * m.power * m.dir, lat, zoom: z, pitch: 0, bearing: 0, roll: 0 }, e: lin() })); } },
  { id: 'crane', name: 'Crane up', note: 'Rise from the ground and look down', dur: 6, keys: m => [{ t: 0, c: { ...at(m.target), zoom: tz(m) + .9 * m.power, pitch: 76, bearing: m.from.bearing }, e: cine() }, { t: 1, c: { ...at(m.target), zoom: tz(m) - .7 * m.power, pitch: 24, bearing: m.from.bearing + 12 } }] },
  { id: 'spiral', name: 'Spiral down', note: 'Turn while diving to the target', dur: 7, dir: ['Clockwise', 'Reverse'], keys: m => [{ t: 0, c: { ...at(m.target), zoom: tz(m) - 3, pitch: 8, bearing: m.from.bearing + 170 * m.power * m.dir, roll: 0 }, e: cine() }, { t: 1, c: { ...at(m.target), zoom: tz(m) + .3, pitch: 56, bearing: m.from.bearing, roll: 0 } }] },
  { id: 'snap', name: 'Snap zoom', note: 'A fast punch in, for impact', dur: 1.2, keys: m => [{ t: 0, c: { ...m.from }, e: { k: 'bezier', p: [.8, 0, .1, 1] } }, { t: 1, c: { ...at(m.target), zoom: Math.max(tz(m), m.from.zoom + 2.2 * m.power), pitch: m.from.pitch, bearing: m.from.bearing } }] },
  { id: 'drift', name: 'Slow drift', note: 'Barely moves, good under narration', dur: 10, dir: ['Right', 'Left'], keys: m => [{ t: 0, c: { ...m.from }, e: lin() }, { t: 1, c: { ...m.from, zoom: m.from.zoom + .22 * m.power, bearing: m.from.bearing + 7 * m.power * m.dir } }] },
  { id: 'horizon', name: 'Look to the horizon', note: 'Raise the view until the sky appears', dur: 6, keys: m => [{ t: 0, c: { ...m.from }, e: io() }, { t: 1, c: { ...m.from, pitch: clamp(82 * m.power, 40, 84), zoom: m.from.zoom + .5 } }] },
  { id: 'dolly', name: 'Dolly zoom', note: 'The background stretches, the target stays', dur: 5, dir: ['Stretch', 'Squeeze'], keys: m => { const w = m.dir > 0 ? [18, 62] : [62, 18], f = (x: number) => 36 + (x - 36) * m.power, c = { ...at(m.target), zoom: Math.max(m.from.zoom, m.target.bbox ? tz(m) : 9), pitch: Math.max(60, m.from.pitch), bearing: m.from.bearing }; return [{ t: 0, c: { ...c, fov: f(w[0]) }, e: io() }, { t: 1, c: { ...c, fov: f(w[1]) } }]; } },
  { id: 'bank', name: 'Banked turn', note: 'Lean into a curve like an aircraft', dur: 7, dir: ['To the right', 'To the left'], keys: m => { const b = m.from.bearing, z = Math.max(m.from.zoom, m.target.bbox ? tz(m) : 7), r = 14 * m.power * m.dir; return [{ t: 0, c: { ...at(m.target), zoom: z, pitch: 58, bearing: b, roll: 0 }, e: thru() }, { t: .5, c: { ...at(m.target), zoom: z + .25, pitch: 62, bearing: b + 45 * m.power * m.dir, roll: r }, e: thru() }, { t: 1, c: { ...at(m.target), zoom: z + .4, pitch: 58, bearing: b + 90 * m.power * m.dir, roll: 0 } }]; } },
  { id: 'chase', name: 'Chase the traveller', note: 'Sit behind it and turn with the road', dur: 6, needs: 'route', lock: { delay: .15, smooth: .9, turn: .8 }, keys: m => { const z = rideZoom(m); return [{ t: 0, c: { zoom: z - .4, pitch: 58, bearing: 0, roll: 0 }, e: io() }, { t: 1, c: { zoom: z + .2, pitch: 66, bearing: 0, roll: 0 } }]; } },
  { id: 'bird', name: 'Above the traveller', note: 'Straight down, moving with it', dur: 6, needs: 'route', lock: { delay: 0, smooth: .5, turn: 0 }, keys: m => { const z = rideZoom(m); return [{ t: 0, c: { zoom: z - .6, pitch: 0, bearing: 0, roll: 0 }, e: io() }, { t: 1, c: { zoom: z, pitch: 0, bearing: 0, roll: 0 } }]; } },
];
/** Close enough to see the traveller move, wide enough to see where it goes. */
const rideZoom = (m: MoveCtx) => { const p = m.route!.pts; let w = routePath(m.route!).total; if (!w) for (let i = 1; i < p.length; i++) w += angle([p[i - 1].lng, p[i - 1].lat], [p[i].lng, p[i].lat]) * 1.25; return clamp(Math.log2(6.5 / Math.max(w / Math.max(1, p.length - 1), 1e-5)) + 1.2 * m.power, 2.5, 14); };
/** Replaces the camera keys inside the move's time range with the keys of the move. */
export function applyMove(s: Scene, mv: Move, m: MoveCtx) {
  const end = m.start + m.dur, cam = s.cam; if (end > s.dur) s.dur = Math.round(end * 100) / 100;
  delete cam.lng; delete cam.lat; delete cam.lock; delete cam.auto;
  const lens = mv.id === 'dolly'; if (mv.lock && m.route) cam.lock = { id: m.route.id, ...mv.lock };
  for (const ch of channels(cam)) if (ch !== 'fov' || lens) (cam[ch]!.keys as any[]) = (cam[ch]!.keys as any[]).filter(k => k.t < m.start - .01 || k.t > end + .01);
  for (const k of mv.keys(m)) {
    const t = m.start + k.t * m.dur, e = k.e ?? io(), c = k.c;
    const put = (ch: keyof CameraTracks, v: any) => { const id = setKey(cam[ch] as any, t, v, e); (cam[ch] as any).keys.find((x: any) => x.id === id).e = copyEase(e); };
    if (c.lng !== undefined) put('pos', [c.lng, c.lat]);
    for (const ch of ['zoom', 'bearing', 'pitch', 'roll'] as const) if (c[ch] !== undefined) put(ch, c[ch]); if (lens && c.fov) put('fov', c.fov);
  }
}
export const lastKeyTime = (s: Scene) => keyTimes(s.cam).at(-1) ?? 0;
export const camAt = (s: Scene, t: number) => sampleScene(s, t);
