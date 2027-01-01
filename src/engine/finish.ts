/* The last touch every ready-made scene gets: what was drawn stays, and the camera comes to rest before the scene is over. */
import { sampleScene } from './camera';
import { span } from './event';
import { channels, type Cam, type Layer, type Scene } from './types';

const gap = (a: Cam, b: Cam) => Math.max(Math.abs(a.zoom - b.zoom), Math.hypot(a.lng - b.lng, a.lat - b.lat) * 2 ** b.zoom / 90, Math.abs(((a.bearing - b.bearing) % 360 + 540) % 360 - 180) / 25, Math.abs(a.pitch - b.pitch) / 25);
/** The moment from which the camera stands still. */
export function restsAt(s: Scene): number { const end = sampleScene(s, s.dur); let t = s.dur; while (t > 0 && gap(sampleScene(s, t), end) < .008) t -= 1 / 15; return Math.max(0, t); }
/** The moment from which every element has arrived. */
export const arrivedAt = (s: Scene) => Math.max(0, ...s.layers.map(l => l.type === 'route' && l.legs ? 0 : l.type === 'event' && l.steps.length > 1 ? span(l, l.steps.length - 1, s.eras)[1] + .6 : l.start + Math.max(l.inAnim === 'none' ? 0 : l.inDur, ...(l.fx ?? []).filter(f => f.side === 'in').map(f => f.at + f.dur), 0)));
/** Some shots flew off in their last second to make way for the next scene. The camera stays where it had arrived instead. */
export function stayThere(s: Scene): boolean {
  const ts = [...new Set(channels(s.cam).flatMap(c => s.cam[c]!.keys.map(k => Math.round(k.t * 1000) / 1000)))].sort((a, b) => a - b), last = ts.at(-1), was = ts.at(-2); if (s.moves?.length || last === undefined || was === undefined || ts.length < 3 || last < s.dur - .05 || last - was > 1.05 || gap(sampleScene(s, was), sampleScene(s, last)) < .25) return false;
  for (const c of channels(s.cam)) { const tr = s.cam[c]!; if (tr.keys.length > 1) (tr as any).keys = tr.keys.filter((k: any) => k.t < last - .01); } return true;
}
/** Names and ways that used to go when the next one came, although they still belong in the picture. */
const STAY: Record<string, (l: Layer) => boolean> = { 'h-people': l => l.type === 'label', 'e-coast': l => l.type === 'label', terrain: l => l.type === 'label', 'h-parting': l => l.type === 'route' };
/** Seconds of stillness a scene ends with. */
export const REST = 1.2;
export function finish(id: string, s: Scene): Scene {
  stayThere(s); const end = s.dur, old = s.layers.filter(l => STAY[id]?.(l) && l.start + l.dur < end - .05); for (const l of old) { l.dur = end - l.start; if (l.type === 'route' && l.head !== 'none') { const z = l.start + l.inDur; l.anim = { ...l.anim, headFade: { base: 1, keys: [{ id: l.id + 'h', t: z, v: 1, e: { k: 'bezier', p: [.4, 0, .6, 1] } }, { id: l.id + 'i', t: z + .5, v: 0, e: { k: 'bezier', p: [.4, 0, .6, 1] } }] } }; } }
  const still = Math.max(restsAt(s), arrivedAt(s)), dur = Math.round(Math.max(s.dur, still + REST) * 10) / 10;
  for (const l of s.layers) {
    if (l.start + l.dur > end - .65 && !l.cutOut) { l.dur = dur - l.start; l.outAnim = 'none'; if (l.fx) l.fx = l.fx.filter(f => f.side !== 'out'); }
    else if (l.outAnim === 'none' && !l.cutOut && !l.when && !l.fx?.some(f => f.side === 'out')) { l.outAnim = 'fade'; l.outDur = Math.min(.6, l.dur / 3); }   // a passing card or name goes softly
  }
  s.dur = dur; return s;
}
