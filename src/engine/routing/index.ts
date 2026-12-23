/* One door to every way of making a route line. Each answer has the same shape and is saved inside the project. */
import type { LngLat, Transport } from '../types';
import type { RoadMode, RoadResult, RoadStats } from './roads';

export interface RouteRequest { by: Transport; points: LngLat[] }
export interface RouteAnswer { path: LngLat[]; meters: number; seconds: number; ferry: boolean; provider: 'roads' | 'server'; stats?: RoadStats; cached?: boolean }
export interface RoutingProvider { id: 'roads' | 'server'; name: string; can(by: Transport): boolean; between(by: Transport, a: LngLat, b: LngLat, signal: AbortSignal, on?: (stage: string, f: number) => void): Promise<RouteAnswer> }
export class Unroutable extends Error { code: string; constructor(code: string, m: string) { super(m); this.code = code; } }

const MODE: Partial<Record<Transport, RoadMode>> = { car: 'car', bus: 'car', moto: 'car', bike: 'bike', walk: 'foot', train: 'rail' };
let worker: Worker | null = null, n = 0; const waiting = new Map<number, { ok: (r: RoadResult) => void; no: (e: Error) => void; on?: (s: string, f: number) => void }>();
function spawn() { if (worker) return worker; worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }); worker.onmessage = e => { const { id, ok, fail, msg, stage, f } = e.data, w = waiting.get(id); if (!w) return; if (stage) { w.on?.(stage, f); return; } waiting.delete(id); ok ? w.ok(ok) : w.no(fail === 'stopped' ? new DOMException('Stopped', 'AbortError') : new Unroutable(fail, msg)); }; worker.onerror = () => { worker = null; for (const w of waiting.values()) w.no(new Unroutable('none', 'Road finding stopped unexpectedly. Try again.')); waiting.clear(); }; return worker; }
/** Works in this browser from OpenStreetMap roads. No account, no routing server. */
export const roads: RoutingProvider = {
  id: 'roads', name: 'In this browser, from OpenStreetMap roads', can: by => !!MODE[by],
  between: (by, a, b, signal, on) => new Promise((ok, no) => { const id = ++n, w = spawn(); waiting.set(id, { ok: r => ok({ path: r.path, meters: r.meters, seconds: r.seconds, ferry: r.ferry, provider: 'roads', stats: r.stats }), no, on }); signal.addEventListener('abort', () => w.postMessage({ id, stop: true }), { once: true }); w.postMessage({ id, a, b, mode: MODE[by] }); }),
};
/** A routing server of your own, or a public one you choose, that answers like OSRM. At most one request a second leaves this page. */
const KEY = 'amadal-routing'; let lastAsk = 0;
export const serverUrl = () => { try { return localStorage.getItem(KEY) ?? ''; } catch { return ''; } };
export const setServerUrl = (u: string) => { try { u ? localStorage.setItem(KEY, u.trim().replace(/\/+$/, '')) : localStorage.removeItem(KEY); } catch { /* private window */ } };
const PROFILE: Partial<Record<Transport, string>> = { car: 'driving', bus: 'driving', moto: 'driving', bike: 'cycling', walk: 'walking' };
export const server: RoutingProvider = {
  id: 'server', name: 'Your own OSRM server', can: by => !!PROFILE[by] && !!serverUrl(),
  async between(by, a, b, signal) {
    const wait = lastAsk + 1100 - Date.now(); lastAsk = Math.max(Date.now(), lastAsk + 1100); if (wait > 0) await new Promise(r => setTimeout(r, wait)); signal.throwIfAborted(); let j: any;
    try { const r = await fetch(`${serverUrl()}/route/v1/${PROFILE[by]}/${a.join()};${b.join()}?overview=full&geometries=geojson`, { signal: AbortSignal.any([signal, AbortSignal.timeout(20000)]) }); j = await r.json(); } catch { signal.throwIfAborted(); throw new Unroutable('offline', 'Your routing server did not answer.'); }
    const q = j.routes?.[0]; if (j.code !== 'Ok' || !q) throw new Unroutable('none', 'Your routing server found no road between these places.'); return { path: q.geometry.coordinates, meters: q.distance, seconds: q.duration, ferry: false, provider: 'server' };
  },
};

// ---------- finished routes are remembered in this browser
const db = () => new Promise<IDBDatabase>((ok, no) => { const r = indexedDB.open('amadal-routes', 1); r.onupgradeneeded = () => { r.result.createObjectStore('routes'); }; r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
const read = async (k: string) => { const d = await db(); try { return await new Promise<RouteAnswer | undefined>((ok, no) => { const r = d.transaction('routes').objectStore('routes').get(k); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }); } finally { d.close(); } };
const write = async (k: string, v: RouteAnswer) => { const d = await db(); try { await new Promise<void>((ok, no) => { const t = d.transaction('routes', 'readwrite'), s = t.objectStore('routes'); s.put(v, k); const c = s.count(); c.onsuccess = () => { if (c.result > 400) s.openCursor().onsuccess = e => { (e.target as IDBRequest<IDBCursorWithValue>).result?.delete(); }; }; t.oncomplete = () => ok(); t.onerror = () => no(t.error); }); } finally { d.close(); } };
const spot = (p: LngLat) => p.map(v => v.toFixed(5)).join();
export const signature = (by: Transport, pts: LngLat[]) => `${MODE[by] ?? by}|${serverUrl() && PROFILE[by] ? serverUrl() : 'r1'}|${pts.map(spot).join(';')}`;
export const asked = { count: 0 };   // how many routes were worked out, for tests: playing and exporting must never raise it

/** Finds the line through all the points. Pieces that are already known come from this browser's memory. */
export async function findRoute(q: RouteRequest, signal: AbortSignal, on?: (stage: string, f: number) => void): Promise<RouteAnswer> {
  const p = server.can(q.by) ? server : roads; if (!p.can(q.by)) throw new Unroutable('none', 'There is no road network for this kind of travel.'); const out: RouteAnswer = { path: [], meters: 0, seconds: 0, ferry: false, provider: p.id, cached: true };
  for (let i = 1; i < q.points.length; i++) {
    const a = q.points[i - 1], b = q.points[i], k = signature(q.by, [a, b]); let r = await read(k).catch(() => undefined);
    if (!r) { asked.count++; r = await p.between(q.by, a, b, signal, on); out.cached = false; await write(k, r).catch(() => {}); }
    signal.throwIfAborted(); out.path.push(...(out.path.length ? r.path.slice(1) : r.path)); out.meters += r.meters; out.seconds += r.seconds; out.ferry ||= r.ferry; out.stats = r.stats;
  }
  return out;
}

/** Reads the line out of a GPX, KML or GeoJSON file. */
export function readTrack(name: string, raw: string): LngLat[] {
  let path: LngLat[] = [];
  if (/\.(geo)?json$/i.test(name)) { const two = (c: any) => [+c[0], +c[1]] as LngLat, walk = (g: any): void => { if (!g) return; if (g.type === 'FeatureCollection') g.features.forEach((x: any) => walk(x.geometry)); else if (g.type === 'GeometryCollection') g.geometries.forEach(walk); else if (g.type === 'Feature') walk(g.geometry); else if (g.type === 'LineString') path.push(...g.coordinates.map(two)); else if (g.type === 'MultiLineString') g.coordinates.forEach((l: any) => path.push(...l.map(two))); }; walk(JSON.parse(raw)); }
  else { const x = new DOMParser().parseFromString(raw, 'text/xml'), t = [...x.getElementsByTagName('trkpt')], g = t.length ? t : [...x.getElementsByTagName('rtept')]; path = g.length ? g.map(p => [+p.getAttribute('lon')!, +p.getAttribute('lat')!]) : [...x.getElementsByTagName('LineString')].flatMap(l => (l.getElementsByTagName('coordinates')[0]?.textContent ?? '').trim().split(/\s+/).map(q => q.split(',').map(Number).slice(0, 2) as LngLat)); }
  path = path.filter(p => isFinite(p[0]) && isFinite(p[1]) && Math.abs(p[1]) < 90); if (path.length < 2) throw new Error('That file has no route in it. Use GPX, KML or GeoJSON.'); return path;
}
