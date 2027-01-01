/* Labels, markers, routes and images, drawn in 2D over the map at any resolution. */
import { rose, sheetOver, sheetUnder } from './paper';
import type { Feature } from 'geojson';
import { mechanisms } from './mech';
import { borders, focus, type Ground } from './trace';
import type { Cam, EffectLayer, Fx, Head, Layer, LngLat, Look, RouteLayer, ShapeLayer, TextStyle } from './types';
import { clamp, lifeDur, lifeStart } from './types';
import { DEG, RE, attach, flatProjector, heading, projector, radiusPx, type Projector } from './camera';
import { ahead, arcHeight, arrival, locate, lod, along, progressAt, routeAt, routePath, type Part } from './routes';
import { area, live, settled, fxV, hasFx, phaseOf, pose, roundOf, springy, warp, type Pose } from './fx';
import { figure } from './figures';
import { NOLINE, dhow, kasbah, minaret, seal, wayCompany, wayOver, wayUnder, type Way } from './way';
import { TYPE, counted, typed, type Setter } from './type';
import { resolve } from './props';
import { era, eraMix } from './era';
import { STORY, story, textKit } from './story';
import { footage } from './footage';
import './motion';   // tells the camera how to run its movements

export const FONT: Record<TextStyle['font'], { name: string; css: string; stretch: CanvasFontStretch }> = {
  archivo: { name: 'Archivo', css: '"Archivo Variable"', stretch: 'normal' },
  wide: { name: 'Archivo Expanded', css: '"Archivo Variable"', stretch: 'expanded' },
  caslon: { name: 'Libre Caslon', css: '"Libre Caslon Text"', stretch: 'normal' },
  kufi: { name: 'Noto Kufi Arabic', css: '"Noto Kufi Arabic Variable"', stretch: 'normal' },
};
const FALLBACK = ', "Noto Kufi Arabic Variable", "Noto Sans Tifinagh", system-ui, sans-serif';
import { focusOf } from './event';
export { era, yearAt } from './era';
export interface Phase { /** What is left while it is erased, 1 before that. */ e: number; on: boolean; i: number; o: number; a: number; s: number; local: number }
/** What is erased by running its drawing backwards. Everything else is wiped away. */
const BACK = new Set(['highlight', 'links', 'data', 'panel', 'event']);
/** An element that goes by being erased needs to be one that can be drawn. */
export const rubbed = <T extends Layer>(l: T, t: number): T => l.outAnim === 'erase' && l.inAnim !== 'draw' && BACK.has(l.type) && phase(l, t).e < 1 ? { ...l, inAnim: 'draw' } : l;
export function phase(l: Layer, t: number): Phase {
  const local = t - lifeStart(l), on = !l.hidden && t >= l.start - 1e-6 && t < l.start + l.dur && (!l.era || era.year === null || era.year >= l.era[0] && era.year <= l.era[1]);
  const left = lifeDur(l) - local, go = l.outAnim === 'none' || l.outDur <= 0 ? 1 : clamp(left / l.outDur, 0, 1), rub = l.outAnim === 'erase', e = rub ? go : 1, o = rub ? 1 : go, in1 = l.inAnim === 'none' || l.inDur <= 0 ? 1 : clamp(local / l.inDur, 0, 1), i = rub && BACK.has(l.type) ? Math.min(in1, e) : in1;
  const m = eraMix(l.when), soft = 1 - (1 - i) ** 3, a = m.a * (l.inAnim === 'draw' ? Math.min(1, i * 4) : soft) * o * (l.opacity ?? 1);
  return { e, on: on && m.a > 0, i, o, a, local, s: (l.inAnim === 'scale' ? back(i) : 1) * (l.outAnim === 'scale' ? .6 + .4 * o : 1) };
}
const back = (x: number) => 1 + 2.2 * (x - 1) ** 3 + 1.2 * (x - 1) ** 2;
const images = new Map<string, HTMLImageElement>();
export function image(src: string) { let i = images.get(src); if (!i) { i = new Image(); i.src = src; images.set(src, i); } return i; }
export const imagesReady = (ls: Layer[]) => Promise.all(ls.flatMap(l => { const u = l.type === 'image' && !l.clip ? l.src : l.type === 'route' ? l.icon : ''; return u ? [image(u).decode().then(() => true, () => false)] : []; }));
/** Elements that are switched on. One soloed element hides the others. */
export const visible = (ls: Layer[]) => { const solo = ls.some(l => l.solo); return ls.filter(l => !l.hidden && (!solo || l.solo)); };
const rgba = (hex: string, a: number) => { const n = parseInt(hex.slice(1), 16); return `rgba(${n >> 16},${n >> 8 & 255},${n & 255},${a})`; };
const lum = (hex: string) => { const n = parseInt(hex.slice(1), 16); return ((n >> 16) * .3 + (n >> 8 & 255) * .59 + (n & 255) * .11) / 255; };

type G = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
export interface DrawCtx { g: G; w: number; h: number; cam: Cam; ground: number; elev: (lng: number, lat: number) => number; t: number; lightMap: boolean; flat?: boolean; /** Outline of a highlighted area. */ shape?: (id: string) => Feature | undefined; /** Copies the map as it is on screen. */ map?: (g: CanvasRenderingContext2D) => void; /** Given when the whole picture is drawn, for what belongs to the map itself. */ look?: Look; selected?: string | null; only?: (l: Layer) => boolean; part?: 'line' | 'head' | 'names' }

export function draw(c: DrawCtx, layers: Layer[]) {
  const { g, w, h } = c, S = h / 1080, m = Math.min(w, h) / 1080 / S, P = (c.flat ? flatProjector : projector)(c.cam, c.ground);   // m keeps type a steady size in tall frames
  g.save(); g.translate(w / 2, h / 2); g.scale(S, S); g.lineCap = g.lineJoin = 'round';
  const now = visible(layers).filter(l => (!c.only || c.only(l)) && c.t >= l.start - 1e-6 && c.t < l.start + l.dur).map(l => rubbed(resolve(l, c.t), c.t)).reverse();   // the top row of the timeline is drawn last
  const told = new Set(now.filter(l => l.type === 'label' && l.lead && phase(l, c.t).on).map(l => (l as any).text.trim().toLowerCase())); now.forEach((l, i) => { if (l.type === 'label' && era.year !== null && l.text.includes('{year}')) now[i] = { ...l, text: l.text.replaceAll('{year}', String(era.year)) }; else if (told.size && l.type === 'marker' && told.has(l.text.trim().toLowerCase())) now[i] = { ...l, text: '' }; else if (told.size && l.type === 'route' && l.stops && l.pts.some(p => told.has(p.name.trim().toLowerCase()))) now[i] = { ...l, pts: l.pts.map(p => told.has(p.name.trim().toLowerCase()) ? { ...p, name: '' } : p) }; });
  if (c.look?.ink) now.forEach((l, i) => { if (l.type === 'label' && l.color.toLowerCase() === '#ffffff') now[i] = { ...l, color: c.look!.ink! }; });
  if (c.look?.deco) sheetUnder(g, c.cam, P, w / S, 1080, c.look); areas(c, P, now, S);
  if (c.look?.deco) sheetOver(g, c.cam, w / S, 1080, c.look);
  const kit = textKit(g, { text, setFont, rtl, dot }, c, P, w / S, m); story(kit, now, 'map', layers);
  for (const l of now) if (l.type === 'route') route(c, P, l, phase(l, c.t), m);
  for (const l of now) {
    if (l.type === 'route' || l.type === 'highlight' || l.type === 'look' || l.type === 'effect' || l.type === 'image' && l.bounds || l.type === 'panel' || l.type === 'links' || l.type === 'data' || l.type === 'event') continue;
    const p = phase(l, c.t); if (!p.on) continue; const z = pose(l, c.t);
    if (l.type === 'shape' && l.form === 'circle') { g.save(); g.globalAlpha = p.a * (z?.a ?? 1); circle(c, P, l, p.s * (z?.s ?? 1) * (l.scale ?? 1) * (l.inAnim === 'draw' ? p.i : 1) * p.e); g.restore(); continue; }
    const q = l.type === 'label' && l.fix ? { x: l.fix[0] * w / S / 2, y: l.fix[1] * 540, vis: 1 } : P(l.lng, l.lat, c.elev(l.lng, l.lat)); if (!q || q.vis <= 0) continue;
    g.save(); g.translate(q.x, q.y); g.scale(m, m); g.translate(l.dx ?? 0, l.dy ?? 0); if (z) under(g, l, z, q.vis * p.a, c.t); if (z && (z.dx || z.dy)) g.translate(z.dx, z.dy);
    const rot = (l.rot ?? 0) + (z?.rot ?? 0), sc = (l.scale ?? 1) * (z?.s ?? 1); if (rot) g.rotate(rot * DEG); if (sc !== 1 || z && z.sx !== 1) g.scale(sc * (z?.sx ?? 1), sc); g.globalAlpha = p.a * q.vis * (z?.a ?? 1); if (g.globalAlpha <= 0 && !z?.extra.length) { g.restore(); continue; }
    if (z && z.blur > .3) g.filter = `blur(${(z.blur * S * m).toFixed(2)}px)`;
    const [bw, bh] = l.ax || l.ay || z?.masks.length ? extent(g, l) : [0, 0]; if (bw && (l.ax || l.ay)) g.translate(-(l.ax ?? 0) * bw / 2, -(l.ay ?? 0) * bh / 2);
    if (z?.masks.length) for (const k of z.masks) cover(g, k, bw, bh, l);
    if (l.type === 'marker') {
      const lock = z?.extra.find(e => e.f.k === 'lock'), call = z?.extra.find(e => e.f.k === 'callout'), pen = z?.extra.find(e => e.f.k === 'sketch' || e.f.k === 'press'); if (l.shape === 'kasbah') kasbah(g, l.size / 62, pen?.u ?? p.i, '#3a2413', l.color); else if (l.shape === 'minaret') minaret(g, l.size / 62, pen?.u ?? p.i, '#3a2413', l.color); else if (l.shape === 'rose') rose(g, l.size * .5, pen?.u ?? p.i, 0, '#3a2413', l.color, '#f3e6c6'); else if (l.shape === 'seal') seal(g, l.size * .5, 1, pen?.x ?? p.i, l.color); else if (l.shape === 'ink') inkDot(g, l.size, pen?.u ?? p.i, l.color); else marker(g, l.shape, l.size, l.color, p, l.dur - p.local, l.beat, l.beats); if (lock) brackets(g, l.size, lock.f, lock.u, l.color);
      if (l.text) {
        const k = z ? (l.inAnim === 'none' ? 1 : p.i) : clamp((p.local - Math.min(.35, l.inDur * .5)) / Math.max(.25, l.inDur), 0, 1);
        if (call) callout(g, call.f, call.u, l.text, '', l.style, c.lightMap ? (c.look?.ink ?? '#33230f') : '#ffffff', c.lightMap); else {
          g.globalAlpha = p.o * (l.opacity ?? 1) * q.vis * (z?.a ?? 1) * (l.inAnim === 'none' ? 1 : 1 - (1 - k) ** 3);
          const gap = l.shape === 'kasbah' || l.shape === 'minaret' || l.shape === 'rose' || l.shape === 'seal' ? l.size * .62 : l.shape === 'pin' ? l.size * .55 + 8 : l.size * .5 + 10;
          text(g, l.text, '', l.style, l.inAnim === 'none' ? 1 : k, 'rise', c.lightMap, gap + (l.inAnim === 'none' ? 0 : ((1 - k) ** 2) * -10), l.shape === 'pin' ? -l.size * 1.05 : 0, 'left', c.lightMap && l.style.look === 'plain' ? (c.look?.ink ?? '#33230f') : '#ffffff', z); }
      }
    } else if (l.type === 'label') {
      const third = z?.extra.find(e => e.f.k === 'third'), call = z?.extra.find(e => e.f.k === 'callout'), way = z?.extra.find(e => TYPE.has(e.f.k) && e.f.k !== 'count' && e.f.k !== 'gleam') ?? z?.extra.find(e => TYPE.has(e.f.k)), num = way && way.f.k !== 'count' ? z?.extra.find(e => e.f.k === 'count') : undefined, lie = z?.extra.find(e => e.f.k === 'surface'); g.scale(p.s, p.s); if (lie) lay(c, P, g, l, lie.f, S * m); if (num) l.text = counted(l.text, num.f, num.u);
      if (third) lower(g, l.text, l.sub, l.style, third.f, third.u, l.color, c.lightMap); else if (call) callout(g, call.f, call.u, l.text, l.sub, l.style, l.color, c.lightMap);
      else if (way) typed(g, { str: l.text, sub: l.sub, st: l.style, color: l.color, accent: way.f.color ?? (way.f.k === 'write' ? l.color : '#F5C542') }, setter(l.style, l.color, c.lightMap), way.f, way.u, way.x ?? 1, way.f.side === 'loop' ? way.n : null, c.t);
      else text(g, l.text, l.sub, l.style, p.i, l.inAnim, c.lightMap, 0, l.inAnim === 'rise' ? (1 - p.i) ** 3 * 26 : 0, 'center', l.color, z);
    } else if (l.type === 'shape') flat(g, l, l.inAnim === 'draw' ? p.i : 1); else {
      picture(c, g, l, p, q, w / S, m, S);
    }
    g.restore();
  }
  story(kit, now, 'frame', layers); g.restore(); for (const l of now) if (l.type === 'effect') { const p = phase(l, c.t); if (p.on) effect(g, w, h, l, p, c.t); }
}

/** A picture standing over its place. It can grow until it is the whole frame, which is how a map gives way to an archive photo or to footage. */
function picture(c: DrawCtx, g: G, l: Extract<Layer, { type: 'image' }>, p: Phase, q: { x: number; y: number }, FW: number, m: number, S: number) {
  const mv = l.clip ? footage.frame(l, c.t) : null, im = mv ?? image(l.src || EMPTY), ready = mv ? true : (im as HTMLImageElement).complete && (im as HTMLImageElement).naturalWidth > 0 && !!l.src, f = clamp(l.full ?? 0, 0, 1), e = f * f * (3 - 2 * f), W0 = l.size, H0 = W0 / l.ratio, s = l.inAnim === 'scale' ? p.s : 1, y = -34 + (l.inAnim === 'rise' ? ((1 - p.i) ** 3) * 26 : 0), kind = l.frame ?? 'card', base = kind === 'polaroid' ? W0 * .16 : kind === 'archive' ? 14 : 0;
  g.scale(s, s); if (e < 1 && kind !== 'plain') { g.save(); g.globalAlpha *= 1 - e; g.strokeStyle = 'rgba(255,255,255,.9)'; g.lineWidth = 2; g.beginPath(); g.moveTo(0, 0); g.lineTo(0, y); g.stroke(); dot(g, 0, 0, 5, l.color); g.restore(); }
  // the frame of the picture in units of the card, from the place on the map to the middle of the screen
  const cx = -(q.x / m + (l.dx ?? 0)), cy = -(q.y / m + (l.dy ?? 0)), far = Math.max(FW / m, 1080 / m * l.ratio), W = W0 + (far - W0) * e, H = W / l.ratio, X = cx * e, Y = (y - H0 / 2 - 5 - base) * (1 - e) + cy * e, pad = kind === 'polaroid' ? 14 : kind === 'archive' ? 18 : 5, col = kind === 'archive' ? '#e9dcc0' : '#fff';
  if (kind !== 'plain' && e < 1) { g.save(); g.shadowColor = 'rgba(0,0,0,.45)'; g.shadowBlur = 30 * S; g.shadowOffsetY = 10 * S; g.fillStyle = col; rr(g, X - W / 2 - pad, Y - H / 2 - pad, W + pad * 2, H + pad * 2 + base, kind === 'card' ? 5 : 2); g.fill(); g.restore(); }
  if (ready) { g.save(); g.beginPath(); g.rect(X - W / 2, Y - H / 2, W, H); g.clip(); g.drawImage(im, X - W / 2, Y - H / 2, W, H); if (kind === 'archive' && e < 1) { g.globalAlpha *= .32 * (1 - e); g.fillStyle = '#a5793f'; g.globalCompositeOperation = 'multiply'; g.fillRect(X - W / 2, Y - H / 2, W, H); } g.restore(); }
  else { g.save(); g.fillStyle = '#1c2a3a'; g.fillRect(X - W / 2, Y - H / 2, W, H); g.strokeStyle = 'rgba(255,255,255,.35)'; g.lineWidth = 2; g.setLineDash([12, 9]); g.strokeRect(X - W / 2 + 12, Y - H / 2 + 12, W - 24, H - 24); g.setLineDash([]); g.beginPath(); g.moveTo(X - W * .09, Y + H * .03); g.lineTo(X - W * .02, Y - H * .09); g.lineTo(X + W * .03, Y - H * .02); g.lineTo(X + W * .055, Y - H * .05); g.lineTo(X + W * .1, Y + H * .03); g.closePath(); g.stroke(); text(g, l.wants ?? 'Placeholder: add your picture', '', { font: 'archivo', size: Math.max(17, W * .042), weight: 600, tracking: 0, caps: false, look: 'plain' }, 1, 'none', false, X, Y + H * .16, 'center', '#ffffff'); g.restore(); }
  if (l.caption) { const under = kind === 'polaroid' && e < .5; g.globalAlpha *= under ? 1 - e * 2 : 1; text(g, l.caption, '', { font: kind === 'archive' ? 'caslon' : 'archivo', size: 24 + 14 * e, weight: 600, tracking: 0, caps: false, look: 'plain' }, 1, 'none', c.lightMap && e < .5, X, under ? Y + H / 2 + pad + base * .45 : e > .5 ? cy + 1080 / m / 2 - 90 : Y - H / 2 - pad - 24, 'center', under ? '#26201a' : '#ffffff'); }
}
const EMPTY = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
/** Sets text the way the rest of the film does. Far above the picture stands for: only the second line. */
const setter = (st: TextStyle, color: string, lightMap: boolean): Setter => ({ font: setFont, rtl, text: (g, str, sub, y) => { if (y > -1e8) { text(g, str, sub, st, 1, 'none', lightMap, 0, y, 'center', color); return; } const s = st.size * .42, H = st.size * (st.lead ?? 1.12) * str.split('\n').length + s * 1.5; text(g, sub, '', { ...st, size: s, weight: 500, tracking: .04, caps: false }, 1, 'none', lightMap, 0, H / 2 - s * .7, 'center', color); } });
/** Lays the drawing plane on the ground around a place, so a text turns, tilts and grows with the map. */
function lay(c: DrawCtx, P: Projector, g: G, l: { lng: number; lat: number; text: string; sub: string; style: TextStyle }, f: Fx, unit: number) { const o = P(l.lng, l.lat, c.elev(l.lng, l.lat)); if (!o) return; const d = .2, k = Math.cos(l.lat * DEG), e = P(l.lng + d / k, l.lat, 0), n = P(l.lng, l.lat + d, 0); if (!e || !n) return; const km = d * 111.2, s = fxV(f, 'km') * f.power / Math.max(1, width(g, l.text, l.sub, l.style)) / km, m = c.h / 1080 / unit, a = fxV(f, 'turn') * DEG, X = [(e.x - o.x) * s * m, (e.y - o.y) * s * m], Y = [-(n.x - o.x) * s * m, -(n.y - o.y) * s * m]; g.transform(X[0], X[1], Y[0], Y[1], 0, 0); g.rotate(a); }
let copy: HTMLCanvasElement | null = null;
/** Borders and focus of highlighted areas, under all text and routes. */
function areas(c: DrawCtx, P: Projector, now: Layer[], S: number) {
  const run = now.flatMap(l => { if (l.type !== 'highlight') return []; const p = phase(l, c.t), x = p.on ? area(l, c.t) : null, f = c.shape?.(l.id); return x && f && (x.own.length || x.rest.length || x.form.length) ? [{ l, x, f, a: p.a }] : []; }); if (!run.length) return; let have = false;
  const W = c.w / S, gr: Ground = { g: c.g, W, S, t: c.t, P, elev: c.elev, zoom: c.cam.zoom, flat: c.flat, pic: () => { if (!c.map) return null; if (have) return copy; copy ??= document.createElement('canvas'); if (copy.width !== c.w || copy.height !== c.h) { copy.width = c.w; copy.height = c.h; } const g = copy.getContext('2d')!; g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, c.w, c.h); c.map(g); if (c.look?.deco) { g.translate(c.w / 2, c.h / 2); g.scale(S, S); sheetUnder(g, c.cam, P, W, 1080, c.look); } have = true; return copy; } };
  for (const r of run) focus(gr, r.l, r.f, r.x, r.a); for (const r of run) mechanisms(gr, r.l, r.f, r.x, r.a); for (const r of run) borders(gr, r.l, r.f, r.x, r.a * r.x.line);
}
// ---------- parts of the animations
/** Uncovers an element from one side. */
function cover(g: G, k: Pose['masks'][number], w: number, h: number, l: Layer) {
  if (k.f >= 1) return; const pad = 30 + (l.type === 'label' ? l.style.size * .8 : 0), W = w + pad * 2, H = h + pad * 2, tall = l.type === 'image' ? h / 2 + 34 : 0, c = Math.cos(k.dir), s = -Math.sin(k.dir), R = (Math.abs(c) * W + Math.abs(s) * H) / 2, e = -R + 2 * R * k.f + (k.soft > 0 ? k.soft * R * (k.f - 1) * .5 : 0); g.translate(0, -tall); g.beginPath(); const px = -s, py = c, far = R * 2 + 400;
  g.moveTo(c * e + px * far, s * e + py * far); g.lineTo(c * e - px * far, s * e - py * far); g.lineTo(-c * far - px * far, -s * far - py * far); g.lineTo(-c * far + px * far, -s * far + py * far); g.closePath(); g.clip(); g.translate(0, tall); if (k.soft > 0) g.globalAlpha *= clamp(k.f * (1 + k.soft * 1.5), 0, 1);
}
/** Rings, light and shadow that lie on the ground below a point. */
function under(g: G, l: Layer, z: Pose, a: number, t: number) {
  const size = l.type === 'marker' ? l.size : l.type === 'label' ? l.style.size : 60, a0 = a; if (z.ground > .01) { g.save(); g.globalAlpha = a * z.a * .45 * (1 - z.ground * .6); g.fillStyle = '#000'; g.beginPath(); g.ellipse(0, 3, size * (.24 + .34 * z.ground), size * (.09 + .12 * z.ground), 0, 0, 7); g.fill(); g.restore(); }
  for (const { f, u, n } of z.extra) {
    a = a0 * (f.fade ?? 1); const col = f.color ?? l.color, R = size * fxV(f, 'size') * f.power; g.save(); g.strokeStyle = col; g.fillStyle = col;
    if (f.k === 'rings' && n !== null) { const N = Math.round(fxV(f, 'n')); for (let i = 0; i < N; i++) { const q = n - i / N; if (q < 0 && !f.rev) continue; const x = ((q % 1) + 1) % 1; g.globalAlpha = a * (1 - x) ** 1.5; g.lineWidth = 1.5 + size * .06 * (1 - x); g.beginPath(); g.arc(0, 0, R * x + size * .15, 0, 7); g.stroke(); } }
    else if (f.k === 'radar' && n !== null) { const ang = n * Math.PI * 2 - Math.PI / 2, sweep = 1.5; g.globalAlpha = a * .5; g.lineWidth = 1.5; for (const r of [.5, 1]) { g.beginPath(); g.arc(0, 0, R * r, 0, 7); g.stroke(); } for (let i = 0; i < 18; i++) { g.globalAlpha = a * .5 * (1 - i / 18) ** 2; g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, R, ang - (i + 1) / 18 * sweep * (f.rev ? -1 : 1), ang - i / 18 * sweep * (f.rev ? -1 : 1), !!f.rev); g.fill(); } g.globalAlpha = a; g.lineWidth = 2.5; g.beginPath(); g.moveTo(0, 0); g.lineTo(Math.cos(ang) * R, Math.sin(ang) * R); g.stroke(); }
    else if (f.k === 'halo' && n !== null) { const b = .5 - .5 * Math.cos(n * Math.PI * 2), r = R * (.7 + .5 * b), q = g.createRadialGradient(0, 0, 0, 0, 0, r); q.addColorStop(0, rgba(col, .85)); q.addColorStop(.35, rgba(col, .4)); q.addColorStop(1, rgba(col, 0)); g.globalAlpha = a * (.25 + .75 * b); g.fillStyle = q; g.beginPath(); g.arc(0, 0, r, 0, 7); g.fill(); }
    else if (f.k === 'ripple') { const x = n ?? u; if (x > 0 && x < 1) for (let i = 0; i < 4; i++) { const q = clamp((x - i * .13) / (1 - i * .13), 0, 1), e = 1 - (1 - q) ** 2.4; if (q <= 0) continue; g.globalAlpha = a * (1 - q) ** 1.2 * (1 - i * .18); g.lineWidth = 1 + size * .09 * (1 - q); g.beginPath(); g.ellipse(0, 0, R * e, R * e * .98, 0, 0, 7); g.stroke(); } }
    g.restore();
  } void t;
}
/** Four corners that close in and turn until they hold the place. */
function brackets(g: G, size: number, f: Fx, u: number, color: string) { const R = size * fxV(f, 'size') * f.power * (1 + (1 - u) * 2.2) * .5, b = R * .5; g.save(); g.rotate((1 - u) * Math.PI * .75 * (f.rev ? -1 : 1)); g.globalAlpha *= clamp(u * 3, 0, 1); g.strokeStyle = f.color ?? color; g.lineWidth = Math.max(2, size * .055); g.lineCap = 'butt'; g.shadowColor = 'rgba(0,0,0,.5)'; g.shadowBlur = 6; for (let i = 0; i < 4; i++) { g.rotate(Math.PI / 2); g.beginPath(); g.moveTo(R - b, -R); g.lineTo(R, -R); g.lineTo(R, -R + b); g.stroke(); } if (u > .92) { g.globalAlpha *= (u - .92) / .08; g.beginPath(); for (const [x, y] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) { g.moveTo(x * R * .72, y * R * .72); g.lineTo(x * R * 1.05, y * R * 1.05); } g.stroke(); } g.restore(); }
/** Which way a line runs: its first letter decides, as in any text editor. */
const rtl = (s: string) => /^[^A-Za-z\u00c0-\u058f\u2d30-\u2d7f]*[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufefc]/.test(s);
/** A line grows from the place, turns, and the text comes out above it. */
function callout(g: G, f: Fx, u: number, str: string, sub: string, st: TextStyle, color: string, lightMap: boolean) {
  const x = fxV(f, 'x'), y = -fxV(f, 'y'), col = f.color ?? '#F5C542', a = clamp(u / .45, 0, 1), b = clamp((u - .35) / .45, 0, 1), k = clamp((u - .5) / .5, 0, 1), side = x < 0 ? -1 : 1, sty = st.look === 'tag' ? { ...st, look: 'plain' as const } : st, w = width(g, str, sub, sty) + 18;
  g.save(); g.strokeStyle = lightMap ? '#101B2A' : col; g.lineWidth = 2.5; g.shadowColor = 'rgba(0,0,0,.45)'; g.shadowBlur = 5; g.beginPath(); g.moveTo(0, 0); g.lineTo(x * a, y * a); if (b > 0) g.lineTo(x + side * w * b, y); g.stroke(); g.shadowBlur = 0; dot(g, 0, 0, 5 * clamp(u * 6, 0, 1), col); g.restore();
  if (k > 0) { const H = st.size * (st.lead ?? 1.12) * str.split('\n').length + (sub ? st.size * .63 : 0); g.save(); g.beginPath(); g.rect(x + (side > 0 ? -4 : -w - 4), y - H - 40, w + 8, H + 38); g.clip(); g.globalAlpha *= k; text(g, str, sub, sty, 1, 'none', lightMap, x + side * w / 2, y - H / 2 - 8 + (1 - (1 - (1 - k) ** 3)) * H, 'center', color); g.restore(); }
}
/** An upright bar grows, then the name and the second line slide out from behind it. Right-to-left scripts slide the other way. */
function lower(g: G, str: string, sub: string, st: TextStyle, f: Fx, u: number, color: string, lightMap: boolean) {
  const W = width(g, str, sub, st), n = str.split('\n').length, H1 = st.size * (st.lead ?? 1.12) * n, H = H1 + (sub ? st.size * .75 : 0), a = clamp(u / .35, 0, 1), k1 = clamp((u - .25) / .5, 0, 1), k2 = clamp((u - .45) / .55, 0, 1), e = (k: number) => 1 - (1 - k) ** 3, side = rtl(str) ? -1 : 1, bar = Math.max(5, st.size * .11), gap = bar + st.size * .28, L = -(W + gap) / 2 * side, col = f.color ?? '#F5C542';
  g.save(); g.fillStyle = col; const hh = (H + st.size * .2) * e(a); g.fillRect(side > 0 ? L : L - bar, -hh / 2, bar, hh); const slide = (k: number, y: number, h: number, draw: (x: number) => void) => { if (k <= 0) return; g.save(); g.beginPath(); g.rect(side > 0 ? L + gap - 6 : L - gap - W - 60, y - 14, W + 66, h + 28); g.clip(); g.globalAlpha *= Math.min(1, k * 2); draw((1 - e(k)) * -(W + 20) * side); g.restore(); };
  const cx = L + (gap + W / 2) * side, wide = (s: string, z: TextStyle) => width(g, s, '', z), edge = (w: number) => side > 0 ? L + gap + w / 2 : L - gap - w / 2; void cx; slide(k1, -H / 2, H1, x => text(g, str, '', st, 1, 'none', lightMap, edge(wide(str, st)) + x, -H / 2 + H1 / 2, 'center', color)); if (sub) { const z = { ...st, size: st.size * .46, weight: 500, tracking: .04, caps: false }; slide(k2, -H / 2 + H1, st.size * .7, x => text(g, sub, '', z, 1, 'none', lightMap, edge(wide(sub, z)) + x, -H / 2 + H1 + st.size * .4, 'center', color)); } g.restore();
}
const face = (st: TextStyle) => { const f = FONT[st.font]; return st.family ? { ...f, css: `"${st.family.replace(/["\\;]/g, '')}", ${f.css}` } : f; };
const setFont = (g: G, st: TextStyle, size = st.size, weight = st.weight, tr = st.tracking) => { const f = face(st); g.letterSpacing = `${tr * size}px`; g.font = `${weight} ${size}px ${f.css}${FALLBACK}`; g.fontStretch = f.stretch; };
function width(g: G, str: string, sub: string, st: TextStyle) { g.save(); setFont(g, st); let w = Math.max(...(st.caps ? str.toLocaleUpperCase() : str).split('\n').map(l => g.measureText(l).width - st.tracking * st.size)); if (sub) { setFont(g, st, st.size * .42, 500, .04); w = Math.max(w, g.measureText(sub).width); } g.restore(); return w; }
/** A circle measured in kilometres, so it bends with the Earth. */
function circle(c: DrawCtx, P: Projector, l: ShapeLayer, k: number) {
  const { g } = c, ang = l.km * k * 1000 / RE; if (ang <= 0) return; const la = l.lat * DEG, s0 = Math.sin(la), c0 = Math.cos(la); let on = false, whole = true; g.beginPath();
  for (let i = 0; i <= 96; i++) { const h = i / 96 * Math.PI * 2, y = Math.asin(clamp(s0 * Math.cos(ang) + c0 * Math.sin(ang) * Math.cos(h), -1, 1)), x = l.lng * DEG + Math.atan2(Math.sin(h) * Math.sin(ang) * c0, Math.cos(ang) - s0 * Math.sin(y)), q = P(x / DEG, y / DEG, c.elev(x / DEG, y / DEG)); if (!q || q.vis < .4) { on = false; whole = false; continue; } if (on) g.lineTo(q.x, q.y); else g.moveTo(q.x, q.y); on = true; }
  if (whole) { g.closePath(); g.fillStyle = rgba(l.color, l.fill); g.fill(); } if (l.stroke > 0) { g.strokeStyle = l.color; g.lineWidth = l.stroke; g.stroke(); }
}
/** Flat shapes. `f` draws the outline on. */
function flat(g: G, l: ShapeLayer, f: number) {
  g.strokeStyle = l.color; g.lineWidth = l.stroke; g.fillStyle = rgba(l.color, l.fill); const w = l.w, h = l.h; if (l.form === 'rect') { const L = 2 * (w + h); g.beginPath(); g.rect(-w / 2, -h / 2, w, h); const a = g.globalAlpha; g.globalAlpha = a * f; g.fill(); g.globalAlpha = a; if (l.stroke > 0) { if (f < 1) g.setLineDash([L * f, L]); g.stroke(); g.setLineDash([]); } return; }
  const x0 = -w / 2, x1 = x0 + w * f; g.lineWidth = Math.max(1, l.stroke); g.beginPath(); g.moveTo(x0, 0); g.lineTo(x1, 0); if (l.form === 'arrow' && f > .05) { const q = Math.max(10, l.stroke * 4); g.moveTo(x1 - q, -q * .7); g.lineTo(x1, 0); g.lineTo(x1 - q, q * .7); } g.stroke();
}
let noise: HTMLCanvasElement | null = null;
function grainTile() { if (noise) return noise; noise = document.createElement('canvas'); noise.width = noise.height = 256; const g = noise.getContext('2d')!, d = g.createImageData(256, 256); let s = 7; for (let i = 0; i < d.data.length; i += 4) { s = s * 16807 % 2147483647; const v = s & 255; d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = 255; } g.putImageData(d, 0, 0); return noise; }
/** Effects over the whole picture. Blur is done by the map itself. */
function effect(g: G, w: number, h: number, l: EffectLayer, p: Phase, t: number) {
  const a = p.a, k = l.amount; g.save(); if (l.kind === 'bars') { const y = h * .28 * k * (1 - (1 - Math.min(p.i, p.o)) ** 3); g.fillStyle = l.color; g.globalAlpha = l.opacity ?? 1; g.fillRect(0, 0, w, y); g.fillRect(0, h - y, w, y + 1); }
  else if (l.kind === 'tint') { g.globalAlpha = a * k; g.fillStyle = l.color; g.globalCompositeOperation = 'source-over'; g.fillRect(0, 0, w, h); if (l.text && l.style) { const u = Math.min(w, h) / 1080, lines = l.text.split('\n'), lh = l.style.size * 1.25, q = clamp(p.local / .3, 0, 1); let wide = 0; setFont(g, l.style); for (const x of lines) wide = Math.max(wide, g.measureText(x).width); const f = Math.min(1, w * .84 / u / Math.max(1, wide)); g.translate(w / 2, h / 2); g.scale(u * f, u * f); g.globalAlpha = a * q; g.fillStyle = g.strokeStyle = l.ink ?? '#ffffff'; g.textAlign = 'center'; g.textBaseline = 'middle'; lines.forEach((x, i) => { g.direction = rtl(x) ? 'rtl' : 'ltr'; g.fillText(x, 0, (i - (lines.length - 1) / 2) * lh); }); g.lineWidth = 2; for (const y of [-1, 1]) { const Y = y * (lines.length * lh / 2 + 34), W = (Math.min(wide, 700) / 2 + 30) * q; g.beginPath(); g.moveTo(-W, Y); g.lineTo(W, Y); g.stroke(); } } } else if (l.kind === 'flash') { const u = clamp(p.local / lifeDur(l), 0, 1); g.globalAlpha = k * (u < .15 ? u / .15 : (1 - (u - .15) / .85) ** 2) * (l.opacity ?? 1); g.fillStyle = l.color; g.fillRect(0, 0, w, h); }
  else if (l.kind === 'vignette') vignette(g, w, h, k * a); else if (l.kind === 'grain') { const n = Math.floor(t * 24 + 1e-6), z = h / 1080 * 1.6, ox = n * 7919 % 256, oy = n * 104729 % 256; g.globalAlpha = a * k * .22; g.scale(z, z); g.translate(-ox, -oy); g.fillStyle = g.createPattern(grainTile(), 'repeat')!; g.globalCompositeOperation = 'source-over'; g.fillRect(0, 0, w / z + 512, h / z + 512); } g.restore();
}
export function vignette(g: G, w: number, h: number, v: number) {
  if (v <= 0) return; const r = Math.hypot(w, h) / 2, q = g.createRadialGradient(w / 2, h / 2, r * .45, w / 2, h / 2, r);
  q.addColorStop(0, 'rgba(4,8,16,0)'); q.addColorStop(1, `rgba(4,8,16,${v * .85})`); g.fillStyle = q; g.fillRect(0, 0, w, h);
}
/** Width and height of an element in frame pixels, for its anchor, for picking it up and for the outline around it. */
export function extent(g: G, l: Layer): [number, number] {
  if (l.type === 'image') return [l.size, l.size / l.ratio]; if (l.type === 'shape') return [l.w, l.form === 'rect' ? l.h : Math.max(30, l.stroke * 6)]; if (l.type !== 'label' && l.type !== 'marker') return [0, 0]; const st = l.style, f = face(st); g.save(); g.letterSpacing = `${st.tracking * st.size}px`; g.font = `${st.weight} ${st.size}px ${f.css}${FALLBACK}`; g.fontStretch = f.stretch;
  const ls = (st.caps ? l.text.toLocaleUpperCase() : l.text).split('\n'), w = Math.max(...ls.map(x => g.measureText(x).width)); g.restore(); return l.type === 'label' ? [w, st.size * (st.lead ?? 1.12) * ls.length + (l.sub ? st.size * .63 : 0)] : [l.size + (l.text ? w * 2 : 0), Math.max(l.size, st.size)];
}
const rr = (g: G, x: number, y: number, w: number, h: number, r: number) => { g.beginPath(); g.roundRect(x, y, w, h, r); };
function dot(g: G, x: number, y: number, r: number, c: string) { g.beginPath(); g.arc(x, y, r, 0, 7); g.fillStyle = c; g.fill(); }

/** A place on a drawn map: a ring and a dot of ink, not quite round. */
function inkDot(g: G, z: number, u: number, col: string) { const R = z * .24; g.save(); g.strokeStyle = g.fillStyle = col; g.lineCap = 'round'; for (let i = 0; i < 40; i++) { const a = i / 40 * 6.4 - 1.2; if (i / 40 > u * 1.5) break; const r = R * (1 + .05 * Math.sin(a * 3)); g.lineWidth = z * (.035 + .03 * Math.abs(Math.sin(a * 1.5))); g.beginPath(); g.arc(0, 0, r, a, a + .2); g.stroke(); } const k = clamp(u * 2 - 1, 0, 1); g.beginPath(); g.ellipse(0, 0, z * .1 * k, z * .092 * k, .4, 0, 7); g.fill(); g.restore(); }
function marker(g: G, shape: string, z: number, color: string, p: Phase, left: number, beat?: string, beats = 2) {
  const s = p.i >= 1 ? 1 : Math.max(0, back(p.i)), a = g.globalAlpha, every = 1.6, n = beat === 'once' ? 1 : beat === 'times' ? beats : 1e9, clock = beat === 'loop' ? p.local % (every * 3) : p.local, most = beat === 'loop' ? 2 : n;
  g.globalAlpha = Math.min(1, p.i * 5) * a / Math.max(1 - (1 - p.i) ** 3, 1e-4);
  const full = g.globalAlpha;
  if (shape === 'pulse' || shape === 'target') {
    for (let i = 0; i < 2; i++) { const q = clock / every - i * .5, u = q % 1; if (q < 0 || q >= most || beat === 'hold') continue; g.globalAlpha = full * (1 - u) ** 1.6 * .8; g.strokeStyle = color; g.lineWidth = z * .07 * (1 - u) + 1.2; g.beginPath(); g.arc(0, 0, z * (.22 + u * .95), 0, 7); g.stroke(); }
    g.globalAlpha = full;
  }
  g.save(); g.scale(s, s); g.shadowColor = 'rgba(0,0,0,.5)'; g.shadowBlur = 10;
  if (shape === 'pin') {
    const r = z * .42, y = -z * 1.05; g.fillStyle = color; g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(-r * .25, -r * .9, -r, y + r * .9, -r, y); g.arc(0, y, r, Math.PI, 0); g.bezierCurveTo(r, y + r * .9, r * .25, -r * .9, 0, 0); g.fill();
    g.shadowBlur = 0; dot(g, 0, y, r * .4, lum(color) > .6 ? '#101B2A' : '#fff');
  } else if (shape === 'target') {
    g.strokeStyle = color; g.lineWidth = Math.max(2, z * .06); g.beginPath(); g.arc(0, 0, z * .3, 0, 7); g.stroke(); g.beginPath();
    for (let i = 0; i < 4; i++) { const q = i * Math.PI / 2; g.moveTo(Math.cos(q) * z * .22, Math.sin(q) * z * .22); g.lineTo(Math.cos(q) * z * .46, Math.sin(q) * z * .46); } g.stroke(); dot(g, 0, 0, z * .06, color);
  } else { dot(g, 0, 0, z * .23, '#fff'); g.shadowBlur = 0; dot(g, 0, 0, z * .165, color); }
  g.restore(); void left;
}

function text(g: G, str: string, sub: string, st: TextStyle, k: number, anim: string, lightMap: boolean, x: number, y: number, align: 'left' | 'center', color: string, z?: Pose | null) {
  if (z?.space) st = { ...st, tracking: st.tracking + z.space }; const f = face(st), set = (size: number, weight: number, tr: number) => { g.letterSpacing = `${tr * size}px`; g.font = `${weight} ${size}px ${f.css}${FALLBACK}`; g.fontStretch = f.stretch; };
  const lines = (st.caps ? str.toLocaleUpperCase() : str).split('\n'), lh = st.size * (st.lead ?? 1.12), ss = st.size * .42;
  set(st.size, st.weight, st.tracking); g.textBaseline = 'middle'; g.textAlign = 'left';
  const tr = st.tracking * st.size, ws = lines.map(l => g.measureText(l).width - tr); let W = Math.max(...ws), H = lh * lines.length;
  let sw = 0; if (sub) { set(ss, 500, .04); sw = g.measureText(sub).width; W = Math.max(W, sw); H += ss * 1.5; }
  const lx = (i: number) => align !== 'center' ? L : st.align === 'left' ? L : st.align === 'right' ? L + W - ws[i] : x - ws[i] / 2; const L = align === 'center' ? x - W / 2 : x, T = y - H / 2, light = lum(color) > .55;
  g.save();
  if (anim === 'draw' && k < 1) { const e = 1 - (1 - k) ** 2; g.beginPath(); g.rect(L - 40, T - 60, (W + 80) * e, H + 120); g.clip(); }
  if (st.look === 'tag') {
    const px = st.size * .55, py = st.size * .3; g.save(); g.shadowColor = 'rgba(0,0,0,.35)'; g.shadowBlur = 24; g.fillStyle = st.back ?? 'rgba(16,27,42,.82)'; rr(g, L - px, T - py, W + px * 2, H + py * 2, st.size * .28); g.fill(); g.restore();
    g.strokeStyle = 'rgba(255,255,255,.16)'; g.lineWidth = 1.5; g.stroke();
  } else { g.shadowColor = light ? 'rgba(4,10,20,.75)' : 'rgba(255,255,255,.7)'; g.shadowBlur = st.size * .35 * Math.min(3, st.shade ?? 1); if (st.shade === 0) g.shadowColor = 'transparent'; }
  const put = (s: string, X: number, Y: number, c: string) => { g.fillStyle = c; g.direction = rtl(s) ? 'rtl' : 'ltr'; if (st.edge) { g.lineJoin = 'round'; g.lineWidth = st.edge * st.size * 2; g.strokeStyle = st.edgeColor ?? '#101B2A'; g.strokeText(s, X, Y); } g.fillText(s, X, Y); if (st.look !== 'tag') g.fillText(s, X, Y); };
  set(st.size, st.weight, st.tracking);
  const ink = st.look === 'tag' && !light ? '#E8EDF2' : color, pen = z?.letters; if (pen) { reveal(g, lines, pen, lx, i => T + lh * (i + .5), ws, st, (s, X, Y) => put(s, X, Y, ink), ink); if (sub) g.globalAlpha *= clamp(pen.f * 3 - 2, 0, 1); }
  else lines.forEach((l, i) => put(l, lx(i), T + lh * (i + .5), ink));
  if (sub) { set(ss, 500, .04); g.globalAlpha *= .85; put(sub, align !== 'center' || st.align === 'left' ? L : st.align === 'right' ? L + W - sw : x - sw / 2, T + lh * lines.length + ss * .8, st.look === 'tag' && !light ? '#E8EDF2' : color); }
  g.restore(); void lightMap;
}

const cuts = new Map<string, number[]>(); let words: Intl.Segmenter | null = null, chars: Intl.Segmenter | null = null;
/** Shows a text piece by piece. The whole line is always set at once and only uncovered in cells, so joined scripts such as Arabic keep their joined letters. */
function reveal(g: G, lines: string[], pen: NonNullable<Pose['letters']>, X: (i: number) => number, Y: (i: number) => number, ws: number[], st: TextStyle, put: (s: string, x: number, y: number) => void, ink: string) {
  const cells = lines.map((s, i) => { const byWord = pen.how === 'words' || /[\u0590-\u08ff]/.test(s) && /[A-Za-z\u00c0-\u024f]/.test(s), key = [byWord, g.font, g.fontStretch, g.letterSpacing, s].join('|'); let c = cuts.get(key); if (!c) { const seg = byWord ? words ??= new Intl.Segmenter(undefined, { granularity: 'word' }) : chars ??= new Intl.Segmenter(undefined, { granularity: 'grapheme' }), at: number[] = [0]; for (const q of seg.segment(s)) { const end = q.index + q.segment.length; if (byWord && !(q as any).isWordLike) { if (at.length > 1) at[at.length - 1] = end; continue; } at.push(end); } if (at[at.length - 1] < s.length) at.push(s.length); c = at.map(n => n >= s.length ? ws[i] : g.measureText(s.slice(0, n)).width); if (cuts.size > 400) cuts.clear(); cuts.set(key, c); } return c; }), total = cells.reduce((a, c) => a + c.length - 1, 0); let done = 0;
  lines.forEach((s, i) => {
    const c = cells[i], n = c.length - 1, right = rtl(s), x0 = X(i), y = Y(i), H = st.size * 1.7, far = 40 + st.size, part = (a: number, b: number, dy: number, al: number) => { if (al <= 0) return; g.save(); const first = right ? b === n : a === 0, last = right ? a === 0 : b === n, u = (right ? x0 + ws[i] - c[b] : x0 + c[a]) - (first ? far : 0), v = (right ? x0 + ws[i] - c[a] : x0 + c[b]) + (last ? far : 0); g.beginPath(); g.rect(u, y - H / 2 - far, v - u, H + far * 2); g.clip(); g.globalAlpha *= al; g.translate(0, dy); put(s, x0, y); g.restore(); };
    if (pen.how === 'type') { const k = clamp(Math.floor(pen.f * total + 1e-6) - done, 0, n); if (k > 0) part(0, k, 0, 1); if (pen.caret && k > 0 && (k < n || i === lines.length - 1) || pen.caret && k === 0 && i === 0) { const e = right ? x0 + ws[i] - c[k] : x0 + c[k]; g.fillStyle = ink; g.fillRect(e + (right ? -st.size * .1 : st.size * .04), y - st.size * .48, Math.max(2, st.size * .05), st.size * .92); } }
    else { const soft = Math.max(1, pen.soft * total * .8), head = pen.f * (total + soft); let k = 0; while (k < n && head - (done + k) >= soft) k++; if (k) part(0, k, 0, 1); for (let j = k; j < n; j++) { const q = clamp((head - (done + j)) / soft, 0, 1); if (q <= 0) break; part(j, j + 1, (1 - q) ** 2.2 * pen.far, q); } }
    done += n;
  });
}

// ---------- routes
/** Where an element is at scene time t. Used to lock the camera to it. */
attach.at = (s, id, t) => { const l0 = s.layers.find(l => l.id === id); if (!l0) return null; const q = clamp(t, lifeStart(l0), lifeStart(l0) + lifeDur(l0)), l = resolve(l0, q); if (l.type === 'route') return routeAt(l, warp(l, progressAt(l, q), q)).p; if (l.type === 'event' || l.type === 'links') return focusOf(s, l, q)?.p ?? null; return 'lng' in l ? [l.lng, l.lat] : null; };
attach.reach = (s, id, t) => { const l = s.layers.find(x => x.id === id); return l?.type === 'event' || l?.type === 'links' ? focusOf(s, l, clamp(t, lifeStart(l), lifeStart(l) + lifeDur(l)))?.km ?? null : null; };
attach.course = (s, id, t) => { const l = s.layers.find(l => l.id === id); if (l?.type !== 'route') return null; const r = routePath(l), z = clamp(t, lifeStart(l), lifeStart(l) + lifeDur(l)), { i, d } = locate(r, warp(l, progressAt(l, z), z)), w = Math.max(2e-6, (r.parts[i]?.total ?? 0) * .02), a = ahead(l, i, d, -w), b = ahead(l, i, d, w); return a && b ? heading(a.p, b.p) : null; };

type Q = { x: number; y: number };
function route(c: DrawCtx, P: Projector, l: RouteLayer, p: Phase, m: number) {
  const { g } = c, r = routePath(l); if (!r.parts.length) return; const only = c.part, mpp = 2 * RE / (2 * radiusPx(c.cam.zoom)) / Math.max(1, c.h / 1080), fx = live(l, c.t), fxOf = (k: string) => fx.find(q => q.k === k);
  const f = warp(l, progressAt(l, c.t), c.t), here = locate(r, f), fade = fxOf('fade'), a = (l.inAnim === 'draw' ? l.opacity ?? 1 : p.a / Math.max(p.o, 1e-6)) * p.o * (fade ? phaseOf(fade, l, c.t) : 1), base = g.globalAlpha;
  const proj = (q: LngLat, h: number) => P(q[0], q[1], h + c.elev(q[0], q[1]));
  const up = fxOf('takeoff'), dn = fxOf('landing'), level = (u: number, x: Fx) => { const k = clamp(u / fxV(x, 'share'), 0, 1); return (k * k * (3 - 2 * k)) * x.power; };
  /** Seen from close by, a true to scale arc would climb out of the picture, so it stops growing on screen at about a third of the frame. */
  const low = (q: Part, hh: number) => { const px = q.total * hh * .5 * radiusPx(c.cam.zoom), top = 1080 * .3; return px <= top ? 1 : top * (1 + .12 * Math.log(px / top)) / px; };
  /** Height of the line: a plain arc, or climb, cruise and descent. */
  const alt = (q: Part, d: number, hh: number) => low(q, hh) * tall(q, d, hh), tall = (q: Part, d: number, hh: number) => { if (!q.arc || !up && !dn) return arcHeight(q, d, hh); const u = q.total > 0 ? d / q.total : 0; return (u < .5 ? up ? level(u, up) : 4 * u * (1 - u) : dn ? level(1 - u, dn) : 4 * u * (1 - u)) * q.total * RE * hh * .5; };
  /** Screen line of one part between two distances along it. */
  const run = (i: number, to: number, flat: boolean, from = 0) => {
    const q = r.parts[i], segs: Q[][] = []; if (q.pts.length < 2) return segs; let cur: Q[] | null = null; const hh = q.leg?.height ?? l.height, push = (z: ReturnType<Projector>) => { if (!z || z.vis < .5) { cur = null; return; } if (!cur) segs.push(cur = []); cur.push(z); }, at = (d: number) => push(proj(along(q, d), flat ? 0 : alt(q, d, hh)));
    if (from > 0) at(from); for (const k of lod(q, mpp)) { if (q.cum[k] > to) break; if (q.cum[k] <= from && from > 0) continue; push(proj(q.pts[k], flat ? 0 : alt(q, q.cum[k], hh))); } if (to < q.total) at(to); return segs;
  };
  const stroke = (segs: Q[][], w: number, style: string, dash: number[] = [], shift = 0) => { g.lineWidth = w; g.strokeStyle = style; g.setLineDash(dash); g.lineDashOffset = shift; for (const s of segs) { g.beginPath(); s.forEach((q, i) => i ? g.lineTo(q.x, q.y) : g.moveTo(q.x, q.y)); g.stroke(); } g.setLineDash([]); };
  /** The same line moved sideways on screen. */
  const beside = (segs: Q[][], o: number) => segs.map(s => s.map((q, i) => { const x = s[Math.max(0, i - 1)], y = s[Math.min(s.length - 1, i + 1)], dx = y.x - x.x, dy = y.y - x.y, n = Math.hypot(dx, dy) || 1; return { x: q.x - dy / n * o, y: q.y + dx / n * o }; }));
  const before: number[] = []; let sum = 0; for (const q of r.parts) { before.push(sum); sum += q.total; } const D = before[here.i] + here.d, total = sum || 1e-9;
  /** Pieces of the way between two distances, whichever parts they cross. */
  const span = (x: number, y: number) => { const out: Q[][] = []; r.parts.forEach((q, i) => { const u = Math.max(0, x - before[i]), v = Math.min(q.total, y - before[i]); if (v > u && q.total > 0) out.push(...run(i, v, false, u)); }); return out; };
  const comet = fxOf('comet'), fading = fxOf('fadetrail'), len0 = comet ? fxV(comet, 'len') : fading ? fxV(fading, 'len') : l.trail ?? 0, /* a finished way fills in again behind the last traveller */ there = comet ?? fading ? settled((comet ?? fading)!, l, c.t) : 0, len = len0 + (1 - len0) * there, rub = (1 - p.e) * total, tail = Math.max(rub, len > 0 && len < 1 ? Math.max(0, D - len * total) : 0), march = fxOf('march'), twin = fxOf('double'), shine = fxOf('glowtrail'), ground = fxOf('shadowline');
  g.save(); g.globalAlpha = base * a; const fan = l.pts.length > 2 && !!fxOf('fan');
  const spanFlat = (x: number, y: number) => { const out: Q[][] = []; r.parts.forEach((q, i) => { const u = Math.max(0, x - before[i]), v = Math.min(q.total, y - before[i]); if (v > u && q.total > 0) out.push(...run(i, v, true, u)); }); return out; }, place = (d: number, low0 = false): Q | null => { d = clamp(d, 0, total); let i = r.parts.length - 1; while (i > 0 && d < before[i]) i--; const q = r.parts[i], e = d - before[i]; if (!q || q.pts.length < 2) return null; const z = proj(along(q, e), low0 ? 0 : alt(q, e, q.leg?.height ?? l.height)); return z && z.vis > .5 ? z : null; };
  const way: Way = { g, l, t: c.t, base: base * a, m, D, total, w: (r.parts[here.i]?.leg?.width ?? l.width) * m, col: r.parts[here.i]?.leg?.color ?? l.color, span: (x, y, low0) => low0 ? spanFlat(x, y) : span(x, y), at: place, stop: i => { const q = l.pts[i], z = q && P(q.lng, q.lat, c.elev(q.lng, q.lat)); return z && z.vis > .3 ? z : null; }, km: x => x * RE / 1000, done: f >= 1, label: (str, x, y, size, col) => { g.save(); g.font = `650 ${size}px "Archivo Variable"${FALLBACK}`; g.textAlign = 'center'; g.textBaseline = 'middle'; if (lum(col) > .4) { g.shadowColor = 'rgba(4,10,20,.8)'; g.shadowBlur = size * .4; } g.fillStyle = col; g.fillText(str, x, y); g.restore(); } };
  if (!only || only === 'line') wayUnder(way, fx, x => phaseOf(x, l, c.t), x => roundOf(x, l, c.t) ?? 0);
  if (!only || only === 'line') r.parts.forEach((q, i) => {
    const w = (q.leg?.width ?? l.width) * m, col = q.leg?.color ?? l.color, d = q.leg?.dash ?? l.dash, n = march ? roundOf(march, l, c.t) ?? 0 : 0, mk = march ? [w * fxV(march, 'dash') * .7, w * fxV(march, 'gap') * .9] : null, dash = mk ?? (d === 'dashed' ? [w * 3.2, w * 2.6] : d === 'dotted' ? [.01, w * 2.3] : []), glow = l.glow ?? 1;
    if (l.ghost) stroke(run(i, q.total, false), w * .5, 'rgba(255,255,255,.28)', [w * .01, w * 2]); if (i > here.i || w <= 0) return; const to = i < here.i ? q.total : here.d; if (to <= 0) return; const from = Math.max(0, tail - before[i]); if (from >= to) return;
    const other = fx.some(x => NOLINE.has(x.k)); if (q.arc && (!comet || ground) && !fan) stroke(run(i, to, true, from), w * (ground ? 1.1 : 1.3), ground ? `rgba(0,0,0,${Math.min(.7, .42 * ground.power)})` : 'rgba(0,0,0,.22)', ground ? [w * 1.6, w * 1.9] : []);
    if (comet || fading || other || fan) return; const line = run(i, to, false, from), shift = -(l.dashShift ?? 0) * m - (mk ? n * (mk[0] + mk[1]) * march!.power * 1.6 : 0), solid = !dash.length;
    if (glow > 0) { stroke(line, w * (1 + 2.4 * Math.min(1.6, glow)), rgba(col, Math.min(.6, .10 * glow))); stroke(line, w * (1 + Math.min(1.6, glow)), rgba(col, Math.min(.7, .16 * glow))); }
    if (shine) { const k = shine.power * (.72 + .28 * Math.sin((roundOf(shine, l, c.t) ?? 0) * Math.PI * 2)), sc = shine.color ?? col; for (const [x, y] of [[7, .06], [4.4, .11], [2.6, .22]]) stroke(line, w * x * (.8 + .2 * k), rgba(sc, Math.min(.9, y * k))); }
    if (twin) { const o = w * fxV(twin, 'gap') * .5, wt = Math.max(1, w * .55); for (const s of [-1, 1]) { const b = beside(line, o * s); stroke(b, wt + 2 * m, 'rgba(10,16,26,.4)'); stroke(b, wt, s < 0 || !twin.color ? col : twin.color, dash, shift); } return; }
    if (solid) stroke(line, w + 2.4 * m, 'rgba(10,16,26,.35)'); stroke(line, w, col, dash, shift); if (shine) stroke(line, w * .42, 'rgba(255,255,255,.92)');
  });
  if ((comet || fading) && D > 0 && (!only || only === 'line')) {
    // the tail is drawn in slices, each a little fainter and, for a comet, thinner
    const N = 26, q = r.parts[here.i], w = (q.leg?.width ?? l.width) * m, col = comet?.color ?? q.leg?.color ?? l.color, L = len * total, k = (comet ?? fading)!.power * (1 - there * .9), g0 = g.globalAlpha, L0 = D - L; g.lineCap = 'butt';
    for (let i = 0; i < N; i++) { const x = L0 + L * i / N, y = L0 + L * (i + 1) / N; if (y <= rub) continue; const s = span(Math.max(rub, x), y + L / N * .06), e = (i + .5) / N; g.globalAlpha = g0 * clamp(e ** (comet ? 1.6 : 1.15) * k, 0, 1); if (comet) { stroke(s, w * (.3 + 3.4 * e), rgba(col, .16)); stroke(s, w * (.15 + 1.5 * e), rgba(col, .75)); stroke(s, w * .75 * e * e, 'rgba(255,255,255,.95)'); } else { if ((l.glow ?? 1) > 0) stroke(s, w * 2.4, rgba(col, .16 * Math.min(2, l.glow ?? 1))); stroke(s, w, col); } } g.lineCap = 'round'; g.globalAlpha = g0;
    if (comet && there < 1) { const dust = fxV(comet, 'dust') * k * (1 - there); for (let i = 0; i < 34 * dust; i++) { const h1 = Math.abs(Math.sin(i * 127.1) * 43758.5453) % 1, h2 = Math.abs(Math.sin(i * 311.7) * 24634.6345) % 1, age = (c.t * (.5 + h1 * .7) + h2) % 1, s = D - L * (age * 1.05) * (.4 + h1 * .6); if (s <= 0) continue; const pt = span(Math.max(0, s - total * .004), s)[0]?.at(-1); if (!pt) continue; const o = (h2 - .5) * w * 9 * age; g.globalAlpha = g0 * (1 - age) * .9; dot(g, pt.x + o, pt.y + Math.abs(o) * .3 * (h1 - .5), w * (.12 + .3 * h1) * (1 - age * .6), i % 3 ? col : '#fff'); } g.globalAlpha = g0; }
  }
  const lights = fxOf('lights'); if (lights && D > 0 && (!only || only === 'line')) { const N = Math.round(fxV(lights, 'n')), n = roundOf(lights, l, c.t) ?? 0, L = fxV(lights, 'size') * total, w = l.width * m, col = lights.color ?? '#ffffff', g0 = g.globalAlpha; for (let j = 0; j < N; j++) { const x = (((n / 2 + j / N) % 1) + 1) % 1 * (D + L); for (let i = 0; i < 8; i++) { const u = x - L * (1 - i / 8), v = u + L / 8; if (v <= 0 || u >= D) continue; const s = span(Math.max(0, u), Math.min(D, v)), e = (i + 1) / 8; g.globalAlpha = g0 * e * e * Math.min(1, lights.power); stroke(s, w * 3.6 * e, rgba(col, .22)); stroke(s, w * 1.25 * e, col); } } g.globalAlpha = g0; }
  for (const k of ['radarA', 'radarB']) { const x = fxOf(k); if (!x || only && only !== 'names') continue; const s0 = l.pts[k === 'radarA' ? 0 : l.pts.length - 1]; if (!s0) continue; const u = k === 'radarA' ? phaseOf(x, l, c.t, true) : clamp((c.t - arrival(l) - x.at) / x.dur, 0, 1), q = P(s0.lng, s0.lat, c.elev(s0.lng, s0.lat)); if (u <= 0 || u >= 1 || !q || q.vis <= 0) continue; const R = fxV(x, 'size') * m * x.power, col = x.color ?? l.color; g.save(); g.translate(q.x, q.y); const flatten = Math.max(.35, Math.cos(c.cam.pitch * DEG)); g.scale(1, flatten); for (let i = 0; i < 3; i++) { let e = clamp((u - i * .16) / (1 - i * .16), 0, 1); if (e <= 0) continue; if (x.rev) e = 1 - e; g.globalAlpha = base * a * q.vis * (1 - e) ** 1.3; g.strokeStyle = col; g.lineWidth = (1.5 + 5 * (1 - e)) * m; g.beginPath(); g.arc(0, 0, R * (1 - (1 - e) ** 2), 0, 7); g.stroke(); } const ang = u * Math.PI * 4; for (let i = 0; i < 12; i++) { g.globalAlpha = base * a * q.vis * .4 * (1 - i / 12) ** 2 * Math.min(1, (1 - u) * 4); g.fillStyle = col; g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, R * .8, ang - (i + 1) * .09, ang - i * .09); g.fill(); } g.restore(); }
  if (l.stops && (!only || only === 'names')) l.pts.forEach((q, i) => {
    if (l.path && !l.legs && i) return; const at = r.at[i] ?? 1, k = (p.e < 1 ? clamp((p.e - (1 - at)) * 8, 0, 1) : 1) * clamp((f - at) * 14 * (l.legs ? Math.max(1, r.parts.length / 2) : 1) + (i === 0 ? p.local * 3 : f >= 1 ? 1 : f >= at && l.legs ? .6 : 0), 0, 1); if (k <= 0) return;
    const s = P(q.lng, q.lat, c.elev(q.lng, q.lat)); if (!s || s.vis <= 0) return;
    g.save(); g.translate(s.x, s.y); g.scale(m, m); g.globalAlpha = base * a * s.vis * k; const b = back(k); g.save(); g.scale(b, b); g.shadowColor = 'rgba(0,0,0,.5)'; g.shadowBlur = 8; dot(g, 0, 0, 10, '#fff'); g.shadowBlur = 0; dot(g, 0, 0, 6.5, l.legs?.[Math.min(i, l.legs.length - 1)]?.color ?? l.color); g.restore();
    if (q.name) text(g, q.name, '', l.style, k, 'none', c.lightMap, 0, -l.style.size * 1.15 - 8, 'center', c.lightMap && l.style.look === 'plain' ? '#1b2533' : '#ffffff'); g.restore();
  });
  const part = r.parts[here.i], head = part.leg?.head ?? l.head; const band = fxOf('company'); if (band && (!only || only === 'head')) wayCompany(way, band, base * a); if ((!only || only === 'head') && head !== 'none') wayOver(way, fx, (d, side, k) => { if (d <= 0 && f > .02 && head !== 'camel') return; const q = place(d), e = total * .008, x = place(d - e), y = place(d + e); if (!q || !x || !y) return; const ang = Math.atan2(y.y - x.y, y.x - x.x) + (l.headRot ?? 0) * DEG, z = Math.max(1, way.w / m / 5) * m * (l.headScale ?? 1) * k; g.save(); g.translate(q.x - Math.sin(ang) * side * z, q.y + Math.cos(ang) * side * z); g.globalAlpha = base * a * (l.headFade ?? 1) * clamp(p.e * 4 - 3, 0, 1); glyph(g, head, ang, l, z, 0, d / total * 400 + side); g.restore(); });
  const tip = fxOf('tip'); if (tip && (!only || only === 'head') && f > 0 && f < 1 && part.pts.length > 1) { const q = proj(along(part, here.d), alt(part, here.d, part.leg?.height ?? l.height)); if (q && q.vis > .5) { const R = (part.leg?.width ?? l.width) * m * 3.4 * tip.power, col = tip.color ?? l.color, z = g.createRadialGradient(q.x, q.y, 0, q.x, q.y, R); z.addColorStop(0, '#fff'); z.addColorStop(.22, 'rgba(255,255,255,.95)'); z.addColorStop(.4, rgba(col, .6)); z.addColorStop(1, rgba(col, 0)); g.fillStyle = z; g.beginPath(); g.arc(q.x, q.y, R, 0, 7); g.fill(); } }
  if (head !== 'none' && !fan && (!only || only === 'head') && part.pts.length > 1 && (f > 0 || l.legs) && (f < 1 || head !== 'dot')) {
    // direction comes from two points a fixed distance apart on screen, so bends turn it smoothly and it never flips
    const hh = part.leg?.height ?? l.height, size = Math.max(1, (part.leg?.width ?? l.width) / 5) * m * (l.headScale ?? 1), reach = Math.max(14 * size, 6) / radiusPx(c.cam.zoom), look = (x: number) => { const z = ahead(l, here.i, here.d, x); if (!z) return z; const d = here.d + x; return { p: z.p, h: d >= 0 && d <= part.total ? alt(part, d, hh) : z.h * low(part, hh) }; }, q = proj(along(part, here.d), alt(part, here.d, hh)), A = look(-reach), B = look(reach), q1 = A && proj(A.p, A.h), q2 = B && proj(B.p, B.h);
    if (q && q1 && q2 && q.vis > .5 && size > 0) {
      const u = part.total > 0 ? here.d / part.total : 0, sway = fxOf('sway'), bank = fxOf('bank'), off = fxOf('springoff'), fly = part.arc ? Math.min(1, up ? .3 + .7 * Math.min(1, level(u, { ...up, power: 1 })) : 1, dn ? .3 + .7 * Math.min(1, level(1 - u, { ...dn, power: 1 })) : 1) : 1, z = size * fly * (off ? Math.max(0, .2 + .8 * springy(phaseOf(off, l, c.t, true))) : 1), ang = Math.atan2(q2.y - q1.y, q2.x - q1.x) + (l.headRot ?? 0) * Math.PI / 180, n = sway ? (roundOf(sway, l, c.t) ?? 0) * Math.PI * 2 : 0;
      let lean = 0; if (bank) { const F1 = ahead(l, here.i, here.d, -reach * 7), F2 = ahead(l, here.i, here.d, reach * 7), a1 = F1 && proj(F1.p, F1.h), a2 = F2 && proj(F2.p, F2.h); if (a1 && a2) { const x = Math.atan2(q.y - a1.y, q.x - a1.x), y = Math.atan2(a2.y - q.y, a2.x - q.x); lean = clamp((((y - x) * 180 / Math.PI + 540) % 360 - 180) * .07 * bank.power, -.95, .95); } }
      if (ground && part.arc) { const s = proj(along(part, here.d), 0); if (s && s.vis > .5) { g.save(); g.translate(s.x, s.y); g.globalAlpha = base * a * .4 * ground.power; g.fillStyle = '#000'; g.beginPath(); g.ellipse(0, 0, 20 * z, 9 * z, ang, 0, 7); g.fill(); g.restore(); } }
      const looped = fxOf('loop'); let ang1 = ang, sx = q.x, sy = q.y; if (looped) { const R = fxV(looped, 'size') * m * looped.power, at = place(total * .5), a2 = place(total * .506), all = r.parts.length ? spanLen(span(0, total)) : 1, ring = Math.PI * 2 * R, share = ring / (all + ring), en = .5 * (1 - share), u1 = D / total, zz = (u1 - en) / share; if (at && a2) { const a0 = Math.atan2(a2.y - at.y, a2.x - at.x), sg = Math.cos(a0) < 0 ? -1 : 1; if (zz >= 0 && zz <= 1) { const an = zz * Math.PI * 2; sx = at.x + Math.cos(a0) * Math.sin(an) * R + Math.sin(a0) * sg * (1 - Math.cos(an)) * R; sy = at.y + Math.sin(a0) * Math.sin(an) * R - Math.cos(a0) * sg * (1 - Math.cos(an)) * R; ang1 = a0 - an * sg; } else { const d2 = zz < 0 ? u1 / (1 - share) * total : (.5 + (u1 - en - share) / (1 - share)) * total, p2 = place(d2), p3 = place(Math.min(total, d2 + total * .006)), p1 = place(d2 - total * .006); if (p2 && p3 && p1) { sx = p2.x; sy = p2.y; ang1 = Math.atan2(p3.y - p1.y, p3.x - p1.x); } } } }
      g.save(); g.translate(sx, sy); if (sway) g.translate(-Math.sin(ang) * Math.sin(n) * 7 * z * sway.power, Math.cos(ang) * Math.sin(n) * 7 * z * sway.power); g.globalAlpha = base * a * (l.headFade ?? 1) * clamp(p.e * 4 - 3, 0, 1); glyph(g, head, ang1 + (sway ? Math.cos(n) * .2 * sway.power : 0), l, z, lean + (sway ? Math.sin(n) * .4 * sway.power : 0), D / total * 400 + c.t * .001); g.restore(); }
  }
  g.restore();
}
const spanLen = (s: Q[][]) => { let n = 0; for (const p of s) for (let i = 1; i < p.length; i++) n += Math.hypot(p[i].x - p[i - 1].x, p[i].y - p[i - 1].y); return Math.max(1, n); };
const PLANE = 'M27 0C27-2.4 23-3.6 18-3.6L8.5-3.6-3-22-8-22-2.4-3.6-14-3.6-18.5-10-22-10-19.5 0-22 10-18.5 10-14 3.6-2.4 3.6-8 22-3 22 8.5 3.6 18 3.6C23 3.6 27 2.4 27 0Z';
const CAR = 'M22-5C22-9 19-10.5 14-10.5L-15-10.5C-20-10.5-22-8-22-5L-22 5C-22 8-20 10.5-15 10.5L14 10.5C19 10.5 22 9 22 5ZM9-7.5C12-4 12 4 9 7.5L3 6C5 3 5-3 3-6ZM-9-7C-12-4-12 4-9 7L-13.5 7.5C-16 4-16-4-13.5-7.5Z';
const BOAT = 'M28 0C20-8 8-10-6-10L-20-9C-22-4-22 4-20 9L-6 10C8 10 20 8 28 0ZM6-5L-10-5.5C-11-2-11 2-10 5.5L6 5C10 3 10-3 6-5Z';
const BUS = 'M27-9C28-9 29-8 29-6L29 6C29 8 28 9 27 9.500L-26 9.500C-28 9.500-29 8-29 6L-29-6C-29-8-28-9.500-26-9.500ZM24-7L20-7 20 7 24 7C26 3 26-3 24-7ZM14-5.500L2-5.500 2 5.500 14 5.500ZM-3-5.500L-15-5.500-15 5.500-3 5.500Z';
const MOTO = 'M21-2C23-2 23 2 21 2L12 2.500 10 8.500 7.500 8.500 8 3.500-2 4.500C-6 5-10 4-13 2.500L-21 2.200C-23 2-23-2-21-2.200L-13-2.500C-10-4-6-5-2-4.500L8-3.500 7.500-8.500 10-8.500 12-2.500Z';
const BIKE = 'M22-1.300C24-1.300 24 1.300 22 1.300L9 1.300 7 7.500 4.800 7.500 5.400 2-3 3.500C-6 4-9 3-9 1.300L-21 1.300C-23 1.300-23-1.300-21-1.300L-9-1.300C-9-3-6-4-3-3.500L5.400-2 4.800-7.500 7-7.500 9-1.300Z';
const TRAIN = 'M34 0C33-6 28-8.500 20-8.500L-30-8.500C-32-8.500-33-7-33-5.500L-33 5.500C-33 7-32 8.500-30 8.500L20 8.500C28 8.500 33 6 34 0ZM22-5.500C26-4.500 28-2 28 0 28 2 26 4.500 22 5.500ZM-12-8.500L-12 8.500-10.500 8.500-10.500-8.500Z';
const PAPER = 'M30 0L-22-19-11-3-22-1-22 1-11 3-22 19Z';
let glyphs: Record<string, Path2D> | null = null;
function glyph(g: G, kind: Head, ang: number, l: RouteLayer, s: number, lean = 0, ph = 0) {
  if (kind === 'camel' || kind === 'sail') { const back = Math.cos(ang) < 0 ? -1 : 1, ink = lum(l.color) < .45 ? l.color : '#3a2413'; g.save(); g.scale(back, 1); g.rotate(clamp(Math.asin(Math.sin(ang)) * .35, -.3, .3)); if (kind === 'camel') { g.scale(s * 1.05, s * 1.05); figure(g as any, 'camel', ph * 3.4, { ink, cloth: '#a8432d', seed: 1 }, { shadow: .22 }); } else dhow(g, s * 1.15, ph * .12, ink, '#f3e6c6'); g.restore(); return; }
  const im = kind === 'icon' && l.icon ? image(l.icon) : null; if (im) { if (im.complete && im.naturalWidth) { const w = 54 * s, h = w * im.naturalHeight / im.naturalWidth; if (l.headShadow !== false) { g.shadowColor = 'rgba(0,0,0,.45)'; g.shadowBlur = 14; } g.rotate(ang); if (Math.abs(ang) > Math.PI / 2) g.scale(1, -1); g.drawImage(im, -w / 2, -h / 2, w, h); } return; }
  if (kind === 'dot' || kind === 'icon') { g.shadowColor = l.color; g.shadowBlur = 18; dot(g, 0, 0, 9 * s, '#fff'); return; }
  if (kind === 'walk') { if (l.headShadow !== false) { g.shadowColor = 'rgba(0,0,0,.55)'; g.shadowBlur = 12; } dot(g, 0, 0, 15 * s, '#101B2A'); g.shadowBlur = 0; dot(g, 0, 0, 13.5 * s, '#fff'); g.save(); g.scale(s, s); g.strokeStyle = '#101B2A'; g.lineWidth = 2.6; g.beginPath(); const k = Math.cos(ang) < 0 ? -1 : 1; g.scale(k, 1); g.moveTo(.5, -3.500); g.lineTo(-.5, 2); g.lineTo(3, 5); g.lineTo(3.500, 9); g.moveTo(-.5, 2); g.lineTo(-3.500, 8.500); g.moveTo(.5, -3); g.lineTo(4.500, 0); g.moveTo(.3, -3); g.lineTo(-4, -.5); g.stroke(); dot(g, 1.200, -7.500, 2.300, '#101B2A'); g.restore(); return; }
  glyphs ??= { plane: new Path2D(PLANE), car: new Path2D(CAR), boat: new Path2D(BOAT), ship: new Path2D(BOAT), bus: new Path2D(BUS), moto: new Path2D(MOTO), bike: new Path2D(BIKE), train: new Path2D(TRAIN), paper: new Path2D(PAPER) };
  g.rotate(ang); g.scale(s * 1.25, s * 1.25 * Math.max(.3, Math.cos(lean))); if (lean) g.transform(1, 0, lean * -.12, 1, 0, 0); if (l.headShadow !== false) { g.shadowColor = 'rgba(0,0,0,.55)'; g.shadowBlur = 12; } g.lineJoin = 'round'; g.strokeStyle = '#101B2A'; g.lineWidth = 3; g.stroke(glyphs[kind]); g.fillStyle = '#fff'; g.fill(glyphs[kind], 'evenodd'); if (kind === 'paper') { g.shadowBlur = 0; g.fillStyle = 'rgba(16,27,42,.2)'; g.beginPath(); g.moveTo(30, 0); g.lineTo(-22, 19); g.lineTo(-11, 3); g.fill(); g.lineWidth = 1; g.strokeStyle = 'rgba(16,27,42,.6)'; g.beginPath(); g.moveTo(30, 0); g.lineTo(-22, 0); g.stroke(); }
}
