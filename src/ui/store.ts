import { create } from 'zustand';
import { produce, setAutoFreeze } from 'immer';
import { chanValue, copyEase, ease, fitZoom, hasKeys, sampleScene, sceneCam, setKey } from '../engine/camera';
import { dropKeys, reverseKeys, scaleKeys, shiftKeys } from '../engine/anim';
import { journey, journeyCamera, legPoints, nameJourney, retime, syncLegs } from '../engine/journey';
import { plain, prop, setPlain, valueAt, type Prop } from '../engine/props';
import { findRoute, signature } from '../engine/routing';
import { setLegTime } from '../engine/routes';
import { upgradeCam } from '../engine/migrate';
import * as D from '../engine/defaults';
import { applyMove, type Move, type Target } from '../engine/moves';
import type { Place } from '../engine/places';
import { saveProject } from '../engine/storage';
import { elementsFor } from '../engine/templates';
import type { Cam, Channel, Ease, Key, Layer, Leg, Project, RouteLayer, Scene, Stop, Track, Transport } from '../engine/types';
import { channels, clamp, ratio, uid } from '../engine/types';
setAutoFreeze(false);

export type Tool = 'move' | 'zoom' | 'rotate' | 'tilt';
export type Sel = { kind: 'camera' } | { kind: 'layer'; id: string } | { kind: 'scene' };
/** A keyframe: `own` is 'cam' or an element, `ch` the property. */
export type KeySel = { own: string; ch: string; id: string };
export type Tab = 'places' | 'journey' | 'moves' | 'elements' | 'style';
export interface LegState { stage: string; f: number }
interface S {
  screen: 'start' | 'studio'; project: Project; sceneId: string; t: number; playing: boolean; playFilm: boolean; loop: boolean;
  view: Cam | null; sel: Sel; keys: KeySel[]; tool: Tool; tab: Tab; auto: boolean; graph: 'off' | 'value' | 'speed'; shownCh: string[]; tlZoom: number; expanded: string[]; quick: boolean; range: [number, number] | null; picking: null | { layer: string; at: number; via?: boolean }; finding: Record<string, LegState>; panels: { left: boolean; right: boolean; w: number; r: number; h: number }; guides: boolean;
  target: Target | null; past: Project[]; future: Project[]; saved: 'saved' | 'saving' | 'failed'; toast: string; dialog: null | 'export' | 'help'; drawer: null | 'left' | 'right'; hd: boolean; ready: boolean;
}
export const useStore = create<S>(() => { const p = D.project(); return { screen: 'start', project: p, sceneId: p.scenes[0].id, t: 0, playing: false, playFilm: false, loop: false, view: null, sel: { kind: 'camera' }, keys: [], tool: 'move', tab: 'places', auto: false, graph: 'off', shownCh: [], tlZoom: 1, expanded: [], quick: false, range: null, picking: null, finding: {}, panels: { left: true, right: true, w: 262, r: 286, h: 254 }, guides: false, target: null, past: [], future: [], saved: 'saved', toast: '', dialog: null, drawer: null, hd: true, ready: false }; });
export const get = useStore.getState, set = useStore.setState;
export const curScene = (s = get()) => s.project.scenes.find(x => x.id === s.sceneId) ?? s.project.scenes[0];
export const prevScene = (s = get()): Scene | undefined => s.project.scenes[s.project.scenes.findIndex(x => x.id === s.sceneId) - 1];
let memo: { a: any; b: any; t: number; c: Cam } | null = null;
/** The camera on screen. Remembered between calls, so components can select it directly. */
export function curCam(s = get()): Cam {
  if (s.view) return s.view; const a = curScene(s), b = prevScene(s);
  if (!memo || memo.a !== a || memo.b !== b || memo.t !== s.t) memo = { a, b, t: s.t, c: sceneCam(a, b, s.t) }; return memo.c;
}
export const curLayer = (s = get()): Layer | undefined => s.sel.kind === 'layer' ? curScene(s).layers.find(l => l.id === (s.sel as any).id) : undefined;
export const aspect = (s = get()) => ratio(s.project);
const snap = (t: number) => Math.round(t * get().project.fps) / get().project.fps;

// ---------- history: one drag is one step however long it takes, and so are quick repeated edits to one thing
let group = '', groupAt = 0, saveTimer = 0, held = false, press = 0, groupPress = 0;
globalThis.addEventListener?.('pointerdown', () => { held = true; press++; }, true); for (const n of ['pointerup', 'pointercancel']) globalThis.addEventListener?.(n, () => { held = false; }, true);
export function edit(f: (p: Project) => void, tag = '') {
  const s = get(), next = produce(s.project, f); if (next === s.project) return;
  const now = performance.now(), merge = tag && tag === group && press === groupPress && (held || now - groupAt < 900); group = tag; groupAt = now; groupPress = press;
  set({ project: next, past: merge ? s.past : [...s.past.slice(-79), s.project], future: [] }); queueSave();
}
export const editScene = (f: (s: Scene) => void, tag = '') => { const id = get().sceneId; edit(p => f(p.scenes.find(x => x.id === id)!), tag); };
export const editLayer = (id: string, f: (l: any) => void, tag = '') => editScene(s => { const i = s.layers.findIndex(l => l.id === id); if (i >= 0) { f(s.layers[i]); } }, tag && tag + id);
async function saveNow() { clearTimeout(saveTimer); saveTimer = 0; const p = get().project, ok = await saveProject(p); if (!saveTimer) set({ saved: ok ? 'saved' : 'failed' }); }
function queueSave() { set({ saved: 'saving' }); clearTimeout(saveTimer); saveTimer = window.setTimeout(saveNow, 700); }
globalThis.addEventListener?.('pagehide', () => { if (saveTimer) void saveNow(); });
const travel = (from: 'past' | 'future') => { const s = get(), to = from === 'past' ? 'future' : 'past', p = s[from].at(-1); if (!p) return; group = ''; queueMicrotask(ensureRoutes); const id = p.scenes.some(x => x.id === s.sceneId) ? s.sceneId : p.scenes[0].id; set({ project: p, [from]: s[from].slice(0, -1), [to]: [...s[to], s.project], sceneId: id, view: null, keys: [] } as any); const l = get(); if (l.sel.kind === 'layer' && !curLayer()) set({ sel: { kind: 'camera' } }); queueSave(); };
export const undo = () => travel('past'), redo = () => travel('future');
let toastTimer = 0;
export const toast = (m: string) => { set({ toast: m }); clearTimeout(toastTimer); toastTimer = window.setTimeout(() => set({ toast: '' }), 3600); };

// ---------- project and scenes
export function openProject(p: Project) { queueMicrotask(ensureRoutes); p.scenes.forEach(s => s.layers.forEach(l => { l.outDur ??= .6; })); set({ project: p, sceneId: p.scenes[0].id, t: 0, view: null, screen: 'studio', past: [], future: [], sel: { kind: 'camera' }, keys: [], playing: false, target: null, range: null, picking: null }); queueSave(); }
export function addScene(s: Scene, fresh = false) {
  if (fresh) { openProject(D.project(s.name, [{ ...s, trans: { kind: 'cut', dur: 1.5 } }])); return; }
  queueMicrotask(ensureRoutes); edit(p => { const i = p.scenes.findIndex(x => x.id === get().sceneId); p.scenes.splice(i + 1, 0, s); }); set({ screen: 'studio' }); goScene(s.id);
}
export const goScene = (id: string, t = 0) => set({ sceneId: id, t, view: null, keys: [], range: null, picking: null, sel: get().sel.kind === 'layer' ? { kind: 'camera' } : get().sel });
export function dupScene(id: string) { const c = structuredClone(get().project.scenes.find(x => x.id === id)!); c.id = uid(); c.name += ' copy'; c.layers.forEach(l => { const o = l.id; l.id = uid(); if (c.cam.auto === o) c.cam.auto = l.id; if (c.cam.lock?.id === o) c.cam.lock.id = l.id; }); edit(p => { p.scenes.splice(p.scenes.findIndex(x => x.id === id) + 1, 0, c); }); goScene(c.id); }
export function delScene(id: string) { const s = get(); if (s.project.scenes.length < 2) { toast('A film needs at least one scene.'); return; } const i = s.project.scenes.findIndex(x => x.id === id), n = s.project.scenes[i ? i - 1 : 1]; if (id === s.sceneId) goScene(n.id); edit(p => { p.scenes.splice(i, 1); }); toast('Scene deleted. Undo with Ctrl Z.'); }
export const moveScene = (id: string, to: number) => edit(p => { const i = p.scenes.findIndex(x => x.id === id), [s] = p.scenes.splice(i, 1); p.scenes.splice(clamp(to, 0, p.scenes.length), 0, s); });
export const filmDur = (p: Project) => p.scenes.reduce((a, s) => a + s.dur, 0);

// ---------- time
export const seek = (t: number) => { const s = get(); set({ t: snap(clamp(t, 0, curScene(s).dur)), view: null }); };
export function play(on = !get().playing) { const s = get(); if (on && s.range && !s.playFilm && (s.t < s.range[0] || s.t >= s.range[1] - .02)) set({ t: s.range[0] }); else if (on && !s.playFilm && s.t >= curScene(s).dur - .05) set({ t: 0 }); set({ playing: on, view: on ? null : s.view }); }

// ---------- camera
export function setView(c: Partial<Cam>) {
  const s = get(), v = { ...curCam(s), ...c }; v.lat = clamp(v.lat, -84, 84); v.lng = ((v.lng + 180) % 360 + 360) % 360 - 180; v.zoom = clamp(v.zoom, .3, 17.5); v.pitch = clamp(v.pitch, 0, 85); set({ view: v, playing: false });
}
const same = (a: any, b: any) => Array.isArray(a) ? Math.abs(a[0] - b[0]) < 1e-5 && Math.abs(a[1] - b[1]) < 1e-5 : Math.abs(a - b) < 1e-3;
/** After a drag: a camera with no keyframes simply stays where it was put; otherwise wait for a keyframe. */
export function settleView() { const s = get(); if (!s.view) return; if (!hasKeys(curScene(s).cam)) { const v = s.view; editScene(x => { const c = D.tracks(v); c.linkPan = x.cam.linkPan; c.lock = x.cam.lock; if (x.cam.lng) { c.lng = { base: v.lng, keys: [] }; c.lat = { base: v.lat, keys: [] }; } x.cam = c; }, 'view'); set({ view: null }); } else if (s.auto) addKey(); }
export const viewDirty = (s = get()) => !!s.view && hasKeys(curScene(s).cam);
export function addKey(only?: Channel) {
  const s = get(), c = curCam(s), t = s.t, sc = curScene(s), ref = sampleScene(sc, t), first = !hasKeys(sc.cam), ks: KeySel[] = [];
  editScene(x => { delete x.cam.auto; for (const ch of channels(x.cam)) { if (only ? ch !== only : ch === 'fov' && !x.cam.fov.keys.length) continue; const v = chanValue(c, ch), tr = x.cam[ch] as Track<any>; if (!only && !first && s.view && same(v, chanValue(ref, ch)) && !tr.keys.length) continue; ks.push({ own: 'cam', ch, id: setKey(tr, t, ch === 'lng' && tr.keys.length ? nearLng(tr, v as number) : v, ease('inout')) }); } });
  set({ view: only && s.view ? s.view : null, keys: ks, sel: { kind: 'camera' } });
}
/** The same meridian, written so the camera takes the short way round. */
const nearLng = (tr: Track, v: number) => { const a = tr.keys.reduce((m, k) => Math.abs(k.t - get().t) < Math.abs(m.t - get().t) ? k : m).v; return a + ((v - a + 540) % 360 + 360) % 360 - 180; };
export function toggleKey(ch: Channel) { const s = get(), k = (curScene(s).cam[ch]!.keys as Key<any>[]).find(k => Math.abs(k.t - s.t) < 1 / 125); if (k && !s.view) { editScene(x => { delete x.cam.auto; dropKeys(x.cam[ch] as any, new Set([k.id])); }); set({ keys: [] }); } else addKey(ch); }
/** Splits position into separate longitude and latitude keyframes, or joins them again. */
export function splitPos(on: boolean) {
  editScene(x => { const c = x.cam; delete c.auto; if (on) { let last = c.pos.keys[0]?.v[0] ?? c.pos.base[0]; const keys = c.pos.keys.map(k => { last += ((k.v[0] - last + 540) % 360 + 360) % 360 - 180; return { ...k, x: last }; }); c.lng = { base: c.pos.base[0], keys: keys.map(k => ({ id: uid(), t: k.t, v: k.x, e: k.e.k === 'free' ? ease('inout') : copyEase(k.e) })) }; c.lat = { base: c.pos.base[1], keys: keys.map(k => ({ id: uid(), t: k.t, v: k.v[1], e: k.e.k === 'free' ? ease('inout') : copyEase(k.e) })) }; }
    else if (c.lng && c.lat) { const ts = [...new Set([...c.lng.keys, ...c.lat.keys].map(k => k.t))].sort((a, b) => a - b), tr = { lng: c.lng, lat: c.lat }; c.pos = { base: [tr.lng.base, tr.lat.base], keys: ts.map(t => { const v: [number, number] = [sampleScene({ ...x, cam: { ...c, lock: undefined } }, t).lng, sampleScene({ ...x, cam: { ...c, lock: undefined } }, t).lat], k = [...tr.lng.keys, ...tr.lat.keys].find(k => k.t === t)!; return { id: uid(), t, v, e: k.e.k === 'free' ? ease('inout') : copyEase(k.e) }; }) }; delete c.lng; delete c.lat; } }); set({ keys: [] });
}

// ---------- keyframes, on the camera or on any element
export const trackOf = (x: Scene, own: string, ch: string): Track<any> | undefined => own === 'cam' ? (x.cam as any)[ch] : x.layers.find(l => l.id === own)?.anim?.[ch];
export const keyOf = (x: Scene, k: KeySel): Key<any> | undefined => trackOf(x, k.own, k.ch)?.keys.find(q => q.id === k.id);
const byTrack = (ks: KeySel[]) => { const m = new Map<string, { own: string; ch: string; ids: Set<string> }>(); for (const k of ks) { const n = k.own + '|' + k.ch; let e = m.get(n); if (!e) m.set(n, e = { own: k.own, ch: k.ch, ids: new Set() }); e.ids.add(k.id); } return [...m.values()]; };
/** Runs an edit on every selected track. Touching the camera makes it the user's own, so it is no longer remade with a journey. */
const eachTrack = (f: (tr: Track<any>, ids: Set<string>, own: string, ch: string, x: Scene) => void, tag = '') => { const ks = get().keys; editScene(x => { for (const g of byTrack(ks)) { const tr = trackOf(x, g.own, g.ch); if (!tr) continue; if (g.own === 'cam') delete x.cam.auto; f(tr, g.ids, g.own, g.ch, x); } }, tag); };
const isLocked = (x: Scene, own: string) => own !== 'cam' && !!x.layers.find(l => l.id === own)?.locked;
export function delKeys() { if (!get().keys.length) return; eachTrack((tr, ids, own, ch, x) => { if (isLocked(x, own)) return; dropKeys(tr, ids); if (own !== 'cam' && !tr.keys.length) { const l = x.layers.find(l => l.id === own)!, p = prop(l.type, ch); if (p) setPlain(l, p, tr.base); delete l.anim![ch]; } }); set({ keys: [] }); }
export const setKeyEase = (e: Ease) => eachTrack((tr, ids) => { for (const k of tr.keys) if (ids.has(k.id)) k.e = copyEase(e); }, 'ease');
/** Easy ease on both sides of the selected keyframes. */
export function easyEase() { if (!get().keys.length) { toast('Select one or more keyframes first.'); return; } eachTrack((tr, ids) => { tr.keys.forEach((k, i) => { const prev = tr.keys[i - 1]; if (!ids.has(k.id)) return; const shape = (q: Key<any>, side: 'o' | 'i') => { const p: [number, number, number, number] = q.e.k === 'bezier' ? [...q.e.p] : [.333, .333, .667, .667]; if (side === 'o') { p[0] = .333; p[1] = 0; } else { p[2] = .667; p[3] = 1; } q.e = { k: 'bezier', p }; }; if (tr.keys[i + 1]) shape(k, 'o'); if (prev) shape(prev, 'i'); }); }); }
export const reverseSel = () => eachTrack((tr, ids) => reverseKeys(tr, ids));
export const stretchSel = (f: number) => { const s = get(), ts = s.keys.map(k => keyOf(curScene(s), k)?.t ?? 0), a = Math.min(...ts); eachTrack((tr, ids, _o, _c, x) => scaleKeys(tr, ids, a, f, x.dur)); };
export const snapSel = () => { const f = get().project.fps; eachTrack(tr => { for (const k of tr.keys) k.t = Math.round(k.t * f) / f; }); };
let clip: { type: string; ch: string; t: number; v: any; e: Ease; own: string }[] = [];
export function copyKeys() { const s = get(), sc = curScene(s), a = Math.min(...s.keys.map(k => keyOf(sc, k)?.t ?? Infinity)); clip = s.keys.flatMap(k => { const q = keyOf(sc, k), l = sc.layers.find(l => l.id === k.own); return q ? [{ type: l?.type ?? 'cam', ch: k.ch, own: k.own, t: q.t - a, v: structuredClone(q.v), e: copyEase(q.e) }] : []; }); if (clip.length) toast(`${clip.length} ${clip.length === 1 ? 'keyframe' : 'keyframes'} copied.`); return clip.length > 0; }
/** Puts copied keyframes at the playhead: on the selected element when it has that property, otherwise where they came from. */
export function pasteKeys() {
  if (!clip.length) return false; const s = get(), to = curLayer(s), out: KeySel[] = [];
  editScene(x => { for (const c of clip) { let own = c.own; if (c.type !== 'cam') { const l = to && prop(to.type, c.ch) ? x.layers.find(l => l.id === to.id) : x.layers.find(l => l.id === c.own); if (!l || l.locked) continue; own = l.id; (l.anim ??= {})[c.ch] ??= { base: plain(l, prop(l.type, c.ch)!), keys: [] }; } else delete x.cam.auto; const tr = trackOf(x, own, c.ch); if (!tr) continue; const id = setKey(tr, snap(Math.min(x.dur, s.t + c.t)), structuredClone(c.v)); tr.keys.find(k => k.id === id)!.e = copyEase(c.e); out.push({ own, ch: c.ch, id }); } }); set({ keys: out }); return true;
}
export function stepKey(d: 1 | -1) { const s = get(), sc = curScene(s), l = curLayer(s), src = l?.anim && Object.keys(l.anim).length ? Object.values(l.anim) : channels(sc.cam).map(c => sc.cam[c] as Track<any>), ts = [...new Set(src.flatMap(t => t.keys.map(k => k.t)))].sort((a, b) => a - b), n = d > 0 ? ts.find(t => t > s.t + .02) : ts.reverse().find(t => t < s.t - .02); if (n !== undefined) seek(n); }

// ---------- element properties
/** Changes a property. With keyframes on it, the change lands on the keyframe at the playhead, as in any motion tool. */
export function setProp(id: string, p: Prop, v: number, tag = p.id) { const s = get(), t = s.t; editLayer(id, (l: Layer) => { const tr = l.anim?.[p.id]; if (tr?.keys.length || s.auto) { const z: Track = tr ?? ((l.anim ??= {})[p.id] = { base: plain(l, p), keys: [] }); setKey(z, t, v); } else setPlain(l, p, v); }, 'p' + tag); }
/** The stopwatch: adds or removes a keyframe at the playhead. */
export function toggleProp(id: string, p: Prop) { const s = get(), l = curScene(s).layers.find(l => l.id === id)!, k = l.anim?.[p.id]?.keys.find(k => Math.abs(k.t - s.t) < 1 / 125), v = valueAt(l, p, s.t); let nk = ''; editLayer(id, (x: Layer) => { x.anim ??= {}; if (k) { const tr = x.anim[p.id]; dropKeys(tr, new Set([k.id])); if (!tr.keys.length) { setPlain(x, p, tr.base); delete x.anim[p.id]; } } else { nk = setKey(x.anim[p.id] ??= { base: v, keys: [] }, s.t, v); if (p.id === 'progress' && x.type === 'highlight' && x.inAnim === 'draw') x.inAnim = 'none'; } if (!Object.keys(x.anim).length) delete x.anim; }); set({ keys: nk ? [{ own: id, ch: p.id, id: nk }] : [], expanded: nk && !s.expanded.includes(id) ? [...s.expanded, id] : s.expanded }); }

let fly = 0;
/** Glides the working view to a place without touching the timeline. */
export function flyView(to: Partial<Cam>, then?: () => void) {
  cancelAnimationFrame(fly); const a = curCam(), end = { ...a, ...to }, t0 = performance.now(), reduce = matchMedia('(prefers-reduced-motion: reduce)').matches, A = D.scene('a', a), B = D.scene('b', end); B.trans = { kind: 'move', dur: 1 };
  const step = () => { const f = reduce ? 1 : Math.min(1, (performance.now() - t0) / 1100); set({ view: f >= 1 ? end : sceneCam(B, A, f), playing: false }); if (f < 1) fly = requestAnimationFrame(step); else { settleView(); then?.(); } }; step();
}
export const targetOf = (p: Place): Target => ({ name: p.name, lng: p.bbox ? (p.bbox[0] + p.bbox[2]) / 2 : p.lng, lat: p.bbox ? (p.bbox[1] + p.bbox[3]) / 2 : p.lat, bbox: p.bbox });
/** Search result picked: put it on the map and look at it. */
export function addPlace(p: Place, withElement = true) {
  const s = get(), tg = targetOf(p), sc = curScene(s); set({ target: tg });
  if (withElement) { const start = s.t > sc.dur - .5 ? 0 : s.t, els = elementsFor(p, start, sc.dur - start); editScene(x => { x.layers.unshift(...els.reverse()); }); set({ sel: { kind: 'layer', id: els[els.length - 1].id } }); }
  flyView({ lng: tg.lng, lat: tg.lat, zoom: tg.bbox ? fitZoom(tg.bbox, aspect(s)) : clamp(curCam(s).zoom, 6, 9) });
}
export function runMove(mv: Move, o: { dur: number; power: number; dir: 1 | -1; other?: Target }) {
  const s = get(), sc = curScene(s), l = curLayer(s), route = (l?.type === 'route' ? l : sc.layers.find(x => x.type === 'route')) as RouteLayer | undefined;
  if (mv.needs === 'route' && !route) { toast('Add a route first, then the camera can follow it.'); return; }
  if (mv.needs === 'two' && !o.other) { toast('Choose where the camera should land.'); return; }
  const from = curCam(s), target = l && l.type === 'marker' ? { name: l.name, lng: l.lng, lat: l.lat } : s.target ?? { name: 'view', lng: from.lng, lat: from.lat };
  const start = s.t >= sc.dur - .2 || mv.needs === 'route' ? 0 : s.t; editScene(x => applyMove(x, mv, { from, target, other: o.other, aspect: aspect(s), start, dur: mv.needs === 'route' && route?.legs ? Math.max(1, sc.dur) : o.dur, power: o.power, dir: o.dir, route }));
  set({ t: start, view: null, sel: { kind: 'camera' }, keys: [], playing: true, playFilm: false });
}

// ---------- layers
export function addLayer(l: Layer) { editScene(s => { s.layers.unshift(l); }); set({ sel: { kind: 'layer', id: l.id } }); }
export function delLayer(id: string) { editScene(s => { s.layers = s.layers.filter(l => l.id !== id); }); set({ sel: { kind: 'camera' } }); }
export function dupLayer(id: string) { const l = structuredClone(curScene().layers.find(x => x.id === id)!); l.id = uid(); l.name += ' copy'; for (const tr of Object.values(l.anim ?? {})) for (const k of tr.keys) k.id = uid(); addLayer(l); }
export const moveLayer = (id: string, d: number) => editScene(s => { const i = s.layers.findIndex(l => l.id === id), j = clamp(i + d, 0, s.layers.length - 1), [l] = s.layers.splice(i, 1); s.layers.splice(j, 0, l); });
export const dropLayer = (id: string, before: string) => editScene(s => { const i = s.layers.findIndex(l => l.id === id), [l] = s.layers.splice(i, 1), j = s.layers.findIndex(l => l.id === before); s.layers.splice(j < 0 ? s.layers.length : j, 0, l); l.group = s.layers.find(x => x.id === before)?.group; });
/** Moves an element in time, taking its keyframes along. */
export function shiftLayer(l: Layer, to: number) { const d = to - l.start; l.start = to; shiftKeys(l.anim, d); }
/** Cuts an element in two at the playhead. The halves join without a seam. */
export function splitLayer(id: string) {
  const s = get(), l = curScene(s).layers.find(x => x.id === id); if (!l || s.t <= l.start + .05 || s.t >= l.start + l.dur - .05) { toast('Put the playhead inside the element to split it.'); return; } const b = structuredClone(l), cut = s.t - l.start; b.id = uid(); b.name += ' 2'; b.start = s.t; b.dur = l.dur - cut;
  if (l.type === 'route' && !l.anim?.progress) { toast('A route is one drawing. Use keyframes on Progress to stop and restart it.'); return; } b.inAnim = 'none'; editScene(x => { const i = x.layers.findIndex(q => q.id === id), a = x.layers[i]; a.dur = cut; a.outAnim = 'none'; x.layers.splice(i, 0, b); }); set({ sel: { kind: 'layer', id: b.id } });
}
export function groupLayers(id: string) { const g = uid(); editScene(s => { (s.groups ??= []).push({ id: g, name: `Group ${s.groups.length + 1}` }); s.layers.find(l => l.id === id)!.group = g; }); }
export function delGroup(g: string) { editScene(s => { s.groups = s.groups?.filter(x => x.id !== g); for (const l of s.layers) if (l.group === g) delete l.group; }); }
export function addMark() { const t = get().t; editScene(s => { const m = s.marks ??= [], i = m.findIndex(x => Math.abs(x.t - t) < .02); if (i >= 0) m.splice(i, 1); else { m.push({ t, name: String(m.length + 1) }); m.sort((a, b) => a.t - b.t); } }); }

// ---------- journeys and roads
const running = new Map<string, AbortController>();
const patch = (sid: string, lid: string, f: (l: RouteLayer, s: Scene) => void) => { const put = (p: Project) => produce(p, d => { const s = d.scenes.find(x => x.id === sid), l = s?.layers.find(x => x.id === lid) as RouteLayer | undefined; if (s && l?.legs) f(l, s); }); set(s => ({ project: put(s.project) })); queueSave(); };
/** Looks for the roads that are still missing. It compares each part with what its line was made for, so only changed parts are asked again, and never because of playing, styling or exporting. */
let holding = false;
/** While a stop is being dragged the search waits, so only its final place is looked up. */
export const holdRoutes = (on: boolean) => { holding = on; if (!on) ensureRoutes(); };
export function ensureRoutes() {
  if (holding) return; const s = get(), alive = new Set<string>();
  for (const sc of s.project.scenes) for (const l of sc.layers) if (l.type === 'route' && l.legs) l.legs.forEach((g, i) => {
    if (g.src !== 'roads') return; const pts = legPoints(l, i), sig = signature(g.by, pts), key = `${l.id}/${i}/${sig}`; alive.add(key); if ((g.path && g.sig === sig) || (g.err && g.sig === sig) || running.has(key)) return;
    const ac = new AbortController(); running.set(key, ac); const tell = (x: LegState | null) => set(z => { const f = { ...z.finding }; if (x) f[`${l.id}/${i}`] = x; else delete f[`${l.id}/${i}`]; return { finding: f }; }); tell({ stage: 'Finding the way', f: 0 });
    findRoute({ by: g.by, points: pts }, ac.signal, (stage, f) => tell({ stage, f })).then(r => patch(sc.id, l.id, (x, xs) => { const q = x.legs![i]; if (!q || q.src !== 'roads' || signature(q.by, legPoints(x, i)) !== sig) return; q.path = r.path; q.meters = r.meters; q.seconds = r.seconds; q.ferry = r.ferry; q.provider = r.provider; q.sig = sig; delete q.err; if (xs.cam.auto === x.id && x.legs!.every(z => z.src !== 'roads' || z.path || z.err)) journeyCamera(xs, x, aspect()); }),
      e => { if (e?.name === 'AbortError') return; patch(sc.id, l.id, x => { const q = x.legs![i]; if (!q || signature(q.by, legPoints(x, i)) !== sig) return; q.err = e?.message || 'The road could not be found.'; q.sig = sig; delete q.path; }); }).finally(() => { running.delete(key); if (![...running.keys()].some(k => k.startsWith(`${l.id}/${i}/`))) tell(null); });
  });
  for (const [k, ac] of running) if (!alive.has(k)) { ac.abort(); running.delete(k); }
}
/** Any change to a journey goes through here: clears lines that no longer fit, keeps the timing in step, then looks for roads. */
export function editJourney(id: string, f: (l: RouteLayer, s: Scene) => void, tag = '', re = false) {
  editScene(s => { const l = s.layers.find(x => x.id === id) as RouteLayer; if (!l) return; f(l, s); syncLegs(l); if (re) retime(s, l); else nameJourney(l);
    l.legs!.forEach((g, i) => { if (g.src === 'roads' && g.sig && g.sig !== signature(g.by, legPoints(l, i))) { delete g.path; delete g.meters; delete g.seconds; delete g.err; delete g.sig; } if (g.src !== 'roads' && g.src !== 'file') { delete g.path; delete g.meters; delete g.seconds; delete g.err; } });
    if (s.cam.auto === l.id && l.legs!.length) journeyCamera(s, l, aspect()); }, tag && 'j' + tag + id); clearTimeout(ask); ask = window.setTimeout(ensureRoutes, tag ? 350 : 0);
}
let ask = 0;
export const retryLeg = (id: string, i: number) => editJourney(id, l => { const g = l.legs![i]; g.src = 'roads'; delete g.err; delete g.sig; });
export function addJourney(pts: Stop[], by: Transport | Transport[], camera = true) { const sc = curScene(), l = journey(pts, by, 0); nameJourney(l); editScene(s => { s.layers.unshift(l); if (l.legs!.length && camera && (!hasKeys(s.cam) || s.cam.auto)) { s.dur = Math.max(l.dur, sc.dur > l.dur + 3 ? l.dur : sc.dur); journeyCamera(s, l, aspect()); } }); set({ sel: { kind: 'layer', id: l.id }, tab: 'journey', view: null }); ensureRoutes(); return l.id; }
export const legTime = (id: string, i: number, x: { dur?: number; wait?: number }) => editScene(s => { const l = s.layers.find(q => q.id === id) as RouteLayer; setLegTime(s, l, i, x); }, 'lt' + i + Object.keys(x)[0]);
export const setLeg = (id: string, i: number, f: (g: Leg) => void, tag = '') => editJourney(id, l => f(l.legs![i]), tag && tag + i);
export const remakeCamera = (id: string) => { editScene(s => { const l = s.layers.find(x => x.id === id) as RouteLayer; journeyCamera(s, l, aspect()); }); set({ view: null, keys: [] }); };
export const applyCamera = (cam: any, dur: number) => editScene(s => { s.cam = upgradeCam(structuredClone(cam)); s.dur = Math.max(s.dur, dur); });
/** Turns an older route into a journey, so its parts can follow roads and carry their own timing. */
export function toJourney(id: string) { editScene(s => { const l = s.layers.find(x => x.id === id) as RouteLayer, by: Transport = l.mode === 'arc' ? 'plane' : 'car', path = l.path; const j = journey(l.pts.map(p => ({ ...p })), by, l.start); if (path) { j.legs![0].src = 'file'; j.legs![0].path = path; delete l.path; } if (l.pts.length === 2) { j.legs![0].dur = Math.max(1, l.inDur); } l.legs = j.legs; l.mode = 'arc'; if (l.head !== 'plane' && l.head !== 'car') l.legs!.forEach(g => { g.head = l.head; }); retime(s, l); }); ensureRoutes(); }
