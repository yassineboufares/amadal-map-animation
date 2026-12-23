import { useEffect, useRef, useState } from 'react';
import { Copy, X } from 'lucide-react';
import { bestFormat, exportFilm, exportStill, outSize, preflight, type Format, type Progress } from '../engine/exporter';
import { net } from '../engine/pack';
import { folderSink, zipSink } from '../engine/zip';
import { credits } from '../engine/style';
import { download, isHosted, slug } from '../engine/storage';
import { Pick, Seg, Toggle } from './bits';
import { curScene, filmDur, set, toast, useStore } from './store';

const time = (s: number) => s < 60 ? `${Math.max(1, Math.round(s))} s` : `${Math.floor(s / 60)} min ${Math.round(s % 60)} s`;
export function ExportDialog() {
  const p = useStore(s => s.project), sc = useStore(s => curScene(s)), t = useStore(s => s.t), area = useStore(s => s.range), [res, setRes] = useState('1080'), [fps, setFps] = useState(String(p.fps)), [q, setQ] = useState<'good' | 'high' | 'max'>('high'), [range, setRange] = useState<'film' | 'scene' | 'area'>('film'), [burn, setBurn] = useState(true), [can, setCan] = useState<{ mp4: boolean; webm: boolean; alpha: boolean } | null>(null), [fmt, setFmt] = useState<Format>('mp4'), [notes, setNotes] = useState<string[] | null>(null);
  const [run, setRun] = useState<Omit<Progress, 'preview'> | null>(null), [done, setDone] = useState<{ blob: Blob | null; name: string; url: string; late: number; seconds: number; frames: number; files: number; bytes: number } | null>(null), [err, setErr] = useState(''), stop = useRef<AbortController | null>(null), pv = useRef<HTMLCanvasElement>(null), box = useRef<HTMLDialogElement>(null);
  const size = outSize(p, +res), idx = p.scenes.indexOf(sc), scenes = range === 'film' ? p.scenes.map((_, i) => i) : [idx], dur = range === 'film' ? filmDur(p) : range === 'area' && area ? area[1] - area[0] : sc.dur;
  const lines = credits(scenes.map(i => p.scenes[i].look), p.hd && net.hd, { regions: scenes.some(i => p.scenes[i].layers.some(l => l.type === 'highlight' && l.place.startsWith('MA-'))) }), credit = lines.join(' · ');
  useEffect(() => { box.current!.showModal(); return () => { stop.current?.abort(); }; }, []);
  useEffect(() => { let on = true; bestFormat(size.w, size.h).then(c => { if (!on) return; setCan(c); if (!c.mp4 && c.webm) setFmt('webm'); else if (c.mp4 && !c.webm) setFmt('mp4'); }); return () => { on = false; }; }, [size.w, size.h]);
  useEffect(() => { let on = true; setNotes(null); (async () => { const web = await fetch('https://tiles.openfreemap.org/planet', { signal: AbortSignal.timeout(6000) }).then(r => r.ok, () => false), n = await preflight(p, scenes, web); if (on) setNotes(n); })(); return () => { on = false; }; }, [range]);
  useEffect(() => () => { if (done) URL.revokeObjectURL(done.url); }, [done]);
  const many = fmt === 'png' || fmt === 'layers', ext = fmt === 'mp4' ? 'mp4' : many ? 'zip' : 'webm', clear = fmt === 'alpha' || fmt === 'png';
  const start = async (folder = false) => {
    setErr(''); setDone(null); const base = `${slug(range === 'film' ? p.name : sc.name)}-${res}p${fmt === 'layers' ? '-layers' : clear ? '-clear' : ''}`, name = `${base}.${ext}`; let file: FileSystemWritableFileStream | undefined, sink = many ? zipSink() : undefined;
    if (folder) { try { const root = await (window as any).showDirectoryPicker({ mode: 'readwrite' }); sink = folderSink(await root.getDirectoryHandle(base, { create: true })); } catch { return; } }
    // long or large films go straight to disk so they never have to fit in memory
    const sp = (window as any).showSaveFilePicker; if (!many && sp && !isHosted() && dur * +fps * size.w * size.h > 6e9) { try { file = await (await sp({ suggestedName: name, types: [{ accept: { [ext === 'mp4' ? 'video/mp4' : 'video/webm']: ['.' + ext] } }] })).createWritable(); } catch { return; } }
    const ac = stop.current = new AbortController(); setRun({ frame: 0, total: Math.round(dur * +fps), left: 0, late: 0 }); set({ playing: false }); let shown = 0;
    try {
      const r = await exportFilm(p, { height: +res, fps: +fps, quality: q, format: fmt, scenes, ...(range === 'area' && area ? { area } : {}), credit: burn ? credit : '', sources: credit }, x => { const n = performance.now(); if (n - shown < 200 && x.frame < x.total) return; shown = n; setRun({ frame: x.frame, total: x.total, left: x.left, late: x.late }); const c = pv.current; if (c) { const g = c.getContext('2d')!; g.clearRect(0, 0, c.width, c.height); g.drawImage(x.preview, 0, 0, c.width, c.height); } }, ac.signal, file, sink);
      setDone({ ...r, name, url: r.blob && !many ? URL.createObjectURL(r.blob) : '' });
    } catch (e: any) { if (e?.name !== 'AbortError') setErr(`The export stopped: ${e?.message || 'unknown error'}`); } setRun(null);
  };
  const save = async () => { try { await download(done!.name, done!.blob!); } catch (e: any) { setErr(e?.message || 'The file was not saved.'); } };
  const still = async () => { try { await download(`${slug(sc.name)}-${t.toFixed(1)}s.png`, await exportStill(p, idx, t, +res, burn ? credit : '')); } catch (e: any) { toast(e?.message || 'The frame was not saved.'); } };
  return <dialog ref={box} className="dlg" onCancel={e => { if (run) e.preventDefault(); }} onClose={() => set({ dialog: null })}>
    <header><h2>{run ? 'Rendering' : done ? 'Your film is ready' : 'Export'}</h2>{!run && <button className="ico" aria-label="Close" onClick={() => box.current!.close()}><X size={16} /></button>}</header>
    {run ? <div className="running"><canvas ref={pv} width={480} height={Math.round(480 * size.h / size.w)} style={size.h > size.w ? { width: 'auto', height: 300 } : {}} /><progress value={run.frame} max={run.total} /><p><b>{Math.round(run.frame / run.total * 100)}%</b> Frame {run.frame} of {run.total}{run.frame > 5 && `, about ${time(run.left)} left`}</p><small>You can use other tabs while this runs. Keep this one open.</small><button className="quiet" onClick={() => stop.current?.abort()}>Cancel</button></div>
      : done ? <div className="running">{done.url && <video src={done.url} controls autoPlay loop muted playsInline style={size.h > size.w ? { height: 340 } : {}} />}<p>{done.frames} frames in {time(done.seconds)}{`, ${done.files > 1 ? `${done.files} files, ` : ''}${done.bytes ? (done.bytes / 1e6).toFixed(1) + ' MB' : ''}`}{done.blob ? '' : ', saved where you chose'}.</p>{done.late > 0 && <p className="warn">{done.late} frames were drawn before all map imagery arrived, so they may look soft. A second export usually fixes this because the imagery is now stored.</p>}{done.blob && <button className="gold" onClick={save}>Save {done.name}</button>}<button className="quiet" onClick={() => setDone(null)}>Export another version</button></div>
        : <><div className="opts">
          <div className="row"><span>What</span><Seg label="Range" v={range} opts={[['film', `Whole film, ${filmDur(p).toFixed(1)} s`], ['scene', `This scene, ${sc.dur.toFixed(1)} s`], ...(area ? [['area', `Work area, ${(area[1] - area[0]).toFixed(1)} s`] as any] : [])]} on={setRange} /></div>
          <div className="row"><span>Size</span><Seg label="Resolution" v={res} opts={[['720', '720p'], ['1080', '1080p'], ['1440', '1440p'], ['2160', '4K']]} on={setRes} /></div>
          <div className="row"><span>Frame rate</span><Seg label="Frame rate" v={fps} opts={[['24', '24'], ['25', '25'], ['30', '30'], ['50', '50'], ['60', '60']]} on={setFps} /></div>
          <div className="row"><span>Quality</span><Seg label="Quality" v={q} opts={[['good', 'Smaller file'], ['high', 'High'], ['max', 'For editing']]} on={setQ} /></div>
          <Pick label="Format" v={fmt} opts={[...(can?.mp4 ? [['mp4', 'MP4 film']] : []), ...(can?.webm ? [['webm', 'WebM film']] : []), ...(can?.alpha ? [['alpha', 'WebM, clear background']] : []), ['png', 'PNG pictures, clear background'], ...(can?.mp4 ? [['layers', 'Separate layers for Premiere']] : [])] as [string, string][]} on={v => setFmt(v as Format)} />
          {fmt === 'layers' && <p className="note">The map as an MP4, and routes, vehicles, labels, highlights and markers each as a folder of clear PNG pictures. They line up exactly.</p>}{clear && <p className="note">Only your elements, without the map. {fmt === 'alpha' ? 'Good for web pages and OBS. Premiere does not read clear WebM files, so choose PNG pictures for it.' : 'Premiere, After Effects and DaVinci Resolve all read these.'}</p>}
          {!clear && <Toggle label="Print map credits in the corner" note="The map sources ask to be credited. Turn this off if you credit them in your titles or description." v={burn} on={setBurn} />}
          <div className="credit"><p>{credit}</p><button className="ico" aria-label="Copy credits" onClick={() => navigator.clipboard.writeText('Map data: ' + credit).then(() => toast('Credits copied.'), () => toast('Copying was blocked by the browser.'))}><Copy size={14} /></button></div>
          {!!notes?.length && <div className="checks"><b>Check before you render</b><ul>{notes.map(n => <li key={n}>{n}</li>)}</ul></div>}{notes && !notes.length && <p className="okline">Roads, borders and pictures are ready.</p>}{can && !can.mp4 && !can.webm && <p className="warn">This browser cannot encode video at this size. Try 1080p, or use an up-to-date Chrome or Edge.</p>}{can && !can.mp4 && can.webm && <p className="warn">This browser cannot write H.264 here, so the film will be a WebM file.</p>}{err && <p className="warn" role="alert">{err}</p>}
        </div><footer><small>{size.w} × {size.h}, {Math.round(dur * +fps)} frames, rendered on this computer</small>{many && 'showDirectoryPicker' in window && <button className="quiet" onClick={() => start(true)}>Render to a folder</button>}<button className="quiet" onClick={still}>Save this frame as PNG</button><button className="gold" disabled={!many && (!can || (!can.mp4 && !can.webm))} onClick={() => start()}>{many ? 'Render to a zip' : 'Render film'}</button></footer></>}
  </dialog>;
}
