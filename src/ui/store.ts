import { create } from 'zustand';
import { produce, setAutoFreeze } from 'immer';
import { chanValue, copyEase, ease, fitZoom, hasKeys, sampleScene, sceneCam, setKey } from '../engine/camera';
import { CONTINUE, contentTime, relink } from '../engine/carry';
import { dropKeys, reverseKeys, scaleKeys } from '../engine/anim';
import { journey, journeyCamera, legPoints, nameJourney, retime, syncLegs } from '../engine/journey';
import { plain, prop, setPlain, valueAt, type Prop } from '../engine/props';
import { findRoute, signature } from '../engine/routing';
import { setLegTime } from '../engine/routes';
import { upgradeCam } from '../engine/migrate';
import * as D from '../engine/defaults';
import type { Target } from '../engine/moves';
import { copyOf, copyOfMove, differ, extract, firstRoute, moveLayerTo, reach, recordCam, removeItems, splitAt, stretchLayer, stretchMove } from '../engine/edit';
import { bake, kindOf, makeClip } from '../engine/motion';
import { PRESETS, applyPreset, makeFx, suits, type Preset as FxPreset } from '../engine/fx';
import { transOf } from '../engine/mix';
import { borderLine } from '../engine/mix-more';
import { lookAt } from '../engine/stage';
import { place, type Place } from '../engine/places';
import { askToKeep, forget, guard, isStored, readProject, saveProject, type SaveError } from '../engine/storage';
import { elementsFor } from '../engine/templates';
import type { Cam, Channel, Ease, Fx, Key, Layer, Leg, LngLat, MotionClip, Project, RouteLayer, Scene, Stop, Track, TransitionKind, Transport } from '../engine/types';
import { channels, clamp, lifeStart, ratio, uid } from '../engine/types';
setAutoFreeze(false);

export type Tool = 'move' | 'zoom' | 'rotate' | 'tilt';
export type Sel = { kind: 'camera' } | { kind: 'layer'; id: string } | { kind: 'move'; id: string } | { kind: 'scene' };
/** Where a camera movement goes when it is chosen from the library. */
export type How = 'layer' | 'continue' | 'replace' | 'range' | 'scene' | 'new';
export type Quality = 'auto' | 'full' | 'half' | 'quarter';
/** A keyframe: `own` is 'cam' or an element, `ch` the property. */
export type KeySel = { own: string; ch: string; id: string };
export type Tab = 'places' | 'journey' | 'moves' | 'elements' | 'story' | 'style' | 'compose';
export interface LegState { stage: string; f: number }
interface S {
  screen: 'start' | 'studio'; project: Project; sceneId: string; t: number; playing: boolean; playFilm: boolean; loop: boolean;
  view: Cam | null; sel: Sel; keys: KeySel[]; tool: Tool; tab: Tab; auto: boolean; graph: 'off' | 'value' | 'speed'; shownCh: string[]; tlZoom: number; expanded: string[]; quick: boolean; range: [number, number] | null; picking: null | { layer: string; at: number; via?: boolean; /** An animation that starts at a place. */ fx?: string; /** Corners of a hand-drawn area. */ area?: boolean; /** What the outline does when it is finished: cut a hole in the area, or join it. */ op?: 'hole' | 'join'; own?: LngLat[]; /** One line drawn without lifting the pointer. */ free?: 'line' | 'area'; /** The ends of a connection. */ link?: LngLat[]; /** The place a card points to. */ point?: boolean }; /** A preset that is being tried and can still be sent back. */ trial: null | { name: string; before: Project; after: Project }; finding: Record<string, LegState>; panels: { left: boolean; right: boolean; w: number; r: number; h: number; lab: number; row: number; big: boolean };
  /** Every selected element and movement. The main one is `sel`. */ picked: string[]; /** Timeline tool: arrow or razor. */ blade: boolean; /** One scene on the timeline, or the whole film. */ scope: 'scene' | 'film'; /** Which property rows are open: all, the animated ones, or named ones. */ rows: 'all' | 'anim' | string[]; /** Looking around without recording. */ nav: boolean; how: How; quality: Quality; /** Share of the full size the preview uses while playing, when quality is on Auto. */ load: number; snapOn: boolean; mapFocus: boolean;
  target: Target | null; past: Project[]; future: Project[]; /** Whether what is on screen is also on disk. `none` is a new film with nothing in it yet. */ saved: 'none' | 'dirty' | 'saving' | 'saved' | 'failed'; savedAt: number; saveErr: { why: SaveError; text: string } | null; toast: string; dialog: null | 'export' | 'help' | 'open' | 'saveas' | 'conflict'; drawer: null | 'left' | 'right'; hd: boolean; ready: boolean;
}
export const useStore = create<S>(() => { const p = D.project(); return { screen: 'start', project: p, sceneId: p.scenes[0].id, t: 0, playing: false, playFilm: false, loop: false, view: null, sel: { kind: 'camera' }, keys: [], tool: 'move', tab: 'places', auto: true, picked: [], blade: false, scope: 'scene', rows: 'all', nav: false, how: 'layer', quality: 'auto', load: 1, snapOn: true, mapFocus: true, graph: 'off', shownCh: [], tlZoom: 1, expanded: [], quick: false, range: null, picking: null, trial: null, finding: {}, panels: { left: true, right: true, w: 262, r: 286, h: typeof innerHeight === 'number' && innerHeight < 820 ? 236 : 300, lab: 210, row: 26, big: false }, target: null, past: [], future: [], saved: 'none', savedAt: 0, saveErr: null, toast: '', dialog: null, drawer: null, hd: true, ready: false }; });
export const get = useStore.getState, set = useStore.setState;
export const curScene = (s = get()) => s.project.scenes.find(x => x.id === s.sceneId) ?? s.project.scenes[0];
export const prevScene = (s = get()): Scene | undefined => s.project.scenes[s.project.scenes.findIndex(x => x.id === s.sceneId) - 1];
let memo: { a: any; b: any; t: number; c: Cam } | null = null;
/** The camera on screen. Remembered between calls, so components can select it directly. */
export function curCam(s = get()): Cam {
  if (s.view) return s.view; const a = curScene(s), b = prevScene(s);
  if (!memo || memo.a !== a || memo.b !== b || memo.t !== s.t) memo = { a, b, t: s.t, c: sceneCam(a, b, contentTime(a, s.t)) }; return memo.c;
}
export const curLayer = (s = get()): Layer | undefined => s.sel.kind === 'layer' ? curScene(s).layers.find(l => l.id === (s.sel as any).id) : undefined;
export const curMove = (s = get()): MotionClip | undefined => s.sel.kind === 'move' ? curScene(s).moves?.find(m => m.id === (s.sel as any).id) : undefined;
/** Everything that is selected, elements and movements alike. */
export const chosen = (s = get()): string[] => { const id = s.sel.kind === 'layer' || s.sel.kind === 'move' ? s.sel.id : ''; if (!id) return []; if (!s.picked.includes(id)) return [id]; const sc = curScene(s); return s.picked.filter(p => sc.layers.some(l => l.id === p) || sc.moves?.some(m => m.id === p)); };
/** Selects an element or a movement. With `more`, adds it to the selection or takes it out. */
export function choose(id: string, more = false) { const s = get(), kind = curScene(s).moves?.some(m => m.id === id) ? 'move' as const : 'layer' as const, now = chosen(s); if (!more) { set({ sel: { kind, id }, picked: now.includes(id) && now.length > 1 ? now : [id], keys: [] }); return; } if (now.includes(id)) { const left = now.filter(x => x !== id); if (!left.length) set({ sel: { kind: 'camera' }, picked: [], keys: [] }); else { const last = left[left.length - 1]; set({ sel: { kind: curScene().moves?.some(m => m.id === last) ? 'move' : 'layer', id: last }, picked: left, keys: [] }); } } else set({ sel: { kind, id }, picked: [...now, id], keys: [] }); }
export const pickAll = (ids: string[]) => { if (!ids.length) { set({ sel: { kind: 'camera' }, picked: [] }); return; } const id = ids[ids.length - 1]; set({ sel: { kind: curScene().moves?.some(m => m.id === id) ? 'move' : 'layer', id }, picked: ids }); };
export const aspect = (s = get()) => ratio(s.project);
const snap = (t: number) => Math.round(t * get().project.fps) / get().project.fps;

// ---------- history: one drag is one step however long it takes, and so are quick repeated edits to one thing
let group = '', groupAt = 0, saveTimer = 0, held = false, press = 0, groupPress = 0;
globalThis.addEventListener?.('pointerdown', () => { held = true; press++; }, true); for (const n of ['pointerup', 'pointercancel']) globalThis.addEventListener?.(n, () => { held = false; }, true);
export function edit(f: (p: Project) => void, tag = '') {
  const s = get(), made = produce(s.project, f); if (made === s.project) return; const next = relink(made, s.project);
  const now = performance.now(), merge = tag && tag === group && press === groupPress && (held || now - groupAt < 900); group = tag; groupAt = now; groupPress = press;
  set({ project: next, past: merge ? s.past : [...s.past.slice(-79), s.project], future: [] }); queueSave();
}
export const editScene = (f: (s: Scene) => void, tag = '') => { const id = get().sceneId; edit(p => f(p.scenes.find(x => x.id === id)!), tag); };
export const editLayer = (id: string, f: (l: any) => void, tag = '') => editScene(s => { const i = s.layers.findIndex(l => l.id === id); if (i >= 0) { f(s.layers[i]); } }, tag && tag + id);
/** Every change counts up. Only what was counted when a save began is saved when it ends, so a change made meanwhile stays unsaved. */
let rev = 0, kept = 0, busy: Promise<boolean> | null = null;
export const unsaved = () => rev !== kept;
async function write(closing: boolean, force: boolean): Promise<boolean> {
  clearTimeout(saveTimer); saveTimer = 0; const at = rev, p = get().project; set({ saved: 'saving' }); const r = await saveProject(p, closing, force);
  if (get().project.id !== p.id) return r.ok; if (!r.ok) { set({ saved: 'failed', saveErr: { why: r.why, text: r.text }, ...(r.why === 'conflict' && !get().dialog ? { dialog: 'conflict' as const } : {}) }); return false; }
  kept = at; set({ saved: rev === at ? 'saved' : 'dirty', savedAt: r.at, saveErr: null }); if (rev !== at && !saveTimer) saveTimer = window.setTimeout(() => void saveNow(), 700); return true;
}
/** Saves one at a time: a save asked for during another waits for it and then takes the newest state. */
export function saveNow(closing = false, force = false): Promise<boolean> { const go = () => write(closing, force); if (closing) return go(); const n: Promise<boolean> = busy ? busy.then(go, go) : go(); busy = n; void n.finally(() => { if (busy === n) busy = null; }); return n; }
function queueSave() { rev++; set({ saved: get().saved === 'failed' && get().saveErr?.why === 'conflict' ? 'failed' : 'dirty' }); clearTimeout(saveTimer); if (get().saveErr?.why === 'conflict') return; saveTimer = window.setTimeout(() => void saveNow(), 700); }
globalThis.addEventListener?.('pagehide', () => { if (rev !== kept) void saveNow(true); });
globalThis.addEventListener?.('beforeunload', e => { if (rev !== kept || get().saved === 'saving') { if (get().saved !== 'failed') void saveNow(true); e.preventDefault(); } });
/** What the Save button does. It says so only once the browser has the project on disk. */
export async function saveCommand() { const s = get(); if (s.screen === 'start' && !s.past.length && !s.project.scenes.some(x => x.layers.length)) { toast('Choose how to start first. After that every change can be saved.'); return false; } if (s.saveErr?.why === 'conflict') { set({ dialog: 'conflict' }); return false; } askToKeep(); const ok = await saveNow(); toast(ok ? `Saved. Find it again under Open (${CTRL} O).` : get().saveErr?.text ?? 'Not saved.'); return ok; }
const CTRL = /mac/i.test(globalThis.navigator?.platform ?? '') ? '⌘' : 'Ctrl';
/** Goes on working in a separate project under a new name. The one that was open stays as it was last saved. */
export async function saveAs(name: string) {
  const s = get(), wasFailed = s.saveErr?.why === 'conflict'; if (unsaved() && !wasFailed) await saveNow(); const id = uid() + uid(), as = (p: Project): Project => ({ ...p, id, name });
  const next = as(get().project), r = await saveProject(next); if (!r.ok) { toast(r.text); return false; } forget(s.project.id); set({ project: next, past: get().past.map(as), future: get().future.map(as), dialog: null, saved: 'saved', savedAt: r.at, saveErr: null }); kept = rev; toast(`Saved as ${name}.`); return true;
}
/** The three ways out when another window has saved the same project. */
export async function settleConflict(how: 'mine' | 'theirs' | 'copy') {
  const p = get().project; if (how === 'copy') return void await saveAs(p.name + ' (this window)'); set({ dialog: null });
  if (how === 'mine') { set({ saveErr: null }); toast(await saveNow(false, true) ? 'Saved. The other version is under Earlier versions.' : 'Not saved.'); return; } const q = await readProject(p.id).catch(() => null); if (q) { forget(p.id); openProject(q); } else toast('The other version could not be read.');
}
const travel = (from: 'past' | 'future') => { const s = get(), to = from === 'past' ? 'future' : 'past', p = s[from].at(-1); if (!p) return; group = ''; queueMicrotask(ensureRoutes); const id = p.scenes.some(x => x.id === s.sceneId) ? s.sceneId : p.scenes[0].id; set({ project: p, [from]: s[from].slice(0, -1), [to]: [...s[to], s.project], sceneId: id, view: null, keys: [] } as any); const l = get(); if (l.sel.kind === 'layer' && !curLayer() || l.sel.kind === 'move' && !curMove()) set({ sel: { kind: 'camera' } }); queueSave(); };
export const undo = () => travel('past'), redo = () => travel('future');
let toastTimer = 0;
export const toast = (m: string) => { set({ toast: m }); clearTimeout(toastTimer); toastTimer = window.setTimeout(() => set({ toast: '' }), 3600); };

// ---------- project and scenes
/** Puts what is not saved yet on disk before another project takes its place. False when the user chose to stay. */
export function leave(): boolean { const s = get(); if (rev === kept) return true; if (s.saved === 'failed' && !globalThis.confirm?.('The last changes could not be saved and will be lost. Leave this project anyway?')) return false; clearTimeout(saveTimer); saveTimer = 0; if (s.saved !== 'failed') void saveProject(s.project); kept = rev; return true; }
export function newProject() { if (!leave()) return; const p = D.project(); kept = rev; set({ project: p, sceneId: p.scenes[0].id, t: 0, view: null, playing: false, past: [], future: [], sel: { kind: 'camera' }, keys: [], target: null, screen: 'start', saved: 'none', saveErr: null, dialog: null }); }
export function openProject(p: Project) { if (!leave()) return; forget(p.id); guard(p.id); queueMicrotask(ensureRoutes); p.scenes.forEach(s => s.layers.forEach(l => { l.outDur ??= .6; })); p = relink(p); set({ project: p, sceneId: p.scenes[0].id, t: 0, view: null, screen: 'studio', loop: false, past: [], future: [], sel: { kind: 'camera' }, keys: [], playing: false, target: null, range: null, picking: null, saveErr: null, dialog: null }); queueSave(); }
/** Opens a project that came from a file. When that project is already in this browser, the file opens beside it. */
export async function openFile(p: Project) { const twin = await isStored(p.id); openProject(twin ? { ...p, id: uid() + uid(), name: `${p.name} (from file)` } : p); if (twin) toast('This project is already here, so the file opened as a separate one.'); }
export function addScene(s: Scene, fresh = false, direction?: string) {
  if (fresh) { openProject({ ...D.project(s.name, [{ ...s, trans: { kind: 'cut', dur: 1.5 } }]), ...(direction ? { direction } : {}) }); return; }
  queueMicrotask(ensureRoutes); edit(p => { const i = p.scenes.findIndex(x => x.id === get().sceneId); p.scenes.splice(i + 1, 0, s); }); set({ screen: 'studio' }); goScene(s.id);
}
/** A new scene that starts where this one stops. */
export function continueScene() { const a = curScene(), s = D.scene(`${a.name} 2`, sampleScene(a, contentTime(a, a.dur)), 6, { trans: { kind: 'cut', dur: 1.5 }, link: { ...CONTINUE } }); edit(p => { p.scenes.splice(p.scenes.findIndex(x => x.id === a.id) + 1, 0, s); }); goScene(s.id); set({ sel: { kind: 'scene' } }); toast('The new scene starts where the last one stopped.'); }
export const goScene = (id: string, t = 0) => set({ sceneId: id, t, view: null, keys: [], range: null, picking: null, sel: get().sel.kind === 'layer' || get().sel.kind === 'move' ? { kind: 'camera' } : get().sel });
export function cloneScene(sc: Scene): Scene { const c = structuredClone(sc); delete c.link; for (const l of c.layers) delete l.carried; const ids = new Map<string, string>(), n = (o: string) => { let v = ids.get(o); if (!v) ids.set(o, v = uid()); return v; }; c.id = uid(); for (const l of c.layers) { l.id = l.id.startsWith('dir-') ? 'dir-' + n(l.id) : n(l.id); if (l.row) l.row = n(l.row); if (l.group) l.group = n(l.group); } for (const m of c.moves ?? []) { m.id = n(m.id); if (m.row) m.row = n(m.row); if (m.route) m.route = n(m.route); if (m.group) m.group = n(m.group); } for (const g of c.groups ?? []) g.id = n(g.id); for (const l of c.layers) if (l.type === 'panel' && l.data) l.data = n(l.data); if (c.eras) { const e = new Map(c.eras.map(x => [x.id, uid()])); for (const x of c.eras) x.id = e.get(x.id)!; const f = (w?: string[]) => w?.map(i => e.get(i) ?? i); for (const l of c.layers) { if (l.when) l.when = f(l.when); if (l.type === 'links') for (const k of l.links) if (k.when) k.when = f(k.when); if (l.type === 'event') for (const k of l.steps) if (k.when) k.when = e.get(k.when as any) as any ?? k.when; if (l.type === 'panel') for (const k of l.items ?? []) if (k.when) k.when = f(k.when); } } if (c.cam.auto) c.cam.auto = n(c.cam.auto); if (c.cam.lock) c.cam.lock.id = n(c.cam.lock.id); if (c.directed) { const w = c.directed.was; w.layers = Object.fromEntries(Object.entries(w.layers).map(([k, v]) => [n(k), v])); for (const m of w.moves ?? []) { m.id = n(m.id); if (m.row) m.row = n(m.row); if (m.route) m.route = n(m.route); if (m.group) m.group = n(m.group); } if (w.cam.auto) w.cam.auto = n(w.cam.auto); if (w.cam.lock) w.cam.lock.id = n(w.cam.lock.id); w.eras?.forEach((x, i) => { const o = sc.directed!.was.eras![i].id, j = sc.eras?.findIndex(e => e.id === o) ?? -1; if (j >= 0) x.id = c.eras![j].id; }); } return c; }
export function dupScene(id: string) { const c = cloneScene(get().project.scenes.find(x => x.id === id)!); c.name += ' copy'; edit(p => { p.scenes.splice(p.scenes.findIndex(x => x.id === id) + 1, 0, c); }); goScene(c.id); }
export function delScene(id: string) { const s = get(); if (s.project.scenes.length < 2) { toast('A film needs at least one scene.'); return; } const i = s.project.scenes.findIndex(x => x.id === id), n = s.project.scenes[i ? i - 1 : 1]; if (id === s.sceneId) goScene(n.id); edit(p => { p.scenes.splice(i, 1); }); toast('Scene deleted. Undo with Ctrl Z.'); }
export const moveScene = (id: string, to: number) => edit(p => { const i = p.scenes.findIndex(x => x.id === id), [s] = p.scenes.splice(i, 1); p.scenes.splice(clamp(to, 0, p.scenes.length), 0, s); });
/** Cuts the scene itself in two at the playhead. The film looks the same. */
export function splitScene() { const s = get(), a = curScene(s), t = s.t; if (t < .2 || t > a.dur - .2) { toast('Put the playhead inside the scene to cut it.'); return; } const c = cloneScene(a); c.name = a.name + ' 2'; delete c.thumb; delete c.directed; edit(p => { const i = p.scenes.findIndex(x => x.id === a.id), x = p.scenes[i]; delete x.directed; const shift = (sc: Scene) => { for (const ch of channels(sc.cam)) for (const k of sc.cam[ch]!.keys) k.t -= t; for (const m of sc.moves ?? []) m.start -= t; for (const l of sc.layers) moveLayerTo(l, l.start - t); }; splitAt(c, t, [...c.layers.map(l => l.id), ...(c.moves ?? []).map(m => m.id)]); shift(c); c.layers = c.layers.filter(l => l.start + l.dur > 1e-3); for (const l of c.layers) if (l.start < 0) { l.dur += l.start; l.cutIn = (l.cutIn ?? 0) - l.start; l.start = 0; } c.dur = a.dur - t; if (c.eras) { const now = c.eras.filter(e => e.at <= t).pop(); c.eras = c.eras.filter(e => e.at > t || e === now).map(e => ({ ...e, at: Math.max(0, e.at - t), ...(e === now ? { bdur: 0 } : {}) })); } c.marks = c.marks?.filter(m => m.t >= t).map(m => ({ ...m, t: m.t - t })); c.trans = { kind: 'cut', dur: 1 }; splitAt(x, t, x.layers.map(l => l.id)); x.layers = x.layers.filter(l => l.start < t - 1e-3); x.dur = t; x.marks = x.marks?.filter(m => m.t < t); x.eras = x.eras?.filter(e => e.at < t); p.scenes.splice(i + 1, 0, c); }); goScene(c.id); }
/** Where each scene begins in the film. */
export const startOf = (p: Project, id: string) => { let a = 0; for (const s of p.scenes) { if (s.id === id) return a; a += s.dur; } return 0; };
export const filmDur = (p: Project) => p.scenes.reduce((a, s) => a + s.dur, 0);

// ---------- time
export const seek = (t: number) => { const s = get(); set({ t: snap(clamp(t, 0, curScene(s).dur)), view: null }); };
/** Goes to a moment of the film, whichever scene it is in. */
export function seekFilm(t: number) { const s = get(), ss = s.project.scenes; t = clamp(t, 0, filmDur(s.project)); let a = 0; for (let i = 0; i < ss.length; i++) { if (t < a + ss[i].dur - 1e-6 || i === ss.length - 1) { const at = snap(clamp(t - a, 0, ss[i].dur)); if (ss[i].id === s.sceneId) set({ t: at, view: null }); else set({ sceneId: ss[i].id, t: at, view: null, keys: [], range: null, picking: null, ...(s.sel.kind === 'layer' || s.sel.kind === 'move' ? { sel: { kind: 'camera' as const }, picked: [] } : {}) }); return; } a += ss[i].dur; } }
export function play(on = !get().playing) { const s = get(); if (!on && s.playing) { set({ playing: false, t: snap(s.t) }); return; } if (on && s.range && (s.t < s.range[0] || s.t >= s.range[1] - .02)) set({ t: s.range[0] }); else if (on && s.t >= curScene(s).dur - .05 && (!s.playFilm || s.sceneId === s.project.scenes.at(-1)!.id)) set(s.playFilm ? { t: 0, sceneId: s.project.scenes[0].id } : { t: 0 }); set({ playing: on, view: on ? null : s.view }); }
/** Plays once more from the beginning: of the work area, of the scene, or of the whole film. */
export function replay() { const s = get(), first = s.playFilm && !s.range ? s.project.scenes[0].id : s.sceneId; set({ sceneId: first, t: s.range?.[0] ?? 0, view: null, playing: true, ...(first !== s.sceneId ? { keys: [], sel: { kind: 'camera' as const }, picked: [] } : {}) }); }

// ---------- camera
export function setView(c: Partial<Cam>) {
  const s = get(), v = { ...curCam(s), ...c }; v.lat = clamp(v.lat, -84, 84); v.lng = ((v.lng + 180) % 360 + 360) % 360 - 180; v.zoom = clamp(v.zoom, .3, 17.5); v.pitch = clamp(v.pitch, 0, 85); set({ view: v, playing: false });
}
const same = (a: any, b: any) => Array.isArray(a) ? Math.abs(a[0] - b[0]) < 1e-5 && Math.abs(a[1] - b[1]) < 1e-5 : Math.abs(a - b) < 1e-3;
/** The end of a gesture on the map or of a change in the panel: what changed becomes keyframes at the playhead, and nothing else does.
    Looking around, playing, scrubbing, undoing and exporting never come through here. */
export function settleView(record = true) {
  const s = get(); if (!s.view || s.nav) return; const sc = curScene(s), v = s.view, still = !hasKeys(sc.cam) && !sc.moves?.length;
  if (still && (!s.auto || !record)) { editScene(x => { const c = D.tracks(v); c.linkPan = x.cam.linkPan; c.lock = x.cam.lock; if (x.cam.lng) { c.lng = { base: v.lng, keys: [] }; c.lat = { base: v.lat, keys: [] }; } x.cam = c; }, 'view'); set({ view: null }); return; }
  if (!s.auto || !record) return; const ch = differ(v, sceneCam(sc, prevScene(s), s.t)); if (!ch.length) { set({ view: null }); return; }
  if (ch.length === 1 && ch[0] === 'pos' && sc.cam.lock && !sc.moves?.length) { toast('The camera stays on an element here. Clear "Stay on" to move it freely.'); set({ view: null }); return; }
  let ks: KeySel[] = []; editScene(x => { ks = recordCam(x, sc, s.t, v, ch); }, 'view'); set({ view: null, keys: ks.filter(k => k.own === 'cam'), ...(s.sel.kind === 'scene' ? { sel: { kind: 'camera' as const } } : {}) });
}
export const viewDirty = (s = get()) => !!s.view && !s.nav && (hasKeys(curScene(s).cam) || !!curScene(s).moves?.length);
export function addKey(only?: Channel) {
  const s = get(), c = curCam(s), t = s.t, sc = curScene(s), ref = sampleScene(sc, t);
  if (sc.moves?.length) { const ch = only ? [only === 'lng' || only === 'lat' ? 'pos' as const : only] : s.view ? differ(c, ref) : (['pos', 'zoom', 'bearing', 'pitch'] as const).slice(); let out: KeySel[] = []; editScene(x => { out = recordCam(x, sc, t, c, ch); }); set({ view: null, nav: false, keys: out.filter(k => k.own === 'cam') }); return; }
  const first = !hasKeys(sc.cam), ks: KeySel[] = [];
  editScene(x => { delete x.cam.auto; for (const ch of channels(x.cam)) { if (only ? ch !== only : ch === 'fov' && !x.cam.fov.keys.length) continue; const v = chanValue(c, ch), tr = x.cam[ch] as Track<any>; if (!only && !first && s.view && same(v, chanValue(ref, ch)) && !tr.keys.length) continue; ks.push({ own: 'cam', ch, id: setKey(tr, t, ch === 'lng' && tr.keys.length ? nearLng(tr, v as number) : v, ease('inout')) }); } });
  set({ view: only && s.view ? s.view : null, nav: false, keys: ks, sel: { kind: 'camera' } });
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
export const trackOf = (x: Scene, own: string, ch: string): Track<any> | undefined => own === 'cam' ? (x.cam as any)[ch] : x.layers.find(l => l.id === own)?.anim?.[ch] ?? x.moves?.find(m => m.id === own)?.adj?.[ch];
export const keyOf = (x: Scene, k: KeySel): Key<any> | undefined => trackOf(x, k.own, k.ch)?.keys.find(q => q.id === k.id);
const byTrack = (ks: KeySel[]) => { const m = new Map<string, { own: string; ch: string; ids: Set<string> }>(); for (const k of ks) { const n = k.own + '|' + k.ch; let e = m.get(n); if (!e) m.set(n, e = { own: k.own, ch: k.ch, ids: new Set() }); e.ids.add(k.id); } return [...m.values()]; };
/** Runs an edit on every selected track. Touching the camera makes it the user's own, so it is no longer remade with a journey. */
const eachTrack = (f: (tr: Track<any>, ids: Set<string>, own: string, ch: string, x: Scene) => void, tag = '') => { const ks = get().keys; editScene(x => { for (const g of byTrack(ks)) { const tr = trackOf(x, g.own, g.ch); if (!tr) continue; if (g.own === 'cam') delete x.cam.auto; f(tr, g.ids, g.own, g.ch, x); } }, tag); };
const isLocked = (x: Scene, own: string) => own !== 'cam' && !!x.layers.find(l => l.id === own)?.locked;
export function delKeys() { if (!get().keys.length) return; eachTrack((tr, ids, own, ch, x) => { if (isLocked(x, own)) return; dropKeys(tr, ids); if (own !== 'cam' && !tr.keys.length) { const mv = x.moves?.find(m => m.id === own); if (mv) { delete mv.adj![ch]; return; } const l = x.layers.find(l => l.id === own)!, p = prop(l.type, ch); if (p) setPlain(l, p, tr.base); delete l.anim![ch]; } }); set({ keys: [] }); }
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
/** Changes a property. With keyframes on it, or with Auto on, the change becomes a keyframe at the playhead. The first one also keeps the old value where the element last changed. */
export function setProp(id: string, p: Prop, v: number, tag = p.id) {
  const s = get(), t = s.t; if (s.playing) play(false);
  for (const own of p.id === 'lng' || p.id === 'lat' || p.id.startsWith('fx:') || !chosen(s).includes(id) ? [id] : chosen(s)) editLayer(own, (l: Layer) => { if (l.locked && own !== id || !prop(l.type, p.id)) return; const tr = l.anim?.[p.id]; if (tr?.keys.length || s.auto && !s.quick) { if (tr && p.color === undefined && tr.keys.some(k => Math.abs(k.t - t) < 1 / 125 && k.v === v)) return; const z: Track = tr ?? ((l.anim ??= {})[p.id] = { base: plain(l, p), keys: [] }); if (!z.keys.length) { const a = Math.max(0, l.start, ...Object.values(l.anim ?? {}).flatMap(q => q.keys.map(k => k.t).filter(k => k < t - 1 / 125))); if (t > a + 1 / 125) setKey(z, a, plain(l, p)); if (p.id === 'progress' && l.type === 'highlight' && l.inAnim === 'draw') l.inAnim = 'none'; } setKey(z, t, v); } else setPlain(l, p, v); }, 'p' + tag);
}
/** The stopwatch: adds or removes a keyframe at the playhead. */
export function toggleProp(id: string, p: Prop) { const s = get(), l = curScene(s).layers.find(l => l.id === id)!, k = l.anim?.[p.id]?.keys.find(k => Math.abs(k.t - s.t) < 1 / 125), v = valueAt(l, p, s.t); let nk = ''; editLayer(id, (x: Layer) => { x.anim ??= {}; if (k) { const tr = x.anim[p.id]; dropKeys(tr, new Set([k.id])); if (!tr.keys.length) { setPlain(x, p, tr.base); delete x.anim[p.id]; } } else { nk = setKey(x.anim[p.id] ??= { base: v, keys: [] }, s.t, v); if (p.id === 'progress' && x.type === 'highlight' && x.inAnim === 'draw') x.inAnim = 'none'; } if (!Object.keys(x.anim).length) delete x.anim; }); set({ keys: nk ? [{ own: id, ch: p.id, id: nk }] : [], expanded: nk && !s.expanded.includes(id) ? [...s.expanded, id] : s.expanded }); }

let fly = 0;
/** Glides the working view to a place without touching the timeline. */
export function flyView(to: Partial<Cam>, then?: () => void) {
  cancelAnimationFrame(fly); const a = curCam(), end = { ...a, ...to }, t0 = performance.now(), reduce = matchMedia('(prefers-reduced-motion: reduce)').matches, A = D.scene('a', a), B = D.scene('b', end); B.trans = { kind: 'move', dur: 1 };
  const step = () => { const f = reduce ? 1 : Math.min(1, (performance.now() - t0) / 1100); set({ view: f >= 1 ? end : sceneCam(B, A, f), playing: false }); if (f < 1) fly = requestAnimationFrame(step); else { settleView(false); then?.(); } }; step();
}
export const targetOf = (p: Place): Target => ({ name: p.name, lng: p.bbox ? (p.bbox[0] + p.bbox[2]) / 2 : p.lng, lat: p.bbox ? (p.bbox[1] + p.bbox[3]) / 2 : p.lat, bbox: p.bbox });
/** Search result picked: put it on the map and look at it. */
export function addPlace(p: Place, withElement = true) {
  const s = get(), tg = targetOf(p), sc = curScene(s); set({ target: tg });
  if (withElement) { const start = s.t > sc.dur - .5 ? 0 : s.t, els = elementsFor(p, start, sc.dur - start); editScene(x => { x.layers.unshift(...els.reverse()); }); set({ sel: { kind: 'layer', id: els[els.length - 1].id } }); }
  flyView({ lng: tg.lng, lat: tg.lat, zoom: tg.bbox ? fitZoom(tg.bbox, aspect(s)) : clamp(curCam(s).zoom, 6, 9) });
}
const place0 = (s: S): Target => { const l = curLayer(s), c = curCam(s); return l && 'lng' in l ? { name: l.name, lng: l.lng, lat: l.lat } : s.target ?? { name: 'the view', lng: c.lng, lat: c.lat }; };
/** What a camera can follow besides a route. */
const eventOf = (x: Scene, l?: Layer) => l?.type === 'event' || l?.type === 'links' ? l : x.layers.find(z => z.type === 'event' && !z.hidden) ?? x.layers.find(z => z.type === 'links' && !z.hidden);
/** Adds a camera movement. It starts from the camera that is already there, so nothing before it changes. */
export function runMove(kind: string, o: { how?: How; start?: number; dur?: number; power?: number; dir?: 1 | -1; other?: Target; from?: MotionClip; play?: boolean } = {}) {
  let s = get(); const how = o.how ?? s.how, k = kindOf({ kind }); let sc = curScene(s), start = o.start ?? snap(s.t), dur = o.dur ?? k.dur; const old = curMove(s), route = firstRoute(sc, curLayer(s));
  if (k.needs === 'route' && !route) { toast('Add a route first, then the camera can follow it.'); return; } if (k.needs === 'event' && !eventOf(sc, curLayer(s))) { toast('Add a front line, a flowing border or troops first. They are under Story.'); return; } if (k.needs === 'two' && !o.other && !o.from?.other && !s.target) { toast('Search the place where the camera should land first.'); return; }
  const land = kind === 'border' ? [curLayer(s), ...sc.layers].find(l => l?.type === 'highlight') : undefined; if (kind === 'border' && !land && !o.from?.line) { toast('Highlight a country or region first, then the camera can run along its border.'); return; }
  if (how === 'new') { const c = sampleScene(sc, sc.dur), n = D.scene(k.name, c, Math.max(dur, 2), { look: structuredClone(sc.look), trans: { kind: 'cut', dur: 1.5 } }); addScene(n); s = get(); sc = curScene(s); start = 0; }
  else if (how === 'scene') { start = 0; dur = sc.dur; } else if (how === 'range') { if (!s.range) { toast('Mark a range on the timeline first, with I and O.'); return; } start = s.range[0]; dur = s.range[1] - s.range[0]; }
  else if (how === 'replace') { if (!old) { toast('Select the movement you want to replace on the timeline.'); return; } start = old.start; dur = old.dur; }
  else if (how === 'continue') { start = Math.max(0, ...(sc.moves ?? []).map(m => m.start + m.dur), ...channels(sc.cam).flatMap(c => sc.cam[c]!.keys.map(q => q.t))); if (k.needs === 'route' && route && o.dur === undefined && route.start + route.dur > start + 1) dur = route.start + route.dur - start; }
  else if (k.needs === 'route' && route && o.dur === undefined) { start = Math.max(start, route.start < start && route.start + route.dur > start + 1 ? start : route.start); dur = Math.max(1, route.start + route.dur - start); }
  else if (o.start === undefined && start > sc.dur - .05) start = sc.dur;
  const read = how === 'replace' ? { ...sc, moves: sc.moves!.filter(m => m.id !== old!.id) } : sc, clip = makeClip(kind, { from: sampleScene(read, start), target: k.needs === 'two' ? undefined : place0(s), other: o.other ?? (k.needs === 'two' ? s.target ?? undefined : undefined), aspect: aspect(s), route: route, event: eventOf(sc, curLayer(s))?.id, start, dur, power: o.power, dir: o.dir });
  if (land?.type === 'highlight') { const id = clip.id; const p = place(land.place); if (p?.bbox && !o.from) clip.v.zoom = Math.round((fitZoom(p.bbox, aspect(s)) + 2) * 100) / 100; void borderLine(land).then(l => { if (l) editMove(id, m => { m.line = l; }); else toast('That area has no border to follow.'); }); }
  if (o.from) { const f = structuredClone(o.from), keep = clip; Object.assign(clip, { ...f, id: keep.id, start, src: 0, target: f.target && keep.target, other: keep.other ?? f.other, route: keep.route, row: undefined, group: undefined, v: { ...f.v, ...(f.v.zoom !== undefined ? { zoom: keep.v.zoom ?? f.v.zoom } : {}) } }); if (o.dur || how !== 'layer') stretchMove(clip, dur); }
  editScene(x => { x.moves = [...(x.moves ?? []).filter(m => how !== 'replace' || m.id !== old!.id), clip]; delete x.cam.auto; reach(x, clip.start + clip.dur); });
  set({ view: null, nav: false, sel: { kind: 'move', id: clip.id }, picked: [clip.id], keys: [] }); if (o.play !== false) set({ t: start, playing: true, playFilm: get().scope === 'film' });
}
export const editMove = (id: string, f: (m: MotionClip) => void, tag = '') => editScene(s => { const m = s.moves?.find(m => m.id === id); if (m && !m.locked) f(m); }, tag && 'mv' + tag + id);
export const toggleMove = (id: string, k: 'hidden' | 'locked' | 'solo') => editScene(s => { const m = s.moves?.find(m => m.id === id); if (m) m[k] = !m[k]; });
/** Turns movements into ordinary keyframes that give the same picture. */
export function toKeys(ids: string[]) { editScene(x => bake(x, ids)); set({ sel: { kind: 'camera' }, picked: [], expanded: [...new Set([...get().expanded, 'cam'])] }); toast('The movement is now keyframes on the camera.'); }

/** Tries something from the library. Cancel leaves the project exactly as it was before; choosing the next one keeps this one, so that animations can be stacked. */
export function audition(name: string, act: () => void) { const before = get().project; act(); const after = get().project; set({ trial: after !== before ? { name, before, after } : null }); }
export function endTrial(keep: boolean) { const t = get().trial; if (t && !keep && get().project === t.after) { undo(); set({ playing: false }); } set({ trial: null }); }
/** Starts an area drawn by hand. Every click on the map adds a corner. */
export function drawArea() { const s = get(), sc = curScene(s), a = s.t > sc.dur - .5 ? 0 : s.t, l = D.highlight('', 'My area', a, sc.dur - a, { geo: { type: 'LineString', coordinates: [[curCam(s).lng, curCam(s).lat], [curCam(s).lng, curCam(s).lat]] }, dim: 0 }); addLayer(l); set({ picking: { layer: l.id, at: 0, area: true } }); }
// ---------- animations from the library
export function put(id: string, p: FxPreset, at?: number, dur?: number) { const s = get(), l = curScene(s).layers.find(l => l.id === id); if (!l) return; editLayer(id, (x: Layer) => { applyPreset(x, p, { at, dur }); if (x.type !== 'route' && x.inAnim !== 'none' && x.fx!.some(f => f.side === 'in')) x.inAnim = 'none'; }); }
/** One click in the library: the preset goes on the selected element, on the only one that fits, or on a new one. */
export function usePreset(p: FxPreset, onto?: string, when?: number) {
  const s = get(), sc = curScene(s), fits = (l: Layer) => !l.locked && suits(p, l), ids = onto ? [onto] : chosen(s).filter(id => sc.layers.some(l => l.id === id && fits(l))), all = sc.layers.filter(l => fits(l) && !l.hidden); let to = ids;
  if (onto && !fits(sc.layers.find(l => l.id === onto)!)) { toast(`${p.name} does not fit this element.`); return; }
  if (p.all) { const list = sc.layers.filter(l => l.type === 'marker' && !l.locked).reverse(); if (!list.length) { toast('Add some points first, then they can drop one after another.'); return; } editScene(x => { list.forEach((q, i) => { const l = x.layers.find(z => z.id === q.id)!; if (l.fx) l.fx = l.fx.filter(f => f.k !== 'drop'); applyPreset(l, p); l.inAnim = 'none'; const f = l.fx!.find(f => f.k === 'drop')!; f.at = i * .35; }); }); pickAll(list.map(l => l.id)); run(Math.min(...list.map(l => l.start))); return; }
  if (!to.length) { const inside = all.filter(l => s.t >= l.start - .01 && s.t < l.start + l.dur); to = inside.length === 1 ? [inside[0].id] : all.length === 1 ? [all[0].id] : []; }
  if (!to.length && (p.cat === 'text' || p.cat === 'marker')) { const c = curCam(s), a = s.t > sc.dur - .5 ? 0 : snap(s.t), l = p.cat === 'text' ? D.label(c.lng, c.lat, s.target?.name ?? 'Your text', a, sc.dur - a) : D.marker(c.lng, c.lat, s.target?.name ?? 'Place', a, sc.dur - a); applyPreset(l, p); l.inAnim = 'none'; addLayer(l); run(a); return; }
  if (!to.length) { toast(p.cat === 'route' ? all.length ? 'Select the route it should go on.' : sc.layers.some(l => l.type === 'route') ? 'This one is only for flights. It would not follow a real road.' : 'Add a route first.' : all.length ? 'Select the area it should go on.' : 'Type a country first, then choose its animation.'); return; }
  editScene(x => { for (const id of to) { const l = x.layers.find(q => q.id === id)!; applyPreset(l, p, when === undefined ? {} : { at: Math.max(0, when - lifeStart(l)) }); if (l.type !== 'route' && l.fx!.some(f => f.side === 'in')) l.inAnim = 'none'; } }); pickAll(to); const l = sc.layers.find(q => q.id === to[0])!; if (when === undefined) run(l.start);
}
const run = (t: number) => set({ t, view: null, playing: true, playFilm: get().scope === 'film' });
export function setTrans(k: TransitionKind, id = get().sceneId) { const s = get(), i = s.project.scenes.findIndex(x => x.id === id); if (i < 1) { toast(s.project.scenes.length < 2 ? 'A transition joins two scenes. Add another scene first.' : 'The first scene has nothing before it. Choose the scene the transition should lead into.'); return; } const q = transOf(k); edit(p => { p.scenes[i].trans = { kind: k, dur: Math.min(q.dur || 1, p.scenes[i].dur) }; }); if (id !== s.sceneId) goScene(id); const pv = s.project.scenes[i - 1]; set({ sel: { kind: 'scene' }, view: null, sceneId: k === 'cut' ? id : pv.id, t: k === 'cut' ? 0 : Math.max(0, pv.dur - 1), playing: k !== 'cut', playFilm: true }); }
export const editFx = (id: string, fid: string, f: (x: Fx) => void, tag = '') => editLayer(id, (l: Layer) => { const q = l.fx?.find(x => x.id === fid); if (q) f(q); }, tag && 'fx' + tag + fid);
export const delFx = (id: string, fid: string) => editLayer(id, (l: Layer) => { l.fx = l.fx?.filter(f => f.id !== fid); delete l.anim?.[`fx:${fid}:power`]; });
export const resetFx = (id: string, fid: string) => editFx(id, fid, f => { const n = makeFx(f.k); for (const k of Object.keys(f)) if (k !== 'id') delete (f as any)[k]; Object.assign(f, { ...n, id: f.id }); });
export { PRESETS as FX_PRESETS };
const clipFits = (d: number) => Math.max(.2, d);
/** An element that changes the map, the air or the light, starting from how things are now. */
export function addLook(part: 'map' | 'air' | 'light') { const s = get(), sc = curScene(s), a = s.t > sc.dur - .5 ? 0 : snap(s.t), k = lookAt(sc, a), g = k.grade; const l: any = { ...D.label(0, 0, '', a, clipFits(sc.dur - a)), type: 'look', part, name: part === 'map' ? 'Map settings' : part === 'air' ? 'Atmosphere' : 'Light', inAnim: 'fade', inDur: 1, outAnim: 'none', ...(part === 'map' ? { relief: k.relief, borders: k.borders, saturation: g?.saturation ?? 1 } : part === 'air' ? { clouds: k.clouds, atmosphere: k.atmosphere } : { brightness: g?.brightness ?? 1, contrast: g?.contrast ?? 1, sepia: g?.sepia ?? 0, vignette: k.vignette }) }; for (const q of ['lng', 'lat', 'text', 'sub', 'style']) delete l[q]; addLayer(l); }
export function addEffect(kind: 'bars' | 'tint' | 'flash' | 'blur' | 'grain' | 'vignette') { const s = get(), sc = curScene(s), a = s.t > sc.dur - .3 ? 0 : snap(s.t), names = { bars: 'Cinema bars', tint: 'Colour tint', flash: 'Flash of light', blur: 'Blur', grain: 'Film grain', vignette: 'Vignette' }, l: any = { ...D.label(0, 0, '', a, kind === 'flash' ? .5 : clipFits(sc.dur - a)), type: 'effect', kind, amount: kind === 'bars' ? .4 : .5, name: names[kind], color: kind === 'flash' ? '#ffffff' : kind === 'tint' ? '#F5C542' : '#000000', inAnim: kind === 'flash' ? 'none' : 'fade', inDur: .6, outAnim: 'fade', outDur: kind === 'flash' ? .45 : .6 }; for (const q of ['lng', 'lat', 'text', 'sub', 'style']) delete l[q]; addLayer(l); }
export function addShape(form: 'circle' | 'rect' | 'line' | 'arrow') { const s = get(), sc = curScene(s), c = curCam(s), a = s.t > sc.dur - .5 ? 0 : snap(s.t), l: any = { ...D.label(c.lng, c.lat, '', a, clipFits(sc.dur - a)), type: 'shape', form, name: { circle: 'Circle', rect: 'Box', line: 'Line', arrow: 'Arrow' }[form], km: Math.round(clamp(40075 / 2 ** c.zoom / 14, 1, 3000)), w: 320, h: form === 'rect' ? 180 : 0, stroke: 5, fill: form === 'circle' ? .18 : 0, inAnim: 'scale', inDur: .6, outAnim: 'fade' }; for (const q of ['text', 'sub', 'style']) delete l[q]; addLayer(l); }

// ---------- layers
export function addLayer(l: Layer) { editScene(s => { s.layers.unshift(l); }); set({ sel: { kind: 'layer', id: l.id }, picked: [l.id], keys: [] }); }
export function delLayer(id: string) { remove(false, [id]); }
export function dupLayer(id: string) { duplicate([id]); }
export const moveLayer = (id: string, d: number) => editScene(s => { const i = s.layers.findIndex(l => l.id === id), j = clamp(i + d, 0, s.layers.length - 1), [l] = s.layers.splice(i, 1); s.layers.splice(j, 0, l); });
export const dropLayer = (id: string, before: string) => editScene(s => { const a = s.layers.find(l => l.id === id); if (!a) return; const key = a.row ?? a.id, move = s.layers.filter(l => (l.row ?? l.id) === key), rest = s.layers.filter(l => (l.row ?? l.id) !== key), to = s.layers.find(l => l.id === before), j = rest.indexOf(to!); if (move.includes(to!)) return; rest.splice(j < 0 ? rest.length : j, 0, ...move); for (const l of move) if (to?.group) l.group = to.group; else delete l.group; s.layers = rest; });
export const shiftLayer = moveLayerTo;
/** Cuts at the playhead: the selection, or everything that is not locked. One cut is one step to undo. */
export function splitHere(all = false, at?: number, ids?: string[]) {
  const s = get(), t = at ?? s.t, what = all ? undefined : ids ?? (chosen(s).length ? chosen(s) : s.sel.kind === 'camera' ? ['cam'] : []); if (!all && !what!.length) { toast('Select something on the timeline, or press Ctrl Shift K to cut everything.'); return; }
  let made: string[] = []; editScene(x => { made = splitAt(x, snap(t), what); }); if (!made.length) { toast('There is nothing to cut at this moment. Put the playhead inside the element.'); return; }
  const left = made.filter(m => m !== 'cam'); if (left.length) pickAll(left); toast(made.length === 1 ? 'Cut.' : `Cut in ${made.length} places.`);
}
export const splitLayer = (id: string) => splitHere(false, undefined, [id]);
/** Deletes the selection. `close` pulls later pieces of the same row forward. */
export function remove(close = false, ids = chosen()) { if (!ids.length) return; let n = 0; editScene(x => { n = removeItems(x, ids, close); }); if (!n) { toast('That element is locked.'); return; } set({ sel: { kind: 'camera' }, picked: [], keys: [] }); }
/** Takes the marked range out of the scene and closes the film up. */
export function cutRange() { const s = get(); if (!s.range) { toast('Mark a range first, with I and O.'); return; } const [a, b] = s.range; let ok = false; editScene(x => { ok = extract(x, a, b); }); if (ok) set({ range: null, t: snap(a), view: null, picked: [], sel: { kind: 'camera' } }); else toast('The scene would become too short.'); }
export function duplicate(ids = chosen()) { const sc = curScene(), made: string[] = []; if (!ids.length) return; editScene(x => { for (const id of ids) { const i = x.layers.findIndex(l => l.id === id), l = sc.layers.find(l => l.id === id), m = sc.moves?.find(m => m.id === id); if (l) { const c = copyOf(l); c.name = l.name + ' copy'; x.layers.splice(i, 0, c); made.push(c.id); } if (m) { const c = copyOfMove(m); c.start = m.start + m.dur; x.moves!.push(c); reach(x, c.start + c.dur); made.push(c.id); } } }); pickAll(made); }
let items: { layers: Layer[]; moves: MotionClip[]; t: number } | null = null, lastCopy: 'keys' | 'items' = 'keys';
export function copyItems() { const s = get(), sc = curScene(s), ids = chosen(s); if (!ids.length) return false; const layers = sc.layers.filter(l => ids.includes(l.id)), moves = (sc.moves ?? []).filter(m => ids.includes(m.id)); items = structuredClone({ layers, moves, t: Math.min(...[...layers, ...moves].map(q => q.start)) }); lastCopy = 'items'; toast(ids.length === 1 ? `${[...layers, ...moves][0].name} copied.` : `${ids.length} items copied.`); return true; }
/** Puts copied elements and movements at the playhead, in this scene or another. */
export function pasteItems() { if (!items) return false; const s = get(), d = snap(s.t) - items.t, made: string[] = []; editScene(x => { for (const l of [...items!.layers].reverse()) { const c = copyOf(l); delete c.group; moveLayerTo(c, l.start + d); x.layers.unshift(c); made.push(c.id); } for (const m of items!.moves) { const c = copyOfMove(m); delete c.group; c.start = m.start + d; (x.moves ??= []).push(c); made.push(c.id); } reach(x, Math.max(...items!.layers.map(l => l.type === 'route' ? l.start + d + l.dur : 0), ...items!.moves.map(m => m.start + d + m.dur), 0)); }); pickAll(made); return true; }
export const copyAny = () => { if (get().keys.length) { lastCopy = 'keys'; return copyKeys(); } return copyItems(); }, pasteAny = () => lastCopy === 'items' ? pasteItems() || pasteKeys() : pasteKeys() || pasteItems();
/** Lengthens or shortens by playing slower or faster. */
export const retimeItem = (id: string, dur: number) => editScene(x => { const l = x.layers.find(l => l.id === id), m = x.moves?.find(m => m.id === id); if (l && !l.locked) { stretchLayer(l, dur); reach(x, l.start + l.dur); } if (m && !m.locked) { stretchMove(m, dur); reach(x, m.start + m.dur); } }, 'retime' + id);
export const flag = (ids: string[], k: 'hidden' | 'locked' | 'solo', v: boolean) => editScene(x => { for (const q of [...x.layers, ...(x.moves ?? [])]) if (ids.includes(q.id)) (q as any)[k] = v || undefined; });
export const tint = (ids: string[], c?: string) => editScene(x => { for (const q of [...x.layers, ...(x.moves ?? [])]) if (ids.includes(q.id)) q.tint = c; });
/** Shows only some property rows of the selection, as in After Effects. */
export const PROP_KEYS: Record<string, string[]> = { p: ['pos', 'lng', 'lat', 'dx', 'dy', 'progress'], s: ['scale', 'size', 'zoom', 'headScale', 'text.size', 'km', 'w', 'h', 'width'], r: ['rot', 'bearing', 'roll', 'headRot'], t: ['opacity', 'pitch', 'headFade', 'fill'] };
export function reveal(rows: 'all' | 'anim' | string[]) { const s = get(), ids = chosen(s).length ? chosen(s) : ['cam'], open = ids.every(i => s.expanded.includes(i)) && JSON.stringify(s.rows) === JSON.stringify(rows); set({ rows, expanded: open ? s.expanded.filter(e => !ids.includes(e)) : [...new Set([...s.expanded, ...ids])], graph: 'off' }); }
export function groupLayers(ids = chosen()) { if (!ids.length) return; const g = uid(); editScene(s => { (s.groups ??= []).push({ id: g, name: `Group ${s.groups.length + 1}` }); for (const q of [...s.layers, ...(s.moves ?? [])]) if (ids.includes(q.id)) q.group = g; }); }
export function delGroup(g: string) { editScene(s => { s.groups = s.groups?.filter(x => x.id !== g); for (const l of [...s.layers, ...(s.moves ?? [])]) if (l.group === g) delete l.group; }); }
export function addMark() { const t = get().t; editScene(s => { const m = s.marks ??= [], i = m.findIndex(x => Math.abs(x.t - t) < .02); if (i >= 0) m.splice(i, 1); else { m.push({ t, name: String(m.length + 1) }); m.sort((a, b) => a.t - b.t); } }); }

// ---------- journeys and roads
const running = new Map<string, AbortController>();
const patch = (sid: string, lid: string, f: (l: RouteLayer, s: Scene) => void) => { const put = (p: Project) => produce(p, d => { const s = d.scenes.find(x => x.id === sid), l = s?.layers.find(x => x.id === lid) as RouteLayer | undefined; if (s && l?.legs) f(l, s); }); set(s => ({ project: relink(put(s.project), s.project) })); queueSave(); };
/** Looks for the roads that are still missing. It compares each part with what its line was made for, so only changed parts are asked again, and never because of playing, styling or exporting. */
let holding = false;
/** While a stop is being dragged the search waits, so only its final place is looked up. */
export const holdRoutes = (on: boolean) => { holding = on; if (!on) ensureRoutes(); };
export function ensureRoutes() {
  if (holding) return; const s = get(), alive = new Set<string>();
  for (const sc of s.project.scenes) for (const l of sc.layers) if (l.type === 'route' && l.legs && !l.carried) l.legs.forEach((g, i) => {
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
