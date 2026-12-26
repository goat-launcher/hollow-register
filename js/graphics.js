'use strict';
/* ---------- Graphics settings: every choice here changes what the renderer really does. ---------- */
const GFX_OPT = {
  res: ['Resolution', { auto: 'Match window', 720: '720p', 900: '900p', 1080: '1080p', 1440: '1440p', 2160: '4K' }],
  fps: ['FPS limit', { 30: '30', 60: '60', 120: '120', 144: '144', 240: '240', 0: 'Unlimited' }],
  texture: ['Texture quality', { low: 'Low', medium: 'Medium', high: 'High', ultra: 'Ultra', max: 'Maximum' }],
  model: ['Monster detail', { low: 'Low', medium: 'Medium', high: 'High', ultra: 'Ultra', max: 'Maximum' }],
  shadow: ['Shadow quality', { off: 'Off', low: 'Low', medium: 'Medium', high: 'High', ultra: 'Ultra', max: 'Maximum' }],
  light: ['Lighting quality', { low: 'Low', medium: 'Medium', high: 'High', ultra: 'Ultra', max: 'Maximum' }],
  aa: ['Anti-aliasing', { off: 'Off', fxaa: 'FXAA', msaa2: 'MSAA 2x', msaa4: 'MSAA 4x', msaa8: 'MSAA 8x' }],
  ao: ['Ambient occlusion', { off: 'Off', low: 'Low', medium: 'Medium', high: 'High', max: 'Maximum' }],
  refl: ['Reflections', { off: 'Off', low: 'Low', medium: 'Medium', high: 'High', max: 'Maximum' }],
  blur: ['Motion blur', { off: 'Off', low: 'Low', high: 'High' }],
  post: ['Post-processing', { off: 'Off', low: 'Reduced', high: 'Full' }]
};
const GFX_PRESET = {
  low:    { texture: 'low', model: 'low', shadow: 'low', light: 'low', aa: 'fxaa', ao: 'off', refl: 'off', blur: 'off', post: 'low', view: 24, scale: 0.75 },
  medium: { texture: 'medium', model: 'medium', shadow: 'medium', light: 'medium', aa: 'msaa2', ao: 'low', refl: 'low', blur: 'off', post: 'high', view: 34, scale: 0.9 },
  high:   { texture: 'high', model: 'high', shadow: 'high', light: 'high', aa: 'msaa4', ao: 'medium', refl: 'medium', blur: 'low', post: 'high', view: 44, scale: 1 },
  ultra:  { texture: 'ultra', model: 'ultra', shadow: 'ultra', light: 'ultra', aa: 'msaa8', ao: 'high', refl: 'high', blur: 'low', post: 'high', view: 70, scale: 1.25 },
  max:    { texture: 'max', model: 'max', shadow: 'max', light: 'max', aa: 'msaa8', ao: 'max', refl: 'max', blur: 'low', post: 'high', view: 90, scale: 1.5 }
};
const Gfx = {
  s: null, q: null, texNow: 'high', busy: false,
  init() {
    const old = { low: 'low', medium: 'medium', high: 'high' }[Settings.quality] || 'high', d = Object.assign({ preset: old, res: 'auto', fps: 144, vsync: true, dyn: true, boost: false, showFps: false, showPerf: false }, GFX_PRESET[old]), g = Store.get('gfx', null); this.fresh = !g; this.s = Object.assign({}, d);
    if (g) for (const k in d) { const v = g[k]; if (typeof v !== typeof d[k] && !(k === 'res' || k === 'fps')) continue; if (GFX_OPT[k] ? Object.hasOwn(GFX_OPT[k][1], String(v)) : k !== 'preset' || GFX_PRESET[v] || v === 'custom') this.s[k] = v; }
    this.s.view = clamp(+this.s.view || 44, 15, 90); this.s.scale = clamp(+this.s.scale || 1, 0.5, 2); this.s.fps = +this.s.fps; if (!g?.cap && !this.s.fps) this.s.fps = 144; this.s.cap = 1; /* older saves had no limit: bring them to 144 once, Unlimited can be picked again */ this.texNow = this.eff('texture'); this.q = this.build();
  },
  save() { Store.set('gfx', this.s); this.fresh = false; },
  /* FPS Boost keeps your choices but holds the costly ones down while it is on */
  eff(k) { const s = this.s; if (!s.boost) return s[k]; const cap = { texture: 'medium', model: 'medium', shadow: 'low', light: 'low', aa: 'fxaa', ao: 'off', refl: 'off', blur: 'off', post: 'low' }, v = s[k]; if (k === 'view') return Math.min(v, 28); if (k === 'scale') return Math.min(v, 0.75); if (!cap[k]) return v; const o = Object.keys(GFX_OPT[k][1]); return o.indexOf(v) <= o.indexOf(cap[k]) ? v : cap[k]; },
  build() {
    const e = k => this.eff(k), L = { low: { lamps: 2, vol: 6, mates: 1, dust: 120 }, medium: { lamps: 3, vol: 10, mates: 2, dust: 260 }, high: { lamps: 4, vol: 14, mates: 3, dust: 500 }, ultra: { lamps: 6, vol: 26, mates: 4, dust: 900 }, max: { lamps: 8, vol: 40, mates: 6, dust: 900 } }[e('light')], S = { off: [0, 0, 0], low: [512, 0, 0], medium: [1024, 256, 1], high: [1024, 512, 1], ultra: [2048, 1024, 1], max: [4096, 2048, 1] }[e('shadow')];
    return Object.assign({ spot: S[0], lampMap: S[1], lampShadow: !!S[2], softShadow: e('shadow') !== 'low', ao: { off: 0, low: 5, medium: 9, high: 18, max: 28 }[e('ao')], ssr: { off: 0, low: 12, medium: 22, high: 36, max: 48 }[e('refl')], msaa: { msaa2: 2, msaa4: 4, msaa8: 8 }[e('aa')] || 0, fxaa: e('aa') === 'fxaa', blur: { off: 0, low: 0.35, high: 0.8 }[e('blur')], post: { off: 0, low: 1, high: 2 }[e('post')], mesh: { low: 0.5, medium: 0.75, high: 1, ultra: 1.4, max: 1.8 }[e('model')], view: e('view'), scale: e('scale') }, L);
  },
  /* put the current choices to work, touching only what changed */
  async apply(changed) {
    const was = this.q, q = this.q = this.build(); G.q = q; this.save();
    if (was.softShadow !== q.softShadow) { G.r.shadowMap.type = q.softShadow ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap; G.world?.scene.traverse(o => { if (o.material) [].concat(o.material).forEach(m => { m.needsUpdate = true; }); }); }
    if (['ao', 'ssr', 'vol', 'msaa', 'fxaa', 'blur', 'post'].some(k => was[k] !== q[k])) Post.configure(q); if (G.world && ['lamps', 'mates', 'lampShadow', 'spot', 'lampMap', 'softShadow'].some(k => was[k] !== q[k])) G.reLight();
    G.dust?.geometry.setDrawRange(0, q.dust); if (was.scale !== q.scale || (changed && ['res', 'scale', 'dyn', 'boost', 'preset'].includes(changed))) G.res = 1; G.resize(); if (was.mesh !== q.mesh) for (const k in G.M) G.M[k].rebuild(); await this.textures();
  },
  async textures() {
    if (this.busy) return; const want = this.eff('texture'); if (want === this.texNow) return; this.busy = true; const m = $('g-msg');
    for (let i = 0; i < TEXTURES.length; i++) { m.textContent = `Repainting textures, ${Math.round(i / TEXTURES.length * 100)}%`; await new Promise(r => setTimeout(r)); this.texNow = want; TEXTURES[i][1](); } Scan.all(); syncCloth(); m.textContent = 'Textures updated.'; setTimeout(() => { if (m.textContent === 'Textures updated.') m.textContent = ''; }, 2500); this.busy = false; if (this.eff('texture') !== want) this.textures();
  },
  texScale() { return { low: 0.25, medium: 0.5, high: 1, ultra: 2, max: 2 }[this.texNow]; }, aniso() { return { low: 1, medium: 4, high: 8, ultra: 16, max: 16 }[this.texNow]; },
  set(k, v) { const s = this.s; if (k === 'preset') { s.preset = v; if (GFX_PRESET[v]) Object.assign(s, GFX_PRESET[v]); } else { s[k] = v; if (k in GFX_PRESET.high) s.preset = Object.keys(GFX_PRESET).find(p => Object.keys(GFX_PRESET[p]).every(x => GFX_PRESET[p][x] === s[x])) || 'custom'; } this.fill(); if (k === 'showFps' || k === 'showPerf') { this.save(); Perf.show(); return; } this.apply(k); },

  /* ---- menu ---- */
  menu() {
    const sel = k => `<label>${GFX_OPT[k][0]} <select data-g="${k}">${(k === 'fps' || k === 'res' ? (k === 'fps' ? ['30', '60', '120', '144', '240', '0'] : ['auto', '720', '900', '1080', '1440', '2160']) : Object.keys(GFX_OPT[k][1])).map(v => `<option value="${v}">${GFX_OPT[k][1][v]}</option>`).join('')}</select></label>`, chk = (k, t) => `<label>${t} <input type="checkbox" data-g="${k}"></label>`, rng = (k, t, a, b, s) => `<label>${t} <span><input type="range" data-g="${k}" min="${a}" max="${b}" step="${s}"><output></output></span></label>`;
    $('g-body').innerHTML = `<div class="form"><h3>Performance</h3><label><b>Graphics quality</b> <select data-g="preset"><option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option><option value="ultra">Ultra</option><option value="max">Maximum</option><option value="custom" disabled>Custom</option></select></label>${chk('boost', '<b>FPS Boost</b>')}<p class="hint">FPS Boost holds the most expensive effects down without changing your choices. Turn it off to get them back.</p>${sel('res')}${rng('scale', 'Render scale', 0.5, 2, 0.05)}${chk('dyn', 'Lower the scale when the game slows')}${sel('fps')}${chk('vsync', 'V-Sync')}<p class="hint">With V-Sync on, the frame rate cannot pass your screen’s refresh rate. Turn it off to go higher.</p>${chk('showFps', 'Show FPS')}${chk('showPerf', 'Show CPU, GPU, RAM and frame time')}</div>
      <div class="form"><h3>Picture</h3>${sel('texture')}${sel('model')}${sel('shadow')}${sel('light')}${sel('aa')}${sel('ao')}${sel('refl')}${rng('view', 'View distance', 15, 90, 1)}${sel('blur')}${sel('post')}</div>`;
    $('graphics').addEventListener('input', e => { const t = e.target, k = t.dataset.g; if (!k) return; const v = t.type === 'checkbox' ? t.checked : t.type === 'range' ? +t.value : k === 'fps' ? +t.value : t.value; if (t.type === 'range') { this.s[k] = v; this.fill(); clearTimeout(this.rt); this.rt = setTimeout(() => this.set(k, v), 120); } else this.set(k, v); });
  },
  fill() { for (const e of $('graphics').querySelectorAll('[data-g]')) { const k = e.dataset.g, v = this.s[k]; if (e.type === 'checkbox') e.checked = v; else e.value = v; const o = e.parentElement.querySelector('output'); if (o) o.textContent = k === 'view' ? v + ' m' : Math.round(v * 100) + '%'; const held = this.s.boost && (k in GFX_PRESET.high) && this.eff(k) !== v; e.closest('label').classList.toggle('held', held); e.closest('label').title = held ? 'Held down by FPS Boost' : ''; } const b = $('m-boost'); b.setAttribute('aria-pressed', !!this.s.boost); b.lastChild.textContent = this.s.boost ? 'On' : 'Off'; this.info(); },
  info() { $('g-info').textContent = `Drawing ${Post.w || 0} × ${Post.h || 0}, shown at ${G.r.domElement.width} × ${G.r.domElement.height}. ${this.gpu()}`; },
  gpu() { if (this.name === undefined) { const g = G.r.getContext(), x = g.getExtension('WEBGL_debug_renderer_info'), n = String(g.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : g.RENDERER)); this.name = (/ANGLE \([^,]*, ([^,(]+)/.exec(n)?.[1] || n).trim().slice(0, 60); } return this.name; },
  /* the first launch watches real frame times in the menu and settles on a preset this computer can hold */
  tune(dt) { if (!this.fresh || this.busy || document.hidden || G.state !== 'menu') return; this.tt = (this.tt || 0) + dt; if (this.tt < 2.5) return; this.tt = 0; const ms = Perf.ext ? Math.min(Perf.avg(), Math.max(Perf.gpuMs, Perf.cpuMs)) : Perf.avg(), o = ['low', 'medium', 'high'], i = o.indexOf(this.s.preset); this.tn = (this.tn || 0) + 1; if (/swiftshader|llvmpipe|basic render/i.test(this.gpu())) { this.set('preset', 'low'); this.set('boost', true); } else if (ms > 19 && i > 0) { this.set('preset', o[i - 1]); this.fresh = true; } else if (ms > 24) this.set('boost', true); else if (this.tn > 1 || ms < 12) this.save(); }
};

/* ---------- Frame pacing and measurements ---------- */
const Perf = {
  times: [], cpu: [], gpuMs: 0, cpuMs: 0, n: 0,
  init() { const g = this.g = G.r.getContext(); this.ext = g.getExtension('EXT_disjoint_timer_query_webgl2'); this.pend = []; this.fences = []; this.ch = new MessageChannel(); this.ch.port1.onmessage = () => this.turn(performance.now()); this.last = this.lastR = performance.now(); this.show(); this.next(); },
  /* V-Sync on: the screen sets the beat. Off: frames start as soon as the graphics card can take another. */
  next() { if (Gfx.s.vsync || document.hidden) requestAnimationFrame(n => this.turn(n, true)); else this.ch.port2.postMessage(0); },
  turn(n) {
    const lim = Gfx.s.fps, now = performance.now(); if (lim) { const gap = 1000 / lim, due = this.due || 0; if (now < due - 0.8) { if (!Gfx.s.vsync && due - now > 5) setTimeout(() => this.next(), due - now - 2); else this.next(); return; } this.due = Math.max(due + gap, now - gap); } else this.due = 0;
    if (!Gfx.s.vsync && this.fences.length > 1) { const f = this.fences[0], st = this.g.clientWaitSync(f, 0, 0); if (st === this.g.TIMEOUT_EXPIRED && now - this.last < 200) return this.next(); this.g.deleteSync(f); this.fences.shift(); }
    const raw = now - this.last, dt = Math.min(0.05, raw / 1000); this.last = now; G.lastFrame = now; if (raw < 500) { this.times.push(raw); if (this.times.length > 240) this.times.shift(); } G.frameMs = lerp(G.frameMs, Math.min(100, raw), 0.05);
    try { if (!G.manual) { this.begin(); G.frame(dt); this.end(); } } catch (e) { console.error(e); } const c = performance.now() - now; this.cpuMs = lerp(this.cpuMs, c, 0.06); this.hud(now); Gfx.tune(dt); this.next();
  },
  begin() { if (this.ext && this.pend.length < 4 && (Gfx.s.showPerf || Gfx.fresh || Gfx.s.dyn || Gfx.s.boost)) { this.q = this.g.createQuery(); this.g.beginQuery(this.ext.TIME_ELAPSED_EXT, this.q); } },
  end() { const g = this.g; if (this.q) { g.endQuery(this.ext.TIME_ELAPSED_EXT); this.pend.push(this.q); this.q = null; } while (this.pend.length && g.getQueryParameter(this.pend[0], g.QUERY_RESULT_AVAILABLE)) { const q = this.pend.shift(); if (!g.getParameter(this.ext.GPU_DISJOINT_EXT)) this.gpuMs = lerp(this.gpuMs, g.getQueryParameter(q, g.QUERY_RESULT) / 1e6, 0.08); g.deleteQuery(q); } if (!Gfx.s.vsync) { const f = g.fenceSync(g.SYNC_GPU_COMMANDS_COMPLETE, 0); g.flush(); this.fences.push(f); } else if (this.fences.length) { this.fences.forEach(f => g.deleteSync(f)); this.fences = []; } },
  avg() { const t = this.times.slice(-90); return t.length ? t.reduce((a, b) => a + b, 0) / t.length : 16; },
  show() { $('perf').hidden = !(Gfx.s.showFps || Gfx.s.showPerf); this.ht = 0; },
  hud(now) {
    if ($('perf').hidden || now < (this.ht || 0)) return; this.ht = now + 400; const a = this.avg(), fps = 1000 / a, S = this.times.slice().sort((x, y) => y - x), low = 1000 / (S[Math.floor(S.length * 0.01)] || a), m = performance.memory, pc = v => Math.min(100, Math.round(v / a * 100)) + '%', R = [];
    if (Gfx.s.showFps) R.push(['FPS', Math.round(fps)]); if (Gfx.s.showPerf) R.push(['Frame', a.toFixed(1) + ' ms'], ['Slowest 1%', Math.round(low) + ' FPS'], ['CPU', `${pc(this.cpuMs)}, ${this.cpuMs.toFixed(1)} ms`], ['GPU', this.ext ? `${pc(this.gpuMs)}, ${this.gpuMs.toFixed(1)} ms` : 'not reported'], ['RAM', m ? Math.round(m.usedJSHeapSize / 1048576) + ' MB' : 'not reported'], ['Picture', `${Post.w} × ${Post.h}`]); $('perf').innerHTML = R.map(r => `<div><span>${r[0]}</span><b>${r[1]}</b></div>`).join('');
  },
  /* trade resolution for speed before the player feels it */
  adapt(dt) {
    const s = Gfx.s; this.at = (this.at || 0) + dt; if (this.at < 0.8) return; this.at = 0; if (G.manual || document.hidden) return; if (!(s.dyn || s.boost)) { if (G.res !== 1) { G.res = 1; G.resize(); } return; } const goal = 1000 / Math.min(60, s.fps || 60), t = this.times.slice(-40), f = t.reduce((a, b) => a + b, 0) / (t.length || 1), load = this.ext ? this.gpuMs : f; let r = G.res; if (f > goal * 1.25 && load > goal * 0.8) r -= f > goal * 1.8 ? 0.16 : 0.08; else if (f < goal * 1.08 && load < goal * 0.62) r += 0.05; r = clamp(Math.round(r * 100) / 100, 0.5, 1); if (r !== G.res) { G.res = r; G.resize(); }
  }
};
