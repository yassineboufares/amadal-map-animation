import { useEffect, useRef, useState, type ReactNode } from 'react';
import { bezier } from '../engine/camera';
import { segCurve } from '../engine/anim';
import { SWATCHES } from '../engine/defaults';
import type { Ease } from '../engine/types';

export function Mark({ size = 28 }: { size?: number }) {
  return <svg className="mark" width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
    <circle cx="32" cy="31" r="20.5" fill="#1b3450" stroke="#4389B9" strokeWidth="1.6" />
    <path d="M32 10.5c-9 6-9 35 0 41M32 10.5c9 6 9 35 0 41M12.5 25h39M12.5 38h39" fill="none" stroke="#4389B9" strokeWidth="1" opacity=".55" />
    <path d="M58.5 17.5C52 11 33 17 20 26.5" fill="none" stroke="#F5C542" strokeWidth="1.8" strokeLinecap="round" opacity=".75" />
    <path d="M32 6.500c2 0 3.4 1 4.4 2.900L58 54.500H46.300L32 25.5 17.7 54.500H6L27.6 9.400C28.6 7.5 30 6.5 32 6.500Z" fill="#F5C542" stroke="#101B2A" strokeWidth="2" paintOrder="stroke" />
    <path d="M32 6.500c2 0 3.4 1 4.4 2.900L58 54.500H46.300L32 25.500Z" fill="#DE9F1F" />
    <path d="M27.8 36.600c0-1 1-1.6 1.9-1.100l8.3 4.700c.9.5.9 1.7 0 2.200l-8.3 4.700c-.9.5-1.9-.1-1.9-1.100Z" fill="#F5C542" />
    <path d="M20 26.500C8 35 1.5 43 4.5 47c4 5.2 24 0 43-13.5" fill="none" stroke="#101B2A" strokeWidth="5" />
    <path d="M20 26.500C8 35 1.5 43 4.5 47c4 5.2 24 0 43-13.5 9-6.4 14.5-12.5 11-16" fill="none" stroke="#F5C542" strokeWidth="2.2" strokeLinecap="round" />
  </svg>;
}
export function Wordmark({ h = 13 }: { h?: number }) {
  return <svg className="wordmark" height={h} viewBox="-3 -1 192 26" role="img" aria-label="Amadal"><g fill="none" stroke="currentColor" strokeWidth="5.2" strokeLinejoin="miter" strokeMiterlimit="6">
    <path d="M1 24 14 2.5 27 24M37.5 24V4L51 19 64.5 4V24M75 24 88 2.5 101 24M111.5 2.600H124c7 0 10.5 3.6 10.5 9.400s-3.5 9.4-10.5 9.400H111.500ZM143 24 156 2.5 169 24" /><path d="M176 0V21.400H189" /></g></svg>;
}
export const Lozenge = ({ on = false, dim = false, s = 10 }: { on?: boolean; dim?: boolean; s?: number }) => <svg width={s} height={s} viewBox="0 0 12 12" className={'loz' + (on ? ' on' : '') + (dim ? ' dim' : '')} aria-hidden="true"><path d="M6 .8 11.2 6 6 11.2.8 6Z" /></svg>;

export function Slider({ label, v, min, max, step = .01, fmt, on, unit = '', lead, log, mul = 1 }: { mul?: number; label: string; v: number; min: number; max: number; step?: number; fmt?: (v: number) => string; on: (v: number) => void; unit?: string; lead?: ReactNode; log?: boolean }) {
  const f = log ? (x: number) => Math.log(x) : (x: number) => x, g = log ? (x: number) => Math.exp(x) : (x: number) => x;
  const pct = Math.min(100, Math.max(0, (f(v) - f(min)) / (f(max) - f(min)) * 100));
  return <div className="row slider">{lead}<label><span>{label}</span><input type="range" min={f(min)} max={f(max)} step={log ? .001 : step} value={f(v)} style={{ '--p': pct + '%' } as any} onChange={e => on(g(+e.target.value))} aria-label={label} /></label><Num v={v * mul} step={step * mul} on={x => on(x / mul)} fmt={fmt} unit={unit} label={label} /></div>;
}
export function Num({ v, on, step = .1, fmt, unit = '', label, min = -Infinity, max = Infinity }: { v: number; on: (v: number) => void; step?: number; fmt?: (v: number) => string; unit?: string; label: string; min?: number; max?: number }) {
  const [txt, setTxt] = useState<string | null>(null), show = fmt ? fmt(v) : (Math.round(v / step) * step).toFixed(step >= 1 ? 0 : step >= .1 ? 1 : 2), d = useRef<{ x: number; v: number; moved: boolean } | null>(null);
  const commit = (s: string) => { const n = parseFloat(s.replace(',', '.')); if (isFinite(n)) on(Math.min(max, Math.max(min, n))); setTxt(null); };
  return <span className="num"><input value={txt ?? show} aria-label={label + ' value'} inputMode="decimal" onFocus={e => { setTxt(show); const el = e.target; requestAnimationFrame(() => el.select()); }} onChange={e => setTxt(e.target.value)} onBlur={e => txt !== null && txt !== show ? commit(e.target.value) : setTxt(null)}
    onKeyDown={e => { if (e.key === 'Enter') { commit(e.currentTarget.value); e.currentTarget.blur(); } if (e.key === 'Escape') { setTxt(null); e.currentTarget.blur(); } if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); const n = v + (e.key === 'ArrowUp' ? 1 : -1) * step * (e.shiftKey ? 10 : 1); on(Math.min(max, Math.max(min, n))); setTxt(null); } }}
    onPointerDown={e => { if (document.activeElement !== e.currentTarget) { d.current = { x: e.clientX, v, moved: false }; e.currentTarget.setPointerCapture(e.pointerId); e.preventDefault(); } }}
    onPointerMove={e => { const q = d.current; if (!q) return; const dx = e.clientX - q.x; if (Math.abs(dx) > 3) q.moved = true; if (q.moved) on(Math.min(max, Math.max(min, q.v + dx * step * .5))); }}
    onPointerUp={e => { const q = d.current; d.current = null; if (q && !q.moved) e.currentTarget.focus(); }} /><i>{unit}</i></span>;
}
export function Seg<T extends string>({ v, opts, on, label }: { v: T; opts: [T, ReactNode, string?][]; on: (v: T) => void; label: string }) {
  return <div className="seg" role="radiogroup" aria-label={label}>{opts.map(([id, n, tip]) => <button key={id} role="radio" aria-checked={v === id} title={tip} className={v === id ? 'on' : ''} onClick={() => on(id)}>{n}</button>)}</div>;
}
export function Pick({ label, v, opts, on }: { label: string; v: string; opts: [string, string][]; on: (v: string) => void }) {
  return <label className="row pick"><span>{label}</span><select value={v} onChange={e => on(e.target.value)}>{opts.map(([id, n]) => <option key={id} value={id}>{n}</option>)}</select></label>;
}
export function Toggle({ label, v, on, note }: { label: string; v: boolean; on: (v: boolean) => void; note?: string }) {
  return <label className="row toggle"><span>{label}{note && <small>{note}</small>}</span><input type="checkbox" role="switch" checked={v} onChange={e => on(e.target.checked)} /></label>;
}
export function Color({ label, v, on, lead }: { label: string; v: string; on: (v: string) => void; lead?: ReactNode }) {
  return <div className="row color">{lead}<span>{label}</span><div>{SWATCHES.map(c => <button key={c} style={{ background: c }} className={c.toLowerCase() === v.toLowerCase() ? 'on' : ''} aria-label={`Colour ${c}`} onClick={() => on(c)} />)}<input type="color" value={v} onChange={e => on(e.target.value)} aria-label="Custom colour" /></div></div>;
}
export function Text({ label, v, on, area, dir }: { label: string; v: string; on: (v: string) => void; area?: boolean; dir?: string }) {
  return <label className="row text"><span>{label}</span>{area ? <textarea rows={2} dir="auto" value={v} onChange={e => on(e.target.value)} /> : <input dir={dir ?? 'auto'} value={v} onChange={e => on(e.target.value)} />}</label>;
}
export function Group({ title, children, open = true, extra }: { title: string; children: ReactNode; open?: boolean; extra?: ReactNode }) {
  const [o, setO] = useState(open); return <section className="group"><header><button aria-expanded={o} onClick={() => setO(!o)}>{title}<svg width="10" height="10" viewBox="0 0 10 10"><path d="M2 3.5 5 6.5 8 3.5" fill="none" stroke="currentColor" strokeWidth="1.4" /></svg></button>{extra}</header>{o && <div>{children}</div>}</section>;
}
export function Curve({ e, w = 40, h = 24 }: { e: Ease; w?: number; h?: number }) {
  const n = 24, y = (x: number) => e.k === 'bezier' ? bezier(e.p, x) : e.k === 'hold' ? (x < 1 ? 0 : 1) : e.k === 'free' ? Math.max(-.2, Math.min(1.2, segCurve(e, 1, 1, x))) : x; const d = Array.from({ length: n + 1 }, (_, i) => `${i ? 'L' : 'M'}${3 + i / n * (w - 6)} ${h - 4 - y(i / n) * (h - 8)}`).join('');
  return <svg width={w} height={h} aria-hidden="true"><path d={e.k === 'smooth' ? `M3 ${h - 4}C${w * .3} ${h * .7} ${w * .3} ${h * .3} ${w / 2} ${h / 2}S${w * .8} ${h * .1} ${w - 3} 4` : d} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>;
}
/** Drag helper: reports the distance from the start and tidies up its listeners. */
export function drag(e: React.PointerEvent | PointerEvent, move: (dx: number, dy: number, ev: PointerEvent) => void, end?: (moved: boolean) => void) {
  const x = e.clientX, y = e.clientY; let moved = false;
  const m = (v: PointerEvent) => { if (!moved && Math.hypot(v.clientX - x, v.clientY - y) < 3) return; moved = true; move(v.clientX - x, v.clientY - y, v); };
  const u = () => { removeEventListener('pointermove', m); removeEventListener('pointerup', u); removeEventListener('pointercancel', u); end?.(moved); };
  addEventListener('pointermove', m); addEventListener('pointerup', u); addEventListener('pointercancel', u);
}
/** Size of an element that may mount later or be swapped for another one. */
export function useSize<T extends HTMLElement>() {
  const ref = useRef<T | null>(null), ro = useRef<ResizeObserver | null>(null), [s, set] = useState({ w: 0, h: 0 });
  const attach = useRef(Object.assign((el: T | null) => { ro.current?.disconnect(); ref.current = el; if (!el) return; ro.current = new ResizeObserver(([e]) => set({ w: e.contentRect.width, h: e.contentRect.height })); ro.current.observe(el); }, { get: () => ref.current }));
  return [attach.current, s] as const;
}
export const clock = (t: number, fps: number) => { const f = Math.round(t * fps), s = Math.floor(f / fps); return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}:${String(f % fps).padStart(2, '0')}`; };
