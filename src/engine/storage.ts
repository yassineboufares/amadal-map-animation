/* Projects are kept in this browser (IndexedDB) and can be saved to a file at any time. */
import type { Project } from './types';
import { upgrade } from './migrate';
const open = () => new Promise<IDBDatabase>((ok, no) => { const r = indexedDB.open('amadal', 1); r.onupgradeneeded = () => { r.result.createObjectStore('projects', { keyPath: 'id' }); r.result.createObjectStore('presets', { keyPath: 'id' }); }; r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
/** One lasting connection, so the last save can still go out while the page is closing. */
let db: IDBDatabase | null = null;
function run<T>(d: IDBDatabase, store: string, mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> { return new Promise((ok, no) => { const t = d.transaction(store, mode, { durability: mode === 'readwrite' ? 'strict' : 'default' }), r = f(t.objectStore(store)); t.oncomplete = () => ok(r.result); t.onabort = t.onerror = () => no(t.error ?? r.error); if (mode === 'readonly') t.commit?.(); }); }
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
/** The state of each project this window last read or wrote. When the stored one is another, a second window has saved in between. */
const seen = new Map<string, number>();
export type SaveError = 'conflict' | 'full' | 'blocked' | 'unknown';
export type SaveResult = { ok: true; at: number } | { ok: false; why: SaveError; text: string };
async function secure(id: string) {
  const old: any = await tx('projects', 'readonly', s => s.get(id)); if (!old) { copied.set(id, Date.now()); seen.delete(id); return; } if (!seen.has(id)) seen.set(id, old.updated);
  const d = await openVault(), was = await listCopies(id), older = old.v < 3, key = older ? `${id}:v${old.v}` : `${id}:${old.updated}`;
  if (!was.some(c => c.key === key)) await run(d, 'copies', 'readwrite', s => { for (const c of was.filter(c => c.why === 'auto').slice(KEEP - 1)) s.delete(c.key); return s.put({ key, id, name: old.name, v: old.v, at: old.updated ?? Date.now(), why: older ? 'version' : 'auto', data: old } satisfies Copy); });
  copied.set(id, Date.now());
}
/** Called when a project is opened: copies what is stored before anything can write over it. */
export function guard(id: string) { const w = secure(id); waiting.set(id, w); w.then(() => { if (waiting.get(id) === w) waiting.delete(id); }, () => {}); }
const WHY: Record<SaveError, string> = { conflict: 'This project was saved in another window after you opened it here.', full: 'This browser has no room left for the project. Delete old projects or free disk space, or keep a backup file now.', blocked: 'This browser does not let the site keep data, as private windows often do. Keep a backup file instead.', unknown: 'The browser could not write the project. Try again, or keep a backup file.' };
const whyOf = (e: any): SaveError => /Quota/i.test(e?.name ?? '') ? 'full' : /Security|InvalidState|NotAllowed/i.test(e?.name ?? '') ? 'blocked' : 'unknown';
/** Saves the project and answers only when the browser has it on disk. If the copy of an older version could not be made, nothing is written. `closing` skips the regular copy, for there is no time for it. `force` writes over a save from another window, which is kept as an earlier version. */
const LAST = 'amadal-last:', unlast = (id: string) => { try { localStorage.removeItem(LAST + id); } catch { /* nothing kept */ } };
/** Brings back what a window kept while it was closing. If the project was changed elsewhere since, it becomes a copy beside it. */
async function recover() {
  let ks: string[] = []; try { ks = Object.keys(localStorage).filter(k => k.startsWith(LAST)); } catch { return; }
  for (const k of ks) try { const { was, data } = JSON.parse(localStorage.getItem(k)!) as { was: number | null; data: Project }; await tx('projects', 'readwrite', s => { const r = s.get(data.id); r.onsuccess = () => { const now = r.result?.updated ?? null; if (now === data.updated || now !== null && now === was || now === null && was === null) s.put(data); else if (now !== null) s.put({ ...data, id: data.id + '-kept', name: data.name + ' (from the closed window)' }); }; return r; }); localStorage.removeItem(k); } catch { /* stays for the next start */ }
}
export async function saveProject(p: Project, closing = false, force = false): Promise<SaveResult> {
  try {
    const w = waiting.get(p.id); if (w && !(closing && current.has(p.id))) await w.catch(() => secure(p.id)).then(() => { waiting.delete(p.id); }); else if (!closing && Date.now() - (copied.get(p.id) ?? Date.now()) > EVERY) await secure(p.id).catch(() => {});
    if (!copied.has(p.id)) copied.set(p.id, Date.now()); if (force) { await secure(p.id); seen.delete(p.id); } const at = Math.max(Date.now(), (seen.get(p.id) ?? 0) + 1), data = JSON.parse(JSON.stringify({ ...p, updated: at })); let clash = false, broke: unknown = null;
    // a closing page may be gone before the database answers, so its last state is first put where it is kept at once
    if (closing) try { localStorage.setItem(LAST + p.id, JSON.stringify({ was: seen.get(p.id) ?? null, data })); } catch { /* too big for it: the database still gets its try */ }
    // reading and writing in one step, so two windows can never pass each other in between
    await tx('projects', 'readwrite', s => { const r = s.get(p.id); r.onsuccess = () => { const was = r.result?.updated, mine = seen.get(p.id); if (was !== undefined && mine !== undefined && was !== mine) clash = true; else try { s.put(data); } catch (e) { broke = e; } }; return r; }); if (broke) throw broke;
    if (clash) return { ok: false, why: 'conflict', text: WHY.conflict }; seen.set(p.id, at); if (closing) unlast(p.id); return { ok: true, at };
  } catch (e) { const why = whyOf(e); return { ok: false, why, text: WHY[why] }; }
}
/** The project as it is stored now, for when another window has changed it. */
export const readProject = async (id: string): Promise<Project | null> => { const p: any = await tx('projects', 'readonly', s => s.get(id)); return p ? upgrade(p) : null; };
export const isStored = (id: string) => tx('projects', 'readonly', s => s.count(id)).then(n => n > 0, () => false);
export const forget = (id: string) => { seen.delete(id); };
/** Room used and room left, and whether the browser has promised not to clean it up by itself. */
export async function room(): Promise<{ used: number; most: number; kept: boolean } | null> { try { const e = await navigator.storage.estimate(); return { used: e.usage ?? 0, most: e.quota ?? 0, kept: await navigator.storage.persisted() }; } catch { return null; } }
export const askToKeep = () => { void navigator.storage?.persisted?.().then(k => k || navigator.storage.persist()).catch(() => {}); };
export const listProjects = (): Promise<Project[]> => recover().then(() => tx<Project[]>('projects', 'readonly', s => s.getAll())).then(l => l.map(p => { if (p.v === 3) current.add(p.id); return upgrade(p); }).sort((a, b) => b.updated - a.updated), () => []);
export const deleteProject = (id: string) => { seen.delete(id); return tx('projects', 'readwrite', s => s.delete(id)).catch(() => {}); };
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
