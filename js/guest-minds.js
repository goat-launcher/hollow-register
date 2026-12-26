'use strict';
/* ---------- Three more guests with minds of their own, and how each of the seven makes an entrance ---------- */

/* lives in the ball pit and never leaves it. Feels running feet through the balls; crouching feet are too soft for her */
class Auntie extends PartyMonster {
  constructor(k, g) { super(k, g); this.feet = new Map(); }
  get pit() { return this.G.world.R?.pit || this.G.world.rooms.find(r => r.id === 'pit'); }
  emerge() { const r = this.pit; if (!r) return false; this.spawn(rnd(r.x0 + 4, r.x1 - 4), r.mz, 'under'); return true; }
  roamTarget() { return null; }
  inPit(P, pad = 0) { const r = this.pit; return P.x > r.x0 + pad && P.x < r.x1 - pad && P.z > r.z0 + pad && P.z < r.z1 - pad; }
  hear(x, z, loud, src, P) { if (P && src === 'player' && this.inPit(P) && loud > 3) { this.sus = Math.min(1.2, this.sus + 0.35); this.P = P; } }
  /* how loudly each guest in the pit is wading */
  feel(dt) { let best = null, bv = 0; for (const P of this.G.team()) { const o = this.feet.get(P.id || 0) || { x: P.x, z: P.z, v: 0 }, v = dist2(P.x, P.z, o.x, o.z) / Math.max(dt, 0.001); o.v = damp(o.v, Math.min(v, 6), 4, dt); o.x = P.x; o.z = P.z; this.feet.set(P.id || 0, o); if (P.hiding || !this.inPit(P)) continue; const k = o.v > 1.7 ? 0.75 : o.v > 1.15 ? 0.22 : 0; if (k > bv || !best) { bv = k; best = P; } } this.sus = clamp(this.sus + (bv ? bv * this.G.diff.sense * dt : -0.16 * dt), 0, 1.2); if (bv) this.P = best; return best; }
  drift(x, z, sp, dt) { const r = this.pit, dx = x - this.x, dz = z - this.z, d = Math.hypot(dx, dz); this.speedNow = damp(this.speedNow, d > 0.4 ? sp : 0, 4, dt); if (d > 0.01) { const s = Math.min(d, this.speedNow * dt); this.x = clamp(this.x + dx / d * s, r.x0 + 1.7, r.x1 - 1.7); this.z = clamp(this.z + dz / d * s, r.z0 + 1.6, r.z1 - 1.6); this.yaw += angDiff(this.yaw, Math.atan2(dx, dz)) * Math.min(1, dt * 4); } return d; }
  s_roam() { this.set('under'); }
  s_under(dt) { const P = this.feel(dt), r = this.pit; if (P && this.sus > 0.3) return this.set('swim'); this.drift(r.mx + Math.sin(this.t * 0.13) * 5, r.mz + Math.cos(this.t * 0.17) * 2, 0.8, dt); const near = this.G.team().find(q => dist2(q.x, q.z, r.mx, r.mz) < 16 && !this.inPit(q)); if (this.tm > (this.napT || 9) && near) { this.P = near; this.napT = rnd(12, 26); this.set('peek'); } }
  s_peek(dt) { const P = this.feel(dt); if (P && this.sus > 0.5) return this.set('swim'); const q = this.P || this.G.p; this.see(q); this.stand(dt); this.face(q, dt, 3); if (this.tm > 6.5 || this.dp < 2) this.set(this.dp < 2 && this.inPit(q) ? 'rise' : 'under'); }
  s_swim(dt) { const P = this.feel(dt), q = P || this.P; if (!q || !P || this.sus <= 0.02) { if (this.tm > 3) this.set('under'); this.stand(dt); return; } this.see(q); this.drift(q.x, q.z, (2.1 + this.sus * 1.1) * this.G.diff.speed, dt); if (this.dp < 3 && this.sus > 0.55) this.set('rise'); }
  s_rise(dt) { const P = this.P || this.G.p; this.feel(dt); this.see(P); this.stand(dt); this.face(P, dt, 5); if (this.tm > 1.35) { if (this.dp < this.K.reach + 0.5 && this.inPit(P, -0.4) && !P.hiding) return this.attack(); this.set('grope'); } }
  s_grope(dt) { const P = this.feel(dt) || this.P; this.see(P); if (this.inPit(P)) this.drift(P.x, P.z, 1.5 * this.G.diff.speed, dt); else { this.stand(dt); this.face(P, dt, 3); } if (this.dp < this.K.reach && this.inPit(P, -0.2) && !P.hiding && this.los) return this.attack(); if (this.tm > (this.inPit(P) ? 6 : 2.6)) { this.sus = 0; this.G.wsfx('aunt_kiss', this.pos()); this.set('under'); } }
  s_stun(dt) { this.stand(dt); if (this.tm > this.stunFor) this.set('under'); }
  update(dt) { super.update(dt); if (this.state === 'hunt' || this.state === 'search' || this.state === 'investigate') this.state = 'under'; }
}

/* a pack of teeth. They are nearly blind, go wild at any noise, and have to be wound up again afterwards */
class Nibblers extends PartyMonster {
  scan(p) { return { p, d: dist2(p.x, p.z, this.x, this.z), los: true, v: 0, hid: !!p.hiding }; }
  set(s) { super.set(s === 'hunt' ? 'swarm' : s); }
  hear(...a) { if (['spent', 'swarm', 'stun', 'away'].includes(this.state)) return; const P = a[4]; if (P && !P.hiding && a[2] >= 9 && dist2(a[0], a[1], this.x, this.z) < Math.min(a[2], 14)) { this.P = P; return this.set('swarm'); } return super.hear(...a); }
  s_swarm(dt) { const g = this.G, P = g.team().includes(this.P) ? this.P : pick(g.team()); if (!P) return this.set('roam'); this.P = P; this.see(P); if (this.tm > 9 || P.hiding) return this.set('spent'); this.chaseTo(P.x, P.z, dt, 3.75 * g.diff.speed); if (this.dp < this.K.reach && this.los && !g.untouch(P)) { g.act('nip', P.id || 0); g.hearAll(P.x, P.z, 13, 'player', P); this.set('spent'); } }
  s_spent(dt) { this.stand(dt); this.sus = 0; if (this.tm > 7) { this.leave(); this.G.wakeT.nibblers = 26 / this.G.diff.aggro; } }
  s_stun(dt) { this.stand(dt); if (this.tm > this.stunFor) this.set('roam'); }
}

/* the cake. Slow, enormous, cannot turn once it has started running, and falls flat on its face when it misses */
class Birthday extends PartyMonster {
  begin() { this.place(CAKE.x, CAKE.z, 0); this.obj.visible = true; this.set('rise'); if (!this.idle) this.idle = Snd.play('birthday_idle', { pos: this.pos(), vol: 1, fade: 1.5, quiet: true }); }
  hear() {} s_roam() { this.set('stomp'); }
  prey() { let b = null, d = 99; for (const P of this.G.team()) { const q = dist2(P.x, P.z, this.x, this.z) + (P.hiding ? 12 : 0) - (P === this.P ? 2 : 0); if (q < d) { d = q; b = P; } } return b; }
  s_rise(dt) { this.speedNow = 0; if (this.tm > 1.6 && this.tm < 2.3) this.z = CAKE.z + (this.tm - 1.6) / 0.7 * 2.7; if (this.tm > 2.3 && !this.landed) { this.landed = 1; this.z = CAKE.z + 2.7; this.G.wsfx('birthday_land', this.pos(), { ref: 6 }); } if (this.tm > 3.4) { this.set('stomp'); this.next = 5; } }
  s_stomp(dt) { const g = this.G, P = this.prey(); if (!P) return this.stand(dt); this.P = P; this.see(P); if (P.hiding && this.dp < 3) { this.stand(dt); this.face(P, dt, 2); if (this.tm > 6) { P.hiding.seenBy = this; if (this.dp < 2.6) return this.attack(); } } else this.chaseTo(P.x, P.z, dt, (this.dp > 14 ? 4 : 3.05) * g.diff.speed); if (!P.hiding && this.los && this.dp < this.K.reach) return this.attack(); if (this.tm > (this.next || 6) && this.los && this.dp > 4 && this.dp < 12) { this.next = rnd(5, 9); this.set('charge'); } }
  s_charge(dt) { const w = this.G.world, P = this.P; this.see(P); if (this.tm < 1.1) { this.stand(dt); this.face(P, dt, 5); return; } this.speedNow = damp(this.speedNow, 6.6 * Math.min(1.05, this.G.diff.speed), 7, dt); const nx = this.x + Math.sin(this.yaw) * this.speedNow * dt, nz = this.z + Math.cos(this.yaw) * this.speedNow * dt, hit = !w.walkable(nx + Math.sin(this.yaw) * 0.7, nz + Math.cos(this.yaw) * 0.7); if (!hit) { this.x = nx; this.z = nz; } for (const Q of this.G.team()) if (!Q.hiding && dist2(Q.x, Q.z, this.x, this.z) < this.K.reach) { this.see(Q); if (this.los) return this.attack(); } if (hit || this.tm > 2.7) this.set('flop'); }
  s_flop(dt) { this.stand(dt); if (this.tm > 3.1) this.set('stomp'); }
  s_stun(dt) { this.stand(dt); if (this.tm > this.stunFor) this.set('stomp'); }
}
Object.assign(KINDS, {
  jolly: Object.assign(KINDS.jolly, { make: makeJolly, reach: 1.6, grab: 2.2, h: 2.2, quake: 1.6, meet: 12, line: 'Laughs first. Runs second.' }),
  waiter: Object.assign(KINDS.waiter, { make: makeDomeworth, reach: 1.6, grab: 1.5, h: 2.6, quake: 0.6, meet: 11, line: 'He is not moving. He was never moving.' }),
  crumb: Object.assign(KINDS.crumb, { make: makeCrumb, meet: 6, line: 'Counts your batteries for you.' }),
  metoo: Object.assign(KINDS.metoo, { make: makeMeToo, reach: 1.55, grab: 1.95, h: 2, quake: 1.3, meet: 13, line: 'So good at being your friend.' }),
  auntie: { make: makeAuntie, cls: Auntie, name: 'Auntie Dip', roam: 1, search: 1, hunt: 2, step: 0, reach: 2.15, grab: 2.45, h: 1.4, ears: 1, meet: 15, line: 'Has not left the ball pit since 1961. Wants a kiss.', on: { rise: 'auntie_alert', swim: 'auntie_swim', peek: 'auntie_peek', under: 'auntie_swim' } },
  nibblers: { make: makeNibblers, cls: Nibblers, name: 'The Nibblers', roam: 1.7, search: 2.4, hunt: 3.6, step: 0, reach: 0.95, h: 0.3, ears: 1, meet: 7, line: 'Somebody’s grandfather is looking for these.', on: { swarm: 'nibblers_alert', spent: 'nibblers_spent' } },
  birthday: { make: makeBirthday, cls: Birthday, name: 'The Birthday', roam: 3, search: 3, hunt: 3, step: 1, reach: 2.3, grab: 2.35, h: 2.8, quake: 3.2, stepSnd: 'giant_step', meet: 0, line: 'Every candle was a promise.', on: { rise: 'birthday_alert', charge: 'birthday_charge', flop: 'birthday_flop' } }
});

/* ---- Jolly's hiding place is himself: he folds into his crate and waits to be walked past ---- */
Jolly.prototype.s_boxed = function (dt) { this.speedNow = 0; const T = this.G.team(); let n = null, d = 99; for (const P of T) { const q = dist2(P.x, P.z, this.x, this.z); if (q < d && !P.hiding && this.G.world.los(P.x, P.z, this.x, this.z)) { d = q; n = P; } } if (n && d < 2.7 && this.tm > 1.5) { this.P = n; this.G.wsfx('jolly_burst', this.pos(), { ref: 5 }); this.set('wind'); this.tm = 1.4; return; } if (this.tm > 38) { this.set('roam'); this.jt = this.t + 25; } };
{
  const JR = Jolly.prototype.update; Jolly.prototype.update = function (dt) { JR.call(this, dt); if (this.state === 'roam' && this.tm > 7 && this.dp > 9 && !this.los && this.t > (this.jt || 0) && Math.random() < dt * 0.12 && !this.G.world.doorOf(this.x, this.z)) { this.path = null; this.set('boxed'); } };
  const JH = Jolly.prototype.hear || Monster.prototype.hear; Jolly.prototype.hear = function (...a) { if (this.state === 'boxed' || this.state === 'wind' || this.state === 'laugh' || this.state === 'rewind') return; return JH.apply(this, a); };
}

/* ---- events ---- */
Object.assign(ACT, {
  nip(pid) { const P = Net.on ? Net.players.get(pid) : this.p, m = this.M.nibblers, at = m ? m.pos() : { x: P?.x || 0, y: 0.3, z: P?.z || 0 }; this.sfx('nibblers_attack', at); this.tally('nipped', P); this.later(0.9, () => this.sfx('laugh_track', at, { vol: 0.7 })); if (P === this.p) { this.slipMe(1.3); this.fright(0.35); this.toast('Bitten on the ankle by nobody’s teeth'); } }
});
HOST_ONLY.add('nip');

/* ---- entrances ---- */
Object.assign(G, {
  met: new Set(),
  meet(m, head) {
    this.met.add(m.kind); const e = $('meet'); e.innerHTML = `<b>${esc(m.K.name)}</b><span>${esc(m.K.line)}</span>`; e.hidden = false; e.classList.remove('go'); void e.offsetWidth; e.classList.add('go'); clearTimeout(this.meetT); this.meetT = setTimeout(() => { e.hidden = true; }, 3400); this.sfx('meet'); this.p.nerves = clamp(this.p.nerves + 0.12);
    if (!Net.on) { this.slow = 1.5; this.immune = Math.max(this.immune || 0, 3); if (!this.cine && !this.grab && this.p.slipT <= 0) this.look3(head.x, head.y, head.z, 1.15); }
  },
  /* the first time one of them is properly in view */
  watchFor() {
    const p = this.p, c = this.cam; if (p.life || p.hiding || this.dying || this.cine) return; for (const k in this.M) { const m = this.M[k], K = m.K; if (!K.meet || this.met.has(k) || !m.obj.visible || !m.active || m.ld > K.meet || (k === 'metoo' && m.state !== 'reveal' && m.state !== 'hunt') || (k === 'auntie' && !['rise', 'peek'].includes(m.state)) || m.state === 'boxed') continue; const h = m.b.head.getWorldPosition(new THREE.Vector3()), v = h.clone().project(c); if (v.z > 1 || Math.abs(v.x) > 0.8 || Math.abs(v.y) > 1.1 || !this.world.los(p.x, p.z, m.x, m.z)) continue; return this.meet(m, h); }
  }
});
{
  const wrap = (k, f) => { const was = G[k]; G[k] = function (...a) { return f.call(this, was, ...a); }; };
  wrap('newGame', function (was, d) { this.met.clear(); return was.call(this, d); });
  wrap('update', function (was, dt) { if (this.slow > 0 && !Net.on) { this.slow -= dt; dt *= this.slow > 0.35 ? 0.3 : lerp(1, 0.3, this.slow / 0.35); } else this.slow = 0; was.call(this, dt); if (isParty() && this.state === 'play') this.watchFor(); });
  wrap('toMenu', function (was) { this.slow = 0; $('meet').hidden = true; return was.call(this); });
  wrap('warm', function (was, n) { was.call(this, n); if (n === PARTY && !this.menuBuild) for (const k of ['auntie', 'nibblers', 'birthday']) this.monster(k).obj.visible = false; });
  wrap('die', function (was, m) { was.call(this, m); const t = { jolly: 'Jolly Crank got the last laugh. If a crate stands where no crate stood before, walk around it. Dancing makes him laugh too hard to run.', auntie: 'Auntie Dip got her kiss. She feels running feet through the balls: crouch and wade slowly, or go around.', birthday: 'You were the cake’s wish. It cannot turn while it charges: step aside, and run while it lies on its face.' }[m.kind]; if (t) $('d-why').textContent = t; });
}

/* ---- balls roll away from whoever wades through them ---- */
const _bm = new THREE.Matrix4();
function stirBalls(L) {
  const B = L.balls, q = L.ballQ; if (!B || !q || dist2(G.p.x, G.p.z, 16, 32) > 22) return; const S = [], a = G.M.auntie; if (a?.obj.visible && a.b.rise > -2.85) S.push([a.x, a.z, 0.75 + clamp((a.b.rise + 2.8) / 2.4) * 0.55, 0.5]); for (const P of Net.on ? Net.players.values() : [G.p]) if (P.on !== false) S.push([P.ax && P !== G.p ? P.ax : P.x, P.az && P !== G.p ? P.az : P.z, 0.42, 0.18]); let any = false;
  for (let i = 0; i < q.length; i++) { const b = q[i]; let x = b[0], y = b[1], z = b[2], m = false; for (const s of S) { const dx = x - s[0], dz = z - s[1], d = Math.hypot(dx, dz) || 0.01, R = s[2]; if (d < R + 0.5) { const k = d < R ? 1 : 1 - (d - R) / 0.5, to = d < R ? R + d * 0.25 : d; x = s[0] + dx / d * to; z = s[1] + dz / d * to; y = b[1] + k * s[3] * (0.6 + 0.4 * Math.sin(i * 1.7)); m = true; } } if (m || b.m) { _bm.makeScale(b[3], b[3], b[3]); _bm.setPosition(x, y, z); B.setMatrixAt(i, _bm); b.m = m; any = true; } } if (any) B.instanceMatrix.needsUpdate = true;
}
