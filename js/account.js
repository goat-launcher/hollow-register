'use strict';
/* ---------- Achievements and unlocks ---------- */
const ACH = {
  isle: ['Expected', 'Reach the sanatorium'], under: ['Below the waterline', 'Reach the flooded undercroft'], arch: ['Next of kin', 'Reach the archive'], reso: ['The last room', 'Reach the Resonator'],
  hunt: ['Not this one', 'Lose a hunter that was chasing you'], wax1: ['Warm wax', 'Find a wax cylinder'], wax5: ['All five', 'Find every wax cylinder in one night'], pages: ['Good listener', 'Read 12 pages in one night'],
  tide: ['Low tide', 'Find the ending “Slack Water”'], silence: ['Quiet at last', 'Find the ending “Silence”'], encore: ['Encore', 'Find the ending “Encore”'], unrecorded: ['Unrecorded', 'Find the ending “The Unrecorded”'],
  clean: ['Clear recording', 'Finish a night without dying'], open: ['Nowhere to hide', 'Finish a night without using a hiding place'], loud: ['Answered loudly', 'Finish on Scream or Silence difficulty'],
  party: ['Best birthday ever', 'Survive the Panic Party'], duo: ['Two sets of footsteps', 'Reach a new area with a friend'], lift: ['Up you get', 'Revive a friend'], choir: ['Choir', 'Finish a night with friends']
};
const TINTS = { clear: ['Clear', 0xffecc8, null], amber: ['Amber', 0xffb866, 'isle'], cold: ['Cold', 0xbcd8ff, 'wax5'], green: ['Sea glass', 0xb4ffcf, 'choir'], red: ['Darkroom', 0xff7a5c, 'loud'] };
const Ach = {
  has(id) { return !!Store.get('ach', {})[id]; },
  give(id) { if (this.has(id) || G.manual === 'quiet') return; const a = Store.get('ach', {}); a[id] = Date.now(); Store.set('ach', a); const t = Object.values(TINTS).find(x => x[2] === id); this.q = (this.q || []).concat([[ACH[id][0], t ? `Unlocked: ${t[0]} lamp glass` : ACH[id][1]]]); if (!this.on) this.next(); },
  next() { const n = this.q.shift(), e = $('ach'); if (!n) { this.on = false; e.classList.remove('on'); return; } this.on = true; e.innerHTML = `<b>${esc(n[0])}</b><span>${esc(n[1])}</span>`; e.classList.add('on'); setTimeout(() => { e.classList.remove('on'); setTimeout(() => this.next(), 500); }, 4200); },
  add(k, n = 1) { const c = Store.get('career', {}), id = Account.device(), m = c[id] = c[id] || {}; m[k] = (m[k] || 0) + n; Store.set('career', c); },
  total(k) { return Object.values(Store.get('career', {})).reduce((a, d) => a + (+d[k] || 0), 0); },
  tint(k) { if (k) Store.set('tint', k); let t = Store.get('tint', 'clear'); if (!TINTS[t] || (TINTS[t][2] && !this.has(TINTS[t][2]))) t = 'clear'; Lights.spot?.color.setHex(TINTS[t][1]); return t; },
  hook() {
    const after = (o, k, f) => { const was = o[k]; o[k] = function (...a) { const r = was.apply(this, a); try { f.call(this, a, r); } catch (e) { console.error(e); } return r; }; };
    after(G, 'load', ([n]) => { const id = ['', 'isle', 'under', 'arch', 'reso'][n]; if (id) this.give(id); if (n && Net.on && G.party > 1) this.give('duo'); });
    after(G, 'set', ([k]) => { if (/^it:c\d$/.test(k)) { this.give('wax1'); if (G.cyls() >= 5) this.give('wax5'); } });
    after(G, 'read', () => { if (G.stats.notes >= 12) this.give('pages'); });
    after(G, 'revive', ([id]) => { if (G.mine() && id !== G.p.id) { this.give('lift'); this.add('revives'); } });
    after(G, 'die', () => this.add('deaths')); after(G, 'toMenu', () => Account.soon(1500));
    after(G, 'newGame', () => this.add('nights')); after(G, 'coopIntro', () => this.add('coopNights'));
    after(Monster.prototype, 'set', function ([s]) { if (this.wasHunt && s !== 'hunt' && ['search', 'patrol', 'roam', 'investigate', 'away'].includes(s) && G.state === 'play' && !G.grab && !G.p.life) { Ach.give('hunt'); Ach.add('escapes'); } this.wasHunt = s === 'hunt'; });
    const end = G.ending; G.ending = function (id, now) { const was = this.state, r = end.call(this, id, now); if (was !== 'end' && this.state === 'end') { const s = this.stats; Ach.give(id); if (!s.deaths) Ach.give('clean'); if (!s.hides) Ach.give('open'); if (['scream', 'silence'].includes(this.diffId)) Ach.give('loud'); if (Net.on && this.party > 1) { Ach.give('choir'); Ach.add('coopEndings'); } Ach.add('finished'); Ach.add('minutes', Math.round(s.time / 60)); } return r; };
    after(Lights, 'attach', () => this.tint()); this.tint(); for (const id of Object.keys(Store.get('endings', {}))) if (ACH[id] && !this.has(id)) { const a = Store.get('ach', {}); a[id] = Date.now(); Store.set('ach', a); }
  }
};

/* ---------- Google account ----------
   Google's own window handles the password; the game never sees it. The game receives a pass that lasts about an hour,
   keeps it in memory only, and uses it for one hidden folder in the player's own Drive that no other app can open. */
const Account = {
  SCOPE: 'openid profile email https://www.googleapis.com/auth/drive.appdata', DRIVE: 'https://www.googleapis.com/drive/v3/files', UP: 'https://www.googleapis.com/upload/drive/v3/files', ME: 'https://openidconnect.googleapis.com/v1/userinfo',
  ONE: ['save', 'coop', 'settings', 'name', 'col', 'tint', 'audio'], ALL: ['endings', 'ach', 'career', 'runs'], ASK: ['save', 'coop'],
  token: null, user: null, busy: false, quiet: false, status: '', bad: false,
  get id() { return (ACCOUNT_CONFIG.googleClientId || '').trim(); }, get known() { return Store.get('acct', null); },
  why() { if (typeof window.claude?.use === 'function') return 'Google sign-in is not available in the claude.ai copy of the game. Your progress there is kept in this browser.'; if (!/^https?:$/.test(location.protocol)) return 'Google sign-in needs the game to be opened from a web address, not straight from a file.'; if (!this.id) return 'setup'; return ''; },
  device() { let d = Store.get('device', ''); if (!d) { d = [...crypto.getRandomValues(new Uint8Array(6))].map(x => x.toString(16).padStart(2, '0')).join(''); Store.set('device', d); } return d; },

  init() {
    this.s = Object.assign({ owner: '', at: {}, base: {} }, Store.get('sync', {})); const set = Store.set.bind(Store), del = Store.del.bind(Store); this.rawSet = set; this.rawDel = del;
    Store.set = (k, v) => { const same = localStorage.getItem('hollow.' + k) === JSON.stringify(v), ok = set(k, v); if (ok && !same) this.touch(k); return ok; }; Store.del = k => { const had = Store.get(k, null) !== null; del(k); if (had) this.touch(k); };
    const sc = Lib.saveConfig.bind(Lib); this.rawAudio = sc; Lib.saveConfig = async c => { const r = await sc(c); this.touch('audio'); return r; };
    for (const k of this.ONE) if (!this.s.at[k] && this.read(k) !== null && (k !== 'audio' || JSON.stringify(Snd.cfg) !== JSON.stringify(freshConfig()))) this.s.at[k] = Store.get(k, {})?.at || 1; this.keep();
    Ach.hook(); this.chip(); if (!this.why()) this.script().catch(() => {}); addEventListener('online', () => this.soon(500)); document.addEventListener('visibilitychange', () => { if (document.hidden && this.dirty) this.sync(); });
    $('account').addEventListener('change', e => { if (e.target.id === 'a-name') { const n = e.target.value.trim().slice(0, 16); e.target.value = n; Store.set('name', n); $('c-name').value = n; this.chip(); } if (e.target.name === 'tint') Ach.tint(e.target.value); });
  },
  keep() { this.rawSet('sync', this.s); },
  touch(k) { if (this.quiet || !(this.ONE.includes(k) || this.ALL.includes(k) || k === 'gfx')) return; this.s.at[k] = Math.max(Date.now(), (this.s.at[k] || 0) + 1) + Math.random(); this.keep(); this.dirty = true; this.soon(4000); },
  soon(ms) { if (!this.token) { if (this.known && this.dirty) this.chip(); return; } clearTimeout(this.tm); this.tm = setTimeout(() => this.sync(), Math.max(ms, (this.lastSync || 0) + 12000 - Date.now())); },
  read(k) { return k === 'audio' ? Snd.cfg : Store.get(k, null); },

  /* ---- signing in ---- */
  script() { return this.sp = this.sp || new Promise((ok, no) => { if (window.google?.accounts?.oauth2) return ok(); const s = document.createElement('script'); s.src = 'https://accounts.google.com/gsi/client'; s.async = true; s.onload = () => ok(); s.onerror = () => { this.sp = null; s.remove(); no(new Error('Could not reach Google. Check your connection and try again.')); }; document.head.append(s); }); },
  pass(prompt) { return new Promise((ok, no) => {
    const state = this.random(), k = this.known, c = google.accounts.oauth2.initTokenClient({ client_id: this.id, scope: this.SCOPE, state, include_granted_scopes: false, login_hint: prompt === '' && k ? k.sub : undefined,
      callback: r => { if (r.error) return no(new Error(r.error === 'access_denied' ? 'You did not give permission, so nothing changed.' : 'Google refused the sign-in: ' + (r.error_description || r.error))); if (r.state !== state) return no(new Error('That sign-in did not come from this window. Try again.')); if (!google.accounts.oauth2.hasGrantedAllScopes(r, 'https://www.googleapis.com/auth/drive.appdata')) return no(new Error('To save your progress, tick the box that lets the game keep its own data in your Google Drive, then sign in again.')); ok(r); },
      error_callback: e => no(new Error(e.type === 'popup_failed_to_open' ? 'The Google window was blocked. Allow pop-ups for this page and try again.' : e.type === 'popup_closed' ? 'The Google window was closed before signing in.' : 'Google sign-in did not finish. Try again.')) }); c.requestAccessToken({ prompt });
  }); },
  random() { return [...crypto.getRandomValues(new Uint8Array(16))].map(x => x.toString(16).padStart(2, '0')).join(''); },
  /* pick: show Google's account list */
  async signIn(pick) {
    if (this.signing) return; this.signing = true; this.note('Waiting for the Google window…'); try {
      if (!window.google?.accounts?.oauth2) { await this.script(); } const r = await this.pass(pick || !this.known ? 'select_account' : ''), hold = { token: r.access_token, until: Date.now() + (+r.expires_in || 3600) * 1000 - 60000 }; const m = await this.call(this.ME, {}, hold.token), me = await m.json(); if (!me.sub) throw new Error('Google did not say which account this is.');
      if (!(await this.own(me))) { this.note(''); return; } this.token = hold; clearTimeout(this.xt); this.xt = setTimeout(() => this.expired(), hold.until - Date.now()); this.user = { sub: String(me.sub), name: String(me.name || 'Player').slice(0, 60), email: String(me.email || ''), picture: /^https:\/\/[a-z0-9-]+\.googleusercontent\.com\//.test(me.picture || '') ? me.picture : '' }; Store.set('acct', { sub: this.user.sub, name: this.user.name, picture: this.user.picture }); if (!Store.get('name', '')) { const n = this.user.name.split(' ')[0].slice(0, 16); Store.set('name', n); $('c-name').value = n; } await this.sync();
    } catch (e) { this.note(e.message, true); } finally { this.signing = false; this.chip(); this.draw(); }
  },
  expired() { this.token = null; this.note('Google signed the game out to stay safe. Reconnect to keep syncing. Your progress is still saved on this computer.', true); this.chip(); this.draw(); },
  /* whose progress is on this computer: each account keeps its own, and never sees another's */
  async own(me) {
    const sub = String(me.sub), cur = this.s.owner; if (cur === sub) return true; if (G.state !== 'menu') throw new Error('Finish or quit the current game before changing accounts.');
    const st = Store.get('stash.' + sub, null); if (cur) { const left = this.unsent(); this.stash(cur); if (!left) this.rawDel('stash.' + cur); this.unstash(sub); return true; }
    const has = Store.get('save', null) || Store.get('coop', null) || Object.keys(Store.get('ach', {})).length; if (has && !st?.left) { const a = await this.ask('Progress on this computer', 'There is progress here that belongs to no account. Add it to ' + esc(me.email || me.name || 'this account') + '?', [['Add it to my account', 'add'], ['Keep it separate', 'apart'], ['Cancel', '']]); if (!a) return false; if (a === 'add') { this.s.owner = sub; this.s.base = {}; this.rawDel('stash.guest'); this.rawDel('stash.' + sub); this.keep(); return true; } }
    this.stash('guest'); this.unstash(sub); return true;
  },
  stash(who) { const d = {}; for (const k of [...this.ONE, ...this.ALL]) d[k] = this.read(k); this.rawSet('stash.' + who, { d, at: this.s.at, base: this.s.base, left: this.unsent() }); },
  unstash(who) { const b = Store.get('stash.' + who, null); this.quiet = true; for (const k of [...this.ONE, ...this.ALL]) this.write(k, b?.d?.[k] ?? null); this.quiet = false; this.s = { owner: who === 'guest' ? '' : who, at: b?.at || {}, base: b?.base || {} }; this.keep(); this.rawDel('stash.' + who); },
  unsent() { return [...this.ONE, ...this.ALL].some(k => (this.s.at[k] || 0) !== (this.s.base[k] || 0)); },
  async signOut() {
    if (G.state !== 'menu') return this.note('Quit to the menu before signing out.', true); if (this.token) await this.sync(); if (this.unsent()) { const a = await this.ask('Not everything is uploaded', 'Some progress has not reached your Google account yet. It will wait on this computer until you sign in here again.', [['Stay signed in', ''], ['Sign out anyway', 'go']]); if (!a) return; }
    const sub = this.s.owner; if (sub) { const left = this.unsent(); this.stash(sub); if (!left) this.rawDel('stash.' + sub); this.unstash('guest'); } this.token = this.user = null; clearTimeout(this.xt); clearTimeout(this.tm); this.rawDel('acct'); this.dirty = false; this.note('Signed out. Your progress is safe in your Google account.'); if (window.google) google.accounts.id?.disableAutoSelect?.(); this.chip(); this.draw(); G.menuState();
  },

  /* ---- Drive ---- */
  async call(url, o = {}, tok = this.token?.token) {
    for (let i = 0; ; i++) { let r; try { r = await fetch(url, Object.assign({}, o, { headers: Object.assign({ Authorization: 'Bearer ' + tok }, o.headers), credentials: 'omit', referrerPolicy: 'no-referrer' })); } catch (e) { if (i < 2) { await new Promise(r => setTimeout(r, 700 << i)); continue; } throw Object.assign(new Error('Could not reach Google. Progress is saved on this computer and will upload later.'), { net: true }); }
      if (r.ok) return r; if (r.status === 401) { this.expired(); throw new Error(this.status); } const t = await r.text().catch(() => ''); if ((r.status === 429 || r.status >= 500 || /rateLimit/i.test(t)) && i < 3) { await new Promise(r => setTimeout(r, 900 * 2 ** i)); continue; }
      throw new Error(/storageQuota/i.test(t) ? 'Your Google storage is full, so progress could not be uploaded.' : /accessNotConfigured|SERVICE_DISABLED/i.test(t) ? 'The Google Drive API is not switched on for this game yet.' : `Google could not save the progress (error ${r.status}).`); }
  },
  async list() { const L = []; let p = ''; do { const j = await (await this.call(`${this.DRIVE}?spaces=appDataFolder&pageSize=1000&fields=nextPageToken,files(id,name,version)${p ? '&pageToken=' + encodeURIComponent(p) : ''}`)).json(); L.push(...(j.files || [])); p = j.nextPageToken; } while (p); return L; },
  async put(name, blob, id) {
    const type = blob.type || 'application/octet-stream', meta = id ? {} : { name, parents: ['appDataFolder'] }, u = this.UP + (id ? '/' + id : ''), method = id ? 'PATCH' : 'POST';
    if (blob.size > 4e6) { const r = await this.call(u + '?uploadType=resumable', { method, headers: { 'Content-Type': 'application/json; charset=UTF-8', 'X-Upload-Content-Type': type }, body: JSON.stringify(meta) }); return (await this.call(r.headers.get('Location'), { method: 'PUT', body: blob })).json(); }
    const b = 'hr' + this.random(), body = new Blob([`--${b}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n--${b}\r\nContent-Type: ${type}\r\n\r\n`, blob, `\r\n--${b}--`]); return (await this.call(u + '?uploadType=multipart&fields=id,version', { method, headers: { 'Content-Type': 'multipart/related; boundary=' + b }, body })).json();
  },

  /* ---- keeping both sides the same ---- */
  async sync(again) {
    if (!this.token || (this.busy && !again)) { if (this.busy) this.more = true; return; } this.busy = true; this.more = false; this.note('Syncing…'); try {
      const files = await this.list(), ds = files.filter(f => f.name === 'profile.json').sort((a, b) => (a.id < b.id ? -1 : 1)); let doc = null; for (const f of ds) { let j; try { j = await (await this.call(`${this.DRIVE}/${f.id}?alt=media`)).json(); } catch (e) { if (e instanceof SyntaxError) throw new Error('The copy in your Google account could not be read, so nothing was changed on either side.'); throw e; } if (!j || j.game !== 'hollow-register') throw new Error('The copy in your Google account could not be read, so nothing was changed on either side.'); doc = doc ? this.join(doc, j) : j; }
      if (doc && doc.v > 1) throw new Error('Your account was last used by a newer version of the game. Update this copy to sync.'); doc = doc || { game: 'hollow-register', v: 1, made: Date.now(), at: {}, d: {} }; const at0 = Object.assign({}, this.s.at), m = await this.merge(doc, files);
      if (m.out || !ds.length || ds.length > 1) { if (ds[0]) { const n = await (await this.call(`${this.DRIVE}/${ds[0].id}?fields=version`)).json(); if (n.version !== ds[0].version) { if ((this.tries = (this.tries || 0) + 1) < 4) return await this.sync(true); throw new Error('Another device is saving at the same moment. Trying again shortly.'); } } doc.saved = Date.now(); doc.by = this.device(); await this.put('profile.json', new Blob([JSON.stringify(doc)], { type: 'application/json' }), ds[0]?.id); for (const f of ds.slice(1)) await this.call(`${this.DRIVE}/${f.id}`, { method: 'DELETE' }); }
      this.tries = 0; for (const k of [...this.ONE, ...this.ALL]) if (!m.hold.includes(k)) this.s.base[k] = m.took[k] ?? at0[k] ?? 0; for (const k in m.took) if (this.s.at[k] === at0[k]) this.s.at[k] = m.took[k]; this.keep(); this.dirty = this.unsent(); this.lastSync = Date.now(); this.rawSet('synced', this.lastSync); this.made = doc.made; this.note(m.clash.length ? 'Two versions of your game need your choice.' : 'Everything is saved to your Google account.'); if (m.clash.length && G.state === 'menu') setTimeout(() => this.clash(m.clash, doc)); else if (this.dirty && !m.hold.length) this.more = true;
    } catch (e) { this.note(e.message, true); if (this.token) { clearTimeout(this.tm); this.tm = setTimeout(() => this.sync(), 45000); } } finally { if (!again) { this.busy = false; this.chip(); this.draw(); if (this.more) this.soon(1500); } }
  },
  join(a, b) { for (const k of this.ONE) if ((b.at[k] || 0) > (a.at[k] || 0)) { a.at[k] = b.at[k]; a.d[k] = b.d[k]; } for (const k of this.ALL) a.d[k] = this.both(k, a.d[k], b.d[k]); a.d.gfx = Object.assign({}, a.d.gfx, b.d.gfx); return a; },
  both(k, a, b) { if (k === 'runs') return Math.max(+a || 0, +b || 0); const o = Object.assign({}, b, a); if (k === 'ach') for (const i in o) o[i] = Math.min(a?.[i] || Infinity, b?.[i] || Infinity); if (k === 'career') for (const d in o) { o[d] = Object.assign({}, a?.[d], b?.[d]); for (const s in o[d]) o[d][s] = Math.max(+a?.[d]?.[s] || 0, +b?.[d]?.[s] || 0); } return o; },
  sane(k, v) { if (v === null) return true; if (k === 'save') return !!LEVELS[v.lv] && !!DIFF[v.diff] && typeof v.flags === 'object'; if (k === 'coop') return !!LEVELS[v.w?.lv] && !!DIFF[v.w.diff]; if (k === 'name') return typeof v === 'string'; if (k === 'col') return Number.isFinite(v); if (k === 'tint') return !!TINTS[v]; return typeof v === 'object'; },
  /* only one side changed: that side wins. Both changed: settings take the newer, saved games ask. */
  async merge(doc, files) {
    const m = { out: false, took: {}, hold: [], clash: [] }, A = this.s.at, B = this.s.base, playing = G.state !== 'menu';
    for (const k of this.ONE) {
      const R = doc.at[k] || 0, L = A[k] || 0, base = B[k] || 0; if (R === L) continue; const rv = doc.d[k] ?? null, lv = this.read(k), rc = R !== base && this.sane(k, k === 'audio' ? rv?.cfg ?? null : rv), lc = L !== base; let take = rc && !lc;
      if (rc && lc) { if (this.ASK.includes(k)) { if (rv === null) take = false; else if (lv === null) take = true; else if (JSON.stringify(rv) === JSON.stringify(lv)) take = true; else { m.clash.push(k); m.hold.push(k); continue; } } else take = R > L; }
      if (take) { if (playing && (this.ASK.includes(k) || k === 'audio')) { m.hold.push(k); continue; } if (k === 'audio') await this.getAudio(rv, files); this.quiet = true; this.write(k, k === 'audio' ? rv?.cfg : rv); this.quiet = false; m.took[k] = R; }
      else { doc.at[k] = L; doc.d[k] = k === 'audio' ? await this.putAudio(files) : lv; m.out = true; }
    }
    for (const k of this.ALL) { const l = this.read(k), j = this.both(k, l, doc.d[k]), s = JSON.stringify(j); if (s !== JSON.stringify(doc.d[k])) { doc.d[k] = j; m.out = true; } if (s !== JSON.stringify(l)) { this.quiet = true; this.write(k, j); this.quiet = false; } }
    const g = doc.d.gfx = doc.d.gfx || {}, n = Gfx.gpu(), r = g[n], L = A.gfx || 0; if (r && (Gfx.fresh || r.at > L)) { this.quiet = true; this.rawSet('gfx', r.s); const q = Gfx.q, tn = Gfx.texNow; Gfx.init(); Gfx.q = q; Gfx.texNow = tn; Gfx.fresh = false; Gfx.apply('preset'); Perf.show(); this.quiet = false; A.gfx = r.at; } else if (L && (!r || L > r.at)) { g[n] = { at: L, s: Gfx.s }; m.out = true; }
    return m;
  },
  write(k, v) {
    if (k === 'audio') { const c = Lib.merge(v || freshConfig()); this.rawAudio(c).catch(() => {}); Lib.ensure(c).then(() => { Snd.apply(c); if (G.screen === 'settings') G.fillSettings(); }); Snd.cfg = c; return; } if (v === null || v === undefined) this.rawDel(k); else this.rawSet(k, v);
    if (k === 'settings' && v) { for (const q in v) if (q in Settings && typeof v[q] === typeof Settings[q]) Settings[q] = v[q]; G.cam && G.resize(); } if (k === 'name') { $('c-name').value = v || ''; } if (k === 'tint') Ach.tint(); if (['save', 'endings'].includes(k) && G.state === 'menu') G.menuState();
  },
  used(cfg) { return [...new Set(Object.values(cfg?.ev || {}).filter(e => e.src?.[0] === 'f').map(e => e.src.slice(2)))]; },
  async putAudio(files) { const cfg = JSON.parse(JSON.stringify(Snd.cfg)), F = {}, ids = this.used(cfg); for (const id of ids) { const f = Lib.files.get(id); if (!f) continue; if (!files.some(x => x.name === 'snd-' + id)) { this.note(`Uploading ${f.name}…`); await this.put('snd-' + id, f.blob); } F[id] = { name: f.name, size: f.size, dur: f.dur, type: f.blob.type, at: f.at }; } for (const x of files) if (x.name.startsWith('snd-') && !ids.includes(x.name.slice(4))) await this.call(`${this.DRIVE}/${x.id}`, { method: 'DELETE' }); return { cfg, files: F }; },
  async getAudio(v, files) { for (const id of this.used(v?.cfg)) { if (Lib.files.has(id)) continue; const i = v.files?.[id], x = files.find(f => f.name === 'snd-' + id); if (!i || !x) continue; this.note(`Downloading ${i.name}…`); const raw = await (await this.call(`${this.DRIVE}/${x.id}?alt=media`)).arrayBuffer(), rec = { id, name: String(i.name).slice(0, 120), size: raw.byteLength, dur: +i.dur || 0, at: +i.at || Date.now(), blob: new Blob([raw], { type: i.type || '' }) }; Lib.files.set(id, rec); if (Lib.db) await Lib.tx('files', 'readwrite', s => s.put(rec)).catch(() => {}); } },
  async clash(keys, doc) {
    if (this.asking) return; const say = s => { const w = s.w || s, d = new Date(s.at || 0); return `${LEVELS[w.lv].name}, ${DIFF[w.diff].name}, ${Math.round((w.stats?.time || 0) / 60)} min played, saved ${d.toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}`; };
    for (const k of keys) { const l = this.read(k), r = doc.d[k]; if (!l || !r) continue; const a = await this.ask(k === 'save' ? 'Which game do you want to keep?' : 'Which shared night do you want to keep?', `This computer and your Google account hold different games. The other one will be replaced.<br><br><b>This computer:</b> ${esc(say(l))}<br><b>Google account:</b> ${esc(say(r))}`, [['Keep this computer’s', 'here'], ['Keep the account’s', 'cloud'], ['Decide later', '']]); if (a === 'here') this.s.base[k] = doc.at[k]; else if (a === 'cloud') { this.quiet = true; this.write(k, r); this.quiet = false; this.s.at[k] = this.s.base[k] = doc.at[k]; } this.keep(); if (!a) return; } this.lastSync = 0; this.sync();
  },
  async wipe() { if (!this.token) return; const a = await this.ask('Delete your cloud data?', 'This permanently deletes the game’s saves, settings, achievements and sounds from your Google account. It cannot be undone. Progress on this computer stays.', [['Cancel', ''], ['Delete it', 'go']]); if (a !== 'go') return; try { for (const f of await this.list()) await this.call(`${this.DRIVE}/${f.id}`, { method: 'DELETE' }); const t = this.token.token; this.s.owner = ''; this.s.base = {}; this.keep(); this.token = this.user = null; clearTimeout(this.tm); clearTimeout(this.xt); this.rawDel('acct'); google.accounts.oauth2.revoke?.(t, () => {}); this.note('Your cloud data is deleted and the game no longer has access to your account.'); } catch (e) { this.note(e.message, true); } this.chip(); this.draw(); },

  /* ---- screens ---- */
  ask(title, html, opts) { this.asking = true; const d = $('a-ask'); d.hidden = false; d.innerHTML = `<div class="ask" role="alertdialog" aria-label="${esc(title)}"><h2>${esc(title)}</h2><p>${html}</p><div>${opts.map((o, i) => `<button class="btn ${i ? '' : 'pri'}" data-a="${i}">${esc(o[0])}</button>`).join('')}</div></div>`; d.querySelector('button').focus(); return new Promise(ok => { d.onclick = e => { const b = e.target.closest('[data-a]'); if (!b) return; d.hidden = true; d.onclick = null; this.asking = false; ok(opts[+b.dataset.a][1]); }; }); },
  note(t, bad) { this.status = t; this.bad = !!bad; const e = $('a-msg'); e.textContent = t; e.classList.toggle('bad', !!bad); this.chip(); },
  G: '<svg viewBox="0 0 48 48" width="20" height="20" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>',
  face() { const p = this.user || this.known; return p?.picture ? `<img src="${esc(p.picture)}" alt="" referrerpolicy="no-referrer">` : `<i>${esc((Store.get('name', '') || p?.name || '?')[0].toUpperCase())}</i>`; },
  chip() { const e = $('m-acct'); if (!e) return; const k = this.known; e.innerHTML = k ? `${this.face()}<span>${esc(Store.get('name', '') || k.name)}<small>${this.busy ? 'Syncing…' : this.token ? (this.bad ? 'Not synced' : 'Synced') : 'Reconnect to sync'}</small></span>` : `${this.G}<span>Profile and sign-in</span>`; },
  open() { this.draw(); G.screens('account'); },
  draw() {
    const k = this.known, why = this.why(), u = this.user, t = Store.get('synced', 0), a = Store.get('ach', {}), n = Object.keys(a).filter(x => ACH[x]).length, cur = Ach.tint();
    const google = why === 'setup' ? `<h3>Google sign-in</h3><p>Sign-in is built in but not switched on yet. The owner of the game has to create a free Google client ID once and paste it into <b>js/account-config.js</b>. The steps are at the top of that file. Until then, progress is saved on this computer.</p><p class="hint">Address to register with Google: ${esc(location.origin)}</p>` : why ? `<h3>Google sign-in</h3><p>${esc(why)}</p>` : k ? `<h3>Google account</h3><div class="me">${this.face()}<div><b>${esc(u?.name || k.name)}</b><span>${u ? esc(u.email) : 'Not connected right now'}</span></div></div><p class="hint">${t ? 'Last synced ' + esc(new Date(t).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })) + '.' : 'Not synced yet.'}</p><div class="row">${this.token ? '<button class="btn pri" data-do="acsync">Sync now</button>' : '<button class="btn pri" data-do="acin">Reconnect</button>'}<button class="btn" data-do="acswitch">Switch account</button><button class="btn" data-do="acout">Sign out</button></div>${this.token ? '<button class="link" data-do="acwipe">Delete my cloud data</button>' : ''}` : `<h3>Google account</h3><p>Sign in to keep your progress, settings, sounds and achievements in your Google account and pick them up on any computer.</p><button class="gbtn" data-do="acin">${this.G}<span>Sign in with Google</span></button><p class="hint">Google handles your password; the game never sees it. Saves go into a hidden folder in your own Google Drive. The game cannot see your other files.</p>`;
    $('a-body').innerHTML = `<div class="form"><h3>Profile</h3><label>Name <input id="a-name" maxlength="16" autocomplete="nickname" placeholder="Visitor" value="${esc(Store.get('name', ''))}"></label><dl class="stats">${[['Nights begun', Ach.total('nights') + Ach.total('coopNights')], ['Nights finished', Ach.total('finished')], ['Hunters lost', Ach.total('escapes')], ['Deaths', Ach.total('deaths')], ['Nights with friends', Ach.total('coopNights')], ['Friends revived', Ach.total('revives')], ['Endings', Object.keys(Store.get('endings', {})).length + ' of 4']].map(x => `<div><dt>${x[0]}</dt><dd>${x[1]}</dd></div>`).join('')}</dl>${google}</div>
      <div><h3>Lamp glass</h3><div class="tints">${Object.entries(TINTS).map(([i, x]) => { const no = x[2] && !a[x[2]]; return `<label title="${no ? 'Locked: ' + esc(ACH[x[2]][1]) : ''}"><input type="radio" name="tint" value="${i}" ${cur === i ? 'checked' : ''} ${no ? 'disabled' : ''}><i style="background:#${x[1].toString(16).padStart(6, '0')}"></i>${x[0]}${no ? `<small>${esc(ACH[x[2]][1])}</small>` : ''}</label>`; }).join('')}</div><h3>Achievements, ${n} of ${Object.keys(ACH).length}</h3><ul class="achs">${Object.entries(ACH).map(([i, x]) => `<li class="${a[i] ? 'got' : ''}"><b>${esc(x[0])}</b><span>${esc(x[1])}</span></li>`).join('')}</ul></div>`;
  },
  press(a) { if (a === 'account') this.open(); else if (a === 'acin') this.signIn(); else if (a === 'acswitch') { if (G.state !== 'menu') this.note('Quit to the menu before changing accounts.', true); else this.signIn(true); } else if (a === 'acout') this.signOut(); else if (a === 'acsync') { this.lastSync = 0; this.sync(); } else if (a === 'acwipe') this.wipe(); }
};
