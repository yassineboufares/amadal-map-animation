/* The journey builder: stops, how to travel between them, and the camera that goes along. */
import { useRef, useState } from 'react';
import { Bike, Bus, Car, ChevronDown, Footprints, GripVertical, MapPinPlus, Motorbike, Plane, Repeat2, RotateCcw, Ship, Spline, TrainFront, Trash2, TriangleAlert, Upload, Video } from 'lucide-react';
import { ease } from '../engine/anim';
import { fitZoom, hasKeys } from '../engine/camera';
import { journey, journeyCamera } from '../engine/journey';
import { readTrack, serverUrl, setServerUrl } from '../engine/routing';
import { thin } from '../engine/routing/roads';
import { TRANSPORT, legMeters, legTimes, travelMode } from '../engine/routes';
import type { Place } from '../engine/places';
import type { Dash, Head, Leg, LegCam, LngLat, RouteLayer, Stop, Transport } from '../engine/types';
import { Color, Group, Num, Pick, Seg, Slider } from './bits';
import { HEADS } from './Inspector';
import { PlaceSearch } from './Sidebar';
import { addJourney, addLayer, aspect, curCam, curLayer, curScene, editJourney, editLayer, editScene, flyView, get, legTime, remakeCamera, retryLeg, set, setLeg, toast, useStore } from './store';

export const BY: Record<Transport, any> = { plane: Plane, car: Car, bus: Bus, moto: Motorbike, bike: Bike, walk: Footprints, train: TrainFront, ship: Ship };
const stopOf = (p: Place): Stop => ({ lng: p.lng, lat: p.lat, name: p.name, place: p.id || undefined });
export const km = (m: number) => m < 1000 ? `${Math.round(m)} m` : m < 1e5 ? `${(m / 1000).toFixed(1)} km` : `${Math.round(m / 1000).toLocaleString('en')} km`;
const hm = (s: number) => { const m = Math.round(s / 60); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`; };
/** Reads a line from a file and turns it into a journey, or into one part of the open journey. */
export async function importTrack(f: File, into?: { id: string; leg: number }) {
  try {
    const raw = readTrack(f.name, await f.text()), path = raw.length > 3000 ? thin(raw, 8) : raw, a = path[0], b = path[path.length - 1];
    if (into) { setLeg(into.id, into.leg, g => { g.src = 'file'; g.path = path; delete g.via; delete g.err; delete g.sig; delete g.meters; delete g.seconds; }); return; }
    const end = (p: LngLat, name: string): Stop => ({ lng: p[0], lat: p[1], name }), l = journey([end(a, 'Start'), end(b, 'End')], 'car'); Object.assign(l.legs![0], { src: 'file', path, head: 'dot' }); l.name = f.name.replace(/\.\w+$/, ''); addLayer(l); set({ tab: 'journey' });
    editScene(s => { const r = s.layers.find(x => x.id === l.id) as RouteLayer; if (!hasKeys(s.cam)) { s.dur = Math.max(r.dur, 4); journeyCamera(s, r, aspect()); } }); if (hasKeys(curScene().cam) && curScene().cam.auto !== l.id) { const xs = path.map(p => p[0]), ys = path.map(p => p[1]), q = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]; flyView({ lng: (q[0] + q[2]) / 2, lat: (q[1] + q[3]) / 2, zoom: fitZoom(q, aspect()) }); }
  } catch (e: any) { toast(e?.message?.startsWith('That file') ? e.message : 'That file has no route in it. Use GPX, KML or GeoJSON.'); }
}
/** Adds a stop. The second one starts the journey, so the camera is made then if the scene has none of its own. */
export function addStop(id: string, p: Stop, at?: number) {
  const sc = curScene(), l = sc.layers.find(x => x.id === id) as RouteLayer, first = !l.legs?.length, own = !hasKeys(sc.cam);
  editJourney(id, x => { x.pts.splice(at ?? x.pts.length, 0, p); if (at !== undefined && at > 0 && at < x.pts.length - 1) x.legs!.splice(at, 0, { ...x.legs![at - 1], via: undefined, path: undefined, meters: undefined, seconds: undefined, sig: undefined, err: undefined, src: x.legs![at - 1].src === 'file' ? 'drawn' : x.legs![at - 1].src }); else if (at === 0 && x.legs!.length) x.legs!.unshift({ ...x.legs![0], via: undefined, path: undefined, meters: undefined, seconds: undefined, sig: undefined, err: undefined }); }, '', true);
  if (first && own) editScene(s => { const r = s.layers.find(x => x.id === id) as RouteLayer; s.dur = r.dur; journeyCamera(s, r, aspect()); }); set({ view: null });
}
export function dropStop(id: string, i: number) { editJourney(id, l => { l.pts.splice(i, 1); const j = Math.max(0, i - 1); if (l.legs!.length > 1) { l.legs!.splice(i === 0 ? 0 : i === l.pts.length ? i - 1 : i, 1); if (i > 0 && l.legs![j]) { delete l.legs![j].via; if (l.legs![j].src === 'file') { l.legs![j].src = 'drawn'; } } } }, '', true); }
export function moveStop(id: string, i: number, to: number) { editJourney(id, l => { const [p] = l.pts.splice(i, 1); l.pts.splice(to, 0, p); l.legs!.forEach((g, k) => { if (k >= Math.min(i, to) - 1 && k <= Math.max(i, to)) { delete g.via; if (g.src === 'file') g.src = 'drawn'; } }); }, '', true); }
export function reverseJourney(id: string) { editJourney(id, l => { l.pts.reverse(); l.legs!.reverse(); l.legs!.forEach(g => { g.via?.reverse(); if (g.src === 'file') g.path?.reverse(); }); }, '', true); }

export function JourneyTab() {
  const l = useStore(s => { const c = curLayer(s); return c?.type === 'route' && c.legs ? c : undefined; }), sc = useStore(s => curScene(s)), all = sc.layers.filter((x): x is RouteLayer => x.type === 'route' && !!x.legs), file = useRef<HTMLInputElement>(null), [by, setBy] = useState<Transport>('car');
  const begin = (p: Place) => { addJourney([stopOf(p)], by); editLayer(curLayer()!.id, (x: RouteLayer) => { x.legs = []; }); flyView({ lng: p.lng, lat: p.lat, zoom: Math.max(5, curCam().zoom) }); };
  if (l) return <Editor key={l.id} l={l} by={by} setBy={setBy} />;
  return <><p className="lead">Add stops one after another. Cars, buses and bikes follow real roads, trains follow real tracks, and planes fly an arc.</p>
    <Travel v={by} on={setBy} />
    <PlaceSearch id="stop" types={['city', 'peak', 'country', 'region']} placeholder="Start from, or 30.42, -9.60" onPick={begin} />
    <button className="quiet" onClick={() => { const id = addJourney([], by); editLayer(id, (x: RouteLayer) => { x.legs = []; x.name = 'New journey'; }); set({ picking: { layer: id, at: -1 } }); }}><MapPinPlus size={14} /> Pick stops on the map</button>
    <button className="quiet" onClick={() => file.current!.click()}><Upload size={14} /> Import a GPX, KML or GeoJSON track</button><input ref={file} type="file" accept=".gpx,.kml,.geojson,.json" hidden onChange={e => { const f = e.target.files?.[0]; if (f) importTrack(f); e.target.value = ''; }} />
    {!!all.length && <><h3>In this scene</h3><ul className="list">{all.map(x => <li key={x.id}><button onClick={() => set({ sel: { kind: 'layer', id: x.id }, keys: [] })}><i style={{ background: x.color }} /><b>{x.name}</b><small>{x.pts.length} stops</small></button></li>)}</ul></>}
    <Server /></>;
}
const Travel = ({ v, on }: { v: Transport; on: (t: Transport) => void }) => <div className="travel" role="radiogroup" aria-label="Way of travelling">{TRANSPORT.map(t => { const I = BY[t.id]; return <button key={t.id} role="radio" aria-checked={v === t.id} title={t.name} aria-label={t.name} className={v === t.id ? 'on' : ''} onClick={() => on(t.id)}><I size={17} strokeWidth={1.7} /></button>; })}</div>;
function Editor({ l, by, setBy }: { l: RouteLayer; by: Transport; setBy: (t: Transport) => void }) {
  const picking = useStore(s => s.picking), cam = useStore(s => curScene(s).cam), [open, setOpen] = useState(-1), [over, setOver] = useState(-1), from = useRef(-1), legs = l.legs!, T = legTimes(l), total = legs.reduce((a, _, i) => a + legMeters(l, i), 0), missing = legs.filter(g => g.src === 'roads' && !g.path).length;
  const add = (p: Stop) => { addStop(l.id, p); const n = (curLayer() as RouteLayer).legs!; if (n.length > 1 || by !== 'plane') change(n.length - 1, by); };
  const change = (i: number, t: Transport) => { if (i < 0) return; setLeg(l.id, i, g => { g.by = t; g.head = t; g.src = travelMode(t) === 'air' ? 'flight' : travelMode(t) === 'sea' ? 'drawn' : 'roads'; g.cam = travelMode(t) === 'air' ? 'wide' : 'follow'; if (g.src !== 'drawn') delete g.via; delete g.path; delete g.err; delete g.sig; }); };
  return <><div className="jhead"><button className="linky" onClick={() => set({ sel: { kind: 'camera' }, picking: null })}>All journeys</button><span className="sp" /><button className="ico" title="Reverse the journey" aria-label="Reverse the journey" disabled={!legs.length} onClick={() => reverseJourney(l.id)}><Repeat2 size={15} /></button></div>
    <ol className="stops">{l.pts.map((p, i) => <li key={i} className={over === i ? 'over' : ''} onDragOver={e => { if (from.current >= 0) { e.preventDefault(); setOver(i); } }} onDrop={e => { e.preventDefault(); if (from.current >= 0 && from.current !== i) moveStop(l.id, from.current, i); from.current = -1; setOver(-1); }}>
      {i > 0 && legs[i - 1] && <LegRow l={l} i={i - 1} open={open === i - 1} flip={() => setOpen(open === i - 1 ? -1 : i - 1)} change={t => change(i - 1, t)} time={T[i - 1]} />}
      <div className="stop" draggable onDragStart={e => { from.current = i; e.dataTransfer.effectAllowed = 'move'; }} onDragEnd={() => { from.current = -1; setOver(-1); }}><i /><input value={p.name} placeholder="Name this stop" aria-label={`Name of stop ${i + 1}`} dir="auto" onChange={e => { const v = e.target.value; editJourney(l.id, x => { x.pts[i].name = v; }, 'name' + i); }} onFocus={() => flyTo(p)} /><button className="ico" aria-label={`Remove ${p.name || 'stop'}`} onClick={() => { setOpen(-1); dropStop(l.id, i); }}><Trash2 size={12} /></button><GripVertical size={13} className="gripi" aria-hidden="true" /></div>
      {i > 0 && <span className="reo"><button aria-label={`Move ${p.name} earlier`} onClick={() => moveStop(l.id, i, i - 1)}>↑</button></span>}</li>)}</ol>
    <div className="nextstop"><small>{l.pts.length ? 'Next stop, travelling by' : 'First stop, then travelling by'}</small><Travel v={by} on={setBy} />
      <PlaceSearch id="stop" types={['city', 'peak', 'country', 'region']} placeholder="City, or 30.42, -9.60" onPick={p => add(stopOf(p))} />
      <button className={'quiet' + (picking && !picking.via ? ' hot' : '')} onClick={() => set({ picking: picking && !picking.via ? null : { layer: l.id, at: -1 }, playing: false })}><MapPinPlus size={14} /> {picking && !picking.via ? 'Click the map to add stops. Press to finish.' : 'Pick on the map'}</button></div>
    {!!legs.length && <><p className="note">{km(total)} in {legs.length} {legs.length === 1 ? 'part' : 'parts'}{missing ? `, ${missing} without a road yet` : ''}.</p>
      <h3>Camera</h3>{cam.auto === l.id ? <p className="note">The camera goes along with this journey.</p> : <p className="note">This scene has its own camera.</p>}
      <div className="chips">{([['follow', 'Follow close'], ['wide', 'Show each part'], ['top', 'From above']] as [LegCam, string][]).map(([k, n]) => <button key={k} onClick={() => { editLayer(l.id, (x: RouteLayer) => { x.legs!.forEach(g => { g.cam = k; }); }); remakeCamera(l.id); }}><Video size={13} /> {n}</button>)}</div></>}
    <Server /></>;
}
const flyTo = (p: Stop) => { if (!get().playing && !hasKeys(curScene().cam)) flyView({ lng: p.lng, lat: p.lat }); };
function LegRow({ l, i, open, flip, change, time }: { l: RouteLayer; i: number; open: boolean; flip: () => void; change: (t: Transport) => void; time?: { dur: number; wait: number } }) {
  const g = l.legs![i], find = useStore(s => s.finding[`${l.id}/${i}`]), picking = useStore(s => s.picking), file = useRef<HTMLInputElement>(null), I = BY[g.by], e = (f: (g: Leg) => void, tag = '') => setLeg(l.id, i, f, tag), mode = travelMode(g.by), waiting = g.src === 'roads' && !g.path && !g.err, via = g.via?.length ?? 0;
  const say = g.err ? 'No road found' : waiting ? find ? `${find.stage}…` : 'Finding the way…' : `${km(legMeters(l, i))}${g.seconds && g.src === 'roads' && mode === 'road' ? `, about ${hm(g.seconds)}` : ''}${g.ferry ? ', with a ferry' : ''}`;
  return <div className={'legrow' + (g.err ? ' bad' : '') + (open ? ' open' : '')}><button className="legb" aria-expanded={open} onClick={flip}><I size={15} strokeWidth={1.8} /><span>{say}</span>{waiting && <span className="tinybar"><i style={{ width: `${Math.round((find?.f ?? 0) * 100)}%` }} /></span>}<small>{time ? time.dur.toFixed(1) + ' s' : ''}</small><ChevronDown size={12} /></button>
    {g.err && <div className="legerr" role="alert"><TriangleAlert size={14} /><p>{g.err}</p><div className="chips"><button onClick={() => retryLeg(l.id, i)}><RotateCcw size={12} /> Try again</button><button onClick={() => { e(x => { x.src = 'drawn'; delete x.err; }); set({ picking: { layer: l.id, at: i, via: true } }); }}><Spline size={12} /> Draw it by hand</button><button onClick={() => file.current!.click()}><Upload size={12} /> Import a track</button></div></div>}
    {open && <div className="legopts"><Travel v={g.by} on={change} />
      <Pick label="Line from" v={g.src} opts={[...(mode === 'air' ? [['flight', 'Flight arc']] : []), ...(mode === 'road' ? [['roads', 'Real roads']] : []), ...(mode === 'rail' ? [['roads', 'Real railways']] : []), ['drawn', mode === 'sea' ? 'Drawn by hand (not a sea lane)' : 'Drawn by hand'], ['file', 'A GPX, KML or GeoJSON file']] as [string, string][]} on={v => { if (v === 'file') { file.current!.click(); return; } e(x => { x.src = v as Leg['src']; delete x.path; delete x.err; delete x.sig; if (v === 'flight') delete x.via; }); }} />
      <div className="row two"><label>Travel<Num label="Travel time" v={time?.dur ?? g.dur} step={.1} min={.2} max={120} fmt={v => v.toFixed(1)} unit="s" on={v => legTime(l.id, i, { dur: v })} /></label><label>Wait<Num label="Pause before leaving" v={time?.wait ?? g.wait} step={.1} min={0} max={60} fmt={v => v.toFixed(1)} unit="s" on={v => legTime(l.id, i, { wait: v })} /></label></div>
      {g.src !== 'file' && g.src !== 'flight' && <div className="row"><span>{via ? `${via} ${via === 1 ? 'point' : 'points'} on the way` : 'Pass through'}</span><i className="sp" />{via > 0 && <button className="linky" onClick={() => e(x => { delete x.via; })}>Clear</button>}<button className={'linky' + (picking?.via && picking.at === i ? ' hot' : '')} onClick={() => set({ picking: picking?.via && picking.at === i ? null : { layer: l.id, at: i, via: true }, playing: false })}>{picking?.via && picking.at === i ? 'Finish' : 'Add on the map'}</button></div>}
      <Group title="Look of this part" open={false}><Color label="Colour" v={g.color ?? l.color} on={v => e(x => { x.color = v; }, 'c')} /><Slider label="Width" v={g.width ?? l.width} min={1} max={24} step={.5} on={v => e(x => { x.width = v; }, 'w')} /><Pick label="Line" v={g.dash ?? l.dash} opts={[['solid', 'Solid'], ['dashed', 'Dashed'], ['dotted', 'Dotted']]} on={v => e(x => { x.dash = v as Dash; })} /><Pick label="Traveller" v={g.head ?? g.by} opts={HEADS.filter(h => h[0] !== 'icon' || l.icon)} on={v => e(x => { x.head = v as Head; })} />{g.src === 'flight' && <Slider label="Arc height" v={g.height ?? l.height} min={0} max={1.5} on={v => e(x => { x.height = v; }, 'h')} />}
        <Pick label="Speed" v="" opts={[['', 'Set the pace'], ['easy', 'Start and stop gently'], ['linear', 'Steady'], ['cinematic', 'Rush, then slow down']]} on={v => { if (v) editJourney(l.id, x => { x.legs![i].ease = ease(v); const k = x.anim?.progress?.keys, a = k?.find(q => Math.abs(q.v - i / x.legs!.length) < 1e-6 && Math.abs(q.t - (time ? legTimes(x)[i].from : 0)) < 1e-3); if (a) a.e = ease(v); }); }} /></Group>
      {l.legs!.length > 1 && <Seg label="Camera for this part" v={g.cam ?? 'wide'} opts={[['follow', 'Follow'], ['wide', 'Wide'], ['top', 'Above']]} on={v => { e(x => { x.cam = v; }); if (curScene().cam.auto !== l.id) toast('Choose a camera below to use this.'); }} />}
    </div>}
    <input ref={file} type="file" accept=".gpx,.kml,.geojson,.json" hidden onChange={v => { const f = v.target.files?.[0]; if (f) importTrack(f, { id: l.id, leg: i }); v.target.value = ''; }} /></div>;
}
/** Optional: people who run their own OSRM server can point the app at it. */
function Server() {
  const [u, setU] = useState(serverUrl()), quick = useStore(s => s.quick); if (quick) return null;
  return <Group title="Routing service" open={false}><p className="note">Roads are worked out in this browser from OpenStreetMap, free and without an account. If you run your own OSRM server you can use it instead. Turn limits such as no-left-turn signs are only known to a server.</p><div className="row text"><input value={u} placeholder="http://localhost:5000" aria-label="OSRM server address" onChange={e => setU(e.target.value)} onBlur={() => { if (u && !/^https?:\/\/\S+$/.test(u.trim())) { toast('Start the address with http:// or https://'); return; } setServerUrl(u); }} /></div></Group>;
}
