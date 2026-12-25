import { feature, mesh, neighbors } from 'topojson-client';
import type { Feature, FeatureCollection, Geometry } from 'geojson';
import { packUrl } from './pack';
import type { Boundary } from './types';

export type PlaceType = 'country' | 'region' | 'land' | 'range' | 'sea' | 'peak' | 'city' | 'continent' | 'province' | 'river' | 'lake';
export interface Place { type: PlaceType; id: string; name: string; names: string[]; parent: string; lng: number; lat: number; w: number; bbox?: number[]; cap?: boolean }
export const PLACE_KIND: Record<PlaceType, string> = { country: 'Country', region: 'Region', land: 'Landform', range: 'Mountains', sea: 'Sea', peak: 'Peak', city: 'City', continent: 'Continent', province: 'Province', river: 'River', lake: 'Lake' };
export const LANGS = ['English', 'Français', 'Español', 'العربية', 'ⵜⴰⵎⴰⵣⵉⵖⵜ'];

const fold = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f\u064b-\u0652]/g, '').replace(/[أإآ]/g, 'ا').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
let index: { p: Place; keys: string[] }[] = [];
const byId = new Map<string, Place>();
let loading: Promise<void> | null = null;
const json = async (f: string) => (await fetch(packUrl(f))).json();
export function loadPlaces() {
  return loading ??= Promise.all([json('places.json'), json('more.json')]).then(([rows, more]: any[][]) => {
    index = [...rows, ...more].map(([type, id, names, alt, parent, lng, lat, w, x]) => {
      const p: Place = { type, id, name: names[0], names, parent, lng, lat, w, ...(x === 'cap' ? { cap: true } : x ? { bbox: x } : {}) };
      byId.set(id, p); return { p, keys: [...names, ...(alt ? alt.split('|') : [])].filter(Boolean).map(fold) };
    });
  });
}
export const place = (id: string) => byId.get(id);
let south = false;
/** Tells the search and the framing which Morocco the film shows. As one country it reaches from Tangier to Lagouira, and its name stands in the middle of the whole shape. */
export function followBoundary(b: Boundary) { const m = byId.get('MAR'); if (!m) return; const whole = b === 'mar'; if (whole === south) return; south = whole; Object.assign(m, whole ? { bbox: [-17.1, 20.77, -1.032, 35.927], lng: -9.1, lat: 28.75 } : { bbox: [-17.014, 21.42, -1.032, 35.927], lng: -7.187, lat: 31.651 }); }
const FILLER = /^(show|highlight|zoom( in)?( to)?|fly( to)?|go( to)?|find|map( of)?|the|to|in|city of|country of)\s+/;
const BOOST: Record<PlaceType, number> = { country: 40, city: 18, region: 8, land: 10, range: 12, sea: 12, peak: 4, continent: 60, province: 6, river: 22, lake: 6 };
export function search(q: string, types?: PlaceType[], limit = 8): Place[] {
  let s = fold(q), p = ''; while (s !== p) { p = s; s = s.replace(FILLER, ''); }
  if (!s) return [];
  const words = s.split(' '), out: { p: Place; r: number }[] = [];
  for (const { p, keys } of index) {
    if (types && !types.includes(p.type) || south && p.id === 'SAH') continue;
    let r = 0;
    for (const k of keys) {
      let v = 0;
      if (k === s) v = 160; else if (k.startsWith(s)) v = 55 - Math.min(20, k.length - s.length); else if (words.every(w => k.includes(' ' + w) || k.startsWith(w))) v = 28;
      if (v > r) r = v;
    }
    if (r) out.push({ p, r: r + p.w * .5 + BOOST[p.type] });
  }
  if (!out.length && s.length > 3) for (const { p, keys } of index) {           // small typos
    if (types && !types.includes(p.type) || p.w < 44) continue;
    if (keys.some(k => Math.abs(k.length - s.length) < 3 && k[0] === s[0] && near(k, s))) out.push({ p, r: p.w });
  }
  return out.sort((a, b) => b.r - a.r).slice(0, limit).map(x => x.p);
}
/** Within two edits, for names typed from memory. */
function near(a: string, b: string) {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) { const next = [i]; for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); row = next; }
  return row[b.length] <= (b.length > 5 ? 2 : 1);
}

// ---------- shapes
type Topo = any;
const topo: Record<string, Promise<Topo> | undefined> = {};
const getTopo = (f: string): Promise<Topo> => topo[f] ??= json(f);
let views: Record<string, Feature[]> = {};
let lines: FeatureCollection | null = null, land: FeatureCollection | null = null, water: { lakes: FeatureCollection; rivers: FeatureCollection } | null = null;
export async function loadWorld() {
  const [w, v, wa] = await Promise.all([getTopo('world.topo.json'), json('views.json'), json('water.json')]);
  views = v; water = wa; const o = w.objects.countries;
  land = feature(w, o) as unknown as FeatureCollection;
  // map colours: neighbours never share one
  const near = neighbors(o.geometries), c: number[] = []; near.forEach((ns, i) => { const used = new Set(ns.map(n => c[n])); let k = i % 6, n = 0; while (used.has(k) && n++ < 6) k = (k + 1) % 6; c[i] = k; land!.features[i].properties = { ...land!.features[i].properties, c: k }; });
  const disputed = (a: any, b: any) => [a, b].map(x => x.properties.id).sort().join() === 'MAR,SAH';
  const f = (kind: string, g: Geometry): Feature => ({ type: 'Feature', properties: { kind }, geometry: g });
  lines = { type: 'FeatureCollection', features: [f('border', mesh(w, o, (a: any, b: any) => a !== b && !disputed(a, b))), f('coast', mesh(w, o, (a: any, b: any) => a === b)), f('defacto', mesh(w, o, (a: any, b: any) => a !== b && disputed(a, b)))] };
  // the northern line used when Western Sahara is drawn as a separate territory
  const un = views.un?.find(x => x.properties!.id === 'SAH'); if (un) lines.features.push(f('un', { type: 'LineString', coordinates: northEdge(un.geometry) }));
}
function northEdge(g: Geometry) {
  const rings = g.type === 'Polygon' ? g.coordinates : g.type === 'MultiPolygon' ? g.coordinates.flat() : [], all = rings.sort((a, b) => b.length - a.length)[0] || [];
  return all.filter(([x, y]) => Math.abs(y - 27.667) < .03 && x > -13.2 && x < -8.6).sort((a, b) => a[0] - b[0]);
}
export const world = () => ({ land, lines, water });
export async function shape(id: string, b: Boundary): Promise<Feature | null> {
  if ((id === 'MAR' || id === 'SAH') && b !== 'defacto') { const f = (b === 'mar' ? views.mar : views.un)?.find(x => x.properties!.id === id); if (f) return f; }
  const file = /^(MP-|C-|[RW]\d)/.test(id) ? 'more.topo.json' : /^[LS]\d+$/.test(id) ? 'areas.topo.json' : byId.get(id)?.type === 'country' ? 'world.topo.json' : 'regions.topo.json';
  const t = await getTopo(file), o: any = Object.values(t.objects)[0], g = o.geometries.find((x: any) => x.properties?.id === id);
  return g ? feature(t, g) as unknown as Feature : null;
}
/** The regions inside a country, for lighting them up one after another. */
export async function regionsOf(id: string): Promise<Feature[]> {
  if (byId.get(id)?.type !== 'country') return []; const t = await getTopo('regions.topo.json'), o: any = Object.values(t.objects)[0]; return o.geometries.filter((g: any) => String(g.properties?.id).startsWith(id + '-')).map((g: any) => feature(t, g) as unknown as Feature);
}
