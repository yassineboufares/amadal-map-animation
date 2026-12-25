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
  stars: boolean; sun: boolean; /** The Earth as a ball, or as a sheet lying flat. Left out, it is a ball. */ flat?: boolean; /** What an illustrator adds to a paper map. */ deco?: import('./paper').Deco; vignette: number; buildings: boolean;
}

// ---------- movements and effects: small descriptions, worked out live, so they stay editable
/** A camera movement on the timeline. It works on top of the camera and on top of other movements, and never needs a scene of its own. */
export interface MotionClip {
  id: string; name: string; kind: string; start: number; dur: number;
  /** The part of the movement this piece plays: it starts `src` seconds into a movement of `len` seconds. */ src: number; len: number;
  power: number; dir: 1 | -1; ease?: Ease; weight: number; /** Seconds to blend in, and to blend back out to the camera below. */ in: number; out: number;
  target?: Aim; other?: Aim; route?: string; /** A curve on the map: start, two handles, end. */ path?: LngLat[]; /** Values it arrives at. */ v: { zoom?: number; pitch?: number; turn?: number; rise?: number };
  /** Camera properties it is allowed to move. */ use: Channel[];
  /** Changes made by hand on top of it, in the time of the movement. */ adj?: Record<string, Track<any>>;
  hidden?: boolean; locked?: boolean; solo?: boolean; group?: string; tint?: string; row?: string;
}
export interface Aim { name: string; lng: number; lat: number; bbox?: number[] }
export type FxSide = 'in' | 'out' | 'loop';
/** One animation on an element. Several can run at once, each with its own time and strength. */
export interface Fx {
  id: string; k: string; name: string; side: FxSide; /** Seconds from the start of the element, or before its end when it plays on the way out. */ at: number; dur: number;
  power: number; dir?: number; rev?: boolean; ease?: Ease; off?: boolean; /** Seconds of one round of a repeating animation. */ every?: number; color?: string; color2?: string; /** Anything only this animation has. */ v?: Record<string, number>;
}

export type AnimIn = 'none' | 'fade' | 'draw' | 'scale' | 'rise';
interface LayerBase {
  id: string; name: string; start: number; dur: number;
  inAnim: AnimIn; inDur: number; outAnim: 'none' | 'fade' | 'scale'; outDur: number;
  color: string; hidden?: boolean; place?: string;
  locked?: boolean; solo?: boolean; group?: string; /** Colour label on the timeline. */ tint?: string; /** Pieces cut from one element share a row. */ row?: string;
  /** Seconds of the element hidden before this piece starts, and after it ends. A cut only changes these, never the animation. */ cutIn?: number; cutOut?: number;
  fx?: Fx[]; /** Years in which it is shown, when the scene has a running year. */ era?: [number, number];
  opacity?: number; scale?: number; rot?: number; dx?: number; dy?: number; ax?: number; ay?: number;
  /** Keyframes by property, in scene time. A property without keys keeps its plain value. */
  anim?: Record<string, Track>;
}
export interface GeoShape { type: 'Polygon' | 'MultiPolygon' | 'LineString' | 'MultiLineString'; coordinates: any }
export interface HighlightLayer extends LayerBase { type: 'highlight'; place: string; fill: number; line: number; glow: number; dim: number;
  /** Shape brought in from a file, or drawn by hand. */ geo?: GeoShape;
  progress?: number; extrude?: number; dash?: 'solid' | 'dashed'; shadow?: number; /** Border colour, when it differs from the fill. */ lineColor?: string }
export type FontId = 'archivo' | 'wide' | 'caslon' | 'kufi';
export interface TextStyle { font: FontId; size: number; weight: number; tracking: number; caps: boolean; look: 'plain' | 'tag'; /** A font installed on this computer, by name. */ family?: string }
export interface MarkerLayer extends LayerBase { type: 'marker'; lng: number; lat: number; shape: 'pulse' | 'pin' | 'dot' | 'target' | 'ink' | 'kasbah' | 'rose' | 'seal'; size: number; text: string; style: TextStyle }
export interface LabelLayer extends LayerBase { type: 'label'; lng: number; lat: number; text: string; sub: string; /** While it shows, the same name on a point or a stop steps back. */ lead?: boolean; style: TextStyle }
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
export interface ImageLayer extends LayerBase { type: 'image'; lng: number; lat: number; src: string; ratio: number; size: number; caption: string; /** Laid on the ground between these edges: west, south, east, north. */ bounds?: [number, number, number, number] }
/** A drawn shape: a circle measured on the ground, or a flat shape in the frame. */
export interface ShapeLayer extends LayerBase { type: 'shape'; lng: number; lat: number; form: 'circle' | 'rect' | 'line' | 'arrow'; km: number; w: number; h: number; stroke: number; fill: number }
/** Changes the map, the air or the light for a while. */
export interface LookLayer extends LayerBase { type: 'look'; part: 'map' | 'air' | 'light'; preset?: string; relief?: number; borders?: number; clouds?: number; atmosphere?: number; vignette?: number; brightness?: number; contrast?: number; saturation?: number; sepia?: number }
/** Something over the whole picture. */
export interface EffectLayer extends LayerBase { type: 'effect'; kind: 'bars' | 'tint' | 'flash' | 'blur' | 'grain' | 'vignette'; amount: number }
export type Layer = HighlightLayer | MarkerLayer | LabelLayer | RouteLayer | ImageLayer | ShapeLayer | LookLayer | EffectLayer;

export type TransitionKind = 'cut' | 'move' | 'dissolve' | 'dip' | 'zoom' | 'match' | 'pan' | 'orbit' | 'whip' | 'blur' | 'geo' | 'mask' | 'white' | 'earth' | 'through' | 'doc' | 'inkspread' | 'fold' | 'page' | 'flyby';
export interface Scene {
  id: string; name: string; dur: number; cam: CameraTracks; look: Look; layers: Layer[];
  /** How the film arrives in this scene from the one before. */
  trans: { kind: TransitionKind; dur: number; dir?: number; power?: number };
  /** Camera movements stacked on the camera, in any order. */ moves?: MotionClip[];
  /** The named part of the film this scene belongs to. */ comp?: string; /** A year that runs while the scene plays. */ year?: { from: number; to: number; show?: boolean };
  thumb?: string; marks?: { t: number; name: string }[]; groups?: { id: string; name: string; shut?: boolean }[];
}
/** A piece of sound on the film. Times are seconds of the whole film, not of a scene. The sound itself is kept once, under `file`. */
export interface SoundClip { id: string; name: string; /** Fingerprint of the sound file. */ file: string; /** Length of the whole file. */ len: number; start: number; dur: number; /** Seconds of the file skipped before this piece begins. */ src: number; gain: number; fadeIn: number; fadeOut: number; off?: boolean }
export type Boundary = 'defacto' | 'mar' | 'un';
export interface Project {
  v: 3; id: string; name: string; aspect: '16:9' | '9:16' | '1:1' | '4:5' | '21:9' | 'custom'; size?: [number, number]; fps: number;
  boundary: Boundary; hd: boolean; scenes: Scene[]; updated: number; comps?: { id: string; name: string; shut?: boolean }[]; marks?: { t: number; name: string }[]; sounds?: SoundClip[];
}
export const ratio = (p: Pick<Project, 'aspect' | 'size'>) => p.aspect === 'custom' ? (p.size?.[0] ?? 1920) / (p.size?.[1] ?? 1080) : { '16:9': 16 / 9, '9:16': 9 / 16, '1:1': 1, '4:5': 4 / 5, '21:9': 64 / 27 }[p.aspect];
export const uid = () => Math.random().toString(36).slice(2, 9);
export const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
/** When the whole element began and how long it lasts, whatever has been cut off this piece. */
export const lifeStart = (l: Pick<Layer, 'start' | 'cutIn'>) => l.start - (l.cutIn ?? 0);
export const lifeDur = (l: Pick<Layer, 'dur' | 'cutIn' | 'cutOut'>) => l.dur + (l.cutIn ?? 0) + (l.cutOut ?? 0);
