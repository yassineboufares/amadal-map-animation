/* Journeys: several stops, each part with its own way of travelling. Builds the timing and the camera as ordinary keyframes. */
import { DEFAULT_FOV, angle, ease, heading } from './camera';
import { setKey } from './anim';
import { route, text } from './defaults';
import { RE } from './camera';
import { journeyEnd, legTimes, progressAt, routeAt, routePath, timeLegs, travelMode } from './routes';
import type { Cam, Ease, Leg, LegCam, LngLat, RouteLayer, Scene, Stop, Transport } from './types';
import { clamp } from './types';

export const newLeg = (by: Transport, km = 500, first = false): Leg => ({ by, src: travelMode(by) === 'air' ? 'flight' : travelMode(by) === 'sea' ? 'drawn' : 'roads', head: by, dur: legSeconds(by, km), wait: first ? 0 : .8, cam: travelMode(by) === 'air' ? 'wide' : 'follow' });
/** A comfortable screen time for a distance: longer trips get more, but not in proportion. */
export const legSeconds = (by: Transport, km: number) => Math.round(clamp((by === 'plane' ? 2 : 2.6) + Math.log10(Math.max(1, km)) * (by === 'plane' ? .7 : 1.1), 2.5, 7) * 10) / 10;
export const kmBetween = (a: Stop, b: Stop) => angle([a.lng, a.lat], [b.lng, b.lat]) * RE / 1000;
export function journey(pts: Stop[], by: Transport | Transport[], start = 0, x: Partial<RouteLayer> = {}): RouteLayer {
  const legs = pts.slice(1).map((p, i) => newLeg(Array.isArray(by) ? by[i] ?? by[by.length - 1] : by, kmBetween(pts[i], p), i === 0)), l = route(pts, start, 5, { legs, mode: 'arc', head: legs[0]?.by ?? 'plane', stops: true, height: .32, outAnim: 'none', width: 6, style: text({ look: 'tag', size: 28 }), ...x }); if (legs.length) { const end = timeLegs(l); l.dur = Math.round((end - start + 1.2) * 100) / 100; } return l;
}
export const nameJourney = (l: RouteLayer) => { const n = l.pts.map(p => p.name).filter(Boolean); l.name = n.length < 2 ? 'Journey' : n.length > 2 ? `${n[0]} to ${n[n.length - 1]}, ${n.length} stops` : `${n[0]} to ${n[1]}`; };
/** Keeps the parts in step with the stops after one is added, removed or moved. */
export function syncLegs(l: RouteLayer, by: Transport = 'plane') { const n = Math.max(0, l.pts.length - 1), g = l.legs ??= []; while (g.length < n) { const i = g.length; g.push(newLeg(g[i - 1]?.by ?? by, kmBetween(l.pts[i], l.pts[i + 1]), i === 0)); } g.length = n; if (g[0]) g[0].wait = Math.min(g[0].wait, 1); }
/** Rewrites the timing after the number or order of stops has changed. */
export function retime(s: Scene, l: RouteLayer) { if (!l.legs?.length) { delete l.anim; return; } const old = l.dur, end = timeLegs(l); l.dur = Math.round((end - l.start + 1.2) * 100) / 100; if (l.start + l.dur > s.dur || Math.abs(l.start + old - s.dur) < .1) s.dur = Math.round((l.start + l.dur) * 100) / 100; nameJourney(l); }

/** Zoom at which a stretch of `w` radians fills a good part of the frame. */
const frame = (w: number, aspect: number) => clamp(Math.log2(1.75 * Math.min(1, aspect) / Math.max(w, 1e-5)) + 2.05, 1.5, 13.2);
type K = { t: number; c: Partial<Cam>; e: Ease };
/** Camera for a whole journey, as plain keyframes. */
export function journeyCamera(s: Scene, l: RouteLayer, aspect: number, style?: LegCam) {
  const T = legTimes(l), r = routePath(l), ks: K[] = [], thru = (): Ease => ({ k: 'smooth' }); if (!T.length) return;
  const at = (t: number) => routeAt(l, progressAt(l, t)).p, stop = (i: number): LngLat => [l.pts[i].lng, l.pts[i].lat]; let turn = 0;
  const wide = (i: number) => { const q = r.parts[i], P = q.pts.length > 1 ? q.pts : [stop(i), stop(i + 1)]; let w = 0; for (let k = 0; k < P.length; k += Math.max(1, P.length >> 5)) w = Math.max(w, angle(P[0], P[k])); return frame(Math.max(w, angle(stop(i), stop(i + 1))), aspect); };
  T.forEach((x, i) => {
    const how = style ?? l.legs![i].cam ?? 'wide', w = wide(i), next = T[i + 1] ? wide(i + 1) : w, put = (t: number, p: LngLat, zoom: number, pitch: number, bearing: number) => ks.push({ t, c: { lng: p[0], lat: p[1], zoom, pitch, bearing }, e: thru() });
    if (i === 0 && l.start > .3) put(0, stop(0), Math.min(13.5, w + 1.6), how === 'top' ? 0 : 44, turn);
    if (how === 'wide') {
      const p = (f: number) => routeAt(l, (i + f) / T.length).p, z = (a: number) => Math.min(13.2, Math.max(w, a) * .35 + w * .65 + .45);
      put(x.from, i ? p(.06) : p(.1), i ? Math.min(z(w), w + .8) : w + .55, 42, turn); put((x.from + x.to) / 2, p(.5), w, 38, turn = turn * .3 + 3 * (i % 2 ? -1 : 1)); put(x.to, p(.92), Math.min(w + .7, (w + next) / 2 + .6), 42, turn);
    } else {
      const n = clamp(Math.round(x.dur * 1.1), 4, 9), z = how === 'top' ? w + 1 : w + clamp(1.1 + (r.parts[i].total * RE / 1000 > 40 ? .7 : 0), 1, 2), near = Math.min(14.5, z + .7);
      for (let k = 0; k <= n; k++) { const t = x.from + x.dur * k / n, a = at(Math.max(x.from, t - x.dur * .12)), b = at(Math.min(x.to, t + x.dur * .12)), edge = k === 0 || k === n; let h = how === 'top' || angle(a, b) < 1e-7 ? turn : heading(a, b); h = turn + ((h * 1 - turn + 540) % 360 - 180) * (how === 'top' ? 0 : .28); turn = clamp(h, -70, 70); put(t, at(t), edge ? near : z, how === 'top' ? 0 : edge ? 48 : 54, turn); }
    }
    const nx = T[i + 1]; if (nx && nx.from - x.to > .3) { const k = ks[ks.length - 1]; ks.push({ t: nx.from - .02, c: { ...k.c, zoom: (k.c.zoom ?? w) + .12 }, e: thru() }); }
  });
  const end = journeyEnd(l), tail = Math.min(s.dur, l.start + l.dur); if (tail - end > .4) { const k = ks[ks.length - 1]; ks.push({ t: tail, c: { ...k.c, zoom: (k.c.zoom ?? 5) + .25 }, e: thru() }); }
  const cam = s.cam; delete cam.lng; delete cam.lat; delete cam.lock; for (const c of ['pos', 'zoom', 'bearing', 'pitch', 'roll'] as const) cam[c].keys = [];
  const add = (c: 'pos' | 'zoom' | 'bearing' | 'pitch', k: K, v: any) => { const id = setKey(cam[c] as any, k.t, v); (cam[c].keys as any[]).find(q => q.id === id).e = { ...k.e }; };
  // keyframes that would crowd each other are left out
  ks.filter((k, i) => !i || k.t - ks[i - 1].t > .12).forEach(k => { add('pos', k, [k.c.lng, k.c.lat]); add('zoom', k, k.c.zoom); add('bearing', k, k.c.bearing); add('pitch', k, k.c.pitch); }); cam.linkPan = true; cam.auto = l.id; cam.roll.base = 0; if (!cam.fov.keys.length) cam.fov.base = DEFAULT_FOV; void ease;
}
/** Points a leg must pass, stops included. */
export const legPoints = (l: RouteLayer, i: number): LngLat[] => [[l.pts[i].lng, l.pts[i].lat], ...(l.legs![i].via ?? []), [l.pts[i + 1].lng, l.pts[i + 1].lat]];
