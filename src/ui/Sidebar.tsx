import { useEffect, useMemo, useRef, useState } from 'react';
import { Aperture, Circle, Crosshair, Globe2, Image as Img, Layers, MapPin, Mountain, PenLine, Plane, Route as RouteI, Search, Trash2, Type, Upload, Waves, X } from 'lucide-react';
import { net } from '../engine/pack';
import * as D from '../engine/defaults';
import { MOVES, type Move, type Target } from '../engine/moves';
import { PLACE_KIND, search, type Place, type PlaceType } from '../engine/places';
import { STYLES } from '../engine/style';
import { deletePreset, listPresets, type Preset } from '../engine/storage';
import type { LngLat } from '../engine/types';
import { Slider, Seg } from './bits';
import { addLayer, addPlace, curCam, curScene, edit, editScene, flyView, get, runMove, set, targetOf, toast, useStore, type Tab } from './store';

const ICON: Record<PlaceType, any> = { country: Globe2, region: Layers, land: Mountain, range: Mountain, sea: Waves, peak: Mountain, city: MapPin };
export function PlaceSearch({ onPick, types, value, placeholder = 'Search a country, city or mountain', auto, id, big }: { onPick: (p: Place) => void; types?: PlaceType[]; value?: string; placeholder?: string; auto?: boolean; id: string; big?: boolean }) {
  const [q, setQ] = useState(value ?? ''), [open, setOpen] = useState(false), [i, setI] = useState(0), ref = useRef<HTMLInputElement>(null), ready = useStore(s => s.ready);
  const res = useMemo(() => open ? search(q, types) : [], [q, open, ready]);
  useEffect(() => { if (value !== undefined) setQ(value); }, [value]); useEffect(() => { if (auto) ref.current?.focus(); }, []);
  const shut = useRef(0), choose = (p: Place) => { onPick(p); setOpen(false); setQ(value === undefined ? '' : p.name); ref.current?.blur(); };
  return <div className={'search' + (big ? ' big' : '')}><Search size={15} /><input ref={ref} id={id} value={q} placeholder={placeholder} autoComplete="off" spellCheck={false} dir="auto" role="combobox" aria-expanded={open && !!res.length} aria-controls={id + '-list'} aria-activedescendant={res[i] ? `${id}-${i}` : undefined}
    onChange={e => { clearTimeout(shut.current); setQ(e.target.value); setOpen(true); setI(0); }} onFocus={e => { clearTimeout(shut.current); e.target.select(); if (value === undefined) setOpen(true); }} onBlur={() => shut.current = window.setTimeout(() => { setOpen(false); if (value !== undefined) setQ(value); }, 120)}
    onKeyDown={e => { e.stopPropagation(); if (e.key === 'ArrowDown') { e.preventDefault(); setI(Math.min(res.length - 1, i + 1)); } if (e.key === 'ArrowUp') { e.preventDefault(); setI(Math.max(0, i - 1)); } if (e.key === 'Enter' && res[i]) choose(res[i]); if (e.key === 'Escape') ref.current?.blur(); }} />
    {!!q && value === undefined && <button className="clear" aria-label="Clear" onMouseDown={e => { e.preventDefault(); setQ(''); }}><X size={13} /></button>}
    {open && !!q.trim() && <ul id={id + '-list'} role="listbox">{res.map((p, n) => { const I = ICON[p.type]; return <li key={p.id} id={`${id}-${n}`} role="option" aria-selected={n === i} className={n === i ? 'on' : ''} onMouseEnter={() => setI(n)} onMouseDown={e => { e.preventDefault(); choose(p); }}><I size={15} /><b>{p.name}</b><small>{p.type === 'country' ? 'Country' : p.type === 'peak' ? p.parent : p.type === 'city' || p.type === 'region' ? `${PLACE_KIND[p.type]}, ${p.parent}` : PLACE_KIND[p.type]}</small></li>; })}{!res.length && <li className="none">{ready ? 'No place with that name. Try another spelling.' : 'Still loading places'}</li>}</ul>}
  </div>;
}
const TABS: [Tab, string, any][] = [['places', 'Places', MapPin], ['moves', 'Moves', Aperture], ['elements', 'Elements', PenLine], ['style', 'Map', Layers]];
export function Sidebar() {
  const tab = useStore(s => s.tab);
  return <aside className="panel side" aria-label="Library">
    <PlaceSearch id="find" onPick={p => addPlace(p)} />
    <nav role="tablist">{TABS.map(([id, n, I]) => <button key={id} role="tab" aria-selected={tab === id} className={tab === id ? 'on' : ''} onClick={() => set({ tab: id })}><I size={17} strokeWidth={1.7} /><span>{n}</span></button>)}</nav>
    <div className="scroll">{tab === 'places' ? <Places /> : tab === 'moves' ? <Moves /> : tab === 'elements' ? <Elements /> : <Styles />}</div>
  </aside>;
}
function Places() {
  const layers = useStore(s => curScene(s).layers), target = useStore(s => s.target), sel = useStore(s => s.sel), ready = useStore(s => s.ready);
  const quick = useMemo(() => ready ? ['Morocco', 'Agadir', 'Atlas Mountains', 'Sahara', 'Delhi', 'Atlantic Ocean'].map(q => search(q)[0]).filter(Boolean) : [], [ready]);
  const look = (l: any) => { set({ sel: { kind: 'layer', id: l.id } }); if (l.lng !== undefined) flyView({ lng: l.lng, lat: l.lat }); };
  return <>
    <p className="lead">Type a country and it lights up. Type a city and a point pulses there.</p>
    {!!layers.length && <><h3>In this scene</h3><ul className="list">{layers.map(l => <li key={l.id}><button className={sel.kind === 'layer' && sel.id === l.id ? 'on' : ''} onClick={() => look(l)}><i style={{ background: l.color }} /><b>{l.name}</b><small>{({ highlight: 'Area', marker: 'Point', label: 'Label', route: 'Route', image: 'Image' } as const)[l.type]}</small></button></li>)}</ul></>}
    <h3>{layers.length ? 'Add another' : 'Try one'}</h3><div className="chips">{quick.map(p => <button key={p.id} onClick={() => addPlace(p)}>{p.name}</button>)}</div>
    {target && <p className="note">Camera moves will aim at {target.name}.</p>}
  </>;
}
function Glyph({ id }: { id: string }) {
  const p: Record<string, string> = { deep: 'M6 6h28v20H6zM13 11h14v10H13zM18 14.500h4v3h-4z', reveal: 'M20 26a9 9 0 1 1 .1 0M20 16v.1M31 6l4-3M9 6 5 3', orbit: 'M6 17c0-4 6-7 14-7s14 3 14 7-6 7-14 7c-4 0-8-.8-10.5-2M12 25l-3-3.2 4-1.800M20 17v.1', flyover: 'M4 25l8-9 5 5 7-11 12 15M6 7h22M24 3.5 28 7l-4 3.5', push: 'M5 5l9 7M35 5l-9 7M5 27l9-7M35 27l-9-7M14 8v4h-4M26 8v4h4', pull: 'M14 12 5 5M26 12l9-7M14 20l-9 7M26 20l9 7M5 9V5h5M35 9V5h-5', tilt: 'M5 26h30M9 26 15 8h10l6 18M20 5v-2', follow: 'M5 25c6 0 6-14 13-14s6 9 12 9 3-10 5-13M31 8l4-2 1 4', travel: 'M7 24C10 6 30 6 33 24M7 24v.1M33 24v.1M30 19l3 5 3-4', pan: 'M5 9h16v14H5zM25 16h10M31 12l4 4-4 4', spin: 'M20 27a11 11 0 1 1 .1 0M9 16h22M20 5c-6 5-6 17 0 22M20 5c6 5 6 17 0 22' };
  return <svg width="40" height="32" viewBox="0 0 40 32" className="glyph" aria-hidden="true"><path d={p[id]} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>;
}
function Moves() {
  const [open, setOpen] = useState<string | null>(null), [dur, setDur] = useState(6), [power, setPower] = useState(1), [dir, setDir] = useState<1 | -1>(1), [to, setTo] = useState<Target>(), target = useStore(s => s.target), t = useStore(s => s.playing ? 0 : s.t), sc = useStore(s => curScene(s)), [pre, setPre] = useState<Preset[]>([]);
  useEffect(() => { listPresets().then(setPre); }, [sc]);
  const pick = (m: Move) => { setOpen(open === m.id ? null : m.id); setDur(m.dur); setPower(1); setDir(1); };
  const start = t >= sc.dur - .2 ? 0 : t;
  return <>
    <p className="lead">Pick a move and it writes keyframes from {start.toFixed(1)} s{target ? `, aimed at ${target.name}` : ''}. Every keyframe stays editable.</p>
    <ul className="moves">{MOVES.map(m => <li key={m.id} className={open === m.id ? 'open' : ''}><button aria-expanded={open === m.id} onClick={() => pick(m)}><Glyph id={m.id} /><span><b>{m.name}</b><small>{m.note}</small></span></button>
      {open === m.id && <div className="tune">
        {m.needs === 'two' && <><small>{target ? `From ${target.name}, to:` : 'Search a start place above first, then choose where to land:'}</small><PlaceSearch id="to" value={to?.name ?? ''} placeholder="Land where?" types={['city', 'country', 'region', 'peak', 'range']} onPick={p => setTo(targetOf(p))} /></>}
        <Slider label="Length" v={dur} min={1} max={30} step={.5} unit="s" on={setDur} />
        <Slider label="Strength" v={power} min={.3} max={1.5} step={.05} fmt={v => Math.round(v * 100) + ''} unit="%" on={v => setPower(v > 1.5 ? v / 100 : v)} />
        {m.dir && <Seg label="Direction" v={String(dir)} opts={[['1', m.dir[0]], ['-1', m.dir[1]]]} on={v => setDir(+v as 1 | -1)} />}
        <button className="gold" onClick={() => runMove(m, { dur, power, dir, other: to })}>Apply and play</button>
      </div>}</li>)}</ul>
    {!!pre.filter(p => p.kind === 'camera').length && <><h3>Your saved moves</h3><ul className="list">{pre.filter(p => p.kind === 'camera').map(p => <li key={p.id}><button onClick={() => { editScene(s => { s.cam = structuredClone(p.data.cam); s.dur = Math.max(s.dur, p.data.dur); }); toast(`${p.name} applied to this scene.`); }}><b>{p.name}</b><small>{p.data.dur.toFixed(1)} s</small></button><button className="ico" aria-label={`Delete ${p.name}`} onClick={() => deletePreset(p.id).then(() => listPresets().then(setPre))}><Trash2 size={13} /></button></li>)}</ul></>}
  </>;
}
function Elements() {
  const file = useRef<HTMLInputElement>(null), pic = useRef<HTMLInputElement>(null), [pts, setPts] = useState<Place[]>([]), [mode, setMode] = useState<'arc' | 'ground'>('arc');
  const span = () => { const s = get(), d = curScene(s).dur, a = s.t > d - .5 ? 0 : s.t; return [a, d - a] as const; };
  const here = () => { const c = curCam(); return [c.lng, c.lat] as const; };
  const add = (k: string) => { const [a, d] = span(), [x, y] = here(); if (k === 'text') addLayer(D.label(x, y, 'Your text', a, d)); else addLayer(D.marker(x, y, k === 'target' ? 'Look here' : k === 'pin' ? 'Stop' : 'Place', a, d, { shape: k as any, ...(k === 'pin' ? { size: 72 } : {}) })); };
  const makeRoute = () => { const [a, d] = span(); addLayer(D.route(pts.map(p => ({ lng: p.lng, lat: p.lat, name: p.name })), a, d, { mode, head: mode === 'arc' ? 'plane' : 'car', width: mode === 'arc' ? 6 : 5 })); setPts([]); };
  const readTrack = async (f: File) => {
    try {
      const raw = await f.text(); let path: LngLat[] = [];
      if (/\.(geo)?json$/i.test(f.name)) { const walk = (g: any) => { if (!g) return; if (g.type === 'FeatureCollection') g.features.forEach((x: any) => walk(x.geometry)); else if (g.type === 'Feature') walk(g.geometry); else if (g.type === 'LineString') path.push(...g.coordinates.map((c: any) => [c[0], c[1]] as LngLat)); else if (g.type === 'MultiLineString') g.coordinates.forEach((l: any) => path.push(...l.map((c: any) => [c[0], c[1]] as LngLat))); }; walk(JSON.parse(raw)); }
      else { const x = new DOMParser().parseFromString(raw, 'text/xml'), g = [...x.querySelectorAll('trkpt,rtept')]; path = g.length ? g.map(p => [+p.getAttribute('lon')!, +p.getAttribute('lat')!]) : [...x.querySelectorAll('LineString > coordinates')].flatMap(c => c.textContent!.trim().split(/\s+/).map(q => q.split(',').map(Number).slice(0, 2) as LngLat)); }
      path = path.filter(p => isFinite(p[0]) && isFinite(p[1])); if (path.length < 2) throw 0; const n = Math.ceil(path.length / 700); path = path.filter((_, i) => i % n === 0 || i === path.length - 1);
      const [a, d] = span(), nm = f.name.replace(/\.\w+$/, ''), e = path[path.length - 1]; addLayer(D.route([{ lng: path[0][0], lat: path[0][1], name: '' }, { lng: e[0], lat: e[1], name: '' }], a, d, { path, mode: 'ground', head: 'dot', width: 5, name: nm, stops: false }));
      const xs = path.map(p => p[0]), ys = path.map(p => p[1]), b = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]; const { fitZoom } = await import('../engine/camera'); flyView({ lng: (b[0] + b[2]) / 2, lat: (b[1] + b[3]) / 2, zoom: fitZoom(b, 16 / 9) });
    } catch { toast('That file has no route in it. Use GPX, KML or GeoJSON.'); }
  };
  const readImage = (f: File) => { const im = new Image(); im.onload = () => { const s = Math.min(1, 900 / Math.max(im.width, im.height)), c = document.createElement('canvas'); c.width = im.width * s; c.height = im.height * s; c.getContext('2d')!.drawImage(im, 0, 0, c.width, c.height); URL.revokeObjectURL(im.src); const [a, d] = span(), [x, y] = here(); addLayer(D.imageLayer(x, y, c.toDataURL(f.type === 'image/png' ? 'image/webp' : 'image/jpeg', .88), c.width / c.height, f.name.replace(/\.\w+$/, ''), a, d)); }; im.onerror = () => toast('That image could not be opened.'); im.src = URL.createObjectURL(f); };
  return <>
    <h3>Points and text</h3><div className="tiles">{([['pulse', 'Pulse', Circle], ['pin', 'Pin', MapPin], ['target', 'Target', Crosshair], ['text', 'Text', Type]] as const).map(([k, n, I]) => <button key={k} onClick={() => add(k)}><I size={20} strokeWidth={1.6} />{n}</button>)}</div>
    <p className="note">They land at the centre of the view. Drag them on the map to place them.</p>
    <h3>Route</h3><div className="routeb">
      {!!pts.length && <ol>{pts.map((p, i) => <li key={i}><i />{p.name}<button className="ico" aria-label={`Remove ${p.name}`} onClick={() => setPts(pts.filter((_, j) => j !== i))}><X size={12} /></button></li>)}</ol>}
      <PlaceSearch id="stop" types={['city', 'peak', 'country', 'region']} placeholder={pts.length ? 'Add the next stop' : 'Start from'} onPick={p => setPts([...pts, p])} />
      {pts.length > 1 && <><Seg label="Route type" v={mode} opts={[['arc', <><Plane size={14} /> Flight</>], ['ground', <><RouteI size={14} /> On the ground</>]]} on={setMode} /><button className="gold" onClick={makeRoute}>Add route</button></>}
      <button className="quiet" onClick={() => file.current!.click()}><Upload size={14} /> Import a GPX, KML or GeoJSON track</button><input ref={file} type="file" accept=".gpx,.kml,.geojson,.json" hidden onChange={e => { const f = e.target.files?.[0]; if (f) readTrack(f); e.target.value = ''; }} />
    </div>
    <h3>Image</h3><button className="quiet" onClick={() => pic.current!.click()}><Img size={14} /> Add a photo or thumbnail</button><input ref={pic} type="file" accept="image/*" hidden onChange={e => { const f = e.target.files?.[0]; if (f) readImage(f); e.target.value = ''; }} />
  </>;
}
function Styles() {
  const look = useStore(s => curScene(s).look), hd = useStore(s => s.project.hd), online = useStore(s => s.hd), many = useStore(s => s.project.scenes.length > 1);
  const lk = (f: (l: typeof look) => void, tag = '') => editScene(s => f(s.look), tag && 'look' + tag);
  return <>
    <div className="styles">{STYLES.map(s => <button key={s.id} className={look.style === s.id ? 'on' : ''} aria-pressed={look.style === s.id} onClick={() => lk(l => { l.style = s.id; })}><img src={`./styles/${s.id}.webp`} alt="" loading="lazy" onError={e => { (e.target as HTMLElement).style.visibility = 'hidden'; }} /><b>{s.name}</b><small>{s.note}</small></button>)}</div>
    {many && <button className="quiet" onClick={() => { const v = structuredClone(get().project.scenes.find(x => x.id === get().sceneId)!.look); edit(p => { p.scenes.forEach(s => { s.look = structuredClone(v); }); }); toast('Every scene now uses this look.'); }}>Use this look in every scene</button>}
    <p className="note">{hd && online && net.hd ? 'Close views use sharper online imagery. Far views come from the built-in map.' : 'Using the built-in offline map. It is sharp for countries and regions, and soft below about 100 km.'}</p>
  </>;
}
