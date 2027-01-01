import { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { Clapperboard, FilePlus2, FolderOpen, HardDriveDownload, HelpCircle, PanelLeft, PanelRight, Redo2, Save, SaveAll, Undo2 } from 'lucide-react';
import { fitZoom } from '../engine/camera';
import { place, search } from '../engine/places';
import * as D from '../engine/defaults';
import { advance } from '../engine/frames';
import type { Project } from '../engine/types';
import { Mark, Num, Wordmark, drag } from './bits';

import { Guard } from './Guard';
import { Inspector } from './Inspector';
import { Sidebar } from './Sidebar';
import { Start } from './Start';
import { Conflict, Open, SaveAs, backup } from './Files';
import { COMMANDS, changed, comboOf, everywhere, keyFor, label, meant, rebind, resetKeys } from './keys';
import { Timeline, zoomTo } from './Timeline';
import { Viewport, live } from './Viewport';
import { addKey, addMark, chosen, copyAny, curCam, curLayer, curMove, curScene, delGroup, delKeys, duplicate, easyEase, edit, filmDur, flyView, get, goScene, groupLayers, newProject, pasteAny, pickAll, play, PROP_KEYS, redo, remove, replay, reveal, saveCommand, seek, seekFilm, set, settleView, splitHere, startOf, stepKey, toast, undo, useStore } from './store';
import { TEMPLATES } from '../engine/templates';
import { PRESETS, withPreset } from '../engine/style';
import { zipSink } from '../engine/zip';
import * as store from './store';
import { follow, hush } from '../engine/sound';
import { asked, findRoute, signature } from '../engine/routing';
import { journeyCamera, legPoints } from '../engine/journey';
import type { Scene } from '../engine/types';
import { channels, clamp } from '../engine/types';

const ExportDialog = lazy(() => import('./Export').then(m => ({ default: m.ExportDialog })));
/** Moves the playhead in real time, and on to the next scene when the whole film plays. */
function usePlayback() {
  const playing = useStore(s => s.playing);
  useEffect(() => {
    if (!playing) return; let id = 0, heard = 0, last = performance.now(), slow = 0, n = 0;
    const f = (now: number) => {
      const s = get(), sc = curScene(s), dt = clamp((now - last) / 1000, 0, .1); last = now;   // the first picture can carry a time from before the start
      // on a slow computer the preview draws a smaller picture while it plays, and goes back when it stops
      if (s.quality === 'auto') { slow = slow * .9 + dt * .1; if (++n > 20 && slow > .042 && s.load > .35) { set({ load: s.load > .8 ? .6 : .35 }); n = 0; slow = .03; } }
      const ss = s.project.scenes, i = ss.indexOf(sc), h = advance({ i, t: s.t, playing: true }, dt, { durs: ss.map(x => x.dur), film: s.playFilm, loop: s.loop, range: s.range });
      if (h.i !== i) set({ sceneId: ss[h.i].id, t: h.t, view: null, keys: [] }); else if (!h.playing) { set({ t: h.t, playing: false }); return; } else set({ t: h.t });
      const z = get(); if (z.project.sounds?.length || heard) { heard = z.project.sounds?.length ?? 0; follow(z.project, startOf(z.project, z.sceneId) + z.t); }
      id = requestAnimationFrame(f);
    };
    id = requestAnimationFrame(f); return () => { cancelAnimationFrame(id); hush(); if (get().load < 1) set({ load: 1 }); };
  }, [playing]);
}
function useShortcuts() {
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.isComposing || e.keyCode === 229 || e.defaultPrevented) return; const c = meant(comboOf(e)); if (!c) return;
      const el = e.target as HTMLElement, typing = el.isContentEditable || /INPUT|TEXTAREA|SELECT/.test(el.tagName) && !['range', 'checkbox', 'color', 'button'].includes((el as HTMLInputElement).type), s = get(), { mod, key, shift } = c, run = (f: () => void) => { e.preventDefault(); if (!e.repeat || !mod) f(); };
      // saving and opening belong to the whole project, so they work from every field and dialog and never reach the browser's own Save Page
      if (everywhere(c) && !e.altKey) { if (key === 'o') return run(() => { if (!s.dialog) set({ dialog: 'open', playing: false }); }); return run(() => shift ? s.dialog || s.screen === 'start' ? undefined : set({ dialog: 'saveas', playing: false }) : void saveCommand()); }
      if (typing || s.dialog || s.screen === 'start') return; if (mod && e.altKey) return;
      if (mod && key === 'z') return run(shift ? redo : undo); if (mod && key === 'y') return run(redo); if (mod && key === 'm') return run(() => set({ dialog: 'export', playing: false }));
      const film = s.scope === 'film', here = (film ? startOf(s.project, s.sceneId) : 0) + s.t, go = (t: number) => film ? seekFilm(t) : seek(t);
      if (mod) switch (key) {
        case 'k': return run(() => splitHere(shift)); case 'd': if (shift) return run(() => splitHere()); if (chosen(s).length) return run(() => duplicate()); return run(() => {});
        case 'c': if (!getSelection()?.toString() && copyAny()) e.preventDefault(); return; case 'x': if (chosen(s).length && !s.keys.length) return run(() => { copyAny(); remove(); }); return; case 'v': if (pasteAny()) e.preventDefault(); return; case 'g': return run(() => { if (!shift) { groupLayers(); return; } const g = (curLayer(s) ?? curMove(s))?.group; if (g) delGroup(g); });
        case 'a': if (s.quick) return; return run(() => { const sc = curScene(s), l = curLayer(s); if (s.keys.length) set({ keys: l ? Object.entries(l.anim ?? {}).flatMap(([ch, t]) => t.keys.map(k => ({ own: l.id, ch, id: k.id }))) : channels(sc.cam).flatMap(ch => (sc.cam[ch]!.keys as any[]).map(k => ({ own: 'cam', ch, id: k.id }))) }); else pickAll([...sc.layers, ...(sc.moves ?? [])].filter(q => !q.locked).map(q => q.id)); }); default: return;
      }
      if (e.altKey) return; const f = 1 / s.project.fps, range = (el as HTMLInputElement).type === 'range', tool = (t: 'zoom' | 'rotate' | 'tilt', rows: string) => run(() => s.mapFocus || s.quick ? set({ tool: s.tool === t ? 'move' : t }) : reveal(PROP_KEYS[rows]));
      switch (key) {
        case ' ': if (el.tagName === 'BUTTON') el.blur(); return run(() => shift ? replay() : play()); case 'k': return run(() => addKey()); case '[': return run(() => stepKey(-1)); case ']': return run(() => stepKey(1)); case 'home': return run(() => go(0)); case 'end': return run(() => go(film ? filmDur(s.project) : curScene().dur));
        case 'arrowleft': if (range) return; return run(() => go(here - f * (shift ? 10 : 1))); case 'arrowright': if (range) return; return run(() => go(here + f * (shift ? 10 : 1)));
        case 'c': return run(() => set({ blade: !s.quick, quick: false })); case 'v': return run(() => set({ blade: false, tool: 'move' })); case 'h': return run(() => set({ tool: 'move', blade: false })); case 'z': return run(() => set({ tool: s.tool === 'zoom' ? 'move' : 'zoom' }));
        case 'r': return tool('rotate', 'r'); case 't': return tool('tilt', 't'); case 'u': if (s.quick) return; return run(() => reveal('anim')); case 'p': if (s.quick) return; return run(() => reveal(PROP_KEYS.p)); case 's': if (s.quick) return; return run(() => reveal(PROP_KEYS.s));
        case 'a': return run(() => { set({ auto: !s.auto }); toast(s.auto ? 'Auto keyframe is off.' : 'Auto keyframe is on.'); }); case 'n': return run(() => set(s.nav ? { nav: false, view: null } : { nav: true }));
        case 'g': if (s.quick) return; return run(() => set({ graph: s.graph === 'off' ? 'value' : 'off' })); case 'f9': return run(easyEase); case 'm': return run(addMark); case '\\': return run(() => zoomTo.current()); case '=': case '+': return run(() => set({ tlZoom: Math.min(400, s.tlZoom * 1.5) })); case '-': return run(() => set({ tlZoom: Math.max(1, s.tlZoom / 1.5) })); case '`': return run(() => set({ panels: { ...s.panels, big: !s.panels.big } }));
        case 'i': return run(() => { const d = curScene().dur; set({ range: [Math.min(s.t, d - .1), Math.max(s.t + .1, s.range && s.range[1] > s.t ? s.range[1] : d)] }); }); case 'o': return run(() => set({ range: [Math.min(s.range?.[0] ?? 0, Math.max(0, s.t - .1)), Math.max(.1, s.t)] })); case 'x': return run(() => set({ range: null })); case '/': return run(() => document.getElementById('find')?.focus()); case '?': return set({ dialog: 'help' });
        case 'escape': if (s.picking) return set({ picking: null }); if (s.view) return set({ view: null, nav: false }); if (s.blade || s.nav) return set({ blade: false, nav: false }); return set({ sel: { kind: 'camera' }, picked: [], keys: [] });
        case 'delete': if (s.keys.length) return run(delKeys); if (chosen(s).length) return run(() => remove(shift));
      }
    };
    addEventListener('keydown', k); return () => removeEventListener('keydown', k);
  }, []);
}
/** Says plainly whether the film on screen is on disk. */
function Saved() {
  const saved = useStore(s => s.saved), at = useStore(s => s.savedAt), err = useStore(s => s.saveErr); if (saved === 'none') return null;
  if (saved === 'failed') return <span className="saved failed" role="alert" title={err?.text}><i />Save failed<button onClick={() => err?.why === 'conflict' ? set({ dialog: 'conflict' }) : void saveCommand()}>{err?.why === 'conflict' ? 'Choose' : 'Try again'}</button><button onClick={backup}>Keep a file</button></span>;
  return <span className={'saved ' + saved} role="status"><i />{saved === 'saving' ? 'Saving…' : saved === 'dirty' ? 'Unsaved changes' : `Saved ${new Date(at).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}`}</span>;
}
function TopBar() {
  const p = useStore(s => s.project), quick = useStore(s => s.quick), past = useStore(s => s.past.length), future = useStore(s => s.future.length);
  return <header className="top"><button className="brand" title="New project" aria-label="Amadal, new project" onClick={fresh}><Mark size={30} /><Wordmark h={12} /></button>
    <input className="pname" value={p.name} aria-label="Project name" onChange={e => edit(x => { x.name = e.target.value; }, 'pname')} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }} />
    <button className="ico" aria-label="Save" title={`Save (${label('mod+s')})`} onClick={() => void saveCommand()}><Save size={16} /></button><Saved /><span className="sp" />
    <button className="ico mob" aria-label="Library" onClick={() => set({ drawer: get().drawer === 'left' ? null : 'left' })}><PanelLeft size={17} /></button><button className="ico mob" aria-label="Properties" onClick={() => set({ drawer: get().drawer === 'right' ? null : 'right' })}><PanelRight size={17} /></button>
    <button className="ico" aria-label="Undo" title="Undo (Ctrl Z)" disabled={!past} onClick={undo}><Undo2 size={16} /></button><button className="ico" aria-label="Redo" title="Redo (Ctrl Shift Z)" disabled={!future} onClick={redo}><Redo2 size={16} /></button>
    <select aria-label="Frame shape" value={p.aspect} onChange={e => edit(x => { x.aspect = e.target.value as Project['aspect']; })}><option value="16:9">16:9 Film</option><option value="9:16">9:16 Vertical</option><option value="1:1">1:1 Square</option><option value="4:5">4:5 Portrait</option><option value="21:9">21:9 Cinema</option><option value="custom">Custom size</option></select>
    {p.aspect === 'custom' && <span className="csize"><Num label="Width" v={p.size?.[0] ?? 1920} step={2} min={128} max={7680} on={v => edit(x => { x.size = [Math.round(v / 2) * 2, x.size?.[1] ?? 1080]; }, 'cs')} />×<Num label="Height" v={p.size?.[1] ?? 1080} step={2} min={128} max={4320} on={v => edit(x => { x.size = [x.size?.[0] ?? 1920, Math.round(v / 2) * 2]; }, 'cs')} /></span>}
    <div className="seg modes" role="radiogroup" aria-label="How much to show"><button role="radio" aria-checked={quick} className={quick ? 'on' : ''} title="Only the essentials" onClick={() => set({ quick: true, graph: 'off', keys: [] })}>Quick</button><button role="radio" aria-checked={!quick} className={quick ? '' : 'on'} title="Every property, layers and the graph editor" onClick={() => set({ quick: false })}>Advanced</button></div>
    <button className="ico" aria-label="New project" title="New project" onClick={fresh}><FilePlus2 size={16} /></button><button className="ico" aria-label="Open project" title={`Open (${label('mod+o')})`} onClick={() => set({ dialog: 'open', playing: false })}><FolderOpen size={16} /></button><button className="ico" aria-label="Save as" title={`Save as a new project (${label('mod+shift+s')})`} onClick={() => set({ dialog: 'saveas', playing: false })}><SaveAll size={16} /></button><button className="ico" aria-label="Backup file" title="Keep a backup file (.amadal) on this computer" onClick={backup}><HardDriveDownload size={16} /></button><button className="ico" aria-label="Shortcuts and help" title="Shortcuts (?)" onClick={() => set({ dialog: 'help' })}><HelpCircle size={16} /></button>
    <button className="gold" onClick={() => set({ dialog: 'export', playing: false })}><Clapperboard size={15} /> Export Video</button></header>;
}
const fresh = newProject;
/** Edges between the panels: drag to resize, double-click to fold a side away. */
function Grips() {
  const p = useStore(s => s.panels), side = (k: 'w' | 'r', on: 'left' | 'right', sg: number) => ({ onPointerDown: (e: React.PointerEvent) => { const v = get().panels[k]; if (!get().panels[on]) return; drag(e, dx => set(z => ({ panels: { ...z.panels, [k]: Math.min(440, Math.max(230, v + dx * sg)) } }))); }, onDoubleClick: () => set(z => ({ panels: { ...z.panels, [on]: !z.panels[on] } })) });
  return <><div className="grip v gl2" role="separator" aria-orientation="vertical" aria-label="Library edge. Double-click to fold." {...side('w', 'left', 1)}><button aria-label={p.left ? 'Fold the library' : 'Open the library'} onClick={() => set({ panels: { ...p, left: !p.left } })}>{p.left ? '‹' : '›'}</button></div><div className="grip v gr2" role="separator" aria-orientation="vertical" aria-label="Properties edge. Double-click to fold." {...side('r', 'right', -1)}><button aria-label={p.right ? 'Fold the properties' : 'Open the properties'} onClick={() => set({ panels: { ...p, right: !p.right } })}>{p.right ? '›' : '‹'}</button></div></>;
}
function Help() {
  const r = useRef<HTMLDialogElement>(null), [now, setNow] = useState(''), [note, setNote] = useState(''), [, again] = useState(0); useEffect(() => { r.current!.showModal(); }, []);
  const more = [['Drag an end with Alt', 'Play a piece slower or faster'], ['Scroll', 'Map: zoom. Timeline with Ctrl: zoom'], ['Right drag', 'Rotate and tilt the map']];
  const take = (e: React.KeyboardEvent) => { if (!now) return; e.preventDefault(); e.stopPropagation(); if (['Control', 'Shift', 'Alt', 'Meta'].includes(e.key)) return; if (e.key === 'Escape' && now !== 'drop') { setNow(''); return; } const c = comboOf(e.nativeEvent), other = rebind(now, c); setNote(other ? `${other.name} now has the key this one had.` : ''); setNow(''); again(n => n + 1); };
  return <dialog ref={r} className="dlg help" onKeyDown={take} onCancel={e => { if (now) { e.preventDefault(); setNow(''); } }} onClose={() => set({ dialog: null })}><header><h2>How it works</h2><button className="ico" aria-label="Close" onClick={() => r.current!.close()}>×</button></header><ol><li>Move the map. Auto writes the keyframe.</li><li>Move the playhead and move the map again.</li><li>Or click a movement in the library, then press play.</li></ol>
    <p className="note">Click a key to change it. {note}{changed() && <button className="link" onClick={() => { resetKeys(); setNote(''); again(n => n + 1); }}>Back to the usual keys</button>}</p>
    {(['File', 'Edit', 'Play', 'Animate', 'Tools'] as const).map(g => <section key={g}><h3>{g}</h3><dl>{COMMANDS.filter(c => c.group === g).map(c => <div key={c.id}><dt><button className={now === c.id ? 'on' : ''} aria-label={`Change the key for ${c.name}`} onClick={() => setNow(c.id)}>{now === c.id ? 'Press a key' : label(keyFor(c))}</button></dt><dd>{c.name}</dd></div>)}</dl></section>)}<section><h3>Mouse</h3><dl>{more.map(([a, b]) => <div key={a}><dt>{a}</dt><dd>{b}</dd></div>)}</dl></section></dialog>;
}
export function App() {
  usePlayback(); useShortcuts(); const pn = useStore(s => s.panels), quick = useStore(s => s.quick), screen = useStore(s => s.screen), dialog = useStore(s => s.dialog), msg = useStore(s => s.toast), drawer = useStore(s => s.drawer);
  const tab = useStore(s => s.tab), sel = useStore(s => s.sel), sceneId = useStore(s => s.sceneId);
  return <><div className={'studio' + (drawer ? ' drawer-' + drawer : '') + (pn.left ? '' : ' noleft') + (pn.right ? '' : ' noright')} style={{ '--lw': pn.left ? pn.w + 'px' : '0px', '--rw': pn.right ? pn.r + 'px' : '0px', '--th': quick ? '122px' : pn.big ? 'min(62vh,900px)' : pn.h + 'px' } as any} inert={screen === 'start'}><TopBar /><Guard name="Library" watch={tab}><Sidebar /></Guard><Viewport /><Guard name="Properties" watch={sel}><Inspector /></Guard><Guard name="Timeline" watch={sceneId}><Timeline /></Guard><Grips />{drawer && <button className="scrim" aria-label="Close panel" onClick={() => set({ drawer: null })} />}</div>
    {screen === 'start' && <Start />}{dialog === 'export' && <Suspense fallback={null}><ExportDialog /></Suspense>}{dialog === 'help' && <Help />}{dialog === 'open' && <Open />}{dialog === 'saveas' && <SaveAs />}{dialog === 'conflict' && <Conflict />}<div className={'toast' + (msg ? ' on' : '')} role="status">{msg}</div></>;
}
// a small door for automated checks
Object.assign(window, { amadal: { get, set, live, search, place, fitZoom, flyView, curCam, curScene, settleView, goScene, asked, findRoute, store, zipSink, TEMPLATES, PRESETS, withPreset, D } });
// the export code only loads when it is needed
(window as any).amadal.fx = () => import('../engine/fx');
(window as any).amadal.catalog = () => import('../engine/catalog');
(window as any).amadal.direct = () => import('../engine/direct');
(window as any).amadal.camera = () => import('../engine/camera');
(window as any).amadal.boxes = () => import('../engine/story').then(m => m.boxes);
(window as any).amadal.samples = () => import('../engine/samples').then(m => m.SAMPLES);
(window as any).amadal.compose = () => import('../engine/compose'); (window as any).amadal.families = () => import('../engine/families'); (window as any).amadal.thumbs = () => import('./Thumb'); (window as any).amadal.kinds = () => import('../engine/motion').then(m => m.KINDS); (window as any).amadal.trans = () => import('../engine/mix').then(m => m.TRANS);
/** Finds every road of a scene that is not in the editor and says what could not be found. */
(window as any).amadal.roads = async (sc: Scene, a: number) => { const miss: string[] = []; sc.layers = structuredClone(sc.layers); for (const l of sc.layers) if (l.type === 'route' && l.legs) { for (const [i, g] of l.legs.entries()) { if (g.src !== 'roads') continue; const points = legPoints(l, i); try { const r = await findRoute({ by: g.by, points }, new AbortController().signal, () => {}); Object.assign(g, { path: r.path, meters: r.meters, seconds: r.seconds, ferry: r.ferry, provider: r.provider, sig: signature(g.by, points) }); } catch (e: any) { miss.push(`${l.pts[i].name} to ${l.pts[i + 1].name}, ${e.message}`); } } if (sc.cam.auto === l.id) journeyCamera(sc, l, a); } return miss.join('; '); };
(window as any).amadal.stage = () => import('../engine/stage').then(m => m.Stage);
for (const n of ['exportFilm', 'exportStill', 'outSize', 'checkFilm', 'bestFormat'] as const) (window as any).amadal[n] = (...a: any[]) => import('../engine/exporter').then(m => (m[n] as any)(...a));
