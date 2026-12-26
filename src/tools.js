/* ---------- tools for the lift: rest timer, plates and warm-ups, exercise notes ----------
   and what comes after it: the month's recap and the spreadsheet of every set. */

/* ---- resting: off until it is turned on in Settings ----
   Ticking a set starts the rest by itself, as long as that kind of set needs (the time set on the exercise, else the one in Settings, else restSeconds in core.js).
   In a superset it starts once every partner has had its set. It lives on the workout, so locking or reloading does not lose it. */
let restSeen = 0, restRang = 0, restCtx = null;
const restMode = () => set_().rest || 'off';
const restLeft = r => Math.ceil((r.at + r.len * 1000 - Date.now()) / 1000);
const doneSets = it => it.sets.filter(x => x.done).length;
function restStart(i){
  const a = S.active, items = a.items, g = liveGroups(items).find(q => q.includes(i));
  a.rest = null;
  if (restMode() === 'off' || items.every(itemOver) || g.some(m => !itemOver(items[m]) && doneSets(items[m]) < doneSets(items[i]))) return save();
  const len = Math.max(...g.map(m => { const it = items[m], x = it.sets.filter(q => q.done).pop(); const ex = exOf(it.exId), own = !+ex.rest && !isCardio(ex) && x && !x.warm && +set_().restLen; return x ? own || restSeconds(ex, x, isPower(ex)) : 0; }));
  if (len) a.rest = { at:Date.now(), len };
  if (restMode() === 'sound') try {              /* a phone only allows sound that a tap has set up, so it is readied on the tick; it plays over music rather than stopping it */
    if (navigator.audioSession) navigator.audioSession.type = 'ambient';
    restCtx = restCtx || new (window.AudioContext || window.webkitAudioContext)(); if (restCtx.state !== 'running') restCtx.resume().catch(() => {});
  } catch (e) {}
  save();
}
function restRing(){
  if (navigator.vibrate) try { navigator.vibrate([120, 80, 120]); } catch (e) {}
  if (restMode() !== 'sound' || !restCtx) return;
  try { [0, .22].forEach((d, k) => { const t = restCtx.currentTime + d, o = restCtx.createOscillator(), v = restCtx.createGain(); o.frequency.value = k ? 1175 : 880; v.gain.setValueAtTime(0, t); v.gain.linearRampToValueAtTime(.35, t + .015); v.gain.exponentialRampToValueAtTime(.001, t + .2); o.connect(v).connect(restCtx.destination); o.start(t); o.stop(t + .22); }); } catch (e) {}
}
function restBar(){
  const r = S.active.rest; if (!r) return '';
  const left = restLeft(r), fresh_ = restSeen !== r.at; restSeen = r.at;
  return `<div class="lvrest${fresh_ ? ' in' : ''}${left <= 0 ? ' go' : ''}" role="group" aria-label="Rest timer"><i style="transform:scaleX(${Math.max(0, Math.min(1, left / r.len))})"></i><span class="k">${left > 0 ? 'Rest' : 'Next set'}</span><b class="num" id="resttime" role="timer">${left > 0 ? clock(left * 1000) : 'Go'}</b><button data-act="restadd" data-n="-15" aria-label="15 seconds less">−15</button><button data-act="restadd" data-n="15" aria-label="15 seconds more">+15</button><button data-act="restskip" aria-label="End the rest">End</button></div>`;
}
function restEnd(){
  if (S.active) S.active.rest = null; save();
  const el = $('#app .lvrest'); if (!el) return;
  el.style.height = el.offsetHeight + 'px'; el.getBoundingClientRect(); el.classList.add('out'); el.style.height = '0';
  setTimeout(() => el.remove(), 300);
}
function restTick(){
  const r = S && S.active && S.active.rest; if (!r) return;
  const left = restLeft(r), el = $('#app .lvrest');
  if (left <= 0 && restRang !== r.at){ restRang = r.at; if (left > -3) restRing(); }
  if (left <= -4) restEnd();
  else if (el){
    const t = left > 0 ? clock(left * 1000) : 'Go', b = el.querySelector('b');
    if (b.textContent !== t) b.textContent = t;
    if (left <= 0 && !el.classList.contains('go')){ el.classList.add('go'); el.querySelector('.k').textContent = 'Next set'; }
    el.querySelector('i').style.transform = `scaleX(${Math.max(0, Math.min(1, left / r.len))})`;
  }
  const sm = $('#livebar small'); if (sm && S.active){ const line = bandLine(S.active); if (sm.textContent !== line) sm.textContent = line; }
}
setInterval(restTick, 250);

/* The screen stays on while a lift is open; it may turn off again anywhere else. */
let wake = null, wakeBusy = false;
async function wakeKeep(){
  const want = () => !!$('#app .lv') && !document.hidden;
  if (!want()){ if (wake){ wake.release().catch(() => {}); wake = null; } return; }
  if (wake || wakeBusy || !navigator.wakeLock) return;
  wakeBusy = true;
  try { const w = await navigator.wakeLock.request('screen'); w.addEventListener('release', () => { if (wake === w) wake = null; }); wake = w; } catch (e) {}
  wakeBusy = false; if (!want()) wakeKeep();
}
document.addEventListener('visibilitychange', wakeKeep);
document.addEventListener('pointerdown', () => { if (S && S.active && !wake) wakeKeep(); });

/* ---- plates and warm-ups: opened by tapping the big weight, never on screen by themselves ---- */
const barOf = ex => +ex.bar || +set_().bar || 0;
/* The working set the weights are for: the next one to do, else the last. */
function weighed(it){
  const ex = exOf(it.exId); if (isCardio(ex) || isTimed(ex) || ex.bw) return null;
  let j = it.sets.findIndex(x => !x.done && !x.warm); if (j < 0) j = it.sets.findIndex(x => !x.done); if (j < 0) return null;
  const x = it.sets[j], w = +(x.w !== '' ? x.w : suggest(it, j).w); if (!(w > 0)) return null;
  const warm = warmupSets(ex, w, barOf(ex), incOf(ex)), bar = ex.eq === 'barbell';
  return bar || warm.length ? { ex, w, warm, bar } : null;
}
const sideText = (w, b) => { const p = plateSplit(w, b, u()); return p.side.length ? p.side.map(fmt).join(' + ') + ' a side' : 'Empty bar'; };
function barPic(side){
  const top = u() === 'kg' ? 25 : 45;
  return `<div class="wbar" role="img" aria-label="${side.length ? `On each side: ${side.map(fmt).join(', ')} ${u()}` : 'Empty bar'}"><i class="shaft"></i>${side.map((p, k) => `<span class="${p >= top * .75 ? 'a' : p >= top * .2 ? 'b' : 'c'}" style="height:${Math.round(44 + 62 * Math.sqrt(p / top))}px;--d:${k * 60}ms">${fmt(p)}</span>`).join('')}<i class="tip"></i></div>`;
}
Object.assign(ACT, {
  restadd(d){ const r = S.active && S.active.rest; if (!r) return; const left = Math.max(0, restLeft(r)); r.len += (left ? 0 : (Date.now() - r.at) / 1000 - r.len) + +d.n; if (restLeft(r) <= 0) return restEnd(); restRang = 0; save(); const el = $('#app .lvrest'); if (el){ el.classList.remove('go'); el.querySelector('.k').textContent = 'Rest'; } restTick(); },
  restskip: restEnd,
  livewt(){
    const i = liveCur(), it = S.active.items[i], q = it && weighed(it); if (!q) return;
    const b = barOf(q.ex), p = q.bar ? plateSplit(q.w, b, u()) : null, can = q.warm.length && !it.sets.some(x => x.warm || x.done);
    sheet(`<h2>${fmt(q.w)} ${u()}</h2>${p ? `${barPic(p.side)}<p class="mute wnote">Each side of a ${fmt(b)} ${u()} bar${p.exact ? '' : q.w < b ? '. The bar alone is heavier than this' : `. The closest your plates make is ${fmt(p.total)} ${u()}`}</p>` : ''}
      ${q.warm.length ? `<h3>Warm-up</h3><div class="list wlist">${q.warm.map(x => `<div class="item"><span class="grow num">${fmt(x.w)} × ${x.r}</span>${q.bar ? `<span class="mute">${sideText(x.w, b)}</span>` : ''}</div>`).join('')}</div>` : ''}
      ${can ? '<button class="btn pri wide" data-act="addwarm">Add warm-up sets</button>' : ''}<button class="btn wide" data-act="close">Close</button>`);
  },
  addwarm(){
    const it = S.active.items[liveCur()], q = it && weighed(it); closeSheet(); if (!q || it.sets.some(x => x.warm || x.done)) return;
    it.sets.unshift(...q.warm.map(x => blank(q.ex, { w:x.w, r:x.r, warm:true })));
    liveFlash = q.warm.map((x, j) => ({ k:liveKey(it), j, cls:'arrive', d:j * 60 })); save(); render();
  },
  /* A note kept on the exercise itself, so it is there every time that lift comes up. */
  note(d){
    const id = d.id || exOf(S.active.items[d.i].exId).id, ex = exOf(id);
    sheet(`<h2>${esc(ex.name)}</h2><label class="field"><span>Note, shown each time you do this exercise</span><textarea id="nt" rows="4" maxlength="400" placeholder="Seat 4, narrow grip">${esc(ex.note || '')}</textarea></label><button class="btn pri wide" data-act="savenote" data-id="${esc(id)}">Save</button><button class="btn wide" data-act="close">Cancel</button>`);
  },
  savenote(d){ const ex = exOf(d.id), t = $('#nt').value.trim(); if (t) ex.note = t; else delete ex.note; save(); closeSheet(); render(); }
});

/* ---- files out: the share sheet on a phone, a download elsewhere ---- */
async function shareFile(file){
  if (navigator.canShare && navigator.canShare({ files:[file] })) try { await navigator.share({ files:[file] }); return 'shared'; } catch (e) { if (e.name === 'AbortError') return ''; }   /* if sharing fails, save it instead */
  const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = file.name; a.style.display = 'none'; document.body.appendChild(a); a.click();
  setTimeout(() => { a.remove(); URL.revokeObjectURL(a.href); }, 10000);
  return 'saved';
}
ACT.csv = async () => {
  if (!S.sessions.length) return toast('Finish a workout first.');
  const name = `BarPath sets ${isoOf(new Date())}.csv`, data = csvText(exMap(), S.sessions, u());
  try {
    if (inArtifact){ const d = await window.claude.use('downloads'); if (!d) return toast('This preview cannot save files.'); await d.save({ filename:name, data }); }
    else if (await shareFile(new File([data], name, { type:'text/csv' })) !== 'saved') return;
    toast('Spreadsheet saved.');
  } catch (e) { toast('Could not make the spreadsheet. Try again.'); }
};

/* ---- the month ---- */
const monthAt = (key, n = 0) => { const [y, m] = key.split('-').map(Number); return new Date(y, m - 1 + n, 1); };
const monthKey = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
const monthName = (d, year) => d.toLocaleDateString(undefined, year ? { month:'long', year:'numeric' } : { month:'long' });
function monthFacts(key){
  const by = exMap(), from = +monthAt(key), to = +monthAt(key, 1), now = Date.now(), open = now < to, before = +monthAt(key, -1);
  const cur = periodStats(by, S.sessions, from, to), was = periodStats(by, S.sessions, before, open ? Math.min(from, before + now - from) : from);          /* a month still running is held against the same days of the last one */
  const ups = [...new Set(cur.list.flatMap(s => s.items.map(i => i.exId)))].map(id => {
    const ex = exOf(id); if (isCardio(ex) || isTimed(ex)) return null;
    const pts = trend(id).points.filter(p => p.t < to && p.max), old = pts.filter(p => p.t < from).pop() || pts[0], end = pts[pts.length - 1];
    return old ? { id, now:end.max, up:Math.round(end.max) - Math.round(old.max) } : null;
  }).filter(x => x && x.up > 0).sort((a, b) => b.up - a.up);
  const m = muscleScores(by, cur.list, 0, Infinity).total, n = {};
  cur.list.forEach(s => s.items.forEach(i => { const k = moveType(by[i.exId] || {}); n[k] = (n[k] || 0) + i.sets.filter(x => x.done).length; }));
  return { ...cur, was, open, ups, muscles:MUSCLES.map(([k, l]) => [l, m[k]]).filter(x => x[1] >= .05).sort((a, b) => b[1] - a[1]).slice(0, 5), moves:MOVES.filter(k => n[k]).map(k => [k, n[k]]) };
}
function monthCard(){
  const last = S.sessions[S.sessions.length - 1]; if (!last) return '';
  const key = monthKey(new Date(last.start)), p = periodStats(exMap(), S.sessions, +monthAt(key), +monthAt(key, 1));
  return `<button class="card mcard" data-act="recap" data-k="${key}"><span class="grow"><b>${monthName(monthAt(key))}</b><span class="mute">${p.n} ${p.n === 1 ? 'workout' : 'workouts'}, ${span_(p.min)}</span></span>${lvIcon('right')}</button>`;
}
SCREENS.recap = key => {
  const at = monthAt(key), f = monthFacts(key), prev = monthName(monthAt(key, -1)), first = S.sessions.length ? monthKey(new Date(S.sessions[0].start)) : key;
  const stat = (l, v, now, was, say) => { const d = now - was; return `<div class="card"><span class="mute">${l}</span><b class="num">${v}</b>${f.was.n ? `<small class="${d > 0 ? 'up' : ''}">${d ? `${d > 0 ? '+' : '−'}${say(Math.abs(d))}` : 'Same'}</small>` : ''}</div>`; };
  let h = head(monthName(at, at.getFullYear() !== new Date().getFullYear()), f.n ? `<button class="btn mshare" data-act="recapshare" data-k="${key}" aria-label="Share" title="Share">${FIN_SHARE}</button>` : '');
  h += `<div class="mnav"><button class="lvnav" data-act="recapgo" data-k="${monthKey(monthAt(key, -1))}" aria-label="Month before" ${key <= first ? 'disabled' : ''}>${lvIcon('left')}</button><span class="mute">${f.was.n ? `Compared with ${f.open ? 'the same days of ' : ''}${prev}` : ''}</span><button class="lvnav" data-act="recapgo" data-k="${monthKey(monthAt(key, 1))}" aria-label="Month after" ${key >= monthKey(new Date()) ? 'disabled' : ''}>${lvIcon('right')}</button></div>
    <div class="stats msum">${stat('Workouts', f.n, f.n, f.was.n, String)}${stat('Time', span_(f.min), f.min, f.was.min, span_)}${stat('Volume', `${big(f.vol)} ${u()}`, Math.round(f.vol), Math.round(f.was.vol), v => `${big(v)} ${u()}`)}${stat('Working sets', f.sets, f.sets, f.was.sets, String)}</div>`;
  const days = new Map(); f.list.forEach(s => days.set(new Date(s.start).getDate(), s));
  const len = new Date(at.getFullYear(), at.getMonth() + 1, 0).getDate(), pad = (at.getDay() + 6) % 7, now = new Date(), today_ = monthKey(now) === key ? now.getDate() : 0;
  h += `<div class="card mcal">${['M','T','W','T','F','S','S'].map(d => `<span class="mute" aria-hidden="true">${d}</span>`).join('')}${'<span></span>'.repeat(pad)}${Array.from({ length:len }, (_, i) => { const s = days.get(i + 1), t = i + 1 === today_ ? ' today' : ''; return s ? `<button class="num on${t}" data-act="hist" data-id="${s.id}" aria-label="${i + 1}, ${esc(s.name)}">${i + 1}</button>` : `<span class="num${t}">${i + 1}</span>`; }).join('')}</div>`;
  if (f.ups.length) h += `<h2>Maxes up</h2><div class="list">${f.ups.slice(0, 5).map(x => `<button class="item" data-act="exercise" data-id="${esc(x.id)}"><span class="grow"><b>${esc(exOf(x.id).name)}</b></span><span class="fx up">+${x.up}</span><span class="num">${whole(x.now)} ${u()}</span></button>`).join('')}</div>`;
  if (f.muscles.length) h += `<h2>Most trained</h2><div class="list">${f.muscles.map(([l, v]) => `<div class="m"><span class="lab"><span>${l}</span><span class="num">${v.toFixed(1)}</span></span><span class="track" style="display:block"><span class="fill in" style="width:${v / f.muscles[0][1] * 100}%"></span></span></div>`).join('')}</div>`;
  return h;
};
Object.assign(ACT, {
  recap(d){ go('recap', d.k); },
  recapgo(d){ view.arg = d.k; render(); },
  async recapshare(d, el){
    if (el.disabled) return; el.disabled = true;
    try {
      const f = monthFacts(d.k), at = monthAt(d.k), vol = Math.round(f.vol), did = `${f.n} ${f.n === 1 ? 'workout' : 'workouts'}`;
      const file = new File([await finCard({ cheer:monthName(at), name:String(at.getFullYear()), words:vol ? [big(vol), u()] : did.split(' '), facts:[vol ? did : '', span_(f.min), `${f.sets} ${f.sets === 1 ? 'set' : 'sets'}`].filter(Boolean),
        muscles:f.muscles, moves:f.moves, records:f.ups.slice(0, 3).map(x => [exOf(x.id).name, `Up ${x.up} ${u()}`, `${whole(x.now)} ${u()}`]), count:f.ups.length, noun:'max', plates:finBar(finTier(Math.round(vol / Math.max(1, f.n)), u())).plates })], `BarPath ${monthName(at, true)}.png`, { type:'image/png' });
      if (await shareFile(file) === 'saved') toast('Picture saved.');
    } catch (e) { toast('Sharing failed. Try again.'); }
    finally { el.disabled = false; }
  }
});
