import { fitZoom, DEFAULT_FOV, angle } from './camera';
import { highlight, label, look, marker, route, scene, EARTH } from './defaults';
import { applyMove, MOVES } from './moves';
import type { Place, PlaceType } from './places';
import type { Cam, Scene } from './types';

export interface Template { id: string; name: string; note: string; ask: { label: string; def: string; types?: PlaceType[] }[]; make: (p: Place[], aspect: number) => Scene }
const mv = (id: string) => MOVES.find(m => m.id === id)!;
const cam = (p: { lng: number; lat: number }, zoom: number, pitch = 0, bearing = 0): Cam => ({ lng: p.lng, lat: p.lat, zoom, pitch, bearing, roll: 0, fov: DEFAULT_FOV });
export const isArea = (p: Place) => !!p.bbox;
/** What a place becomes on the map: areas light up, points pulse. */
export function elementsFor(p: Place, start: number, dur: number) {
  if (p.type === 'city' || p.type === 'peak') return [marker(p.lng, p.lat, p.name, start, dur, p.type === 'peak' ? { shape: 'target', place: p.id } : { place: p.id })];
  if (p.type === 'sea') return [label(p.lng, p.lat, p.name, start, dur, { place: p.id, color: '#cfe4f2', style: { font: 'caslon', size: 52, weight: 400, tracking: .14, caps: false, look: 'plain' } })];
  if (p.type === 'river') return [highlight(p.id, p.name, start, dur, { color: '#58b7ea', line: 5, dim: .2 }), label(p.lng, p.lat, p.name, start + Math.min(1.2, dur * .2), Math.max(.5, dur - Math.min(1.2, dur * .2)), { name: `${p.name} label`, place: p.id, color: '#cfe4f2', style: { font: 'caslon', size: 48, weight: 400, tracking: .1, caps: false, look: 'plain' } })];
  const h = highlight(p.id, p.name, start, dur, ['country', 'region', 'province', 'continent'].includes(p.type) ? {} : { fill: .2, dim: .2 });
  return [h, label(p.lng, p.lat, p.name, start + Math.min(1.2, dur * .2), Math.max(.5, dur - Math.min(1.2, dur * .2)), { name: `${p.name} label`, place: p.id })];
}
export const TEMPLATES: Template[] = [
  { id: 'earth', name: 'Earth to location', note: 'Dive from space to any place', ask: [{ label: 'Where to?', def: 'Marrakech' }], make: ([p], a) => {
    const s = scene(`Earth to ${p.name}`, EARTH, 9); applyMove(s, mv('deep'), { from: EARTH, target: p, aspect: a, start: .4, dur: 6.6, power: 1, dir: 1 }); s.layers = elementsFor(p, 5.4, 3.6); return s; } },
  { id: 'country', name: 'Highlight a country', note: 'Draw its border and light it up', ask: [{ label: 'Which country?', def: 'Morocco', types: ['country', 'region', 'province', 'continent', 'land', 'range', 'river', 'lake'] }], make: ([p], a) => {
    const z = p.bbox ? fitZoom(p.bbox, a, .66) : 5, s = scene(p.name, cam(p, z), 8), c = p.bbox ? { lng: (p.bbox[0] + p.bbox[2]) / 2, lat: (p.bbox[1] + p.bbox[3]) / 2 } : p;
    s.look = look({ clouds: .3 }); applyMove(s, mv('push'), { from: cam(c, z - .45, 18, -6), target: p, aspect: a, start: 0, dur: 8, power: .6, dir: 1 }); s.layers = elementsFor(p, .8, 7.2); return s; } },
  { id: 'city', name: 'Explore a city', note: 'Arrive, then circle it', ask: [{ label: 'Which city?', def: 'Agadir', types: ['city'] }], make: ([p], a) => {
    const s = scene(p.name, cam(p, 8), 10); s.look = look({ clouds: 0, borders: .1 });
    applyMove(s, { ...mv('tilt'), keys: () => [{ t: 0, c: cam(p, 6.2, 0, -30), e: { k: 'bezier', p: [.4, 0, .1, 1] } }, { t: .5, c: cam(p, 9.6, 56, 10), e: { k: 'bezier', p: [.3, 0, .6, 1] } }, { t: 1, c: cam(p, 9.8, 60, 52) }] }, { from: cam(p, 8), target: p, aspect: a, start: 0, dur: 10, power: 1, dir: 1 }); s.layers = elementsFor(p, 2.6, 7.4); return s; } },
  { id: 'route', name: 'Travel route', note: 'A flight or a road between places', ask: [{ label: 'From', def: 'Casablanca', types: ['city', 'peak'] }, { label: 'To', def: 'Istanbul', types: ['city', 'peak'] }], make: ([p, q], a) => {
    const w = angle([p.lng, p.lat], [q.lng, q.lat]), z = Math.min(9, Math.log2(1.75 * Math.min(1, a) / Math.max(w, 1e-4)) + 2.05), r = route([p, q].map(x => ({ lng: x.lng, lat: x.lat, name: x.name })), .8, 8.2, { inDur: 5.2 });
    const s = scene(`${p.name} to ${q.name}`, cam(p, z), 9), at = (f: number) => { const g = (x: number, y: number) => x + (y - x) * f; return { lng: g(p.lng, q.lng), lat: g(p.lat, q.lat) }; };
    s.look = look({ clouds: .25 }); applyMove(s, { ...mv('push'), keys: () => [{ t: 0, c: cam(at(.3), z + .35, 38, -8), e: { k: 'smooth' } }, { t: .5, c: cam(at(.5), z, 42, 0), e: { k: 'smooth' } }, { t: 1, c: cam(at(.66), z + .2, 40, 8) }] }, { from: cam(p, z), target: p, aspect: a, start: 0, dur: 9, power: 1, dir: 1 }); s.layers = [r]; return s; } },
  { id: 'terrain', name: 'Terrain flyover', note: 'Glide low over mountains', ask: [{ label: 'Which landscape?', def: 'Toubkal', types: ['range', 'peak', 'land', 'region', 'city'] }], make: ([p], a) => {
    const s = scene(p.name, cam(p, 10.1, 69, 40), 10); s.look = look({ clouds: 0, relief: 2.2, borders: 0 }); applyMove(s, mv('flyover'), { from: cam(p, 10.1, 69, 40), target: { ...p, bbox: undefined }, aspect: a, start: 0, dur: 10, power: 1, dir: 1 });
    s.layers = [label(p.lng, p.lat, p.name, 1.5, 6.5, { place: p.id, sub: p.type === 'peak' ? p.parent : '' })]; return s; } },
  { id: 'free', name: 'Free camera', note: 'Start with the globe and your own idea', ask: [], make: () => scene('Scene 1', EARTH, 8) },
];

