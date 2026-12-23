/* Labels, markers, routes and images, drawn in 2D over the map at any resolution. */
import type { Cam, Layer, LngLat, RouteLayer, TextStyle } from './types';
import { clamp } from './types';
import { angle, bezier, projector, slerp, type Projector } from './camera';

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
  const soft = 1 - (1 - i) ** 3, a = (l.inAnim === 'draw' ? Math.min(1, i * 4) : soft) * o;
  return { on, i, o, a, local, s: (l.inAnim === 'scale' ? back(i) : 1) * (l.outAnim === 'scale' ? .6 + .4 * o : 1) };
}
const back = (x: number) => 1 + 2.2 * (x - 1) ** 3 + 1.2 * (x - 1) ** 2;
const images = new Map<string, HTMLImageElement>();
export function image(src: string) { let i = images.get(src); if (!i) { i = new Image(); i.src = src; images.set(src, i); } return i; }
export const imagesReady = (ls: Layer[]) => Promise.all(ls.flatMap(l => l.type === 'image' ? [image(l.src).decode().catch(() => {})] : []));
const rgba = (hex: string, a: number) => { const n = parseInt(hex.slice(1), 16); return `rgba(${n >> 16},${n >> 8 & 255},${n & 255},${a})`; };
const lum = (hex: string) => { const n = parseInt(hex.slice(1), 16); return ((n >> 16) * .3 + (n >> 8 & 255) * .59 + (n & 255) * .11) / 255; };

type G = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
export interface DrawCtx { g: G; w: number; h: number; cam: Cam; ground: number; elev: (lng: number, lat: number) => number; t: number; lightMap: boolean; selected?: string | null }

export function draw(c: DrawCtx, layers: Layer[]) {
  const { g, w, h } = c, S = h / 1080, m = Math.min(w, h) / 1080 / S, P = projector(c.cam, c.ground);   // m keeps type a steady size in tall frames
  g.save(); g.translate(w / 2, h / 2); g.scale(S, S); g.lineCap = g.lineJoin = 'round';
  for (const l of layers) if (l.type === 'route') { const p = phase(l, c.t); if (p.on) route(c, P, l, p, m); }
  for (const l of layers) {
    if (l.type === 'route' || l.type === 'highlight') continue;
    const p = phase(l, c.t); if (!p.on) continue;
    const q = P(l.lng, l.lat, c.elev(l.lng, l.lat)); if (!q || q.vis <= 0) continue;
    g.save(); g.translate(q.x, q.y); g.scale(m, m); g.globalAlpha = p.a * q.vis;
    if (l.type === 'marker') {
      marker(g, l.shape, l.size, l.color, p, l.dur - p.local);
      if (l.text) {
        const k = clamp((p.local - Math.min(.35, l.inDur * .5)) / Math.max(.25, l.inDur), 0, 1);
        g.globalAlpha = p.o * q.vis * (l.inAnim === 'none' ? 1 : 1 - (1 - k) ** 3);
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
const rr = (g: G, x: number, y: number, w: number, h: number, r: number) => { g.beginPath(); g.roundRect(x, y, w, h, r); };
function dot(g: G, x: number, y: number, r: number, c: string) { g.beginPath(); g.arc(x, y, r, 0, 7); g.fillStyle = c; g.fill(); }

function marker(g: G, shape: string, z: number, color: string, p: Phase, left: number) {
  const s = p.i >= 1 ? 1 : Math.max(0, back(p.i)), a = g.globalAlpha;
  g.globalAlpha = Math.min(1, p.i * 5) * p.o * (a / Math.max(p.a, 1e-4));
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
interface Path { pts: LngLat[]; cum: number[]; total: number; stops: number[]; leg: number[]; legs: [number, number][] }
const paths = new WeakMap<RouteLayer, Path>();
export function routePath(l: RouteLayer): Path {
  const hit = paths.get(l); if (hit) return hit;
  const pts: LngLat[] = [], cum: number[] = [], leg: number[] = [], stops: number[] = [], legs: [number, number][] = []; let d = 0;
  const add = (p: LngLat, i: number) => { if (pts.length) d += angle(pts[pts.length - 1], p); pts.push(p); cum.push(d); leg.push(i); };
  if (l.path?.length) { l.path.forEach(p => add(p, 0)); stops.push(0, d); legs.push([0, d]); }
  else for (let i = 0; i < l.pts.length; i++) {
    const a: LngLat = [l.pts[i].lng, l.pts[i].lat]; if (i === l.pts.length - 1) { if (!pts.length) add(a, 0); stops.push(d); break; }
    const b: LngLat = [l.pts[i + 1].lng, l.pts[i + 1].lat], n = clamp(Math.ceil(angle(a, b) * 180), 48, 220), s0 = d; stops.push(d);
    for (let j = i ? 1 : 0; j <= n; j++) add(slerp(a, b, j / n), i); legs.push([s0, d]);
  }
  const r = { pts, cum, total: d || 1e-9, stops, leg, legs }; paths.set(l, r); return r;
}
export function routeAt(l: RouteLayer, f: number): { p: LngLat; h: number; d: number } {
  const r = routePath(l), d = clamp(f, 0, 1) * r.total; let a = 0, b = r.cum.length - 1;
  while (b - a > 1) { const m = (a + b) >> 1; if (r.cum[m] <= d) a = m; else b = m; }
  const u = b === a ? 0 : (d - r.cum[a]) / Math.max(1e-12, r.cum[b] - r.cum[a]);
  return { p: slerp(r.pts[a], r.pts[b] ?? r.pts[a], u), h: arcH(l, r, d, r.leg[b] ?? 0), d };
}
function arcH(l: RouteLayer, r: Path, d: number, leg: number) {
  if (l.mode !== 'arc') return 0; const [s, e] = r.legs[leg] || [0, 1], L = e - s; if (L <= 0) return 0;
  const u = clamp((d - s) / L, 0, 1); return 4 * u * (1 - u) * L * 6371008 * l.height * .5;
}
export const routeProgress = (l: RouteLayer, local: number) => l.inAnim === 'none' ? 1 : l.inAnim === 'draw' ? bezier([.45, .05, .3, 1], clamp(local / Math.max(.01, l.inDur), 0, 1)) : 1;

function route(c: DrawCtx, P: Projector, l: RouteLayer, p: Phase, m: number) {
  const { g } = c, r = routePath(l); if (r.pts.length < 2) return;
  const f = routeProgress(l, p.local), end = f * r.total, a = (l.inAnim === 'draw' ? 1 : p.a) * p.o, base = g.globalAlpha;
  const proj = (q: LngLat, h: number) => P(q[0], q[1], h + c.elev(q[0], q[1]));
  type Q = { x: number; y: number }; const run = (to: number, flat: boolean) => {
    const segs: Q[][] = []; let cur: Q[] | null = null;
    const push = (q: ReturnType<Projector>) => { if (!q || q.vis < .5) { cur = null; return; } if (!cur) segs.push(cur = []); cur.push(q); };
    for (let i = 0; i < r.pts.length && r.cum[i] <= to; i++) push(proj(r.pts[i], flat ? 0 : arcH(l, r, r.cum[i], r.leg[i])));
    if (to < r.total) { const e = routeAt(l, to / r.total); push(proj(e.p, flat ? 0 : e.h)); } return segs;
  };
  const stroke = (segs: Q[][], w: number, style: string, dash: number[] = []) => { g.lineWidth = w; g.strokeStyle = style; g.setLineDash(dash); for (const s of segs) { g.beginPath(); s.forEach((q, i) => i ? g.lineTo(q.x, q.y) : g.moveTo(q.x, q.y)); g.stroke(); } g.setLineDash([]); };
  const w = l.width * m, dash = l.dash === 'dashed' ? [w * 3.2, w * 2.6] : l.dash === 'dotted' ? [.01, w * 2.3] : [];
  g.save(); g.globalAlpha = base * a;
  if (l.ghost) stroke(run(r.total, false), w * .5, 'rgba(255,255,255,.28)', [w * .01, w * 2]);
  const line = run(end, false);
  if (l.mode === 'arc') stroke(run(end, true), w * 1.3, 'rgba(0,0,0,.22)');
  stroke(line, w * 3.4, rgba(l.color, .10)); stroke(line, w * 2, rgba(l.color, .16)); if (l.dash === 'solid') stroke(line, w + 2.4 * m, 'rgba(10,16,26,.35)');
  stroke(line, w, l.color, dash);
  if (l.stops) l.pts.forEach((q, i) => {
    if (l.path && i) return; const at = r.stops[i] ?? 0, k = clamp((end - at) / r.total * 14 + (i === 0 ? p.local * 3 : f >= 1 ? 1 : 0), 0, 1); if (k <= 0) return;
    const s = P(q.lng, q.lat, c.elev(q.lng, q.lat)); if (!s || s.vis <= 0) return;
    g.save(); g.translate(s.x, s.y); g.scale(m, m); g.globalAlpha = base * a * s.vis * k; const b = back(k); g.save(); g.scale(b, b); g.shadowColor = 'rgba(0,0,0,.5)'; g.shadowBlur = 8; dot(g, 0, 0, 10, '#fff'); g.shadowBlur = 0; dot(g, 0, 0, 6.5, l.color); g.restore();
    if (q.name) text(g, q.name, '', l.style, k, 'none', c.lightMap, 0, -l.style.size * 1.15 - 8, 'center', '#ffffff'); g.restore();
  });
  if (l.head !== 'none' && f > 0 && (f < 1 || l.head !== 'dot')) {
    const h = routeAt(l, f), q = proj(h.p, h.h), h2 = routeAt(l, Math.min(1, f + .004)), h1 = routeAt(l, Math.max(0, f - .004)), q2 = proj(h2.p, h2.h), q1 = proj(h1.p, h1.h);
    if (q && q1 && q2 && q.vis > .5) { g.save(); g.translate(q.x, q.y); g.globalAlpha = base * a; const ang = Math.atan2(q2.y - q1.y, q2.x - q1.x); glyph(g, l.head, ang, l.color, Math.max(1, l.width / 5) * m); g.restore(); }
  }
  g.restore();
}
const PLANE = 'M27 0C27-2.4 23-3.6 18-3.6L8.5-3.6-3-22-8-22-2.4-3.6-14-3.6-18.5-10-22-10-19.5 0-22 10-18.5 10-14 3.6-2.4 3.6-8 22-3 22 8.5 3.6 18 3.6C23 3.6 27 2.4 27 0Z';
const CAR = 'M22-5C22-9 19-10.5 14-10.5L-15-10.5C-20-10.5-22-8-22-5L-22 5C-22 8-20 10.5-15 10.5L14 10.5C19 10.5 22 9 22 5ZM9-7.5C12-4 12 4 9 7.5L3 6C5 3 5-3 3-6ZM-9-7C-12-4-12 4-9 7L-13.5 7.5C-16 4-16-4-13.5-7.5Z';
const BOAT = 'M28 0C20-8 8-10-6-10L-20-9C-22-4-22 4-20 9L-6 10C8 10 20 8 28 0ZM6-5L-10-5.5C-11-2-11 2-10 5.5L6 5C10 3 10-3 6-5Z';
let glyphs: Record<string, Path2D> | null = null;
function glyph(g: G, kind: string, ang: number, color: string, s: number) {
  if (kind === 'dot') { g.shadowColor = color; g.shadowBlur = 18; dot(g, 0, 0, 9 * s, '#fff'); return; }
  glyphs ??= { plane: new Path2D(PLANE), car: new Path2D(CAR), boat: new Path2D(BOAT) };
  g.rotate(ang); g.scale(s * 1.25, s * 1.25); g.shadowColor = 'rgba(0,0,0,.55)'; g.shadowBlur = 12; g.lineJoin = 'round'; g.strokeStyle = '#101B2A'; g.lineWidth = 3; g.stroke(glyphs[kind]); g.fillStyle = '#fff'; g.fill(glyphs[kind], 'evenodd');
}
