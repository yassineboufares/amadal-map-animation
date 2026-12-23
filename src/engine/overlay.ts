/* Labels, markers, routes and images, drawn in 2D over the map at any resolution. */
import type { Cam, Head, Layer, LngLat, RouteLayer, TextStyle } from './types';
import { clamp } from './types';
import { RE, attach, heading, projector, radiusPx, type Projector } from './camera';
import { ahead, arcHeight, locate, lod, along, progressAt, routeAt, routePath } from './routes';
import { resolve } from './props';

export const FONT: Record<TextStyle['font'], { name: string; css: string; stretch: CanvasFontStretch }> = {
  archivo: { name: 'Archivo', css: '"Archivo Variable"', stretch: 'normal' },
  wide: { name: 'Archivo Expanded', css: '"Archivo Variable"', stretch: 'expanded' },
  caslon: { name: 'Libre Caslon', css: '"Libre Caslon Text"', stretch: 'normal' },
  kufi: { name: 'Noto Kufi Arabic', css: '"Noto Kufi Arabic Variable"', stretch: 'normal' },
};
const FALLBACK = ', "Noto Kufi Arabic Variable", "Noto Sans Tifinagh", system-ui, sans-serif';
export interface Phase { on: boolean; i: number; o: number; a: number; s: number; local: number }
export function phase(l: Layer, t: number): Phase {
  const local = t - l.start, on = !l.hidden && local >= -1e-6 && local < l.dur;
  const i = l.inAnim === 'none' || l.inDur <= 0 ? 1 : clamp(local / l.inDur, 0, 1), left = l.dur - local, o = l.outAnim === 'none' || l.outDur <= 0 ? 1 : clamp(left / l.outDur, 0, 1);
  const soft = 1 - (1 - i) ** 3, a = (l.inAnim === 'draw' ? Math.min(1, i * 4) : soft) * o * (l.opacity ?? 1);
  return { on, i, o, a, local, s: (l.inAnim === 'scale' ? back(i) : 1) * (l.outAnim === 'scale' ? .6 + .4 * o : 1) };
}
const back = (x: number) => 1 + 2.2 * (x - 1) ** 3 + 1.2 * (x - 1) ** 2;
const images = new Map<string, HTMLImageElement>();
export function image(src: string) { let i = images.get(src); if (!i) { i = new Image(); i.src = src; images.set(src, i); } return i; }
export const imagesReady = (ls: Layer[]) => Promise.all(ls.flatMap(l => { const u = l.type === 'image' ? l.src : l.type === 'route' ? l.icon : ''; return u ? [image(u).decode().then(() => true, () => false)] : []; }));
/** Elements that are switched on. One soloed element hides the others. */
export const visible = (ls: Layer[]) => { const solo = ls.some(l => l.solo); return ls.filter(l => !l.hidden && (!solo || l.solo)); };
const rgba = (hex: string, a: number) => { const n = parseInt(hex.slice(1), 16); return `rgba(${n >> 16},${n >> 8 & 255},${n & 255},${a})`; };
const lum = (hex: string) => { const n = parseInt(hex.slice(1), 16); return ((n >> 16) * .3 + (n >> 8 & 255) * .59 + (n & 255) * .11) / 255; };

type G = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
export interface DrawCtx { g: G; w: number; h: number; cam: Cam; ground: number; elev: (lng: number, lat: number) => number; t: number; lightMap: boolean; selected?: string | null; only?: (l: Layer) => boolean; part?: 'line' | 'head' | 'names' }

export function draw(c: DrawCtx, layers: Layer[]) {
  const { g, w, h } = c, S = h / 1080, m = Math.min(w, h) / 1080 / S, P = projector(c.cam, c.ground);   // m keeps type a steady size in tall frames
  g.save(); g.translate(w / 2, h / 2); g.scale(S, S); g.lineCap = g.lineJoin = 'round';
  const now = visible(layers).filter(l => (!c.only || c.only(l)) && c.t >= l.start - 1e-6 && c.t < l.start + l.dur).map(l => resolve(l, c.t)).reverse();   // the top row of the timeline is drawn last
  for (const l of now) if (l.type === 'route') route(c, P, l, phase(l, c.t), m);
  for (const l of now) {
    if (l.type === 'route' || l.type === 'highlight') continue;
    const p = phase(l, c.t); if (!p.on) continue;
    const q = P(l.lng, l.lat, c.elev(l.lng, l.lat)); if (!q || q.vis <= 0) continue;
    g.save(); g.translate(q.x, q.y); g.scale(m, m); g.translate(l.dx ?? 0, l.dy ?? 0); if (l.rot) g.rotate(l.rot * Math.PI / 180); if (l.scale !== undefined && l.scale !== 1) g.scale(l.scale, l.scale); g.globalAlpha = p.a * q.vis;
    const [bw, bh] = l.ax || l.ay ? extent(g, l) : [0, 0]; if (bw) g.translate(-(l.ax ?? 0) * bw / 2, -(l.ay ?? 0) * bh / 2);
    if (l.type === 'marker') {
      marker(g, l.shape, l.size, l.color, p, l.dur - p.local);
      if (l.text) {
        const k = clamp((p.local - Math.min(.35, l.inDur * .5)) / Math.max(.25, l.inDur), 0, 1);
        g.globalAlpha = p.o * (l.opacity ?? 1) * q.vis * (l.inAnim === 'none' ? 1 : 1 - (1 - k) ** 3);
        const gap = l.shape === 'pin' ? l.size * .55 + 8 : l.size * .5 + 10;
        text(g, l.text, '', l.style, l.inAnim === 'none' ? 1 : k, 'rise', c.lightMap, gap + (l.inAnim === 'none' ? 0 : ((1 - k) ** 2) * -10), l.shape === 'pin' ? -l.size * 1.05 : 0, 'left', '#ffffff');
      }
    } else if (l.type === 'label') {
      g.scale(p.s, p.s); text(g, l.text, l.sub, l.style, p.i, l.inAnim, c.lightMap, 0, l.inAnim === 'rise' ? (1 - p.i) ** 3 * 26 : 0, 'center', l.color);
    } else {
      const im = image(l.src), W = l.size, H = W / l.ratio, s = l.inAnim === 'scale' ? p.s : 1, y = -34 + (l.inAnim === "rise" ? ((1 - p.i) ** 3) * 26 : 0);
      g.scale(s, s); g.strokeStyle = 'rgba(255,255,255,.9)'; g.lineWidth = 2; g.beginPath(); g.moveTo(0, 0); g.lineTo(0, y); g.stroke(); dot(g, 0, 0, 5, l.color);
      g.save(); g.shadowColor = 'rgba(0,0,0,.45)'; g.shadowBlur = 30 * S; g.shadowOffsetY = 10 * S; g.fillStyle = '#fff'; rr(g, -W / 2 - 5, y - H - 10, W + 10, H + 10, 5); g.fill(); g.restore();
      if (im.complete && im.naturalWidth) g.drawImage(im, -W / 2, y - H - 5, W, H);
      if (l.caption) text(g, l.caption, '', { font: 'archivo', size: 24, weight: 600, tracking: 0, caps: false, look: 'plain' }, 1, 'none', c.lightMap, 0, y - H - 34, 'center', '#ffffff');
    }
    g.restore();
  }
  g.restore();
}
export function vignette(g: G, w: number, h: number, v: number) {
  if (v <= 0) return; const r = Math.hypot(w, h) / 2, q = g.createRadialGradient(w / 2, h / 2, r * .45, w / 2, h / 2, r);
  q.addColorStop(0, 'rgba(4,8,16,0)'); q.addColorStop(1, `rgba(4,8,16,${v * .85})`); g.fillStyle = q; g.fillRect(0, 0, w, h);
}
/** Width and height of an element in frame pixels, for its anchor, for picking it up and for the outline around it. */
export function extent(g: G, l: Layer): [number, number] {
  if (l.type === 'image') return [l.size, l.size / l.ratio]; if (l.type !== 'label' && l.type !== 'marker') return [0, 0]; const st = l.style, f = FONT[st.font]; g.save(); g.fontStretch = f.stretch; g.letterSpacing = `${st.tracking * st.size}px`; g.font = `${st.weight} ${st.size}px ${f.css}${FALLBACK}`;
  const ls = (st.caps ? l.text.toLocaleUpperCase() : l.text).split('\n'), w = Math.max(...ls.map(x => g.measureText(x).width)); g.restore(); return l.type === 'label' ? [w, st.size * 1.12 * ls.length + (l.sub ? st.size * .63 : 0)] : [l.size + (l.text ? w * 2 : 0), Math.max(l.size, st.size)];
}
const rr = (g: G, x: number, y: number, w: number, h: number, r: number) => { g.beginPath(); g.roundRect(x, y, w, h, r); };
function dot(g: G, x: number, y: number, r: number, c: string) { g.beginPath(); g.arc(x, y, r, 0, 7); g.fillStyle = c; g.fill(); }

function marker(g: G, shape: string, z: number, color: string, p: Phase, left: number) {
  const s = p.i >= 1 ? 1 : Math.max(0, back(p.i)), a = g.globalAlpha;
  g.globalAlpha = Math.min(1, p.i * 5) * a / Math.max(1 - (1 - p.i) ** 3, 1e-4);
  const full = g.globalAlpha;
  if (shape === 'pulse' || shape === 'target') {
    for (let i = 0; i < 2; i++) { const u = (p.local / 1.6 + i * .5) % 1; if (p.local < i * .8) continue; g.globalAlpha = full * (1 - u) ** 1.6 * .8; g.strokeStyle = color; g.lineWidth = z * .07 * (1 - u) + 1.2; g.beginPath(); g.arc(0, 0, z * (.22 + u * .95), 0, 7); g.stroke(); }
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

function text(g: G, str: string, sub: string, st: TextStyle, k: number, anim: string, lightMap: boolean, x: number, y: number, align: 'left' | 'center', color: string) {
  const f = FONT[st.font], set = (size: number, weight: number, tr: number) => { g.fontStretch = f.stretch; g.letterSpacing = `${tr * size}px`; g.font = `${weight} ${size}px ${f.css}${FALLBACK}`; };
  const lines = (st.caps ? str.toLocaleUpperCase() : str).split('\n'), lh = st.size * 1.12, ss = st.size * .42;
  set(st.size, st.weight, st.tracking); g.textBaseline = 'middle'; g.textAlign = 'left'; g.direction = 'ltr';
  const tr = st.tracking * st.size, ws = lines.map(l => g.measureText(l).width - tr); let W = Math.max(...ws), H = lh * lines.length;
  let sw = 0; if (sub) { set(ss, 500, .04); sw = g.measureText(sub).width; W = Math.max(W, sw); H += ss * 1.5; }
  const L = align === 'center' ? x - W / 2 : x, T = y - H / 2, light = lum(color) > .55;
  g.save();
  if (anim === 'draw' && k < 1) { const e = 1 - (1 - k) ** 2; g.beginPath(); g.rect(L - 40, T - 60, (W + 80) * e, H + 120); g.clip(); }
  if (st.look === 'tag') {
    const px = st.size * .55, py = st.size * .3; g.save(); g.shadowColor = 'rgba(0,0,0,.35)'; g.shadowBlur = 24; g.fillStyle = 'rgba(16,27,42,.82)'; rr(g, L - px, T - py, W + px * 2, H + py * 2, st.size * .28); g.fill(); g.restore();
    g.strokeStyle = 'rgba(255,255,255,.16)'; g.lineWidth = 1.5; g.stroke();
  } else { g.shadowColor = light ? 'rgba(4,10,20,.75)' : 'rgba(255,255,255,.7)'; g.shadowBlur = st.size * .35; }
  const put = (s: string, X: number, Y: number, c: string) => { g.fillStyle = c; g.fillText(s, X, Y); if (st.look !== 'tag') g.fillText(s, X, Y); };
  set(st.size, st.weight, st.tracking);
  lines.forEach((l, i) => put(l, align === 'center' ? x - ws[i] / 2 : L, T + lh * (i + .5), st.look === 'tag' && !light ? '#E8EDF2' : color));
  if (sub) { set(ss, 500, .04); g.globalAlpha *= .85; put(sub, align === 'center' ? x - sw / 2 : L, T + lh * lines.length + ss * .8, st.look === 'tag' && !light ? '#E8EDF2' : color); }
  g.restore(); void lightMap;
}

// ---------- routes
/** Where an element is at scene time t. Used to lock the camera to it. */
attach.at = (s, id, t) => { const l0 = s.layers.find(l => l.id === id); if (!l0) return null; const q = clamp(t, l0.start, l0.start + l0.dur), l = resolve(l0, q); if (l.type === 'route') return routeAt(l, progressAt(l, q)).p; return 'lng' in l ? [l.lng, l.lat] : null; };
attach.course = (s, id, t) => { const l = s.layers.find(l => l.id === id); if (l?.type !== 'route') return null; const r = routePath(l), { i, d } = locate(r, progressAt(l, clamp(t, l.start, l.start + l.dur))), w = Math.max(2e-6, (r.parts[i]?.total ?? 0) * .02), a = ahead(l, i, d, -w), b = ahead(l, i, d, w); return a && b ? heading(a.p, b.p) : null; };

type Q = { x: number; y: number };
function route(c: DrawCtx, P: Projector, l: RouteLayer, p: Phase, m: number) {
  const { g } = c, r = routePath(l); if (!r.parts.length) return; const only = c.part, mpp = 2 * RE / (2 * radiusPx(c.cam.zoom)) / Math.max(1, c.h / 1080);
  const f = progressAt(l, c.t), here = locate(r, f), a = (l.inAnim === 'draw' ? l.opacity ?? 1 : p.a / Math.max(p.o, 1e-6)) * p.o, base = g.globalAlpha;
  const proj = (q: LngLat, h: number) => P(q[0], q[1], h + c.elev(q[0], q[1]));
  /** Screen line of one part, from its start to `to`. */
  const run = (i: number, to: number, flat: boolean) => {
    const q = r.parts[i], segs: Q[][] = []; if (q.pts.length < 2) return segs; let cur: Q[] | null = null; const hh = q.leg?.height ?? l.height, push = (z: ReturnType<Projector>) => { if (!z || z.vis < .5) { cur = null; return; } if (!cur) segs.push(cur = []); cur.push(z); };
    for (const k of lod(q, mpp)) { if (q.cum[k] > to) break; push(proj(q.pts[k], flat ? 0 : arcHeight(q, q.cum[k], hh))); } if (to < q.total) push(proj(along(q, to), flat ? 0 : arcHeight(q, to, hh))); return segs;
  };
  const stroke = (segs: Q[][], w: number, style: string, dash: number[] = [], shift = 0) => { g.lineWidth = w; g.strokeStyle = style; g.setLineDash(dash); g.lineDashOffset = shift; for (const s of segs) { g.beginPath(); s.forEach((q, i) => i ? g.lineTo(q.x, q.y) : g.moveTo(q.x, q.y)); g.stroke(); } g.setLineDash([]); };
  g.save(); g.globalAlpha = base * a;
  if (!only || only === 'line') r.parts.forEach((q, i) => {
    const w = (q.leg?.width ?? l.width) * m, col = q.leg?.color ?? l.color, d = q.leg?.dash ?? l.dash, dash = d === 'dashed' ? [w * 3.2, w * 2.6] : d === 'dotted' ? [.01, w * 2.3] : [], glow = l.glow ?? 1;
    if (l.ghost) stroke(run(i, q.total, false), w * .5, 'rgba(255,255,255,.28)', [w * .01, w * 2]); if (i > here.i || w <= 0) return; const to = i < here.i ? q.total : here.d; if (to <= 0) return;
    const line = run(i, to, false); if (q.arc) stroke(run(i, to, true), w * 1.3, 'rgba(0,0,0,.22)');
    if (glow > 0) { stroke(line, w * (1 + 2.4 * Math.min(1.6, glow)), rgba(col, Math.min(.6, .10 * glow))); stroke(line, w * (1 + Math.min(1.6, glow)), rgba(col, Math.min(.7, .16 * glow))); } if (d === 'solid') stroke(line, w + 2.4 * m, 'rgba(10,16,26,.35)'); stroke(line, w, col, dash, -(l.dashShift ?? 0) * m);
  });
  if (l.stops && (!only || only === 'names')) l.pts.forEach((q, i) => {
    if (l.path && !l.legs && i) return; const at = r.at[i] ?? 1, k = clamp((f - at) * 14 * (l.legs ? Math.max(1, r.parts.length / 2) : 1) + (i === 0 ? p.local * 3 : f >= 1 ? 1 : f >= at && l.legs ? .6 : 0), 0, 1); if (k <= 0) return;
    const s = P(q.lng, q.lat, c.elev(q.lng, q.lat)); if (!s || s.vis <= 0) return;
    g.save(); g.translate(s.x, s.y); g.scale(m, m); g.globalAlpha = base * a * s.vis * k; const b = back(k); g.save(); g.scale(b, b); g.shadowColor = 'rgba(0,0,0,.5)'; g.shadowBlur = 8; dot(g, 0, 0, 10, '#fff'); g.shadowBlur = 0; dot(g, 0, 0, 6.5, l.legs?.[Math.min(i, l.legs.length - 1)]?.color ?? l.color); g.restore();
    if (q.name) text(g, q.name, '', l.style, k, 'none', c.lightMap, 0, -l.style.size * 1.15 - 8, 'center', c.lightMap && l.style.look === 'plain' ? '#1b2533' : '#ffffff'); g.restore();
  });
  const part = r.parts[here.i], head = part.leg?.head ?? l.head; if (head !== 'none' && (!only || only === 'head') && part.pts.length > 1 && (f > 0 || l.legs) && (f < 1 || head !== 'dot')) {
    // direction comes from two points a fixed distance apart on screen, so bends turn it smoothly and it never flips
    const size = Math.max(1, (part.leg?.width ?? l.width) / 5) * m * (l.headScale ?? 1), reach = Math.max(14 * size, 6) / radiusPx(c.cam.zoom), at = routeAt(l, f), q = proj(at.p, at.h), A = ahead(l, here.i, here.d, -reach), B = ahead(l, here.i, here.d, reach), q1 = A && proj(A.p, A.h), q2 = B && proj(B.p, B.h);
    if (q && q1 && q2 && q.vis > .5 && size > 0) { g.save(); g.translate(q.x, q.y); g.globalAlpha = base * a * (l.headFade ?? 1); glyph(g, head, Math.atan2(q2.y - q1.y, q2.x - q1.x) + (l.headRot ?? 0) * Math.PI / 180, l, size); g.restore(); }
  }
  g.restore();
}
const PLANE = 'M27 0C27-2.4 23-3.6 18-3.6L8.5-3.6-3-22-8-22-2.4-3.6-14-3.6-18.5-10-22-10-19.5 0-22 10-18.5 10-14 3.6-2.4 3.6-8 22-3 22 8.5 3.6 18 3.6C23 3.6 27 2.4 27 0Z';
const CAR = 'M22-5C22-9 19-10.5 14-10.5L-15-10.5C-20-10.5-22-8-22-5L-22 5C-22 8-20 10.5-15 10.5L14 10.5C19 10.5 22 9 22 5ZM9-7.5C12-4 12 4 9 7.5L3 6C5 3 5-3 3-6ZM-9-7C-12-4-12 4-9 7L-13.5 7.5C-16 4-16-4-13.5-7.5Z';
const BOAT = 'M28 0C20-8 8-10-6-10L-20-9C-22-4-22 4-20 9L-6 10C8 10 20 8 28 0ZM6-5L-10-5.5C-11-2-11 2-10 5.5L6 5C10 3 10-3 6-5Z';
const BUS = 'M27-9C28-9 29-8 29-6L29 6C29 8 28 9 27 9.500L-26 9.500C-28 9.500-29 8-29 6L-29-6C-29-8-28-9.500-26-9.500ZM24-7L20-7 20 7 24 7C26 3 26-3 24-7ZM14-5.500L2-5.500 2 5.500 14 5.500ZM-3-5.500L-15-5.500-15 5.500-3 5.500Z';
const MOTO = 'M21-2C23-2 23 2 21 2L12 2.500 10 8.500 7.500 8.500 8 3.500-2 4.500C-6 5-10 4-13 2.500L-21 2.200C-23 2-23-2-21-2.200L-13-2.500C-10-4-6-5-2-4.500L8-3.500 7.500-8.500 10-8.500 12-2.500Z';
const BIKE = 'M22-1.300C24-1.300 24 1.300 22 1.300L9 1.300 7 7.500 4.800 7.500 5.400 2-3 3.500C-6 4-9 3-9 1.300L-21 1.300C-23 1.300-23-1.300-21-1.300L-9-1.300C-9-3-6-4-3-3.500L5.400-2 4.800-7.500 7-7.500 9-1.300Z';
const TRAIN = 'M34 0C33-6 28-8.500 20-8.500L-30-8.500C-32-8.500-33-7-33-5.500L-33 5.500C-33 7-32 8.500-30 8.500L20 8.500C28 8.500 33 6 34 0ZM22-5.500C26-4.500 28-2 28 0 28 2 26 4.500 22 5.500ZM-12-8.500L-12 8.500-10.500 8.500-10.500-8.500Z';
let glyphs: Record<string, Path2D> | null = null;
function glyph(g: G, kind: Head, ang: number, l: RouteLayer, s: number) {
  const im = kind === 'icon' && l.icon ? image(l.icon) : null; if (im) { if (im.complete && im.naturalWidth) { const w = 54 * s, h = w * im.naturalHeight / im.naturalWidth; if (l.headShadow !== false) { g.shadowColor = 'rgba(0,0,0,.45)'; g.shadowBlur = 14; } g.rotate(ang); if (Math.abs(ang) > Math.PI / 2) g.scale(1, -1); g.drawImage(im, -w / 2, -h / 2, w, h); } return; }
  if (kind === 'dot' || kind === 'icon') { g.shadowColor = l.color; g.shadowBlur = 18; dot(g, 0, 0, 9 * s, '#fff'); return; }
  if (kind === 'walk') { if (l.headShadow !== false) { g.shadowColor = 'rgba(0,0,0,.55)'; g.shadowBlur = 12; } dot(g, 0, 0, 15 * s, '#101B2A'); g.shadowBlur = 0; dot(g, 0, 0, 13.5 * s, '#fff'); g.save(); g.scale(s, s); g.strokeStyle = '#101B2A'; g.lineWidth = 2.6; g.beginPath(); const k = Math.cos(ang) < 0 ? -1 : 1; g.scale(k, 1); g.moveTo(.5, -3.500); g.lineTo(-.5, 2); g.lineTo(3, 5); g.lineTo(3.500, 9); g.moveTo(-.5, 2); g.lineTo(-3.500, 8.500); g.moveTo(.5, -3); g.lineTo(4.500, 0); g.moveTo(.3, -3); g.lineTo(-4, -.5); g.stroke(); dot(g, 1.200, -7.500, 2.300, '#101B2A'); g.restore(); return; }
  glyphs ??= { plane: new Path2D(PLANE), car: new Path2D(CAR), boat: new Path2D(BOAT), ship: new Path2D(BOAT), bus: new Path2D(BUS), moto: new Path2D(MOTO), bike: new Path2D(BIKE), train: new Path2D(TRAIN) };
  g.rotate(ang); g.scale(s * 1.25, s * 1.25); if (l.headShadow !== false) { g.shadowColor = 'rgba(0,0,0,.55)'; g.shadowBlur = 12; } g.lineJoin = 'round'; g.strokeStyle = '#101B2A'; g.lineWidth = 3; g.stroke(glyphs[kind]); g.fillStyle = '#fff'; g.fill(glyphs[kind], 'evenodd');
}
