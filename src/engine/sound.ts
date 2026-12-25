/* Voice-over and music. Sound files are kept once each, apart from the projects, and are mixed by the same code for the preview's levels and the exported film. */
import { parseProject } from './storage';
import type { Project, SoundClip } from './types';
import { clamp, uid } from './types';

export const RATE = 48000;
export interface SoundFile { id: string; name: string; type: string; data: ArrayBuffer; len: number }
let db: Promise<IDBDatabase> | null = null;
const open = () => db ??= new Promise<IDBDatabase>((ok, no) => { const r = indexedDB.open('amadal-assets', 1); r.onupgradeneeded = () => { r.result.createObjectStore('sounds', { keyPath: 'id' }); }; r.onsuccess = () => { const d = r.result; d.onclose = () => { db = null; }; d.onversionchange = () => { d.close(); db = null; }; ok(d); }; r.onerror = () => { db = null; no(r.error); }; });
const put = async (f: SoundFile) => { const d = await open(); await new Promise<void>((ok, no) => { const t = d.transaction('sounds', 'readwrite', { durability: 'strict' }); t.objectStore('sounds').put(f); t.oncomplete = () => ok(); t.onabort = t.onerror = () => no(t.error); }); };
export const getSound = async (id: string): Promise<SoundFile | undefined> => { const d = await open(); return new Promise((ok, no) => { const r = d.transaction('sounds').objectStore('sounds').get(id); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }); };
const print = async (b: ArrayBuffer) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', b))].slice(0, 16).map(x => x.toString(16).padStart(2, '0')).join('');

let ctx: AudioContext | null = null;
export const context = () => ctx ??= new AudioContext({ sampleRate: RATE });
const decoded = new Map<string, Promise<AudioBuffer>>();
/** The sound as samples at the film's own rate, so a cut or an export never has to resample it again. */
export function samples(id: string): Promise<AudioBuffer> { let p = decoded.get(id); if (!p) { p = getSound(id).then(f => { if (!f) throw new Error('This sound is not in this browser. Add the sound file again.'); return new OfflineAudioContext(2, 1, RATE).decodeAudioData(f.data.slice(0)); }); p.catch(() => decoded.delete(id)); decoded.set(id, p); } return p; }
/** Reads a sound file, stores it and gives back a clip for the timeline. */
export async function addSoundFile(f: File, start = 0): Promise<SoundClip> {
  const data = await f.arrayBuffer(), id = await print(data); let b: AudioBuffer; try { b = await new OfflineAudioContext(2, 1, RATE).decodeAudioData(data.slice(0)); } catch { throw new Error(`${f.name} is not a sound this browser can read. MP3, WAV, M4A and OGG work.`); }
  await put({ id, name: f.name, type: f.type, data, len: b.duration }); decoded.set(id, Promise.resolve(b)); return { id: uid(), name: f.name.replace(/\.[^.]+$/, ''), file: id, len: b.duration, start, dur: b.duration, src: 0, gain: 1, fadeIn: 0, fadeOut: 0 };
}
const shapes = new Map<string, Promise<Float32Array>>(), STEP = 480;
/** Loudest value in every hundredth of a second, for drawing the wave. */
export function peaks(id: string): Promise<Float32Array> { let p = shapes.get(id); if (!p) { p = samples(id).then(b => { const n = Math.ceil(b.length / STEP), out = new Float32Array(n); for (let c = 0; c < b.numberOfChannels; c++) { const d = b.getChannelData(c); for (let i = 0; i < d.length; i++) { const v = Math.abs(d[i]), k = i / STEP | 0; if (v > out[k]) out[k] = v; } } return out; }); p.catch(() => shapes.delete(id)); shapes.set(id, p); } return p; }

/** Loudness of a clip `t` seconds after it began. */
export const level = (c: SoundClip, t: number) => t < 0 || t > c.dur ? 0 : c.gain * (c.fadeIn > 0 ? clamp(t / c.fadeIn, 0, 1) : 1) * (c.fadeOut > 0 ? clamp((c.dur - t) / c.fadeOut, 0, 1) : 1);
export const playing = (p: Project) => (p.sounds ?? []).filter(c => !c.off && c.gain > 0 && c.dur > 0);
type Samples = Pick<AudioBuffer, 'length' | 'numberOfChannels' | 'getChannelData'>;
/** Adds up every clip between two moments of the film, given in samples. Pieces mixed one after another join without a seam. */
export function mix(clips: SoundClip[], of: (file: string) => Samples | undefined, from: number, n: number): [Float32Array, Float32Array] {
  const out: [Float32Array, Float32Array] = [new Float32Array(n), new Float32Array(n)];
  for (const c of clips) { const b = of(c.file); if (!b) throw new Error(`The sound ${c.name} is missing.`); const s0 = Math.round(c.start * RATE), off = Math.round(c.src * RATE), end = Math.min(s0 + Math.round(c.dur * RATE), s0 + b.length - off), a = Math.max(from, s0), z = Math.min(from + n, end); if (a >= z) continue;
    for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(Math.min(ch, b.numberOfChannels - 1)), o = out[ch]; for (let i = a; i < z; i++) o[i - from] += d[i - s0 + off] * level(c, (i - s0) / RATE); } }
  // two loud sounds together are held just under full scale instead of crackling
  for (const o of out) for (let i = 0; i < n; i++) { const v = o[i], x = Math.abs(v); if (x > .9) o[i] = Math.sign(v) * (.9 + .1 * Math.tanh((x - .9) / .1)); } return out;
}

// ---------- hearing it while the film plays
let live: { at: number; from: number; nodes: AudioBufferSourceNode[]; key: string } | null = null, turn = 0;
export function hush() { turn++; live?.nodes.forEach(n => { try { n.stop(); } catch { /* already over */ } }); live = null; }
/** Called on every step of playback with the moment of the film. Starts the sound, and starts it again only when the film has jumped or the clips changed. */
export function follow(p: Project, t: number) {
  const cs = playing(p); if (!cs.length) { if (live) hush(); return; } const a = context(), key = JSON.stringify(cs); if (live && live.key === key && Math.abs(live.from + (a.currentTime - live.at) - t) < .15) return;
  hush(); const mine = turn, now: NonNullable<typeof live> = live = { at: a.currentTime, from: t, nodes: [], key }; void a.resume();
  for (const c of cs) if (c.start + c.dur > t) void samples(c.file).then(b => { if (turn !== mine) return; const at = now.from + (a.currentTime - now.at), into = Math.max(0, at - c.start), left = Math.min(c.dur, b.duration - c.src) - into; if (left <= .01) return; const s = a.createBufferSource(), g = a.createGain(), when = a.currentTime + Math.max(0, c.start - at), T = (x: number) => when + x - into;
    s.buffer = b; g.gain.setValueAtTime(level(c, into), when); if (c.fadeIn > into) g.gain.linearRampToValueAtTime(c.gain, T(c.fadeIn)); if (c.fadeOut > 0) { const f = Math.max(into, c.dur - c.fadeOut); g.gain.setValueAtTime(level(c, f), T(f)); g.gain.linearRampToValueAtTime(0, T(c.dur)); } s.connect(g).connect(a.destination); s.start(when, c.src + into, left); now.nodes.push(s); }).catch(() => {});
}

// ---------- project files carry their sounds with them
const b64 = (b: ArrayBuffer) => { const u = new Uint8Array(b); let s = ''; for (let i = 0; i < u.length; i += 30000) s += String.fromCharCode(...u.subarray(i, i + 30000)); return btoa(s); };
export async function toFile(p: Project): Promise<string> {
  const ids = [...new Set((p.sounds ?? []).map(c => c.file))]; if (!ids.length) return JSON.stringify(p); const files: Record<string, unknown> = {};
  for (const id of ids) { const f = await getSound(id); if (!f) throw new Error('A sound of this project is not in this browser, so the backup would be incomplete. Add it again or remove it.'); files[id] = { name: f.name, type: f.type, len: f.len, data: b64(f.data) }; } return JSON.stringify({ ...p, files });
}
export async function fromFile(text: string): Promise<Project> {
  const p = parseProject(text) as Project & { files?: Record<string, any> }, files = p.files; delete p.files; if (files && typeof files === 'object') for (const c of p.sounds ?? []) { const f = files[c.file]; if (!f || await getSound(c.file).catch(() => null)) continue; const u = Uint8Array.from(atob(f.data), x => x.charCodeAt(0)); if (await print(u.buffer) !== c.file) throw new Error('damaged'); await put({ id: c.file, name: String(f.name), type: String(f.type), data: u.buffer, len: +f.len }); } return p;
}
