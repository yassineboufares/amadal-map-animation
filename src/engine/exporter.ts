/* Renders the film frame by frame on this computer and encodes it with the browser's own video encoder. */
import { contentTime } from './carry';
import { ALL_FORMATS, AudioBufferSource, BlobSource, BufferTarget, CanvasSink, CanvasSource, Input, Mp4OutputFormat, Output, StreamTarget, WebMOutputFormat, canEncodeAudio, canEncodeVideo } from 'mediabunny';
import { Stage, tick } from './stage';
import { fontsReady } from '../ui/fonts';
import { STORY } from './story';
import type { Project, Scene } from './types';
import { ratio } from './types';
import { shape } from './places';
import { visible } from './overlay';
import { NOW, PICTURE, mixFrames } from './mix';
import { NEEDS_OUTLINE, outlineOf } from './mix-more';
import type { Sink } from './zip';
import type { Layer } from './types';
import { frameCount, frameTime } from './frames';
import { RATE, mix as mixSound, playing, samples } from './sound';

export interface ExportOptions { height: number; fps: number; quality: 'good' | 'high' | 'max'; format: Format; scenes: number[]; /** Only this part of the one scene, in seconds. */ area?: [number, number]; credit: string; /** Written into the file's own details, and into the notes that come with separate layers. */ sources?: string }
/** `alpha` is a WebM film with a clear background, `png` a sequence of clear pictures, `layers` the base film and every kind of element apart. */
export type Format = 'mp4' | 'webm' | 'alpha' | 'png' | 'layers';
export interface Progress { frame: number; total: number; left: number; late: number; preview: HTMLCanvasElement }
/** Output size. The number picked is the short side, as video people name formats. */
export function outSize(p: Project, short: number) {
  const a = ratio(p), even = (x: number) => Math.round(x / 2) * 2;
  if (p.aspect === 'custom') { const [x, y] = p.size ?? [1920, 1080], k = short / 1080; return { w: even(x * k), h: even(y * k) }; }
  if (p.aspect === '21:9') return { w: even(short * 16 / 9), h: even(short * 16 / 9 / a) };
  return a >= 1 ? { w: even(short * a), h: short } : { w: short, h: even(short / a) };
}
const BPP = { good: .09, high: .16, max: .28 };
export const bitrate = (w: number, h: number, fps: number, q: ExportOptions['quality']) => Math.round(Math.max(4e6, w * h * fps * BPP[q])), SOUND_RATE = 256e3;
export interface Can { mp4: boolean; webm: boolean; alpha: boolean; /** The graphics card writes the film. */ hard: boolean }
/** Asks the browser what it can really encode at this size, rather than guessing from its name. */
export async function bestFormat(w: number, h: number): Promise<Can> {
  if (typeof VideoEncoder === 'undefined') return { mp4: false, webm: false, alpha: false, hard: false };
  const [hard, mp4, webm] = await Promise.all([canEncodeVideo('avc', { width: w, height: h, hardwareAcceleration: 'prefer-hardware' } as any).catch(() => false), canEncodeVideo('avc', { width: w, height: h }), canEncodeVideo('vp9', { width: w, height: h })]); return { mp4: mp4 || hard, webm, alpha: webm, hard };
}
/** Makes sure sound can be written. Browsers without an AAC encoder get one that ships with the app. */
async function soundCodec(webm: boolean): Promise<'aac' | 'opus'> {
  const o = { numberOfChannels: 2, sampleRate: RATE, bitrate: SOUND_RATE } as const; if (webm) { if (await canEncodeAudio('opus', o)) return 'opus'; throw new Error('This browser cannot write the sound. Switch the sounds off, or use an up-to-date Chrome or Edge.'); }
  if (!await canEncodeAudio('aac', o)) { const { registerAacEncoder } = await import('@mediabunny/aac-encoder'); registerAacEncoder(); if (!await canEncodeAudio('aac', o)) throw new Error('This browser cannot write the sound. Switch the sounds off, or use an up-to-date Chrome or Edge.'); } return 'aac';
}
/** Map pictures that never came, even after asking again. The film stops here, for a film with holes in the map is worth nothing. */
export class MissingMap extends Error { constructor(public scene: string, public at: number, public host: string) { super(`${host || 'The map service'} did not send all map pictures for ${scene} at ${at.toFixed(1)} s.`); this.name = 'MissingMap'; } }
/** A picture shrunk to a few points, to compare what was drawn with what is in the finished file. */
const tiny = (c: CanvasImageSource) => { const q = surface(24, 14), g = q.getContext('2d', { willReadFrequently: true })!; g.imageSmoothingQuality = 'high'; g.drawImage(c, 0, 0, 24, 14); const d = g.getImageData(0, 0, 24, 14).data; return Uint8Array.from({ length: 336 }, (_, i) => d[i * 4] * .3 + d[i * 4 + 1] * .59 + d[i * 4 + 2] * .11); };
export interface Report { ok: boolean; codec: string; sound: string; w: number; h: number; frames: number; fps: number; seconds: number; soundSeconds: number; bytes: number; looked: number; problems: string[] }
/** Opens the finished film again, decodes it and compares it with what was drawn: size, number of frames, length, sound, and the picture at the start, the end and every cut. This says the file is sound, not that a certain program was tried. */
export async function checkFilm(film: Blob, want: { w: number; h: number; fps: number; frames: number; sound: boolean; marks: Map<number, Uint8Array> }): Promise<Report> {
  const input = new Input({ source: new BlobSource(film), formats: ALL_FORMATS }), out: string[] = []; try {
    const v = await input.getPrimaryVideoTrack(), a = await input.getPrimaryAudioTrack(); if (!v) throw new Error('The finished file has no picture.'); const [w, h, codec, st, dur] = await Promise.all([v.getDisplayWidth(), v.getDisplayHeight(), v.getCodec(), v.computePacketStats(), v.computeDuration()]), ad = a ? await a.computeDuration() : 0, sec = want.frames / want.fps;
    if (w !== want.w || h !== want.h) out.push(`The picture is ${w} × ${h} instead of ${want.w} × ${want.h}.`); if (st.packetCount !== want.frames) out.push(`${st.packetCount} frames instead of ${want.frames}.`); if (Math.abs(dur - sec) > .6 / want.fps) out.push(`It lasts ${dur.toFixed(2)} s instead of ${sec.toFixed(2)} s.`); if (want.sound && !a) out.push('The sound is missing.'); if (a && Math.abs(ad - sec) > .15) out.push(`The sound lasts ${ad.toFixed(2)} s and the picture ${sec.toFixed(2)} s.`);
    let looked = 0; if (await v.canDecode()) { const sink = new CanvasSink(v, { poolSize: 1 }), ks = [...want.marks.keys()].sort((x, y) => x - y); let i = 0; for await (const f of sink.canvasesAtTimestamps(ks.map(k => (k + .5) / want.fps))) { const k = ks[i++]; if (!f) { out.push(`Frame ${k + 1} cannot be read.`); continue; } const p = tiny(f.canvas), q = want.marks.get(k)!; let d = 0; for (let j = 0; j < 336; j++) d += Math.abs(p[j] - q[j]); if (d / 336 > 14) out.push(`Frame ${k + 1} does not look like what was drawn.`); looked++; } } else out.push('This browser cannot play the film back, so only its structure was checked.');
    return { ok: !out.length, codec: codec === 'avc' ? 'H.264' : (codec ?? '?').toUpperCase(), sound: a ? ((await a.getCodec()) ?? '?').toUpperCase() : '', w, h, frames: st.packetCount, fps: want.fps, seconds: dur, soundSeconds: ad, bytes: film.size, looked, problems: out };
  } finally { input.dispose(); }
}
export function creditLine(g: CanvasRenderingContext2D, w: number, h: number, s: string) {
  if (!s) return; const z = Math.min(w, h) / 1080 * 15; g.save(); g.font = `500 ${z}px "Archivo Variable", sans-serif`; g.letterSpacing = '0px'; g.fontStretch = 'normal'; g.textAlign = 'right'; g.textBaseline = 'bottom'; g.fillStyle = 'rgba(255,255,255,.62)'; g.shadowColor = 'rgba(0,0,0,.8)'; g.shadowBlur = z * .4;
  const max = w * .8, lines: string[] = []; let cur = ''; for (const part of s.split(' · ')) { const n = cur ? cur + ' · ' + part : part; if (g.measureText(n).width > max && cur) { lines.push(cur); cur = part; } else cur = n; } lines.push(cur);
  lines.reverse().forEach((l, i) => g.fillText(l, w - z * 1.2, h - z * 1 - i * z * 1.35)); g.restore();
}
/** Mixes two clear pictures without the fade turning dark. */
function blendClear(g: CanvasRenderingContext2D, tr: Scene['trans'], f: number, now: CanvasImageSource, last: CanvasImageSource | null, w: number, h: number) {
  let kind = tr.kind; if (!['dissolve', 'dip', 'white', 'match'].includes(kind)) { g.clearRect(0, 0, w, h); if (kind === 'through' || kind === 'doc') { g.drawImage(now, 0, 0); return; } if (!NOW.has(kind)) g.drawImage(now, 0, 0); mixFrames(g, tr, f, last, now, w, h); return; } if (kind === 'match') { kind = 'dissolve'; f = Math.min(1, f / .35); }
  const e = kind === 'dissolve' ? f * f * (3 - 2 * f) : 0, a = kind === 'dissolve' ? e : f < .5 ? 0 : f * 2 - 1, b = kind === 'dissolve' ? 1 - e : f < .5 ? 1 - f * 2 : 0;
  g.clearRect(0, 0, w, h); g.globalCompositeOperation = 'lighter'; g.globalAlpha = a; if (a > 0) g.drawImage(now, 0, 0); g.globalAlpha = b; if (last && b > 0) g.drawImage(last, 0, 0, w, h); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
}
const surface = (w: number, h: number) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const png = (c: HTMLCanvasElement) => new Promise<Blob>((ok, no) => c.toBlob(b => b ? ok(b) : no(new Error('The browser could not write a picture. Try a smaller size.')), 'image/png'));
interface Group { dir: string; has: (l: Layer) => boolean; part?: 'line' | 'head' | 'names'; map?: boolean }
/** What goes into which folder. Order is bottom to top, so stacking them in this order rebuilds the film. */
export const GROUPS: Group[] = [
  { dir: '05_Highlights_RGBA', has: l => l.type === 'highlight', map: true }, { dir: '02_Route_RGBA', has: l => l.type === 'route', part: 'line' }, { dir: '03_Vehicle_RGBA', has: l => l.type === 'route' && (l.head !== 'none' || !!l.legs?.some(g => g.head && g.head !== 'none')), part: 'head' },
  { dir: '04_Labels_RGBA', has: l => l.type === 'label' || (l.type === 'route' && l.stops), part: 'names' }, { dir: '06_Markers_RGBA', has: l => l.type === 'marker' }, { dir: '07_Images_RGBA', has: l => l.type === 'image' }, { dir: '08_Shapes_RGBA', has: l => l.type === 'shape' }, { dir: '09_Effects_RGBA', has: l => l.type === 'effect' && l.kind !== 'blur' }, { dir: '10_Story_RGBA', has: l => STORY.has(l.type) }];
const NOTE = (w: number, h: number, fps: number, dirs: string[], credit: string) => `AMADAL MAPS ANIMATION, separate layers\r\n${w} x ${h}, ${fps} frames a second\r\n\r\nPremiere Pro: import 01_Base_Map.mp4, then for each folder choose its first picture and tick "Image Sequence".\r\nSet each sequence to ${fps} frames a second with Modify > Interpret Footage. Put everything at the same start time.\r\nAfter Effects and DaVinci Resolve read the same files.\r\n\r\nStack from bottom to top:\r\n01_Base_Map.mp4\r\n${dirs.join('\r\n')}\r\n\r\nMap data: ${credit}\r\n`;

export interface Result { marks: Map<number, Uint8Array>; sound: boolean; w: number; h: number; blob: Blob | null; late: number; frames: number; seconds: number; files: number; bytes: number }
export async function exportFilm(p: Project, o: ExportOptions, on: (x: Progress) => void, signal: AbortSignal, file?: FileSystemWritableFileStream, sink?: Sink): Promise<Result> {
  const { w, h } = outSize(p, o.height), hosts: HTMLElement[] = [], stages: Stage[] = [], stage = () => { const d = document.createElement('div'); d.className = 'render-host'; document.body.append(d); hosts.push(d); const s = new Stage(d); s.strict = true; stages.push(s); return s; };
  const layers = o.format === 'layers', clear = o.format === 'alpha' || o.format === 'png', film = o.format !== 'png', all = o.scenes.flatMap(i => visible(p.scenes[i].layers)), lit = all.some(l => l.type === 'highlight');
  const st = stage(), canvas = surface(w, h), g = canvas.getContext('2d', { alpha: clear })!, last = surface(w, h); let haveLast = false, both: HTMLCanvasElement | null = null; if (clear) st.pass = { clear: true }; if (layers) st.pass = { bare: true };
  // clear highlights need a map of their own beside the one that draws the picture
  const over = layers && lit ? stage() : null; if (over) over.pass = { clear: true, only: l => l.type === 'highlight' };
  const groups = layers ? GROUPS.filter(q => all.some(q.has)) : [], tmp = surface(layers || clear ? w : 1, layers || clear ? h : 1), tg = tmp.getContext('2d')!, mix = surface(layers || clear ? w : 1, layers || clear ? h : 1), mg = mix.getContext('2d')!, lastOf = new Map(groups.map(q => [q.dir, surface(w, h)]));
  hosts[0].append(tmp);   // text widths only apply to a canvas that is part of the page
  const target = file ? new StreamTarget(file as any, { chunked: true }) : new BufferTarget(), webm = o.format === 'webm' || o.format === 'alpha';
  const out = film ? new Output({ format: webm ? new WebMOutputFormat() : new Mp4OutputFormat({ fastStart: file ? false : 'in-memory' }), target }) : null, t0 = performance.now(), empty = clear || layers ? await png(surface(w, h)) : null;
  try {
    await fontsReady(); await Promise.all(stages.map(s => s.init(w, h)));
    const hard = !webm && (await bestFormat(w, h)).hard, src = out && new CanvasSource(canvas, { codec: webm ? 'vp9' : 'avc', bitrate: bitrate(w, h, o.fps, o.quality), keyFrameInterval: 1, latencyMode: 'quality', ...(hard ? { hardwareAcceleration: 'prefer-hardware' as const } : {}), ...(o.format === 'alpha' ? { alpha: 'keep' as const } : {}) });
    // every sound is read before the first frame, so a missing one stops the export at once
    const cs = out && !layers ? playing(p) : [], bank = new Map<string, AudioBuffer>(); for (const c of cs) if (!bank.has(c.file)) bank.set(c.file, await samples(c.file).catch(() => { throw new Error(`The sound ${c.name} cannot be read. Add the file again, or switch the sound off.`); }));
    const snd = cs.length ? new AudioBufferSource({ codec: await soundCodec(webm), bitrate: SOUND_RATE }) : null, first = o.scenes[0] ?? 0, zero = p.scenes.slice(0, first).reduce((a, s) => a + s.dur, 0) + (o.area?.[0] ?? 0); let heard = 0;
    /** Mixes the sound up to a moment of the finished film, a second or so at a time. */
    const hear = async (to: number) => { if (!snd) return; const end = Math.round(to * RATE); while (heard < end) { const n = Math.min(RATE, end - heard), [l, r] = mixSound(cs, f => bank.get(f), Math.round(zero * RATE) + heard, n), b = new AudioBuffer({ length: n, numberOfChannels: 2, sampleRate: RATE }); b.copyToChannel(l as Float32Array<ArrayBuffer>, 0); b.copyToChannel(r as Float32Array<ArrayBuffer>, 1); await snd.add(b); heard += n; } };
    const marks = new Map<number, Uint8Array>();
    if (out && src) { out.addVideoTrack(src, { frameRate: o.fps }); if (snd) out.addAudioTrack(snd); if (o.sources) out.setMetadataTags({ comment: `Map data: ${o.sources}` }); await out.start(); }
    /** Waits for a whole picture. Map pictures that failed are asked for again before giving up. */
    const whole = async (x: Stage, s: Scene, t: number) => { for (let go = 0; ; go++) { const ok = await x.settle(20000); if (ok && !x.lost.size) return; if (signal.aborted) return; if (go > 2) throw new MissingMap(s.name, t, x.lostHost); await tick(600 * 2 ** go); x.askAgain(); } };
    const jobs = o.scenes.map(i => { const s = p.scenes[i], [a, b] = o.area ?? [0, s.dur], from = Math.round(a * o.fps); return { i, s, from, n: Math.max(1, frameCount(b, o.fps) - from) }; }), total = jobs.reduce((a, j) => a + j.n, 0), late = 0; let k = 0;
    for (const j of jobs) {
      await Promise.all(stages.map(s => s.prepare(j.s))); const prev = o.scenes.includes(j.i - 1) ? p.scenes[j.i - 1] : undefined, tr = j.s.trans; if (NEEDS_OUTLINE.has(tr.kind)) await Promise.all([outlineOf(prev), outlineOf(j.s)]); const fades = PICTURE.has(tr.kind);
      for (let f = 0; f < j.n; f++, k++) {
        if (signal.aborted) throw new DOMException('Export cancelled', 'AbortError');
        const t = (f + j.from) / o.fps, no = String(k + 1).padStart(6, '0'), mixing = prev && fades && t < tr.dur, u = (t + 1 / o.fps) / (tr.dur + 1 / o.fps); st.show(p, j.s, prev, t); await whole(st, j.s, t);
        if (clear) {
          tg.clearRect(0, 0, w, h); st.compose(tg, true); if (mixing) blendClear(g, tr, u, tmp, haveLast ? last : null, w, h); else { g.clearRect(0, 0, w, h); g.drawImage(tmp, 0, 0); }
          if (f === j.n - 1) { const q = last.getContext('2d')!; q.clearRect(0, 0, w, h); q.drawImage(canvas, 0, 0); haveLast = true; }
          if (o.format === 'png') await sink!.put(`frame_${no}.png`, await png(canvas));
        } else {
          st.compose(g, true); if (mixing) { let now: HTMLCanvasElement | null = null; if (NOW.has(tr.kind)) { now = both ??= surface(w, h); now.getContext('2d')!.drawImage(canvas, 0, 0); } mixFrames(g, tr, u, haveLast ? last : null, now, w, h, { from: prev, to: j.s }); }
          if (f === j.n - 1) { last.getContext('2d')!.drawImage(canvas, 0, 0); haveLast = true; }
          if (o.credit) creditLine(g, w, h, o.credit);
        }
        if (layers) {
          const at = contentTime(j.s, t), showing = visible(j.s.layers).filter(l => at >= l.start - 1e-6 && at < l.start + l.dur), needMap = over && showing.some(l => l.type === 'highlight'); if (needMap) { over!.show(p, j.s, prev, t); await whole(over!, j.s, t); }
          for (const q of groups) {
            const any = showing.some(q.has); tg.clearRect(0, 0, w, h);
            if (any) { if (q.map) over!.drawClear(tg, w, h); else st.drawOver(tg, { only: q.has, part: q.part }); }
            const keep = lastOf.get(q.dir)!; let pic: HTMLCanvasElement | null = any ? tmp : null; if (mixing) { blendClear(mg, tr, u, tmp, haveLast ? keep : null, w, h); pic = mix; }
            if (f === j.n - 1) { const z = keep.getContext('2d')!; z.clearRect(0, 0, w, h); if (any) z.drawImage(tmp, 0, 0); } await sink!.put(`${q.dir}/${q.dir.slice(3, -5)}_${no}.png`, pic ? await png(pic) : empty!);
          }
        }
        if (src) { if (!clear && (f === 0 || f === j.n - 1 || k % Math.max(1, Math.round(o.fps * 2)) === 0)) marks.set(k, tiny(canvas)); await src.add(k / o.fps, 1 / o.fps); if ((k + 1) % o.fps === 0 || k === total - 1) await hear((k + 1) / o.fps); }
        const el = (performance.now() - t0) / 1000; on({ frame: k + 1, total, left: el / (k + 1) * (total - k - 1), late, preview: canvas }); await tick();
      }
    }
    if (out) await out.finalize(); const buf = target instanceof BufferTarget ? target.buffer : null, movie = buf ? new Blob([buf], { type: webm ? 'video/webm' : 'video/mp4' }) : null; let blob = movie;
    if (sink) { if (layers) { await sink.put('01_Base_Map.mp4', movie!); await sink.put('README.txt', new Blob([NOTE(w, h, o.fps, groups.map(q => q.dir), o.sources ?? o.credit)])); } blob = await sink.done(); }
    return { marks, sound: !!snd, w, h, blob, late, frames: total, seconds: (performance.now() - t0) / 1000, files: sink?.files ?? 1, bytes: sink?.bytes ?? blob?.size ?? 0 };
  } catch (e) { await out?.cancel().catch(() => {}); throw e; } finally { stages.forEach(s => s.destroy()); hosts.forEach(x => x.remove()); }
}
/** Things worth knowing before a long render starts. */
export async function preflight(p: Project, scenes: number[], online: boolean): Promise<string[]> {
  const out: string[] = []; for (const i of scenes) { const s = p.scenes[i]; for (const l of visible(s.layers)) {
    if (l.type === 'route') { const n = l.legs?.filter(g => g.src === 'roads' && !g.path).length ?? 0; if (n) out.push(`${l.name}: ${n} ${n === 1 ? 'part has' : 'parts have'} no road yet, so nothing is drawn there.`); }
    if (l.type === 'image') { const im = new Image(); im.src = l.src; if (!await im.decode().then(() => true, () => false)) out.push(`${l.name}: the picture cannot be read.`); }
    if (l.type === 'highlight' && !l.geo && !await shape(l.place, p.boundary).catch(() => null)) out.push(`${l.name}: its border was not found.`);
    if (l.start >= s.dur) out.push(`${l.name} starts after the end of ${s.name}.`); }
    const k = s.look; if (!online && (k.style === 'street' || k.buildings || k.roads || (k.labels && (k.labels.country || k.labels.city || k.labels.road)))) out.push(`${s.name} uses roads, names or buildings from the internet, and that service does not answer now.`); } return out;
}
export async function exportStill(p: Project, i: number, t: number, short: number, credit: string): Promise<Blob> { t = frameTime(t, p.scenes[i].dur, p.fps);
  const { w, h } = outSize(p, short), host = document.createElement('div'); host.className = 'render-host'; document.body.append(host); const st = new Stage(host);
  try { await fontsReady(); await st.init(w, h); await st.prepare(p.scenes[i]); st.show(p, p.scenes[i], p.scenes[i - 1], t); await st.settle(20000); const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d')!; st.compose(g); creditLine(g, w, h, credit); return await new Promise(r => c.toBlob(b => r(b!), 'image/png')); } finally { st.destroy(); host.remove(); }
}
