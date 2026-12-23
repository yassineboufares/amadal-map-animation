/* Renders the film frame by frame on this computer and encodes it with the browser's own video encoder. */
import { BufferTarget, CanvasSource, Mp4OutputFormat, Output, StreamTarget, WebMOutputFormat, canEncodeVideo } from 'mediabunny';
import { Stage, tick } from './stage';
import { fontsReady } from '../ui/fonts';
import type { Project, Scene } from './types';
import { ASPECT } from './types';

export interface ExportOptions { height: number; fps: number; quality: 'good' | 'high' | 'max'; format: 'mp4' | 'webm'; scenes: number[]; credit: string }
export interface Progress { frame: number; total: number; left: number; late: number; preview: HTMLCanvasElement }
/** Output size. The number picked is the short side, as video people name formats. */
export function outSize(p: Project, short: number) {
  const a = ASPECT[p.aspect], even = (x: number) => Math.round(x / 2) * 2;
  if (p.aspect === '21:9') return { w: even(short * 16 / 9), h: even(short * 16 / 9 / a) };
  return a >= 1 ? { w: even(short * a), h: short } : { w: short, h: even(short / a) };
}
export async function bestFormat(w: number, h: number): Promise<{ mp4: boolean; webm: boolean }> {
  if (typeof VideoEncoder === 'undefined') return { mp4: false, webm: false };
  const [mp4, webm] = await Promise.all([canEncodeVideo('avc', { width: w, height: h }), canEncodeVideo('vp9', { width: w, height: h })]); return { mp4, webm };
}
export function creditLine(g: CanvasRenderingContext2D, w: number, h: number, s: string) {
  if (!s) return; const z = Math.min(w, h) / 1080 * 15; g.save(); g.font = `500 ${z}px "Archivo Variable", sans-serif`; g.letterSpacing = '0px'; g.fontStretch = 'normal'; g.textAlign = 'right'; g.textBaseline = 'bottom'; g.fillStyle = 'rgba(255,255,255,.62)'; g.shadowColor = 'rgba(0,0,0,.8)'; g.shadowBlur = z * .4;
  const max = w * .8, lines: string[] = []; let cur = ''; for (const part of s.split(' · ')) { const n = cur ? cur + ' · ' + part : part; if (g.measureText(n).width > max && cur) { lines.push(cur); cur = part; } else cur = n; } lines.push(cur);
  lines.reverse().forEach((l, i) => g.fillText(l, w - z * 1.2, h - z * 1 - i * z * 1.35)); g.restore();
}
/** Mixes in the frame the last scene ended on. `f` runs 0 to 1 through the transition. */
export function blendFrom(g: CanvasRenderingContext2D, kind: Scene['trans']['kind'], f: number, last: CanvasImageSource | null, w: number, h: number) {
  if (kind === 'dissolve') { if (last) { g.globalAlpha = 1 - f * f * (3 - 2 * f); g.drawImage(last, 0, 0, w, h); g.globalAlpha = 1; } return; }
  if (kind === 'dip') { if (f < .5) { if (last) g.drawImage(last, 0, 0, w, h); } g.globalAlpha = 1 - Math.abs(f - .5) * 2; g.fillStyle = '#070d16'; g.fillRect(0, 0, w, h); g.globalAlpha = 1; }
}

export async function exportFilm(p: Project, o: ExportOptions, on: (x: Progress) => void, signal: AbortSignal, file?: FileSystemWritableFileStream): Promise<{ blob: Blob | null; late: number; frames: number; seconds: number }> {
  const { w, h } = outSize(p, o.height), host = document.createElement('div'); host.className = 'render-host'; document.body.append(host);
  const st = new Stage(host), canvas = document.createElement('canvas'); canvas.width = w; canvas.height = h; const g = canvas.getContext('2d', { alpha: false })!;
  const last = document.createElement('canvas'); last.width = w; last.height = h; let haveLast = false;
  const target = file ? new StreamTarget(file as any, { chunked: true }) : new BufferTarget();
  const out = new Output({ format: o.format === 'mp4' ? new Mp4OutputFormat({ fastStart: file ? false : 'in-memory' }) : new WebMOutputFormat(), target });
  const bpp = { good: .09, high: .16, max: .28 }[o.quality], t0 = performance.now();
  try {
    await fontsReady(); await st.init(w, h);
    const src = new CanvasSource(canvas, { codec: o.format === 'mp4' ? 'avc' : 'vp9', bitrate: Math.round(Math.max(4e6, w * h * o.fps * bpp)), keyFrameInterval: 1, latencyMode: 'quality' });
    out.addVideoTrack(src, { frameRate: o.fps }); await out.start();
    const jobs = o.scenes.map(i => ({ i, s: p.scenes[i], n: Math.max(1, Math.round(p.scenes[i].dur * o.fps)) })), total = jobs.reduce((a, j) => a + j.n, 0); let k = 0, late = 0;
    for (const j of jobs) {
      await st.prepare(j.s); const prev = o.scenes.includes(j.i - 1) ? p.scenes[j.i - 1] : undefined;
      for (let f = 0; f < j.n; f++, k++) {
        if (signal.aborted) throw new DOMException('Export cancelled', 'AbortError');
        const t = f / o.fps; st.show(p, j.s, prev, t); if (!await st.settle(20000)) late++;
        st.compose(g, true); const tr = j.s.trans; if (prev && t < tr.dur && (tr.kind === 'dissolve' || tr.kind === 'dip')) blendFrom(g, tr.kind, (t + 1 / o.fps) / (tr.dur + 1 / o.fps), haveLast ? last : null, w, h);
        if (f === j.n - 1) { last.getContext('2d')!.drawImage(canvas, 0, 0); haveLast = true; }
        creditLine(g, w, h, o.credit); await src.add(k / o.fps, 1 / o.fps);
        const el = (performance.now() - t0) / 1000; on({ frame: k + 1, total, left: el / (k + 1) * (total - k - 1), late, preview: canvas }); await tick();
      }
    }
    await out.finalize();
    const buf = target instanceof BufferTarget ? target.buffer : null;
    return { blob: buf ? new Blob([buf], { type: o.format === 'mp4' ? 'video/mp4' : 'video/webm' }) : null, late, frames: total, seconds: (performance.now() - t0) / 1000 };
  } catch (e) { await out.cancel().catch(() => {}); throw e; } finally { st.destroy(); host.remove(); }
}
export async function exportStill(p: Project, i: number, t: number, short: number, credit: string): Promise<Blob> {
  const { w, h } = outSize(p, short), host = document.createElement('div'); host.className = 'render-host'; document.body.append(host); const st = new Stage(host);
  try { await fontsReady(); await st.init(w, h); await st.prepare(p.scenes[i]); st.show(p, p.scenes[i], p.scenes[i - 1], t); await st.settle(20000); const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d')!; st.compose(g); creditLine(g, w, h, credit); return await new Promise(r => c.toBlob(b => r(b!), 'image/png')); } finally { st.destroy(); host.remove(); }
}
