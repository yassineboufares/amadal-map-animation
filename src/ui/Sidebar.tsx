import { useEffect, useMemo, useRef, useState } from 'react';
import { Aperture, Circle, Crosshair, FileDown, Globe2, Image as Img, Layers, MapPin, Mountain, PenLine, Search, Trash2, Type, Upload, Waves, Waypoints, X } from 'lucide-react';
import { fitZoom } from '../engine/camera';
import { net } from '../engine/pack';
import * as D from '../engine/defaults';
import { MOVES, type Move, type Target } from '../engine/moves';
import { PLACE_KIND, search, type Place, type PlaceType } from '../engine/places';
import { BORDER_COLOR, COLORS, GRADE, LABELS, PRESETS, STYLES, withPreset } from '../engine/style';
import { deletePreset, download, listPresets, savePreset, slug, type Preset } from '../engine/storage';
import type { Look, MapColor } from '../engine/types';
import { uid } from '../engine/types';
import { Group, Slider, Seg, Toggle } from './bits';
import { JourneyTab } from './Journey';
import { addLayer, addPlace, applyCamera, aspect, curCam, curScene, edit, editScene, flyView, get, runMove, set, targetOf, toast, useStore, type Tab } from './store';

const ICON: Record<PlaceType, any> = { country: Globe2, region: Layers, land: Mountain, range: Mountain, sea: Waves, peak: Mountain, city: MapPin, continent: Globe2, province: Layers, river: Waves, lake: Waves };
export function PlaceSearch({ onPick, types, value, placeholder = 'Search a country, city or mountain', auto, id, big }: { onPick: (p: Place) => void; types?: PlaceType[]; value?: string; placeholder?: string; auto?: boolean; id: string; big?: boolean }) {
  const [q, setQ] = useState(value ?? ''), [open, setOpen] = useState(false), [i, setI] = useState(0), ref = useRef<HTMLInputElement>(null), ready = useStore(s => s.ready);
  const res = useMemo(() => { if (!open) return []; const c = coords(q); return c ? [c] : search(q, types); }, [q, open, ready]);
  useEffect(() => { if (value !== undefined) setQ(value); }, [value]); useEffect(() => { if (auto) ref.current?.focus(); }, []);
  const shut = useRef(0), choose = (p: Place) => { onPick(p); setOpen(false); setQ(value === undefined ? '' : p.name); ref.current?.blur(); };
  return <div className={'search' + (big ? ' big' : '')}><Search size={15} /><input ref={ref} id={id} value={q} placeholder={placeholder} autoComplete="off" spellCheck={false} dir="auto" role="combobox" aria-expanded={open && !!res.length} aria-controls={id + '-list'} aria-activedescendant={res[i] ? `${id}-${i}` : undefined}
    onChange={e => { clearTimeout(shut.current); setQ(e.target.value); setOpen(true); setI(0); }} onFocus={e => { clearTimeout(shut.current); e.target.select(); if (value === undefined) setOpen(true); }} onBlur={() => shut.current = window.setTimeout(() => { setOpen(false); if (value !== undefined) setQ(value); }, 120)}
    onKeyDown={e => { e.stopPropagation(); if (e.key === 'ArrowDown') { e.preventDefault(); setI(Math.min(res.length - 1, i + 1)); } if (e.key === 'ArrowUp') { e.preventDefault(); setI(Math.max(0, i - 1)); } if (e.key === 'Enter' && res[i]) choose(res[i]); if (e.key === 'Escape') ref.current?.blur(); }} />
    {!!q && value === undefined && <button className="clear" aria-label="Clear" onMouseDown={e => { e.preventDefault(); setQ(''); }}><X size={13} /></button>}
    {open && !!q.trim() && <ul id={id + '-list'} role="listbox">{res.map((p, n) => { const I = ICON[p.type]; return <li key={p.id} id={`${id}-${n}`} role="option" aria-selected={n === i} className={n === i ? 'on' : ''} onMouseEnter={() => setI(n)} onMouseDown={e => { e.preventDefault(); choose(p); }}><I size={15} /><b>{p.name}</b><small>{p.type === 'country' ? 'Country' : p.type === 'peak' || p.type === 'province' || p.type === 'lake' || p.id === '' ? p.parent : p.type === 'city' || p.type === 'region' ? `${PLACE_KIND[p.type]}, ${p.parent}` : PLACE_KIND[p.type]}</small></li>; })}{!res.length && <li className="none">{ready ? 'No place with that name. Try another spelling.' : 'Still loading places'}</li>}</ul>}
  </div>;
}
/** Reads "30.42, -9.60" as a place of its own. */
export function coords(q: string): Place | null { const m = q.trim().match(/^(-?\d{1,2}(?:\.\d+)?)\s*°?\s*([NS])?\s*[,;\s]\s*(-?\d{1,3}(?:\.\d+)?)\s*°?\s*([EW])?$/i); if (!m) return null; const lat = +m[1] * (/s/i.test(m[2] ?? '') ? -1 : 1), lng = +m[3] * (/w/i.test(m[4] ?? '') ? -1 : 1); if (Math.abs(lat) > 85 || Math.abs(lng) > 180) return null; const name = `${lat.toFixed(4)}, ${lng.toFixed(4)}`; return { type: 'city', id: '', name, names: [name], parent: 'Exact position', lng, lat, w: 0 }; }
const TABS: [Tab, string, any][] = [['places', 'Places', MapPin], ['journey', 'Journey', Waypoints], ['moves', 'Moves', Aperture], ['elements', 'Elements', PenLine], ['style', 'Map', Layers]];
export function Sidebar() {
  const tab = useStore(s => s.tab);
  return <aside className="panel side" aria-label="Library">
    <PlaceSearch id="find" onPick={p => addPlace(p)} />
    <nav role="tablist">{TABS.map(([id, n, I]) => <button key={id} role="tab" aria-selected={tab === id} className={tab === id ? 'on' : ''} onClick={() => set({ tab: id })}><I size={17} strokeWidth={1.7} /><span>{n}</span></button>)}</nav>
    <div className="scroll">{tab === 'places' ? <Places /> : tab === 'journey' ? <JourneyTab /> : tab === 'moves' ? <Moves /> : tab === 'elements' ? <Elements /> : <Styles />}</div>
  </aside>;
}
function Places() {
  const layers = useStore(s => curScene(s).layers), target = useStore(s => s.target), sel = useStore(s => s.sel), ready = useStore(s => s.ready);
  const quick = useMemo(() => ready ? ['Morocco', 'Souss-Massa', 'Agadir', 'Toubkal', 'Africa', 'Nile', 'Sahara', 'Delhi'].map(q => search(q)[0]).filter(Boolean) : [], [ready]);
  const look = (l: any) => { set({ sel: { kind: 'layer', id: l.id } }); if (l.lng !== undefined) flyView({ lng: l.lng, lat: l.lat }); };
  return <>
    <p className="lead">Type a country and it lights up. Type a city and a point pulses there.</p>
    {!!layers.length && <><h3>In this scene</h3><ul className="list">{layers.map(l => <li key={l.id}><button className={sel.kind === 'layer' && sel.id === l.id ? 'on' : ''} onClick={() => look(l)}><i style={{ background: l.color }} /><b>{l.name}</b><small>{({ highlight: 'Area', marker: 'Point', label: 'Label', route: 'Route', image: 'Image' } as const)[l.type]}</small></button></li>)}</ul></>}
    <h3>{layers.length ? 'Add another' : 'Try one'}</h3><div className="chips">{quick.map(p => <button key={p.id} onClick={() => addPlace(p)}>{p.name}</button>)}</div>
    {target && <p className="note">Camera moves will aim at {target.name}.</p>}
  </>;
}
function Glyph({ id }: { id: string }) {
  const p: Record<string, string> = { deep: 'M6 6h28v20H6zM13 11h14v10H13zM18 14.500h4v3h-4z', reveal: 'M20 26a9 9 0 1 1 .1 0M20 16v.1M31 6l4-3M9 6 5 3', orbit: 'M6 17c0-4 6-7 14-7s14 3 14 7-6 7-14 7c-4 0-8-.8-10.5-2M12 25l-3-3.2 4-1.800M20 17v.1', flyover: 'M4 25l8-9 5 5 7-11 12 15M6 7h22M24 3.5 28 7l-4 3.5', push: 'M5 5l9 7M35 5l-9 7M5 27l9-7M35 27l-9-7M14 8v4h-4M26 8v4h4', pull: 'M14 12 5 5M26 12l9-7M14 20l-9 7M26 20l9 7M5 9V5h5M35 9V5h-5', tilt: 'M5 26h30M9 26 15 8h10l6 18M20 5v-2', follow: 'M5 25c6 0 6-14 13-14s6 9 12 9 3-10 5-13M31 8l4-2 1 4', travel: 'M7 24C10 6 30 6 33 24M7 24v.1M33 24v.1M30 19l3 5 3-4', pan: 'M5 9h16v14H5zM25 16h10M31 12l4 4-4 4', crane: 'M6 27h12M12 27V9l18-4M30 5v8M26 13h8v5h-8z', spiral: 'M20 16c3 0 4 3 1 4-5 2-9-3-6-7 4-6 14-3 14 4 0 8-9 11-15 8', snap: 'M4 6l10 7M36 6l-10 7M4 26l10-7M36 26l-10-7M17 13h6v6h-6z', drift: 'M6 20c5-6 9 2 14-2s9-5 14-1M29 13l5 4-5 3', horizon: 'M4 21h32M9 21c3-8 19-8 22 0M20 9V4M12 11 9 7M28 11l3-4', dolly: 'M6 16h28M10 12l-4 4 4 4M30 12l4 4-4 4M17 10h6v12h-6z', bank: 'M7 22 33 10M20 16l-3-8M20 16l5 7M11 25c6 3 14 2 19-3', chase: 'M8 27C14 25 12 14 20 12s8-5 12-7M27 4l5 1-2 5M8 27h.1M13 19l5 2', bird: 'M10 26c6 0 5-12 11-12s5-8 10-8M20 4v5M16 6l4 4 4-4M17 14h8', spin: 'M20 27a11 11 0 1 1 .1 0M9 16h22M20 5c-6 5-6 17 0 22M20 5c6 5 6 17 0 22' };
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
    {!!pre.filter(p => p.kind === 'camera').length && <><h3>Your saved moves</h3><ul className="list">{pre.filter(p => p.kind === 'camera').map(p => <li key={p.id}><button onClick={() => { applyCamera(p.data.cam, p.data.dur); toast(`${p.name} applied to this scene.`); }}><b>{p.name}</b><small>{p.data.dur.toFixed(1)} s</small></button><button className="ico" aria-label={`Delete ${p.name}`} onClick={() => deletePreset(p.id).then(() => listPresets().then(setPre))}><Trash2 size={13} /></button></li>)}</ul></>}
  </>;
}
function Elements() {
  const file = useRef<HTMLInputElement>(null), pic = useRef<HTMLInputElement>(null);
  const span = () => { const s = get(), d = curScene(s).dur, a = s.t > d - .5 ? 0 : s.t; return [a, d - a] as const; };
  const here = () => { const c = curCam(); return [c.lng, c.lat] as const; };
  const add = (k: string) => { const [a, d] = span(), [x, y] = here(); if (k === 'text') addLayer(D.label(x, y, 'Your text', a, d)); else addLayer(D.marker(x, y, k === 'target' ? 'Look here' : k === 'pin' ? 'Stop' : 'Place', a, d, { shape: k as any, ...(k === 'pin' ? { size: 72 } : {}) })); };
  const readArea = async (f: File) => {
    try {
      const ps: any[] = [], ls: any[] = []; let name = ''; const walk = (g: any): void => { if (!g) return; if (g.type === 'FeatureCollection') g.features.forEach(walk); else if (g.type === 'Feature') { name ||= String(g.properties?.name ?? g.properties?.NAME ?? g.properties?.nom ?? ''); walk(g.geometry); } else if (g.type === 'GeometryCollection') g.geometries.forEach(walk); else if (g.type === 'Polygon') ps.push(g.coordinates); else if (g.type === 'MultiPolygon') ps.push(...g.coordinates); else if (g.type === 'LineString') ls.push(g.coordinates); else if (g.type === 'MultiLineString') ls.push(...g.coordinates); };
      walk(JSON.parse(await f.text())); const all = (ps.length ? ps.flat() : ls).flat() as number[][]; if (!all.length || !all.every(p => isFinite(p[0]) && isFinite(p[1]) && Math.abs(p[1]) <= 90)) throw 0;
      let b = [180, 90, -180, -90]; for (const p of all) b = [Math.min(b[0], p[0]), Math.min(b[1], p[1]), Math.max(b[2], p[0]), Math.max(b[3], p[1])]; const [a, d] = span(), nm = name || f.name.replace(/\.\w+$/, '');
      addLayer(D.highlight('', nm, a, d, { geo: ps.length ? { type: 'MultiPolygon', coordinates: ps } : { type: 'MultiLineString', coordinates: ls } })); const c = { lng: (b[0] + b[2]) / 2, lat: (b[1] + b[3]) / 2 }; set({ target: { name: nm, ...c, bbox: b } }); flyView({ ...c, zoom: fitZoom(b, aspect()) });
    } catch { toast('That file has no area in it. Use GeoJSON with longitude and latitude.'); }
  };
  const readImage = (f: File) => { const im = new Image(); im.onload = () => { const s = Math.min(1, 900 / Math.max(im.width, im.height)), c = document.createElement('canvas'); c.width = im.width * s; c.height = im.height * s; c.getContext('2d')!.drawImage(im, 0, 0, c.width, c.height); URL.revokeObjectURL(im.src); const [a, d] = span(), [x, y] = here(); addLayer(D.imageLayer(x, y, c.toDataURL(f.type === 'image/png' ? 'image/webp' : 'image/jpeg', .88), c.width / c.height, f.name.replace(/\.\w+$/, ''), a, d)); }; im.onerror = () => toast('That image could not be opened.'); im.src = URL.createObjectURL(f); };
  return <>
    <h3>Points and text</h3><div className="tiles">{([['pulse', 'Pulse', Circle], ['pin', 'Pin', MapPin], ['target', 'Target', Crosshair], ['text', 'Text', Type]] as const).map(([k, n, I]) => <button key={k} onClick={() => add(k)}><I size={20} strokeWidth={1.6} />{n}</button>)}</div>
    <p className="note">They land at the centre of the view. Drag them on the map to place them.</p>
    <h3>Area from a file</h3><button className="quiet" onClick={() => file.current!.click()}><Upload size={14} /> Import a GeoJSON boundary</button><input ref={file} type="file" accept=".geojson,.json" hidden onChange={e => { const f = e.target.files?.[0]; if (f) readArea(f); e.target.value = ''; }} />
    <p className="note">Any province, park or district you have the outline of. It lights up like a country.</p>
    <h3>Image</h3><button className="quiet" onClick={() => pic.current!.click()}><Img size={14} /> Add a photo or thumbnail</button><input ref={pic} type="file" accept="image/*" hidden onChange={e => { const f = e.target.files?.[0]; if (f) readImage(f); e.target.value = ''; }} />
  </>;
}
function Styles() {
  const look = useStore(s => curScene(s).look), hd = useStore(s => s.project.hd), online = useStore(s => s.hd), many = useStore(s => s.project.scenes.length > 1), quick = useStore(s => s.quick), [mine, setMine] = useState<Preset[]>([]), file = useRef<HTMLInputElement>(null), [name, setName] = useState('');
  const lk = (f: (l: Look) => void, tag = '') => editScene(s => f(s.look), tag && 'look' + tag), load = () => listPresets().then(l => setMine(l.filter(p => p.kind === 'style'))); useEffect(() => { load(); }, []);
  const g = look.grade ?? GRADE, n = look.labels ?? { ...LABELS, country: look.style === 'street', city: look.style === 'street', road: look.style === 'street' }, C = look.colors ?? {}, now = look.preset ?? look.style, grade = (k: keyof typeof GRADE, v: number) => lk(l => { l.grade = { ...(l.grade ?? GRADE), [k]: v }; }, 'g' + k), names = (x: Partial<typeof LABELS>, tag = '') => lk(l => { l.labels = { ...n, ...x }; }, tag);
  const save = async (nm: string, data: Look) => { await savePreset({ id: uid(), name: nm, kind: 'style', data }); await load(); setName(''); toast(`${nm} saved. It is available in every project.`); };
  const read = async (f: File) => { try { const j = JSON.parse(await f.text()); if (j?.kind !== 'amadal-style' || !STYLES.some(s => s.id === j.look?.style)) throw 0; await save(String(j.name || 'Imported style').slice(0, 60), { ...D.look(), ...j.look }); } catch { toast('That file is not an Amadal style.'); } };
  return <>
    <div className="styles">{PRESETS.map(s => <button key={s.id} className={now === s.id ? 'on' : ''} aria-pressed={now === s.id} onClick={() => editScene(x => { x.look = withPreset(x.look, s.id); })}><img src={`./styles/${s.id}.webp`} alt="" loading="lazy" onError={e => { (e.target as HTMLElement).style.visibility = 'hidden'; }} /><b>{s.name}</b><small>{s.note}</small></button>)}</div>
    {!!mine.length && <><h3>Your styles</h3><ul className="list">{mine.map(p => <li key={p.id}><button onClick={() => editScene(s => { s.look = structuredClone(p.data); })}><b>{p.name}</b></button><button className="ico" aria-label={`Save ${p.name} as a file`} title="Save as a file" onClick={() => download(slug(p.name) + '.amadal-style.json', new Blob([JSON.stringify({ kind: 'amadal-style', name: p.name, look: p.data }, null, 1)], { type: 'application/json' })).catch(e => toast(e.message))}><FileDown size={13} /></button><button className="ico" aria-label={`Delete ${p.name}`} onClick={() => deletePreset(p.id).then(load)}><Trash2 size={13} /></button></li>)}</ul></>}
    {many && <button className="quiet" onClick={() => { const v = structuredClone(curScene().look); edit(p => { p.scenes.forEach(s => { s.look = structuredClone(v); }); }); toast('Every scene now uses this look.'); }}>Use this look in every scene</button>}
    <Group title="Names and roads"><Toggle label="Country names" v={n.country} on={v => names({ country: v })} /><Toggle label="City names" v={n.city} on={v => names({ city: v })} /><Toggle label="Road names" v={n.road} on={v => names({ road: v })} />{(n.country || n.city || n.road) && <Slider label="Name size" v={n.size} min={.5} max={2.5} step={.05} mul={100} fmt={v => Math.round(v) + ''} unit="%" on={v => names({ size: v }, 'nz')} />}{look.style !== 'street' && <Slider label="Roads" v={look.roads ?? 0} min={0} max={1} mul={100} fmt={v => Math.round(v) + ''} unit="%" on={v => lk(l => { l.roads = v; }, 'rd')} />}<p className="note">Names and roads need internet. They come from OpenStreetMap.</p></Group>
    {!quick && <><Group title="Picture" open={!!look.grade}><Slider label="Brightness" v={g.brightness} min={.3} max={1.8} on={v => grade('brightness', v)} /><Slider label="Contrast" v={g.contrast} min={.4} max={2} on={v => grade('contrast', v)} /><Slider label="Colour" v={g.saturation} min={0} max={2} on={v => grade('saturation', v)} /><Slider label="Aged" v={g.sepia} min={0} max={1} on={v => grade('sepia', v)} />{look.grade && <button className="quiet" onClick={() => lk(l => { delete l.grade; })}>Reset the picture</button>}</Group>
      <Group title="Colours" open={look.style === 'brand'}>{COLOR_ROWS.filter(([k]) => look.style === 'brand' || !['land', 'sea'].includes(k)).map(([k, n]) => <label key={k} className="row"><span>{n}</span><i className="sp" /><input type="color" aria-label={n} value={C[k] ?? (k === 'border' ? BORDER_COLOR[look.style] : COLORS[k])} onChange={e => lk(l => { l.colors = { ...l.colors, [k]: e.target.value }; }, 'col' + k)} /></label>)}{look.colors && look.style !== 'brand' && <button className="quiet" onClick={() => lk(l => { delete l.colors; })}>Back to the original colours</button>}{look.style !== 'brand' && <p className="note">Pick "Your colours" above to change land and sea too.</p>}</Group>
      <Group title="Save this style" open={false}><div className="row text"><input value={name} placeholder="Name of the style" aria-label="Name of the style" onChange={e => setName(e.target.value)} /></div><button className="quiet" disabled={!name.trim()} onClick={() => save(name.trim(), structuredClone(look))}>Save for all projects</button><button className="quiet" onClick={() => file.current!.click()}><Upload size={14} /> Import a style file</button><input ref={file} type="file" accept=".json" hidden onChange={e => { const f = e.target.files?.[0]; if (f) read(f); e.target.value = ''; }} /></Group></>}
    <p className="note">{hd && online && net.hd ? 'Close views use sharper online imagery. Far views come from the built-in map.' : 'Using the built-in offline map. It is sharp for countries and regions, and soft below about 100 km.'}</p>
  </>;
}
const COLOR_ROWS: [MapColor, string][] = [['land', 'Land'], ['sea', 'Sea'], ['water', 'Rivers and lakes'], ['border', 'Borders'], ['road', 'Roads'], ['building', 'Buildings'], ['label', 'Names']];
