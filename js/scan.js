'use strict';
/* Lays photo-scanned surfaces over the painted ones. The painting decides colour, brightness and pattern; the scan brings the real detail. */
const Scan = {
  // material: [scan, 'full' replaces the picture | 'grain' keeps the painted pattern, use the scan's relief, grey]
  map: { planks: ['old_wood_floor', 'full', 1], tile: ['long_white_tiles', 'full', 1], stone: ['castle_brick_01', 'full', 1], brick: ['factory_brick', 'full', 1], concrete: ['concrete_wall_008', 'full', 1], ceil: ['ceiling_interior', 'full', 1], rust: ['rusty_painted_metal', 'full', 1], wood: ['dark_wood', 'full', 1], gravel: ['gravel_floor_02', 'full', 1], flag: ['cobblestone_large_01', 'full', 1], cloth: ['rough_linen', 'full', 1], plush: ['curly_teddy_natural', 'full', 1, 1], leather: ['brown_leather', 'full', 1], plaster: ['worn_plaster_wall', 'grain', 1], stripes: ['worn_plaster_wall', 'grain', 1], checker: ['concrete_floor_worn_001', 'grain', 0], lino: ['concrete_floor_worn_001', 'grain', 0] },
  img: {},
  async load(progress) {
    if (typeof SCAN_PACK === 'undefined') return; const need = new Set(); for (const k in this.map) for (const s of 'dnr') need.add(this.map[k][0] + '_' + s); let n = 0;
    await Promise.all([...need].map(async k => { try { if (!SCAN_PACK[k]) return; const i = new Image(); i.src = SCAN_PACK[k]; await i.decode(); this.img[k] = i; } catch (e) { /* the painted surface stays */ } progress(++n / need.size); })); for (const k in SCAN_PACK) delete SCAN_PACK[k];
  },
  size() { return { low: 256, medium: 512, high: 1024, ultra: 1024, max: 1024 }[Gfx.texNow]; },
  mean(src) { const c = document.createElement('canvas'); c.width = c.height = 16; const x = c.getContext('2d', { willReadFrequently: true }); x.imageSmoothingQuality = 'high'; x.drawImage(src, 0, 0, 16, 16); const d = x.getImageData(0, 0, 16, 16).data; let r = 0, g = 0, b = 0; for (let i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; b += d[i + 2]; } return [r / 256, g / 256, b / 256]; },
  apply(name) {
    const q = this.map[name], M = Mats[name]; if (!q || !M?.map) return; const D = this.img[q[0] + '_d'], N = this.img[q[0] + '_n'], R = this.img[q[0] + '_r']; if (!D) return; const S = this.size(), full = q[1] === 'full';
    const mk = f => { const c = document.createElement('canvas'); c.width = c.height = S; const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; f(x); return c; }, lum = m => m[0] * 0.3 + m[1] * 0.59 + m[2] * 0.11, old = M.map.image, a = this.mean(old), b = this.mean(D);
    const col = mk(x => {
      if (full) { x.drawImage(D, 0, 0, S, S); if (q[3]) { x.globalCompositeOperation = 'saturation'; x.fillStyle = '#808080'; x.fillRect(0, 0, S, S); } const k = clamp(lum(a) / Math.max(1, lum(b)), 0.3, 1.9); if (k < 1) { const v = Math.round(k * 255); x.globalCompositeOperation = 'multiply'; x.fillStyle = `rgb(${v},${v},${v})`; x.fillRect(0, 0, S, S); } else { const c = mk(y => y.drawImage(x.canvas, 0, 0)); x.globalCompositeOperation = 'lighter'; x.globalAlpha = Math.min(1, k - 1); x.drawImage(c, 0, 0); } }
      else { x.drawImage(old, 0, 0, S, S); const l = lum(b), g = mk(y => { y.drawImage(D, 0, 0, S, S); y.globalCompositeOperation = 'saturation'; y.fillStyle = '#808080'; y.fillRect(0, 0, S, S); const k = 128 / l; if (k < 1) { const v = Math.round(k * 255); y.globalCompositeOperation = 'multiply'; y.fillStyle = `rgb(${v},${v},${v})`; y.fillRect(0, 0, S, S); } else { const c = mk(z => z.drawImage(y.canvas, 0, 0)); y.globalCompositeOperation = 'lighter'; y.globalAlpha = Math.min(1, k - 1); y.drawImage(c, 0, 0); } }); x.globalCompositeOperation = 'overlay'; x.globalAlpha = 0.85; x.drawImage(g, 0, 0); }
    });
    // green is roughness, blue is metalness: the scan gives the first, the painting keeps the second
    const pr = M.roughnessMap.image, rough = R && full ? mk(x => { x.drawImage(R, 0, 0, S, S); x.globalCompositeOperation = 'multiply'; x.fillStyle = '#0f0'; x.fillRect(0, 0, S, S); const m = mk(y => { y.drawImage(pr, 0, 0, S, S); y.globalCompositeOperation = 'multiply'; y.fillStyle = '#00f'; y.fillRect(0, 0, S, S); }); x.globalCompositeOperation = 'lighter'; x.drawImage(m, 0, 0); }) : null;
    const put = (k, c) => { const o = M[k], t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = Gfx.aniso(); t.colorSpace = o.colorSpace; t.repeat.copy(o.repeat); M[k] = t; o.dispose(); }; put('map', col); if (N && q[2]) put('normalMap', mk(x => x.drawImage(N, 0, 0, S, S))); if (rough) { put('roughnessMap', rough); M.metalnessMap = M.roughnessMap; }
  },
  all() { for (const k in this.map) this.apply(k); }
};
