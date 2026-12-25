import { useEffect, useRef, useState } from 'react';
import { ChevronDown, Copy, X } from 'lucide-react';
import { MissingMap, SOUND_RATE, bestFormat, bitrate, checkFilm, exportFilm, exportStill, outSize, preflight, type Can, type Format, type Progress, type Report } from '../engine/exporter';
import { playing } from '../engine/sound';
import { net } from '../engine/pack';
import { folderSink, zipSink } from '../engine/zip';
import { credits } from '../engine/style';
import { download, isHosted, slug } from '../engine/storage';
import { Pick, Seg, Toggle } from './bits';
import { curScene, filmDur, set, toast, useStore } from './store';

type Q = 'good' | 'high' | 'max';
interface Prefs { res: string; q: Q; burn: boolean; fmt: Format; fps: Record<string, string> }
const STORE = 'amadal-export', prefs = (): Partial<Prefs> => { try { return JSON.parse(localStorage.getItem(STORE) || '{}'); } catch { return {}; } }, keep = (x: Partial<Prefs>) => { try { localStorage.setItem(STORE, JSON.stringify({ ...prefs(), ...x })); } catch { /* the choice lasts for this film */ } };
const time = (s: number) => s < 60 ? `${Math.max(1, Math.round(s))} s` : `${Math.floor(s / 60)} min ${Math.round(s % 60)} s`;
/** One click makes one finished film. Everything else is under Advanced. */
export function ExportDialog() {
  const p = useStore(s => s.project), sc = useStore(s => curScene(s)), t = useStore(s => s.t), area = useStore(s => s.range), was = useRef(prefs()).current;
  const [res, setRes] = useState(was.res ?? '1080'), [fps, setFps] = useState(String(p.fps)), [q, setQ] = useState<Q>(was.q ?? 'high'), [range, setRange] = useState<'film' | 'scene' | 'area'>('film'), [burn, setBurn] = useState(was.burn ?? true), [can, setCan] = useState<Can | null>(null), [fmt, setFmt] = useState<Format>('mp4'), [notes, setNotes] = useState<string[] | null>(null), [more, setMore] = useState(false);
  const [run, setRun] = useState<Omit<Progress, 'preview'> | null>(null), [checking, setChecking] = useState(false), [done, setDone] = useState<{ blob: Blob | null; name: string; url: string; seconds: number; frames: number; files: number; bytes: number; report: Report | null } | null>(null), [err, setErr] = useState<{ text: string; map: boolean } | null>(null), stop = useRef<AbortController | null>(null), pv = useRef<HTMLCanvasElement>(null), box = useRef<HTMLDialogElement>(null), sounds = playing(p);
  const size = outSize(p, +res), idx = p.scenes.indexOf(sc), scenes = range === 'film' ? p.scenes.map((_, i) => i) : [idx], dur = range === 'film' ? filmDur(p) : range === 'area' && area ? area[1] - area[0] : sc.dur;
  const lines = credits(scenes.map(i => p.scenes[i].look), p.hd && net.hd, { regions: scenes.some(i => p.scenes[i].layers.some(l => l.type === 'highlight' && l.place.startsWith('MA-'))) }), credit = lines.join(' · ');
  useEffect(() => { box.current!.showModal(); return () => { stop.current?.abort(); }; }, []);
  useEffect(() => { keep({ res, q, burn }); }, [res, q, burn]);
  useEffect(() => { let on = true; bestFormat(size.w, size.h).then(c => { if (!on) return; setCan(c); if (!c.mp4 && fmt === 'mp4') setFmt('webm'); }); return () => { on = false; }; }, [size.w, size.h]);
  useEffect(() => { let on = true; setNotes(null); (async () => { const web = await fetch('https://tiles.openfreemap.org/planet', { signal: AbortSignal.timeout(6000) }).then(r => r.ok, () => false), n = await preflight(p, scenes, web); if (on) setNotes(n); })(); return () => { on = false; }; }, [range]);
  useEffect(() => () => { if (done) URL.revokeObjectURL(done.url); }, [done]);
  const many = fmt === 'png' || fmt === 'layers', ext = fmt === 'mp4' ? 'mp4' : many ? 'zip' : 'webm', clear = fmt === 'alpha' || fmt === 'png';
  const start = async (folder = false, builtin = false) => {
    setErr(null); setDone(null); const base = `${slug(range === 'film' ? p.name : sc.name)}-${res}p${fmt === 'layers' ? '-layers' : clear ? '-clear' : ''}`, name = `${base}.${ext}`; let file: FileSystemWritableFileStream | undefined, handle: any, sink = many ? zipSink() : undefined;
    if (folder) { try { const root = await (window as any).showDirectoryPicker({ mode: 'readwrite' }); sink = folderSink(await root.getDirectoryHandle(base, { create: true })); } catch { return; } }
    // long or large films go straight to disk so they never have to fit in memory
    const sp = (window as any).showSaveFilePicker; if (!many && sp && !isHosted() && dur * +fps * size.w * size.h > 6e9) { try { handle = await sp({ suggestedName: name, types: [{ accept: { [ext === 'mp4' ? 'video/mp4' : 'video/webm']: ['.' + ext] } }] }); file = await handle.createWritable(); } catch { return; } }
    const ac = stop.current = new AbortController(); setRun({ frame: 0, total: Math.round(dur * +fps), left: 0, late: 0 }); set({ playing: false }); let shown = 0;
    try {
      const r = await exportFilm(builtin ? { ...p, hd: false } : p, { height: +res, fps: +fps, quality: q, format: fmt, scenes, ...(range === 'area' && area ? { area } : {}), credit: burn ? credit : '', sources: credit }, x => { const n = performance.now(); if (n - shown < 200 && x.frame < x.total) return; shown = n; setRun({ frame: x.frame, total: x.total, left: x.left, late: x.late }); const c = pv.current; if (c) { const g = c.getContext('2d')!; g.clearRect(0, 0, c.width, c.height); g.drawImage(x.preview, 0, 0, c.width, c.height); } }, ac.signal, file, sink);
      const film: Blob | null = many ? null : r.blob ?? await handle?.getFile?.() ?? null; let report: Report | null = null;
      if (film) { setChecking(true); report = await checkFilm(film, { w: r.w, h: r.h, fps: +fps, frames: r.frames, sound: r.sound, marks: r.marks }).catch(e => ({ ok: false, codec: '', sound: '', w: r.w, h: r.h, frames: 0, fps: +fps, seconds: 0, soundSeconds: 0, bytes: film.size, looked: 0, problems: [`The finished file could not be read back: ${e?.message ?? e}`] })); }
      setDone({ ...r, bytes: film?.size ?? r.bytes, name, url: film ? URL.createObjectURL(film) : '', report });
    } catch (e: any) { if (e?.name !== 'AbortError') setErr({ text: e?.message || 'The export stopped for an unknown reason.', map: e instanceof MissingMap }); } setChecking(false); setRun(null);
  };
  const save = async () => { try { await download(done!.name, done!.blob!); } catch (e: any) { toast(e?.message || 'The file was not saved.'); } };
  const still = async () => { try { await download(`${slug(sc.name)}-${t.toFixed(1)}s.png`, await exportStill(p, idx, t, +res, burn ? credit : '')); } catch (e: any) { toast(e?.message || 'The frame was not saved.'); } };
  const mb = (bitrate(size.w, size.h, +fps, q) + (sounds.length ? SOUND_RATE : 0)) * dur / 8e6, r = done?.report, none = can && !can.mp4 && !can.webm;
  return <dialog ref={box} className="dlg export" onCancel={e => { if (run) e.preventDefault(); }} onClose={() => set({ dialog: null })}>
    <header><h2>{checking ? 'Checking the film' : run ? 'Making your film' : done ? 'Your film is ready' : 'Export Video'}</h2>{!run && <button className="ico" aria-label="Close" onClick={() => box.current!.close()}><X size={16} /></button>}</header>
    {run ? <div className="running"><canvas ref={pv} width={480} height={Math.round(480 * size.h / size.w)} style={size.h > size.w ? { width: 'auto', height: 300 } : {}} /><progress value={checking ? undefined : run.frame} max={run.total} /><p>{checking ? 'Reading the finished file back and comparing it with the picture.' : <><b>{Math.round(run.frame / run.total * 100)}%</b> Frame {run.frame} of {run.total}{run.frame > 5 && `, about ${time(run.left)} left`}</>}</p><small>You can use other tabs while this runs. Keep this one open.</small><button className="quiet" onClick={() => stop.current?.abort()}>Cancel</button></div>
      : done ? <div className="running">{done.url && <video src={done.url} controls autoPlay loop muted={!r?.sound} playsInline style={size.h > size.w ? { height: 340 } : {}} />}
        {r ? <><p className="facts">{r.codec} {r.w} × {r.h}, {r.fps} fps, {r.frames} frames, {r.seconds.toFixed(2)} s, {r.sound ? `${r.sound} sound` : 'no sound'}, {(r.bytes / 1e6).toFixed(1)} MB</p>{r.ok ? <p className="okline">Read back and compared at {r.looked} moments. The file is whole.</p> : <ul className="warn">{r.problems.map(x => <li key={x}>{x}</li>)}</ul>}</> : <p>{done.frames} frames in {time(done.seconds)}{`, ${done.files > 1 ? `${done.files} files, ` : ''}${done.bytes ? (done.bytes / 1e6).toFixed(1) + ' MB' : ''}`}.</p>}
        {done.blob ? <button className="gold" onClick={save}>Download {done.name}</button> : <p>Saved where you chose.</p>}<button className="quiet" onClick={() => setDone(null)}>Export another version</button></div>
        : <><div className="opts">
          <div className="row"><span>Size</span><Seg label="Resolution" v={res} opts={[['1080', '1080p'], ['1440', '2K'], ['2160', '4K'], ['720', '720p']]} on={setRes} /></div>
          <p className="facts">{ext.toUpperCase()}, {size.w} × {size.h}, {fps} frames a second, {dur.toFixed(1)} s, {many ? '' : `up to ${mb < 10 ? mb.toFixed(1) : Math.round(mb)} MB, `}{many ? '' : sounds.length ? `${sounds.length} ${sounds.length === 1 ? 'sound' : 'sounds'} mixed in` : 'no sound in this film'}</p>
          <button className="morebtn" aria-expanded={more} onClick={() => setMore(!more)}><ChevronDown size={13} style={{ transform: more ? '' : 'rotate(-90deg)' }} />Advanced</button>
          {more && <div className="moreopts">
            <div className="row"><span>What</span><Seg label="Range" v={range} opts={[['film', `Whole film, ${filmDur(p).toFixed(1)} s`], ['scene', `This scene, ${sc.dur.toFixed(1)} s`], ...(area ? [['area', `Work area, ${(area[1] - area[0]).toFixed(1)} s`] as any] : [])]} on={setRange} /></div>
            <div className="row"><span>Frame rate</span><Seg label="Frame rate" v={fps} opts={[['24', '24'], ['25', '25'], ['30', '30'], ['50', '50'], ['60', '60']]} on={setFps} /></div>
            <div className="row"><span>Quality</span><Seg label="Quality" v={q} opts={[['good', 'Smaller file'], ['high', 'High'], ['max', 'For editing']]} on={setQ} /></div>
            <Pick label="Format" v={fmt} opts={[...(can?.mp4 ? [['mp4', 'MP4 film']] : []), ...(can?.webm ? [['webm', 'WebM film']] : []), ...(can?.alpha ? [['alpha', 'WebM, clear background']] : []), ['png', 'PNG pictures, clear background'], ...(can?.mp4 ? [['layers', 'Separate layers']] : [])] as [string, string][]} on={v => setFmt(v as Format)} />
            {fmt === 'layers' && <p className="note">The map as an MP4, and routes, vehicles, labels, highlights and markers each as a folder of clear PNG pictures. Sounds are not included.</p>}{clear && <p className="note">Only your elements, without the map. {fmt === 'alpha' ? 'Good for web pages and OBS. Premiere does not read clear WebM files.' : 'Premiere, After Effects and DaVinci Resolve all read these.'}</p>}
            {!clear && <Toggle label="Print map credits in the corner" note="The map sources ask to be credited. Turn this off only if you credit them in your titles or description." v={burn} on={setBurn} />}
            <div className="credit"><p>{credit}</p><button className="ico" aria-label="Copy credits" onClick={() => navigator.clipboard.writeText('Map data: ' + credit).then(() => toast('Credits copied.'), () => toast('Copying was blocked by the browser.'))}><Copy size={14} /></button></div>
            <button className="quiet" onClick={still}>Save this frame as PNG</button></div>}
          {!!notes?.length && <div className="checks"><b>Check before you export</b><ul>{notes.map(n => <li key={n}>{n}</li>)}</ul></div>}
          {none && <p className="warn">This browser cannot encode video at this size. Try 1080p, or use an up-to-date Chrome or Edge.</p>}{can && !can.mp4 && can.webm && <p className="warn">This browser has no H.264 encoder, so it cannot make an MP4. It can make a WebM film, which Premiere does not open. Chrome and Edge on Windows and Mac make MP4.</p>}
          {err && <div className="checks bad" role="alert"><b>The export stopped</b><p>{err.text}{err.map ? ' Check the connection and try again, or use the map pictures that come with the app, which are softer up close.' : ''}</p><div><button className="quiet" onClick={() => start()}>Try again</button>{err.map && <button className="quiet" onClick={() => start(false, true)}>Use the built-in map</button>}</div></div>}
        </div><footer><small>{can?.hard && !many ? 'Uses the video encoder of your graphics card' : 'Made on this computer, nothing is uploaded'}</small>{many && 'showDirectoryPicker' in window && <button className="quiet" onClick={() => start(true)}>Into a folder</button>}<button className="gold" disabled={!can || (many ? false : !!none)} onClick={() => start()}>{many ? 'Export to a zip' : fmt === 'webm' || fmt === 'alpha' ? 'Export WebM' : 'Export MP4'}</button></footer></>}
  </dialog>;
}
