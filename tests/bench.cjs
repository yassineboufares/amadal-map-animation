/* Measures the app in a browser. Usage: node tests/bench.cjs http://localhost:5199/ name.json
   The same script runs on every version: 50 elements, 1,000 keyframes, two journeys, scrubbing, cutting and undo. */
const { chromium } = require('playwright'), fs = require('fs');
const [, , url, file] = process.argv, q = (a, p) => { const s = [...a].sort((x, y) => x - y); return +s[Math.min(s.length - 1, Math.floor(s.length * p))].toFixed(1); };
(async () => {
  const b = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--ignore-gpu-blocklist', '--js-flags=--expose-gc', '--enable-precise-memory-info'], proxy: process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY, bypass: 'localhost,127.0.0.1' } : undefined }), p = await b.newPage({ viewport: { width: 1100, height: 700 } }), R = {}, errors = [];
  let bytes = 0, reqs = 0; p.on('pageerror', e => errors.push(e.message)); p.on('response', async r => { reqs++; const n = +(r.headers()['content-length'] || 0); bytes += n; }); const c = await p.context().newCDPSession(p); await c.send('Performance.enable');
  const heap = async () => { await p.evaluate(() => { gc(); gc(); }); await p.waitForTimeout(300); return +((await p.evaluate(() => performance.memory.usedJSHeapSize)) / 1e6).toFixed(1); };
  const t0 = Date.now(); await p.goto(url); R.shown = Date.now() - t0; await p.waitForFunction(() => window.amadal?.get().ready, null, { timeout: 120000 }); R.ready = Date.now() - t0; R.requests = reqs; console.log('ready', R.ready); R.megabytes = +(bytes / 1e6).toFixed(2); R.heapStart = await heap();
  await p.evaluate(() => {
    const a = amadal, D = a.D, s = D.scene('Stress', { lng: 4, lat: 34, zoom: 3.4, bearing: 0, pitch: 20, roll: 0, fov: 36.87 }, 20); s.look.style = 'minimal'; let n = 0; const key = (t, v) => ({ id: 'k' + n++, t, v, e: { k: 'bezier', p: [.42, 0, .58, 1] } });
    const places = ['Morocco', 'Turkey', 'Spain', 'France', 'Italy', 'Algeria'].map(x => a.search(x, ['country'])[0]); for (const x of places) s.layers.push(D.highlight(x.id, x.name, 0, 20));
    for (let i = 0; i < 6; i++) s.layers.push(D.route([{ lng: -7.6, lat: 33.6, name: 'A' }, { lng: 28.9 - i * 4, lat: 41 + i, name: 'B' }], 0, 20));
    while (s.layers.length < 50) { const i = s.layers.length; s.layers.push(i % 2 ? D.marker(-10 + i, 30 + i % 12, 'Point ' + i, 0, 20) : D.label(-10 + i, 28 + i % 14, 'Label ' + i, 0, 20)); }
    for (const l of s.layers) { l.anim = {}; for (const ch of l.type === 'highlight' ? ['fill', 'glow'] : l.type === 'route' ? ['width', 'glow'] : ['dx', 'dy']) l.anim[ch] = { base: 0, keys: Array.from({ length: 9 }, (_, i) => key(i * 2.4, ch === 'fill' || ch === 'glow' ? .2 + i % 3 * .3 : i % 2 * 20)) }; }
    for (const ch of ['zoom', 'bearing', 'pitch']) s.cam[ch].keys = Array.from({ length: 34 }, (_, i) => key(i * .6, ch === 'zoom' ? 3.4 + i % 4 * .2 : i % 5 * 4));
    a.store.openProject(D.project('Stress', [s])); a.set({ quick: false, auto: false });
  });
  await p.waitForTimeout(6000); R.elements = await p.evaluate(() => amadal.curScene().layers.length); R.keyframes = await p.evaluate(() => { const s = amadal.curScene(); return s.layers.reduce((n, l) => n + Object.values(l.anim).reduce((m, t) => m + t.keys.length, 0), 0) + ['zoom', 'bearing', 'pitch'].reduce((n, c) => n + s.cam[c].keys.length, 0); });
  const frames = await p.evaluate(() => new Promise(ok => { const d = []; let last = performance.now(); amadal.store.seek(0); amadal.store.play(true); const f = n => { d.push(n - last); last = n; if (d.length < 24) requestAnimationFrame(f); else { amadal.store.play(false); ok(d.slice(2)); } }; requestAnimationFrame(f); })); console.log('played'); R.play = { ms50: q(frames, .5), ms90: q(frames, .9), ms99: q(frames, .99), fps: +(1000 / q(frames, .5)).toFixed(1) };
  // the part of a frame spent in our own code and the page, without the drawing done by the graphics card
  const js = await p.evaluate(async () => { const d = []; for (let i = 0; i < 40; i++) { const t = performance.now(); amadal.store.seek(i * .5 % 20); await Promise.resolve(); d.push(performance.now() - t); await new Promise(r => setTimeout(r, 0)); } return d; }); R.seekCode = { ms50: q(js, .5), ms90: q(js, .9) };
  const scrub = await p.evaluate(async () => { const d = []; for (let i = 0; i < 12; i++) { const t = performance.now(); amadal.store.seek(i * .61 % 20); await new Promise(r => amadal.live.stage.map.once('render', r)); d.push(performance.now() - t); } return d; }); console.log('scrubbed'); R.scrub = { ms50: q(scrub, .5), ms90: q(scrub, .9) };
  const cut = await p.evaluate(async () => { const S = amadal.store, d = []; for (let i = 0; i < 20; i++) { S.seek(5 + i * .25); const id = amadal.curScene().layers.find(l => l.type === 'label' && l.start < 5 && l.start + l.dur > 12).id; const t = performance.now(); S.splitLayer(id); S.undo(); d.push(performance.now() - t); await new Promise(r => setTimeout(r, 0)); } return d; }); R.cutUndo = { ms50: q(cut, .5), ms90: q(cut, .9) };
  R.heapStress = await heap(); R.nodes = (await c.send('Performance.getMetrics')).metrics.find(m => m.name === 'Nodes').value;
  await p.evaluate(() => amadal.store.openProject(amadal.D.project('Empty'))); await p.waitForTimeout(4000); R.heapAfter = await heap(); R.errors = errors.slice(0, 5);
  console.log(JSON.stringify(R, null, 1)); if (file) fs.writeFileSync(file, JSON.stringify(R, null, 1)); await b.close();
})().catch(e => { console.log('stopped:', e.message); process.exit(1); });
