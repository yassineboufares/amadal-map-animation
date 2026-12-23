import { useEffect, useRef } from 'react';
import { Hand, Magnet, Mountain, RotateCw, ZoomIn } from 'lucide-react';
import { altitude, projector, radiusPx } from '../engine/camera';
import { blendFrom } from '../engine/exporter';
import { net } from '../engine/pack';
import { Stage } from '../engine/stage';
import { groundAt } from '../engine/pack';
import type { Cam } from '../engine/types';
import { Lozenge, clock, useSize } from './bits';
import { addKey, aspect, curCam, curScene, editLayer, get, play, prevScene, set, setView, settleView, useStore, viewDirty, type Tool } from './store';
import { fontsReady } from './fonts';

export const live: { stage: Stage | null } = { stage: null };
const TOOLS: [Tool, string, any, string][] = [['move', 'Move', Hand, 'V'], ['zoom', 'Zoom', ZoomIn, 'Z'], ['rotate', 'Rotate', RotateCw, 'R'], ['tilt', 'Tilt', Mountain, 'T']];

/** The distance between here and there, in degrees, for a drag of dx, dy frame pixels. */
export function panned(c: Cam, dx: number, dy: number): Partial<Cam> {
  const r = radiusPx(c.zoom), b = c.bearing * Math.PI / 180, y = dy / Math.max(.35, Math.cos(c.pitch * Math.PI / 180)), east = -(dx * Math.cos(b) + -y * Math.sin(b)), north = dx * Math.sin(b) + y * Math.cos(b), d = 180 / Math.PI / r;
  return { lat: Math.max(-84, Math.min(84, c.lat + north * d)), lng: c.lng + east * d / Math.max(.2, Math.cos(c.lat * Math.PI / 180)) };
}
export function Viewport() {
  const [box, size] = useSize<HTMLDivElement>(), host = useRef<HTMLDivElement>(null), veil = useRef<HTMLCanvasElement>(null), glow = useRef<HTMLCanvasElement>(null), asp = useStore(s => aspect(s));
  const w = Math.floor(Math.min(size.w, size.h * asp)), h = Math.floor(w / asp), px = Math.min(devicePixelRatio || 1, 1.5);
  useEffect(() => {
    const st = live.stage = new Stage(host.current!); let dead = false, lastGlow = 0, thumbT = 0; const last = document.createElement('canvas'); let lastFrom = '';
    const show = () => { const s = get(); if (!s.ready) return; st.show(s.project, curScene(s), prevScene(s), s.t, s.view); mix(); };
    const mix = () => { const s = get(), sc = curScene(s), pv = prevScene(s), v = veil.current; if (!v) return; const g = v.getContext('2d')!; const on = !s.view && pv && s.t < sc.trans.dur && (sc.trans.kind === 'dissolve' || sc.trans.kind === 'dip'); if (!on) { if (v.dataset.on) { v.dataset.on = ''; v.style.opacity = '0'; } return; } if (v.width !== st.w || v.height !== st.h) { v.width = st.w; v.height = st.h; } v.dataset.on = '1'; v.style.opacity = '1'; g.clearRect(0, 0, v.width, v.height); blendFrom(g, sc.trans.kind, s.t / sc.trans.dur, lastFrom === pv.id && last.width ? last : null, v.width, v.height); };
    const thumb = (q: ReturnType<typeof get>) => {
      const c = document.createElement('canvas'); c.height = 72; c.width = Math.round(72 * st.w / st.h); const g = c.getContext('2d')!; st.drawMap(g, c.width, 72); g.drawImage(st.overlay, 0, 0, c.width, 72);
      const id = q.sceneId, url = c.toDataURL('image/jpeg', .72); if (q.project.scenes.find(x => x.id === id)?.thumb !== url) queueMicrotask(() => set(z => ({ project: { ...z.project, scenes: z.project.scenes.map(x => x.id === id ? { ...x, thumb: url } : x) } })));
    };
    st.onDraw = () => {
      const now = performance.now(), s = get(), sc = curScene(s);
      // keep the end of each scene, so the next one can dissolve from it
      if (s.playing && s.t > sc.dur - .12) { last.width = st.w; last.height = st.h; const g = last.getContext('2d')!; st.drawMap(g, st.w, st.h); g.drawImage(st.overlay, 0, 0); lastFrom = sc.id; }
      if (now - lastGlow > (s.playing ? 180 : 60) && glow.current) { lastGlow = now; const g = glow.current.getContext('2d')!; st.drawMap(g, 48, 27); }
      // a scene gets its picture when the map comes to rest, or midway through its first playback
      clearTimeout(thumbT); if (!s.playing && !s.view) thumbT = window.setTimeout(() => { const q = get(); if (dead || q.playing || q.view || q.screen !== 'studio') return; st.map.redraw(); thumb(q); }, 900); else if (s.playing && !sc.thumb && s.t > sc.dur * .5) thumb(s);
    };
    fontsReady().then(() => st.init(960, 540)).then(() => { if (dead) return; set({ ready: true }); show(); });
    const un = useStore.subscribe((s, p) => { if (s.t !== p.t || s.view !== p.view || s.project !== p.project || s.sceneId !== p.sceneId || s.ready !== p.ready) show(); });
    const nl = () => set({ hd: net.hd && net.demOnline }); net.listeners.add(nl);
    return () => { dead = true; un(); net.listeners.delete(nl); clearTimeout(thumbT); };
  }, []);
  const ready = useStore(s => s.ready);
  useEffect(() => { if (ready && w > 40 && live.stage) { live.stage.size(w * px, h * px); host.current!.style.setProperty('--k', String(1 / px)); } }, [w, h, ready, px]);

  // ---------- direct manipulation
  const pts = useRef(new Map<number, { x: number; y: number }>());
  const down = (e: React.PointerEvent) => {
    if (!ready || e.button === 1) return; e.preventDefault(); (document.activeElement as HTMLElement)?.blur?.(); const el = e.currentTarget as HTMLElement; el.setPointerCapture(e.pointerId); pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (get().playing) play(false);
    const k = 1080 / h, c0 = curCam(), s0 = get(), rect = el.getBoundingClientRect(), x0 = e.clientX, y0 = e.clientY; let moved = false; const right = e.button === 2;
    // an element under the pointer is picked up first
    const hit = !right && s0.tool === 'move' ? pick((x0 - rect.left - w / 2) * k, (y0 - rect.top - h / 2) * k) : null;
    let pinch = 0, z0 = c0.zoom;
    const mv = (v: PointerEvent) => {
      if (!pts.current.has(v.pointerId)) return; pts.current.set(v.pointerId, { x: v.clientX, y: v.clientY });
      if (pts.current.size === 2) { const [a, b] = [...pts.current.values()], d = Math.hypot(a.x - b.x, a.y - b.y); if (!pinch) { pinch = d; z0 = curCam().zoom; } moved = true; setView({ zoom: z0 + Math.log2(d / pinch) }); return; }
      if (v.pointerId !== e.pointerId || pinch) return; const dx = (v.clientX - x0) * k, dy = (v.clientY - y0) * k; if (!moved && Math.hypot(dx, dy) < 5) return; moved = true;
      if (hit) { const p = panned({ ...c0, lng: hit.lng, lat: hit.lat }, -dx, -dy); editLayer(hit.id, l => { l.lng = p.lng; l.lat = p.lat; }, 'drag'); return; }
      const tool = right || v.altKey ? 'free' : s0.tool;
      if (tool === 'free') setView({ bearing: c0.bearing + dx * .22, pitch: c0.pitch - dy * .16 }); else if (tool === 'move') setView(panned(c0, dx, dy)); else if (tool === 'zoom') setView({ zoom: c0.zoom - dy / 160 }); else if (tool === 'rotate') setView({ bearing: c0.bearing + dx * .25 }); else setView({ pitch: c0.pitch - dy * .16 });
    };
    const up = (v: PointerEvent) => { pts.current.delete(v.pointerId); if (v.pointerId !== e.pointerId) return; removeEventListener('pointermove', mv); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); if (moved) settleView(); else if (hit) set({ sel: { kind: 'layer', id: hit.id }, keys: [] }); else if (!right) set({ sel: { kind: 'camera' }, keys: [] }); };
    addEventListener('pointermove', mv); addEventListener('pointerup', up); addEventListener('pointercancel', up);
  };
  const pick = (x: number, y: number) => { const s = get(), c = curCam(s), P = projector(c, groundAt(c.lng, c.lat) * 0); let best: any = null, bd = 60; for (const l of curScene(s).layers) { if (l.type !== 'marker' && l.type !== 'label' && l.type !== 'image' || l.hidden || s.t < l.start || s.t > l.start + l.dur) continue; const q = P(l.lng, l.lat, live.stage?.elev(l.lng, l.lat) ?? 0); if (!q || !q.vis) continue; const d = Math.hypot((q.x - x) / (l.type === 'label' ? 3 : 1), q.y - (l.type === 'image' ? l.size / l.ratio / 2 + 40 : 0) - y) / (l.type === 'image' ? 2.6 : 1); if (d < bd) { bd = d; best = l; } } return best; };
  useEffect(() => {
    const el = host.current!; let end = 0;
    const wheel = (e: WheelEvent) => {
      e.preventDefault(); if (!get().ready) return; const c = curCam(), dz = -Math.max(-120, Math.min(120, e.deltaY * (e.deltaMode ? 30 : 1))) / (e.ctrlKey ? 90 : 420); if (e.shiftKey) { setView({ bearing: c.bearing + (e.deltaY || e.deltaX) / 14 }); } else {
        // zoom towards the pointer
        const r = el.getBoundingClientRect(), k = 1080 / r.height, x = (e.clientX - r.left - r.width / 2) * k, y = (e.clientY - r.top - r.height / 2) * k, f = c.zoom > 2.6 ? 1 - 2 ** -dz : 0; setView({ ...panned(c, -x * f, -y * f), zoom: c.zoom + dz }); }
      clearTimeout(end); end = window.setTimeout(settleView, 160);
    };
    el.addEventListener('wheel', wheel, { passive: false }); return () => el.removeEventListener('wheel', wheel);
  }, []);
  return <main className="viewport" ref={box}>
    <canvas ref={glow} className="ambient" width={48} height={27} aria-hidden="true" />
    <div className="frame" style={{ width: w || 10, height: h || 10 }}>
      <div className="stage" ref={host} onPointerDown={down} onContextMenu={e => e.preventDefault()} data-tool={useStore(s => s.tool)} />
      <canvas ref={veil} className="veil" />
      {!ready && <div className="loading"><span className="spin" />Unfolding the map</div>}
      <Hud />
    </div>
  </main>;
}
function Hud() {
  const s = useStore(), c = curCam(s), dirty = viewDirty(s), alt = altitude(c), fmt = (v: number, a: string, b: string) => `${Math.abs(v).toFixed(v > 100 ? 1 : 2)}° ${v >= 0 ? a : b}`;
  if (!s.ready) return null;
  return <>
    <div className="hud top"><span>{fmt(c.lat, 'N', 'S')}</span><span>{fmt(c.lng, 'E', 'W')}</span><span>{alt > 1e6 ? Math.round(alt / 1000).toLocaleString('en') + ' km' : alt > 1e4 ? (alt / 1000).toFixed(0) + ' km' : (alt / 1000).toFixed(1) + ' km'} up</span></div>
    <div className="tools" role="toolbar" aria-label="Camera tools">
      {TOOLS.map(([id, n, I, k]) => <button key={id} className={s.tool === id ? 'on' : ''} aria-pressed={s.tool === id} onClick={() => set({ tool: id })} title={`${n} (${k})`}><I size={17} strokeWidth={1.8} /><span>{n}</span></button>)}
      <i /><button className={'keybtn' + (dirty ? ' hot' : '')} onClick={() => addKey()} title="Save this camera position on the timeline (K)"><Lozenge on={dirty} s={12} /><span>{dirty ? 'Set keyframe' : 'Keyframe'}</span></button>
      <button className={'auto' + (s.auto ? ' on' : '')} aria-pressed={s.auto} onClick={() => set({ auto: !s.auto })} title="Auto: every camera change becomes a keyframe"><Magnet size={15} /><span>Auto</span></button>
    </div>
    {dirty && <div className="hint">You moved the camera at {clock(s.t, s.project.fps)}. Set a keyframe to keep it.</div>}
  </>;
}
