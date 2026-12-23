/* One map plus its 2D overlay. The preview and the exporter both use this class, so they match. */
import * as ml from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import type { Feature } from 'geojson';
import { Air } from './atmosphere';
import { DEG, sceneCam, wrap } from './camera';
import { draw, imagesReady, phase, vignette, visible, type DrawCtx } from './overlay';
import { resolve } from './props';
import { registerImagery } from './imagery';
import { groundAt, loadGround, loadRegions, net, registerPack } from './pack';
import { loadPlaces, loadWorld, shape } from './places';
import { BORDER_COLOR, COLORS, LABELS, buildStyle, gradeCss, scaled } from './style';
import type { Boundary, Cam, HighlightLayer, Layer, LngLat, Look, Project, Scene } from './types';
import { clamp } from './types';

let boot: Promise<unknown> | null = null;
/** Loads places, shapes and the ground map once. */
export function bootWorld() {
  return boot ??= (async () => { ml.setWorkerUrl(new URL(workerUrl, document.baseURI).href); registerPack(); registerImagery(); await Promise.all([loadGround(), loadWorld(), loadPlaces()]); })();
}
const OFM = 'https://tiles.openfreemap.org';
let street: Promise<any> | null = null;
export const streetState = { ok: null as boolean | null };
const getStreet = () => street ??= fetch(`${OFM}/styles/liberty`, { signal: AbortSignal.timeout(9000) }).then(r => { if (!r.ok) throw 0; return r.json(); }).then(s => { streetState.ok = true; return s; }).catch(() => { streetState.ok = false; street = null; return null; });

export class Stage {
  map!: ml.Map; overlay: HTMLCanvasElement; air = new Air(); w = 0; h = 0;
  private hl = new Map<string, { key: any; ready: boolean }>(); private styleKey = ''; private streetIn: Promise<void> | null = null; private streetLayers: { id: string; vis: string; kind: StreetKind; paint: any; layout: any; type: string }[] = [];
  /** Which part of the picture is drawn. Separate parts come out on a clear background and line up exactly. */
  pass: Pass = {};
  private cur: { project: Project; scene: Scene; t: number; cam: Cam; ground: number } | null = null;
  private mapBox: HTMLDivElement; onDraw: (() => void) | null = null; ready!: Promise<void>; errors = new Set<string>();
  constructor(public el: HTMLElement) {
    this.mapBox = document.createElement('div'); this.mapBox.className = 'stage-map'; this.overlay = document.createElement('canvas'); this.overlay.className = 'stage-overlay'; el.append(this.mapBox, this.overlay);
  }
  init(w: number, h: number) {
    return this.ready ??= (async () => {
      await bootWorld(); const regions = await loadRegions(); this.size(w, h);
      const m = this.map = new ml.Map({ container: this.mapBox, style: buildStyle(regions), interactive: false, attributionControl: false, fadeDuration: 0, pixelRatio: this.k, maxPitch: 85, minZoom: -2, maxZoom: 20, renderWorldCopies: false, centerClampedToGround: false, trackResize: false, maxCanvasSize: [16384, 16384], canvasContextAttributes: { antialias: true, powerPreference: 'high-performance' }, maxTileCacheZoomLevels: 6 } as ml.MapOptions);
      m.on('error', e => { const s = String((e as any).error?.message || e); if ((e as any).sourceId === 'hd' && ++this.hdFails > 5 && !this.hdOk) { net.hd = false; this.styleKey = ''; net.listeners.forEach(f => f()); this.refresh(); } if (this.errors.size < 40) this.errors.add(s); });
      m.on('sourcedata', e => { if (e.sourceId === 'hd' && e.tile && (e.tile as any).state === 'loaded') this.hdOk = true; });
      m.on('render', () => { this.paint(); this.onDraw?.(); });
      await new Promise<void>(r => m.once('style.load', () => r())); m.addLayer(this.air);
    })();
  }
  /** The map is drawn slightly larger than the frame, because MapLibre can miss a sliver of tile at the very edge. */
  private bleed = 0; private k = 1;
  /** Copies the visible part of the map onto a canvas of any size. */
  drawMap(g: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D, w: number, h: number, plain = false) { const c = this.map.getCanvas(), fx = c.width / (this.w / this.k + this.bleed * 2), m = this.bleed * fx, f = plain ? 'none' : gradeCss(this.cur?.scene.look.grade); if (f !== 'none') g.filter = f; g.drawImage(c, m, m, this.w / this.k * fx, this.h / this.k * fx, 0, 0, w, h); if (f !== 'none') g.filter = 'none'; }
  /** The map always thinks the frame is 1080 high and only its sharpness changes, so lines, names and tiles are the same in the preview and in a 4K export. */
  size(w: number, h: number) {
    w = Math.max(2, Math.round(w)); h = Math.max(2, Math.round(h)); if (w === this.w && h === this.h) return;
    this.w = w; this.h = h; const k = this.k = h / 1080, W = w / k, m = this.bleed = Math.ceil(W * .0125); this.mapBox.style.width = W + m * 2 + 'px'; this.mapBox.style.height = 1080 + m * 2 + 'px'; this.mapBox.style.setProperty('--bleed', -m * k + 'px'); this.mapBox.style.setProperty('--s', String(k)); this.overlay.width = w; this.overlay.height = h; if (this.map) { this.map.setPixelRatio(k); this.map.resize(); } if (this.cur) { this.syncAir(); this.pose(); }
  }
  /** Place under a point of the frame, given from its centre in 1080-high pixels. */
  unproject(x: number, y: number): LngLat | null { const p = this.map.unproject([x + this.w / this.k / 2 + this.bleed, y + 540 + this.bleed]); return p && isFinite(p.lng) ? [wrap(p.lng), p.lat] : null; }
  /** Highlighted area under a point of the frame. */
  areaAt(x: number, y: number): string | null { const f = this.map.queryRenderedFeatures([x + this.w / this.k / 2 + this.bleed, y + 540 + this.bleed]).find(f => /^h-.*-(fill|line)$/.test(f.layer.id)); return f ? f.layer.id.replace(/^h-|-(fill|line)$/g, '') : null; }
  /** Shows one moment of one scene. `cam` overrides the timeline while the user is framing a shot. */
  show(project: Project, scene: Scene, prev: Scene | undefined, t: number, cam?: Cam | null) {
    if (!this.map?.style) return;
    const c = cam ?? sceneCam(scene, prev, t), ex = this.style(project, scene.look, c);
    this.cur = { project, scene, t, cam: c, ground: groundAt(c.lng, c.lat) * ex * smooth(6.5, 9, c.zoom) };
    this.highlights(scene.layers, project.boundary, t); this.syncAir(); this.pose(); this.map.triggerRepaint();
  }
  private pose() {
    const { cam: c, ground } = this.cur!;
    this.map.setVerticalFieldOfView(2 * Math.atan(Math.tan(c.fov * DEG / 2) * (1 + 2 * this.bleed / 1080)) / DEG);
    this.map.jumpTo({ center: [c.lng, c.lat], zoom: c.zoom + Math.log2(Math.cos(c.lat * DEG)), bearing: c.bearing, pitch: c.pitch, roll: c.roll, elevation: ground } as ml.JumpToOptions);
  }
  private hdFails = 0; private hdOk = false; private prev: Scene | undefined;
  refresh() { if (this.cur) { const { project, scene, t, cam } = this.cur; this.show(project, scene, this.prev, t, cam); } }
  private exag = -1;
  private style(p: Project, l: Look, c: Cam) {
    const m = this.map, clear = !!this.pass.clear, key = [l.style, p.hd, p.boundary, l.borders > 0, l.buildings, clear, (l.roads ?? 0) > 0, JSON.stringify([l.colors, l.labels])].join('|');
    if (key !== this.styleKey) {
      this.styleKey = key; const C = l.colors ?? {};
      for (const y of m.getStyle().layers) {
        const [grp, id] = y.id.split(':'); if (!id) continue; let on: boolean;
        if (grp === 'g') on = !clear || id === 'base'; else if (grp === 'b') on = l.borders > 0; else if (grp === 'st') continue; else on = grp === l.style;
        if (y.id === 'satellite:hd') on = on && p.hd && net.hd;
        m.setLayoutProperty(y.id, 'visibility', on && (!clear || y.id === 'g:base') ? 'visible' : 'none');
      }
      const named = l.labels ?? (l.style === 'street' ? LABELS : null), live = l.style === 'street' || l.buildings || !!named || (l.roads ?? 0) > 0; if (live && !clear) this.street(l);
      for (const s of this.streetLayers) {
        const full = l.style === 'street', k = s.kind; let on = k === 'country' || k === 'city' || k === 'roadname' ? !!named?.[k === 'roadname' ? 'road' : k] : k === 'poi' ? full && !!named?.city : k === '3d' ? l.buildings : k === 'road' ? full || (l.roads ?? 0) > 0 : k === 'building' ? full || l.style === 'brand' : k === 'edge' ? false : full;
        if (clear) on = false; m.setLayoutProperty(s.id, 'visibility', on ? s.vis as 'visible' : 'none'); if (!on) continue;
        const put = (n: string, v: any) => { if (v !== undefined) m.setPaintProperty(s.id, n as any, v); }, over = (n: string, v?: string) => put(n, v ?? s.paint[n]);
        if (k === 'road' && s.type === 'line') over('line-color', C.road && !s.id.includes('casing') ? C.road : C.road ? mixHex(C.road, C.land ?? '#101b2a', .55) : undefined);
        if (k === 'building') { over('fill-color', C.building); over('fill-outline-color', C.building); } if (k === '3d') over('fill-extrusion-color', C.building);
        if (k === 'water') over(s.type === 'fill' ? 'fill-color' : 'line-color', C.water ?? (s.type === 'fill' ? C.sea : undefined)); if (k === 'land') { if (s.type === 'background') over('background-color', C.land); if (s.type === 'fill') put('fill-opacity', C.land ? 0 : s.paint['fill-opacity'] ?? 1); if (s.type === 'raster') put('raster-opacity', C.land ? 0 : s.paint['raster-opacity'] ?? 1); }
        if (s.type === 'symbol') { const dark = l.style === 'satellite' || l.style === 'dark' || l.style === 'brand'; over('text-color', C.label ?? (dark ? '#f4f7fa' : undefined)); over('text-halo-color', dark ? 'rgba(6,12,22,.8)' : undefined); put('text-halo-width', dark ? 1.4 : s.paint['text-halo-width'] ?? 0); if (s.layout['text-size'] !== undefined) m.setLayoutProperty(s.id, 'text-size', scaled(s.layout['text-size'], 1.5 * (named?.size ?? 1))); }
      }
      const kinds = ['border', ...(p.boundary === 'defacto' ? ['defacto'] : p.boundary === 'un' ? ['un'] : [])], col = C.border ?? BORDER_COLOR[l.style];
      m.setFilter('b:line', ['in', ['get', 'kind'], ['literal', kinds]]); m.setPaintProperty('b:line', 'line-color', col); m.setPaintProperty('b:coast', 'line-color', col);
      if (l.style === 'brand') { const q = { ...COLORS, ...C }; m.setPaintProperty('brand:sea', 'background-color', q.sea); m.setPaintProperty('brand:land', 'fill-color', q.land); m.setPaintProperty('brand:lakes', 'fill-color', q.water); m.setPaintProperty('brand:rivers', 'line-color', q.water); }
    }
    const z = c.zoom, box = this.mapBox.style, f = gradeCss(l.grade); if (box.filter !== f) box.filter = f; if (l.style !== 'street' && l.roads && !clear) for (const s of this.streetLayers) if (s.kind === 'road') m.setPaintProperty(s.id, (s.type === 'fill' ? 'fill' : 'line') + '-opacity' as any, l.roads);
    m.setPaintProperty('b:line', 'line-width', 1.5); m.setPaintProperty('b:line', 'line-opacity', l.borders); m.setPaintProperty('b:coast', 'line-width', 1.1); m.setPaintProperty('b:coast', 'line-opacity', l.style === 'satellite' || l.style === 'street' ? 0 : l.borders * .6);
    m.setPaintProperty('g:clouds', 'raster-opacity', l.clouds * (1 - smooth(3, 5.6, c.zoom)) * .9);
    // relief matters once mountains are large enough to see
    const ex = l.relief * smooth(3.2, 5, c.zoom), on = ex > .01 || (l.relief > 0 && c.pitch > 20 && z > 3);
    const v = on ? Math.round(ex * 50) / 50 : 0;
    if (v !== this.exag) { this.exag = v; m.setTerrain(v > 0 ? { source: 'relief', exaggeration: v } : null); }
    return v;
  }
  private street(l: Look) {
    if (this.streetIn) return;
    this.streetIn = getStreet().then(s => {
      if (!s) { this.streetIn = null; return; }
      const m = this.map; for (const [k, v] of Object.entries<any>(s.sources)) if (!m.getSource('st-' + k)) m.addSource('st-' + k, v);
      if (s.sprite) m.setSprite(s.sprite);
      for (const y of s.layers) {
        const id = 'st:' + y.id, vis = y.layout?.visibility ?? 'visible'; if (y.type === 'fill-extrusion') continue; const note = { id, vis, kind: streetKind(y), paint: y.paint ?? {}, layout: y.layout ?? {}, type: y.type };
        m.addLayer({ ...y, id, ...(y.source ? { source: 'st-' + y.source } : {}), layout: { ...y.layout, visibility: 'none' } }, y.type === 'symbol' ? 'g:clouds' : 'b:line'); this.streetLayers.push(note);
      }
      const src = Object.keys(s.sources).find(k => s.sources[k].type === 'vector');
      if (src) { m.addLayer({ id: 'st:building-3d', type: 'fill-extrusion', source: 'st-' + src, 'source-layer': 'building', minzoom: 13, layout: { visibility: 'none' }, filter: ['!=', ['get', 'hide_3d'], true], paint: { 'fill-extrusion-color': ['interpolate', ['linear'], ['coalesce', ['get', 'render_height'], 5], 0, '#c9cfd6', 60, '#e8edf2'], 'fill-extrusion-height': ['interpolate', ['linear'], ['zoom'], 13, 0, 14.5, ['coalesce', ['get', 'render_height'], 5]], 'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], 0], 'fill-extrusion-opacity': .92 } }, 'g:clouds'); this.streetLayers.push({ id: 'st:building-3d', vis: 'visible', kind: '3d', paint: { 'fill-extrusion-color': '#d8dee5' }, layout: {}, type: 'fill-extrusion' }); }
      this.styleKey = ''; this.refresh();
    }); void l;
  }
  // ---------- highlighted areas live inside the map, so they follow the terrain
  private highlights(all: Layer[], b: Boundary, t: number) {
    const m = this.map, want = new Set<string>(), shown = new Set(visible(all).map(l => l.id));
    for (const raw of all) {
      if (raw.type !== 'highlight') continue; want.add(raw.id); const key = raw.geo ?? raw.place + b, have = this.hl.get(raw.id);
      if (!have || have.key !== key) { const e = { key, ready: false }; this.hl.set(raw.id, e); (raw.geo ? Promise.resolve({ type: 'Feature', properties: {}, geometry: raw.geo } as Feature) : shape(raw.place, b)).then(f => { if (this.hl.get(raw.id) !== e) return; e.ready = true; if (f) this.addShape(raw.id, f); else this.missing.add(raw.id); if (this.cur) { this.highlights(this.cur.scene.layers, b, this.cur.t); m.triggerRepaint(); } }, () => { e.ready = true; this.missing.add(raw.id); }); continue; }
      if (!have.ready || !m.getSource(`h-${raw.id}-l`)) continue; const l = resolve(raw, t), p = phase(l, t); this.paintShape(l, shown.has(l.id) && !this.pass.bare && (!this.pass.only || this.pass.only(raw)) ? p : { ...p, on: false });
    }
    for (const id of [...this.hl.keys()]) if (!want.has(id)) { this.drop(id); this.hl.delete(id); }
    // the top row of the timeline lies on top here too
    const order = all.filter(l => l.type === 'highlight').map(l => l.id).reverse(), ok = order.filter(id => m.getLayer(`h-${id}-line`)), sig = ok.join(); if (sig !== this.order) { this.order = sig; for (const id of ok) for (const k of PIECES) m.moveLayer(`h-${id}-${k}`, 'g:clouds'); }
  }
  private order = ''; missing = new Set<string>();
  private drop(id: string) { for (const k of PIECES) if (this.map.getLayer(`h-${id}-${k}`)) this.map.removeLayer(`h-${id}-${k}`); for (const k of ['a', 'l', 'm']) if (this.map.getSource(`h-${id}-${k}`)) this.map.removeSource(`h-${id}-${k}`); }
  private addShape(id: string, f: Feature) {
    this.drop(id); this.order = ''; const m = this.map, g = f.geometry, ps = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [], ls = g.type === 'LineString' ? [g.coordinates] : g.type === 'MultiLineString' ? g.coordinates : ps.flat();
    const src = (k: string, geometry: any, x = {}) => m.addSource(`h-${id}-${k}`, { type: 'geojson', tolerance: .15, data: { type: 'Feature', properties: {}, geometry }, ...x });
    src('a', ps.length ? { type: 'MultiPolygon', coordinates: ps } : { type: 'MultiPolygon', coordinates: [] }); src('l', { type: 'MultiLineString', coordinates: ls }, { lineMetrics: true });
    src('m', { type: 'Polygon', coordinates: ps.length ? [[[-180, -85.05], [180, -85.05], [180, 85.05], [-180, 85.05], [-180, -85.05]], ...ps.map(p => p[0])] : [] });
    const line = { layout: { 'line-join': 'round', 'line-cap': 'round' } as const }, hid = { visibility: 'none' } as const;
    m.addLayer({ id: `h-${id}-dim`, type: 'fill', source: `h-${id}-m`, layout: hid, paint: { 'fill-color': '#050b14', 'fill-opacity': 0, 'fill-antialias': false } }, 'g:clouds');
    m.addLayer({ id: `h-${id}-shadow`, type: 'line', source: `h-${id}-l`, layout: { ...line.layout, ...hid }, paint: { 'line-color': '#02060c', 'line-translate': [7, 11], 'line-blur': 12, 'line-width': 16 } }, 'g:clouds');
    m.addLayer({ id: `h-${id}-fill`, type: 'fill', source: `h-${id}-a`, layout: hid, paint: { 'fill-opacity': 0, 'fill-antialias': false } }, 'g:clouds');
    m.addLayer({ id: `h-${id}-solid`, type: 'fill-extrusion', source: `h-${id}-a`, layout: hid, paint: { 'fill-extrusion-vertical-gradient': true } }, 'g:clouds');
    m.addLayer({ id: `h-${id}-glow`, type: 'line', source: `h-${id}-l`, layout: { ...line.layout, ...hid }, paint: { 'line-opacity': 0 } }, 'g:clouds');
    m.addLayer({ id: `h-${id}-line`, type: 'line', source: `h-${id}-l`, layout: { ...line.layout, ...hid }, paint: { 'line-opacity': 0 } }, 'g:clouds');
  }
  private paintShape(l: HighlightLayer, p: ReturnType<typeof phase>) {
    const m = this.map, id = (k: string) => `h-${l.id}-${k}`, set = (k: string, a: string, v: any) => m.setPaintProperty(id(k), a as any, v), on = p.on, up = (l.extrude ?? 0) * p.i, need: Record<string, boolean> = { dim: l.dim > 0, glow: l.glow > 0, shadow: (l.shadow ?? 0) > 0, solid: up > .01, fill: up <= .01, line: true };
    for (const k of PIECES) m.setLayoutProperty(id(k), 'visibility', on && need[k] ? 'visible' : 'none'); if (!on) return;
    const own = l.progress !== undefined, drawing = l.inAnim === 'draw' && !own, e = own ? l.progress! : drawing ? 1 - (1 - p.i) ** 2 : 1, op = l.opacity ?? 1, f = (drawing ? smooth(.35, 1, p.i) * op * p.o : p.a), la = drawing ? p.o * op : p.a;
    set('dim', 'fill-opacity', l.dim * f); set('fill', 'fill-color', l.color); set('fill', 'fill-opacity', l.fill * f); if (up > .01) { set('solid', 'fill-extrusion-color', l.color); set('solid', 'fill-extrusion-height', up * 1000); set('solid', 'fill-extrusion-opacity', Math.max(.05, Math.min(1, (.35 + l.fill) * f))); }
    const grad = e >= .999 ? ['interpolate', ['linear'], ['line-progress'], 0, l.color, 1, l.color] : e <= .0005 ? ['interpolate', ['linear'], ['line-progress'], 0, 'rgba(0,0,0,0)', 1, 'rgba(0,0,0,0)'] : ['step', ['line-progress'], l.color, e, 'rgba(0,0,0,0)'];
    set('line', 'line-gradient', grad); set('line', 'line-width', l.line); set('line', 'line-opacity', la); set('line', 'line-dasharray', l.dash === 'dashed' ? [2.2, 2.2] : undefined);
    set('glow', 'line-gradient', grad); set('glow', 'line-width', l.line * 5 + 10); set('glow', 'line-blur', l.line * 4 + 8); set('glow', 'line-opacity', la * l.glow * .7); set('shadow', 'line-opacity', la * (l.shadow ?? 0) * .8);
  }
  elev = (lng: number, lat: number) => { if (this.exag <= 0 || !this.cur || this.cur.cam.zoom < 4) return 0; return Math.max(0, this.map.queryTerrainElevation([lng, lat]) ?? 0); };
  private paint() {
    if (!this.cur) return; const { scene, cam, ground, t } = this.cur, g = this.overlay.getContext('2d')!; g.clearRect(0, 0, this.w, this.h); if (!this.pass.clear) vignette(g, this.w, this.h, scene.look.vignette); if (!this.pass.bare) this.drawOver(g, this.pass);
  }
  /** Draws the elements alone. The export of separate layers calls this once for every layer of the same frame. */
  drawOver(g: DrawCtx['g'], x: Pick<DrawCtx, 'only' | 'part'> = {}) { if (!this.cur) return; const { scene, cam, ground, t } = this.cur; draw({ g, w: this.w, h: this.h, cam, ground, elev: this.elev, t, lightMap: scene.look.preset === 'vintage' || ['minimal', 'street', 'topographic', 'political'].includes(scene.look.style), only: x.only, part: x.part }, scene.layers); }
  /** Called just before MapLibre draws, so the air pass matches the camera. */
  syncAir() { if (!this.cur) return; const { scene, cam, ground } = this.cur, S = this.k, w = this.w + this.bleed * 2 * S, h = this.h + this.bleed * 2 * S, k = h / this.h; this.air.state = { cam: { ...cam, zoom: cam.zoom - Math.log2(k), fov: 2 * Math.atan(Math.tan(cam.fov * DEG / 2) * k) / DEG }, ground: ground, w, h, amount: scene.look.atmosphere, stars: scene.look.stars, sun: scene.look.sun, day: scene.look.style !== 'dark', off: !!this.pass.clear }; }

  // ---------- frame-accurate rendering
  pending() { return this.streetIn && !this.streetLayers.length ? true : [...this.hl.values()].some(x => !x.ready) || !this.map.loaded() || !this.map.areTilesLoaded(); }
  /** Draws the current moment and waits until every tile it needs has arrived. When all is ready the map is drawn once.
      It gives up only after `quiet` ms of waiting without anything new. Time the computer spends drawing does not count, so a slow computer or connection still gets a whole picture. */
  async settle(quiet = 15000, most = 300000) {
    let idle = 0; const t0 = performance.now(), heard = (e: any) => { if (e.tile || e.type === 'error') idle = 0; }, off = () => { this.map.off('data', heard); this.map.off('error', heard); }; this.map.on('data', heard); this.map.on('error', heard);
    const missing = () => [...this.hl.values()].some(x => !x.ready) || !this.map.areTilesLoaded();
    for (;;) {
      const before = missing(); this.map.redraw(); if (!before && !this.pending()) { off(); return true; }
      if (idle > quiet || performance.now() - t0 > most) { off(); return false; } if (this.pending()) { const t = performance.now(); await this.drained(60); idle += Math.min(400, performance.now() - t); }
    }
  }
  /** Waits until the graphics card has finished what it was given, so slow machines never build up a queue. */
  private async drained(ms: number) {
    const gl = (this.map as any).painter?.context?.gl as WebGL2RenderingContext | undefined, f = gl?.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl?.flush(); await tick(ms);
    if (gl && f) { for (let i = 0; i < 400 && gl.clientWaitSync(f, 0, 0) === gl.TIMEOUT_EXPIRED; i++) await tick(15); gl.deleteSync(f); }
  }
  /** Draws only what lies on the map, on a clear background. The map is drawn over black and over white, and the difference tells how see-through each point is. Terrain hides what is behind it, as it should. */
  drawClear(g: CanvasRenderingContext2D, w: number, h: number) {
    const [c, r] = this.matte ??= [0, 1].map(() => document.createElement('canvas')) as [HTMLCanvasElement, HTMLCanvasElement]; for (const x of [c, r]) if (x.width !== w || x.height !== h) { x.width = w; x.height = h; }
    const read = (x: HTMLCanvasElement, color: string) => { this.map.setPaintProperty('g:base', 'background-color', color); this.map.redraw(); const q = x.getContext('2d', { willReadFrequently: true })!; q.clearRect(0, 0, w, h); this.drawMap(q, w, h, true); return q.getImageData(0, 0, w, h); };
    const B = read(c, '#000000'), W = read(r, '#ffffff'), b = B.data, v = W.data; this.map.setPaintProperty('g:base', 'background-color', '#0b1624');
    for (let i = 0; i < b.length; i += 4) { const a = b[i + 3] - Math.round((v[i] - b[i] + v[i + 1] - b[i + 1] + v[i + 2] - b[i + 2]) / 3); if (a < 3) { b[i + 3] = 0; continue; } const f = 255 / a; b[i] = Math.min(255, b[i] * f); b[i + 1] = Math.min(255, b[i + 1] * f); b[i + 2] = Math.min(255, b[i + 2] * f); b[i + 3] = a; }
    c.getContext('2d')!.putImageData(B, 0, 0); g.drawImage(c, 0, 0);
  }
  /** Whether any highlighted area is on screen right now. */
  hasShapes() { const c = this.cur; return !!c && visible(c.scene.layers).some(l => l.type === 'highlight' && c.t >= l.start - 1e-6 && c.t < l.start + l.dur); }
  private matte: [HTMLCanvasElement, HTMLCanvasElement] | null = null;
  prepare(s: Scene) { return imagesReady(s.layers); }
  /** Copies map and overlay onto a canvas. Pass `fresh` when the map was drawn in this same task. */
  compose(g: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D, fresh = false) { if (this.pass.clear) { if (this.hasShapes()) this.drawClear(g as CanvasRenderingContext2D, this.w, this.h); } else { if (!fresh) this.map.redraw(); this.drawMap(g, this.w, this.h); } g.drawImage(this.overlay, 0, 0); }
  destroy() { this.map?.remove(); this.el.replaceChildren(); }
}
export interface Pass { /** No map, only highlighted areas on a clear background. */ clear?: boolean; /** No elements at all. */ bare?: boolean; only?: (l: Layer) => boolean; part?: DrawCtx['part'] }
const PIECES = ['dim', 'shadow', 'fill', 'solid', 'glow', 'line'];
type StreetKind = 'land' | 'water' | 'road' | 'building' | '3d' | 'country' | 'city' | 'roadname' | 'poi' | 'edge';
function streetKind(y: any): StreetKind { const s = y['source-layer']; if (y.type === 'symbol') return s === 'place' ? /country|continent/.test(y.id) ? 'country' : 'city' : s === 'transportation_name' || s === 'transportation' ? 'roadname' : 'poi'; if (s === 'boundary') return 'edge'; if (s === 'transportation') return 'road'; if (s === 'building') return 'building'; if (s === 'water' || s === 'waterway') return 'water'; return 'land'; }
const mixHex = (a: string, b: string, f: number) => { const x = parseInt(a.slice(1), 16), y = parseInt(b.slice(1), 16), m = (s: number) => Math.round((x >> s & 255) * (1 - f) + (y >> s & 255) * f) << s; return '#' + (m(16) | m(8) | m(0)).toString(16).padStart(6, '0'); };
const smooth = (a: number, b: number, x: number) => { const u = clamp((x - a) / (b - a), 0, 1); return u * u * (3 - 2 * u); };
const ch = new MessageChannel(), q: (() => void)[] = []; ch.port1.onmessage = () => q.shift()?.();
/** Timers are slowed down in background tabs; message channels are not. */
export const tick = (ms = 0) => new Promise<void>(r => { if (ms > 4 && !document.hidden) { setTimeout(r, ms); return; } const end = performance.now() + ms; const go = () => performance.now() >= end ? r() : (q.push(go), ch.port2.postMessage(0)); q.push(go); ch.port2.postMessage(0); });
