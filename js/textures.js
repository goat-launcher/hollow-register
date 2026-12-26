'use strict';
/* Every surface in the game is painted in code: colour, normal and roughness/metalness maps. */
const Mats = {};

const _H = new Float32Array(65536);
{ const r = RNG(90210); for (let i = 0; i < 65536; i++) _H[i] = r(); }
const _hash = (x, y) => _H[((x * 7919 + y * 104729) & 65535)];
function pnoise(x, y, px, py) {
  let xi = Math.floor(x), yi = Math.floor(y); const xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const x0 = ((xi % px) + px) % px, x1 = (x0 + 1) % px, y0 = ((yi % py) + py) % py, y1 = (y0 + 1) % py;
  const a = _hash(x0, y0 + px * 13), b = _hash(x1, y0 + px * 13), c = _hash(x0, y1 + px * 13), d = _hash(x1, y1 + px * 13);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
function fbm(u, v, f, oct, fy) {
  let s = 0, a = 0.5, t = 0, g = fy || f;
  for (let i = 0; i < oct; i++) { s += a * pnoise(u * f, v * g, f, g); t += a; a *= 0.5; f *= 2; g *= 2; }
  return s / t;
}
const ridge = (u, v, f, oct) => 1 - Math.abs(fbm(u, v, f, oct) * 2 - 1);

/* fn(u, v, o) fills o = [r, g, b (0..1), height, roughness, metalness] */
function paint(name, size, bump, fn, opt = {}) {
  const ts = Gfx.texScale(); size = Math.max(64, size * ts); bump *= ts;
  const n = size * size, H = new Float32Array(n), o = [0, 0, 0, 0, 1, 0];
  const mk = () => { const c = document.createElement('canvas'); c.width = c.height = size; const x = c.getContext('2d'); return [c, x, x.createImageData(size, size)]; };
  const [cc, cx, ci] = mk(), [rc, rx, ri] = mk(), [nc, nx, ni] = mk();
  for (let y = 0, i = 0; y < size; y++) for (let x = 0; x < size; x++, i++) {
    o[4] = 0.9; o[5] = 0; fn(x / size, 1 - y / size, o);
    const j = i * 4; ci.data[j] = o[0] * 255; ci.data[j + 1] = o[1] * 255; ci.data[j + 2] = o[2] * 255; ci.data[j + 3] = 255;
    ri.data[j] = 255; ri.data[j + 1] = o[4] * 255; ri.data[j + 2] = o[5] * 255; ri.data[j + 3] = 255; H[i] = o[3];
  }
  for (let y = 0, i = 0; y < size; y++) for (let x = 0; x < size; x++, i++) {
    const l = H[y * size + (x + size - 1) % size], r = H[y * size + (x + 1) % size], u = H[((y + size - 1) % size) * size + x], d = H[((y + 1) % size) * size + x];
    let a = (l - r) * bump, b = (d - u) * bump, k = 1 / Math.sqrt(a * a + b * b + 1); const j = i * 4;
    ni.data[j] = (a * k * 0.5 + 0.5) * 255; ni.data[j + 1] = (b * k * 0.5 + 0.5) * 255; ni.data[j + 2] = (k * 0.5 + 0.5) * 255; ni.data[j + 3] = 255;
  }
  cx.putImageData(ci, 0, 0); rx.putImageData(ri, 0, 0); nx.putImageData(ni, 0, 0);
  const T = (c, srgb) => { const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = Gfx.aniso(); if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; };
  const rm = T(rc), M = Mats[name]; if (M) { M.map.dispose(); M.normalMap.dispose(); M.roughnessMap.dispose(); M.map = T(cc, true); M.normalMap = T(nc); M.roughnessMap = M.metalnessMap = rm; return; }
  Mats[name] = new THREE.MeshStandardMaterial(Object.assign({ map: T(cc, true), normalMap: T(nc), roughnessMap: rm, metalnessMap: rm, roughness: 1, metalness: 1, vertexColors: true, envMapIntensity: 0.5 }, opt));
  Mats[name].name = name;
}
const mix3 = (o, r, g, b, t) => { o[0] += (r - o[0]) * t; o[1] += (g - o[1]) * t; o[2] += (b - o[2]) * t; };
const set3 = (o, r, g, b) => { o[0] = r; o[1] = g; o[2] = b; };

const TEXTURES = [
  ['plaster', () => paint('plaster', 512, 5, (u, v, o) => {            // two-tone sanatorium paint, peeling
    const n = fbm(u, v, 4, 5), f = fbm(u, v, 32, 3), low = v < 0.42, line = Math.abs(v - 0.42) < 0.008;
    if (low) set3(o, 0.24, 0.32, 0.28); else set3(o, 0.56, 0.53, 0.44);
    if (line) set3(o, 0.13, 0.12, 0.1);
    const peel = sstep(0.56, 0.6, fbm(u + 0.3, v, 6, 5) + (low ? 0.02 : -0.01));
    mix3(o, 0.42, 0.37, 0.31, peel); mix3(o, 0.3, 0.2, 0.13, sstep(0.66, 0.74, fbm(u + 0.3, v, 6, 5)));
    const drip = fbm(u, v, 24, 3, 2) * sstep(0.2, 1, v); mix3(o, 0.2, 0.15, 0.09, sstep(0.5, 0.8, drip) * 0.65);
    const k = 0.7 + n * 0.45 + f * 0.12, grime = 0.55 + 0.45 * sstep(0, 0.22, v + n * 0.1); o[0] *= k * grime; o[1] *= k * grime; o[2] *= k * grime;
    const cr = sstep(0.991, 1, ridge(u, v, 5, 6)); mix3(o, 0.06, 0.05, 0.04, cr);
    o[3] = (1 - peel) * 0.8 + f * 0.25 - cr * 0.7 + (line ? 0.2 : 0); o[4] = low && !peel ? 0.45 + f * 0.25 : 0.88;
  })],
  ['tile', () => paint('tile', 512, 6, (u, v, o) => {                  // cracked glazed tile
    const N = 12, x = u * N, y = v * N, fx = x % 1, fy = y % 1, id = _hash(x | 0, (y | 0) + 77), e = Math.min(fx, fy, 1 - fx, 1 - fy), g = sstep(0.03, 0.075, e);
    const n = fbm(u, v, 5, 5); const miss = id > 0.95;
    set3(o, 0.62 + id * 0.08, 0.66 + id * 0.06, 0.6); if (miss) set3(o, 0.22, 0.2, 0.17);
    mix3(o, 0.13, 0.11, 0.08, 1 - g); mix3(o, 0.3, 0.22, 0.1, sstep(0.5, 0.8, n) * 0.75);
    const cr = id < 0.3 ? sstep(0.975, 1, ridge(u, v, 14, 3)) : 0; mix3(o, 0.08, 0.07, 0.06, cr);
    o[3] = miss ? 0.1 : g * (0.7 + id * 0.12) - cr * 0.3; o[4] = miss ? 0.95 : lerp(0.9, 0.16 + n * 0.45, g);
  })],
  ['lino', () => paint('lino', 512, 3, (u, v, o) => {                  // checkered corridor linoleum
    const N = 4, a = ((u * N | 0) + (v * N | 0)) & 1, fx = (u * N) % 1, fy = (v * N) % 1, e = Math.min(fx, fy, 1 - fx, 1 - fy);
    const n = fbm(u, v, 6, 5), f = fbm(u, v, 48, 2); a ? set3(o, 0.34, 0.33, 0.27) : set3(o, 0.13, 0.17, 0.15);
    const wear = sstep(0.52, 0.72, n); mix3(o, 0.25, 0.21, 0.15, wear * 0.8); mix3(o, 0.05, 0.05, 0.04, 1 - sstep(0.004, 0.014, e));
    const k = 0.72 + f * 0.4; o[0] *= k; o[1] *= k; o[2] *= k; o[3] = sstep(0.003, 0.012, e) * 0.5 - wear * 0.3 + f * 0.1; o[4] = 0.3 + wear * 0.5 + f * 0.1;
  })],
  ['planks', () => paint('planks', 512, 6, (u, v, o) => {              // old floorboards
    const N = 8, x = u * N, id = x | 0, fx = x % 1, off = _hash(id, 5), y = (v + off) % 1, e = Math.min(fx, 1 - fx), end = Math.min(y, 1 - y) * 8;
    const g = fbm(u + off, v, 48, 3, 3), n = fbm(u, v, 5, 4), t = 0.55 + _hash(id, 9) * 0.35; set3(o, 0.36 * t, 0.24 * t, 0.15 * t);
    const k = 0.6 + g * 0.8; o[0] *= k; o[1] *= k; o[2] *= k; const gap = sstep(0.02, 0.06, Math.min(e, end)); mix3(o, 0.02, 0.015, 0.01, 1 - gap); mix3(o, 0.13, 0.12, 0.1, sstep(0.5, 0.8, n) * 0.5);
    o[3] = gap * 0.8 + g * 0.35; o[4] = 0.55 + g * 0.35;
  })],
  ['stone', () => paint('stone', 512, 9, (u, v, o) => {                // dressed stone blocks
    const R = 6, y = v * R, row = y | 0, x = u * 4 + (row & 1) * 0.5, id = _hash((x | 0) % 4 + 3, row + 31), w = fbm(u, v, 12, 3) * 0.05, fx = x % 1, fy = y % 1, e = Math.min(fx * 1.5, fy, (1 - fx) * 1.5, 1 - fy) + w - 0.025;
    const g = sstep(0.02, 0.09, e), n = fbm(u, v, 8, 5), f = fbm(u, v, 40, 3), t = 0.2 + id * 0.1 + n * 0.14; set3(o, t * 1.04, t, t * 0.92);
    mix3(o, 0.06, 0.06, 0.05, 1 - g); mix3(o, 0.09, 0.13, 0.07, sstep(0.55, 0.75, fbm(u, v + 0.4, 5, 4)) * 0.6); o[3] = g * 0.8 + f * 0.35 + n * 0.3; o[4] = 0.72 + f * 0.25;
  })],
  ['flag', () => paint('flag', 512, 7, (u, v, o) => {                  // wet flagstones
    const N = 4, x = u * N + ((v * N | 0) & 1) * 0.4, y = v * N, id = _hash((x | 0) % 4, (y | 0) + 60), e = Math.min(x % 1, y % 1, 1 - x % 1, 1 - y % 1) + fbm(u, v, 16, 2) * 0.03 - 0.015;
    const g = sstep(0.01, 0.05, e), n = fbm(u, v, 7, 5), t = 0.13 + id * 0.08 + n * 0.12; set3(o, t, t * 0.98, t * 0.93); mix3(o, 0.03, 0.03, 0.025, 1 - g); o[3] = g * 0.7 + n * 0.5; o[4] = 0.35 + n * 0.5;
  })],
  ['brick', () => paint('brick', 512, 9, (u, v, o) => {
    const R = 16, y = v * R, row = y | 0, x = u * 8 + (row & 1) * 0.5, id = _hash((x | 0) % 8 + 11, row + 200), fx = x % 1, fy = y % 1, e = Math.min(fx * 2, fy, (1 - fx) * 2, 1 - fy) + fbm(u, v, 24, 2) * 0.08 - 0.04;
    const g = sstep(0.05, 0.16, e), n = fbm(u, v, 6, 5), f = fbm(u, v, 64, 2), t = 0.55 + id * 0.5; set3(o, 0.3 * t, 0.17 * t, 0.12 * t); mix3(o, 0.16, 0.15, 0.13, 1 - g); mix3(o, 0.04, 0.04, 0.035, sstep(0.45, 0.8, n) * 0.8);
    mix3(o, 0.5, 0.48, 0.44, sstep(0.68, 0.78, fbm(u + 0.6, v + 0.2, 7, 4)) * 0.45); o[3] = g * 0.8 + f * 0.35; o[4] = 0.7 + f * 0.25;
  })],
  ['concrete', () => paint('concrete', 512, 5, (u, v, o) => {
    const n = fbm(u, v, 4, 6), f = fbm(u, v, 64, 2), s = Math.min(Math.abs(v - 0.5), v, 1 - v), t = 0.2 + n * 0.17 + f * 0.04; set3(o, t, t * 0.99, t * 0.95);
    mix3(o, 0.07, 0.06, 0.05, 1 - sstep(0.003, 0.009, s)); mix3(o, 0.17, 0.1, 0.05, sstep(0.55, 0.85, fbm(u, v, 20, 3, 2)) * 0.6); const hole = Math.hypot((u * 4) % 1 - 0.5, (v * 2) % 1 - 0.5) < 0.035; if (hole) set3(o, 0.03, 0.03, 0.03);
    const cr = sstep(0.988, 1, ridge(u, v, 4, 5)); mix3(o, 0.04, 0.04, 0.04, cr); o[3] = n * 0.5 + f * 0.2 - cr - (hole ? 0.8 : 0); o[4] = 0.75 + f * 0.2;
  })],
  ['ceil', () => paint('ceil', 256, 4, (u, v, o) => {
    const n = fbm(u, v, 4, 5), st = fbm(u + 0.2, v, 3, 5); set3(o, 0.34 + n * 0.12, 0.32 + n * 0.11, 0.26 + n * 0.09); mix3(o, 0.2, 0.12, 0.05, sstep(0.5, 0.56, st) * 0.55); mix3(o, 0.09, 0.07, 0.05, sstep(0.64, 0.7, st)); o[3] = n + sstep(0.64, 0.66, st) * -0.6; o[4] = 0.95;
  })],
  ['foam', () => paint('foam', 256, 14, (u, v, o) => {                 // acoustic wedges
    const N = 4, a = ((u * N | 0) + (v * N | 0)) & 1, t = a ? (u * N * 4) % 1 : (v * N * 4) % 1, h = 1 - Math.abs(t * 2 - 1), n = fbm(u, v, 32, 3); const k = 0.02 + h * 0.1; set3(o, k * 1.1, k, k * 0.95); o[3] = h + n * 0.1; o[4] = 1;
  })],
  ['rust', () => paint('rust', 512, 4, (u, v, o) => {                  // painted, rusting iron
    const n = fbm(u, v, 6, 5), f = fbm(u, v, 48, 3), r = sstep(0.47, 0.58, n); set3(o, 0.15, 0.19, 0.18); mix3(o, 0.13 + f * 0.09, 0.066 + f * 0.045, 0.036, r); o[3] = (1 - r) * 0.5 + f * 0.4 * r; o[4] = lerp(0.42, 0.95, r); o[5] = lerp(0.6, 0.15, r);
  })],
  ['steel', () => paint('steel', 256, 1.5, (u, v, o) => {
    const n = fbm(u, v, 6, 4), s = fbm(u, v, 4, 3, 64); const t = 0.42 + s * 0.2 - n * 0.12; set3(o, t, t, t * 1.02); mix3(o, 0.2, 0.13, 0.08, sstep(0.6, 0.75, n) * 0.6); o[3] = s; o[4] = 0.26 + n * 0.32; o[5] = 0.95;
  })],
  ['brass', () => paint('brass', 256, 1.5, (u, v, o) => {
    const n = fbm(u, v, 6, 5), f = fbm(u, v, 40, 2); set3(o, 0.62, 0.43, 0.17); mix3(o, 0.16, 0.17, 0.1, sstep(0.42, 0.72, n) * 0.85); o[3] = f * 0.4; o[4] = 0.25 + n * 0.45; o[5] = 0.95;
  })],
  ['wood', () => paint('wood', 512, 3, (u, v, o) => {                  // dark furniture wood
    const w = fbm(u, v, 3, 3), g = fbm(u + w * 0.05, v, 40, 4, 3), n = fbm(u, v, 7, 4), k = 0.5 + g * 0.75; set3(o, 0.25 * k, 0.145 * k, 0.085 * k); mix3(o, 0.15, 0.13, 0.11, sstep(0.55, 0.8, n) * 0.35); o[3] = g * 0.6; o[4] = 0.4 + g * 0.2 + n * 0.25;
  })],
  ['cloth', () => paint('cloth', 256, 5, (u, v, o) => {                // stained linen
    const n = fbm(u, v, 4, 5), w = (Math.sin(u * TAU * 64) + Math.sin(v * TAU * 64)) * 0.1, t = 0.48 + n * 0.14 + w * 0.1; set3(o, t, t * 0.95, t * 0.82); mix3(o, 0.27, 0.17, 0.08, sstep(0.55, 0.72, fbm(u + 0.4, v, 3, 5)) * 0.7); o[3] = fbm(u, v, 6, 3) + w * 0.3; o[4] = 1;
  }, { side: THREE.DoubleSide })],
  ['blood', () => paint('blood', 256, 3, (u, v, o) => {
    const n = fbm(u, v, 5, 5); set3(o, 0.12 + n * 0.1, 0.012, 0.008); o[3] = n; o[4] = 0.2 + n * 0.3;
  })],
  ['skin', () => paint('skin', 512, 6, (u, v, o) => {                  // drowned, veined skin
    const n = fbm(u, v, 5, 5), f = fbm(u, v, 40, 3), ve = sstep(0.93, 1, ridge(u, v, 5, 4)); const t = 0.2 + n * 0.15; set3(o, t, t * 0.9, t * 0.76); mix3(o, 0.09, 0.06, 0.09, ve * 0.8); mix3(o, 0.12, 0.035, 0.028, sstep(0.55, 0.75, fbm(u + 0.5, v, 7, 4)) * 0.75); o[3] = f * 0.5 + ve * 0.5 + n * 0.5; o[4] = 0.3 + f * 0.35;
  }, { envMapIntensity: 0.9 })],
  ['wax', () => paint('wax', 512, 7, (u, v, o) => {                    // candle wax with soot
    const d = fbm(u, v, 16, 4, 2), n = fbm(u, v, 5, 5), t = 0.55 + d * 0.2; set3(o, t, t * 0.86, t * 0.63); mix3(o, 0.05, 0.035, 0.025, sstep(0.45, 0.72, n) * 0.9); o[3] = d * 1.1 + n * 0.3; o[4] = 0.28 + n * 0.35;
  }, { envMapIntensity: 0.8, side: THREE.DoubleSide })],
  ['coat', () => paint('coat', 256, 5, (u, v, o) => {                  // wet black oilskin
    const n = fbm(u, v, 6, 4); set3(o, 0.03 + n * 0.02, 0.032 + n * 0.02, 0.04 + n * 0.02); o[3] = n; o[4] = 0.42 + n * 0.3;
  }, { side: THREE.DoubleSide, envMapIntensity: 0.7 })],
  ['paper', () => paint('paper', 256, 1, (u, v, o) => {
    const n = fbm(u, v, 4, 4), l = (v * 18) % 1 < 0.16 && u > 0.1 && u < 0.88 && fbm(u, v, 40, 1) > 0.32; set3(o, 0.66, 0.6, 0.45); mix3(o, 0.4, 0.3, 0.17, sstep(0.45, 0.8, n) * 0.7); if (l) mix3(o, 0.12, 0.1, 0.1, 0.8); o[3] = n; o[4] = 0.95;
  })],
  ['books', () => paint('books', 512, 6, (u, v, o) => {                // shelf of spines and tape boxes
    const N = 28, x = u * N, i = x | 0, h = 0.62 + _hash(i, 400) * 0.32, fx = x % 1, e = Math.min(fx, 1 - fx), c = _hash(i, 500); if (v > h) { set3(o, 0.01, 0.01, 0.01); o[3] = 0; return; }
    const p = [[0.24, 0.1, 0.07], [0.1, 0.15, 0.13], [0.26, 0.2, 0.12], [0.09, 0.09, 0.13], [0.3, 0.27, 0.2]][c * 5 | 0], n = fbm(u, v, 24, 3); set3(o, p[0], p[1], p[2]); if (Math.abs(v - h * 0.75) < 0.05 && e > 0.18) mix3(o, 0.55, 0.48, 0.32, 0.8); const k = (0.6 + n * 0.6) * sstep(0, 0.16, e); o[0] *= k; o[1] *= k; o[2] *= k; o[3] = sstep(0, 0.2, e); o[4] = 0.8;
  })],
  ['gravel', () => paint('gravel', 512, 9, (u, v, o) => {
    const f = fbm(u, v, 40, 3), n = fbm(u, v, 5, 5), t = 0.09 + f * 0.15; set3(o, t, t, t * 0.95); mix3(o, 0.05, 0.075, 0.035, sstep(0.45, 0.62, n) * 0.85); o[3] = f * 1.2; o[4] = 0.55 + f * 0.4;
  })]
];

function finishMaterials() {
  const M = (n, p) => { Mats[n] = new THREE.MeshStandardMaterial(Object.assign({ vertexColors: true }, p)); Mats[n].name = n; };
  M('leather', { color: 0x1d130c, roughness: 0.5 }); M('shade', { color: 0x15201d, roughness: 0.45, metalness: 0.5, side: THREE.DoubleSide });
  M('black', { color: 0x060606, roughness: 0.6 });
  Mats.void = new THREE.MeshBasicMaterial({ color: 0x000000 }); Mats.void.name = 'void'; Mats.coat.color.setScalar(0.4); Mats.coat.metalness = 0.65;
  M('glass', { color: 0x203028, roughness: 0.08, metalness: 0.2, transparent: true, opacity: 0.42, envMapIntensity: 2 });
  M('window', { color: 0x182430, roughness: 0.15, metalness: 0.1, emissive: 0x1c2c40, emissiveIntensity: 0.5, envMapIntensity: 1.5 });
  M('mirror', { color: 0x3c4648, roughness: 0.04, metalness: 1, envMapIntensity: 1.6 });
  M('wire', { color: 0xb09a78, roughness: 0.2, metalness: 1, envMapIntensity: 2.5, emissive: 0x140c06 });
  M('white', { color: 0xaaa590, roughness: 0.4 });
  M('red', { color: 0x6a1610, roughness: 0.5 });
  M('tape', { color: 0x120a08, roughness: 0.15, metalness: 0.4, side: THREE.DoubleSide, envMapIntensity: 2 });
}

/* Transparent decals: blood, damp, writing. */
const Decals = {};
function decalTex(name, size, draw) {
  const c = document.createElement('canvas'); c.width = c.height = size; const x = c.getContext('2d'); draw(x, size);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  Decals[name] = new THREE.MeshStandardMaterial({ map: t, transparent: true, depthWrite: false, roughness: name === 'blood' ? 0.25 : 0.8, polygonOffset: true, polygonOffsetFactor: -2 });
  return Decals[name];
}
function writingDecal(text, color = 'rgba(70,6,3,.95)') {
  const key = 'w:' + text; if (Decals[key]) return Decals[key];
  return decalTex(key, 512, (x, s) => {
    x.fillStyle = color; x.textAlign = 'center'; const words = text.split('\n'), px = Math.min(110, 760 / Math.max(...words.map(w => w.length)) * 1.05);
    words.forEach((w, i) => {
      const y = s / 2 + (i - (words.length - 1) / 2) * px * 1.15; let tx = s / 2; x.font = `700 ${px}px "Special Elite", "Courier New", monospace`; tx -= x.measureText(w).width / 2; x.textAlign = 'left';
      for (const ch of w) { x.save(); x.translate(tx, y + rnd(-5, 5)); x.rotate(rnd(-0.09, 0.09)); x.fillText(ch, 0, 0); if (Math.random() < 0.4) x.fillRect(px * 0.2, 0, rnd(2, 5), rnd(20, 110)); x.restore(); tx += x.measureText(ch).width; }
    });
  });
}
function makeDecals() {
  decalTex('blood', 256, (x, s) => {
    for (let i = 0; i < 60; i++) { const a = rnd(0, TAU), d = Math.pow(Math.random(), 1.8) * s * 0.45, r = rnd(2, 26) * (1 - d / s * 1.8); x.fillStyle = `rgba(${rnd(40, 75) | 0},4,3,${rnd(0.5, 0.95)})`; x.beginPath(); x.ellipse(s / 2 + Math.cos(a) * d, s / 2 + Math.sin(a) * d, r, r * rnd(0.5, 1), a, 0, TAU); x.fill(); }
  });
  decalTex('damp', 256, (x, s) => {
    for (let i = 0; i < 40; i++) { const px = rnd(0.2, 0.8) * s, py = rnd(0.2, 0.8) * s, r = rnd(20, 60), g = x.createRadialGradient(px, py, 0, px, py, r); g.addColorStop(0, 'rgba(14,11,6,.22)'); g.addColorStop(1, 'rgba(14,11,6,0)'); x.fillStyle = g; x.fillRect(0, 0, s, s); }
  });
  decalTex('hands', 256, (x, s) => {
    for (let i = 0; i < 4; i++) { x.save(); x.translate(rnd(0.25, 0.75) * s, rnd(0.25, 0.7) * s); x.rotate(rnd(-0.6, 0.6)); x.fillStyle = `rgba(48,8,5,${rnd(0.4, 0.85)})`; x.beginPath(); x.ellipse(0, 0, 17, 20, 0, 0, TAU); x.fill(); for (let f = 0; f < 5; f++) { x.save(); x.rotate((f - 2) * 0.32); x.fillRect(-4, -52 + Math.abs(f - 2) * 6, 8, 36); x.restore(); } x.fillRect(-9, 12, 14, rnd(30, 90)); x.restore(); }
  });
  decalTex('tally', 256, (x, s) => {
    x.strokeStyle = 'rgba(190,180,150,.6)'; x.lineWidth = 3; for (let r = 0; r < 6; r++) for (let g = 0; g < 5; g++) { const ox = 14 + g * 47, oy = 16 + r * 40; for (let i = 0; i < 4; i++) { x.beginPath(); x.moveTo(ox + i * 8 + rnd(-1, 1), oy); x.lineTo(ox + i * 8 + rnd(-2, 2), oy + 26); x.stroke(); } x.beginPath(); x.moveTo(ox - 4, oy + 20); x.lineTo(ox + 29, oy + 5); x.stroke(); }
  });
}

function spriteTex(inner, outer, size = 64) {
  const c = document.createElement('canvas'); c.width = c.height = size; const x = c.getContext('2d'), g = x.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, inner); g.addColorStop(1, outer); x.fillStyle = g; x.fillRect(0, 0, size, size); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function labelTex(lines, w = 256, h = 128, bg = '#b7a983', fg = '#1d1712', px = 40) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); x.fillStyle = bg; x.fillRect(0, 0, w, h);
  for (let i = 0; i < 60; i++) { x.fillStyle = `rgba(60,40,15,${rnd(0, 0.09)})`; x.fillRect(rnd(0, w), rnd(0, h), rnd(5, 60), rnd(5, 40)); }
  x.strokeStyle = fg; x.lineWidth = 4; x.strokeRect(7, 7, w - 14, h - 14); x.fillStyle = fg; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = `${px}px "Special Elite", "Courier New", monospace`;
  lines.forEach((l, i) => x.fillText(l, w / 2, h / 2 + (i - (lines.length - 1) / 2) * px * 1.15, w - 24)); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
