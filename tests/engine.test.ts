import { describe, expect, it, vi } from 'vitest';
import { EASES, dropKeys, ease, freeOf, hexNum, reverseKeys, sampleColor, sampleNum, scaleKeys, segCurve, setHandle, setKey, shiftKeys, speed, toFree } from '../src/engine/anim';
import { angle, sampleScene, sceneCam } from '../src/engine/camera';
import '../src/engine/overlay';   // tells the camera where elements are
import * as D from '../src/engine/defaults';
import { journey, journeyCamera, legPoints, newLeg, syncLegs } from '../src/engine/journey';
import { upgrade } from '../src/engine/migrate';
import { MOVES, applyMove } from '../src/engine/moves';
import { PROPS, prop, resolve, valueAt } from '../src/engine/props';
import { ahead, legLine, legTimes, locate, progressAt, routeAt, routePath, setLegTime } from '../src/engine/routes';
import { findRoute, readTrack, setServerUrl, signature } from '../src/engine/routing';
import { crc32, zipSink } from '../src/engine/zip';
import type { Key, LngLat, Stop, Track } from '../src/engine/types';

const T = (...k: [number, number, any?][]): Track => ({ base: 0, keys: k.map(([t, v, e], i) => ({ id: 'k' + i, t, v, e: e ?? ease('inout') })) });
const S = (n: string, lng: number, lat: number): Stop => ({ name: n, lng, lat });
const AG = S('Agadir', -9.598, 30.428), MA = S('Marrakech', -7.989, 31.629), CA = S('Casablanca', -7.589, 33.573);
const road = (a: Stop, b: Stop, n = 400): LngLat[] => Array.from({ length: n + 1 }, (_, i) => { const f = i / n; return [a.lng + (b.lng - a.lng) * f + Math.sin(f * 40) * .04 * Math.sin(f * Math.PI), a.lat + (b.lat - a.lat) * f + Math.cos(f * 33) * .03 * Math.sin(f * Math.PI)]; });
function trip() { const l = journey([AG, MA, CA], ['car', 'train']); l.legs!.forEach((g, i) => { g.path = road(l.pts[i], l.pts[i + 1]); }); return l; }

describe('curves', () => {
  it('meets every keyframe exactly, whatever the curve', () => { for (const e of [...EASES.map(x => x.e), { k: 'free', o: [.4, 9], i: [.2, -3] } as any]) { const tr = T([0, 1, e], [2, 5, e], [3, -2, e]); expect(sampleNum(tr, 0)).toBeCloseTo(1, 6); expect(sampleNum(tr, 2)).toBeCloseTo(5, 6); expect(sampleNum(tr, 3)).toBeCloseTo(-2, 6); expect(sampleNum(tr, 9)).toBe(-2); } });
  it('keeps the same motion when a curve becomes handles', () => { for (const { id, e } of EASES) { if (id === 'hold' || id === 'through') continue; const f = toFree(e, 2, 8); for (let u = .05; u < 1; u += .05) expect(segCurve(f, 2, 8, u)).toBeCloseTo(segCurve(e, 2, 8, u), id === 'in' || id === 'out' ? 1 : 3); } });
  it('shows in the speed graph what the value graph really does', () => { const tr = T([0, 0, { k: 'free', o: [.4, 3], i: [.3, 1] }], [4, 10]); const f = (t: number) => sampleNum(tr, t); expect(speed(f, .002)).toBeCloseTo(3, 1); expect(speed(f, 3.998)).toBeCloseTo(1, 1); let area = 0; for (let i = 0; i < 4000; i++) area += speed(f, (i + .5) / 1000) / 1000; expect(area).toBeCloseTo(10, 1); });
  it('passes through without overshooting', () => { const e = ease('through'), tr = T([0, 0, e], [1, 1, e], [2, 1.1, e], [3, 4, e]); let last = -1; for (let t = 0; t <= 3; t += .01) { const v = sampleNum(tr, t); expect(v).toBeGreaterThanOrEqual(last - 1e-9); last = v; } });
  it('keeps both sides of a key together unless it is broken', () => { const k = T([0, 0], [1, 2], [2, 3]).keys; setHandle(k, 1, 'o', .4, 5); expect(freeOf(k, 0).i[1]).toBeCloseTo(5); k[1].br = true; setHandle(k, 1, 'o', .4, 1); expect(freeOf(k, 0).i[1]).toBeCloseTo(5); });
  it('reverses, stretches, moves and removes keyframes', () => { const tr = T([0, 0], [1, 5], [3, 9]), all = new Set(tr.keys.map(k => k.id)); reverseKeys(tr, all); expect(tr.keys.map(k => [k.t, k.v])).toEqual([[0, 9], [2, 5], [3, 0]]); scaleKeys(tr, new Set(tr.keys.map(k => k.id)), 0, 2, 100); expect(tr.keys.map(k => k.t)).toEqual([0, 4, 6]); shiftKeys({ a: tr }, 1); expect(tr.keys[0].t).toBe(1); dropKeys(tr, new Set([tr.keys[0].id])); expect(tr.keys.length).toBe(2); });
  it('blends colours channel by channel', () => { expect(sampleColor(T([0, hexNum('#000000'), ease('linear')], [2, hexNum('#ff8040')]), 1)).toBe('#804020'); });
});
describe('element properties', () => {
  it('runs each property on its own keyframes', () => { const l = D.marker(0, 0, 'A', 0, 10); l.anim = { size: T([0, 50, ease('linear')], [10, 150]), opacity: T([2, 0, ease('linear')], [4, 1]) }; const r = resolve(l, 3); expect(r.size).toBeCloseTo(80); expect(r.opacity).toBeCloseTo(.5); expect(r.lng).toBe(0); expect(valueAt(l, prop('marker', 'size')!, 5)).toBeCloseTo(100); });
  it('gives every kind of element unique property names', () => { for (const p of Object.values(PROPS)) expect(new Set(p.map(x => x.id)).size).toBe(p.length); });
});
describe('journeys', () => {
  it('draws nothing where no road was found, never a straight line', () => { const l = journey([AG, MA], 'car'); expect(l.legs![0].src).toBe('roads'); expect(legLine(l, 0, l.legs![0])).toEqual([]); l.legs![0].err = 'x'; expect(routePath(l).parts[0].pts.length).toBe(0); });
  it('ends each part at its stop at the right moment', () => { const l = trip(), t = legTimes(l); for (const [i, x] of t.entries()) { const p = routeAt(l, progressAt(l, x.to)).p; expect(angle(p, [l.pts[i + 1].lng, l.pts[i + 1].lat])).toBeLessThan(1e-6); } });
  it('moves steadily along the real line, without jumps or flips', () => {
    const l = trip(), p = l.anim!.progress; p.keys.forEach(k => { k.e = ease('linear'); }); const [x] = legTimes(l), r = routePath(l), step = r.parts[0].total / (x.dur * 60); let a = routeAt(l, progressAt(l, x.from)).p, h0: number | null = null, d0 = 0;
    for (let i = 1; i < x.dur * 60 - 1; i++) { const f = progressAt(l, x.from + i / 60), q = routeAt(l, f).p, { d } = locate(r, f); expect(d - d0).toBeCloseTo(step, 7); d0 = d; a = q; const w = r.parts[0].total * .01, u = ahead(l, 0, d, -w)!.p, v = ahead(l, 0, d, w)!.p, h = Math.atan2(v[1] - u[1], v[0] - u[0]); if (h0 !== null) expect(Math.abs(((h - h0 + 9 * Math.PI) % (2 * Math.PI)) - Math.PI)).toBeLessThan(.35); h0 = h; } void a;
  });
  it('stretches one part and keeps keyframes made by hand', () => { const l = trip(), s = D.scene('x', D.EARTH, 20, { layers: [l] }), t0 = legTimes(l), k = setKey(l.anim!.progress, t0[0].from + t0[0].dur / 2, .3); setLegTime(s, l, 0, { dur: t0[0].dur * 2 }); const t1 = legTimes(l); expect(t1[0].dur).toBeCloseTo(t0[0].dur * 2, 5); expect(t1[1].dur).toBeCloseTo(t0[1].dur, 5); expect(l.anim!.progress.keys.find(q => q.id === k)!.v).toBe(.3); setLegTime(s, l, 1, { wait: 3 }); expect(legTimes(l)[1].wait).toBeCloseTo(3, 5); expect(legTimes(l)[0].dur).toBeCloseTo(t0[0].dur * 2, 5); });
  it('writes a camera that is always finite and keeps the traveller in view', () => { for (const how of ['follow', 'wide', 'top'] as const) { const l = trip(), s = D.scene('x', D.EARTH, l.dur, { layers: [l] }); journeyCamera(s, l, 16 / 9, how); for (let t = 0; t <= s.dur; t += .1) { const c = sampleScene(s, t); for (const v of Object.values(c)) expect(Number.isFinite(v)).toBe(true); const p = routeAt(l, progressAt(l, t)).p; expect(angle([c.lng, c.lat], p) * 512 * 2 ** c.zoom / (2 * Math.PI)).toBeLessThan(900); } } });
  it('flies across the date line the short way', () => { const l = journey([S('Tokyo', 139.7, 35.7), S('Honolulu', -157.8, 21.3)], 'plane'), s = D.scene('x', D.EARTH, l.dur, { layers: [l] }); journeyCamera(s, l, 16 / 9); let last: LngLat | null = null; for (let t = 0; t <= s.dur; t += .05) { const c = sampleScene(s, t); if (last) expect(angle(last, [c.lng, c.lat])).toBeLessThan(.12); last = [c.lng, c.lat]; } });
  it('keeps parts and stops in step', () => { const l = trip(); l.pts.push(S('Rabat', -6.85, 34.02)); syncLegs(l); expect(l.legs!.length).toBe(3); expect(l.legs![2].by).toBe('train'); expect(legPoints(l, 2).length).toBe(2); expect(newLeg('ship').src).toBe('drawn'); });
  it('keeps the camera on a moving element', () => { const l = trip(), s = D.scene('x', D.EARTH, l.dur, { layers: [l] }); s.cam.zoom.base = 9; s.cam.lock = { id: l.id, delay: 0, smooth: 0, turn: 0 }; const c = sceneCam(s, undefined, 3), p = routeAt(l, progressAt(l, 3)).p; expect(angle([c.lng, c.lat], p)).toBeLessThan(2e-4); });
});
describe('camera moves', () => {
  it('offers at least twenty, each writing usable keyframes', () => { expect(MOVES.length).toBeGreaterThanOrEqual(20); for (const m of MOVES) { const l = trip(), s = D.scene('x', D.EARTH, 6, { layers: [l] }); applyMove(s, m, { from: { ...D.EARTH, zoom: 6 }, target: { name: 'a', lng: -8, lat: 31 }, other: { name: 'b', lng: 2, lat: 48 }, aspect: 16 / 9, start: 0, dur: 6, power: 1, dir: 1, route: l }); for (let t = 0; t <= 6; t += .25) for (const v of Object.values(sceneCam(s, undefined, t))) expect(Number.isFinite(v), m.id).toBe(true); expect(s.cam.zoom.keys.length + s.cam.pitch.keys.length).toBeGreaterThan(1); } });
});
describe('saved files', () => {
  it('opens projects from the first version unchanged', () => {
    const tr = (base: any, keys: any[] = []) => ({ base, keys }), v1: any = { v: 1, id: 'a', name: 'Old', aspect: '16:9', fps: 30, boundary: 'defacto', hd: true, updated: 1, scenes: [{ id: 's', name: 'One', dur: 8, look: D.look(), trans: { kind: 'cut', dur: 1 }, cam: { pos: tr([0, 0], [{ id: 'k', t: 0, v: [0, 0], e: { k: 'bezier', p: [.42, 0, .58, 1] } }, { id: 'l', t: 4, v: [10, 5], e: { k: 'smooth' } }]), zoom: tr(3), bearing: tr(0), pitch: tr(20), roll: tr(0), fov: 30, linkPan: true }, layers: [{ id: 'r', name: 'R', type: 'route', start: 1, dur: 5, inAnim: 'draw', inDur: 3, outAnim: 'fade', outDur: .6, color: '#F5C542', pts: [AG, MA], mode: 'arc', height: .4, width: 6, dash: 'solid', head: 'plane', stops: true, ghost: false, style: D.text() }] }] };
    const p = upgrade(structuredClone(v1)), s = p.scenes[0]; expect(p.v).toBe(3); expect(s.cam.fov.base).toBe(30); expect(sceneCam(s, undefined, 4).lng).toBeCloseTo(10, 3); expect(s.cam.pos.keys).toEqual(v1.scenes[0].cam.pos.keys); const r = s.layers[0] as any; expect(r.legs).toBeUndefined(); expect(progressAt(r, 1)).toBeCloseTo(0, 3); expect(progressAt(r, 4)).toBeCloseTo(1, 3);
  });
  it('writes a valid zip', async () => { expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926); const z = zipSink(); await z.put('a/one.txt', new Blob(['hello'])); await z.put('b.txt', new Blob(['x'])); const b = new Uint8Array(await (await z.done())!.arrayBuffer()), v = new DataView(b.buffer); expect(v.getUint32(0, true)).toBe(0x04034b50); expect(v.getUint16(b.length - 22 + 10, true)).toBe(2); expect(v.getUint32(v.getUint32(b.length - 6, true), true)).toBe(0x02014b50); });
});
describe('routing services', () => {
  it('reads GeoJSON tracks and refuses files without one', () => { expect(readTrack('a.geojson', JSON.stringify({ type: 'Feature', geometry: { type: 'LineString', coordinates: [[1, 2, 9], [3, 4]] } }))).toEqual([[1, 2], [3, 4]]); expect(() => readTrack('a.geojson', '{"type":"FeatureCollection","features":[]}')).toThrow(); });
  it('uses your own server when you set one, at most one request a second, and passes failures on', async () => {
    const m = new Map<string, string>(); vi.stubGlobal('localStorage', { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => m.set(k, v), removeItem: (k: string) => m.delete(k) }); const before = signature('car', [[0, 0], [1, 1]]); setServerUrl('http://localhost:5000/'); expect(signature('car', [[0, 0], [1, 1]])).not.toBe(before);
    const at: number[] = []; vi.stubGlobal('fetch', async (u: string) => { at.push(Date.now()); expect(u).toMatch(/^http:\/\/localhost:5000\/route\/v1\/driving\/-?[\d.]+,/); return { json: async () => at.length < 3 ? { code: 'Ok', routes: [{ geometry: { coordinates: [[0, 0], [.5, .6], [1, 1]] }, distance: 1000, duration: 60 }] } : { code: 'NoRoute' } }; });
    const r = await findRoute({ by: 'car', points: [[0, 0], [1, 1], [2, 2]] }, new AbortController().signal); expect(r.provider).toBe('server'); expect(r.meters).toBe(2000); expect(at[1] - at[0]).toBeGreaterThanOrEqual(1000); await expect(findRoute({ by: 'car', points: [[5, 5], [6, 6]] }, new AbortController().signal)).rejects.toThrow(/no road/i); setServerUrl(''); vi.unstubAllGlobals();
  });
});
void (0 as unknown as Key);
