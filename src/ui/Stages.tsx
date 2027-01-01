/* The three stages of an element (how it comes, how long it stays, how it goes), how often an animation plays, and what a scene takes over from the one before. */
import { Link2, RotateCcw, Unlink } from 'lucide-react';
import { addFx, fxKind, makeFx, playable } from '../engine/fx';
import { CONTINUE, HOLDS, rootOf, stays } from '../engine/carry';
import type { AnimIn, Fx, Hold, Layer, Mode } from '../engine/types';
import { Group, Num, Pick, Slider, Toggle } from './bits';
import { curScene, editLayer, editScene, get, prevScene, set, setTrans, shiftLayer, toast, useStore } from './store';

const INS: Record<Layer['type'], [string, string][]> = { highlight: [['none', 'None'], ['fade', 'Fade in'], ['draw', 'Draw'], ['reveal', 'Reveal']], marker: [['none', 'None'], ['fade', 'Fade in'], ['scale', 'Scale'], ['reveal', 'Reveal']], label: [['none', 'None'], ['fade', 'Fade in'], ['rise', 'Rise'], ['scale', 'Scale'], ['draw', 'Draw'], ['reveal', 'Reveal']], route: [['none', 'None'], ['fade', 'Fade in'], ['draw', 'Draw']], image: [['none', 'None'], ['fade', 'Fade in'], ['rise', 'Rise'], ['scale', 'Scale'], ['reveal', 'Reveal']], shape: [['none', 'None'], ['fade', 'Fade in'], ['scale', 'Scale'], ['reveal', 'Reveal']], look: [['none', 'None'], ['fade', 'Fade in']], effect: [['none', 'None'], ['fade', 'Fade in']], panel: [['none', 'None'], ['fade', 'Fade in'], ['rise', 'Rise'], ['draw', 'Reveal']], links: [['none', 'None'], ['fade', 'Fade in'], ['draw', 'Draw']], event: [['none', 'None'], ['fade', 'Fade in'], ['draw', 'Draw']], data: [['none', 'None'], ['fade', 'Fade in'], ['draw', 'Draw']] };
const PLAIN = new Set(['look', 'effect', 'panel', 'links', 'data', 'event']), REVEAL = new Set(['mask', 'wipe']);
const coming = (l: Layer) => l.fx?.filter(f => f.side === 'in' && !f.off && !(l.type === 'route')) ?? [], going = (l: Layer) => l.fx?.filter(f => f.side === 'out' && !f.off) ?? [];
const library = () => { set({ tab: 'moves', panels: { ...get().panels, left: true }, drawer: innerWidth < 900 ? 'left' : null }); toast('Choose an animation on the left. It is put on this element.'); };
const without = (x: Layer, side: 'in' | 'out') => { for (const f of x.fx ?? []) if (f.side === side) delete x.anim?.[`fx:${f.id}:power`]; x.fx = x.fx?.filter(f => f.side !== side); };
export function Stages({ l, trip }: { l: Layer; trip: boolean }) {
  const e = (f: (x: any) => void, tag = '') => editLayer(l.id, f, tag), a = coming(l), b = going(l), now = a.length ? a.every(f => REVEAL.has(f.k)) ? 'reveal' : 'custom' : l.inAnim, out = b.length ? 'custom' : l.outAnim, own = !PLAIN.has(l.type);
  return <>
    <Group title="Entrance">
      {trip ? <p className="note">A journey draws itself along its way. Its timing is under Journey.</p> : <><Pick label="Comes in" v={now} opts={[...INS[l.type], ...(own && l.type !== 'route' ? [['custom', 'Custom'] as [string, string]] : [])]} on={v => { if (v === 'custom') { library(); return; } e(x => { without(x, 'in'); if (v === 'reveal') { addFx(x, [makeFx(x.type === 'highlight' ? 'wipe' : 'mask', { dir: /[\u0590-\u08ff]/.test(x.text ?? '') ? 180 : 0, dur: Math.max(.8, x.inDur) })]); /* the border is drawn while its land is uncovered */ x.inAnim = x.type === 'highlight' ? 'draw' : 'none'; } else { x.inAnim = v as AnimIn; if (x.inDur < .1) x.inDur = 1; } }); }} />
        {a.length ? <p className="note">{a.map(f => f.name).join(', ')}. Change it under Animations.</p> : l.inAnim !== 'none' && <Slider label="Over" v={l.inDur} min={.1} max={Math.max(.5, l.dur)} step={.1} unit="s" on={v => e(x => { x.inDur = v; }, 'id')} />}</>}
    </Group>
    <Group title="Hold">
      <Pick label="Then it stays" v={l.hold ?? ''} opts={HOLDS as [string, string][]} on={v => e(x => { x.hold = (v || undefined) as Hold | undefined; })} />
      <p className="note">{l.hold === 'scene' ? 'It lasts to the end of the scene, also when the scene gets longer.' : l.hold === 'next' ? 'It is finished and still there when the next scene begins.' : l.hold === 'always' ? 'It stays in every scene that follows, until you delete it in one of them.' : 'It stays as long as its bar on the timeline.'}{l.carried ? ' It comes from the scene before. When you change it here, it belongs to this scene.' : ''}</p>
      <div className="row two"><label>From<Num label="Start" v={l.start} step={.1} min={0} max={curScene().dur - .2} fmt={v => v.toFixed(2)} unit="s" on={v => e(x => shiftLayer(x, v), 'st')} /></label><label>For<Num label="Duration" v={l.dur} step={.1} min={.2} max={600} fmt={v => v.toFixed(2)} unit="s" on={v => e(x => { x.dur = v; }, 'du')} /></label></div>
    </Group>
    <Group title="Exit">
      <Pick label="Goes out" v={out} opts={[['none', 'None'], ['fade', 'Fade out'], ...(l.type === 'look' || l.type === 'effect' ? [] : [['erase', 'Erase'], ...(l.type === 'panel' || l.type === 'links' || l.type === 'data' || l.type === 'route' || l.type === 'highlight' ? [] : [['scale', 'Scale down']]), ...(own && l.type !== 'route' ? [['custom', 'Custom']] : [])] as [string, string][])]} on={v => { if (v === 'custom') { library(); toast('Choose an animation on the left, then set it to Going out under Animations.'); return; } e(x => { without(x, 'out'); x.outAnim = v; if (v !== 'none' && !(x.outDur >= .1)) x.outDur = .6; }); }} />
      {b.length ? <p className="note">{b.map(f => f.name).join(', ')}. Change it under Animations.</p> : l.outAnim !== 'none' ? <Slider label="Over" v={l.outDur} min={.1} max={Math.max(.5, l.dur / 2)} step={.1} unit="s" on={v => e(x => { x.outDur = v; }, 'od')} /> : <p className="note">It stays complete until its bar ends.</p>}
    </Group></>;
}
const MODES: [Mode, string, string][] = [['once', 'Play once', 'Plays one time and comes to rest.'], ['loop', 'Loop', 'Starts again after a short rest, without end.'], ['pingpong', 'Back and forth', 'Runs forwards, then backwards, without end.'], ['times', 'Repeat a number of times', 'Plays the rounds you choose and comes to rest.'], ['motion', 'Continuous motion', 'Never rests.'], ['hold', 'Hold the final state', 'Plays one time and stays on its last state.']];
/** How often an animation plays. */
export function Plays({ f, on }: { f: Fx; on: (g: (x: Fx) => void, tag?: string) => void }) {
  if (!playable(f)) return null; const k = fxKind(f.k), now: Mode = f.mode ?? (f.side === 'loop' && k.every || f.k === 'neon' ? 'motion' : 'once'), list = f.side === 'loop' && !k.every || f.side === 'in' && k.side === 'loop' ? MODES.filter(m => m[0] === 'once' || m[0] === 'motion') : f.side === 'in' ? MODES.filter(m => m[0] !== 'once' || now === 'once') : MODES;
  return <><Pick label="Plays" v={now} opts={list.map(m => [m[0], m[1]])} on={v => on(x => { x.mode = v as Mode; if (v === 'times') x.times ??= 2; })} />{now === 'times' && <Slider label="Times" v={f.times ?? 2} min={1} max={20} step={1} fmt={v => Math.round(v).toString()} on={v => on(x => { x.times = Math.round(v); }, 'tm')} />}<p className="note">{MODES.find(m => m[0] === now)![2]}</p></>;
}
/** The rings of a pulsing point. */
export function Beat({ l }: { l: Extract<Layer, { type: 'marker' }> }) {
  if (l.shape !== 'pulse' && l.shape !== 'target') return null; const now = l.beat ?? 'motion', e = (f: (x: any) => void, tag = '') => editLayer(l.id, f, tag);
  return <><Pick label="Pulses" v={now} opts={[['once', 'Once'], ['times', 'A number of times'], ['loop', 'Loop'], ['motion', 'Continuous motion'], ['hold', 'Not at all']]} on={v => e(x => { x.beat = v; if (v === 'times') x.beats ??= 2; })} />{now === 'times' && <Slider label="Times" v={l.beats ?? 2} min={1} max={20} step={1} fmt={v => Math.round(v).toString()} on={v => e(x => { x.beats = Math.round(v); }, 'bt')} />}</>;
}
const keepAll = () => editScene(s => { for (const l of s.layers) if (!l.locked && l.start + l.dur > s.dur - .05) { l.outAnim = 'none'; without(l, 'out'); } });
/** What a scene takes over, and its last picture. */
export function Continuity() {
  const s = useStore(x => curScene(x)), prev = useStore(x => prevScene(x)), k = s.link, e = (f: (x: NonNullable<typeof k>) => void) => editScene(x => { f(x.link ??= {}); }), all = prev?.layers.filter(l => stays(prev, l) && l.type !== 'look') ?? [], leave = s.layers.filter(l => l.start + l.dur > s.dur - .05 && (l.outAnim !== 'none' || l.fx?.some(f => f.side === 'out'))).length;
  const start = (on: boolean) => { editScene(x => { if (on) x.link = { ...CONTINUE }; else delete x.link; }); if (on) setTrans('cut'); }, now = k?.keep ?? '';
  return <><Group title="Goes on from the scene before" open={!!prev}>
    {!prev ? <p className="note">This is the first scene. The next ones can start where it stops.</p> : <>
      <Toggle label="Continue from the previous scene" note="Same camera, same map, and everything that was drawn stays" v={!!k && (!!k.cam || !!k.look || !!k.keep)} on={start} />
      {k && <><Toggle label="Inherit the final camera position" v={!!k.cam} on={v => e(x => { x.cam = v || undefined; })} /><Toggle label="Keep the map appearance" v={!!k.look} on={v => e(x => { x.look = v || undefined; })} />
        <Pick label="Elements" v={now} opts={[['all', 'Keep all of them'], ['drawn', 'Keep completed drawings'], ['some', 'Keep selected elements'], ['', 'Replace all of them']]} on={v => e(x => { x.keep = (v || undefined) as any; if (v === 'some') x.pick ??= all.map(l => rootOf(l.id)); })} />
        {now === 'some' && (all.length ? <><p className="note">Switch off what this scene replaces.</p>{all.map(l => { const r = rootOf(l.id); return <Toggle key={l.id} label={l.name} v={!!k.pick?.includes(r)} on={v => e(x => { x.pick = v ? [...(x.pick ?? []), r] : (x.pick ?? []).filter(i => i !== r); x.drop = x.drop?.filter(i => i !== r); })} />; })}</> : <p className="note">Nothing is left on the map at the end of the scene before.</p>)}
        {!!k.drop?.length && <button className="quiet" onClick={() => editScene(x => { const d = new Set(x.link!.drop); delete x.link!.drop; x.layers = x.layers.filter(l => !(l.id.startsWith(x.id + '~') && d.has(rootOf(l.id)))); })}><Link2 size={14} /> Take over again what was changed here</button>}
        <button className="quiet" onClick={() => start(false)}><Unlink size={14} /> Reset the scene</button></>}</>}
  </Group>
  <Group title="Last picture"><Slider label="Hold the final frame" v={s.freeze ?? 0} min={0} max={10} step={.1} unit="s" on={v => editScene(x => { const d = Math.round((v - (x.freeze ?? 0)) * 100) / 100; x.dur = Math.round((x.dur + d) * 100) / 100; x.freeze = v || undefined; }, 'fz')} /><p className="note">{s.freeze ? 'Nothing moves during this time. The scene is longer by as much.' : 'The scene always stops on its last picture. Here you can let it stand still for longer.'}</p>
    {leave > 0 && <button className="quiet" onClick={keepAll}><RotateCcw size={14} /> Keep everything to the end</button>}</Group></>;
}
