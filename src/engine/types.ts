export type LngLat = [number, number];

/** How a keyframe leads into the next one. */
export type Ease =
  | { k: 'bezier'; p: [number, number, number, number] }
  | { k: 'smooth' }   // passes through the key without stopping
  | { k: 'hold' };

export interface Key<V = number> { id: string; t: number; v: V; e: Ease }
export interface Track<V = number> { base: V; keys: Key<V>[] }
export type Channel = 'pos' | 'zoom' | 'bearing' | 'pitch' | 'roll';
export const CHANNELS: Channel[] = ['pos', 'zoom', 'bearing', 'pitch', 'roll'];
export const CHANNEL_NAME: Record<Channel, string> = { pos: 'Position', zoom: 'Zoom', bearing: 'Rotation', pitch: 'Tilt', roll: 'Roll' };

export interface CameraTracks {
  pos: Track<LngLat>; zoom: Track; bearing: Track; pitch: Track; roll: Track;
  /** Vertical lens angle in degrees. */
  fov: number;
  /** Slows sideways movement as the camera gets closer, so targets stay in frame. */
  linkPan: boolean;
}
export interface Cam { lng: number; lat: number; zoom: number; bearing: number; pitch: number; roll: number; fov: number }

export type StyleId = 'satellite' | 'terrain' | 'dark' | 'minimal' | 'topographic' | 'street';
export interface Look {
  style: StyleId; borders: number; relief: number; clouds: number; atmosphere: number;
  stars: boolean; sun: boolean; vignette: number; buildings: boolean;
}

export type AnimIn = 'none' | 'fade' | 'draw' | 'scale' | 'rise';
interface LayerBase {
  id: string; name: string; start: number; dur: number;
  inAnim: AnimIn; inDur: number; outAnim: 'none' | 'fade' | 'scale'; outDur: number;
  color: string; hidden?: boolean; place?: string;
}
export interface HighlightLayer extends LayerBase { type: 'highlight'; place: string; fill: number; line: number; glow: number; dim: number }
export type FontId = 'archivo' | 'wide' | 'caslon' | 'kufi';
export interface TextStyle { font: FontId; size: number; weight: number; tracking: number; caps: boolean; look: 'plain' | 'tag' }
export interface MarkerLayer extends LayerBase { type: 'marker'; lng: number; lat: number; shape: 'pulse' | 'pin' | 'dot' | 'target'; size: number; text: string; style: TextStyle }
export interface LabelLayer extends LayerBase { type: 'label'; lng: number; lat: number; text: string; sub: string; style: TextStyle }
export interface RouteLayer extends LayerBase {
  type: 'route'; pts: { lng: number; lat: number; name: string }[]; path?: LngLat[];
  mode: 'arc' | 'ground'; height: number; width: number; dash: 'solid' | 'dashed' | 'dotted';
  head: 'none' | 'dot' | 'plane' | 'car' | 'boat'; stops: boolean; ghost: boolean; style: TextStyle;
}
export interface ImageLayer extends LayerBase { type: 'image'; lng: number; lat: number; src: string; ratio: number; size: number; caption: string }
export type Layer = HighlightLayer | MarkerLayer | LabelLayer | RouteLayer | ImageLayer;

export type TransitionKind = 'cut' | 'move' | 'dissolve' | 'dip';
export interface Scene {
  id: string; name: string; dur: number; cam: CameraTracks; look: Look; layers: Layer[];
  /** How the film arrives in this scene from the one before. */
  trans: { kind: TransitionKind; dur: number };
  thumb?: string;
}
export type Boundary = 'defacto' | 'mar' | 'un';
export interface Project {
  v: 1; id: string; name: string; aspect: '16:9' | '9:16' | '1:1' | '21:9'; fps: number;
  boundary: Boundary; hd: boolean; scenes: Scene[]; updated: number;
}
export const ASPECT: Record<Project['aspect'], number> = { '16:9': 16 / 9, '9:16': 9 / 16, '1:1': 1, '21:9': 64 / 27 };
export const uid = () => Math.random().toString(36).slice(2, 9);
export const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
