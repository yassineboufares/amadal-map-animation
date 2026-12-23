import { fitZoom, DEFAULT_FOV, angle } from './camera';
import { highlight, label, look, marker, route, scene, EARTH } from './defaults';
import { applyMove, MOVES } from './moves';
import { journey, journeyCamera, nameJourney, retime } from './journey';
import { withPreset } from './style';
import type { Transport } from './types';
import type { Place, PlaceType } from './places';
import type { Cam, Scene } from './types';

export interface Template { id: string; name: string; note: string; ask: { label: string; def: string; types?: PlaceType[]; at?: Place }[]; /** Takes a list of stops instead of fixed questions. */ many?: string[]; make: (p: Place[], aspect: number) => Scene }
const mv = (id: string) => MOVES.find(m => m.id === id)!;
const cam = (p: { lng: number; lat: number }, zoom: number, pitch = 0, bearing = 0): Cam => ({ lng: p.lng, lat: p.lat, zoom, pitch, bearing, roll: 0, fov: DEFAULT_FOV });
const spot = (name: string, lat: number, lng: number): Place => ({ type: 'city', id: '', name, names: [name], parent: '', lng, lat, w: 0 });
const CITY: PlaceType[] = ['city', 'peak'], AREA: PlaceType[] = ['country', 'region', 'province', 'continent', 'land', 'range', 'river', 'lake'];
const mid = (p: Place) => p.bbox ? { lng: (p.bbox[0] + p.bbox[2]) / 2, lat: (p.bbox[1] + p.bbox[3]) / 2 } : { lng: p.lng, lat: p.lat };
const both = (p: Place, q: Place) => { const a = p.bbox ?? [p.lng - 2, p.lat - 2, p.lng + 2, p.lat + 2], b = q.bbox ?? [q.lng - 2, q.lat - 2, q.lng + 2, q.lat + 2]; return [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])]; };
/** A scene built around one journey, with its camera. */
function trip(p: Place[], by: Transport | Transport[], a: number, x: Partial<Scene> = {}, how?: 'follow' | 'wide' | 'top') { const l = journey(p.map(q => ({ lng: q.lng, lat: q.lat, name: q.name })), by, .4); nameJourney(l); const s = scene(l.name, EARTH, l.start + l.dur, { layers: [l], ...x }); journeyCamera(s, l, a, how); return s; }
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
  { id: 'multi', name: 'Multi-stop journey', note: 'Fly from country to country', ask: [], many: ['Casablanca', 'Istanbul', 'Kuala Lumpur', 'Bangkok', 'Jakarta', 'Hanoi'], make: (p, a) => trip(p, 'plane', a, { look: look({ clouds: .25 }) }, 'wide') },
  { id: 'road', name: 'Real road trip', note: 'Drive between cities on the real roads', ask: [], many: ['Agadir', 'Marrakech', 'Casablanca'], make: (p, a) => trip(p, 'car', a, { look: look({ clouds: 0, borders: .15 }) }, 'follow') },
  { id: 'follow', name: 'Route follow', note: 'Ride behind the car all the way', ask: [{ label: 'From', def: 'Agadir', types: CITY }, { label: 'To', def: 'Essaouira', types: CITY }], make: (p, a) => {
    const s = trip(p, 'car', a, { look: look({ clouds: 0, borders: .1, relief: 1.8 }) }), l = s.layers[0] as any; applyMove(s, mv('chase'), { from: EARTH, target: p[0], aspect: a, start: 0, dur: s.dur, power: 1, dir: 1, route: l }); return s; } },
  { id: 'street', name: 'City street route', note: 'Walk or drive through a city, street by street', ask: [{ label: 'From', def: '', types: CITY, at: spot('Taksim Square', 41.0369, 28.985) }, { label: 'To', def: '', types: CITY, at: spot('Hagia Sophia', 41.0086, 28.98) }], make: (p, a) => { const s = trip(p, 'walk', a, { look: { ...withPreset(look({ clouds: 0, stars: false }), 'street'), relief: 0, buildings: true } }, 'follow'); s.layers.forEach(l => { l.color = '#E5533D'; }); return s; } },
  { id: 'region', name: 'Regional highlight', note: 'One region inside its country', ask: [{ label: 'Which region?', def: 'Souss-Massa', types: ['region', 'province', 'land', 'range'] }, { label: 'Inside which country?', def: 'Morocco', types: ['country'] }], make: ([p, c], a) => {
    const s = scene(p.name, EARTH, 9), zc = c.bbox ? fitZoom(c.bbox, a, .7) : 4.5, zp = p.bbox ? fitZoom(p.bbox, a, .6) : 7; s.look = look({ clouds: .15, borders: .3 }); applyMove(s, { ...mv('push'), keys: () => [{ t: 0, c: cam(mid(c), zc, 12, -4), e: { k: 'bezier', p: [.42, 0, .2, 1] } }, { t: .62, c: cam(mid(p), zp, 34, 4), e: { k: 'bezier', p: [.3, .1, .6, 1] } }, { t: 1, c: cam(mid(p), zp + .15, 38, 9) }] }, { from: EARTH, target: p, aspect: a, start: 0, dur: 9, power: 1, dir: 1 });
    s.layers = [...elementsFor(p, 2.8, 6.2).reverse(), highlight(c.id, c.name, .2, 8.8, { fill: .05, line: 2, glow: .2, dim: .3, color: '#ffffff', inDur: 1.6 })]; return s; } },
  { id: 'docu', name: 'Documentary map', note: 'Black and white, one country in colour', ask: [{ label: 'Which place?', def: 'Turkey', types: AREA }], make: ([p], a) => {
    const s = scene(p.name, EARTH, 9), z = p.bbox ? fitZoom(p.bbox, a, .62) : 5; s.look = withPreset(look({ clouds: 0 }), 'mono'); applyMove(s, mv('drift'), { from: cam(mid(p), z, 24, -5), target: p, aspect: a, start: 0, dur: 9, power: 1.2, dir: 1 });
    s.layers = [label(p.lng, p.lat, p.name, 1.6, 7.4, { place: p.id, sub: '', style: { font: 'caslon', size: 84, weight: 400, tracking: .03, caps: false, look: 'plain' } }), highlight(p.id, p.name, .5, 8.5, { color: '#E5533D', fill: .5, line: 2.5, glow: .25, dim: .25 })]; return s; } },
  { id: 'compare', name: 'Country comparison', note: 'Two countries side by side in two colours', ask: [{ label: 'First', def: 'Morocco', types: ['country', 'region', 'province', 'continent'] }, { label: 'Second', def: 'Spain', types: ['country', 'region', 'province', 'continent'] }], make: ([p, q], a) => {
    const b = both(p, q), c = { lng: (b[0] + b[2]) / 2, lat: (b[1] + b[3]) / 2 }, z = fitZoom(b, a, .72), s = scene(`${p.name} and ${q.name}`, cam(c, z), 9); s.look = withPreset(look({ clouds: 0 }), 'dark'); applyMove(s, mv('push'), { from: cam(c, z - .15, 14, 0), target: p, aspect: a, start: 0, dur: 9, power: .35, dir: 1 });
    const side = (x: Place, t: number, color: string) => [label(x.lng, x.lat, x.name, t + .9, 9 - t - .9, { place: x.id, color: '#ffffff' }), highlight(x.id, x.name, t, 9 - t, { color, fill: .5, dim: 0 })]; s.layers = [...side(p, .5, '#F5C542'), ...side(q, 2.2, '#4389B9')]; return s; } },
  { id: 'history', name: 'Historical map', note: 'Faded paper, ink borders and an old route', ask: [{ label: 'From', def: 'Marrakech', types: CITY }, { label: 'To', def: 'Timbuktu', types: CITY }], make: ([p, q], a) => {
    const s = trip([p, q], 'car', a, {}, 'wide'), l = s.layers[0] as any; s.look = { ...withPreset(look({ clouds: 0, stars: false }), 'vintage'), labels: undefined }; l.legs = [{ ...l.legs[0], src: 'drawn', head: 'none', dash: 'dashed', dur: 5 }]; retime(s, l); journeyCamera(s, l, a, 'wide'); l.color = '#7a2f1c'; l.dash = 'dashed'; l.glow = 0; l.width = 5; l.style = { font: 'caslon', size: 40, weight: 400, tracking: .04, caps: false, look: 'plain' };
    return s; } },
  { id: 'free', name: 'Free camera', note: 'Start with the globe and your own idea', ask: [], make: () => scene('Scene 1', EARTH, 8) },
];

