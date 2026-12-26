'use strict';
/* Player's own sounds: files live in IndexedDB, assignments beside them. */
const Lib = {
  db: null, files: new Map(), persistent: false,
  open() { return new Promise(res => { let rq; try { rq = indexedDB.open('hollow-register-sounds', 1); } catch (e) { return res(false); } rq.onupgradeneeded = () => { rq.result.createObjectStore('files', { keyPath: 'id' }); rq.result.createObjectStore('kv'); }; rq.onsuccess = () => { this.db = rq.result; this.persistent = true; res(true); }; rq.onerror = () => res(false); rq.onblocked = () => res(false); }); },
  tx(store, mode, fn) { return new Promise((res, rej) => { if (!this.db) return rej(new Error('Browser storage is unavailable')); const t = this.db.transaction(store, mode), r = fn(t.objectStore(store)); t.oncomplete = () => res(r && r.result); t.onerror = t.onabort = () => rej(t.error || new Error('Storage failed')); }); },
  async load() {
    await this.open(); if (!this.db) return;
    try { for (const f of await this.tx('files', 'readonly', s => s.getAll())) this.files.set(f.id, f); const c = await this.tx('kv', 'readonly', s => s.get('config')); if (c) Snd.cfg = this.merge(c); } catch (e) { console.warn('Could not read custom sounds', e); }
    await this.ensure(Snd.cfg); Snd.mix();
  },
  /* tolerate configs saved by older or newer builds */
  merge(c) {
    const o = freshConfig(), old = !(c.v >= 2); // settings from the louder first version keep their proportions at the new quiet level
    if (typeof c.master === 'number') o.master = clamp(old ? c.master * DEF_MASTER : c.master, 0, 1.5); if (typeof c.fx === 'number') o.fx = clamp(c.fx, 0, 1.5); for (const k in o.cats) { const s = c.cats?.[k] || (old && (k === 'rain' || k === 'wind') ? c.cats?.ambience : null); if (s) o.cats[k] = { vol: clamp((+s.vol || 0) * (old ? DEF_CAT[k] : 1), 0, 2), mute: !!s.mute }; } for (const k in o.ev) { const e = c.ev?.[k]; if (!e) continue; const src = typeof e.src === 'string' && (e.src === 'o' || (e.src[0] === 'b' && SOUNDS[e.src.slice(2)]) || (e.src[0] === 'f' && this.files.has(e.src.slice(2)))) ? e.src : 'o'; o.ev[k] = { src, vol: clamp(+e.vol || 0, 0, 2), pitch: clamp(+e.pitch || 1, 0.5, 2), state: ['on', 'mute', 'off'].includes(e.state) ? e.state : 'on' }; } return o; },
  async decode(fid) { if (Snd.custom.has(fid)) return Snd.custom.get(fid); const f = this.files.get(fid); if (!f) return null; const b = await Snd.ctx.decodeAudioData(await f.blob.arrayBuffer()); Snd.custom.set(fid, b); return b; },
  async ensure(cfg) { const need = new Set(Object.values(cfg.ev).filter(e => e.src[0] === 'f').map(e => e.src.slice(2))); for (const id of need) { try { await this.decode(id); } catch (e) { console.warn('Could not decode', id, e); } } for (const id of [...Snd.custom.keys()]) if (!need.has(id)) Snd.custom.delete(id); },
  async add(file) {
    if (!/\.(mp3|wav|ogg|oga)$/i.test(file.name) && !/^audio\/(mpeg|mp3|wav|x-wav|wave|ogg|vnd\.wave)/.test(file.type)) throw new Error(`${file.name} is not an MP3, WAV or OGG file.`);
    if (file.size > 60 * 1048576) throw new Error(`${file.name} is over the 60 MB limit.`);
    const blob = new Blob([await file.arrayBuffer()], { type: file.type }); let buf; try { buf = await Snd.ctx.decodeAudioData(await blob.arrayBuffer()); } catch (e) { throw new Error(`${file.name} could not be read. It may be damaged, or this browser may not support its format.`); }
    const rec = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 7), name: file.name.slice(0, 120), size: file.size, dur: buf.duration, blob, at: Date.now() };
    this.files.set(rec.id, rec); Snd.custom.set(rec.id, buf);
    if (this.db) { try { await this.tx('files', 'readwrite', s => s.put(rec)); navigator.storage?.persist?.().catch(() => {}); } catch (e) { rec.volatile = true; throw Object.assign(new Error(`${file.name} works now, but could not be saved for next time: browser storage is full.`), { rec }); } }
    return rec;
  },
  async remove(id) { this.files.delete(id); Snd.custom.delete(id); if (this.db) await this.tx('files', 'readwrite', s => s.delete(id)); },
  async saveConfig(cfg) { if (!this.db) return false; await this.tx('kv', 'readwrite', s => s.put(JSON.parse(JSON.stringify(cfg)), 'config')); return true; }
};

const Studio = {
  cat: 'monsters', draft: null, prev: null, prevKey: null, pickFor: null, isOpen: false,
  init() {
    const el = this.el = $('studio');
    el.addEventListener('click', e => this.click(e)); el.addEventListener('input', e => this.input(e)); el.addEventListener('change', e => this.change(e));
    this.file = $('st-file'); this.file.addEventListener('change', async () => { const f = [...this.file.files]; this.file.value = ''; await this.upload(f, this.pickFor); this.pickFor = null; });
    const row = t => t.closest?.('[data-ev]'); let hot = null; const mark = r => { if (hot !== r) { hot?.classList.remove('drop'); r?.classList.add('drop'); hot = r; } };
    el.addEventListener('dragover', e => { e.preventDefault(); mark(row(e.target) || $('st-lib')); }); el.addEventListener('dragleave', e => { if (!el.contains(e.relatedTarget)) mark(null); });
    el.addEventListener('drop', e => { e.preventDefault(); const r = row(e.target); mark(null); this.upload([...e.dataTransfer.files], r?.dataset.ev); });
    el.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Escape') this.close(); });
  },
  open(done) { this.done = done; this.draft = JSON.parse(JSON.stringify(Snd.cfg)); this.isOpen = true; this.el.hidden = false; Snd.resume(); this.say(Lib.persistent ? '' : 'This browser is blocking storage, so custom sounds will last only until you close the game.', !Lib.persistent); this.render(); $('st-close').focus(); },
  dirty() { return JSON.stringify(this.draft) !== JSON.stringify(Snd.cfg); },
  close(force) { if (!force && this.dirty()) { this.ask('You have changes that are not applied yet.', [['Apply and close', async () => { if (await this.apply()) this.close(true); }], ['Close without applying', () => this.close(true)], ['Keep editing', () => {}]]); return; } this.stopPreview(); this.isOpen = false; this.el.hidden = true; this.done?.(); },
  ask(text, opts) { const d = $('st-ask'); d.hidden = false; d.innerHTML = `<div class="ask" role="alertdialog" aria-label="Confirm"><p>${esc(text)}</p><div>${opts.map((o, i) => `<button class="btn ${i ? '' : 'pri'}" data-ask="${i}">${esc(o[0])}</button>`).join('')}</div></div>`; this.asked = opts; d.querySelector('button').focus(); },
  say(t, bad) { const m = $('st-msg'); m.textContent = t; m.classList.toggle('bad', !!bad); },
  async apply() {
    this.stopPreview(); this.say('Applying…'); const next = JSON.parse(JSON.stringify(this.draft)); await Lib.ensure(next); Snd.apply(next);
    try { const ok = await Lib.saveConfig(next); this.say(ok ? 'Applied and saved. These sounds will still be here next time you play.' : 'Applied for this session. This browser is blocking storage, so it cannot be saved.', !ok); } catch (e) { this.say('Applied, but saving failed: ' + e.message, true); }
    this.render(); return true;
  },
  async upload(files, ev) {
    if (!files.length) return; const bad = []; let last = null, n = 0; this.say(`Reading ${files.length} file${files.length > 1 ? 's' : ''}…`);
    for (const f of files) { try { last = await Lib.add(f); n++; } catch (e) { bad.push(e.message); if (e.rec) { last = e.rec; n++; } } }
    if (last && ev) this.draft.ev[ev].src = 'f:' + last.id; this.render();
    this.say(bad.length ? bad.join(' ') : ev ? `“${last.name}” is set for ${SOUNDS[ev][0]}. Preview it, then apply changes.` : `${n} sound${n > 1 ? 's' : ''} added to My sounds. Choose where each one plays from the lists above.`, bad.length > 0);
  },
  stopPreview() { this.tok = (this.tok || 0) + 1; if (this.prev) { this.prev.onended = null; try { this.prev.stop(); } catch (e) { /* ended */ } this.prev = null; } if (this.prevKey) { this.prevKey = null; this.marks(); } },
  marks() { this.el.querySelectorAll('[data-play]').forEach(b => { const on = b.dataset.play === this.prevKey; b.classList.toggle('on', on); b.textContent = on ? '■ Stop' : '▶ Play'; }); },
  async play(key) {
    const was = this.prevKey; this.stopPreview(); if (was === key) return; const tok = this.tok; let buf, vol = 1, rate = 1;
    try { if (key.startsWith('f:')) { buf = await Lib.decode(key.slice(2)); vol = 0.7 * this.draft.master; } else { const e = this.draft.ev[key]; if (e.src[0] === 'f') await Lib.decode(e.src.slice(2)); buf = Snd.buffer(e.src, key); vol = this.loud(key); rate = e.pitch; } } catch (e) { return this.say('That file could not be played.', true); }
    if (!buf || tok !== this.tok) return; const x = Snd.ctx, s = x.createBufferSource(), g = x.createGain(); this.pg = g; s.buffer = buf; s.playbackRate.value = rate; this.pk = evenOut(buf, false); g.gain.value = 0; g.gain.setTargetAtTime(vol * this.pk, x.currentTime, 0.02); s.connect(g); g.connect(Snd.preview); s.start(); this.prev = s; this.prevKey = key; s.onended = () => { if (this.prev === s) { this.prev = null; this.prevKey = null; this.marks(); } }; this.marks();
  },
  click(e) {
    const t = e.target.closest('button'); if (!t) return; const d = t.dataset, row = t.closest('[data-ev]')?.dataset.ev; const D = this.draft;
    if (d.ask !== undefined) { $('st-ask').hidden = true; this.asked[+d.ask][1](); return; }
    if (d.play) return void this.play(d.play);
    if (d.cat) { this.cat = d.cat; this.stopPreview(); this.render(); $('st-rows').scrollTop = 0; return; }
    if (d.state) { D.ev[row].state = d.state; return this.render(); }
    if (d.up !== undefined) { this.pickFor = row || null; this.file.click(); return; }
    if (d.reset !== undefined) { D.ev[row] = defCfg(); return this.render(); }
    if (d.del) { const f = Lib.files.get(d.del), n = Object.values(D.ev).filter(x => x.src === 'f:' + d.del).length; this.ask(`Delete “${f.name}” from My sounds?${n ? ` It is used by ${n} event${n > 1 ? 's' : ''}, which will go back to the original sound.` : ''} This cannot be undone.`, [['Delete sound', async () => { this.stopPreview(); const src = 'f:' + d.del, live = JSON.parse(JSON.stringify(Snd.cfg)); let used = false; for (const c of [D, live]) for (const k in c.ev) if (c.ev[k].src === src) { c.ev[k].src = 'o'; if (c === live) used = true; } if (used) { Snd.apply(live); await Lib.saveConfig(live).catch(() => {}); } await Lib.remove(d.del).catch(() => {}); this.say('Sound deleted.'); this.render(); }], ['Keep it', () => {}]]); return; }
    switch (t.id) {
      case 'st-close': return this.close();
      case 'st-apply': return void this.apply();
      case 'st-discard': this.stopPreview(); this.draft = JSON.parse(JSON.stringify(Snd.cfg)); this.say('Changes discarded.'); return this.render();
      case 'st-mute': D.cats[this.cat].mute = !D.cats[this.cat].mute; return this.render();
      case 'st-resetcat': D.cats[this.cat] = { vol: DEF_CAT[this.cat], mute: false }; for (const k in SOUNDS) if (SOUNDS[k][1] === this.cat) D.ev[k] = defCfg(); this.say(`${CATS[this.cat][0]} set back to the originals. Apply to keep this.`); return this.render();
      case 'st-restore': return this.ask('Restore every original sound, pitch and the quiet starting volumes? Your uploaded files stay in My sounds.', [['Restore all originals', async () => { this.draft = freshConfig(); await this.apply(); this.say('All original sounds are restored.'); }], ['Cancel', () => {}]]);
    }
  },
  input(e) {
    const t = e.target, row = t.closest('[data-ev]')?.dataset.ev, v = +t.value; if (t.type !== 'range') return;
    if (t.dataset.k === 'vol') this.draft.ev[row].vol = v; else if (t.dataset.k === 'pitch') this.draft.ev[row].pitch = v; else if (t.id === 'st-catvol') this.draft.cats[this.cat].vol = v; else if (t.id === 'st-master') this.draft.master = v;
    const o = t.parentElement.querySelector('output'); if (o) o.textContent = Math.round(v * 100) + '%';
    if (this.prev && this.prevKey && SOUNDS[this.prevKey]) { const x = this.draft.ev[this.prevKey]; this.prev.playbackRate.value = x.pitch; this.pg.gain.setTargetAtTime(this.loud(this.prevKey) * this.pk, Snd.ctx.currentTime, 0.02); }
    this.foot(); if (row) this.el.querySelector(`[data-ev="${row}"]`).classList.toggle('mod', this.isMod(row));
  },
  change(e) { const t = e.target; if (t.tagName === 'SELECT') { this.draft.ev[t.closest('[data-ev]').dataset.ev].src = t.value; this.render(); } },
  loud(k) { return this.draft.ev[k].vol * (SOUNDS[k][5] ?? 1) * catGain(this.draft, SOUNDS[k][1]) * this.draft.master; },
  isMod(k) { const e = this.draft.ev[k]; return e.src !== 'o' || e.vol !== 1 || e.pitch !== 1 || e.state !== 'on'; },
  foot() { const d = this.dirty(); $('st-apply').disabled = $('st-discard').disabled = !d; },
  render() {
    const D = this.draft, C = D.cats[this.cat], act = document.activeElement, keep = act?.id || null, akey = act?.closest?.('[data-ev]')?.dataset.ev, asel = act?.dataset?.state ? `[data-state="${act.dataset.state}"]` : act?.dataset?.reset !== undefined ? '[data-reset]' : act?.tagName === 'SELECT' ? 'select' : null;
    const files = [...Lib.files.values()].sort((a, b) => b.at - a.at);
    $('st-cats').innerHTML = Object.entries(CATS).map(([k, c]) => { const n = Object.keys(SOUNDS).filter(i => SOUNDS[i][1] === k && this.isMod(i)).length; return `<button data-cat="${k}" class="${k === this.cat ? 'on' : ''}" aria-pressed="${k === this.cat}"><b>${c[0]}</b><small>${D.cats[k].mute ? 'Muted' : Math.round(D.cats[k].vol * 100) + '%'}${n ? `, ${n} changed` : ''}</small></button>`; }).join('');
    $('st-head').innerHTML = `<div><h3>${CATS[this.cat][0]}</h3><p>${CATS[this.cat][1]}.</p></div><label class="sl">Category volume <input type="range" id="st-catvol" min="0" max="2" step=".05" value="${C.vol}"><output>${Math.round(C.vol * 100)}%</output></label><button class="btn ${C.mute ? 'warn' : ''}" id="st-mute" aria-pressed="${C.mute}">${C.mute ? 'Unmute category' : 'Mute category'}</button><button class="btn" id="st-resetcat">Reset category</button>`;
    const fopt = src => files.length ? `<optgroup label="My sounds">${files.map(f => `<option value="f:${f.id}" ${src === 'f:' + f.id ? 'selected' : ''}>${esc(f.name)}</option>`).join('')}</optgroup>` : '';
    const bopt = (src, me) => Object.keys(CATS).map(c => `<optgroup label="Game: ${CATS[c][0]}">${Object.keys(SOUNDS).filter(k => SOUNDS[k][1] === c && k !== me).map(k => `<option value="b:${k}" ${src === 'b:' + k ? 'selected' : ''}>${SOUNDS[k][0]}</option>`).join('')}</optgroup>`).join('');
    const top = $('st-rows').scrollTop;
    $('st-rows').innerHTML = Object.keys(SOUNDS).filter(k => SOUNDS[k][1] === this.cat).map(k => { const s = SOUNDS[k], e = D.ev[k]; return `<div class="ev ${this.isMod(k) ? 'mod' : ''} ${e.state !== 'on' ? 'quiet' : ''}" data-ev="${k}">
      <div class="nm"><b>${s[0]}</b><small>${s[2]}${s[3] ? ' (loops)' : ''}</small></div>
      <button class="btn play" data-play="${k}" aria-label="Preview ${s[0]}">▶ Play</button>
      <select aria-label="Sound for ${s[0]}"><option value="o" ${e.src === 'o' ? 'selected' : ''}>Original sound</option>${fopt(e.src)}${bopt(e.src, k)}</select>
      <button class="btn" data-up aria-label="Upload a file for ${s[0]}">Upload…</button>
      <label class="sl">Volume <input type="range" data-k="vol" min="0" max="2" step=".05" value="${e.vol}"><output>${Math.round(e.vol * 100)}%</output></label>
      <label class="sl">Pitch <input type="range" data-k="pitch" min=".5" max="2" step=".05" value="${e.pitch}"><output>${Math.round(e.pitch * 100)}%</output></label>
      <div class="seg" role="group" aria-label="State of ${s[0]}">${[['on', 'On'], ['mute', 'Mute'], ['off', 'Disable']].map(x => `<button data-state="${x[0]}" class="${e.state === x[0] ? 'on' : ''}" aria-pressed="${e.state === x[0]}">${x[1]}</button>`).join('')}</div>
      <button class="btn" data-reset ${this.isMod(k) ? '' : 'disabled'}>Reset</button></div>`; }).join(''); $('st-rows').scrollTop = top;
    const mb = files.reduce((a, f) => a + f.size, 0) / 1048576;
    $('st-lib').innerHTML = `<div class="lh"><h3>My sounds</h3><span>${files.length ? `${files.length} file${files.length > 1 ? 's' : ''}, ${mb.toFixed(1)} MB` : 'MP3, WAV or OGG, up to 60 MB each'}</span><button class="btn pri" data-up>Browse files…</button></div>` + (files.length ? `<ul>${files.map(f => { const n = Object.keys(D.ev).filter(k => D.ev[k].src === 'f:' + f.id); return `<li><button class="btn play" data-play="f:${f.id}" aria-label="Preview ${esc(f.name)}">▶ Play</button><div><b>${esc(f.name)}</b><small>${f.dur < 60 ? f.dur.toFixed(1) + ' s' : Math.floor(f.dur / 60) + ' min ' + Math.round(f.dur % 60) + ' s'}, ${n.length ? 'plays for ' + n.map(k => SOUNDS[k][0]).join(', ') : 'not used yet'}</small></div><button class="btn" data-del="${f.id}" aria-label="Delete ${esc(f.name)}">Delete</button></li>`; }).join('')}</ul>` : '<p class="empty">Drop audio files here, or drop one straight onto an event above to use it there.</p>');
    const m = $('st-master'); m.value = D.master; m.parentElement.querySelector('output').textContent = Math.round(D.master * 100) + '%';
    this.foot(); this.marks(); if (akey && asel) this.el.querySelector(`[data-ev="${akey}"] ${asel}`)?.focus(); else if (keep) $(keep)?.focus();
  }
};
