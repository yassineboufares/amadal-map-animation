/* Keyboard shortcuts: which key does what, on any keyboard layout, and the user's own choices. */
export interface Combo { key: string; mod: boolean; shift: boolean }
export interface Command { id: string; name: string; key: string; group: 'File' | 'Edit' | 'Play' | 'Animate' | 'Tools' }
const C = (id: string, name: string, key: string, group: Command['group']): Command => ({ id, name, key, group });
/** Every command that has a key. The key given here is also the name the editor knows the command by. */
export const COMMANDS: Command[] = [
  C('save', 'Save the project', 'mod+s', 'File'), C('saveas', 'Save as a new project', 'mod+shift+s', 'File'), C('open', 'Open a project', 'mod+o', 'File'), C('export', 'Export video', 'mod+m', 'File'),
  C('undo', 'Undo', 'mod+z', 'Edit'), C('redo', 'Redo', 'mod+shift+z', 'Edit'), C('copy', 'Copy', 'mod+c', 'Edit'), C('cut', 'Cut', 'mod+x', 'Edit'), C('paste', 'Paste', 'mod+v', 'Edit'), C('dup', 'Duplicate', 'mod+d', 'Edit'), C('all', 'Select everything in the scene', 'mod+a', 'Edit'), C('group', 'Group', 'mod+g', 'Edit'), C('ungroup', 'Ungroup', 'mod+shift+g', 'Edit'), C('del', 'Delete', 'delete', 'Edit'), C('ripple', 'Delete and close the gap', 'shift+delete', 'Edit'), C('split', 'Cut the selection at the playhead', 'mod+k', 'Edit'), C('splitall', 'Cut every unlocked row', 'mod+shift+k', 'Edit'), C('drop', 'Let go of the selection', 'escape', 'Edit'),
  C('play', 'Play or pause', ' ', 'Play'), C('home', 'Go to the start', 'home', 'Play'), C('end', 'Go to the end', 'end', 'Play'), C('prevf', 'One frame back', 'arrowleft', 'Play'), C('nextf', 'One frame on', 'arrowright', 'Play'), C('prevf10', 'Ten frames back', 'shift+arrowleft', 'Play'), C('nextf10', 'Ten frames on', 'shift+arrowright', 'Play'), C('in', 'Work area starts here', 'i', 'Play'), C('out', 'Work area ends here', 'o', 'Play'), C('noarea', 'Clear the work area', 'x', 'Play'), C('mark', 'Marker', 'm', 'Play'),
  C('key', 'Keyframe', 'k', 'Animate'), C('auto', 'Auto keyframe on or off', 'a', 'Animate'), C('nav', 'Look around without recording', 'n', 'Animate'), C('prevk', 'Previous keyframe', '[', 'Animate'), C('nextk', 'Next keyframe', ']', 'Animate'), C('ease', 'Easy ease', 'f9', 'Animate'), C('graph', 'Graph editor', 'g', 'Animate'), C('rows', 'Animated rows only', 'u', 'Animate'), C('rowp', 'Position rows', 'p', 'Animate'), C('rows2', 'Size rows', 's', 'Animate'), C('rotate', 'Rotate tool, or rotation rows', 'r', 'Animate'), C('tilt', 'Tilt tool, or opacity rows', 't', 'Animate'),
  C('razor', 'Razor', 'c', 'Tools'), C('arrow', 'Arrow', 'v', 'Tools'), C('hand', 'Hand', 'h', 'Tools'), C('zoom', 'Zoom tool', 'z', 'Tools'), C('fit', 'Fit the selection in the timeline', '\\', 'Tools'), C('tin', 'Zoom the timeline in', '=', 'Tools'), C('tout', 'Zoom the timeline out', '-', 'Tools'), C('big', 'Large timeline', '`', 'Tools'), C('find', 'Search a place', '/', 'Tools'), C('help', 'This list', '?', 'Tools')];

/** The key as a Latin letter, whatever alphabet the keyboard is set to. An Arabic layout gives س for the S key, so there the place of the key decides. */
export function letter(e: Pick<KeyboardEvent, 'key' | 'code'>): string {
  const k = e.key.toLowerCase(); if (k.length > 1 || k.charCodeAt(0) < 128) return k; const c = e.code ?? '';
  if (/^Key[A-Z]$/.test(c)) return c[3].toLowerCase(); if (/^Digit\d$/.test(c)) return c[5];
  return ({ BracketLeft: '[', BracketRight: ']', Backslash: '\\', Minus: '-', Equal: '=', Slash: '/', Backquote: '`' } as Record<string, string>)[c] ?? k;
}
const text = (c: Combo) => (c.mod ? 'mod+' : '') + (c.shift ? 'shift+' : '') + c.key;
export const parse = (s: string): Combo => ({ mod: s.startsWith('mod+'), shift: /^(mod\+)?shift\+/.test(s), key: s.replace(/^mod\+/, '').replace(/^shift\+/, '') });
/** A sign such as ? already contains its Shift. */
const typed = (k: string) => k.length === 1 && !/[a-z0-9 ]/.test(k);
export const comboOf = (e: Pick<KeyboardEvent, 'key' | 'code' | 'ctrlKey' | 'metaKey' | 'shiftKey'>): string => { const key = letter(e); return text({ key: key === 'backspace' ? 'delete' : key === '+' ? '=' : key, mod: e.ctrlKey || e.metaKey, shift: e.shiftKey && !typed(key) }); };

const STORE = 'amadal-keys';
let own: Record<string, string> = {}; try { own = JSON.parse(localStorage.getItem(STORE) || '{}'); } catch { /* private windows have no storage */ }
const keep = () => { try { localStorage.setItem(STORE, JSON.stringify(own)); } catch { /* the choice lasts for this visit */ } };
export const keyFor = (c: Command) => own[c.id] ?? c.key;
/** Gives a command another key. A command that had that key swaps with it, so no key ever does two things. */
export function rebind(id: string, to: string): Command | null { const me = COMMANDS.find(c => c.id === id)!, was = keyFor(me), other = COMMANDS.find(c => c.id !== id && keyFor(c) === to) ?? null; if (other) own[other.id] = was; own[id] = to; for (const c of COMMANDS) if (own[c.id] === c.key) delete own[c.id]; keep(); return other; }
export const resetKeys = () => { own = {}; keep(); };
export const changed = () => Object.keys(own).length > 0;
/** The command a key press stands for, as the key the editor knows it by. Null when a changed key no longer does anything. */
export function meant(combo: string): Combo | null {
  const c = COMMANDS.find(c => keyFor(c) === combo); if (c) return parse(c.key); if (COMMANDS.some(c => c.key === combo)) return null; return parse(combo);
}
export const isMac = typeof navigator !== 'undefined' && /mac|iphone|ipad/i.test((navigator as any).userAgentData?.platform || navigator.platform || '');
export function label(s: string) { const c = parse(s), n: Record<string, string> = { ' ': 'Space', arrowleft: '←', arrowright: '→', delete: 'Delete', escape: 'Esc', home: 'Home', end: 'End' }; return [c.mod && (isMac ? '⌘' : 'Ctrl'), c.shift && 'Shift', n[c.key] ?? c.key.toUpperCase()].filter(Boolean).join(' '); }
/** Commands that also work while a field is being typed in, because they belong to the whole project. */
export const everywhere = (c: Combo) => c.mod && (c.key === 's' || c.key === 'o');
