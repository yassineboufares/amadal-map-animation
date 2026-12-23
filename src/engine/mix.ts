/* Transitions that mix pictures: the last frame of one scene with the running frames of the next. Only one map is ever drawn. */
import type { Scene, TransitionKind } from './types';
import { clamp } from './types';
type G = CanvasRenderingContext2D; type Tr = Scene['trans'];
export const TRANS: { id: TransitionKind; name: string; note: string; dur: number; dir?: 'angle' | 'turn'; power?: boolean; preset: boolean }[] = [
  { id: 'cut', name: 'Cut', note: 'Straight to the next scene', dur: 0, preset: false },
  { id: 'dissolve', name: 'Cross dissolve', note: 'One picture melts into the next', dur: 1, preset: true }, { id: 'zoom', name: 'Cinematic zoom', note: 'Rushes into the old picture and out of it into the new one', dur: 1.2, power: true, preset: true },
  { id: 'match', name: 'Match camera', note: 'The new place starts with the same framing, then finds its own', dur: 2, preset: true }, { id: 'pan', name: 'Directional pan', note: 'The new picture pushes the old one out', dur: 1, dir: 'angle', preset: true },
  { id: 'orbit', name: 'Orbit transition', note: 'Travels while turning a full circle', dur: 3, dir: 'turn', power: true, preset: true }, { id: 'whip', name: 'Whip pan', note: 'A very fast swing with streaks', dur: .6, dir: 'angle', power: true, preset: true },
  { id: 'blur', name: 'Blur transition', note: 'Out of focus and back', dur: 1, power: true, preset: true }, { id: 'geo', name: 'Geographic match cut', note: 'The map changes under a still camera, then moves on', dur: 2.5, preset: true },
  { id: 'mask', name: 'Mask reveal', note: 'A circle opens onto the new scene', dur: 1.2, preset: true }, { id: 'dip', name: 'Fade through black', note: 'Down to dark and up again', dur: 1.4, preset: true }, { id: 'white', name: 'Fade through white', note: 'Up to white and down again', dur: 1.2, preset: true },
  { id: 'earth', name: 'Earth pullback', note: 'Up into space and down somewhere else', dur: 4, preset: true }, { id: 'through', name: 'Fly through', note: 'Dives into the ground here and arrives there', dur: 2, power: true, preset: true },
  { id: 'move', name: 'Smooth camera morph', note: 'One unbroken camera move between the scenes', dur: 2.5, preset: true }, { id: 'doc', name: 'Documentary cut', note: 'A hard cut with a small push and a blink of light', dur: .7, power: true, preset: true }];
export const transOf = (k: TransitionKind) => TRANS.find(t => t.id === k)!;
/** Kinds that draw over the running picture, those that need the last frame, and those that also redraw the running one. */
export const PICTURE = new Set<TransitionKind>(['dissolve', 'dip', 'white', 'zoom', 'match', 'pan', 'whip', 'blur', 'mask', 'through', 'doc']), OLD = new Set<TransitionKind>(['dissolve', 'dip', 'white', 'zoom', 'match', 'pan', 'whip', 'blur', 'mask']), NOW = new Set<TransitionKind>(['pan', 'whip', 'blur']);
const soft = (x: number) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
/** Draws one moment of a transition. `f` runs from 0 to 1. `now` is the running picture, which already lies on `g` unless the kind is in NOW. */
export function mixFrames(g: G, tr: Tr, f: number, last: CanvasImageSource | null, now: CanvasImageSource | null, w: number, h: number) {
  const k = tr.kind, p = tr.power ?? 1, all = (s: CanvasImageSource | null, a: number, z = 1, x = 0, y = 0) => { if (!s || a <= 0) return; g.globalAlpha = Math.min(1, a); g.drawImage(s, w / 2 - w * z / 2 + x, h / 2 - h * z / 2 + y, w * z, h * z); g.globalAlpha = 1; }, veil = (c: string, a: number) => { if (a <= 0) return; g.globalAlpha = Math.min(1, a); g.fillStyle = c; g.fillRect(0, 0, w, h); g.globalAlpha = 1; };
  const blurred = (px: number, d: () => void) => { if (px > .3) g.filter = `blur(${px.toFixed(2)}px)`; d(); g.filter = 'none'; };
  if (k === 'dissolve') all(last, 1 - soft(f)); else if (k === 'dip') { if (f < .5) all(last, 1); veil('#070d16', 1 - Math.abs(f - .5) * 2); } else if (k === 'white') { if (f < .5) all(last, 1); veil('#ffffff', (1 - Math.abs(f - .5) * 2) ** .8); }
  else if (k === 'match') all(last, 1 - soft(f / .35)); else if (k === 'zoom') { const e = f ** 2.2; blurred(h * .012 * p * e * 4 * (1 - f), () => all(last, 1 - soft((f - .2) / .5), 1 + 1.6 * p * e)); }
  else if (k === 'through') veil('#eaf1f7', clamp(1 - Math.abs(f - .5) / .2, 0, 1) ** 1.2); else if (k === 'doc') veil('#ffffff', .55 * p * (1 - clamp(f / .28, 0, 1)) ** 2);
  else if (k === 'mask') { if (!last) return; const R = Math.hypot(w, h) / 2 * soft(f) * 1.02; g.save(); g.beginPath(); g.rect(0, 0, w, h); g.arc(w / 2, h / 2, R, 0, Math.PI * 2, true); g.clip('evenodd'); all(last, 1); g.restore(); if (R > 0 && f < 1) { g.strokeStyle = '#F5C542'; g.globalAlpha = 1 - f; g.lineWidth = h * .005; g.beginPath(); g.arc(w / 2, h / 2, R, 0, 7); g.stroke(); g.globalAlpha = 1; } }
  else if (k === 'blur') { const b = h * .035 * p; g.clearRect(0, 0, w, h); const half = f < .5, x = half ? f * 2 : 2 - f * 2; if (last && half) blurred(b * x * x, () => all(last, 1, 1 + .04 * x)); else blurred(b * x * x, () => all(now, 1, 1 + .04 * x)); if (last && Math.abs(f - .5) < .12) blurred(b * x * x, () => all(half ? now : last, .5 - Math.abs(f - .5) / .24, 1 + .04 * x)); }
  else if (k === 'pan' || k === 'whip') {
    const a = (tr.dir ?? 180) * Math.PI / 180, dx = Math.cos(a), dy = -Math.sin(a), far = Math.abs(dx) > Math.abs(dy) ? w / Math.abs(dx || 1) : h / Math.abs(dy || 1), e = k === 'pan' ? soft(soft(f)) : f < .5 ? 8 * f ** 4 : 1 - 8 * (1 - f) ** 4, sx = dx * far, sy = dy * far; g.clearRect(0, 0, w, h);
    if (k === 'pan') { all(last, 1, 1, sx * e, sy * e); all(now, 1, 1, sx * (e - 1), sy * (e - 1)); return; }
    // streaks: the same picture laid down several times along the way it moves in this moment
    const v = (f < .5 ? 32 * f ** 3 : 32 * (1 - f) ** 3) * .05 * p, n = 14; for (let i = 0; i < n; i++) { const q = e + v * (i / (n - 1) - .5); g.globalAlpha = 1 / (i + 1); for (const [s, o] of [[last, q], [now, q - 1]] as const) if (s) g.drawImage(s, sx * o, sy * o, w, h); } g.globalAlpha = 1;
  }
}
