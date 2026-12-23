/* Developer page: drives the engine directly for still checks. Not part of the app build. */
import { Stage, bootWorld } from './engine/stage';
import { search, place } from './engine/places';
import { projector, sceneCam } from './engine/camera';
import { TEMPLATES } from './engine/templates';
import * as D from './engine/defaults';
import { fontsReady } from './ui/fonts';
const el = document.getElementById('s')!; const st = new Stage(el);
Object.assign(window, { st, search, place, projector, sceneCam, TEMPLATES, D, go: (async () => { await fontsReady(); await bootWorld(); await st.init(960, 540); })(),
  async shot(p: any, i: number, t: number, w = 960, h = 540, q = .85) { st.size(w, h); await st.prepare(p.scenes[i]); st.show(p, p.scenes[i], p.scenes[i - 1], t); const ok = await st.settle(20000); const c = document.createElement('canvas'); c.width = w; c.height = h; st.compose(c.getContext('2d')!); return { ok, url: c.toDataURL('image/webp', q) }; } });
