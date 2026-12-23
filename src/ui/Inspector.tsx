import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, BookmarkPlus, Copy, Eye, EyeOff, MoveDown, MoveUp, Spline, Trash2 } from 'lucide-react';
import { EASES, altitude, easeId, hasKeys, zoomForAltitude } from '../engine/camera';
import { FONT } from '../engine/overlay';
import { LANGS, place } from '../engine/places';
import { savePreset } from '../engine/storage';
import type { AnimIn, Channel, FontId, Layer, TextStyle } from '../engine/types';
import { uid } from '../engine/types';
import { Color, Curve, Group, Lozenge, Num, Pick, Seg, Slider, Text, Toggle } from './bits';
import { panned } from './Viewport';
import { curCam, curLayer, curScene, delKeys, delLayer, dupLayer, edit, editLayer, editScene, get, moveLayer, seek, set, setKeyEase, setView, settleView, targetOf, toast, toggleKey, useStore } from './store';

export function Inspector() {
  const sel = useStore(s => s.sel), l = useStore(s => curLayer(s)), keys = useStore(s => s.keys);
  return <aside className="panel inspect" aria-label="Properties">
    <div className="scroll">{sel.kind === 'scene' ? <SceneInfo /> : l ? <LayerInfo l={l} /> : <>{!!keys.length && <KeyInfo />}<CameraInfo /></>}</div>
  </aside>;
}
let settle = 0;
const view = (c: any) => { setView(c); clearTimeout(settle); settle = window.setTimeout(settleView, 220); };
function KeyBtn({ ch }: { ch: Channel }) {
  const on = useStore(s => curScene(s).cam[ch].keys.some(k => Math.abs(k.t - s.t) < 1 / 60)), any = useStore(s => curScene(s).cam[ch].keys.length > 0);
  return <button className="kb" title={on ? 'Remove this keyframe' : 'Add a keyframe for this only'} aria-label={`Keyframe ${ch}`} aria-pressed={on} onClick={() => toggleKey(ch)}><Lozenge on={on} dim={!any} s={11} /></button>;
}
function CameraInfo() {
  const c = useStore(s => curCam(s)), mode = useStore(s => s.mode), cam = useStore(s => curScene(s).cam), adv = mode === 'advanced';
  const nudge = (x: number, y: number) => view(panned(curCam(), -x * 90, -y * 90)), lead = (ch: Channel) => adv ? <KeyBtn ch={ch} /> : undefined;
  return <>
    <div className="head"><h2>Camera</h2><Seg label="Camera controls" v={mode} opts={[['basic', 'Basic'], ['advanced', 'Advanced']]} on={v => set({ mode: v })} /></div>
    <section className="group"><div>
      {!adv && <div className="row nudge"><span>Move</span><div><button aria-label="Move left" onClick={() => nudge(-1, 0)}><ArrowLeft size={14} /></button><button aria-label="Move up" onClick={() => nudge(0, -1)}><ArrowUp size={14} /></button><button aria-label="Move down" onClick={() => nudge(0, 1)}><ArrowDown size={14} /></button><button aria-label="Move right" onClick={() => nudge(1, 0)}><ArrowRight size={14} /></button></div></div>}
      {adv && <div className="row two"><KeyBtn ch="pos" /><label>Lat<Num label="Latitude" v={c.lat} step={.01} fmt={v => v.toFixed(3)} unit="°" on={v => view({ lat: v })} /></label><label>Lng<Num label="Longitude" v={c.lng} step={.01} fmt={v => v.toFixed(3)} unit="°" on={v => view({ lng: v })} /></label></div>}
      <Slider lead={lead('zoom')} label="Zoom" v={c.zoom} min={.5} max={15} step={.01} on={v => view({ zoom: v })} />
      <Slider lead={lead('bearing')} label="Rotate" v={c.bearing} min={-180} max={180} step={.5} unit="°" on={v => view({ bearing: v })} />
      <Slider lead={lead('pitch')} label="Tilt" v={c.pitch} min={0} max={85} step={.5} unit="°" on={v => view({ pitch: v })} />
      {adv && <><Slider lead={lead('roll')} label="Roll" v={c.roll} min={-45} max={45} step={.5} unit="°" on={v => view({ roll: v })} />
        <Slider lead={<i className="kb" />} label="Altitude" v={Math.max(.2, altitude(c) / 1000)} min={.5} max={30000} log step={.1} fmt={v => v > 100 ? Math.round(v).toString() : v.toFixed(1)} unit="km" on={v => view({ zoom: zoomForAltitude(v * 1000, curCam()) })} />
        <Slider lead={<i className="kb" />} label="Lens" v={18 / Math.tan(cam.fov * Math.PI / 360) / 1.5} min={12} max={120} step={1} unit="mm" on={v => editScene(s => { s.cam.fov = 2 * Math.atan(12 / v) * 180 / Math.PI; }, 'fov')} /></>}
    </div></section>
    {adv && <section className="group"><div><Pick label="Aim at" v="" opts={[['', 'Choose an element'], ...curScene().layers.filter(l => 'lng' in l || l.type === 'highlight').map(l => [l.id, l.name] as [string, string])]} on={id => { const l = curScene().layers.find(x => x.id === id); if (!l) return; if (l.type === 'highlight') { const p = place(l.place); if (p) { const t = targetOf(p); view({ lng: t.lng, lat: t.lat }); set({ target: t }); } } else if ('lng' in l) { view({ lng: l.lng, lat: l.lat }); set({ target: { name: l.name, lng: l.lng, lat: l.lat } }); } }} />
      <Toggle label="Hold the target while zooming" note="Slows sideways travel as you get closer" v={cam.linkPan} on={v => editScene(s => { s.cam.linkPan = v; })} />
      {hasKeys(cam) && <button className="quiet" onClick={async () => { const s = curScene(); await savePreset({ id: uid(), name: s.name, kind: 'camera', data: { cam: s.cam, dur: s.dur } }); editScene(x => { x.name = x.name; }); set({ tab: 'moves' }); toast('Camera saved. Find it under Moves in any project.'); }}><BookmarkPlus size={14} /> Save this camera as a preset</button>}</div></section>}
  </>;
}
function KeyInfo() {
  const keys = useStore(s => s.keys), sc = useStore(s => curScene(s)), graph = useStore(s => s.graph); const first = keys.map(k => (sc.cam[k.ch].keys as any[]).find(q => q.id === k.id)).find(Boolean); if (!first) return null;
  const id = easeId(first.e), times = [...new Set(keys.map(k => (sc.cam[k.ch].keys as any[]).find(q => q.id === k.id)?.t))].filter(x => x !== undefined);
  return <section className="keyinfo"><div className="head"><h2>{keys.length > 1 && times.length > 1 ? `${times.length} keyframes` : 'Keyframe'}</h2>{times.length === 1 && <Num label="Keyframe time" v={first.t} step={.1} min={0} max={sc.dur} fmt={v => v.toFixed(2)} unit="s" on={v => { editScene(s => { for (const { ch, id } of keys) { const tr = s.cam[ch].keys as any[], k = tr.find(q => q.id === id); if (k) k.t = v; tr.sort((a, b) => a.t - b.t); } }, 'ktime'); seek(v); }} />}<button className="ico" aria-label="Delete keyframe" onClick={delKeys}><Trash2 size={14} /></button></div>
    <small>How the camera leaves this keyframe</small>
    <div className="eases">{EASES.map(e => <button key={e.id} className={id === e.id ? 'on' : ''} aria-pressed={id === e.id} onClick={() => setKeyEase(e.e)}><Curve e={e.e} /><span>{e.name}</span></button>)}<button className={graph ? 'on' : id === 'custom' ? 'on' : ''} onClick={() => set({ graph: !graph, graphCh: keys.find(k => k.ch !== 'pos')?.ch ?? keys[0].ch })}><Spline size={20} strokeWidth={1.5} /><span>{id === 'custom' ? 'Custom' : 'Graph'}</span></button></div></section>;
}
function SceneInfo() {
  const s = useStore(x => curScene(x)), i = useStore(x => x.project.scenes.findIndex(y => y.id === x.sceneId)), k = s.look, lk = (f: (l: typeof k) => void, tag = '') => editScene(x => f(x.look), tag && 'look' + tag), bound = useStore(x => x.project.boundary), hd = useStore(x => x.project.hd);
  return <>
    <div className="head"><h2>Scene</h2><Num label="Scene length" v={s.dur} step={.5} min={.5} max={600} fmt={v => v.toFixed(1)} unit="s" on={v => setDur(v)} /></div>
    <section className="group"><div><Text label="Name" v={s.name} on={v => editScene(x => { x.name = v; }, 'name')} />
      {i > 0 && <><Pick label="Arrives by" v={s.trans.kind} opts={[['move', 'Camera move'], ['dissolve', 'Dissolve'], ['dip', 'Dip to dark'], ['cut', 'Cut']]} on={v => editScene(x => { x.trans.kind = v as any; if (x.trans.dur < .2) x.trans.dur = 1.5; })} />{s.trans.kind !== 'cut' && <Slider label="Over" v={s.trans.dur} min={.2} max={Math.min(8, s.dur)} step={.1} unit="s" on={v => editScene(x => { x.trans.dur = v; }, 'td')} />}</>}</div></section>
    <Group title="Atmosphere"><Slider label="Air glow" v={k.atmosphere} min={0} max={1.5} on={v => lk(l => { l.atmosphere = v; }, 'a')} /><Slider label="Clouds" v={k.clouds} min={0} max={1} on={v => lk(l => { l.clouds = v; }, 'c')} /><Slider label="Vignette" v={k.vignette} min={0} max={1} on={v => lk(l => { l.vignette = v; }, 'v')} /><Toggle label="Stars" v={k.stars} on={v => lk(l => { l.stars = v; })} /><Toggle label="Sunlight on the globe" v={k.sun} on={v => lk(l => { l.sun = v; })} /></Group>
    <Group title="Land"><Slider label="Relief" v={k.relief} min={0} max={4} step={.1} unit="×" on={v => lk(l => { l.relief = v; }, 'r')} /><Slider label="Borders" v={k.borders} min={0} max={1} on={v => lk(l => { l.borders = v; }, 'b')} /><Toggle label="3D buildings" note="Close to cities, needs internet" v={k.buildings} on={v => lk(l => { l.buildings = v; })} /></Group>
    <Group title="Whole film" open={false}><Toggle label="Sharper online imagery" note="Sentinel-2, when you are connected" v={hd} on={v => edit(p => { p.hd = v; })} /><Pick label="Western Sahara" v={bound} opts={[['defacto', 'As controlled today'], ['mar', 'Within Morocco'], ['un', 'Separate territory']]} on={v => edit(p => { p.boundary = v as any; })} /></Group>
  </>;
}
export function setDur(v: number) { editScene(x => { const old = x.dur; x.dur = Math.round(v * 100) / 100; for (const l of x.layers) if (l.start + l.dur > old - .02 && l.start < x.dur - .3) l.dur = x.dur - l.start; if (x.trans.dur > x.dur) x.trans.dur = x.dur; }, 'dur'); if (get().t > v) seek(v); }

const KIND = { highlight: 'Highlight', marker: 'Point', label: 'Label', route: 'Route', image: 'Image' } as const;
function LayerInfo({ l }: { l: Layer }) {
  const e = (f: (x: any) => void, tag = '') => editLayer(l.id, f, tag);
  const p = l.place ? place(l.place) : undefined;
  const nameLang = (i: number) => { if (p?.names[i]) e(x => { if (x.text !== undefined) x.text = p.names[i]; if (i === 3) x.style.font = 'kufi'; }); };
  return <>
    <div className="head"><h2>{KIND[l.type]}</h2><span className="acts"><button className="ico" aria-label={l.hidden ? 'Show' : 'Hide'} onClick={() => e(x => { x.hidden = !x.hidden; })}>{l.hidden ? <EyeOff size={14} /> : <Eye size={14} />}</button><button className="ico" aria-label="Bring forward" onClick={() => moveLayer(l.id, -1)}><MoveUp size={14} /></button><button className="ico" aria-label="Send back" onClick={() => moveLayer(l.id, 1)}><MoveDown size={14} /></button><button className="ico" aria-label="Duplicate" onClick={() => dupLayer(l.id)}><Copy size={14} /></button><button className="ico" aria-label="Delete" onClick={() => delLayer(l.id)}><Trash2 size={14} /></button></span></div>
    <section className="group"><div>
      {l.type === 'highlight' && <><p className="name">{l.name}</p><Color label="Colour" v={l.color} on={v => e(x => { x.color = v; }, 'c')} /><Slider label="Fill" v={l.fill} min={0} max={1} on={v => e(x => { x.fill = v; }, 'f')} /><Slider label="Border" v={l.line} min={0} max={14} step={.5} on={v => e(x => { x.line = v; }, 'l')} /><Slider label="Glow" v={l.glow} min={0} max={1} on={v => e(x => { x.glow = v; }, 'g')} /><Slider label="Dim the rest" v={l.dim} min={0} max={.9} on={v => e(x => { x.dim = v; }, 'd')} /></>}
      {(l.type === 'marker' || l.type === 'label') && <Text label="Text" area={l.type === 'label'} v={l.text} on={v => e(x => { x.text = v; if (!x.place) x.name = v.split('\n')[0] || x.name; }, 't')} />}
      {(l.type === 'marker' || l.type === 'label') && p && p.names.filter(Boolean).length > 1 && <div className="langs">{p.names.map((n, i) => n && <button key={i} title={LANGS[i]} className={l.text === n ? 'on' : ''} onClick={() => nameLang(i)}>{n}</button>)}</div>}
      {l.type === 'label' && <Text label="Second line" v={l.sub} on={v => e(x => { x.sub = v; }, 's')} />}
      {l.type === 'marker' && <><Seg label="Marker shape" v={l.shape} opts={[['pulse', 'Pulse'], ['pin', 'Pin'], ['dot', 'Dot'], ['target', 'Target']]} on={v => e(x => { x.shape = v; })} /><Slider label="Size" v={l.size} min={20} max={200} step={1} on={v => e(x => { x.size = v; }, 'z')} /></>}
      {l.type === 'image' && <><Text label="Caption" v={l.caption} on={v => e(x => { x.caption = v; }, 'cap')} /><Slider label="Width" v={l.size} min={100} max={1000} step={10} on={v => e(x => { x.size = v; }, 'z')} /></>}
      {l.type === 'route' && <><Seg label="Route type" v={l.mode} opts={[['arc', 'Flight'], ['ground', 'On the ground']]} on={v => e(x => { x.mode = v; })} />{l.mode === 'arc' && <Slider label="Arc height" v={l.height} min={0} max={1.2} on={v => e(x => { x.height = v; }, 'h')} />}<Slider label="Width" v={l.width} min={1} max={20} step={.5} on={v => e(x => { x.width = v; }, 'w')} /><Pick label="Line" v={l.dash} opts={[['solid', 'Solid'], ['dashed', 'Dashed'], ['dotted', 'Dotted']]} on={v => e(x => { x.dash = v; })} /><Pick label="Traveller" v={l.head} opts={[['none', 'None'], ['dot', 'Light'], ['plane', 'Plane'], ['car', 'Car'], ['boat', 'Boat']]} on={v => e(x => { x.head = v; })} /><Toggle label="Show stops" v={l.stops} on={v => e(x => { x.stops = v; })} /><Toggle label="Show the path ahead" v={l.ghost} on={v => e(x => { x.ghost = v; })} /></>}
      {l.type !== 'highlight' && <Color label="Colour" v={l.color} on={v => e(x => { x.color = v; }, 'c')} />}
    </div></section>
    {(l.type === 'label' || l.type === 'marker' || (l.type === 'route' && l.stops)) && <Type st={l.style} on={(f, t) => e(x => f(x.style), 'ty' + t)} />}
    <Group title="Animation">
      <Pick label="Appears" v={l.inAnim} opts={INS[l.type]} on={v => e(x => { x.inAnim = v as AnimIn; })} />{l.inAnim !== 'none' && <Slider label="Over" v={l.inDur} min={.1} max={Math.max(.5, l.dur)} step={.1} unit="s" on={v => e(x => { x.inDur = v; }, 'id')} />}
      <Pick label="Leaves" v={l.outAnim} opts={[['none', 'Cut'], ['fade', 'Fade out'], ['scale', 'Shrink away']]} on={v => e(x => { x.outAnim = v; })} />{l.outAnim !== 'none' && <Slider label="Over" v={l.outDur} min={.1} max={Math.max(.5, l.dur / 2)} step={.1} unit="s" on={v => e(x => { x.outDur = v; }, 'od')} />}
      <div className="row two"><label>From<Num label="Start" v={l.start} step={.1} min={0} max={curScene().dur - .2} fmt={v => v.toFixed(2)} unit="s" on={v => e(x => { x.start = v; }, 'st')} /></label><label>For<Num label="Duration" v={l.dur} step={.1} min={.2} max={600} fmt={v => v.toFixed(2)} unit="s" on={v => e(x => { x.dur = v; }, 'du')} /></label></div>
    </Group>
  </>;
}
const INS: Record<Layer['type'], [string, string][]> = { highlight: [['draw', 'Draw the border'], ['fade', 'Fade in'], ['none', 'Cut']], marker: [['scale', 'Pop in'], ['fade', 'Fade in'], ['none', 'Cut']], label: [['rise', 'Rise'], ['draw', 'Wipe in'], ['fade', 'Fade in'], ['scale', 'Scale in'], ['none', 'Cut']], route: [['draw', 'Draw on'], ['fade', 'Fade in'], ['none', 'Cut']], image: [['scale', 'Scale in'], ['rise', 'Rise'], ['fade', 'Fade in'], ['none', 'Cut']] };
function Type({ st, on }: { st: TextStyle; on: (f: (s: TextStyle) => void, tag: string) => void }) {
  return <Group title="Type"><Pick label="Font" v={st.font} opts={Object.entries(FONT).map(([k, f]) => [k, f.name])} on={v => on(s => { s.font = v as FontId; }, '')} /><Slider label="Size" v={st.size} min={12} max={220} step={1} on={v => on(s => { s.size = v; }, 'z')} /><Slider label="Weight" v={st.weight} min={300} max={900} step={50} on={v => on(s => { s.weight = Math.round(v / 50) * 50; }, 'w')} /><Slider label="Spacing" v={st.tracking} min={-.04} max={.5} step={.01} on={v => on(s => { s.tracking = v; }, 't')} /><Toggle label="Capitals" v={st.caps} on={v => on(s => { s.caps = v; }, '')} /><Seg label="Text background" v={st.look} opts={[['plain', 'Plain'], ['tag', 'Glass tag']]} on={v => on(s => { s.look = v; }, '')} /></Group>;
}
