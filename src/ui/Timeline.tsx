import { useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronFirst, ChevronLast, Copy, Eye, EyeOff, Pause, Play, Plus, Repeat, Spline, StepBack, StepForward, Trash2, ZoomIn, ZoomOut } from 'lucide-react';
import { angle, keyTimes, samplePos, sampleNum } from '../engine/camera';
import { CHANNELS, CHANNEL_NAME, clamp, type CameraTracks, type Channel } from '../engine/types';
import { Lozenge, clock, drag, useSize } from './bits';
import { setDur } from './Inspector';
import { curScene, delScene, dupScene, editLayer, editScene, filmDur, get, goScene, moveScene, play, seek, set, stepKey, useStore, type KeySel } from './store';

const LABEL = 162;   // name column plus a little room for a keyframe at zero
export function Timeline() {
  const s = useStore(), sc = curScene(s), fps = s.project.fps, [ref, size] = useSize<HTMLDivElement>(), pps = Math.max(8, (size.w - LABEL - 28) / sc.dur) * s.tlZoom, X = (t: number) => t * pps, wide = LABEL + X(sc.dur) + 28;
  const step = [.1, .25, .5, 1, 2, 5, 10, 30].find(x => x * pps > 56) ?? 60, ticks = Array.from({ length: Math.floor(sc.dur / step) + 1 }, (_, i) => i * step), snap = (t: number) => Math.round(t * fps) / fps;
  // times worth snapping to: playhead, scene ends, keyframes and other layers
  const near = (t: number, not: string[] = []) => { const c = [0, sc.dur, get().t, ...keyTimes(sc.cam), ...sc.layers.filter(l => !not.includes(l.id)).flatMap(l => [l.start, l.start + l.dur])], b = c.reduce((a, x) => Math.abs(x - t) < Math.abs(a - t) ? x : a, Infinity); return Math.abs(b - t) * pps < 6 ? b : snap(t); };
  const scrub = (e: React.PointerEvent) => { const r = ref.get()!.getBoundingClientRect(), at = (x: number) => seek((x - r.left + ref.get()!.scrollLeft - LABEL) / pps); play(false); at(e.clientX); drag(e, (_, __, v) => at(v.clientX)); };
  useEffect(() => { const el = ref.get()!; if (!s.playing) return; const x = LABEL + X(s.t); if (x > el.scrollLeft + el.clientWidth - 40 || x < el.scrollLeft + LABEL) el.scrollLeft = x - LABEL - 40; }, [s.t, s.playing]);
  const dragKeys = (e: React.PointerEvent, ks: KeySel[], t0: number) => {
    e.stopPropagation(); const cur = get().keys, has = ks.every(k => cur.some(q => q.id === k.id)), sel = e.shiftKey ? (has ? cur.filter(q => !ks.some(k => k.id === q.id)) : [...cur, ...ks]) : has ? cur : ks; set({ keys: sel, sel: { kind: 'camera' } }); const orig = new Map<string, number>(); sel.forEach(k => { const q = (sc.cam[k.ch].keys as any[]).find(x => x.id === k.id); if (q) orig.set(k.id, q.t); });
    drag(e, dx => { const d = near(t0 + dx / pps) - t0; editScene(x => { for (const k of sel) { const tr = x.cam[k.ch].keys as any[], q = tr.find(y => y.id === k.id); if (q) q.t = clamp(orig.get(k.id)! + d, 0, x.dur); } for (const ch of CHANNELS) (x.cam[ch].keys as any[]).sort((a, b) => a.t - b.t); }, 'kdrag'); }, moved => { if (!moved) seek(t0); });
  };
  const bar = (e: React.PointerEvent, id: string, mode: 'move' | 'l' | 'r') => {
    e.stopPropagation(); set({ sel: { kind: 'layer', id }, keys: [] }); const l = sc.layers.find(x => x.id === id)!, a = l.start, d = l.dur;
    drag(e, dx => { const q = dx / pps; editLayer(id, x => { if (mode === 'move') { let n = near(a + q, [id]); const r = near(a + q + d, [id]); if (Math.abs(r - (a + q + d)) < Math.abs(n - (a + q)) - 1e-6) n = r - d; x.start = clamp(n, 0, sc.dur - Math.min(d, .2)); } else if (mode === 'l') { const n = clamp(near(a + q, [id]), 0, a + d - .2); x.start = n; x.dur = a + d - n; } else x.dur = Math.max(.2, near(a + d + q, [id]) - a); }, 'bar' + mode); });
  };
  const camRow = (ks: { t: number; ks: KeySel[] }[], ch?: Channel) => <>{ks.map((k, i) => i < ks.length - 1 && <i key={'s' + i} className="span" style={{ left: X(k.t), width: X(ks[i + 1].t - k.t) }} />)}{ks.map(k => { const on = k.ks.every(q => s.keys.some(z => z.id === q.id)); return <button key={k.ks[0].id} className={'key' + (on ? ' on' : '')} style={{ left: X(k.t) }} aria-label={`${ch ? CHANNEL_NAME[ch] : 'Camera'} keyframe at ${k.t.toFixed(2)} seconds`} onPointerDown={e => dragKeys(e, k.ks, k.t)} onKeyDown={e => { if (e.key === 'Enter') { set({ keys: k.ks, sel: { kind: 'camera' } }); seek(k.t); } }}><Lozenge on={on} s={13} /></button>; })}</>;
  const all = keyTimes(sc.cam).map(t => ({ t, ks: CHANNELS.flatMap(ch => (sc.cam[ch].keys as any[]).filter(k => Math.abs(k.t - t) < 1e-3).map(k => ({ ch, id: k.id }))) }));
  return <section className="panel time" aria-label="Timeline">
    <Strip />
    <div className="transport">
      <div><button className="ico" title="Previous keyframe ([)" aria-label="Previous keyframe" onClick={() => stepKey(-1)}><StepBack size={15} /></button><button className="ico" aria-label="Go to start" title="Start (Home)" onClick={() => seek(0)}><ChevronFirst size={17} /></button><button className="playb" aria-label={s.playing ? 'Pause' : 'Play'} title="Play or pause (Space)" onClick={() => play()}>{s.playing ? <Pause size={17} fill="currentColor" strokeWidth={0} /> : <Play size={17} fill="currentColor" strokeWidth={0} />}</button><button className="ico" aria-label="Go to end" title="End" onClick={() => seek(sc.dur)}><ChevronLast size={17} /></button><button className="ico" title="Next keyframe (])" aria-label="Next keyframe" onClick={() => stepKey(1)}><StepForward size={15} /></button><button className={'ico' + (s.loop ? ' on' : '')} aria-pressed={s.loop} title="Loop" aria-label="Loop" onClick={() => set({ loop: !s.loop })}><Repeat size={14} /></button></div>
      <output className="tc"><b>{clock(s.t, fps)}</b> / {clock(sc.dur, fps)}</output>
      {s.project.scenes.length > 1 && <button className={'filmb' + (s.playFilm ? ' on' : '')} aria-pressed={s.playFilm} onClick={() => set({ playFilm: !s.playFilm })}>Play whole film</button>}
      <span className="sp" />
      <button className={'filmb' + (s.graph ? ' on' : '')} aria-pressed={s.graph} onClick={() => set({ graph: !s.graph })}><Spline size={14} /> Graph</button>
      <button className="ico" aria-label="Zoom timeline out" onClick={() => set({ tlZoom: Math.max(1, s.tlZoom / 1.5) })}><ZoomOut size={15} /></button><button className="ico" aria-label="Zoom timeline in" onClick={() => set({ tlZoom: Math.min(12, s.tlZoom * 1.5) })}><ZoomIn size={15} /></button>
    </div>
    {s.graph ? <Graph /> : <div className="tracks" ref={ref} onWheel={e => { if (e.ctrlKey || e.metaKey) set({ tlZoom: clamp(s.tlZoom * (e.deltaY < 0 ? 1.2 : 1 / 1.2), 1, 12) }); }}>
      <div className="inner" style={{ width: wide }}>
        <div className="ruler" onPointerDown={scrub}><span className="lab" onPointerDown={e => e.stopPropagation()} />{ticks.map(t => <i key={t} style={{ left: LABEL + X(t) }}>{t % 1 ? t.toFixed(step < .5 ? 2 : 1) : t}</i>)}<button className="endh" style={{ left: LABEL + X(sc.dur) }} title="Drag to change the scene length" aria-label="Scene end" onPointerDown={e => { e.stopPropagation(); const d0 = sc.dur; drag(e, dx => setDur(clamp(snap(d0 + dx / pps), .5, 600))); }} /></div>
        <div className="trk cam"><span className="lab"><button className="ico" aria-expanded={s.expanded} aria-label="Show each camera property" onClick={() => set({ expanded: !s.expanded })}><ChevronDown size={13} style={{ transform: s.expanded ? '' : 'rotate(-90deg)' }} /></button><button className={'nm' + (s.sel.kind === 'camera' ? ' on' : '')} onClick={() => set({ sel: { kind: 'camera' }, keys: [] })}>Camera</button></span><div className="lane" onPointerDown={scrub}>{all.length ? camRow(all) : <em>Frame a shot, then press K to set the first keyframe</em>}</div></div>
        {s.expanded && CHANNELS.map(ch => <div className="trk sub" key={ch}><span className="lab"><button className="nm" onClick={() => set({ sel: { kind: 'camera' }, graphCh: ch, keys: (sc.cam[ch].keys as any[]).map(k => ({ ch, id: k.id })) })}>{CHANNEL_NAME[ch]}</button></span><div className="lane" onPointerDown={scrub}>{camRow((sc.cam[ch].keys as any[]).map(k => ({ t: k.t, ks: [{ ch, id: k.id }] })), ch)}</div></div>)}
        {sc.layers.map(l => { const on = s.sel.kind === 'layer' && s.sel.id === l.id; return <div className={'trk' + (l.hidden ? ' off' : '')} key={l.id}><span className="lab"><button className="ico" aria-label={l.hidden ? 'Show' : 'Hide'} onClick={() => editLayer(l.id, x => { x.hidden = !x.hidden; })}>{l.hidden ? <EyeOff size={12} /> : <Eye size={12} />}</button><button className={'nm' + (on ? ' on' : '')} title={l.name} onClick={() => set({ sel: { kind: 'layer', id: l.id }, keys: [] })}>{l.name}</button></span><div className="lane" onPointerDown={scrub}>
          <div className={`bar ${l.type}` + (on ? ' on' : '')} style={{ left: X(l.start), width: Math.max(6, X(Math.min(l.dur, sc.dur - l.start))), '--c': l.color } as any} onPointerDown={e => bar(e, l.id, 'move')}>{l.inAnim !== 'none' && <i className="ramp" style={{ width: X(Math.min(l.inDur, l.dur)) }} />}{l.outAnim !== 'none' && <i className="ramp out" style={{ width: X(Math.min(l.outDur, l.dur)) }} />}<b className="gl" onPointerDown={e => bar(e, l.id, 'l')} /><b className="gr" onPointerDown={e => bar(e, l.id, 'r')} /></div></div></div>; })}
        <div className="head-line" style={{ left: LABEL + X(s.t) }}><span onPointerDown={scrub} /></div>
      </div></div>}
  </section>;
}
const TR = { cut: 'Cut', move: 'Camera move', dissolve: 'Dissolve', dip: 'Dip to dark' };
function Strip() {
  const p = useStore(s => s.project), id = useStore(s => s.sceneId), sel = useStore(s => s.sel.kind), [over, setOver] = useState(-1), from = useRef('');
  return <div className="strip"><div className="cards">{p.scenes.map((s, i) => <div key={s.id} className="cardw">
    {i > 0 && <button className={'trans ' + s.trans.kind} title={`${TR[s.trans.kind]}${s.trans.kind === 'cut' ? '' : `, ${s.trans.dur.toFixed(1)} s`}. Click to change.`} aria-label={`Transition: ${TR[s.trans.kind]}`} onClick={() => { goScene(s.id); set({ sel: { kind: 'scene' } }); }}><Trans k={s.trans.kind} /></button>}
    <div className={'card' + (s.id === id ? ' on' : '') + (over === i ? ' over' : '')} draggable onDragStart={e => { from.current = s.id; e.dataTransfer.effectAllowed = 'move'; }} onDragOver={e => { if (from.current) { e.preventDefault(); setOver(i); } }} onDragLeave={() => setOver(-1)} onDragEnd={() => { from.current = ''; setOver(-1); }} onDrop={e => { e.preventDefault(); if (from.current && from.current !== s.id) moveScene(from.current, i); from.current = ''; setOver(-1); }}>
      <button className="cbody" aria-current={s.id === id} onClick={() => { if (s.id !== id) goScene(s.id); set({ sel: { kind: 'scene' }, keys: [] }); }}>{s.thumb ? <img src={s.thumb} alt="" draggable={false} /> : <span className="noimg" />}<span><b>{s.name}</b><small>{s.dur.toFixed(1)} s</small></span></button>
      {s.id === id && sel === 'scene' && <span className="cacts"><button className="ico" aria-label="Duplicate scene" title="Duplicate" onClick={() => dupScene(s.id)}><Copy size={12} /></button><button className="ico" aria-label="Delete scene" title="Delete" onClick={() => delScene(s.id)}><Trash2 size={12} /></button></span>}
    </div></div>)}
    <button className="addsc" onClick={() => set({ screen: 'start' })}><Plus size={15} /> Scene</button></div>
    <small className="total">{p.scenes.length} {p.scenes.length === 1 ? 'scene' : 'scenes'}, {filmDur(p).toFixed(1)} s</small></div>;
}
const Trans = ({ k }: { k: string }) => <svg width="18" height="12" viewBox="0 0 18 12" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true">{k === 'cut' ? <path d="M9 1v10" /> : k === 'move' ? <path d="M1.5 10C5 10 5 2 9 2s4 8 7.5 8M13.5 7.5l3 2.5-3 2" /> : k === 'dissolve' ? <path d="M1.5 2 16.5 10M1.5 10 16.5 2" /> : <path d="M1.5 2 9 10 16.5 2" />}</svg>;

// ---------- graph editor
function Graph() {
  const s = useStore(), sc = curScene(s), ch = s.graphCh, tr = sc.cam[ch], [ref, z] = useSize<HTMLDivElement>(), W = Math.max(100, z.w), H = Math.max(80, z.h), P = { l: 52, r: 20, t: 14, b: 22 };
  const val = (t: number) => ch === 'pos' ? travelled(sc.cam, t) : sampleNum(tr as any, t), ks = (tr.keys as any[]).map(k => ({ ...k, y: ch === 'pos' ? travelled(sc.cam, k.t) : k.v }));
  let lo = Infinity, hi = -Infinity; const N = 160, line = Array.from({ length: N + 1 }, (_, i) => { const v = val(i / N * sc.dur); lo = Math.min(lo, v); hi = Math.max(hi, v); return v; }); ks.forEach(k => { lo = Math.min(lo, k.y); hi = Math.max(hi, k.y); }); if (hi - lo < 1e-3) { lo -= 1; hi += 1; } const pad = (hi - lo) * .12; lo -= pad; hi += pad;
  const X = (t: number) => P.l + t / sc.dur * (W - P.l - P.r), Y = (v: number) => P.t + (hi - v) / (hi - lo) * (H - P.t - P.b), sx = sc.dur / (W - P.l - P.r), sy = (hi - lo) / (H - P.t - P.b), unit = ch === 'pos' ? ' km' : ch === 'zoom' ? '' : '°';
  const linked = ch === 'pos' && sc.cam.linkPan;
  const scrub = (e: React.PointerEvent) => { const r = ref.get()!.getBoundingClientRect(), at = (x: number) => seek((x - r.left - P.l) * sx); at(e.clientX); drag(e, (_, __, v) => at(v.clientX)); };
  const kd = (e: React.PointerEvent, k: any) => { e.stopPropagation(); set({ keys: [{ ch, id: k.id }], sel: { kind: 'camera' } }); const t0 = k.t, v0 = k.v; drag(e, (dx, dy) => editScene(x => { const a = x.cam[ch].keys as any[], q = a.find(y => y.id === k.id), i = a.indexOf(q); q.t = clamp(Math.round((t0 + dx * sx) * s.project.fps) / s.project.fps, i ? a[i - 1].t + .04 : 0, a[i + 1] ? a[i + 1].t - .04 : x.dur); if (ch !== 'pos') { q.v = v0 - dy * sy; if (ch === 'pitch') q.v = clamp(q.v, 0, 85); if (ch === 'zoom') q.v = clamp(q.v, .3, 17); } }, 'gkey'), m => { if (!m) seek(t0); }); };
  const hd = (e: React.PointerEvent, i: number, n: 0 | 1) => { e.stopPropagation(); const a = ks[i], b = ks[i + 1], p0 = [...a.e.p], dt = b.t - a.t, dv = b.y - a.y; drag(e, (dx, dy) => editScene(x => { const q = (x.cam[ch].keys as any[])[i]; const p = [...p0] as any; p[n * 2] = clamp(p0[n * 2] + dx * sx / dt, 0, 1); if (Math.abs(dv) > 1e-6) p[n * 2 + 1] = clamp(p0[n * 2 + 1] - dy * sy / dv, -1.5, 2.5); q.e = { k: 'bezier', p }; }, 'ghandle')); };
  const grid = [0, .25, .5, .75, 1].map(f => lo + pad + (hi - lo - pad * 2) * f);
  return <div className="graph"><nav>{CHANNELS.map(c => <button key={c} className={c === ch ? 'on' : ''} onClick={() => set({ graphCh: c, keys: [] })}>{CHANNEL_NAME[c]}<Lozenge on={sc.cam[c].keys.length > 1} dim={!sc.cam[c].keys.length} s={8} /></button>)}</nav>
    <div className="gbox" ref={ref} onPointerDown={scrub}><svg width={W} height={H}>
      {grid.map((v, i) => <g key={i}><path d={`M${P.l} ${Y(v)}H${W - P.r}`} className="gl" /><text x={P.l - 8} y={Y(v) + 4} textAnchor="end">{Math.abs(v) >= 100 ? Math.round(v).toLocaleString('en') : v.toFixed(1)}{unit}</text></g>)}
      <path className="curve" d={line.map((v, i) => `${i ? 'L' : 'M'}${X(i / N * sc.dur).toFixed(1)} ${Y(v).toFixed(1)}`).join('')} />
      {!linked && ks.map((k, i) => { const b = ks[i + 1]; if (!b || k.e.k !== 'bezier') return null; const show = s.keys.some(q => q.id === k.id || q.id === b.id) || ks.length <= 3; if (!show) return null; const [x1, y1, x2, y2] = k.e.p, dt = b.t - k.t, dv = b.y - k.y, h = [[k.t + x1 * dt, k.y + y1 * dv, k.t, k.y], [k.t + x2 * dt, k.y + y2 * dv, b.t, b.y]]; return <g key={'h' + k.id}>{h.map(([a, c, d, f], n) => <g key={n}><path className="hl" d={`M${X(d)} ${Y(f)}L${X(a)} ${Y(c)}`} /><circle className="hd" cx={X(a)} cy={Y(c)} r="5" onPointerDown={e => hd(e, i, n as 0 | 1)} /></g>)}</g>; })}
      {ks.map(k => <path key={k.id} className={'gk' + (s.keys.some(q => q.id === k.id) ? ' on' : '')} transform={`translate(${X(k.t)} ${Y(k.y)})`} d="M0-7 7 0 0 7-7 0Z" onPointerDown={e => kd(e, k)} />)}
      <path className="gp" d={`M${X(s.t)} 0V${H}`} />
    </svg>{ks.length < 2 && <p>{CHANNEL_NAME[ch]} needs two keyframes before it has a curve to shape.</p>}{linked && ks.length > 1 && <p className="low">Travel is tied to zoom so the target stays in frame. Turn off "Hold the target while zooming" in Advanced to shape it by hand.</p>}</div></div>;
}
const dist = new WeakMap<CameraTracks, number[]>();
/** Kilometres travelled along the camera path, so position can be drawn as one curve. */
function travelled(c: CameraTracks, t: number) { const end = c.pos.keys.at(-1)?.t ?? 0, a = c.pos.keys[0]?.t ?? 0; if (end <= a) return 0; let d = dist.get(c); if (!d) { d = [0]; let p = samplePos(c, a); for (let i = 1; i <= 200; i++) { const q = samplePos(c, a + (end - a) * i / 200); d.push(d[i - 1] + angle(p, q) * 6371); p = q; } dist.set(c, d); } const u = clamp((t - a) / (end - a), 0, 1) * 200, i = Math.min(199, Math.floor(u)); return d[i] + (d[i + 1] - d[i]) * (u - i); }

