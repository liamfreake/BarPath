
/* ---------- the workout in progress: one exercise at a time ----------
   At the top, the lift's name and its running time, and under them a progress bar with a slit where each exercise group
   starts (a superset is one group). Below that, the exercise being done now, its next set in large type, and its sets low
   on the screen where a thumb reaches. At the bottom: Skip, Replace and Complete all sets.
   Move between exercises by swiping sideways, tapping the bar, the arrows by the exercise, or the arrow keys.
   Ticking the last set of an exercise moves on by itself; in a superset each set hands over to the partner. */

const LIVE_ICON = {
  down:'<path d="M6 9l6 6 6-6"/>',
  more:'<circle cx="5" cy="12" r="1.6" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.6" fill="currentColor" stroke="none"/><circle cx="19" cy="12" r="1.6" fill="currentColor" stroke="none"/>',
  left:'<path d="M15 5l-7 7 7 7"/>', right:'<path d="M9 5l7 7-7 7"/>',
  skip:'<path d="M5 5.5l9 6.5-9 6.5z"/><path d="M18.5 5.5v13"/>',
  undo:'<path d="M9 7L4.5 11.5 9 16"/><path d="M5 11.5h9.5a5 5 0 0 1 0 10H11"/>',
  swap:'<path d="M7 3.5L3.5 7 7 10.5"/><path d="M3.5 7H17"/><path d="M17 13.5l3.5 3.5-3.5 3.5"/><path d="M20.5 17H7"/>',
  all:'<path d="M2.5 12.5l4 4L15 8"/><path d="M11.5 15.5l1 1L21 8"/>',
  flag:'<path d="M5 21V4"/><path d="M5 4.5h11l-2.5 4 2.5 4H5"/>',
  plus:'<path d="M12 5v14M5 12h14"/>',
  tick:'<path class="tk" d="M5 12.5l4.5 4.5L19 7.5"/>'
};
const lvIcon = (k, w = 2.2) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${LIVE_ICON[k]}</svg>`;
const lvReduced = matchMedia('(prefers-reduced-motion: reduce)');

/* Each exercise keeps a key, so the one on screen is still the same after a reorder, a removal or a swap. */
const liveKey = it => it.k || (it.k = uid());
const itemDone = it => it.sets.length > 0 && it.sets.every(x => x.done);
const itemOver = it => !!it.skip || itemDone(it);
function liveGroups(items){ const g = []; items.forEach((it, i) => { if (i && it.ss && g.length) g[g.length - 1].push(i); else g.push([i]); }); return g; }
const groupAt = (groups, i) => groups.findIndex(g => g.includes(i));
function liveCur(){
  const a = S.active, items = a.items;
  if (!items.length) return -1;
  let i = a.at ? items.findIndex(it => it.k === a.at) : -1;
  if (i < 0){ i = items.findIndex(it => !itemOver(it)); if (i < 0) i = 0; a.at = liveKey(items[i]); }
  return i;
}
/* What comes after exercise i: a superset partner with sets still to do, else the next group that has some, else an earlier one. */
function liveNext(i, partnerOnly){
  const items = S.active.items, groups = liveGroups(items), gi = groupAt(groups, i), g = groups[gi];
  const k = g.indexOf(i), mate = [...g.slice(k + 1), ...g.slice(0, k)].find(m => !itemOver(items[m]));
  if (mate != null || partnerOnly) return mate ?? null;
  for (const gg of [...groups.slice(gi + 1), ...groups.slice(0, gi)]){ const m = gg.find(n => !itemOver(items[n])); if (m != null) return m; }
  return null;
}
/* The group before or after the one on screen, at its first exercise with sets left. */
function liveNeighbour(dir){
  const items = S.active.items, groups = liveGroups(items), g = groups[groupAt(groups, liveCur()) + dir];
  if (!g) return null;
  const open = g.find(n => !itemOver(items[n]));
  return open != null ? open : g[0];
}

/* Moving to another exercise: the one on screen slides away and the new one slides in after it (a short glide between superset partners). */
let liveMove = null, liveTimer = 0, liveFlash = [];
function livePrep(dir, small, from = 0){
  const old = $('#app .lvslide');
  if (!old || lvReduced.matches) return;
  const ghost = lvInert(old.cloneNode(true));
  liveMove = { ghost, dir, small, from, top:old.offsetTop, h:old.offsetHeight };
}
function liveGo(i, dir, small, from){
  clearTimeout(liveTimer); liveTimer = 0;
  const items = S.active.items; if (!items[i]) return;
  const groups = liveGroups(items), a = groupAt(groups, liveCur()), b = groupAt(groups, i);
  if (dir == null) dir = b < a || (b === a && i < liveCur()) ? -1 : 1;
  if (small == null) small = a === b;
  livePrep(dir, small, from);
  S.active.at = liveKey(items[i]); save(); render();
}

/* After a set is ticked: hand over to the superset partner, or once this exercise is finished, move on to the next one. */
function liveTicked(i, j, on){
  const items = S.active.items, it = items[i];
  if (on && it.skip){ it.skip = false; save(); }                  /* logging a set brings a skipped exercise back */
  if (on) restStart(i); else S.active.rest = null;
  liveFlash = on ? [{ k:liveKey(it), j, cls:'pop' }] : [];
  if (on && navigator.vibrate) try { navigator.vibrate(itemOver(it) ? [10, 60, 14] : 10); } catch (e) {}     /* a light tap; a double one when the exercise is finished */
  render();
  clearTimeout(liveTimer); liveTimer = 0;
  if (!on) return;
  const mate = liveNext(i, true);
  if (mate != null){ liveLater(() => liveGo(mate, mate > i ? 1 : -1, true), 560); return; }
  if (!itemOver(it)) return;
  const n = liveNext(i);
  if (n != null) liveLater(() => liveGo(n), 800);
}
/* An automatic move to come; remembered so a new-max pop-up can hold it until it is closed. */
let liveLaterFn = null;
function liveLater(fn, ms){ clearTimeout(liveTimer); liveLaterFn = fn; liveTimer = setTimeout(() => { liveTimer = 0; liveLaterFn = null; fn(); }, ms); }

/* ---------- a new one-rep max ----------
   The estimated max of each lift is taken before a set is ticked and again after; when it goes up (by at least a whole unit)
   a pop-up celebrates it: a burst of confetti, a medal that pops in, and the number counting up from the old max to the new one. */
function prSnap(ids){
  cache = new Map();
  const out = new Map();
  ids.forEach(id => { const ex = exOf(id); if (!isCardio(ex) && !isTimed(ex) && !out.has(id)) out.set(id, maxOf(id)); });
  return out;
}
function prCheck(before){
  cache = new Map();
  const ups = [...before].map(([id, old]) => ({ id, old, now:maxOf(id) })).filter(p => p.old != null && p.now != null && Math.round(p.now) > Math.round(p.old));
  if (!ups.length) return;
  const held = liveTimer ? liveLaterFn : null;            /* wait for the pop-up before moving on */
  clearTimeout(liveTimer); liveTimer = 0; liveLaterFn = null;
  if (navigator.vibrate) try { navigator.vibrate([18, 70, 18, 70, 40]); } catch (e) {}
  const C = ['var(--accent)', 'var(--steel-soft)', 'var(--steel-deep)', 'var(--accent-hi)', '#E8C547'];
  const bits = Array.from({ length:34 }, (_, k) => {
    const a = (k / 34) * Math.PI * 2 + Math.random() * .3, r = 90 + Math.random() * 110;
    return `<i style="--x:${Math.round(Math.cos(a) * r)}px;--y:${Math.round(Math.sin(a) * r * .8 - 40)}px;--r:${Math.round(Math.random() * 720 - 360)}deg;--d:${Math.round(Math.random() * 120)}ms;--c:${C[k % C.length]};${k % 3 ? '' : 'border-radius:50%;'}"></i>`;
  }).join('');
  const one = ups.length === 1, p = ups[0];
  const row = (q, k) => `<li style="--d:${520 + k * 90}ms"><span>${esc(exOf(q.id).name)}</span><b class="num"><span data-pr="${k}">${whole(q.old)}</span> ${u()}</b><em>+${whole(q.now) - whole(q.old)}</em></li>`;
  sheet(`<div class="pr"><div class="prburst" aria-hidden="true">${bits}</div>
    <div class="prmedal" aria-hidden="true"><svg viewBox="0 0 64 64"><circle cx="32" cy="32" r="27"/><path class="st" d="M32 15l5.1 10.4 11.4 1.7-8.3 8.1 2 11.3L32 41.1l-10.2 5.4 2-11.3-8.3-8.1 11.4-1.7z"/></svg></div>
    <span class="prkick">New one-rep max</span>
    ${one ? `<h2>${esc(exOf(p.id).name)}</h2><p class="prbig num"><span data-pr="0">${whole(p.old)}</span><small>${u()}</small></p><p class="prup">+${whole(p.now) - whole(p.old)} ${u()} <span class="mute">from ${whole(p.old)} ${u()}</span></p>`
      : `<h2>${ups.length} lifts went up</h2><ul class="prlist">${ups.map(row).join('')}</ul>`}
    <button class="btn pri wide" data-act="close">Keep going</button></div>`, { onClose:held });
  const shade = $('#sheet .shade'); if (shade) shade.classList.add('prshade');
  const to = ups.map(q => Math.round(q.now)), from = ups.map(q => Math.round(q.old));
  if (lvReduced.matches){ to.forEach((v, k) => { const el = $(`#sheet [data-pr="${k}"]`); if (el) el.textContent = v; }); return; }
  const t0 = performance.now() + 380, len = 900;
  const step = now => {
    const f = Math.max(0, Math.min(1, (now - t0) / len)), e = 1 - Math.pow(1 - f, 3);
    let live = false;
    to.forEach((v, k) => { const el = $(`#sheet [data-pr="${k}"]`); if (el){ live = true; el.textContent = Math.round(from[k] + (v - from[k]) * e); } });
    if (live && f < 1) requestAnimationFrame(step);
    else if (live){ const b = $('#sheet .prbig, #sheet .prlist'); if (b){ b.classList.add('land'); } }
  };
  requestAnimationFrame(step);
}
/* Any other tap or typing stops an automatic move that is about to happen. */
document.addEventListener('pointerdown', ev => { if (liveTimer && !(ev.target.closest && ev.target.closest('.lset .ok'))){ clearTimeout(liveTimer); liveTimer = 0; } }, true);
document.addEventListener('focusin', ev => { if (liveTimer && ev.target.matches && ev.target.matches('input,select')){ clearTimeout(liveTimer); liveTimer = 0; } });

/* Fills a set's empty boxes with what was prescribed. Returns what is still missing, if anything. */
function fillSet(item, j, live){
  const x = item.sets[j], ex = exOf(item.exId);
  if (isCardio(ex)){
    if (x.min === '' && x.t) x.min = x.t.min ?? '';
    if (!(+x.min > 0)) return 'Enter the minutes first.';
    if (live && x.t){
      if (x.dist === '' && x.t.dist !== '' && x.t.dist != null) x.dist = +x.t.dist;
      if (x.rpe == null && x.t.val !== '' && x.t.val != null && isFinite(+x.t.val)) x.rpe = +x.t.val;
    }
    return '';
  }
  if (live){
    const g = suggest(item, j), a = assumedFill(aimed(ex.id, x.t || {}), x.warm);
    if (x.w === '') x.w = g.w === '' ? (isTimed(ex) ? 0 : '') : +g.w;
    if (x.r === '') x.r = g.r !== '' ? +g.r : a.r ?? '';
    if (x.rpe == null && a.rpe != null) x.rpe = a.rpe;
    if ((x.v === '' || x.v == null) && a.v != null) x.v = a.v;
  }
  if (isTimed(ex) && x.w === '') x.w = 0;                      /* a hold with no weight added */
  if (x.w === '' || !(+x.r >= 1)) return isTimed(ex) ? 'Enter the seconds first.' : 'Enter weight and reps first.';
  if (ex.bw && set_().bodyweight) x.bw = set_().bodyweight;
  return '';
}

/* Complete all sets: every open set gets the suggested weight and reps. A lift with no weight to suggest (no max, no history,
   nothing typed) is logged with no weight at RPE 5; that weight is never counted toward a max. Says which set still needs
   something (reps, or minutes for cardio, seconds for a hold) when even that cannot be assumed. */
function fillAllSets(it){
  const ex = exOf(it.exId), lift = !isCardio(ex) && !isTimed(ex);
  const bare = it.sets.map((x, j) => lift && !x.done && x.w === '' && suggest(it, j).w === '');     /* decided before any set is filled */
  for (let j = 0; j < it.sets.length; j++){
    const x = it.sets[j]; if (x.done) continue;
    if (bare[j]){ x.w = 0; if (x.rpe == null) x.rpe = 5; }
    const err = fillSet(it, j, true);
    if (err) return { j, err };
    x.done = true;
  }
  return null;
}

/* ---------- drawing it ---------- */
let liveShown = null, barWas = new Map(), heroWas = '', curGroupWas = '', liveWasAll = false, primWas = '';
/* The whole plan for the exercise, only when its sets differ (otherwise the large numbers already say it). */
function liveRx(it){
  const rows = it.sets.filter(x => x.t && (x.t.reps || x.t.min)).map(x => ({ ...x.t, sets:1, warm:!!x.warm }));
  const text = rows.length ? rxText({ exId:it.exId, rows }) : '';
  return text.includes(';') ? text : '';
}
function liveLast(it){
  const ex = exOf(it.exId), prev = lastSets(it.exId).filter(x => !x.warm).slice(0, 6);
  if (!prev.length) return '';
  const one = x => isCardio(ex) ? `${fmt(+x.min)} min` : isTimed(ex) ? `${+x.w ? fmt(+x.w) + ' ' + u() + ' for ' : ''}${x.r} s` : ex.eq === 'bodyweight' && !+x.w ? `${x.r} reps` : `${fmt(+x.w)} × ${x.r}`;
  return 'Last time: ' + prev.map(one).join(', ');
}
/* The set to do now, in large type. */
function liveNow(it, bump){
  const ex = exOf(it.exId), sets = it.sets;
  if (it.skip) return `<div class="lvnow skip"><span class="k">Skipped</span><b>Not today</b><span class="how">Tap Unskip to bring it back.</span></div>`;
  const j = sets.findIndex(x => !x.done);
  if (j < 0) return `<div class="lvnow fin ${bump ? 'bump' : ''}"><span class="k">All ${sets.length} ${sets.length === 1 ? 'set' : 'sets'} done</span><b>${lvIcon('tick', 3)}Done</b></div>`;
  const x = sets[j], t = x.t || {}, work = sets.filter(s => !s.warm);
  const label = x.warm ? 'Warm-up' : `Set ${work.indexOf(x) + 1} of ${work.length}`;
  let big, how = '';
  if (isCardio(ex)){
    const min = x.min !== '' ? x.min : t.min ?? '', dist = x.dist !== '' && x.dist != null ? x.dist : t.dist ?? '';
    big = `${min !== '' ? fmt(+min) : '-'}<small>min</small>`;
    if (dist !== '' && dist != null) how = `${fmt(+dist)} ${distUnit()}`;
  } else {
    const g = suggest(it, j), w0 = x.w !== '' ? x.w : g.w, w = ex.eq === 'bodyweight' && !+w0 ? '' : w0, r = x.r !== '' ? x.r : g.rp;
    if (isTimed(ex)) big = `${r !== '' && r != null ? esc(r) : '-'}<small>s</small>${+w > 0 ? `<small class="plus">+${fmt(+w)} ${u()}</small>` : ''}`;
    else big = `${w !== '' && w != null ? `${fmt(+w)}<small>${u()}</small><i>×</i>` : ''}${r !== '' && r != null ? esc(r) : '-'}${w === '' || w == null ? '<small>reps</small>' : ''}`;
    if (!isTimed(ex)) how = howText(t).replace(/^ : /, '');
  }
  const tap = weighed(it);              /* tapping the weight shows its plates and a warm-up */
  return `<${tap ? 'button data-act="livewt" aria-haspopup="dialog"' : 'div'} class="lvnow ${bump ? 'bump' : ''}"><span class="k">${label}</span><b>${big}${tap ? '<span class="chev" aria-hidden="true">›</span>' : ''}</b>${how ? `<span class="how">${esc(how)}</span>` : ''}</${tap ? 'button' : 'div'}>`;
}
function liveRows(it, i, arrive){
  const ex = exOf(it.exId), cardio = isCardio(ex), timed = isTimed(ex), k = liveKey(it);
  const now = it.skip ? -1 : it.sets.findIndex(x => !x.done);
  let n = 0;
  const fast = x => speedBox(ex, x), speed = it.sets.some(fast);     /* bar speed gets its own column */
  const head = `<div class="lset head" aria-hidden="true"><span>Set</span><span>${cardio ? 'Min' : timed ? '+' + u() : u()}</span><span>${cardio ? distUnit() : timed ? 'Sec' : 'Reps'}</span><span>${effortName()}</span>${speed ? '<span>m/s</span>' : ''}<span></span></div>`;
  return `<div class="lsets${speed ? ' sp' : ''}">${head}${it.sets.map((x, j) => {
    const g = cardio ? { w:'', rp:'' } : suggest(it, j), at = `data-sid="active" data-i="${i}" data-j="${j}"`, t = x.t || {};
    const num = x.warm ? 'W' : ++n;
    const rp = t.mode === 'rpe' && t.val !== '' && t.val != null ? effortRange(t) : '-';
    const box = (f, label, ph, mode) => `<input ${at} data-f="${f}" inputmode="${mode}" enterkeyhint="done" autocomplete="off" aria-label="Set ${num}, ${label}" value="${esc(x[f])}" placeholder="${esc(ph)}">`;
    const fl = liveFlash.find(f => f.k === k && f.j === j);
    const cls = [x.done && 'done', j === now && 'now', j === now && arrive && 'arrive', x.warm && 'warm', fl && fl.cls].filter(Boolean).join(' ');
    const v = fast(x) ? `<input ${at} data-f="v" inputmode="decimal" enterkeyhint="done" autocomplete="off" aria-label="Set ${num}, bar speed in metres per second${t.mode === 'speed' ? `, ${+t.speed || .75} or faster` : ''}" value="${esc(x.v ?? '')}" placeholder="${speedHint(t)}">` : speed ? '<span></span>' : '';
    return `<div class="swrow" data-del="rmset" ${at}><div class="swbg" aria-hidden="true">${TRASH}</div><div class="lset swfront ${cls}" ${fl && fl.d ? `style="--d:${fl.d}ms"` : ''}>
      <button class="n" data-act="setmenu" ${at} aria-label="Set ${num} options">${num}</button>
      ${cardio ? box('min', 'minutes', t.min ?? '', 'decimal') + box('dist', 'distance', t.dist ?? '', 'decimal') : box('w', timed ? 'added weight' : 'weight', fmtOr(g.w), 'decimal') + box('r', timed ? 'seconds' : 'reps', g.rp ?? '', 'decimal')}
      <select ${at} data-f="rpe" aria-label="Set ${num}, ${effortName()}"><option value="">${rp}</option>${RPES.map(v => `<option value="${v}" ${x.rpe === v ? 'selected' : ''}>${effortLabel(v)}</option>`).join('')}</select>
      ${v}<button class="ok" data-act="done" ${at} aria-pressed="${x.done}" aria-label="Set ${num} done">${lvIcon('tick', 3)}</button></div></div>`;
  }).join('')}</div>`;
}
/* One exercise's page: what it is, the set to do now, and its sets. */
function liveSlide(i, bump){
  const a = S.active, items = a.items, groups = liveGroups(items), gi = groupAt(groups, i), tags = supersetLabels(items);
  const it = items[i], ex = exOf(it.exId), g = groups[gi];
  const mates = g.length > 1 ? `<div class="seg sub lvmates" role="group" aria-label="Superset ${tags[i].charAt(0)}">${g.map(m => `<button data-act="livemate" data-i="${m}" aria-pressed="${m === i}"><b>${tags[m]}</b> ${esc(exOf(items[m].exId).name)}${itemOver(items[m]) ? ' ✓' : ''}</button>`).join('')}</div>` : '';
  const kick = `Exercise ${gi + 1} of ${groups.length}${g.length > 1 ? ` · Superset ${tags[i].charAt(0)}` : ''}${a.deload ? ' · Deload' : ''}`;
  const rx = liveRx(it), last = liveLast(it);
  return `<div class="lvslide" data-k="${liveKey(it)}">
      <div class="lvkick"><span>${kick}</span><button class="lvnav" data-act="liveprev" aria-label="Previous exercise" ${gi < 1 ? 'disabled' : ''}>${lvIcon('left')}</button><button class="lvnav" data-act="livenext" aria-label="Next exercise" ${gi >= groups.length - 1 ? 'disabled' : ''}>${lvIcon('right')}</button></div>
      <button class="lvtitle" data-act="exercise" data-id="${esc(ex.id)}" aria-label="${esc(ex.name)}, view details">${esc(ex.name)}<span class="chev" aria-hidden="true">›</span></button>
      ${mates}${rx ? `<p class="lvrx">${esc(rx)}</p>` : ''}${last ? `<p class="lvlast">${esc(last)}</p>` : ''}${ex.note ? `<button class="lvnote" data-act="note" data-id="${esc(ex.id)}" aria-label="Note: ${esc(ex.note)}. Edit">${esc(ex.note)}</button>` : ''}
      ${liveNow(it, bump)}
      <div class="lvsets">${liveRows(it, i, bump)}<button class="lvadd" data-act="addset" data-i="${i}">${lvIcon('plus')}<span>Add set</span></button></div>
    </div>`;
}
/* A copy of a page that only shows (sliding out, or peeking in during a swipe): nothing in it can be tapped or typed in. */
function lvInert(el){
  el.querySelectorAll('[data-act],[data-f],[id]').forEach(e => { e.removeAttribute('data-act'); e.removeAttribute('data-f'); e.removeAttribute('id'); });
  el.setAttribute('aria-hidden', 'true'); el.inert = true;
  return el;
}
function liveScreen(){
  const a = S.active;
  if (!a) return head('No workout in progress');
  const items = a.items, i = liveCur(), groups = liveGroups(items), gi = i < 0 ? -1 : groupAt(groups, i), tags = supersetLabels(items);
  const enter = liveShown !== a.id; liveShown = a.id;
  const all = items.length > 0 && items.every(itemOver), anyDone = items.some(it => it.sets.some(x => x.done));
  const cheer = all && anyDone && !liveWasAll && !enter; liveWasAll = all;

  /* the bar: one segment for each group, as wide as its number of sets, filling as sets are ticked */
  const total = items.reduce((n, it) => n + it.sets.length, 0), done = items.reduce((n, it) => n + it.sets.filter(x => x.done).length, 0);
  const next = new Map(), curKey = gi < 0 ? '' : liveKey(items[groups[gi][0]]), moved = curKey !== curGroupWas && !enter; curGroupWas = curKey;
  const segs = groups.length ? groups.map((g, k) => {
    const sets = g.reduce((n, m) => n + items[m].sets.length, 0), dn = g.reduce((n, m) => n + items[m].sets.filter(x => x.done).length, 0);
    const f = sets ? dn / sets : 0, key = liveKey(items[g[0]]), was = barWas.has(key) && !enter ? barWas.get(key) : f;
    next.set(key, f);
    const skip = g.every(m => itemOver(items[m])) && g.some(m => items[m].skip);
    const names = g.map(m => exOf(items[m].exId).name).join(' and ');
    return `<button class="lvseg ${k === gi ? 'cur' : ''} ${k === gi && moved ? 'arrive' : ''} ${skip ? 'skip' : ''} ${f >= 1 ? 'full' : ''}" style="flex-grow:${Math.max(1, sets)}" data-act="livego" data-g="${k}" title="${esc(names)}" aria-label="${esc(names)}, ${dn} of ${sets} sets done${skip ? ', skipped' : ''}" ${k === gi ? 'aria-current="step"' : ''}><span class="trk"><i style="width:${(was * 100).toFixed(2)}%" data-to="${(f * 100).toFixed(2)}%"></i></span></button>`;
  }).join('') : '<span class="lvseg"><span class="trk"></span></span>';
  barWas = next;
  const top = `<header class="lvhead">
    <div class="lvtop"><button class="lvicon" data-act="back" aria-label="Minimise. The workout keeps running" title="Minimise">${lvIcon('down')}</button><h1>${esc(a.name)}</h1><span class="lvtime" id="livetime" role="timer" aria-label="Time so far">${clock(Date.now() - a.start)}</span><button class="lvicon" data-act="livemenu" aria-label="Workout options" title="Options">${lvIcon('more')}</button></div>
    <div class="lvbar ${cheer ? 'cheer' : ''}" role="group" aria-label="Exercises. ${done} of ${total} sets done">${segs}</div></header>`;

  /* the exercise on screen */
  let slide, acts = '';
  if (i < 0){
    slide = `<div class="lvslide lvempty"><div class="lvkick"><span>Empty lift</span></div><h2>Add your first exercise</h2><p class="mute">Pick one to start logging. Add more as you go, from here or the options at the top.</p><button class="btn pri lvfirst" data-act="addex">${lvIcon('plus')} Add exercise</button></div>`;
  } else {
    const it = items[i], g = groups[gi];
    const j = it.skip ? -1 : it.sets.findIndex(x => !x.done), hk = it.k + ':' + j;
    const bump = heroWas.split(':')[0] === it.k && heroWas !== hk; heroWas = hk;
    slide = liveSlide(i, bump);
    const groupOpen = g.some(m => !itemOver(items[m]));
    const prim = all ? 'finish' : groupOpen || it.skip ? 'all' : 'ahead', swap = prim !== primWas && !enter; primWas = prim;
    acts = all
      ? `<div class="lvacts">${restBar()}${it.skip ? `<button class="lvbtn" data-act="liveskip">${lvIcon('undo')}<span>Unskip</span></button>` : ''}<button class="lvbtn pri fin ${swap ? 'swap' : ''}" data-act="finish">${lvIcon('flag')}<span>Finish workout</span></button></div>`
      : `<div class="lvacts">${restBar()}
        <button class="lvbtn" data-act="liveskip" ${itemDone(it) ? 'disabled' : ''}>${lvIcon(it.skip ? 'undo' : 'skip')}<span>${it.skip ? 'Unskip' : 'Skip'}</span></button>
        <button class="lvbtn" data-act="livereplace">${lvIcon('swap')}<span>Replace</span></button>
        ${prim === 'all' ? `<button class="lvbtn pri ${swap ? 'swap' : ''}" data-act="liveall">${lvIcon('all')}<span>Complete all sets</span></button>` : `<button class="lvbtn pri ${swap ? 'swap' : ''}" data-act="liveahead">${lvIcon('right')}<span>Next exercise</span></button>`}
      </div>`;
  }
  return `<div class="lv ${enter ? 'enter' : ''}">${top}<section class="lvstage" aria-label="Exercise">${slide}</section>${acts}</div>`;
}

/* Runs after each redraw: fills the bar from where it was, and plays the slide between exercises. */
function liveAfter(){
  const lv = $('#app .lv');
  /* The bottom tab bar slides away while lifting and back when leaving. The bar was just redrawn, so settle it where it was first. */
  if (!!lv !== document.body.classList.contains('on-live')){ const nav = $('nav'); if (nav) nav.getBoundingClientRect(); }
  document.body.classList.toggle('on-live', !!lv); wakeKeep();
  liveFlash = [];
  if (!lv){ liveShown = null; liveMove = null; liveWasAll = false; return; }
  const fills = lv.querySelectorAll('.lvbar i[data-to]');
  if (fills.length){ void lv.offsetWidth; fills.forEach(f => { f.style.width = f.dataset.to; }); }
  const m = liveMove; liveMove = null;
  const stage = lv.querySelector('.lvstage'), slide = lv.querySelector('.lvslide');
  if (!m || !stage || !slide || lvReduced.matches) return;
  const g = m.ghost, w = stage.offsetWidth;
  g.classList.add('lvghost');
  Object.assign(g.style, { position:'absolute', left:'0', right:'0', top:m.top + 'px', height:m.h + 'px', transition:'none', opacity:'' });
  stage.appendChild(g);
  if (m.small){            /* superset partners: a short glide, the new one over the old */
    g.animate([{ transform:'none', opacity:1 }, { transform:`translateX(${-m.dir * 40}px)`, opacity:0 }], { duration:240, easing:'cubic-bezier(.4,0,.2,1)', fill:'forwards' }).onfinish = () => g.remove();
    slide.animate([{ transform:`translateX(${m.dir * 48}px)`, opacity:0 }, { transform:'none', opacity:1 }], { duration:320, easing:'cubic-bezier(.2,.8,.2,1)', delay:40, fill:'backwards' });
    return;
  }
  /* other exercises: side by side like pages, carrying on from where a swipe let go */
  const from = m.from || 0, dur = Math.round(260 + 160 * (1 - Math.min(1, Math.abs(from) / w))), ease = 'cubic-bezier(.25,.8,.25,1)';
  g.animate([{ transform:`translateX(${from}px)` }, { transform:`translateX(${-m.dir * w}px)` }], { duration:dur, easing:ease, fill:'forwards' }).onfinish = () => g.remove();
  slide.animate([{ transform:`translateX(${m.dir * w + from}px)` }, { transform:'none' }], { duration:dur, easing:ease, fill:'backwards' });
}
/* While typing a weight or reps, the large numbers follow. */
function liveTyped(){
  const el = $('#app .lvnow'); if (!el || !S.active) return;
  const i = liveCur(); if (i < 0) return;
  const tmp = document.createElement('div'); tmp.innerHTML = liveNow(S.active.items[i], false);
  el.replaceWith(tmp.firstElementChild);
}

/* ---------- swiping between exercises ----------
   The exercise follows the finger (or the mouse, from anywhere that is not a box or button). Let go past about a quarter of the
   width, or flick, and the next one slides in; short of that it springs back. At either end it stretches like a rubber band. */
let lvDrag = null;
document.addEventListener('pointerdown', ev => {
  if (!S || !S.active || lvDrag || (ev.pointerType === 'mouse' && ev.button !== 0)) return;
  const stage = ev.target.closest && ev.target.closest('.lvstage'); if (!stage || ev.target.closest('select')) return;
  if (ev.pointerType === 'mouse' && ev.target.closest('input,textarea,button,a,label')) return;
  const slide = stage.querySelector('.lvslide:not(.lvghost)'); if (!slide || slide.classList.contains('lvempty')) return;
  lvDrag = { id:ev.pointerId, x:ev.clientX, y:ev.clientY, on:false, slide, w:stage.offsetWidth, off:0, pts:[[ev.clientX, performance.now()]], row:!!ev.target.closest('.swrow') };
});
document.addEventListener('pointermove', ev => {
  const d = lvDrag; if (!d || ev.pointerId !== d.id) return;
  const dx = ev.clientX - d.x, dy = ev.clientY - d.y;
  if (!d.on){
    if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)){ lvDrag = null; return; }      /* scrolling */
    if (d.row && dx < 0){ lvDrag = null; return; }       /* a left swipe on a set removes the set; a right swipe still goes back */
    if (Math.abs(dx) < 12 || Math.abs(dx) < Math.abs(dy) * 1.4) return;
    d.on = true; d.prev = liveNeighbour(-1); d.next = liveNeighbour(1);
    clearTimeout(liveTimer); liveTimer = 0;
    try { d.slide.setPointerCapture(d.id); } catch (e) {}
    const f = document.activeElement; if (f && f !== document.body && f.blur) f.blur();
    d.slide.getAnimations().forEach(x => x.finish());
    d.slide.style.transition = 'none'; document.body.classList.add('lvswiping');
    d.peeks = [[d.prev, -1], [d.next, 1]].filter(([n]) => n != null).map(([n, side]) => {
      const box = document.createElement('div'); box.innerHTML = liveSlide(n, false);
      const el = lvInert(box.firstElementChild); el.classList.add('lvpeek');
      Object.assign(el.style, { position:'absolute', left:'0', right:'0', top:d.slide.offsetTop + 'px', height:d.slide.offsetHeight + 'px', transform:`translateX(${side * d.w}px)` });
      d.slide.parentNode.appendChild(el);
      return [el, side];
    });
  }
  ev.preventDefault();
  const raw = dx - Math.sign(dx) * 12, edge = raw > 0 ? d.prev == null : d.next == null;
  d.off = edge ? raw / (1 + Math.abs(raw) / 70) : raw;
  d.slide.style.transform = `translateX(${d.off}px)`;
  d.peeks.forEach(([el, side]) => el.style.transform = `translateX(${side * d.w + d.off}px)`);
  d.pts.push([ev.clientX, performance.now()]); if (d.pts.length > 5) d.pts.shift();
}, { passive:false });
const endLiveDrag = ev => {
  const d = lvDrag; if (!d || ev.pointerId !== d.id) return;
  lvDrag = null;
  if (!d.on) return;
  document.body.classList.remove('lvswiping');
  noClickUntil = Date.now() + 80;
  const [x0, t0] = d.pts[0], v = (ev.clientX - x0) / Math.max(1, performance.now() - t0);
  const dir = d.off < 0 ? 1 : -1, target = dir > 0 ? d.next : d.prev;
  const flick = Math.abs(v) > .45 && Math.sign(v) === -dir && Math.abs(d.off) > 24;
  if (ev.type === 'pointerup' && target != null && (Math.abs(d.off) > d.w * .26 || flick)) return liveGo(target, dir, false, d.off);
  const back = 'transform .38s cubic-bezier(.3,1.25,.5,1)';
  d.slide.style.transition = back; d.slide.style.transform = '';
  d.peeks.forEach(([el, side]) => { el.style.transition = back; el.style.transform = `translateX(${side * d.w}px)`; setTimeout(() => el.remove(), 400); });
  setTimeout(() => { if (d.slide.isConnected) d.slide.style.transition = ''; }, 400);
};
document.addEventListener('pointerup', endLiveDrag);
document.addEventListener('pointercancel', endLiveDrag);
document.addEventListener('keydown', ev => {
  if (!S || !S.active || !$('#app .lv') || $('#sheet .sheet') || $('#modal .mpanel')) return;
  if ((ev.key !== 'ArrowLeft' && ev.key !== 'ArrowRight') || ev.altKey || ev.ctrlKey || ev.metaKey || ev.shiftKey) return;
  if (ev.target.closest && ev.target.closest('input,select,textarea,.seg')) return;
  const dir = ev.key === 'ArrowRight' ? 1 : -1, t = liveNeighbour(dir);
  if (t == null) return;
  ev.preventDefault(); liveGo(t, dir, false);
});
setInterval(() => { const el = $('#livetime'); if (el && S && S.active) el.textContent = clock(Date.now() - S.active.start); }, 1000);

/* The options at the top: every exercise (tap to go to it, drag it to reorder; a finger holds first; swipe left to remove it; the dots
   have superset and remove), add one, finish, cancel. After Superset the same list asks which exercise to pair it with. */
let ovPick = null, ovNew = [];          /* keys: the exercise waiting for a partner, and the two just paired (they glow once) */
function liveMenu(){
  const a = S.active; if (!a) return closeSheet();
  const items = a.items, cur = liveCur(), tags = supersetLabels(items), pick = ovPick ? items.findIndex(x => liveKey(x) === ovPick) : -1;
  const status = x => x.skip ? 'Skipped' : itemDone(x) ? 'Done' : `${x.sets.filter(s => s.done).length} of ${x.sets.length} sets`;
  const name = (x, i) => `<h3>${tags[i] ? `<span class="tag">${tags[i]}</span>` : ''}${esc(exOf(x.exId).name)}</h3>`;
  if (pick >= 0){
    const [g0, g1] = itemGroup(items, pick);
    return sheet(`<h2>Superset ${esc(exOf(items[pick].exId).name)} with</h2><p class="mute lvmeta">Tap the exercise to pair it with.</p>
      <div class="ovlist picking">${items.map((x, i) => i >= g0 && i <= g1 ? `<div class="ovrow ${tags[i] ? 'ss' : ''} ${i === pick ? 'cur' : 'over'}"><div class="ovgo">${name(x, i)}<span class="mute">${i === pick ? 'This one' : 'Already with it'}</span></div></div>`
        : `<div class="ovrow ${tags[i] ? 'ss' : ''}"><button class="ovgo" data-act="ovpair" data-i="${i}">${name(x, i)}${lvIcon('plus')}</button></div>`).join('')}</div>
      <button class="btn wide" data-act="ovback">Cancel</button>`, { redraw:liveMenu });
  }
  sheet(`<h2>${esc(a.name)}</h2><p class="mute lvmeta">${clock(Date.now() - a.start)} so far${a.deload ? ' · Deload, your maxes will not drop' : ''}</p>
    ${items.length ? `<div class="ovlist">${items.map((x, i) => `<div class="ovrow swrow dragany ${i === cur ? 'cur' : ''} ${itemOver(x) ? 'over' : ''} ${tags[i] ? 'ss' : ''} ${ovNew.includes(liveKey(x)) ? 'paired' : ''}" data-ritem="${i}" data-rkind="live" data-i="${i}" data-ask="ovask" data-del="ovrm"><div class="swbg" aria-hidden="true">${TRASH}</div>
      <div class="swfront"><button class="ovgo" data-act="livejump" data-i="${i}" data-dragok aria-keyshortcuts="Shift+ArrowUp Shift+ArrowDown" ${i === cur ? 'aria-current="true"' : ''}>${name(x, i)}<span class="mute">${status(x)}</span></button><button class="ovmore" data-act="ovmore" data-i="${i}" aria-expanded="false" aria-label="Options for ${esc(exOf(x.exId).name)}">${lvIcon('more')}</button></div>
      <div class="ovopts" inert><div><div class="ovbtns">${items.length > 1 ? `<button class="btn" data-act="ovsuper" data-i="${i}">Superset</button>` : ''}${tags[i] ? `<button class="btn" data-act="ovleave" data-i="${i}">Break superset</button>` : ''}<button class="btn" data-act="note" data-i="${i}">Note</button><button class="btn bad" data-act="ovdel" data-i="${i}">Remove</button></div></div></div></div>`).join('')}</div><p class="mute swhint ovhint">Swipe left to remove. Drag to move.</p>` : ''}
    <button class="btn wide" data-act="addex">${lvIcon('plus')} Add exercise</button>
    <div class="two lvend"><button class="btn bad" data-act="discard">Cancel workout</button><button class="btn pri" data-act="finish">Finish workout</button></div>`, { redraw:liveMenu });
  ovNew = [];
}
/* Take an exercise out of the running workout. If it was the one on screen, the next one still to do takes its place. */
function liveTake(i){
  const items = S.active.items;
  if (i === liveCur()){
    const n = liveNext(i), nk = n != null && n !== i ? liveKey(items[n]) : null;
    livePrep(1, false); takeItem(items, i);
    const fallback = items[Math.min(i, items.length - 1)];
    S.active.at = nk || (fallback ? liveKey(fallback) : null);
  } else takeItem(items, i);
  save(); render();
}

Object.assign(ACT, {
  livego(d){
    const items = S.active.items, g = liveGroups(items)[+d.g]; if (!g || g.includes(liveCur())) return;
    const t = g.find(n => !itemOver(items[n])); liveGo(t != null ? t : g[0]);
  },
  liveprev(){ const t = liveNeighbour(-1); if (t != null) liveGo(t, -1, false); },
  livenext(){ const t = liveNeighbour(1); if (t != null) liveGo(t, 1, false); },
  liveahead(){ const t = liveNext(liveCur()); if (t != null) liveGo(t); },
  livemate(d){ const i = +d.i, c = liveCur(); if (i !== c) liveGo(i, i > c ? 1 : -1, true); },
  liveskip(){
    const items = S.active.items, i = liveCur(), it = items[i]; if (!it) return;
    if (it.skip){ it.skip = false; save(); render(); return; }
    if (itemDone(it)) return;
    it.skip = true; save();
    const n = liveNext(i);
    if (n == null) return render();
    liveGo(n);
  },
  livereplace(){ const i = liveCur(); if (i >= 0) ACT.sub({ i }); },
  liveall(){
    const items = S.active.items, i = liveCur(); if (i < 0) return;
    const g = liveGroups(items)[groupAt(liveGroups(items), i)], todo = g.filter(n => n === i || !items[n].skip);
    for (const n of todo){                         /* first check every set can be filled in, so nothing is half done */
      const it = items[n], bad = fillAllSets({ ...it, sets:it.sets.map(x => ({ ...x })) });
      if (bad){
        const go_ = () => { const box = $(`.lset input[data-i="${n}"][data-j="${bad.j}"]`); if (box) box.focus(); };
        if (n !== i){ liveGo(n, n > i ? 1 : -1, true); setTimeout(go_, 420); } else go_();
        const ex = exOf(it.exId), what = isCardio(ex) ? 'its minutes' : isTimed(ex) ? 'its seconds' : 'its reps';
        return toast(`${ex.name}: set ${bad.j + 1} needs ${what} first.`);
      }
    }
    let d = 0;
    const before = prSnap(todo.map(n => items[n].exId));
    S.active.rest = null;
    todo.forEach(n => {
      const it = items[n], open = it.sets.map(x => !x.done);
      it.skip = false; fillAllSets(it);
      open.forEach((o, j) => { if (o) liveFlash.push({ k:liveKey(it), j, cls:'pop', d:n === i ? d++ * 90 : 0 }); });
    });
    const bw = exOf(items[i].exId).bw && !set_().bodyweight;
    save(); render();
    if (bw) toast('Add your weight under Progress, Measurements for a better max.');
    const nx = liveNext(i);
    if (nx != null) liveLater(() => liveGo(nx), 700 + d * 90);
    prCheck(before);
  },
  livemenu(){ ovPick = null; liveMenu(); },
  livejump(d){ const i = +d.i; closeSheet(); if (i !== liveCur()) setTimeout(() => liveGo(i), 120); },
  /* The dots: the row grows to show its choices, and any other open row closes. */
  ovmore(d){
    const row = document.querySelector(`.ovrow[data-i="${d.i}"]`), open = row && !row.classList.contains('open');
    document.querySelectorAll('.ovrow.swrow').forEach(r => { const on = r === row && open; r.classList.toggle('open', on); r.querySelector('.ovopts').inert = !on; r.querySelector('.ovmore').setAttribute('aria-expanded', on); });
  },
  ovsuper(d){ ovPick = liveKey(S.active.items[d.i]); liveMenu(); const s = $('#sheet .sheet'); if (s) s.scrollTop = 0; },
  ovback(){ ovPick = null; liveMenu(); },
  ovpair(d){
    const items = S.active.items, i = items.findIndex(x => liveKey(x) === ovPick), other = items[+d.i]; if (i < 0 || !other) return ACT.ovback();
    ovNew = [ovPick, liveKey(other)]; ovPick = null;
    joinItems(items, i, +d.i); save(); render(); liveMenu();
  },
  ovleave(d){ leaveSuperset(S.active.items, +d.i); save(); render(); liveMenu(); },
  /* Remove, from the dots or by a swipe. It only asks when sets were already logged for it today. */
  ovdel(d){ const row = document.querySelector(`.ovrow[data-i="${d.i}"]`); ACT.ovask(d, () => { if (!row) return ACT.ovrm(d); row.style.height = row.offsetHeight + 'px'; row.getBoundingClientRect(); row.classList.add('going'); row.style.height = '0'; setTimeout(() => ACT.ovrm(d), 240); }, () => {}); },
  ovask(d, yes, no){
    const it = S.active.items[+d.i]; if (!it) return no();
    swipedOut = null;
    if (!it.sets.some(x => x.done)) return yes();
    let gone = false;
    ask(`Remove ${exOf(it.exId).name}?`, 'The sets you logged for it today are deleted.', 'Remove exercise', () => { gone = true; ACT.ovrm(d); });
    sheetCtx.onClose = () => setTimeout(() => { if (!gone && S && S.active) liveMenu(); });
  },
  ovrm(d){ liveTake(+d.i); liveMenu(); }
});

/* ---------- the banner on every other screen while a lift is running ----------
   The lift's name, what is up now ("Back squat · set 2 of 3"), the running time, and the same progress bar as the lift itself,
   in cream on green. It slides down when you leave the lift (the page moves down with it, and the bar fills up from empty),
   slides back up when you return, and between screens it is updated in place so the fills glide instead of being redrawn. */
let bandWas = new Map(), bandOut = 0;
function bandLine(a){
  const items = a.items, i = liveCur();
  if (i < 0) return 'No exercises yet';
  if (items.every(itemOver)) return items.some(it => it.sets.some(x => x.done)) ? 'All done, ready to finish' : 'Everything skipped';
  const it = items[i], ex = exOf(it.exId), work = it.sets.filter(x => !x.warm), j = it.sets.findIndex(x => !x.done);
  if (a.rest){ const left = restLeft(a.rest); return left > 0 ? `Rest ${clock(left * 1000)} · ${ex.name}` : `Next set · ${ex.name}`; }
  if (it.skip) return `${ex.name} · skipped`;
  if (j < 0) return `${ex.name} · done`;
  const x = it.sets[j];
  return `${ex.name} · ${x.warm ? 'warm-up' : `set ${work.indexOf(x) + 1} of ${work.length}`}`;
}
function liveBand(){
  const el = $('#livebar'), a = S && S.active, on = !!(a && !$('#app .lv'));
  const had = document.body.classList.contains('has-live');
  document.body.classList.toggle('has-live', on);
  if (!on){
    clearTimeout(bandOut);
    if (el.firstChild && a && !lvReduced.matches){
      el.classList.remove('in'); el.classList.add('out');
      bandOut = setTimeout(() => { el.classList.remove('out'); if (!document.body.classList.contains('has-live')){ el.innerHTML = ''; el.dataset.sig = ''; } fitNav(); }, 320);
    } else { el.classList.remove('in', 'out'); el.innerHTML = ''; el.dataset.sig = ''; }
    if (!a) bandWas = new Map();
    return;
  }
  clearTimeout(bandOut); el.classList.remove('out');
  const items = a.items, groups = liveGroups(items), i = liveCur(), gi = i < 0 ? -1 : groupAt(groups, i);
  const segs = groups.map((g, k) => {
    const sets = g.reduce((n, m) => n + items[m].sets.length, 0), dn = g.reduce((n, m) => n + items[m].sets.filter(x => x.done).length, 0);
    return { key:liveKey(items[g[0]]), grow:Math.max(1, sets), f:sets ? dn / sets : 0, cur:k === gi, skip:g.every(m => itemOver(items[m])) && g.some(m => items[m].skip) };
  });
  const total = items.reduce((n, it) => n + it.sets.length, 0), done = items.reduce((n, it) => n + it.sets.filter(x => x.done).length, 0);
  const line = bandLine(a), sig = a.id + '|' + segs.map(s => s.key + ':' + s.grow).join('|');
  const label = `Workout in progress: ${a.name}. ${line}. ${done} of ${total} sets done. Return to it`;
  const pct = f => (f * 100).toFixed(2) + '%';
  let btn = el.querySelector('button');
  if (!btn || el.dataset.sig !== sig){
    el.dataset.sig = sig;
    el.innerHTML = `<button data-act="golive"><span class="dot" aria-hidden="true"></span><span class="lbtxt"><b></b><small></small></span><span class="time" id="bandtime">${clock(Date.now() - a.start)}</span><svg class="go" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 4l6 6-6 6"/></svg><span class="lbbar" aria-hidden="true">${segs.length ? segs.map(s => `<span class="lbseg" style="flex-grow:${s.grow}"><i style="width:${pct(had && bandWas.has(s.key) ? bandWas.get(s.key) : 0)}"></i></span>`).join('') : '<span class="lbseg"><i></i></span>'}</span></button>`;
    btn = el.querySelector('button');
    if (!had){ el.classList.remove('in'); void el.offsetWidth; el.classList.add('in'); }
  }
  btn.setAttribute('aria-label', label);
  btn.querySelector('b').textContent = a.name;
  const sm = btn.querySelector('small');
  if (sm.textContent !== line){ if (sm.textContent) { sm.classList.remove('swap'); void sm.offsetWidth; sm.classList.add('swap'); } sm.textContent = line; }
  const segEls = btn.querySelectorAll('.lbseg');
  void btn.offsetWidth;                               /* so the fills glide from where they were */
  segs.forEach((s, k) => { const e = segEls[k]; if (!e) return; e.classList.toggle('cur', s.cur); e.classList.toggle('skip', s.skip); e.firstChild.style.width = pct(s.f); bandWas.set(s.key, s.f); });
}
