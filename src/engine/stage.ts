/* One map plus its 2D overlay. The preview and the exporter both use this class, so they match. */
import * as ml from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import type { Feature } from 'geojson';
import { Air } from './atmosphere';
import { DEG, sceneCam } from './camera';
import { draw, imagesReady, phase, vignette } from './overlay';
import { registerImagery } from './imagery';
import { groundAt, loadGround, loadRegions, net, registerPack } from './pack';
import { loadPlaces, loadWorld, shape } from './places';
import { BORDER_COLOR, buildStyle } from './style';
import type { Boundary, Cam, HighlightLayer, Layer, Look, Project, Scene } from './types';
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
  private hl = new Map<string, { key: string; ready: boolean }>(); private styleKey = ''; private streetIn: Promise<void> | null = null; private streetLayers: { id: string; vis: string }[] = [];
  private cur: { project: Project; scene: Scene; t: number; cam: Cam; ground: number } | null = null;
  private mapBox: HTMLDivElement; onDraw: (() => void) | null = null; ready!: Promise<void>; errors = new Set<string>();
  constructor(public el: HTMLElement) {
    this.mapBox = document.createElement('div'); this.mapBox.className = 'stage-map'; this.overlay = document.createElement('canvas'); this.overlay.className = 'stage-overlay'; el.append(this.mapBox, this.overlay);
  }
  init(w: number, h: number) {
    return this.ready ??= (async () => {
      await bootWorld(); const regions = await loadRegions(); this.size(w, h);
      const m = this.map = new ml.Map({ container: this.mapBox, style: buildStyle(regions), interactive: false, attributionControl: false, fadeDuration: 0, pixelRatio: 1, maxPitch: 85, minZoom: -2, maxZoom: 20, renderWorldCopies: false, centerClampedToGround: false, trackResize: false, maxCanvasSize: [8192, 8192], canvasContextAttributes: { antialias: true, powerPreference: 'high-performance' }, maxTileCacheZoomLevels: 6 } as ml.MapOptions);
      m.on('error', e => { const s = String((e as any).error?.message || e); if ((e as any).sourceId === 'hd' && ++this.hdFails > 5 && !this.hdOk) { net.hd = false; this.styleKey = ''; net.listeners.forEach(f => f()); this.refresh(); } if (this.errors.size < 40) this.errors.add(s); });
      m.on('sourcedata', e => { if (e.sourceId === 'hd' && e.tile && (e.tile as any).state === 'loaded') this.hdOk = true; });
      m.on('render', () => { this.paint(); this.onDraw?.(); });
      await new Promise<void>(r => m.once('style.load', () => r())); m.addLayer(this.air);
    })();
  }
  /** The map is drawn slightly larger than the frame, because MapLibre can miss a sliver of tile at the very edge. */
  private bleed = 0;
  /** Copies the visible part of the map onto a canvas of any size. */
  drawMap(g: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D, w: number, h: number) { const m = this.bleed; g.drawImage(this.map.getCanvas(), m, m, this.w, this.h, 0, 0, w, h); }
  size(w: number, h: number) {
    w = Math.max(2, Math.round(w)); h = Math.max(2, Math.round(h)); if (w === this.w && h === this.h) return;
    this.w = w; this.h = h; const m = this.bleed = Math.ceil(w * .0125); this.mapBox.style.width = w + m * 2 + 'px'; this.mapBox.style.height = h + m * 2 + 'px'; this.mapBox.style.setProperty('--bleed', -m + 'px'); this.overlay.width = w; this.overlay.height = h; this.map?.resize(); if (this.cur) { this.syncAir(); this.pose(); }
  }
  /** Shows one moment of one scene. `cam` overrides the timeline while the user is framing a shot. */
  show(project: Project, scene: Scene, prev: Scene | undefined, t: number, cam?: Cam | null) {
    if (!this.map?.style) return;
    const c = cam ?? sceneCam(scene, prev, t), ex = this.style(project, scene.look, c);
    this.cur = { project, scene, t, cam: c, ground: groundAt(c.lng, c.lat) * ex * smooth(6.5, 9, c.zoom) };
    this.highlights(scene.layers, project.boundary, t); this.syncAir(); this.pose(); this.map.triggerRepaint();
  }
  private pose() {
    const { cam: c, ground } = this.cur!, k = Math.log2(this.h / 1080);
    this.map.setVerticalFieldOfView(2 * Math.atan(Math.tan(c.fov * DEG / 2) * (1 + 2 * this.bleed / this.h)) / DEG);
    this.map.jumpTo({ center: [c.lng, c.lat], zoom: c.zoom + k + Math.log2(Math.cos(c.lat * DEG)), bearing: c.bearing, pitch: c.pitch, roll: c.roll, elevation: ground } as ml.JumpToOptions);
  }
  private hdFails = 0; private hdOk = false; private prev: Scene | undefined;
  refresh() { if (this.cur) { const { project, scene, t, cam } = this.cur; this.show(project, scene, this.prev, t, cam); } }
  private exag = -1;
  private style(p: Project, l: Look, c: Cam) {
    const m = this.map, key = [l.style, p.hd, p.boundary, l.borders, l.buildings].join();
    if (key !== this.styleKey) {
      this.styleKey = key;
      for (const y of m.getStyle().layers) {
        const [grp, id] = y.id.split(':'); if (!id) continue; let on: boolean;
        if (grp === 'g') continue; else if (grp === 'b') on = l.borders > 0; else if (grp === 'st') continue; else on = grp === l.style;
        if (y.id === 'satellite:hd') on = on && p.hd && net.hd;
        m.setLayoutProperty(y.id, 'visibility', on ? 'visible' : 'none');
      }
      if (l.style === 'street' || l.buildings) this.street(l);
      for (const s of this.streetLayers) m.setLayoutProperty(s.id, 'visibility', (l.style === 'street' && !s.id.includes('building-3d')) || (l.buildings && s.id === 'st:building-3d') ? s.vis as 'visible' : 'none');
      const kinds = ['border', ...(p.boundary === 'defacto' ? ['defacto'] : p.boundary === 'un' ? ['un'] : [])], col = BORDER_COLOR[l.style];
      m.setFilter('b:line', ['in', ['get', 'kind'], ['literal', kinds]]);
      m.setPaintProperty('b:line', 'line-color', col); m.setPaintProperty('b:coast', 'line-color', col);
    }
    const S = this.h / 1080, z = c.zoom + Math.log2(S);
    m.setPaintProperty('b:line', 'line-width', 1.5 * S); m.setPaintProperty('b:line', 'line-opacity', l.borders); m.setPaintProperty('b:coast', 'line-width', 1.1 * S); m.setPaintProperty('b:coast', 'line-opacity', l.style === 'satellite' || l.style === 'street' ? 0 : l.borders * .6);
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
        const id = 'st:' + y.id, vis = y.layout?.visibility ?? 'visible'; if (y.type === 'fill-extrusion') continue;
        m.addLayer({ ...y, id, ...(y.source ? { source: 'st-' + y.source } : {}), layout: { ...y.layout, visibility: 'none' } }, 'b:line'); this.streetLayers.push({ id, vis });
      }
      const src = Object.keys(s.sources).find(k => s.sources[k].type === 'vector');
      if (src) { m.addLayer({ id: 'st:building-3d', type: 'fill-extrusion', source: 'st-' + src, 'source-layer': 'building', minzoom: 13, layout: { visibility: 'none' }, filter: ['!=', ['get', 'hide_3d'], true], paint: { 'fill-extrusion-color': ['interpolate', ['linear'], ['coalesce', ['get', 'render_height'], 5], 0, '#c9cfd6', 60, '#e8edf2'], 'fill-extrusion-height': ['interpolate', ['linear'], ['zoom'], 13, 0, 14.5, ['coalesce', ['get', 'render_height'], 5]], 'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], 0], 'fill-extrusion-opacity': .92 } }, 'g:clouds'); this.streetLayers.push({ id: 'st:building-3d', vis: 'visible' }); }
      this.styleKey = ''; this.refresh();
    }); void l;
  }
  // ---------- highlighted areas live inside the map, so they follow the terrain
  private highlights(layers: Layer[], b: Boundary, t: number) {
    const m = this.map, S = this.h / 1080, want = new Set<string>();
    for (const l of layers) {
      if (l.type !== 'highlight') continue; want.add(l.id);
      const key = l.place + b, have = this.hl.get(l.id);
      if (!have || have.key !== key) { const e = { key, ready: false }; this.hl.set(l.id, e); shape(l.place, b).then(f => { if (f && this.hl.get(l.id) === e) { this.addShape(l.id, f); e.ready = true; if (this.cur) { this.highlights(this.cur.scene.layers, b, this.cur.t); m.triggerRepaint(); } } }); continue; }
      if (!have.ready) continue; this.paintShape(l, phase(l, t), S);
    }
    for (const id of [...this.hl.keys()]) if (!want.has(id)) { this.drop(id); this.hl.delete(id); }
  }
  private drop(id: string) { for (const k of ['dim', 'fill', 'glow', 'line']) if (this.map.getLayer(`h-${id}-${k}`)) this.map.removeLayer(`h-${id}-${k}`); for (const k of ['a', 'l', 'm']) if (this.map.getSource(`h-${id}-${k}`)) this.map.removeSource(`h-${id}-${k}`); }
  private addShape(id: string, f: Feature) {
    this.drop(id); const m = this.map, g = f.geometry, ps = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
    const src = (k: string, geometry: any, x = {}) => m.addSource(`h-${id}-${k}`, { type: 'geojson', tolerance: .15, data: { type: 'Feature', properties: {}, geometry }, ...x });
    src('a', g); src('l', { type: 'MultiLineString', coordinates: ps.flat() }, { lineMetrics: true });
    src('m', { type: 'Polygon', coordinates: [[[-180, -85.05], [180, -85.05], [180, 85.05], [-180, 85.05], [-180, -85.05]], ...ps.map(p => p[0])] });
    const line = { layout: { 'line-join': 'round', 'line-cap': 'round' } as const };
    m.addLayer({ id: `h-${id}-dim`, type: 'fill', source: `h-${id}-m`, paint: { 'fill-color': '#050b14', 'fill-opacity': 0, 'fill-antialias': false } }, 'g:clouds');
    m.addLayer({ id: `h-${id}-fill`, type: 'fill', source: `h-${id}-a`, paint: { 'fill-opacity': 0, 'fill-antialias': false } }, 'g:clouds');
    m.addLayer({ id: `h-${id}-glow`, type: 'line', source: `h-${id}-l`, ...line, paint: { 'line-opacity': 0 } }, 'g:clouds');
    m.addLayer({ id: `h-${id}-line`, type: 'line', source: `h-${id}-l`, ...line, paint: { 'line-opacity': 0 } }, 'g:clouds');
  }
  private paintShape(l: HighlightLayer, p: ReturnType<typeof phase>, S: number) {
    const m = this.map, id = (k: string) => `h-${l.id}-${k}`, set = (k: string, a: string, v: any) => m.setPaintProperty(id(k), a as any, v), on = p.on;
    for (const k of ['dim', 'fill', 'glow', 'line']) m.setLayoutProperty(id(k), 'visibility', on && (k !== 'dim' || l.dim > 0) && (k !== 'glow' || l.glow > 0) ? 'visible' : 'none'); if (!on) return;
    const drawing = l.inAnim === 'draw', e = drawing ? 1 - (1 - p.i) ** 2 : 1, f = (drawing ? smooth(.35, 1, p.i) : p.a) * p.o, la = (drawing ? 1 : p.a) * p.o;
    set('dim', 'fill-opacity', l.dim * f); set('fill', 'fill-color', l.color); set('fill', 'fill-opacity', l.fill * f);
    const grad = e >= .999 ? ['interpolate', ['linear'], ['line-progress'], 0, l.color, 1, l.color] : ['step', ['line-progress'], l.color, Math.max(.0005, e), 'rgba(0,0,0,0)'];
    set('line', 'line-gradient', grad); set('line', 'line-width', l.line * S); set('line', 'line-opacity', la);
    set('glow', 'line-gradient', grad); set('glow', 'line-width', l.line * S * 5 + 10 * S); set('glow', 'line-blur', l.line * S * 4 + 8 * S); set('glow', 'line-opacity', la * l.glow * .7);
  }
  elev = (lng: number, lat: number) => { if (this.exag <= 0 || !this.cur || this.cur.cam.zoom < 4) return 0; return Math.max(0, this.map.queryTerrainElevation([lng, lat]) ?? 0); };
  private paint() {
    if (!this.cur) return; const { scene, cam, ground, t } = this.cur, g = this.overlay.getContext('2d')!;
    g.clearRect(0, 0, this.w, this.h); vignette(g, this.w, this.h, scene.look.vignette);
    draw({ g, w: this.w, h: this.h, cam, ground, elev: this.elev, t, lightMap: ['minimal', 'street', 'topographic'].includes(scene.look.style) }, scene.layers);
  }
  /** Called just before MapLibre draws, so the air pass matches the camera. */
  syncAir() { if (!this.cur) return; const { scene, cam, ground } = this.cur, w = this.w + this.bleed * 2, h = this.h + this.bleed * 2, k = h / this.h; this.air.state = { cam: { ...cam, zoom: cam.zoom - Math.log2(k), fov: 2 * Math.atan(Math.tan(cam.fov * DEG / 2) * k) / DEG }, ground: ground, w, h, amount: scene.look.atmosphere, stars: scene.look.stars, sun: scene.look.sun, day: scene.look.style !== 'dark' }; }

  // ---------- frame-accurate rendering
  pending() { return this.streetIn && !this.streetLayers.length ? true : [...this.hl.values()].some(x => !x.ready) || !this.map.loaded() || !this.map.areTilesLoaded(); }
  /** Draws the current moment and waits until every tile it needs has arrived. When all is ready the map is drawn once. */
  async settle(timeout = 15000) {
    const t0 = performance.now(), missing = () => [...this.hl.values()].some(x => !x.ready) || !this.map.areTilesLoaded();
    for (;;) {
      const before = missing(); this.map.redraw(); if (!before && !this.pending()) return true;
      if (performance.now() - t0 > timeout) return false; if (this.pending()) await this.drained(60);
    }
  }
  /** Waits until the graphics card has finished what it was given, so slow machines never build up a queue. */
  private async drained(ms: number) {
    const gl = (this.map as any).painter?.context?.gl as WebGL2RenderingContext | undefined, f = gl?.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl?.flush(); await tick(ms);
    if (gl && f) { for (let i = 0; i < 400 && gl.clientWaitSync(f, 0, 0) === gl.TIMEOUT_EXPIRED; i++) await tick(15); gl.deleteSync(f); }
  }
  prepare(s: Scene) { return imagesReady(s.layers); }
  /** Copies map and overlay onto a canvas. Pass `fresh` when the map was drawn in this same task. */
  compose(g: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D, fresh = false) { if (!fresh) this.map.redraw(); this.drawMap(g, this.w, this.h); g.drawImage(this.overlay, 0, 0); }
  destroy() { this.map?.remove(); this.el.replaceChildren(); }
}
const smooth = (a: number, b: number, x: number) => { const u = clamp((x - a) / (b - a), 0, 1); return u * u * (3 - 2 * u); };
const ch = new MessageChannel(), q: (() => void)[] = []; ch.port1.onmessage = () => q.shift()?.();
/** Timers are slowed down in background tabs; message channels are not. */
export const tick = (ms = 0) => new Promise<void>(r => { if (ms > 4 && !document.hidden) { setTimeout(r, ms); return; } const end = performance.now() + ms; const go = () => performance.now() >= end ? r() : (q.push(go), ch.port2.postMessage(0)); q.push(go); ch.port2.postMessage(0); });
