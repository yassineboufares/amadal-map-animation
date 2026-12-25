/* Animations on elements. Each one is a few numbers, worked out for any moment, so they can be stacked, moved, cut and exported without baking anything. */
import type { Ease, Fx, FxSide, HighlightLayer, Layer, RouteLayer, Transport } from './types';
import { clamp, lifeDur, lifeStart, uid } from './types';
import { bezier, copyEase, ease, segCurve } from './anim';
import { arrival, travelMode } from './routes';

export type Cat = 'camera' | 'route' | 'flight' | 'border' | 'fill' | 'focus' | 'history' | 'highlight' | 'text' | 'marker' | 'transition';
export type Ctl = { id: string; name: string; min: number; max: number; step: number; def: number; unit?: string };
/** `part` says what an animation works on, so that two that would fight over the same thing replace each other. */
export interface FxKind { id: string; name: string; for: Layer['type'][]; side: FxSide; dur: number; every?: number; ease?: string; part: string; dir?: 'angle' | 'turn'; colors?: 1 | 2; ctl?: Ctl[]; sides?: FxSide[]; /** Can start at a place picked on the map. */ pick?: boolean; /** Kept for older projects, no longer offered. */ old?: boolean }
const C = (id: string, name: string, min: number, max: number, step: number, def: number, unit = ''): Ctl => ({ id, name, min, max, step, def, unit });
const T: Layer['type'][] = ['label', 'marker'], M: Layer['type'][] = ['marker'], A: Layer['type'][] = ['label', 'marker', 'image', 'shape'], L1: Layer['type'][] = ['label'], H: Layer['type'][] = ['highlight'], R: Layer['type'][] = ['route'];
const both: FxSide[] = ['in', 'out'];
const WIDE = C('width', 'Width', .2, 4, .05, 1, '×');
export const FX: FxKind[] = [
  // text, points, pictures and shapes
  { id: 'fade', name: 'Fade', for: [...A, 'highlight', 'route'], side: 'in', dur: .8, ease: 'inout', part: 'alpha', sides: both },
  { id: 'slide', name: 'Slide', for: A, side: 'in', dur: .8, ease: 'cinematic', part: 'move', dir: 'angle', sides: both, ctl: [C('far', 'Distance', 10, 600, 5, 90, 'px')] },
  { id: 'type', name: 'Typewriter', for: T, side: 'in', dur: 1.4, ease: 'linear', part: 'letters', sides: both, ctl: [C('caret', 'Cursor', 0, 1, 1, 1)] },
  { id: 'chars', name: 'Letter by letter', for: T, side: 'in', dur: 1.2, ease: 'out', part: 'letters', sides: both, ctl: [C('far', 'Rise', 0, 120, 2, 34, 'px'), C('soft', 'Overlap', .05, 1, .05, .4)] },
  { id: 'words', name: 'Word by word', for: T, side: 'in', dur: 1.2, ease: 'out', part: 'letters', sides: both, ctl: [C('far', 'Rise', 0, 160, 2, 46, 'px'), C('soft', 'Overlap', .05, 1, .05, .5)] },
  { id: 'track', name: 'Letter spacing', for: T, side: 'in', dur: 1.8, ease: 'cinematic', part: 'spacing', sides: both, ctl: [C('from', 'Starts at', -.05, 1.5, .05, .6)] },
  { id: 'grow', name: 'Scale', for: A, side: 'in', dur: .7, ease: 'cinematic', part: 'scale', sides: both, ctl: [C('from', 'Starts at', 0, 4, .05, .4)] },
  { id: 'mask', name: 'Mask', for: A, side: 'in', dur: .9, ease: 'cinematic', part: 'mask', dir: 'angle', sides: both, ctl: [C('soft', 'Soft edge', 0, 1, .05, 0)] },
  { id: 'blurin', name: 'Blur', for: A, side: 'in', dur: .9, ease: 'out', part: 'blur', sides: both, ctl: [C('size', 'Blur', 2, 60, 1, 22, 'px')] },
  { id: 'spring', name: 'Spring', for: A, side: 'in', dur: 1.1, ease: 'linear', part: 'scale', sides: both, ctl: [C('turn', 'Turn', -90, 90, 1, 0, '°')] },
  { id: 'third', name: 'Lower third', for: ['label'], side: 'in', dur: 1.2, ease: 'cinematic', part: 'frame', colors: 1, sides: both },
  { id: 'callout', name: 'Line to the place', for: T, side: 'in', dur: 1.1, ease: 'cinematic', part: 'frame', colors: 1, sides: both, ctl: [C('x', 'Across', -700, 700, 5, 150, 'px'), C('y', 'Up', -500, 500, 5, 130, 'px')] },
  { id: 'drop', name: 'Drop', for: A, side: 'in', dur: .9, ease: 'linear', part: 'move', sides: both, ctl: [C('far', 'Height', 40, 900, 10, 420, 'px')] },
  { id: 'lines', name: 'Line by line', for: L1, side: 'in', dur: 1.2, ease: 'cinematic', part: 'letters', sides: both },
  { id: 'flip', name: 'Letters stand up', for: L1, side: 'in', dur: 1.4, ease: 'out', part: 'letters', sides: both, ctl: [C('soft', 'Overlap', .05, 1, .05, .3)] },
  { id: 'write', name: 'Written outline', for: L1, side: 'in', dur: 2.4, ease: 'inout', part: 'letters', sides: both, colors: 1 },
  { id: 'split', name: 'Two halves', for: L1, side: 'in', dur: 1, ease: 'cinematic', part: 'letters', sides: both },
  { id: 'shutters', name: 'Shutters', for: L1, side: 'in', dur: 1.2, ease: 'linear', part: 'letters', sides: both, ctl: [C('n', 'Slats', 3, 24, 1, 9)] },
  { id: 'scramble', name: 'Decoding', for: L1, side: 'in', dur: 1.6, ease: 'linear', part: 'letters', sides: both, colors: 1 },
  { id: 'marker', name: 'Marker pen', for: L1, side: 'in', dur: 1.3, ease: 'linear', part: 'letters', sides: both, colors: 1 },
  { id: 'count', name: 'Counting number', for: L1, side: 'in', dur: 2.4, ease: 'inout', part: 'count', ctl: [C('from', 'Starts at', -3000, 1000000, 1, 0), C('to', 'Ends at', -3000, 1000000, 1, 0)] },
  { id: 'curve', name: 'Along a curve', for: L1, side: 'in', dur: 1.4, ease: 'inout', part: 'letters', sides: both, ctl: [C('bend', 'Bend', 10, 300, 5, 75, '°')] },
  { id: 'underline', name: 'Rises from a line', for: L1, side: 'in', dur: 1.2, ease: 'linear', part: 'letters', sides: both, colors: 1 },
  { id: 'stamp', name: 'Rubber stamp', for: L1, side: 'in', dur: .9, ease: 'linear', part: 'letters', sides: ['in'], ctl: [C('turn', 'Turn', -30, 30, 1, -6, '°')] },
  { id: 'unfold', name: 'Opens from the middle', for: L1, side: 'in', dur: 1.1, ease: 'cinematic', part: 'letters', sides: both, colors: 1 },
  { id: 'glitch', name: 'Glitch', for: L1, side: 'in', dur: .9, ease: 'linear', part: 'letters', sides: both },
  { id: 'liquid', name: 'Fills like water', for: L1, side: 'in', dur: 2.2, ease: 'inout', part: 'letters', sides: both },
  { id: 'roll', name: 'Rolling letters', for: L1, side: 'in', dur: 1.8, ease: 'linear', part: 'letters', sides: both },
  { id: 'scatter', name: 'Letters fly together', for: L1, side: 'in', dur: 1.5, ease: 'linear', part: 'letters', sides: both, ctl: [C('far', 'Distance', 50, 1200, 10, 420, 'px')] },
  { id: 'zoomwords', name: 'Words slam in', for: L1, side: 'in', dur: 1.4, ease: 'linear', part: 'letters', sides: both },
  { id: 'wave', name: 'Waving letters', for: L1, side: 'loop', dur: 0, every: 2.4, part: 'letters', ctl: [C('far', 'Height', 2, 60, 1, 12, 'px')] },
  { id: 'gleam', name: 'Light over the letters', for: L1, side: 'loop', dur: 0, every: 3, part: 'gleam', colors: 1 },
  { id: 'surface', name: 'Lies on the ground', for: L1, side: 'loop', dur: 0, part: 'lie', ctl: [C('km', 'Width', 20, 6000, 10, 900, 'km'), C('turn', 'Turn', -180, 180, 1, 0, '°')] },
  { id: 'bounce', name: 'Bounce', for: A, side: 'loop', dur: 0, every: 1.1, part: 'loop-move', ctl: [C('far', 'Height', 5, 200, 1, 46, 'px')] },
  { id: 'radar', name: 'Radar', for: M, side: 'loop', dur: 0, every: 2.4, part: 'radar', colors: 1, ctl: [C('size', 'Size', .5, 8, .1, 2.6)] },
  { id: 'breathe', name: 'Breathing', for: A, side: 'loop', dur: 0, every: 2.6, part: 'loop-scale' },
  { id: 'rings', name: 'Expanding rings', for: M, side: 'loop', dur: 0, every: 2.2, part: 'rings', colors: 1, ctl: [C('size', 'Size', .5, 8, .1, 2.2), C('n', 'Rings', 1, 6, 1, 3)] },
  { id: 'halo', name: 'Glow pulse', for: A, side: 'loop', dur: 0, every: 1.8, part: 'halo', colors: 1, ctl: [C('size', 'Size', .3, 5, .1, 1.4)] },
  { id: 'float', name: 'Floating', for: A, side: 'loop', dur: 0, every: 3.2, part: 'loop-move', ctl: [C('far', 'Height', 2, 120, 1, 18, 'px')] },
  { id: 'ripple', name: 'Ripple', for: M, side: 'in', dur: 1.8, ease: 'out', part: 'ripple', colors: 1, ctl: [C('size', 'Size', .5, 8, .1, 3)] },
  { id: 'lock', name: 'Target lock', for: M, side: 'in', dur: 1.2, ease: 'cinematic', part: 'lock', colors: 1, sides: both, ctl: [C('size', 'Size', .5, 6, .1, 1.5)] },
  // areas
  { id: 'trace', name: 'Border drawn from a place', for: H, side: 'in', dur: 2.4, ease: 'cinematic', part: 'border', sides: both, pick: true, ctl: [C('from', 'Trim start', 0, 1, .01, 0), C('to', 'Trim end', 0, 1, .01, 1), C('offset', 'Offset', -1, 1, .01, 0), WIDE, C('dash', 'Dash', 0, 12, .5, 0)] },
  { id: 'dual', name: 'Border in two directions', for: H, side: 'in', dur: 2.6, ease: 'cinematic', part: 'border', sides: both, pick: true, colors: 1, ctl: [C('offset', 'Offset', -1, 1, .01, 0), WIDE] },
  { id: 'multi', name: 'Border from many points', for: H, side: 'in', dur: 2.2, ease: 'inout', part: 'border', sides: both, pick: true, colors: 1, ctl: [C('n', 'Points', 2, 16, 1, 6), C('offset', 'Offset', -1, 1, .01, 0), WIDE] },
  { id: 'inkline', name: 'Ink border', for: H, side: 'in', dur: 3, ease: 'inout', part: 'border', sides: both, pick: true, ctl: [C('offset', 'Offset', -1, 1, .01, 0), WIDE] },
  { id: 'gather', name: 'Border pieces gather', for: H, side: 'in', dur: 2, ease: 'linear', part: 'border', sides: both, ctl: [C('n', 'Pieces', 4, 60, 1, 22), C('far', 'Distance', 50, 900, 10, 380, 'px'), WIDE] },
  { id: 'beads', name: 'Dotted border', for: H, side: 'in', dur: 2.6, ease: 'inout', part: 'border', sides: both, pick: true, ctl: [C('gap', 'Distance', 1.5, 12, .1, 3.2), C('offset', 'Offset', -1, 1, .01, 0), WIDE] },
  { id: 'twin', name: 'Two opposite lines', for: H, side: 'in', dur: 2.8, ease: 'cinematic', part: 'border', sides: both, pick: true, colors: 1, ctl: [C('gap', 'Distance', 2, 30, .5, 7, 'px'), C('offset', 'Offset', -1, 1, .01, 0), WIDE] },
  { id: 'hachure', name: 'Hatched border', for: H, side: 'in', dur: 2.8, ease: 'inout', part: 'border', sides: both, pick: true, ctl: [C('far', 'Length', 5, 80, 1, 24, 'px'), C('offset', 'Offset', -1, 1, .01, 0), WIDE] },
  { id: 'ribbon', name: 'Atlas band', for: H, side: 'in', dur: 2.6, ease: 'cinematic', part: 'border', sides: both, pick: true, colors: 1, ctl: [C('dash', 'Block', 6, 80, 1, 26, 'px'), C('offset', 'Offset', -1, 1, .01, 0), WIDE] },
  { id: 'fromcircle', name: 'Circle becomes border', for: H, side: 'in', dur: 2.2, ease: 'cinematic', part: 'border', sides: both, ctl: [WIDE] },
  { id: 'scanline', name: 'Scanned border', for: H, side: 'in', dur: 2.4, ease: 'linear', part: 'border', sides: both, dir: 'angle', colors: 1, ctl: [WIDE] },
  { id: 'survey', name: 'Rough to exact', for: H, side: 'in', dur: 3, ease: 'linear', part: 'border', sides: both, pick: true, colors: 1, ctl: [WIDE] },
  { id: 'electric', name: 'Electric border', for: H, side: 'in', dur: .6, ease: 'linear', part: 'border', sides: both, colors: 1, ctl: [WIDE] },
  { id: 'ants', name: 'Marching dashes', for: H, side: 'loop', dur: 0, every: .6, part: 'border', ctl: [C('dash', 'Dash', 1, 12, .5, 3), WIDE] },
  { id: 'runner', name: 'Light around the border', for: H, side: 'loop', dur: 0, every: 4, part: 'runner', pick: true, colors: 1, ctl: [C('len', 'Length', .03, .6, .01, .2), C('n', 'Lights', 1, 6, 1, 1), C('offset', 'Offset', -1, 1, .01, 0), WIDE] },
  { id: 'echo', name: 'Contours spread out', for: H, side: 'loop', dur: 0, every: 3.2, part: 'echo', colors: 1, ctl: [C('n', 'Contours', 1, 6, 1, 3), C('far', 'Distance', 20, 260, 5, 90, 'px'), WIDE] },
  // fills that follow the shape
  { id: 'spread', name: 'Spreads from a place', for: H, side: 'in', dur: 2.6, ease: 'inout', part: 'fill', sides: both, pick: true, colors: 1, ctl: [C('soft', 'Soft edge', 0, 1, .05, .2), C('front', 'Bright front', 0, 1, .05, .6), C('rough', 'Uneven', 0, 3, .05, .5)] },
  { id: 'ink', name: 'Ink soaks in', for: H, side: 'in', dur: 3, ease: 'out', part: 'fill', sides: both, pick: true, ctl: [C('soft', 'Soft edge', 0, 1, .05, .12), C('front', 'Wet edge', 0, 1, .05, 0), C('rough', 'Uneven', 0, 3, .05, 1.6)] },
  { id: 'inward', name: 'From the border inwards', for: H, side: 'in', dur: 2, ease: 'inout', part: 'fill', sides: both, ctl: [C('soft', 'Soft edge', 0, 1, .05, .25), C('front', 'Bright front', 0, 1, .05, .3)] },
  { id: 'mosaic', name: 'Tiles', for: H, side: 'in', dur: 2, ease: 'linear', part: 'fill', sides: both, ctl: [C('cell', 'Tile', 12, 120, 1, 34, 'px'), C('soft', 'Soft edge', 0, 1, .05, .1), C('front', 'Flash', 0, 1, .05, .8)] },
  { id: 'spiral', name: 'Spiral', for: H, side: 'in', dur: 2.6, ease: 'inout', part: 'fill', sides: both, ctl: [C('n', 'Turns', 2, 14, 1, 6), C('soft', 'Soft edge', 0, 1, .05, .04), C('front', 'Bright front', 0, 1, .05, .5)] },
  { id: 'terrain', name: 'Climbs the mountains', for: H, side: 'in', dur: 3, ease: 'inout', part: 'fill', sides: both, ctl: [C('soft', 'Soft edge', 0, 1, .05, .12), C('front', 'Bright front', 0, 1, .05, .5)] },
  { id: 'dots', name: 'Halftone dots', for: H, side: 'in', dur: 2.2, ease: 'inout', part: 'fill', dir: 'angle', sides: both, ctl: [C('cell', 'Dot', 6, 60, 1, 20, 'px')] },
  { id: 'brush', name: 'Painted', for: H, side: 'in', dur: 2.8, ease: 'inout', part: 'fill', dir: 'angle', sides: both, ctl: [C('n', 'Strokes', 3, 24, 1, 9)] },
  { id: 'hatch', name: 'Pencil hatching', for: H, side: 'in', dur: 2.6, ease: 'inout', part: 'fill', dir: 'angle', sides: both, ctl: [C('gap', 'Distance', 4, 40, 1, 11, 'px'), C('cross', 'Crossed', 0, 1, 1, 1)] },
  { id: 'curtain', name: 'Strips from both ends', for: H, side: 'in', dur: 1.8, ease: 'inout', part: 'fill', dir: 'angle', sides: both, ctl: [C('n', 'Strips', 3, 40, 1, 14)] },
  // the map around an area
  { id: 'desat', name: 'Rest loses colour', for: H, side: 'in', dur: 1.2, ease: 'inout', part: 'rest', sides: both, ctl: [C('much', 'Amount', 0, 1, .05, 1)] },
  { id: 'mono', name: 'Rest in one colour', for: H, side: 'in', dur: 1.2, ease: 'inout', part: 'rest', sides: both, colors: 1 },
  { id: 'restblur', name: 'Rest out of focus', for: H, side: 'in', dur: 1.3, ease: 'inout', part: 'rest', sides: both, ctl: [C('size', 'Blur', 4, 80, 1, 34, 'px')] },
  { id: 'pixels', name: 'Rest breaks into squares', for: H, side: 'in', dur: 1.4, ease: 'inout', part: 'rest', sides: both, ctl: [C('size', 'Square', 6, 90, 1, 38, 'px')] },
  { id: 'isolate', name: 'Cut out of paper', for: H, side: 'in', dur: 1.2, ease: 'inout', part: 'rest', sides: both, colors: 1 },
  { id: 'spot', name: 'Spotlight', for: H, side: 'in', dur: 1.6, ease: 'inout', part: 'rest', sides: both, dir: 'angle', ctl: [C('size', 'Size', .6, 3, .05, 1.15)] },
  { id: 'iris', name: 'Closing circle', for: H, side: 'in', dur: 1.5, ease: 'cinematic', part: 'rest', sides: both, colors: 1, ctl: [C('size', 'Size', .6, 3, .05, 1.12)] },
  { id: 'lift', name: 'Lifted piece', for: H, side: 'in', dur: 1.4, ease: 'cinematic', part: 'rest', sides: both, colors: 1, ctl: [C('far', 'Height', 5, 160, 1, 46, 'px')] },
  { id: 'lens', name: 'Magnifying glass', for: H, side: 'in', dur: 1.3, ease: 'cinematic', part: 'rest', sides: both, colors: 1, ctl: [C('size', 'Size', 120, 1000, 10, 520, 'px'), C('zoom', 'Magnifies', 1, 4, .05, 1.8), C('x', 'Across', -1, 1, .01, 0), C('y', 'Up', -1, 1, .01, 0)] },
  { id: 'frame', name: 'Target frame', for: H, side: 'in', dur: 1.2, ease: 'cinematic', part: 'rest', sides: both, colors: 1 },
  { id: 'draw', name: 'Border', for: H, side: 'in', dur: 2, ease: 'cinematic', part: 'border', sides: both, old: true },
  { id: 'fillup', name: 'Fill rises', for: H, side: 'in', dur: 2, ease: 'inout', part: 'fill', dir: 'angle', sides: both, ctl: [C('wave', 'Wave', 0, 1, .05, .4), C('soft', 'Soft edge', 0, 1, .05, .15)] },
  { id: 'center', name: 'From the centre', for: H, side: 'in', dur: 1.6, ease: 'cinematic', part: 'fill', sides: both, ctl: [C('soft', 'Soft edge', 0, 1, .05, .25), C('x', 'Centre across', -1, 1, .05, 0), C('y', 'Centre up', -1, 1, .05, 0)] },
  { id: 'wipe', name: 'Wipe', for: H, side: 'in', dur: 1.4, ease: 'inout', part: 'fill', dir: 'angle', sides: both, ctl: [C('soft', 'Soft edge', 0, 1, .05, .1)] },
  { id: 'beat', name: 'Pulse', for: H, side: 'loop', dur: 0, every: 1.8, part: 'beat' },
  { id: 'neon', name: 'Glowing outline', for: H, side: 'in', dur: 1.2, ease: 'linear', part: 'glow', colors: 1, sides: both, ctl: [C('width', 'Glow width', 4, 60, 1, 24, 'px')] },
  { id: 'sweep', name: 'Radar sweep', for: H, side: 'in', dur: 2.2, ease: 'linear', part: 'fill', dir: 'turn', sides: both, ctl: [C('trail', 'Bright edge', 0, 1, .05, .5)] },
  { id: 'raise', name: '3D block', for: H, side: 'in', dur: 1.6, ease: 'cinematic', part: 'height', sides: both, ctl: [C('km', 'Height', 5, 600, 5, 120, 'km')] },
  { id: 'gradient', name: 'Gradient', for: H, side: 'loop', dur: 0, every: 5, part: 'paint', colors: 2, dir: 'angle', ctl: [C('move', 'Movement', 0, 1, .05, 1)] },
  { id: 'shine', name: 'Light sweep', for: H, side: 'loop', dur: 0, every: 3, part: 'shine', colors: 1, dir: 'angle', ctl: [C('width', 'Width', .05, .8, .01, .22), C('rest', 'Pause', 0, .9, .05, .4)] },
  { id: 'blinds', name: 'Mask', for: H, side: 'in', dur: 1.5, ease: 'inout', part: 'fill', dir: 'angle', sides: both, ctl: [C('n', 'Strips', 2, 24, 1, 9)] },
  { id: 'pop', name: 'Spring up', for: H, side: 'in', dur: 1.3, ease: 'linear', part: 'size', sides: both },
  { id: 'parts', name: 'Region by region', for: H, side: 'in', dur: 3.5, ease: 'linear', part: 'fill', sides: both, dir: 'angle', ctl: [C('soft', 'Overlap', .05, 1, .05, .35)] },
  { id: 'focus', name: 'Focus', for: H, side: 'in', dur: 1.4, ease: 'inout', part: 'rest', sides: both, ctl: [C('dim', 'Darken the rest', 0, .95, .01, .62), C('edge', 'Light at the border', 0, 1, .05, .5)] },
  // routes: vehicle, drawing, trail, departure and arrival are separate parts
  { id: 'takeoff', name: 'Takeoff', for: R, side: 'in', dur: 1.4, ease: 'inout', part: 'depart', ctl: [C('share', 'Length', .05, .45, .01, .2)] },
  { id: 'landing', name: 'Landing', for: R, side: 'out', dur: 1.4, ease: 'inout', part: 'arrive', ctl: [C('share', 'Length', .05, .45, .01, .2)] },
  { id: 'ramp', name: 'Speed ramp', for: R, side: 'loop', dur: 0, part: 'speed', ctl: [C('mid', 'Fastest at', .15, .85, .01, .5)] },
  { id: 'glowtrail', name: 'Glowing trail', for: R, side: 'loop', dur: 0, every: 1.6, part: 'glow', colors: 1 },
  { id: 'fadetrail', name: 'Fading trail', for: R, side: 'loop', dur: 0, part: 'trail', ctl: [C('len', 'Length', .02, 1, .01, .35)] },
  { id: 'march', name: 'Moving dashes', for: R, side: 'loop', dur: 0, every: 1, part: 'dash', ctl: [C('dash', 'Dash', 1, 12, .5, 3.5), C('gap', 'Gap', 1, 12, .5, 3)] },
  { id: 'double', name: 'Double line', for: R, side: 'loop', dur: 0, part: 'line', colors: 1, ctl: [C('gap', 'Distance', 1, 8, .1, 2.6)] },
  { id: 'lights', name: 'Travelling pulse', for: R, side: 'loop', dur: 0, every: 1.6, part: 'lights', colors: 1, ctl: [C('n', 'Pulses', 1, 8, 1, 3), C('size', 'Length', .02, .4, .01, .1)] },
  { id: 'sway', name: 'Sway', for: R, side: 'loop', dur: 0, every: 1.7, part: 'sway' },
  { id: 'bank', name: 'Banking', for: R, side: 'loop', dur: 0, part: 'bank' },
  { id: 'springoff', name: 'Spring departure', for: R, side: 'in', dur: 1.5, ease: 'linear', part: 'depart' },
  { id: 'comet', name: 'Comet', for: R, side: 'loop', dur: 0, part: 'trail', colors: 1, ctl: [C('len', 'Length', .02, .6, .01, .18), C('dust', 'Sparks', 0, 1, .05, .6)] },
  { id: 'tip', name: 'Drawing point', for: R, side: 'loop', dur: 0, part: 'tip', colors: 1 },
  { id: 'radarA', name: 'Radar at departure', for: R, side: 'in', dur: 2.2, ease: 'out', part: 'depart-ring', colors: 1, ctl: [C('size', 'Size', 40, 500, 5, 150, 'px')] },
  { id: 'radarB', name: 'Radar at arrival', for: R, side: 'out', dur: 2.2, ease: 'out', part: 'arrive-ring', colors: 1, ctl: [C('size', 'Size', 40, 500, 5, 170, 'px')] },
  { id: 'shadowline', name: 'Shadow on the ground', for: R, side: 'loop', dur: 0, part: 'ground' },
  { id: 'contrail', name: 'Vapour trails', for: R, side: 'loop', dur: 0, part: 'line', ctl: [C('len', 'Length', .05, 1, .01, .5)] },
  { id: 'stems', name: 'Height lines', for: R, side: 'loop', dur: 0, part: 'stems', colors: 1, ctl: [C('n', 'Lines', 4, 60, 1, 22)] },
  { id: 'gates', name: 'Gates of light', for: R, side: 'loop', dur: 0, part: 'gates', colors: 1, ctl: [C('n', 'Gates', 1, 14, 1, 5), C('size', 'Size', 15, 160, 1, 58, 'px')] },
  { id: 'loop', name: 'Loop in the air', for: R, side: 'loop', dur: 0, part: 'line', ctl: [C('size', 'Size', 20, 240, 5, 95, 'px')] },
  { id: 'formation', name: 'Formation', for: R, side: 'loop', dur: 0, part: 'group', ctl: [C('n', 'Others', 1, 4, 1, 4), C('gap', 'Distance', .4, 3, .1, 1.2)] },
  { id: 'fan', name: 'All at once from one place', for: R, side: 'loop', dur: 0, part: 'line', colors: 1, ctl: [C('height', 'Height', 0, 2, .05, .8)] },
  { id: 'ticks', name: 'Distance scale', for: R, side: 'loop', dur: 0, part: 'scale', colors: 1, ctl: [C('n', 'Numbers', 2, 12, 1, 5)] },
  { id: 'runway', name: 'Runway lights', for: R, side: 'loop', dur: 0, part: 'runway', colors: 1, ctl: [C('size', 'Size', 60, 600, 5, 210, 'px')] },
  { id: 'road', name: 'Road is built', for: R, side: 'loop', dur: 0, part: 'line', colors: 1, ctl: [C('width', 'Width', 1, 8, .1, 3)] },
  { id: 'rail', name: 'Railway is laid', for: R, side: 'loop', dur: 0, part: 'line', colors: 1, ctl: [C('width', 'Width', 1, 8, .1, 2.6)] },
  { id: 'steps', name: 'Footprints', for: R, side: 'loop', dur: 0, part: 'line', colors: 1, ctl: [C('gap', 'Step', 2, 14, .1, 4.4)] },
  { id: 'miles', name: 'Milestones', for: R, side: 'loop', dur: 0, part: 'scale', colors: 1, ctl: [C('n', 'Stones', 2, 14, 1, 6)] },
  { id: 'brushline', name: 'Brush stroke', for: R, side: 'loop', dur: 0, part: 'line', colors: 1, ctl: [C('width', 'Width', 1, 14, .1, 5)] },
  { id: 'chevrons', name: 'Moving arrows', for: R, side: 'loop', dur: 0, every: .5, part: 'line', colors: 1, ctl: [C('gap', 'Distance', 2, 14, .1, 4.6)] },
  { id: 'stitch', name: 'Stitches', for: R, side: 'loop', dur: 0, part: 'line', colors: 1, ctl: [C('gap', 'Distance', 1.5, 8, .1, 2.8)] },
  { id: 'straighten', name: 'Straight line becomes the road', for: R, side: 'in', dur: 2.8, ease: 'inout', part: 'line', colors: 1 },
  { id: 'wake', name: 'Bow waves', for: R, side: 'loop', dur: 0, part: 'behind', ctl: [C('len', 'Length', .03, .8, .01, .3)] },
  { id: 'convoy', name: 'Convoy', for: R, side: 'loop', dur: 0, part: 'group', ctl: [C('n', 'Vehicles', 2, 9, 1, 4), C('gap', 'Distance', .01, .2, .005, .065)] },
  { id: 'dust', name: 'Dust', for: R, side: 'loop', dur: 0, part: 'behind', colors: 1, ctl: [C('len', 'Length', .03, .6, .01, .2)] },
  { id: 'caravan', name: 'Caravan', for: R, side: 'loop', dur: 0, part: 'line', colors: 1, ctl: [C('n', 'Camels', 1, 12, 1, 5), C('gap', 'Distance', .01, .2, .002, .075)] },
  { id: 'voyage', name: 'Sea voyage', for: R, side: 'loop', dur: 0, part: 'behind', colors: 1 },
  { id: 'campaign', name: 'Advancing arrow', for: R, side: 'loop', dur: 0, part: 'line', colors: 1, ctl: [C('width', 'Width', 2, 24, .5, 9)] },
  { id: 'sketch', name: 'Drawn with a pen', for: M, side: 'in', dur: 1.8, ease: 'inout', part: 'scale', sides: both },
  { id: 'press', name: 'Pressed in wax', for: M, side: 'in', dur: 1.1, ease: 'linear', part: 'scale' },
];
const byId = new Map(FX.map(f => [f.id, f]));
export const fxKind = (k: string) => byId.get(k)!;
export const fxFor = (t: Layer['type']) => FX.filter(f => f.for.includes(t) && !f.old);
export const fxV = (f: Fx, id: string) => f.v?.[id] ?? fxKind(f.k).ctl?.find(c => c.id === id)?.def ?? 0;
export function makeFx(k: string, x: Partial<Fx> = {}): Fx { const q = byId.get(k)!; return { id: uid(), k, name: q.name, side: q.side, at: 0, dur: q.dur, power: 1, ...(q.every ? { every: q.every } : {}), ...(q.ease ? { ease: ease(q.ease) } : {}), ...x }; }

// ---------- time
const curve = (e: Ease | undefined, u: number) => { if (!e) return u; u = clamp(u, 0, 1); return e.k === 'bezier' ? bezier(e.p, u) : e.k === 'hold' ? (u >= 1 ? 1 : 0) : e.k === 'free' ? segCurve(e, 1, 1, u) : u; };
/** How far an animation is: 0 hidden or not begun, 1 finished. On the way out it runs back from 1 to 0. `raw` leaves its curve out. */
export function phaseOf(f: Fx, l: Layer, t: number, raw = false): number {
  const local = t - lifeStart(l), u = f.side === 'out' ? (lifeDur(l) - f.at - local) / Math.max(.01, f.dur) : (local - f.at) / Math.max(.01, f.dur); return raw ? clamp(u, 0, 1) : curve(f.ease, u);
}
/** Rounds done by a repeating animation, or null while it rests. */
export function roundOf(f: Fx, l: Layer, t: number): number | null { const x = t - lifeStart(l) - f.at; if (x < 0 || f.dur > 0 && x > f.dur) return null; const n = x / Math.max(.05, f.every ?? 1); return f.rev ? -n : n; }
/** Stretch of scene time an animation covers, for the timeline. */
export function fxSpan(f: Fx, l: Layer): [number, number] { const a = lifeStart(l), d = lifeDur(l); if (f.k === 'radarB') { const z = arrival(l as RouteLayer) + f.at; return [z, z + f.dur]; } if (f.side === 'out') return [a + d - f.at - f.dur, a + d - f.at]; return [a + f.at, a + (f.dur > 0 ? Math.min(d, f.at + f.dur) : d)]; }
export const active = (l: Layer) => l.fx?.filter(f => !f.off && fxKind(f.k)) ?? [];
export const springy = (x: number) => x <= 0 ? 0 : x >= 1 ? 1 : 1 + 2 ** (-9 * x) * Math.sin((x * 9 - .75) * Math.PI * 2 / 3) * 1;
export const falling = (x: number) => { const n = 7.5625, d = 2.75; if (x < 1 / d) return n * x * x; if (x < 2 / d) return n * (x -= 1.5 / d) * x + .75; if (x < 2.5 / d) return n * (x -= 2.25 / d) * x + .9375; return n * (x -= 2.625 / d) * x + .984375; };

/** What the animations of a text, point, picture or shape add up to at one moment. */
export interface Pose { a: number; dx: number; dy: number; s: number; sx: number; rot: number; blur: number; space: number; masks: { dir: number; f: number; soft: number }[]; letters: { f: number; how: 'type' | 'chars' | 'words'; far: number; soft: number; caret: boolean } | null; ground: number; extra: { f: Fx; u: number; n: number | null; x?: number }[] }
export function pose(l: Layer, t: number): Pose | null {
  const fx = active(l); if (!fx.length) return null; const p: Pose = { a: 1, dx: 0, dy: 0, s: 1, sx: 1, rot: 0, blur: 0, space: 0, masks: [], letters: null, ground: 0, extra: [] };
  for (const f of fx) {
    const e = f.side === 'loop' ? 1 : phaseOf(f, l, t), x = f.side === 'loop' ? 1 : phaseOf(f, l, t, true), q = 1 - e, k = f.power, n = f.side === 'loop' ? roundOf(f, l, t) : null, d = ((f.dir ?? 90) + (f.rev ? 180 : 0)) * Math.PI / 180, v = (id: string) => fxV(f, id);
    switch (f.k) {
      case 'fade': p.a *= 1 - q * Math.min(1, k); break;
      case 'slide': p.dx -= Math.cos(d) * v('far') * k * q; p.dy += Math.sin(d) * v('far') * k * q; p.a *= clamp(e * 1.6, 0, 1); break;
      case 'type': case 'chars': case 'words': p.letters = { f: e, how: f.k, far: v('far') * k * (f.rev ? -1 : 1), soft: v('soft'), caret: f.k === 'type' && v('caret') > 0 && x < 1 }; break;
      case 'track': p.space += (v('from')) * k * q; p.a *= clamp(e * 1.5, 0, 1); break;
      case 'grow': p.s *= Math.max(0, 1 + (v('from') - 1) * k * q); p.a *= clamp(e * 2, 0, 1); break;
      case 'mask': p.masks.push({ dir: d, f: e, soft: v('soft') }); break;
      case 'blurin': p.blur += v('size') * k * q; p.a *= clamp(e * 1.4, 0, 1); break;
      case 'spring': { const z = springy(x); p.s *= Math.max(0, 1 + (z - 1) * Math.min(1.6, k)); p.rot += v('turn') * (1 - z); p.a *= clamp(x * 6, 0, 1); break; }
      case 'drop': { const h = 1 - falling(clamp(x / .82, 0, 1)); p.dy -= v('far') * k * h; p.ground = Math.max(p.ground, h); const sq = x > .3 && x < .55 ? Math.sin((x - .3) / .25 * Math.PI) * .14 : 0; p.s *= 1 - sq * .6; p.sx *= 1 + sq * 1.4; p.a *= clamp(x * 7, 0, 1); break; }
      case 'bounce': if (n !== null) { const z = ((n % 1) + 1) % 1, h = 4 * z * (1 - z), w = z < .08 || z > .92 ? 1 - Math.min(z, 1 - z) / .08 : 0; p.dy -= v('far') * k * h; p.ground = Math.max(p.ground, h * .5); p.sx *= 1 + w * .16 * k; p.s *= 1 - w * .08 * k; } break;
      case 'breathe': if (n !== null) p.s *= 1 + .14 * k * (.5 - .5 * Math.cos(n * Math.PI * 2)); break;
      case 'float': if (n !== null) { const h = .5 - .5 * Math.cos(n * Math.PI * 2); p.dy -= v('far') * k * (.4 + h * .6); p.ground = Math.max(p.ground, .25 + h * .3); } break;
      case 'third': case 'callout': p.extra.push({ f, u: e, n }); break;
      default: p.extra.push({ f, u: f.side === 'loop' ? 1 : e, n: f.side === 'loop' ? n : x, x });
    }
  }
  return p;
}
/** What the animations of an area add up to. `paint` lists reveals and fills that are drawn as a picture lying on the ground. */
export interface Area { fill: number; line: number; draw: number; glow: number; glowW: number; glowC?: string; dim: number | null; up: number; wide: number; edge: number; paint: { f: Fx; u: number; n: number | null }[]; scale: number; /** Borders drawn over the map. */ own: Run[]; /** What happens to the map around it. */ rest: Run[]; /** The map's own border steps aside. */ hide: boolean }
export interface Run { f: Fx; u: number; n: number | null; x: number }
export function area(l: HighlightLayer, t: number): Area | null {
  const fx = active(l); if (!fx.length) return null; const p: Area = { fill: 1, line: 1, draw: 1, glow: 0, glowW: 0, dim: null, up: 0, wide: 1, edge: 0, paint: [], scale: 1, own: [], rest: [], hide: false };
  for (const f of fx) {
    const e = f.side === 'loop' ? 1 : phaseOf(f, l, t), x = f.side === 'loop' ? 1 : phaseOf(f, l, t, true), k = f.power, n = f.side === 'loop' ? roundOf(f, l, t) : null, v = (id: string) => fxV(f, id);
    switch (f.k) {
      case 'fade': { const a = 1 - (1 - e) * Math.min(1, k); p.fill *= a; p.line *= a; break; }
      case 'draw': p.draw = Math.min(p.draw, f.rev ? e : e); break;
      case 'beat': if (n !== null) { const z = .5 - .5 * Math.cos(n * Math.PI * 2); p.fill *= 1 + (z - .35) * .9 * k; p.wide *= 1 + z * .6 * k; p.glow += z * .5 * k; } break;
      case 'neon': { const fl = x < 1 && x > 0 ? (x < .12 || (x > .2 && x < .3) || x > .42 ? 1 : .15) : 1; p.glow += e * fl * k * (.82 + .18 * Math.sin((t - lifeStart(l)) * 5)); p.glowW = v('width') * k; p.glowC = f.color; p.wide *= 1 + .3 * k * e; break; }
      case 'raise': p.up += v('km') * k * e; break;
      case 'focus': p.dim = Math.max(p.dim ?? 0, v('dim') * Math.min(1.5, k) * e); p.edge += v('edge') * k * e; break;
      case 'pop': p.scale *= Math.max(0, 1 + (springy(x) - 1) * Math.min(1.5, k)); p.paint.push({ f, u: x, n }); break;
      default: { const part = fxKind(f.k).part, run = { f, u: e, n, x }; if (part === 'border' || part === 'runner' || part === 'echo') { p.own.push(run); if (part === 'border') p.hide = true; } else if (part === 'rest') p.rest.push(run); else p.paint.push({ f, u: e, n }); }
    }
  }
  return p;
}
/** A speed ramp and a spring at the start change how far along the way the traveller is. */
export function warp(l: RouteLayer, f: number, t: number): number {
  for (const x of active(l)) {
    /* a third of the speed stays even, so the slow ends never look like a stop */ if (x.k === 'ramp') { const m = fxV(x, 'mid'), k = 1 + 2.2 * x.power, n = l.legs?.length || 1, i = Math.min(n - 1, Math.floor(f * n + 1e-9)), u = clamp(f * n - i, 0, 1), g = u < m ? m * (u / m) ** k : 1 - (1 - m) * ((1 - u) / (1 - m)) ** k; f = (i + g * .68 + u * .32) / n; }
    if (x.k === 'springoff') { const u = phaseOf(x, l, t, true); if (u < 1) f = clamp(f + (1 - u) ** 2 * Math.sin(u * Math.PI * 5) * .035 * x.power * Math.min(1, u * 6), 0, 1); }
  }
  return f;
}
export const hasFx = (l: Layer, k: string) => active(l).find(f => f.k === k);

// ---------- presets
export interface Preset { id: string; cat: Cat; name: string; note: string; fx: (l?: Layer) => Fx[]; /** Plain values it sets on the element. */ set?: (l: any) => void; /** Travels it suits. Without it, all. */ by?: ('air' | 'road' | 'rail' | 'sea')[]; /** Goes on every element of this kind, one after another. */ all?: boolean }
const P = (cat: Cat, id: string, name: string, note: string, fx: Preset['fx'], set?: Preset['set'], by?: Preset['by']): Preset => ({ id, cat, name, note, fx, set, by });
const land = (l: any) => { if (!l.legs && (l.head === 'plane' || l.head === 'paper')) l.head = 'car'; }, F = makeFx, heads = (l: any, h: string) => { l.head = h; l.legs?.forEach((g: any) => { if (g.src === 'flight' || h === 'none') g.head = h; }); }, lines = (l: any, x: any) => { Object.assign(l, x); l.legs?.forEach((g: any) => { for (const k of ['width', 'color', 'dash', 'height']) if (k in x) delete g[k]; }); };
const plane = (l: any) => { if (l.head === 'none' || l.head === 'dot' || l.head === 'paper') heads(l, 'plane'); };
const plainText = (l: any) => { l.style.look = 'plain'; };
const line3 = (l: any) => { l.line = Math.max(3.5, l.line); l.fill = Math.min(l.fill, .12); l.dim = 0; }, full = (l: any) => { l.fill = Math.max(.5, l.fill); }, calm = (l: any) => { l.dim = 0; l.fill = Math.min(l.fill, .08); l.glow = Math.min(l.glow, .3); l.line = Math.min(l.line, 2.5); };
const air = (l: any) => { lines(l, { dash: 'solid', trail: 0, height: .55, glow: .6 }); l.ghost = false; plane(l); }, still = (l: any) => { land(l); lines(l, { dash: 'solid', trail: 0, glow: .3 }); l.ghost = false; }, old = (l: any) => { lines(l, { color: '#5a2a16', glow: 0, trail: 0, width: 5, height: 0 }); l.ghost = false; oldName(l); }, oldName = (l: any) => { l.style = { ...l.style, font: /[\u0600-\u06ff]/.test(l.text ?? '') ? 'kufi' : 'caslon', look: 'plain', caps: false, tracking: .02 }; };
export const PRESETS: Preset[] = [
  P('flight', 'r-classic', 'Classic flight', 'A plane draws a clean arc over a dotted guide', () => [F('bank', { power: .6 })], l => { lines(l, { width: 5, dash: 'solid', height: .35, glow: .6, trail: 0 }); l.ghost = true; plane(l); }),
  P('flight', 'r-arc', 'Cinematic arc', 'A high arc with its shadow on the ground', () => [F('shadowline'), F('bank'), F('ramp', { power: .45 })], l => { lines(l, { width: 6, dash: 'solid', height: .95, glow: 1.2, trail: 0 }); l.ghost = false; plane(l); }, ['air']),
  P('flight', 'r-takeoff', 'Takeoff and landing', 'Climbs, cruises level and comes down again', () => [F('takeoff'), F('landing'), F('shadowline', { power: .8 })], l => { lines(l, { height: .5, trail: 0 }); plane(l); }, ['air']),
  P('flight', 'r-ramp', 'Cinematic speed ramp', 'Slow, then very fast, then slow', () => [F('ramp')]),
  P('route', 'r-glow', 'Glowing trail', 'The line shines and breathes with light', () => [F('glowtrail')], l => lines(l, { glow: 1.6, dash: 'solid', trail: 0 })),
  P('route', 'r-fade', 'Fading trail', 'The line melts away behind the traveller', () => [F('fadetrail')], l => { l.ghost = false; }),
  P('route', 'r-dash', 'Animated dashes', 'Dashes keep flowing in the direction of travel', () => [F('march')], l => lines(l, { glow: .3 })),
  P('route', 'r-double', 'Double line', 'Two thin rails side by side', () => [F('double')], l => lines(l, { width: 4, glow: .3, dash: 'solid' })),
  P('route', 'r-pulse', 'Travelling pulse', 'Points of light run along the finished line', () => [F('lights')], l => lines(l, { glow: .5, dash: 'solid' })),
  P('flight', 'r-paper', 'Paper plane', 'A folded plane sways over a dotted line', () => [F('sway'), F('bank', { power: 1.4 })], l => { lines(l, { dash: 'dotted', width: 5, glow: 0, height: .5 }); heads(l, 'paper'); l.ghost = false; }, ['air']),
  P('flight', 'r-elastic', 'Elastic departure', 'Pulls back, then springs away', () => [F('springoff')]),
  P('route', 'r-comet', 'Comet trail', 'A bright head with a tapering tail and sparks', () => [F('comet')], l => { lines(l, { glow: 0 }); heads(l, 'dot'); l.ghost = false; }),
  P('route', 'r-draw', 'Progressive draw', 'Only the line, led by a point of light', () => [F('tip')], l => { lines(l, { dash: 'solid', trail: 0 }); l.head = 'none'; l.legs?.forEach((g: any) => { g.head = 'none'; }); l.ghost = false; }),
  P('flight', 'r-radar', 'Radar departure and arrival', 'A radar ring opens at both ends', () => [F('radarA'), F('radarB')]),
  P('route', 'r-doc', 'Minimal documentary', 'A hairline and a small dot, nothing else', () => [F('fade', { dur: .6 })], l => { lines(l, { width: 2, glow: 0, dash: 'solid', height: .18, color: '#FFFFFF', trail: 0 }); heads(l, 'dot'); l.headScale = .45; l.ghost = false; if (l.style) l.style.look = 'plain'; }),

  P('flight', 'w-contrail', 'Vapour trails', 'Two white trails spread and fade behind the engines', () => [F('contrail'), F('bank')], l => { air(l); lines(l, { glow: 0, height: .4 }); }, ['air']),
  P('flight', 'w-stems', 'Altitude profile', 'Fine lines hang from the arc down to its track on the ground', () => [F('stems')], l => { air(l); lines(l, { height: .9, glow: .4 }); }, ['air']),
  P('flight', 'w-gates', 'Gates of light', 'Flies through rings that flash as it passes', () => [F('gates')], l => { air(l); lines(l, { height: .5 }); }, ['air']),
  P('flight', 'w-loop', 'Loop', 'Flies one full loop half way', () => [F('loop')], l => { air(l); lines(l, { height: .3 }); }, ['air']),
  P('flight', 'w-formation', 'Formation', 'Five planes keep their places in a V', () => [F('formation'), F('fadetrail')], l => { air(l); }, ['air']),
  P('flight', 'w-fan', 'One to many', 'Lines leave the first stop for all the others together', () => [F('fan')], l => { air(l); }, ['air']),
  P('flight', 'w-ticks', 'Distance scale', 'A ruler along the way and a running number of kilometres', () => [F('ticks')], l => { air(l); lines(l, { glow: 0, width: 4 }); }),
  P('flight', 'w-runway', 'Final approach', 'Runway lights lead it down', () => [F('landing'), F('runway')], l => { air(l); lines(l, { height: .45 }); }, ['air']),
  P('route', 'y-road', 'Road building', 'Tarmac with a dashed centre line grows ahead of you', () => [F('road')], still),
  P('route', 'y-rail', 'Railway', 'Sleepers drop, then the rails close behind them', () => [F('rail')], still),
  P('route', 'y-steps', 'Footprints', 'Left, right, left, right', () => [F('steps')], l => { still(l); l.head = 'none'; l.legs?.forEach((g: any) => { g.head = 'none'; }); }),
  P('route', 'y-miles', 'Milestones', 'Stones with the distance rise beside the road', () => [F('miles')], still),
  P('route', 'y-brush', 'Brush stroke', 'One wide stroke that runs dry', () => [F('brushline')], l => { still(l); l.head = 'none'; l.legs?.forEach((g: any) => { g.head = 'none'; }); }),
  P('route', 'y-chevrons', 'Moving arrows', 'Arrows keep streaming towards the destination', () => [F('chevrons')], still),
  P('route', 'y-stitch', 'Stitched', 'Sewn onto the map, cross by cross', () => [F('stitch')], l => { still(l); l.head = 'none'; l.legs?.forEach((g: any) => { g.head = 'none'; }); }),
  P('route', 'y-morph', 'Straight to real road', 'A straight line bends into the true road', () => [F('straighten')], l => { still(l); l.head = 'none'; l.legs?.forEach((g: any) => { g.head = 'none'; }); }, ['road', 'rail', 'sea']),
  P('route', 'y-wake', 'Bow waves', 'Waves open behind a ship', () => [F('wake'), F('fadetrail')], l => { still(l); heads(l, 'ship'); }),
  P('route', 'y-convoy', 'Convoy', 'Several vehicles drive one behind the other', () => [F('convoy')], l => { still(l); if (l.head === 'none' || l.head === 'dot') heads(l, 'car'); }),
  P('route', 'y-dust', 'Dust trail', 'Dust rises from a desert track', () => [F('dust'), F('fadetrail')], l => { still(l); if (l.head === 'none' || l.head === 'dot') heads(l, 'car'); }),

  P('history', 'e-caravan', 'Caravan', 'Loaded camels walk along a dotted trail', () => [F('caravan')], l => { old(l); heads(l, 'camel'); }),
  P('history', 'e-voyage', 'Sea voyage', 'A dhow under sail with small waves behind it', () => [F('voyage')], l => { old(l); lines(l, { dash: 'dashed', width: 3 }); heads(l, 'sail'); }),
  P('history', 'e-campaign', 'Advancing arrow', 'A broad arrow grows across the land', () => [F('campaign')], l => { old(l); lines(l, { color: '#9b2f22' }); l.head = 'none'; l.stops = false; l.legs?.forEach((g: any) => { g.head = 'none'; }); }),
  P('history', 'e-inscription', 'Inscription', 'Old lettering written with a pen', () => [F('write', { dur: 3, color: '#3a2413' })], l => { l.style = { ...l.style, font: 'caslon', look: 'plain', tracking: .06 }; l.color = '#3a2413'; }),
  P('history', 'e-year', 'Year counter', 'Runs from one year to another, both are yours to set', () => [F('count', { dur: 4, v: { from: 1300, to: 1591 } })], l => { if (!/\d/.test(l.text)) l.text = '1591'; l.style = { ...l.style, font: 'caslon', look: 'plain', tracking: .04 }; l.color = '#3a2413'; }),
  P('history', 'e-kasbah', 'Fortress', 'A clay fortress is drawn on its place', () => [F('sketch')], l => { l.shape = 'kasbah'; l.size = Math.max(l.size, 92); l.color = '#c98a4b'; oldName(l); }),
  P('history', 'e-seal', 'Wax seal', 'A seal comes down and presses its star into the wax', () => [F('press')], l => { l.shape = 'seal'; l.size = Math.max(l.size, 92); l.color = '#a3261f'; oldName(l); }),
  P('history', 'e-compass', 'Compass rose', 'Opens point by point', () => [F('sketch', { dur: 2.4 })], l => { l.shape = 'rose'; l.size = Math.max(l.size, 240); l.color = '#a3261f'; l.text = ''; }),
  P('history', 'e-realm', 'Old realm', 'A hatched border closes and ink soaks into the land', () => [F('hachure'), F('ink', { at: .8, dur: 3 })], l => { l.color = '#a8432d'; l.lineColor = '#5a2a16'; l.line = 3; l.fill = .38; l.glow = 0; l.dim = 0; }),
  P('history', 'e-place', 'Ink dot', 'A pen circles the place and marks it', () => [F('sketch', { dur: 1 })], l => { l.shape = 'ink'; l.size = Math.max(l.size, 70); l.color = '#3a2413'; oldName(l); }),

  P('border', 'b-trace', 'Border draw', 'Drawn from one place, pick it on the map', () => [F('trace')], line3),
  P('border', 'b-dual', 'Two directions', 'Leaves one place both ways and meets on the far side', () => [F('dual')], line3),
  P('border', 'b-multi', 'From many points', 'Grows from several points until they join', () => [F('multi')], line3),
  P('border', 'b-runner', 'Travelling light', 'A light keeps running around the border', () => [F('fade', { dur: .6 }), F('runner')], line3),
  P('border', 'b-ink', 'Ink pen', 'A wet pen with thick and thin strokes', () => [F('inkline')], l => { line3(l); l.glow = 0; }),
  P('border', 'b-ants', 'Marching dashes', 'Dashes keep moving along the border', () => [F('fade', { dur: .5 }), F('ants')], line3),
  P('border', 'b-echo', 'Spreading contours', 'Copies of the outline travel outwards', () => [F('fade', { dur: .6 }), F('echo')], line3),
  P('border', 'b-gather', 'Pieces fly together', 'Scattered pieces turn and lock into place', () => [F('gather')], line3),
  P('border', 'b-beads', 'Dotted line', 'Dots pop up one after another', () => [F('beads')], line3),
  P('border', 'b-twin', 'Opposite lines', 'Two parallel lines run in opposite directions', () => [F('twin')], line3),
  P('border', 'b-ribbon', 'Atlas band', 'Alternating blocks like the frame of an old atlas', () => [F('ribbon')], l => { line3(l); l.glow = 0; }),
  P('border', 'b-circle', 'Circle to border', 'A circle bends until it is the border', () => [F('fromcircle')], line3),
  P('border', 'b-scan', 'Scanner', 'A line of light passes and leaves the border behind', () => [F('scanline')], line3),
  P('border', 'b-survey', 'Rough to exact', 'Survey points turn a rough polygon into the real border', () => [F('survey')], line3),
  P('border', 'b-electric', 'Electric', 'Sparks crackle along the border', () => [F('electric')], line3),
  P('border', 'h-neon', 'Neon switch-on', 'Flickers, then glows', () => [F('neon')], l => { line3(l); }),
  P('fill', 'h-fade', 'Fade in', 'Border and fill appear together', () => [F('fade', { dur: 1.2 })]),
  P('fill', 'h-fill', 'Progressive fill', 'Colour rises like water', () => [F('fillup')]),
  P('fill', 'h-center', 'Centre expansion', 'Grows out from the middle', () => [F('center')]),
  P('fill', 'h-wipe', 'Directional wipe', 'A straight edge uncovers it', () => [F('wipe', { dir: 0 })]),
  P('fill', 'h-pulse', 'Pulse', 'Fill and border beat gently', () => [F('fade', { dur: .6 }), F('beat')]),
  P('fill', 'h-radar', 'Radar reveal', 'A turning beam uncovers it', () => [F('sweep')]),
  P('fill', 'h-block', '3D extrusion', 'The area rises out of the map', () => [F('raise')], l => { l.fill = Math.max(.45, l.fill); }),
  P('fill', 'h-gradient', 'Gradient sweep', 'Two colours drift across it', () => [F('fade', { dur: .8 }), F('gradient', { dir: 30 })], l => { l.fill = Math.max(.55, l.fill); }),
  P('fill', 'h-shine', 'Light sweep', 'A band of light passes over', () => [F('fade', { dur: .8 }), F('shine', { dir: 20 })]),
  P('fill', 'h-mask', 'Mask reveal', 'Opens in strips like a blind', () => [F('blinds', { dir: 25 })]),
  P('fill', 'h-pop', 'Elastic pop up', 'Jumps up and settles', () => [F('pop')]),
  P('fill', 'h-parts', 'Region by region', 'Its regions light up one after another', () => [F('parts')]),
  P('fill', 'f-spread', 'Spread from a city', 'Flows through the country from a place you pick', () => [F('spread')], full),
  P('fill', 'f-ink', 'Ink diffusion', 'Soaks in unevenly, like ink on paper', () => [F('ink')], full),
  P('fill', 'f-inward', 'Edge to centre', 'Colour closes in from the border', () => [F('inward')], full),
  P('fill', 'f-mosaic', 'Mosaic', 'Small tiles flash and stay', () => [F('mosaic')], full),
  P('fill', 'f-spiral', 'Spiral', 'Winds out from the middle', () => [F('spiral')], full),
  P('fill', 'f-terrain', 'Rising over the land', 'Lowlands first, the highest peaks last', () => [F('terrain')], full),
  P('fill', 'f-dots', 'Halftone', 'Printed dots grow until they touch', () => [F('dots')], full),
  P('fill', 'f-brush', 'Brush strokes', 'Painted back and forth with a dry brush', () => [F('brush')], full),
  P('fill', 'f-hatch', 'Pencil hatching', 'Crossed pencil lines that stay as a pattern', () => [F('hatch')], full),
  P('fill', 'f-curtain', 'Interlocking strips', 'Strips come from both ends and close', () => [F('curtain')], full),
  P('focus', 'o-spot', 'Spotlight', 'A beam swings in and stops on the area', () => [F('spot')], calm),
  P('focus', 'o-desat', 'Colour only here', 'Everything else turns grey', () => [F('desat')], calm),
  P('focus', 'o-mono', 'One colour around it', 'The rest is printed in a single ink', () => [F('mono')], calm),
  P('focus', 'o-blur', 'Shallow focus', 'The rest slips out of focus', () => [F('restblur')], calm),
  P('focus', 'o-pixels', 'Breaks into squares', 'The rest loses its detail in blocks', () => [F('pixels')], calm),
  P('focus', 'o-cut', 'Paper cut-out', 'A sheet of paper with the area cut out of it', () => [F('isolate')], calm),
  P('focus', 'o-iris', 'Closing circle', 'The picture closes to a circle around the area', () => [F('iris')], calm),
  P('focus', 'o-lift', 'Lifted piece', 'The area lifts off the map with a real edge', () => [F('lift')], calm),
  P('focus', 'o-lens', 'Magnifying glass', 'A glass lands on the area and enlarges it', () => [F('lens')], calm),
  P('focus', 'o-frame', 'Target frame', 'Corners and guide lines close in on it', () => [F('frame')], calm),
  P('focus', 'h-focus', 'Documentary focus', 'The rest of the map steps back into the dark', () => [F('fade', { dur: 1 }), F('focus')], l => { l.dim = 0; l.line = Math.min(l.line, 2); l.glow = Math.min(l.glow, .3); l.fill = Math.min(l.fill, .1); }),

  P('text', 't-fade', 'Fade', 'Comes up softly', () => [F('fade')]),
  P('text', 't-up', 'Slide up', 'Rises into place', () => [F('slide', { dir: 90 })]),
  P('text', 't-down', 'Slide down', 'Settles from above', () => [F('slide', { dir: 270 })]),
  P('text', 't-left', 'Slide left', 'Comes in from the right', () => [F('slide', { dir: 180, v: { far: 160 } })]),
  P('text', 't-right', 'Slide right', 'Comes in from the left', () => [F('slide', { dir: 0, v: { far: 160 } })]),
  P('text', 't-type', 'Typewriter', 'Typed with a cursor', () => [F('type')]),
  P('text', 't-chars', 'Character reveal', 'Letters rise one by one', () => [F('chars')]),
  P('text', 't-words', 'Word reveal', 'Words rise one by one', () => [F('words')]),
  P('text', 't-track', 'Tracking expansion', 'Letters draw together as they appear', () => [F('track')]),
  P('text', 't-scale', 'Scale reveal', 'Lands from large to its size', () => [F('grow', { dur: .9, v: { from: 1.8 } })]),
  P('text', 't-mask', 'Mask reveal', 'Uncovered by a moving edge', () => [F('mask', { dir: 0 })]),
  P('text', 't-blur', 'Blur reveal', 'Comes into focus', () => [F('blurin')]),
  P('text', 't-pop', 'Elastic pop', 'Springs open', () => [F('spring')]),
  P('text', 't-third', 'Documentary lower third', 'A bar grows, name and second line slide out of it', () => [F('third')], l => { l.style.look = 'plain'; l.style.tracking = Math.min(l.style.tracking, .02); }),
  P('text', 't-callout', 'Geographic callout', 'A line runs from the place to the text', () => [F('callout')], l => { l.style.look = 'plain'; }),

  P('text', 't-lines', 'Line by line', 'Every line rises out of its own edge', () => [F('lines')]),
  P('text', 't-flip', 'Standing letters', 'Letters tilt up from flat to upright', () => [F('flip')]),
  P('text', 't-write', 'Ink outline', 'A pen follows the letters, then ink fills them', () => [F('write')], plainText),
  P('text', 't-split', 'Two halves', 'Upper and lower halves slide in and meet', () => [F('split')], plainText),
  P('text', 't-shutters', 'Shutters', 'Opens in thin horizontal slats', () => [F('shutters')], plainText),
  P('text', 't-scramble', 'Decoding', 'Random signs settle into the text', () => [F('scramble')], plainText),
  P('text', 't-marker', 'Marker pen', 'A stroke of colour with the words on it', () => [F('marker')], plainText),
  P('text', 't-count', 'Counting number', 'The number in the text counts up', () => [F('count')]),
  P('text', 't-curve', 'Curved title', 'Opens along an arc, as on old maps', () => [F('curve')], plainText),
  P('text', 't-underline', 'Rises from a line', 'A line is drawn and the words come out of it', () => [F('underline')], plainText),
  P('text', 't-stamp', 'Rubber stamp', 'Hits the map and leaves worn ink', () => [F('stamp')], l => { plainText(l); }),
  P('text', 't-unfold', 'Opens from the middle', 'Two bars part and uncover it', () => [F('unfold')], plainText),
  P('text', 't-glitch', 'Glitch', 'Broken colour slices snap into place', () => [F('glitch')], plainText),
  P('text', 't-liquid', 'Fills like water', 'An empty outline fills with a moving surface', () => [F('liquid')], plainText),
  P('text', 't-roll', 'Rolling letters', 'Letters roll like an old departure board', () => [F('roll')], plainText),
  P('text', 't-scatter', 'Letters fly together', 'Loose letters turn and find their place', () => [F('scatter')], plainText),
  P('text', 't-slam', 'Words slam in', 'One word at a time, large to small', () => [F('zoomwords')], plainText),
  P('text', 't-wave', 'Waving letters', 'Keeps moving like a flag', () => [F('fade', { dur: .6 }), F('wave')], plainText),
  P('text', 't-gleam', 'Light over the letters', 'A bright band crosses the text', () => [F('fade', { dur: .8 }), F('gleam')], plainText),
  P('text', 't-surface', 'Printed on the ground', 'Lies on the land and turns with the map', () => [F('fade', { dur: 1.2 }), F('surface')], plainText),

  P('marker', 'm-drop', 'Drop pin', 'Falls from the sky and settles', () => [F('drop')], l => { l.shape = 'pin'; }),
  P('marker', 'm-bounce', 'Bounce', 'Keeps hopping on its place', () => [F('grow', { dur: .4 }), F('bounce')], l => { l.shape = 'pin'; }),
  P('marker', 'm-pop', 'Scale pop', 'Grows quickly from nothing', () => [F('grow', { dur: .5, v: { from: 0 } })], l => { l.shape = 'dot'; }),
  P('marker', 'm-radar', 'Radar pulse', 'A beam turns around it', () => [F('fade', { dur: .5 }), F('radar')], l => { l.shape = 'dot'; }),
  P('marker', 'm-breathe', 'Breathing marker', 'Swells and rests', () => [F('fade', { dur: .6 }), F('breathe', { power: 1.6 })], l => { l.shape = 'dot'; }),
  P('marker', 'm-rings', 'Expanding rings', 'Rings leave it again and again', () => [F('fade', { dur: .5 }), F('rings')], l => { l.shape = 'dot'; }),
  P('marker', 'm-glow', 'Glow pulse', 'A soft light grows and fades', () => [F('fade', { dur: .5 }), F('halo')], l => { l.shape = 'dot'; }),
  P('marker', 'm-elastic', 'Elastic arrival', 'Swings in and wobbles to rest', () => [F('spring', { dur: 1.4, v: { turn: -35 } })], l => { l.shape = 'pin'; }),
  P('marker', 'm-callout', 'Line callout', 'A line leads from the place to its name', () => [F('callout')], l => { l.shape = 'dot'; l.style.look = 'plain'; }),
  P('marker', 'm-float', 'Floating marker', 'Hovers above its own shadow', () => [F('fade', { dur: .6 }), F('float')], l => { l.shape = 'pin'; }),
  P('marker', 'm-ripple', 'Ripple', 'Lands like a drop in water', () => [F('grow', { dur: .4, v: { from: 0 } }), F('ripple')], l => { l.shape = 'dot'; }),
  P('marker', 'm-side', 'Directional reveal', 'Uncovered from one side', () => [F('mask', { dir: 0, v: { soft: .4 } }), F('slide', { dir: 0, dur: .9, v: { far: 40 } })]),
  P('marker', 'm-fade', 'Minimal fade', 'A small dot fades in', () => [F('fade', { dur: 1 })], l => { l.shape = 'dot'; l.size = Math.min(l.size, 40); }),
  { ...P('marker', 'm-sequence', 'Sequential pins', 'All points of the scene drop one after another', () => [F('drop')], l => { l.shape = 'pin'; }), all: true },
  P('marker', 'm-lock', 'Target lock', 'Corners close in on the place', () => [F('fade', { dur: .3 }), F('lock')], l => { l.shape = 'dot'; }),
];
export const presetsFor = (t: Layer['type']) => PRESETS.filter(p => t === 'highlight' && ['border', 'fill', 'focus'].includes(p.cat) || t === 'route' && p.cat === 'flight' || p.cat === 'history' && p.fx(undefined).every(f => fxKind(f.k).for.includes(t)) || p.cat === (t === 'route' ? 'route' : t === 'marker' ? 'marker' : t === 'label' ? 'text' : '') || (p.cat === 'text' && (t === 'image' || t === 'shape') && p.fx().every(f => fxKind(f.k).for.includes(t))));
export const suits = (p: Preset, l: Layer) => { if (!presetsFor(l.type).includes(p)) return false; if (l.type !== 'route' || !p.by) return true; const m = l.legs?.length ? l.legs.map(g => travelMode(g.by)) : [l.mode === 'arc' ? 'air' as const : 'road' as const]; return m.some(x => p.by!.includes(x)); };
/** Adds animations to an element. One that works on the same part takes the place of the old one, the others stay. */
export function addFx(l: Layer, fx: Fx[], at?: number, dur?: number) {
  const have = l.fx ??= []; for (const f of fx) { const n: Fx = { ...f, id: uid(), ...(f.ease ? { ease: copyEase(f.ease) } : {}), ...(f.v ? { v: { ...f.v } } : {}) }; if (at !== undefined && n.side !== 'out') n.at = Math.max(0, at); if (dur) n.dur = dur; const part = fxKind(n.k).part, i = have.findIndex(h => fxKind(h.k)?.part === part && h.side === n.side); if (i >= 0) { delete l.anim?.[`fx:${have[i].id}:power`]; have[i] = n; } else have.push(n); }
  const ins = have.some(f => f.side === 'in' && !['route'].includes(l.type)), outs = have.some(f => f.side === 'out' && l.type !== 'route'); if (ins) l.inAnim = 'none'; if (outs) l.outAnim = 'none';
}
export function applyPreset(l: Layer, p: Preset, o: { at?: number; dur?: number; replace?: boolean } = {}) { if (o.replace) { for (const f of l.fx ?? []) delete l.anim?.[`fx:${f.id}:power`]; l.fx = []; } p.set?.(l); addFx(l, p.fx(l), o.at, o.dur); }
export const modeOf = (t: Transport) => travelMode(t);
