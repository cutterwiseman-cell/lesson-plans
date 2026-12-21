/* Lesson Plans — offline lesson planner with Immerse import.
   All data lives in this browser's IndexedDB on this device. */
'use strict';

const APP_ID = 'lesson-plans';
const FORMAT_VERSION = 1;
const LEVELS = [1, 2, 3, 4];
const STATUSES = [['planned', 'Planned'], ['active', 'In progress'], ['done', 'Done']];
const AUDIO_EXT = ['m4a', 'mp3', 'wav', 'aac', 'caf', 'webm', 'ogg', 'oga', 'opus', 'mp4'];
const IMAGE_EXT = ['jpg', 'jpeg', 'png', 'gif', 'webp', 'heic', 'heif', 'bmp'];
const MIME = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp', heic: 'image/heic', heif: 'image/heif', bmp: 'image/bmp', m4a: 'audio/mp4', mp4: 'audio/mp4', mp3: 'audio/mpeg', wav: 'audio/wav', aac: 'audio/aac', caf: 'audio/x-caf', webm: 'audio/webm', ogg: 'audio/ogg', oga: 'audio/ogg', opus: 'audio/ogg', md: 'text/markdown', json: 'application/json', txt: 'text/plain' };

/* ---------- tiny helpers ---------- */
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
const pad2 = n => String(n).padStart(2, '0');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const extOf = name => { const m = /\.([a-z0-9]+)$/i.exec(name || ''); return m ? m[1].toLowerCase() : ''; };
const fileTitle = s => String(s || '').normalize('NFKD').replace(/[^\w\s.()-]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 40).trim();
const safeName = s => String(s || 'untitled').replace(/[\/\\:*?"<>|\u0000-\u001f]/g, '-').replace(/\s+/g, ' ').trim().slice(0, 90) || 'untitled';
const splitNumbered = name => { const m = /^(\d+)\s*[-–.]\s*(.*)$/.exec(name.trim()); return m ? { n: parseInt(m[1], 10), title: m[2].trim() } : { n: null, title: name.trim() }; };
const fmtBytes = b => b < 1024 ? b + ' B' : b < 1048576 ? (b / 1024).toFixed(0) + ' KB' : b < 1073741824 ? (b / 1048576).toFixed(1) + ' MB' : (b / 1073741824).toFixed(2) + ' GB';
const today = () => new Date().toISOString().slice(0, 10);
const numericSort = (a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });

const ICON = {
  play: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>',
  stop: '<svg viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="6" width="12" height="12" rx="1.5"/></svg>',
  mic: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>',
  image: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="m21 16-5-5-9 9"/></svg>',
  up: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="m6 15 6-6 6 6"/></svg>',
  down: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="m6 9 6 6 6-6"/></svg>',
  trash: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/></svg>',
  share: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M12 15V3M7 8l5-5 5 5M5 13v7h14v-7"/></svg>',
  x: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg>',
  prev: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="m15 6-6 6 6 6"/></svg>',
  next: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="m9 6 6 6-6 6"/></svg>',
  wave: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 10v4M8 7v10M12 4v16M16 8v8M20 11v2"/></svg>',
};

/* ---------- IndexedDB ---------- */
const DB = {
  db: null,
  open() {
    return new Promise((res, rej) => {
      const r = indexedDB.open(APP_ID, 1);
      r.onupgradeneeded = () => {
        const d = r.result;
        if (!d.objectStoreNames.contains('plans')) d.createObjectStore('plans', { keyPath: 'id' });
        if (!d.objectStoreNames.contains('blobs')) d.createObjectStore('blobs', { keyPath: 'id' });
        if (!d.objectStoreNames.contains('meta')) d.createObjectStore('meta', { keyPath: 'key' });
      };
      r.onsuccess = () => { this.db = r.result; res(); };
      r.onerror = () => rej(r.error);
    });
  },
  tx(store, mode, fn) {
    return new Promise((res, rej) => {
      const t = this.db.transaction(store, mode);
      let out;
      t.oncomplete = () => res(out);
      t.onerror = () => rej(t.error);
      t.onabort = () => rej(t.error || new Error('Transaction aborted'));
      out = fn(t.objectStore(store));
    });
  },
  req(r) { return new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); },
  async all(store) { return new Promise((res, rej) => { const t = this.db.transaction(store); const r = t.objectStore(store).getAll(); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); },
  async get(store, key) { return new Promise((res, rej) => { const t = this.db.transaction(store); const r = t.objectStore(store).get(key); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); },
  put(store, val) { return this.tx(store, 'readwrite', s => { s.put(val); }); },
  del(store, key) { return this.tx(store, 'readwrite', s => { s.delete(key); }); },
  putMany(store, vals) { return this.tx(store, 'readwrite', s => { vals.forEach(v => s.put(v)); }); },
  delMany(store, keys) { return this.tx(store, 'readwrite', s => { keys.forEach(k => s.delete(k)); }); },
};

/* ---------- state ---------- */
const S = {
  plans: [],          // plan documents (no blobs)
  routines: { 1: [], 2: [], 3: [], 4: [] },
  culture: null,
  level: 1,
};
const urlCache = new Map();
async function blobUrl(id) {
  if (!id) return null;
  if (urlCache.has(id)) return urlCache.get(id);
  const rec = await DB.get('blobs', id);
  if (!rec) return null;
  const u = URL.createObjectURL(rec.blob);
  urlCache.set(id, u);
  return u;
}
async function putBlob(blob, name) {
  const id = uid();
  await DB.put('blobs', { id, blob, name: name || '', type: blob.type || MIME[extOf(name)] || '' });
  return id;
}
function dropUrl(id) { const u = urlCache.get(id); if (u) { URL.revokeObjectURL(u); urlCache.delete(id); } }

async function loadAll() {
  S.plans = await DB.all('plans');
  const r = await DB.get('meta', 'routines');
  if (r) S.routines = Object.assign({ 1: [], 2: [], 3: [], 4: [] }, r.value);
  const c = await DB.get('meta', 'culture');
  S.culture = c ? c.value : JSON.parse(JSON.stringify(window.CULTURE_DEFAULT || { sections: [] }));
  const lv = await DB.get('meta', 'level');
  if (lv) S.level = lv.value;
}
const savePlan = p => { p.updatedAt = new Date().toISOString(); return DB.put('plans', p); };
const saveMeta = (key, value) => DB.put('meta', { key, value });
const planById = id => S.plans.find(p => p.id === id);
const plansIn = level => S.plans.filter(p => p.level === level).sort((a, b) => a.number - b.number || numericSort(a.title || '', b.title || ''));
const planBlobIds = p => { const ids = []; for (const l of p.lessons) for (const it of l.items) { if (it.imageId) ids.push(it.imageId); for (const r of it.recordings) ids.push(r.blobId); } return ids; };
const isExpr = t => /^expressions?\b/i.test((t || '').trim());
const titleLessons = lessons => lessons.map(l => l.title).filter(Boolean).sort((a, b) => isExpr(a) - isExpr(b));
const planTitle = p => p.title || titleLessons(p.lessons).join(' · ') || 'Untitled plan';
const firstImage = p => { for (const l of p.lessons) for (const it of l.items) if (it.imageId) return it.imageId; return null; };
const itemCount = p => p.lessons.reduce((n, l) => n + l.items.length, 0);
const recCount = p => p.lessons.reduce((n, l) => n + l.items.reduce((m, it) => m + it.recordings.length, 0), 0);

function newPlan(level, number) {
  return {
    id: uid(), level, number, title: '', date: '', status: 'planned', notes: '',
    routines: (S.routines[level] || []).map(text => ({ text, done: false })),
    lessons: [], createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
  };
}
const newLesson = title => ({ id: uid(), title: title || 'New lesson', notes: '', items: [] });
const newItem = label => ({ id: uid(), label: label || '', imageId: null, imageName: '', recordings: [], transcription: '', notes: '' });

/* ---------- UI primitives ---------- */
function toast(msg, ms = 2600) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('show'), ms);
}
function modal(html, { narrow = false, onOpen } = {}) {
  return new Promise(resolve => {
    const ov = document.createElement('div');
    ov.className = 'overlay';
    ov.innerHTML = `<div class="sheet ${narrow ? 'narrow' : ''}" role="dialog" aria-modal="true">${html}</div>`;
    document.body.appendChild(ov);
    const close = val => { ov.remove(); document.removeEventListener('keydown', onKey); resolve(val); };
    const onKey = e => { if (e.key === 'Escape') close(null); };
    document.addEventListener('keydown', onKey);
    ov.addEventListener('click', e => { if (e.target === ov) close(null); });
    ov.addEventListener('click', e => { const b = e.target.closest('[data-close]'); if (b) close(b.dataset.close === '' ? null : b.dataset.close); });
    if (onOpen) onOpen(ov.firstElementChild, close);
    const f = ov.querySelector('[autofocus]'); if (f) setTimeout(() => f.focus(), 30);
  });
}
function confirmDialog(title, body, okLabel = 'OK', danger = false) {
  return modal(`<div class="sheet-head"><h2>${esc(title)}</h2></div><p class="muted">${body}</p>
    <div class="actions"><button class="btn" data-close="">Cancel</button><button class="btn ${danger ? 'danger' : 'primary'}" data-close="ok">${esc(okLabel)}</button></div>`, { narrow: true }).then(v => v === 'ok');
}
function choiceDialog(title, body, choices) {
  return modal(`<div class="sheet-head"><h2>${esc(title)}</h2></div><div class="muted">${body}</div>
    <div class="actions"><button class="btn" data-close="">Cancel</button>${choices.map(([v, l, cls]) => `<button class="btn ${cls || ''}" data-close="${esc(v)}">${esc(l)}</button>`).join('')}</div>`, { narrow: true });
}
function pickFiles({ accept = '', multiple = false, directory = false, capture = '' } = {}) {
  return new Promise(resolve => {
    const inp = document.createElement('input');
    inp.type = 'file';
    if (accept) inp.accept = accept;
    if (multiple) inp.multiple = true;
    if (directory) { inp.webkitdirectory = true; inp.setAttribute('webkitdirectory', ''); }
    if (capture) inp.setAttribute('capture', capture);
    inp.style.display = 'none';
    document.body.appendChild(inp);
    inp.addEventListener('change', () => { resolve([...inp.files]); inp.remove(); }, { once: true });
    inp.addEventListener('cancel', () => { resolve([]); inp.remove(); }, { once: true });
    inp.click();
  });
}
async function saveFile(blob, filename) {
  const file = new File([blob], filename, { type: blob.type || 'application/octet-stream' });
  const touch = matchMedia('(pointer: coarse)').matches;
  if (touch && navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file], title: filename }); return; }
    catch (e) { if (e.name === 'AbortError') return; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file); a.download = filename;
  document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
}

/* ---------- audio ---------- */
const Player = {
  audio: new Audio(), current: null, onEnd: null,
  async play(blobId, btn) {
    if (this.current === blobId && !this.audio.paused) { this.stop(); return; }
    this.stop();
    const u = await blobUrl(blobId); if (!u) return;
    this.audio.src = u; this.current = blobId;
    if (btn) { btn.classList.add('playing'); btn.innerHTML = ICON.stop; this.btn = btn; }
    try { await this.audio.play(); } catch (e) { this.stop(); toast('Could not play this recording'); }
  },
  stop() {
    this.audio.pause(); this.current = null;
    if (this.btn) { this.btn.classList.remove('playing'); this.btn.innerHTML = ICON.play; this.btn = null; }
  },
};
Player.audio.addEventListener('ended', () => { const cb = Player.onEnd; Player.stop(); if (cb) cb(); });

const Recorder = {
  rec: null, chunks: [], stream: null,
  get supported() { return !!(navigator.mediaDevices && window.MediaRecorder); },
  async start() {
    this.stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const types = ['audio/mp4', 'audio/aac', 'audio/webm;codecs=opus', 'audio/webm'];
    const mimeType = types.find(t => MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(t));
    this.rec = new MediaRecorder(this.stream, mimeType ? { mimeType } : undefined);
    this.chunks = [];
    this.rec.ondataavailable = e => { if (e.data && e.data.size) this.chunks.push(e.data); };
    this.rec.start();
  },
  stop() {
    return new Promise(resolve => {
      if (!this.rec) return resolve(null);
      this.rec.onstop = () => {
        const type = this.rec.mimeType || 'audio/mp4';
        const blob = new Blob(this.chunks, { type: type.split(';')[0] });
        this.stream.getTracks().forEach(t => t.stop());
        this.rec = null; this.stream = null;
        resolve(blob);
      };
      this.rec.stop();
    });
  },
  get active() { return !!this.rec; },
};
const audioExtFor = type => /webm/.test(type) ? 'webm' : /ogg/.test(type) ? 'ogg' : /wav/.test(type) ? 'wav' : 'm4a';
function nextRecName(item, type) {
  const nums = item.recordings.map(r => parseInt(r.name, 10)).filter(n => !isNaN(n));
  const n = (nums.length ? Math.max(...nums) : 0) + 1;
  return pad2(n) + '.' + audioExtFor(type);
}

/* ---------- router ---------- */
function route() {
  Player.stop();
  const h = location.hash.replace(/^#\/?/, '');
  const [a, b, c] = h.split('/');
  $$('.topnav a').forEach(x => x.classList.toggle('active', x.dataset.nav === (a === 'plan' || a === '' || a === 'session' ? 'plans' : a)));
  const v = $('#view');
  if (a === 'plan' && b) return renderPlan(b);
  if (a === 'session' && b) return renderSession(b, parseInt(c || '0', 10));
  if (a === 'culture') return renderCulture();
  if (a === 'routines') return renderRoutines();
  if (a === 'data') return renderData();
  return renderHome();
}
window.addEventListener('hashchange', route);

/* ---------- Home: plan list ---------- */
async function renderHome() {
  const v = $('#view');
  const list = plansIn(S.level);
  const counts = Object.fromEntries(LEVELS.map(l => [l, S.plans.filter(p => p.level === l).length]));
  v.innerHTML = `
    <div class="page-head">
      <div><h1>Level ${S.level} plans</h1><div class="muted small">${list.length} plan${list.length === 1 ? '' : 's'}</div></div>
      <div class="spacer"></div>
      <div class="segmented" role="tablist">${LEVELS.map(l => `<button role="tab" class="${l === S.level ? 'on' : ''}" data-level="${l}">Level ${l}${counts[l] ? ` <span class="muted">${counts[l]}</span>` : ''}</button>`).join('')}</div>
      <button class="btn primary" id="new-plan">+ New plan</button>
    </div>
    ${S.plans.length === 0 ? `<div class="empty"><h2>No plans yet</h2><p>Import your Immerse export or start a new plan.</p><div class="row"><a class="btn primary" href="#/data">Import from Immerse</a><button class="btn" id="new-plan-2">Start a new plan</button></div></div>`
      : list.length === 0 ? `<div class="empty"><h2>No Level ${S.level} plans</h2><p>Start one, or import a plan file.</p></div>`
      : `<div class="plan-list">${list.map(p => `
        <a class="plan-card" href="#/plan/${p.id}">
          <div class="plan-thumb" data-img="${firstImage(p) || ''}"></div>
          <div class="plan-meta">
            <div class="plan-num">Plan ${pad2(p.number)}${p.date ? ' · ' + esc(p.date) : ''}</div>
            <div class="plan-title">${esc(planTitle(p))}</div>
            <div class="row" style="gap:6px">
              ${p.status === 'done' ? '<span class="chip done">Done</span>' : p.status === 'active' ? '<span class="chip active">In progress</span>' : ''}
              <span class="chip">${itemCount(p)} items</span><span class="chip">${recCount(p)} rec</span>
            </div>
          </div>
        </a>`).join('')}</div>`}`;
  $$('[data-level]', v).forEach(b => b.onclick = () => { S.level = +b.dataset.level; saveMeta('level', S.level); renderHome(); });
  const np = async () => {
    const n = Math.max(0, ...plansIn(S.level).map(p => p.number)) + 1;
    const p = newPlan(S.level, n); p.lessons.push(newLesson('New lesson'));
    S.plans.push(p); await savePlan(p); location.hash = '#/plan/' + p.id;
  };
  const b1 = $('#new-plan', v), b2 = $('#new-plan-2', v);
  if (b1) b1.onclick = np; if (b2) b2.onclick = np;
  for (const el of $$('[data-img]', v)) { if (el.dataset.img) blobUrl(el.dataset.img).then(u => { if (u) el.style.backgroundImage = `url("${u}")`; }); }
}

/* ---------- Plan detail ---------- */
async function renderPlan(id) {
  const p = planById(id);
  const v = $('#view');
  if (!p) { v.innerHTML = `<div class="empty"><h2>Plan not found</h2><p><a href="#/">Back to plans</a></p></div>`; return; }
  S.level = p.level;
  const others = plansIn(p.level).filter(x => x.id !== p.id);
  v.innerHTML = `
    <div class="crumbs"><a href="#/">← Level ${p.level} plans</a></div>
    <div class="plan-header">
      <div class="plan-num">Level ${p.level} · Plan ${pad2(p.number)}</div>
      <textarea class="title-input" id="p-title" rows="1" placeholder="${esc(planTitle({ ...p, title: '' }))}" aria-label="Plan title">${esc(p.title)}</textarea>
      <div class="fields">
        <label class="field">Plan no.<input type="number" id="p-num" min="1" value="${p.number}" style="width:90px"></label>
        <label class="field">Level<select id="p-level">${LEVELS.map(l => `<option value="${l}" ${l === p.level ? 'selected' : ''}>Level ${l}</option>`).join('')}</select></label>
        <label class="field">Date<input type="date" id="p-date" value="${esc(p.date)}"></label>
        <label class="field">Status<select id="p-status">${STATUSES.map(([k, l]) => `<option value="${k}" ${k === p.status ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
        <div class="spacer"></div>
        <div class="row">
          <a class="btn primary" href="#/session/${p.id}/0">${ICON.play} Start session</a>
          <button class="btn" id="p-export">${ICON.share} Export plan</button>
          <button class="btn ghost danger" id="p-delete" aria-label="Delete plan">${ICON.trash}</button>
        </div>
      </div>
    </div>

    <section class="panel">
      <div class="panel-head"><h2>Routines</h2>
        ${others.length ? `<button class="btn ghost small" id="r-copy">Copy from another plan</button>` : ''}
        <button class="btn ghost small" id="r-reset">Reset to Level ${p.level} routines</button>
        <button class="btn small" id="r-add">+ Add</button>
      </div>
      ${p.routines.length ? `<ul class="routine-list">${p.routines.map((r, i) => `
        <li class="${r.done ? 'checked' : ''}"><input type="checkbox" data-ri="${i}" ${r.done ? 'checked' : ''} aria-label="Done"><span>${esc(r.text)}</span>
        <button class="btn ghost icon" data-rdel="${i}" aria-label="Remove">${ICON.x}</button></li>`).join('')}</ul>`
      : `<p class="muted small">No routines on this plan. Set up your standard Level ${p.level} routines under <a href="#/routines">Routines</a>, then reset, or add them here.</p>`}
    </section>

    <section class="panel">
      <div class="panel-head"><h2>Notes</h2></div>
      <textarea class="input" id="p-notes" placeholder="Goals, helper, what to review…">${esc(p.notes)}</textarea>
    </section>

    <div id="lessons">${p.lessons.map((l, li) => `
      <section class="panel lesson" data-li="${li}">
        <div class="lesson-head">
          <input class="lesson-title" value="${esc(l.title)}" data-ltitle="${li}" aria-label="Lesson title">
          <span class="muted small">${l.items.length} items</span>
          <a class="btn small" href="#/session/${p.id}/${li}">${ICON.play} Session</a>
          <button class="btn ghost icon" data-lup="${li}" ${li === 0 ? 'disabled' : ''} aria-label="Move lesson up">${ICON.up}</button>
          <button class="btn ghost icon" data-ldown="${li}" ${li === p.lessons.length - 1 ? 'disabled' : ''} aria-label="Move lesson down">${ICON.down}</button>
          <button class="btn ghost icon" data-lexport="${li}" aria-label="Export lesson">${ICON.share}</button>
          <button class="btn ghost icon danger" data-ldel="${li}" aria-label="Delete lesson">${ICON.trash}</button>
        </div>
        <div class="item-grid">
          ${l.items.map((it, ii) => `
            <button class="item-card" data-item="${li}:${ii}">
              <span class="item-num">${pad2(ii + 1)}</span>
              <div class="item-img ${it.imageId ? '' : 'text-only'}" data-img="${it.imageId || ''}">${it.imageId ? '' : `<span>${esc(it.label) || ICON.image}</span>`}</div>
              <div class="item-body">${it.imageId ? `<div class="item-label">${esc(it.label) || '<span class="muted">No label</span>'}</div>` : ''}
              <div class="item-sub"><span>${it.recordings.length} rec</span>${it.transcription ? '<span>· text</span>' : ''}</div></div>
            </button>`).join('')}
          <button class="add-card" data-additem="${li}">+ Add item</button>
          <button class="add-card" data-addphotos="${li}">+ Add photos</button>
        </div>
      </section>`).join('')}
    </div>
    <div class="row"><button class="btn" id="add-lesson">+ Add lesson</button><button class="btn" id="import-lesson">Import lesson file</button></div>`;

  const save = () => savePlan(p);
  const ti = $('#p-title', v);
  const fit = () => { ti.style.height = 'auto'; ti.style.height = Math.max(ti.scrollHeight, 0) + 'px'; };
  ti.oninput = fit; requestAnimationFrame(fit);
  ti.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); ti.blur(); } };
  ti.onchange = e => { p.title = e.target.value.replace(/\s+/g, ' ').trim(); save(); };
  $('#p-notes', v).onchange = e => { p.notes = e.target.value; save(); };
  $('#p-date', v).onchange = e => { p.date = e.target.value; save(); };
  $('#p-status', v).onchange = e => { p.status = e.target.value; save(); };
  $('#p-num', v).onchange = e => { const n = parseInt(e.target.value, 10); if (n > 0) { p.number = n; save(); } };
  $('#p-level', v).onchange = e => { p.level = +e.target.value; S.level = p.level; save().then(() => renderPlan(id)); };
  $('#p-delete', v).onclick = async () => {
    if (!await confirmDialog('Delete this plan?', `Level ${p.level} · Plan ${pad2(p.number)} and all its photos and recordings will be removed from this device. Export it first if you want a copy.`, 'Delete', true)) return;
    const ids = planBlobIds(p); ids.forEach(dropUrl);
    await DB.delMany('blobs', ids); await DB.del('plans', p.id);
    S.plans = S.plans.filter(x => x.id !== p.id); toast('Plan deleted'); location.hash = '#/';
  };
  $('#p-export', v).onclick = () => exportPlan(p);

  // routines
  $$('[data-ri]', v).forEach(cb => cb.onchange = () => { p.routines[+cb.dataset.ri].done = cb.checked; cb.closest('li').classList.toggle('checked', cb.checked); save(); });
  $$('[data-rdel]', v).forEach(b => b.onclick = () => { p.routines.splice(+b.dataset.rdel, 1); save().then(() => renderPlan(id)); });
  $('#r-add', v).onclick = async () => {
    const t = await textPrompt('Add routine', '', 'e.g. Review last session’s recordings');
    if (t) { p.routines.push({ text: t, done: false }); await save(); renderPlan(id); }
  };
  $('#r-reset', v).onclick = async () => {
    if (p.routines.length && !await confirmDialog('Reset routines?', `Replace this plan’s routines with your standard Level ${p.level} routines. Checkmarks will be cleared.`, 'Reset')) return;
    p.routines = (S.routines[p.level] || []).map(text => ({ text, done: false })); await save(); renderPlan(id);
  };
  const rc = $('#r-copy', v);
  if (rc) rc.onclick = async () => {
    const pick = await modal(`<div class="sheet-head"><h2>Copy routines from</h2></div>
      <ul class="export-list">${others.map(o => `<li><span>Plan ${pad2(o.number)} — ${esc(planTitle(o))} <span class="muted">(${o.routines.length})</span></span><button class="btn small" data-close="${o.id}">Copy</button></li>`).join('')}</ul>
      <div class="actions"><button class="btn" data-close="">Cancel</button></div>`);
    const o = pick && planById(pick);
    if (o) { p.routines = o.routines.map(r => ({ text: r.text, done: false })); await save(); renderPlan(id); }
  };

  // lessons
  $$('[data-ltitle]', v).forEach(inp => inp.onchange = () => { p.lessons[+inp.dataset.ltitle].title = inp.value.trim(); save(); });
  const move = (arr, i, d) => { const j = i + d; if (j < 0 || j >= arr.length) return; [arr[i], arr[j]] = [arr[j], arr[i]]; };
  $$('[data-lup]', v).forEach(b => b.onclick = () => { move(p.lessons, +b.dataset.lup, -1); save().then(() => renderPlan(id)); });
  $$('[data-ldown]', v).forEach(b => b.onclick = () => { move(p.lessons, +b.dataset.ldown, 1); save().then(() => renderPlan(id)); });
  $$('[data-lexport]', v).forEach(b => b.onclick = () => exportLesson(p, +b.dataset.lexport));
  $$('[data-ldel]', v).forEach(b => b.onclick = async () => {
    const l = p.lessons[+b.dataset.ldel];
    if (!await confirmDialog('Delete lesson?', `“${esc(l.title)}” and its ${l.items.length} items will be removed.`, 'Delete', true)) return;
    const ids = []; l.items.forEach(it => { if (it.imageId) ids.push(it.imageId); it.recordings.forEach(r => ids.push(r.blobId)); });
    await DB.delMany('blobs', ids); p.lessons.splice(+b.dataset.ldel, 1); await save(); renderPlan(id);
  });
  $('#add-lesson', v).onclick = async () => {
    const t = await textPrompt('New lesson', '', 'e.g. Market vocabulary');
    if (t) { p.lessons.push(newLesson(t)); await save(); renderPlan(id); }
  };
  $('#import-lesson', v).onclick = async () => {
    const files = await pickFiles({ accept: '.zip,application/zip' });
    if (files[0]) await importLessonFileInto(p, files[0]);
  };
  $$('[data-additem]', v).forEach(b => b.onclick = async () => {
    const li = +b.dataset.additem; const it = newItem(''); p.lessons[li].items.push(it); await save();
    await editItem(p, li, p.lessons[li].items.length - 1, true); renderPlan(id);
  });
  $$('[data-addphotos]', v).forEach(b => b.onclick = async () => {
    const li = +b.dataset.addphotos;
    const files = await pickFiles({ accept: 'image/*', multiple: true });
    if (!files.length) return;
    for (const f of files) { const it = newItem(f.name.replace(/\.[^.]+$/, '')); it.imageId = await putBlob(f, f.name); it.imageName = 'image.' + (extOf(f.name) || 'jpeg'); p.lessons[li].items.push(it); }
    await save(); toast(`Added ${files.length} photo${files.length === 1 ? '' : 's'}`); renderPlan(id);
  });
  $$('[data-item]', v).forEach(b => b.onclick = async () => { const [li, ii] = b.dataset.item.split(':').map(Number); await editItem(p, li, ii); renderPlan(id); });
  for (const el of $$('[data-img]', v)) { if (el.dataset.img) blobUrl(el.dataset.img).then(u => { if (u) el.style.backgroundImage = `url("${u}")`; }); }
}

function textPrompt(title, value = '', placeholder = '') {
  return new Promise(resolve => {
    modal(`<div class="sheet-head"><h2>${esc(title)}</h2></div>
      <form id="tp"><input class="input" style="width:100%" id="tp-in" value="${esc(value)}" placeholder="${esc(placeholder)}" autofocus>
      <div class="actions"><button type="button" class="btn" data-close="">Cancel</button><button class="btn primary" type="submit">Save</button></div></form>`,
      { narrow: true, onOpen: (sh, close) => { $('#tp', sh).onsubmit = e => { e.preventDefault(); close($('#tp-in', sh).value.trim()); }; } })
      .then(v => resolve(v || null));
  });
}

/* ---------- Item editor ---------- */
function editItem(p, li, ii, isNew = false) {
  const lesson = p.lessons[li];
  const it = lesson.items[ii];
  return modal(`<div class="sheet-head"><h2>${isNew ? 'New item' : 'Item ' + pad2(ii + 1)}</h2><button class="btn ghost icon" data-close="" aria-label="Close">${ICON.x}</button></div>
    <div class="editor-img" id="e-img">${ICON.image}</div>
    <div class="row"><button class="btn small" id="e-photo">${it.imageId ? 'Replace photo' : 'Add photo'}</button>${it.imageId ? '<button class="btn small ghost danger" id="e-rmphoto">Remove photo</button>' : ''}</div>
    <label class="label" for="e-label">Label / prompt</label>
    <input class="input" style="width:100%" id="e-label" value="${esc(it.label)}" placeholder="e.g. potong bawang" ${isNew ? 'autofocus' : ''}>
    <span class="label">Recordings</span>
    <ul class="rec-list" id="e-recs"></ul>
    <div class="row"><button class="btn rec" id="e-rec">${ICON.mic} Record</button><button class="btn small" id="e-addaudio">Add audio file</button></div>
    <label class="label" for="e-trans">Transcription</label>
    <textarea class="input" id="e-trans" placeholder="What the helper said">${esc(it.transcription)}</textarea>
    <label class="label" for="e-notes">Notes</label>
    <textarea class="input" id="e-notes" placeholder="Meaning, grammar, culture notes">${esc(it.notes)}</textarea>
    <div class="actions">
      <button class="btn ghost danger" id="e-del">${ICON.trash} Delete item</button>
      <div class="spacer"></div>
      <button class="btn ghost icon" id="e-up" ${ii === 0 ? 'disabled' : ''} aria-label="Move earlier">${ICON.up}</button>
      <button class="btn ghost icon" id="e-down" ${ii === lesson.items.length - 1 ? 'disabled' : ''} aria-label="Move later">${ICON.down}</button>
      <button class="btn primary" data-close="">Done</button>
    </div>`, {
    onOpen: (sh, close) => {
      const save = () => savePlan(p);
      const paintImg = async () => {
        const box = $('#e-img', sh);
        const u = await blobUrl(it.imageId);
        box.style.backgroundImage = u ? `url("${u}")` : ''; box.innerHTML = u ? '' : ICON.image;
      };
      const paintRecs = () => {
        const ul = $('#e-recs', sh);
        ul.innerHTML = it.recordings.length ? it.recordings.map((r, i) => `<li>
          <button class="play-btn" data-play="${i}" aria-label="Play">${ICON.play}</button>
          <input class="rec-name" value="${esc(r.name)}" data-rname="${i}" aria-label="Recording name">
          <button class="btn ghost icon" data-rup="${i}" ${i === 0 ? 'disabled' : ''} aria-label="Move up">${ICON.up}</button>
          <button class="btn ghost icon danger" data-rdel="${i}" aria-label="Delete recording">${ICON.trash}</button></li>`).join('')
          : '<li class="muted small" style="border-style:dashed">No recordings yet</li>';
        $$('[data-play]', ul).forEach(b => b.onclick = () => Player.play(it.recordings[+b.dataset.play].blobId, b));
        $$('[data-rname]', ul).forEach(inp => inp.onchange = () => { it.recordings[+inp.dataset.rname].name = inp.value.trim() || it.recordings[+inp.dataset.rname].name; save(); });
        $$('[data-rup]', ul).forEach(b => b.onclick = () => { const i = +b.dataset.rup; [it.recordings[i - 1], it.recordings[i]] = [it.recordings[i], it.recordings[i - 1]]; save(); paintRecs(); });
        $$('[data-rdel]', ul).forEach(b => b.onclick = async () => {
          if (!await confirmDialog('Delete recording?', 'This recording will be removed from this device.', 'Delete', true)) return;
          const [r] = it.recordings.splice(+b.dataset.rdel, 1); Player.stop(); dropUrl(r.blobId); await DB.del('blobs', r.blobId); await save(); paintRecs();
        });
      };
      paintImg(); paintRecs();
      $('#e-label', sh).onchange = e => { it.label = e.target.value.trim(); save(); };
      $('#e-trans', sh).onchange = e => { it.transcription = e.target.value; save(); };
      $('#e-notes', sh).onchange = e => { it.notes = e.target.value; save(); };
      $('#e-photo', sh).onclick = async () => {
        const [f] = await pickFiles({ accept: 'image/*' }); if (!f) return;
        if (it.imageId) { dropUrl(it.imageId); await DB.del('blobs', it.imageId); }
        it.imageId = await putBlob(f, f.name); it.imageName = 'image.' + (extOf(f.name) || 'jpeg');
        if (!it.label) { it.label = f.name.replace(/\.[^.]+$/, ''); $('#e-label', sh).value = it.label; }
        await save(); paintImg(); $('#e-photo', sh).textContent = 'Replace photo';
      };
      const rm = $('#e-rmphoto', sh);
      if (rm) rm.onclick = async () => { dropUrl(it.imageId); await DB.del('blobs', it.imageId); it.imageId = null; it.imageName = ''; await save(); paintImg(); rm.remove(); };
      $('#e-addaudio', sh).onclick = async () => {
        const files = await pickFiles({ accept: 'audio/*,.m4a,.mp3,.wav,.aac', multiple: true });
        for (const f of files) it.recordings.push({ id: uid(), name: f.name, blobId: await putBlob(f, f.name) });
        if (files.length) { await save(); paintRecs(); }
      };
      const recBtn = $('#e-rec', sh);
      recBtn.onclick = async () => {
        if (!Recorder.supported) { toast('Recording isn’t supported in this browser'); return; }
        if (!Recorder.active) {
          try { await Recorder.start(); } catch (e) { toast('Microphone access was blocked'); return; }
          recBtn.innerHTML = '<span class="recording-dot"></span> Stop';
        } else {
          const blob = await Recorder.stop(); recBtn.innerHTML = ICON.mic + ' Record';
          if (blob && blob.size) { const name = nextRecName(it, blob.type); it.recordings.push({ id: uid(), name, blobId: await putBlob(blob, name) }); await save(); paintRecs(); }
        }
      };
      $('#e-del', sh).onclick = async () => {
        if (!await confirmDialog('Delete item?', 'Its photo and recordings will be removed from this device.', 'Delete', true)) return;
        const ids = [it.imageId, ...it.recordings.map(r => r.blobId)].filter(Boolean);
        await DB.delMany('blobs', ids); lesson.items.splice(ii, 1); await save(); close(null);
      };
      const mv = async d => { const j = ii + d; [lesson.items[ii], lesson.items[j]] = [lesson.items[j], lesson.items[ii]]; await save(); close(null); };
      $('#e-up', sh).onclick = () => mv(-1);
      $('#e-down', sh).onclick = () => mv(1);
    },
  }).then(async () => { Player.stop(); if (Recorder.active) await Recorder.stop(); });
}

/* ---------- Session mode ---------- */
async function renderSession(id, startLesson) {
  const p = planById(id);
  if (!p) { location.hash = '#/'; return; }
  const items = [];
  p.lessons.forEach((l, li) => l.items.forEach((it, ii) => items.push({ l, li, it, ii })));
  if (!items.length) { toast('This plan has no items yet'); location.hash = '#/plan/' + id; return; }
  let idx = Math.max(0, items.findIndex(x => x.li >= startLesson));
  let auto = false;
  const v = $('#view');
  const wrap = document.createElement('div');
  wrap.className = 'session';
  v.innerHTML = ''; v.appendChild(wrap);
  const exit = () => { auto = false; Player.onEnd = null; Player.stop(); if (Recorder.active) Recorder.stop(); document.removeEventListener('keydown', onKey); location.hash = '#/plan/' + id; };

  async function paint() {
    const { l, it, ii } = items[idx];
    const u = await blobUrl(it.imageId);
    wrap.innerHTML = `
      <div class="session-top">
        <button class="btn icon" id="s-exit" aria-label="Exit session">${ICON.x}</button>
        <div class="title">Plan ${pad2(p.number)} · ${esc(l.title)} · ${ii + 1}/${l.items.length}</div>
        <button class="btn small" id="s-auto">${auto ? 'Stop auto-play' : 'Auto-play'}</button>
      </div>
      <div class="session-stage" id="s-stage">${u ? `<img src="${u}" alt="${esc(it.label)}">` : `<div class="noimg">${esc(it.label || '—')}</div>`}</div>
      <div class="session-bottom">
        <div class="session-progress"><div style="width:${((idx + 1) / items.length) * 100}%"></div></div>
        <div class="session-label">${esc(it.label)}</div>
        <div class="session-controls">
          <button class="btn icon" id="s-prev" ${idx === 0 ? 'disabled' : ''} aria-label="Previous">${ICON.prev}</button>
          ${it.recordings.map((r, i) => `<button class="play-btn" data-sp="${i}" aria-label="Play ${esc(r.name)}">${ICON.play}</button>`).join('')}
          <button class="btn rec" id="s-rec">${Recorder.active ? '<span class="recording-dot"></span> Stop' : ICON.mic + ' Record'}</button>
          <button class="btn icon" id="s-next" ${idx === items.length - 1 ? 'disabled' : ''} aria-label="Next">${ICON.next}</button>
        </div>
      </div>`;
    $('#s-exit', wrap).onclick = exit;
    $('#s-prev', wrap).onclick = () => go(-1);
    $('#s-next', wrap).onclick = () => go(1);
    $$('[data-sp]', wrap).forEach(b => b.onclick = () => { Player.onEnd = null; Player.play(it.recordings[+b.dataset.sp].blobId, b); });
    $('#s-auto', wrap).onclick = () => { auto = !auto; if (auto) playAuto(); else { Player.onEnd = null; Player.stop(); } $('#s-auto', wrap).textContent = auto ? 'Stop auto-play' : 'Auto-play'; };
    const rb = $('#s-rec', wrap);
    rb.onclick = async () => {
      if (!Recorder.supported) { toast('Recording isn’t supported in this browser'); return; }
      if (!Recorder.active) {
        auto = false; Player.onEnd = null; Player.stop();
        try { await Recorder.start(); } catch (e) { toast('Microphone access was blocked'); return; }
        rb.innerHTML = '<span class="recording-dot"></span> Stop';
      } else {
        const blob = await Recorder.stop();
        if (blob && blob.size) { const name = nextRecName(it, blob.type); it.recordings.push({ id: uid(), name, blobId: await putBlob(blob, name) }); await savePlan(p); toast('Saved ' + name); }
        paint();
      }
    };
    // swipe
    const st = $('#s-stage', wrap); let x0 = null;
    st.addEventListener('touchstart', e => { x0 = e.touches[0].clientX; }, { passive: true });
    st.addEventListener('touchend', e => { if (x0 == null) return; const dx = e.changedTouches[0].clientX - x0; if (Math.abs(dx) > 50) go(dx < 0 ? 1 : -1); x0 = null; });
  }
  function playAuto() {
    const it = items[idx].it;
    const btn = $('[data-sp="0"]', wrap);
    if (!it.recordings.length) { setTimeout(() => { if (auto && idx < items.length - 1) { idx++; paint().then(playAuto); } else auto = false; }, 2500); return; }
    Player.onEnd = () => setTimeout(() => { if (!auto) return; if (idx < items.length - 1) { idx++; paint().then(playAuto); } else { auto = false; paint(); } }, 1200);
    Player.play(it.recordings[0].blobId, btn);
  }
  async function go(d) {
    if (Recorder.active) return;
    const n = idx + d; if (n < 0 || n >= items.length) return;
    Player.onEnd = null; Player.stop(); idx = n; await paint(); if (auto) playAuto();
  }
  const onKey = e => {
    if (!wrap.isConnected) { document.removeEventListener('keydown', onKey); return; }
    if (e.key === 'ArrowRight') go(1); else if (e.key === 'ArrowLeft') go(-1); else if (e.key === 'Escape') exit();
    else if (e.key === ' ') { e.preventDefault(); const b = $('[data-sp="0"]', wrap); if (b) b.click(); }
  };
  document.addEventListener('keydown', onKey);
  paint();
}

/* ---------- Routines templates ---------- */
function renderRoutines() {
  const v = $('#view');
  v.innerHTML = `<div class="page-head"><div><h1>Routines</h1><div class="muted small">Your standard routines for each level. New plans start with these.</div></div></div>
    ${LEVELS.map(l => `<section class="panel"><div class="panel-head"><h2>Level ${l}</h2><button class="btn small" data-radd="${l}">+ Add</button></div>
      ${S.routines[l].length ? `<ul class="routine-list">${S.routines[l].map((t, i) => `<li><span>${esc(t)}</span>
        <button class="btn ghost icon" data-rup="${l}:${i}" ${i === 0 ? 'disabled' : ''} aria-label="Move up">${ICON.up}</button>
        <button class="btn ghost icon" data-redit="${l}:${i}" aria-label="Edit">✎</button>
        <button class="btn ghost icon" data-rdel="${l}:${i}" aria-label="Remove">${ICON.x}</button></li>`).join('')}</ul>`
      : '<p class="muted small">No routines yet.</p>'}
      <div class="row" style="margin-top:10px"><button class="btn ghost small" data-rpaste="${l}">Paste a list</button>${S.plans.some(p => p.level === l) ? `<button class="btn ghost small" data-rapply="${l}">Apply to all Level ${l} plans</button>` : ''}</div>
    </section>`).join('')}`;
  const save = () => saveMeta('routines', S.routines).then(renderRoutines);
  $$('[data-radd]', v).forEach(b => b.onclick = async () => { const t = await textPrompt(`Add Level ${b.dataset.radd} routine`); if (t) { S.routines[b.dataset.radd].push(t); save(); } });
  $$('[data-redit]', v).forEach(b => b.onclick = async () => { const [l, i] = b.dataset.redit.split(':').map(Number); const t = await textPrompt('Edit routine', S.routines[l][i]); if (t) { S.routines[l][i] = t; save(); } });
  $$('[data-rdel]', v).forEach(b => b.onclick = () => { const [l, i] = b.dataset.rdel.split(':').map(Number); S.routines[l].splice(i, 1); save(); });
  $$('[data-rup]', v).forEach(b => b.onclick = () => { const [l, i] = b.dataset.rup.split(':').map(Number); const a = S.routines[l]; [a[i - 1], a[i]] = [a[i], a[i - 1]]; save(); });
  $$('[data-rpaste]', v).forEach(b => b.onclick = async () => {
    const l = b.dataset.rpaste;
    const txt = await modal(`<div class="sheet-head"><h2>Paste Level ${l} routines</h2></div><p class="muted small">One routine per line. These are added to the end of the list.</p>
      <textarea class="input" id="rp" style="min-height:180px" autofocus></textarea>
      <div class="actions"><button class="btn" data-close="">Cancel</button><button class="btn primary" id="rp-ok">Add</button></div>`,
      { onOpen: (sh, close) => { $('#rp-ok', sh).onclick = () => close($('#rp', sh).value); } });
    if (txt) { txt.split('\n').map(s => s.replace(/^\s*([-*•]|\d+[.)])\s*/, '').trim()).filter(Boolean).forEach(t => S.routines[l].push(t)); save(); }
  });
  $$('[data-rapply]', v).forEach(b => b.onclick = async () => {
    const l = +b.dataset.rapply;
    if (!await confirmDialog('Apply to all plans?', `Every Level ${l} plan’s routines will be replaced with this list. Checkmarks are cleared.`, 'Apply')) return;
    const ps = S.plans.filter(p => p.level === l); ps.forEach(p => { p.routines = S.routines[l].map(text => ({ text, done: false })); });
    await DB.putMany('plans', ps); toast(`Updated ${ps.length} plans`);
  });
}

/* ---------- Culture questions ---------- */
function renderCulture() {
  const v = $('#view'); const c = S.culture;
  const total = c.sections.reduce((n, s) => n + s.subs.reduce((m, su) => m + su.questions.length, 0), 0);
  const answered = c.sections.reduce((n, s) => n + s.subs.reduce((m, su) => m + su.questions.filter(q => q.a.trim()).length, 0), 0);
  v.innerHTML = `<div class="page-head"><div><h1>Culture questions</h1><div class="muted small">${answered} of ${total} answered</div></div><div class="spacer"></div>
    <label class="row small muted"><input type="checkbox" id="c-open"> Only unanswered</label>
    <button class="btn" id="c-import">Import .md</button><button class="btn" id="c-export">${ICON.share} Export .md</button></div>
    ${c.sections.map((s, si) => `<div class="culture-sec"><h2>${esc(s.title)}</h2>
      ${s.subs.map((su, ui) => { const a = su.questions.filter(q => q.a.trim()).length; return `<details class="sub" data-sub="${si}:${ui}"><summary>${esc(su.title)}<span class="count muted small">${a}/${su.questions.length}</span></summary>
        ${su.questions.map((q, qi) => `<div class="q ${q.a.trim() ? 'answered' : ''}"><p>${qi + 1}. ${esc(q.q)}</p><textarea class="input" data-q="${si}:${ui}:${qi}" placeholder="Your observations…">${esc(q.a)}</textarea></div>`).join('')}
      </details>`; }).join('')}</div>`).join('')}`;
  $$('[data-q]', v).forEach(t => t.onchange = () => { const [si, ui, qi] = t.dataset.q.split(':').map(Number); c.sections[si].subs[ui].questions[qi].a = t.value; t.closest('.q').classList.toggle('answered', !!t.value.trim()); saveMeta('culture', c); });
  $('#c-open', v).onchange = e => { $$('.q', v).forEach(q => q.classList.toggle('hidden', e.target.checked && q.classList.contains('answered'))); if (e.target.checked) $$('details.sub', v).forEach(d => d.open = true); };
  $('#c-export', v).onclick = () => saveFile(new Blob([cultureToMd(c)], { type: 'text/markdown' }), 'Culture Questions.md');
  $('#c-import', v).onclick = async () => {
    const [f] = await pickFiles({ accept: '.md,.txt,text/markdown,text/plain' }); if (!f) return;
    await importCultureMd(await f.text()); renderCulture();
  };
}
function parseCultureMd(src) {
  const secs = []; let sec = null, sub = null, q = null;
  for (const line of src.split(/\r?\n/)) {
    const m = /^(#{2,4})\s*(.*?)\s*$/.exec(line);
    if (m) {
      const lvl = m[1].length, t = m[2]; if (!t) { q = null; continue; }
      if (lvl === 2) { sec = { title: t, subs: [] }; secs.push(sec); sub = null; q = null; }
      else if (lvl === 3) { if (!sec) { sec = { title: 'Questions', subs: [] }; secs.push(sec); } sub = { title: t, questions: [] }; sec.subs.push(sub); q = null; }
      else { if (!sub) { if (!sec) { sec = { title: 'Questions', subs: [] }; secs.push(sec); } sub = { title: 'General', questions: [] }; sec.subs.push(sub); } q = { q: t.replace(/^\d+\.\s*/, ''), a: '' }; sub.questions.push(q); }
    } else if (q && (line.trim() || q.a)) q.a += (q.a ? '\n' : '') + line;
  }
  secs.forEach(s => s.subs.forEach(su => su.questions.forEach(x => { x.a = x.a.replace(/\s+$/, ''); })));
  return { sections: secs.filter(s => s.subs.length) };
}
function cultureToMd(c) {
  let out = '# Culture Questions\n\n';
  for (const s of c.sections) { out += `## ${s.title}\n\n`; for (const su of s.subs) { out += `### ${su.title}\n\n`; su.questions.forEach((q, i) => { out += `#### ${i + 1}.  ${q.q}\n\n${q.a ? q.a + '\n' : ''}\n\n`; }); } }
  return out;
}
async function importCultureMd(text) {
  const inc = parseCultureMd(text);
  if (!inc.sections.length) { toast('No culture questions found in that file'); return false; }
  // merge answers into existing questions by matching text; add new ones
  const norm = s => s.toLowerCase().replace(/[^a-z0-9]+/g, '');
  const cur = S.culture; let filled = 0, added = 0;
  for (const s of inc.sections) {
    let cs = cur.sections.find(x => norm(x.title) === norm(s.title)); if (!cs) { cs = { title: s.title, subs: [] }; cur.sections.push(cs); }
    for (const su of s.subs) {
      let cu = cs.subs.find(x => norm(x.title) === norm(su.title)); if (!cu) { cu = { title: su.title, questions: [] }; cs.subs.push(cu); }
      for (const q of su.questions) {
        const cq = cu.questions.find(x => norm(x.q) === norm(q.q));
        if (cq) { if (q.a.trim() && q.a !== cq.a) { cq.a = q.a; filled++; } }
        else { cu.questions.push(q); added++; }
      }
    }
  }
  await saveMeta('culture', cur);
  toast(`Culture questions imported (${filled} answers updated, ${added} new questions)`);
  return true;
}

/* ---------- Export ---------- */
function planToZipTree(p, lessonIdxs) {
  // returns { files: [{path, blobId}], manifestPlan }
  const base = `Level ${p.level}/Plan ${pad2(p.number)}`;
  const files = [];
  const lessons = [];
  lessonIdxs.forEach((li, k) => {
    const l = p.lessons[li];
    const lpath = `${base}/${pad2(k + 1)} - ${safeName(l.title)}`;
    const items = l.items.map((it, ii) => {
      const ipath = `${lpath}/${pad2(ii + 1)} - ${safeName(it.label || 'item')}`;
      const out = { label: it.label, transcription: it.transcription, notes: it.notes, image: null, recordings: [] };
      if (it.imageId) { const name = it.imageName || 'image.jpeg'; out.image = `${ipath}/${name}`; files.push({ path: out.image, blobId: it.imageId }); }
      const used = new Set();
      it.recordings.forEach(r => {
        let name = safeName(r.name || 'recording.m4a'); if (!extOf(name)) name += '.m4a';
        while (used.has(name)) name = name.replace(/(\.[^.]+)$/, '-1$1'); used.add(name);
        files.push({ path: `${ipath}/${name}`, blobId: r.blobId }); out.recordings.push({ name: r.name, path: `${ipath}/${name}` });
      });
      return out;
    });
    lessons.push({ title: l.title, notes: l.notes, path: lpath, items });
  });
  const manifestPlan = { level: p.level, number: p.number, title: p.title, date: p.date, status: p.status, notes: p.notes, routines: p.routines, lessons };
  return { files, manifestPlan };
}
async function buildZip(manifest, files, onProgress) {
  const zip = new JSZip();
  zip.file('lessonplan.json', JSON.stringify(manifest, null, 2));
  let i = 0;
  for (const f of files) {
    const rec = await DB.get('blobs', f.blobId);
    if (rec) zip.file(f.path, rec.blob, { binary: true, compression: 'STORE' });
    if (onProgress) onProgress(++i / files.length);
  }
  return zip.generateAsync({ type: 'blob', mimeType: 'application/zip', compression: 'STORE' });
}
async function exportPlan(p) {
  toast('Preparing plan file…', 60000);
  const { files, manifestPlan } = planToZipTree(p, p.lessons.map((_, i) => i));
  const blob = await buildZip({ app: APP_ID, version: FORMAT_VERSION, kind: 'plan', exportedAt: new Date().toISOString(), plans: [manifestPlan] }, files);
  $('#toast').classList.remove('show');
  await saveFile(blob, `L${p.level} Plan ${pad2(p.number)}${fileTitle(planTitle(p)) ? ' - ' + fileTitle(planTitle(p)) : ''}.zip`);
}
async function exportLesson(p, li) {
  toast('Preparing lesson file…', 60000);
  const { files, manifestPlan } = planToZipTree(p, [li]);
  const blob = await buildZip({ app: APP_ID, version: FORMAT_VERSION, kind: 'lesson', exportedAt: new Date().toISOString(), plans: [manifestPlan] }, files);
  $('#toast').classList.remove('show');
  await saveFile(blob, `L${p.level} Plan ${pad2(p.number)} lesson${fileTitle(p.lessons[li].title) ? ' - ' + fileTitle(p.lessons[li].title) : ''}.zip`);
}
async function exportMany(plans, name, onProgress) {
  const all = []; const mplans = [];
  for (const p of plans) { const t = planToZipTree(p, p.lessons.map((_, i) => i)); all.push(...t.files); mplans.push(t.manifestPlan); }
  const blob = await buildZip({ app: APP_ID, version: FORMAT_VERSION, kind: 'backup', exportedAt: new Date().toISOString(), plans: mplans, routines: S.routines, culture: S.culture }, all, onProgress);
  await saveFile(blob, name);
}

/* ---------- Import ---------- */
// entries: [{ path: 'Level 1/Plan 01/01 - X/01 - y/image.png', file: Blob }]
async function entriesFromFiles(files) {
  const out = [];
  for (const f of files) {
    const path = (f.webkitRelativePath || f._path || f.name).replace(/^\/+/, '');
    if (/\.zip$/i.test(f.name)) out.push(...await entriesFromZip(f));
    else out.push({ path, file: f });
  }
  return out;
}
async function entriesFromZip(file) {
  const zip = await JSZip.loadAsync(file);
  const out = [];
  const names = Object.keys(zip.files).filter(n => !zip.files[n].dir && !/(^|\/)(__MACOSX|\.DS_Store)/.test(n));
  for (const n of names) {
    const ext = extOf(n);
    const blob = await zip.files[n].async('blob');
    out.push({ path: n, file: new Blob([blob], { type: MIME[ext] || '' }) });
  }
  return out;
}
async function entriesFromDrop(dt) {
  const items = [...dt.items].map(i => i.webkitGetAsEntry && i.webkitGetAsEntry()).filter(Boolean);
  if (!items.length) return entriesFromFiles([...dt.files]);
  const files = [];
  const walk = (entry, prefix) => new Promise(resolve => {
    if (entry.isFile) entry.file(f => { f._path = prefix + f.name; files.push(f); resolve(); }, () => resolve());
    else if (entry.isDirectory) {
      const reader = entry.createReader(); const all = [];
      const readBatch = () => reader.readEntries(async batch => { if (!batch.length) { for (const e of all) await walk(e, prefix + entry.name + '/'); resolve(); } else { all.push(...batch); readBatch(); } }, () => resolve());
      readBatch();
    } else resolve();
  });
  for (const e of items) await walk(e, '');
  return entriesFromFiles(files);
}

function parseImmerse(entries) {
  // group into plans by path segments
  const plans = new Map(); let culture = null; const skipped = [];
  for (const e of entries) {
    const segs = e.path.split('/').filter(Boolean);
    const fname = segs[segs.length - 1];
    if (!fname || fname === '.DS_Store' || segs.includes('__MACOSX') || fname === 'lessonplan.json') continue;
    if (/culture/i.test(fname) && /\.(md|txt)$/i.test(fname)) { culture = e; continue; }
    const pi = segs.findIndex(s => /^plan\s*\d+$/i.test(s));
    if (pi < 0 || segs.length < pi + 3) { skipped.push(e.path); continue; }
    const li = segs.slice(0, pi).reverse().find(s => /^level\s*\d+$/i.test(s));
    const level = li ? parseInt(li.replace(/\D/g, ''), 10) : null;
    const number = parseInt(segs[pi].replace(/\D/g, ''), 10);
    const key = `${level ?? '?'}|${number}`;
    if (!plans.has(key)) plans.set(key, { level, number, lessons: new Map() });
    const plan = plans.get(key);
    const lessonFolder = segs[pi + 1];
    if (!plan.lessons.has(lessonFolder)) plan.lessons.set(lessonFolder, new Map());
    const lesson = plan.lessons.get(lessonFolder);
    const itemFolder = segs.length >= pi + 4 ? segs[pi + 2] : fname.replace(/\.[^.]+$/, '');
    if (!lesson.has(itemFolder)) lesson.set(itemFolder, []);
    lesson.get(itemFolder).push({ name: fname, file: e.file, path: e.path });
  }
  const out = [];
  for (const pl of plans.values()) {
    const lessons = [...pl.lessons.keys()].sort(numericSort).map(lf => {
      const items = [...pl.lessons.get(lf).keys()].sort(numericSort).map(itf => {
        const files = pl.lessons.get(lf).get(itf);
        const img = files.find(f => IMAGE_EXT.includes(extOf(f.name)) && /^image\./i.test(f.name)) || files.find(f => IMAGE_EXT.includes(extOf(f.name)));
        const recs = files.filter(f => AUDIO_EXT.includes(extOf(f.name))).sort((a, b) => numericSort(a.name, b.name));
        const txt = files.filter(f => /\.(txt|md)$/i.test(f.name));
        return { label: splitNumbered(itf).title, img, recs, txt };
      });
      return { title: splitNumbered(lf).title, items };
    });
    out.push({ level: pl.level, number: pl.number, lessons });
  }
  out.sort((a, b) => (a.level ?? 0) - (b.level ?? 0) || a.number - b.number);
  return { plans: out, culture, skipped };
}

async function runImport(entries, ui = {}) {
  const progress = ui.progress || (() => {});
  // Our own format?
  const man = entries.find(e => /(^|\/)lessonplan\.json$/.test(e.path));
  let manifest = null;
  if (man) { try { manifest = JSON.parse(await man.file.text()); } catch (e) { manifest = null; } }
  const byPath = new Map(entries.map(e => [e.path.replace(/^.*?(Level \d+\/Plan \d+\/)/, '$1'), e.file]));
  const findBlob = path => byPath.get(path) || byPath.get(path.replace(/^.*?(Level \d+\/Plan \d+\/)/, '$1'));

  let incoming = []; // [{level, number, build: async () => plan}]
  let cultureEntry = null;
  if (manifest && manifest.app === APP_ID) {
    if (manifest.kind === 'lesson' && ui.intoPlan) return importLessonManifest(ui.intoPlan, manifest, findBlob);
    for (const mp of manifest.plans || []) incoming.push({ level: mp.level, number: mp.number, label: mp.title || mp.lessons.map(l => l.title).join(' · '), lessonCount: mp.lessons.length, kind: manifest.kind, source: { type: 'manifest', mp } });
    if (manifest.kind === 'backup') { if (manifest.routines) { S.routines = Object.assign(S.routines, manifest.routines); await saveMeta('routines', S.routines); } if (manifest.culture) { S.culture = manifest.culture; await saveMeta('culture', S.culture); } }
  } else {
    const parsed = parseImmerse(entries);
    cultureEntry = parsed.culture;
    for (const ip of parsed.plans) incoming.push({ level: ip.level, number: ip.number, label: titleLessons(ip.lessons).join(' · '), lessonCount: ip.lessons.length, source: { type: 'immerse', ip } });
  }
  if (!incoming.length && !cultureEntry) { toast('Nothing to import — no Level/Plan folders found'); return null; }

  // Unknown level
  if (incoming.some(x => x.level == null)) {
    const lv = await choiceDialog('Which level?', 'Some plan folders weren’t inside a “Level” folder. Which level should they go in?', LEVELS.map(l => [String(l), 'Level ' + l, l === 1 ? 'primary' : '']));
    if (!lv) return null;
    incoming.filter(x => x.level == null).forEach(x => { x.level = +lv; });
  }
  // Conflicts
  const conflicts = incoming.filter(x => S.plans.some(p => p.level === x.level && p.number === x.number));
  let mode = 'replace';
  if (conflicts.length) {
    const list = conflicts.slice(0, 8).map(x => `Level ${x.level} · Plan ${pad2(x.number)}`).join('<br>') + (conflicts.length > 8 ? `<br>…and ${conflicts.length - 8} more` : '');
    mode = await choiceDialog(`${conflicts.length} plan${conflicts.length === 1 ? '' : 's'} already here`, `<p>${list}</p><p>Replace the copies on this device, skip them, or keep both (the imported one gets the next free plan number)?</p>`,
      [['skip', 'Skip'], ['both', 'Keep both'], ['replace', 'Replace', 'primary']]);
    if (!mode) return null;
  }

  const total = incoming.length; let done = 0, created = 0;
  for (const x of incoming) {
    const existing = S.plans.find(p => p.level === x.level && p.number === x.number);
    if (existing && mode === 'skip') { done++; continue; }
    let number = x.number;
    if (existing && mode === 'both') number = Math.max(0, ...S.plans.filter(p => p.level === x.level).map(p => p.number)) + 1;
    const plan = newPlan(x.level, number);
    if (x.source.type === 'immerse') await fillFromImmerse(plan, x.source.ip);
    else await fillFromManifest(plan, x.source.mp, findBlob);
    if (existing && mode === 'replace') {
      const ids = planBlobIds(existing); ids.forEach(dropUrl); await DB.delMany('blobs', ids); await DB.del('plans', existing.id);
      S.plans = S.plans.filter(p => p.id !== existing.id);
    }
    await savePlan(plan); S.plans.push(plan); created++;
    progress(++done / total, `Imported Level ${plan.level} · Plan ${pad2(plan.number)}`);
  }
  if (cultureEntry) await importCultureMd(await cultureEntry.file.text());
  return { created, total };
}
async function fillFromImmerse(plan, ip) {
  for (const l of ip.lessons) {
    const lesson = newLesson(l.title);
    for (const it of l.items) {
      const item = newItem(it.label);
      if (it.img) { item.imageId = await putBlob(withType(it.img.file, it.img.name), it.img.name); item.imageName = it.img.name; }
      for (const r of it.recs) item.recordings.push({ id: uid(), name: r.name, blobId: await putBlob(withType(r.file, r.name), r.name) });
      if (it.txt.length) item.transcription = (await Promise.all(it.txt.map(t => t.file.text()))).join('\n\n').trim();
      lesson.items.push(item);
    }
    plan.lessons.push(lesson);
  }
}
const withType = (blob, name) => (blob.type ? blob : new Blob([blob], { type: MIME[extOf(name)] || '' }));
async function fillFromManifest(plan, mp, findBlob) {
  Object.assign(plan, { title: mp.title || '', date: mp.date || '', status: mp.status || 'planned', notes: mp.notes || '', routines: (mp.routines || []).map(r => ({ text: r.text, done: !!r.done })) });
  for (const l of mp.lessons) plan.lessons.push(await lessonFromManifest(l, findBlob));
}
async function lessonFromManifest(l, findBlob) {
  const lesson = newLesson(l.title); lesson.notes = l.notes || '';
  for (const it of l.items) {
    const item = newItem(it.label); item.transcription = it.transcription || ''; item.notes = it.notes || '';
    if (it.image) { const b = findBlob(it.image); if (b) { const name = it.image.split('/').pop(); item.imageId = await putBlob(withType(b, name), name); item.imageName = name; } }
    for (const r of it.recordings || []) { const b = findBlob(r.path); if (b) { const name = r.path.split('/').pop(); item.recordings.push({ id: uid(), name: r.name || name, blobId: await putBlob(withType(b, name), name) }); } }
    lesson.items.push(item);
  }
  return lesson;
}
async function importLessonManifest(plan, manifest, findBlob) {
  const lessons = manifest.plans.flatMap(mp => mp.lessons);
  for (const l of lessons) plan.lessons.push(await lessonFromManifest(l, findBlob));
  await savePlan(plan);
  toast(`Added ${lessons.length} lesson${lessons.length === 1 ? '' : 's'}`);
  return { created: 0, lessons: lessons.length };
}
async function importLessonFileInto(plan, file) {
  try {
    const entries = await entriesFromZip(file);
    const man = entries.find(e => /(^|\/)lessonplan\.json$/.test(e.path));
    if (man) {
      const m = JSON.parse(await man.file.text());
      const byPath = new Map(entries.map(e => [e.path, e.file]));
      await importLessonManifest(plan, m, p => byPath.get(p));
    } else {
      const parsed = parseImmerse(entries);
      for (const ip of parsed.plans) { const tmp = newPlan(plan.level, 0); await fillFromImmerse(tmp, ip); plan.lessons.push(...tmp.lessons); }
      await savePlan(plan); toast('Lessons added');
    }
    renderPlan(plan.id);
  } catch (e) { console.error(e); toast('Couldn’t read that file'); }
}

/* ---------- Data page ---------- */
async function renderData() {
  const v = $('#view');
  const est = navigator.storage && navigator.storage.estimate ? await navigator.storage.estimate().catch(() => null) : null;
  const persisted = navigator.storage && navigator.storage.persisted ? await navigator.storage.persisted().catch(() => false) : false;
  const dirSupported = 'webkitdirectory' in document.createElement('input') && !/iPhone|iPad|iPod/.test(navigator.userAgent) && !(navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  v.innerHTML = `<div class="page-head"><div><h1>Import / Export</h1><div class="muted small">Everything is stored on this device only. Move plans between your Mac, iPad and iPhone with plan files (AirDrop, Files or iCloud Drive).</div></div></div>
  <div class="data-grid">
    <section class="panel">
      <div class="panel-head"><h2>Import</h2></div>
      <p class="small muted">Accepts your Immerse export folder (or any Level / Plan folder inside it), a zip of it, plan or lesson files from this app, and Culture Questions.md.</p>
      <div class="dropzone" id="drop">
        <div>${dirSupported ? 'Drop a folder or files here' : 'Choose a .zip plan file'}</div>
        <div class="row" style="justify-content:center;margin-top:12px">
          ${dirSupported ? '<button class="btn primary" id="imp-folder">Choose folder…</button>' : ''}
          <button class="btn ${dirSupported ? '' : 'primary'}" id="imp-files">Choose files…</button>
        </div>
        <div class="progress hidden" id="imp-prog"><div></div></div>
        <div class="small muted" id="imp-status" style="margin-top:8px"></div>
      </div>
      ${dirSupported ? '' : '<p class="small muted">On iPhone and iPad, import the full Immerse export on your Mac first, then send plan files across. A zipped export also works here.</p>'}
    </section>
    <section class="panel">
      <div class="panel-head"><h2>Export plans</h2></div>
      <div class="row" style="margin-bottom:10px">
        <select class="input" id="ex-level">${LEVELS.map(l => `<option value="${l}" ${l === S.level ? 'selected' : ''}>Level ${l}</option>`).join('')}</select>
        <button class="btn small" id="ex-level-all">Export whole level</button>
      </div>
      <ul class="export-list" id="ex-list"></ul>
    </section>
    <section class="panel">
      <div class="panel-head"><h2>Full backup</h2></div>
      <p class="small muted">One file with every plan, your routines and culture answers. Use this occasionally as a safety copy; day to day, send single plans.</p>
      <button class="btn" id="ex-all">Export everything</button>
      <div class="progress hidden" id="ex-prog"><div></div></div>
    </section>
    <section class="panel">
      <div class="panel-head"><h2>Storage on this device</h2></div>
      <p class="small">${S.plans.length} plans · ${S.plans.reduce((n, p) => n + itemCount(p), 0)} items · ${S.plans.reduce((n, p) => n + recCount(p), 0)} recordings</p>
      ${est ? `<p class="small muted">Using ${fmtBytes(est.usage || 0)}${est.quota ? ` of about ${fmtBytes(est.quota)} available` : ''}.</p>` : ''}
      <p class="small muted">${persisted ? 'Storage is marked persistent, so the browser won’t clear it to save space.' : 'Add this app to your Home Screen (iPhone/iPad) or Dock (Mac) so the browser keeps its data.'}</p>
      ${persisted ? '' : '<button class="btn small" id="persist">Ask to keep data</button>'}
      <div style="margin-top:14px"><button class="btn small ghost danger" id="wipe">Erase all data on this device</button></div>
    </section>
  </div>`;

  const prog = $('#imp-prog', v), status = $('#imp-status', v);
  const doImport = async getEntries => {
    prog.classList.remove('hidden'); prog.firstElementChild.style.width = '5%'; status.textContent = 'Reading files…';
    try {
      const entries = await getEntries();
      status.textContent = `Found ${entries.length} files…`;
      const res = await runImport(entries, { progress: (f, msg) => { prog.firstElementChild.style.width = Math.round(5 + f * 95) + '%'; status.textContent = msg; } });
      if (res) { status.textContent = `Done — ${res.created} plan${res.created === 1 ? '' : 's'} imported.`; toast(status.textContent); }
      else status.textContent = '';
    } catch (e) { console.error(e); status.textContent = 'Import failed: ' + (e.message || e); }
    prog.classList.add('hidden');
    renderExportList();
  };
  const bf = $('#imp-folder', v); if (bf) bf.onclick = async () => { const f = await pickFiles({ directory: true }); if (f.length) doImport(() => entriesFromFiles(f)); };
  $('#imp-files', v).onclick = async () => { const f = await pickFiles({ multiple: true, accept: '.zip,.md,.txt,application/zip' }); if (f.length) doImport(() => entriesFromFiles(f)); };
  const dz = $('#drop', v);
  dz.addEventListener('dragover', e => { e.preventDefault(); dz.classList.add('over'); });
  dz.addEventListener('dragleave', () => dz.classList.remove('over'));
  dz.addEventListener('drop', e => { e.preventDefault(); dz.classList.remove('over'); const dt = e.dataTransfer; doImport(() => entriesFromDrop(dt)); });

  const renderExportList = () => {
    const l = +$('#ex-level', v).value; const ul = $('#ex-list', v); const ps = plansIn(l);
    ul.innerHTML = ps.length ? ps.map(p => `<li><span>Plan ${pad2(p.number)} — ${esc(planTitle(p))}</span><button class="btn small" data-ex="${p.id}">${ICON.share}</button></li>`).join('') : '<li class="muted small">No plans in this level</li>';
    $$('[data-ex]', ul).forEach(b => b.onclick = () => exportPlan(planById(b.dataset.ex)));
  };
  renderExportList();
  $('#ex-level', v).onchange = renderExportList;
  const xp = $('#ex-prog', v);
  const withProg = async fn => { xp.classList.remove('hidden'); await fn(f => { xp.firstElementChild.style.width = Math.round(f * 100) + '%'; }); xp.classList.add('hidden'); };
  $('#ex-level-all', v).onclick = () => { const l = +$('#ex-level', v).value; const ps = plansIn(l); if (!ps.length) return toast('No plans in this level'); withProg(pr => exportMany(ps, `Level ${l} plans.zip`, pr)); };
  $('#ex-all', v).onclick = () => { if (!S.plans.length) return toast('Nothing to export yet'); withProg(pr => exportMany(S.plans.slice().sort((a, b) => a.level - b.level || a.number - b.number), `Lesson Plans backup ${today()}.zip`, pr)); };
  const ps = $('#persist', v); if (ps) ps.onclick = async () => { const ok = navigator.storage && navigator.storage.persist ? await navigator.storage.persist() : false; toast(ok ? 'Data will be kept' : 'The browser didn’t allow it yet — add the app to your Home Screen'); renderData(); };
  $('#wipe', v).onclick = async () => {
    if (!await confirmDialog('Erase everything?', 'All plans, photos, recordings, routines and culture answers on this device will be deleted. Other devices aren’t affected.', 'Erase', true)) return;
    await DB.tx('plans', 'readwrite', s => s.clear()); await DB.tx('blobs', 'readwrite', s => s.clear()); await DB.tx('meta', 'readwrite', s => s.clear());
    urlCache.forEach(u => URL.revokeObjectURL(u)); urlCache.clear();
    await loadAll(); toast('All data erased'); renderData();
  };
}

/* ---------- boot ---------- */
(async function boot() {
  try {
    await DB.open();
    await loadAll();
  } catch (e) {
    $('#view').innerHTML = `<div class="empty"><h2>Storage isn’t available</h2><p>This browser blocked on-device storage (${esc(e.message || e)}). Open the app directly in Safari or Chrome rather than inside another app.</p></div>`;
    return;
  }
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});
  route();
})();
