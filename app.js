/* Lesson Plans — offline lesson planner with Immerse import.
   Data lives in this browser's IndexedDB first; signing in also syncs it to a private account. */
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
  grip: '<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true"><circle cx="9" cy="6" r="1.7"/><circle cx="15" cy="6" r="1.7"/><circle cx="9" cy="12" r="1.7"/><circle cx="15" cy="12" r="1.7"/><circle cx="9" cy="18" r="1.7"/><circle cx="15" cy="18" r="1.7"/></svg>',
  play: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>',
  pause: '<svg viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="5" width="4.2" height="14" rx="1.2"/><rect x="13.8" y="5" width="4.2" height="14" rx="1.2"/></svg>',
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
  const rec = await getBlobRec(id);
  if (!rec) return null;
  if (urlCache.has(id)) return urlCache.get(id);
  const u = URL.createObjectURL(rec.blob);
  urlCache.set(id, u);
  return u;
}
async function getBlobRec(id) { return await DB.get('blobs', id) || await Sync.fetchBlob(id).catch(() => null); }
async function putBlob(blob, name) {
  const id = uid();
  await DB.put('blobs', { id, blob, name: name || '', type: blob.type || MIME[extOf(name)] || '' });
  Sync.local.add(id);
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
const savePlan = p => { p.updatedAt = new Date().toISOString(); return Sync.savePlan(p); };
const saveMeta = (key, value) => key === 'culture' ? Sync.saveCulture(value) : DB.put('meta', { key, value });
const planById = id => S.plans.find(p => p.id === id);
const plansIn = level => S.plans.filter(p => p.level === level).sort((a, b) => a.number - b.number || numericSort(a.title || '', b.title || ''));
const planBlobIds = p => { const ids = []; for (const l of p.lessons) for (const it of l.items) { if (it.imageId) ids.push(it.imageId); for (const r of it.recordings) ids.push(r.blobId); } return ids; };
const isExpr = t => /^expressions?\b/i.test((t || '').trim());
const titleLessons = lessons => lessons.map(l => l.title).filter(Boolean).sort((a, b) => isExpr(a) - isExpr(b));
const planTitle = p => p.title || titleLessons(p.lessons).join(' · ') || 'Untitled plan';
const firstImage = p => { for (const l of p.lessons) for (const it of l.items) if (it.imageId) return it.imageId; return null; };
const itemCount = p => p.lessons.reduce((n, l) => n + l.items.filter(i => !isQA(i)).length, 0);
const recCount = p => p.lessons.reduce((n, l) => n + l.items.reduce((m, it) => m + it.recordings.length, 0), 0);

function newPlan(level, number) {
  return {
    id: uid(), level, number, title: '', date: '', status: 'planned', notes: '',
    routines: (S.routines[level] || []).map(text => ({ text, done: false })),
    lessons: [], createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
  };
}
const isRoutineLevel = level => level === 2;
// The twenty question types for Life Routine Q&A, with frame examples in English and Indonesian for the helper
const QA_TYPES = [
  ['who', 'Who', 'Who is doing this?', 'Siapa yang melakukan ini?'],
  ['what', 'What', 'What is she doing?', 'Apa yang dia lakukan?'],
  ['when', 'When', 'When do you do this?', 'Kapan Anda melakukan ini?'],
  ['where', 'Where', 'Where do you do this?', 'Di mana Anda melakukan ini?'],
  ['how', 'How', 'How do you do this?', 'Bagaimana cara melakukan ini?'],
  ['which', 'Which', 'Which knife do you use?', 'Pisau mana yang Anda pakai?'],
  ['why', 'Why', 'Why do you do this?', 'Mengapa Anda melakukan ini?'],
  ['which-ones', 'Which ones', 'Which ones do you choose?', 'Yang mana saja yang Anda pilih?'],
  ['what-kind', 'What kind', 'What kind of wood do you use?', 'Jenis kayu apa yang Anda pakai?'],
  ['how-many', 'How many', 'How many people help?', 'Berapa orang yang membantu?'],
  ['what-color', 'What color', 'What color is it when it is ready?', 'Apa warnanya kalau sudah siap?'],
  ['how-long', 'How long', 'How long does it take?', 'Berapa lama waktunya?'],
  ['how-often', 'How often', 'How often do you do this?', 'Seberapa sering Anda melakukan ini?'],
  ['how-much', 'How much', 'How much water do you add?', 'Seberapa banyak air yang ditambahkan?'],
  ['what-time', 'What time', 'What time do you start?', 'Jam berapa Anda mulai?'],
  ['with-whom', 'With whom', 'With whom do you do this?', 'Dengan siapa Anda melakukan ini?'],
  ['with-what', 'With what', 'With what do you cut it?', 'Dengan apa Anda memotongnya?'],
  ['for-whom', 'For whom', 'For whom do you make this?', 'Untuk siapa Anda membuat ini?'],
  ['either-or', 'Either / or', 'Do you do this in the morning or in the afternoon?', 'Anda melakukan ini pagi atau sore?'],
  ['yes-no', 'Yes / no', 'Do you do this every day?', 'Apakah Anda melakukan ini setiap hari?'],
];
const isQA = it => it.kind === 'qa';
const qaIndex = it => { const i = QA_TYPES.findIndex(t => t[0] === it.qtype); return i < 0 ? QA_TYPES.length : i; };
const isStory = it => isQA(it) && it.qtype === 'story'; // recordings made over all the step photos together
const qaName = it => it.qtype === 'session' ? 'recording' : (QA_TYPES[qaIndex(it)] || [0, 'Question'])[1];
const isStep = it => !isQA(it) && !isSetting(it);
const isSetting = it => it.kind === 'setting' || (it.kind !== 'step' && it.kind !== 'qa' && /^setting\s*photo/i.test(it.label || ''));
// display order for a lesson: in routine levels, setting photos first, then steps
function lessonOrder(level, l) {
  const idx = l.items.map((_, i) => i);
  if (!isRoutineLevel(level)) return idx.map(i => ({ ii: i, kind: 'item', n: i + 1 }));
  const set = idx.filter(i => isSetting(l.items[i])), steps = idx.filter(i => isStep(l.items[i]));
  const qa = idx.filter(i => isQA(l.items[i])).sort((a, b) => qaIndex(l.items[a]) - qaIndex(l.items[b]) || a - b);
  return [...set.map((i, k) => ({ ii: i, kind: 'setting', n: k + 1 })), ...steps.map((i, k) => ({ ii: i, kind: 'step', n: k + 1, of: steps.length })), ...qa.map((i, k) => ({ ii: i, kind: 'qa', n: k + 1, of: qa.length }))];
}
const newLesson = title => ({ id: uid(), title: title || 'New lesson', notes: '', items: [] });
const newItem = label => ({ id: uid(), label: label || '', imageId: null, imageName: '', recordings: [], transcription: '', notes: '' });

/* ---------- keyboard shortcuts ----------
   Windows handle their own keys in modal(), Session in renderSession(); everything else is here. */
const APPLE = /Mac|iPhone|iPad|iPod/.test(navigator.platform || navigator.userAgent);
const Keys = {
  cmd: APPLE ? '⌘' : 'Ctrl+', alt: APPLE ? '⌥' : 'Alt+', shift: APPLE ? '⇧' : 'Shift+', enter: APPLE ? '↩' : 'Enter',
  mod: e => e.metaKey || e.ctrlKey,
  plain: e => !e.metaKey && !e.ctrlKey && !e.altKey,
  onlyAlt: e => e.altKey && !e.metaKey && !e.ctrlKey && !e.shiftKey,
  typing: t => !!t && !!t.matches && t.matches('textarea, select, input:not([type=checkbox]):not([type=range])'),
  help() {
    const { cmd, alt, shift, enter } = Keys;
    const groups = [
      ['Editing a step or photo', [[cmd + enter, 'Save and close'], [cmd + shift + enter, 'Save and add the next step'], [alt + 'P', 'Add or replace the photo'], [alt + 'R', 'Record, then stop'], [alt + '↑ / ' + alt + '↓', 'Previous / next step'], ['Esc', 'Close (your changes are kept)']]],
      ['Plan page', [['N', 'Add a step'], ['P', 'Add several photos'], ['L', 'Add a routine or lesson'], ['S', 'Start a session'], [cmd + enter, 'Finish typing in a box']]],
      ['Plans list', [['N', 'New plan'], ['1 – 4', 'Switch level']]],
      ['Session', [['← / →', 'Previous / next'], ['Space', 'Play or pause'], ['R', 'Record, then stop'], ['A', 'Auto-play'], ['Esc', 'Exit']]],
      ['Anywhere', [['Space', 'Play or pause the open recording'], ['?', 'Show this list']]],
    ];
    return modal(`<div class="sheet-head"><h2>Keyboard shortcuts</h2><button class="btn ghost icon" data-close="" data-enter aria-label="Close">${ICON.x}</button></div>
      <div class="keys">${groups.map(([t, rows]) => `<section><h3>${t}</h3><dl>${rows.map(([k, d]) => `<div><dt>${esc(d)}</dt><dd><kbd>${esc(k)}</kbd></dd></div>`).join('')}</dl></section>`).join('')}</div>
      <p class="small muted">Single letters work when you aren’t typing. On the plan page they act on the routine or lesson filling most of the screen.</p>`);
  },
  // the lesson being worked on: the one filling most of the screen
  lesson() {
    const seen = el => { const b = el.getBoundingClientRect(); return Math.min(b.bottom, innerHeight) - Math.max(b.top, 0); };
    return $$('.lesson').reduce((best, el) => !best || seen(el) > seen(best) ? el : best, null);
  },
  on(e) {
    if (e.defaultPrevented || e.isComposing || e.repeat || document.body.classList.contains('is-dragging')) return;
    const t = e.target;
    if (Keys.typing(t)) {
      if (!$('.overlay') && !t.closest('form') && (e.key === 'Escape' || (e.key === 'Enter' && Keys.mod(e)))) { e.preventDefault(); t.blur(); }
      return;
    }
    if (!Keys.plain(e)) return;
    if (e.key === ' ' && $('#dock') && !t.closest('button, a, summary, input')) { e.preventDefault(); Player.toggle(); return; }
    if ($('.overlay')) return;
    if (e.key === '?') { e.preventDefault(); Keys.help(); return; }
    if ($('.session') || e.shiftKey) return;
    const k = e.key.toLowerCase(), l = Keys.lesson();
    const b = $('#p-title') ? (k === 'l' ? $('#add-lesson') : l && { n: $('[data-additem]', l), p: $('[data-addphotos]', l), s: $('.lesson-head a[href^="#/session"]', l) }[k])
      : $('#new-plan') ? (k === 'n' ? $('#new-plan') : $(`[data-level="${/^[1-4]$/.test(k) ? k : 0}"]`)) : null;
    if (b) { e.preventDefault(); b.click(); }
  },
};
document.addEventListener('keydown', Keys.on);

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
    const close = val => {
      if (ov.contains(document.activeElement)) document.activeElement.blur(); // saves text that is still being typed
      ov.remove(); document.removeEventListener('keydown', onKey); resolve(val);
    };
    let keys = null; // extra shortcuts, returned by onOpen; true means handled
    const onKey = e => {
      if (e.isComposing || $$('.overlay').pop() !== ov) return; // only the window in front reacts
      if (e.key === 'Escape') { e.preventDefault(); close(null); return; }
      if (keys && keys(e)) { e.preventDefault(); return; }
      if (e.key === 'Enter' && Keys.mod(e) && !e.shiftKey && !e.altKey) { e.preventDefault(); const b = $('[data-enter]', ov); if (b && !e.repeat) b.click(); }
    };
    document.addEventListener('keydown', onKey);
    ov.addEventListener('click', e => { if (e.target === ov) close(null); });
    ov.addEventListener('click', e => { const b = e.target.closest('[data-close]'); if (b) close(b.dataset.close === '' ? null : b.dataset.close); });
    if (onOpen) keys = onOpen(ov.firstElementChild, close);
    const f = ov.querySelector('[autofocus]'); if (f) setTimeout(() => f.focus(), 30);
  });
}
function confirmDialog(title, body, okLabel = 'OK', danger = false) {
  return modal(`<div class="sheet-head"><h2>${esc(title)}</h2></div><p class="muted">${body}</p>
    <div class="actions"><button class="btn" data-close="">Cancel</button><button class="btn ${danger ? 'danger' : 'primary'}" ${danger ? '' : 'data-enter'} data-close="ok">${esc(okLabel)}</button></div>`, { narrow: true }).then(v => v === 'ok');
}
function choiceDialog(title, body, choices) {
  return modal(`<div class="sheet-head"><h2>${esc(title)}</h2></div><div class="muted">${body}</div>
    <div class="actions"><button class="btn" data-close="">Cancel</button>${choices.map(([v, l, cls]) => `<button class="btn ${cls || ''}" data-close="${esc(v)}">${esc(l)}</button>`).join('')}</div>`, { narrow: true });
}
function pickFiles({ accept = '', multiple = false, directory = false, capture = '' } = {}) {
  const free = Sync.hold();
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
  }).finally(free);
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
// One player for the whole app. In Session its controls sit above the buttons; everywhere else they appear in a bar at the bottom.
const Player = {
  audio: new Audio(), current: null, onEnd: null, dur: 0, btn: null, SKIP: 5, RATES: [1, .75, .5], tok: 0,
  get playing() { return !!this.current && !this.audio.paused && !this.audio.ended; },
  async load(blobId) { // ready to play or scrub, without starting
    if (this.current === blobId) return true;
    this.stop(); const tok = ++this.tok;
    const u = await blobUrl(blobId); if (!u || tok !== this.tok) return false;
    this.audio.src = u; this.current = blobId; this.dur = 0; this.audio.load(); this.paint();
    // recordings made in the app often don't state their length, so measure those
    const measure = async () => {
      if (tok !== this.tok) return;
      if (isFinite(this.audio.duration)) this.dur = this.audio.duration;
      else try { const rec = await getBlobRec(blobId); const d = (await new OfflineAudioContext(1, 1, 44100).decodeAudioData(await rec.blob.arrayBuffer())).duration; if (tok === this.tok) this.dur = d; } catch (e) { /* the slider then follows what has played */ }
      this.paint();
    };
    if (this.audio.readyState >= 1) measure(); else this.audio.addEventListener('loadedmetadata', measure, { once: true });
    return true;
  },
  async play(blobId, btn) { // starts it, or pauses and resumes if it's already the current one
    if (this.current === blobId && this.playing) { this.audio.pause(); return; }
    if (this.current !== blobId && !await this.load(blobId)) { if (!this.current) toast('This recording isn’t on this device yet'); return; }
    this.btn = btn || null; if (!$('.session')) this.dock(true);
    try { await this.audio.play(); } catch (e) { if (e.name !== 'AbortError') { this.stop(); toast('Could not play this recording'); } }
  },
  toggle() { if (this.current) this.play(this.current, this.btn); },
  stop() { this.tok++; this.audio.pause(); this.current = null; this.dur = 0; this.dock(false); this.paint(); this.btn = null; },
  seek(t) { if (!this.current) return; const d = this.length(); this.audio.currentTime = Math.max(0, d ? Math.min(t, d - .05) : t); this.paint(); },
  length() { return this.dur || (isFinite(this.audio.duration) && this.audio.duration) || 0; },
  rate() { const n = this.RATES[(this.RATES.indexOf(this.audio.playbackRate) + 1) % this.RATES.length]; this.audio.defaultPlaybackRate = this.audio.playbackRate = n; this.paint(); },
  html: extra => `<div class="ap"><div class="ap-line"><span class="ap-now">0:00</span><div class="ap-track"><input type="range" min="0" max="1" step="0.1" value="0" aria-label="Position in the recording"><div class="ap-rail"><div class="ap-fill"></div></div><div class="ap-thumb"></div></div><span class="ap-len">0:00</span></div>
    <div class="ap-btns"><button class="btn" data-ap="back" aria-label="Back 5 seconds">−5s</button><button class="btn" data-ap="fwd" aria-label="Forward 5 seconds">+5s</button><button class="btn" data-ap="rate" aria-label="Playback speed">1×</button>${extra || ''}</div></div>`,
  wire(el) {
    $('[data-ap=back]', el).onclick = () => this.seek(this.audio.currentTime - this.SKIP);
    $('[data-ap=fwd]', el).onclick = () => this.seek(this.audio.currentTime + this.SKIP);
    $('[data-ap=rate]', el).onclick = () => this.rate();
    const tr = $('.ap-track', el), inp = $('input', el);
    const at = e => { const b = tr.getBoundingClientRect(); this.seek(Math.min(1, Math.max(0, (e.clientX - b.left) / b.width)) * this.length()); };
    tr.onpointerdown = e => { if (!this.current || e.button) return; e.preventDefault(); try { tr.setPointerCapture(e.pointerId); } catch (x) { /* fine */ } this.drag = this.playing ? 'resume' : 'hold'; this.audio.pause(); at(e); };
    tr.onpointermove = e => { if (this.drag) at(e); };
    tr.onpointerup = tr.onpointercancel = () => { const d = this.drag; this.drag = null; if (d === 'resume') this.audio.play().catch(() => {}); this.paint(); };
    inp.oninput = () => this.seek(+inp.value);
    this.paint();
  },
  dock(on) {
    let d = $('#dock');
    if (!on) { if (d) d.remove(); return; }
    if (d) return;
    d = document.createElement('div'); d.id = 'dock'; d.setAttribute('role', 'region'); d.setAttribute('aria-label', 'Recording player');
    d.innerHTML = `<button class="play-btn" data-ap="play" aria-label="Play or pause">${ICON.pause}</button>${this.html()}<button class="btn ghost icon" data-ap="close" aria-label="Close player">${ICON.x}</button>`;
    document.body.appendChild(d); this.wire(d);
    $('[data-ap=play]', d).onclick = () => this.toggle(); $('[data-ap=close]', d).onclick = () => this.stop();
  },
  paint() {
    const on = this.playing || this.drag === 'resume', t = this.current ? this.audio.currentTime : 0, len = Math.max(this.length(), this.current ? t : 0);
    const icon = b => { const k = on ? 'pause' : 'play'; if (b.dataset.icon !== k) { b.dataset.icon = k; const i = $('.s-ic', b) || b; i.innerHTML = ICON[k]; const w = $('.s-tx', b); if (w) w.textContent = on ? 'Pause' : 'Play'; } b.classList.toggle('playing', on); };
    if (this.btn) icon(this.btn);
    $$('[data-ap=play]').forEach(icon);
    $$('.ap').forEach(el => {
      const f = len ? Math.min(1, t / len) : 0, inp = $('input', el);
      $('.ap-now', el).textContent = QA.mmss(t + .05); $('.ap-len', el).textContent = QA.mmss(Math.round(len));
      $('.ap-fill', el).style.width = $('.ap-thumb', el).style.left = f * 100 + '%';
      inp.max = len || 1; inp.value = t; inp.setAttribute('aria-valuetext', QA.mmss(t) + ' of ' + QA.mmss(len));
      $('[data-ap=rate]', el).textContent = this.audio.playbackRate + '×';
    });
  },
};
['play', 'pause', 'seeked', 'timeupdate', 'ratechange'].forEach(k => Player.audio.addEventListener(k, () => Player.paint()));
(function smooth() { if (Player.playing) Player.paint(); requestAnimationFrame(smooth); })();
Player.audio.addEventListener('ended', () => { if (Player.drag) return; Player.dur = Player.dur || Player.audio.currentTime; Player.paint(); const cb = Player.onEnd; if (cb) cb(); });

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

/* ---------- sync (optional account; the app always reads and writes on-device first) ---------- */
const SYNC_URL = 'https://axusptbcmbyprsypxknq.supabase.co';
const SYNC_KEY = 'sb_publishable_nQ19U4aecJYcAIQbcgvMDw_4fKtrg_t'; // public by design; access is enforced by database rules
const TRASH_DAYS = 7;
const canon = v => Array.isArray(v) ? '[' + v.map(canon).join(',') + ']' : v && typeof v === 'object' ? '{' + Object.keys(v).filter(k => v[k] !== undefined).sort().map(k => JSON.stringify(k) + ':' + canon(v[k])).join(',') + '}' : JSON.stringify(v ?? null);
const planBody = p => { const { updatedAt, createdAt, ...rest } = p; return canon(rest); };
const planPrint = p => canon([p.level, p.number, p.title, p.date, p.status, p.notes, p.lessons.map(l => [l.title, l.notes, l.items.map(i => [i.label, i.kind, i.qtype, !!i.imageId, i.transcription, i.notes, i.recordings.map(r => r.name)])])]);
const deviceName = () => /iPhone/.test(navigator.userAgent) ? 'iPhone' : /iPad/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1) ? 'iPad' : /Mac/.test(navigator.userAgent) ? 'Mac' : 'another device';
const isNetErr = e => !navigator.onLine || /fetch|network|load failed|timed? ?out|connection/i.test((e && (e.message || e.name)) || '') || (e && e.status === 0);

const Sync = {
  client: null, account: null, st: new Map(), cursor: 0, trash: {}, media: 'all',
  local: new Set(), remote: null, busy: 0, stale: false, needLogin: false, error: '', mediaErr: '', docsRunning: false, mediaRunning: false, again: false,
  prog: null, lastSync: 0, inflight: new Map(), timer: null, failed: new Map(),

  /* --- on-device bookkeeping --- */
  async load() {
    const meta = await DB.all('meta');
    this.st = new Map(meta.filter(m => m.key.startsWith('sync:')).map(m => [m.key.slice(5), { rev: m.rev || 0, dirty: m.dirty || 0, deleted: !!m.deleted }]));
    const val = k => (meta.find(m => m.key === k) || {}).value;
    this.account = val('account') || null; this.cursor = val('cursor') || 0; this.trash = val('trash') || {}; this.media = val('media') || 'all';
    this.local = new Set(await DB.req(DB.db.transaction('blobs').objectStore('blobs').getAllKeys()));
    // anything saved before syncing existed counts as not yet uploaded
    for (const p of S.plans) if (!this.st.has(p.id)) this.st.set(p.id, { rev: 0, dirty: 1, deleted: false });
    if (meta.some(m => m.key === 'culture') && !this.st.has('culture')) this.st.set('culture', { rev: 0, dirty: 1, deleted: false });
  },
  row(id) { const s = this.st.get(id); return { key: 'sync:' + id, rev: s.rev, dirty: s.dirty, deleted: s.deleted }; },
  mark(id, deleted = false) {
    const s = this.st.get(id) || { rev: 0, dirty: 0, deleted: false };
    s.dirty++; s.deleted = deleted; this.st.set(id, s);
  },
  write(fn) { // plans + bookkeeping change together or not at all
    return new Promise((res, rej) => {
      const t = DB.db.transaction(['plans', 'meta'], 'readwrite');
      t.oncomplete = () => { try { localStorage.setItem('lp-stamp', String(Math.random())); } catch (e) { /* private mode */ } res(); };
      t.onerror = t.onabort = () => rej(t.error || new Error('Could not save'));
      fn(t.objectStore('plans'), t.objectStore('meta'));
    });
  },
  async savePlan(p) { this.mark(p.id); await this.write((plans, meta) => { plans.put(p); meta.put(this.row(p.id)); }); this.soon(); },
  async deletePlan(p) {
    this.release(planBlobIds(p), true); this.mark(p.id, true);
    await this.write((plans, meta) => { plans.delete(p.id); meta.put(this.row(p.id)); }); this.soon();
  },
  async saveCulture(c) { this.mark('culture'); await this.write((_, meta) => { meta.put({ key: 'culture', value: c }); meta.put(this.row('culture')); }); this.soon(); },
  soon(ms = 1500) { this.paintChip(); clearTimeout(this.timer); this.timer = setTimeout(() => this.run(), ms); },
  hold() { this.busy++; let done = false; return () => { if (!done) { done = true; setTimeout(() => { this.busy--; }, 1500); } }; },

  /* --- media clean-up: only removes files no plan uses any more --- */
  release(ids, everywhere) {
    ids.filter(Boolean).forEach(id => { this.trash[id] = { t: Date.now(), everywhere: !!everywhere }; });
    saveMeta('trash', this.trash); setTimeout(() => this.collect(), 3000);
  },
  used() { const u = new Set(); S.plans.forEach(p => planBlobIds(p).forEach(i => u.add(i))); return u; },
  async collect(remoteOk = false) {
    if (this.busy) return;
    const used = this.used(); const gone = [], old = [];
    for (const [id, x] of Object.entries(this.trash)) {
      if (used.has(id)) { delete this.trash[id]; continue; }
      if (this.local.has(id)) gone.push(id);
      if (!x.everywhere || !this.account) delete this.trash[id];
      else if (remoteOk && Date.now() - x.t > TRASH_DAYS * 864e5) old.push(id);
    }
    if (gone.length) { gone.forEach(id => { dropUrl(id); this.local.delete(id); }); await DB.delMany('blobs', gone); }
    if (old.length) {
      const { error } = await this.client.storage.from('media').remove(old.slice(0, 200).map(id => this.path(id)));
      if (!error) old.slice(0, 200).forEach(id => { delete this.trash[id]; if (this.remote) this.remote.delete(id); });
    }
    await saveMeta('trash', this.trash);
  },

  /* --- connection --- */
  async connect() {
    if (this.client) return this.client;
    if (!window.supabase) await new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'vendor/supabase.min.js'; s.onload = res; s.onerror = () => { s.remove(); rej(new Error('Could not load sync. Check your connection.')); }; document.head.appendChild(s); });
    if (!this.client) this.client = window.supabase.createClient(SYNC_URL, SYNC_KEY, { auth: { storageKey: 'lp-auth', persistSession: true, autoRefreshToken: true, detectSessionInUrl: false } });
    return this.client;
  },
  path(id) { return this.account.id + '/' + id; },
  canApply() {
    const a = document.activeElement;
    const typing = a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && !/^(checkbox|button)$/.test(a.type || '');
    return !this.busy && !$('.overlay') && !typing && !Recorder.active && !/^#\/session/.test(location.hash);
  },
  async refreshFromDisk() { // another tab changed something
    if (!this.canApply()) return false;
    this.stale = false; await loadAll(); await this.load(); route(); return true;
  },
  start() {
    window.addEventListener('online', () => this.soon(300));
    window.addEventListener('offline', () => this.paintChip());
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') this.soon(200); else if (this.pending()) this.run(); });
    window.addEventListener('storage', e => { if (e.key === 'lp-stamp') { this.stale = true; this.refreshFromDisk(); } });
    setInterval(() => { if (document.visibilityState === 'visible') this.run(); }, 30000);
    this.paintChip(); this.collect(); this.soon(300);
  },
  pending() { let n = 0; this.st.forEach(s => { if (s.dirty) n++; }); return n; },

  /* --- documents: pull, then push --- */
  async run() {
    if (!this.account) return;
    if (!navigator.onLine) { this.paintChip(); return; }
    if (this.docsRunning) { this.again = true; return; }
    this.docsRunning = true; this.paintChip();
    try {
      await this.connect();
      const { data, error } = await this.client.auth.getSession();
      if (error && isNetErr(error)) throw error;
      if (!data.session || data.session.user.id !== this.account.id) { this.needLogin = navigator.onLine && !(error && isNetErr(error)); return; }
      this.needLogin = false;
      const work = async lock => {
        if (lock === null) return; // another tab is syncing
        if (this.stale && !await this.refreshFromDisk()) return;
        if (await this.pull()) { await this.push(); this.error = ''; this.lastSync = Date.now(); }
      };
      if (navigator.locks) await navigator.locks.request('lp-docs', { ifAvailable: true }, work); else await work();
      this.mediaRun();
    } catch (e) { console.warn('sync', e); this.error = isNetErr(e) ? '' : (e.message || String(e)); }
    finally {
      this.docsRunning = false; this.paintChip();
      if (this.again) { this.again = false; this.soon(400); }
    }
  },
  async pull() {
    for (;;) {
      const { data, error } = await this.client.from('docs').select('id,kind,data,deleted,rev').gt('rev', this.cursor).order('rev').limit(40);
      if (error) throw error;
      for (const r of data) { if (!await this.apply(r)) return false; this.cursor = r.rev; }
      if (data.length) await saveMeta('cursor', this.cursor);
      if (data.length < 40) return true;
    }
  },
  async push() {
    for (const [id, s] of [...this.st]) {
      if (!s.dirty) continue;
      const mark = s.dirty; const isC = id === 'culture';
      const plan = isC ? null : planById(id);
      if (!isC && !s.deleted && !plan) continue; // still being imported
      const body = s.deleted ? null : JSON.parse(JSON.stringify(isC ? S.culture : plan));
      const { data, error } = await this.client.rpc('push_doc', { p_id: id, p_kind: isC ? 'culture' : 'plan', p_data: body, p_deleted: s.deleted, p_base: s.rev });
      if (error) throw error;
      if (data.ok) { s.rev = data.rev; if (s.dirty === mark) s.dirty = 0; await this.write((_, meta) => meta.put(this.row(id))); }
      else { await this.apply(data.doc); this.again = true; }
      this.paintChip();
    }
  },
  // Returns false when the person is mid-edit; the change is then picked up on a later pass.
  async apply(r) {
    const s = this.st.get(r.id) || { rev: 0, dirty: 0, deleted: false };
    if (r.rev <= s.rev) return true;
    if (!this.canApply()) return false;
    const puts = [], dels = [], metas = [];
    this.st.set(r.id, s);
    if (r.kind === 'culture') {
      if (s.dirty) { const m = mergeCulture(S.culture, r.data); if (canon(m) === canon(r.data)) s.dirty = 0; S.culture = m; } else S.culture = r.data;
      metas.push({ key: 'culture', value: S.culture });
    } else {
      const local = planById(r.id);
      const drop = p => { S.plans = S.plans.filter(x => x !== p); dels.push(p.id); this.release(planBlobIds(p), false); };
      if (local && s.dirty && r.deleted) { /* edited here, deleted elsewhere: keep the edited plan */ }
      else if (r.deleted) { if (local) drop(local); s.dirty = 0; s.deleted = true; }
      else {
        if (local && s.dirty && planBody(local) !== planBody(r.data)) {
          const copy = JSON.parse(JSON.stringify(local)); copy.id = uid(); copy.title = `${planTitle(local)} (copy from ${deviceName()})`;
          S.plans.push(copy); this.mark(copy.id); puts.push(copy); metas.push(this.row(copy.id));
          toast('A plan was changed on two devices, so both versions were kept', 6000);
        }
        if (local) { const before = planBlobIds(local); Object.keys(local).forEach(k => delete local[k]); Object.assign(local, r.data); const now = new Set(planBlobIds(local)); this.release(before.filter(i => !now.has(i)), false); puts.push(local); }
        else {
          const twin = S.plans.find(p => { const t = this.st.get(p.id); return t && t.rev === 0 && planPrint(p) === planPrint(r.data); });
          if (twin) { drop(twin); this.st.delete(twin.id); }
          S.plans.push(r.data); puts.push(r.data);
        }
        s.dirty = 0; s.deleted = false;
      }
    }
    s.rev = r.rev; metas.push(this.row(r.id));
    const saved = this.write((plans, meta) => { puts.forEach(p => plans.put(p)); dels.forEach(d => { plans.delete(d); if (!this.st.has(d)) meta.delete('sync:' + d); }); metas.forEach(m => meta.put(m)); });
    const [page, id] = location.hash.replace(/^#\/?/, '').split('/');
    if (page === '' || (page === 'plan' && id === r.id) || (page === 'culture' && r.kind === 'culture')) { clearTimeout(this.rt); const y = scrollY; const go = () => { if (this.canApply()) { route(); scrollTo(0, y); } }; if (page === '') this.rt = setTimeout(go, 150); else go(); }
    await saved; return true;
  },

  /* --- photos and recordings --- */
  async listRemote() {
    const set = new Set();
    for (let offset = 0; ; offset += 1000) {
      const { data, error } = await this.client.storage.from('media').list(this.account.id, { limit: 1000, offset, sortBy: { column: 'name', order: 'asc' } });
      if (error) throw error;
      data.forEach(f => set.add(f.name)); if (data.length < 1000) break;
    }
    return set;
  },
  async mediaRun() {
    if (this.mediaRunning || !this.account) return;
    this.mediaRunning = true; const acct = this.account.id;
    // iPhone can drop the lock while the app is paused; a newer pass then takes over from this one
    const pass = this.pass = {};
    const work = async lock => {
      if (lock === null) return;
      const used = [...this.used()];
      const missing = used.filter(id => !this.local.has(id));
      if (!this.remote || missing.some(id => !this.remote.has(id))) this.remote = await this.listRemote();
      const ok = id => (this.failed.get(id) || 0) < Date.now();
      const jobs = [
        ...used.filter(id => this.local.has(id) && !this.remote.has(id) && ok(id)).map(id => () => this.upload(id)),
        ...(this.media === 'all' ? missing.filter(id => this.remote.has(id) && ok(id)).map(id => () => this.local.has(id) ? null : this.fetchBlob(id)) : []),
      ];
      if (jobs.length) {
        this.mediaErr = ''; const prog = this.prog = { done: 0, total: jobs.length }; this.paintChip(); let stop = null;
        const worker = async () => { while (jobs.length && !stop && this.pass === pass && navigator.onLine && this.account && this.account.id === acct) { try { await jobs.shift()(); } catch (e) { if (isNetErr(e)) stop = e; else this.mediaErr = e.message || String(e); } prog.done++; this.paintChip(); } };
        await Promise.all([worker(), worker(), worker(), worker()]);
        if (stop) throw stop;
      }
      if (this.account && !this.pending()) await this.collect(true);
    };
    try { if (navigator.locks) await navigator.locks.request('lp-media', { ifAvailable: true }, work); else await work(); }
    catch (e) { console.warn('media', e); if (!isNetErr(e)) this.mediaErr = e.message || String(e); }
    finally { this.mediaRunning = false; this.prog = null; this.paintChip(); if ($('#acct-status')) this.paintAccount(); }
  },
  async retry(fn) { // a busy server gets a few more tries before we give up for now
    for (let n = 0; ; n++) {
      const r = await fn(); const code = r.error ? +(r.error.status || r.error.statusCode || (r.error.originalError || {}).status) || 0 : 0;
      if (!r.error || n >= 3 || !(code >= 500 || code === 429)) return r;
      await new Promise(ok => setTimeout(ok, 800 * 2 ** n + Math.random() * 400));
    }
  },
  async upload(id) {
    const rec = await DB.get('blobs', id); if (!rec) { this.local.delete(id); return; }
    const type = rec.type || rec.blob.type || 'application/octet-stream';
    if (rec.blob.size > 50 * 1048576) { this.failed.set(id, Infinity); throw new Error(`“${rec.name || 'A file'}” is over 50 MB, so it stays on this device only.`); }
    const body = new Blob([await rec.blob.arrayBuffer()], { type }), path = this.path(id);
    const { error } = await this.retry(() => this.client.storage.from('media').upload(path, body, { contentType: type, upsert: true, cacheControl: '31536000' }));
    if (error) { if (!isNetErr(error)) this.failed.set(id, Date.now() + 6e4); throw error; }
    this.failed.delete(id); if (this.remote) this.remote.add(id);
  },
  fetchBlob(id) {
    if (!this.account) return Promise.resolve(null);
    if (this.inflight.has(id)) return this.inflight.get(id);
    const acct = this.account.id;
    const job = (async () => {
      await this.connect();
      const { data, error } = await this.retry(() => this.client.storage.from('media').download(acct + '/' + id));
      if (error) { if (!isNetErr(error)) this.failed.set(id, Date.now() + 6e4); throw error; }
      if (!this.account || this.account.id !== acct) return null;
      const rec = { id, blob: data, name: '', type: data.type || '' };
      await DB.put('blobs', rec); this.local.add(id);
      const u = await blobUrl(id); $$('[data-img]').forEach(el => { if (el.dataset.img === id) el.style.backgroundImage = `url("${u}")`; });
      return rec;
    })().finally(() => this.inflight.delete(id));
    this.inflight.set(id, job); return job;
  },

  /* --- account --- */
  async signIn(email, password) {
    await this.connect();
    const { data, error } = await this.client.auth.signInWithPassword({ email: email.trim(), password });
    if (error) throw new Error(isNetErr(error) ? 'You’re offline. Connect to the internet to sign in.' : /invalid/i.test(error.message) ? 'That email or password isn’t right.' : error.message);
    const { data: m, error: e2 } = await this.client.from('members').select('user_id,email,name,is_owner').eq('user_id', data.user.id).maybeSingle();
    if (e2 || !m) { await this.forget(); throw new Error(e2 ? e2.message : 'This account hasn’t been invited.'); }
    if (this.account && this.account.id !== m.user_id) {
      if (!await confirmDialog('Switch accounts?', `This device holds ${esc(this.account.email)}’s plans. They’ll be removed from this device before you sign in.`, 'Remove and switch', true)) { await this.forget(); return false; }
      await this.wipe();
    } else if (!this.account && S.plans.length) {
      if (!await confirmDialog('Add these plans to your account?', `The ${S.plans.length} plan${S.plans.length === 1 ? '' : 's'} on this device will upload to your private account and appear on your other devices.`, 'Add to my account')) { await this.forget(); return false; }
    }
    this.account = { id: m.user_id, email: m.email, name: m.name, owner: m.is_owner };
    await saveMeta('account', this.account); this.needLogin = false; this.error = ''; this.remote = null; this.soon(50); return true;
  },
  async forget() { try { await this.client.auth.signOut({ scope: 'local' }); } catch (e) { /* offline */ } try { localStorage.removeItem('lp-auth'); } catch (e) { /* ignore */ } },
  async wipe() {
    this.account = null; urlCache.forEach(u => URL.revokeObjectURL(u)); urlCache.clear();
    for (const s of ['plans', 'blobs', 'meta']) await DB.tx(s, 'readwrite', x => x.clear());
    this.remote = null; this.failed.clear(); await loadAll(); await this.load();
    try { localStorage.setItem('lp-stamp', String(Math.random())); } catch (e) { /* ignore */ }
  },
  unsentMedia() { return this.remote ? [...this.used()].filter(i => this.local.has(i) && !this.remote.has(i)).length : 0; },
  unsent() { return this.pending() + this.unsentMedia(); },
  async signOut() {
    if (navigator.onLine && !this.needLogin) await this.run();
    const n = this.unsent(), unsure = !this.remote;
    if (!await confirmDialog('Sign out?', n || unsure ? `<strong>${n ? n + (n === 1 ? ' change hasn’t' : ' changes haven’t') : 'Some changes may not have'} uploaded yet and will be lost.</strong> Your plans will be removed from this device.` : 'Your plans will be removed from this device. They stay in your account and come back when you sign in.', 'Sign out', true)) return;
    await this.forget(); await this.wipe(); this.paintChip(); location.hash = '#/account'; route();
  },
  status() {
    if (!this.account) return ['Sign in', 'off'];
    if (this.needLogin) return ['Sign in again', 'warn'];
    const n = this.pending();
    if (!navigator.onLine) return [n ? `Offline · ${n} waiting` : 'Offline', 'off'];
    if (this.error) return ['Sync problem', 'warn'];
    if (this.prog) return [`Syncing ${this.prog.done}/${this.prog.total}`, 'on'];
    if (n) return ['Syncing…', 'on'];
    const m = this.unsentMedia();
    if (m) return this.mediaErr ? [`${m} file${m === 1 ? '' : 's'} not uploaded`, 'warn'] : ['Syncing…', 'on'];
    return [this.lastSync ? 'Synced' : 'Connecting…', this.lastSync ? 'ok' : 'on'];
  },
  paintChip() {
    let c = $('#sync-chip');
    if (!c) { c = document.createElement('a'); c.id = 'sync-chip'; c.href = '#/account'; $('.topbar').appendChild(c); }
    const [t, k] = this.status(); if (c.textContent !== t) c.textContent = t; c.className = 'sync-' + k;
    if ($('#acct-status')) this.paintAccount();
  },
  paintAccount() {
    const el = $('#acct-status'); if (!el) return;
    const used = this.used(); let have = 0; used.forEach(i => { if (this.local.has(i)) have++; });
    el.innerHTML = `<strong>${esc(this.status()[0])}</strong>${this.error || (this.unsentMedia() && this.mediaErr) ? `<br>${esc(this.error || this.mediaErr)}` : ''}<br><span class="muted">${S.plans.length} plans · ${have} of ${used.size} photos and recordings on this device</span>`;
  },
};
function mergeCulture(local, remote) {
  const norm = s => (s || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
  const out = JSON.parse(JSON.stringify(remote));
  for (const s of local.sections) {
    let os = out.sections.find(x => norm(x.title) === norm(s.title)); if (!os) { os = { title: s.title, subs: [] }; out.sections.push(os); }
    for (const su of s.subs) {
      let ou = os.subs.find(x => norm(x.title) === norm(su.title)); if (!ou) { ou = { title: su.title, questions: [] }; os.subs.push(ou); }
      for (const q of su.questions) {
        const oq = ou.questions.find(x => norm(x.q) === norm(q.q));
        if (!oq) ou.questions.push({ ...q });
        else if (q.a.trim() && !oq.a.includes(q.a)) oq.a = !oq.a.trim() || q.a.includes(oq.a) ? q.a : oq.a + '\n\n' + q.a;
      }
    }
  }
  return out;
}

/* ---------- account screens ---------- */
async function shareLink(title, note, url, code) {
  await modal(`<div class="sheet-head"><h2>${esc(title)}</h2><button class="btn ghost icon" data-close="" aria-label="Close">${ICON.x}</button></div>
    <p class="muted">${esc(note)}</p><input class="input" style="width:100%" readonly value="${esc(url)}" id="sl-url" aria-label="Link">
    <p class="small muted">Code: <strong>${esc(code)}</strong></p>
    <div class="actions"><button class="btn primary" id="sl-go">${navigator.share ? 'Share link' : 'Copy link'}</button></div>`, { narrow: true, onOpen: sh => {
    $('#sl-go', sh).onclick = async () => { try { if (navigator.share) await navigator.share({ url }); else { await navigator.clipboard.writeText(url); toast('Link copied'); } } catch (e) { if (e.name !== 'AbortError') $('#sl-url', sh).select(); } };
  } });
}
const joinUrl = code => location.origin + location.pathname + '#/join/' + code;
function formBusy(f, on) { $$('button', f).forEach(b => { b.disabled = on; }); }
function renderAccount(code) {
  const v = $('#view'); const a = Sync.account;
  if (code !== undefined) return renderJoin(code);
  if (!a || Sync.needLogin) {
    v.innerHTML = `<div class="page-head"><div><h1>Sign in</h1><div class="muted small">Your plans, photos and recordings stay private to you and sync across your devices. The app still works offline.</div></div></div>
      <form class="panel acct-form" id="si"><label class="label" for="si-e">Email</label><input class="input" id="si-e" type="email" autocomplete="username" required value="${esc(a ? a.email : '')}">
      <label class="label" for="si-p">Password</label><input class="input" id="si-p" type="password" autocomplete="current-password" required>
      <p class="form-err" id="si-err" role="alert"></p><div class="row"><button class="btn primary" type="submit">Sign in</button><a class="btn ghost" href="#/join">I have an invite code</a></div>
      <p class="small muted">Forgot your password? Ask the person who invited you for a reset link.</p></form>`;
    $('#si', v).onsubmit = async e => {
      e.preventDefault(); const f = e.target; $('#si-err').textContent = ''; formBusy(f, true); if (document.activeElement) document.activeElement.blur();
      try { if (await Sync.signIn($('#si-e').value, $('#si-p').value)) { toast('Signed in'); location.hash = '#/'; return; } } catch (err) { if ($('#si-err')) $('#si-err').textContent = err.message; }
      formBusy(f, false);
    };
    return;
  }
  v.innerHTML = `<div class="page-head"><div><h1>Account</h1><div class="muted small">${esc(a.name ? a.name + ' · ' : '')}${esc(a.email)}</div></div></div>
    <div class="data-grid"><section class="panel"><div class="panel-head"><h2>Sync</h2></div><p class="small" id="acct-status"></p>
      <label class="row small" style="margin:12px 0"><input type="checkbox" id="ac-all" ${Sync.media === 'all' ? 'checked' : ''}> Keep every photo and recording on this device for offline use</label>
      <div class="row"><button class="btn" id="ac-sync">Sync now</button><button class="btn ghost danger" id="ac-out">Sign out</button></div></section>
    <section class="panel"><div class="panel-head"><h2>Change password</h2></div><form id="ac-pw"><input type="email" autocomplete="username" value="${esc(a.email)}" hidden><label class="label" for="ac-new">New password (8 or more characters)</label><input class="input" style="width:100%" id="ac-new" type="password" minlength="8" maxlength="72" autocomplete="new-password" required><p class="form-err" id="ac-err" role="alert"></p><button class="btn" type="submit">Change password</button></form></section>
    ${a.owner ? `<section class="panel"><div class="panel-head"><h2>People</h2></div><p class="small muted">Each person gets their own private plans. Only you can invite people.</p><ul class="export-list" id="ac-people"><li class="muted small">Loading…</li></ul><button class="btn primary" id="ac-invite" style="margin-top:12px">Invite someone</button></section>` : ''}</div>`;
  Sync.paintAccount();
  $('#ac-all').onchange = async e => { Sync.media = e.target.checked ? 'all' : 'open'; await saveMeta('media', Sync.media); Sync.run(); };
  $('#ac-sync').onclick = () => { Sync.error = Sync.mediaErr = ''; Sync.failed.clear(); Sync.remote = null; Sync.run(); };
  $('#ac-out').onclick = () => Sync.signOut();
  $('#ac-pw').onsubmit = async e => {
    e.preventDefault(); const f = e.target; formBusy(f, true); $('#ac-err').textContent = '';
    try { await Sync.connect(); const { error } = await Sync.client.auth.updateUser({ password: $('#ac-new').value }); if (error) throw error; f.reset(); toast('Password changed'); } catch (err) { $('#ac-err').textContent = err.message; }
    formBusy(f, false);
  };
  if (!a.owner) return;
  const invite = async (kind, label, target) => { await Sync.connect(); const { data, error } = await Sync.client.rpc('create_invite', { p_kind: kind, p_label: label, p_target: target || null }); if (error) throw error; return data; };
  $('#ac-invite').onclick = async () => { try { const c = await invite('join', ''); await shareLink('Invite link', 'Send this to one person. It works once and expires in 14 days.', joinUrl(c), c); } catch (e) { toast(isNetErr(e) ? 'Connect to the internet to invite someone' : e.message); } };
  (async () => {
    const ul = $('#ac-people');
    try {
      await Sync.connect(); const { data, error } = await Sync.client.rpc('list_people'); if (error) throw error;
      ul.innerHTML = data.map(p => `<li><span>${esc(p.name || p.email)}${p.name ? `<br><span class="muted small">${esc(p.email)}</span>` : ''}</span>${p.is_owner ? '<span class="chip">Owner</span>' : `<button class="btn small" data-reset="${esc(p.user_id)}">Reset password</button>`}</li>`).join('');
      $$('[data-reset]', ul).forEach(b => b.onclick = async () => { try { const c = await invite('reset', '', b.dataset.reset); await shareLink('Password reset link', 'Send this only to that person. It works once and expires in 2 days.', joinUrl(c), c); } catch (e) { toast(e.message); } });
    } catch (e) { ul.innerHTML = `<li class="muted small">${isNetErr(e) ? 'Connect to the internet to see people' : esc(e.message)}</li>`; }
  })();
}
function renderJoin(code) {
  const v = $('#view');
  v.innerHTML = `<div class="page-head"><div><h1>Set up your account</h1><div class="muted small">Use the invite or reset link you were sent. You choose your own password.</div></div></div>
    <form class="panel acct-form" id="jn"><label class="label" for="jn-c">Code</label><input class="input" id="jn-c" required autocapitalize="characters" autocomplete="off" value="${esc(code || '')}">
    <label class="label" for="jn-n">Name (not needed for a reset)</label><input class="input" id="jn-n" autocomplete="name" maxlength="80">
    <label class="label" for="jn-e">Email (not needed for a reset)</label><input class="input" id="jn-e" type="email" autocomplete="username">
    <label class="label" for="jn-p">Password (8 or more characters)</label><input class="input" id="jn-p" type="password" minlength="8" maxlength="72" autocomplete="new-password" required>
    <p class="form-err" id="jn-err" role="alert"></p><div class="row"><button class="btn primary" type="submit">Continue</button><a class="btn ghost" href="#/account">Sign in instead</a></div></form>`;
  $('#jn').onsubmit = async e => {
    e.preventDefault(); const f = e.target; const err = $('#jn-err'); err.textContent = ''; formBusy(f, true); if (document.activeElement) document.activeElement.blur();
    const password = $('#jn-p').value;
    try {
      let r; try { r = await fetch(SYNC_URL + '/functions/v1/join', { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: SYNC_KEY }, body: JSON.stringify({ code: $('#jn-c').value, name: $('#jn-n').value, email: $('#jn-e').value, password }) }); } catch (x) { throw new Error('Connect to the internet to set up your account.'); }
      const d = await r.json().catch(() => ({})); if (!r.ok) throw new Error(d.error || 'Something went wrong. Try again.');
      if (await Sync.signIn(d.email, password)) { toast('You’re signed in'); location.hash = '#/'; } else location.hash = '#/account';
      return;
    } catch (x) { err.textContent = x.message; }
    formBusy(f, false);
  };
}
const everywhere = () => Sync.account ? 'from all your devices' : 'from this device';

/* ---------- router ---------- */
function route() {
  if (QA.finish) QA.finish(); // keep a recording that is still running
  if (sessionFinish) sessionFinish();
  Player.stop();
  const h = location.hash.replace(/^#\/?/, '');
  const [a, b, c, d] = h.split('/');
  $$('.topnav a').forEach(x => x.classList.toggle('active', x.dataset.nav === (a === 'plan' || a === '' || a === 'session' ? 'plans' : a)));
  const v = $('#view');
  if (a === 'plan' && b) return renderPlan(b);
  if (a === 'session' && b) return renderSession(b, parseInt(c || '0', 10), d === 'all');
  if (a === 'culture') return renderCulture();
  if (a === 'data') return renderData();
  if (a === 'account') return renderAccount();
  if (a === 'join') return renderAccount(b || '');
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
function itemCard(it, li, ii, tag) {
  const kind = tag === 'Setting' ? 'setting' : 'item';
  return `<div class="item-cell" data-cell="${li}:${kind}" data-id="${esc(it.id)}"><button class="item-card" data-item="${li}:${ii}">
    <span class="item-num">${esc(tag)}</span>
    <div class="item-img ${it.imageId ? '' : 'text-only'}" data-img="${it.imageId || ''}">${it.imageId ? '' : `<span>${esc(it.label) || ICON.image}</span>`}</div>
    <div class="item-body">${it.imageId ? `<div class="item-label">${esc(it.label) || '<span class="muted">No label</span>'}</div>` : ''}
    <div class="item-sub"><span>${it.recordings.length} rec</span>${it.transcription ? '<span>· text</span>' : ''}</div></div>
  </button><button class="drag-handle" aria-label="Drag to move ${esc(tag)}, or use the arrow keys" title="Drag to move">${ICON.grip}</button></div>`;
}
// Puts one group (steps, setting photos or items) into the given order; other items keep their places.
function reorderItems(p, li, ids) {
  const items = p.lessons[li].items, slots = [], by = new Map(items.map(x => [x.id, x]));
  items.forEach((x, i) => { if (ids.includes(x.id)) slots.push(i); });
  ids.filter(i => by.has(i)).forEach((id, k) => { items[slots[k]] = by.get(id); });
}
function enableDrag(p, v) {
  const group = cell => $$('.item-cell', cell.parentElement).filter(c => c.dataset.cell === cell.dataset.cell);
  const commit = async (cell, order) => {
    const y = scrollY, id = cell.dataset.id;
    reorderItems(p, +cell.dataset.cell.split(':')[0], order.map(c => c.dataset.id));
    await savePlan(p); await renderPlan(p.id); scrollTo(0, y); return id;
  };
  const start = (cell, e0, needMove) => {
    const all = group(cell); let order = all.slice(), ghost = null, raf = 0, x = e0.clientX, y = e0.clientY, free = null;
    const box = cell.getBoundingClientRect(), dx = x - box.left, dy = y - box.top;
    const setOrder = () => {
      order.forEach((c, i) => { c.style.order = i; const n = $('.item-num', c), t = n.textContent; n.textContent = t.startsWith('Step') ? 'Step ' + (i + 1) : t === 'Setting' ? t : pad2(i + 1); });
      $$('.add-card', cell.parentElement).forEach(c => { c.style.order = all.length; });
      if (ghost) $('.item-num', ghost).textContent = $('.item-num', cell).textContent;
    };
    const lift = () => {
      free = Sync.hold(); ghost = cell.cloneNode(true); ghost.className = 'item-cell drag-ghost'; ghost.style.width = box.width + 'px'; ghost.style.height = box.height + 'px';
      document.body.appendChild(ghost); cell.classList.add('dragging'); document.body.classList.add('is-dragging'); setOrder(); tick();
    };
    const tick = () => {
      const edge = 90, top = $('.topbar').getBoundingClientRect().bottom;
      if (y < top + edge) scrollBy(0, -Math.min(16, (top + edge - y) / 5)); else if (y > innerHeight - edge) scrollBy(0, Math.min(16, (y - innerHeight + edge) / 5));
      ghost.style.transform = `translate(${x - dx}px, ${y - dy}px) scale(1.03)`;
      const hit = el => { const b = el.getBoundingClientRect(); return x >= b.left && x <= b.right && y >= b.top && y <= b.bottom; };
      const over = order.find(hit); let to = over ? order.indexOf(over) : $$('.add-card', cell.parentElement).some(hit) ? order.length - 1 : -1;
      const from = order.indexOf(cell);
      if (to >= 0 && to !== from) { order.splice(from, 1); order.splice(to, 0, cell); setOrder(); }
      raf = requestAnimationFrame(tick);
    };
    const move = e => {
      if (e.pointerId !== e0.pointerId) return; x = e.clientX; y = e.clientY;
      if (!ghost && Math.hypot(x - e0.clientX, y - e0.clientY) > 6) lift();
    };
    const end = async (e, cancel) => {
      if (e.pointerId !== undefined && e.pointerId !== e0.pointerId) return;
      ['pointermove', 'pointerup', 'pointercancel', 'keydown'].forEach(t => document.removeEventListener(t, on, true));
      if (!ghost) return;
      cancelAnimationFrame(raf); ghost.remove(); document.body.classList.remove('is-dragging'); cell.classList.remove('dragging');
      const stop = ev => { ev.preventDefault(); ev.stopPropagation(); }; document.addEventListener('click', stop, true); setTimeout(() => document.removeEventListener('click', stop, true), 60);
      try {
        if (cancel || order.every((c, i) => c === all[i])) { order = all; setOrder(); } else await commit(cell, order);
      } finally { free(); }
    };
    const on = e => { if (e.type === 'pointermove') move(e); else if (e.type === 'keydown') { if (e.key === 'Escape') end(e, true); } else end(e, e.type === 'pointercancel'); };
    ['pointermove', 'pointerup', 'pointercancel', 'keydown'].forEach(t => document.addEventListener(t, on, true));
    if (!needMove) lift();
  };
  $$('.item-cell', v).forEach(cell => {
    const h = $('.drag-handle', cell);
    h.onpointerdown = e => { if (e.button) return; if (e.pointerType === 'mouse') e.preventDefault(); if (document.activeElement) document.activeElement.blur(); start(cell, e, false); };
    h.oncontextmenu = e => e.preventDefault();
    $('.item-card', cell).onpointerdown = e => { if (e.pointerType === 'mouse' && !e.button) start(cell, e, true); };
    $('.item-card', cell).ondragstart = e => e.preventDefault();
    h.onkeydown = async e => {
      const d = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[e.key]; if (!d) return; e.preventDefault();
      const o = group(cell), i = o.indexOf(cell); if (!o[i + d]) return;
      [o[i], o[i + d]] = [o[i + d], o[i]]; const id = await commit(cell, o);
      const again = $$('.item-cell').find(c => c.dataset.id === id); if (again) $('.drag-handle', again).focus();
    };
  });
}
/* ---------- dropping photos in from Finder, Photos or another app ----------
   On a step without a photo: fills it. On one that has a photo: goes in before or after it.
   Elsewhere in a lesson: goes at the end of the steps (or setting photos). In the editor: that step's photo. */
const Drop = {
  mark: null, timer: 0, queue: Promise.resolve(),
  hasFiles: e => !!e.dataTransfer && [...e.dataTransfer.types].includes('Files'),
  isPhoto: f => /^image\//.test(f.type) || /\.(jpe?g|png|gif|webp|avif|heic|heif|bmp|tiff?)$/i.test(f.name),
  clear() { clearTimeout(Drop.timer); if (Drop.mark) Drop.mark[0].classList.remove(Drop.mark[1]); Drop.mark = null; },
  show(el, cls) {
    if (!Drop.mark || Drop.mark[0] !== el || Drop.mark[1] !== cls) { Drop.clear(); el.classList.add(cls); Drop.mark = [el, cls]; }
    clearTimeout(Drop.timer); Drop.timer = setTimeout(Drop.clear, 600); // dragover keeps repeating until the drag leaves or ends
  },
  // where the photos would go: { el, cls } to highlight, plus what to do with them
  target(e) {
    const ov = $$('.overlay').pop();
    if (ov) { const sh = ov.firstElementChild; return sh.dropPhoto ? { el: $('#e-img', sh), cls: 'drop-on', editor: sh.dropPhoto } : null; }
    const p = $('#p-title') && planById(location.hash.split('/')[2]); if (!p) return null;
    const all = $$('.lesson'), sec = e.target.closest('.lesson') || (all.length === 1 ? all[0] : null); if (!sec) return null;
    const lid = p.lessons[+sec.dataset.li].id, cell = e.target.closest('.item-cell');
    if (cell) {
      const kind = cell.dataset.cell.split(':')[1], base = { p, lid, kind, id: cell.dataset.id };
      if (!$('.item-img', cell).dataset.img) return { ...base, el: cell, cls: 'drop-on', how: 'fill' };
      const b = cell.getBoundingClientRect(), after = e.clientX > b.left + b.width / 2;
      return { ...base, el: cell, cls: after ? 'drop-after' : 'drop-before', how: after ? 'after' : 'before' };
    }
    const set = $('[data-addsetting]', sec), grid = set && set.parentElement;
    const setting = !!grid && e.target.closest('.item-grid') === grid;
    return { p, lid, kind: setting ? 'setting' : 'item', how: 'end', el: setting ? set : $('[data-addphotos]', sec), cls: 'drop-on' };
  },
  // HEIC and TIFF don't show in every browser, so they are stored as JPEG; null if this browser can't open one
  async ready(f) {
    if (!/hei[cf]|tiff?/i.test(f.type + ' ' + extOf(f.name))) return f;
    const url = URL.createObjectURL(f);
    try {
      const img = new Image(); img.src = url; await img.decode();
      const k = Math.min(1, Math.sqrt(16e6 / (img.naturalWidth * img.naturalHeight))), c = document.createElement('canvas');
      c.width = Math.floor(img.naturalWidth * k); c.height = Math.floor(img.naturalHeight * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      const blob = await new Promise(ok => c.toBlob(ok, 'image/jpeg', .9));
      return blob && new File([blob], f.name.replace(/\.[^.]+$/, '') + '.jpeg', { type: 'image/jpeg' });
    } catch (e) { return null; } finally { URL.revokeObjectURL(url); }
  },
  async add(t, files) {
    const { lid } = t, free = Sync.hold();
    try {
      const got = [];
      for (const f0 of files) { const f = await Drop.ready(f0); if (f) got.push({ name: f.name.replace(/\.[^.]+$/, ''), imageName: 'image.' + (extOf(f.name) || 'jpeg'), imageId: await putBlob(f, f.name) }); }
      while ($('.overlay')) await new Promise(ok => setTimeout(ok, 200)); // an open step is tied to its place in the list, so wait for it to close
      const p = planById(t.p.id), l = p && p.lessons.find(x => x.id === lid), failed = files.length - got.length;
      if (got.length && l) {
        const items = l.items; let at = items.findIndex(x => x.id === t.id), rest = got;
        if (at >= 0 && t.how === 'fill' && !items[at].imageId) {
          const it = items[at]; it.imageId = got[0].imageId; it.imageName = got[0].imageName; if (!it.label) it.label = got[0].name;
          rest = got.slice(1);
        }
        if (at < 0) { at = items.length; if (t.kind === 'setting') { at = 0; items.forEach((x, i) => { if (isSetting(x)) at = i + 1; }); } }
        else if (t.how !== 'before') at++;
        let n = items.filter(isSetting).length;
        items.splice(at, 0, ...rest.map(g => {
          const set = t.kind === 'setting', it = newItem(set ? 'Setting Photo ' + ++n : g.name);
          if (isRoutineLevel(p.level)) it.kind = set ? 'setting' : 'step';
          it.imageId = g.imageId; it.imageName = g.imageName; return it;
        }));
        await savePlan(p);
        if ($('#p-title') && location.hash.split('/')[2] === p.id) { const y = scrollY; await renderPlan(p.id); scrollTo(0, y); }
      }
      toast([got.length && `Added ${got.length} photo${got.length === 1 ? '' : 's'}`, failed && `${failed} couldn’t be opened in this browser. Try JPEG.`].filter(Boolean).join('. '), failed ? 5000 : 2600);
    } catch (e) { console.error(e); toast('Could not save the photos: ' + (e.message || e), 5000); } finally { free(); }
  },
  over(e) {
    if (e.defaultPrevented || !Drop.hasFiles(e)) return; // the import box handles its own
    e.preventDefault(); // a missed drop must not open the photo in place of the app
    const t = Drop.target(e); e.dataTransfer.dropEffect = t ? 'copy' : 'none';
    if (t) Drop.show(t.el, t.cls); else Drop.clear();
  },
  drop(e) {
    if (e.defaultPrevented || !Drop.hasFiles(e)) return;
    e.preventDefault(); const t = Drop.target(e); Drop.clear(); if (!t) return;
    const files = [...e.dataTransfer.files].filter(Drop.isPhoto).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    if (!files.length) { toast('Only photos can be dropped here'); return; }
    if (t.editor) { t.editor(files); return; }
    if (document.activeElement) document.activeElement.blur(); // saves text that is still being typed
    Drop.queue = Drop.queue.then(() => Drop.add(t, files));
  },
};
document.addEventListener('dragover', Drop.over);
document.addEventListener('drop', Drop.drop);
async function renderPlan(id) {
  if (QA.finish) await QA.finish();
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
      <div class="panel-head"><h2>Notes</h2></div>
      <textarea class="input" id="p-notes" placeholder="Goals, helper, what to review…">${esc(p.notes)}</textarea>
    </section>

    <div id="lessons">${p.lessons.map((l, li) => `
      <section class="panel lesson" data-li="${li}">
        <div class="lesson-head">
          <input class="lesson-title" value="${esc(l.title)}" data-ltitle="${li}" aria-label="Lesson title">
          <span class="muted small">${isRoutineLevel(p.level) ? 'Routine · ' + l.items.filter(isStep).length + ' steps' : l.items.length + ' items'}</span>
          <a class="btn small" href="#/session/${p.id}/${li}">${ICON.play} Session</a>
          <button class="btn ghost icon" data-lup="${li}" ${li === 0 ? 'disabled' : ''} aria-label="Move lesson up">${ICON.up}</button>
          <button class="btn ghost icon" data-ldown="${li}" ${li === p.lessons.length - 1 ? 'disabled' : ''} aria-label="Move lesson down">${ICON.down}</button>
          <button class="btn ghost icon" data-lexport="${li}" aria-label="Export lesson">${ICON.share}</button>
          <button class="btn ghost icon danger" data-ldel="${li}" aria-label="Delete lesson">${ICON.trash}</button>
        </div>
        ${isRoutineLevel(p.level) ? (() => { const ord = lessonOrder(p.level, l); const set = ord.filter(o => o.kind === 'setting'), st = ord.filter(o => o.kind === 'step'); return `
        <div class="sub-label">Setting</div>
        <div class="item-grid">${set.map(o => itemCard(l.items[o.ii], li, o.ii, 'Setting')).join('')}<button class="add-card" data-addsetting="${li}">+ Add setting photo</button></div>
        <div class="sub-label">Steps <span class="muted">${st.length}</span></div>
        <div class="item-grid">${st.map(o => itemCard(l.items[o.ii], li, o.ii, 'Step ' + o.n)).join('')}
          <button class="add-card" data-additem="${li}">+ Add step</button>
          <button class="add-card" data-addphotos="${li}"><span>+ Add step photos</span><span class="drop-hint">or drop them here</span></button>
        </div>
        ${st.length ? `<a class="btn small all-link" href="#/session/${p.id}/${li}/all">${ICON.mic} All steps together${(n => n ? ` <span class="muted">${n} recording${n === 1 ? '' : 's'}</span>` : '')((l.items.find(isStory) || { recordings: [] }).recordings.length)}</a>` : ''}
        <details class="qa" data-qa="${li}" ${QA.open.has(l.id) ? 'open' : ''}></details>`; })() : `
        <div class="item-grid">
          ${l.items.map((it, ii) => itemCard(it, li, ii, pad2(ii + 1))).join('')}
          <button class="add-card" data-additem="${li}">+ Add item</button>
          <button class="add-card" data-addphotos="${li}"><span>+ Add photos</span><span class="drop-hint">or drop them here</span></button>
        </div>`}
      </section>`).join('')}
    </div>
    <div class="row"><button class="btn" id="add-lesson">+ Add ${isRoutineLevel(p.level) ? 'routine' : 'lesson'}</button><button class="btn" id="import-lesson">Import lesson file</button></div>`;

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
    if (!await confirmDialog('Delete this plan?', `Level ${p.level} · Plan ${pad2(p.number)} and all its photos and recordings will be removed ${everywhere()}. Export it first if you want a copy.`, 'Delete', true)) return;
    S.plans = S.plans.filter(x => x.id !== p.id); await Sync.deletePlan(p); toast('Plan deleted'); location.hash = '#/';
  };
  $('#p-export', v).onclick = () => exportPlan(p);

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
    Sync.release(ids, true); p.lessons.splice(+b.dataset.ldel, 1); await save(); renderPlan(id);
  });
  $('#add-lesson', v).onclick = async () => {
    const t = isRoutineLevel(p.level) ? await textPrompt('New routine', '', 'e.g. Making luluta') : await textPrompt('New lesson', '', 'e.g. Market vocabulary');
    if (t) { p.lessons.push(newLesson(t)); await save(); renderPlan(id); }
  };
  $('#import-lesson', v).onclick = async () => {
    const files = await pickFiles({ accept: '.zip,application/zip' });
    if (files[0]) await importLessonFileInto(p, files[0]);
  };
  const openItem = async (li, ii, isNew) => {
    let r = await editItem(p, li, ii, isNew);
    while (r) {
      if (r.insertAfter !== undefined) { // add one straight after the open step
        const it = newItem(''); if (isRoutineLevel(p.level)) it.kind = 'step';
        const at = r.insertAfter + 1; p.lessons[li].items.splice(at, 0, it); await savePlan(p); r = await editItem(p, li, at, true);
      } else r = await editItem(p, li, r.show, false, true);
    }
    const y = scrollY; await renderPlan(id); scrollTo(0, y);
  };
  $$('[data-additem]', v).forEach(b => b.onclick = async () => {
    const li = +b.dataset.additem; const it = newItem(''); if (isRoutineLevel(p.level)) it.kind = 'step'; p.lessons[li].items.push(it); await save();
    await openItem(li, p.lessons[li].items.length - 1, true);
  });
  $$('[data-addphotos]', v).forEach(b => b.onclick = async () => {
    const li = +b.dataset.addphotos;
    const files = await pickFiles({ accept: 'image/*', multiple: true });
    if (!files.length) return;
    for (const f of files) { const it = newItem(f.name.replace(/\.[^.]+$/, '')); if (isRoutineLevel(p.level)) it.kind = 'step'; it.imageId = await putBlob(f, f.name); it.imageName = 'image.' + (extOf(f.name) || 'jpeg'); p.lessons[li].items.push(it); }
    await save(); toast(`Added ${files.length} photo${files.length === 1 ? '' : 's'}`); renderPlan(id);
  });
  $$('[data-addsetting]', v).forEach(b => b.onclick = async () => {
    const l = p.lessons[+b.dataset.addsetting];
    const [f] = await pickFiles({ accept: 'image/*' }); if (!f) return;
    const n = l.items.filter(isSetting).length + 1;
    const it = newItem('Setting Photo ' + n); it.kind = 'setting';
    it.imageId = await putBlob(f, f.name); it.imageName = 'image.' + (extOf(f.name) || 'jpeg');
    let at = 0; l.items.forEach((x, i) => { if (isSetting(x)) at = i + 1; });
    l.items.splice(at, 0, it); await save(); renderPlan(id);
  });
  $$('[data-item]', v).forEach(b => b.onclick = () => openItem(...b.dataset.item.split(':').map(Number)));
  enableDrag(p, v);
  $$('[data-qa]', v).forEach(d => QA.mount(p, +d.dataset.qa, d));
  for (const el of $$('[data-img]', v)) { if (el.dataset.img) blobUrl(el.dataset.img).then(u => { if (u) el.style.backgroundImage = `url("${u}")`; }); }
}

/* ---------- Level 2 Q&A: preparing, practicing and recording are separate activities ----------
   Practice: 20 minutes of shuffled questions over the pictures.
   Record: one take of 40 shuffled questions and answers (two per type), 3-4 minutes at most. */
const QA = {
  open: new Set(), mode: new Map(), decks: new Map(), clocks: new Map(), finish: null, lock: null,
  PER: 2, PRACTICE: 20 * 60, REC_GOAL: 180, REC_MAX: 240,
  shuffle() { // two of each type in random order, never the same type twice in a row
    const pass = () => { const a = QA_TYPES.map(t => t[0]); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
    const cards = []; 
    for (let n = 0; n < QA.PER; n++) { let a = pass(); while (cards.length && cards[cards.length - 1].t === a[0]) a = pass(); a.forEach(t => cards.push({ t, n })); }
    return { cards, at: 0 };
  },
  mmss: s => Math.floor(s / 60) + ':' + pad2(Math.floor(s % 60)),
  async awake(on) { try { if (on && navigator.wakeLock) { QA.lock = await navigator.wakeLock.request('screen'); } else if (!on && QA.lock) { const l = QA.lock; QA.lock = null; await l.release(); } } catch (e) { /* not supported */ } },
  mount(p, li, el) {
    const lid = p.lessons[li].id;
    // look things up fresh each time: syncing can replace the lesson objects
    const lesson = () => p.lessons.find(l => l.id === lid);
    const items = () => lessonOrder(p.level, lesson()).filter(o => o.kind === 'qa').map(o => lesson().items[o.ii]).filter(x => x.qtype !== 'session' && !isStory(x));
    const take = () => lesson().items.find(x => isQA(x) && x.qtype === 'session');
    const byId = id => lesson() && lesson().items.find(x => x.id === id);
    const mode = () => QA.mode.get(lid) || 'write';
    const total = QA_TYPES.length * QA.PER;
    const summary = () => { const r = take() ? take().recordings.length : 0; return `<strong>Q&amp;A</strong><span class="muted small">${items().filter(x => x.label).length} of ${total} written · ${r} recording${r === 1 ? '' : 's'}</span>`; };
    const paintSum = () => { const s = $('summary', el); if (s) s.innerHTML = summary(); };
    const fit = t => { t.style.height = 'auto'; if (t.scrollHeight) t.style.height = t.scrollHeight + 2 + 'px'; };
    const repaint = () => { const y = scrollY; paint(); scrollTo(0, y); };

    /* prepare */
    const pair = (it, t, n) => `<div class="qa-pair ${it ? '' : 'empty'}" data-q="${it ? esc(it.id) : ''}" data-t="${t[0]}">
        <textarea class="input" rows="1" data-f="label" placeholder="Question ${n + 1}" aria-label="${esc(t[1])} question ${n + 1}">${it ? esc(it.label) : ''}</textarea>
        <textarea class="input" rows="1" data-f="transcription" placeholder="Answer ${n + 1}" aria-label="${esc(t[1])} answer ${n + 1}">${it ? esc(it.transcription) : ''}</textarea></div>`;
    const writeHtml = () => `<p class="small muted">Go over the twenty types with your helper before the session, using the examples. Writing questions down is optional: Practice and Record work either way.</p>` + QA_TYPES.map(t => {
      const mine = items().filter(x => x.qtype === t[0]); while (mine.length < QA.PER) mine.push(null);
      return `<div class="qa-row"><div class="qa-type"><strong>${esc(t[1])}</strong><span class="small muted">${esc(t[2])}</span><span class="small muted" lang="id">${esc(t[3])}</span></div><div class="qa-fields">${mine.map((it, n) => pair(it, t, n)).join('')}</div></div>`;
    }).join('');
    const wire = box => $$('textarea', box).forEach(ta => {
      const empty = () => box.classList.toggle('empty', !$$('textarea', box).some(x => x.value.trim()));
      ta.oninput = () => { empty(); fit(ta); }; fit(ta);
      ta.onkeydown = e => { if (e.key !== 'Enter' || e.isComposing || Keys.mod(e)) return; e.preventDefault(); const all = $$('.qa-pair textarea', el).filter(x => x.offsetParent), n = all[all.indexOf(ta) + 1]; if (n) n.focus(); else ta.blur(); };
      ta.onchange = () => {
        let it = byId(box.dataset.q); const val = ta.value.trim();
        if (!it) { if (!val) return; it = newItem(''); it.kind = 'qa'; it.qtype = box.dataset.t; lesson().items.push(it); box.dataset.q = it.id; }
        it[ta.dataset.f] = val;
        if (!it.label && !it.transcription && !it.notes && !it.imageId && !it.recordings.length) { const a = lesson().items; a.splice(a.indexOf(it), 1); box.dataset.q = ''; }
        savePlan(p); paintSum();
      };
    });

    /* practice and record */
    const deck = m => { const k = lid + m; if (!QA.decks.has(k)) QA.decks.set(k, QA.shuffle()); return QA.decks.get(k); };
    const pics = () => { const o = lessonOrder(p.level, lesson()).filter(x => x.kind !== 'qa'); return o.length ? `<div class="qa-pics">${o.map(x => { const it = lesson().items[x.ii]; return `<div class="qa-pic ${it.imageId ? '' : 'text-only'}" data-qimg="${it.imageId || ''}"><span class="item-num">${x.kind === 'setting' ? 'Setting' : x.n}</span>${it.imageId ? '' : `<span class="qa-pic-text">${esc(it.label) || '—'}</span>`}</div>`; }).join('')}</div>` : '<p class="muted">Add the setting photo and steps first, so there are pictures to ask about.</p>'; };
    const cardHtml = m => {
      const d = deck(m), end = d.at >= d.cards.length;
      if (end) return `<div class="qa-now"><strong>All ${total} asked</strong><span class="muted small">${m === 'record' ? 'Tap Stop to save the recording.' : 'Shuffle to go again in a new order.'}</span></div>`;
      const c = d.cards[d.at], t = QA_TYPES.find(x => x[0] === c.t), it = items().filter(x => x.qtype === c.t && x.label)[c.n], nx = d.cards[d.at + 1];
      return `<div class="qa-now"><span class="small muted">${d.at + 1} of ${total}${nx ? ' · next: ' + esc(QA_TYPES.find(x => x[0] === nx.t)[1].toLowerCase()) : ''}</span><strong>${esc(t[1])}</strong>${it ? `<div class="qa-q">${esc(it.label)}</div>${it.transcription ? `<details class="qa-a"><summary class="small">Show answer</summary><div>${esc(it.transcription)}</div></details>` : ''}` : `<div class="small muted">e.g. ${esc(t[2])}<br><span lang="id">${esc(t[3])}</span></div>`}</div>`;
    };
    const paintCard = m => {
      $('.qa-card-body', el).innerHTML = cardHtml(m); const d = deck(m);
      $('[data-prev]', el).disabled = d.at === 0; $('[data-next]', el).disabled = d.at >= d.cards.length;
    };
    const clock = () => {
      const c = $('.qa-clock', el); if (!c || !el.isConnected) return false; const m = mode();
      if (m === 'record') { const s = QA.finish && QA.recLid === lid ? (Date.now() - QA.recAt) / 1000 : 0; c.textContent = QA.mmss(s) + ' / 4:00'; c.classList.toggle('late', s >= QA.REC_GOAL); return !!s || !!QA.finish; }
      const t0 = QA.clocks.get(lid), s = t0 ? Math.min(QA.PRACTICE, (Date.now() - t0) / 1000) : 0; c.textContent = QA.mmss(s) + ' / 20:00';
      if (s >= QA.PRACTICE) { QA.clocks.delete(lid); QA.awake(false); toast('20 minutes done', 6000); const b = $('[data-timer]', el); if (b) b.textContent = 'Start'; return false; }
      return !!t0;
    };
    const run = () => { clearInterval(QA.tick); if (clock()) QA.tick = setInterval(() => { if (!clock()) clearInterval(QA.tick); }, 500); };
    const drillHtml = m => {
      const r = m === 'record' && take() ? take().recordings : [];
      return `<p class="small muted">${m === 'practice' ? 'Your helper asks a question of the type shown, about any picture. You point or answer briefly, then your helper gives a model answer. No recording.' : 'Your helper asks and answers each one while you record, all in one take. Keep it to 3–4 minutes.'}</p>${pics()}
        <div class="qa-card"><div class="qa-card-body"></div><div class="row qa-controls"><button class="btn icon" data-prev aria-label="Previous question">${ICON.prev}</button><button class="btn primary" data-next>Next ${ICON.next}</button><span class="qa-clock"></span>${m === 'practice' ? `<button class="btn" data-timer aria-label="20 minute timer">${QA.clocks.has(lid) ? 'Stop' : 'Start'}</button>` : `<button class="btn rec" data-rec>${QA.finish && QA.recLid === lid ? '<span class="recording-dot"></span> Stop' : ICON.mic + ' Record'}</button>`}</div><button class="btn small ghost" data-shuffle>Shuffle</button></div>
        ${r.length ? `<ul class="rec-list qa-takes">${r.map((x, i) => `<li><button class="play-btn" data-play="${i}" aria-label="Play recording ${i + 1}">${ICON.play}</button><span class="spacer">Recording ${i + 1}${x.secs ? ` <span class="muted small">${QA.mmss(x.secs)}</span>` : ''}</span><button class="btn ghost icon danger" data-del="${i}" aria-label="Delete recording ${i + 1}">${ICON.trash}</button></li>`).join('')}</ul>` : ''}`;
    };
    const wireDrill = m => {
      paintCard(m); run();
      $$('[data-qimg]', el).forEach(x => { if (x.dataset.qimg) blobUrl(x.dataset.qimg).then(u => { if (u) x.style.backgroundImage = `url("${u}")`; }); });
      $('[data-prev]', el).onclick = () => { deck(m).at--; paintCard(m); };
      $('[data-next]', el).onclick = () => { deck(m).at++; paintCard(m); };
      $('[data-shuffle]', el).onclick = () => { if (QA.finish) { toast('Stop the recording first'); return; } QA.decks.set(lid + m, QA.shuffle()); paintCard(m); };
      const tb = $('[data-timer]', el); if (tb) tb.onclick = () => { const on = !QA.clocks.has(lid); if (on) QA.clocks.set(lid, Date.now()); else QA.clocks.delete(lid); QA.awake(on); tb.textContent = on ? 'Stop' : 'Start'; run(); };
      const rb = $('[data-rec]', el); if (rb) rb.onclick = record;
      $$('[data-play]', el).forEach(b => b.onclick = () => Player.play(take().recordings[+b.dataset.play].blobId, b));
      $$('[data-del]', el).forEach(b => b.onclick = async () => {
        if (QA.finish) { toast('Stop the recording first'); return; }
        if (!await confirmDialog('Delete recording?', `This recording will be removed ${everywhere()}.`, 'Delete', true)) return;
        const it = take(); const [x] = it.recordings.splice(+b.dataset.del, 1); if (!it.recordings.length) lesson().items.splice(lesson().items.indexOf(it), 1);
        Player.stop(); Sync.release([x.blobId], true); await savePlan(p); repaint();
      });
    };
    const record = async () => {
      if (QA.finish) { await QA.finish(); return; }
      if (!Recorder.supported) { toast('Recording isn’t supported in this browser'); return; }
      if (Recorder.active || QA.starting) return;
      Player.stop(); QA.starting = true;
      try { await Recorder.start(); } catch (e) { toast('Microphone access was blocked'); return; } finally { QA.starting = false; }
      QA.recAt = Date.now(); QA.recLid = lid; QA.awake(true); if (deck('record').at >= total) QA.decks.set(lid + 'record', QA.shuffle());
      QA.finish = async () => {
        QA.finish = null; const secs = Math.round((Date.now() - QA.recAt) / 1000), free = Sync.hold();
        try {
          const blob = await Recorder.stop();
          if (blob && blob.size && lesson()) {
            let it = take(); if (!it) { it = newItem('Q&A recording'); it.kind = 'qa'; it.qtype = 'session'; lesson().items.push(it); }
            const name = nextRecName(it, blob.type); it.recordings.push({ id: uid(), name, secs, blobId: await putBlob(blob, name) }); await savePlan(p); toast('Q&A recording saved');
          }
        } finally { free(); QA.awake(false); }
        QA.decks.delete(lid + 'record');
        if (el.isConnected && mode() === 'record') repaint(); else if (el.isConnected) paintSum();
      };
      if (!el.isConnected || mode() !== 'record') { await QA.finish(); return; } // moved away while the microphone was starting
      paintCard('record'); $('[data-rec]', el).innerHTML = '<span class="recording-dot"></span> Stop'; run();
    };
    const paint = () => {
      const m = mode();
      el.innerHTML = `<summary>${summary()}</summary><div class="segmented qa-modes" role="group" aria-label="Q&amp;A activity">${[['write', 'Prepare'], ['practice', 'Practice'], ['record', 'Record']].map(([k, n]) => `<button data-mode="${k}" class="${k === m ? 'on' : ''}" aria-pressed="${k === m}">${n}</button>`).join('')}</div><div class="qa-body">${m === 'write' ? writeHtml() : drillHtml(m)}</div>`;
      $$('[data-mode]', el).forEach(b => b.onclick = async () => { if (QA.finish) await QA.finish(); Player.stop(); QA.mode.set(lid, b.dataset.mode); repaint(); });
      if (m === 'write') $$('.qa-pair', el).forEach(wire); else wireDrill(m);
    };
    el.ontoggle = e => { if (e.target !== el) return; if (el.open) { QA.open.add(lid); $$('textarea', el).forEach(fit); } else { QA.open.delete(lid); if (QA.finish) QA.finish(); } };
    paint();
  },
};

function textPrompt(title, value = '', placeholder = '') {
  return new Promise(resolve => {
    modal(`<div class="sheet-head"><h2>${esc(title)}</h2></div>
      <form id="tp"><input class="input" style="width:100%" id="tp-in" value="${esc(value)}" placeholder="${esc(placeholder)}" autofocus>
      <div class="actions"><button type="button" class="btn" data-close="">Cancel</button><button class="btn primary" type="submit" data-enter>Save</button></div></form>`,
      { narrow: true, onOpen: (sh, close) => { $('#tp', sh).onsubmit = e => { e.preventDefault(); close($('#tp-in', sh).value.trim()); }; } })
      .then(v => resolve(v || null));
  });
}

/* ---------- Item editor ---------- */
function editItem(p, li, ii, isNew = false, focus = isNew) {
  const lesson = p.lessons[li];
  const it = lesson.items[ii];
  const routine = isRoutineLevel(p.level);
  const ord = lessonOrder(p.level, lesson).find(o => o.ii === ii);
  const heading = routine && isQA(it) ? 'Q&A · ' + esc(qaName(it)) : routine ? (isSetting(it) ? 'Setting photo' : (isNew ? 'New step · Step ' : 'Step ') + ord.n) : (isNew ? 'New item' : 'Item ' + pad2(ii + 1));
  // neighbours in the order shown on screen, within the same group
  const peers = lessonOrder(p.level, lesson).filter(o => o.kind === ord.kind).map(o => o.ii), at = peers.indexOf(ii);
  return modal(`<div class="sheet-head"><h2>${heading}</h2><button class="btn ghost icon" data-close="" aria-label="Close">${ICON.x}</button></div>
    <div class="editor-img" id="e-img">${ICON.image}</div>
    <div class="row"><button class="btn small" id="e-photo" title="${Keys.alt}P">${it.imageId ? 'Replace photo' : 'Add photo'}</button>${it.imageId ? '<button class="btn small ghost danger" id="e-rmphoto">Remove photo</button>' : ''}</div>
    ${routine && !isQA(it) ? `<label class="row small" style="margin-top:10px"><input type="checkbox" id="e-setting" ${isSetting(it) ? 'checked' : ''}> Setting photo (not a step)</label>` : ''}
    <label class="label" for="e-label">${isQA(it) ? 'Question' : routine && !isSetting(it) ? 'Step' : 'Label / prompt'}</label>
    <input class="input" style="width:100%" id="e-label" value="${esc(it.label)}" placeholder="e.g. potong bawang" ${focus ? 'autofocus' : ''}>
    <span class="label">Recordings</span>
    <ul class="rec-list" id="e-recs"></ul>
    <div class="row"><button class="btn rec" id="e-rec" title="${Keys.alt}R">${ICON.mic} Record</button><button class="btn small" id="e-addaudio">Add audio file</button></div>
    <label class="label" for="e-trans">${isQA(it) ? 'Answer' : 'Transcription'}</label>
    <textarea class="input" id="e-trans" placeholder="What the helper said">${esc(it.transcription)}</textarea>
    <label class="label" for="e-notes">Notes</label>
    <textarea class="input" id="e-notes" placeholder="Meaning, grammar, culture notes">${esc(it.notes)}</textarea>
    ${ord.kind === 'setting' || ord.kind === 'qa' ? '' : `<div class="row" style="margin-top:14px"><button class="btn small" id="e-insert">+ Insert ${routine ? 'step' : 'item'} after this <kbd>${Keys.cmd}${Keys.shift}${Keys.enter}</kbd></button></div>`}
    <div class="actions">
      <button class="btn ghost danger" id="e-del">${ICON.trash} Delete ${isQA(it) ? 'question' : 'item'}</button>
      <div class="spacer"></div>
      <button class="btn ghost icon ${isQA(it) ? 'hidden' : ''}" id="e-up" ${at === 0 ? 'disabled' : ''} aria-label="Move earlier">${ICON.up}</button>
      <button class="btn ghost icon ${isQA(it) ? 'hidden' : ''}" id="e-down" ${at === peers.length - 1 ? 'disabled' : ''} aria-label="Move later">${ICON.down}</button>
      <button class="btn primary" data-close="" data-enter>Done <kbd>${Keys.cmd}${Keys.enter}</kbd></button>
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
          if (!await confirmDialog('Delete recording?', `This recording will be removed ${everywhere()}.`, 'Delete', true)) return;
          const [r] = it.recordings.splice(+b.dataset.rdel, 1); Player.stop(); Sync.release([r.blobId], true); await save(); paintRecs();
        });
      };
      paintImg(); paintRecs();
      const es = $('#e-setting', sh);
      if (es) es.onchange = () => { it.kind = es.checked ? 'setting' : 'step'; save(); close(null); };
      $('#e-label', sh).onchange = e => { it.label = e.target.value.trim(); save(); };
      $('#e-trans', sh).onchange = e => { it.transcription = e.target.value; save(); };
      $('#e-notes', sh).onchange = e => { it.notes = e.target.value; save(); };
      const setPhoto = async f => {
        const old = it.imageId; it.imageId = await putBlob(f, f.name); if (old) Sync.release([old], true);
        it.imageName = 'image.' + (extOf(f.name) || 'jpeg');
        if (!it.label) { it.label = f.name.replace(/\.[^.]+$/, ''); $('#e-label', sh).value = it.label; }
        await save(); paintImg(); $('#e-photo', sh).textContent = 'Replace photo';
      };
      $('#e-photo', sh).onclick = async () => { const [f] = await pickFiles({ accept: 'image/*' }); if (f) await setPhoto(f); };
      sh.dropPhoto = async files => {
        if (files.length > 1) { toast('Drop one photo here, or several on the plan page'); return; }
        const free = Sync.hold();
        try {
          if (it.imageId && !await confirmDialog('Replace photo?', `The current photo will be removed ${everywhere()}.`, 'Replace')) return;
          const f = await Drop.ready(files[0]); if (!f) { toast('This photo couldn’t be opened in this browser. Try JPEG.', 5000); return; }
          if (sh.isConnected) await setPhoto(f);
        } catch (e) { console.error(e); toast('Could not save the photo: ' + (e.message || e), 5000); } finally { free(); }
      };
      const rm = $('#e-rmphoto', sh);
      if (rm) rm.onclick = async () => { Sync.release([it.imageId], true); it.imageId = null; it.imageName = ''; await save(); paintImg(); rm.remove(); };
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
        if (!await confirmDialog(isQA(it) ? 'Delete question?' : 'Delete item?', `Its photo and recordings will be removed ${everywhere()}.`, 'Delete', true)) return;
        const ids = [it.imageId, ...it.recordings.map(r => r.blobId)].filter(Boolean);
        Sync.release(ids, true); lesson.items.splice(ii, 1); await save(); close(null);
      };
      const ins = $('#e-insert', sh); if (ins) ins.onclick = () => close({ insertAfter: lesson.items.indexOf(it) });
      const mv = async d => { const j = peers[at + d]; [lesson.items[ii], lesson.items[j]] = [lesson.items[j], lesson.items[ii]]; await save(); close(null); };
      $('#e-up', sh).onclick = () => mv(-1);
      $('#e-down', sh).onclick = () => mv(1);
      return e => {
        if (e.key === 'Enter' && Keys.mod(e) && e.shiftKey) { if (ins && !e.repeat) ins.click(); return true; }
        if (!Keys.onlyAlt(e)) return false;
        const d = { ArrowUp: -1, ArrowDown: 1 }[e.key];
        if (d) { const j = peers[at + d]; if (j !== undefined && !e.repeat) close({ show: j }); return true; }
        const b = { KeyP: '#e-photo', KeyR: '#e-rec' }[e.code];
        if (b && !e.repeat) $(b, sh).click();
        return !!b;
      };
    },
  }).then(async r => {
    Player.stop();
    if (Recorder.active) { // closed while recording: keep what was said
      const free = Sync.hold();
      try {
        const blob = await Recorder.stop();
        if (blob && blob.size && lesson.items.includes(it)) { const name = nextRecName(it, blob.type); it.recordings.push({ id: uid(), name, blobId: await putBlob(blob, name) }); await savePlan(p); toast('Recording saved'); }
      } finally { free(); }
    }
    return r;
  });
}

/* ---------- Session mode ---------- */
let sessionFinish = null; // saves a recording that is still running
async function renderSession(id, startLesson, startAll) {
  const p = planById(id);
  if (!p) { location.hash = '#/'; return; }
  const items = [];
  p.lessons.forEach((l, li) => {
    const ord = lessonOrder(p.level, l);
    ord.filter(o => o.kind !== 'qa' || (l.items[o.ii].recordings.length && !isStory(l.items[o.ii]))).forEach(o => items.push({ l, li, it: l.items[o.ii], ii: o.ii, o }));
    if (!isRoutineLevel(p.level) || !ord.some(o => o.kind === 'step')) return;
    // last slide of a routine: every step in order; the item is only stored once something is recorded
    let it = l.items.find(isStory); if (!it) { it = newItem('All steps'); it.kind = 'qa'; it.qtype = 'story'; }
    items.push({ l, li, it, o: { kind: 'all' }, steps: ord.filter(o => o.kind === 'step').map(o => l.items[o.ii]) });
  });
  if (!items.length) { toast('This plan has no items yet'); location.hash = '#/plan/' + id; return; }
  let idx = Math.max(0, items.findIndex(x => x.li >= startLesson && (!startAll || x.steps)));
  let auto = false;
  const v = $('#view');
  const wrap = document.createElement('div');
  wrap.className = 'session';
  v.innerHTML = ''; v.appendChild(wrap);
  const exit = async () => { auto = false; Player.onEnd = null; Player.stop(); if (sessionFinish) await sessionFinish(); document.removeEventListener('keydown', onKey); location.hash = '#/plan/' + id; };

  // pick the number of columns that shows the photos as large as possible without scrolling
  async function mosaic(stage, steps) {
    stage.innerHTML = `<div class="mosaic">${steps.map((s, i) => `<figure><span class="item-num">${i + 1}</span>${s.imageId ? `<img alt="${esc(s.label)}">` : `<span class="mosaic-text">${esc(s.label) || '—'}</span>`}</figure>`).join('')}</div>`;
    const box = stage.firstElementChild, figs = $$('figure', box), GAP = 8, MIN = 84;
    const fit = () => {
      const W = box.clientWidth, H = box.clientHeight, n = figs.length; if (!W || !H) return;
      let best = { a: -1 };
      for (let c = 1; c <= n; c++) {
        const rows = Math.ceil(n / c), w = (W - GAP * (c - 1)) / c, h = Math.max(MIN, (H - GAP * (rows - 1)) / rows);
        const over = rows * h + GAP * (rows - 1) > H + 1;
        const a = figs.reduce((t, f) => { const im = $('img', f), k = im && im.naturalWidth ? im.naturalWidth / im.naturalHeight : 4 / 3; const iw = Math.min(w, h * k); return t + iw * iw / k; }, 0) * (over ? .001 : 1);
        if (a > best.a) best = { a, c, h };
      }
      box.style.gridTemplateColumns = `repeat(${best.c}, minmax(0, 1fr))`; box.style.gridAutoRows = Math.floor(best.h) + 'px';
    };
    new ResizeObserver(fit).observe(box);
    await Promise.all(figs.map(async (f, i) => { const im = $('img', f); if (!im) return; const u = await blobUrl(steps[i].imageId); if (!u) { im.replaceWith(Object.assign(document.createElement('span'), { className: 'mosaic-text', textContent: steps[i].label || '—' })); return; } im.src = u; try { await im.decode(); } catch (e) { /* shown when it loads */ } }));
    fit();
  }

  let sel = 0, painting = 0;
  const recHtml = t => t === undefined ? `<span class="s-ic">${ICON.mic}</span><span class="s-tx">Record</span>` : `<span class="s-ic">${ICON.stop}</span><span class="s-tx">Stop ${QA.mmss(t)}</span>`;
  async function paint() {
    const { l, it, o, steps } = items[idx], n = it.recordings.length, my = ++painting;
    sel = Math.max(0, Math.min(sel, n - 1));
    const u = await blobUrl(it.imageId); if (my !== painting) return; // moved on while the photo was loading
    wrap.innerHTML = `
      <div class="session-top">
        <button class="btn icon" id="s-exit" aria-label="Exit session">${ICON.x}</button>
        <div class="title">Plan ${pad2(p.number)} · ${esc(l.title)} · ${steps ? 'All steps' : o.kind === 'setting' ? 'Setting' : o.kind === 'step' ? `Step ${o.n}/${o.of}` : o.kind === 'qa' ? 'Q&A ' + esc(qaName(it)) : `${o.n}/${l.items.length}`}</div>
        <button class="btn small" id="s-auto">${auto ? 'Stop auto-play' : 'Auto-play'}</button>
      </div>
      <div class="session-stage" id="s-stage">${u ? `<img src="${u}" alt="${esc(it.label)}">` : `<div class="noimg">${esc(it.label || '—')}</div>`}</div>
      <div class="session-bottom">
        <div class="session-progress"><div style="width:${((idx + 1) / items.length) * 100}%"></div></div>
        <div class="session-label">${steps ? 'All steps' : esc(isQA(it) && !u ? it.transcription : isQA(it) && it.transcription ? it.label + ' — ' + it.transcription : it.label)}</div>
        ${n ? Player.html(`${n > 1 ? it.recordings.map((r, i) => `<button class="btn ${i === sel ? 'on' : ''}" data-take="${i}" aria-label="Recording ${i + 1}" aria-pressed="${i === sel}">${i + 1}</button>`).join('') : ''}${steps ? `<button class="btn" id="s-del" aria-label="Delete this recording">${ICON.trash}</button>` : ''}`) : ''}
        <div class="session-controls">
          <button class="btn" id="s-prev" ${idx === 0 ? 'disabled' : ''} aria-label="Previous">${ICON.prev}</button>
          <button class="btn s-play" id="s-play" data-ap="play" ${n ? '' : 'disabled'}><span class="s-ic">${ICON.play}</span><span class="s-tx">Play</span></button>
          <button class="btn rec" id="s-rec">${recHtml()}</button>
          <button class="btn" id="s-next" ${idx === items.length - 1 ? 'disabled' : ''} aria-label="Next">${ICON.next}</button>
        </div>
      </div>`;
    if (steps) mosaic($('#s-stage', wrap), steps);
    if (n) { Player.wire($('.ap', wrap)); await Player.load(it.recordings[sel].blobId); if (my !== painting) return; } else Player.stop();
    const del = $('#s-del', wrap);
    if (del) del.onclick = async () => {
      if (Recorder.active) { toast('Stop the recording first'); return; }
      if (!await confirmDialog('Delete recording?', `Recording ${sel + 1} will be removed ${everywhere()}.`, 'Delete', true)) return;
      const [x] = it.recordings.splice(sel, 1); if (!it.recordings.length) l.items.splice(l.items.indexOf(it), 1);
      Player.stop(); Sync.release([x.blobId], true); await savePlan(p); paint();
    };
    $('#s-exit', wrap).onclick = exit;
    $('#s-prev', wrap).onclick = () => go(-1);
    $('#s-next', wrap).onclick = () => go(1);
    $('#s-play', wrap).onclick = () => { if (!auto) Player.onEnd = null; Player.play(it.recordings[sel].blobId); };
    $$('[data-take]', wrap).forEach(b => b.onclick = () => { if (!auto) Player.onEnd = null; sel = +b.dataset.take; $$('[data-take]', wrap).forEach((x, i) => { x.classList.toggle('on', i === sel); x.setAttribute('aria-pressed', i === sel); }); if (Player.current !== it.recordings[sel].blobId || !Player.playing) Player.play(it.recordings[sel].blobId); });
    $('#s-auto', wrap).onclick = () => { auto = !auto; if (auto) playAuto(); else { Player.onEnd = null; Player.audio.pause(); } $('#s-auto', wrap).textContent = auto ? 'Stop auto-play' : 'Auto-play'; };
    const rb = $('#s-rec', wrap);
    rb.onclick = async () => {
      if (!Recorder.supported) { toast('Recording isn’t supported in this browser'); return; }
      if (sessionFinish) { await sessionFinish(); return; }
      if (Recorder.active || rb.disabled) return;
      auto = false; Player.onEnd = null; Player.stop(); rb.disabled = true;
      try { await Recorder.start(); } catch (e) { toast('Microphone access was blocked'); return; } finally { rb.disabled = false; }
      const t0 = Date.now(); QA.awake(true); // a sleeping screen would cut the recording off
      $$('.session-bottom button', wrap).forEach(b => { if (b !== rb) b.disabled = true; }); rb.classList.add('live');
      const show = () => { rb.innerHTML = recHtml((Date.now() - t0) / 1000); };
      show(); const tick = setInterval(show, 500);
      sessionFinish = async () => {
        sessionFinish = null; clearInterval(tick); const free = Sync.hold();
        try {
          const blob = await Recorder.stop();
          if (blob && blob.size) { const name = nextRecName(it, blob.type); it.recordings.push({ id: uid(), name, secs: Math.round((Date.now() - t0) / 1000), blobId: await putBlob(blob, name) }); if (!l.items.includes(it)) l.items.push(it); sel = it.recordings.length - 1; await savePlan(p); toast('Recording saved'); }
        } finally { free(); QA.awake(false); }
        if (wrap.isConnected) await paint();
      };
      if (!wrap.isConnected) await sessionFinish(); // left while the microphone was starting
    };
    // swipe
    const st = $('#s-stage', wrap); let x0 = null;
    st.addEventListener('touchstart', e => { x0 = e.touches[0].clientX; }, { passive: true });
    st.addEventListener('touchend', e => { if (x0 == null) return; const dx = e.changedTouches[0].clientX - x0; if (Math.abs(dx) > 50) go(dx < 0 ? 1 : -1); x0 = null; });
  }
  function playAuto() {
    const it = items[idx].it;
    if (!it.recordings.length) { setTimeout(() => { if (auto && idx < items.length - 1) { idx++; sel = 0; paint().then(playAuto); } else auto = false; }, 2500); return; }
    Player.onEnd = () => setTimeout(() => { if (!auto) return; if (idx < items.length - 1) { idx++; sel = 0; paint().then(playAuto); } else { auto = false; paint(); } }, 1200);
    if (!Player.playing) Player.play(it.recordings[sel].blobId);
  }
  async function go(d) {
    if (Recorder.active) return;
    const n = idx + d; if (n < 0 || n >= items.length) return;
    Player.onEnd = null; Player.stop(); idx = n; sel = 0; await paint(); if (auto) playAuto();
  }
  const onKey = e => {
    if (!wrap.isConnected) { document.removeEventListener('keydown', onKey); return; }
    if (e.target.type === 'range' || $('.overlay')) return;
    if (e.key === 'ArrowRight') go(1); else if (e.key === 'ArrowLeft') go(-1); else if (e.key === 'Escape') exit();
    else if (e.key === ' ') { e.preventDefault(); const b = $('#s-play', wrap); if (b) b.click(); }
    else if (Keys.plain(e) && !e.repeat) { const b = { r: '#s-rec', a: '#s-auto' }[e.key.toLowerCase()]; if (b && $(b, wrap)) $(b, wrap).click(); }
  };
  document.addEventListener('keydown', onKey);
  paint();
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
// Every photo and recording of a plan sits in one folder, named so that they list in lesson order:
// "03 - pouring water.jpeg", "03 - pouring water.m4a". In Level 2 the number is the step number and the setting photo is 00.
const planFileName = p => `L${p.level} Plan ${pad2(p.number)}${fileTitle(planTitle(p)) ? ' - ' + fileTitle(planTitle(p)) : ''}`;
function planToZipTree(p, lessonIdxs) {
  // returns { files: [{path, blobId}], manifestPlan }, with paths relative to the plan's own folder
  const files = [], lessons = [], used = new Set();
  const free = (stem, ext) => { let n = `${stem}.${ext}`, k = 2; while (used.has(n.toLowerCase())) n = `${stem} (${k++}).${ext}`; used.add(n.toLowerCase()); return n; };
  lessonIdxs.forEach((li, k) => {
    const l = p.lessons[li], many = lessonIdxs.length > 1 ? `${k + 1}-` : '';
    // the all-steps recording goes straight after the steps, ahead of the Q&A
    const all = lessonOrder(p.level, l).map(o => ({ it: l.items[o.ii], setting: o.kind === 'setting' })), rank = it => isStory(it) ? 1 : isQA(it) ? 2 : 0;
    let n = 0;
    const items = all.map((x, i) => [x, i]).sort((a, b) => rank(a[0].it) - rank(b[0].it) || a[1] - b[1]).map(([{ it, setting }]) => {
      const title = it.qtype === 'session' ? 'QA recording' : isStory(it) ? ALL_STEPS : isQA(it) ? 'QA ' + qaName(it).replace(' / ', '-') + (it.label ? ' - ' + it.label : '') : it.label || (setting ? 'Setting photo' : 'item');
      const stem = `${many}${pad2(setting ? 0 : ++n)} - ${safeName(title)}`;
      const out = { label: it.label, kind: it.kind || undefined, qtype: it.qtype, transcription: it.transcription, notes: it.notes, image: null, recordings: [] };
      if (it.imageId) { out.image = free(stem, extOf(it.imageName || '') || 'jpeg'); files.push({ path: out.image, blobId: it.imageId }); }
      if (isStory(it) && it.recordings.length) files.push({ path: free(stem, 'jpg'), steps: all.map(x => x.it).filter(isStep) });
      it.recordings.forEach((r, i) => {
        const path = free(stem + (it.recordings.length > 1 ? ` - recording ${i + 1}` : ''), extOf(r.name || '') || 'm4a');
        files.push({ path, blobId: r.blobId }); out.recordings.push({ name: r.name, secs: r.secs, path });
      });
      return out;
    });
    lessons.push({ title: l.title, notes: l.notes, items });
  });
  const manifestPlan = { level: p.level, number: p.number, title: p.title, date: p.date, status: p.status, notes: p.notes, routines: p.routines, lessons };
  return { files, manifestPlan };
}
const ALL_STEPS = 'All steps together';
// one picture of every step in order, like the last slide in Session
async function stepsPicture(steps) {
  const load = async s => {
    const u = s.imageId && await getBlobRec(s.imageId).then(x => x && URL.createObjectURL(x.blob)); if (!u) return null;
    const im = new Image(); im.src = u;
    try { await im.decode(); return { im, u }; } catch (e) { URL.revokeObjectURL(u); return null; }
  };
  const ratios = [];
  for (const s of steps) { const x = await load(s); if (x) { ratios.push(x.im.naturalWidth / x.im.naturalHeight); URL.revokeObjectURL(x.u); } }
  ratios.sort((a, b) => a - b);
  const k = Math.min(1.6, Math.max(.65, ratios[ratios.length >> 1] || 4 / 3)), n = steps.length, GAP = 16;
  let cols = 1; while (cols < n && (cols * k) / Math.ceil(n / cols) < 1.2) cols++;
  const rows = Math.ceil(n / cols), w = Math.floor(Math.min(800, (2800 - GAP * (cols + 1)) / cols)), h = Math.floor(Math.min(w / k, (4200 - GAP * (rows + 1)) / rows));
  const c = document.createElement('canvas'); c.width = cols * w + GAP * (cols + 1); c.height = rows * h + GAP * (rows + 1);
  const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.textBaseline = 'middle'; g.textAlign = 'center';
  for (let i = 0; i < n; i++) {
    const x = GAP + (i % cols) * (w + GAP), y = GAP + Math.floor(i / cols) * (h + GAP), pic = await load(steps[i]);
    g.fillStyle = '#f1eee7'; g.fillRect(x, y, w, h);
    if (pic) { const f = Math.min(w / pic.im.naturalWidth, h / pic.im.naturalHeight), iw = pic.im.naturalWidth * f, ih = pic.im.naturalHeight * f; g.drawImage(pic.im, x + (w - iw) / 2, y + (h - ih) / 2, iw, ih); URL.revokeObjectURL(pic.u); }
    else {
      const size = Math.round(w / 14), lines = ['']; g.font = `${size}px Georgia, serif`; g.fillStyle = '#222';
      (steps[i].label || '—').split(/\s+/).forEach(word => { const t = (lines[lines.length - 1] + ' ' + word).trim(); if (lines[lines.length - 1] && g.measureText(t).width > w * .8) lines.push(word); else lines[lines.length - 1] = t; });
      lines.forEach((t, j) => g.fillText(t, x + w / 2, y + h / 2 + (j - (lines.length - 1) / 2) * size * 1.3, w * .9));
    }
    const b = Math.round(w / 9); g.fillStyle = 'rgba(0,0,0,.75)'; g.fillRect(x + 10, y + 10, b, b); g.fillStyle = '#fff'; g.font = `bold ${Math.round(b * .55)}px sans-serif`; g.fillText(i + 1, x + 10 + b / 2, y + 10 + b / 2 + 1);
  }
  return new Promise(ok => c.toBlob(ok, 'image/jpeg', .88));
}
async function buildZip(manifest, files, onProgress) {
  const zip = new JSZip();
  zip.file('lessonplan.json', JSON.stringify(manifest, null, 2));
  let i = 0, missing = 0;
  for (const f of files) {
    if (f.json) { zip.file(f.path, JSON.stringify(f.json, null, 2)); if (onProgress) onProgress(++i / files.length); continue; }
    if (f.steps) {
      const pic = await stepsPicture(f.steps).catch(e => { console.warn('steps picture', e); return null; });
      if (pic) zip.file(f.path, pic, { binary: true, compression: 'STORE' });
      if (onProgress) onProgress(++i / files.length); continue;
    }
    const rec = await getBlobRec(f.blobId); if (!rec) missing++;
    if (rec) zip.file(f.path, rec.blob, { binary: true, compression: 'STORE' });
    if (onProgress) onProgress(++i / files.length);
  }
  if (missing) setTimeout(() => toast(`${missing} photo${missing === 1 ? ' or recording isn’t' : 's or recordings aren’t'} on this device yet, so the file is missing them`, 7000), 600);
  return zip.generateAsync({ type: 'blob', mimeType: 'application/zip', compression: 'STORE' });
}
async function exportPlan(p) {
  toast('Preparing plan file…', 60000);
  const { files, manifestPlan } = planToZipTree(p, p.lessons.map((_, i) => i));
  const blob = await buildZip({ app: APP_ID, version: FORMAT_VERSION, kind: 'plan', exportedAt: new Date().toISOString(), plans: [manifestPlan] }, files);
  $('#toast').classList.remove('show');
  await saveFile(blob, planFileName(p) + '.zip');
}
async function exportLesson(p, li) {
  toast('Preparing lesson file…', 60000);
  const { files, manifestPlan } = planToZipTree(p, [li]);
  const blob = await buildZip({ app: APP_ID, version: FORMAT_VERSION, kind: 'lesson', exportedAt: new Date().toISOString(), plans: [manifestPlan] }, files);
  $('#toast').classList.remove('show');
  await saveFile(blob, `L${p.level} Plan ${pad2(p.number)} lesson${fileTitle(p.lessons[li].title) ? ' - ' + fileTitle(p.lessons[li].title) : ''}.zip`);
}
async function exportMany(plans, name, onProgress) {
  const all = [], mplans = [], dirs = new Set();
  for (const p of plans) {
    const t = planToZipTree(p, p.lessons.map((_, i) => i)); let dir = planFileName(p), k = 2; while (dirs.has(dir.toLowerCase())) dir = `${planFileName(p)} (${k++})`; dirs.add(dir.toLowerCase());
    // each plan's folder can also be imported by itself
    all.push({ path: `${dir}/lessonplan.json`, json: { app: APP_ID, version: FORMAT_VERSION, kind: 'plan', exportedAt: new Date().toISOString(), plans: [t.manifestPlan] } });
    all.push(...t.files.map(f => ({ ...f, path: `${dir}/${f.path}` })));
    const at = x => x && `${dir}/${x}`;
    mplans.push({ ...t.manifestPlan, lessons: t.manifestPlan.lessons.map(l => ({ ...l, items: l.items.map(it => ({ ...it, image: at(it.image), recordings: it.recordings.map(r => ({ ...r, path: at(r.path) })) })) })) });
  }
  const blob = await buildZip({ app: APP_ID, version: FORMAT_VERSION, kind: 'backup', exportedAt: new Date().toISOString(), plans: mplans, routines: S.routines, culture: S.culture }, all, onProgress);
  await saveFile(blob, name);
}

/* ---------- Import ---------- */
// entries: [{ path: 'Level 1/Plan 01/01 - X/01 - y/image.png', file: Blob }]
async function entriesFromFiles(files) {
  const out = [];
  for (const f of files) {
    const path = (f.webkitRelativePath || f._path || f.name).replace(/^\/+/, '');
    if (/\.zip$/i.test(f.name)) out.push(...(await entriesFromZip(f)).map(e => ({ ...e, path: `${f.name}/${e.path}` }))); // several files at once must not mix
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

// the app's own exports among the files, each paired with a way to find its photos and recordings
async function readManifests(entries) {
  const nfc = x => x.normalize('NFC'), old = x => nfc(x).replace(/^.*?(Level \d+\/Plan \d+\/)/, '$1');
  const byPath = new Map(entries.map(e => [nfc(e.path), e.file])), byOld = new Map(entries.map(e => [old(e.path), e.file]));
  const found = entries.filter(e => /(^|\/)lessonplan\.json$/.test(e.path)).map(e => ({ file: e.file, dir: e.path.replace(/lessonplan\.json$/, '') })).sort((a, b) => a.dir.length - b.dir.length);
  const out = [];
  for (const f of found) {
    if (out.some(o => f.dir.startsWith(o.dir))) continue; // a plan inside a backup is already covered by the backup
    let manifest = null; try { manifest = JSON.parse(await f.file.text()); } catch (e) { /* not ours */ }
    if (manifest && manifest.app === APP_ID) out.push({ manifest, dir: f.dir, findBlob: path => byPath.get(nfc(f.dir + path)) || byOld.get(old(path)) });
  }
  return out;
}
async function runImport(entries, ui = {}) { const free = Sync.hold(); try { return await runImportInner(entries, ui); } finally { free(); } }
async function runImportInner(entries, ui = {}) {
  const progress = ui.progress || (() => {});
  const own = await readManifests(entries);

  let incoming = []; // [{level, number, build: async () => plan}]
  let cultureEntry = null;
  if (own.length) for (const { manifest, findBlob } of own) {
    if (manifest.kind === 'lesson' && ui.intoPlan) return importLessonManifest(ui.intoPlan, manifest, findBlob);
    for (const mp of manifest.plans || []) incoming.push({ level: mp.level, number: mp.number, label: mp.title || mp.lessons.map(l => l.title).join(' · '), lessonCount: mp.lessons.length, kind: manifest.kind, source: { type: 'manifest', mp, findBlob } });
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
    else await fillFromManifest(plan, x.source.mp, x.source.findBlob);
    if (existing && mode === 'replace') {
      S.plans = S.plans.filter(p => p.id !== existing.id); await Sync.deletePlan(existing);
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
    const item = newItem(it.label); if (it.kind) item.kind = it.kind; if (it.qtype) item.qtype = it.qtype; item.transcription = it.transcription || ''; item.notes = it.notes || '';
    if (it.image) { const b = findBlob(it.image); if (b) { const name = it.image.split('/').pop(); item.imageId = await putBlob(withType(b, name), name); item.imageName = name; } }
    for (const r of it.recordings || []) { const b = findBlob(r.path); if (b) { const name = r.path.split('/').pop(); item.recordings.push({ id: uid(), name: r.name || name, ...(r.secs ? { secs: r.secs } : {}), blobId: await putBlob(withType(b, name), name) }); } }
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
  const free = Sync.hold();
  try {
    const entries = await entriesFromZip(file);
    const [own] = await readManifests(entries);
    if (own) {
      await importLessonManifest(plan, own.manifest, own.findBlob);
    } else {
      const parsed = parseImmerse(entries);
      for (const ip of parsed.plans) { const tmp = newPlan(plan.level, 0); await fillFromImmerse(tmp, ip); plan.lessons.push(...tmp.lessons); }
      await savePlan(plan); toast('Lessons added');
    }
    renderPlan(plan.id);
  } catch (e) { console.error(e); toast('Couldn’t read that file'); } finally { free(); }
}

/* ---------- Data page ---------- */
async function renderData() {
  const v = $('#view');
  const est = navigator.storage && navigator.storage.estimate ? await navigator.storage.estimate().catch(() => null) : null;
  const persisted = navigator.storage && navigator.storage.persisted ? await navigator.storage.persisted().catch(() => false) : false;
  const dirSupported = 'webkitdirectory' in document.createElement('input') && !/iPhone|iPad|iPod/.test(navigator.userAgent) && !(navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  v.innerHTML = `<div class="page-head"><div><h1>Import / Export</h1><div class="muted small">${Sync.account ? 'Your plans sync automatically. Use plan files for backups or to give someone a copy.' : 'Everything is stored on this device only. Sign in to sync your devices, or move plans with plan files.'}</div></div></div>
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
      <p class="small muted">One file with every plan and your culture answers. Use this occasionally as a safety copy; day to day, send single plans.</p>
      <button class="btn" id="ex-all">Export everything</button>
      <div class="progress hidden" id="ex-prog"><div></div></div>
    </section>
    <section class="panel">
      <div class="panel-head"><h2>Storage on this device</h2></div>
      <p class="small">${S.plans.length} plans · ${S.plans.reduce((n, p) => n + itemCount(p), 0)} items · ${S.plans.reduce((n, p) => n + recCount(p), 0)} recordings</p>
      ${est ? `<p class="small muted">Using ${fmtBytes(est.usage || 0)}${est.quota ? ` of about ${fmtBytes(est.quota)} available` : ''}.</p>` : ''}
      <p class="small muted">${persisted ? 'Storage is marked persistent, so the browser won’t clear it to save space.' : 'Add this app to your Home Screen (iPhone/iPad) or Dock (Mac) so the browser keeps its data.'}</p>
      ${persisted ? '' : '<button class="btn small" id="persist">Ask to keep data</button>'}
      ${Sync.account ? '' : '<div style="margin-top:14px"><button class="btn small ghost danger" id="wipe">Erase all data on this device</button></div>'}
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
  if ($('#wipe', v)) $('#wipe', v).onclick = async () => {
    if (!await confirmDialog('Erase everything?', 'All plans, photos, recordings and culture answers on this device will be deleted. Other devices aren’t affected.', 'Erase', true)) return;
    await DB.tx('plans', 'readwrite', s => s.clear()); await DB.tx('blobs', 'readwrite', s => s.clear()); await DB.tx('meta', 'readwrite', s => s.clear());
    urlCache.forEach(u => URL.revokeObjectURL(u)); urlCache.clear();
    await loadAll(); await Sync.load(); toast('All data erased'); renderData();
  };
}

/* ---------- boot ---------- */
(async function boot() {
  try {
    await DB.open();
    await loadAll();
    await Sync.load();
  } catch (e) {
    $('#view').innerHTML = `<div class="empty"><h2>Storage isn’t available</h2><p>This browser blocked on-device storage (${esc(e.message || e)}). Open the app directly in Safari or Chrome rather than inside another app.</p></div>`;
    return;
  }
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});
  if ($('#keys-btn')) $('#keys-btn').onclick = () => Keys.help();
  route();
  Sync.start();
})();
