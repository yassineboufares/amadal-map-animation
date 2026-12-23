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

export type StyleId = 'satellite' | 'terrain' | 'dark' | 'minimal' | 'topographic' | 'street' | 'political' | 'brand';
export interface Grade { brightness: number; contrast: number; saturation: number; sepia: number }
export type MapColor = 'land' | 'sea' | 'water' | 'border' | 'road' | 'building' | 'label';
export interface Labels { country: boolean; city: boolean; road: boolean; size: number }
export interface Look {
  /** Which ready-made style this came from, for the picker. */
  preset?: string; grade?: Grade; colors?: Partial<Record<MapColor, string>>; labels?: Labels; roads?: number;
  style: StyleId; borders: number; relief: number; clouds: number; atmosphere: number;
  stars: boolean; sun: boolean; vignette: number; buildings: boolean;
}

export type AnimIn = 'none' | 'fade' | 'draw' | 'scale' | 'rise';
interface LayerBase {
  id: string; name: string; start: number; dur: number;
  inAnim: AnimIn; inDur: number; outAnim: 'none' | 'fade' | 'scale'; outDur: number;
  color: string; hidden?: boolean; place?: string;
  locked?: boolean; solo?: boolean; group?: string;
  opacity?: number; scale?: number; rot?: number; dx?: number; dy?: number; ax?: number; ay?: number;
  /** Keyframes by property, in scene time. A property without keys keeps its plain value. */
  anim?: Record<string, Track>;
}
export interface GeoShape { type: 'Polygon' | 'MultiPolygon' | 'LineString' | 'MultiLineString'; coordinates: any }
export interface HighlightLayer extends LayerBase { type: 'highlight'; place: string; fill: number; line: number; glow: number; dim: number;
  /** Shape brought in from a file, or drawn by hand. */ geo?: GeoShape;
  progress?: number; extrude?: number; dash?: 'solid' | 'dashed'; fill2?: string; shadow?: number }
export type FontId = 'archivo' | 'wide' | 'caslon' | 'kufi';
export interface TextStyle { font: FontId; size: number; weight: number; tracking: number; caps: boolean; look: 'plain' | 'tag' }
export interface MarkerLayer extends LayerBase { type: 'marker'; lng: number; lat: number; shape: 'pulse' | 'pin' | 'dot' | 'target'; size: number; text: string; style: TextStyle }
export interface LabelLayer extends LayerBase { type: 'label'; lng: number; lat: number; text: string; sub: string; style: TextStyle }
export type Transport = 'plane' | 'car' | 'bus' | 'moto' | 'bike' | 'walk' | 'train' | 'ship';
export type Head = 'none' | 'dot' | 'boat' | 'icon' | Transport;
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
  progress?: number; glow?: number; dashShift?: number; headScale?: number; headRot?: number; headFade?: number; headShadow?: boolean;
}
export interface ImageLayer extends LayerBase { type: 'image'; lng: number; lat: number; src: string; ratio: number; size: number; caption: string }
export type Layer = HighlightLayer | MarkerLayer | LabelLayer | RouteLayer | ImageLayer;

export type TransitionKind = 'cut' | 'move' | 'dissolve' | 'dip';
export interface Scene {
  id: string; name: string; dur: number; cam: CameraTracks; look: Look; layers: Layer[];
  /** How the film arrives in this scene from the one before. */
  trans: { kind: TransitionKind; dur: number };
  thumb?: string; marks?: { t: number; name: string }[]; groups?: { id: string; name: string; shut?: boolean }[];
}
export type Boundary = 'defacto' | 'mar' | 'un';
export interface Project {
  v: 2; id: string; name: string; aspect: '16:9' | '9:16' | '1:1' | '4:5' | '21:9' | 'custom'; size?: [number, number]; fps: number;
  boundary: Boundary; hd: boolean; scenes: Scene[]; updated: number;
}
export const ratio = (p: Pick<Project, 'aspect' | 'size'>) => p.aspect === 'custom' ? (p.size?.[0] ?? 1920) / (p.size?.[1] ?? 1080) : { '16:9': 16 / 9, '9:16': 9 / 16, '1:1': 1, '4:5': 4 / 5, '21:9': 64 / 27 }[p.aspect];
export const uid = () => Math.random().toString(36).slice(2, 9);
export const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
