'use strict';
/* Online play. One player hosts: their copy of the game runs the monsters and decides the order of events.
   Everyone moves their own character. Two ways to carry messages share one interface:
   RtcLink  - browser to browser (WebRTC, introduced by PeerJS)
   RoomLink - the live room of a claude.ai artifact, where direct links are not allowed */
const NETV = 2, NET_PREFIX = 'panic-party-v2-', CODE_ABC = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const newCode = () => [...crypto.getRandomValues(new Uint8Array(6))].map(b => CODE_ABC[b % CODE_ABC.length]).join('');
const newToken = () => [...crypto.getRandomValues(new Uint8Array(12))].map(b => b.toString(16).padStart(2, '0')).join('');
const cleanCode = s => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
const cleanText = (s, n) => String(s ?? '').replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2060-\u2069]/g, ' ').trim().slice(0, n);
const num = (v, a, b, d = 0) => Number.isFinite(v) ? clamp(v, a, b) : d;
const r2 = v => Math.round(v * 100) / 100;
const waitMs = ms => new Promise(r => setTimeout(r, ms));
class NetError extends Error { constructor(why) { super(why); this.why = why; } }

/* ---------- Browser to browser ---------- */
class RtcLink {
  constructor(cb) { this.cb = cb; this.kind = 'direct'; this.max = 14000; this.delay = 100; this.conns = new Map(); this.dead = false; }
  static load() { return RtcLink.lib = RtcLink.lib || new Promise((ok, no) => { if (window.Peer) return ok(); const s = document.createElement('script'); s.src = 'https://cdn.jsdelivr.net/npm/peerjs@1.5.5/dist/peerjs.min.js'; s.onload = ok; s.onerror = () => { RtcLink.lib = null; s.remove(); no(new NetError('offline')); }; document.head.append(s); }); }
  async open(id) {
    await RtcLink.load(); if (!window.RTCPeerConnection) throw new NetError('unsupported'); this.peer?.destroy();
    const opt = Object.assign({ debug: 0, config: { iceServers: NET_CONFIG.iceServers } }, NET_CONFIG.peerServer), p = this.peer = id ? new Peer(id, opt) : new Peer(opt);
    await new Promise((ok, no) => {
      let up = false; const t = setTimeout(() => { p.destroy(); no(new NetError('offline')); }, 12000);
      p.on('open', () => { up = true; clearTimeout(t); ok(); }); p.on('error', e => { if (!up) { clearTimeout(t); p.destroy(); no(new NetError(e.type === 'unavailable-id' ? 'taken' : e.type === 'browser-incompatible' ? 'unsupported' : 'offline')); } else if (e.type === 'peer-unavailable') this.noPeer?.(e); });
      p.on('disconnected', () => { if (!this.dead) setTimeout(() => { if (!this.dead && !p.destroyed && p.disconnected) try { p.reconnect(); } catch (e) { /* retried on the next drop */ } }, 2000); });
      p.on('connection', c => { if (this.isHost) c.on('open', () => this.wire(c)); else c.close(); }); p.on('call', c => this.cb.call?.(c));
    }); this.me = p.id;
  }
  async host(code, pw, reopen) { this.isHost = true; for (let i = 0; ; i++) { try { return await this.open(NET_PREFIX + code); } catch (e) { if (e.why !== 'taken' || !reopen || i > 14) throw e; await waitMs(3000); if (this.dead) throw e; } } }
  async join(code) {
    await this.open(); const c = this.peer.connect(NET_PREFIX + code, { reliable: true, serialization: 'raw' });
    await new Promise((ok, no) => { const t = setTimeout(() => no(new NetError('route')), 16000); this.noPeer = () => { clearTimeout(t); no(new NetError('noroom')); }; c.on('open', () => { clearTimeout(t); this.noPeer = null; this.wire(c); ok(); }); c.on('error', () => { clearTimeout(t); no(new NetError('route')); }); }); this.hostPeer = c.peer;
  }
  wire(c) {
    const id = c.peer; this.conns.set(id, c); const pc = c.peerConnection; let gone = false; const lost = () => { if (gone) return; gone = true; if (this.conns.get(id) === c) { this.conns.delete(id); if (!this.dead) this.cb.gone(id); } };
    // positions travel on a second channel that never waits for a lost packet
    try { const f = c.fastCh = pc.createDataChannel('fast', { negotiated: true, id: 200, ordered: false, maxRetransmits: 0 }); f.onmessage = e => this.cb.msg(id, e.data, true); } catch (e) { /* everything then uses the main channel */ }
    c.on('data', d => this.cb.msg(id, d, false)); c.on('close', lost); c.on('error', lost); pc.addEventListener('connectionstatechange', () => { if (['failed', 'closed'].includes(pc.connectionState)) { lost(); try { c.close(); } catch (e) { /* closed */ } } });
  }
  send(to, s) { for (const c of to === '*' ? [...this.conns.values()] : [this.conns.get(to)]) if (c && c.open) try { c.send(s); } catch (e) { /* closing */ } }
  fast(to, s) { for (const c of to === '*' ? [...this.conns.values()] : [this.conns.get(to)]) { const f = c?.fastCh; if (f?.readyState === 'open') { if (f.bufferedAmount < 40000) try { f.send(s); } catch (e) { /* closing */ } } else if (c?.open) try { c.send(s); } catch (e) { /* closing */ } } }
  drop(id) { const c = this.conns.get(id); if (c) setTimeout(() => { try { c.close(); } catch (e) { /* closed */ } }, 500); }
  close() { this.dead = true; const p = this.peer; setTimeout(() => p?.destroy(), 250); }
}

/* ---------- claude.ai live room: each page keeps one small shared object that everyone sees ---------- */
const b64 = s => { const u = new TextEncoder().encode(s); let o = ''; for (const c of u) o += String.fromCharCode(c); return btoa(o); }, unb64 = s => new TextDecoder().decode(Uint8Array.from(atob(s), c => c.charCodeAt(0)));
class RoomLink {
  constructor(cb) { this.cb = cb; this.kind = 'room'; this.max = 700; this.delay = 170; this.q = 0; this.wait = []; this.out = []; this.last = new Map(); this.fastSeen = new Map(); this.dead = false; }
  static async name(code, pw) { const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(code + '|' + (pw || ''))); return 'g' + [...new Uint8Array(h)].slice(0, 12).map(b => b.toString(16).padStart(2, '0')).join(''); }
  async lobby() { const r = this.base = await Promise.race([window.claude.use('room'), waitMs(20000).then(() => null)]); if (!r) throw new NetError('signin'); return r; }
  async enter(name) { try { this.r = await this.base.join(name); } catch (e) { throw new NetError(e.code === 'not_permitted' || e.code === 'not_granted' ? 'signin' : 'offline'); } }
  async host(code, pw) { const b = await this.lobby(); this.isHost = true; b.presence({ h: { c: code, k: !!pw } }); await this.enter(await RoomLink.name(code, pw)); this.r.presence({ host: 1 }); this.start(); }
  async join(code, pw) {
    const b = await this.lobby(); let h = null; for (let i = 0; i < 25 && !h; i++) { h = b.peers().find(p => p.presence?.h?.c === code); if (!h) await waitMs(250); } if (!h) throw new NetError('noroom');
    await this.enter(await RoomLink.name(code, pw)); let p = null; for (let i = 0; i < 25 && !p; i++) { p = this.r.peers().find(q => q.presence?.host === 1); if (!p) await waitMs(250); } if (!p) { this.r.leave(); throw new NetError(h.presence.h.k ? 'pw' : 'noroom'); } this.hostPeer = p.peer; this.start();
  }
  start() {
    this.me = this.r.peers().find(p => p.sameTab)?.peer; const end = () => { if (!this.dead) { this.dead = true; this.cb.fail(); } };
    this.offs = [this.r.onPeers(c => { this.me = this.me || c.peers.find(p => p.sameTab)?.peer; for (const p of c.left) { this.last.delete(p.peer); this.fastSeen.delete(p.peer); this.cb.gone(p.peer); } for (const p of [...c.joined, ...c.updated]) if (!p.sameTab) this.read(p); this.pump(); }, end), this.r.on('v', m => { if (!m.sameTab) this.cb.voice?.(m.peer, m.data); })];
  }
  read(p) {
    const d = p.presence || {}; if (typeof d.s === 'string' && this.fastSeen.get(p.peer) !== d.s) { this.fastSeen.set(p.peer, d.s); this.cb.msg(p.peer, '0' + d.s, true); }
    let l = this.last.get(p.peer) || 0, n = l; for (const e of Array.isArray(d.o) ? d.o : []) { if (!Array.isArray(e) || e[0] <= l) continue; n = Math.max(n, e[0]); if (e[1] === '*' || e[1] === this.me) try { this.cb.msg(p.peer, e[2] + unb64(e[3]), false); } catch (x) { /* unreadable */ } } if (n !== l) { this.last.set(p.peer, n); this.dirty = true; }
  }
  /* a message stays in the shared object until everyone it is for has confirmed it */
  pump() {
    if (!this.r || this.dead) return; const ps = this.r.peers().filter(p => !p.sameTab), ack = p => p.presence?.a?.[this.me] || 0, was = this.out.length; this.out = this.out.filter(e => ps.some(p => (e[1] === '*' || e[1] === p.peer) && ack(p) < e[0])); if (was !== this.out.length) this.dirty = true;
    let size = this.out.reduce((a, e) => a + e[3].length + 40, 0); while (this.wait.length && (size === 0 || size + this.wait[0][3].length < 2300)) { const e = this.wait.shift(); this.out.push(e); size += e[3].length + 40; this.dirty = true; }
    if (this.dirty) { this.dirty = false; this.r.presence({ o: this.out, a: Object.fromEntries(this.last) }).catch(() => { this.dirty = true; }); }
  }
  send(to, s) { this.wait.push([++this.q, to, s[0], b64(s.slice(1))]); this.pump(); }
  fast(to, s) { this.r?.presence({ s: s.slice(1) }).catch(() => {}); this.pump(); }
  sendVoice(d) { return this.r.emit('v', d); }
  drop() { /* the host simply stops listening to them */ }
  close() { this.dead = true; for (const f of this.offs || []) f(); this.base?.presence({ h: null }).catch(() => {}); const r = this.r; if (r) setTimeout(() => r.leave().catch(() => {}), 400); }
}

/* ---------- Session ---------- */
const NET_WHY = {
  offline: 'The meeting service could not be reached. Check your internet connection and try again.', unsupported: 'This browser cannot connect to other players. Try a current Chrome, Edge or Firefox.', noroom: 'No open room has that code. Check the letters with your host.', route: 'The room exists, but a direct connection could not be made. One of the two networks may be blocking it.', pw: 'That password is not right.', pwneed: 'This room has a password. Ask your host for it.', full: 'That room is full.', locked: 'The host has locked that room.', banned: 'The host removed you from that room.', version: 'Your copy of the game is a different version from the host’s.', taken: 'That room code is still in use. Wait a moment and try again.', signin: 'Live rooms are not available here. Sign in to claude.ai, and make sure the owner has shared this page with you.', timeout: 'The host did not answer.'
};
const COLS = [['Yellow', '#d9a520'], ['Red', '#b8392b'], ['Blue', '#3f74b0'], ['Green', '#4f8a4a'], ['White', '#cfcabb'], ['Orange', '#cf6a24'], ['Violet', '#8460a8'], ['Teal', '#3a9a94']];
/* smooth playback of positions that arrive in bursts */
class Track {
  constructor() { this.b = []; this.off = null; }
  push(t, x, z, yaw, snap) { const n = performance.now(), o = n - t; this.off = this.off === null || o < this.off ? o : this.off + Math.min(0.6, (o - this.off) * 0.02); const l = this.b[this.b.length - 1]; if (l && t <= l[0]) { if (l[0] - t > 3000) { this.b = []; this.off = o; } else return; } if (snap || (l && dist2(l[1], l[2], x, z) > 4)) this.b = []; this.b.push([t, x, z, yaw]); if (this.b.length > 24) this.b.shift(); }
  at(o) { const b = this.b; if (!b.length) return false; const t = performance.now() - this.off - (Net.link?.delay ?? 100); while (b.length > 2 && b[1][0] <= t) b.shift(); const p = b[0], q = b[1]; if (!q || t <= p[0]) { o.ax = p[1]; o.az = p[2]; o.ayaw = p[3]; return true; } const k = Math.min(1.35, (t - p[0]) / (q[0] - p[0])); o.ax = lerp(p[1], q[1], k); o.az = lerp(p[2], q[2], k); o.ayaw = p[3] + angDiff(p[3], q[3]) * Math.min(1, k); return true; }
}

const Net = {
  on: false, host: false, me: 1, code: '', pw: '', link: null, players: new Map(), epoch: 0, playing: false, state: 'off', banned: new Set(), queue: [], parts: new Map(), sendT: 0, seq: 0, chat: [], opts: null, slots: {},
  freshOpts: () => ({ locked: false, max: 6, radio: true, ears: true, mimic: true, bday: false, story: false }),
  get inClaude() { return typeof window.claude?.use === 'function'; },
  cb() { const L = {}; return Object.assign(L, { msg: (p, s, f) => L.link === this.link && this.raw(p, s, f), gone: p => L.link === this.link && this.gone(p), fail: () => L.link === this.link && this.lostLink(), call: c => Vox.incoming(c), voice: (p, d) => Vox.packet(this.byPeer(p), d) }); },
  /* a random mark for this browser, so a removed guest cannot simply walk back in */
  pid() { let v = Store.get('pid', ''); if (!v) { v = newToken(); Store.set('pid', v); } return v; },
  newLink() { this.link?.close(); const cb = this.cb(), l = this.inClaude ? new RoomLink(cb) : new RtcLink(cb); cb.link = l; this.link = l; this.parts.clear(); return l; },
  self(id, name, col, token) { const p = G.p; Object.assign(p, { id, name, col, token, on: true, life: 0, ping: 0, isMe: true, peer: this.link.me, x: p.x, z: p.z }); this.me = id; this.players.set(id, p); },
  byPeer(peer) { for (const P of this.players.values()) if (P.peer === peer && !P.isMe) return P; return null; },
  others() { return [...this.players.values()].filter(P => !P.isMe && P.on); },
  invite() { const u = this.inClaude ? 'https://claude.ai/artifact/CWfwLDbgnR1VrzzZ7TJZAb' : /^https?:$/.test(location.protocol) ? location.href.split('#')[0] : ''; return u ? `${u}#join-${this.code}` : ''; },
  inviteText() { const l = this.invite(); return `Come to my Panic Party.\n${l ? 'Open: ' + l : 'Open your copy of the game and choose “Play with friends”.'}\nRoom code: ${this.code}${this.pw ? '\nThe room has a password. Ask me for it.' : ''}`; },

  async create(name, col, pw, reopen) {
    this.stop(true); this.state = 'opening'; const l = this.newLink(); this.host = true; this.pw = pw || ''; this.opts = reopen?.opts || this.freshOpts(); this.code = reopen?.code || newCode(); this.slots = reopen?.slots || {}; this.epoch = reopen ? (reopen.epoch || 0) + 1 : 1;
    try { for (let i = 0; ; i++) { try { await l.host(this.code, this.pw, !!reopen); break; } catch (e) { if (e.why === 'taken' && !reopen && i < 4) { this.code = newCode(); continue; } throw e; } } } catch (e) { if (l === this.link) this.stop(true); throw e; }
    if (l !== this.link) return; this.on = true; this.state = 'live'; this.players = new Map(); this.self(1, name, col, reopen?.token || newToken()); this.playing = false; this.nextId = Math.max(2, ...Object.values(this.slots).map(s => s.id + 1)); Clock.start(); this.keepHost(); this.roster();
    if (reopen?.save && reopen.playing) this.restore(reopen.save); else UI.lobby();
  },
  async join(code, pw, name, col, token) {
    this.stop(true); this.state = 'joining'; this.code = code; this.pw = pw || ''; this.want = { name, col, token }; await this.connect();
  },
  async connect() {
    const l = this.newLink(); this.host = false; const w = this.want; try { await l.join(this.code, this.pw); if (l !== this.link) return; const a = await new Promise((ok, no) => { this.answer = ok; this.tell('*', { t: 'hello', v: NETV, name: w.name, col: w.col, pw: this.pw, token: w.token, pid: this.pid() }); setTimeout(() => no(new NetError('timeout')), 12000); }); this.answer = null; if (a.t !== 'welcome') throw new NetError(a.why); this.welcome(a); } catch (e) { if (l === this.link) { this.link = null; l.close(); if (this.state === 'joining') this.stop(true); } throw e; }
  },
  welcome(a) {
    this.on = true; this.state = 'live'; this.want.token = a.token; this.lastHost = performance.now(); for (const P of this.players.values()) P.av?.dispose(); this.players = new Map(); this.opts = this.freshOpts(); this.self(a.id, a.name, a.col, a.token); this.queue = []; this.epoch = -1; Clock.start(); Store.set('lastroom', { code: this.code, name: a.name, col: a.col, token: a.token, at: Date.now() }); this.playing = a.playing; if (!a.playing) { if (G.state !== 'menu') { G.stopLoops(); G.toMenu(); } UI.lobby(); } UI.lost(false);
  },
  /* leaving for good */
  leave(quiet) { if (this.on || this.state === 'lost') { this.tell('*', { t: 'bye' }); if (!this.host) Store.del('lastroom'); else Store.del('hostroom'); } this.stop(); if (!quiet) { G.stopLoops(); G.toMenu(); } },
  stop(quiet) { const l = this.link; this.link = null; this.on = false; this.host = false; this.playing = false; this.state = 'off'; clearTimeout(this.retryT); l?.close(); for (const P of this.players.values()) if (!P.isMe) P.av?.dispose(); this.players = new Map(); this.queue = []; this.chat = []; this.banned = new Set(); Object.assign(G.p, { life: 0, isMe: true, on: true }); Vox.hangup(); Clock.stop(); UI.lost(false); UI.clear(); G.ctx = null; },

  /* ---- wire ---- */
  tell(to, m) { if (!this.link) return; const s = JSON.stringify(m), n = this.link.max; if (s.length <= n) return this.link.send(to, '0' + s); for (let i = 0; i < s.length; i += n) this.link.send(to, (i + n >= s.length ? '2' : '1') + s.slice(i, i + n)); },
  raw(peer, s, fast) {
    if (typeof s !== 'string' || !s) return; const k = s[0]; let m; if (k === '0') m = s.slice(1); else { const b = (this.parts.get(peer) || '') + s.slice(1); if (b.length > 600000) return this.parts.delete(peer); if (k === '1') return this.parts.set(peer, b); this.parts.delete(peer); m = b; }
    try { m = JSON.parse(m); } catch (e) { return; } if (!m || typeof m !== 'object') return; try { this.host ? this.fromClient(peer, m) : this.fromHost(m); } catch (e) { console.warn('Message ignored', m.t, e); }
  },
  fromClient(peer, m) {
    if (m.t === 'hello') return this.admit(peer, m); const P = this.byPeer(peer); if (!P || !P.on) return; P.seen = performance.now();
    switch (m.t) {
      case 'c': this.readState(P, m); break;
      case 'act': if (m.e === this.epoch) this.later(() => this.commit(P, m.n, m.a)); break;
      case 'hear': if (m.e === this.epoch && G.state === 'play') G.hearAll(num(m.x, -9, 500), num(m.z, -9, 500), num(m.r, 0, 40), m.s === 'event' ? 'event' : 'player', P); break;
      case 'me': Object.assign(P, { hp: num(m.hp, 0, 3), bat: num(m.bat, 0, 1), supply: { battery: num(m.s?.[0], 0, 99), bottle: num(m.s?.[1], 0, 99), sedative: num(m.s?.[2], 0, 99), ...(Number.isFinite(m.s?.[3]) ? { banana: num(m.s[3], 0, 99), cushion: num(m.s[4], 0, 99), jackbox: num(m.s[5], 0, 99) } : {}) } }); this.slots[P.token] = this.slot(P); break;
      case 'chat': this.say(P, m.x); break;
      case 'po': if (m.at > 0) P.ping = Math.round(Math.max(0, performance.now() - num(m.at, 0, 1e12))); break;
      case 'resync': this.sendFix(peer); break;
      case 'bye': this.gone(peer, true); break;
    }
  },
  fromHost(m) {
    this.lastHost = performance.now();
    switch (m.t) {
      case 'welcome': case 'no': this.answer?.(m); break;
      case 's': this.readSnap(m); break;
      case 'pi': this.tell('*', { t: 'po', at: m.at }); break;
      case 'ros': this.readRoster(m); break;
      case 'chat': this.showChat(m); break;
      case 'kick': this.kicked = true; this.leave(true); G.stopLoops(); G.toMenu(); UI.open('The host removed you from the room.', true); break;
      case 'bye': Store.del('lastroom'); this.stop(); G.stopLoops(); G.toMenu(); UI.open('The host closed the room. Your copy of the shared save is kept, so any of you can host the rest of the night.', true); break;
      case 'sav': Store.set('coop', m.s); break;
      default: this.later(() => this.ordered(m));
    }
  },
  ordered(m) {
    if (m.t === 'load') { this.epoch = m.e; this.playing = true; this.applyLoad(m); return; } if (m.t === 'lobby') { this.playing = false; if (G.state !== 'menu') { G.stopLoops(); G.toMenu(); } UI.lobby(); return; } if (m.e !== this.epoch) return;
    switch (m.t) {
      case 'do': this.run(this.players.get(m.w), m.n, m.a); break;
      case 'seize': this.seized(m); break;
      case 'toast': G.toast(String(m.x)); break;
      case 'cd': UI.countdown(m); break;
      case 'chk': { const f = Object.keys(G.flags).length !== m.f || this.doors() !== m.d; this.bad = f ? (this.bad || 0) + 1 : 0; if (this.bad > 1) { this.bad = 0; this.tell('*', { t: 'resync' }); } break; }
      case 'fix': G.flags = G.world.flags = m.f; G.inv = m.i; if (m.st) G.stats = Object.assign(m.st, { time: G.stats.time }); if (G.lv >= 5 && m.tr) { for (const t of [...G.traps]) G.dropTrap(t); for (const [id, k, x, z, by] of m.tr) if (Object.hasOwn(PRANKS, k)) G.layTrap({ id, k, x, z, by, at: 0 }); G.trapN = m.tn; } if (m.o) G.objective(m.o); for (const i of G.world.items) if (i.take && G.has(i.id)) { i.on = false; i.m.visible = false; } G.world.doors.forEach((d, i) => { const v = +m.d[i]; if (d.open !== !!(v & 1)) G.world.setDoor(d, !!(v & 1)); d.locked = !!(v & 2); }); break;
    }
  },
  /* ordered messages wait while an area is loading */
  ready() { return ['play', 'dead', 'end', 'menu'].includes(G.state); },
  later(f) { if (this.queue.length || !this.ready()) this.queue.push(f); else f(); },
  doors() { return G.world.doors.map(d => (d.open ? 1 : 0) + (d.locked ? 2 : 0)).join(''); },

  /* ---- people ---- */
  admit(peer, m) {
    const no = why => { this.tell(peer, { t: 'no', why }); this.link.drop(peer); }; if (this.byPeer(peer)?.on) return; const tok = typeof m.token === 'string' ? m.token : '', live = [...this.players.values()].filter(P => P.on), held = [...this.players.values()].find(P => !P.isMe && P.token === tok && tok), back = tok && this.slots[tok] && !(held && held.on && performance.now() - held.seen < 2500);
    if (m.v !== NETV) return no('version'); const pid = cleanText(m.pid, 30); if ((tok && this.banned.has(tok)) || (pid && this.banned.has(pid))) return no('banned'); if (!back) { if (this.opts.locked) return no('locked'); if (this.pw && m.pw !== this.pw) return no(m.pw ? 'pw' : 'pwneed'); } if (live.filter(P => P !== held).length >= this.opts.max) return no('full');
    const token = back ? tok : newToken(), s = back ? this.slots[tok] : null; if (held && back && held.on) this.gone(held.peer, false, true); let name = cleanText(m.name, 16) || 'Visitor'; const names = live.filter(P => P !== held).map(P => P.name); for (let i = 2, b = name; names.includes(name); i++) name = `${b.slice(0, 13)} ${i}`; const used = live.filter(P => P !== held).map(P => P.col); let col = num(m.col | 0, 0, COLS.length - 1); if (used.includes(col)) col = COLS.findIndex((c, i) => !used.includes(i));
    let P = held && back ? held : { id: s?.id ?? this.nextId++, x: 0, z: 0, yaw: 0, pitch: 0, vx: 0, vz: 0, tr: new Track() }; Object.assign(P, { name, col, token, pid, peer, on: true, life: 0, hp: s?.hp || G.diff.hp, bat: s?.bat ?? 1, supply: s?.supply || { battery: 1, bottle: 1, sedative: 1 }, seen: performance.now(), ping: 0, imm: 6, busy: true, wait: true, tr: new Track(), hiding: null }); this.players.set(P.id, P); this.slots[token] = this.slot(P);
    this.tell(peer, { t: 'welcome', id: P.id, token, name, col, playing: this.playing }); this.roster(); this.note(back ? `${name} is back.` : `${name} has joined.`);
    if (this.playing) this.later(() => { if (!this.playing) return; const at = back && s.e === this.epoch && s.x ? s : this.beside(P); this.sendLoad(P, Object.assign({}, P, { x: at.x, z: at.z, yaw: at.yaw || 0, hp: Math.max(1, P.hp) })); }); Snd.play('ui_click');
  },
  beside(P) { const q = G.team().find(a => a !== P) || G.p, f = G.world.free(q.x, q.z); return f ? { x: f[0] + 0.5, z: f[1] + 0.5, yaw: q.yaw } : { x: q.x, z: q.z, yaw: q.yaw }; },
  slot(P) { return { id: P.id, name: P.name, hp: P.hp, bat: P.bat, supply: P.supply, x: r2(P.x), z: r2(P.z), yaw: r2(P.yaw), life: P.life, e: this.epoch }; },
  gone(peer, left, silent) {
    if (!this.on) return; if (!this.host) { if (peer === this.link.hostPeer) this.lostLink(); return; } const P = this.byPeer(peer); if (!P || !P.on) return; P.on = false; P.hiding = null; P.av?.dispose(); P.av = null; Vox.drop(P); if (silent) return; if (left) { delete this.slots[P.token]; this.players.delete(P.id); } this.roster(); this.note(left ? `${P.name} has left.` : `${P.name} lost the connection. Their place is kept.`);
  },
  kick(id) { const P = this.players.get(id); if (!this.host || !P || P.isMe) return; this.tell(P.peer, { t: 'kick' }); this.banned.add(P.token); if (P.pid) this.banned.add(P.pid); const peer = P.peer; this.gone(peer, false, true); delete this.slots[P.token]; this.players.delete(id); this.link.drop(peer); this.roster(); this.note(`${P.name} was removed by the host.`); },
  roster() { if (!this.host) return; this.tell('*', { t: 'ros', o: this.opts, pw: !!this.pw, p: [...this.players.values()].map(P => [P.id, P.name, P.col, P.on ? 1 : 0, P.ping | 0, P.isMe ? this.link.me : P.peer, P.hp ?? 0]) }); this.keepHost(); UI.people(); Vox.sync(); },
  readRoster(m) { if (!this.on) return;
    this.opts = Object.assign(this.freshOpts(), m.o); this.hasPw = !!m.pw; const ids = new Set(); for (const a of m.p || []) { const [id, name, col, on, ping, peer, hp] = a; ids.add(id); let P = this.players.get(id); if (id === this.me) { Object.assign(P, { ping }); continue; } if (!P) { P = { id, x: 0, z: 0, yaw: 0, pitch: 0, vx: 0, vz: 0, life: 0, tr: new Track() }; this.players.set(id, P); } Object.assign(P, { name: cleanText(name, 20), col: num(col | 0, 0, COLS.length - 1), on: !!on, ping, peer, isHost: id === 1 }); if (P.life === undefined) P.life = 0; P.hp = hp; if (!on) { P.av?.dispose(); P.av = null; Vox.drop(P); } }
    for (const [id, P] of [...this.players]) if (!ids.has(id) && id !== this.me) { P.av?.dispose(); Vox.drop(P); this.players.delete(id); } UI.people(); Vox.sync();
  },
  setOpt(k, v) { if (!this.host) return; if (k === 'pw') { this.pw = v; } else this.opts[k] = v; this.roster(); },

  /* ---- chat ---- */
  sendChat(x) { x = cleanText(x, 200); if (!x) return; if (this.host) this.say(G.p, x); else this.tell('*', { t: 'chat', x }); },
  say(P, x) { x = cleanText(x, 200); const n = performance.now(); if (!x || (P.chatT = (P.chatT || []).filter(t => n - t < 6000)).length > 7) return; P.chatT.push(n); const m = { t: 'chat', w: P.name, c: P.col, x }; this.tell('*', m); this.showChat(m); },
  note(x) { const m = { t: 'chat', x }; this.tell('*', m); this.showChat(m); },
  showChat(m) { this.chat.push({ w: m.w ? cleanText(m.w, 20) : '', c: num(m.c | 0, 0, COLS.length - 1), x: cleanText(m.x, 240), at: performance.now() }); if (this.chat.length > 80) this.chat.shift(); UI.chat(); },

  /* ---- shared events: the host puts them in order, then everyone runs the same one ---- */
  act(n, a) { if (this.host) this.commit(G.p, n, a); else this.tell('*', { t: 'act', e: this.epoch, n, a }); },
  commit(P, n, a) { if (!(Object.hasOwn(ACT, n) || Object.hasOwn(HOSTACT, n)) || !Array.isArray(a) || !P) return; if (G.state !== 'play' && !['wipe'].includes(n)) return; if (P !== G.p && HOST_ONLY.has(n)) return; if (CHECK[n] && !CHECK[n](P, ...a)) return; if (HOSTACT[n]) return HOSTACT[n](P, ...a); this.tell('*', { t: 'do', e: this.epoch, w: P.id, n, a }); this.run(P, n, a); },
  run(P, n, a) { if (!Object.hasOwn(ACT, n)) return; const was = G.ctx; P = P || { id: 0, x: 0, z: 0, name: 'Someone' }; const mine = P === G.p; G.ctx = { P, mine, close: mine || dist2(P.x, P.z, G.p.x, G.p.z) < 12, x: P.x, z: P.z }; try { ACT[n].apply(G, a); } finally { G.ctx = was; } },

  /* ---- world and saves ---- */
  pack() { return { lv: G.lv, seed: G.seed, diff: G.diffId, party: G.party, flags: G.flags, inv: G.inv, notes: G.notes, obj: G.obj, stats: G.stats, learn: G.learn }; },
  sendLoad(P, you, extra) { P.wait = true; P.imm = 6; P.life = 0; P.hiding = null; P.tr = new Track(); this.tell(P.peer, Object.assign({ t: 'load', e: this.epoch, w: this.pack(), you: you ? { x: r2(you.x), z: r2(you.z), yaw: r2(you.yaw), hp: you.hp, bat: you.bat, supply: you.supply } : null }, extra)); },
  applyLoad(m) {
    const w = m.w, p = G.p, y = m.you; if (!LEVELS[w.lv] || !DIFF[w.diff]) return; Object.assign(G, { seed: w.seed, diffId: w.diff, diff: DIFF[w.diff], party: w.party, flags: w.flags, inv: w.inv, notes: w.notes, stats: w.stats, learn: w.learn }); p.life = 0; if (y) { p.hp = y.hp; p.bat = y.bat; G.supply = y.supply; } if (m.intro) return G.coopIntro(w.lv); G.load(w.lv, y && y.x !== undefined && !m.fresh ? { x: y.x, z: y.z, yaw: y.yaw, obj: w.obj } : undefined);
  },
  startNight(diff) {
    G.diffId = diff; G.diff = DIFF[diff]; G.seed = (Math.random() * 1e9) | 0; G.flags = {}; G.inv = {}; G.notes = []; G.stats = { time: 0, deaths: 0, hides: 0, notes: 0 }; G.learn = { hides: {}, rooms: {} }; G.obj = ''; for (const P of this.players.values()) Object.assign(P, { hp: G.diff.hp, bat: 1, life: 0, supply: { battery: 1, bottle: 1, sedative: 1 } }); G.supply = G.p.supply; this.level(this.opts.story ? 0 : this.opts.bday ? 5 : 6, true);
  },
  /* move everyone to an area */
  level(n, intro) { this.playing = true; this.epoch++; this.cd = null; G.lv = n; G.party = [...this.players.values()].filter(P => P.on).length; for (const P of this.players.values()) { if (P.life) P.hp = 1; P.life = 0; P.hp = Math.max(1, P.hp || 1); if (!P.isMe && P.on) this.sendLoad(P, P, { fresh: true, intro: !!intro }); } if (intro) G.coopIntro(n); else G.load(n); this.keepHost(); },
  snap() { G.p.supply = G.supply; const pl = {}; for (const P of this.players.values()) this.slots[P.token] = this.slot(P); Object.assign(pl, this.slots); return { v: 1, w: JSON.parse(JSON.stringify(this.pack())), pl, at: Date.now() }; },
  save() { if (!this.host || G.state !== 'play' && G.state !== 'load') return; const s = this.snap(); Store.set('coop', s); this.tell('*', { t: 'sav', s }); this.keepHost(); },
  restore(s) {
    if (!s || !LEVELS[s.w?.lv] || !DIFF[s.w.diff]) return false; const w = JSON.parse(JSON.stringify(s.w)); this.playing = true; this.epoch++; this.cd = null; const deaths = Math.max(w.stats.deaths, G.stats?.deaths || 0); Object.assign(G, { lv: w.lv, seed: w.seed, diffId: w.diff, diff: DIFF[w.diff], party: w.party, flags: w.flags, inv: w.inv, notes: w.notes, stats: w.stats, learn: w.learn, obj: w.obj }); G.stats.deaths = deaths;
    const slots = Object.entries(s.pl || {}), any = slots.map(x => x[1]).find(d => d.x) || {}; for (const P of this.players.values()) { const d = s.pl[P.token] || slots.map(x => x[1]).find(q => q.name === P.name) || { x: any.x, z: any.z, yaw: any.yaw, hp: G.diff.hp, bat: 1, supply: { battery: 1, bottle: 1, sedative: 1 } }; Object.assign(P, { hp: Math.max(1, d.hp || 1), bat: Math.max(0.25, d.bat ?? 1), supply: Object.assign({}, d.supply), life: 0 }); const at = { x: d.x || any.x, z: d.z || any.z, yaw: d.yaw || 0, hp: P.hp, bat: P.bat, supply: P.supply }; if (P.isMe) { G.supply = P.supply; this.my = at; } else if (P.on) this.sendLoad(P, at); }
    G.load(w.lv, Object.assign({ obj: w.obj }, this.my)); return true;
  },
  /* enough to reopen the same room after the host's page closes */
  keepHost() { if (!this.host || !this.on) return; const ok = this.playing && G.state === 'play', old = Store.get('hostroom', {}); Store.set('hostroom', { code: this.code, pw: this.pw, opts: this.opts, slots: this.slots, token: G.p.token, name: G.p.name, col: G.p.col, epoch: this.epoch, playing: this.playing, save: ok ? this.snap() : old.code === this.code && this.playing ? old.save : null, at: Date.now() }); },

  /* ---- positions, fifteen times a second ---- */
  bits(p) { return (p.crouch ? 1 : 0) | (p.run ? 2 : 0) | (p.lampOn ? 4 : 0) | (p.holding ? 8 : 0) | (G.dying || G.immune > 0 || G.cine || G.state !== 'play' ? 16 : 0) | (Vox.talking ? 32 : 0) | (G.reviving ? 64 : 0) | (UI.typing ? 128 : 0); },
  row(P) { return [P.id, r2(P.x), r2(P.z), r2(P.yaw % TAU), r2(P.pitch), P.isMe ? this.bits(P) : P.bits | 0, P.hiding ? G.world.hides.indexOf(P.hiding.h) : -1, P.life | 0, P.hp | 0]; },
  readBits(P, b) { P.bits = b; P.crouch = !!(b & 1); P.run = !!(b & 2); P.lampOn = !!(b & 4); P.holding = !!(b & 8); P.busy = !!(b & 16); P.talk = !!(b & 32); P.helping = !!(b & 64); P.typing = !!(b & 128); },
  readState(P, m) {
    if (m.e !== this.epoch || G.state !== 'play' || !Array.isArray(m.p)) return; if (P.q !== undefined && m.q <= P.q && P.q - m.q < 1000) return; P.q = m.q; const [, x, z, yaw, pitch, bits, hide, life, hp] = m.p, now = performance.now(), dt = clamp((now - (P.at || now)) / 1000, 0.03, 0.5); P.at = now; const nx = num(x, 0, 500, P.x), nz = num(z, 0, 500, P.z); if (!P.wait) { P.vx = lerp(P.vx, (nx - P.x) / dt, 0.4); P.vz = lerp(P.vz, (nz - P.z) / dt, 0.4); } else { P.vx = P.vz = 0; } const first = P.wait; P.wait = false; P.x = nx; P.z = nz; P.yaw = num(yaw, -9, 9); P.pitch = num(pitch, -2, 2); this.readBits(P, bits | 0); P.life = num(life | 0, 0, 2); P.hp = num(hp, 0, 3); P.tr.push(num(m.at, 0, 1e12), nx, nz, P.yaw, first); if (first) this.sendFix(P.peer);
    const h = G.world.hides[hide]; if (h && P.hiding?.h !== h) { P.hiding = { h, out: h.out, at: G.time }; G.learn.hides[h.type] = (G.learn.hides[h.type] || 0) + 1; } else if (!h) P.hiding = null; if (m.n > 0) G.hearAll(nx, nz, num(m.n, 0, 30), 'player', P); const R = G.world.roomAt(nx, nz); if (R) G.learn.rooms[R.id] = (G.learn.rooms[R.id] || 0) + dt;
  },
  sendFix(peer) { this.tell(peer, { t: 'fix', e: this.epoch, f: G.flags, i: G.inv, d: this.doors(), o: G.obj, tr: (G.traps || []).map(t => [t.id, t.k, t.x, t.z, t.by]), tn: G.trapN, st: G.stats }); },
  readSnap(m) {
    if (m.e !== this.epoch || G.state !== 'play') return; if (this.sq !== undefined && m.q <= this.sq && this.sq - m.q < 1000) return; this.sq = m.q;
    for (const s of m.p) { const P = this.players.get(s[0]); if (!P || P.isMe) continue; [, P.x, P.z, P.yaw, P.pitch] = s; this.readBits(P, s[5]); const h = G.world.hides[s[6]]; if (h) { if (P.hiding?.h !== h) P.hiding = { h, out: h.out }; } else P.hiding = null; P.life = s[7]; P.hp = s[8]; P.tr.push(m.at, P.x, P.z, P.yaw); }
    for (const s of m.m) { if (KINDS[s[0]]) G.monster(s[0]).net(s, m.at); }
  },
  noise(r) { this.loud = Math.max(this.loud || 0, r); },
  tick(dt) {
    if (!this.on) return; const now = performance.now(); if (this.ready()) while (this.queue.length && this.ready()) { const f = this.queue.shift(); try { f(); } catch (e) { console.warn('Shared event failed', e); } }
    if (!this.host) { if (this.state === 'live' && now - this.lastHost > 12000) this.lostLink(); } else for (const P of this.others()) if (now - P.seen > (P.wait ? 30000 : 13000)) { const peer = P.peer; this.gone(peer); this.link.drop(peer); }
    if (!this.on || this.state !== 'live') return;
    this.pingT = (this.pingT || 0) - dt; if (this.pingT <= 0) { this.pingT = 2; if (this.host) { this.tell('*', { t: 'pi', at: Math.round(now) }); this.roster(); } }
    if (G.state !== 'play') { this.meT = 0; if (this.host || now - (this.idleT || 0) < 1500) return; this.idleT = now; this.tell('*', { t: 'po', at: 0 }); return; }
    this.sendT -= dt; if (this.sendT <= 0) { this.sendT = Math.max(0, this.sendT + 1 / 15); const at = Math.round(now); if (this.host) this.link.fast('*', '0' + JSON.stringify({ t: 's', e: this.epoch, q: ++this.seq, at, p: [...this.players.values()].filter(P => P.on && !P.wait).map(P => this.row(P)), m: Object.values(G.M).map(m => m.pack()) })); else { this.link.fast(this.link.hostPeer, '0' + JSON.stringify({ t: 'c', e: this.epoch, q: ++this.seq, at, n: r2(this.loud || 0), p: this.row(G.p) })); this.loud = 0; } }
    this.meT = (this.meT || 0) - dt; if (this.meT <= 0) { this.meT = 1; if (!this.host) this.tell('*', { t: 'me', hp: G.p.hp, bat: r2(G.p.bat), s: [G.supply.battery, G.supply.bottle, G.supply.sedative, G.supply.banana, G.supply.cushion, G.supply.jackbox] }); }
    if (this.host) { this.chkT = (this.chkT || 0) - dt; if (this.chkT <= 0) { this.chkT = 3; this.tell('*', { t: 'chk', e: this.epoch, f: Object.keys(G.flags).length, d: this.doors() }); this.keepHost(); } this.hostTick(dt); }
  },
  hostTick(dt) {
    for (const P of this.others()) { P.imm = Math.max(0, (P.imm || 0) - dt); P.beamT = (P.beamT || 0) - dt; if (P.lampOn && P.beamT <= 0) { P.beamT = 0.2; const dx = -Math.sin(P.yaw), dz = -Math.cos(P.yaw); let k = 1; while (k < 13 && !G.world.solid(P.x + dx * k, P.z + dz * k)) k += 0.5; P.beam = { x: P.x + dx * (k - 0.6), z: P.z + dz * (k - 0.6) }; } }
    const up = [...this.players.values()].filter(P => P.on && !P.wait && !P.life); this.allDown = !up.length ? (this.allDown || 0) + dt : 0; if (this.allDown > 1.6 && !G.dying) { this.allDown = 0; this.commit(G.p, 'wipe', []); }
    if (this.cd) { this.cd.t -= dt; const L = this.gather(this.cd); if (this.cd.t <= 0 || L.near >= L.all) this.depart(this.cd.n); }
  },
  gather(c) { const a = [...this.players.values()].filter(P => P.on && !P.wait && !P.life); return { all: a.length, near: a.filter(P => dist2(P.x, P.z, c.x, c.z) < 9).length }; },
  askGo(P, n) { if (this.cd || G.leaving) return; const c = { n, x: P.x, z: P.z, t: 20 }, L = this.gather(c); if (L.near >= L.all) return this.depart(n); this.cd = c; const m = { t: 'cd', e: this.epoch, who: P.name, s: 20 }; this.tell('*', m); UI.countdown(m); },
  depart(n) { this.cd = null; this.commit(G.p, 'depart', []); G.later(1.4, () => this.level(n)); },

  /* ---- losing and finding each other ---- */
  lostLink() {
    if (!this.on || this.host || this.state === 'lost') { if (this.host && this.on) { UI.toastAll('The live room closed. Reopen it from the menu.'); this.keepHost(); this.stop(); G.stopLoops(); G.toMenu(); } return; }
    this.state = 'lost'; this.on = true; const l = this.link; this.link = null; l?.close(); Vox.hangup(); this.tries = 0; this.lostAt = Date.now(); this.want = this.want || {}; this.want.token = G.p.token; UI.lost(true, 'Trying to reconnect'); this.again(400);
  },
  again(ms) { clearTimeout(this.retryT); this.retryT = setTimeout(async () => { if (this.state !== 'lost' || this.trying) return; this.trying = true; UI.lost(true, `Reconnecting, attempt ${++this.tries}`); try { await this.connect(); this.trying = false; } catch (e) { this.trying = false; if (this.state !== 'lost') return; if (['banned', 'version', 'locked', 'pw', 'pwneed'].includes(e.why)) { this.stop(); G.stopLoops(); G.toMenu(); UI.open(NET_WHY[e.why], true); return; } const s = (Date.now() - this.lostAt) / 1000; if (s > 300) return UI.lost(true, 'The room did not come back', true); UI.lost(true, e.why === 'noroom' ? 'Waiting for the host to come back' : 'Still trying to reach the room'); this.again(Math.min(6000, 1500 + this.tries * 600)); } }, ms); }
};

/* Browsers pause animation in hidden tabs. A worker's clock keeps the shared night running when someone looks away. */
const Clock = {
  start() { if (this.w) return; const u = URL.createObjectURL(new Blob(['setInterval(()=>postMessage(0),33)'], { type: 'text/javascript' })); try { this.w = new Worker(u); this.w.onmessage = () => G.pulse(); } catch (e) { this.iv = setInterval(() => G.pulse(), 33); this.w = { terminate: () => clearInterval(this.iv) }; } setTimeout(() => URL.revokeObjectURL(u), 1000); },
  stop() { this.w?.terminate(); this.w = null; }
};
addEventListener('pagehide', () => { if (Net.host && Net.on) Net.keepHost(); });

/* ---------- Voice ---------- */
const Vox = {
  mic: null, talking: false, level: 0, calls: new Map(), key: false, mode: Store.get('micmode', 'ptt'), denied: '',
  get on() { return !!this.mic; },
  init() { if (this.dest) return; const x = Snd.ctx; this.dest = x.createMediaStreamDestination(); this.gate = x.createGain(); this.gate.gain.value = 0; this.gate.connect(this.dest); this.an = x.createAnalyser(); this.an.fftSize = 512; this.buf = new Float32Array(512); this.out = x.createGain(); this.out.gain.value = Store.get('voicevol', 1); this.out.connect(x.destination); },
  async enable() {
    this.init(); Snd.resume(); if (this.mic) return true; if (!navigator.mediaDevices?.getUserMedia) { this.denied = 'This page cannot use a microphone here.'; return false; }
    try { const s = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }); this.mic = s; this.src = Snd.ctx.createMediaStreamSource(s); this.src.connect(this.an); this.src.connect(this.gate); this.denied = ''; s.getTracks()[0].onended = () => this.disable(); return true; } catch (e) { this.denied = e.name === 'NotFoundError' ? 'No microphone was found.' : 'The microphone was not allowed. You can still hear everyone and use text chat.'; return false; }
  },
  disable() { this.src?.disconnect(); this.mic?.getTracks().forEach(t => t.stop()); this.mic = this.src = null; this.talking = false; if (this.gate) this.gate.gain.value = 0; UI.people(); },
  setMode(m) { this.mode = m; Store.set('micmode', m); }, setVol(v) { this.init(); Store.set('voicevol', v); this.out.gain.value = v; },
  tick(dt) {
    if (this.mic) { this.an.getFloatTimeDomainData(this.buf); let s = 0; for (const v of this.buf) s += v * v; this.level = Math.max(Math.sqrt(s / this.buf.length), this.level * 0.9); this.hold = this.level > 0.014 ? 0.45 : Math.max(0, (this.hold || 0) - dt); const open = this.mode === 'open' ? this.hold > 0 : this.key; this.talking = open && (this.mode !== 'open' ? true : this.hold > 0); this.gate.gain.setTargetAtTime(open ? 1 : 0, Snd.ctx.currentTime, 0.015); } else this.talking = false;
    if (!Net.on) return; if (this.talking && Net.link?.kind === 'room') this.record(); const p = G.p, game = G.state === 'play', t = Snd.ctx.currentTime;
    for (const P of Net.players.values()) { const v = P.vx_; if (!v) continue; const mine = P.vol ?? 1; v.vol.gain.setTargetAtTime(P.muted ? 0 : mine, t, 0.03); const apart = game && !P.life && p.life !== 2, d = apart ? dist2(p.x, p.z, P.ax ?? P.x, P.az ?? P.z) : 0; v.flat.gain.setTargetAtTime(apart ? 0 : 0.9, t, 0.05); v.near.gain.setTargetAtTime(apart ? 1.5 : 0, t, 0.05); v.radio.gain.setTargetAtTime(apart && Net.opts?.radio ? sstep(7, 15, d) * 0.55 : 0, t, 0.05); if (apart) { const n = v.pan; n.positionX ? (n.positionX.setTargetAtTime(P.ax ?? P.x, t, 0.03), n.positionY.setTargetAtTime(P.crouch ? 1 : 1.6, t, 0.03), n.positionZ.setTargetAtTime(P.az ?? P.z, t, 0.03)) : n.setPosition(P.ax ?? P.x, 1.6, P.az ?? P.z); v.wall.frequency.setTargetAtTime(Snd.cut({ x: P.ax ?? P.x, z: P.az ?? P.z }), t, 0.1); } }
  },
  /* one friend's voice: from where they stand when close, through a thin radio when far */
  chain(P) { if (P.vx_) return P.vx_; this.init(); const x = Snd.ctx, G1 = () => x.createGain(), v = { vol: G1(), flat: G1(), near: G1(), radio: G1(), wall: x.createBiquadFilter(), pan: x.createPanner(), band: x.createBiquadFilter(), band2: x.createBiquadFilter() }; v.flat.gain.value = v.near.gain.value = v.radio.gain.value = 0; v.pan.panningModel = 'HRTF'; v.pan.distanceModel = 'inverse'; v.pan.refDistance = 2.5; v.pan.rolloffFactor = 1.4; v.wall.type = 'lowpass'; v.band.type = 'highpass'; v.band.frequency.value = 520; v.band2.type = 'lowpass'; v.band2.frequency.value = 2600; v.vol.connect(v.flat).connect(this.out); v.vol.connect(v.wall).connect(v.near).connect(v.pan).connect(this.out); v.vol.connect(v.band).connect(v.band2).connect(v.radio).connect(this.out); return P.vx_ = v; },
  /* browser to browser: each pair holds one call, opened by the lower number */
  sync() { if (!Net.on || Net.link?.kind !== 'direct') return; this.init(); for (const P of Net.others()) if (P.peer && Net.me < P.id && this.calls.get(P.id)?.peer !== P.peer) { this.calls.get(P.id)?.close(); try { this.take(P, Net.link.peer.call(P.peer, this.dest.stream)); } catch (e) { /* tried again with the next list */ } } },
  incoming(c) { const go = n => { const P = Net.byPeer(c.peer); if (!Net.on) return c.close(); if (!P) return n > 0 ? setTimeout(() => go(n - 1), 700) : c.close(); this.init(); c.answer(this.dest.stream); this.take(P, c); }; go(8); },
  take(P, c) { if (!c) return; this.calls.set(P.id, c); const end = () => { if (this.calls.get(P.id) === c) this.calls.delete(P.id); }; c.on('stream', s => { if (P.el?.srcObject === s) return; P.el = P.el || new Audio(); P.el.srcObject = s; P.el.muted = true; P.el.play().catch(() => {}); P.in?.disconnect(); P.in = Snd.ctx.createMediaStreamSource(s); P.in.connect(this.chain(P).vol); }); c.on('close', end); c.on('error', end); },
  drop(P) { this.calls.get(P.id)?.close(); this.calls.delete(P.id); P.in?.disconnect(); P.in = null; if (P.el) P.el.srcObject = null; P.vx_?.vol.disconnect(); P.vx_ = null; },
  hangup() { for (const c of this.calls.values()) c.close(); this.calls.clear(); for (const P of Net.players.values()) if (P.vx_) this.drop(P); },
  /* claude.ai room: small voice packets, telephone quality */
  record() { if (this.sp) return; const x = Snd.ctx, sp = this.sp = x.createScriptProcessor(2048, 1, 1), R = 12000, k = x.sampleRate / R; let acc = [], pos = 0, was = 0; sp.onaudioprocess = e => { const d = e.inputBuffer.getChannelData(0); if (!this.talking) { acc = []; return; } for (; pos < d.length; pos += k) { const i = pos | 0; acc.push(lerp(i ? d[i - 1] : was, d[i], pos - i)); } pos -= d.length; was = d[d.length - 1]; while (acc.length >= 1200) { let s = ''; for (const v of acc.splice(0, 1200)) { const a = Math.min(1, Math.abs(v)); s += String.fromCharCode(128 + Math.sign(v) * Math.round(Math.log1p(255 * a) / Math.log(256) * 127)); } Net.link?.sendVoice?.(btoa(s)).catch(er => { if (er.code === 'not_permitted' && !this.warned) { this.warned = true; G.toast('Voice needs Contributor access to this page. Ask the owner.'); } }); } }; const z = x.createGain(); z.gain.value = 0; this.gate.connect(sp); sp.connect(z); z.connect(x.destination); },
  packet(P, d) { if (!P || typeof d !== 'string' || d.length > 2400) return; const x = Snd.ctx, s = atob(d), b = x.createBuffer(1, s.length, 12000), o = b.getChannelData(0); for (let i = 0; i < s.length; i++) { const v = (s.charCodeAt(i) - 128) / 127; o[i] = Math.sign(v) * (Math.pow(256, Math.abs(v)) - 1) / 255; } const n = x.createBufferSource(); n.buffer = b; n.connect(this.chain(P).vol); const t = x.currentTime; if (!P.vt || P.vt < t + 0.02 || P.vt > t + 0.8) P.vt = t + 0.16; n.start(P.vt); P.vt += b.duration; }
};
