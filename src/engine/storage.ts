/* Projects are kept in this browser (IndexedDB) and can be saved to a file at any time. */
import type { Project } from './types';
import { upgrade } from './migrate';
const open = () => new Promise<IDBDatabase>((ok, no) => { const r = indexedDB.open('amadal', 1); r.onupgradeneeded = () => { r.result.createObjectStore('projects', { keyPath: 'id' }); r.result.createObjectStore('presets', { keyPath: 'id' }); }; r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
/** One lasting connection, so the last save can still go out while the page is closing. */
let db: IDBDatabase | null = null;
function run<T>(d: IDBDatabase, store: string, mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> { return new Promise((ok, no) => { const t = d.transaction(store, mode), r = f(t.objectStore(store)); t.oncomplete = () => ok(r.result); t.onabort = t.onerror = () => no(t.error ?? r.error); t.commit?.(); }); }
async function tx<T>(store: string, mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  if (db) try { return await run(db, store, mode, f); } catch (e) { if ((e as DOMException)?.name !== 'InvalidStateError') throw e; db = null; }
  const d = await open(); d.onversionchange = () => { d.close(); if (db === d) db = null; }; d.onclose = () => { if (db === d) db = null; }; db = d; return run(d, store, mode, f);
}
export const saveProject = (p: Project) => tx('projects', 'readwrite', s => s.put(JSON.parse(JSON.stringify({ ...p, updated: Date.now() })))).then(() => true, () => false);
export const listProjects = (): Promise<Project[]> => tx<Project[]>('projects', 'readonly', s => s.getAll()).then(l => l.map(upgrade).sort((a, b) => b.updated - a.updated), () => []);
export const deleteProject = (id: string) => tx('projects', 'readwrite', s => s.delete(id)).catch(() => {});
export interface Preset { id: string; name: string; kind: 'camera' | 'element' | 'style' | 'motion'; data: any }
export const savePreset = (p: Preset) => tx('presets', 'readwrite', s => s.put(p)).catch(() => {});
export const listPresets = (): Promise<Preset[]> => tx<Preset[]>('presets', 'readonly', s => s.getAll()).catch(() => []);
export const deletePreset = (id: string) => tx('presets', 'readwrite', s => s.delete(id)).catch(() => {});
/** Checks a file before it is trusted as a project. */
export function parseProject(text: string): Project {
  const p = JSON.parse(text); if (![1, 2, 3].includes(p?.v) || !Array.isArray(p.scenes) || !p.scenes.length || !p.scenes.every((s: any) => s?.cam?.pos && s.look && Array.isArray(s.layers) && s.dur > 0)) throw new Error('This file is not an Amadal project.');
  return upgrade(p);
}

type Saver = { save(x: { filename: string; data: Blob }): Promise<unknown> };
let saver: Promise<Saver | null> | null = null;
const hosted = () => (window as any).claude?.use as ((n: string) => Promise<any>) | undefined;
export async function download(name: string, data: Blob) {
  const use = hosted();
  if (use) { const s = await (saver ??= use('downloads').catch(() => null)); if (!s) throw new Error('Saving files is not available in this preview.'); await s.save({ filename: name, data }); return; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(data); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
export const isHosted = () => !!hosted();
export const slug = (s: string) => s.trim().replace(/[\\/:*?"<>|]+/g, '').replace(/\s+/g, '-') || 'amadal';
