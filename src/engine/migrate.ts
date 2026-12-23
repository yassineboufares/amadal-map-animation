/* Brings projects made with earlier versions up to date. Nothing in the film changes. */
import type { CameraTracks, Project } from './types';
export function upgradeCam(c: any): CameraTracks { if (typeof c.fov === 'number') c.fov = { base: c.fov, keys: [] }; c.linkPan ??= true; return c; }
export function upgrade(p: any): Project {
  if (p.v === 2) return p; p = structuredClone(p); p.v = 2; p.fps ??= 30; p.boundary ??= 'defacto'; p.hd ??= true;
  for (const s of p.scenes) { upgradeCam(s.cam); s.trans ??= { kind: 'cut', dur: 1.5 }; for (const l of s.layers) l.outDur ??= .6; }
  return p;
}
