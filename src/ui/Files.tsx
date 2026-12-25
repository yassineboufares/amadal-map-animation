/* Opening, saving under another name, backup files, and what to do when two windows change one project. */
import { useEffect, useRef, useState } from 'react';
import { FolderOpen, HardDriveDownload, X } from 'lucide-react';
import { download, listProjects, room, slug } from '../engine/storage';
import { fromFile, toFile } from '../engine/sound';
import type { Project } from '../engine/types';
import { Copies, Del } from './Start';
import { get, openFile, openProject, saveAs, set, settleConflict, toast, useStore } from './store';

/** Writes everything the project needs, sounds included, into one file on the computer. */
export async function backup() { const p = get().project; try { await download(`${slug(p.name)}.amadal`, new Blob([await toFile(p)], { type: 'application/json' })); toast('Backup file made. It opens in Amadal on any computer.'); } catch (e: any) { toast(e?.message || 'The backup file was not made.'); } }
function useModal() { const r = useRef<HTMLDialogElement>(null); useEffect(() => { r.current!.showModal(); }, []); return r; }
const close = () => set({ dialog: null }), mb = (n: number) => n > 1e9 ? (n / 1e9).toFixed(1) + ' GB' : Math.max(.1, n / 1e6).toFixed(1) + ' MB';

export function Open() {
  const r = useModal(), [l, setL] = useState<Project[] | null>(null), [q, setQ] = useState(''), [use, setUse] = useState<Awaited<ReturnType<typeof room>>>(null), file = useRef<HTMLInputElement>(null), now = useStore(s => s.project.id), load = () => listProjects().then(setL); useEffect(() => { void load(); void room().then(setUse); }, []);
  const take = async (f?: File) => { if (!f) return; try { await openFile(await fromFile(await f.text())); } catch { toast('That file is not an Amadal project.'); } }, some = l?.filter(p => p.name.toLowerCase().includes(q.toLowerCase()));
  return <dialog ref={r} className="dlg open" onClose={close} onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); void take(e.dataTransfer.files[0]); }}><header><h2>Open a project</h2><button className="ico" aria-label="Close" onClick={() => r.current!.close()}><X size={16} /></button></header>
    {(l?.length ?? 0) > 6 && <input className="find" type="search" placeholder="Find by name" aria-label="Find by name" value={q} onChange={e => setQ(e.target.value)} />}
    <div className="recent list">{l && !l.length && <p className="note">No project in this browser yet.</p>}{some?.map(p => <span key={p.id} className="rp"><button autoFocus={p === some[0]} onClick={() => p.id === now && get().screen === 'studio' ? close() : openProject(p)}>{p.scenes[0].thumb ? <img src={p.scenes[0].thumb} alt="" /> : <i />}<span><b>{p.name}</b><small>{p.id === now ? 'Open now' : new Date(p.updated).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</small></span></button><Copies p={p} />{p.id !== now && <Del p={p} done={load} />}</span>)}</div>
    <p className="note">Projects stay in this browser, on this computer{use ? `, and use ${mb(use.used)} of the ${mb(use.most)} it allows` : ''}. Clearing the site's data in the browser removes them{use && !use.kept ? ', and a browser that runs out of disk space may do so too' : ''}. A backup file is safe from both.</p>
    <footer><button className="quiet" onClick={() => void backup()}><HardDriveDownload size={15} /> Back up this project</button><button className="gold" onClick={() => file.current!.click()}><FolderOpen size={15} /> Open a backup file</button><input ref={file} type="file" accept=".amadal,.json" hidden onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; void take(f); }} /></footer></dialog>;
}
export function SaveAs() {
  const r = useModal(), [n, setN] = useState(get().project.name + ' 2'), [busy, setBusy] = useState(false);
  return <dialog ref={r} className="dlg small" onClose={close}><header><h2>Save as a new project</h2></header><form onSubmit={async e => { e.preventDefault(); if (!n.trim() || busy) return; setBusy(true); await saveAs(n.trim()); setBusy(false); }}><label className="row text"><span>Name</span><input autoFocus dir="auto" value={n} onFocus={e => e.target.select()} onChange={e => setN(e.target.value)} /></label><p className="note">You go on working in the new one. The project you have open now stays as it is.</p><footer><button type="button" className="quiet" onClick={() => r.current!.close()}>Cancel</button><button className="gold" disabled={!n.trim() || busy}>Save</button></footer></form></dialog>;
}
export function Conflict() {
  const r = useModal(), n = useStore(s => s.project.name);
  return <dialog ref={r} className="dlg small" onClose={() => { if (get().dialog === 'conflict') close(); }}><header><h2>Changed in another window</h2></header><p className="note">{n} was saved in another window after you opened it here. Nothing has been written over. Which one do you want to go on with?</p><footer className="stack"><button className="gold" onClick={() => void settleConflict('copy')}>Keep both: save mine as a new project</button><button className="quiet" onClick={() => void settleConflict('mine')}>Use mine. The other one moves to Earlier versions</button><button className="quiet" onClick={() => void settleConflict('theirs')}>Use the other one and drop my changes here</button></footer></dialog>;
}
