import { useRef } from 'react';
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, BookmarkPlus, Copy, Eye, EyeOff, ImageUp, Lock, LockOpen, MoveDown, MoveUp, Spline, Trash2, Waypoints } from 'lucide-react';
import { EASES, altitude, easeId, hasKeys, zoomForAltitude } from '../engine/camera';
import { freeOf, hexNum, numHex, setHandle } from '../engine/anim';
import { FONT } from '../engine/overlay';
import { LANGS, place } from '../engine/places';
import { prop, valueAt } from '../engine/props';
import { savePreset } from '../engine/storage';
import type { AnimIn, Channel, Ease, FontId, Key, Layer, TextStyle } from '../engine/types';
import { uid } from '../engine/types';
import { Color, Curve, Group, Lozenge, Num, Pick, Seg, Slider, Text, Toggle } from './bits';
import { graphTrack } from './Graph';
import { panned } from './Viewport';
import { curCam, curLayer, curScene, delKeys, delLayer, dupLayer, edit, editLayer, editScene, get, keyOf, moveLayer, seek, set, setKeyEase, setProp, setView, settleView, shiftLayer, splitPos, targetOf, toJourney, toast, toggleKey, toggleProp, trackOf, useStore } from './store';

export function Inspector() {
  const sel = useStore(s => s.sel), l = useStore(s => curLayer(s)), keys = useStore(s => s.keys);
  return <aside className="panel inspect" aria-label="Properties">
    <div className="scroll">{sel.kind === 'scene' ? <SceneInfo /> : <>{!!keys.length && <KeyInfo />}{l ? <LayerInfo l={l} key={l.id} /> : <CameraInfo />}</>}</div>
  </aside>;
}
let settle = 0;
const view = (c: any) => { setView(c); clearTimeout(settle); settle = window.setTimeout(settleView, 220); };
function KeyBtn({ ch }: { ch: Channel }) {
  const on = useStore(s => (curScene(s).cam[ch]?.keys as Key<any>[] | undefined)?.some(k => Math.abs(k.t - s.t) < 1 / 125) ?? false), any = useStore(s => (curScene(s).cam[ch]?.keys.length ?? 0) > 0);
  return <button className="kb" title={on ? 'Remove this keyframe' : 'Add a keyframe for this only'} aria-label={`Keyframe ${ch}`} aria-pressed={on} onClick={() => toggleKey(ch)}><Lozenge on={on} dim={!any} s={11} /></button>;
}
/** One property of an element: its keyframe button, its slider and its number. */
export function PropRow({ l, id }: { l: Layer; id: string }) {
  const p = prop(l.type, id)!, t = useStore(s => s.t), quick = useStore(s => s.quick), v = valueAt(l, p, t), tr = l.anim?.[id], on = !!tr?.keys.some(k => Math.abs(k.t - t) < 1 / 125);
  const lead = quick ? undefined : <button className="kb" title={on ? 'Remove this keyframe' : 'Add a keyframe'} aria-label={`Keyframe ${p.name}`} aria-pressed={on} onClick={() => toggleProp(l.id, p)}><Lozenge on={on} dim={!tr?.keys.length} s={11} /></button>;
  if (p.color) return <Color lead={lead} label={p.name} v={numHex(v)} on={c => setProp(l.id, p, hexNum(c))} />;
  return <Slider lead={lead} label={p.name} v={v} min={p.min} max={p.max} step={p.step} mul={p.pct ? 100 : 1} unit={p.pct ? '%' : p.unit} fmt={p.pct ? x => (Math.round(x * 10) / 10).toString() : p.step < .01 ? x => x.toFixed(3) : undefined} on={x => setProp(l.id, p, p.hard ? Math.min(p.max, Math.max(p.min, x)) : x)} />;
}
const mm = (deg: number) => 12 / Math.tan(deg * Math.PI / 360), deg = (mm: number) => 2 * Math.atan(12 / mm) * 180 / Math.PI;
function CameraInfo() {
  const c = useStore(s => curCam(s)), adv = useStore(s => !s.quick), sc = useStore(s => curScene(s)), cam = sc.cam, k = cam.lock, split = !!cam.lng;
  const nudge = (x: number, y: number) => view(panned(curCam(), -x * 90, -y * 90)), lead = (ch: Channel) => adv ? <KeyBtn ch={ch} /> : undefined, made = cam.auto && sc.layers.find(l => l.id === cam.auto), lk = (f: (q: NonNullable<typeof k>) => void, tag: string) => editScene(s => f(s.cam.lock!), 'lock' + tag);
  return <>
    <div className="head"><h2>Camera</h2></div>
    {made && <p className="note">This camera follows {made.name}. It changes with the journey until you move a keyframe yourself.</p>}
    <section className="group"><div>
      {!adv && <div className="row nudge"><span>Move</span><div><button aria-label="Move left" onClick={() => nudge(-1, 0)}><ArrowLeft size={14} /></button><button aria-label="Move up" onClick={() => nudge(0, -1)}><ArrowUp size={14} /></button><button aria-label="Move down" onClick={() => nudge(0, 1)}><ArrowDown size={14} /></button><button aria-label="Move right" onClick={() => nudge(1, 0)}><ArrowRight size={14} /></button></div></div>}
      {adv && <div className="row two"><KeyBtn ch={split ? 'lat' : 'pos'} /><label>Lat<Num label="Latitude" v={c.lat} step={.01} fmt={v => v.toFixed(3)} unit="°" on={v => view({ lat: v })} /></label>{split && <KeyBtn ch="lng" />}<label>Lng<Num label="Longitude" v={c.lng} step={.01} fmt={v => v.toFixed(3)} unit="°" on={v => view({ lng: v })} /></label></div>}
      <Slider lead={lead('zoom')} label="Zoom" v={c.zoom} min={.5} max={17} step={.01} on={v => view({ zoom: v })} />
      <Slider lead={lead('bearing')} label="Rotate" v={c.bearing} min={-180} max={180} step={.5} unit="°" on={v => view({ bearing: v })} />
      <Slider lead={lead('pitch')} label="Tilt" v={c.pitch} min={0} max={85} step={.5} unit="°" on={v => view({ pitch: v })} />
      {adv && <><Slider lead={lead('roll')} label="Roll" v={c.roll} min={-45} max={45} step={.5} unit="°" on={v => view({ roll: v })} />
        <Slider lead={<i className="kb" />} label="Altitude" v={Math.max(.2, altitude(c) / 1000)} min={.5} max={30000} log step={.1} fmt={v => v > 100 ? Math.round(v).toString() : v.toFixed(1)} unit="km" on={v => view({ zoom: zoomForAltitude(v * 1000, curCam()) })} />
        <Slider lead={lead('fov')} label="Lens" v={mm(c.fov)} min={12} max={120} step={1} unit="mm" on={v => { if (cam.fov.keys.length) view({ fov: deg(v) }); else editScene(s => { s.cam.fov.base = deg(v); }, 'fov'); }} /></>}
    </div></section>
    <section className="group"><div><Pick label="Aim at" v="" opts={[['', 'Choose an element'], ...sc.layers.filter(l => 'lng' in l || l.type === 'highlight' && !l.geo).map(l => [l.id, l.name] as [string, string])]} on={id => { const l = curScene().layers.find(x => x.id === id); if (!l) return; if (l.type === 'highlight') { const p = place(l.place); if (p) { const t = targetOf(p); view({ lng: t.lng, lat: t.lat }); set({ target: t }); } } else if ('lng' in l) { view({ lng: l.lng, lat: l.lat }); set({ target: { name: l.name, lng: l.lng, lat: l.lat } }); } }} />
      <Pick label="Stay on" v={k?.id ?? ''} opts={[['', 'Nothing, use keyframes'], ...sc.layers.filter(l => l.type !== 'highlight').map(l => [l.id, l.name] as [string, string])]} on={id => { editScene(s => { delete s.cam.auto; if (id) s.cam.lock = { ...(s.cam.lock ?? { delay: 0, smooth: .4, turn: 0 }), id }; else delete s.cam.lock; }); set({ view: null }); }} />
      {k && <><Slider label="Lag" v={k.delay} min={0} max={3} step={.05} unit="s" on={v => lk(q => { q.delay = v; }, 'd')} /><Slider label="Smoothing" v={k.smooth} min={0} max={3} step={.05} unit="s" on={v => lk(q => { q.smooth = v; }, 's')} />{sc.layers.find(l => l.id === k.id)?.type === 'route' && <Slider label="Turn along" v={k.turn} min={0} max={1} mul={100} fmt={v => Math.round(v).toString()} unit="%" on={v => lk(q => { q.turn = v; }, 't')} />}<p className="note">Position comes from the element. Zoom, tilt and rotation stay on their keyframes.</p></>}
      {adv && <><Toggle label="Hold the target while zooming" note="Slows sideways travel as you get closer" v={cam.linkPan} on={v => editScene(s => { s.cam.linkPan = v; })} />
        <Toggle label="Separate longitude and latitude" note="Each gets its own keyframes and curve" v={split} on={splitPos} /></>}
      {hasKeys(cam) && <button className="quiet" onClick={async () => { const s = curScene(), saved = structuredClone(s.cam); delete saved.auto; delete saved.lock; await savePreset({ id: uid(), name: s.name, kind: 'camera', data: { cam: saved, dur: s.dur } }); editScene(x => { x.name = x.name; }); set({ tab: 'moves', panels: { ...get().panels, left: true } }); toast('Camera saved. Find it under Moves in any project.'); }}><BookmarkPlus size={14} /> Save this camera as a preset</button>}</div></section>
  </>;
}
const CURVES: { name: string; e: Ease }[] = [{ name: 'Gentle', e: { k: 'bezier', p: [.45, .05, .55, .95] } }, { name: 'Snap', e: { k: 'bezier', p: [.9, 0, .1, 1] } }, { name: 'Late rush', e: { k: 'bezier', p: [.8, 0, .9, .6] } }, { name: 'Soft landing', e: { k: 'bezier', p: [.12, .7, .2, 1] } }, { name: 'Overshoot', e: { k: 'bezier', p: [.34, 1.4, .64, 1] } }, { name: 'Wind up', e: { k: 'bezier', p: [.36, -.35, .66, 1] } }];
function KeyInfo() {
  const keys = useStore(s => s.keys), sc = useStore(s => curScene(s)), graph = useStore(s => s.graph), quick = useStore(s => s.quick), found = keys.map(k => ({ k, q: keyOf(sc, k) })).filter(x => x.q), first = found[0]?.q; if (!first) return null;
  const id = easeId(first.e), times = [...new Set(found.map(x => x.q!.t))], one = keys.length === 1 ? keys[0] : null, g = one ? graphTrack(sc, one.own, one.ch) : null, i = g ? g.keys.findIndex(q => q.id === one!.id) : -1, l = one && sc.layers.find(l => l.id === one.own), p = one && l && prop(l.type, one.ch);
  const move = (v: number) => { const d = v - Math.min(...times); editScene(s => { for (const k of keys) { const tr = trackOf(s, k.own, k.ch), q = tr?.keys.find(q => q.id === k.id); if (q) q.t = Math.min(s.dur, Math.max(0, q.t + d)); tr?.keys.sort((a, b) => a.t - b.t); if (k.own === 'cam') delete s.cam.auto; } }, 'ktime'); if (times.length === 1) seek(v); };
  const handle = (side: 'o' | 'i', at: number, inf: number, sp: number) => editScene(s => { const tr = trackOf(s, one!.own, one!.ch)!, k = g!.kind === 'num' ? tr.keys : tr.keys.map((q, n) => ({ ...q, v: g!.keys[n].v })); setHandle(k, at, side, inf, sp); if (g!.kind !== 'num') k.forEach((q, n) => { tr.keys[n].e = q.e; }); }, 'hnum' + side);
  const H = ({ side, at, label }: { side: 'o' | 'i'; at: number; label: string }) => { const h = freeOf(g!.keys, at)[side], m = g!.unit === '%' ? 100 : 1; return <div className="row two hrow"><span>{label}</span><Num label={label + ' influence'} v={h[0] * 100} step={1} min={1} max={100} fmt={v => v.toFixed(0)} unit="%" on={v => handle(side, at, v / 100, h[1])} /><Num label={label + ' speed'} v={h[1] * m} step={.1} fmt={v => v.toFixed(2)} unit="/s" on={v => handle(side, at, h[0], v / m)} /></div>; };
  return <section className="keyinfo"><div className="head"><h2>{times.length > 1 || keys.length > 1 && l ? `${keys.length} keyframes` : 'Keyframe'}</h2><Num label="Keyframe time" v={Math.min(...times)} step={.1} min={0} max={sc.dur} fmt={v => v.toFixed(2)} unit="s" on={move} /><button className="ico" aria-label="Delete keyframe" onClick={delKeys}><Trash2 size={14} /></button></div>
    {one && p && !p.color && <div className="row"><span>{p.name}</span><i className="sp" /><Num label="Keyframe value" v={(first.v as number) * (p.pct ? 100 : 1)} step={p.step * (p.pct ? 100 : 1)} unit={p.pct ? '%' : p.unit} on={v => editScene(s => { keyOf(s, one)!.v = v / (p.pct ? 100 : 1); }, 'kval')} /></div>}
    <small>How it moves on to the next keyframe</small>
    <div className="eases">{EASES.map(e => <button key={e.id} className={id === e.id ? 'on' : ''} aria-pressed={id === e.id} onClick={() => setKeyEase(e.e)}><Curve e={e.e} /><span>{e.name}</span></button>)}{!quick && CURVES.map(e => <button key={e.name} onClick={() => setKeyEase(e.e)}><Curve e={e.e} /><span>{e.name}</span></button>)}{!quick && <button className={graph !== 'off' || id === 'custom' ? 'on' : ''} onClick={() => set({ graph: graph !== 'off' ? 'off' : 'value', shownCh: [keys.find(k => k.ch !== 'pos')?.ch ?? keys[0].ch] })}><Spline size={20} strokeWidth={1.5} /><span>{id === 'custom' ? 'Custom' : 'Graph'}</span></button>}</div>
    {!quick && g && i >= 0 && !g.tied && g.keys.length > 1 && <>{i > 0 && g.keys[i - 1].e.k !== 'hold' && H({ side: 'i', at: i - 1, label: 'Arrive' })}{i < g.keys.length - 1 && first.e.k !== 'hold' && H({ side: 'o', at: i, label: 'Leave' })}{i > 0 && i < g.keys.length - 1 && <Toggle label="Move handles apart" note="Each side of this keyframe gets its own speed" v={!!first.br} on={v => editScene(s => { keyOf(s, one!)!.br = v || undefined; })} />}</>}</section>;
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
  const e = (f: (x: any) => void, tag = '') => editLayer(l.id, f, tag), quick = useStore(s => s.quick), icon = useRef<HTMLInputElement>(null);
  const p = l.place ? place(l.place) : undefined, P = (...ids: string[]) => ids.map(id => <PropRow key={id} l={l} id={id} />), trip = l.type === 'route' && l.legs;
  const nameLang = (i: number) => { if (p?.names[i]) e(x => { if (x.text !== undefined) x.text = p.names[i]; if (i === 3) x.style.font = 'kufi'; }); };
  const readIcon = (f: File) => { const im = new Image(); im.onload = () => { const s = Math.min(1, 256 / Math.max(im.width, im.height)), c = document.createElement('canvas'); c.width = im.width * s; c.height = im.height * s; c.getContext('2d')!.drawImage(im, 0, 0, c.width, c.height); URL.revokeObjectURL(im.src); e(x => { x.icon = c.toDataURL('image/webp', .92); x.head = 'icon'; x.legs?.forEach((g: any) => { g.head = 'icon'; }); }); }; im.onerror = () => toast('That image could not be opened.'); im.src = URL.createObjectURL(f); };
  return <>
    <div className="head"><h2>{trip ? 'Journey' : KIND[l.type]}</h2><span className="acts"><button className="ico" aria-label={l.locked ? 'Unlock' : 'Lock'} title={l.locked ? 'Unlock' : 'Lock'} onClick={() => e(x => { x.locked = !x.locked; })}>{l.locked ? <Lock size={14} /> : <LockOpen size={14} />}</button><button className="ico" aria-label={l.hidden ? 'Show' : 'Hide'} onClick={() => e(x => { x.hidden = !x.hidden; })}>{l.hidden ? <EyeOff size={14} /> : <Eye size={14} />}</button><button className="ico" aria-label="Bring forward" onClick={() => moveLayer(l.id, -1)}><MoveUp size={14} /></button><button className="ico" aria-label="Send back" onClick={() => moveLayer(l.id, 1)}><MoveDown size={14} /></button><button className="ico" aria-label="Duplicate" onClick={() => dupLayer(l.id)}><Copy size={14} /></button><button className="ico" aria-label="Delete" onClick={() => delLayer(l.id)}><Trash2 size={14} /></button></span></div>
    {l.locked && <p className="note">This element is locked. Unlock it to make changes.</p>}<fieldset disabled={l.locked}>
    <section className="group"><div>
      {l.type === 'highlight' && <><p className="name">{l.name}</p>{P('color', 'fill', 'line', 'glow', 'dim')}{!quick && P('shadow', 'extrude', 'progress')}<Seg label="Border style" v={l.dash ?? 'solid'} opts={[['solid', 'Solid border'], ['dashed', 'Dashed']]} on={v => e(x => { x.dash = v; })} /></>}
      {(l.type === 'marker' || l.type === 'label') && <Text label="Text" area={l.type === 'label'} v={l.text} on={v => e(x => { x.text = v; if (!x.place) x.name = v.split('\n')[0] || x.name; }, 't')} />}
      {(l.type === 'marker' || l.type === 'label') && p && p.names.filter(Boolean).length > 1 && <div className="langs">{p.names.map((n, i) => n && <button key={i} title={LANGS[i]} className={l.text === n ? 'on' : ''} onClick={() => nameLang(i)}>{n}</button>)}</div>}
      {l.type === 'label' && <Text label="Second line" v={l.sub} on={v => e(x => { x.sub = v; }, 's')} />}
      {l.type === 'marker' && <><Seg label="Marker shape" v={l.shape} opts={[['pulse', 'Pulse'], ['pin', 'Pin'], ['dot', 'Dot'], ['target', 'Target']]} on={v => e(x => { x.shape = v; })} />{P('size')}</>}
      {l.type === 'image' && <><Text label="Caption" v={l.caption} on={v => e(x => { x.caption = v; }, 'cap')} />{P('size')}</>}
      {l.type === 'route' && <>{!trip && <><Seg label="Route type" v={l.mode} opts={[['arc', 'Flight'], ['ground', 'On the ground']]} on={v => e(x => { x.mode = v; })} /><button className="quiet" onClick={() => { toJourney(l.id); set({ tab: 'journey' }); }}><Waypoints size={14} /> Turn into a journey with real roads</button></>}{P('color', 'width', 'glow')}{(trip ? l.legs!.some((g: any) => g.src === 'flight') : l.mode === 'arc') && P('height')}<Pick label="Line" v={l.dash} opts={[['solid', 'Solid'], ['dashed', 'Dashed'], ['dotted', 'Dotted']]} on={v => e(x => { x.dash = v; })} />{!quick && l.dash !== 'solid' && P('dashShift')}{!quick && P('progress')}<Toggle label="Show stops" v={l.stops} on={v => e(x => { x.stops = v; })} /><Toggle label="Show the path ahead" v={l.ghost} on={v => e(x => { x.ghost = v; })} /></>}
      {l.type !== 'highlight' && l.type !== 'route' && P('color')}{P('opacity')}
    </div></section>
    {l.type === 'route' && <Group title="Traveller" open={!quick}>{!trip && <Pick label="Traveller" v={l.head} opts={HEADS.filter(h => h[0] !== 'icon' || l.icon)} on={v => e(x => { x.head = v; })} />}{P('headScale')}{!quick && P('headRot', 'headFade')}<Toggle label="Shadow" v={l.headShadow !== false} on={v => e(x => { x.headShadow = v; })} /><button className="quiet" onClick={() => icon.current!.click()}><ImageUp size={14} /> Use your own icon</button><input ref={icon} type="file" accept="image/*" hidden onChange={v => { const f = v.target.files?.[0]; if (f) readIcon(f); v.target.value = ''; }} />{l.icon && <p className="note">Your icon should point to the right. It turns with the road.</p>}</Group>}
    {!quick && (l.type === 'marker' || l.type === 'label' || l.type === 'image') && <Group title="Position">{P('lng', 'lat', 'dx', 'dy', 'scale', 'rot', 'ax', 'ay')}</Group>}
    {(l.type === 'label' || l.type === 'marker' || (l.type === 'route' && l.stops)) && <Type l={l} on={(f, t) => e(x => f(x.style), 'ty' + t)} />}
    <Group title="In and out">
      {!trip && <><Pick label="Appears" v={l.inAnim} opts={INS[l.type]} on={v => e(x => { x.inAnim = v as AnimIn; })} />{l.inAnim !== 'none' && <Slider label="Over" v={l.inDur} min={.1} max={Math.max(.5, l.dur)} step={.1} unit="s" on={v => e(x => { x.inDur = v; }, 'id')} />}</>}
      <Pick label="Leaves" v={l.outAnim} opts={[['none', 'Cut'], ['fade', 'Fade out'], ['scale', 'Shrink away']]} on={v => e(x => { x.outAnim = v; })} />{l.outAnim !== 'none' && <Slider label="Over" v={l.outDur} min={.1} max={Math.max(.5, l.dur / 2)} step={.1} unit="s" on={v => e(x => { x.outDur = v; }, 'od')} />}
      <div className="row two"><label>From<Num label="Start" v={l.start} step={.1} min={0} max={curScene().dur - .2} fmt={v => v.toFixed(2)} unit="s" on={v => e(x => shiftLayer(x, v), 'st')} /></label><label>For<Num label="Duration" v={l.dur} step={.1} min={.2} max={600} fmt={v => v.toFixed(2)} unit="s" on={v => e(x => { x.dur = v; }, 'du')} /></label></div>
    </Group></fieldset>
  </>;
}
export const HEADS: [string, string][] = [['none', 'None'], ['dot', 'Light'], ['plane', 'Plane'], ['car', 'Car'], ['bus', 'Bus'], ['moto', 'Motorcycle'], ['bike', 'Bicycle'], ['walk', 'Walker'], ['train', 'Train'], ['ship', 'Ship'], ['icon', 'Your icon']];
const INS: Record<Layer['type'], [string, string][]> = { highlight: [['draw', 'Draw the border'], ['fade', 'Fade in'], ['none', 'Cut']], marker: [['scale', 'Pop in'], ['fade', 'Fade in'], ['none', 'Cut']], label: [['rise', 'Rise'], ['draw', 'Wipe in'], ['fade', 'Fade in'], ['scale', 'Scale in'], ['none', 'Cut']], route: [['draw', 'Draw on'], ['fade', 'Fade in'], ['none', 'Cut']], image: [['scale', 'Scale in'], ['rise', 'Rise'], ['fade', 'Fade in'], ['none', 'Cut']] };
function Type({ l, on }: { l: Extract<Layer, { style: TextStyle }>; on: (f: (s: TextStyle) => void, tag: string) => void }) {
  const st = l.style;
  return <Group title="Type"><Pick label="Font" v={st.font} opts={Object.entries(FONT).map(([k, f]) => [k, f.name])} on={v => on(s => { s.font = v as FontId; }, '')} />{l.type === 'route' ? <><Slider label="Size" v={st.size} min={12} max={220} step={1} on={v => on(s => { s.size = v; }, 'z')} /><Slider label="Spacing" v={st.tracking} min={-.04} max={.5} step={.01} on={v => on(s => { s.tracking = v; }, 't')} /></> : <><PropRow l={l} id="text.size" /><PropRow l={l} id="text.tracking" /></>}<Slider label="Weight" v={st.weight} min={300} max={900} step={50} on={v => on(s => { s.weight = Math.round(v / 50) * 50; }, 'w')} /><Toggle label="Capitals" v={st.caps} on={v => on(s => { s.caps = v; }, '')} /><Seg label="Text background" v={st.look} opts={[['plain', 'Plain'], ['tag', 'Glass tag']]} on={v => on(s => { s.look = v; }, '')} /></Group>;
}
