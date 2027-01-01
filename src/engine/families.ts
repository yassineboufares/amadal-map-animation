/* What every animation really is: its family, the mechanism behind it, how it moves and what it costs. The library groups and filters by this, the composer picks by it, and the development report looks for doubles with it.
   Two entries with the same family and mechanism are variations of one another. The first one listed leads, the others are offered as its variations. */
import { PRESETS, fxKind, type Cat } from './fx';
import { TRANS } from './mix';
import { KINDS } from './motion';
export type Weight = 'light' | 'medium' | 'heavy';
export interface Facts { key: string; id: string; cat: Cat; name: string; note: string; family: string; mechanism: string; /** How it moves. */ motion: string; /** What it acts on. */ space: string; dur: number; weight: Weight; deterministic: true; editable: string[]; /** The entry it is a variation of. */ of?: string; variations: string[] }
/** family | mechanism | motion | acts on | weight : ids, the leading one first */
const TABLE = `
Slide|moves in a straight line|linear|text|light: text:t-up text:t-down text:t-left text:t-right
Slide|unfolds letter by letter|linear|letters|light: text:t-accordion text:t-track
Slide|rises out of an edge|linear|lines|light: text:t-lines text:t-underline text:t-editorial
Slide|halves meet|linear|text|light: text:t-split
Wipe|straight edge uncovers|linear|area|light: fill:h-wipe text:t-mask marker:m-side
Wipe|strips open|linear|area|light: fill:h-mask fill:f-curtain text:t-shutters text:t-unfold
Wipe|beam passes|linear|area|medium: fill:f-scan border:b-scan
Wipe|level rises|linear|area|light: fill:h-fill text:t-liquid
Wipe|rises with the land|by height|terrain|medium: fill:f-terrain fill:f-bands
Mask|flag cloth|still|area|medium: fill:f-flag
Mask|real imagery shows through|still|area|heavy: fill:f-sat
Mask|the rest is cut away|still|surroundings|medium: focus:o-negative focus:o-cut focus:o-iris
Fade|appears softly|none|whole|light: text:t-fade fill:h-fade marker:m-fade
Fade|comes into focus|none|whole|medium: text:t-blur
Radial|grows from a point|outwards|area|light: fill:f-radial fill:h-center fill:f-inward
Radial|flows round obstacles|outwards|area|medium: fill:f-spread
Radial|rings cross|outwards|area|medium: fill:f-wave marker:m-rings marker:m-ripple
Radial|beam turns|round|area|light: fill:h-radar marker:m-radar
Radial|winds outwards|round|area|light: fill:f-spiral
Tiles|tiles open|stepwise|area|medium: fill:f-grid fill:f-mosaic
Tiles|printed dots grow|stepwise|area|medium: fill:f-dots
Tiles|region after region|stepwise|area|medium: fill:h-parts
Material|wet pigment|outwards|area|heavy: fill:f-water fill:f-ink
Material|strokes are laid down|along strokes|area|medium: fill:f-brush fill:f-hatch
Material|colours drift|flowing|area|light: fill:h-gradient
Pulse|swells and rests|beating|whole|light: fill:h-pulse marker:m-breathe marker:m-glow
Pulse|outline travels outwards|outwards|border|light: border:b-echo
Glow|light switches on|flicker|border|light: border:h-neon border:b-glowup
Glow|light runs along|along the line|border|light: border:b-runner
Glow|light crosses|linear|surface|light: fill:h-shine text:t-gleam
Glow|sparks|flicker|border|medium: border:b-electric
Scale|lands from large|towards you|whole|light: text:t-scale text:t-slam text:t-stamp
Scale|springs open|elastic|whole|light: text:t-pop fill:h-pop marker:m-pop marker:m-elastic
Scale|enlarged by a lens|towards you|area|medium: focus:o-lens
Border Draw|a pen follows the line|along the line|border|light: border:b-trace border:b-dual border:b-multi border:b-ink
Border Draw|dashes keep moving|along the line|border|light: border:b-ants border:b-twin
Border Draw|dots and blocks|along the line|border|light: border:b-beads border:b-ribbon
Border Draw|pieces lock together|gathering|border|medium: border:b-gather
Border Draw|another shape becomes the border|morph|border|medium: border:b-circle border:b-survey
Text Reveal|typed|stepwise|letters|light: text:t-type
Text Reveal|rise one by one|stepwise|letters|light: text:t-chars text:t-words
Text Reveal|letters turn up|tilting|letters|light: text:t-flip
Text Reveal|written by hand|along strokes|letters|medium: text:t-write text:t-engrave
Text Reveal|signs settle|stepwise|letters|light: text:t-scramble text:t-coords
Text Reveal|wheels turn|round|letters|light: text:t-roll text:t-wheels
Text Reveal|numbers run|counting|letters|light: text:t-count
Text Reveal|pieces find their place|gathering|letters|medium: text:t-scatter text:t-assemble
Text Reveal|each word its own way|kinetic|words|light: text:t-kinetic
Text Reveal|bent line|along a curve|text|medium: text:t-curve text:t-river text:t-wave
Text Reveal|broken signal|flicker|text|medium: text:t-glitch
Text Reveal|on a drawn shape|linear|text|light: text:t-marker text:t-third
Text Reveal|line to the place|along the line|text|light: text:t-callout marker:m-callout
Text Reveal|lies on the ground|with the map|ground|medium: text:t-surface
Text Reveal|outlines close in|inwards|letters|medium: text:t-rings
Marker Reveal|falls and settles|falling|point|light: marker:m-drop marker:m-bounce marker:m-sequence
Marker Reveal|hovers|floating|point|light: marker:m-float
Marker Reveal|corners close in|inwards|point|light: marker:m-lock focus:o-frame
Focus|the rest steps back|none|surroundings|light: focus:h-focus focus:o-desat focus:o-mono
Focus|the rest loses detail|none|surroundings|heavy: focus:o-blur focus:o-pixels
Focus|beam of light|round|surroundings|medium: focus:o-spot
Relief|lifts off the map|upwards|area|medium: focus:o-lift fill:h-block
Relief|layers of paper|in depth|surroundings|medium: focus:o-layers
Relief|glass pane|shimmering|area|heavy: focus:o-glass
Camera|closer|towards you|camera|light: camera:push camera:snap camera:docpush
Camera|away|away from you|camera|light: camera:pull camera:reveal camera:cityland
Camera|dives to a place|diving|camera|medium: camera:deep camera:stages
Camera|falls out of an orbit|diving|camera|medium: camera:orbital camera:spiral
Camera|circles a place|round|camera|medium: camera:orbit camera:arc
Camera|slides sideways|linear|camera|light: camera:pan camera:drift camera:mapslide
Camera|follows what happens|forwards|camera|medium: camera:event
Camera|glides over the land|forwards|camera|medium: camera:flyover camera:low camera:weave
Camera|tips the view|tilting|camera|medium: camera:tilt camera:horizon camera:overhead
Camera|climbs|upwards|camera|medium: camera:crane camera:mountain
Camera|crosses the map|arc|camera|medium: camera:travel camera:crossing
Camera|goes round the globe|round|camera|light: camera:spin camera:satpass
Camera|stays with a traveller|following|camera|medium: camera:follow camera:chase camera:bird
Camera|runs along a line|along the line|camera|medium: camera:border camera:path
Camera|changes the lens|in depth|camera|light: camera:dolly
Camera|leans into a curve|banking|camera|medium: camera:bank
Camera|turns to look|turning|camera|light: camera:lookback camera:whiplook
Camera|held by hand|uneven|camera|light: camera:hand
Camera|stands still|none|camera|light: camera:hold
Camera|backs away and turns|away from you|camera|medium: camera:reverse
Route|line is drawn|along the line|line|light: route:r-draw route:r-doc route:r-double route:r-dash
Route|light on the line|along the line|line|light: route:r-glow route:r-pulse route:r-comet
Route|melts behind|along the line|line|light: route:r-fade
Route|the ground is built|along the line|ground|medium: route:y-road route:y-rail
Route|marks are left|stepwise|ground|light: route:y-steps route:y-miles route:y-stitch flight:w-ticks
Route|painted|along strokes|line|medium: route:y-brush route:y-chevrons
Route|a straight line bends|morph|line|medium: route:y-morph
Route|traces in air and water|behind|traveller|medium: route:y-wake route:y-dust flight:w-contrail
Route|several travellers|following|traveller|medium: route:y-convoy flight:w-formation
Flight|arc through the air|arc|traveller|light: flight:r-classic flight:r-arc flight:r-takeoff flight:r-paper flight:w-runway
Flight|changes its speed|speeding|traveller|light: flight:r-ramp flight:r-elastic
Flight|shows its height|arc|air|medium: flight:w-stems flight:w-gates
Flight|full loop|round|traveller|light: flight:w-loop
Flight|one to many|outwards|line|light: flight:w-fan
Flight|signals at both ends|outwards|point|light: flight:r-radar
Procession|people and animals walk|walking|traveller|medium: history:e-caravan history:e-riders history:e-onfoot history:e-wagons
Procession|sails|sailing|traveller|light: history:e-voyage
History|arrow advances|along the line|ground|medium: history:e-campaign
History|drawn by a pen|along strokes|object|light: history:e-kasbah history:e-minaret history:e-compass history:e-place history:e-inscription
History|pressed into wax|falling|object|light: history:e-seal
History|years run|counting|text|light: history:e-year
History|ink soaks the land|outwards|area|heavy: history:e-realm
Assembly|plates fly together|gathering|area|heavy: mech:x-assemble
Weather|clouds part|outwards|whole|heavy: mech:x-cloudbreak
Print|inks register|stepwise|area|heavy: mech:x-print
Fracture|plates break and settle|breaking|ground|heavy: mech:x-fracture
Relief|rises out of water|upwards|area|heavy: mech:x-emerge
Relief|solid block turns|in depth|area|heavy: mech:x-solid
Peel|sheet is turned back|curling|surface|medium: mech:x-peel
Particles|grains gather|gathering|area|heavy: mech:x-swarm
Light|low sun travels|linear|terrain|heavy: mech:x-raking
Fold|folded map opens|hinging|surface|medium: mech:x-mapfold
Network|cities connect|spreading|inside|medium: mech:x-network
Coast|water draws the shore|along the line|border|medium: mech:x-coastal
Construction|measured and drawn|along the line|border|medium: mech:x-construct
Material|carved in stone|inwards|surface|heavy: mech:x-engrave
Parallax|sheets part in depth|in depth|surroundings|heavy: mech:x-depth
Assembly|provinces land one by one|falling|inside|heavy: mech:x-provinces
Section|cut open to its layers|hinging|terrain|heavy: mech:x-section
Relief|height lines stack up|upwards|terrain|heavy: mech:x-contour
Craft|sewn on|along the line|border|medium: mech:x-sew
Assembly|jigsaw|gathering|area|heavy: mech:x-puzzle
Transition: Mix|one picture melts into the other|none|picture|light: transition:dissolve transition:haze transition:blur
Transition: Mix|through one colour|none|picture|light: transition:dip transition:white transition:doc
Transition: Camera|one move joins both|arc|camera|medium: transition:move transition:earth transition:globe transition:orbit
Transition: Camera|same framing|none|camera|medium: transition:match transition:geo
Transition: Camera|through the ground|towards you|camera|medium: transition:through transition:zoom transition:terrain
Transition: Push|pushed out|linear|picture|light: transition:pan transition:whip transition:route
Transition: Shape|a shape opens|outwards|picture|light: transition:mask transition:shape
Transition: Shape|one border becomes another|morph|border|medium: transition:borders
Transition: Paper|folded|hinging|picture|light: transition:fold
Transition: Paper|turned over|curling|picture|medium: transition:page
Transition: Paper|torn|breaking|picture|medium: transition:tear
Transition: Material|soaks through|outwards|picture|medium: transition:inkspread transition:topo
Transition: Material|printed plate by plate|stepwise|picture|heavy: transition:print
Transition: Material|tiles turn|stepwise|picture|heavy: transition:material
Transition: Object|something passes|linear|picture|medium: transition:flyby transition:clouds
Transition: Object|needle sweeps|round|picture|light: transition:compass
Transition: Object|film runs back|stepwise|picture|medium: transition:timeshift
Transition: Object|flies apart in depth|in depth|picture|heavy: transition:depth`;
interface Row { family: string; mechanism: string; motion: string; space: string; weight: Weight; ids: string[] }
export const ROWS: Row[] = TABLE.trim().split('\n').map(l => { const i = l.lastIndexOf('|'), [family, mechanism, motion, space] = l.slice(0, i).split('|'), [weight, ids] = [l.slice(i + 1).split(':')[0], l.slice(i + 1).slice(l.slice(i + 1).indexOf(':') + 1)]; return { family, mechanism, motion, space, weight: weight.trim() as Weight, ids: ids.trim().split(/\s+/) }; });
const own = new Map(ROWS.flatMap(r => r.ids.map(id => [id, r] as const)));
/** Everything in the library with its facts. */
export const FACTS: Facts[] = [
  ...KINDS.map(k => ({ cat: 'camera' as Cat, id: k.id, name: k.name, note: k.note, dur: k.dur, editable: ['duration', 'easing', 'strength', 'hold', 'overshoot', ...(k.dir ? ['direction'] : []), ...(k.v ? ['values'] : []), ...(k.pos ? ['focus point'] : [])] })),
  ...PRESETS.map(p => { let f: ReturnType<typeof p.fx> = []; try { f = p.fx(undefined); } catch { /* needs an element */ } const k = f.map(x => fxKind(x.k)).filter(Boolean); return { cat: p.cat, id: p.id, name: p.name, note: p.note, dur: Math.max(0, ...f.map(x => x.at + x.dur)), editable: ['duration', 'easing', 'strength', ...new Set(k.flatMap(x => [...(x.dir ? ['direction'] : []), ...(x.colors ? ['colour'] : []), ...(x.ctl ?? []).map(c => c.name.toLowerCase())]))] }; }),
  ...TRANS.filter(t => t.preset).map(t => ({ cat: 'transition' as Cat, id: t.id as string, name: t.name, note: t.note, dur: t.dur, editable: ['duration', 'pace', ...(t.dir ? ['direction'] : []), ...(t.power ? ['strength'] : [])] })),
].map(x => { const key = x.cat + ':' + x.id, r = own.get(key), of = r && r.ids[0] !== key ? r.ids[0] : undefined; return { ...x, key, family: r?.family ?? 'Other', mechanism: r?.mechanism ?? x.name, motion: r?.motion ?? '', space: r?.space ?? '', weight: r?.weight ?? 'medium', deterministic: true as const, of, variations: r && !of ? r.ids.slice(1) : [] }; });
const byKey = new Map(FACTS.map(f => [f.key, f]));
export const factsOf = (key: string) => byKey.get(key);
/** Families in one part of the library, in the order they come. */
export const familiesIn = (cats: Cat[]) => [...new Set(FACTS.filter(f => cats.includes(f.cat)).map(f => f.family))];
