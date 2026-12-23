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
/** Earlier states of a project live in a database of their own, so nothing here can touch the projects themselves. */
export interface Copy { key: string; id: string; name: string; v: number; at: number; why: 'version' | 'auto'; data: any }
let vault: Promise<IDBDatabase> | null = null;
const openVault = () => vault ??= new Promise<IDBDatabase>((ok, no) => { const r = indexedDB.open('amadal-backup', 1); r.onupgradeneeded = () => { r.result.createObjectStore('copies', { keyPath: 'key' }).createIndex('id', 'id'); }; r.onsuccess = () => { const d = r.result; d.onclose = () => { vault = null; }; d.onversionchange = () => { d.close(); vault = null; }; ok(d); }; r.onerror = () => { vault = null; no(r.error); }; });
export const listCopies = (id: string): Promise<Copy[]> => openVault().then(d => new Promise<Copy[]>((ok, no) => { const r = d.transaction('copies').objectStore('copies').index('id').getAll(id); r.onsuccess = () => ok((r.result as Copy[]).sort((a, b) => b.at - a.at)); r.onerror = () => no(r.error); })).catch(() => []);
/** When each project was last copied in this sitting. A project is never written over before its earlier version has a copy. */
const copied = new Map<string, number>(), EVERY = 10 * 60e3, KEEP = 6;
/** Projects known to be stored in the present version already. */
const current = new Set<string>();
const waiting = new Map<string, Promise<void>>();
async function secure(id: string) {
  const old: any = await tx('projects', 'readonly', s => s.get(id)); if (!old) { copied.set(id, Date.now()); return; }
  const d = await openVault(), was = await listCopies(id), older = old.v < 3, key = older ? `${id}:v${old.v}` : `${id}:${old.updated}`;
  if (!was.some(c => c.key === key)) await run(d, 'copies', 'readwrite', s => { for (const c of was.filter(c => c.why === 'auto').slice(KEEP - 1)) s.delete(c.key); return s.put({ key, id, name: old.name, v: old.v, at: old.updated ?? Date.now(), why: older ? 'version' : 'auto', data: old } satisfies Copy); });
  copied.set(id, Date.now());
}
/** Called when a project is opened: copies what is stored before anything can write over it. */
export function guard(id: string) { const w = secure(id); waiting.set(id, w); w.then(() => { if (waiting.get(id) === w) waiting.delete(id); }, () => {}); }
/** Saves the project. If the copy of an older version could not be made, nothing is written. `closing` skips the regular copy, for there is no time for it. */
export async function saveProject(p: Project, closing = false) {
  try {
    const w = waiting.get(p.id); if (w && !(closing && current.has(p.id))) await w.catch(() => secure(p.id)).then(() => { waiting.delete(p.id); }); else if (!closing && Date.now() - (copied.get(p.id) ?? Date.now()) > EVERY) await secure(p.id).catch(() => {});
    if (!copied.has(p.id)) copied.set(p.id, Date.now()); await tx('projects', 'readwrite', s => s.put(JSON.parse(JSON.stringify({ ...p, updated: Date.now() })))); return true;
  } catch { return false; }
}
export const listProjects = (): Promise<Project[]> => tx<Project[]>('projects', 'readonly', s => s.getAll()).then(l => l.map(p => { if (p.v === 3) current.add(p.id); return upgrade(p); }).sort((a, b) => b.updated - a.updated), () => []);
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
