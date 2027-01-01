/* Which templates are stories of their own, and which are another look, camera, effect, data or vehicle for one of them. Nothing is taken out: a variation is found inside its template, in its own collection, and by searching. */
import type { Collection } from './kit';
export type Kind = 'style' | 'effect' | 'camera' | 'data' | 'transport' | 'telling';
export const KINDS: [Kind, string, string][] = [['style', 'Map style', 'The same story on another map'], ['effect', 'Visual effect', 'The same story, drawn in another way'], ['camera', 'Camera movement', 'The same story, filmed in another way'], ['data', 'Kind of data', 'The same picture for other facts'], ['transport', 'Transport', 'The same journey by other means'], ['telling', 'Another telling', 'A related story with its own course']];
/** Core templates whose name says what they do rather than how they look. Their first name stays as the name of their own look. */
export const CORE: Record<string, { name: string; note: string; col?: Collection }> = {
  country: { name: 'Country reveal', note: 'The map, the approach, the border, the colour, the name, and a still last picture' },
  'c-magnet': { name: 'Country formation', note: 'The land is put together from its pieces: magnetic, particles or puzzle' },
  'c-ink': { name: 'Country on paper', note: 'The land appears on a sheet: ink, watercolour, printing, an unfolding map' },
  'c-contour': { name: 'Land in relief', note: 'Real heights become a model: contours, walls, a cross section, raking light' },
  'c-net': { name: 'Towns of a country', note: 'From the capital outwards, towns light up and join' },
  'c-provinces': { name: 'Region by region', note: 'Every real region is set down, from the capital to the edges, while they are counted' },
  earth: { name: 'From space to a place', note: 'From the globe to one place, its land lit up on the way' },
  terrain: { name: 'Landscape flight', note: 'Low over mountains, along a coast or around a summit' },
  history: { name: 'Historical journey', note: 'A caravan, a sailing ship or an expedition on a flat paper map' },
  'h-expand': { name: 'Empire expansion', note: 'A land grows from state to state, each with its date' },
  'h-battle': { name: 'Battle and campaign', note: 'Two sides, the ground, the movements and the outcome, told broadly' },
  'h-front': { name: 'Front line', note: 'A line between two sides goes forward, holds and is pushed back' },
  'h-before': { name: 'Then and now', note: 'A land as it was, and the same frame today' },
  'h-rise': { name: 'Cities through time', note: 'Cities are founded one by one, grow and find each other' },
  'd-mystery': { name: 'Mystery location', note: 'A place without a name. The clues gather, then it is told' },
  'd-photo': { name: 'Picture from a place', note: 'Your photograph, archive or footage comes out of the map where it was taken' },
  'd-callout': { name: 'Facts about a place', note: 'A line from the exact place to a panel of facts' },
  'g-conflict': { name: 'Conflict and influence zones', note: 'Affected regions as calm hatching over years, never live' },
  'g-alliance': { name: 'Alliances and connections', note: 'Members light up together and are tied to each other' },
  'g-chokepoint': { name: 'Straits and sea borders', note: 'A narrow passage, its width, and the trade that goes through' },
  'n-population': { name: 'Values by country', note: 'Darker means more, with the total counting up: population, wealth, shares, your own table' },
  'n-columns': { name: 'Values by city', note: 'Columns stand up on the map itself, seen from the side' },
  road: { name: 'Ground journey', note: 'On real roads: car, bicycle, on foot or by train' },
  route: { name: 'Flight between two cities', note: 'Leave one city, follow the plane, land in the next' },
  't-sea': { name: 'Sea route', note: 'A ship on a nautical chart, with a wake and depth of blue' },
  multi: { name: 'Multi-stop journey', note: 'From stop to stop, with dates, photos or several vehicles' },
  't-distance': { name: 'Distance travelled', note: 'The way grows and one large number counts every kilometre' },
};
/** Every variation with the template it belongs to. */
export const VARY: Record<string, [string, Kind]> = {
  'c-ride': ['country', 'camera'], 'c-sat': ['country', 'camera'], docu: ['country', 'style'], 'c-negative': ['country', 'style'], 'c-grid': ['country', 'style'], 'e-atlas': ['country', 'style'], 'c-neon': ['country', 'effect'], 'c-sew': ['country', 'effect'], 'c-quake': ['country', 'effect'], 'c-depth': ['country', 'effect'], 'c-flag': ['country', 'effect'], 'c-coast': ['country', 'effect'], 'd-island': ['country', 'telling'],
  'c-swarm': ['c-magnet', 'effect'], 'c-puzzle': ['c-magnet', 'effect'], 'c-water': ['c-ink', 'style'], 'c-print': ['c-ink', 'style'], 'c-peel': ['c-ink', 'effect'], 'c-fold': ['c-ink', 'effect'],
  'c-solid': ['c-contour', 'effect'], 'c-section': ['c-contour', 'data'], 'c-sun': ['c-contour', 'effect'], 'e-overhead': ['c-net', 'camera'],
  'e-altitude': ['earth', 'camera'], 'e-horizon': ['earth', 'camera'], 'e-reverse': ['earth', 'camera'], 'e-context': ['e-scales', 'camera'], 'd-mountain': ['terrain', 'effect'], 'e-orbit': ['terrain', 'camera'], 'e-iso': ['terrain', 'camera'], 'e-coast': ['terrain', 'camera'], 'e-pan': ['terrain', 'camera'], 'e-match': ['e-dual', 'camera'],
  'h-collapse': ['h-expand', 'telling'], 'h-faith': ['h-expand', 'data'], 'h-tongue': ['h-expand', 'data'], 'h-division': ['h-expand', 'telling'], 'h-colonial': ['h-expand', 'telling'], 'h-cities': ['h-rise', 'style'], 'h-capitals': ['h-rise', 'telling'], 'h-town': ['h-rise', 'telling'], 'h-siege': ['h-battle', 'telling'], 'g-movement': ['h-battle', 'telling'], 'h-encircle': ['h-battle', 'telling'], 'h-feint': ['h-battle', 'telling'], 'h-parting': ['h-migration', 'telling'], 'h-voyage': ['history', 'transport'], 'h-diary': ['history', 'telling'], 'h-modern': ['h-before', 'style'],
  'd-search': ['d-mystery', 'telling'], 'd-village': ['d-mystery', 'telling'], 'd-archive': ['d-photo', 'style'], 'h-discovery': ['d-photo', 'telling'], 'd-footage': ['d-photo', 'data'], 'd-satellite': ['d-callout', 'camera'],
  'g-influence': ['g-conflict', 'telling'], 'g-maritime': ['g-chokepoint', 'data'], 'g-network': ['g-alliance', 'telling'], 'g-isolation': ['g-distance', 'telling'],
  'n-gdp': ['n-population', 'data'], 'n-percent': ['n-population', 'data'], 'n-counters': ['n-population', 'style'], 'n-bubbles': ['n-columns', 'style'],
  't-bike': ['road', 'transport'], street: ['road', 'transport'], 't-rail': ['road', 'transport'], 't-trace': ['road', 'style'], 't-segments': ['multi', 'style'], 't-timeline': ['multi', 'data'], 't-stops': ['multi', 'telling'], 't-multi': ['multi', 'transport'], 't-remaining': ['t-distance', 'style'],
};
/** The core template something belongs to. A core template belongs to itself. */
export const coreOf = (id: string) => VARY[id]?.[0] ?? id;
export const kindOf = (id: string): Kind | undefined => VARY[id]?.[1];
export const isCore = (id: string) => !VARY[id];
/** All ways to tell one story, its own first. */
export const familyOf = (id: string): string[] => { const c = coreOf(id); return [c, ...Object.keys(VARY).filter(v => VARY[v][0] === c)]; };
/** Hides variations whose core template is in the list. One that stands alone there stays: hiding it would lose it. */
export function lean<T extends { id: string }>(l: T[], on: boolean): T[] { if (!on) return l; const have = new Set(l.map(t => t.id)), seen = new Set<string>(); return l.filter(t => { const c = coreOf(t.id); if (t.id !== c && (have.has(c) || seen.has(c))) return false; seen.add(c); return true; }); }
