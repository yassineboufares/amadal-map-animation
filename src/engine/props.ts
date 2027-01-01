/* Every element property that can carry keyframes, with its range and how the number reads. */
import { hexNum, numHex, sampleColor, sampleNum } from './anim';
import { progressAt } from './routes';
import type { Fx, Layer, Track } from './types';
import { clamp } from './types';

export interface Prop { id: string; name: string; min: number; max: number; step: number; unit?: string; def: number; color?: boolean; pct?: boolean; hard?: boolean; group: 'Position' | 'Look' | 'Shape' }
const P = (id: string, name: string, min: number, max: number, step: number, def: number, group: Prop['group'], x: Partial<Prop> = {}): Prop => ({ id, name, min, max, step, def, group, ...x });
const color = P('color', 'Colour', 0, 0xffffff, 1, 0xffffff, 'Look', { color: true }), opacity = P('opacity', 'Opacity', 0, 1, .01, 1, 'Look', { pct: true, hard: true });
const place = [P('lng', 'Longitude', -180, 180, .001, 0, 'Position', { unit: '°' }), P('lat', 'Latitude', -85, 85, .001, 0, 'Position', { unit: '°', hard: true }), P('dx', 'Move X', -1500, 1500, 1, 0, 'Position', { unit: 'px' }), P('dy', 'Move Y', -1500, 1500, 1, 0, 'Position', { unit: 'px' }), P('scale', 'Scale', 0, 4, .01, 1, 'Position', { pct: true }), P('rot', 'Turn', -180, 180, .5, 0, 'Position', { unit: '°' }), P('ax', 'Anchor X', -1, 1, .01, 0, 'Position'), P('ay', 'Anchor Y', -1, 1, .01, 0, 'Position')];
export const PROPS: Record<Layer['type'], Prop[]> = {
  highlight: [P('progress', 'Border drawn', 0, 1, .01, 1, 'Shape', { pct: true, hard: true }), opacity, P('fill', 'Fill', 0, 1, .01, .3, 'Look', { pct: true, hard: true }), P('line', 'Border width', 0, 20, .5, 3, 'Look', { unit: 'px' }), P('glow', 'Glow', 0, 1, .01, .6, 'Look', { pct: true }), P('dim', 'Dim the rest', 0, .95, .01, .3, 'Look', { pct: true, hard: true }), P('shadow', 'Shadow', 0, 1, .01, 0, 'Look', { pct: true }), P('extrude', 'Raise', 0, 400, 1, 0, 'Shape', { unit: 'km' }), color, P('lineColor', 'Border colour', 0, 0xffffff, 1, 0xffffff, 'Look', { color: true })],
  route: [P('progress', 'Progress', 0, 1, .001, 1, 'Shape', { pct: true, hard: true }), opacity, P('width', 'Width', 0, 30, .5, 6, 'Look', { unit: 'px' }), P('glow', 'Glow', 0, 3, .05, 1, 'Look', { pct: true }), P('trail', 'Trail length', 0, 1, .01, 0, 'Shape', { pct: true, hard: true }), P('height', 'Arc height', 0, 1.5, .01, .45, 'Shape', { pct: true }), P('dashShift', 'Dash shift', -500, 500, 1, 0, 'Shape', { unit: 'px' }), P('headScale', 'Traveller size', 0, 5, .05, 1, 'Position', { pct: true }), P('headRot', 'Traveller turn', -180, 180, 1, 0, 'Position', { unit: '°' }), P('headFade', 'Traveller opacity', 0, 1, .01, 1, 'Look', { pct: true, hard: true }), color],
  marker: [opacity, P('size', 'Size', 10, 300, 1, 60, 'Look', { unit: 'px' }), ...place, P('text.size', 'Text size', 8, 220, 1, 32, 'Look', { unit: 'px' }), P('text.tracking', 'Letter spacing', -.05, .8, .01, 0, 'Look'), color],
  label: [opacity, ...place, P('text.size', 'Text size', 8, 300, 1, 64, 'Look', { unit: 'px' }), P('text.tracking', 'Letter spacing', -.05, .8, .01, 0, 'Look'), color],
  shape: [opacity, P('km', 'Radius', 1, 3000, 1, 200, 'Shape', { unit: 'km' }), P('w', 'Width', 0, 1900, 1, 300, 'Shape', { unit: 'px' }), P('h', 'Height', 0, 1900, 1, 160, 'Shape', { unit: 'px' }), P('stroke', 'Outline', 0, 30, .5, 4, 'Look', { unit: 'px' }), P('fill', 'Fill', 0, 1, .01, .2, 'Look', { pct: true, hard: true }), ...place, color],
  look: [opacity, P('relief', 'Relief', 0, 4, .1, 1.4, 'Look', { unit: '×' }), P('borders', 'Borders', 0, 1, .01, .2, 'Look', { pct: true, hard: true }), P('clouds', 'Clouds', 0, 1, .01, .5, 'Look', { pct: true, hard: true }), P('atmosphere', 'Air glow', 0, 1.5, .01, 1, 'Look', { pct: true }), P('vignette', 'Vignette', 0, 1, .01, .25, 'Look', { pct: true, hard: true }), P('brightness', 'Brightness', .2, 2, .01, 1, 'Look', { pct: true }), P('contrast', 'Contrast', .2, 2, .01, 1, 'Look', { pct: true }), P('saturation', 'Saturation', 0, 2, .01, 1, 'Look', { pct: true }), P('sepia', 'Warm old film', 0, 1, .01, 0, 'Look', { pct: true, hard: true })],
  effect: [opacity, P('amount', 'Amount', 0, 1, .01, .5, 'Look', { pct: true, hard: true }), color],
  panel: [opacity, P('x', 'Across', -1, 1, .005, 0, 'Position'), P('y', 'Down', -1, 1, .005, 0, 'Position'), P('w', 'Width', 120, 1800, 5, 460, 'Shape', { unit: 'px' }), P('size', 'Text size', 12, 160, 1, 34, 'Look', { unit: 'px' }), color],
  links: [opacity, P('width', 'Width', 1, 60, .5, 11, 'Look', { unit: 'px' }), P('bend', 'Bend', -1, 1, .01, .16, 'Shape', { pct: true }), P('flow', 'Flow', 0, 4, .05, 0, 'Look', { pct: true }), color],
  event: [opacity, P('width', 'Width', 1, 60, .5, 4, 'Look', { unit: 'px' }), P('fill', 'Fill', 0, 1, .01, .5, 'Look', { pct: true, hard: true }), P('trail', 'State before', 0, 1, .01, .5, 'Look', { pct: true, hard: true }), P('km', 'Size', .2, 2000, .1, 20, 'Shape', { unit: 'km' }), color],
  data: [opacity, P('moment', 'Moment in the data', 0, 1, .001, 1, 'Shape', { pct: true, hard: true }), P('radius', 'Size', 5, 2000, 5, 90, 'Shape'), color],
  image: [P('full', 'Fill the frame', 0, 1, .01, 0, 'Shape', { pct: true, hard: true }), opacity, P('size', 'Width', 40, 1600, 5, 320, 'Look', { unit: 'px' }), ...place, color],
};
const STRENGTH = P('', 'Strength', 0, 2, .01, 1, 'Look', { pct: true });
/** A property by its name. `fx:<id>:power` is the strength of one animation on the element. */
export const prop = (type: Layer['type'], id: string): Prop | undefined => id.startsWith('fx:') ? { ...STRENGTH, id } : PROPS[type].find(p => p.id === id);
const fxOf = (l: any, id: string): Fx | undefined => l.fx?.find((f: Fx) => f.id === id.split(':')[1]);
const put = (l: any, id: string, v: any) => { if (id.startsWith('fx:')) l.fx = l.fx?.map((f: Fx) => f.id === id.split(':')[1] ? { ...f, power: v } : f); else if (id.startsWith('text.')) l.style = { ...l.style, [id.slice(5)]: v }; else l[id] = v; };
/** The plain value, ignoring keyframes. */
export function plain(l: Layer, p: Prop): number { const v = p.id.startsWith('fx:') ? fxOf(l, p.id)?.power : p.id === 'lineColor' ? (l as any).lineColor ?? l.color : p.id.startsWith('text.') ? (l as any).style[p.id.slice(5)] : (l as any)[p.id]; return p.color ? hexNum(v ?? '#ffffff') : v ?? p.def; }
/** Value at scene time t. */
export function valueAt(l: Layer, p: Prop, t: number): number { const tr = l.anim?.[p.id]; if (tr) return p.color ? hexNum(sampleColor(tr, t)) : bound(p, sampleNum(tr, t)); if (p.id === 'progress' && l.type === 'route') return progressAt(l, t); return plain(l, p); }
const bound = (p: Prop, v: number) => p.hard ? clamp(v, p.min, p.max) : p.min === 0 ? Math.max(0, v) : v;
export function setPlain(l: Layer, p: Prop, v: number) { put(l, p.id, p.color ? numHex(v) : v); }
/** The element as it is at scene time t: a copy with every keyframed property filled in. */
export function resolve<T extends Layer>(l: T, t: number): T {
  if (!l.anim) return l; const o: any = { ...l }; for (const [id, tr] of Object.entries(l.anim)) { const p = prop(l.type, id); if (p && (tr.keys.length || tr.base !== undefined)) put(o, id, p.color ? sampleColor(tr, t) : bound(p, sampleNum(tr, t))); } return o;
}
export const show = (p: Prop, v: number) => p.color ? numHex(v) : p.pct ? Math.round(v * 1000) / 10 + '%' : (p.step < .01 ? v.toFixed(3) : p.step < 1 ? v.toFixed(2) : Math.round(v).toString()) + (p.unit ?? '');
export type Tracks = Record<string, Track>;
