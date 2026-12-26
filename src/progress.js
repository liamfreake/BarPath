/* ---------- end-of-workout report and the Progress tab ---------- */
const exMap = () => Object.fromEntries(S.exercises.map(e => [e.id, e]));
const minutes = s => Math.max(0, Math.round(((s.end || s.start) - s.start) / 60000));
const span_ = m => m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`;
const big = n => Math.round(n).toLocaleString();
const sets_ = s => s.items.reduce((n, i) => n + i.sets.length, 0);
/* The sets finished in one exercise of a past workout, for its History card: "135 × 8, 155 × 6 lb", "3 min; 5 min", "25 lb × 45 s". */
function doneText(it){
  const ex = exOf(it.exId), sets = it.sets.filter(x => x.done && !x.warm), warm = it.sets.filter(x => x.done && x.warm).length;
  if (!sets.length) return warm ? `${warm} warm-up ${warm === 1 ? 'set' : 'sets'}` : 'No sets done';
  let t;
  if (isCardio(ex)) t = sets.map(x => `${fmt(+x.min || 0)} min${+x.dist ? ', ' + fmt(+x.dist) + ' ' + distUnit() : ''}`).join('; ');
  else if (isTimed(ex)) t = sets.map(x => `${+x.w ? fmt(+x.w) + ' ' + u() + ' × ' : ''}${x.r} s`).join(', ');
  else { const any = sets.some(x => +x.w); t = sets.map(x => any ? `${+x.w ? fmt(+x.w) : 0} × ${x.r}` : `${x.r} reps`).join(', ') + (any ? ' ' + u() : ''); }
  return warm ? `${t} (+${warm} warm-up)` : t;
}
const ROLE = c => c >= 1 ? 'primary' : c >= .5 ? 'secondary' : 'minor';

SCREENS.summary = id => {
  const s = S.sessions.find(x => x.id === id);
  if (!s) return head('Workout deleted');
  const by = exMap(), records = [...sessionRecords(by, S.sessions, s).reduce((m, r) => m.set(r.exId, [...(m.get(r.exId) || []), r]), new Map())], m = muscleScores(by, [s], 0, Infinity);
  const cardio = s.items.flatMap(i => i.sets).reduce((a, x) => a + (+x.min || 0), 0);
  const worked = MUSCLES.map(([k, l]) => ({ k, l, v:m.total[k] })).filter(x => x.v > 0).sort((a, b) => b.v - a.v), top_ = worked.length ? worked[0].v : 1;
  let h = head(s.name) + `<p class="mute">${new Date(s.start).toLocaleDateString(undefined, { weekday:'long', month:'long', day:'numeric' })}</p>
    <div class="stats sum${cardio ? ' four' : ''}"><div class="card"><span class="mute">Duration</span><b class="num">${span_(minutes(s))}</b></div>
    <div class="card"><span class="mute">Total volume</span><b class="num">${big(sessionVolume(by, s))} ${u()}</b></div>
    <div class="card"><span class="mute">Sets</span><b class="num">${sets_(s)}</b></div>${cardio ? `<div class="card"><span class="mute">Cardio</span><b class="num">${fmt(cardio)} min</b></div>` : ''}</div>`;
  if (!s.planRef && s.items.length && !saved().some(w => w.id === s.workoutId || (!s.workoutId && w.name === s.name))) h += `<div class="card"><h3>Save as preset</h3><p class="mute">Keep this lift in Your lifts on the Train tab so you can start it again.</p><label class="field"><span>Name</span><input id="pn" value="${esc(s.name === 'Open workout' ? '' : s.name)}" placeholder="e.g. Upper body" autocomplete="off"></label><button class="btn wide" data-act="savepreset" data-id="${s.id}">Save as preset</button></div>`;
  h += `<h2>Personal records</h2>` + (records.length ? `<div class="list">${records.map(([id, list]) => `<div class="item rec"><b>${esc(exOf(id).name)}</b>${list.map(r => `<span class="mute">${r.kind === 'weight' ? 'Heaviest weight' : r.kind === 'max' ? 'Best estimated max' : `Most weight for ${r.reps} ${r.reps === 1 ? 'rep' : 'reps'}`}</span><span class="num">${whole(r.value)} ${u()}</span>`).join('')}</div>`).join('')}</div>` : '<p class="mute">No new records this time.</p>');
  h += `<h2>Muscles trained</h2><p class="mute">Hypertrophy sets: each set counts by effort and by how much the exercise recruits the muscle.</p>` + (worked.length ? `<div class="list">${worked.map(x => `<div class="m"><span class="lab"><span>${x.l}</span><span class="num">${x.v.toFixed(1)}</span></span>
    <span class="track" style="display:block"><span class="fill in" style="width:${x.v / top_ * 100}%"></span></span>
    <span class="mute" style="display:block;margin-top:4px">${Object.entries(m.by[x.k]).sort((a, b) => b[1] - a[1]).map(([e, v]) => `${esc(exOf(e).name)} ${v.toFixed(1)} (${ROLE(exOf(e).m[x.k])})`).join(', ')}</span></div>`).join('')}</div>` : '<p class="mute">No sets that count toward muscle growth.</p>');
  return h + `<button class="btn wide" data-act="session" data-id="${s.id}">View or edit sets</button><button class="btn wide pri donebtn" data-act="back">Done</button>`;
};

function weekBars(){
  const by = exMap(), start = mondayOf(today());
  const weeks = Array.from({ length:8 }, (_, i) => addDays(start, -7 * (7 - i)));
  const data = weeks.map(w => {
    const list = S.sessions.filter(s => mondayOf(isoOf(new Date(s.start))) === w);
    return { w, vol:list.reduce((a, s) => a + sessionVolume(by, s), 0), min:list.reduce((a, s) => a + minutes(s), 0), n:list.length };
  });
  const hi = Math.max(1, ...data.map(d => d.vol)), cur = data[7];
  return `<div class="card"><span class="mute">This week</span><p><b class="num" style="font-size:30px">${big(cur.vol)} ${u()}</b></p><p class="mute">${cur.n} ${cur.n === 1 ? 'workout' : 'workouts'}, ${span_(cur.min)}</p>
    <svg class="chart" viewBox="0 0 342 112" role="img" aria-label="Volume for each of the last 8 weeks">${data.map((d, i) => `<rect x="${i * 43 + 4}" y="${92 - d.vol / hi * 86}" width="34" height="${d.vol / hi * 86 + 1}" rx="3" fill="var(--${i === 7 ? 'accent' : 'steel-deep'})"/><text x="${i * 43 + 21}" y="108" text-anchor="middle">${parseIso(d.w).getMonth() + 1}/${parseIso(d.w).getDate()}</text>`).join('')}</svg></div>`;
}

SCREENS.progress = () => {
  const mode = view.mode || 'activity';
  let h = head('Progress') + `<div class="seg">${[['activity','Activity'],['muscles','Usage'],['body','Measurements']].map(([k, l]) => `<button data-act="mode" data-k="${k}" aria-pressed="${k === mode}">${l}</button>`).join('')}</div>`;
  if (mode === 'muscles') return h + muscleBody();
  if (mode === 'body') return h + bodyMetrics();
  if (!S.sessions.length) return h + '<p class="mute">Finish a workout and its duration, volume and muscles show up here.</p>';
  const by = exMap(), list = [...S.sessions].reverse();
  h += weekBars() + monthCard() + `<h2>History</h2><div class="list split hswipe">${list.slice(0, view.all ? 1e4 : 15).map(s => {
    const m = muscleScores(by, [s], 0, Infinity).total, names = MUSCLES.filter(([k]) => m[k] > 0).sort((a, b) => m[b[0]] - m[a[0]]).slice(0, 3).map(x => x[1]);
    const out = swipedOut && swipedOut.id === s.id ? swipedOut.dir : 0;
    return `<div class="swrow${out ? ` swiping${out < 0 ? ' toleft' : ''}` : ''}" data-del="delhist" data-ask="askhist" data-id="${s.id}"><div class="swbg${out ? ' armed' : ''}"${out ? ' style="width:100%;--p:1"' : ''} aria-hidden="true">${TRASH}</div><button class="item swfront"${out ? ` style="transform:translateX(${out * 105}%)"` : ''} data-act="hist" data-id="${s.id}" aria-haspopup="dialog"><span class="grow"><b>${esc(s.name)}</b><span class="mute">${span_(minutes(s))}, ${big(sessionVolume(by, s))} ${u()}${names.length ? '. ' + names.join(', ') : ''}</span></span><span class="mute">${dstr(s.start)}</span></button></div>`;
  }).join('')}</div><p class="mute swhint">Swipe a workout left to delete it.</p>`;
  if (!view.all && list.length > 15) h += '<button class="link" data-act="allhistory">Show all</button>';
  return h;
};

const LENGTHS = [['waist','Waist'],['chest','Chest'],['arm','Arm'],['thigh','Thigh']];
const METRICS = () => [['weight',`Weight, ${u()}`], ['fat','Body fat %'], ...LENGTHS.map(([k, l]) => [k, `${l}, ${u() === 'kg' ? 'cm' : 'in'}`])];
const bodyRows = () => [...S.body].sort((a, b) => a.date < b.date ? 1 : -1);
/* The newest weigh-in is the bodyweight used for pull-ups and dips. */
function syncBodyweight(){ const last = bodyRows().find(e => +e.weight > 0); if (last) set_().bodyweight = +last.weight; }
function bodyMetrics(){
  const rows = bodyRows(), cols = METRICS().filter(([k]) => rows.some(e => e[k] !== '' && e[k] != null)), weights = rows.filter(e => +e.weight > 0).reverse();
  let h = '<button class="btn pri wide" data-act="bodyform" style="margin:0 0 12px">Add measurement</button>';
  if (!rows.length) return h + '<p class="mute">Log your weight and measurements to see them change over time.</p>';
  if (weights.length > 1){
    const vals = weights.map(e => +e.weight), lo = Math.min(...vals) - 1, hi = Math.max(...vals) + 1;
    const X = i => 36 + i * (298 / (weights.length - 1)), Y = v => 100 - (v - lo) / (hi - lo) * 90;
    h += `<div class="card"><svg class="chart" viewBox="0 0 342 120" role="img" aria-label="Bodyweight over time">${[lo, hi].map(v => `<line x1="34" x2="338" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--line)"/><text x="0" y="${Y(v) + 4}">${whole(v)}</text>`).join('')}<polyline fill="none" stroke="var(--accent)" stroke-width="3" points="${vals.map((v, i) => `${X(i)},${Y(v)}`).join(' ')}"/><text x="36" y="117">${day(weights[0].date, { month:'short', day:'numeric' })}</text><text x="338" y="117" text-anchor="end">${day(weights[weights.length - 1].date, { month:'short', day:'numeric' })}</text></svg></div>`;
  }
  return h + `<div class="tablewrap"><table><thead><tr><th>Date</th>${cols.map(c => `<th>${c[1]}</th>`).join('')}</tr></thead><tbody>${rows.map(e => `<tr><td><button class="link" data-act="bodyform" data-id="${e.id}">${day(e.date, { month:'short', day:'numeric' })}</button></td>${cols.map(([k]) => `<td class="num">${esc(e[k] ?? '')}</td>`).join('')}</tr>`).join('')}</tbody></table></div><p class="mute" style="margin-top:8px">Tap a date to change or delete it.</p>`;
}

Object.assign(ACT, {
  bodyform(d){
    const e = S.body.find(x => x.id === d.id) || { date:today() };
    sheet(`<h2>${e.id ? 'Edit measurement' : 'Add measurement'}</h2><label class="field"><span>Date</span><input type="date" id="bd" value="${e.date}"></label>
      <div class="two">${METRICS().map(([k, l]) => `<label class="field"><span>${l}</span><input id="b_${k}" inputmode="decimal" value="${esc(e[k] ?? '')}"></label>`).join('')}</div>
      <button class="btn pri wide" data-act="savebody" data-id="${e.id || ''}">Save</button>${e.id ? `<button class="btn wide bad" data-act="rmbody" data-id="${e.id}">Delete</button>` : ''}<button class="btn wide" data-act="close">Cancel</button>`);
  },
  savebody(d){
    const e = { id:d.id || uid(), date:$('#bd').value || today() };
    METRICS().forEach(([k]) => e[k] = toNum($('#b_' + k).value));
    if (METRICS().every(([k]) => e[k] === '')) return toast('Enter at least one measurement.');
    S.body = [...S.body.filter(x => x.id !== e.id), e];
    syncBodyweight(); save(); closeSheet(); render();
  },
  rmbody(d){ S.body = S.body.filter(x => x.id !== d.id); syncBodyweight(); save(); closeSheet(); render(); }
});

Object.assign(ACT, {
  mode(d){ const opened = view.mode !== d.k; view.mode = d.k; render(); if (opened && d.k === 'muscles') usageGrow(); },
  summary(d){ closeSheet(); go('summary', d.id); },
  /* A past workout in Progress' History opens in a small pop-up: what was done per exercise, then Summary and Edit sets. */
  hist(d){
    const s = S.sessions.find(x => x.id === d.id);
    if (!s) return;
    const by = exMap();
    sheet(`<h2>${esc(s.name)}</h2><p class="mute">${new Date(s.start).toLocaleDateString(undefined, { weekday:'long', month:'long', day:'numeric' })}, ${span_(minutes(s))}, ${big(sessionVolume(by, s))} ${u()}</p>
      <ul class="lifts stack">${s.items.map(it => `<li><span>${esc(exOf(it.exId).name)}</span><span>${esc(doneText(it))}</span></li>`).join('') || '<li class="mute">No exercises</li>'}</ul>
      <button class="btn pri wide" data-act="summary" data-id="${s.id}">Summary</button><button class="btn wide" data-act="histedit" data-id="${s.id}">Edit sets</button><button class="btn wide" data-act="close">Close</button>`);
  },
  /* Swiped far enough in History: the card is swiped right out and stays out while this is asked; only Cancel slides it back. */
  askhist(d, yes, no){
    const s = S.sessions.find(x => x.id === d.id); if (!s) return no();
    let gone = false;
    ask('Delete this workout?', `${s.name || 'Workout'}, ${dstr(s.start)}. It is removed from your history and your maxes are recalculated. This cannot be undone.`, 'Delete workout', () => { gone = true; yes(); });
    sheetCtx.onClose = () => setTimeout(() => { if (!gone) no(); });
  },
  delhist(d){ S.sessions = S.sessions.filter(x => x.id !== d.id); save(); render(); },
  histedit(d){ closeSheet(); go('session', d.id); }
});

/* The green selector of a segmented control (Progress tabs, Usage period) slides to the new choice.
   The screen is redrawn on every tap, so the old position is remembered and the new selector starts from it. */
const segPos = new Map();
const thumbAt = (th, p) => { th.style.transform = `translate(${p.x}px, ${p.y}px)`; th.style.width = p.w + 'px'; th.style.height = p.h + 'px'; };
function placeThumbs(){
  document.querySelectorAll('.seg').forEach(seg => {
    const on = seg.querySelector('button[aria-pressed=true]'), first = seg.querySelector('button');
    if (!on || !first) return;
    const key = first.dataset.act, to = { x:on.offsetLeft, y:on.offsetTop, w:on.offsetWidth, h:on.offsetHeight };
    let th = seg.querySelector(':scope > .thumb');
    if (!th){
      const from = segPos.get(key);
      th = document.createElement('span'); th.className = 'thumb'; th.setAttribute('aria-hidden', 'true');
      seg.prepend(th); seg.classList.add('has-thumb');
      thumbAt(th, from || to);
      if (from && (from.x !== to.x || from.w !== to.w)){ th.getBoundingClientRect(); th.classList.add('slide'); thumbAt(th, to); }
      else thumbAt(th, to);
    } else { th.classList.add('slide'); thumbAt(th, to); }
    segPos.set(key, to);
  });
}
/* The selected tab of the tab bar (or sidebar) is a block that slides from the old tab to the new one. */
let navPos = null;
function placeNavThumb(){
  const nav = document.querySelector('nav'), on = nav && nav.querySelector('button[aria-current=page]');
  if (!nav || !on) return;
  const cs = getComputedStyle(nav), side = cs.flexDirection === 'column', raise = parseFloat(cs.getPropertyValue('--raise')) || 0;
  const to = side ? { x:0, y:on.offsetTop, w:nav.clientWidth, h:on.offsetHeight, side } : { x:on.offsetLeft, y:-raise, w:on.offsetWidth, h:nav.offsetHeight + raise, side };
  let th = nav.querySelector(':scope > .nthumb');
  if (th && Date.now() < navBusy) return;               /* mid-squish: the sizes on screen are not the final ones */
  if (!th){
    th = document.createElement('span'); th.className = 'nthumb'; th.setAttribute('aria-hidden', 'true'); nav.prepend(th);
    const from = navPos && navPos.side === side ? navPos : null;
    thumbAt(th, from || to);
    if (from && (from.x !== to.x || from.y !== to.y)){ th.getBoundingClientRect(); th.classList.add('slide'); thumbAt(th, to); }
    else thumbAt(th, to);
  } else { th.classList.add('slide'); thumbAt(th, to); }
  const key = on.dataset.k, was = navKey;
  navPos = to; navKey = key;
  if (!side && was && was !== key && !th.dataset.squished){ th.dataset.squished = '1'; squishTabs(nav, was, key, th, to); }
}
/* Switching tabs on the bottom bar: the widths move from the old tab to the new one, so the other tabs bunch up,
   and their icons and labels squash and spring back while the new tab pops. Measured after the thumb, which aims at the final sizes. */
let navKey = null, navBusy = 0;
function squishTabs(nav, was, key, th, to){
  if (!nav.animate || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const btns = [...nav.querySelectorAll('button[data-k]')], on = btns.find(b => b.dataset.k === key), off = btns.find(b => b.dataset.k !== key);
  if (!on || !off) return;
  const big = getComputedStyle(on), small = getComputedStyle(off), ease = 'cubic-bezier(.4,0,.2,1)', T = 320;
  const size = cs => ({ flexGrow:cs.flexGrow, maxWidth:cs.maxWidth });
  const B = size(big), Sm = size(small);
  navBusy = Date.now() + T + 40;
  let lead = null;
  const ia = btns.findIndex(x => x.dataset.k === was), ib = btns.indexOf(on), lo = Math.min(ia, ib), hi = Math.max(ia, ib), dist = Math.abs(ia - ib);
  btns.forEach(b => {
    const k = b.dataset.k, from = k === was ? B : Sm, end = k === key ? B : Sm;
    if (from.flexGrow !== end.flexGrow){ const a = b.animate([from, end], { duration:T, easing:ease }); if (k === key) lead = a; }
    /* The squish grows with how far the selection travels: full from 3 tabs away, gentle for a neighbour. Only the tabs that
       the selection passes over move, so only they squish; the rest stay still. */
    const kids = [...b.children], i = btns.indexOf(b), f = Math.min(1, dist / 3), r = x => +x.toFixed(3);
    if (k === key) kids.forEach(el => el.animate([{ transform:'none' }, { transform:`scale(${r(1 + .12 * f)})`, offset:.55 }, { transform:'none' }], { duration:360, easing:'ease-out' }));
    else if (i >= lo && i <= hi) kids.forEach(el => el.animate([{ transform:'none' }, { transform:`scale(${r(1 - .2 * f)}, ${r(1 + .08 * f)})`, offset:.4 }, { transform:`scale(${r(1 + .05 * f)}, ${r(1 - .03 * f)})`, offset:.75 }, { transform:'none' }], { duration:400, easing:'ease-in-out' }));
  });
  /* The block rides between the shrinking old tab and the growing new one, frame by frame, so it never runs ahead of either. */
  const old = btns.find(b => b.dataset.k === was);
  if (lead && old){
    th.classList.remove('slide');
    const step = () => {
      const t = lead.effect.getComputedTiming().progress, q = t == null ? 1 : t, mix = (x, y) => x + (y - x) * q;
      thumbAt(th, { x:mix(old.offsetLeft, on.offsetLeft), y:to.y, w:mix(old.offsetWidth, on.offsetWidth), h:to.h });
      if (t != null) requestAnimationFrame(step); else thumbAt(th, to);
    };
    step();
  }
  setTimeout(() => { navBusy = 0; placeNavThumb(); }, T + 60);
}
if (typeof document !== 'undefined'){
  new MutationObserver(() => { placeThumbs(); placeNavThumb(); }).observe(document.getElementById('app') || document.body, { childList:true, subtree:true });
  window.addEventListener('resize', () => {
    document.querySelectorAll('.seg > .thumb').forEach(th => th.classList.remove('slide'));
    document.querySelectorAll('nav > .nthumb').forEach(th => th.classList.remove('slide'));
    segPos.clear(); navPos = null; placeThumbs(); placeNavThumb();
  });
}

/* Scroll bars. The real ones are hidden because they took up width. A slim one floats over the right edge while you scroll, when the pointer
   is near that edge, or while it is being dragged, and fades away a moment later. Only with a mouse; touch screens keep their own. */
if (typeof document !== 'undefined' && typeof matchMedia !== 'undefined'){
  const SB = '#scroll', fine = matchMedia('(hover:hover) and (pointer:fine)');
  const bar = document.createElement('div'); bar.id = 'sbar'; bar.innerHTML = '<i></i>'; document.body.appendChild(bar);
  const thumb = bar.firstChild;
  let cur = null, timer = 0, drag = null;
  const metrics = () => {
    if (!cur || !cur.isConnected) return null;
    const room = cur.scrollHeight - cur.clientHeight; if (room <= 1) return null;
    const r = cur.getBoundingClientRect(), th = Math.max(36, r.height * cur.clientHeight / cur.scrollHeight);
    return { room, r, th, span:r.height - th - 6 };
  };
  const place = () => {
    const m = metrics(); if (!m) return false;
    bar.style.top = m.r.top + 'px'; bar.style.height = m.r.height + 'px'; bar.style.left = (m.r.right - 14) + 'px';
    thumb.style.height = m.th + 'px'; thumb.style.transform = `translateY(${3 + cur.scrollTop / m.room * m.span}px)`;
    return true;
  };
  const rest = () => { clearTimeout(timer); timer = setTimeout(() => { if (!drag && !bar.matches(':hover')) bar.classList.remove('on'); }, 900); };
  const show = el => { cur = el; if (!place()) return bar.classList.remove('on'); bar.classList.add('on'); rest(); };
  document.addEventListener('scroll', ev => { if (fine.matches && ev.target.matches && ev.target.matches(SB)) show(ev.target); }, true);
  document.addEventListener('mousemove', ev => {
    if (!fine.matches || drag) return;
    const el = ev.target.closest && ev.target.closest(SB);
    if (el && el.getBoundingClientRect().right - ev.clientX < 30) show(el);
  }, { passive:true });
  bar.addEventListener('mouseenter', () => clearTimeout(timer));
  bar.addEventListener('mouseleave', rest);
  thumb.addEventListener('pointerdown', ev => {
    const m = metrics(); if (!m) return;
    drag = { y:ev.clientY, top:cur.scrollTop }; bar.classList.add('drag'); thumb.setPointerCapture(ev.pointerId); ev.preventDefault();
  });
  thumb.addEventListener('pointermove', ev => {
    const m = drag && metrics(); if (!m) return;
    cur.scrollTop = drag.top + (ev.clientY - drag.y) * m.room / m.span;
  });
  const drop = () => { drag = null; bar.classList.remove('drag'); rest(); };
  thumb.addEventListener('pointerup', drop); thumb.addEventListener('pointercancel', drop);
  addEventListener('resize', () => { if (bar.classList.contains('on')) place(); });
}
