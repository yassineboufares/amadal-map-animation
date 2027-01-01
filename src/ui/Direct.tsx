/* Directing styles as cards: one choice for the whole film, or for one scene of it. */
import { useState } from 'react';
import { Check, Clapperboard } from 'lucide-react';
import { DIRECTIONS, directFilm, directionOf } from '../engine/direct';
import { Pic } from './bits';
import { aspect, curScene, edit, get, set, toast, useStore } from './store';

/** Puts a style on the film or on one scene. One step back undoes it. */
export function direct(id: string | null, only?: string) {
  edit(p => { directFilm(p, id, aspect(), only); }); set({ t: 0, playing: true, playFilm: !only && get().project.scenes.length > 1, view: null, keys: [], ...(only || get().project.scenes.length < 2 ? {} : { sceneId: get().project.scenes[0].id }), sel: { kind: 'camera' } });
  const d = directionOf(id ?? ''); toast(d ? `${d.name}. Undo with Ctrl Z, or choose "As made" to go back.` : 'Back to how it was made.');
}
/** The cards themselves. The same story stands on every one, so that they can be compared. */
export function Directions({ value, pick, row = false }: { value?: string; pick: (id: string | null) => void; row?: boolean }) {
  return <div className={'dirs' + (row ? ' row' : '')} role="group" aria-label="Directing style">{[null, ...DIRECTIONS].map(d => { const on = (value ?? '') === (d?.id ?? ''); return <button key={d?.id ?? 'none'} type="button" aria-pressed={on} className={on ? 'on' : ''} title={d ? `${d.note}. ${d.course}.` : 'Every scene as its template made it'} onClick={() => pick(d?.id ?? null)}><Pic path={`directions/${d?.id ?? 'none'}.webp`} width={320} height={180} /><b>{on && <Check size={12} />}{d?.name ?? 'As made'}</b>{!row && <small>{d?.note ?? 'Every scene as its template made it'}</small>}</button>; })}</div>;
}
export function DirectPanel() {
  const film = useStore(s => s.project.direction), sc = useStore(s => curScene(s)), n = useStore(s => s.project.scenes.length), [one, setOne] = useState(false), whole = !one || n < 2, value = whole ? film ?? (n < 2 ? sc.directed?.id : undefined) : sc.directed?.id, d = directionOf(value);
  return <div className="direct"><div className="dhead"><b><Clapperboard size={14} /> Directing style</b>{n > 1 && <span className="seg" role="group" aria-label="Where to use it"><button aria-pressed={whole} className={whole ? 'on' : ''} onClick={() => setOne(false)}>Whole film</button><button aria-pressed={!whole} className={whole ? '' : 'on'} onClick={() => setOne(true)}>This scene</button></span>}</div>
    <p className="note">{d ? `${d.course}.` : 'One choice changes the map, the lettering, the camera, the rhythm and the transitions together. Your words, places and dates stay.'}</p>
    <Directions value={value} pick={id => direct(id, whole ? undefined : sc.id)} /></div>;
}
