/* Fills that follow a shape's own form. Each keeps one number for every spot of the area, saying when that spot is reached, so it stays on the ground and never leaves the border. */
import { clamp } from './types';
import type { Fx } from './types';
import { fxV } from './fx';
const rnd = (a: number, b = 0) => { const x = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return x - Math.floor(x); };
const noise = (x: number, y: number) => { const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g); return (rnd(i, j) * (1 - u) + rnd(i + 1, j) * u) * (1 - v) + (rnd(i, j + 1) * (1 - u) + rnd(i + 1, j + 1) * u) * v; };
export const FIELDS = new Set(['spread', 'ink', 'inward', 'mosaic', 'spiral', 'terrain']);
export interface Field { w: number; h: number; d: Float32Array }
interface Src { mask: (w: number, h: number) => Uint8ClampedArray; at: (lng: number, lat: number) => [number, number]; height: (u: number, v: number) => number }

/** Steps from the seeds through the inside only, as water would flow: around bays, never across them. */
function flood(w: number, h: number, inside: (i: number) => boolean, seeds: number[], rough: (i: number) => number) {
  const d = new Float32Array(w * h).fill(1e9), heap: number[] = [], up = (i: number) => { while (i) { const p = (i - 1) >> 1; if (d[heap[p]] <= d[heap[i]]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } }, down = () => { let i = 0; for (;;) { let c = i * 2 + 1; if (c >= heap.length) break; if (c + 1 < heap.length && d[heap[c + 1]] < d[heap[c]]) c++; if (d[heap[i]] <= d[heap[c]]) break; [heap[i], heap[c]] = [heap[c], heap[i]]; i = c; } };
  for (const s of seeds) { d[s] = 0; heap.push(s); up(heap.length - 1); } const done = new Uint8Array(w * h);
  while (heap.length) { const i = heap[0], z = heap.pop()!; if (heap.length) { heap[0] = z; down(); } if (done[i]) continue; done[i] = 1; const x = i % w, y = (i / w) | 0; for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { if (!a && !b) continue; const X = x + a, Y = y + b; if (X < 0 || Y < 0 || X >= w || Y >= h) continue; const j = Y * w + X; if (done[j] || !inside(j)) continue; const n = d[i] + Math.hypot(a, b) * rough(j); if (n < d[j]) { d[j] = n; heap.push(j); up(heap.length - 1); } } }
  return d;
}
export function field(f: Fx, W: number, H: number, s: Src): Field {
  const k = 300 / Math.max(W, H), w = Math.max(8, Math.round(W * k)), h = Math.max(8, Math.round(H * k)), m = s.mask(w, h), d = new Float32Array(w * h), inside = (i: number) => m[i * 4 + 3] > 20, v = (id: string) => fxV(f, id);
  const seed = () => { let [x, y] = f.v?.lng !== undefined && f.v?.lat !== undefined ? s.at(f.v.lng, f.v.lat) : [W / 2, H / 2]; x *= k; y *= k; let b = 1e9, at = 0; for (let i = 0; i < w * h; i++) if (inside(i)) { const q = Math.hypot(i % w - x, ((i / w) | 0) - y); if (q < b) { b = q; at = i; } } return at; };
  if (f.k === 'spread' || f.k === 'ink') { const q = v('rough'), g = flood(w, h, inside, [seed()], i => { const x = i % w, y = (i / w) | 0; return f.k === 'ink' ? .35 + q * 3 * (noise(x / 13, y / 13) * .6 + noise(x / 4.5, y / 4.5) * .4) ** 2 : 1 + q * noise(x / 22, y / 22); }); d.set(g); }
  else if (f.k === 'inward') { const e: number[] = []; for (let i = 0; i < w * h; i++) if (inside(i)) { const x = i % w; if (x < 1 || x > w - 2 || i < w || i >= w * (h - 1) || !inside(i - 1) || !inside(i + 1) || !inside(i - w) || !inside(i + w)) e.push(i); } d.set(flood(w, h, inside, e, () => 1)); }
  else if (f.k === 'spiral') { const n = v('n'), R = Math.hypot(w, h) / 2; for (let i = 0; i < w * h; i++) { const x = i % w - w / 2, y = ((i / w) | 0) - h / 2, a = (Math.atan2(y, x) / Math.PI / 2 + 1.25) % 1, r = Math.hypot(x, y) / R * n; d[i] = Math.max(0, Math.floor(r - a) + a + (r - a < 0 ? 1 : 0)) + (r - a - Math.floor(r - a)) * .02; } }
  else if (f.k === 'mosaic') { const c = Math.max(3, v('cell') * .3); for (let i = 0; i < w * h; i++) { const x = i % w, y = (i / w) | 0, row = Math.floor(y / c), col = Math.floor(x / c + (row % 2) * .5); d[i] = rnd(col * 3 + 1, row * 7 + 2) * .75 + col * c / w * .25; } }
  else if (f.k === 'terrain') { for (let i = 0; i < w * h; i++) if (inside(i)) d[i] = s.height((i % w + .5) / w, (((i / w) | 0) + .5) / h) + noise((i % w) / 9, ((i / w) | 0) / 9) * 25; }
  // turned into an even order, so the colour grows at a steady pace whatever the shape
  const vals: number[] = []; for (let i = 0; i < w * h; i++) if (inside(i) && d[i] < 1e8) vals.push(d[i]); vals.sort((a, b) => a - b); const N = vals.length || 1, even = f.k === 'inward' || f.k === 'terrain', top = vals[N - 1] || 1, rank = (x: number) => { let a = 0, b = N; while (a < b) { const q = (a + b) >> 1; if (vals[q] < x) a = q + 1; else b = q; } return a / N; };
  for (let i = 0; i < w * h; i++) { let q = d[i] >= 1e8 ? 1 : even ? rank(d[i]) : d[i] / top; d[i] = f.rev ? 1 - q : q; } if (!FIELDS.has(f.k)) d.fill(0);
  // a little beyond the border too, so the soft edge of the mask never shows as a rim
  for (let n = 0; n < 3; n++) { const c = d.slice(); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (inside(i)) continue; let b = 0, z = 0; for (const j of [x ? i - 1 : -1, x < w - 1 ? i + 1 : -1, y ? i - w : -1, y < h - 1 ? i + w : -1]) if (j >= 0 && (inside(j) || c[j] !== d[j] || n > 0)) { b += c[j]; z++; } if (z) d[i] = b / z; } }
  return { w, h, d };
}
let pad: HTMLCanvasElement | null = null;
/** The part reached so far as a see-through picture, and its bright front when `front` is given. */
export function reached(q: Field, u: number, soft: number, front = 0): HTMLCanvasElement { const c = pad ??= document.createElement('canvas'); if (c.width !== q.w || c.height !== q.h) { c.width = q.w; c.height = q.h; } const g = c.getContext('2d')!, im = g.createImageData(q.w, q.h), s = Math.max(.012, soft), e = u * (1 + s + (front ? front : 0)); for (let i = 0; i < q.d.length; i++) { const x = e - q.d[i]; if (front) { const z = x <= 0 ? 0 : 1 - Math.min(1, x / front); im.data[i * 4] = im.data[i * 4 + 1] = im.data[i * 4 + 2] = 255; im.data[i * 4 + 3] = 255 * z * z * clamp(x / .01, 0, 1); } else im.data[i * 4 + 3] = 255 * clamp(x / s, 0, 1); } g.putImageData(im, 0, 0); return c; }

/** Fills built from strokes and dots. `u` runs from empty to full; what is drawn stays inside the area. */
export function strokes(g: CanvasRenderingContext2D, f: Fx, u: number, W: number, H: number): void {
  const v = (id: string) => fxV(f, id), an = ((f.dir ?? 35) + (f.rev ? 180 : 0)) * Math.PI / 180, R = Math.hypot(W, H) / 2; g.save(); g.translate(W / 2, H / 2);
  if (f.k === 'dots') { const c = v('cell') * 1.6; g.rotate(-an); g.beginPath(); for (let y = -R, j = 0; y < R; y += c * .87, j++) for (let x = -R; x < R; x += c) { const at = (x + R) / (2 * R), z = clamp((u * 1.9 - at) / .9, 0, 1), r = c * .62 * z; if (r <= .2) continue; const X = x + (j % 2 ? c / 2 : 0); g.moveTo(X + r, y); g.arc(X, y, r, 0, 7); } g.fill(); }
  else if (f.k === 'brush') { const n = Math.round(v('n')), th = 2 * R / n; g.rotate(-an); g.lineCap = 'round'; g.lineJoin = 'round'; const all = u * n; for (let i = 0; i < n; i++) { const z = clamp(all - i, 0, 1); if (z <= 0) break; const y = -R + th * (i + .5), a = i % 2 ? R : -R, b = a + (i % 2 ? -1 : 1) * 2 * R * z; for (let q = 0; q < 11; q++) { const o = (q / 10 - .5) * th * 1.18, e = rnd(i, q) * 90; g.globalAlpha = .55 + .45 * rnd(q, i + 3); g.lineWidth = th / 11 * (1.2 + rnd(i * 3, q) * .9); g.beginPath(); g.moveTo(a, y + o); g.quadraticCurveTo(0, y + o + (rnd(i, 9) - .5) * th * .5, b + (z < 1 ? (i % 2 ? 1 : -1) * e : 0), y + o); g.stroke(); } } if (u > .97) { g.globalAlpha = (u - .97) / .03; g.fillRect(-R, -R, 2 * R, 2 * R); } }
  else if (f.k === 'hatch') { const gap = v('gap') * 1.6, N = Math.ceil(2 * R / gap); g.lineCap = 'round'; for (let k = 0; k < 2; k++) { const z = clamp(u * 1.7 - k * .7, 0, 1); if (z <= 0 || k && !v('cross')) continue; g.save(); g.rotate(-an - k * Math.PI / 2.3); g.lineWidth = Math.max(1.4, gap * .2); for (let i = 0; i < N; i++) { const e = clamp(z * 1.5 - i / N * .5, 0, 1); if (e <= 0) continue; const y = -R + i * gap + (rnd(i, k) - .5) * gap * .3, x0 = -R, x1 = -R + 2 * R * e; g.globalAlpha = .7 + .3 * rnd(i, 4); g.beginPath(); g.moveTo(x0, y); g.quadraticCurveTo(0, y + (rnd(i, 8) - .5) * gap * .6, x1, y + (rnd(i, 6) - .5) * gap * .3); g.stroke(); } g.restore(); } }
  else if (f.k === 'curtain') { const n = Math.round(v('n')), w = 2 * R / n; g.rotate(-an); for (let i = 0; i < n; i++) { const d = Math.abs(i - (n - 1) / 2) / (n / 2), z = clamp(u * 1.8 - d * .8, 0, 1), e = 1 - (1 - z) ** 3; if (e > 0) g.fillRect(-R + i * w, i % 2 ? R - 2 * R * e : -R, w + .8, 2 * R * e); } }
  g.restore();
}
