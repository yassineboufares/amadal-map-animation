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
/** Land plus a strip of coastal water, blurred outwards. Null when the tile is far from any land. */
function landMask(z: number, x: number, y: number): OffscreenCanvas | null {
  const n = 2 ** z, k = KM / Math.max(.2, 1 / Math.cosh(Math.PI * (1 - 2 * (y + .5) / n))), keep = .8 * k, soft = .9 * k, m = keep + soft * 3, px = S * n;
  const near = landShapes().filter(s => s.x1 > x / n - m && s.x0 < (x + 1) / n + m && s.y1 > y / n - m && s.y0 < (y + 1) / n + m); if (!near.length) return null;
  const c = new OffscreenCanvas(S, S), g = c.getContext('2d')!, X = (v: number) => (v * n - x) * S, Y = (v: number) => (v * n - y) * S;
  if (soft * px > .4) g.filter = `blur(${Math.min(60, soft * px)}px)`; g.beginPath();
  for (const s of near) for (const r of s.rings) { let lx = 1e9, ly = 1e9; r.forEach(([a, b], i) => { const u = X(a), v = Y(b); if (!i) g.moveTo(u, v); else if (Math.abs(u - lx) + Math.abs(v - ly) > .7) g.lineTo(u, v); else return; lx = u; ly = v; }); g.closePath(); }
  g.lineWidth = Math.max(1, keep * 2 * px); g.lineJoin = 'round'; g.fill('nonzero'); g.stroke(); return c;
}
/** One slip of the connection should not leave a hole in the map, so a picture is asked for up to three times. */
async function again(url: string, signal: AbortSignal) { for (let i = 0; ; i++) { try { const r = await fetch(url, { signal }); if (r.ok) return r; if (i > 1 || r.status === 404) throw new Error(`tiles.maps.eox.at answered ${r.status}`); } catch (e) { if (signal.aborted || i > 1) throw e; } await new Promise(r => setTimeout(r, 400 * 3 ** i)); } }
let done = false;
export function registerImagery() {
  if (done) return; done = true;
  addProtocol('hd', async (p, ac) => {
    const [z, x, y] = p.url.replace(/^.*:\/\//, '').split('/').map(Number), mask = landMask(z, x, y);
    const c = new OffscreenCanvas(S, S), g = c.getContext('2d')!; if (!mask) return { data: await createImageBitmap(c) };
    const r = await again(`${EOX}/${z}/${y}/${x}.jpg`, ac.signal);
    const im = await createImageBitmap(await r.blob()); g.drawImage(im, 0, 0, S, S); im.close(); g.globalCompositeOperation = 'destination-in'; g.drawImage(mask, 0, 0);
    return { data: await createImageBitmap(c) };
  });
}
