/* Road finding runs here, away from the page, so the studio stays smooth while it works. */
import { findRoad, RouteError, type RoadMode, type TileGetter } from './roads';
import type { LngLat } from '../types';
const HOST = 'https://tiles.openfreemap.org/planet';
let tpl: Promise<string> | null = null;
const template = () => tpl ??= fetch(HOST).then(r => { if (!r.ok) throw 0; return r.json(); }).then(j => j.tiles[0] as string).catch(() => { tpl = null; throw new RouteError('offline', 'The road data could not be reached. Check the connection and try again.'); });
/** Recently used tiles stay in memory, so moving one stop does not download its surroundings again. */
const kept = new Map<string, ArrayBuffer | null>(); let bytes = 0;
const get: TileGetter = async (z, x, y, signal) => {
  const k = `${z}/${x}/${y}`, have = kept.get(k); if (have !== undefined) { kept.delete(k); kept.set(k, have); return have && have.slice(0); }
  const u = (await template()).replace('{z}', '' + z).replace('{x}', '' + x).replace('{y}', '' + y);
  for (let i = 0; ; i++) try { const r = await fetch(u, { signal }); if (!r.ok && r.status !== 404) throw new Error('' + r.status); const b = r.status === 200 ? await r.arrayBuffer() : null; kept.set(k, b); bytes += b?.byteLength ?? 0; while (bytes > 48e6) { const [o, v] = kept.entries().next().value!; kept.delete(o); bytes -= v?.byteLength ?? 0; } return b && b.slice(0); } catch (e) { signal?.throwIfAborted(); if (i > 1) throw e; await new Promise(r => setTimeout(r, 400 * (i + 1))); }
};
const jobs = new Map<number, AbortController>();
onmessage = async (e: MessageEvent<{ id: number; stop?: boolean; a: LngLat; b: LngLat; mode: RoadMode }>) => {
  const { id, stop, a, b, mode } = e.data; if (stop) { jobs.get(id)?.abort(); return; } const ac = new AbortController(); jobs.set(id, ac); let last = 0;
  try { await template(); const r = await findRoad(a, b, mode, get, (stage, f) => { const n = performance.now(); if (n - last > 120) { last = n; postMessage({ id, stage, f }); } }, ac.signal); postMessage({ id, ok: r }); }
  catch (x: any) { postMessage({ id, fail: ac.signal.aborted ? 'stopped' : x?.code ?? 'none', msg: x instanceof RouteError ? x.message : 'The road could not be worked out: ' + (x?.message ?? 'unknown error') }); } jobs.delete(id);
};
