import { useEffect, useRef } from 'react';
import { Compass, Hand, Mountain, RotateCw, ZoomIn } from 'lucide-react';
import { altitude, angle, projector, radiusPx } from '../engine/camera';
import { curveAt } from '../engine/motion';
import { NEEDS_OUTLINE, outlineOf } from '../engine/mix-more';
import { NOW, OLD, PICTURE, mixFrames } from '../engine/mix';
import { extent } from '../engine/overlay';
import { frameTime, lastTime } from '../engine/frames';
import { legPoints } from '../engine/journey';
import { groundAt, net } from '../engine/pack';
import { prop, resolve } from '../engine/props';
import { routePath } from '../engine/routes';
import { Stage } from '../engine/stage';
import type { Cam, Layer, LngLat, RouteLayer, Scene, MotionClip } from '../engine/types';
import { Lozenge, clock, drag, useSize } from './bits';
import { addStop } from './Journey';
import { EventHandles } from './Events';
import { endFree, endPick, Corners, Sketch, panelAt } from './Story';
import { addKey, aspect, choose, curCam, curLayer, curScene, editJourney, editLayer, editScene, get, holdRoutes, play, prevScene, set, setProp, setView, settleView, useStore, viewDirty, type Tool, editFx, endTrial, curMove, editMove } from './store';
import { fontsReady } from './fonts';

export const live: { stage: Stage | null } = { stage: null };
const TOOLS: [Tool, string, any, string][] = [['move', 'Move', Hand, 'H'], ['zoom', 'Zoom', ZoomIn, 'Z'], ['rotate', 'Rotate', RotateCw, 'R'], ['tilt', 'Tilt', Mountain, 'T']];

/** The distance between here and there, in degrees, for a drag of dx, dy frame pixels. */
export function panned(c: Cam, dx: number, dy: number): Partial<Cam> {
  const r = radiusPx(c.zoom), b = c.bearing * Math.PI / 180, y = dy / Math.max(.35, Math.cos(c.pitch * Math.PI / 180)), east = -(dx * Math.cos(b) + -y * Math.sin(b)), north = dx * Math.sin(b) + y * Math.cos(b), d = 180 / Math.PI / r;
  return { lat: Math.max(-84, Math.min(84, c.lat + north * d)), lng: c.lng + east * d / Math.max(.2, Math.cos(c.lat * Math.PI / 180)) };
}
/** Moves an element, writing keyframes when its position already has some. */
function moveTo(id: string, [lng, lat]: LngLat) { const l = curScene().layers.find(x => x.id === id); if (!l) return; if (l.anim?.lng || l.anim?.lat || get().auto && !get().quick) { setProp(id, prop(l.type, 'lng')!, lng, 'xy'); setProp(id, prop(l.type, 'lat')!, lat, 'xy'); } else editLayer(id, x => { x.lng = lng; x.lat = lat; }, 'drag'); }
const screen = (s = get()) => { const P = projector(curCam(s), 0); return (p: LngLat) => { const q = P(p[0], p[1], live.stage?.elev(p[0], p[1]) ?? 0); return q && q.vis > .3 ? q : null; }; };
/** The route under the pointer, and which of its parts. */
function onRoute(x: number, y: number): { l: RouteLayer; leg: number } | null {
  const s = get(), P = screen(s); let best: { l: RouteLayer; leg: number } | null = null, bd = 16;
  for (const l of curScene(s).layers) { if (l.type !== 'route' || l.hidden || s.t < l.start || s.t > l.start + l.dur) continue; routePath(l).parts.forEach((q, leg) => { const n = Math.max(1, q.pts.length >> 8); let a: any = null; for (let i = 0; i < q.pts.length; i += n) { const b = P(q.pts[i]); if (a && b) { const dx = b.x - a.x, dy = b.y - a.y, u = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy || 1))), d = Math.hypot(a.x + dx * u - x, a.y + dy * u - y); if (d < bd) { bd = d; best = { l, leg }; } } a = b; } }); } return best;
}
/** Puts a point into a part of a journey where it makes the smallest detour. */
export function addVia(id: string, leg: number, p: LngLat) { editJourney(id, l => { const g = l.legs![leg], c = legPoints(l, leg); let b = 1, bd = Infinity; for (let i = 1; i < c.length; i++) { const d = angle(c[i - 1], p) + angle(p, c[i]) - angle(c[i - 1], c[i]); if (d < bd) { bd = d; b = i; } } if (g.src === 'flight' || g.src === 'file') g.src = 'drawn'; (g.via ??= []).splice(b - 1, 0, p); }); }
function pickStop(pk: NonNullable<ReturnType<typeof get>['picking']>, p: LngLat) { if (pk.fx) { editFx(pk.layer, pk.fx, x => { x.v = { ...x.v, lng: p[0], lat: p[1] }; }); set({ picking: null, t: curScene().layers.find(l => l.id === pk.layer)?.start ?? 0, playing: true }); } else if (pk.point) { editLayer(pk.layer, (x: any) => { x.to = p; }); set({ picking: null }); } else if (pk.link) { if (!pk.link.length) { set({ picking: { ...pk, link: [p] } }); return; } const a = pk.link[0]; editLayer(pk.layer, (x: any) => { x.links.push({ a, b: p }); }); set({ picking: { ...pk, link: [] } }); } else if (pk.op) set({ picking: { ...pk, own: [...pk.own ?? [], p] } }); else if (pk.area) { editLayer(pk.layer, (x: any) => { const r = !pk.at ? [] : x.geo?.type === 'Polygon' ? x.geo.coordinates[0] : x.geo?.coordinates ?? [], o = pk.at === 1 ? r.slice(0, 1) : r.length > 3 ? r.slice(0, -1) : [...r], n = [...o, p]; x.geo = n.length > 2 ? { type: 'Polygon', coordinates: [[...n, n[0]]] } : { type: 'LineString', coordinates: n.length > 1 ? n : [p, p] }; }); set({ picking: { ...pk, at: (pk.at === 1 ? 1 : pk.at) + 1 } }); } else if (pk.via) addVia(pk.layer, pk.at, p); else { const l = curScene().layers.find(x => x.id === pk.layer) as RouteLayer | undefined; if (!l) { set({ picking: null }); return; } addStop(l.id, { lng: p[0], lat: p[1], name: `Stop ${l.pts.length + 1}` }); } }
/** Handles over the map for whatever is selected: stops and points of a journey, or a frame around a text or marker. */
function Handles({ w, h }: { w: number; h: number }) {
  const s = useStore(), l = curLayer(s), mv = curMove(s); if (!s.playing && mv?.path && !mv.locked) return <PathHandles w={w} h={h} />; if (s.playing || !l || l.locked || s.t < l.start || s.t > l.start + l.dur) return null; const P = screen(s), k = 1080 / h, W = w * k, X = (q: { x: number; y: number }) => `translate(${q.x} ${q.y})`;
  const grab = (e: React.PointerEvent, f: (p: LngLat) => void) => { if (e.button) return; e.stopPropagation(); e.preventDefault(); const r = live.stage!.el.getBoundingClientRect(); holdRoutes(true); drag(e, (_, __, v) => { const p = live.stage!.unproject((v.clientX - r.left - w / 2) * k, (v.clientY - r.top - h / 2) * k); if (p) f(p); }, () => holdRoutes(false)); };
  return <svg className="handles" viewBox={`${-W / 2} -540 ${W} 1080`} width={w} height={h}>
    {l.type === 'route' && l.legs?.map((g, i) => g.via?.map((v, j) => { const q = P(v); return q && <rect key={i + '-' + j} x="-8" y="-8" width="16" height="16" rx="3" transform={X(q) + ' rotate(45)'} onPointerDown={e => grab(e, p => editJourney(l.id, x => { x.legs![i].via![j] = p; }, `via${i}-${j}`))} onDoubleClick={() => editJourney(l.id, x => { x.legs![i].via!.splice(j, 1); if (!x.legs![i].via!.length) delete x.legs![i].via; })}><title>Drag to move. Double-click to remove.</title></rect>; }))}
    {l.type === 'route' && l.pts.map((p, i) => { const q = P([p.lng, p.lat]); return q && <circle key={i} r="12" transform={X(q)} data-stop={i} onPointerDown={e => grab(e, n => l.legs ? editJourney(l.id, x => { x.pts[i].lng = n[0]; x.pts[i].lat = n[1]; delete x.pts[i].place; for (const j of [i - 1, i]) if (x.legs![j]?.src === 'file') x.legs![j].src = 'drawn'; }, 'stop' + i) : editLayer(l.id, x => { x.pts[i].lng = n[0]; x.pts[i].lat = n[1]; }, 'stop' + i))}><title>{p.name || `Stop ${i + 1}`}. Drag to move.</title></circle>; })}
    {l.type === 'highlight' && l.geo && <Corners l={l} P={P} grab={grab} W={W} />}{l.type === 'event' && <EventHandles l={l} t={s.t} P={P} grab={grab} W={W} />}{l.type === 'links' && l.links.flatMap((q, i) => (['a', 'b'] as const).map(e => { const z = P(q[e]); return z && <circle key={i + e} r="10" transform={X(z)} onPointerDown={v => grab(v, n => editLayer(l.id, (x: any) => { x.links[i][e] = n; }, 'link' + i + e))}><title>Drag to move this end</title></circle>; }))}
    {'lng' in l && (() => { const z = resolve(l, s.t) as any, q = z.fix ? { x: z.fix[0] * W / 2, y: z.fix[1] * 540 } : P([z.lng, z.lat]), g = live.stage?.overlay.getContext('2d'); if (!q || !g || l.type === 'marker') return null; const round = l.type === 'shape' && l.form === 'circle', sc = z.scale ?? 1, [ew, eh] = round ? [0, 0] : extent(g, z), hw = ew / 2 * sc + 10, hh = eh / 2 * sc + 10, rot = z.rot ?? 0, turn = rot * Math.PI / 180, ox = -(z.ax ?? 0) * ew / 2 * sc, oy = -(z.ay ?? 0) * eh / 2 * sc, cx = q.x + (z.dx ?? 0) + ox * Math.cos(turn) - oy * Math.sin(turn), cy = q.y + (z.dy ?? 0) + ox * Math.sin(turn) + oy * Math.cos(turn), at = (v: PointerEvent) => { const r = live.stage!.el.getBoundingClientRect(); return [(v.clientX - r.left - w / 2) * k - cx, (v.clientY - r.top - h / 2) * k - cy]; }, start = (e: React.PointerEvent, f: (x: number, y: number, x0: number, y0: number) => void) => { if (e.button) return; e.stopPropagation(); e.preventDefault(); const [x0, y0] = at(e.nativeEvent); drag(e, (_, __, v) => { const [x, y] = at(v); f(x, y, x0, y0); }); };
      if (round) { const edge = P([z.lng + z.km / 111.32 / Math.max(.2, Math.cos(z.lat * Math.PI / 180)), z.lat]); return edge && <circle r="10" transform={X(edge)} data-handle="size" onPointerDown={e => start(e, (x, y, x0, y0) => setProp(l.id, prop(l.type, 'km')!, Math.max(1, z.km * Math.hypot(x, y) / Math.max(1, Math.hypot(x0, y0)))))}><title>Drag to change the radius</title></circle>; }
      return <g transform={`translate(${cx} ${cy}) rotate(${rot})`} className="frameh"><rect x={-hw} y={-hh} width={hw * 2} height={hh * 2} className="fr" /><path d={`M0 ${-hh}V${-hh - 34}`} className="fr" /><circle r="9" cy={-hh - 42} data-handle="rot" onPointerDown={e => start(e, (x, y, x0, y0) => { let d = (Math.atan2(y, x) - Math.atan2(y0, x0)) * 180 / Math.PI; d = ((d + 540) % 360 + 360) % 360 - 180; setProp(l.id, prop(l.type, 'rot')!, Math.round((rot + d) * 2) / 2); })}><title>Drag to turn</title></circle>{[[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => <rect key={a + ' ' + b} x={a * hw - 8} y={b * hh - 8} width="16" height="16" rx="3" data-handle="scale" onPointerDown={e => start(e, (x, y, x0, y0) => setProp(l.id, prop(l.type, 'scale')!, Math.max(.02, Math.round(sc * Math.hypot(x, y) / Math.max(1, Math.hypot(x0, y0)) * 200) / 200)))}><title>Drag to resize</title></rect>)}</g>; })()}
    {'lng' in l && (() => { const z = resolve(l, s.t) as Extract<Layer, { lng: number }>, q = P([z.lng, z.lat]); return q && <g transform={X(q)} className="cross"><path d="M-9 0H9M0-9V9" /></g>; })()}
  </svg>;
}
/** The curve a camera flies along: drag its ends, its handles and the place it looks at. */
function PathHandles({ w, h }: { w: number; h: number }) {
  const s = useStore(), m = curMove(s)!, p = m.path!, P = screen(s), k = 1080 / h, W = w * k, q = p.map(x => P(x)), aim = m.target && P([m.target.lng, m.target.lat]), grab = (f: (x: MotionClip, p: LngLat) => void, tag: string) => (e: React.PointerEvent) => { if (e.button) return; e.stopPropagation(); e.preventDefault(); const r = live.stage!.el.getBoundingClientRect(); drag(e, (_, __, v) => { const n = live.stage!.unproject((v.clientX - r.left - w / 2) * k, (v.clientY - r.top - h / 2) * k); if (n) editMove(m.id, x => f(x, n), tag); }); };
  const line = Array.from({ length: 61 }, (_, i) => P(curveAt(p, i / 60))).filter(x => !!x) as { x: number; y: number }[];
  return <svg className="handles" viewBox={`${-W / 2} -540 ${W} 1080`} width={w} height={h}><path className="fr" d={line.map((a, i) => `${i ? 'L' : 'M'}${a.x} ${a.y}`).join('')} />{[[0, 1], [3, 2]].map(([a, b]) => q[a] && q[b] && <path key={a} className="fr" strokeDasharray="6 6" d={`M${q[a]!.x} ${q[a]!.y}L${q[b]!.x} ${q[b]!.y}`} />)}{q.map((z, i) => z && (i === 0 || i === 3 ? <circle key={i} r="12" transform={`translate(${z.x} ${z.y})`} data-path={i} onPointerDown={grab((x, n) => { x.path![i] = n; }, 'path' + i)}><title>{i ? 'End of the path' : 'Start of the path'}</title></circle> : <rect key={i} x="-9" y="-9" width="18" height="18" rx="3" transform={`translate(${z.x} ${z.y}) rotate(45)`} data-path={i} onPointerDown={grab((x, n) => { x.path![i] = n; }, 'path' + i)}><title>Bends the path</title></rect>))}{aim && <g className="cross" transform={`translate(${aim.x} ${aim.y})`}><circle r="16" onPointerDown={grab((x, n) => { x.target = { name: 'your point', lng: n[0], lat: n[1] }; }, 'look')}><title>The camera looks here</title></circle><path d="M-9 0H9M0-9V9" /></g>}</svg>;
}
export function Viewport() {
  const [box, size] = useSize<HTMLDivElement>(), host = useRef<HTMLDivElement>(null), veil = useRef<HTMLCanvasElement>(null), glow = useRef<HTMLCanvasElement>(null), asp = useStore(s => aspect(s));
  const w = Math.floor(Math.min(size.w, size.h * asp)), h = Math.floor(w / asp), quality = useStore(s => s.quality), load = useStore(s => s.load), px = Math.min(devicePixelRatio || 1, 1.5) * (quality === 'full' ? 1 : quality === 'half' ? .5 : quality === 'quarter' ? .25 : load);
  useEffect(() => {
    const st = live.stage = new Stage(host.current!); let dead = false, lastGlow = 0, thumbT = 0; const last = document.createElement('canvas'), now = document.createElement('canvas'); let lastOf: Scene | null = null, rough = false, tries = 0, again = 0, grabbing = false, /* drawing for the small picture, which must not ask for another one */ taking = false;
    /** The frame the scene before ends on. While playing it is kept as it goes by, otherwise it is drawn once and remembered. */
    const keep = (sc: Scene) => { last.width = st.w; last.height = st.h; const g = last.getContext('2d')!; st.drawMap(g, st.w, st.h); g.drawImage(st.overlay, 0, 0); lastOf = sc; };
    const crossing = () => { const s = get(), sc = curScene(s), pv = prevScene(s); return !s.view && pv && sc.trans.dur > 0 && s.t < sc.trans.dur && PICTURE.has(sc.trans.kind) ? { s, sc, pv } : null; };
    const show = () => { const s = get(); if (!s.ready) return; const c = crossing(); if (c && NEEDS_OUTLINE.has(c.sc.trans.kind)) { void outlineOf(c.pv); void outlineOf(c.sc); } if (c && OLD.has(c.sc.trans.kind) && !s.playing && (lastOf !== c.pv || last.height !== st.h) && !grabbing) { const i = s.project.scenes.indexOf(c.pv); grabbing = true; st.show(s.project, c.pv, s.project.scenes[i - 1], lastTime(c.pv.dur, s.project.fps), null); st.map.redraw(); keep(c.pv); rough = !st.map.areTilesLoaded(); grabbing = false; if (rough && tries < 4) { tries++; clearTimeout(again); again = window.setTimeout(() => { if (!dead && !get().playing && crossing()) { lastOf = null; show(); } }, 1500); } else if (!rough) tries = 0; } st.show(s.project, curScene(s), prevScene(s), frameTime(s.t, curScene(s).dur, s.project.fps), s.view); if (!c) hide(); };
    const hide = () => { const v = veil.current; if (v?.dataset.on) { v.dataset.on = ''; v.style.opacity = '0'; } };
    const mix = () => { const c = crossing(), v = veil.current; if (!v || grabbing) return; if (!c) { hide(); return; } if (v.width !== st.w || v.height !== st.h) { v.width = st.w; v.height = st.h; } const g = v.getContext('2d')!, k = c.sc.trans.kind; let n: HTMLCanvasElement | null = null; if (NOW.has(k)) { now.width = st.w; now.height = st.h; const q = now.getContext('2d')!; st.drawMap(q, st.w, st.h); q.drawImage(st.overlay, 0, 0); n = now; } v.dataset.on = '1'; v.style.opacity = '1'; g.clearRect(0, 0, v.width, v.height); mixFrames(g, c.sc.trans, c.s.t / c.sc.trans.dur, lastOf?.id === c.pv.id && last.width ? last : null, n, v.width, v.height, { from: c.pv, to: c.sc }); };
    const thumb = (q: ReturnType<typeof get>) => {
      const c = document.createElement('canvas'); c.height = 72; c.width = Math.round(72 * st.w / st.h); const g = c.getContext('2d')!; st.drawMap(g, c.width, 72); g.drawImage(st.overlay, 0, 0, c.width, 72);
      const id = q.sceneId, url = c.toDataURL('image/jpeg', .72); if (q.project.scenes.find(x => x.id === id)?.thumb !== url) queueMicrotask(() => set(z => ({ project: { ...z.project, scenes: z.project.scenes.map(x => x.id === id ? { ...x, thumb: url } : x) } })));
    };
    st.onDraw = () => {
      if (grabbing) return; mix(); const now = performance.now(), s = get(), sc = curScene(s);
      if (s.playing && s.t > sc.dur - .12) keep(sc); 
      if (now - lastGlow > (s.playing ? 180 : 60) && glow.current) { lastGlow = now; const g = glow.current.getContext('2d')!; st.drawMap(g, 48, 27); }
      // a scene gets its picture when the map comes to rest, or midway through its first playback
      if (taking) return; clearTimeout(thumbT); if (!s.playing && !s.view) thumbT = window.setTimeout(() => { const q = get(); if (dead || q.playing || q.view || q.screen !== 'studio') return; taking = true; st.map.redraw(); taking = false; thumb(q); }, 900); else if (s.playing && !sc.thumb && s.t > sc.dur * .5) thumb(s);
    };
    fontsReady().then(() => st.init(960, 540)).then(() => { if (dead) return; set({ ready: true }); show(); });
    const un = useStore.subscribe((s, p) => { if (s.t !== p.t || s.view !== p.view || s.project !== p.project || s.sceneId !== p.sceneId || s.ready !== p.ready) show(); });
    const nl = () => set({ hd: net.hd && net.demOnline }); net.listeners.add(nl);
    return () => { dead = true; un(); net.listeners.delete(nl); clearTimeout(thumbT); clearTimeout(again); };
  }, []);
  const ready = useStore(s => s.ready);
  useEffect(() => { if (ready && w > 40 && live.stage) { live.stage.size(w * px, h * px); host.current!.style.setProperty('--k', String(1 / px)); } }, [w, h, ready, px]);

  // ---------- direct manipulation
  const pts = useRef(new Map<number, { x: number; y: number }>());
  const down = (e: React.PointerEvent) => {
    if (!ready || e.button === 1) return; e.preventDefault(); set({ mapFocus: true }); const pk = get().picking; (document.activeElement as HTMLElement)?.blur?.(); const el = e.currentTarget as HTMLElement; el.setPointerCapture(e.pointerId); pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (get().playing) play(false);
    const k = 1080 / h, c0 = curCam(), s0 = get(), rect = el.getBoundingClientRect(), x0 = e.clientX, y0 = e.clientY; let moved = false; const right = e.button === 2;
    if (pk?.free && !right) { const way: LngLat[] = [], add = (v: PointerEvent) => { const p = live.stage?.unproject((v.clientX - rect.left - w / 2) * k, (v.clientY - rect.top - h / 2) * k); if (p) { way.push(p); set({ picking: { ...pk, own: [...way] } }); } }, end = () => { pts.current.clear(); removeEventListener('pointermove', add); removeEventListener('pointerup', end); removeEventListener('pointercancel', end); endFree(pk, way); }; add(e.nativeEvent); addEventListener('pointermove', add); addEventListener('pointerup', end); addEventListener('pointercancel', end); return; }
    const card = !right && !pk && s0.tool === 'move' ? panelAt((x0 - rect.left - w / 2) * k, (y0 - rect.top - h / 2) * k) : null; if (card) { const px0 = card.x, py0 = card.y; let go = false; const mv = (v: PointerEvent) => { const dx = v.clientX - x0, dy = v.clientY - y0; if (!go && Math.hypot(dx, dy) < 4 || card.locked) return; if (!go) { go = true; choose(card.id, false); } editLayer(card.id, (z: any) => { z.x = Math.max(-1, Math.min(1, px0 + dx / (w / 2))); z.y = Math.max(-1, Math.min(1, py0 + dy / (h / 2))); }, 'panel'); }, end = (v: PointerEvent) => { pts.current.clear(); removeEventListener('pointermove', mv); removeEventListener('pointerup', end); removeEventListener('pointercancel', end); if (!go) choose(card.id, v.shiftKey || v.ctrlKey); }; addEventListener('pointermove', mv); addEventListener('pointerup', end); addEventListener('pointercancel', end); return; }
    // an element under the pointer is picked up first
    const fx = (x0 - rect.left - w / 2) * k, fy = (y0 - rect.top - h / 2) * k, hit = !right && !pk && s0.tool === 'move' ? pick((x0 - rect.left - w / 2) * k, (y0 - rect.top - h / 2) * k) : null;
    let pinch = 0, z0 = c0.zoom;
    const mv = (v: PointerEvent) => {
      if (!pts.current.has(v.pointerId)) return; pts.current.set(v.pointerId, { x: v.clientX, y: v.clientY });
      if (pts.current.size === 2) { const [a, b] = [...pts.current.values()], d = Math.hypot(a.x - b.x, a.y - b.y); if (!pinch) { pinch = d; z0 = curCam().zoom; } moved = true; setView({ zoom: z0 + Math.log2(d / pinch) }); return; }
      if (v.pointerId !== e.pointerId || pinch) return; const dx = (v.clientX - x0) * k, dy = (v.clientY - y0) * k; if (!moved && Math.hypot(dx, dy) < 5) return; moved = true;
      if (hit?.fix) { if (hit.locked) return; if (get().sel.kind !== 'layer') set({ sel: { kind: 'layer', id: hit.id }, keys: [] }); const own = curScene().layers.find(q => q.id === hit.id); if (own && (own.anim?.dx || own.anim?.dy || get().auto && !get().quick)) { setProp(hit.id, prop('label', 'dx')!, Math.round((hit.dx ?? 0) + dx), 'fix'); setProp(hit.id, prop('label', 'dy')!, Math.round((hit.dy ?? 0) + dy), 'fix'); return; } editScene(x => { const l = x.layers.find(q => q.id === hit.id); if (l?.type === 'label') l.fix = [Math.max(-1, Math.min(1, hit.fix[0] + dx * 2 / (w * k))), Math.max(-1, Math.min(1, hit.fix[1] + dy / 540))]; }, 'fix' + hit.id); return; }
      if (hit) { if (hit.locked) return; const p = panned({ ...c0, lng: hit.lng, lat: hit.lat }, -dx, -dy); if (get().sel.kind !== 'layer') set({ sel: { kind: 'layer', id: hit.id }, keys: [] }); moveTo(hit.id, [p.lng!, p.lat!]); return; }
      const tool = right || v.altKey ? 'free' : s0.tool;
      if (tool === 'free') setView({ bearing: c0.bearing + dx * .22, pitch: c0.pitch - dy * .16 }); else if (tool === 'move') setView(panned(c0, dx, dy)); else if (tool === 'zoom') setView({ zoom: c0.zoom - dy / 160 }); else if (tool === 'rotate') setView({ bearing: c0.bearing + dx * .25 }); else setView({ pitch: c0.pitch - dy * .16 });
    };
    const up = (v: PointerEvent) => { pts.current.delete(v.pointerId); if (v.pointerId !== e.pointerId) return; removeEventListener('pointermove', mv); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); if (moved) { settleView(); return; } if (pk && !right) { const p = live.stage?.unproject(fx, fy); if (p) pickStop(pk, p); return; } if (hit) { choose(hit.id, v.shiftKey || v.ctrlKey); return; } if (right) return; const line = onRoute(fx, fy)?.l.id ?? live.stage?.areaAt(fx, fy); if (line && curScene().layers.some(l => l.id === line)) { choose(line, v.shiftKey || v.ctrlKey); set({ ...(curScene().layers.some(l => l.id === line && l.type === 'route' && l.legs) ? { tab: 'journey' as const } : {}) }); } else set({ sel: { kind: 'camera' }, picked: [], keys: [] }); };
    addEventListener('pointermove', mv); addEventListener('pointerup', up); addEventListener('pointercancel', up);
  };
  const pick = (x: number, y: number) => { const s = get(), c = curCam(s), P = projector(c, groundAt(c.lng, c.lat) * 0); let best: any = null, bd = 60; for (const l0 of curScene(s).layers) { const l = l0.anim ? resolve(l0, s.t) : l0; if (l.type !== 'marker' && l.type !== 'label' && l.type !== 'image' && l.type !== 'shape' || l.hidden || s.t < l.start || s.t > l.start + l.dur) continue; const q = l.type === 'label' && l.fix ? { x: l.fix[0] * w * 540 / h, y: l.fix[1] * 540, vis: 1 } : P(l.lng, l.lat, live.stage?.elev(l.lng, l.lat) ?? 0); if (!q || !q.vis) continue; const [bw, bh] = l.type === 'label' && live.stage ? extent(live.stage.overlay.getContext('2d')!, l) : [0, 0], sc = l.scale ?? 1; q.x += (l.dx ?? 0) - (l.ax ?? 0) * bw / 2 * sc; q.y += (l.dy ?? 0) - (l.ay ?? 0) * bh / 2 * sc; const d = bw && Math.abs(q.x - x) < bw / 2 * sc && Math.abs(q.y - y) < bh / 2 * sc ? 1 : Math.hypot((q.x - x) / (l.type === 'label' ? 3 : 1), q.y - (l.type === 'image' ? l.size / l.ratio / 2 + 40 : 0) - y) / (l.type === 'image' ? 2.6 : 1); if (d < bd) { bd = d; best = l; } } return best; };

  useEffect(() => {
    const el = host.current!; let end = 0;
    const wheel = (e: WheelEvent) => {
      e.preventDefault(); if (!get().ready) return; const c = curCam(), dz = -Math.max(-120, Math.min(120, e.deltaY * (e.deltaMode ? 30 : 1))) / (e.ctrlKey ? 90 : 420); if (e.shiftKey) { setView({ bearing: c.bearing + (e.deltaY || e.deltaX) / 14 }); } else {
        // zoom towards the pointer
        const r = el.getBoundingClientRect(), k = 1080 / r.height, x = (e.clientX - r.left - r.width / 2) * k, y = (e.clientY - r.top - r.height / 2) * k, f = c.zoom > 2.6 ? 1 - 2 ** -dz : 0; setView({ ...panned(c, -x * f, -y * f), zoom: c.zoom + dz }); }
      clearTimeout(end); end = window.setTimeout(settleView, 220);
    };
    el.addEventListener('wheel', wheel, { passive: false }); return () => el.removeEventListener('wheel', wheel);
  }, []);
  return <main className="viewport" ref={box}>
    <canvas ref={glow} className="ambient" width={48} height={27} aria-hidden="true" />
    <div className="frame" style={{ width: w || 10, height: h || 10 }}>
      <div className="stage" ref={host} onPointerDown={down} onContextMenu={e => e.preventDefault()} data-tool={useStore(s => s.picking ? 'pick' : s.tool)} />
      <canvas ref={veil} className="veil" />
      {ready && <Handles w={w} h={h} />}{ready && <Sketch P={screen()} w={w} h={h} />}
      {!ready && <div className="loading"><span className="spin" />Unfolding the map</div>}
      <Hud />
    </div>
  </main>;
}
function Hud() {
  const s = useStore(), c = curCam(s), dirty = viewDirty(s), alt = altitude(c), fmt = (v: number, a: string, b: string) => `${Math.abs(v).toFixed(v > 100 ? 1 : 2)}° ${v >= 0 ? a : b}`;
  if (!s.ready) return null; const pick = s.picking;
  return <>
    <div className="hud top"><span>{fmt(c.lat, 'N', 'S')}</span><span>{fmt(c.lng, 'E', 'W')}</span><span>{alt > 1e6 ? Math.round(alt / 1000).toLocaleString('en') + ' km' : alt > 1e4 ? (alt / 1000).toFixed(0) + ' km' : (alt / 1000).toFixed(1) + ' km'} up</span></div>
    <div className="tools" role="toolbar" aria-label="Camera tools">
      {TOOLS.map(([id, n, I, k]) => <button key={id} className={s.tool === id ? 'on' : ''} aria-pressed={s.tool === id} onClick={() => set({ tool: id })} title={`${n} (${k})`}><I size={17} strokeWidth={1.8} /><span>{n}</span></button>)}
      <i /><button className={'auto' + (s.auto ? ' on' : '')} aria-pressed={s.auto} onClick={() => set({ auto: !s.auto })} title={s.auto ? 'Auto keyframe is on: moving the map records keyframes at the playhead (A)' : 'Auto keyframe is off (A)'}><i className="rec" /><span>Auto</span></button>
      <button className={s.nav ? 'on' : ''} aria-pressed={s.nav} onClick={() => set(s.nav ? { nav: false, view: null } : { nav: true })} title="Look around without recording anything (N)"><Compass size={16} strokeWidth={1.8} /><span>Look around</span></button>
      {(!s.quick || dirty) && <button className={'keybtn' + (dirty ? ' hot' : '')} onClick={() => addKey()} title="Save this camera position on the timeline (K)"><Lozenge on={dirty} s={12} /><span>{dirty ? 'Set keyframe' : 'Keyframe'}</span></button>}
    </div>
    <label className="hud qual" title="Only for the preview. The exported film is always full quality."><span>Preview</span><select aria-label="Preview quality" value={s.quality} onChange={e => set({ quality: e.target.value as any })}><option value="auto">Auto</option><option value="full">Full</option><option value="half">Half</option><option value="quarter">Quarter</option></select></label>
    {s.trial && s.trial.after === s.project && !pick && <div className="hint live trial">Trying {s.trial.name} <button onClick={() => endTrial(false)}>Cancel</button><button className="go" onClick={() => endTrial(true)}>Keep</button></div>}{pick && <div className="hint live">{pick.fx ? 'Click where it should start.' : pick.point ? 'Click the place it points to.' : pick.link ? pick.link.length ? 'Click where it ends.' : 'Click where the next connection starts.' : pick.free ? 'Press and draw without lifting.' : pick.op ? `Click the corners of the ${pick.op === 'hole' ? 'hole' : 'part to join'}. ${pick.own?.length ?? 0} so far.` : pick.area ? 'Click the corners of your area, one after another.' : pick.via ? 'Click where the line should pass.' : 'Click the map to add a stop.'} <button onClick={() => endPick()}>Finish</button></div>}{s.nav && !pick && <div className="hint live">Looking around. Nothing is recorded. <button onClick={() => set({ nav: false, view: null })}>Back to the camera</button></div>}{dirty && !pick && <div className="hint">You moved the camera at {clock(s.t, s.project.fps)}. Set a keyframe to keep it, or press Esc to go back.</div>}
  </>;
}
