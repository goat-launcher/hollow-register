'use strict';
/* Shared helpers, saved settings, difficulty tables. */
const TAU = Math.PI * 2, HALF = Math.PI / 2;
const clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x;
const lerp = (a, b, t) => a + (b - a) * t;
const damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));
const sstep = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); };
const angDiff = (a, b) => { let d = (b - a) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; };
const dist2 = (ax, az, bx, bz) => Math.hypot(ax - bx, az - bz);
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function RNG(seed) {
  let a = seed >>> 0;
  const f = () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  f.range = (lo, hi) => lo + (hi - lo) * f();
  f.int = (lo, hi) => Math.floor(f.range(lo, hi + 1));
  f.pick = arr => arr[Math.floor(f() * arr.length)];
  f.shuffle = arr => { const r = arr.slice(); for (let i = r.length - 1; i > 0; i--) { const j = Math.floor(f() * (i + 1)); [r[i], r[j]] = [r[j], r[i]]; } return r; };
  return f;
}
const rnd = (lo = 0, hi = 1) => lo + (hi - lo) * Math.random();
const pick = arr => arr[Math.floor(Math.random() * arr.length)];

const Store = {
  get(k, d) { try { const v = localStorage.getItem('hollow.' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem('hollow.' + k, JSON.stringify(v)); return true; } catch (e) { return false; } },
  del(k) { try { localStorage.removeItem('hollow.' + k); } catch (e) { /* storage unavailable */ } }
};

const Settings = Object.assign({
  quality: 'high', sens: 1, invert: false, fov: 74, bright: 1, captions: true, shake: true, grain: true, flash: true
}, Store.get('settings', {}));
const saveSettings = () => Store.set('settings', Settings);


const DIFF = {
  whisper: { name: 'Whisper', text: 'Three wounds before death. Plentiful supplies. The dead are slow to notice you.', hp: 3, speed: 0.84, sense: 0.7, drain: 0.6, loot: 1.6, echo: 20, auto: true, pausePuzzles: true, aggro: 0.6 },
  murmur:  { name: 'Murmur',  text: 'Two wounds. Fair supplies. As it was meant to be heard.', hp: 2, speed: 1, sense: 1, drain: 1, loot: 1, echo: 15, auto: true, pausePuzzles: false, aggro: 1 },
  scream:  { name: 'Scream',  text: 'One wound kills. Supplies are thin. Progress is kept only at tape recorders.', hp: 1, speed: 1.09, sense: 1.25, drain: 1.3, loot: 0.6, echo: 12, auto: false, pausePuzzles: false, aggro: 1.35 },
  silence: { name: 'Silence', text: 'One wound. Almost nothing to find. They learn quickly, and they never lose interest.', hp: 1, speed: 1.17, sense: 1.55, drain: 1.6, loot: 0.35, echo: 9, auto: false, pausePuzzles: false, aggro: 1.8 }
};
