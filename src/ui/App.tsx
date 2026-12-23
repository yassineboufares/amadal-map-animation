import { Suspense, lazy, useEffect, useRef } from 'react';
import { Download, FilePlus2, HelpCircle, PanelLeft, PanelRight, Redo2, Save, Undo2 } from 'lucide-react';
import { fitZoom } from '../engine/camera';
import { place, search } from '../engine/places';
import { download, slug } from '../engine/storage';
import * as D from '../engine/defaults';
import type { Project } from '../engine/types';
import { Mark, Num, Wordmark, drag } from './bits';

import { Inspector } from './Inspector';
import { Sidebar } from './Sidebar';
import { Start } from './Start';
import { Timeline, zoomTo } from './Timeline';
import { Viewport, live } from './Viewport';
import { addKey, addMark, chosen, copyAny, curCam, curLayer, curMove, curScene, delGroup, delKeys, duplicate, easyEase, edit, filmDur, flyView, get, goScene, groupLayers, pasteAny, pickAll, play, PROP_KEYS, redo, remove, reveal, seek, seekFilm, set, settleView, splitHere, startOf, stepKey, toast, undo, useStore } from './store';
import { TEMPLATES } from '../engine/templates';
import { PRESETS, withPreset } from '../engine/style';
import { zipSink } from '../engine/zip';
import * as store from './store';
import { asked, findRoute } from '../engine/routing';
import { channels } from '../engine/types';

const ExportDialog = lazy(() => import('./Export').then(m => ({ default: m.ExportDialog })));
/** Moves the playhead in real time, and on to the next scene when the whole film plays. */
function usePlayback() {
  const playing = useStore(s => s.playing);
  useEffect(() => {
    if (!playing) return; let id = 0, last = performance.now(), slow = 0, n = 0;
    const f = (now: number) => {
      const s = get(), sc = curScene(s), dt = Math.min(.1, (now - last) / 1000); last = now;
      // on a slow computer the preview draws a smaller picture while it plays, and goes back when it stops
      if (s.quality === 'auto') { slow = slow * .9 + dt * .1; if (++n > 20 && slow > .042 && s.load > .35) { set({ load: s.load > .8 ? .6 : .35 }); n = 0; slow = .03; } }
      let t = s.t + dt; if (s.range && s.loop && t >= s.range[1]) t = s.range[0];
      if (t >= sc.dur) { const ss = s.project.scenes, i = ss.indexOf(sc), next = s.playFilm ? ss[i + 1] ?? (s.loop ? ss[0] : undefined) : undefined; if (next) { set({ sceneId: next.id, t: t - sc.dur, view: null, keys: [] }); } else if (s.loop) set({ t: 0 }); else { set({ t: sc.dur, playing: false }); return; } } else set({ t });
      id = requestAnimationFrame(f);
    };
    id = requestAnimationFrame(f); return () => { cancelAnimationFrame(id); if (get().load < 1) set({ load: 1 }); };
  }, [playing]);
}
function useShortcuts() {
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement, typing = /INPUT|TEXTAREA|SELECT/.test(el.tagName) && (el as HTMLInputElement).type !== 'range' && (el as HTMLInputElement).type !== 'checkbox'; const s = get(), mod = e.ctrlKey || e.metaKey;
      if (typing || s.dialog || s.screen === 'start') return;
      const run = (f: () => void) => { e.preventDefault(); f(); };
      if (mod && e.key.toLowerCase() === 'z') return run(e.shiftKey ? redo : undo); if (mod && e.key.toLowerCase() === 'y') return run(redo); if (mod && e.key.toLowerCase() === 's') return run(saveFile);
      const key = e.key.toLowerCase(), film = s.scope === 'film', here = (film ? startOf(s.project, s.sceneId) : 0) + s.t, go = (t: number) => film ? seekFilm(t) : seek(t);
      if (mod) switch (key) {
        case 'k': return run(() => splitHere(e.shiftKey)); case 'd': if (e.shiftKey) return run(() => splitHere()); if (chosen(s).length) return run(() => duplicate()); return run(() => {});
        case 'c': if (!getSelection()?.toString() && copyAny()) e.preventDefault(); return; case 'x': if (chosen(s).length && !s.keys.length) return run(() => { copyAny(); remove(); }); return; case 'v': if (pasteAny()) e.preventDefault(); return; case 'g': return run(() => { if (!e.shiftKey) { groupLayers(); return; } const g = (curLayer(s) ?? curMove(s))?.group; if (g) delGroup(g); });
        case 'a': if (s.quick) return; return run(() => { const sc = curScene(s), l = curLayer(s); if (s.keys.length) set({ keys: l ? Object.entries(l.anim ?? {}).flatMap(([ch, t]) => t.keys.map(k => ({ own: l.id, ch, id: k.id }))) : channels(sc.cam).flatMap(ch => (sc.cam[ch]!.keys as any[]).map(k => ({ own: 'cam', ch, id: k.id }))) }); else pickAll([...sc.layers, ...(sc.moves ?? [])].filter(q => !q.locked).map(q => q.id)); }); default: return;
      }
      if (e.altKey) return; const f = 1 / s.project.fps, range = (el as HTMLInputElement).type === 'range', tool = (t: 'zoom' | 'rotate' | 'tilt', rows: string) => run(() => s.mapFocus || s.quick ? set({ tool: s.tool === t ? 'move' : t }) : reveal(PROP_KEYS[rows]));
      switch (key) {
        case ' ': if (el.tagName === 'BUTTON') el.blur(); return run(() => play()); case 'k': return run(() => addKey()); case '[': return run(() => stepKey(-1)); case ']': return run(() => stepKey(1)); case 'home': return run(() => go(0)); case 'end': return run(() => go(film ? filmDur(s.project) : curScene().dur));
        case 'arrowleft': if (range) return; return run(() => go(here - f * (e.shiftKey ? 10 : 1))); case 'arrowright': if (range) return; return run(() => go(here + f * (e.shiftKey ? 10 : 1)));
        case 'c': return run(() => set({ blade: !s.quick, quick: false })); case 'v': return run(() => set({ blade: false, tool: 'move' })); case 'h': return run(() => set({ tool: 'move', blade: false })); case 'z': return run(() => set({ tool: s.tool === 'zoom' ? 'move' : 'zoom' }));
        case 'r': return tool('rotate', 'r'); case 't': return tool('tilt', 't'); case 'u': if (s.quick) return; return run(() => reveal('anim')); case 'p': if (s.quick) return; return run(() => reveal(PROP_KEYS.p)); case 's': if (s.quick) return; return run(() => reveal(PROP_KEYS.s));
        case 'a': return run(() => { set({ auto: !s.auto }); toast(s.auto ? 'Auto keyframe is off.' : 'Auto keyframe is on.'); }); case 'n': return run(() => set(s.nav ? { nav: false, view: null } : { nav: true }));
        case 'g': if (s.quick) return; return run(() => set({ graph: s.graph === 'off' ? 'value' : 'off' })); case 'f9': return run(easyEase); case 'm': return run(addMark); case '\\': return run(() => zoomTo.current()); case '=': case '+': return run(() => set({ tlZoom: Math.min(400, s.tlZoom * 1.5) })); case '-': return run(() => set({ tlZoom: Math.max(1, s.tlZoom / 1.5) })); case '`': return run(() => set({ panels: { ...s.panels, big: !s.panels.big } }));
        case 'i': return run(() => { const d = curScene().dur; set({ range: [Math.min(s.t, d - .1), Math.max(s.t + .1, s.range && s.range[1] > s.t ? s.range[1] : d)], loop: true }); }); case 'o': return run(() => set({ range: [Math.min(s.range?.[0] ?? 0, Math.max(0, s.t - .1)), Math.max(.1, s.t)], loop: true })); case 'x': return run(() => set({ range: null })); case '/': return run(() => document.getElementById('find')?.focus()); case '?': return set({ dialog: 'help' });
        case 'escape': if (s.picking) return set({ picking: null }); if (s.view) return set({ view: null, nav: false }); if (s.blade || s.nav) return set({ blade: false, nav: false }); return set({ sel: { kind: 'camera' }, picked: [], keys: [] });
        case 'delete': case 'backspace': if (s.keys.length) return run(delKeys); if (chosen(s).length) return run(() => remove(e.shiftKey));
      }
    };
    addEventListener('keydown', k); return () => removeEventListener('keydown', k);
  }, []);
}
export async function saveFile() { const p = get().project; try { await download(`${slug(p.name)}.amadal`, new Blob([JSON.stringify(p)], { type: 'application/json' })); } catch (e: any) { toast(e?.message || 'The file was not saved.'); } }
function TopBar() {
  const p = useStore(s => s.project), quick = useStore(s => s.quick), saved = useStore(s => s.saved), past = useStore(s => s.past.length), future = useStore(s => s.future.length);
  return <header className="top"><button className="brand" title="New project" aria-label="Amadal, new project" onClick={fresh}><Mark size={30} /><Wordmark h={12} /></button>
    <input className="pname" value={p.name} aria-label="Project name" onChange={e => edit(x => { x.name = e.target.value; }, 'pname')} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }} />
    <small className={'saved ' + saved}>{saved === 'saving' ? 'Saving' : saved === 'saved' ? 'Saved in this browser' : 'Not saved. Use the save button to keep a file.'}</small><span className="sp" />
    <button className="ico mob" aria-label="Library" onClick={() => set({ drawer: get().drawer === 'left' ? null : 'left' })}><PanelLeft size={17} /></button><button className="ico mob" aria-label="Properties" onClick={() => set({ drawer: get().drawer === 'right' ? null : 'right' })}><PanelRight size={17} /></button>
    <button className="ico" aria-label="Undo" title="Undo (Ctrl Z)" disabled={!past} onClick={undo}><Undo2 size={16} /></button><button className="ico" aria-label="Redo" title="Redo (Ctrl Shift Z)" disabled={!future} onClick={redo}><Redo2 size={16} /></button>
    <select aria-label="Frame shape" value={p.aspect} onChange={e => edit(x => { x.aspect = e.target.value as Project['aspect']; })}><option value="16:9">16:9 Film</option><option value="9:16">9:16 Vertical</option><option value="1:1">1:1 Square</option><option value="4:5">4:5 Portrait</option><option value="21:9">21:9 Cinema</option><option value="custom">Custom size</option></select>
    {p.aspect === 'custom' && <span className="csize"><Num label="Width" v={p.size?.[0] ?? 1920} step={2} min={128} max={7680} on={v => edit(x => { x.size = [Math.round(v / 2) * 2, x.size?.[1] ?? 1080]; }, 'cs')} />×<Num label="Height" v={p.size?.[1] ?? 1080} step={2} min={128} max={4320} on={v => edit(x => { x.size = [x.size?.[0] ?? 1920, Math.round(v / 2) * 2]; }, 'cs')} /></span>}
    <div className="seg modes" role="radiogroup" aria-label="How much to show"><button role="radio" aria-checked={quick} className={quick ? 'on' : ''} title="Only the essentials" onClick={() => set({ quick: true, graph: 'off', keys: [] })}>Quick</button><button role="radio" aria-checked={!quick} className={quick ? '' : 'on'} title="Every property, layers and the graph editor" onClick={() => set({ quick: false })}>Advanced</button></div>
    <button className="ico" aria-label="New project" title="New project" onClick={fresh}><FilePlus2 size={16} /></button><button className="ico" aria-label="Save project file" title="Save a project file (Ctrl S)" onClick={saveFile}><Save size={16} /></button><button className="ico" aria-label="Shortcuts and help" title="Shortcuts (?)" onClick={() => set({ dialog: 'help' })}><HelpCircle size={16} /></button>
    <button className="gold" onClick={() => set({ dialog: 'export', playing: false })}><Download size={15} /> Export</button></header>;
}
const fresh = () => { const p = D.project(); set({ project: p, sceneId: p.scenes[0].id, t: 0, view: null, playing: false, past: [], future: [], sel: { kind: 'camera' }, keys: [], target: null, screen: 'start' }); };
/** Edges between the panels: drag to resize, double-click to fold a side away. */
function Grips() {
  const p = useStore(s => s.panels), side = (k: 'w' | 'r', on: 'left' | 'right', sg: number) => ({ onPointerDown: (e: React.PointerEvent) => { const v = get().panels[k]; if (!get().panels[on]) return; drag(e, dx => set(z => ({ panels: { ...z.panels, [k]: Math.min(440, Math.max(230, v + dx * sg)) } }))); }, onDoubleClick: () => set(z => ({ panels: { ...z.panels, [on]: !z.panels[on] } })) });
  return <><div className="grip v gl2" role="separator" aria-orientation="vertical" aria-label="Library edge. Double-click to fold." {...side('w', 'left', 1)}><button aria-label={p.left ? 'Fold the library' : 'Open the library'} onClick={() => set({ panels: { ...p, left: !p.left } })}>{p.left ? '‹' : '›'}</button></div><div className="grip v gr2" role="separator" aria-orientation="vertical" aria-label="Properties edge. Double-click to fold." {...side('r', 'right', -1)}><button aria-label={p.right ? 'Fold the properties' : 'Open the properties'} onClick={() => set({ panels: { ...p, right: !p.right } })}>{p.right ? '›' : '‹'}</button></div></>;
}
function Help() {
  const r = useRef<HTMLDialogElement>(null); useEffect(() => { r.current!.showModal(); }, []);
  const rows = [['Space', 'Play or pause'], ['Left, right', 'One frame, with Shift ten'], ['K', 'Keyframe'], ['A', 'Auto keyframe on or off'], ['N', 'Look around without recording'], ['C and V', 'Razor and arrow'], ['Ctrl K', 'Cut the selection at the playhead'], ['Ctrl Shift K', 'Cut every unlocked row'], ['Delete', 'Remove the selection'], ['Shift Delete', 'Remove and close the gap'], ['Ctrl D', 'Duplicate'], ['Ctrl C, X, V', 'Copy, cut and paste'], ['Ctrl A', 'Select everything in the scene'], ['Ctrl G', 'Group, with Shift ungroup'], ['Ctrl Z', 'Undo, with Shift redo'], ['U', 'Animated properties only'], ['P S R T', 'Position, size, rotation, opacity rows'], ['Z R T on the map', 'Zoom, rotate and tilt tools'], ['[ and ]', 'Previous and next keyframe'], ['F9', 'Easy ease'], ['G', 'Graph editor'], ['I, O, X', 'Work area start, end, clear'], ['M', 'Marker'], ['\\ + -', 'Timeline: fit selection, zoom'], ['`', 'Large timeline'], ['Alt and drag an end', 'Play a piece slower or faster'], ['Scroll', 'Map: zoom. Timeline with Ctrl: zoom'], ['Right drag', 'Rotate and tilt the map'], ['/', 'Search a place'], ['Esc', 'Drop, deselect']];
  return <dialog ref={r} className="dlg help" onClose={() => set({ dialog: null })}><header><h2>How it works</h2><button className="ico" aria-label="Close" onClick={() => r.current!.close()}>×</button></header><ol><li>Move the map. Auto writes the keyframe.</li><li>Move the playhead and move the map again.</li><li>Or click a movement in the library, then press play.</li></ol><dl>{rows.map(([a, b]) => <div key={a}><dt>{a}</dt><dd>{b}</dd></div>)}</dl></dialog>;
}
export function App() {
  usePlayback(); useShortcuts(); const pn = useStore(s => s.panels), quick = useStore(s => s.quick), screen = useStore(s => s.screen), dialog = useStore(s => s.dialog), msg = useStore(s => s.toast), drawer = useStore(s => s.drawer);
  return <><div className={'studio' + (drawer ? ' drawer-' + drawer : '') + (pn.left ? '' : ' noleft') + (pn.right ? '' : ' noright')} style={{ '--lw': pn.left ? pn.w + 'px' : '0px', '--rw': pn.right ? pn.r + 'px' : '0px', '--th': quick ? '122px' : pn.big ? 'min(62vh,900px)' : pn.h + 'px' } as any} inert={screen === 'start'}><TopBar /><Sidebar /><Viewport /><Inspector /><Timeline /><Grips />{drawer && <button className="scrim" aria-label="Close panel" onClick={() => set({ drawer: null })} />}</div>
    {screen === 'start' && <Start />}{dialog === 'export' && <Suspense fallback={null}><ExportDialog /></Suspense>}{dialog === 'help' && <Help />}<div className={'toast' + (msg ? ' on' : '')} role="status">{msg}</div></>;
}
// a small door for automated checks
Object.assign(window, { amadal: { get, set, live, search, place, fitZoom, flyView, curCam, curScene, settleView, goScene, asked, findRoute, store, zipSink, TEMPLATES, PRESETS, withPreset, D } });
// the export code only loads when it is needed
for (const n of ['exportFilm', 'exportStill', 'outSize'] as const) (window as any).amadal[n] = (...a: any[]) => import('../engine/exporter').then(m => (m[n] as any)(...a));
