'use strict';
/* ---------- Bodies ---------- */
function organic(m, pts, radii, seg = 18, rs = 10, rough = 0.12, seed = 1) {
  const c = new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p))), g = new THREE.TubeGeometry(c, seg, 1, rs), p = g.attributes.position, ctr = new THREE.Vector3();
  for (let i = 0; i <= seg; i++) { const t = i / seg; c.getPointAt(t, ctr); const x = t * (radii.length - 1), k = Math.min(radii.length - 2, x | 0), r = lerp(radii[k], radii[k + 1], sstep(0, 1, x - k)); for (let j = 0; j <= rs; j++) { const n = i * (rs + 1) + j, a = j / rs * TAU, b = r * (1 + rough * (Math.sin(a * 3 + t * 9 + seed) * 0.5 + Math.sin(a * 2 - t * 23 + seed * 3) * 0.5)); p.setXYZ(n, ctr.x + (p.getX(n) - ctr.x) * b, ctr.y + (p.getY(n) - ctr.y) * b, ctr.z + (p.getZ(n) - ctr.z) * b); } }
  g.computeVertexNormals(); const u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) * 2.5, u.getY(i)); const n = p.count; g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(n * 3).fill(1), 3)); const M = new THREE.Mesh(g, Mats[m]); M.castShadow = M.receiveShadow = true; return M;
}
function blob(m, rx, ry, rz, f, seg = 24) { const g = new THREE.SphereGeometry(1, seg, seg * 0.75 | 0), p = g.attributes.position; for (let i = 0; i < p.count; i++) { let x = p.getX(i), y = p.getY(i), z = p.getZ(i); const k = f ? f(x, y, z) : 1; p.setXYZ(i, x * rx * k, y * ry * k, z * rz * k); } g.computeVertexNormals(); g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(p.count * 3).fill(1), 3)); const M = new THREE.Mesh(g, Mats[m]); M.castShadow = M.receiveShadow = true; return M; }
const node = (par, x = 0, y = 0, z = 0) => { const o = new THREE.Group(); o.position.set(x, y, z); par.add(o); return o; };
function limb(par, m, x, y, z, len, r, seed) { const j = node(par, x, y, z); j.add(organic(m, [[0, 0.02, 0], [0, -len * 0.35, 0.02], [0, -len * 0.7, -0.01], [0, -len, 0]], r, 14, 9, 0.16, seed)); const e = node(j, 0, -len, 0); const k = blob(m, r[r.length - 1] * 1.35, r[r.length - 1] * 1.35, r[r.length - 1] * 1.3, null, 10); e.add(k); return [j, e]; }
function hand(par, m, len, side, seed) { const h = node(par), f = []; const palm = blob(m, 0.045, 0.07, 0.028, null, 12); palm.position.y = -0.06; h.add(palm); for (let i = 0; i < 4; i++) { const a = node(h, (i - 1.5) * 0.026, -0.11, 0); a.rotation.z = (i - 1.5) * 0.09; a.add(organic(m, [[0, 0, 0], [0, -len * 0.25, 0.01], [0, -len * 0.5, 0.0]], [0.016, 0.012, 0.014], 8, 7, 0.2, seed + i)); const b = node(a, 0, -len * 0.5, 0); b.add(organic(m, [[0, 0, 0], [0, -len * 0.25, 0], [0, -len * 0.5, 0.02]], [0.014, 0.01, 0.003], 8, 7, 0.15, seed + i * 2)); f.push([a, b]); } const t = node(h, side * 0.045, -0.04, 0.01); t.rotation.z = side * 0.7; t.add(organic(m, [[0, 0, 0], [0, -len * 0.3, 0.01], [0, -len * 0.55, 0.03]], [0.016, 0.012, 0.004], 8, 7, 0.2, seed)); return [h, f]; }

/* ---------- Minds ---------- */
const KINDS = {
  luthier: { make: () => makeLuthier(), name: 'the Luthier', roam: 1.15, search: 1.7, hunt: 4.15, step: 1.5, reach: 1.25, h: 1.5, ears: 1 },
  wick:    { make: () => makeWick(),    name: 'the Wick',    roam: 0.95, search: 1.5, hunt: 3.85, step: 0,   reach: 1.2,  h: 1.7 },
  echo:    { make: () => makeEcho(),    name: 'the Echo',    roam: 0,    search: 0,   hunt: 0,    step: 0,   reach: 0.95, h: 1.5 }
};

class Monster {
  constructor(kind, game) {
    this.kind = kind; this.K = KINDS[kind]; this.G = game; this.b = this.K.make(); this.obj = this.b.g; game.world.scene.add(this.obj); Object.assign(this, { x: 0, z: 0, yaw: 0, t: rnd(0, 50), ph: 0, speedNow: 0, run: 0, reach: 0, state: 'away', sus: 0, path: null, pi: 0, wait: 0, tm: 0, last: null, seen: 0, pat: 0, ang: 0 }); this.obj.visible = false; this.idle = null; this.chase = null; this.learn = game.learn;
  }
  get active() { return this.state !== 'away' && this.state !== 'script'; }
  place(x, z, yaw = 0) { this.x = x; this.z = z; this.yaw = yaw; this.path = null; this.obj.position.set(x, 0, z); this.obj.rotation.y = yaw; }
  spawn(x, z, state = 'roam') { this.place(x, z, rnd(0, TAU)); this.obj.visible = true; this.set(state); if (!this.idle) this.idle = Snd.play(this.kind + '_idle', { pos: this.pos(), vol: 1, fade: 1.5, quiet: true }); }
  /* appear somewhere the player cannot see */
  emerge(min = 14, max = 34) { let T = this.G.team(); if (!T.length) T = [this.G.p]; const p = pick(T), w = this.G.world; let best = null, bs = -1; for (let i = 0; i < 40; i++) { const c = w.randomCell(); if (!c) continue; const d = Math.min(...T.map(q => dist2(c.x, c.z, q.x, q.z))); if (d < min || c.room.safe || T.some(q => w.los(c.x, c.z, q.x, q.z))) continue; const s = (d > max ? 0.3 : 1) + Math.random(); if (s > bs && w.path(c.x, c.z, p.x, p.z)) { bs = s; best = c; } } if (best) this.spawn(best.x, best.z); return !!best; }
  leave() { this.set('away'); this.obj.visible = false; this.quietLoops(); }
  quietLoops() { this.idle?.stop(0.6); this.idle = null; this.chase?.stop(0.6); this.chase = null; }
  pos() { return { x: this.x, y: this.K.h, z: this.z }; }
  set(s) { if (this.state === s) return; const was = this.state; this.state = s; if (this.K.on?.[s]) Snd.play(this.K.on[s], { pos: this.pos(), ref: 3 }); this.tm = 0; this.path = null; this.wait = 0; if (s === 'hunt') { Snd.play(this.kind + '_alert', { pos: this.pos(), ref: 4 }); this.chase?.stop(0.2); this.chase = Snd.play(this.kind + '_chase', { pos: this.pos(), ref: 3, fade: 0.5 }); this.G.onHunt(this); this.huntT = 0; } else if (was === 'hunt') { this.chase?.stop(1.2); this.chase = null; if (s !== 'away') this.G.onLost(this, s); } }
  goto(x, z, avoid) { const w = this.G.world; this.path = w.path(this.x, this.z, x, z, avoid); this.pi = 0; return !!(this.path && this.path.length); }

  /* a noise somewhere in the level; loud = radius in metres at which it is noticed */
  hear(x, z, loud, src, P) {
    if (!this.active || !this.K.ears || this.state === 'stun') return; const w = this.G.world; const d = dist2(x, z, this.x, this.z), k = loud * this.G.diff.sense * (w.los(this.x, this.z, x, z) ? 1 : 0.62) * (this.state === 'hunt' ? 1.5 : 1); if (d > k) return; const s = 1 - d / k;
    if (this.state === 'hunt') { if (src === 'player' && P && P !== this.P) { if (this.seen < 0.8 && d > this.dp * 0.7) return; this.P = P; this.dp = d; } this.last = { x, z, t: this.G.time }; this.seen = 0; return; }
    this.sus += src === 'player' ? 0.16 + s * 0.5 : 0.1; if (src === 'player' && (this.sus >= 1 || (s > 0.62 && loud > 6))) { this.last = { x, z, t: this.G.time }; this.sus = 1; if (P) this.P = P; this.set('hunt'); }
    else { if (this.state !== 'investigate') this.set('investigate'); this.last = { x: x + rnd(-1, 1) * d * 0.12, z: z + rnd(-1, 1) * d * 0.12, t: this.G.time }; this.path = null; this.lureUntil = src === 'lure' ? this.G.time + 7 : 0; }
  }
  /* how strongly it notices one person right now */
  scan(p) {
    const g = this.G, w = g.world, d = dist2(p.x, p.z, this.x, this.z), hid = !!p.hiding, los = d < 26 && w.los(this.x, this.z, p.x, p.z), face = Math.abs(angDiff(this.yaw, Math.atan2(p.x - this.x, p.z - this.z)));
    let v = 0;
    if (this.kind === 'luthier') {
      // blind; but close enough, it feels your breath
      if (!hid && d < 1.9 && los && !p.holding) v = 3; else if (!hid && d < 1.1 && los) v = 1.2; if (hid && d < 2.2 && !p.holding && (this.state === 'search' || this.state === 'investigate')) v = 0.36;
    } else if (this.kind === 'wick') {
      const lit = Lights.exposure(p.x, p.z), lamp = p.lampOn && !hid; if (los && !hid && face < 1.9) { if (lamp) v = d < 20 ? 1.7 * (1 - d / 26) : 0; else if (lit > 0.35 && d < 11) v = lit * 0.9 * (1 - d / 14); else if (d < 2) v = 0.8; } if (!hid && d < 1.1 && los) v = 3;
      if (lamp && !los && d < 16) { const f = p.beam; if (f && w.los(this.x, this.z, f.x, f.z) && dist2(f.x, f.z, this.x, this.z) < 9) v = Math.max(v, 0.55); }
    }
    return { p, d, los, v: v * g.diff.sense, hid };
  }
  /* with several people about, it keeps to its quarry unless another is much nearer or it has lost sight */
  sense(dt) {
    const g = this.G, S = g.team().map(q => this.scan(q)); if (!S.length) { this.dp = 99; this.los = false; this.sus = 0; this.seen += dt; this.P = this.P || g.p; if (['hunt', 'investigate', 'search'].includes(this.state)) this.set('roam'); return 0; }
    const near = S.reduce((a, b) => b.d < a.d ? b : a), best = S.reduce((a, b) => b.v > a.v || (b.v === a.v && b.d < a.d) ? b : a); let c = S.find(s => s.p === this.P);
    if (this.state === 'hunt') { if (!c) c = best.v > 0.01 ? best : near; else if (best !== c && best.v > 0.01 && (best.d < c.d * 0.55 || (c.v <= 0.01 && this.seen > 1.2))) c = best; } else c = best.v > 0.01 ? best : near;
    const { p, v, hid } = c; this.P = p; this.dp = c.d; this.los = c.los; if (v > 0.01) { this.sus = clamp(this.sus + v * dt, 0, 1.2); this.last = { x: p.x, z: p.z, t: g.time }; this.seen = 0; } else { this.sus = Math.max(0, this.sus - dt * (this.state === 'hunt' ? 0 : 0.11)); this.seen += dt; }
    if (this.sus >= 1 && this.state !== 'hunt' && this.state !== 'stun') { if (hid) p.hiding.seenBy = this; this.set('hunt'); } else if (this.sus > 0.35 && ['roam', 'lurk'].includes(this.state) && this.last) this.set('investigate'); return v;
  }
  /* move along the current path; returns true on arrival */
  walk(dt, sp) {
    if (!this.path) return true; const w = this.G.world, n = this.path[this.pi]; if (!n) { this.speedNow = damp(this.speedNow, 0, 8, dt); return true; }
    const d = this.path[Math.min(this.pi, this.path.length - 1)].door || w.doorOf(this.x + Math.sin(this.yaw) * 0.9, this.z + Math.cos(this.yaw) * 0.9);
    if (d && !d.open && !d.secret && dist2(d.x, d.z, this.x, this.z) < 1.7) { if (d.locked) { this.path = null; return true; } this.speedNow = damp(this.speedNow, 0, 10, dt); this.doorT = (this.doorT || 0) + dt; if (this.doorT > (this.state === 'hunt' ? 0.55 : 1.1)) { this.doorT = 0; this.G.act('door', d.id, true, this.state === 'hunt' ? 3 : 2, r2(this.x), r2(this.z)); } return false; }
    const dx = n.x - this.x, dz = n.z - this.z, L = Math.hypot(dx, dz), want = Math.atan2(dx, dz), df = angDiff(this.yaw, want); this.yaw += clamp(df, -dt * 7, dt * 7); this.speedNow = damp(this.speedNow, sp * (Math.abs(df) > 1.2 ? 0.25 : 1), 6, dt); const s = Math.min(L, this.speedNow * dt); if (L > 0.001) { this.x += dx / L * s; this.z += dz / L * s; } if (L < 0.3) this.pi++; return this.pi >= this.path.length;
  }
  roamTarget() {
    const g = this.G, w = g.world, p = pick(g.team()) || g.p; // the director nudges it toward you when things are calm, away after a scare
    let best = null, bs = -1e9; for (let i = 0; i < 14; i++) { const c = w.randomCell(); if (!c || c.room.safe) continue; const d = dist2(c.x, c.z, p.x, p.z), me = dist2(c.x, c.z, this.x, this.z), pull = lerp(0.05, -0.12, g.calm) * g.diff.aggro; let s = d * pull + rnd(0, 3) - (me < 5 ? 3 : 0) - me * 0.03; const m = this.learn.rooms[c.room.id] || 0; s += Math.min(2, m * 0.02); if (s > bs) { bs = s; best = c; } } return best;
  }
  update(dt) {
    const g = this.G, w = g.world, D = g.diff; this.t += dt; this.tm += dt; if (this.state === 'away') return; if (this.state === 'script') { this.script?.(dt); this.pose(dt); return; }
    if (this.kind === 'echo') return this.updateEcho(dt);
    if (g.safeFromHarm) { this.speedNow = 0; return this.pose(dt); }
    const v = this.sense(dt), S = D.speed, p = this.P; let run = 0;
    switch (this.state) {
      case 'roam': if (this.wait > 0) { this.wait -= dt; this.speedNow = damp(this.speedNow, 0, 5, dt); this.yaw += Math.sin(this.t * 0.8) * dt * 0.6; } else if (!this.path) { const c = this.roamTarget(); if (!c || !this.goto(c.x, c.z)) this.wait = 0.5; } else if (this.walk(dt, this.K.roam * S)) { this.path = null; this.wait = rnd(0.6, 4.5); if (Math.random() < 0.16) this.set('lurk'); }
        if (this.dp > 38 && this.tm > 30 && !this.los && Math.random() < dt * 0.06 * D.aggro) this.emerge(16, 26); break;
      case 'lurk': // stands silent, pretending to have gone
        this.speedNow = damp(this.speedNow, 0, 6, dt); if (this.tm > rnd(9, 26)) this.set('roam'); break;
      case 'investigate': if (!this.path && this.last) this.goto(this.last.x, this.last.z); if (this.walk(dt, this.K.search * S)) { if (g.time < (this.lureUntil || 0)) { this.speedNow = damp(this.speedNow, 0, 6, dt); this.yaw += dt * Math.sin(this.t * 2); } else this.beginSearch(0.6); } break;
      case 'hunt': {
        run = 1; this.huntT += dt; this.rp = (this.rp || 0) - dt; const L = this.last || p;
        if (p.hiding && this.seen < 1.2 && !p.hiding.seenBy && p.hiding.at && g.time - p.hiding.at < 1.2 && (this.kind === 'wick' ? this.los : this.dp < 5)) p.hiding.seenBy = this; // it watched you go in
        if (p.hiding?.seenBy === this) { if (this.dp < 1.9) return this.attack(); if (this.rp <= 0) { this.goto(p.hiding.out.x, p.hiding.out.z); this.rp = 0.4; } this.walk(dt, this.K.hunt * S); break; }
        if (this.rp <= 0) { this.rp = this.dp < 6 ? 0.18 : 0.4; let tx = L.x, tz = L.z, av = null; if (this.seen < 0.5 && this.dp > 7 && this.huntT > 5 && !this.cut) { this.cut = Math.random() < 0.45 * D.aggro ? 1 : -1; } if (this.cut === 1 && this.dp > 6 && this.seen < 1) { tx += p.vx * 1.6; tz += p.vz * 1.6; av = { x: (this.x + p.x) / 2, z: (this.z + p.z) / 2, r: 2.2 }; } if (this.dp < 2.6 && this.los && this.seen < 0.6) this.path = [{ x: p.x, z: p.z }], this.pi = 0; else this.goto(tx, tz, av); }
        const arr = this.walk(dt, this.K.hunt * S * (1 + Math.min(0.12, this.huntT * 0.004))); if (!p.hiding && this.dp < this.K.reach && this.los) return this.attack();
        const give = this.kind === 'luthier' ? 2.4 : 2.0; if ((arr && this.seen > give * D.aggro * 0.7) || this.seen > 8 * D.aggro) { this.cut = 0; this.beginSearch(1); } break; }
      case 'search': // checks around the last trace, and the kinds of hiding place you favour
        run = 0.25; if (this.wait > 0) { this.wait -= dt; this.speedNow = damp(this.speedNow, 0, 7, dt); this.yaw += Math.sin(this.t * 1.7) * dt * 1.8; if (this.probe && this.wait < 0.7) { const h = this.probe; this.probe = null; const q = g.team().find(o => o.hiding && o.hiding.h === h); if (q) { if (q.holding && Math.random() < 0.55) { if (q === g.p) g.near('It is right outside.'); else Net.tell(q.peer, { t: 'toast', e: Net.epoch, x: 'It is right outside.' }); } else { this.P = q; return this.attack(); } } } }
        else if (!this.path) { const s = this.plan.shift(); if (!s) { this.sus = 0; if (Math.random() < 0.4) this.set('lurk'); else this.set('roam'); break; } this.probe = null; this.next = s; if (!this.goto(s.x, s.z)) this.path = null; } else if (this.walk(dt, this.K.search * S)) { this.path = null; this.wait = rnd(0.8, 2); if (this.next.h) { this.probe = this.next.h; this.wait = 1.7; Snd.play('locker', { pos: this.pos(), vol: 0.8 }); } } break;
      case 'stun': this.speedNow = damp(this.speedNow, 0, 8, dt); if (this.tm > this.stunFor) { this.sus = 0; this.last = null; this.set('roam'); } break;
    }
    this.run = damp(this.run, run, 5, dt); this.pose(dt);
  }
  beginSearch(depth) {
    const g = this.G, w = g.world, L = this.last || this; this.plan = []; this.sus = Math.min(this.sus, 0.4); const near = w.hides.map(h => ({ h, d: dist2(h.x, h.z, L.x, L.z) })).filter(o => o.d < 9).sort((a, b) => a.d - b.d); for (const { h } of near) { const used = this.learn.hides[h.type] || 0; if (Math.random() < clamp((0.1 + used * 0.09) * depth * g.diff.aggro, 0, 0.85)) this.plan.push({ x: h.out.x, z: h.out.z, h }); if (this.plan.length > 1) break; }
    for (let i = 0; i < 3 + depth * 2; i++) { const a = rnd(0, TAU), r = rnd(2, 8), x = L.x + Math.sin(a) * r, z = L.z + Math.cos(a) * r; if (w.walkable(x, z)) this.plan.splice(Math.floor(rnd(0, this.plan.length + 1)), 0, { x, z }); } this.set('search');
  }
  attack() { if (this.G.safeFromHarm) return; this.G.caught(this, this.P); }
  /* what guests need to draw it */
  pack() { return [this.kind, this.state, r2(this.x), r2(this.z), r2(this.yaw % TAU), r2(this.run), r2(this.reach), r2(this.sus), (this.obj.visible ? 1 : 0) | (this.crouch ? 2 : 0) | (this.live ? 4 : 0), this.P?.id || 0, r2(this.fallen || 0), r2(this.speedNow)]; }
  stun(s) { this.stunFor = s; this.sus = 0; this.state !== 'stun' && this.set('stun'); }

  /* ---- the Echo replays your trail ---- */
  beginEcho(delay) { this.P = pick(this.G.team()) || this.G.p; this.delay = delay; this.trail = []; this.set('roam'); this.obj.visible = false; this.clock = 0; this.live = false; }
  record(dt) { const p = this.P; this.clock += dt; this.rt = (this.rt || 0) - dt; if (this.rt <= 0) { this.rt = 0.08; this.trail.push([this.clock, p.x, p.z, p.crouch]); } }
  updateEcho(dt) {
    const g = this.G, Q = g.team(); if (!Q.includes(this.P)) { if (Q.length) { this.quietLoops(); this.beginEcho(this.delay * 0.7); } return; } if (!g.safeFromHarm) this.record(dt); const T = this.clock - this.delay; if (T <= 0 || !this.trail.length) return;
    if (!this.live) { this.live = true; this.obj.visible = true; this.x = this.trail[0][1]; this.z = this.trail[0][2]; if (!this.idle) this.idle = Snd.play('echo_idle', { pos: this.pos(), fade: 2 }); g.onEchoLive?.(); }
    while (this.trail.length > 2 && this.trail[1][0] < T) this.trail.shift(); const a = this.trail[0], b = this.trail[1] || a, k = b === a ? 1 : clamp((T - a[0]) / (b[0] - a[0])), nx = lerp(a[1], b[1], k), nz = lerp(a[2], b[2], k), d = dist2(nx, nz, this.x, this.z); if (d > 0.003) this.yaw += angDiff(this.yaw, Math.atan2(nx - this.x, nz - this.z)) * Math.min(1, dt * 9); this.speedNow = damp(this.speedNow, d / Math.max(dt, 0.001), 8, dt); this.x = nx; this.z = nz; this.crouch = a[3];
    const p = Q.reduce((a, b) => dist2(b.x, b.z, this.x, this.z) < dist2(a.x, a.z, this.x, this.z) ? b : a); this.dp = dist2(p.x, p.z, this.x, this.z); this.los = this.dp < 20 && g.world.los(p.x, p.z, this.x, this.z); this.reach = damp(this.reach, this.dp < 3 ? 1 : 0, 4, dt); if (this.dp < 4.5 && !this.nearF) { this.nearF = true; Snd.play('echo_near', { pos: this.pos() }); } else if (this.dp > 9) this.nearF = false; if (this.dp < this.K.reach && this.los && !g.safeFromHarm) { if (g.echoTouch(p)) return; this.P = p; this.attack(); } this.pose(dt);
  }
  pose(dt) {
    if (this.kind !== 'echo') this.reach = damp(this.reach, this.state === 'hunt' && this.dp < 3.2 ? 1 : this.force || 0, 6, dt); const ph = this.ph; this.b.anim(this, dt); this.obj.position.set(this.x, 0, this.z); this.obj.rotation.y = this.yaw;
    if (this.K.step && Math.floor(ph / Math.PI) !== Math.floor(this.ph / Math.PI) && this.speedNow > 0.2) { Snd.play(this.K.stepSnd || 'luthier_step', { pos: { x: this.x, y: 0.1, z: this.z }, vol: 0.55 + this.run * 0.45, rate: rnd(0.9, 1.08), ref: 2.6 }); const Q = this.K.quake || 0; if (Q) Snd.play('giant_step', { pos: { x: this.x, y: 0.1, z: this.z }, vol: Math.min(1, 0.3 + Q * 0.2), rate: rnd(0.9, 1.1) * (Q > 2 ? 0.8 : 1), ref: 2.6 }); if (this.ld < 7 + Q * 2) this.G.shake((0.05 + this.run * 0.1) * (1 + Q * 0.7) * (1 - this.ld / (9 + Q * 3))); }
    this.sT = (this.sT || 0) - dt; if (this.sT <= 0) { this.sT = 0.06; this.idle?.move(this.pos()); this.idle?.set(this.state === 'lurk' ? 0.05 : this.state === 'hunt' ? 0.35 : 1, 0.6); this.chase?.move(this.pos()); }
  }
  /* a new body at the current level of detail, same mind */
  rebuild() { const o = this.obj; this.b = this.K.make(); this.obj = this.b.g; this.obj.visible = o.visible; this.obj.position.copy(o.position); this.obj.rotation.copy(o.rotation); this.G.world.scene.add(this.obj); o.removeFromParent(); o.traverse(q => q.geometry?.dispose()); }
  dispose() { this.quietLoops(); this.obj.removeFromParent(); this.obj.traverse(o => o.geometry?.dispose()); }
}
