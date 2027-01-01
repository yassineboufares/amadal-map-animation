/* The story tools: dates, tables, outlines, the catalogue and carrying a scene elsewhere. */
import { footing, trust } from '../src/engine/era';
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import '../src/engine/overlay';
import { angle } from '../src/engine/camera';
import { existsSync } from 'node:fs';
import { CATALOG, COLLECTIONS, MOVED, byDefault, find, template } from '../src/engine/catalog';
import { guess, num, read, table, wide } from '../src/engine/csv';
import * as D from '../src/engine/defaults';
import { addCorner, corners, cut, dropCorner, join, moveCorner, multi, toGeo } from '../src/engine/draw';
import { eraAt, eraMix, setEra, yearAt } from '../src/engine/era';
import { PRESETS } from '../src/engine/fx';
import { carryTo, heart } from '../src/engine/mine';
import { COUNTRY } from '../src/engine/cat-lands';
import { loadPlaces, search } from '../src/engine/places';
import { PRESETS as STYLES, withPreset } from '../src/engine/style';
import { momentOf, valueOf } from '../src/engine/story';
import type { Scene } from '../src/engine/types';

beforeAll(async () => { vi.stubGlobal('fetch', async (u: string) => { const f = 'public/' + u.replace(/^.*?(pack\/)/, '$1').split('?')[0]; return { ok: true, json: async () => JSON.parse(readFileSync(f, 'utf8')), text: async () => readFileSync(f, 'utf8'), arrayBuffer: async () => new Uint8Array(readFileSync(f)).buffer }; }); await loadPlaces(); });
const square = (x: number, y: number, w: number) => ({ type: 'Polygon' as const, coordinates: [[[x, y], [x + w, y], [x + w, y + w], [x, y + w], [x, y]]] });

describe('catalogue', () => {
  it('has 117 templates on six shelves, with a free one that is not counted', () => { const n = Object.fromEntries(COLLECTIONS.map(c => [c.id, CATALOG.filter(t => t.col === c.id).length])); expect(n).toEqual({ country: 43, history: 27, geo: 11, docu: 11, travel: 15, data: 10, free: 1 }); expect(CATALOG.length - 1).toBe(117); expect(CATALOG.at(-1)!.id).toBe('free'); });
  it('gives every template its own id, name and note, and starts it with places that exist', () => { for (const k of ['id', 'name', 'note'] as const) expect(new Set(CATALOG.map(t => t[k])).size, k).toBe(CATALOG.length); for (const t of CATALOG) { if (t.many) for (const n of t.many) expect(byDefault(n, t.types ?? ['city']), `${t.id} ${n}`).toBeTruthy(); for (const a of t.ask) expect(a.at ?? byDefault(a.def, a.types), `${t.id} ${a.def}`).toBeTruthy(); } });
  it('keeps the ids of earlier versions', () => { for (const id of ['earth', 'terrain', 'road', 'route', 'street', 'multi', 'country', 'docu', 'history', 'free', ...Object.keys(MOVED)]) expect(template(id), id).toBeTruthy(); });
  it('finds templates by name, by another word and in Arabic', () => { expect(find('border').some(t => t.id === 'h-borders')).toBe(true); expect(find('osint')[0].id).toBe('d-satellite'); expect(find('قافلة')[0].id).toBe('history'); expect(find('zzzz')).toEqual([]); });
  it('has a preview film and a picture for every template', () => { for (const t of CATALOG) for (const x of ['mp4', 'webp']) expect(existsSync(`public/previews/${t.id}.${x}`), `${t.id}.${x}`).toBe(true); });
  it('gives no two country templates the same effects, camera and length', async () => { const sets = CATALOG.filter(t => COUNTRY.some(c => c.id === t.id)), mar = search('Morocco', ['country'])[0], sig = await Promise.all(sets.map(async t => { const s = await t.make([mar], 16 / 9); return JSON.stringify([s.layers.flatMap(l => (l.fx ?? []).map(f => f.k)), s.cam.zoom.keys.map(k => Math.round(k.v * 2)), s.cam.pitch.keys.map(k => Math.round(k.v / 5))]); })); expect(sets.length).toBe(26); expect(new Set(sig).size).toBe(26); });
  it('says so when something in it is not a fact', () => { for (const t of CATALOG.filter(t => ['history', 'geo', 'data'].includes(t.col) && !['h-cities', 'h-discovery'].includes(t.id))) expect(t.honest, t.id).toBeTruthy(); });
});
describe('styles', () => {
  it('has 24, and changing one touches nothing but the look', () => { expect(STYLES.filter(p => p.group !== 'More').length).toBe(24); const s = D.scene('x', { lng: 0, lat: 0, zoom: 3, pitch: 0, bearing: 0, roll: 0, fov: 30 }, 5); s.layers = [D.highlight('MAR', 'Morocco', 0, 5)]; const rest = JSON.stringify([s.cam, s.layers, s.dur]), look = JSON.stringify(s.look); for (const p of STYLES) s.look = withPreset(s.look, p.id); expect(JSON.stringify([s.cam, s.layers, s.dur])).toBe(rest); expect(JSON.stringify(s.look)).not.toBe(look); });
});
describe('dates', () => {
  const s = { dur: 9, eras: [D.eraOf('1100', 0, { bdur: 0 }), D.eraOf('1150', 3, { blend: 'cross', bdur: 1 }), D.eraOf('1200', 6, { blend: 'cut' })] } as unknown as Scene;
  it('holds a date, then changes', () => { expect(eraAt(s, 2.9)).toEqual({ i: 0, u: 1 }); expect(eraAt(s, 3.5).u).toBeCloseTo(.5); expect(eraAt(s, 6).u).toBe(1); expect(yearAt(s, 2)).toBe(1100); expect(yearAt(s, 3.5)).toBe(1125); expect(yearAt(s, 8)).toBe(1200); });
  it('shows an element on its own dates only and crosses over between them', () => { const [a, b, c] = s.eras!.map(e => e.id); setEra(s, 1); expect(eraMix([a]).a).toBe(1); expect(eraMix([b]).a).toBe(0); expect(eraMix(undefined).a).toBe(1); setEra(s, 3.5); expect(eraMix([a]).a + eraMix([b]).a).toBeCloseTo(1); expect(eraMix([a, b]).a).toBe(1); setEra(s, 7); expect(eraMix([c]).a).toBe(1); expect(eraMix([b]).a).toBe(0); setEra({ dur: 1 } as Scene, 0); });
});
describe('tables', () => {
  it('reads quotes, semicolons and numbers written in different ways', () => { expect(table('a;b\n"x;1";2')).toEqual({ head: ['a', 'b'], rows: [['x;1', '2']] }); expect([num('1,234,567'), num('12,5'), num('1.234.567,8'), num('45%'), num(''), num('n/a'), num('abc')]).toEqual([1234567, 12.5, 1234567.8, 45, null, null, null]); });
  it('matches countries exactly and says what it could not place, what is missing and what came twice', () => {
    const t = table('country,year,value\nMAR,2000,10\nMAR,2010,20\nNiger,2000,5\nNiger,2010,\nNarnia,2000,3\nMAR,2010,25'), r = read(t, guess(t)); expect(r.times).toEqual(['2000', '2010']); expect(r.rows.map(x => [x.place, x.v])).toEqual([['MAR', [10, 25]], ['NER', [5, null]]]); expect(r.unknown).toEqual(['Narnia']); expect(r.missing).toEqual(['Niger 2010']); expect(r.twice).toEqual(['Morocco 2010']); });
  it('takes years as columns and positions as numbers', () => { const w = table('name,1990,2000\nTunisia,1,2'); expect(wide(w)).toEqual([1, 2]); expect(read(w, guess(w)).rows[0].v).toEqual([1, 2]); const p = table('city,lat,lon,value\nHere,31,-9,4\nThere,99,0,1'), r = read(p, guess(p)); expect(r.rows[0]).toMatchObject({ name: 'Here', lat: 31, lng: -9, v: [4] }); expect(r.bad.length).toBe(1); });
  it('never turns a missing number into zero', () => { const l = D.data('areas', [{ name: 'x', place: 'MAR', lng: 0, lat: 0, v: [10, null, 30] }], 0, 10, { times: ['a', 'b', 'c'] }); expect(valueOf(l.rows[0], 0)).toBe(10); expect(valueOf(l.rows[0], 1)).toBeNull(); expect(momentOf({ ...l, moment: 1 }, 0)).toBe(2); });
});
describe('outlines', () => {
  it('joins neighbours and cuts a hole', () => { const j = join(square(0, 0, 2), square(2, 0, 2)); expect(multi(j).length).toBe(1); const h = cut(square(0, 0, 4), square(1, 1, 1))!; expect(multi(h)[0].length).toBe(2); });
  it('moves, adds and drops corners and keeps every ring closed', () => { const h = cut(square(0, 0, 4), square(1, 1, 1))!, c = corners(h), hole = c.find(x => x.ring === 1)!; const m = moveCorner(h, hole, [1.2, 1.2]), r = multi(m)[0][1]; expect(r[0]).toEqual(r[r.length - 1]); expect(corners(addCorner(h, hole, [1.5, .9])).length).toBe(c.length + 1); expect(corners(dropCorner(h, hole)).length).toBe(c.length - 1); });
  it('never claims more for a date than its weakest part carries', () => { const e = D.eraOf('1147', 0, { sure: 'sourced', source: 'A chronicle', until: '1160', unsure: 'give or take a year' }), h = (x = {}) => D.highlight('', 'Land', 0, 5, { geo: square(0, 0, 1), when: [e.id], ...x }); expect(trust(e, [])).toBe('sourced'); expect(trust(e, [h()])).toBe('user'); expect(trust(e, [h({ sure: 'approx' })])).toBe('approx'); expect(trust(e, [h({ sure: 'sourced' })])).toBe('approx'); expect(trust(e, [h({ sure: 'sourced', source: 'An atlas' })])).toBe('sourced'); expect(trust(e, [h({ when: ['other'] })])).toBe('sourced'); expect(trust({ ...e, source: ' ' }, [])).toBe('approx'); expect(trust(D.eraOf('1000', 0), [])).toBe('example'); expect(footing(e, [])).toBe('Verified historical data. 1147 to 1160, give or take a year. A chronicle'); });
  it('gives drawn areas back as GeoJSON with their dates', () => { const s = D.scene('x', { lng: 0, lat: 0, zoom: 3, pitch: 0, bearing: 0, roll: 0, fov: 30 }, 5); s.eras = [D.eraOf('1100', 0, { sure: 'example' })]; s.layers = [D.highlight('', 'Land', 0, 5, { geo: square(0, 0, 1), when: [s.eras[0].id] })]; const g = toGeo(s, () => null); expect(g.features[0].geometry).toEqual(square(0, 0, 1)); expect(g.features[0].properties).toMatchObject({ name: 'Land', dates: ['1100'] }); });
});
describe('your own templates', () => {
  it('carries a whole scene to another country', async () => { const t = template('country')!, mar = search('Morocco', ['country'])[0], fra = search('France', ['country'])[0], s = await t.make([mar], 16 / 9), from = heart(s); expect(from.id).toBe('MAR'); const c = carryTo(s, from, fra), h = c.layers.find(l => l.type === 'highlight') as any, n = c.layers.find(l => l.type === 'label') as any; expect(h.place).toBe('FRA'); expect(n.text).toBe('France'); const B = fra.bbox!, end = c.cam.pos.keys[c.cam.pos.keys.length - 1].v; expect(angle(end, [(B[0] + B[2]) / 2, (B[1] + B[3]) / 2]) * 6371).toBeLessThan(200); expect(c.dur).toBe(s.dur); expect(h.fx.map((f: any) => f.k)).toEqual((s.layers.find(l => l.type === 'highlight') as any).fx.map((f: any) => f.k)); });
  it('is the same scene when nothing moves', async () => { const s = await template('g-strategic')!.make([search('Tangier', ['city'])[0]], 16 / 9), h = heart(s), c = carryTo(s, h, h); const a = s.cam.pos.keys.map(k => k.v), b = c.cam.pos.keys.map(k => k.v); a.forEach((p, i) => { expect(b[i][0]).toBeCloseTo(p[0], 5); expect(b[i][1]).toBeCloseTo(p[1], 5); }); });
});
it('knows every effect the templates use', () => expect(PRESETS.length).toBeGreaterThan(150));
