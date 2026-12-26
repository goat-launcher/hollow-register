'use strict';
/* A level: grid of rooms, merged geometry, doors, lamps, colliders, navigation. */
const C = 2; // metres per grid cell
const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

class World {
  constructor(def, seed, flags) {
    this.def = def; this.w = def.w; this.h = def.h; this.flags = flags; this.rng = RNG(seed + def.n * 977); this.vr = RNG(def.n * 31 + 5);
    this.scene = new THREE.Scene(); this.grid = new Int16Array(this.w * this.h).fill(-1); this.rooms = []; this.R = {}; this.doors = []; this.items = []; this.lamps = []; this.cols = []; this.hides = []; this.spots = []; this.dyn = []; this.geos = []; this.doorAt = new Int16Array(this.w * this.h).fill(-1);
    this.root = new THREE.Group(); this.scene.add(this.root);
  }
  idx(i, j) { return i < 0 || j < 0 || i >= this.w || j >= this.h ? -1 : j * this.w + i; }
  cell(x, z) { const k = this.idx(Math.floor(x / C), Math.floor(z / C)); return k < 0 ? -1 : this.grid[k]; }
  solid(x, z) { return this.cell(x, z) < 0; }
  roomAt(x, z) { const c = this.cell(x, z); return c < 0 ? null : this.rooms[c]; }

  room(id, x, z, w, h, o = {}) {
    const st = Object.assign({ H: 3.2, floor: 'lino', wall: 'plaster', ceil: 'ceil', step: 'tile', trim: 'wood' }, this.def.style, o); const r = Object.assign(st, { id, i: this.rooms.length, cx: x, cz: z, cw: w, ch: h, x0: x * C, z0: z * C, x1: (x + w) * C, z1: (z + h) * C }); r.mx = (r.x0 + r.x1) / 2; r.mz = (r.z0 + r.z1) / 2;
    this.rooms.push(r); this.R[id] = r; this.geos.push(new Geo()); for (let j = z; j < z + h; j++) for (let i = x; i < x + w; i++) { const k = this.idx(i, j); if (k < 0) throw new Error('Room outside grid: ' + id); this.grid[k] = r.i; } return r;
  }
  door(id, x, z, dir, o = {}) {
    const side = this.roomAt((x + (dir === 'x' ? 1 : 0)) * C + 1, (z + (dir === 'z' ? 1 : 0)) * C + 1) || {}, r = this.room('door:' + id, x, z, 1, 1, { H: 2.4, floor: side.floor, wall: o.wall || side.wall, ceil: 'wood', step: side.step, isDoor: true });
    const d = Object.assign({ id, dir, type: 'wood', t: 0, open: false, x: r.mx, z: r.mz, i: this.doors.length, swing: 1, locked: false }, o); if (this.flags['open:' + id]) d.locked = false; if (d.secret && this.flags['open:' + id]) { d.open = true; d.t = 1; } this.doorAt[this.idx(x, z)] = d.i; this.doors.push(d); return d;
  }
  geoAt(x, z) { const r = this.roomAt(x, z); return this.geos[r ? r.i : 0]; }

  /* ---- shell ---- */
  shell() {
    const near = (x, z) => { let d = 9; const ci = Math.floor(x / C), cj = Math.floor(z / C); for (let j = cj - 1; j <= cj + 1; j++) for (let i = ci - 1; i <= ci + 1; i++) { const k = this.idx(i, j); if (k >= 0 && this.grid[k] >= 0) continue; const dx = Math.max(i * C - x, 0, x - (i + 1) * C), dz = Math.max(j * C - z, 0, z - (j + 1) * C); d = Math.min(d, Math.hypot(dx, dz)); } return d; };
    for (let j = 0; j < this.h; j++) for (let i = 0; i < this.w; i++) {
      const c = this.grid[this.idx(i, j)]; if (c < 0) continue; const r = this.rooms[c], g = this.geos[c], x = i * C, z = j * C, N = 3, s = C / N;
      for (let a = 0; a < N; a++) for (let b = 0; b < N; b++) {
        const xs = [x + a * s, x + (a + 1) * s], zs = [z + b * s, z + (b + 1) * s], sh = (X, Z) => 0.4 + 0.6 * sstep(0, 0.9, near(X, Z)); const q = [[xs[0], zs[1]], [xs[1], zs[1]], [xs[1], zs[0]], [xs[0], zs[0]]];
        if (r.floor) { const k = 1 / (TEXM[r.floor] || 2); g.quad(r.floor, q.map(p => [p[0], 0, p[1]]), q.map(p => [p[0] * k, -p[1] * k]), [0, 1, 0], q.map(p => r.sky ? 1 : sh(p[0], p[1]))); }
        if (r.ceil && !r.sky) { const k = 1 / (TEXM[r.ceil] || 2), t = q.slice().reverse(); g.quad(r.ceil, t.map(p => [p[0], r.H, p[1]]), t.map(p => [p[0] * k, p[1] * k]), [0, -1, 0], t.map(p => sh(p[0], p[1]) * 0.9)); }
      }
      for (const [dx, dz] of DIRS) {
        const k = this.idx(i + dx, j + dz), n = k < 0 ? -1 : this.grid[k], nr = n >= 0 ? this.rooms[n] : null; let y0 = 0; if (nr) { if (nr.sky || nr.H >= r.H || r.sky && nr.sky) continue; y0 = nr.H; } if (r.noWall && !nr) continue; const y1 = r.H; if (y1 <= y0 + 0.01) continue;
        // corners of this wall face as seen from inside
        const p0 = dx ? [x + (dx > 0 ? C : 0), z + (dx > 0 ? 0 : C)] : [x + (dz > 0 ? C : 0), z + (dz > 0 ? C : 0)], p1 = dx ? [p0[0], z + (dx > 0 ? C : 0)] : [x + (dz > 0 ? 0 : C), p0[1]], nn = [-dx, 0, -dz], K = 1 / (TEXM[r.wall] || 2), kv = r.wall === 'plaster' ? 1 / Math.max(3.2, r.H) : K, al = p => (dx ? p[1] * -dx : p[0] * dz) * -K;
        const ys = [y0, ...[0.5, 1.4, r.H - 0.5].filter(y => y > y0 + 0.05 && y < y1 - 0.05), y1], sh = y => (0.42 + 0.58 * sstep(0, 0.6, y)) * (0.55 + 0.45 * sstep(0, 0.7, r.H - y) + (r.sky ? 0.45 : 0));
        for (let v = 0; v < ys.length - 1; v++) { const a = ys[v], b = ys[v + 1]; g.quad(r.wall, [[p0[0], a, p0[1]], [p1[0], a, p1[1]], [p1[0], b, p1[1]], [p0[0], b, p0[1]]], [[al(p0), a * kv], [al(p1), a * kv], [al(p1), b * kv], [al(p0), b * kv]], nn, [sh(a), sh(a), sh(b), sh(b)]); }
        if (!nr && r.trim && !r.isDoor) { g.at(x + C / 2 + dx * (C / 2 - 0.02), 0, z + C / 2 + dz * (C / 2 - 0.02), dx ? HALF : 0); g.box(r.trim, C, 0.16, 0.05, 0, 0.08, 0, 0, 0, 0, 0.55); if (r.wall === 'plaster') g.box(r.trim, C, 0.05, 0.05, 0, 0.42 * Math.max(3.2, r.H), 0, 0, 0, 0, 0.6); if (r.H < 6) g.box(r.trim, C, 0.1, 0.1, 0, r.H - 0.05, 0, 0, 0, 0, 0.4); }
      }
      // ceiling beams break up long spans
      if (r.beam && !r.sky && (r.cw >= r.ch ? i : j) % 3 === 1) { g.at(x + 1, r.H - 0.12, z + 1, r.cw >= r.ch ? HALF : 0); g.box(r.beam, C, 0.24, 0.26, 0, 0, 0, 0, 0, 0, 0.6); }
    }
    for (const d of this.doors) this.makeDoor(d);
  }
  makeDoor(d) {
    const g = this.geoAt(d.x, d.z), ry = d.dir === 'z' ? 0 : HALF, iron = d.type === 'iron' || d.type === 'gate', fm = iron ? 'rust' : 'wood', W = d.type === 'double' ? 1.8 : 1.3, H = 2.15; d.W = W;
    const wmat = this.rooms[this.cell(d.x, d.z)].wall;
    if (d.type !== 'secret') { g.at(d.x, 0, d.z, ry); const jw = (C - W) / 2; for (const s of [-1, 1]) { g.box(wmat, jw, 2.4, 0.5, s * (W / 2 + jw / 2), 1.2, 0, 0, 0, 0, 0.7); g.box(fm, 0.1, H + 0.08, 0.56, s * (W / 2 + 0.04), H / 2, 0, 0, 0, 0, 0.6); const cx = s * (W / 2 + jw / 2); this.addCol(d.x + (ry ? 0 : cx), d.z + (ry ? cx : 0), ry ? 0.5 : jw, ry ? jw : 0.5, 3, true, true); } g.box(wmat, C, 0.25, 0.5, 0, 2.28, 0, 0, 0, 0, 0.6); g.box(fm, W + 0.2, 0.09, 0.57, 0, H + 0.03, 0, 0, 0, 0, 0.6); }
    const G = new THREE.Group(); G.position.set(d.x, 0, d.z); G.rotation.y = ry; this.root.add(G); d.G = G; d.leaves = [];
    const leaf = (w, s) => { const p = new THREE.Group(); p.position.set(-s * W / 2, 0, 0); const m = build(b => { b.at(s * w / 2, 0, 0); const M = iron ? 'rust' : 'wood', t = d.tint || 1; if (d.type === 'gate') { for (let i = 0; i < 9; i++) b.cyl('rust', 0.018, 0.018, 2.05, -w / 2 + 0.08 + i * (w - 0.16) / 8, 1.05, 0, 0, 0, 6); for (const y of [0.1, 1.1, 2]) b.box('rust', w, 0.06, 0.04, 0, y, 0); } else { b.box(M, w - 0.02, H - 0.02, 0.055, 0, H / 2, 0, 0, 0, 0, 0.85 * t); if (iron) { for (const y of [0.3, 1.1, 1.85]) b.box('rust', w - 0.1, 0.09, 0.09, 0, y, 0); for (let i = 0; i < 16; i++) b.sph('rust', 0.018, 0.018, 0.018, -w / 2 + 0.1 + (i % 4) * (w - 0.2) / 3, 0.5 + (i / 4 | 0) * 0.4, 0.035, 6); } else { for (const [y, h] of [[0.5, 0.7], [1.5, 0.9]]) { if (d.type === 'ward' && y > 1) { b.box('black', w * 0.42, 0.42, 0.06, 0, 1.55, 0); b.box('glass', w * 0.38, 0.38, 0.07, 0, 1.55, 0); } else for (const z of [-1, 1]) { b.box(M, w * 0.68, h, 0.012, 0, y, z * 0.03, 0, 0, 0, 0.6 * t); b.box(M, w * 0.54, h - 0.16, 0.014, 0, y, z * 0.037, 0, 0, 0, 1 * t); } } } } for (const z of [-1, 1]) { b.cyl('brass', 0.013, 0.013, 0.07, s * (w / 2 - 0.1), 1.02, z * 0.05, HALF, 0, 8); b.sph('brass', 0.032, 0.032, 0.026, s * (w / 2 - 0.1), 1.02, z * 0.085, 10); b.box('brass', 0.05, 0.17, 0.008, s * (w / 2 - 0.1), 0.98, z * 0.032); } }); p.add(m); G.add(p); d.leaves.push([p, s]); };
    if (d.type === 'secret') { const p = new THREE.Group(); p.add(build(b => { if (d.look === 'books') { b.at(-0.5, 0, 0.16); P.bookshelf.draw(b); b.at(0.6, 0, 0.16); P.bookshelf.draw(b); b.at(0, 0, 0); b.box('wood', 2, 2.4, 0.3, 0, 1.2, -0.2, 0, 0, 0, 0.4); } else { b.box(wmat, 2, 2.42, 1.96, 0, 1.2, 0, 0, 0, 0, 0.88); } })); if (d.look === 'books') p.children[0].rotation.y = d.flip ? Math.PI : 0, p.position.z = d.flip ? -0.7 : 0.7; G.add(p); d.slab = p; }
    else if (d.type === 'double') { leaf(W / 2, 1); leaf(W / 2, -1); } else leaf(W, 1);
    d.box = d.type === 'secret' ? [d.x, d.z, 2, 2] : ry ? [d.x, d.z, 0.14, W] : [d.x, d.z, W, 0.14]; this.poseDoor(d);
    if (!d.secret) this.items.push({ id: 'door:' + d.id, door: d, x: d.x, y: 1.1, z: d.z, r: 2, label: () => d.busy ? null : d.locked ? (d.hint || 'Try the door') : d.open ? 'Close door' : 'Open door', use: () => this.game.useDoor(d) });
  }
  poseDoor(d) { const t = d.t * d.t * (3 - 2 * d.t); if (d.slab) { d.slab.position.y = -t * 2.38; d.slab.visible = t < 0.995; } else for (const [p, s] of d.leaves) p.rotation.y = s * -d.swing * t * 1.72; }
  setDoor(d, open, from) { if (d.open === open) return; if (open && from) { const lz = d.dir === 'z' ? from.z - d.z : from.x - d.x; d.swing = lz > 0 ? -1 : 1; } d.open = open; this.lampsDirty = 6; }

  /* ---- props, colliders ---- */
  addCol(x, z, w, d, h, tall, frame) { this.cols.push({ x0: x - w / 2, x1: x + w / 2, z0: z - d / 2, z1: z + d / 2, h, tall: !!tall, frame }); return this.cols[this.cols.length - 1]; }
  prop(name, x, z, q = 0, o = {}) {
    const p = P[name]; if (!p) throw new Error('No prop ' + name); const g = this.geoAt(x, z), ry = q * HALF + (o.a || 0); g.at(x, o.y || 0, z, ry); p.draw(g, this.vr);
    if (p.w && !o.ghost) { const odd = q & 1; const c = this.addCol(x, z, odd ? p.d : p.w, odd ? p.w : p.d, p.h, p.tall); c.soft = p.soft; }
    const w = (lx, lz) => ({ x: x + lx * Math.cos(ry) + lz * Math.sin(ry), z: z - lx * Math.sin(ry) + lz * Math.cos(ry) });
    for (const t of p.top || []) { const s = w(t[0], t[2]); if (!o.bare) this.spots.push({ x: s.x, y: t[1] + (o.y || 0), z: s.z, room: this.roomAt(x, z)?.id }); }
    if (p.hide) { const bed = p.hide === 'bed', inn = w(0, bed ? 0.1 : 0.05), out = bed ? null : w(0, 0.85), hd = { type: p.hide, x: inn.x, z: inn.z, yaw: ry + Math.PI, y: bed ? 0.22 : 1.5, out, q }; if (bed) { for (const s of [[0.95, 0.2], [-0.95, 0.2], [0, 1.45]]) { const e = w(s[0], s[1]); if (!this.solid(e.x, e.z)) { hd.out = hd.out || e; } } hd.out = hd.out || w(0, 1.4); hd.yaw = Math.atan2(-(hd.out.x - hd.x), -(hd.out.z - hd.z)); } this.hides.push(hd); this.items.push({ id: 'hide' + this.hides.length, x: bed ? hd.out.x * 0.45 + inn.x * 0.55 : w(0, 0.3).x, y: bed ? 0.5 : 1.2, z: bed ? hd.out.z * 0.45 + inn.z * 0.55 : w(0, 0.3).z, r: 1.7, low: true, label: () => bed ? 'Hide under the bed' : 'Hide inside', use: () => this.game.hideIn(hd) }); }
    return w;
  }
  /* against a wall: side n/s/w/e, t = metres along it */
  wall(name, R, side, t, o = {}) { const p = P[name], d = (o.d ?? p.d) / 2 + 0.05, q = { n: 0, w: 1, s: 2, e: 3 }[side]; const x = side === 'w' ? R.x0 + d : side === 'e' ? R.x1 - d : R.x0 + t, z = side === 'n' ? R.z0 + d : side === 's' ? R.z1 - d : R.z0 + t; this.prop(name, x, z, q, o); return { x, z, q }; }
  add(obj, x, y, z, ry = 0) { obj.position.set(x, y, z); obj.rotation.y = ry; this.root.add(obj); return obj; }
  sign(lines, x, y, z, ry, w = 0.7, h = 0.35, o = {}) { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: labelTex(lines, o.tw || 512, (o.tw || 512) * h / w | 0, o.bg, o.fg, o.px || 60), roughness: 0.7 })); return this.add(m, x, y, z, ry); }
  decal(name, x, y, z, ry, s, floor) { const m = new THREE.Mesh(new THREE.PlaneGeometry(s, s), typeof name === 'string' ? Decals[name] : name); m.receiveShadow = true; m.position.set(x, y, z); if (floor) m.rotation.set(-HALF, 0, ry); else m.rotation.y = ry; this.root.add(m); return m; }

  /* ---- lamps ---- */
  lamp(x, y, z, o = {}) {
    const L = Object.assign({ x, y, z, color: 0xffc98a, int: 9, dist: 13, on: true, flick: 0, kind: 'bulb', k: 1 }, o); L.col = new THREE.Color(L.color);
    const H = this.roomAt(x, z)?.H || 3.2, em = L.mat = new THREE.MeshBasicMaterial({ color: L.col }); em.color.multiplyScalar(2.2);
    if (L.kind === 'bulb') { const g = this.geoAt(x, z).at(x, 0, z); g.cyl('black', 0.008, 0.008, H - y - 0.1, 0, (H + y + 0.1) / 2, 0, 0, 0, 5); g.cyl('shade', 0.04, 0.2, 0.13, 0, y + 0.1, 0, 0, 0, 16, 1, true); const m = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8), em); this.add(m, x, y, z); }
    else if (L.kind === 'tube') { const g = this.geoAt(x, z).at(x, 0, z, L.ry || 0); g.box('steel', 1.3, 0.07, 0.2, 0, H - 0.05, 0); const m = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.15, 8), em); m.rotation.z = HALF; const G = new THREE.Group(); G.add(m); this.add(G, x, H - 0.12, z, L.ry || 0); }
    else if (L.kind === 'candles') { const g = this.geoAt(x, z).at(x, 0, z); L.fl = []; for (let i = 0; i < 5; i++) { const a = i * 1.7, d = i ? 0.07 + i * 0.022 : 0, h = 0.08 + ((i * 7) % 5) * 0.035, px = Math.cos(a) * d, pz = Math.sin(a) * d; g.cyl('wax', 0.022, 0.028, h, px, y - 0.15 + h / 2, pz, 0, 0, 9); const f = flameSprite(0.13); this.add(f, x + px, y - 0.15 + h + 0.045, z + pz); L.fl.push(f); } }
    else if (L.kind === 'post') { const m = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), em); this.add(m, x, y, z); }
    this.lamps.push(L); return L;
  }
  item(o) { const i = Object.assign({ r: 1.9, on: true }, o); if (i.all) { i.run = o.use; i.use = () => this.game.act('item', i.id); } this.items.push(i); return i; } // all: what it does happens for everyone

  finish() {
    this.chunks = []; for (let i = 0; i < this.rooms.length; i++) { const g = this.geos[i]; if (!g.b.size) continue; const m = g.meshes(), r = this.rooms[i]; m.traverse(o => { o.matrixAutoUpdate = false; }); this.root.add(m); this.chunks.push({ m, r }); } this.geos = [];
    this.buildNav();
  }
  buildNav() {
    const W = this.nw = this.w * 2, H = this.nh = this.h * 2; this.nav = new Uint8Array(W * H).fill(1); this.colGrid = new Map(); this._q = new Int32Array(W * H); this._from = new Int32Array(W * H);
    for (const c of this.cols) for (let j = Math.floor((c.z0 - 0.5) / C); j <= Math.floor((c.z1 + 0.5) / C); j++) for (let i = Math.floor((c.x0 - 0.5) / C); i <= Math.floor((c.x1 + 0.5) / C); i++) { const k = j * this.w + i; if (!this.colGrid.has(k)) this.colGrid.set(k, []); this.colGrid.get(k).push(c); }
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const x = i + 0.5, z = j + 0.5; if (this.solid(x, z)) continue; let b = 0; for (const c of this.colGrid.get(Math.floor(z / C) * this.w + Math.floor(x / C)) || []) if (!c.soft && !c.frame && Math.abs(x - (c.x0 + c.x1) / 2) < Math.max(0.505, (c.x1 - c.x0) / 2 + 0.27) && Math.abs(z - (c.z0 + c.z1) / 2) < Math.max(0.505, (c.z1 - c.z0) / 2 + 0.27)) { b = 1; break; } this.nav[j * W + i] = b; }
  }
  doorOf(x, z) { const k = this.idx(Math.floor(x / C), Math.floor(z / C)); return k < 0 || this.doorAt[k] < 0 ? null : this.doors[this.doorAt[k]]; }
  walkable(x, z) { const i = Math.floor(x), j = Math.floor(z); if (i < 0 || j < 0 || i >= this.nw || j >= this.nh || this.nav[j * this.nw + i]) return false; const d = this.doorOf(x, z); return !d || d.open || !(d.locked || d.secret); }
  free(x, z) { if (this.walkable(x, z)) return [Math.floor(x), Math.floor(z)]; let best = null, bd = 1e9; const ci = Math.floor(x), cj = Math.floor(z); for (let r = 1; r < 7 && !best; r++) for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) { if (Math.max(Math.abs(i), Math.abs(j)) !== r || !this.walkable(ci + i + 0.5, cj + j + 0.5)) continue; const d = dist2(ci + i + 0.5, cj + j + 0.5, x, z); if (d < bd) { bd = d; best = [ci + i, cj + j]; } } return best; }
  /* breadth-first over 1 m nodes, then string-pulled. avoid = {x,z,r} lets hunters flank. */
  path(ax, az, bx, bz, avoid) {
    const s = this.free(ax, az), g = this.free(bx, bz); if (!s || !g) return null; const W = this.nw, q = this._q, fr = this._from.fill(-1), S = s[1] * W + s[0], T = g[1] * W + g[0]; let h = 0, t = 0; q[t++] = S; fr[S] = S;
    const ok = (i, j) => this.walkable(i + 0.5, j + 0.5) && !(avoid && dist2(i + 0.5, j + 0.5, avoid.x, avoid.z) < avoid.r);
    while (h < t && fr[T] < 0) { const n = q[h++], i = n % W, j = (n / W) | 0; for (const [dx, dz] of DIRS) { const m = n + dz * W + dx; if (fr[m] < 0 && ok(i + dx, j + dz)) { fr[m] = n; q[t++] = m; } } for (const [dx, dz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) { const m = n + dz * W + dx; if (fr[m] < 0 && ok(i + dx, j + dz) && ok(i + dx, j) && ok(i, j + dz)) { fr[m] = n; q[t++] = m; } } }
    if (fr[T] < 0) return avoid ? this.path(ax, az, bx, bz) : null; const raw = []; for (let n = T; n !== S; n = fr[n]) raw.push({ x: n % W + 0.5, z: ((n / W) | 0) + 0.5 }); raw.reverse();
    for (const p of raw) { const d = this.doorOf(p.x, p.z); if (d && d.type !== 'secret') { p.door = d; if (d.dir === 'z') p.x = d.x; else p.z = d.z; } }
    const out = []; let cur = { x: ax, z: az }, i = 0; while (i < raw.length) { let j = Math.min(raw.length - 1, i + 14); while (j > i && (raw.slice(i, j).some(p => p.door) || !this.clear(cur.x, cur.z, raw[j].x, raw[j].z))) j--; out.push(raw[j]); cur = raw[j]; i = j + 1; } return out;
  }
  clear(ax, az, bx, bz) { const d = dist2(ax, az, bx, bz), n = Math.ceil(d / 0.3), ux = (bz - az) / d * 0.32, uz = -(bx - ax) / d * 0.32; for (let i = 1; i <= n; i++) { const t = i / n, x = lerp(ax, bx, t), z = lerp(az, bz, t); if (!this.walkable(x + ux, z + uz) || !this.walkable(x - ux, z - uz)) return false; } return true; }
  los(ax, az, bx, bz, low) {
    const d = dist2(ax, az, bx, bz), n = Math.ceil(d / 0.22); for (let i = 1; i < n; i++) { const t = i / n, x = lerp(ax, bx, t), z = lerp(az, bz, t); if (this.solid(x, z)) return false; const dr = this.doorOf(x, z); if (dr && dr.type !== 'gate') { const b = dr.box; if (dr.t < 0.5 && Math.abs(x - b[0]) < b[2] / 2 + 0.05 && Math.abs(z - b[1]) < b[3] / 2 + 0.05) return false; } const cs = this.colGrid.get(Math.floor(z / C) * this.w + Math.floor(x / C)); if (cs) for (const c of cs) if ((c.tall || (low && c.h > 0.7 && !c.soft)) && x > c.x0 && x < c.x1 && z > c.z0 && z < c.z1) return false; } return true;
  }
  collide(p, r) {
    for (let it = 0; it < 3; it++) {
      const ci = Math.floor(p.x / C), cj = Math.floor(p.z / C); const push = (x0, z0, x1, z1) => { const nx = clamp(p.x, x0, x1), nz = clamp(p.z, z0, z1), dx = p.x - nx, dz = p.z - nz, d = Math.hypot(dx, dz); if (d >= r) return; if (d > 1e-5) { p.x = nx + dx / d * r; p.z = nz + dz / d * r; } else { const e = [p.x - x0, x1 - p.x, p.z - z0, z1 - p.z], m = Math.min(...e); if (m === e[0]) p.x = x0 - r; else if (m === e[1]) p.x = x1 + r; else if (m === e[2]) p.z = z0 - r; else p.z = z1 + r; } };
      for (let j = cj - 1; j <= cj + 1; j++) for (let i = ci - 1; i <= ci + 1; i++) { const k = this.idx(i, j); if (k < 0 || this.grid[k] < 0) push(i * C, j * C, (i + 1) * C, (j + 1) * C); else if (this.doorAt[k] >= 0) { const d = this.doors[this.doorAt[k]], b = d.box; if (d.t < 0.55 && !d.ghost) push(b[0] - b[2] / 2, b[1] - b[3] / 2, b[0] + b[2] / 2, b[1] + b[3] / 2); } }
      for (const c of this.colGrid.get(cj * this.w + ci) || []) if (!c.off) push(c.x0, c.z0, c.x1, c.z1);
    }
  }
  randomCell(rng = Math.random) { for (let n = 0; n < 200; n++) { const r = this.rooms[Math.floor(rng() * this.rooms.length)]; if (r.isDoor || r.noRoam) continue; const x = r.x0 + rng() * (r.x1 - r.x0), z = r.z0 + rng() * (r.z1 - r.z0); if (this.walkable(x, z)) return { x, z, room: r }; } return null; }
  update(dt, cam, view) {
    for (const d of this.doors) { const t = d.open ? 1 : 0; if (d.t !== t) { const sp = (d.type === 'secret' || d.slow) ? 0.4 : d.fast ? 6 : 2.1; d.t = clamp(d.t + Math.sign(t - d.t) * dt * sp); this.poseDoor(d); this.lampsDirty = 3; if (d.t === t) d.fast = false; } }
    for (const c of this.chunks) { const r = c.r, dx = Math.max(r.x0 - cam.x, 0, cam.x - r.x1), dz = Math.max(r.z0 - cam.z, 0, cam.z - r.z1); c.m.visible = Math.hypot(dx, dz) < view; }
  }
  dispose() { this.scene.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.isLight && o.shadow?.map) o.shadow.map.dispose(); }); }
}

let _flameT = null;
function flameSprite(s) { if (!_flameT) { const c = document.createElement('canvas'); c.width = 32; c.height = 64; const x = c.getContext('2d'), g = x.createRadialGradient(16, 44, 0, 16, 40, 24); g.addColorStop(0, 'rgba(255,246,205,1)'); g.addColorStop(0.35, 'rgba(255,180,80,.9)'); g.addColorStop(1, 'rgba(255,70,10,0)'); x.fillStyle = g; x.beginPath(); x.moveTo(16, 0); x.bezierCurveTo(34, 34, 30, 62, 16, 62); x.bezierCurveTo(2, 62, -2, 34, 16, 0); x.fill(); _flameT = new THREE.CanvasTexture(c); _flameT.colorSpace = THREE.SRGBColorSpace; } const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: _flameT, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, color: new THREE.Color(2.6, 2.2, 1.8) })); m.scale.set(s * 0.5, s, 1); m.userData.s = s; return m; }

/* A few real shadow-casting lights are shared among all lamps, always lighting the nearest. */
const Lights = {
  init(q) { this.q = q; this.pool = []; this.world = null; },
  attach(world, q) {
    this.q = q; this.world = world; this.pool = []; const s = world.scene, d = world.def;
    s.background = new THREE.Color(d.fog || 0x050607); s.fog = new THREE.FogExp2(d.fog || 0x050607, d.fogD || 0.045); s.environment = this.env; this.hemi = new THREE.HemisphereLight(d.hemi || 0x4a5866, 0x1a1510, d.hemiI ?? 0.22); s.add(this.hemi);
    for (let i = 0; i < q.lamps; i++) { const L = new THREE.PointLight(0xffffff, 0, 13, 2); L.castShadow = q.lampShadow; if (q.lampShadow) { L.shadow.mapSize.set(q.lampMap, q.lampMap); L.shadow.camera.near = 0.12; L.shadow.camera.far = 14; L.shadow.bias = -0.004; L.shadow.normalBias = 0.03; L.shadow.radius = 3; L.shadow.autoUpdate = false; } s.add(L); this.pool.push({ L, lamp: null, f: 0 }); }
    this.spot = new THREE.SpotLight(0xffecc8, 0, 34, 0.5, 0.75, 1.05); this.spot.castShadow = q.spot > 0; this.spot.shadow.mapSize.set(q.spot || 512, q.spot || 512); this.spot.shadow.camera.near = 0.2; this.spot.shadow.camera.far = 30; this.spot.shadow.bias = -0.0006; this.spot.shadow.normalBias = 0.025; this.spot.shadow.radius = 2.5; s.add(this.spot, this.spot.target); this.glow = new THREE.PointLight(0xff8a3a, 0, 9, 2); s.add(this.glow); this.fill = new THREE.PointLight(0x9fb4c8, 0.12, 4.5, 1.6); s.add(this.fill);
    if (d.moon) { this.moon = new THREE.DirectionalLight(0x8fa8c8, d.moon); this.moon.position.set(-14, 30, 18); s.add(this.moon); } else this.moon = null;
  },
  update(dt, t, cam) {
    const w = this.world, n = w.lamps; let dirty = false; if (w.lampsDirty > 0) { w.lampsDirty--; dirty = true; }
    for (const l of n) { let f = l.on ? 1 : 0; if (l.on && l.flick) { const a = Math.sin(t * 13 + l.x) * Math.sin(t * 7.3 + l.z) + Math.sin(t * 31 + l.x * 3) * 0.4; f *= l.kind === 'candles' ? 0.82 + a * 0.14 : a > 1.05 - l.flick ? 0.12 : 1; } if (l.dim !== undefined) f *= l.dim; l.f = f; l.k = damp(l.k, f, 24, dt); l.mat.color.copy(l.col).multiplyScalar(0.03 + l.k * 2.4); if (l.fl) for (const s of l.fl) { s.visible = l.on && l.k > 0.05; s.scale.set(s.userData.s * 0.5 * (0.9 + 0.2 * Math.sin(t * 17 + s.position.x * 40)), s.userData.s * l.k * (0.85 + 0.3 * Math.sin(t * 11 + s.position.z * 30)), 1); } }
    const cand = n.filter(l => l.on && l.dim !== 0).map(l => { const d = dist2(l.x, l.z, cam.x, cam.z); return { l, s: d - (w.roomAt(l.x, l.z) === w.roomAt(cam.x, cam.z) ? 6 : 0) - (this.pool.some(p => p.lamp === l) ? 1.5 : 0) }; }).filter(c => c.s < 26).sort((a, b) => a.s - b.s).slice(0, this.pool.length).map(c => c.l);
    let moved = 0; for (const p of this.pool) { const keep = p.lamp && cand.includes(p.lamp); p.f = damp(p.f, keep ? 1 : 0, 7, dt); if (!keep && p.f < 0.03 && !moved) { const nx = cand.find(l => !this.pool.some(q => q.lamp === l)); p.lamp = nx || null; if (nx) { p.L.position.set(nx.x, nx.y - (nx.kind === 'tube' ? 0.15 : 0.02), nx.z); p.L.color.copy(nx.col); p.L.distance = nx.dist; if (p.L.castShadow) p.L.shadow.needsUpdate = true; moved++; } } p.L.intensity = p.lamp ? p.lamp.int * p.lamp.k * p.f * 1.5 : 0; if (dirty && p.L.castShadow && p.lamp) p.L.shadow.needsUpdate = true; }
    const u = Post.fx.uniforms; for (let i = 0; i < 4; i++) { const p = this.pool[i]; if (p && p.lamp) { p.see = damp(p.see || 0, w.los(cam.x, cam.z, p.lamp.x, p.lamp.z) ? 1 : 0, 4, dt); u.gp.value[i].copy(p.L.position); u.gc.value[i].set(p.L.color.r, p.L.color.g, p.L.color.b).multiplyScalar(p.L.intensity * p.see); } else u.gc.value[i].set(0, 0, 0); }
    if (this.pool.length < 4 && this.glow.intensity > 0.05) { u.gp.value[3].copy(this.glow.position); u.gc.value[3].set(1, 0.45, 0.14).multiplyScalar(this.glow.intensity * 0.7); }
  },
  /* light level on a point, used by the Wick */
  exposure(x, z) { let e = 0; for (const l of this.world.lamps) { if (!l.on || l.k < 0.2) continue; const d = dist2(l.x, l.z, x, z); if (d < 8 && this.world.los(l.x, l.z, x, z)) e += (1 - d / 8) * l.k; } return clamp(e); }
};
