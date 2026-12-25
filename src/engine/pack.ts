/* Offline world pack: map tiles stored in a few .bin files, so nothing here needs a tile server. */
import { addProtocol } from 'maplibre-gl';

const BASE = new URL('./pack/', typeof document === 'undefined' ? 'http://localhost/' : document.baseURI).href;
export const packUrl = (f: string) => BASE + f;
/** Some hosts only serve common web file types. `npm run build:text` stores the same packs as text for them. */
const TEXT = import.meta.env.VITE_PACK === 'text';
type Chunk = { head: Record<string, [number, number]>; bytes: Uint8Array };
const chunks = new Map<string, Promise<Chunk | null>>();
function chunk(path: string) {
  let c = chunks.get(path);
  if (!c) {
    c = fetch(BASE + path).then(async r => {
      if (!r.ok) throw new Error(`${path}: ${r.status}`);
      if (TEXT) { const j = await r.json(), t = atob(j.data), u = new Uint8Array(t.length); for (let i = 0; i < u.length; i++) u[i] = t.charCodeAt(i); return { head: j.head, bytes: u }; }
      const b = new Uint8Array(await r.arrayBuffer()), n = new DataView(b.buffer).getUint32(0, true);
      return { head: JSON.parse(new TextDecoder().decode(b.subarray(4, 4 + n))), bytes: b.subarray(4 + n) };
    }).catch(() => { chunks.delete(path); return null; });
    chunks.set(path, c);
  }
  return c;
}
async function packed(set: string, z: number, x: number, y: number, pre = ''): Promise<Uint8Array | null> {
  // world sets are split by zoom-2 tile, region sets by zoom-6 tile
  const b = set.startsWith('region-') ? 6 : 2; const cx = x >> (z - b), root = z < 3;
  const c = await chunk(TEXT ? `${set}/${root ? 'root' : pre + cx}.json` : root ? `${set}/root.bin` : `${set}/${pre}${cx}_${y >> (z - b)}.bin`);
  const e = c?.head[`${z}/${x}/${y}`]; return e ? c!.bytes.slice(e[0], e[0] + e[1]) : null;
}

export interface Region { name: string; bounds: [number, number, number, number]; minzoom: number; maxzoom: number; elevation?: number; elevationFiles?: string[] }
/** Sharp offline areas that ship with the app. Add a name here after building one with data-build/region_pack.py. */
export const REGIONS = ['morocco'];
let regions: Promise<Region[]> | null = null;
export const loadRegions = () => regions ??= Promise.all(REGIONS.map(r => fetch(`${BASE}region-${r}/index.json`).then(x => x.ok ? x.json() as Promise<Region> : null).catch(() => null))).then(l => l.filter(Boolean) as Region[]);

// ---------- network state, so the app can say plainly when it is on offline data
export const net = { hd: true, demOnline: true, failures: 0, listeners: new Set<() => void>() };
const PACK_DEM = 5;
const demCache = new Map<string, Promise<ImageData | null>>();
async function pixels(b: Blob, s: number) {
  const im = await createImageBitmap(b, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  const c = new OffscreenCanvas(s, s), g = c.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(im, 0, 0); im.close(); return g.getImageData(0, 0, s, s);
}
/** 256 px elevation tile: from the packs where they reach, online above that, otherwise enlarged from the closest packed tile. */
function dem(z: number, x: number, y: number): Promise<ImageData | null> {
  const key = `${z}/${x}/${y}`; let p = demCache.get(key);
  if (!p) {
    p = (async () => {
      if (z <= PACK_DEM) { const b = await packed('elevation', z, x, y); return b && pixels(new Blob([b as BlobPart], { type: 'image/webp' }), 256); }
      for (const r of await loadRegions()) if (r.elevation && z <= r.elevation && r.elevationFiles!.includes(`${x >> (z - 6)}_${y >> (z - 6)}`)) {
        const b = await packed(`region-${r.name}`, z, x, y, 'e'); if (b) return pixels(new Blob([b as BlobPart], { type: 'image/webp' }), 256);
      }
      if (net.demOnline && navigator.onLine) {
        try {
          const r = await fetch(`https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${z}/${x}/${y}.png`, { signal: AbortSignal.timeout(9000) });
          if (r.ok) return await pixels(await r.blob(), 256);
        } catch { if (++net.failures > 3) { net.demOnline = false; net.listeners.forEach(f => f()); } }
      }
      const up = z > 10 ? z - 9 : 1, n = 2 ** up, src = await dem(z - up, x >> up, y >> up); if (!src) return null;
      const out = new ImageData(256, 256), ox = (x % n) * 256 / n, oy = (y % n) * 256 / n;
      const at = (i: number, j: number) => { const q = (Math.min(255, Math.max(0, j)) * 256 + Math.min(255, Math.max(0, i))) * 4; return src.data[q] * 256 + src.data[q + 1] + src.data[q + 2] / 256; };
      for (let j = 0; j < 256; j++) for (let i = 0; i < 256; i++) {
        const u = ox + (i + .5) / n - .5, v = oy + (j + .5) / n - .5, a = Math.floor(u), b = Math.floor(v), f = u - a, g = v - b;
        const e = (at(a, b) * (1 - f) + at(a + 1, b) * f) * (1 - g) + (at(a, b + 1) * (1 - f) + at(a + 1, b + 1) * f) * g, q = (j * 256 + i) * 4;
        out.data[q] = e >> 8; out.data[q + 1] = e & 255; out.data[q + 2] = (e % 1) * 256; out.data[q + 3] = 255;
      }
      return out;
    })();
    demCache.set(key, p); if (demCache.size > 400) demCache.delete(demCache.keys().next().value!);
  }
  return p;
}
async function png(d: ImageData) {
  const c = new OffscreenCanvas(d.width, d.height); c.getContext('2d')!.putImageData(d, 0, 0);
  return (await c.convertToBlob({ type: 'image/png' })).arrayBuffer();
}
/** Contour lines drawn from elevation, as transparent tiles. */
async function contour(z: number, x: number, y: number) {
  const d = await dem(z, x, y), S = 512, out = new ImageData(S, S); if (!d) return png(out);
  const step = z <= 4 ? 1000 : z <= 6 ? 500 : z <= 8 ? 250 : z <= 10 ? 100 : 50, H = new Float32Array(256 * 256);
  for (let i = 0; i < H.length; i++) H[i] = d.data[i * 4] * 256 + d.data[i * 4 + 1] + d.data[i * 4 + 2] / 256 - 32768;
  const at = (i: number, j: number) => H[Math.min(255, Math.max(0, j)) * 256 + Math.min(255, Math.max(0, i))];
  const val = (i: number, j: number) => { const u = i / 2 - .25, v = j / 2 - .25, a = Math.floor(u), b = Math.floor(v), f = u - a, g = v - b; return (at(a, b) * (1 - f) + at(a + 1, b) * f) * (1 - g) + (at(a, b + 1) * (1 - f) + at(a + 1, b + 1) * f) * g; };
  for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
    const e = val(i, j); if (e < step * .5) continue;
    const gx = val(i + 1, j) - val(i - 1, j), gy = val(i, j + 1) - val(i, j - 1), g = Math.hypot(gx, gy) / 2; if (g < 1e-3) continue;
    const n = Math.round(e / step), px = Math.abs(e - n * step) / g, major = n % 5 === 0, w = major ? 1.1 : .65, a = Math.max(0, Math.min(1, w + .5 - px)), q = (j * S + i) * 4;
    out.data[q] = 92; out.data[q + 1] = 62; out.data[q + 2] = 36; out.data[q + 3] = a * (major ? 190 : 110);
  }
  return png(out);
}

const parse = (u: string) => u.replace(/^.*:\/\//, '').split('/');
const EMPTY = () => png(new ImageData(1, 1));
let done = false;
export function registerPack() {
  if (done) return; done = true;
  addProtocol('pack', async p => { const [set, z, x, y] = parse(p.url), b = await packed(set, +z, +x, +y); return { data: b ? b.buffer as ArrayBuffer : await EMPTY() }; });
  addProtocol('dem', async p => { const [z, x, y] = parse(p.url).map(Number), d = await dem(z, x, y); if (!d) throw new Error('no elevation'); return { data: await png(d) }; });
  addProtocol('contour', async p => { const [z, x, y] = parse(p.url).map(Number); return { data: await contour(z, x, y) }; });
}

// ---------- the smooth ground height the camera rides on
let ground: { w: number; d: Uint8ClampedArray } | null = null;
export async function loadGround() {
  if (ground) return;
  const im = await createImageBitmap(await (await fetch(BASE + 'ground.png')).blob(), { colorSpaceConversion: 'none' });
  const c = new OffscreenCanvas(im.width, im.height), g = c.getContext('2d')!; g.drawImage(im, 0, 0);
  ground = { w: im.width, d: g.getImageData(0, 0, im.width, im.height).data };
}
export function groundAt(lng: number, lat: number) {
  if (!ground) return 0;
  const w = ground.w, s = Math.sin(lat * Math.PI / 180), u = (lng + 180) / 360 * w - .5, v = (.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * w - .5;
  const a = Math.floor(u), b = Math.floor(v), f = u - a, g = v - b, at = (i: number, j: number) => ground!.d[(Math.min(w - 1, Math.max(0, j)) * w + (i + w) % w) * 4];
  return ((at(a, b) * (1 - f) + at(a + 1, b) * f) * (1 - g) + (at(a, b + 1) * (1 - f) + at(a + 1, b + 1) * f) * g) * 30;
}
