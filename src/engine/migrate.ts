/* Brings projects made with earlier versions up to date. Nothing in the film changes. */
import type { CameraTracks, Project } from './types';
export function upgradeCam(c: any): CameraTracks { if (typeof c.fov === 'number') c.fov = { base: c.fov, keys: [] }; c.linkPan ??= true; return c; }
export function upgrade(p: any): Project {
  if (p.v === 3) return p; p = structuredClone(p); p.fps ??= 30; p.boundary ??= 'defacto'; p.hd ??= true;
  if (p.v === 1) for (const s of p.scenes) { upgradeCam(s.cam); s.trans ??= { kind: 'cut', dur: 1.5 }; for (const l of s.layers) l.outDur ??= .6; }
  // version 3 adds movements, effects and cuts beside what is there, so an older film needs no change to look the same
  p.v = 3; return p;
}
