/* Builds public/pack/more.topo.json and more.json: provinces and prefectures of Morocco, rivers, lakes and continents.
   Sources: OpenStreetMap through the morocco-map package (ODbL) and Natural Earth GeoJSON (public domain).
   node build_more.mjs <folder with ne_*.geojson> <unpacked morocco-map> <public/pack> <mapshaper binary> <temp folder> */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
const [NE, MM, OUT, BIN, TMP] = process.argv.slice(2), ms = (...a) => execFileSync(BIN, a, { stdio: ['ignore', 'ignore', 'inherit'] }), read = f => JSON.parse(fs.readFileSync(f, 'utf8')), r3 = x => Math.round(x * 1000) / 1000;
fs.mkdirSync(TMP, { recursive: true });
const boxOf = g => { let b = [180, 90, -180, -90]; const w = c => typeof c[0] === 'number' ? b = [Math.min(b[0], c[0]), Math.min(b[1], c[1]), Math.max(b[2], c[0]), Math.max(b[3], c[1])] : c.forEach(w); w(g.coordinates); return b.map(r3); };
const rows = [], feats = [], add = (type, id, names, alt, parent, w, g, box) => { const b = box ?? boxOf(g); feats.push({ type: 'Feature', properties: { id }, geometry: g }); rows.push([type, id, names, alt, parent, r3((b[0] + b[2]) / 2), r3((b[1] + b[3]) / 2), w, b]); };

// provinces and prefectures
ms(`${MM}/data/provinces.json`, '-o', `${TMP}/prov.json`, 'format=geojson', 'precision=0.0001');
read(`${TMP}/prov.json`).features.forEach((f, i) => {
  const n = f.properties.name, ar = (n.match(/[\u0600-\u06ff][\u0600-\u06ff\s-]*/) || [''])[0].trim(), tif = (n.match(/[\u2D30-\u2D7F][\u2D30-\u2D7F\s-]*/) || [''])[0].trim(), pref = /^Pr[eé]fecture|^عمالة/.test(n);
  let en = n.replace(/[\u0600-\u06ff\u2D30-\u2D7F][\s\S]*$/, '').replace(/^(Province|Pr[eé]fecture)\s*(de\s+|d['’])?/, '').trim(); if (!en && ar.includes('الرباط')) en = 'Rabat'; if (!en) throw new Error(n);
  const arabic = en === 'Figuig' ? 'فكيك' : ar.replace(/^(إقليم|عمالة)\s*/, '');   // the source repeats the name of Nador there
  add('province', `MP-${i}`, [en, '', '', arabic, tif.replace(/^(ⵜⴰⵙⴳⴰ|ⵍⵄⴰⵎⴰⵍⴰ|ⵍⵉⵇⵍⵉⵎ) ⵏ /, '')], [pref ? `Préfecture ${en}|${en} prefecture` : `Province ${en}|${en} province`, ar].join('|'), pref ? 'Prefecture, Morocco' : 'Province, Morocco', 38, f.geometry);
});
// lakes and rivers, joined by name
const names = p => { const n = [p.name_en || p.name, p.name_fr, p.name_es, p.name_ar].map(x => x || ''); for (let i = 1; i < 4; i++) if (n[i] === n[0]) n[i] = ''; return n; };
ms(`${NE}/ne_10m_lakes.geojson`, '-filter', '!!name && scalerank<=6', '-simplify', 'weighted', '35%', 'keep-shapes', '-o', `${TMP}/lakes.json`, 'format=geojson', 'precision=0.001');
read(`${TMP}/lakes.json`).features.forEach((f, i) => f.geometry && add('lake', `W${i}`, names(f.properties), [f.properties.name, f.properties.name_alt].filter(Boolean).join('|'), /reservoir/i.test(f.properties.featurecla) ? 'Reservoir' : 'Lake', 44 - f.properties.scalerank * 3, f.geometry));
ms(`${NE}/ne_10m_rivers_lake_centerlines.geojson`, '-filter', '!!name && scalerank<=8', '-dissolve', 'rivernum', 'copy-fields=name,name_en,name_fr,name_es,name_ar,name_alt,scalerank', '-simplify', 'weighted', '35%', '-o', `${TMP}/rivers.json`, 'format=geojson', 'precision=0.001');
// the river file only has local names, so the best known rivers get theirs here: English, French, Arabic
const RIVER = { Nile: ['Nile', 'Nil', 'النيل'], 'White Nile': ['White Nile', 'Nil Blanc', 'النيل الأبيض'], 'Blue Nile': ['Blue Nile', 'Nil Bleu', 'النيل الأزرق'], Rhein: ['Rhine', 'Rhin', 'الراين'], Danube: ['Danube', '', 'الدانوب'], Seine: ['Seine', '', 'السين'], Thames: ['Thames', 'Tamise', 'التايمز'], Niger: ['Niger', '', 'النيجر'], Congo: ['Congo', '', 'الكونغو'], Amazonas: ['Amazon', 'Amazone', 'الأمازون'], Mississippi: ['Mississippi', '', 'الميسيسيبي'], Volga: ['Volga', '', 'الفولغا'], Ganges: ['Ganges', 'Gange', 'الغانج'], Indus: ['Indus', '', 'السند'], Mekong: ['Mekong', 'Mékong', 'الميكونغ'], Euphrates: ['Euphrates', 'Euphrate', 'الفرات'], Tigris: ['Tigris', 'Tigre', 'دجلة'], Yangtze: ['Yangtze', '', 'اليانغتسي'], Zambezi: ['Zambezi', 'Zambèze', 'الزمبيزي'], Tajo: ['Tagus', 'Tage', 'التاجة'] }, river = p => { const k = RIVER[p.name] ?? RIVER[p.name_en]; return k ? [k[0], k[1], '', k[2]] : names(p); };
read(`${TMP}/rivers.json`).features.forEach((f, i) => f.geometry && add('river', `R${i}`, river(f.properties), [f.properties.name, f.properties.name_alt].filter(Boolean).join('|'), 'River', 46 - f.properties.scalerank * 3, f.geometry));
// continents
ms(`${NE}/ne_50m_admin_0_countries.geojson`, '-dissolve', 'CONTINENT', '-filter', '!/Seven/.test(CONTINENT)', '-simplify', 'weighted', '40%', 'keep-shapes', '-o', `${TMP}/cont.json`, 'format=geojson', 'precision=0.001');
const C = { Africa: ['Afrique', 'África', 'أفريقيا', 'ⵜⴰⴼⵔⵉⵇⵜ', [-18, -35, 52, 38]], Asia: ['Asie', '', 'آسيا', '', [26, -11, 150, 77]], Europe: ['', 'Europa', 'أوروبا', '', [-25, 34, 60, 72]], 'North America': ['Amérique du Nord', 'América del Norte', 'أمريكا الشمالية', '', [-168, 7, -52, 83]], 'South America': ['Amérique du Sud', 'América del Sur', 'أمريكا الجنوبية', '', [-82, -56, -34, 13]], Oceania: ['Océanie', 'Oceanía', 'أوقيانوسيا', '', [112, -48, 180, 0]], Antarctica: ['Antarctique', 'Antártida', 'القارة القطبية الجنوبية', '', [-180, -85, 180, -63]] };
read(`${TMP}/cont.json`).features.forEach(f => { const n = f.properties.CONTINENT, c = C[n]; if (c) add('continent', `C-${n.replace(' ', '')}`, [n, c[0], c[1], c[2], c[3]], '', 'Continent', 90, f.geometry, c[4]); });

fs.writeFileSync(`${TMP}/more.json`, JSON.stringify({ type: 'FeatureCollection', features: feats })); ms(`${TMP}/more.json`, '-o', `${OUT}/more.topo.json`, 'format=topojson', 'quantization=200000'); fs.writeFileSync(`${OUT}/more.json`, JSON.stringify(rows)); console.log(rows.length, 'places');
