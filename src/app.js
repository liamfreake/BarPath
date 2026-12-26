/* ---------- basics ---------- */
const $ = (s, el = document) => el.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const DAY = 864e5;
const dstr = t => new Date(t).toLocaleDateString(undefined, { month:'short', day:'numeric' });
const inArtifact = !!(window.claude && window.claude.use);

let S = null, KEY = null, SALT = null, ITER = 600000;
let view = { name:'train' }, trail = [], hiddenAt = 0, persistent = true;

/* ---------- storage: one encrypted blob, kept on this device ---------- */
const mem = {};
function idb(mode, fn){
  return new Promise((res, rej) => {
    const open = indexedDB.open('liftlog', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('kv');
    open.onerror = () => rej(open.error);
    open.onsuccess = () => {
      const tx = open.result.transaction('kv', mode), rq = fn(tx.objectStore('kv'));
      tx.oncomplete = () => { open.result.close(); res(rq.result); };
      tx.onerror = tx.onabort = () => { open.result.close(); rej(tx.error); };
    };
  });
}
async function readBlob(){
  try { const v = await idb('readonly', s => s.get('vault')); if (v) return v; } catch (e) {}
  try { const v = localStorage.getItem('liftlog.vault'); if (v) return v; } catch (e) {}
  return mem.vault || null;
}
async function writeBlob(v){
  try { await idb('readwrite', s => s.put(v, 'vault')); persistent = true; try { localStorage.removeItem('liftlog.vault'); } catch (e) {} return; } catch (e) {}
  try { localStorage.setItem('liftlog.vault', v); persistent = true; return; } catch (e) {}
  mem.vault = v; persistent = false;
  toast('This browser will not save. Back up before closing.');
}
async function wipeBlob(){
  try { localStorage.removeItem('liftlog.who'); } catch (e) {}
  try { await idb('readwrite', s => s.delete('vault')); } catch (e) {}
  try { localStorage.removeItem('liftlog.vault'); } catch (e) {}
  delete mem.vault;
}

/* ---------- encryption ---------- */
const b64 = buf => { const a = new Uint8Array(buf); let s = ''; for (let i = 0; i < a.length; i += 32768) s += String.fromCharCode.apply(null, a.subarray(i, i + 32768)); return btoa(s); };
const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
async function derive(pass, salt, iter){
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pass), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name:'PBKDF2', salt, iterations:iter, hash:'SHA-256' }, base, { name:'AES-GCM', length:256 }, false, ['encrypt','decrypt']);
}
async function seal(){
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name:'AES-GCM', iv }, KEY, new TextEncoder().encode(JSON.stringify(S)));
  return JSON.stringify({ app:'liftlog', v:1, iter:ITER, salt:b64(SALT), iv:b64(iv), ct:b64(ct) });
}
async function unseal(blob, pass){
  const env = JSON.parse(blob);
  if (env.app !== 'liftlog' || !(env.iter > 0 && env.iter <= 5e6)) throw new Error('not a backup');
  const salt = unb64(env.salt), key = await derive(pass, salt, env.iter);
  const pt = await crypto.subtle.decrypt({ name:'AES-GCM', iv:unb64(env.iv) }, key, unb64(env.ct));
  return { state: JSON.parse(new TextDecoder().decode(pt)), key, salt, iter: env.iter };
}
let chain = Promise.resolve(), timer = null;
/* The username (not a secret) is kept beside the locked data so the sign-in screen can fill it in. */
function rememberWho(){ try { const u = S.settings.username || (S.sync && S.sync.username) || ''; if (u && localStorage.getItem('liftlog.who') !== u) localStorage.setItem('liftlog.who', u); } catch (e) {} }
function save(){ if (S) S.modified = Date.now(); clearTimeout(timer); timer = setTimeout(flush, 250); syncSoon(); }
function flush(){
  clearTimeout(timer); timer = null;
  chain = chain.then(async () => { if (S && KEY){ await writeBlob(await seal()); rememberWho(); } }).catch(() => toast('Could not save. Try again.'));
  return chain;
}

/* ---------- state ---------- */
const seedExercises = () => SEED.map(([id, name, eq, m, bw]) => ({ id, name, eq, m:{ ...m }, bw:!!bw }));
function fresh(unit){
  return { v:2, settings:{ unit, effort:'rpe', bodyweight:null, bar: unit === 'kg' ? 20 : 45, lockMin:30, low:10, high:20, lastBackup:null },
    exercises: seedExercises(), workouts:[], plans:[], sessions:[], active:null, maxes:[], body:[], analyses:[] };
}
function adopt(state){
  S = upgrade(state, isoOf(new Date()));
  dropEmptyWorkouts(S);
  S.body = S.body || [];
  S.analyses = S.analyses || [];
  S.plans.forEach(p => p.blocks.forEach(b => { if (b.name && !b.note && !b.emph.length) b.note = b.name; delete b.name; }));
  const have = new Set(S.exercises.map(e => e.id));
  seedExercises().forEach(e => { if (!have.has(e.id)) S.exercises.push(e); });
  /* Planks and other holds are time and weight lifts. Done once for each, so a type you pick yourself later is left alone. */
  S.exercises.forEach(e => { if (e.id.startsWith('c_')) e.name = capFirst(e.name); });
  S.exercises.forEach(e => { if (/plank/i.test(e.name) && !e.tchk){ e.tchk = 1; if (e.eq !== 'cardio') e.eq = 'timed'; } });
  dropSpeed(S);
}
const set_ = () => S.settings;
const exOf = id => S.exercises.find(e => e.id === id) || { id, name:'Removed exercise', eq:'machine', m:{} };
const incOf = ex => +ex.inc || INC[set_().unit][ex.eq] || 5;
const allSessions = () => S.active ? [...S.sessions, S.active] : S.sessions;
let cache = new Map();
function trend(id){
  if (!cache.has(id)) cache.set(id, maxHistory(exOf(id), allSessions(), S.maxes, 'steady', S.active && S.active.id));
  return cache.get(id);
}
const maxOf = id => trend(id).max;
const fmt = x => x == null ? '' : String(Math.round(x * 100) / 100);
const whole = x => x == null ? '' : String(Math.round(x));
const u = () => set_().unit;
const effortName = () => set_().effort === 'rir' ? 'RIR' : 'RPE';
const effortLabel = rpe => set_().effort === 'rir' ? fmt(10 - rpe) : fmt(rpe);

/* ---------- small UI helpers ---------- */
function toast(msg){ const t = $('#toast'); t.textContent = msg; clearTimeout(t._t); t._t = setTimeout(() => t.textContent = '', 3200); }
let sheetCtx = null;
let sheetTimer = 0;
/* A pop-up rises and fades in, and fades out when it closes. Redrawing the one that is open does not replay the opening. */
function sheet(html, ctx){
  clearTimeout(sheetTimer);
  const old = $('#sheet .shade'), again = old && !old.classList.contains('leaving');
  sheetCtx = ctx || {};
  $('#sheet').innerHTML = `<div class="shade${again ? ' still' : ''}" data-act="shade"><div class="sheet" role="dialog" aria-modal="true">${html}</div></div>`;
}
function closeSheet(animate = true){
  const after = animate && sheetCtx && sheetCtx.onClose;     /* a pop-up can hand back to what it paused, unless the app is locking */
  sheetCtx = null; clearTimeout(sheetTimer);
  if (after) after();
  const sh = $('#sheet .shade');
  if (!sh || !animate) return $('#sheet').innerHTML = '';
  if (sh.classList.contains('leaving')) return;
  sh.classList.add('leaving');
  sheetTimer = setTimeout(() => { $('#sheet').innerHTML = ''; }, 300);
}
/* A pop-up can be swiped down to close it: from its top edge, or from anywhere once its content is scrolled to the top. */
let swipe = null;
document.addEventListener('touchstart', ev => {
  const sh = ev.target.closest && ev.target.closest('.sheet, .mpanel');
  swipe = sh && ev.touches.length === 1 ? { sh, x:ev.touches[0].clientX, y:ev.touches[0].clientY, t:Date.now(), dy:0, on:false } : null;
}, { passive:true });
document.addEventListener('touchmove', ev => {
  if (!swipe) return;
  if (reorder){ swipe = null; return; }          /* holding a row to drag it, not closing the pop-up */
  const dy = ev.touches[0].clientY - swipe.y;
  if (!swipe.on){
    if (dy < -6 || swipe.sh.scrollTop > 0 || Math.abs(ev.touches[0].clientX - swipe.x) > Math.abs(dy)){ swipe = null; return; }     /* scrolling or swiping sideways, not closing */
    if (dy < 8) return;
    swipe.on = true; swipe.sh.style.transition = 'none';
  }
  ev.preventDefault();
  swipe.dy = Math.max(0, dy); swipe.sh.style.transform = `translateY(${swipe.dy}px)`;
}, { passive:false });
const swipeEnd = ev => {
  if (!swipe) return;
  const { sh, dy, t, on } = swipe; swipe = null;
  if (!on) return;
  const fast = dy / Math.max(1, Date.now() - t) > .35;
  sh.style.transition = 'transform .18s ease-out';
  if (ev.type !== 'touchcancel' && (dy > sh.offsetHeight * .3 || (dy > 40 && fast))){ sh.style.transform = 'translateY(100%)'; sh.style.setProperty('--from', 'translateY(100%)'); setTimeout(sh.classList.contains('mpanel') ? () => leaving(back) : () => { const after = sheetCtx && sheetCtx.onClose; closeSheet(false); if (after) after(); }, 170); }
  else sh.style.transform = '';
};
document.addEventListener('touchend', swipeEnd);
document.addEventListener('touchcancel', swipeEnd);
document.addEventListener('keydown', ev => { if (ev.key !== 'Escape') return; if ($('#sheet .sheet')) closeSheet(); else if ($('#modal .mpanel')) ACT.back(); });
function ask(title, body, okLabel, fn, danger = true, noLabel = 'Cancel'){
  sheet(`<h2>${esc(title)}</h2><p>${esc(body)}</p><button class="btn wide ${danger ? 'bad' : 'pri'}" data-act="ok">${esc(okLabel)}</button><button class="btn wide" data-act="close">${esc(noLabel)}</button>`, { ok:fn });
}
/* headCtx is set while a screen is drawn under or inside a pop-up, so each shows the right button. */
let headCtx = null;
const head = (title, right = '') => {
  const c = headCtx || { back:trail.length > 0 };
  return `<div class="top">${c.modal ? '<button class="btn sm" data-act="back" aria-label="Close">Close</button>' : c.back ? '<button class="btn sm" data-act="back" aria-label="Back">‹ Back</button>' : ''}<h1>${esc(title)}</h1>${right}</div>`;
};
const options = (list, cur) => list.map(([v, l]) => `<option value="${esc(v)}" ${String(v) === String(cur) ? 'selected' : ''}>${esc(l)}</option>`).join('');

/* An edit that changed nothing is not kept. */
function tidy(){
  if (!S) return;
  if (view.name === 'occedit'){
    const p = planById(view.arg.pid), ov = p && p.overrides[view.arg.key];
    const [eid, n] = view.arg.key.split('|'), o = p && occurrences(p).find(x => x.entry.id === eid && x.n === +n);
    if (ov && !ov.skip && o && !ov.deload && JSON.stringify(ov.items) === JSON.stringify(itemsOn(S, { ...o, override:null }))){ setOverride(p, ...view.arg.key.split('|'), { items:undefined, deload:undefined }); save(); }
  } else if (view.name === 'blockedit' && view.arg.from){
    const a = view.arg, p = planById(a.pid), e = p && p.entries.find(x => x.id === a.eid), was = workoutById(a.from), now = workoutById(a.wid);
    if (e && was && now && was.name === now.name && JSON.stringify(was.items) === JSON.stringify(now.items)){
      e.workoutId = was.id; a.frozen.forEach(k => delete p.overrides[k]); prune(); save();
    }
  }
}
/* With a mouse the page scrolls inside #scroll, which stops above the tab bar, so its scroll bar does not run behind the tabs. On touch screens the window scrolls. */
const fineMouse = matchMedia('(hover:hover) and (pointer:fine)');
const getY = () => fineMouse.matches ? $('#scroll').scrollTop : scrollY;
const setY = y => { if (fineMouse.matches) $('#scroll').scrollTop = y; else scrollTo(0, y); };
const nudgeY = d => { const m = $('#modal .mpanel'); if (m) m.scrollTop += d; else setY(getY() + d); };
const fitNav = () => { const n = $('nav'), b = $('#livebar'); document.documentElement.style.setProperty('--navh', (n ? n.offsetHeight : 0) + 'px'); document.documentElement.style.setProperty('--bandh', (b ? b.offsetHeight : 0) + 'px'); };
addEventListener('resize', fitNav);
const sideNav = matchMedia('(min-width:900px) and (min-height:501px)');
sideNav.addEventListener('change', () => { if (S) render(); });
/* These screens open as a pop-up over the screen they came from, which stays drawn and blurred behind. */
const POP = new Set(['workout', 'blockedit', 'occedit', 'session', 'summary', 'exercises', 'exercise', 'liftinfo']);
function go(name, arg){ trail.push({ ...view, y:getY() }); view = { name, arg }; if (name === 'workout' || name === 'blockedit' || name === 'occedit') opened = new WeakSet(); if (name === 'blockedit' || name === 'occedit') view.snap = JSON.stringify([S.workouts, S.plans]); render(); if (!POP.has(name)) setY(0); }
function back(){ tidy(); const p = trail.pop() || { name:'train' }; view = p; dropDraft(); render(); setY(p.y || 0); }
/* Closing a pop-up fades it out first, then goes back. */
function closeModal(next){
  const m = $('#modal .mshade');
  if (!m || !POP.has(view.name)) return next();
  if (m.classList.contains('leaving')) return;
  m.classList.add('leaving'); setTimeout(next, 300);
}
function tab(name){ tidy(); trail = []; view = { name }; dropDraft(); render(); setY(0); }
/* A new workout is thrown away as soon as its screen is left. Only Save keeps it. */
function dropDraft(){ if (draft && ![view, ...trail].some(v => v.name === 'workout' && v.arg === draft.id)) draft = null; }
/* Leaving a new workout that has something in it asks first. A tab switch leaves it from any screen on top of it; Back only from its own. */
function leaving(next, fromAnywhere){
  const here = (fromAnywhere ? [view, ...trail] : [view]).some(v => v.name === 'workout' && draft && v.arg === draft.id);
  if (here && (String(draft.name || '').trim() || draft.items.length))
    return ask('Discard this workout?', 'It has not been saved. Tap Save at the bottom to keep it.', 'Discard', next);
  next();
}

let modalKey = '';
function render(){
  cache = new Map();
  if (!S) return;
  const y = getY();
  const tabs = [['analyze','Analyze'],['build','Plan'],['train','Train'],['progress','Progress'],['settings','Settings']];   /* Train in the middle */
  const rootName = trail.length ? trail[0].name : view.name;
  /* A pop-up screen draws the screen under it (the nearest one in the trail that is not a pop-up) and itself on top. */
  let under = -1;
  if (POP.has(view.name)) for (let i = trail.length - 1; i >= 0; i--) if (!POP.has(trail[i].name)){ under = i; break; }
  const baseName = under >= 0 ? trail[under].name : view.name;
  const shape = baseName === 'build' ? 'wide' : baseName === 'train' ? 'mid' : ['progress', 'muscles', 'summary'].includes(baseName) ? '' : 'narrow';
  ['wide', 'mid', 'narrow'].forEach(c => $('#app').classList.toggle(c, c === shape));
  $('#app').classList.toggle('live', baseName === 'live');
  document.body.classList.add('signed-in');
  document.body.classList.toggle('knows', !!set_().swiped);          /* the swipe hints go once a swipe has been used */
  let page, popup = '';
  if (under >= 0){
    const real = view; view = trail[under]; headCtx = { back:under > 0 };
    try { page = SCREENS[view.name](view.arg); } finally { view = real; }
    headCtx = { modal:true };
    try { popup = SCREENS[view.name](view.arg); } finally { headCtx = null; }
  } else page = SCREENS[view.name](view.arg);
  $('#app').innerHTML = (inArtifact ? '<div class="note">Preview. What you enter stays in this browser and will not carry over to the installed app unless you back it up and restore it.</div>' : '')
    + page
    + `<nav aria-label="Main"><div class="brand">${LOGO}<span>BarPath</span></div>${tabs.map(([k, l]) => `<button data-act="tab" data-k="${k}" ${rootName === k ? 'aria-current="page"' : ''}>${icon(k)}<span>${l}</span></button>`).join('')}</nav>`;
  /* The pop-up keeps its scroll position and does not play its opening motion again when it is only redrawn. */
  const old = $('#modal .mpanel'), top = old ? old.scrollTop : 0, key = popup ? view.name + JSON.stringify(view.arg || '') : '', same = !!old && key === modalKey;
  modalKey = key;
  $('#modal').innerHTML = popup ? `<div class="mshade${same ? ' still' : ''}" data-act="mshade"><div class="mpanel" role="dialog" aria-modal="true">${popup}</div></div>` : '';
  if (popup && same) $('#modal .mpanel').scrollTop = top;
  document.body.classList.toggle('modal-open', !!popup);
  const strip = $('.blocks'); if (strip) strip.scrollLeft = blocksX;
  liveBar();
  fitNav();
  setY(y);
  liveAfter();
  azMount();
}

/* ---------- sign in ---------- */
/* The barbell mark is drawn by build.py, so the app and the home screen icon share one shape. */
const LOGO = '__LOGO__';
const ICON = {
  train:'<path d="M3 9v6M6 6v12M18 6v12M21 9v6M6 12h12"/>',
  build:'<rect x="4" y="5" width="16" height="15" rx="3"/><path d="M4 10h16M9 3v4M15 3v4"/>',
  progress:'<path d="M4 4v16h16"/><path d="M8 15l4-4 3 3 5-6"/>',
  analyze:'<circle cx="10.5" cy="10.5" r="6"/><path d="M15 15l5 5M8.5 12.5v-2.5M10.5 12.5v-5M12.5 12.5v-3.5"/>',
  exercises:'<path d="M9 6h11M9 12h11M9 18h11"/><circle cx="4.5" cy="6" r="1.2"/><circle cx="4.5" cy="12" r="1.2"/><circle cx="4.5" cy="18" r="1.2"/>',
  settings:'<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>'
};
const icon = k => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${ICON[k]}</svg>`;
async function gate(){
  S = KEY = null; draft = swipedOut = null; closeSheet(false); finClose(false); toast(''); $('#app').classList.remove('wide', 'mid', 'narrow'); document.body.classList.remove('signed-in'); $('#livebar').innerHTML = ''; document.body.classList.remove('has-live');
  const blob = await readBlob();
  if (!blob) return gateAccount();
  let who = ''; try { who = localStorage.getItem('liftlog.who') || ''; } catch (e) {}
  $('#app').innerHTML = `<div class="gate"><h1>BarPath</h1>
    <div class="gaterow"><form id="unlock"><label class="field"><span>Username</span><input id="un" autocomplete="username" autocapitalize="off" spellcheck="false" value="${esc(who)}" required></label><label class="field"><span>Password</span><input id="pw" type="password" autocomplete="current-password" required></label>
    <button class="btn pri wide">Unlock</button><div class="err" id="err" role="alert"></div></form>${GATE_BAR}</div>
    <button class="link" data-act="forgot">Forgot password?</button></div>`;
  gateBar();
}
/* Using the app on this device only, with no account. */
function gateLocal(){
  $('#app').innerHTML = `<div class="gate"><h1>BarPath</h1><p class="mute">Choose a username and password. The password encrypts everything you log, and nobody can reset it for you, so save it in your password manager.</p>
    <div class="gaterow"><form id="create"><label class="field"><span>Username</span><input id="cu" autocomplete="username" autocapitalize="off" spellcheck="false" required></label><label class="field"><span>Password, at least 8 characters</span><input id="pw" type="password" autocomplete="new-password" minlength="8" required></label>
    <label class="field"><span>Type it again</span><input id="pw2" type="password" autocomplete="new-password" minlength="8" required></label>
    <label class="field"><span>Weight unit</span><select id="unit">${options([['lb','Pounds'],['kg','Kilograms']], 'lb')}</select></label>
    <button class="btn pri wide">Create my log</button><div class="err" id="err" role="alert"></div></form>${GATE_BAR}</div>
    <button class="link" data-act="gatesync" style="margin-top:18px">I have an account. Sign in</button>
    <label class="field" style="margin-top:22px"><span>Or restore a backup file</span><input type="file" id="restore" accept=".json,application/json"></label></div>`;
  gateBar();
}

const FORMS = {
  async create(){
    const a = $('#pw').value, b = $('#pw2').value, user = userKey($('#cu').value);
    if (!USER_RE.test(user)) return $('#err').textContent = USER_RULE;
    if (a.length < 8) return $('#err').textContent = 'Use at least 8 characters.';
    if (a !== b) return $('#err').textContent = 'The two passwords do not match.';
    if (!window.crypto || !crypto.subtle) return $('#err').textContent = 'Open the app over https so it can encrypt your data.';
    $('#err').textContent = 'Setting up…';
    SALT = crypto.getRandomValues(new Uint8Array(16)); ITER = 600000; KEY = await derive(a, SALT, ITER);
    adopt(fresh($('#unit').value)); S.settings.username = user; await flush();
    try { navigator.storage && navigator.storage.persist(); } catch (e) {}
    tab('train');
  },
  async unlock(){
    $('#err').textContent = 'Unlocking…';
    try {
      const r = await unseal(await readBlob(), $('#pw').value), typed = userKey($('#un').value), st = r.state, sy = st.sync || {};
      const known = userKey((st.settings && st.settings.username) || sy.username);
      if (known ? typed !== known && typed !== userKey(sy.email) : !USER_RE.test(typed)) throw new Error(known ? 'other' : 'rule');
      KEY = r.key; SALT = r.salt; ITER = r.iter; adopt(st);
      if (!known){ S.settings.username = typed; save(); }          /* a log made before usernames: this names it */
      tab('train'); syncNow(true);
    } catch (e) { const el = $('#err'); if (el) el.textContent = e.message === 'rule' ? USER_RULE : 'That username and password did not work. Try again.'; }
  },
  async restorepw(){
    try {
      const r = await unseal(sheetCtx.blob, $('#rpw').value);
      KEY = r.key; SALT = r.salt; ITER = r.iter; adopt(r.state); await flush(); closeSheet(); tab('train'); toast('Backup restored');
    } catch (e) { $('#serr').textContent = 'That password does not open this file.'; }
  },
  async changepw(){
    const a = $('#npw').value;
    if (a.length < 8) return $('#serr').textContent = 'Use at least 8 characters.';
    if (a !== $('#npw2').value) return $('#serr').textContent = 'The new passwords do not match.';
    try { await flush(); await unseal(await readBlob(), $('#opw').value); }
    catch (e) { return $('#serr').textContent = 'Current password is wrong.'; }
    SALT = crypto.getRandomValues(new Uint8Array(16)); ITER = 600000; KEY = await derive(a, SALT, ITER); await flush(); closeSheet(); toast('Password changed');
  }
};

function pickBackup(file){
  const rd = new FileReader();
  rd.onload = () => sheet(`<h2>Restore backup</h2><p>Enter the password this backup was made with. ${S ? 'It replaces everything now in the app.' : ''}</p>
    <form id="restorepw"><label class="field"><span>Backup password</span><input id="rpw" type="password" autocomplete="current-password" required></label>
    <button class="btn pri wide">Restore</button><div class="err" id="serr" role="alert"></div></form><button class="btn wide" data-act="close">Cancel</button>`, { blob:rd.result });
  rd.readAsText(file);
}

async function exportBackup(){
  await flush();
  const data = await seal(), filename = `lift-backup-${new Date().toISOString().slice(0, 10)}.json`;
  try {
    if (inArtifact){
      const d = await window.claude.use('downloads');
      if (!d) return toast('This preview cannot save files.');
      await d.save({ filename, data });
    } else {
      if (!await shareFile(new File([data], filename, { type:'application/json' }))) return;
    }
    set_().lastBackup = Date.now(); save(); render();
  } catch (e) { if (e.name !== 'AbortError') toast('Backup was not saved (' + (e.name || 'error') + '). Try again, or use Chrome or Safari directly rather than a preview.'); }
}

/* ---------- sessions ---------- */
const isCardio = ex => ex.eq === 'cardio';
/* Folding a card closes it smoothly (the way opening grows it) before the screen is redrawn with it folded. */
let shrinking = false;
function shrinkCards(idx, done){
  const bodies = idx.map(i => document.querySelector(`.card[data-ritem="${i}"] .exbody`)).filter(Boolean);
  if (shrinking) return;
  if (!bodies.length) return done();
  shrinking = true;
  bodies.forEach(b => { b.classList.remove('grow'); b.classList.add('shrink'); b.closest('.card').classList.add('closing'); });
  setTimeout(() => { shrinking = false; done(); }, 300);
}
const capFirst = s => s.charAt(0).toUpperCase() + s.slice(1);          /* names you type start with a capital */
const isTimed = ex => ex.eq === 'timed';          /* held for time, with weight added: planks and the like */
/* What a power lift is called in lists and on its details, and which of its sets have a bar speed box. */
const powerTag = ex => !isPower(ex) ? '' : ex.explosive || /explosive/i.test(ex.name) ? 'Explosive' : 'Power';
const speedBox = (ex, x) => isPower(ex) && !x.warm && ((x.t || {}).mode === 'speed' || ex.eq !== 'bodyweight');
const speedHint = t => t && t.mode === 'speed' ? `≥${+t.speed || .75}` : '-';
const byOf = ex => isTimed(ex) ? 'wt' : ex.by;
const blank = (ex, extra = {}) => isCardio(ex) ? { min:'', dist:'', rpe:null, done:false, ...extra } : { w:'', r:'', rpe:null, warm:false, done:false, ...extra };
function planTargets(w){
  return w.items.map(it => {
    const ex = exOf(it.exId), sets = [];
    it.rows.forEach(r0 => {
      const r = isCardio(ex) ? r0 : retarget(r0, byOf(ex));
      const low = Math.max(1, +r.sets || 1), high = Math.max(low, +r.setsHi || 0);
      for (let i = 0; i < high; i++){
        const extra = { opt: i >= low || undefined };
        sets.push(isCardio(ex) ? blank(ex, { ...extra, t:{ min:r.min, dist:r.dist, mode:'rpe', val:r.val } })
          : blank(ex, { ...extra, warm:!!r.warm, t:{ reps:r.reps, repsHi:r.repsHi, mode:r.mode, val:r.val, valHi:r.valHi, speed:r.speed } }));
      }
    });
    return { exId:it.exId, ss:!!it.ss, sets: sets.length ? sets : [blank(ex)] };
  });
}
/* Only one workout runs at a time. A blank one is simply replaced; any other asks what to do. */
function freeUp(label, retry){
  const a = S.active;
  if (!a) return true;
  if (!a.items.length){ S.active = null; return true; }
  const done = a.items.reduce((n, it) => n + it.sets.filter(x => x.done).length, 0);
  sheet(`<h2>${esc(a.name)} is in progress</h2><p>${done ? `${done} ${done === 1 ? 'set is' : 'sets are'} logged.` : 'Nothing is logged yet.'} Finish or discard it to start ${esc(label)}.</p>
    <button class="btn wide pri" data-act="golive">Go to ${esc(a.name)}</button><button class="btn wide bad" data-act="swapstart">Discard it and start ${esc(label)}</button><button class="btn wide" data-act="close">Cancel</button>`, { retry });
  return false;
}
function startSession(opts){
  const { workout, ref, deload } = opts;
  if (!freeUp(workout ? workout.name || 'this workout' : 'an empty lift', () => startSession(opts))) return;
  S.active = { id:uid(), start:Date.now(), name: workout ? workout.name || 'Workout' : 'Open workout', type: workout ? workout.type : 'workout', deload:!!deload,
    workoutId: workout ? workout.id : null, planRef: ref || null, items: workout ? planTargets(workout) : [] };
  save(); trail = []; view = { name:'train' }; go('live');
}
function lastSets(exId){
  for (let i = S.sessions.length - 1; i >= 0; i--){
    const sets = S.sessions[i].items.filter(it => it.exId === exId).flatMap(it => it.sets);
    if (sets.length) return sets;
  }
  return [];
}
/* Within a rep range, aim for the reps you have actually been doing. */
function aimed(exId, t){
  if (t.mode === 'speed'){ const load = speedLoad(exOf(exId), allSessions(), +t.speed || .75); return load ? { ...t, load } : t; }
  const low = +t.reps, high = +t.repsHi;
  if (!(high > low)) return t;
  const mine = lastSets(exId).filter(x => !x.warm && +x.r >= low && +x.r <= high).map(x => +x.r).sort((a, b) => a - b);
  return mine.length ? { ...t, aim: mine[Math.floor(mine.length / 2)] } : t;
}
/* What to suggest in the empty boxes of one set. */
function suggest(item, j){
  const ex = exOf(item.exId), x = item.sets[j], t = x.t || {};
  const prior = item.sets.slice(0, j).reverse().find(p => !!p.warm === !!x.warm && p.w !== '');
  const last = lastSets(item.exId).filter(p => !!p.warm === !!x.warm);
  const ref = prior || last[j] || last[last.length - 1];
  let weight = prescribe(ex, aimed(ex.id, t), maxOf(ex.id), set_().bodyweight, incOf(ex));
  if (weight == null && ref) weight = ref.w;
  if ((weight == null || weight === '') && (ex.bw || ex.eq === 'bodyweight')) weight = 0;          /* a bodyweight move needs no weight typed */
  const range = +t.repsHi > +t.reps;
  return { w: weight == null ? '' : weight, r: range ? '' : t.reps || (ref ? ref.r : ''), rp: range ? `${t.reps}-${t.repsHi}` : t.reps || (ref ? ref.r : '') };
}
/* "8-10" for a range of effort; reps in reserve run the other way round. */
const effortRange = t => +t.valHi > +t.val ? [effortLabel(+t.val), effortLabel(+t.valHi)].sort((a, b) => parseFloat(a) - parseFloat(b)).join('-') : effortLabel(+t.val);
const RPES = [5,5.5,6,6.5,7,7.5,8,8.5,9,9.5,10];
const clip = '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.5l-8.6 8.4a5.5 5.5 0 0 1-7.8-7.8l9-8.9a3.7 3.7 0 0 1 5.2 5.2l-9 8.9a1.8 1.8 0 0 1-2.6-2.6l8.3-8.2"/></svg>';
const distUnit = () => u() === 'kg' ? 'km' : 'mi';
function setRows(item, i, sid){
  const ex = exOf(item.exId);
  const live = sid === 'active', cardio = isCardio(exOf(item.exId)), timed = isTimed(exOf(item.exId));
  let n = 0;
  return `<div class="sets"><div class="set head"><span>Set</span><span>${cardio ? 'Min' : u()}</span><span>${cardio ? distUnit() : timed ? 'Sec' : 'Reps'}</span><span>${effortName()}</span><span></span><span>Done</span></div>${item.sets.map((x, j) => {
    const g = live && !cardio ? suggest(item, j) : { w:'', rp:'' }, at = `data-sid="${sid}" data-i="${i}" data-j="${j}"`, t = x.t || {};
    const num = x.warm ? 'W' : ++n;
    const rp = t.mode === 'rpe' && t.val !== '' && t.val != null ? '@' + effortRange(t) : '-';
    const box = (f, label, ph, mode) => `<input ${at} data-f="${f}" inputmode="${mode}" aria-label="${label}" value="${esc(x[f])}" placeholder="${esc(ph)}">`;
    return `<div class="set ${x.done ? 'done' : ''} ${x.warm ? 'warm' : ''} ${x.opt ? 'opt' : ''}">
      <button class="n" data-act="setmenu" ${at} aria-label="Set ${num} options">${num}</button>
      ${cardio ? box('min', 'Minutes', t.min ?? '', 'decimal') + box('dist', 'Distance', t.dist ?? '', 'decimal') : box('w', 'Weight', fmtOr(g.w), 'decimal') + box('r', timed ? 'Seconds' : 'Reps', g.rp ?? '', 'decimal')}
      <select ${at} data-f="rpe" aria-label="${effortName()}"><option value="">${rp}</option>${RPES.map(v => `<option value="${v}" ${x.rpe === v ? 'selected' : ''}>${effortLabel(v)}</option>`).join('')}</select>
      ${isPower(ex) ? `<button class="clip" data-act="attach" ${at} aria-label="Bar speed from video">${clip}</button>` : '<span></span>'}
      <button class="ok" data-act="done" ${at} aria-pressed="${x.done}" aria-label="Mark set done">✓</button>${speedBox(ex, x) ? `<label class="speed">Bar speed, m/s ${`<input ${at} data-f="v" inputmode="decimal" value="${esc(x.v ?? '')}" placeholder="${speedHint(t)}">`}</label>` : ''}</div>`;
  }).join('')}</div>`;
}
const fmtOr = v => v === '' || v == null ? '' : fmt(+v);
const sessionOf = sid => sid === 'active' ? S.active : S.sessions.find(s => s.id === sid);
/* Updates numbers on screen without redrawing the inputs you are typing in. */
function refresh(){
  cache = new Map();
  if (view.name !== 'live' || !S.active) return;
  S.active.items.forEach((item, i) => {
    item.sets.forEach((x, j) => {
      const g = suggest(item, j), w = $(`input[data-i="${i}"][data-j="${j}"][data-f="w"]`), r = $(`input[data-i="${i}"][data-j="${j}"][data-f="r"]`);
      if (w) w.placeholder = fmtOr(g.w);
      if (r) r.placeholder = g.rp ?? '';
    });
  });
}
/* A workout in progress shows a banner at the top of every other screen: its name and running time. Tapping it returns to the lift. */
const clock = ms => { const t = Math.max(0, Math.floor(ms / 1000)), h = Math.floor(t / 3600), m = Math.floor(t % 3600 / 60), s = t % 60, p = n => String(n).padStart(2, '0'); return h ? `${h}:${p(m)}:${p(s)}` : `${m}:${p(s)}`; };
function liveBar(){ liveBand(); }          /* drawn in live.js */

function finish(){
  const a = S.active;
  let done = 0, open = 0;
  a.items.forEach(it => it.sets.forEach(x => x.done ? done++ : open++));
  if (!done) return ask('Nothing logged yet', 'No set is marked done, so there is nothing to save.', 'Cancel workout', () => { S.active = null; save(); tab('train'); }, true, 'Keep going');
  ask('Finish workout?', `${done} ${done === 1 ? 'set' : 'sets'} will be saved.${open ? ` ${open} unchecked will be left out.` : ''}`, 'Save workout', () => {
    const was = JSON.parse(JSON.stringify(a));          /* as it stood, so Back on the finish screen can reopen it */
    a.items.forEach(it => { it.sets = it.sets.filter(x => x.done); delete it.k; delete it.skip; }); delete a.at; delete a.rest;
    a.items = a.items.filter(it => it.sets.length);
    a.end = Date.now(); S.sessions.push(a); S.active = null;
    save(); trail = []; view = { name:'train' }; render(); setY(0); finShow(a, was);          /* the summary opens from History only */
  }, false);
}

/* ---------- exercise picker ---------- */
function similarity(a, b){
  let dot = 0, x = 0, y = 0;
  for (const [k] of MUSCLES){ const p = a.m[k] || 0, q = b.m[k] || 0; dot += p * q; x += p * p; y += q * q; }
  return x && y ? dot / Math.sqrt(x * y) : 0;
}
function pickList(q){
  const like = sheetCtx.like && exOf(sheetCtx.like);
  let list = exFind(q, sheetCtx.f).filter(e => e.id !== sheetCtx.like);
  list.sort((a, b) => (like ? similarity(like, b) - similarity(like, a) : 0) || a.name.localeCompare(b.name));
  if (sheetCtx.cardioFirst) list.sort((a, b) => (b.eq === 'cardio') - (a.eq === 'cardio'));
  const one = e => `<button class="item" data-act="pick" data-id="${esc(e.id)}"><span class="grow"><b>${esc(e.name)}</b><span class="mute">${esc(muscleText(e))}</span></span></button>`;
  const recent = like || q.trim() || sheetCtx.cardioFirst ? [] : recentEx().filter(e => list.includes(e)).slice(0, 6);          /* what was done lately comes first */
  if (recent.length) return `<div class="lsthead">Recent</div>${recent.map(one).join('')}<div class="lsthead">All</div>${list.filter(e => !recent.includes(e)).map(one).join('')}`;
  return list.map(one).join('') || '<div class="item mute">No match. You can add it as a new exercise below.</div>';
}
/* Search by words in any order, narrowed to a muscle or a kind of equipment. */
function exFind(q, f = {}){
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  return S.exercises.filter(e => { const n = e.name.toLowerCase(); return words.every(w => n.includes(w)) && (!f.m || (e.m[f.m] || 0) >= .5) && (!f.e || e.eq === f.e); });
}
const exFilter = (f = {}) => `<div class="two exf"><select data-fl="m" aria-label="Muscle">${options([['', 'Any muscle'], ...MUSCLES.map(([k, l]) => [k, l])], f.m || '')}</select><select data-fl="e" aria-label="Equipment">${options([['', 'Any equipment'], ...EQUIP], f.e || '')}</select></div>`;
function recentEx(){
  const seen = new Set();
  for (let i = S.sessions.length - 1; i >= 0 && seen.size < 12; i--) S.sessions[i].items.forEach(it => seen.add(it.exId));
  return [...seen].map(id => S.exercises.find(e => e.id === id)).filter(Boolean);
}
const muscleText = e => e.eq === 'cardio' ? 'Cardio' : (isPower(e) ? [powerTag(e)] : []).concat(MUSCLES.filter(([k]) => e.m[k] >= .5).sort((a, b) => e.m[b[0]] - e.m[a[0]]).map(([, l]) => l)).join(', ');
function picker(title, like, fn, cardioFirst){
  sheet(`<h2>${esc(title)}</h2><input id="q" placeholder="Search exercises" aria-label="Search exercises" autocomplete="off">${exFilter()}<div class="list" id="picks" style="margin-top:10px"></div><div id="newrow"></div><button class="btn wide" data-act="close">Cancel</button>`, { like, fn, cardioFirst, f:{} });
  $('#picks').innerHTML = pickList(''); $('#newrow').innerHTML = newExRow('');
}
/* An exercise that is not in the list can be made right here. */
const newExRow = q => `<button class="btn wide" data-act="newlift" data-n="${esc(q.trim())}">${q.trim() ? `Add “${esc(q.trim())}” as a new exercise` : 'Add a new exercise'}</button>`;
const EQUIP = [['barbell','Barbell'],['dumbbell','Dumbbell'],['machine','Machine'],['cable','Cable'],['bodyweight','Bodyweight'],['timed','Time and weight'],['cardio','Cardio']];


/* ---------- week streak (the button at the top right of Train) ---------- */
const FLAME = '<svg viewBox="5.5 2.5 13 18.1" aria-hidden="true" focusable="false"><g class="fl"><path class="outer" d="M12.6 2.5c.4 3.1 2.2 4.6 3.7 6.4 1.2 1.4 2.2 3 2.2 5.2A6.5 6.5 0 0 1 12 20.6a6.5 6.5 0 0 1-6.5-6.5c0-2.6 1.3-4.4 2.6-5.6.1 1.9.9 3.1 2.1 3.7-.4-3.6.7-6.9 2.4-9.7z"><animate attributeName="d" begin="indefinite" dur="1.8s" values="M12.6 2.5c.4 3.1 2.2 4.6 3.7 6.4 1.2 1.4 2.2 3 2.2 5.2A6.5 6.5 0 0 1 12 20.6a6.5 6.5 0 0 1-6.5-6.5c0-2.6 1.3-4.4 2.6-5.6.1 1.9.9 3.1 2.1 3.7-.4-3.6.7-6.9 2.4-9.7z;M11.9 2.4c.7 3 2.6 4.4 4.1 6.3 1.1 1.5 2.5 3.1 2.5 5.4A6.5 6.5 0 0 1 12 20.6a6.5 6.5 0 0 1-6.5-6.5c0-2.4 1.1-4.3 2.5-5.4.2 1.7 1 2.9 2.3 3.4-.6-3.3.4-6.4 1.6-9.7z;M12.6 2.5c.4 3.1 2.2 4.6 3.7 6.4 1.2 1.4 2.2 3 2.2 5.2A6.5 6.5 0 0 1 12 20.6a6.5 6.5 0 0 1-6.5-6.5c0-2.6 1.3-4.4 2.6-5.6.1 1.9.9 3.1 2.1 3.7-.4-3.6.7-6.9 2.4-9.7z;M13.3 2.6c.2 3.2 1.8 4.7 3.3 6.5 1.3 1.3 1.9 2.9 1.9 5A6.5 6.5 0 0 1 12 20.6a6.5 6.5 0 0 1-6.5-6.5c0-2.8 1.5-4.6 2.8-5.8 0 2.1.7 3.3 1.8 3.9-.2-3.8 1.2-7 3.2-9.6z;M12.6 2.5c.4 3.1 2.2 4.6 3.7 6.4 1.2 1.4 2.2 3 2.2 5.2A6.5 6.5 0 0 1 12 20.6a6.5 6.5 0 0 1-6.5-6.5c0-2.6 1.3-4.4 2.6-5.6.1 1.9.9 3.1 2.1 3.7-.4-3.6.7-6.9 2.4-9.7z" keyTimes="0;.25;.5;.75;1" calcMode="spline" keySplines=".45 0 .55 1;.45 0 .55 1;.45 0 .55 1;.45 0 .55 1"/></path><path class="core" d="M12.2 12.4c.9 1.3 2.6 2.3 2.6 4.2a2.8 2.8 0 0 1-5.6 0c0-1.5.9-2.6 1.8-3.3 0 .8.4 1.4 1 1.6-.2-.8-.1-1.6.2-2.5z"><animate attributeName="d" begin="indefinite" dur="1.8s" values="M12.2 12.4c.9 1.3 2.6 2.3 2.6 4.2a2.8 2.8 0 0 1-5.6 0c0-1.5.9-2.6 1.8-3.3 0 .8.4 1.4 1 1.6-.2-.8-.1-1.6.2-2.5z;M12.8 12.5c.6 1.3 2 2.2 2 4.1a2.8 2.8 0 0 1-5.6 0c0-1.6 1-2.8 2-3.4 0 .8.3 1.4.8 1.7-.1-.9.2-1.7.8-2.4z;M12.2 12.4c.9 1.3 2.6 2.3 2.6 4.2a2.8 2.8 0 0 1-5.6 0c0-1.5.9-2.6 1.8-3.3 0 .8.4 1.4 1 1.6-.2-.8-.1-1.6.2-2.5z;M11.7 12.2c1.1 1.4 3.1 2.4 3.1 4.4a2.8 2.8 0 0 1-5.6 0c0-1.4.8-2.4 1.7-3.1.1.8.5 1.3 1.1 1.5-.3-.9-.4-1.8-.3-2.8z;M12.2 12.4c.9 1.3 2.6 2.3 2.6 4.2a2.8 2.8 0 0 1-5.6 0c0-1.5.9-2.6 1.8-3.3 0 .8.4 1.4 1 1.6-.2-.8-.1-1.6.2-2.5z" keyTimes="0;.25;.5;.75;1" calcMode="spline" keySplines=".45 0 .55 1;.45 0 .55 1;.45 0 .55 1;.45 0 .55 1"/></path></g></svg>';
/* Hovering the streak plays the flame's ripple once (its outline and core morph between shapes, mirrored); leaving stops it, and the next hover plays it again. */
const ripple = (b, on) => { if (on && matchMedia('(prefers-reduced-motion: reduce)').matches) return; b.querySelectorAll('.streak animate').forEach(a => { try { on ? a.beginElement() : a.endElement(); } catch (e) {} }); };
document.addEventListener('mouseover', ev => { const b = ev.target.closest && ev.target.closest('.streak'); if (b && !b._rip){ b._rip = true; ripple(b, true); } });
document.addEventListener('mouseout', ev => { const b = ev.target.closest && ev.target.closest('.streak'); if (b && !(ev.relatedTarget && b.contains(ev.relatedTarget))){ b._rip = false; ripple(b, false); } });
let streakShown = null;   /* the number last drawn, so a newly counted week plays its bump */
function streakBtn(){
  const n = weekStreak(S, mainPlan(), today()).current, up = streakShown != null && n > streakShown;
  streakShown = n;
  return `<button class="streak${up ? ' up' : ''}" data-act="streak" aria-label="${n}-week streak"><span>${n}</span>${FLAME}</button>`;
}
function streakSheet(){
  const st = weekStreak(S, mainPlan(), today()), w = st.now, left = 7 - diffDays(w.start, today()) - 1;
  const ends = left <= 0 ? 'The week ends today.' : `${left} ${left === 1 ? 'day' : 'days'} left this week.`;
  const line = w.planned
    ? (w.counts ? `All ${w.planned} planned ${w.planned === 1 ? 'lift' : 'lifts'} done this week.` : `${w.done} of ${w.planned} planned ${w.planned === 1 ? 'lift' : 'lifts'} done this week. ${ends}`)
    : (w.lifts ? 'Nothing was planned this week, and you have lifted, so it counts.' : `Nothing planned this week: one lift keeps the streak. ${ends}`);
  const bar = w.planned ? `<div class="stk-bar" aria-hidden="true">${Array.from({ length:w.planned }, (_, i) => `<i class="${i < w.done ? 'on' : ''}" style="--i:${i}"></i>`).join('')}</div>` : '';
  const cells = st.recent.map((x, i) => {
    const cur = i === st.recent.length - 1, cls = x.counts ? 'on' : cur ? 'now' : '';
    const tip = `Week of ${day(x.start, { month:'short', day:'numeric' })}: ${x.planned ? `${x.done} of ${x.planned} planned` : `${x.lifts} ${x.lifts === 1 ? 'lift' : 'lifts'}`}`;
    return `<div class="stk-wk ${cls}" style="--i:${i}" title="${esc(tip)}"><span class="box">${x.counts ? '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 12.5l4 4 8-9"/></svg>' : ''}</span><small>${cur ? 'Now' : day(x.start, { month:'short', day:'numeric' })}</small></div>`;
  }).join('');
  sheet(`<div class="stk-head">${FLAME}<div><b>${st.current}</b><span>${st.current === 1 ? 'week' : 'weeks'} in a row</span></div></div>
    <p>${line}</p>${bar}
    <h3 class="stk-h">Last 8 weeks</h3><div class="stk-weeks" role="list" aria-label="Last 8 weeks">${cells}</div>
    <p class="mute">Best: ${st.best} ${st.best === 1 ? 'week' : 'weeks'}.</p>
    <p class="mute small">A week counts when every lift planned in your block that week is done. A week with nothing planned counts with one lift.</p>`);
}

/* ---------- screens ---------- */
/* Editing a session in a block changes things as you type. Cancel puts back what was there when the pop-up opened; Save keeps it. */
const SAVE_CANCEL = '<div class="two endpair"><button class="btn" data-act="cancel">Cancel</button><button class="btn pri" data-act="back">Save</button></div>';
const SCREENS = {
  train(){
    let h = head('Train', streakBtn());
    const s = set_(), stale = S.sessions.length && Date.now() - (s.lastBackup || S.sessions[0].start) > 14 * DAY;
    if (!persistent) h += '<div class="note">This browser is not saving your data.</div>';
    if (stale && !S.sync) h += `<div class="note">${s.lastBackup ? 'Last backup ' + dstr(s.lastBackup) : 'You have no backup yet'}. <button class="link" data-act="export">Back up now</button></div>`;
    const now = today(), mp = mainPlan();
    /* Only what is planned for today. */
    const planned = occurrences(mp, now, now).filter(o => !(o.override && o.override.skip) && workoutById(o.entry.workoutId));
    const next = planned.filter(o => !doneSession(mp.id, o.entry.id, o.n)).map(o => ({ p:mp, o }));
    h += '<h2>Scheduled</h2>';
    /* On a rest day, the next session coming up. */
    const soon = planned.length ? null : occurrences(mp, addDays(now, 1), addDays(now, 28)).filter(o => !(o.override && o.override.skip) && workoutById(o.entry.workoutId) && !doneSession(mp.id, o.entry.id, o.n)).sort((a, b) => a.date < b.date ? -1 : 1)[0];
    if (soon){
      const w = workoutById(soon.entry.workoutId);
      h += `<button class="card mcard" data-act="occ" data-pid="${mp.id}" data-e="${soon.entry.id}" data-n="${soon.n}"><span class="grow"><b>${esc(w.name || 'Workout')}</b><span class="mute">Next, ${soon.date === addDays(now, 1) ? 'tomorrow' : day(soon.date, { weekday:'long', month:'short', day:'numeric' })}</span></span>${lvIcon('right')}</button>`;
    } else if (!planned.length) h += '<div class="card"><p class="mute">Nothing is planned for today.</p><button class="btn pri wide" data-act="tab" data-k="build">Plan workouts</button></div>';
    else if (!next.length) h += '<div class="card"><p class="mute">Everything planned for today is done.</p></div>';
    else h += next.map(({ p, o }) => {
      const w = workoutById(o.entry.workoutId), at = `data-pid="${p.id}" data-e="${o.entry.id}" data-n="${o.n}"`;
      return `<div class="card"><h3>${esc(w.name || 'Workout')}</h3><p class="mute">Today. ${o.block ? `${esc(blockTitle(o.block, p.blocks.indexOf(o.block)))}, week ${o.week + 1}, ` : ''}${typeName(w.type).toLowerCase()}${o.override && o.override.deload ? ', deload' : ''}</p>
        <div class="row"><button class="btn pri" data-act="startocc" ${at}>Start</button><button class="btn" data-act="occ" ${at}>Options</button></div></div>`;
    }).join('');
    h += yourLifts();
    if (!S.active) h += '<button class="btn pri full" data-act="startempty">Start empty lift</button>';
    return h + explore();
  },

  live(){ return liveScreen(); },

  workout(id){
    const w = workoutById(id);
    if (!w) return head('Workout deleted');
    let h = head(w === draft ? 'Add workout' : w.name || 'New lift') + workoutEditor(w);
    if (w === draft) return h + '<div><button class="btn wide pri" data-act="savenew">Save</button></div>';
    if (w.planOnly) h += '<p class="mute" style="margin-top:12px">This workout belongs to its plan only.</p><button class="btn wide" data-act="keep">Save to my workouts</button>';
    return h + `<div class="endacts"><button class="btn wide pri" data-act="back">Save</button><button class="btn wide bad" data-act="delworkout">Delete workout</button></div>`;
  },

  occedit(a){
    const p = planById(a.pid), ov = p && p.overrides[a.key];
    if (!ov || ov.skip || !ov.items) return head('Changes removed');
    const w = workoutById(a.wid) || {};
    return head(w.name || 'Workout') + `<p class="mute">Changes here apply to ${day(a.date, { weekday:'long', month:'long', day:'numeric' })} only.</p>
      <label class="row" style="margin-bottom:12px"><input type="checkbox" data-w="deload" ${ov.deload ? 'checked' : ''}> Deload (your maxes will not drop)</label>`
      + editorItems(ov.items) + '<button class="btn wide" data-act="additem">Add exercise</button>' + SAVE_CANCEL;
  },

  blockedit(a){
    const p = planById(a.pid), e = p && p.entries.find(x => x.id === a.eid), w = workoutById(a.wid);
    if (!e || !w || e.workoutId !== w.id) return head('Changes removed');
    const b = p.blocks.find(x => x.id === e.blockId);
    const own = occurrences(p).filter(o => o.entry === e && o.override && o.override.items && !o.override.frozen && !doneSession(p.id, e.id, o.n));
    return head(w.name || 'New lift') + `<p class="mute">${e.repeat === 'none' ? `This changes the session on ${day(a.date)}.` : 'This changes every week of this session in the block. Dates you have already trained stay as they were.'} Your saved workouts are not changed.</p>
      ${own.length ? `<p class="mute">${own.map(o => day(o.date, { month:'short', day:'numeric' })).join(', ')} ${own.length === 1 ? 'has its' : 'have their'} own changes and will keep them.</p>` : ''}`
      + workoutEditor(w, p, b) + SAVE_CANCEL;
  },

  analyze(){ return azScreen(); },

  exercises(){
    return head('Exercises', '<button class="btn pri" data-act="newex">New</button>') + `<input id="exq" placeholder="Search exercises" aria-label="Search exercises" autocomplete="off" value="${esc(view.q || '')}">${exFilter(view.f)}<div class="list" id="exlist" style="margin-top:10px">${exList(view.q || '')}</div>`;
  },

  exercise(id){
    const ex = exOf(id), h0 = trend(id);
    const sessions = allSessions().map(s => ({ s, sets:s.items.filter(i => i.exId === id).flatMap(i => i.sets).filter(x => x.done) })).filter(x => x.sets.length).reverse();
    const best = {};
    sessions.forEach(({ s, sets }) => sets.forEach(x => { if (+x.r >= 1 && (!best[+x.r] || +x.w > best[+x.r].w)) best[+x.r] = { w:+x.w, t:s.start }; }));
    if (isCardio(ex)) return head(ex.name) + '<h2>History</h2>' + (sessions.length ? `<div class="list">${sessions.slice(0, 40).map(({ s, sets }) => `<div class="item"><span class="grow"><b>${dstr(s.start)}</b><span class="mute">${sets.map(x => `${fmt(+x.min)} min${x.dist ? `, ${fmt(+x.dist)} ${distUnit()}` : ''}`).join('; ')}</span></span></div>`).join('')}</div>` : '<p class="mute">Nothing logged yet.</p>');
    const tm = isTimed(ex);
    /* Section order set by the user: one-rep max, history, records, usage. Anything else goes after those. */
    let h = head(ex.name) + (tm ? '' : `<div class="card"><p class="mute" style="margin:0 0 6px">Estimated one-rep max</p><div class="big">${h0.max ? whole(h0.max) : '–'}<small>${u()}</small></div>
      ${h0.lowStreak ? `<p class="mute">${h0.lowStreak} of ${h0.need} low sessions in a row before this drops.</p>` : ''}
      ${chart(h0.points)}<div class="row"><button class="btn sm" data-act="setmax" data-id="${esc(id)}">Set max by hand</button></div></div>`);
    const reps = Object.keys(best).map(Number).sort((a, b) => a - b);
    /* One row per set: what was lifted, the date, and what it did to the estimated max (0 when it moved it less than a whole unit). */
    const fxText = v => v === null ? '<span class="fx mute">First</span>' : Math.round(v) > 0 ? `<span class="fx up">+${Math.round(v)} ${u()}</span>` : Math.round(v) < 0 ? `<span class="fx down">−${-Math.round(v)} ${u()}</span>` : '<span class="fx mute">0</span>';
    const rows = sessions.flatMap(({ s, sets }) => sets.map(x => ({ s, x }))), shown = rows.slice(0, view.all ? 80 : 9);
    const fx = tm ? null : setEffects(ex, allSessions(), S.maxes, S.active && S.active.id, new Set(shown.map(r => r.s)));
    h += '<h2>History</h2>' + (rows.length ? `${fx ? '<p class="mute">Each set, and how much it moved your estimated one-rep max.</p>' : ''}<div class="list hsets">${shown.map(({ s, x }) => `<div class="item"><span class="grow">${tm ? `${+x.w ? fmt(+x.w) + ' ' + u() + ' for ' : ''}${esc(x.r)} s` : `${fmt(+x.w)} × ${esc(x.r)}`}${x.rpe != null && x.rpe !== '' ? ' @' + effortLabel(+x.rpe) : ''}${x.warm ? ' <span class="mute">warm-up</span>' : ''}</span><span class="mute">${dstr(s.start)}</span>${fx ? fxText(fx.has(x) ? fx.get(x) : 0) : ''}</div>`).join('')}</div>${rows.length > shown.length && !view.all ? '<button class="link" data-act="allhistory">Show more</button>' : ''}` : '<p class="mute">Nothing logged yet.</p>');
    if (reps.length && !tm) h += `<h2>Records</h2><div class="list">${reps.map(r => `<div class="item"><span class="grow">${r} ${r === 1 ? 'rep' : 'reps'}</span><span class="mute">${dstr(best[r].t)}</span><span class="num">${fmt(best[r].w)} ${u()}</span></div>`).join('')}</div>`;
    h += `<h2>Usage</h2><p class="mute">How hard it works each muscle: 1 is a full set for that muscle, 0 is none. Change any that feel wrong to you.</p><div class="card"><div class="two">${MUSCLES.map(([k, l]) => `<label class="field"><span>${l}</span><select data-x="m" data-k="${k}" data-id="${esc(id)}">${options([[0,'0'],[.25,'0.25'],[.5,'0.5'],[.75,'0.75'],[1,'1']], ex.m[k] || 0)}</select></label>`).join('')}</div></div>
      <h2>Setup</h2><div class="card"><label class="field"><span>Note, shown each time you do it</span><textarea data-x="note" data-id="${esc(id)}" rows="2" maxlength="400" placeholder="Seat 4, narrow grip">${esc(ex.note || '')}</textarea></label>
      <div class="two">${restMode() === 'off' || isCardio(ex) ? '' : `<label class="field"><span>Rest, seconds</span><input data-x="rest" data-id="${esc(id)}" inputmode="numeric" value="${esc(ex.rest || '')}" placeholder="${esc(set_().restLen || 'Automatic')}"></label>`}${ex.eq === 'barbell' ? `<label class="field"><span>Bar, ${u()}</span><input data-x="bar" data-id="${esc(id)}" inputmode="decimal" value="${esc(ex.bar || '')}" placeholder="${esc(fmt(set_().bar))}"></label>` : ''}</div>
      ${isCardio(ex) || isTimed(ex) ? '' : `<div class="two"><label class="field"><span>Set the weight by</span><select data-x="by" data-id="${esc(id)}">${options([['', 'Automatic'], ...SET_BY(ex)], ex.by || '')}</select></label><span class="mute small" style="align-self:end;margin-bottom:12px">Used in every plan and workout. Automatic follows the kind of lift.</span></div>`}
      <div class="two"><label class="field"><span>Equipment</span><select data-x="eq" data-id="${esc(id)}">${options([['barbell','Barbell'],['dumbbell','Dumbbell'],['machine','Machine'],['cable','Cable'],['bodyweight','Bodyweight'],['timed','Time and weight'],['cardio','Cardio']], ex.eq)}</select></label><label class="field"><span>Smallest jump, ${u()}</span><input data-x="inc" data-id="${esc(id)}" inputmode="decimal" value="${esc(ex.inc || '')}" placeholder="${incOf(ex)}"></label></div>
      <label class="row"><input type="checkbox" data-x="bw" data-id="${esc(id)}" ${ex.bw ? 'checked' : ''}> My bodyweight is part of the load</label>
      ${isCardio(ex) || tm ? '' : powerName(ex.name) ? '<p class="mute small">This is a power movement, so its sets can log bar speed (m/s).</p>' : `<button class="tgl" role="switch" aria-checked="${!!ex.explosive}" data-act="explosive" data-id="${esc(id)}"><span class="tk"><i></i></span><span>Explosive</span></button><p class="mute small">For a lift you do for speed. It is then planned as a power lift and its sets can log bar speed (m/s).</p>`}</div>`;
    if (h0.max && !tm) h += `<h2>Weights off this max</h2><div class="list">${[[1,9],[3,8],[5,8],[8,8],[10,8]].map(([r, p]) => `<div class="item"><span class="grow">${r} ${r === 1 ? 'rep' : 'reps'} at ${effortName()} ${effortLabel(p)}</span><span class="num">${fmt(prescribe(ex, { mode:'rpe', reps:r, val:p }, h0.max, set_().bodyweight, incOf(ex)))} ${u()}</span></div>`).join('')}</div>`;
    if (id.startsWith('c_')) h += `<button class="btn wide bad" data-act="delex" data-id="${esc(id)}">Delete exercise</button>`;
    return h;
  },

  muscles(){ return SCREENS.progress(); }
};
function muscleBody(){
    const win = view.win === '28' ? '28' : '7', now = Date.now();
    const from = now - (win === '28' ? 28 : 7) * DAY, div = win === '28' ? 4 : 1;
    const { total, by } = muscleScores(Object.fromEntries(S.exercises.map(e => [e.id, e])), allSessions(), from, now + DAY);
    const { low, high } = set_(), scale = Math.max(high * 1.25, ...Object.values(total).map(v => v / div));
    let h = `<div class="seg sub">${[['7','Last 7 days'],['28','4-week average']].map(([k, l]) => `<button data-act="win" data-k="${k}" aria-pressed="${k === win}">${l}</button>`).join('')}</div>
      <div class="key"><span><i class="under"></i>Under ${low}</span><span><i class="in"></i>${low} to ${high} sets</span><span><i class="over"></i>Over ${high}</span></div><div class="list">`;
    h += MUSCLES.map(([k, l]) => {
      const v = total[k] / div, seen = +v.toFixed(1), cls = seen < low ? 'under' : seen <= high ? 'in' : 'over', open = view.open === k;
      return `<button class="m" data-act="muscle" data-k="${k}" aria-expanded="${open}"><span class="lab"><span>${l}</span><span class="num">${v.toFixed(1)}</span></span>
        <span class="track" style="display:block"><span class="fill ${cls}" style="width:${v / scale * 100}%"></span><span class="zone" style="left:${low / scale * 100}%;width:${(high - low) / scale * 100}%"></span></span>
        <span class="more"><span><span class="mute">${Object.entries(by[k]).sort((a, b) => b[1] - a[1]).map(([id, x]) => `${esc(exOf(id).name)} ${(x / div).toFixed(1)}`).join(', ') || 'Nothing in this period.'}</span></span></span></button>`;
    }).join('');
    return h + `</div><h2>How this is counted</h2><p class="mute">Each set you finish scores <b>effort × how hard the movement works that muscle</b>. Effort is 1 at RPE 9 or 10, 0.85 at 8, 0.7 at 7 (or with no rating), 0.5 at 6, 0.3 at 5 and nothing below 4. Warm-ups score nothing. A rating of 1 marks a primary muscle, 0.5 to 0.75 secondary and 0.25 minor. The ${low} to ${high} range is a starting point you can change in Settings.</p>`;
}
/* Changing the Usage period: the bars, the range marks and the numbers move from where they are on screen to the new values,
   one row just after another. A second tap part way carries on from there. */
function usageNow(){
  const out = new Map();
  document.querySelectorAll('.m[data-k]').forEach(b => {
    const f = getComputedStyle(b.querySelector('.fill')), z = getComputedStyle(b.querySelector('.zone'));
    out.set(b.dataset.k, { fill:{ width:f.width, backgroundColor:f.backgroundColor }, zone:{ left:z.left, width:z.width }, num:parseFloat(b.querySelector('.lab .num').textContent) || 0 });
  });
  return out;
}
function usageGrow(was){          /* without `was` (the tab was just opened) everything grows from zero */
  if (lvReduced.matches) return;
  const len = was ? 520 : 800, gap = was ? 16 : 28, easing = 'cubic-bezier(.3,.9,.3,1)', nums = [];
  document.querySelectorAll('.m[data-k]').forEach((b, i) => {
    const o = was ? was.get(b.dataset.k) : { fill:{ width:'0px' }, num:0 }; if (!o) return;
    const fill = b.querySelector('.fill'), zone = b.querySelector('.zone'), num = b.querySelector('.lab .num'), f = getComputedStyle(fill), z = getComputedStyle(zone);
    const to = parseFloat(num.textContent), delay = i * gap, opt = { duration:len, delay, easing, fill:'backwards' };
    const end = { width:f.width, backgroundColor:f.backgroundColor }, zend = { left:z.left, width:z.width };
    fill.animate([{ ...end, ...o.fill }, end], opt);
    if (o.zone) zone.animate([o.zone, zend], { duration:len, easing });                   /* the marks move together, as one scale */
    if (to !== o.num){ num.textContent = o.num.toFixed(1); nums.push({ num, from:o.num, to, delay }); }
  });
  const t0 = performance.now();
  const step = now => {
    let live = false;
    nums.forEach(n => {
      const p = Math.max(0, Math.min(1, (now - t0 - n.delay) / len));
      n.num.textContent = (n.from + (n.to - n.from) * (1 - Math.pow(1 - p, 3))).toFixed(1);
      if (p < 1 && n.num.isConnected) live = true;
    });
    if (live) requestAnimationFrame(step);
  };
  if (nums.length) requestAnimationFrame(step);
}
Object.assign(SCREENS, {
  session(id){
    const x = S.sessions.find(s => s.id === id);
    if (!x) return head('Workout deleted');
    return head(x.name) + `<p class="mute">${new Date(x.start).toLocaleString(undefined, { weekday:'long', month:'long', day:'numeric', hour:'numeric', minute:'2-digit' })}. Edits here recalculate your maxes.</p>`
      + x.items.map((it, i) => `<div class="card"><button class="link" data-act="exercise" data-id="${esc(it.exId)}"><h3>${esc(exOf(it.exId).name)}</h3></button>${setRows(it, i, x.id)}</div>`).join('')
      + `<button class="btn wide bad" data-act="delsession" data-id="${x.id}">Delete workout from history</button>`;
  },

  settings(){
    const s = set_(), sens = SENS.steady;
    return head('Settings') + `<button class="btn wide gap-below" data-act="exlist">Exercises</button><div class="card"><div class="two"><label class="field"><span>Weight unit</span><select data-s="unit">${options([['lb','Pounds'],['kg','Kilograms']], s.unit)}</select></label><label class="field"><span>Rate effort as</span><select data-s="effort">${options([['rpe','RPE'],['rir','Reps in reserve']], s.effort)}</select></label>
      <label class="field"><span>Weekly sets, low</span><input data-s="low" inputmode="numeric" value="${s.low}"></label><label class="field"><span>Weekly sets, high</span><input data-s="high" inputmode="numeric" value="${s.high}"></label>
      <label class="field"><span>Rest timer</span><select data-s="rest">${options([['off','Off'],['sound','On, sound'],['quiet','On, silent']], restMode())}</select></label>${restMode() === 'off' ? '' : `<label class="field"><span>Rest, seconds</span><input data-s="restLen" inputmode="numeric" value="${esc(s.restLen || '')}" placeholder="Automatic"></label>`}
      <label class="field"><span>Barbell weight, ${s.unit}</span><input data-s="bar" inputmode="decimal" value="${esc(s.bar)}"></label></div>
      <label class="field"><span>Lock after the app is in the background for</span><select data-s="lockMin">${options([[1,'1 minute'],[5,'5 minutes'],[30,'30 minutes'],[180,'3 hours']], s.lockMin)}</select></label></div>
      <div class="card"><h3>How your max moves</h3>
      <p class="mute">Goes up when a working set beats it by more than ${fmt(sens.raise * 100)}%. A warm-up or easy set has to beat it by ${fmt(sens.warm * 100)}% and never lowers it. It comes down after ${sens.need} sessions in a row with a best working set more than ${fmt(sens.drop * 100)}% under, and then only halfway. A working set is one rated RPE 6.5 or higher.</p></div>
      ${syncCard()}
      <div class="card"><h3>Backup</h3><p class="mute">${S.sync ? 'Your data is also kept in your sync account.' : 'Your data lives only on this device.'} Save a backup file to iCloud Drive now and then. It is encrypted with your password. ${s.lastBackup ? 'Last backup ' + dstr(s.lastBackup) + '.' : 'No backup yet.'}</p>
      <button class="btn pri wide" data-act="export">Back up now</button><button class="btn wide" data-act="csv">Export sets as a spreadsheet</button><p class="mute small">The spreadsheet is not encrypted. Anyone you send it to can read it.</p><label class="field" style="margin-top:12px"><span>Restore from a backup file</span><input type="file" id="restore" accept=".json,application/json"></label></div>
      <button class="btn wide" data-act="lock">Lock now</button><button class="btn wide" data-act="changepw">Change password</button><p class="mute" style="text-align:center;margin-top:14px">Version __BUILD__</p>`;
  }
});

function calcText(ex, r){
  if (r.mode === 'none' || isCardio(ex)) return '';
  const w = prescribe(ex, aimed(ex.id, r), maxOf(ex.id), set_().bodyweight, incOf(ex));
  return w == null ? '' : `${ex.bw ? '+' : ''}${fmt(w)} ${u()}`;
}
/* Exercise cards in the planner start folded to a name and a line of sets; tapping one opens it. Kept here, not in the saved data.
   `opened` is emptied each time an editor opens, and `growing` marks a card that was just opened so it grows rather than appears. */
let opened = new WeakSet();
const growing = new WeakSet(), swapped = new WeakSet();       /* swapped: a card whose exercise was just swapped, to show the change */
/* The one workout editor, used from Plan and from the calendar alike: name, type, and the exercise cards. A workout outside a
   block has its own sets; once it is in a block with progression (edited from the calendar), each lift's working sets are
   that block's weeks, edited right there. */
function workoutEditor(w, p, b){
  const prog = b && b.progress && progresses(w);
  const planned = prog ? exId => catIn(S, b, exId) === 'own' ? '' : `Working sets follow this block's progression. Each week is a list of sets: change any set, or add and remove sets.${esc(secondText(p, b, exId))}` : null;
  return `<label class="field"><span>Name</span><input data-w="name" value="${esc(w.name)}" placeholder="e.g. Lower A"></label>
    <label class="field"><span>Type</span><select data-w="type">${options(TYPES, w.type)}</select></label>`
    + editorItems(w.items, planned, prog ? exId => catIn(S, b, exId) === 'own' ? '' : progWeeks(b, exId) : null, prog ? b : null)
    + '<div><button class="btn wide" data-act="additem">Add exercise</button></div>';
}
/* A card in a list that grows open in place to show more, and shuts again. Which ones are open lasts for the session (not saved),
   so a redraw keeps them open; the toggle changes the card in place so it can grow and shrink. */
const xOpen = new Set();
const CHEV = '<svg class="chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M6 9l6 6 6-6"/></svg>';
function xcard(key, head, body){
  const open = xOpen.has(key);
  return `<div class="xcard ${open ? 'open' : ''}"><button class="item xhead" data-act="xtoggle" data-x="${esc(key)}" aria-expanded="${open}">${head}${CHEV}</button><div class="xpand"><div class="xin"><div class="xbody">${body}</div></div></div></div>`;
}
/* A planned set looks like a set in the live lift: its number, reps, the value its weight is worked out from, and the weight that gives.
   Swipe it left to remove it; the + under the list adds one like the last. Shared by saved workouts and a block's weeks. */
const TRASH = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6"/></svg>';
const PLUS = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true" focusable="false"><path d="M12 5v14M5 12h14"/></svg>';
const valHead = m => m === 'rpe' ? effortName() : m === 'pct' ? '% 1RM' : m === 'speed' ? 'Start %' : m === 'wt' ? u() : 'Weight';
const psetHead = (mode, timed) => `<div class="pset head" aria-hidden="true"><span>Set</span><span>${timed ? 'Sec' : 'Reps'}</span><span>${valHead(mode)}</span><span>Load</span></div>`;
function psetRow({ num, numAct, swipe, at, r, timed, calc, calcId, hm }){
  const lab = `Set ${num}`, val = r.mode === 'none' ? '<span class="day" title="Decided on the day">On the day</span>'
    : r.mode === 'rpe' ? `<select ${at('val')} aria-label="${lab}, ${effortName()}">${options(RPES.slice(2).map(v => [v, effortLabel(v)]), r.val)}</select>`
    : `<input ${at('val')} inputmode="decimal" ${r.mode === 'wt' ? 'data-cap="wt"' : ''} aria-label="${lab}, ${valHead(r.mode)}" value="${esc(r.val ?? '')}">`;
  const own = hm && r.mode !== hm && r.mode !== 'none' ? `<span class="vbox" data-u="${esc(valHead(r.mode))}">${val}</span>` : val;     /* a warm-up worked out another way says how */
  return `<div class="swrow" ${swipe}><div class="swbg" aria-hidden="true">${TRASH}</div><div class="pset swfront ${r.warm ? 'warm' : ''}">
    ${numAct ? `<button class="n" ${numAct} aria-pressed="${!!r.warm}" aria-label="${lab}: ${r.warm ? 'warm-up, tap for a working set' : 'tap to make it a warm-up'}" title="Tap: warm-up or working set">${num}</button>` : `<b class="n">${num}</b>`}
    <input ${at('reps')} inputmode="decimal" data-cap="r" aria-label="${lab}, ${timed ? 'seconds' : 'reps'}" value="${esc(r.reps ?? '')}">
    ${own}<span class="ld" ${calcId ? `id="${calcId}"` : ''}>${calc || '–'}</span>
    ${r.mode === 'speed' ? `<label class="spd">Slowest m/s <input ${at('speed')} inputmode="decimal" data-cap="v" value="${esc(r.speed ?? '')}"></label>` : ''}</div></div>`;
}
const plusBtn = (attrs, label) => `<div class="addrow"><button class="btn sm addset" ${attrs} aria-label="${label}" title="Add set">${PLUS}</button></div>`;
/* "Weight by" on a card: the lift's own setting (the same as on its details), so every plan of the lift follows it. */
const BY_SHORT = ex => [['rpe', effortName()], ['pct', '% 1RM'], ...(isPower(ex) ? [['speed', 'Speed']] : []), ['wt', 'Fixed'], ['none', 'On the day']];
const bySeg = (ex, mode) => `<div class="byrow"><span class="lbl">Weight by</span><div class="seg sub byseg" role="group" aria-label="How the weight of ${esc(ex.name)} is chosen">${BY_SHORT(ex).map(([k, l]) => `<button data-act="setby" data-id="${esc(ex.id)}" data-v="${k}" aria-pressed="${k === mode}">${l}</button>`).join('')}</div></div>`;
/* A set group of n sets is shown as n single sets, the way the live lift shows them. */
const singles = rows => rows.some(r => +r.sets !== 1 || r.setsHi) ? rows.flatMap(r => Array.from({ length:Math.max(1, Math.round(+r.sets) || 1) }, () => ({ ...r, sets:1, setsHi:'' }))) : rows;
const closingCards = new WeakSet();          /* open cards folding shut while another one opens */
function editorItems(items, planned, weeksFor, b){
  const tags = supersetLabels(items);
  return items.map((it, i) => {
    const ex = exOf(it.exId), m = maxOf(ex.id), cardio = isCardio(ex), timed = isTimed(ex), shut = !opened.has(it), grow = growing.delete(it), sw = swapped.delete(it), closing = !shut && closingCards.has(it);
    const name = `<h3 class="exname" role="button" tabindex="0" aria-expanded="${!shut}" aria-keyshortcuts="Shift+ArrowUp Shift+ArrowDown">${esc(ex.name)}</h3>`;
    let h = `<div class="card dragany ${sw ? 'swapin' : ''} ${shut ? 'shut' : ''} ${closing ? 'closing' : ''} ${tags[i] ? 'ss' : ''} ${it.ss ? 'joined' : ''}" data-ritem="${i}">${tags[i] ? `<p class="mute">Superset ${tags[i]}</p>` : ''}<div class="row exhead" style="justify-content:space-between">${name}${shut ? '' : `<span class="exacts"><button class="link mute" data-act="exercise" data-id="${esc(ex.id)}">Details</button><button class="link mute swap" data-act="swapitem" data-i="${i}" aria-label="Swap ${esc(ex.name)} for another exercise">Swap</button></span>`}</div>`;
    if (shut) return h + '</div>';
    h += `<div class="exbody ${closing ? 'shrink' : grow ? 'grow' : ''}"><div class="exin"><div class="exrule"></div>${cardio || !m ? '' : `<p class="maxline">Est. 1RM <b>${whole(m)}</b> ${u()}</p>`}`;
    const note = planned && planned(it.exId);     /* set when the block decides the working sets */
    if (!cardio){
      if (byOf(ex)) it.rows = it.rows.map(r => retarget(r, byOf(ex)));          /* the lift's own way of working the weight */
      if (!note) it.rows = singles(it.rows);
      const wk = note && b ? (weekRows(S, b, it.exId, 0) || [])[0] : null, work = it.rows.find(r => !r.warm);
      const mode = byOf(ex) || (wk || work || it.rows[0] || {}).mode || 'rpe';
      if (!timed) h += bySeg(ex, mode);
      if (note && weeksFor) h += weeksFor(it.exId);
      const list = it.rows.map((r, j) => [r, j]).filter(([r]) => !note || r.warm);
      let n = 0; const hm = note ? list.length && list[0][0].mode : mode;
      if (list.length || !note) h += `${note ? '<p class="wuhead">Warm-up</p>' : ''}<div class="psets">${list.length ? psetHead(hm, timed) : ''}${list.map(([r, j]) => {
        const at = `data-i="${i}" data-j="${j}"`;
        return psetRow({ num:r.warm ? 'W' : ++n, numAct:note ? '' : `data-act="warmrow" ${at}`, swipe:`data-del="rmrow" ${at}`, at:k => `${at} data-w="${k}"`, r, timed, calc:calcText(ex, r), calcId:`calc${i}-${j}`, hm });
      }).join('')}</div>${note ? '' : plusBtn(`data-act="addrow" data-i="${i}"`, `Add a set to ${esc(ex.name)}`) + (list.length ? '<p class="mute swhint">Swipe a set left to remove it. Tap its number for a warm-up.</p>' : '')}`;
    } else {
      it.rows.forEach((r, j) => {
        const at = `data-i="${i}" data-j="${j}"`;
        const num = (k, label, mode = 'numeric') => `<label class="field"><span>${label}</span><input ${at} data-w="${k}" inputmode="${mode}" value="${esc(r[k] ?? '')}"></label>`;
        h += `<div class="swrow" data-del="rmrow" ${at}><div class="swbg" aria-hidden="true">${TRASH}</div><div class="swfront cardrow"><div class="two">${num('sets', 'Intervals')}${num('min', 'Minutes each', 'decimal')}${num('dist', 'Distance, ' + distUnit(), 'decimal')}<label class="field"><span>Target ${effortName()}</span><select ${at} data-w="val"><option value="">Not set</option>${RPES.slice(2).map(v => `<option value="${v}" ${r.val !== '' && +r.val === v ? 'selected' : ''}>${effortLabel(v)}</option>`).join('')}</select></label></div></div></div>`;
      });
      h += plusBtn(`data-act="addrow" data-i="${i}"`, `Add to ${esc(ex.name)}`);
    }
    return h + `<div class="row exfoot">${i ? `<button class="btn sm" data-act="band" data-i="${i}">${it.ss ? 'Break superset' : 'Superset with above'}</button>` : ''}<button class="btn sm bad" data-act="rmitem" data-i="${i}">Remove exercise</button></div></div></div></div>`;
  }).join('');
}
const SET_BY = ex => [['rpe', effortName()], ['pct','% of max'], ...(isPower(ex) ? [['speed','Bar speed']] : []), ['wt','Fixed weight'], ['none','Decide on the day']];
function exList(q){
  return exFind(q, view.f).sort((a, b) => a.name.localeCompare(b.name))
    .map(e => { const m = maxOf(e.id); return `<button class="item" data-act="exercise" data-id="${esc(e.id)}"><span class="grow"><b>${esc(e.name)}</b><span class="mute">${esc(muscleText(e))}</span></span><span class="num">${m ? whole(m) : ''}</span></button>`; }).join('') || '<div class="item mute">No match. Tap New to add it.</div>';
}
function chart(points){
  if (!points.length) return '<p class="mute">The graph starts once you log a set.</p>';
  const pts = points.slice(-30), vals = pts.flatMap(p => [p.max, p.best].filter(Boolean));
  let lo = Math.min(...vals), hi = Math.max(...vals);
  lo = Math.max(lo * .9, lo - (hi - lo) * .15 - 1); hi += (hi - lo) * .1 + 1;
  const t0 = pts[0].t, t1 = pts[pts.length - 1].t;
  const X = p => 36 + (t1 > t0 ? (p.t - t0) / (t1 - t0) : .5) * 298, Y = v => 118 - (v - lo) / (hi - lo) * 104;   /* spaced by date, so a long gap shows as one */
  return `<svg class="chart" viewBox="0 0 342 140" role="img" aria-label="Estimated one-rep max over time">
    ${[0, .5, 1].map(f => { const v = lo + (hi - lo) * f; return `<line x1="34" x2="338" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--line)"/><text x="0" y="${Y(v) + 4}">${whole(v)}</text>`; }).join('')}
    ${pts.map(p => p.best ? `<circle cx="${X(p)}" cy="${Y(p.best)}" r="3" fill="var(--steel-deep)"/>` : '').join('')}
    ${pts.length > 1 ? `<polyline fill="none" stroke="var(--accent)" stroke-width="3" stroke-linejoin="round" points="${pts.map(p => `${X(p)},${Y(p.max)}`).join(' ')}"/>` : ''}
    ${pts.map(p => `<circle cx="${X(p)}" cy="${Y(p.max)}" r="${pts.length > 1 ? 3.5 : 5}" fill="var(--accent)"/>`).join('')}
    <text x="36" y="136">${dstr(t0)}</text>${t1 > t0 ? `<text x="338" y="136" text-anchor="end">${dstr(t1)}</text>` : ''}</svg>
    <p class="mute">Line: estimated one-rep max. Small dots: best set in each session.</p>`;
}

function convertUnit(to){
  const s = set_();
  if (to === s.unit) return;
  const f = to === 'kg' ? 0.45359237 : 2.20462262, c = v => v === '' || v == null ? v : to === 'kg' ? Math.round(v * f * 1000) / 1000 : Math.round(v * f * 10) / 10;
  allSessions().forEach(x => x.items.forEach(i => i.sets.forEach(y => { y.w = c(y.w); if (y.bw) y.bw = c(y.bw); if (y.t && y.t.mode === 'wt') y.t.val = c(y.t.val); })));
  S.plans.forEach(p => p.blocks.forEach(b => Object.values(b.prog || {}).forEach(x => [...(x.weeks || []), ...(x.second || [])].flatMap(r => Array.isArray(r) ? r : [r]).forEach(r => { if (r && r.mode === 'wt') r.val = c(r.val); }))));
  [...S.workouts, ...S.plans.flatMap(p => Object.values(p.overrides))].forEach(w => (w.items || []).forEach(i => i.rows.forEach(r => { if (r.mode === 'wt') r.val = c(r.val); if (r.dist) r.dist = Math.round(r.dist * (to === 'kg' ? 1.609344 : 0.621371) * 100) / 100; })));
  S.maxes.forEach(m => m.value = c(m.value));
  S.exercises.forEach(e => { delete e.inc; delete e.bar; });
  allSessions().forEach(x => x.items.forEach(i => i.sets.forEach(y => { if (y.dist) y.dist = Math.round(y.dist * (to === 'kg' ? 1.609344 : 0.621371) * 100) / 100; })));
  S.body.forEach(e => { e.weight = c(e.weight); LENGTHS.forEach(([k]) => { if (e[k] !== '' && e[k] != null) e[k] = Math.round(e[k] * (to === 'kg' ? 2.54 : 1 / 2.54) * 10) / 10; }); });
  s.bodyweight = c(s.bodyweight); s.bar = to === 'kg' ? 20 : 45; s.unit = to;
}

/* ---------- actions ---------- */
const newRow = (ex, type) => {
  const r = isCardio(ex) ? { sets:1, min:20, dist:'', val:'' } : type === 'mobility' ? { sets:2, setsHi:'', reps:10, repsHi:'', mode:'none', val:'', warm:false } : { sets:3, setsHi:'', reps:5, repsHi:'', mode:'rpe', val:8, warm: type === 'primer' };
  return isCardio(ex) || type === 'mobility' ? r : retarget(isTimed(ex) ? { ...r, reps:30, val:'' } : r, byOf(ex));
};
const curWorkout = () => view.name === 'occedit' ? planById(view.arg.pid).overrides[view.arg.key] : workoutById(view.name === 'blockedit' ? view.arg.wid : view.arg);
const curType = () => (workoutById(view.name === 'occedit' || view.name === 'blockedit' ? view.arg.wid : view.arg) || {}).type;
const fixBands = l => { if (l[0]) l[0].ss = false; };
const curPlan = () => mainPlan();
const ACT = {
  shade(d, el, ev){ if (ev.target === el) closeSheet(); },
  close: closeSheet,
  ok(){ const f = sheetCtx.ok; closeSheet(); f(); },
  back: () => leaving(() => closeModal(back)),
  mshade(d, el, ev){ if (ev.target === el) ACT.back(); }, tab: d => leaving(() => tab(d.k), true),
  forgot(){ ask('Erase and start over?', 'The password cannot be recovered. This deletes the data on this device. If you have a backup whose password you remember, you can restore it afterwards.', 'Erase everything', async () => { await wipeBlob(); gate(); }); },
  lock: async () => { await flush(); gate(); },
  changepw(){ sheet(`<h2>Change password</h2><form id="changepw"><label class="field"><span>Current password</span><input id="opw" type="password" autocomplete="current-password" required></label><label class="field"><span>New password</span><input id="npw" type="password" autocomplete="new-password" required></label><label class="field"><span>New password again</span><input id="npw2" type="password" autocomplete="new-password" required></label><button class="btn pri wide">Change password</button><div class="err" id="serr" role="alert"></div></form><button class="btn wide" data-act="close">Cancel</button>`); },
  export: exportBackup,
  win(d){ if ((view.win === '28' ? '28' : '7') === d.k) return; const was = usageNow(); view.win = d.k; render(); usageGrow(was); },
  muscle(d){   /* changed in place, not redrawn, so the details can grow and shrink */
    view.open = view.open === d.k ? null : d.k;
    document.querySelectorAll('.m[data-k]').forEach(b => b.setAttribute('aria-expanded', String(b.dataset.k === view.open)));
  },
  xtoggle(d, el){   /* changed in place, not redrawn, so the card can grow and shrink */
    const card = el.closest('.xcard'), on = !card.classList.contains('open');
    card.classList.toggle('open', on); el.setAttribute('aria-expanded', String(on));
    if (on) xOpen.add(d.x); else xOpen.delete(d.x);
  },
  allhistory(){ view.all = true; render(); },
  exercise(d){ closeSheet(); go('exercise', d.id); },
  session(d){ go('session', d.id); },
  workout(d){ go('workout', d.id); },
  newworkout(){ draft = { id:uid(), name:'', type:'workout', created:Date.now(), items:[] }; go('workout', draft.id); },
  savenew(){
    const w = draft, name = w && String(w.name || '').trim();
    if (!w) return;
    if (!name) return toast('Name the workout first.');
    if (!w.items.length) return toast('Add an exercise first.');
    w.name = name; S.workouts.push(w); draft = null; save(); back(); toast('Saved to your workouts.');
  },
  golive(){ closeSheet(); tab('train'); go('live'); },
  swapstart(){ const f = sheetCtx && sheetCtx.retry; closeSheet(); if (f){ S.active = null; save(); f(); } },
  cancel(){ const v = view; if (v.snap){ const [w, p] = JSON.parse(v.snap); S.workouts = w; S.plans = p; save(); } ACT.back(); },
  keep(){ delete curWorkout().planOnly; save(); render(); toast('Saved to your workouts'); },
  startw(d){ closeSheet(); const w = workoutById(d.id), go_ = () => startSession({ workout:w }); if (POP.has(view.name)) closeModal(go_); else go_(); },
  startempty(){ startSession({}); },
  streak(){ streakSheet(); },
  attach(d){ closeSheet(false); azFor(d); },
  exlist(){ go('exercises'); },
  /* One card open at a time: tapping a card opens it while the open one folds shut, both at once. Tapping its name again folds it. */
  fold(d){
    const items = curWorkout().items, it = items[+d.i]; if (!it || shrinking) return;
    if (opened.has(it)) return shrinkCards([+d.i], () => { opened.delete(it); render(); });
    const others = items.filter(x => x !== it && opened.has(x));
    opened.add(it); growing.add(it); others.forEach(x => closingCards.add(x));
    render();
    const settle = () => { const c = document.querySelector(`.card[data-ritem="${items.indexOf(it)}"]`); if (c && c.getBoundingClientRect().top < 56) c.scrollIntoView({ block:'start', behavior:'smooth' }); };
    if (!others.length) return setTimeout(settle, 400);
    shrinking = true;
    setTimeout(() => { shrinking = false; others.forEach(x => { opened.delete(x); closingCards.delete(x); }); render(); settle(); }, 320);
  },
  setby(d){
    const e = exOf(d.id); if (!e || e.by === d.v) return;
    e.by = d.v; applyBy(S, e.id, e.by); cache = new Map(); save(); render();
    toast(`${e.name}: weight by ${BY_SHORT(e).find(x => x[0] === d.v)[1]}, in every plan`);
  },
  /* The Explosive tag: a lift that can be strength or power is treated as power while it is on. */
  explosive(d, el){
    const e = exOf(d.id), on = !e.explosive;
    if (on) e.explosive = true; else delete e.explosive;
    if (on) S.plans.forEach(p => p.blocks.forEach(b => { const x = b.prog && b.prog[e.id]; if (x && x.cat && x.cat !== 'own' && !x.weeks && !x.second) delete x.cat; }));   /* blocks still on defaults follow the power steps */
    dropSpeed(S); cache = new Map(); save();
    el.setAttribute('aria-checked', on); setTimeout(() => { if (S) render(); }, 240);         /* let the switch slide first */
  },
  warmrow(d){
    const it = curWorkout().items[d.i], r = it && it.rows[d.j]; if (!r) return;
    r.warm = !r.warm; if (!r.warm) it.rows[d.j] = retarget(r, byOf(exOf(it.exId)));
    save(); render();
  },
  additem(){ const w = curWorkout(), type = curType(); picker('Add exercise', null, id => { const it = { exId:id, ss:false, rows:[newRow(exOf(id), type)] }; w.items.forEach(x => opened.delete(x)); w.items.push(it); opened.add(it); save(); render(); }, type === 'cardio'); },
  addrow(d){ const it = curWorkout().items[d.i], rows = it.rows, last = rows.length ? { ...rows[rows.length - 1] } : newRow(exOf(it.exId), curType()); rows.push({ ...last, warm:!!d.warm }); save(); render(); },
  rmrow(d){ curWorkout().items[d.i].rows.splice(d.j, 1); save(); render(); },
  /* Swap an exercise for another: its sets, reps and weights stay. In a block, the block's progression for it (every week, and the
     later days) goes with it, so the new exercise follows the same numbers. Cardio and lifts do not share sets, so those start fresh. */
  swapitem(d){
    const w = curWorkout(), it = w && w.items[d.i]; if (!it) return;
    const old = it.exId, oldEx = exOf(old);
    picker(`Swap ${oldEx.name} for`, old, id => {
      if (id === old) return;
      const ex = exOf(id);
      if (isCardio(ex) !== isCardio(oldEx)) it.rows = [newRow(ex, curType())];
      else if (view.name === 'blockedit' && isTimed(ex) === isTimed(oldEx)){
        const { p, b } = blockOfEdit(), wk = workoutById(view.arg.wid);
        if (p && b && b.progress && wk && progresses(wk)){
          const mine = b.prog && b.prog[old], had = b.prog && b.prog[id];
          const elsewhere = p.entries.filter(e => e.blockId === b.id).map(e => workoutById(e.workoutId)).filter(Boolean).some(x => x.items.some(y => y !== it && y.exId === id));
          freezeBlock(p, b);                                   /* sessions already trained keep what they had */
          b.prog = { ...b.prog, [id]:{ ...(mine ? copy(mine) : {}), cat:catIn(S, b, old) } };
          if (had && elsewhere) toast(`${ex.name} is in other sessions of this block too. They follow these sets now.`);
        }
      }
      it.exId = id; dropSpeed(S); swapped.add(it); save(); render();
    });
  },
  rmitem(d){ takeItem(curWorkout().items, +d.i); save(); render(); },
  band(d){ const it = curWorkout().items[d.i]; it.ss = !it.ss; save(); render(); },
  liveband(d){ const it = S.active.items[d.i]; it.ss = !it.ss; save(); render(); },
  delworkout(){ const id = view.arg; ask('Delete this workout?', 'It is also removed from any plan. Your history stays.', 'Delete workout', () => {
    S.workouts = S.workouts.filter(w => w.id !== id);
    S.plans.forEach(p => { p.entries.filter(e => e.workoutId === id).forEach(e => Object.keys(p.overrides).forEach(k => { if (k.startsWith(e.id + '|')) delete p.overrides[k]; })); p.entries = p.entries.filter(e => e.workoutId !== id); });
    save(); back(); }); },

  addset(d){ const it = S.active.items[d.i], s = it.sets, p = s[s.length - 1]; s.push(blank(exOf(it.exId), { t: p && !p.warm && p.t ? { ...p.t } : undefined })); liveFlash = [{ k:liveKey(it), j:s.length - 1, cls:'arrive' }]; save(); render(); },
  done(d){
    const item = sessionOf(d.sid).items[d.i], x = item.sets[d.j], ex = exOf(item.exId);
    const before = d.sid === 'active' && !x.done ? prSnap([item.exId]) : null;
    if (!x.done){
      const err = fillSet(item, +d.j, d.sid === 'active');      /* anything left empty counts as the prescribed value */
      if (err) return toast(err);
      if (!isCardio(ex) && ex.bw && !set_().bodyweight) toast('Add your weight under Progress, Measurements for a better max.');
    }
    x.done = !x.done; save();
    if (d.sid === 'active' && view.name === 'live'){ liveTicked(+d.i, +d.j, x.done); if (before) prCheck(before); return; }
    render();
  },
  setmenu(d){
    const x = sessionOf(d.sid).items[d.i].sets[d.j];
    sheet(`<h2>Set options</h2><button class="btn wide" data-act="togglewarm" data-sid="${d.sid}" data-i="${d.i}" data-j="${d.j}">${x.warm ? 'Make it a working set' : 'Mark as warm-up'}</button>${!isPower(exOf(sessionOf(d.sid).items[d.i].exId)) ? '' : `<button class="btn wide" data-act="attach" data-sid="${d.sid}" data-i="${d.i}" data-j="${d.j}">Bar speed from video</button>`}<button class="btn wide bad" data-act="rmset" data-sid="${d.sid}" data-i="${d.i}" data-j="${d.j}">Delete set</button><button class="btn wide" data-act="close">Cancel</button>`);
  },
  togglewarm(d){ const x = sessionOf(d.sid).items[d.i].sets[d.j]; x.warm = !x.warm; save(); closeSheet(); render(); },
  rmset(d){ sessionOf(d.sid).items[d.i].sets.splice(d.j, 1); save(); closeSheet(); render(); },
  addex(){ picker('Add exercise', null, id => { const ex = exOf(id), sets = Array.from({ length:isCardio(ex) ? 1 : 3 }, () => blank(ex)); const it = { exId:id, ss:false, sets }; livePrep(1, false); S.active.items.push(it); S.active.at = liveKey(it); save(); render(); }, S.active.type === 'cardio'); },
  sub(d){
    const i = +d.i, old = S.active.items[i];
    picker(`Swap ${exOf(old.exId).name}`, old.exId, id => {
      /* Sets already done stay on the old exercise; the rest move over, keeping reps and effort. */
      const done = old.sets.filter(x => x.done);
      const ex = exOf(id), sameKind = isCardio(ex) === isCardio(exOf(old.exId));
      let rest = old.sets.filter(x => !x.done).map(x => !sameKind ? blank(ex) : isCardio(ex) ? { ...x } : { ...x, w:'', t: x.t && x.t.mode === 'wt' ? { reps:x.t.reps, repsHi:x.t.repsHi, mode:'none', val:'' } : x.t });
      if (!rest.length) rest = [blank(ex)];
      const next = { exId:id, ss:done.length ? false : old.ss, sets:rest };
      livePrep(1, true);
      if (done.length){ old.sets = done; S.active.items.splice(i + 1, 0, next); } else S.active.items[i] = next;
      S.active.at = liveKey(next); save(); render();
    });
  },
  rmex(d){ const it = S.active.items[d.i], go_ = () => { takeItem(S.active.items, +d.i); save(); render(); }; it.sets.some(x => x.done) ? ask('Remove exercise?', 'The sets you logged for it today are deleted.', 'Remove exercise', go_) : go_(); },
  discard(){ ask('Cancel workout?', 'Nothing from this workout is saved.', 'Cancel workout', () => { S.active = null; save(); tab('train'); }, true, 'Keep going'); },
  finish,
  pick(d){ const f = sheetCtx.fn; closeSheet(); f(d.id); },
  newlift(d){
    sheet(`<h2>New exercise</h2><label class="field"><span>Name</span><input id="xn" value="${esc(d.n || '')}" autocomplete="off" autocapitalize="sentences"></label>
      <label class="field"><span>Equipment</span><select id="xe">${options(EQUIP, 'barbell')}</select></label>
      <p class="mute">Which muscles does it work? Tap once for main, twice for helping, a third time to clear.</p>
      <div class="chips" id="xm">${MUSCLES.map(([k, l]) => `<button data-act="xmus" data-k="${k}" data-w="0" aria-pressed="false">${l}</button>`).join('')}</div>
      <button class="btn pri wide" data-act="savelift">Add exercise</button><button class="btn wide" data-act="close">Cancel</button>`, { fn:sheetCtx.fn });
  },
  xmus(d, el){ const w = el.dataset.w === '0' ? '1' : el.dataset.w === '1' ? '0.5' : '0'; el.dataset.w = w; el.setAttribute('aria-pressed', w === '1'); },
  savelift(){
    const name = capFirst($('#xn').value.trim()), eq = $('#xe').value, m = {};
    document.querySelectorAll('#xm button').forEach(b => { if (+b.dataset.w) m[b.dataset.k] = +b.dataset.w; });
    if (!name) return toast('Give it a name.');
    if (eq !== 'cardio' && !Object.keys(m).length) return toast('Pick at least one muscle it works.');
    let e = S.exercises.find(x => x.name.toLowerCase() === name.toLowerCase());
    if (!e){ e = { id:'c_' + uid(), name, eq, m:eq === 'cardio' ? {} : m, bw:eq === 'bodyweight' }; S.exercises.push(e); cache.clear(); save(); }
    const f = sheetCtx.fn; closeSheet(); f(e.id);
  },
  delsession(d){ ask('Delete this workout?', 'It is removed from your history and your maxes are recalculated. This cannot be undone.', 'Delete workout', () => { S.sessions = S.sessions.filter(s => s.id !== d.id); save(); back(); }); },
  setmax(d){
    sheet(`<h2>Set max</h2><p class="mute">The estimate restarts from this number and keeps adjusting from your next sets.</p><label class="field"><span>${exOf(d.id).bw ? 'Total load including bodyweight' : '1 rep max'}, ${u()}</span><input id="mv" inputmode="decimal"></label><button class="btn pri wide" data-act="savemax" data-id="${esc(d.id)}">Save max</button><button class="btn wide" data-act="close">Cancel</button>`);
  },
  savemax(d){ const v = parseFloat($('#mv').value.replace(',', '.')); if (!(v > 0)) return toast('Enter a number above zero.'); S.maxes.push({ exId:d.id, date:S.active ? S.active.start - 1 : Date.now(), value:v });   /* mid-workout, today's sets build on it */ save(); closeSheet(); render(); },
  newex(){ sheetCtx = { fn:id => go('exercise', id) }; ACT.newlift({ n:view.q || '' }); },
  delex(d){
    if (allSessions().some(s => s.items.some(i => i.exId === d.id))) return toast('This exercise is in your history, so it stays.');
    ask('Delete this exercise?', 'It is also removed from your workouts.', 'Delete exercise', () => { S.exercises = S.exercises.filter(e => e.id !== d.id); S.workouts.forEach(w => w.items = w.items.filter(i => i.exId !== d.id)); save(); back(); });
  }
};

/* ---------- events ---------- */
document.addEventListener('click', ev => {
  const el = ev.target.closest('[data-act]');
  if (!el || el.disabled) return;
  if (!S && !['forgot','close','ok','shade','gatesync','gatenew','gatelocal','gatemake','gatebar'].includes(el.dataset.act)) return;
  const fn = ACT[el.dataset.act];
  if (fn) fn(el.dataset, el, ev);
});
document.addEventListener('submit', ev => { ev.preventDefault(); const f = FORMS[ev.target.id]; if (f) f(); });

const toNum = v => { const n = parseFloat(String(v).replace(',', '.')); return isFinite(n) && n >= 0 ? n : ''; };
function onEdit(el, committed){
  const d = el.dataset;
  if (el.id === 'lq') return $('#lifts').innerHTML = liftList(el.value);
  if (el.id === 'q'){ $('#picks').innerHTML = pickList(el.value); return $('#newrow').innerHTML = newExRow(el.value); }
  if (!S) return;
  if (d.fl){
    if ($('#picks') && sheetCtx){ sheetCtx.f[d.fl] = el.value; return $('#picks').innerHTML = pickList($('#q').value); }
    view.f = { ...view.f, [d.fl]:el.value }; return $('#exlist').innerHTML = exList(view.q || '');
  }
  if (el.id === 'exq'){ view.q = el.value; return $('#exlist').innerHTML = exList(el.value); }
  if (d.f){                                   /* a logged or live set */
    const x = sessionOf(d.sid).items[d.i].sets[d.j];
    x[d.f] = d.f === 'rpe' ? (el.value === '' ? null : +el.value) : toNum(el.value);
    if (x.done && (x.min !== undefined ? x.min === '' : (x.w === '' && !isTimed(exOf(sessionOf(d.sid).items[d.i].exId))) || x.r === '')) { if (committed){ x.done = false; save(); render(); } return; }
    save(); if (committed) refresh();
    if (d.sid === 'active') liveTyped();
  } else if (d.g){                            /* a block's progression */
    progEdit(el, committed);
  } else if (d.pw){                           /* one week of it, edited in the workout */
    weekEdit(el, committed);
  } else if (d.w){                            /* workout editor */
    const w = curWorkout();
    if (d.w === 'name' || d.w === 'type') w[d.w] = el.value;
    else if (d.w === 'deload') w.deload = el.checked;
    else {
      const it = w.items[d.i], r = it.rows[d.j];
      r[d.w] = d.w === 'warm' ? el.checked : d.w === 'mode' ? el.value : toNum(el.value);
      if (d.w === 'mode' || d.w === 'val') delete r.valHi;
      if (d.w === 'reps') r.repsHi = ''; if (d.w === 'sets') r.setsHi = '';           /* typing a number replaces any older range */
      if (d.w === 'mode'){ r.val = r.mode === 'rpe' ? 8 : r.mode === 'pct' ? 75 : r.mode === 'speed' ? 60 : ''; if (r.mode === 'speed') r.speed = .75; if (committed){ save(); render(); } }
      if (d.w === 'val' && el.value === '') r.val = '';
      const out = $(`#calc${d.i}-${d.j}`); if (out){ cache = new Map(); out.textContent = calcText(exOf(it.exId), r) || '–'; }
    }
    save();
  } else if (d.x && committed){               /* exercise settings */
    const e = exOf(d.id);
    if (d.x === 'note'){ const t = el.value.trim(); if (t) e.note = t; else delete e.note; return save(); }
    if (d.x === 'rest' || d.x === 'bar'){ const n = toNum(el.value); if (n > 0) e[d.x] = d.x === 'rest' ? Math.min(1800, Math.max(5, Math.round(n))) : n; else delete e[d.x]; return save(); }
    if (d.x === 'm'){ if (+el.value) e.m[d.k] = +el.value; else delete e.m[d.k]; }
    else if (d.x === 'eq'){ e.eq = el.value; cache.clear(); save(); return render(); }          /* the screen changes with the type */
    else if (d.x === 'bw') e.bw = el.checked;
    else if (d.x === 'by'){ if (el.value) e.by = el.value; else delete e.by; applyBy(S, e.id, e.by); }
    else { const n = toNum(el.value); if (n > 0) e.inc = n; else delete e.inc; }
    save();
  } else if (d.s && committed){
    const s = set_(), k = d.s;
    if (k === 'rest' && S.active) S.active.rest = null;
    if (k === 'unit') convertUnit(el.value);
    else if (k === 'effort' || k === 'rest') s[k] = el.value;
    else if (k === 'restLen'){ const n = toNum(el.value); if (n > 0) s.restLen = Math.min(1800, Math.max(5, Math.round(n))); else delete s.restLen; }
    else { const n = toNum(el.value); if (k === 'bodyweight') s.bodyweight = n > 0 ? n : null; else if (n !== '' && (n > 0 || k === 'low')) s[k] = n; if (s.high <= s.low) s.high = s.low + 1; }
    save(); render();
  }
}
/* Number boxes trimmed as you type, before the value is saved; a comma is read as the decimal point.
   Weights take at most 4 digits before the point and 2 after (9999.99): set weights, fixed weights in plans, a max typed by hand, bodyweight.
   Bar speeds take 2 and 2 (99.99 m/s): the speed logged on a set and the slowest speed in a plan.
   Reps (and the seconds of a timed hold, which share the box) take 3 and 2 (999.99), logged or planned. */
const CAPS = [['input[data-f="w"], input[data-cap="wt"], #mv, #b_weight', 4], ['input[data-f="v"], input[data-cap="v"]', 2], ['input[data-f="r"], input[data-cap="r"]', 3]];
function capNum(v, ints){
  let s = String(v).replace(/,/g, '.').replace(/[^0-9.]/g, '');
  const dot = s.indexOf('.');
  if (dot < 0) return s.slice(0, ints);
  return s.slice(0, dot).slice(0, ints) + '.' + s.slice(dot + 1).replace(/\./g, '').slice(0, 2);
}
document.addEventListener('input', ev => {
  const el = ev.target, cap = el.matches && CAPS.find(([sel]) => el.matches(sel));
  if (!cap) return;
  const v = capNum(el.value, cap[1]);
  if (v !== el.value){ el.value = v; try { el.setSelectionRange(v.length, v.length); } catch (e) {} }
}, true);
document.addEventListener('input', ev => { if (ev.target.type !== 'file') onEdit(ev.target, false); });
document.addEventListener('change', ev => { if (ev.target.id === 'q' || ev.target.id === 'exq') return;   /* redrawing here would swallow the tap on a result */
  if (ev.target.id === 'restore'){ const f = ev.target.files[0]; if (f) pickBackup(f); return; }
  if (ev.target.id === 'azfile'){ const f = ev.target.files && ev.target.files[0]; ev.target.value = ''; if (f) azOpen(f); return; }
  onEdit(ev.target, true); });

document.addEventListener('visibilitychange', () => {
  if (document.hidden){ hiddenAt = Date.now(); if (S) flush(); }
  else if (S && hiddenAt && Date.now() - hiddenAt > set_().lockMin * 60000) gate();
  else if (S && S.sync && Date.now() - (S.sync.at || 0) > 15000) syncNow(true);
});
setInterval(() => { const el = $('#bandtime'); if (el && S && S.active) el.textContent = clock(Date.now() - S.active.start); }, 1000);

/* Keeping the installed app current. A phone app is resumed, not reloaded, so the app asks for a new version each time it comes
   back to the front, and says so when one has arrived. Reloading asks for the password again, so it waits for a tap. */
function updateReady(){
  const el = $('#update'); if (!el || el.firstChild) return;
  el.innerHTML = '<span>A new version is ready.</span><button data-act="reload">Reload</button>';
}
ACT.reload = () => { (S ? flush() : Promise.resolve()).then(() => location.reload(), () => location.reload()); };
if ('serviceWorker' in navigator && !inArtifact && window.isSecureContext && location.protocol.startsWith('http')){
  const had = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('sw.js').then(reg => {
    const check = () => reg.update().catch(() => {});
    document.addEventListener('visibilitychange', () => { if (!document.hidden) check(); });
    setInterval(check, 30 * 60000);
    if (had) navigator.serviceWorker.addEventListener('controllerchange', updateReady);
  }).catch(() => {});
}
