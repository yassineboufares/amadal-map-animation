import { create } from 'zustand';
import { produce, setAutoFreeze } from 'immer';
import { chanValue, copyEase, ease, fitZoom, hasKeys, sampleCam, sceneCam, setKey } from '../engine/camera';
import * as D from '../engine/defaults';
import { applyMove, type Move, type Target } from '../engine/moves';
import type { Place } from '../engine/places';
import { saveProject } from '../engine/storage';
import { elementsFor } from '../engine/templates';
import type { Cam, Channel, Ease, Layer, Project, RouteLayer, Scene } from '../engine/types';
import { ASPECT, CHANNELS, clamp, uid } from '../engine/types';
setAutoFreeze(false);

export type Tool = 'move' | 'zoom' | 'rotate' | 'tilt';
export type Sel = { kind: 'camera' } | { kind: 'layer'; id: string } | { kind: 'scene' };
export type KeySel = { ch: Channel; id: string };
export type Tab = 'places' | 'moves' | 'elements' | 'style';
interface S {
  screen: 'start' | 'studio'; project: Project; sceneId: string; t: number; playing: boolean; playFilm: boolean; loop: boolean;
  view: Cam | null; sel: Sel; keys: KeySel[]; mode: 'basic' | 'advanced'; tool: Tool; tab: Tab; auto: boolean; graph: boolean; graphCh: Channel; tlZoom: number; expanded: boolean;
  target: Target | null; past: Project[]; future: Project[]; saved: 'saved' | 'saving' | 'failed'; toast: string; dialog: null | 'export' | 'help'; drawer: null | 'left' | 'right'; hd: boolean; ready: boolean;
}
export const useStore = create<S>(() => { const p = D.project(); return { screen: 'start', project: p, sceneId: p.scenes[0].id, t: 0, playing: false, playFilm: false, loop: false, view: null, sel: { kind: 'camera' }, keys: [], mode: 'basic', tool: 'move', tab: 'places', auto: false, graph: false, graphCh: 'zoom', tlZoom: 1, expanded: false, target: null, past: [], future: [], saved: 'saved', toast: '', dialog: null, drawer: null, hd: true, ready: false }; });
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
export const aspect = (s = get()) => ASPECT[s.project.aspect];
const snap = (t: number) => Math.round(t * get().project.fps) / get().project.fps;

// ---------- history: quick repeated edits to one thing (a slider drag) count as a single step
let group = '', groupAt = 0, saveTimer = 0;
export function edit(f: (p: Project) => void, tag = '') {
  const s = get(), next = produce(s.project, f); if (next === s.project) return;
  const now = performance.now(), merge = tag && tag === group && now - groupAt < 900; group = tag; groupAt = now;
  set({ project: next, past: merge ? s.past : [...s.past.slice(-79), s.project], future: [] }); queueSave();
}
export const editScene = (f: (s: Scene) => void, tag = '') => { const id = get().sceneId; edit(p => f(p.scenes.find(x => x.id === id)!), tag); };
export const editLayer = (id: string, f: (l: any) => void, tag = '') => editScene(s => { const i = s.layers.findIndex(l => l.id === id); if (i >= 0) { f(s.layers[i]); } }, tag && tag + id);
function queueSave() { set({ saved: 'saving' }); clearTimeout(saveTimer); saveTimer = window.setTimeout(async () => set({ saved: await saveProject(get().project) ? 'saved' : 'failed' }), 700); }
const travel = (from: 'past' | 'future') => { const s = get(), to = from === 'past' ? 'future' : 'past', p = s[from].at(-1); if (!p) return; group = ''; const id = p.scenes.some(x => x.id === s.sceneId) ? s.sceneId : p.scenes[0].id; set({ project: p, [from]: s[from].slice(0, -1), [to]: [...s[to], s.project], sceneId: id, view: null, keys: [] } as any); const l = get(); if (l.sel.kind === 'layer' && !curLayer()) set({ sel: { kind: 'camera' } }); queueSave(); };
export const undo = () => travel('past'), redo = () => travel('future');
let toastTimer = 0;
export const toast = (m: string) => { set({ toast: m }); clearTimeout(toastTimer); toastTimer = window.setTimeout(() => set({ toast: '' }), 3600); };

// ---------- project and scenes
export function openProject(p: Project) { p.scenes.forEach(s => s.layers.forEach(l => { l.outDur ??= .6; })); set({ project: p, sceneId: p.scenes[0].id, t: 0, view: null, screen: 'studio', past: [], future: [], sel: { kind: 'camera' }, keys: [], playing: false, target: null }); queueSave(); }
export function addScene(s: Scene, fresh = false) {
  if (fresh) { openProject(D.project(s.name, [{ ...s, trans: { kind: 'cut', dur: 1.5 } }])); return; }
  edit(p => { const i = p.scenes.findIndex(x => x.id === get().sceneId); p.scenes.splice(i + 1, 0, s); }); set({ screen: 'studio' }); goScene(s.id);
}
export const goScene = (id: string, t = 0) => set({ sceneId: id, t, view: null, keys: [], sel: get().sel.kind === 'layer' ? { kind: 'camera' } : get().sel });
export function dupScene(id: string) { const c = structuredClone(get().project.scenes.find(x => x.id === id)!); c.id = uid(); c.name += ' copy'; c.layers.forEach(l => l.id = uid()); edit(p => { p.scenes.splice(p.scenes.findIndex(x => x.id === id) + 1, 0, c); }); goScene(c.id); }
export function delScene(id: string) { const s = get(); if (s.project.scenes.length < 2) { toast('A film needs at least one scene.'); return; } const i = s.project.scenes.findIndex(x => x.id === id), n = s.project.scenes[i ? i - 1 : 1]; if (id === s.sceneId) goScene(n.id); edit(p => { p.scenes.splice(i, 1); }); toast('Scene deleted. Undo with Ctrl Z.'); }
export const moveScene = (id: string, to: number) => edit(p => { const i = p.scenes.findIndex(x => x.id === id), [s] = p.scenes.splice(i, 1); p.scenes.splice(clamp(to, 0, p.scenes.length), 0, s); });
export const filmDur = (p: Project) => p.scenes.reduce((a, s) => a + s.dur, 0);

// ---------- time
export const seek = (t: number) => { const s = get(); set({ t: snap(clamp(t, 0, curScene(s).dur)), view: null }); };
export function play(on = !get().playing) { const s = get(); if (on && !s.playFilm && s.t >= curScene(s).dur - .05) set({ t: 0 }); set({ playing: on, view: on ? null : s.view }); }

// ---------- camera
export function setView(c: Partial<Cam>) {
  const s = get(), v = { ...curCam(s), ...c }; v.lat = clamp(v.lat, -84, 84); v.lng = ((v.lng + 180) % 360 + 360) % 360 - 180; v.zoom = clamp(v.zoom, .3, 17.5); v.pitch = clamp(v.pitch, 0, 85); set({ view: v, playing: false });
}
const same = (a: any, b: any) => Array.isArray(a) ? Math.abs(a[0] - b[0]) < 1e-5 && Math.abs(a[1] - b[1]) < 1e-5 : Math.abs(a - b) < 1e-3;
/** After a drag: a camera with no keyframes simply stays where it was put; otherwise wait for a keyframe. */
export function settleView() { const s = get(); if (!s.view) return; if (!hasKeys(curScene(s).cam)) { const v = s.view; editScene(x => { const c = D.tracks(v); c.fov = x.cam.fov; c.linkPan = x.cam.linkPan; x.cam = c; }, 'view'); set({ view: null }); } else if (s.auto) addKey(); }
export const viewDirty = (s = get()) => !!s.view && hasKeys(curScene(s).cam);
export function addKey(only?: Channel) {
  const s = get(), c = curCam(s), t = s.t, sc = curScene(s), ref = sampleCam(sc.cam, t), first = !hasKeys(sc.cam), ks: KeySel[] = [];
  editScene(x => { for (const ch of CHANNELS) { if (only && ch !== only) continue; const v = chanValue(c, ch); if (!only && !first && s.view && same(v, chanValue(ref, ch)) && !x.cam[ch].keys.length) { continue; } ks.push({ ch, id: setKey(x.cam[ch] as any, t, v, ease('inout')) }); } });
  set({ view: only && s.view ? s.view : null, keys: ks, sel: { kind: 'camera' } });
}
export function toggleKey(ch: Channel) { const s = get(), k = curScene(s).cam[ch].keys.find(k => Math.abs(k.t - s.t) < 1 / 60); if (k && !s.view) { editScene(x => { const tr = x.cam[ch] as any; if (tr.keys.length === 1) tr.base = tr.keys[0].v; tr.keys = tr.keys.filter((q: any) => q.id !== k.id); }); set({ keys: [] }); } else addKey(ch); }
export function delKeys() { const s = get(); if (!s.keys.length) return; editScene(x => { for (const { ch, id } of s.keys) { const tr = x.cam[ch] as any, k = tr.keys.find((q: any) => q.id === id); if (!k) continue; if (tr.keys.length === 1) tr.base = k.v; tr.keys = tr.keys.filter((q: any) => q.id !== id); } }); set({ keys: [] }); }
export const setKeyEase = (e: Ease) => { const s = get(); editScene(x => { for (const { ch, id } of s.keys) { const k = (x.cam[ch].keys as any[]).find(q => q.id === id); if (k) k.e = copyEase(e); } }, 'ease'); };
export function stepKey(d: 1 | -1) { const s = get(), ts = [...new Set(CHANNELS.flatMap(c => curScene(s).cam[c].keys.map(k => k.t)))].sort((a, b) => a - b), n = d > 0 ? ts.find(t => t > s.t + .02) : ts.reverse().find(t => t < s.t - .02); if (n !== undefined) seek(n); }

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
  const start = s.t >= sc.dur - .2 ? 0 : s.t; editScene(x => applyMove(x, mv, { from, target, other: o.other, aspect: aspect(s), start, dur: o.dur, power: o.power, dir: o.dir, route }));
  set({ t: start, view: null, sel: { kind: 'camera' }, keys: [], playing: true, playFilm: false });
}

// ---------- layers
export function addLayer(l: Layer) { editScene(s => { s.layers.unshift(l); }); set({ sel: { kind: 'layer', id: l.id } }); }
export function delLayer(id: string) { editScene(s => { s.layers = s.layers.filter(l => l.id !== id); }); set({ sel: { kind: 'camera' } }); }
export function dupLayer(id: string) { const l = structuredClone(curScene().layers.find(x => x.id === id)!); l.id = uid(); l.name += ' copy'; addLayer(l); }
export const moveLayer = (id: string, d: number) => editScene(s => { const i = s.layers.findIndex(l => l.id === id), j = clamp(i + d, 0, s.layers.length - 1), [l] = s.layers.splice(i, 1); s.layers.splice(j, 0, l); });
