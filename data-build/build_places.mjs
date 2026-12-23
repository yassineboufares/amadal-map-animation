/* Builds public/pack/world.topo.json, regions.topo.json, areas.topo.json and places.json
   from Natural Earth (public domain), GeoNames via all-the-cities (CC BY 4.0)
   and OpenStreetMap regions of Morocco via morocco-map (ODbL). */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
const [NE, MM, CITIES, OUT, TMP] = process.argv.slice(2);
const ms = (...a) => execFileSync('node_modules/.bin/mapshaper', a, { stdio: ['ignore', 'ignore', 'pipe'] });
const read = f => JSON.parse(fs.readFileSync(f, 'utf8'));
const shp = f => `${NE}/${f}/${f}.shp`;
const r3 = x => Math.round(x * 1000) / 1000;
fs.mkdirSync(TMP, { recursive: true });

// ---------- geometry
ms(shp('ne_10m_admin_0_countries'), '-each', 'id=ADM0_A3, name=NAME_EN||NAME', '-filter-fields', 'id,name', '-simplify', 'weighted', '30%', 'keep-shapes', '-rename-layers', 'countries', '-o', `${OUT}/world.topo.json`, 'format=topojson', 'quantization=200000');
// other published views of the Morocco / Western Sahara boundary
ms(shp('ne_10m_admin_0_countries_mar'), '-filter', 'ADM0_A3=="MAR"', '-each', 'id="MAR"', '-filter-fields', 'id', '-simplify', 'weighted', '30%', '-o', `${TMP}/v_mar.json`, 'format=geojson', 'precision=0.001');
ms(`${NE}/iso/ne_10m_admin_0_countries_iso.shp`, '-filter', 'ADM0_A3=="MAR"||ADM0_A3=="SAH"||ADM0_A3=="ESH"', '-each', 'id=ADM0_A3=="MAR"?"MAR":"SAH"', '-filter-fields', 'id', '-simplify', 'weighted', '30%', '-o', `${TMP}/v_un.json`, 'format=geojson', 'precision=0.001');
fs.writeFileSync(`${OUT}/views.json`, JSON.stringify({ mar: read(`${TMP}/v_mar.json`).features, un: read(`${TMP}/v_un.json`).features }));

ms(shp('ne_10m_admin_1_states_provinces'), '-filter', 'adm0_a3!="MAR"&&adm0_a3!="SAH"&&!!name', '-each', 'id=adm1_code', '-filter-fields', 'id', '-simplify', 'weighted', '14%', 'keep-shapes', '-o', `${TMP}/adm1.json`, 'format=geojson', 'precision=0.001');
ms(`${MM}/package/data/regions.json`, '-each', 'id="MA-"+this.id', '-filter-fields', 'id', '-o', `${TMP}/ma.json`, 'format=geojson', 'precision=0.001');
{
  const a = read(`${TMP}/adm1.json`), m = read(`${TMP}/ma.json`);
  a.features.push(...m.features); fs.writeFileSync(`${TMP}/regions.json`, JSON.stringify(a));
}
ms(`${TMP}/regions.json`, '-o', `${OUT}/regions.topo.json`, 'format=topojson', 'quantization=100000');
ms('-i', shp('ne_10m_geography_regions_polys'), '-filter', '!!NAME', '-each', 'id="L"+this.id', '-filter-fields', 'id', '-simplify', 'weighted', '25%', 'keep-shapes', '-o', `${TMP}/land.json`, 'format=geojson', 'precision=0.001');
ms('-i', shp('ne_10m_geography_marine_polys'), '-filter', '!!name', '-each', 'id="S"+this.id', '-filter-fields', 'id', '-simplify', 'weighted', '5%', 'keep-shapes', '-o', `${TMP}/sea.json`, 'format=geojson', 'precision=0.001');
fs.writeFileSync(`${TMP}/areas.json`, JSON.stringify({ type: 'FeatureCollection', features: [...read(`${TMP}/land.json`).features, ...read(`${TMP}/sea.json`).features] }));
ms(`${TMP}/areas.json`, '-o', `${OUT}/areas.topo.json`, 'format=topojson', 'quantization=100000');
ms(shp('ne_10m_lakes'), '-filter', 'scalerank<=4', '-filter-fields', '', '-simplify', 'weighted', '20%', 'keep-shapes', '-o', `${TMP}/lakes.json`, 'format=geojson', 'precision=0.001');
ms(shp('ne_50m_rivers_lake_centerlines'), '-filter', 'scalerank<=5', '-each', 'r=scalerank', '-filter-fields', 'r', '-simplify', 'weighted', '50%', '-o', `${TMP}/rivers.json`, 'format=geojson', 'precision=0.001');
fs.writeFileSync(`${OUT}/water.json`, JSON.stringify({ lakes: read(`${TMP}/lakes.json`), rivers: read(`${TMP}/rivers.json`) }));

// ---------- search index
const ringArea = r => { let s = 0; for (let i = 0, j = r.length - 1; i < r.length; j = i++) s += (r[j][0] - r[i][0]) * (r[j][1] + r[i][1]); return Math.abs(s / 2) * Math.cos(r[0][1] * Math.PI / 180); };
const polys = g => !g ? [] : g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
// frame the mainland and its near islands, not far-off territories
function frame(g, at) {
  const ps = polys(g).map(p => { const b = [180, 90, -180, -90]; for (const [x, y] of p[0]) { b[0] = Math.min(b[0], x); b[1] = Math.min(b[1], y); b[2] = Math.max(b[2], x); b[3] = Math.max(b[3], y); } return { a: ringArea(p[0]), b, c: [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2] }; }).sort((x, y) => y.a - x.a);
  if (!ps.length) return null;
  const c = at || ps[0].c, out = [...ps[0].b];
  for (const p of ps) if (p.a >= ps[0].a * .04 && Math.hypot(p.c[0] - c[0], p.c[1] - c[1]) < 32) { out[0] = Math.min(out[0], p.b[0]); out[1] = Math.min(out[1], p.b[1]); out[2] = Math.max(out[2], p.b[2]); out[3] = Math.max(out[3], p.b[3]); }
  return out.map(r3);
}
const table = (f, filter) => { ms(shp(f), ...(filter ? ['-filter', filter] : []), '-o', `${TMP}/t.json`, 'format=geojson', 'precision=0.001'); return read(`${TMP}/t.json`).features; };
const names = (p, up) => { const k = s => p[up ? s.toUpperCase() : s] || ''; const n = [k('name_en') || k('name'), k('name_fr'), k('name_es'), k('name_ar')]; for (let i = 1; i < 4; i++) if (n[i] === n[0]) n[i] = ''; return n; };
const rows = [];   // [type, id, [en,fr,es,ar,(tif)], alt, parent, lng, lat, weight, bbox?]
const iso = {};
for (const f of table('ne_10m_admin_0_countries')) {
  const p = f.properties, at = [p.LABEL_X, p.LABEL_Y];
  for (const c of [p.ISO_A2, p.ISO_A2_EH]) if (c && c !== '-99') iso[c] = p.NAME_EN || p.NAME;
  rows.push(['country', p.ADM0_A3, names(p, true), [p.NAME, p.NAME_LONG, p.ABBREV, p.ISO_A3].filter(Boolean).join('|'), p.SUBREGION, r3(at[0]), r3(at[1]), 100 + p.POP_RANK, frame(f.geometry, at)]);
}
for (const f of table('ne_10m_admin_1_states_provinces', 'adm0_a3!="MAR"&&adm0_a3!="SAH"&&!!name')) {
  const p = f.properties;
  rows.push(['region', p.adm1_code, names(p), [p.name, p.name_alt].filter(Boolean).join('|'), p.admin, r3(p.longitude), r3(p.latitude), 40 - p.scalerank, frame(f.geometry)]);
}
{
  const m = read(`${TMP}/ma.json`).features, src = read(`${MM}/package/data/regions.json`).objects.regions.geometries;
  src.forEach((g, i) => {
    const p = g.properties, f = m.find(x => x.properties.id === `MA-${i}`), b = frame(f.geometry);
    const tif = (p.name.match(/[\u2D30-\u2D7F][\u2D30-\u2D7F\s-]*/) || [''])[0].trim();
    const en = p['name:en'].replace(/\s*\(.*\)/, '');
    rows.push(['region', f.properties.id, [en, '', '', p['name:ar'], tif], '', 'Morocco', r3((b[0] + b[2]) / 2), r3((b[1] + b[3]) / 2), 42, b]);
  });
}
const areaRows = (src, pre, f, filter, up) => {
  const geo = new Map(read(`${TMP}/${src}.json`).features.map(x => [x.properties.id, x.geometry]));
  table(f, filter).forEach((x, i) => {
    const p = x.properties, k = s => p[up ? s.toUpperCase() : s];
    const g = geo.get(pre + i), b = g && frame(g); if (!b) return;
    const kind = String(k('featurecla')).toLowerCase();
    const type = pre === 'S' ? 'sea' : /range|mtn|mountain/.test(kind) ? 'range' : 'land';
    rows.push([type, pre + i, names(p, up), [k('name'), k('namealt')].filter(Boolean).join('|'), kind.replace('range/mtn', 'mountain range'), r3((b[0] + b[2]) / 2), r3((b[1] + b[3]) / 2), 60 - k('scalerank') * 3, b]);
  });
};
areaRows('land', 'L', 'ne_10m_geography_regions_polys', '!!NAME', true);
areaRows('sea', 'S', 'ne_10m_geography_marine_polys', '!!name', false);
for (const f of table('ne_10m_geography_regions_elevation_points', '!!name')) {
  const p = f.properties, [x, y] = f.geometry.coordinates;
  rows.push(['peak', 'P' + rows.length, names(p), [p.name, p.name_alt].filter(Boolean).join('|'), p.elevation ? `${p.elevation.toLocaleString('en')} m` : 'mountain', r3(x), r3(y), 35 - p.scalerank]);
}
const cap = {}, near = new Map(), key = (x, y) => `${Math.round(x * 2)},${Math.round(y * 2)}`;
for (const f of table('ne_10m_populated_places')) {
  const p = f.properties, [x, y] = f.geometry.coordinates, isCap = /Admin-0 capital/.test(p.FEATURECLA);
  const row = ['city', 'C' + p.NE_ID, names(p, true), [p.NAME, p.NAMEALT, p.NAMEASCII].filter(Boolean).join('|'), p.ADM0NAME, r3(x), r3(y), Math.round((20 + Math.log10(Math.max(p.POP_MAX, 100)) * 6 + (isCap ? 8 : 0)) * 10) / 10];
  if (isCap) row[8] = 'cap';
  rows.push(row); const k = key(x, y); near.has(k) ? near.get(k).push(row) : near.set(k, [row]);
}
const fold = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const cities = createRequire(import.meta.url)(CITIES);
let added = 0;
for (const c of cities) {
  const min = c.country === 'MA' ? 1000 : 3000;
  if (c.population < min || /PPLX|PPLH|PPLQ|PPLW/.test(c.featureCode)) continue;
  const [x, y] = c.loc.coordinates, n = fold(c.name); let dup = false;
  for (let i = -1; i < 2 && !dup; i++) for (let j = -1; j < 2 && !dup; j++)
    for (const r of near.get(`${Math.round(x * 2) + i},${Math.round(y * 2) + j}`) || [])
      if (Math.hypot(r[5] - x, r[6] - y) < .35 && (fold(r[2][0]) === n || fold(r[3]).split(' ').includes(n) || Math.hypot(r[5] - x, r[6] - y) < .03)) { dup = true; break; }
  if (dup) continue;
  rows.push(['city', 'G' + c.cityId, [c.name], '', iso[c.country] || c.country, r3(x), r3(y), Math.round((20 + Math.log10(c.population) * 6) * 10) / 10]); added++;
}
// drop repeated aliases, then trim empty tails to keep the file small
for (const r of rows) { const have = new Set(r[2].map(fold)); r[3] = [...new Set(r[3].split('|'))].filter(a => a && !have.has(fold(a))).join('|'); while (r[2].length > 1 && !r[2].at(-1)) r[2].pop(); }
fs.writeFileSync(`${OUT}/places.json`, '[\n' + rows.map(r => JSON.stringify(r)).join(',\n') + '\n]');
const count = {}; rows.forEach(r => count[r[0]] = (count[r[0]] || 0) + 1); console.log(count, 'geonames', added);
for (const q of ['Morocco', 'Agadir', 'Delhi', 'Souss-Massa', 'Sahara', 'France', 'Chinguetti']) console.log(q, JSON.stringify(rows.find(r => r[2][0] === q)));
console.log(rows.filter(r => /atlas/i.test(r[2][0] + r[3])).map(r => r[0] + ':' + r[2][0]).join(', '));
