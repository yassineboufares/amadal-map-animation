import { beforeAll, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { produce } from 'immer';
import { sampleScene } from '../src/engine/camera';
import { relink, stays } from '../src/engine/carry';
import { CATALOG, byDefault } from '../src/engine/catalog';
import { DIRECTIONS, directFilm, directScene, undirect } from '../src/engine/direct';
import { between, field, span, stepAt } from '../src/engine/event';
import { loadPlaces } from '../src/engine/places';
import { SAMPLES } from '../src/engine/samples';
beforeAll(async () => { vi.stubGlobal('fetch', async (u: string) => { const f = 'public/' + u.replace(/^.*?(pack\/)/, '$1').split('?')[0]; return { ok: true, json: async () => JSON.parse(readFileSync(f, 'utf8')), text: async () => readFileSync(f, 'utf8'), arrayBuffer: async () => new Uint8Array(readFileSync(f)).buffer }; }); await loadPlaces(); });
const copy = <T,>(x: T): T => JSON.parse(JSON.stringify(x));
const build = async (id: string) => { const t = CATALOG.find(x => x.id === id)!; return await t.make(t.many ? t.many.map(n => byDefault(n, t.types ?? ['city'])!) : t.ask.map(q => q.at ?? byDefault(q.def, q.types)!), 16 / 9); };
const facts = (s: any) => s.layers.filter((l: any) => !l.id.startsWith('dir-')).map((l: any) => [l.id, l.type, l.text, l.title, l.lng, l.lat, l.from, l.to, l.place, JSON.stringify(l.geo ?? null).length, l.steps?.map((q: any) => JSON.stringify(q.geo).length), l.links?.map((q: any) => [q.a, q.b]), l.when]);
describe('directing styles', () => {
  it('change map, letters, camera and length, and keep words, places and outlines', async () => {
    for (const id of ['country', 'h-borders', 'h-front', 'route', 'h-rise']) { const s0 = await build(id); const looks = new Set<string>(), ends = new Set<string>();
      for (const d of DIRECTIONS) { const s = copy(s0); directScene(s, d, { aspect: 16 / 9, i: 0 }); expect(facts(s), id + ' ' + d.id).toEqual(facts(s0)); looks.add(s.look.preset!); const m = sampleScene(s, s.dur * .2); ends.add([m.zoom.toFixed(1), m.pitch.toFixed(0), m.bearing.toFixed(0)].join()); for (const l of s.layers) { expect(l.start + l.dur, `${id} ${d.id} ${l.name}`).toBeLessThanOrEqual(s.dur + .05); expect(l.dur).toBeGreaterThan(0); } for (const t of Object.values(s.cam) as any[]) for (const k of t?.keys ?? []) expect(Array.isArray(k.v) ? k.v.every(Number.isFinite) : Number.isFinite(k.v)).toBe(true); }
      expect(looks.size, id).toBeGreaterThanOrEqual(7); expect(ends.size, id).toBeGreaterThanOrEqual(4); }
  });
  it('can be taken away, and one after another gives the same as alone', async () => {
    for (const { id } of CATALOG) { const s0 = await build(id), a = copy(s0); for (const d of DIRECTIONS) directScene(a, d, { aspect: 16 / 9, i: 1 }); undirect(a); expect(copy(a), id).toEqual(copy(s0)); }
  }, 30000);
  it('a linked film stays linked, and the picture still goes on from scene to scene', async () => {
    const p0 = relink(await SAMPLES.find(x => x.id === 'expansion')!.make(16 / 9)); const was = p0.scenes.map(s => s.link && [s.link.cam, s.link.look, s.link.keep]); expect(was.some(Boolean)).toBe(true);
    for (const d of DIRECTIONS) { const p = relink(produce(p0, q => { directFilm(q, d.id, 16 / 9); }), p0); expect(p.direction).toBe(d.id); expect(p.scenes.map(s => s.link && [s.link.cam, s.link.look, s.link.keep]), d.id).toEqual(was); expect(p.scenes.every(s => !s.link?.drop?.length), d.id).toBe(true);
      p.scenes.forEach((s, i) => { if (!s.link?.cam) return; const a = sampleScene(p.scenes[i - 1], p.scenes[i - 1].dur), b = sampleScene(s, 0); expect(Math.abs(a.zoom - b.zoom), `${d.id} ${i}`).toBeLessThan(.02); expect(Math.abs(a.lat - b.lat)).toBeLessThan(.02); });
      const back = relink(produce(p, r => { directFilm(r, null, 16 / 9); }), p); expect(back.scenes.map(s => s.dur)).toEqual(p0.scenes.map(s => s.dur)); expect(back.scenes.map(s => s.layers.length)).toEqual(p0.scenes.map(s => s.layers.length)); expect(back.direction).toBeUndefined(); }
  });
});
describe('events', () => {
  it('a border rests on each date and moves between them', async () => {
    const s = await build('h-borders'), l: any = s.layers.find(x => x.type === 'event'); expect(l.steps.length).toBeGreaterThan(1); expect(span(l, 1, s.eras)[1]).toBeGreaterThan(span(l, 1, s.eras)[0]); const a = stepAt(l, .01, s.eras), z = stepAt(l, s.dur, s.eras); expect(a.i).toBe(0); expect(z.i).toBe(l.steps.length - 1); expect(stays(s, l)).toBe(true); const f = field(l.steps[0].geo, l.steps[1].geo), mid = between(f, .5); expect(mid.length).toBeGreaterThan(0); expect(mid.flat().every(p => p.every(Number.isFinite))).toBe(true);
  });
});
