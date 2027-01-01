/* Continuity between scenes. A scene can begin where the one before it stopped: same camera, same map, and everything that had been drawn.
   What is taken over is written into the scene as ordinary elements, so seeking, undo, saving and export need to know nothing about it. It follows its source until it is changed here. */
import { current, isDraft, produce } from 'immer';
import { sampleScene, setKey, wrap, ease } from './camera';
import { moveLayerTo } from './edit';
import { stepAt } from './event';
import type { Cam, Hold, Layer, Project, Scene, SceneLink, Track } from './types';

/** The moment after which nothing in a scene moves any more. */
export const restOf = (s: Pick<Scene, 'dur' | 'freeze'>) => Math.max(0, s.dur - Math.max(0, s.freeze ?? 0));
/** The time at which the contents of a scene are read, given the time on its clock. */
export const contentTime = (s: Pick<Scene, 'dur' | 'freeze'>, t: number) => s.freeze ? Math.min(t, Math.max(0, restOf(s) - .001)) : t;
const DRAWN = new Set<Layer['type']>(['highlight', 'route', 'links', 'data', 'shape', 'event']);
/** The name an element keeps through all scenes. */
export const rootOf = (id: string) => id.slice(id.indexOf('~') + 1);
const idIn = (s: Scene, root: string) => `${s.id}~${root}`;
/** Whether an element is still there when its scene is over, and can go on after it. */
export function stays(s: Scene, l: Layer) {
  if (rootOf(l.id).startsWith('dir-')) return false; /* what a directing style lays over the picture belongs to one scene */ if (l.hidden || l.start + l.dur < restOf(s) - .03) return false; if (l.type === 'effect' && (l.kind === 'flash' || l.kind === 'blur')) return false; if (l.type === 'panel' && (l.kind === 'date' || l.kind === 'steps')) return false;
  if (l.when && s.eras?.length) { const now = s.eras.filter(e => e.at <= restOf(s)).at(-1); if (now && !l.when.includes(now.id)) return false; } if (l.era && s.year && (s.year.to < l.era[0] || s.year.to > l.era[1])) return false; return true;
}
function wanted(k: SceneLink | undefined, l: Layer, root: string) {
  if (k?.drop?.includes(root)) return false; if (l.hold === 'always' || l.hold === 'next') return true; if (!k) return false; if (l.type === 'look') return !!k.look;
  return k.keep === 'all' || k.keep === 'drawn' && DRAWN.has(l.type) || k.keep === 'some' && !!k.pick?.includes(root);
}
const made = new WeakMap<Layer, Map<string, Layer>>();
/** The same element as it goes on in the next scene: finished, without an end, in that scene's own time. */
function goesOn(l: Layer, from: Scene, to: Scene): Layer {
  const key = `${to.id}|${restOf(from)}|${to.dur}`, had = made.get(l)?.get(key); if (had) return had;
  const c = structuredClone(l) as Layer; c.id = idIn(to, rootOf(l.id)); c.carried = l.id; moveLayerTo(c, l.start - restOf(from)); if (c.start < 0) { c.cutIn = (c.cutIn ?? 0) - c.start; c.start = 0; } c.dur = to.dur - c.start; delete c.cutOut; c.outAnim = 'none'; if (c.fx) c.fx = c.fx.filter(f => f.side !== 'out');
  for (const k of ['row', 'group', 'solo', 'when', 'era'] as const) delete c[k]; if (c.type === 'links') for (const q of c.links) delete q.when; if (c.type === 'event' && l.type === 'event' && l.steps.length > 1) { const q = l.steps[stepAt(l, restOf(from), from.eras).i]; c.steps = [{ at: 0, len: 0, geo: structuredClone(q.geo) }]; } if (l.hold !== 'always') delete c.hold; if (c.type === 'panel' && c.data) c.data = idIn(to, rootOf(c.data)); if (c.anim) for (const t of Object.values(c.anim)) for (const k of t.keys) if (k.id.length < 20) k.id += '~';
  const m = made.get(l) ?? new Map<string, Layer>(); m.set(key, c); made.set(l, m); return c;
}
const plain = (l: Layer, s: Scene) => JSON.stringify(Math.abs(l.start + l.dur - s.dur) < .03 ? { ...l, dur: 0 } : l);
/** Changed by hand, and not only longer because its scene is. */
const touched = (a: Layer | undefined, b: Layer, sa: Scene, sb: Scene) => !!a && a !== b && plain(a, sa) !== plain(b, sb);
const put = (tr: Track<any> | undefined, v: any) => { if (!tr) return; const eq = (x: any) => Array.isArray(v) ? x[0] === v[0] && x[1] === v[1] : x === v; const k = tr.keys.find(k => k.t <= 1 / 125); if (k) { if (!eq(k.v)) k.v = v; } else if (tr.keys.length) setKey(tr, 0, v, ease('inout')); if (!eq(tr.base)) tr.base = v; };
const same = (a: Cam, b: Cam) => Math.abs(wrap(a.lng - b.lng)) < 1e-6 && Math.abs(a.lat - b.lat) < 1e-6 && (['zoom', 'pitch', 'roll', 'fov'] as const).every(c => Math.abs(a[c] - b[c]) < 1e-5) && Math.abs(wrap(a.bearing - b.bearing)) < 1e-4;
function startAt(s: Scene, c: Cam) {
  const k = s.cam, near = (v: number, tr?: Track) => { const n = tr?.keys.find(q => q.t > 1 / 125)?.v; return n === undefined ? v : v + 360 * Math.round((n - v) / 360); };
  if (k.lng && k.lat) { put(k.lng, near(c.lng, k.lng)); put(k.lat, c.lat); } else put(k.pos, [c.lng, c.lat]); put(k.zoom, c.zoom); put(k.bearing, near(c.bearing, k.bearing)); put(k.pitch, c.pitch); put(k.roll, c.roll); put(k.fov, c.fov);
}
const linked = (p: Project) => p.scenes.some(s => s.link || s.layers.some(l => l.hold || l.carried));
/** Brings everything that is taken over up to date. `old` is the film before the change that was just made: what was changed or deleted by hand in the scene that took it over belongs to that scene from then on. */
export function relink(p: Project, old?: Project): Project {
  if (!linked(p)) return p;
  return produce(p, d => {
    d.scenes.forEach((s0, i) => {
      const s = s0 as Scene, was = old?.scenes.find(x => x.id === s.id), here = p.scenes[i], link = () => s.link ??= {};
      // what was done by hand since the last time
      if (was) {
        for (const a of was.layers) if (a.carried && !here.layers.some(l => l.id === a.id)) (link().drop ??= []).push(rootOf(a.id));
        for (const l of here.layers) { const a = was.layers.find(x => x.id === l.id), w = s.layers.find(x => x.id === l.id)!; if (l.carried && touched(a, l, was, here)) { delete w.carried; (link().drop ??= []).push(rootOf(l.id)); } else if (l.hold && a?.hold === l.hold && a.start === l.start && a.dur !== l.dur && was.dur === here.dur && l.start + l.dur < here.dur - .03) delete w.hold; }
        if (here.link?.look && was.link?.look && was.look !== here.look) delete s.link!.look; if (here.link?.cam && was.link?.cam && was.cam !== here.cam && !same(sampleScene(was, 0), sampleScene(here, 0))) delete s.link!.cam;
      }
      for (const l of s.layers) if (l.hold && !l.carried && !l.locked && Math.abs(l.start + l.dur - s.dur) > 1e-4 && l.start < s.dur - .05) { l.dur = s.dur - l.start; delete l.cutOut; }
      const prev = i ? d.scenes[i - 1] as Scene : undefined, keep = new Map<string, Layer>(), plainPrev = prev && snap(prev);
      if (prev && plainPrev) {
        for (const l of plainPrev.layers) { const root = rootOf(l.id); if (stays(plainPrev, l) && wanted(s.link, l, root)) { const c = goesOn(l, plainPrev, s); keep.set(c.id, c); } }
        if (s.link?.look) s.look = plainPrev.look; if (s.link?.cam) startAt(s, sampleScene(plainPrev, restOf(plainPrev)));
      }
      for (let j = s.layers.length - 1; j >= 0; j--) { const l = s.layers[j]; if (!l.carried) { keep.delete(l.id); continue; } const c = keep.get(l.id); if (c) { if (here.layers.find(x => x.id === c.id) !== c) s.layers[j] = c; keep.delete(l.id); } else s.layers.splice(j, 1); }
      if (keep.size) s.layers.push(...keep.values());
    });
  });
}
const snap = (s: Scene): Scene => isDraft(s) ? current(s) : s;
/** A new scene that goes on from another one: the camera stands where it stopped and everything stays. */
export const CONTINUE: SceneLink = { cam: true, look: true, keep: 'all' };
export const HOLDS: [Hold | '', string][] = [['', 'Keep visible'], ['scene', 'Hold until the scene ends'], ['next', 'Continue into the next scene'], ['always', 'Hold until it is removed']];
