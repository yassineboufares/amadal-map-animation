/* Online satellite tiles with the open sea taken out. The mosaic has grey streaks of sun glint at sea,
   so the smooth built-in ocean shows through there instead, with a soft edge along the coast. */
import { addProtocol } from 'maplibre-gl';
import type { Position } from 'geojson';
import { world } from './places';

const EOX = 'https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless_3857/default/g';
type Shape = { x0: number; y0: number; x1: number; y1: number; rings: Position[][] };
let shapes: Shape[] | null = null;
const my = (la: number) => (1 - Math.asinh(Math.tan(Math.max(-85.05, Math.min(85.05, la)) * Math.PI / 180)) / Math.PI) / 2;
/** Every land polygon in 0..1 map coordinates, with its bounds. */
function landShapes() {
  if (shapes) return shapes; shapes = [];
  for (const f of world().land!.features) {
    const g = f.geometry; if (g.type !== 'Polygon' && g.type !== 'MultiPolygon') continue;
    for (const p of g.type === 'Polygon' ? [g.coordinates] : g.coordinates) {
      const s: Shape = { x0: 9, y0: 9, x1: -9, y1: -9, rings: [] };
      s.rings = [p[0].map(([lo, la]) => { const x = (lo + 180) / 360, y = my(la); s.x0 = Math.min(s.x0, x); s.x1 = Math.max(s.x1, x); s.y0 = Math.min(s.y0, y); s.y1 = Math.max(s.y1, y); return [x, y]; })];
      shapes.push(s);
    }
  }
  return shapes;
}
const S = 256, KM = 1 / 40075;
/** These pictures are read back, so they are painted in memory. On the graphics card every tile would wait for the whole map to be drawn first. */
const soft2d = { willReadFrequently: true };
/** Points far outside a tile are pulled to its surroundings, which leaves the picture as it is and the outline short. */
const far = (v: number) => Math.max(-600, Math.min(S + 600, v));
/** Land plus a strip of coastal water, blurred outwards. Null when the tile is far from any land. */
function landMask(z: number, x: number, y: number): OffscreenCanvas | null {
  const n = 2 ** z, k = KM / Math.max(.2, 1 / Math.cosh(Math.PI * (1 - 2 * (y + .5) / n))), keep = .8 * k, soft = .9 * k, m = keep + soft * 3, px = S * n;
  const near = landShapes().filter(s => s.x1 > x / n - m && s.x0 < (x + 1) / n + m && s.y1 > y / n - m && s.y0 < (y + 1) / n + m); if (!near.length) return null;
  const c = new OffscreenCanvas(S, S), g = c.getContext('2d', soft2d)!, X = (v: number) => (v * n - x) * S, Y = (v: number) => (v * n - y) * S;
  if (soft * px > .4) g.filter = `blur(${Math.min(60, soft * px)}px)`; g.beginPath();
  for (const s of near) for (const r of s.rings) { let lx = 1e9, ly = 1e9; r.forEach(([a, b], i) => { const u = far(X(a)), v = far(Y(b)); if (!i) g.moveTo(u, v); else if (Math.abs(u - lx) + Math.abs(v - ly) > .7) g.lineTo(u, v); else return; lx = u; ly = v; }); g.closePath(); }
  g.lineWidth = Math.max(1, keep * 2 * px); g.lineJoin = 'round'; g.fill('nonzero'); g.stroke(); return c;
}
/** One slip of the connection should not leave a hole in the map, so a picture is asked for up to three times. */
async function again(url: string, signal: AbortSignal) { for (let i = 0; ; i++) { try { const r = await fetch(url, { signal }); if (r.ok) return r; if (i > 1 || r.status === 404) throw new Error(`tiles.maps.eox.at answered ${r.status}`); } catch (e) { if (signal.aborted || i > 1) throw e; } await new Promise(r => setTimeout(r, 400 * 3 ** i)); } }
/** The mosaic is overexposed in deserts, where sand turns lemon yellow. This brings bright yellows back to the sand of the built-in imagery and leaves greens, rock and snow alone. */
function sand(g: OffscreenCanvasRenderingContext2D) { const d = g.getImageData(0, 0, S, S), q = d.data; for (let i = 0; i < q.length; i += 4) { const r = q[i] / 255, v = q[i + 1] / 255, b = q[i + 2] / 255, y = Math.min(1, Math.max(0, (Math.min(r, v) - b) / .3)); q[i] = r * (.92 - .08 * r * r) * 255; q[i + 1] = v * (.95 - (.09 + .18 * y) * v * v) * 255; q[i + 2] = b * (1 - (.14 + .06 * y) * b) * 255; } g.putImageData(d, 0, 0); }
let done = false;
export function registerImagery() {
  if (done) return; done = true;
  // Lines of ink beside the coast, as engravers drew water. Their distances double, so the same lines stay on the same ground when the map changes to finer tiles.
  addProtocol('waves', async p => {
    const [z, x, y] = p.url.replace(/^.*:\/\//, '').split('/').map(Number), n = 2 ** z, N = 1024, c = new OffscreenCanvas(N, N), g = c.getContext('2d')!, rings = [4, 8, 14, 22, 32, 44, 58], m = 70 / 512 / n, X = (v: number) => (v * n - x) * N, Y = (v: number) => (v * n - y) * N;
    const near = landShapes().filter(s => s.x1 > x / n - m && s.x0 < (x + 1) / n + m && s.y1 > y / n - m && s.y0 < (y + 1) / n + m); if (!near.length) return { data: await createImageBitmap(c) }; const path = new Path2D();
    for (const s of near) for (const r of s.rings) { let lx = 1e9, ly = 1e9, on = false; for (let i = 0; i < r.length; i++) { const u = X(r[i][0]), v = Y(r[i][1]), out = u < -300 || v < -300 || u > N + 300 || v > N + 300; if (i && Math.abs(u - lx) + Math.abs(v - ly) < 2 && i < r.length - 1) continue; if (out && Math.hypot(u - lx, v - ly) < 200) { on = false; lx = u; ly = v; continue; } if (on) path.lineTo(u, v); else { if (lx < 1e8) { path.moveTo(lx, ly); path.lineTo(u, v); } else path.moveTo(u, v); on = true; } lx = u; ly = v; } }
    g.lineJoin = g.lineCap = 'round'; for (let i = rings.length - 1; i >= 0; i--) { const w = rings[i] * 2 * (N / 512); g.globalCompositeOperation = 'destination-out'; g.globalAlpha = 1; g.lineWidth = w; g.stroke(path); g.globalCompositeOperation = 'source-over'; g.globalAlpha = .7 - i * .085; g.strokeStyle = '#4a3220'; g.lineWidth = w; g.stroke(path); g.globalCompositeOperation = 'destination-out'; g.globalAlpha = 1; g.lineWidth = w - 3.2; g.stroke(path); } return { data: await createImageBitmap(c) };
  });
  addProtocol('hd', async (p, ac) => {
    const [z, x, y] = p.url.replace(/^.*:\/\//, '').split('/').map(Number), mask = landMask(z, x, y);
    const c = new OffscreenCanvas(S, S), g = c.getContext('2d', soft2d)!; if (!mask) return { data: await createImageBitmap(c) };
    const r = await again(`${EOX}/${z}/${y}/${x}.jpg`, ac.signal);
    const im = await createImageBitmap(await r.blob()); g.drawImage(im, 0, 0, S, S); im.close(); sand(g); g.globalCompositeOperation = 'destination-in'; g.drawImage(mask, 0, 0);
    return { data: await createImageBitmap(c) };
  });
}
