export type LngLat = [number, number];

/** How a keyframe leads into the next one. */
export type Ease =
  | { k: 'bezier'; p: [number, number, number, number] }
  | { k: 'smooth' }   // passes through the key without stopping
  | { k: 'hold' }
  /** Shaped by hand. `o` leaves this key, `i` arrives at the next: [influence 0..1, speed in units per second]. */
  | { k: 'free'; o: [number, number]; i: [number, number] };

/** `br` marks a key whose two handles move on their own. */
export interface Key<V = number> { id: string; t: number; v: V; e: Ease; br?: boolean }
export interface Track<V = number> { base: V; keys: Key<V>[] }
export type NumChannel = 'zoom' | 'bearing' | 'pitch' | 'roll' | 'fov' | 'lng' | 'lat';
export type Channel = 'pos' | NumChannel;
export const CHANNEL_NAME: Record<Channel, string> = { pos: 'Position', lng: 'Longitude', lat: 'Latitude', zoom: 'Zoom', bearing: 'Rotation', pitch: 'Tilt', roll: 'Roll', fov: 'Lens angle' };

export interface CameraTracks {
  pos: Track<LngLat>; zoom: Track; bearing: Track; pitch: Track; roll: Track;
  /** Vertical lens angle in degrees. */
  fov: Track;
  /** When set, longitude and latitude run on their own keyframes and `pos` rests. */
  lng?: Track; lat?: Track;
  /** The route this camera was made for, so it can be remade with it. */
  auto?: string;
  /** Keeps the camera on a moving element. Zoom, tilt and rotation stay on their keyframes. */
  lock?: { id: string; delay: number; smooth: number; turn: number };
  /** Slows sideways movement as the camera gets closer, so targets stay in frame. */
  linkPan: boolean;
}
/** The camera properties that carry keyframes in this scene. */
export const channels = (c: CameraTracks): Channel[] => [...(c.lng && c.lat ? ['lng', 'lat'] as Channel[] : ['pos'] as Channel[]), 'zoom', 'bearing', 'pitch', 'roll', 'fov'];
export interface Cam { lng: number; lat: number; zoom: number; bearing: number; pitch: number; roll: number; fov: number }

export type StyleId = 'satellite' | 'terrain' | 'dark' | 'minimal' | 'topographic' | 'street' | 'political' | 'brand' | 'paper';
export interface Grade { brightness: number; contrast: number; saturation: number; sepia: number }
export type MapColor = 'land' | 'sea' | 'water' | 'border' | 'road' | 'building' | 'label';
export interface Labels { country: boolean; city: boolean; road: boolean; size: number }
export interface Look {
  /** Which ready-made style this came from, for the picker. */
  preset?: string; grade?: Grade; colors?: Partial<Record<MapColor, string>>; labels?: Labels; roads?: number;
  style: StyleId; borders: number; relief: number; clouds: number; atmosphere: number;
  stars: boolean; sun: boolean; /** The Earth as a ball, or as a sheet lying flat. Left out, it is a ball. */ flat?: boolean; /** What an illustrator adds to a paper map. */ deco?: import('./paper').Deco; vignette: number; buildings: boolean; /** Colour of plain text on this map. White text takes it, a colour you chose yourself stays. */ ink?: string;
}

// ---------- movements and effects: small descriptions, worked out live, so they stay editable
/** A camera movement on the timeline. It works on top of the camera and on top of other movements, and never needs a scene of its own. */
export interface MotionClip {
  id: string; name: string; kind: string; start: number; dur: number;
  /** The part of the movement this piece plays: it starts `src` seconds into a movement of `len` seconds. */ src: number; len: number;
  power: number; dir: 1 | -1; ease?: Ease; weight: number; /** Seconds to blend in, and to blend back out to the camera below. */ in: number; out: number;
  target?: Aim; other?: Aim; route?: string; /** A curve on the map: start, two handles, end. */ path?: LngLat[]; /** Values it arrives at. */ v: { zoom?: number; pitch?: number; turn?: number; rise?: number; /** How far the way bends, how gently it starts and stops, how far it runs past its goal, and seconds of stillness at the end. */ bow?: number; acc?: number; dec?: number; over?: number; hold?: number }; /** A line it runs along, such as a border. */ line?: LngLat[];
  /** Camera properties it is allowed to move. */ use: Channel[];
  /** Changes made by hand on top of it, in the time of the movement. */ adj?: Record<string, Track<any>>;
  hidden?: boolean; locked?: boolean; solo?: boolean; group?: string; tint?: string; row?: string;
}
export interface Aim { name: string; lng: number; lat: number; bbox?: number[] }
export type FxSide = 'in' | 'out' | 'loop';
/** Play once, loop with a rest between rounds, back and forth, a number of rounds, movement without an end, or one round that stops on its last state. */
export type Mode = 'once' | 'loop' | 'pingpong' | 'times' | 'motion' | 'hold';
/** How long an element stays once it is there: until the end of its own bar, to the end of the scene, into the next scene, or in every later scene until it is taken away. */
export type Hold = 'scene' | 'next' | 'always';
/** One animation on an element. Several can run at once, each with its own time and strength. */
export interface Fx {
  id: string; k: string; name: string; side: FxSide; /** Seconds from the start of the element, or before its end when it plays on the way out. */ at: number; dur: number;
  power: number; dir?: number; rev?: boolean; ease?: Ease; off?: boolean; /** Seconds of one round of a repeating animation. */ every?: number; color?: string; color2?: string; /** Anything only this animation has. */ v?: Record<string, number>; /** How often it plays. Left out, as in films from before version 7, a repeating animation never rests and an entrance plays once. */ mode?: Mode; /** Rounds, when the mode is `times`. */ times?: number; /** Worked out while drawing, never stored: how much of it is left while it comes to rest. */ fade?: number;
}

export type AnimIn = 'none' | 'fade' | 'draw' | 'scale' | 'rise';
interface LayerBase {
  id: string; name: string; start: number; dur: number;
  inAnim: AnimIn; inDur: number; outAnim: 'none' | 'fade' | 'scale' | 'erase'; outDur: number; hold?: Hold; /** The element of the scene before that this one continues. It follows that element until it is changed here. */ carried?: string;
  color: string; hidden?: boolean; place?: string;
  locked?: boolean; solo?: boolean; group?: string; /** Colour label on the timeline. */ tint?: string; /** Pieces cut from one element share a row. */ row?: string;
  /** Seconds of the element hidden before this piece starts, and after it ends. A cut only changes these, never the animation. */ cutIn?: number; cutOut?: number;
  fx?: Fx[]; /** Years in which it is shown, when the scene has a running year. */ era?: [number, number]; /** The dates of the scene's own date track in which it is shown. */ when?: string[];
  opacity?: number; scale?: number; rot?: number; dx?: number; dy?: number; ax?: number; ay?: number;
  /** Keyframes by property, in scene time. A property without keys keeps its plain value. */
  anim?: Record<string, Track>;
}
export interface GeoShape { type: 'Polygon' | 'MultiPolygon' | 'LineString' | 'MultiLineString'; coordinates: any }
export interface HighlightLayer extends LayerBase { type: 'highlight'; place: string; /** Where an outline of one's own comes from. An outline without this is the maker's own drawing. */ sure?: Sure; source?: string; fill: number; line: number; glow: number; dim: number;
  /** Shape brought in from a file, or drawn by hand. */ geo?: GeoShape;
  /** A picture used as its flag, instead of the country's own. */ flag?: string;
  progress?: number; extrude?: number; dash?: 'solid' | 'dashed'; shadow?: number; /** Border colour, when it differs from the fill. */ lineColor?: string }
export type FontId = 'archivo' | 'wide' | 'caslon' | 'kufi';
export interface TextStyle { font: FontId; size: number; weight: number; tracking: number; caps: boolean; look: 'plain' | 'tag'; /** A font installed on this computer, by name. */ family?: string; /** Height of a line, 1.12 of the size when not set. */ lead?: number; align?: 'left' | 'center' | 'right'; /** Outline around the letters: share of the size, and its colour. */ edge?: number; edgeColor?: string; /** Strength of the shadow, 1 when not set. */ shade?: number; /** Colour of the background. */ back?: string }
export interface MarkerLayer extends LayerBase { type: 'marker'; lng: number; lat: number; shape: 'pulse' | 'pin' | 'dot' | 'target' | 'ink' | 'kasbah' | 'minaret' | 'rose' | 'seal'; /** How often a pulsing point sends out rings. Left out, without an end. */ beat?: Mode; beats?: number; size: number; text: string; style: TextStyle }
export interface LabelLayer extends LayerBase { type: 'label'; lng: number; lat: number; /** Stays at this place in the frame, -1 to 1 across and down, instead of on the ground. */ fix?: [number, number]; text: string; sub: string; /** While it shows, the same name on a point or a stop steps back. */ lead?: boolean; style: TextStyle }
export type Transport = 'plane' | 'car' | 'bus' | 'moto' | 'bike' | 'walk' | 'train' | 'ship';
export type Head = 'none' | 'dot' | 'boat' | 'icon' | 'paper' | 'camel' | 'sail' | Transport;
export type Dash = 'solid' | 'dashed' | 'dotted';
export type LegCam = 'follow' | 'wide' | 'top';
export interface Stop { lng: number; lat: number; name: string; place?: string; }
/** One part of a journey, from stop i to stop i + 1. Anything not set follows the whole route. */
export interface Leg {
  by: Transport; /** Where the line comes from. `roads` without a path is still being looked for, or has failed with `err`. */ src: 'flight' | 'roads' | 'file' | 'drawn'; provider?: string;
  /** Points the line must pass between the two stops. */ via?: LngLat[];
  path?: LngLat[]; meters?: number; seconds?: number; ferry?: boolean; err?: string; /** What the stored path was made for, so it is only remade when that changes. */ sig?: string;
  dur: number; wait: number; ease?: Ease; color?: string; width?: number; dash?: Dash; head?: Head; height?: number; cam?: LegCam;
}
export interface RouteLayer extends LayerBase {
  type: 'route'; pts: Stop[]; path?: LngLat[]; legs?: Leg[];
  mode: 'arc' | 'ground'; height: number; width: number; dash: Dash;
  head: Head; stops: boolean; ghost: boolean; style: TextStyle; icon?: string;
  progress?: number; glow?: number; dashShift?: number; headScale?: number; headRot?: number; headFade?: number; headShadow?: boolean; /** Share of the way that stays drawn behind the traveller. 0 keeps all of it. */ trail?: number;
}
export interface ImageLayer extends LayerBase { type: 'image'; lng: number; lat: number; src: string; ratio: number; size: number; caption: string; /** Laid on the ground between these edges: west, south, east, north. */ bounds?: [number, number, number, number];
  /** Moving footage instead of a still. The file is kept in this browser like a sound. */ clip?: { file: string; len: number; src: number; name: string }; /** 0 a card on the map, 1 the whole picture. */ full?: number; frame?: 'card' | 'polaroid' | 'archive' | 'plain'; /** Says what is missing while no picture is chosen. */ wants?: string }
// ---------- telling a story: dates, panels, links and data
/** How far a date or a border can be trusted: verified against a source, reconstructed, drawn by the maker, or made up to explain. Always shown to the maker, and on screen with the date. */
export type Sure = 'sourced' | 'approx' | 'user' | 'example';
/** One moment of history on a scene's date track. `at` is when it begins on screen, so the tempo is free of the calendar. */
export interface Era { id: string; label: string; at: number; /** The number a running year counts through. */ year?: number; /** How the map gets here from the date before. */ blend: 'cut' | 'cross' | 'wipe' | 'ink'; bdur: number; title?: string; note?: string; source?: string; sure?: Sure; /** The last year this state lasts. */ until?: string; /** How far off it may be, in the maker's words. */ unsure?: string }
export interface PanelItem { color: string; label: string; mark: 'fill' | 'hatch' | 'line' | 'dash' | 'dot'; when?: string[] }
/** Something set in the frame instead of on the map: a date, a legend, a card, a front page. */
export interface PanelLayer extends LayerBase { type: 'panel'; kind: 'date' | 'legend' | 'card' | 'news' | 'steps' | 'rank' | 'counter' | 'scale'; /** Place in the frame, from -1 to 1 each way. */ x: number; y: number; w: number; title: string; text: string; foot: string; items?: PanelItem[]; /** Keeps clear of a drawn map frame. Panels from before version 6 do not have it, so they stay where they were. */ clear?: boolean; /** The place a line leads to. */ to?: LngLat; /** Data it shows. */ data?: string; tone: 'auto' | 'dark' | 'light' | 'paper' | 'clear'; font: FontId; size: number }
export interface Link { a: LngLat; b: LngLat; label?: string; v?: number; color?: string; when?: string[]; bend?: number }
/** Connections and broad movements between places. They are drawn, not routed. */
export interface LinksLayer extends LayerBase { type: 'links'; links: Link[]; form: 'arrow' | 'arc' | 'dots' | 'thread' | 'sea' | 'ink'; width: number; bend: number; flow: number; style: TextStyle; /** Writes the measured distance on each connection. */ km?: boolean }
export interface Row { name: string; place?: string; lng?: number; lat?: number; /** One value for each of the layer's dates. Null is missing, never zero. */ v: (number | null)[]; to?: { name: string; lng: number; lat: number } }
export interface DataLayer extends LayerBase { type: 'data'; mode: 'areas' | 'heat' | 'columns' | 'bubbles' | 'share' | 'flow'; rows: Row[]; times: string[]; measure: string; unit: string; source: string; ramp: string[]; /** Fixed ends of the scale. */ from?: number; to?: number; log?: boolean; radius: number; /** Which date is shown, 0 the first and 1 the last. Left out, it runs through them. */ moment?: number; names: boolean; values: boolean; legend: boolean; /** Made-up numbers, always marked as such on screen. */ example?: boolean }
/** One state of a front or of a land, and when the map gets there: a share of the element's own time, or one of the scene's dates. */
export interface EventStep { at: number; len: number; when?: string; geo: GeoShape }
/** How two bodies of people meet on a field: head on, round one side, round both sides, a pretended retreat, or a retreat in order. */
export type Plan = 'advance' | 'flank' | 'encircle' | 'feint' | 'retreat';
/** Something that happens over time and moves by itself: a front line, a land whose border flows, or two bodies on a field. Always schematic. */
export interface EventLayer extends LayerBase { type: 'event'; kind: 'front' | 'flow' | 'army'; steps: EventStep[]; plan: Plan; from: LngLat; to: LngLat; /** Half the width of the body that is met, in kilometres. */ km: number; /** Units on the first side. */ n: number; color2: string; width: number; fill: number; /** Teeth on a front, arrows on a moving border, ways behind the units. */ marks: boolean; /** How strongly the state before stays visible. */ trail: number }
/** A drawn shape: a circle measured on the ground, or a flat shape in the frame. */
export interface ShapeLayer extends LayerBase { type: 'shape'; lng: number; lat: number; form: 'circle' | 'rect' | 'line' | 'arrow'; km: number; w: number; h: number; stroke: number; fill: number }
/** Changes the map, the air or the light for a while. */
export interface LookLayer extends LayerBase { type: 'look'; part: 'map' | 'air' | 'light'; preset?: string; relief?: number; borders?: number; clouds?: number; atmosphere?: number; vignette?: number; brightness?: number; contrast?: number; saturation?: number; sepia?: number }
/** Something over the whole picture. */
export interface EffectLayer extends LayerBase { type: 'effect'; kind: 'bars' | 'tint' | 'flash' | 'blur' | 'grain' | 'vignette'; amount: number; /** Words in the middle of a tint that covers the picture, such as the title card of an old film. */ text?: string; style?: TextStyle; ink?: string }
export type Layer = HighlightLayer | MarkerLayer | LabelLayer | RouteLayer | ImageLayer | ShapeLayer | LookLayer | EffectLayer | PanelLayer | LinksLayer | DataLayer | EventLayer;

export type TransitionKind = 'cut' | 'move' | 'dissolve' | 'dip' | 'zoom' | 'match' | 'pan' | 'orbit' | 'whip' | 'blur' | 'geo' | 'mask' | 'white' | 'earth' | 'through' | 'doc' | 'inkspread' | 'fold' | 'page' | 'flyby' | 'globe' | 'terrain' | 'clouds' | 'tear' | 'compass' | 'timeshift' | 'topo' | 'print' | 'borders' | 'shape' | 'depth' | 'route' | 'haze' | 'material';
export interface Scene {
  id: string; name: string; dur: number; cam: CameraTracks; look: Look; layers: Layer[];
  /** How the film arrives in this scene from the one before. */
  trans: { kind: TransitionKind; dur: number; dir?: number; power?: number; ease?: 'late' | 'early' | 'pause' | 'rush' };
  /** Camera movements stacked on the camera, in any order. */ moves?: MotionClip[];
  /** The named part of the film this scene belongs to. */ comp?: string; /** What the composer chose, so that it can go on from there. */ recipe?: import('./compose').Recipe; /** The directing style it wears, and how it was before. */ directed?: import('./direct').Directed; /** A year that runs while the scene plays. */ year?: { from: number; to: number; show?: boolean }; /** The date track. */ eras?: Era[];
  thumb?: string; marks?: { t: number; name: string }[]; groups?: { id: string; name: string; shut?: boolean }[];
  /** What this scene takes over from the one before. */ link?: SceneLink; /** Seconds at the end in which nothing moves any more. */ freeze?: number;
}
/** `all` keeps everything that is still there at the end, `drawn` the finished borders, routes, arrows and data, `some` only what is listed in `pick`. */
export interface SceneLink { /** Starts where the camera stopped. */ cam?: boolean; /** Same map style and air. */ look?: boolean; keep?: 'all' | 'drawn' | 'some'; pick?: string[]; /** Elements that were changed or deleted here, and so are no longer taken over. */ drop?: string[] }
/** A piece of sound on the film. Times are seconds of the whole film, not of a scene. The sound itself is kept once, under `file`. */
export interface SoundClip { id: string; name: string; /** Fingerprint of the sound file. */ file: string; /** Length of the whole file. */ len: number; start: number; dur: number; /** Seconds of the file skipped before this piece begins. */ src: number; gain: number; fadeIn: number; fadeOut: number; off?: boolean }
export type Boundary = 'defacto' | 'mar' | 'un';
export interface Project {
  v: 3; id: string; name: string; aspect: '16:9' | '9:16' | '1:1' | '4:5' | '21:9' | 'custom'; size?: [number, number]; fps: number;
  boundary: Boundary; hd: boolean; scenes: Scene[]; updated: number; /** The directing style of the whole film, which new scenes take on. */ direction?: string; comps?: { id: string; name: string; shut?: boolean }[]; marks?: { t: number; name: string }[]; sounds?: SoundClip[];
}
export const ratio = (p: Pick<Project, 'aspect' | 'size'>) => p.aspect === 'custom' ? (p.size?.[0] ?? 1920) / (p.size?.[1] ?? 1080) : { '16:9': 16 / 9, '9:16': 9 / 16, '1:1': 1, '4:5': 4 / 5, '21:9': 64 / 27 }[p.aspect];
export const uid = () => Math.random().toString(36).slice(2, 9);
export const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
/** When the whole element began and how long it lasts, whatever has been cut off this piece. */
export const lifeStart = (l: Pick<Layer, 'start' | 'cutIn'>) => l.start - (l.cutIn ?? 0);
export const lifeDur = (l: Pick<Layer, 'dur' | 'cutIn' | 'cutOut'>) => l.dur + (l.cutIn ?? 0) + (l.cutOut ?? 0);
