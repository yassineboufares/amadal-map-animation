import { useEffect, useRef, useState } from 'react';
import { ArrowRight, Download, FolderOpen, History, Trash2, X } from 'lucide-react';
import { search, type Place } from '../engine/places';
import { deleteProject, download, listCopies, listProjects, parseProject, slug, type Copy } from '../engine/storage';
import { TEMPLATES, type Template } from '../engine/templates';
import type { Project } from '../engine/types';
import { Mark, Wordmark } from './bits';
import { PlaceSearch } from './Sidebar';
import { fromFile } from '../engine/sound';
import { addScene, aspect, get, openFile, openProject, set, toast, useStore } from './store';

export function Start() {
  const [pick, setPick] = useState<Template | null>(null), [pl, setPl] = useState<(Place | null)[]>([]), ready = useStore(s => s.ready), adding = useStore(s => s.past.length > 0 || s.project.scenes.some(x => x.layers.length > 0)), [all, setAll] = useState(false), [recent, setRecent] = useState<Project[]>([]), file = useRef<HTMLInputElement>(null), [hover, setHover] = useState('');
  useEffect(() => { listProjects().then(setRecent); }, []);
  const choose = (t: Template) => { if (t.many) { setPick(t); setPl(ready ? t.many.map(n => search(n, ['city'])[0] ?? null) : []); return; } if (!t.ask.length) { addScene(t.make([], aspect()), !adding); return; } setPick(t); setPl(t.ask.map(a => a.at ? a.at : ready ? search(a.def, a.types)[0] ?? null : null)); };
  useEffect(() => { if (ready && pick?.many && !pl.length) setPl(pick.many.map(n => search(n, ['city'])[0] ?? null)); else if (ready && pick && !pick.many && pl.some(p => !p)) setPl(pick.ask.map((a, i) => pl[i] ?? search(a.def, a.types)[0])); }, [ready, pick]);
  const go = () => { if (!pick || pl.some(p => !p) || (pick.many && pl.length < 2)) return; const s = pick.make(pl as Place[], aspect()); addScene(s, !adding); const a = pl[pl.length - 1]!; const roads = s.layers.some(l => l.type === 'route' && l.legs?.some(g => g.src === 'roads' && !g.path)); set({ playing: !roads, playFilm: false, tab: s.layers.some(l => l.type === 'route') ? 'journey' : 'places', sel: s.layers.some(l => l.type === 'route') ? { kind: 'layer', id: s.layers.find(l => l.type === 'route')!.id } : { kind: 'camera' }, target: { name: a.name, lng: a.lng, lat: a.lat, bbox: a.bbox } }); };
  const others = recent.filter(p => !adding || p.id !== get().project.id);
  return <div className="start" onKeyDown={e => { if (e.key === 'Escape') { if (pick) setPick(null); else if (adding) set({ screen: 'studio' }); } }}>
    <div className="sky" aria-hidden="true" />
    <header><Mark size={40} /><span className="lock"><Wordmark h={17} /><small>Maps Animation</small></span>{adding && <button className="quiet" onClick={() => set({ screen: 'studio' })}><X size={14} /> Back to the film</button>}</header>
    <div className="startbody">
      <h1>{adding ? 'What happens next?' : 'Make every journey cinematic.'}</h1>
      <p>{adding ? 'Pick how the next scene should move. It joins the film after the current one.' : 'Pick how your story moves across the map. You can change everything afterwards.'}</p>
      <div className="temps">{TEMPLATES.map(t => <button key={t.id} className={pick?.id === t.id ? 'on' : ''} aria-pressed={pick?.id === t.id} onClick={() => choose(t)} onMouseEnter={() => setHover(t.id)} onMouseLeave={() => setHover('')} onFocus={() => setHover(t.id)}>
        <span className="pv"><img src={`./previews/${t.id}.webp`} alt="" />{(hover === t.id || pick?.id === t.id) && !matchMedia('(prefers-reduced-motion: reduce)').matches && <video src={`./previews/${t.id}.mp4`} autoPlay muted loop playsInline onError={e => { (e.target as HTMLElement).style.display = 'none'; }} />}</span><b>{t.name}</b><small>{t.note}</small></button>)}</div>
      {pick && <form className="ask" onSubmit={e => { e.preventDefault(); go(); }}>{pick.many && <div className="many"><span>Stops, in order</span><ol>{pl.map((p, i) => p && <li key={i}>{p.name}<button type="button" aria-label={`Remove ${p.name}`} onClick={() => setPl(pl.filter((_, j) => j !== i))}><X size={12} /></button></li>)}</ol><PlaceSearch id="ask-more" big types={['city', 'peak', 'country', 'region']} placeholder="Add a stop" onPick={p => setPl([...pl, p])} /></div>}{pick.ask.map((a, i) => <label key={pick.id + i}><span>{a.label}</span><PlaceSearch id={`ask-${i}`} big auto={i === 0} types={a.types} value={pl[i]?.name ?? (ready ? '' : 'Loading places')} onPick={p => setPl(pl.map((x, j) => j === i ? p : x))} /></label>)}<button className="gold" disabled={!ready || pl.some(p => !p) || (!!pick.many && pl.length < 2)}>{adding ? 'Add scene' : 'Create'}<ArrowRight size={16} /></button></form>}
      {!adding && <div className="recent"><h2>{others.length ? 'Pick up where you left off' : 'Already have a project?'}</h2><div>{others.slice(0, all ? undefined : 5).map(p => <span key={p.id} className="rp"><button onClick={() => openProject(p)}>{p.scenes[0].thumb ? <img src={p.scenes[0].thumb} alt="" /> : <i />}<span><b>{p.name}</b><small>{p.scenes.length} {p.scenes.length === 1 ? 'scene' : 'scenes'}, {new Date(p.updated).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}</small></span></button><Copies p={p} /><Del p={p} done={() => listProjects().then(setRecent)} /></span>)}
        {others.length > 5 && <button className="quiet" onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${others.length}`}</button>}
        <button className="quiet" onClick={() => file.current!.click()}><FolderOpen size={15} /> Open a project file</button><input ref={file} type="file" accept=".amadal,.json" hidden onChange={async e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) try { await openFile(await fromFile(await f.text())); } catch { toast('That file is not an Amadal project.'); } }} /></div></div>}
    </div>
  </div>;
}
export function Del({ p, done }: { p: Project; done: () => void }) { const [sure, setSure] = useState(false); return <button className={'ico' + (sure ? ' sure' : '')} aria-label={sure ? `Confirm deleting ${p.name}` : `Delete ${p.name}`} onBlur={() => setSure(false)} onClick={() => sure ? deleteProject(p.id).then(done) : setSure(true)}>{sure ? 'Delete?' : <Trash2 size={13} />}</button>; }
/** Earlier states of one project. Opening one makes a new project, so the present one stays as it is. */
export function Copies({ p }: { p: Project }) {
  const [l, setL] = useState<Copy[] | null>(null);
  const when = (t: number) => new Date(t).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  return <span className="copies" onKeyDown={e => { if (e.key === 'Escape' && l) { e.stopPropagation(); setL(null); } }}><button className="ico" aria-label={`Earlier versions of ${p.name}`} title="Earlier versions" aria-expanded={!!l} onClick={() => l ? setL(null) : listCopies(p.id).then(setL)}><History size={13} /></button>
    {l && <span className="menu">{!l.length && <small>No earlier version yet. One is kept every ten minutes while you work.</small>}{l.map(c => <span key={c.key}><button onClick={() => openProject({ ...parseProject(JSON.stringify(c.data)), id: crypto.randomUUID(), name: `${c.name} (${when(c.at)})` })}>{c.why === 'version' ? `As it was in version ${c.v}` : 'Saved'}<small>{when(c.at)}</small></button><button className="ico" aria-label="Save this version as a file" onClick={() => download(slug(c.name) + `-v${c.v}.amadal`, new Blob([JSON.stringify(c.data)], { type: 'application/json' }))}><Download size={13} /></button></span>)}</span>}</span>;
}
