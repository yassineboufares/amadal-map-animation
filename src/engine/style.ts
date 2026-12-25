import type { StyleSpecification, LayerSpecification, SourceSpecification } from 'maplibre-gl';
import type { Region } from './pack';
import { world } from './places';
import { deco } from './paper';
import type { Grade, Labels, Look, MapColor, StyleId } from './types';

export const STYLES: { id: StyleId; name: string; note: string; online?: boolean }[] = [
  { id: 'satellite', name: 'Satellite', note: 'Real imagery with shaded relief' },
  { id: 'terrain', name: 'Terrain', note: 'Painted natural colours' },
  { id: 'dark', name: 'Dark', note: 'Navy land with city lights' },
  { id: 'minimal', name: 'Minimal', note: 'Quiet paper map' },
  { id: 'topographic', name: 'Topographic', note: 'Height colours and contours' },
  { id: 'street', name: 'Street', note: 'Roads and names, needs internet', online: true },
  { id: 'political', name: 'Political', note: 'Every country in its own colour' },
  { id: 'paper', name: 'Paper', note: 'Ink on parchment, coast lines and drawn mountains' },
  { id: 'brand', name: 'Your colours', note: 'Pick each colour yourself' },
];
export const GRADE: Grade = { brightness: 1, contrast: 1, saturation: 1, sepia: 0 };
export const LABELS: Labels = { country: true, city: true, road: true, size: 1 };
export const COLORS: Record<MapColor, string> = { land: '#22344b', sea: '#0c1826', water: '#17304a', border: '#f5c542', road: '#5d7896', building: '#33485f', label: '#e8edf2' };
/** Ready-made looks. Each one only fills in ordinary settings, so everything stays adjustable. */
export const PRESETS: { id: string; name: string; note: string; look: Partial<Look> }[] = [
  { id: 'satellite', name: 'Cinematic satellite', note: 'Real imagery with shaded relief', look: { style: 'satellite', borders: .22 } },
  { id: 'borders', name: 'Satellite with borders', note: 'Imagery, borders and names', look: { style: 'satellite', borders: .85, labels: { country: true, city: true, road: false, size: 1 } } },
  { id: 'relief', name: '3D terrain', note: 'Natural colours, strong relief', look: { style: 'terrain', relief: 2.4, borders: .2 } },
  { id: 'topographic', name: 'Topographic', note: 'Height colours and contours', look: { style: 'topographic', borders: .4 } },
  { id: 'street', name: 'Street map', note: 'Roads and names, needs internet', look: { style: 'street', borders: .4 } },
  { id: 'political', name: 'Political map', note: 'Every country in its own colour', look: { style: 'political', borders: .9, relief: .6, labels: { country: true, city: false, road: false, size: 1.1 } } },
  { id: 'minimal', name: 'Minimal white', note: 'Quiet paper map', look: { style: 'minimal', borders: .5, relief: .8 } },
  { id: 'dark', name: 'Minimal dark', note: 'Navy land with city lights', look: { style: 'dark', borders: .35 } },
  { id: 'historical', name: 'Historical atlas', note: 'Flat parchment, ink coast and drawn mountains', look: { style: 'paper', flat: true, colors: { land: '#ecdcb4', sea: '#cdbd93', water: '#8a6a45', border: '#7a5533' }, deco: deco(), borders: 0, relief: 0, clouds: 0, atmosphere: 0, stars: false, sun: false, vignette: 0 } },
  { id: 'manuscript', name: 'Arabic manuscript', note: 'Warm vellum, red and blue ink, leaf border', look: { style: 'paper', flat: true, colors: { land: '#f1e2bd', sea: '#9db7b2', water: '#2f6f86', border: '#a33b23' }, deco: deco({ frame: 'manuscript', ink: '#2d2417', accent: '#a5321d', grain: .75 }), borders: 0, relief: 0, clouds: 0, atmosphere: 0, stars: false, sun: false, vignette: 0 } },
  { id: 'zellige', name: 'Moroccan zellige', note: 'Cream map inside a frame of star tiles', look: { style: 'paper', flat: true, colors: { land: '#f4ead2', sea: '#2b7a78', water: '#1f6b63', border: '#9c3d22' }, deco: deco({ frame: 'zellige', ink: '#173f45', accent: '#b5452c', grain: .35, hills: .8 }), borders: 0, relief: 0, clouds: 0, atmosphere: 0, stars: false, sun: false, vignette: 0 } },
  { id: 'atlas', name: 'Vintage atlas', note: 'Tinted countries on old school paper', look: { style: 'political', flat: true, borders: .8, relief: 0, grade: { brightness: 1, contrast: .94, saturation: .62, sepia: .38 }, deco: deco({ hills: 0, dunes: 0, compass: false, grain: .5, ink: '#5a4632' }), labels: { country: true, city: false, road: false, size: 1.05 }, clouds: 0, atmosphere: 0, stars: false, sun: false, vignette: 0 } },
  { id: 'military', name: 'Military chart', note: 'Muted green heights, contours and a grid', look: { style: 'topographic', flat: true, borders: .7, relief: 0, grade: { brightness: .8, contrast: 1.12, saturation: .42, sepia: .3 }, deco: deco({ hills: 0, dunes: 0, compass: true, grain: .3, ink: '#20271c', accent: '#8f2c1d', frame: 'atlas' }), clouds: 0, atmosphere: 0, stars: false, sun: false, vignette: 0 } },
  { id: 'physical', name: 'Physical map', note: 'Natural colours, lying flat', look: { style: 'terrain', flat: true, borders: .3, relief: 0, clouds: 0, atmosphere: 0, stars: false, sun: false, vignette: .1 } },
  { id: 'vintage', name: 'Vintage documentary', note: 'Faded paper and ink', look: { style: 'terrain', borders: .75, grade: { brightness: 1.05, contrast: .92, saturation: .5, sepia: .6 }, vignette: .55, clouds: 0 } },
  { id: 'night', name: 'Night Earth', note: 'City lights in the dark', look: { style: 'dark', borders: .12, grade: { brightness: .8, contrast: 1.3, saturation: 1.15, sepia: 0 }, atmosphere: 1.2, clouds: 0, vignette: .4 } },
  { id: 'mono', name: 'Monochrome', note: 'Black and white imagery', look: { style: 'satellite', borders: .3, grade: { brightness: 1.02, contrast: 1.18, saturation: 0, sepia: 0 } } },
  { id: 'brand', name: 'Your colours', note: 'Pick each colour yourself', look: { style: 'brand', borders: .6, relief: .8, roads: .7, colors: { ...COLORS }, labels: { country: true, city: true, road: false, size: 1 } } },
];
export const withPreset = (l: Look, id: string): Look => { const p = PRESETS.find(x => x.id === id)!; return { ...l, grade: undefined, colors: undefined, labels: undefined, roads: undefined, flat: undefined, deco: undefined, ...(l.flat ? { atmosphere: 1, stars: true, sun: true } : {}), vignette: .25, relief: 1.4, ...structuredClone(p.look), preset: id }; };
export const gradeCss = (g?: Grade) => !g ? 'none' : `brightness(${g.brightness}) contrast(${g.contrast}) saturate(${g.saturation}) sepia(${g.sepia})`;
/** Scales the sizes inside a style value, whatever way it is written. */
export function scaled(v: any, k: number): any {
  if (typeof v === 'number') return v * k; if (v?.stops) return { ...v, stops: v.stops.map(([z, n]: any) => [z, scaled(n, k)]) }; if (!Array.isArray(v)) return v;
  if (v[0] === 'interpolate') return v.map((x, i) => i > 2 && i % 2 === 0 ? scaled(x, k) : x); if (v[0] === 'step') return v.map((x, i) => i > 1 && i % 2 === 0 ? scaled(x, k) : x);
  if (v[0] === 'case') return v.map((x, i) => i > 0 && (i % 2 === 0 || i === v.length - 1) ? scaled(x, k) : x); if (v[0] === 'match') return v.map((x, i) => i > 2 && (i % 2 === 1 || i === v.length - 1) ? scaled(x, k) : x); return ['*', k, v];
}
const empty = { type: 'geojson', data: { type: 'FeatureCollection', features: [] } } as SourceSpecification;
export const HD_ZOOM = 5.4;

/** One style holds every look; switching only shows and hides groups, so it is instant. */
export function buildStyle(regions: Region[]): StyleSpecification {
  const w = world(), geo = (d: any) => ({ type: 'geojson', data: d, tolerance: .2 } as SourceSpecification), raster = (set: string, max: number) => ({ type: 'raster', tiles: [`pack://${set}/{z}/{x}/{y}`], tileSize: 512, maxzoom: max } as SourceSpecification);
  const layers: LayerSpecification[] = [
    { id: 'g:base', type: 'background', paint: { 'background-color': '#0b1624' } },
    { id: 'satellite:pack', type: 'raster', source: 'sat', paint: { 'raster-fade-duration': 0, 'raster-contrast': .06, 'raster-saturation': .08 } },
    ...regions.map(r => ({ id: `satellite:region-${r.name}`, type: 'raster', source: `region-${r.name}`, minzoom: 5, paint: { 'raster-fade-duration': 0, 'raster-contrast': .06, 'raster-saturation': .08, 'raster-opacity': ['interpolate', ['linear'], ['zoom'], 5, 0, 6.2, 1] } }) as LayerSpecification),
    { id: 'satellite:hd', type: 'raster', source: 'hd', minzoom: 4, paint: { 'raster-fade-duration': 0, 'raster-contrast': 0, 'raster-saturation': -.05, 'raster-opacity': ['interpolate', ['linear'], ['zoom'], 4.4, 0, HD_ZOOM, 1] } },
    { id: 'terrain:pack', type: 'raster', source: 'ter', paint: { 'raster-fade-duration': 0, 'raster-saturation': .12, 'raster-contrast': .08 } },
    { id: 'terrain:shade', type: 'hillshade', source: 'dem', minzoom: 5, paint: { 'hillshade-exaggeration': ['interpolate', ['linear'], ['zoom'], 5, 0, 7.5, .45], 'hillshade-shadow-color': '#4a3f36', 'hillshade-highlight-color': '#fff8e8', 'hillshade-accent-color': '#6b5a48' } },
    { id: 'dark:land', type: 'fill', source: 'land', paint: { 'fill-color': '#1a2d45', 'fill-antialias': false } },
    { id: 'dark:shade', type: 'hillshade', source: 'dem', paint: { 'hillshade-exaggeration': .5, 'hillshade-shadow-color': '#08111d', 'hillshade-highlight-color': '#3d5a7c', 'hillshade-accent-color': '#0c1826' } },
    { id: 'dark:lakes', type: 'fill', source: 'lakes', paint: { 'fill-color': '#0b1624' } },
    { id: 'dark:night', type: 'raster', source: 'night', paint: { 'raster-fade-duration': 0, 'raster-opacity': ['interpolate', ['linear'], ['zoom'], 3, 1, 7, .35] } },
    { id: 'minimal:sea', type: 'background', paint: { 'background-color': '#cfdbe2' } },
    { id: 'minimal:land', type: 'fill', source: 'land', paint: { 'fill-color': '#f3f1ea', 'fill-antialias': false } },
    { id: 'minimal:shade', type: 'hillshade', source: 'dem', paint: { 'hillshade-exaggeration': .22, 'hillshade-shadow-color': '#9aa3a8', 'hillshade-highlight-color': '#ffffff', 'hillshade-accent-color': '#c9cbc6' } },
    { id: 'minimal:lakes', type: 'fill', source: 'lakes', paint: { 'fill-color': '#cfdbe2' } },
    { id: 'minimal:rivers', type: 'line', source: 'rivers', paint: { 'line-color': '#b4c8d3', 'line-width': 1 } },
    { id: 'topographic:tint', type: 'color-relief', source: 'dem', paint: { 'color-relief-color': ['interpolate', ['linear'], ['elevation'], -7000, '#5b8fb0', -3000, '#7fb0cb', -200, '#a9cfde', -1, '#c6e0e8', 0, '#8fb38a', 200, '#b3c795', 600, '#dcd6a0', 1200, '#dcb67c', 2000, '#c08c5f', 3000, '#a67660', 4200, '#d9cfc9', 5500, '#ffffff'] } } as LayerSpecification,
    { id: 'topographic:shade', type: 'hillshade', source: 'dem', paint: { 'hillshade-exaggeration': .42, 'hillshade-shadow-color': '#5a4a3a', 'hillshade-highlight-color': '#ffffff', 'hillshade-accent-color': '#8b7a63' } },
    { id: 'topographic:lines', type: 'raster', source: 'contour', minzoom: 3, paint: { 'raster-fade-duration': 0, 'raster-opacity': .75 } },
    { id: 'topographic:rivers', type: 'line', source: 'rivers', paint: { 'line-color': '#4f8fb3', 'line-width': 1.2 } },
    { id: 'political:sea', type: 'background', paint: { 'background-color': '#b9d3e0' } },
    { id: 'political:land', type: 'fill', source: 'land', paint: { 'fill-color': ['match', ['get', 'c'], 0, '#f2d9a0', 1, '#e8b7a0', 2, '#bcd3a6', 3, '#d6c1dd', 4, '#f0c9b8', 5, '#a9cfc8', '#e6dcc0'], 'fill-antialias': false } },
    { id: 'political:shade', type: 'hillshade', source: 'dem', paint: { 'hillshade-exaggeration': .18, 'hillshade-shadow-color': '#7d7466', 'hillshade-highlight-color': '#ffffff', 'hillshade-accent-color': '#b3a994' } },
    { id: 'political:lakes', type: 'fill', source: 'lakes', paint: { 'fill-color': '#b9d3e0' } },
    { id: 'paper:sea', type: 'background', paint: { 'background-color': '#cdbd93' } },
    { id: 'paper:waves', type: 'raster', source: 'waves', paint: { 'raster-fade-duration': 0, 'raster-opacity': .85 } },
    { id: 'paper:land', type: 'fill', source: 'land', paint: { 'fill-color': '#ecdcb4', 'fill-antialias': false } },
    { id: 'paper:shade', type: 'hillshade', source: 'dem', paint: { 'hillshade-exaggeration': .26, 'hillshade-shadow-color': '#8a6236', 'hillshade-highlight-color': '#fff6dc', 'hillshade-accent-color': '#b48a55' } },
    { id: 'paper:lakes', type: 'fill', source: 'lakes', paint: { 'fill-color': '#cdbd93', 'fill-outline-color': '#7a5533' } },
    { id: 'paper:rivers', type: 'line', source: 'rivers', paint: { 'line-color': '#8a6a45', 'line-width': 1.5, 'line-opacity': .7 } },
    { id: 'paper:coast', type: 'line', source: 'lines', filter: ['==', ['get', 'kind'], 'coast'], layout: { 'line-join': 'round' }, paint: { 'line-color': '#4a3220', 'line-width': 2.2 } },
    { id: 'brand:sea', type: 'background', paint: { 'background-color': COLORS.sea } },
    { id: 'brand:land', type: 'fill', source: 'land', paint: { 'fill-color': COLORS.land, 'fill-antialias': false } },
    { id: 'brand:shade', type: 'hillshade', source: 'dem', paint: { 'hillshade-exaggeration': .3, 'hillshade-shadow-color': 'rgba(0,0,0,.6)', 'hillshade-highlight-color': 'rgba(255,255,255,.35)', 'hillshade-accent-color': 'rgba(0,0,0,.2)' } },
    { id: 'brand:lakes', type: 'fill', source: 'lakes', paint: { 'fill-color': COLORS.water } },
    { id: 'brand:rivers', type: 'line', source: 'rivers', paint: { 'line-color': COLORS.water, 'line-width': 1.2 } },
    { id: 'b:line', type: 'line', source: 'lines', filter: ['==', ['get', 'kind'], 'border'], layout: { 'line-join': 'round' }, paint: { 'line-color': '#fff', 'line-width': 1 } },
    { id: 'b:coast', type: 'line', source: 'lines', filter: ['==', ['get', 'kind'], 'coast'], paint: { 'line-color': '#fff', 'line-width': .8 } },
    { id: 'g:clouds', type: 'raster', source: 'clouds', maxzoom: 7, paint: { 'raster-fade-duration': 0 } },
  ];
  return {
    version: 8, projection: { type: 'globe' }, layers, transition: { duration: 0, delay: 0 },
    glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
    sources: {
      ...Object.fromEntries(regions.map(r => [`region-${r.name}`, { type: 'raster', tiles: [`pack://region-${r.name}/{z}/{x}/{y}`], tileSize: 512, minzoom: r.minzoom, maxzoom: r.maxzoom, bounds: r.bounds } as SourceSpecification])),
      sat: raster('satellite', 5), ter: raster('terrain', 4), clouds: raster('clouds', 3), night: raster('night', 3),
      hd: { type: 'raster', tiles: ['hd://{z}/{x}/{y}'], tileSize: 256, maxzoom: 14 },
      dem: { type: 'raster-dem', tiles: ['dem://{z}/{x}/{y}'], tileSize: 256, maxzoom: 12, encoding: 'terrarium' },
      relief: { type: 'raster-dem', tiles: ['dem://{z}/{x}/{y}'], tileSize: 256, maxzoom: 12, encoding: 'terrarium' },
      waves: { type: 'raster', tiles: ['waves://{z}/{x}/{y}'], tileSize: 512, maxzoom: 9 },
      contour: { type: 'raster', tiles: ['contour://{z}/{x}/{y}'], tileSize: 512, maxzoom: 12 },
      land: geo(w.land), lines: geo(w.lines), lakes: geo(w.water!.lakes), rivers: geo(w.water!.rivers), empty,
    },
  };
}
export const BORDER_COLOR: Record<StyleId, string> = { satellite: '#ffffff', terrain: '#5b4a3c', dark: '#6fa8cf', minimal: '#8b98a2', topographic: '#4d3b2c', street: '#7a6a8a', political: '#7d6f5e', paper: '#7a5533', brand: COLORS.border };

/** Credit lines for what a scene actually shows. */
export function credits(looks: Look[], hd: boolean, extra: { regions: boolean; roads?: boolean }) {
  const has = (s: StyleId) => looks.some(l => l.style === s), out: string[] = [];
  if (has('satellite')) out.push('NASA Blue Marble');
  if (has('satellite') && !hd) out.push('Contains modified Copernicus Sentinel data 2021 to 2023'); if (has('satellite') && hd) out.push('Sentinel-2 cloudless by EOX IT Services GmbH (contains modified Copernicus Sentinel data 2016)');
  if (looks.some(l => l.style !== 'street')) out.push('Natural Earth');
  if (looks.some(l => l.relief > 0 || l.style !== 'street')) out.push('Terrain Tiles (Mapzen, SRTM, GMTED2010, ETOPO1)');
  const live = looks.some(l => l.style === 'street' || l.buildings || l.labels || l.roads);
  if (live || extra.regions || extra.roads) out.push('© OpenStreetMap contributors'); if (live || extra.roads) out.push('OpenFreeMap © OpenMapTiles');
  return out;
}
