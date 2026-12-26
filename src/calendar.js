/* ---------- inside one block: every week on a calendar, then how each lift progresses ---------- */
/* How hard a set is, always written the same way after the sets and reps: "3 × 5 : 80% of 1RM", "2 × 4 : +0.75 m/s", "2 × 8-12 : RPE 8-10", "3 × 5 : 135 lb". */
function howText(r){
  if (r.mode === 'speed') return ` : +${+r.speed || .75} m/s`;
  if (r.val === '' || r.val == null || r.mode === 'none' || !r.mode) return '';
  if (r.mode === 'rpe') return ` : ${effortName()} ${effortRange(r)}`;
  if (r.mode === 'pct') return ` : ${r.val}% of 1RM`;
  return ` : ${r.val} ${u()}`;
}
function rxText(it){
  const ex = exOf(it.exId), work = [];
  const same = (x, y) => JSON.stringify({ ...x, sets:0 }) === JSON.stringify({ ...y, sets:0 });
  it.rows.filter(r => !r.warm).forEach(r => {                       /* three identical single sets read as 3 x 5 */
    const last = work[work.length - 1];
    if (last && +last.sets > 0 && +r.sets > 0 && same(last, r)) work[work.length - 1] = { ...last, sets:+last.sets + +r.sets }; else work.push(r);
  });
  return work.map(r => {
    if (isCardio(ex)) return `${r.sets > 1 ? r.sets + ' × ' : ''}${r.min || '-'} min`;
    const sets = +r.setsHi > +r.sets ? `${r.sets}-${r.setsHi}` : r.sets, reps = +r.repsHi > +r.reps ? `${r.reps}-${r.repsHi}` : r.reps;
    if (isTimed(ex)) return `${sets} × ${reps} s${+r.val > 0 ? ' : +' + r.val + ' ' + u() : ''}`;
    return `${sets} × ${reps}${howText(r)}`;
  }).join('; ');
}

const curBlockPlan = () => mainPlan();
const curBlock = () => curBlockPlan().blocks.find(b => b.id === view.open);
const occAt = (p, entryId, n) => occurrences(p).find(o => o.entry.id === entryId && o.n === n);
const nameOf = o => (workoutById(o.entry.workoutId) || {}).name || 'Workout';
const planState = p => JSON.stringify([p.entries, p.overrides]);
const shortDay = d => day(d, { weekday:'short', month:'short', day:'numeric' });

function blockBody(p, b){
  const range = blockRanges(p)[b.id], now = today();
  const occ = occurrences(p, range.start, range.end).filter(o => !(o.override && o.override.moved) && workoutById(o.entry.workoutId));
  const at = `data-bid="${b.id}"`;

  let h = `<div class="blockbody"><div class="blockacts"><button class="btn sm" data-act="editblock" ${at}>Edit block</button><button class="btn sm" data-act="copyblock" ${at}>Copy</button><button class="btn sm bad" data-act="rmblock" ${at}>Remove</button></div>`;

  const place = view.place;
  if (view.moved && view.moved.after !== planState(p)) view.moved = null;
  if (place) h += `<div class="calbar" role="status"><span>Tap a day to ${place.mode === 'copy' ? 'paste' : 'move'} <b>${esc(place.name)}</b>.</span>${place.mode === 'copy' ? `<button class="btn sm" data-act="weekly" aria-pressed="${!!place.weekly}">${place.weekly ? 'That day, every week after' : 'That day only'}</button>` : ''}<button class="btn sm pri" data-act="placedone">${place.mode === 'copy' ? 'Done' : 'Cancel'}</button></div>`;
  else if (view.moved) h += `<div class="calbar" role="status"><span>Moved to ${shortDay(view.moved.date)}.</span>${view.moved.later ? '<button class="btn sm" data-act="movelater">Move later weeks too</button>' : ''}<button class="btn sm" data-act="undomove">Undo</button></div>`;
  else h += '<p class="mute">Tap a session to edit or copy it. Drag it to move it (on a phone, hold it first). Tap a day to add one.</p>';

  h += '<div class="week">';
  for (let k = 0; k < 7; k++) h += `<span class="dow">${day(addDays(range.start, k), { weekday:'short' })}</span>`;
  for (let w = 0; w < b.weeks; w++){
    h += `<b class="wk">Week ${w + 1}, ${day(addDays(range.start, w * 7), { month:'short', day:'numeric' })} to ${day(addDays(range.start, w * 7 + 6), { month:'short', day:'numeric' })}</b>`;
    for (let k = 0; k < 7; k++){
      const date = addDays(range.start, w * 7 + k);
      h += `<div class="day ${date === now ? 'today' : ''}" data-act="dayadd" data-date="${date}"><button class="daynum" aria-label="Add on ${shortDay(date)}">${parseIso(date).getDate()}</button>`;
      occ.filter(o => o.date === date).forEach(o => {
        const ov = o.override, done = doneSession(p.id, o.entry.id, o.n), skipped = ov && ov.skip;
        const cls = done ? 'done' : skipped ? 'skipped' : ov && ov.items && !ov.frozen ? 'changed' : '';
        h += `<button class="sess ${cls}" data-act="sess" data-pid="${p.id}" data-e="${o.entry.id}" data-n="${o.n}" ${done || skipped ? '' : 'data-drag'}><b>${done ? '✓ ' : ''}${esc(nameOf(o))}</b>${itemsOn(S, o).map(it => `<small>${esc(exOf(it.exId).name)}</small>`).join('')}</button>`;
      });
      h += '</div>';
    }
  }
  return h + '</div>' + progSection(p, b) + '</div>';
}

/* ---- progressive overload ---- */
const progText = (b, exId, later) => Array.from({ length:b.weeks }, (_, w) => { const rows = weekRows(S, b, exId, w, later); return rows ? `W${w + 1} ${rows.length ? rxText({ exId, rows:rows.map(r => ({ ...r, warm:false })) }).split('; ').join(' + ') : 'off'}` : ''; }).filter(Boolean).join('; ');
/* Is this lift trained more than once in any week of the block? */
function twiceIn(p, b, exId){
  const count = {};
  return occurrences(p).some(o => {
    const w = o.block === b && !(o.override && o.override.skip) && workoutById(o.entry.workoutId);
    if (!w || !progresses(w) || !w.items.some(it => it.exId === exId)) return false;
    count[o.week] = (count[o.week] || 0) + 1;
    return count[o.week] > 1;
  });
}
const secondText = (p, b, id) => twiceIn(p, b, id) && progText(b, id, true) !== progText(b, id) ? ` Later days that week: ${progText(b, id, true)}.` : '';
function liftsIn(p, b){
  const ids = p.entries.filter(e => e.blockId === b.id).map(e => workoutById(e.workoutId)).filter(w => w && progresses(w)).flatMap(w => w.items.map(it => it.exId));
  return [...new Set(ids)].filter(id => !isCardio(exOf(id))).sort((x, y) => exOf(x).name.localeCompare(exOf(y).name, undefined, { sensitivity:'base' }));
}
function progSection(p, b){
  let h = '<h2>Progressive overload</h2>';
  if (!b.progress) return h + `<p class="mute">Off for this block, so every week uses the sets saved in each workout.</p><button class="btn wide" data-act="progon">Turn it on</button>`;
  const lifts = liftsIn(p, b);
  if (!lifts.length) return h + '<p class="mute">Add a lift to the calendar and each exercise in it gets its own week-by-week plan here.</p>';
  return h + lifts.map(id => {
    const cat = catIn(S, b, id), custom = b.prog && b.prog[id] && (b.prog[id].weeks || b.prog[id].second);
    return `<div class="prog"><header><b>${esc(exOf(id).name)}</b><select data-g="cat" data-ex="${esc(id)}" aria-label="Kind of lift for ${esc(exOf(id).name)}">${options(CATS.filter(([k]) => k !== 'power' || isPower(exOf(id))), cat)}</select></header>
      ${cat === 'own' ? '<p class="mute">Uses the sets saved in the workout.</p>' : `<p class="mute">${custom ? 'Your own. ' : ''}${esc(progText(b, id))}</p>${twiceIn(p, b, id) && progText(b, id, true) !== progText(b, id) ? `<p class="mute">Later days that week: ${esc(progText(b, id, true))}</p>` : ''}<div class="row"><button class="btn sm soft" data-act="progedit" data-ex="${esc(id)}">Edit weeks</button>${twiceIn(p, b, id) ? `<button class="btn sm" data-act="progedit" data-ex="${esc(id)}" data-later="1">Edit later days</button>` : ''}</div>`}</div>`;
  }).join('');
}
/* Each week of a lift is a list of sets. Every set has its own reps and way of setting the weight; Add set copies the one before it.
   `at(k, w, s)` gives the attributes that tie a box to the week and set it belongs to, so the card in a workout (saved as you type)
   and the pop-up (saved on Save) share one layout. */
function weekBox(w, rows, exId, at, tight, many, uni){
  const ex = exId ? `data-ex="${esc(exId)}"` : '', lift = exId ? exOf(exId) : null;
  const body = rows.map((r, s) => psetRow({ num:s + 1, swipe:`data-wk="${w}" data-s="${s}" ${ex}`, at:k => at(k, w, s), r, timed:false, calc:lift ? calcText(lift, r) : '', hm:rows[0] && rows[0].mode })).join('');
  const same = w === 0 && many ? `<button class="tgl" role="switch" aria-checked="${!!uni}" data-act="pwuniform" ${ex}><span class="tk"><i></i></span><span>Same every week</span></button>` : '';
  const plus = plusBtn(`data-act="pwadd" data-wk="${w}" ${ex}`, `Add set to week ${w + 1}`) + (w === 0 && rows.length ? '<p class="mute swhint">Swipe a set left to remove it.</p>' : '');
  return `<div class="pweek"><div class="whead"><b>${uni && w === 0 ? 'Every week' : 'Week ' + (w + 1)}</b><span class="grow"></span>${same}</div>${rows.length ? `<div class="psets">${psetHead(rows[0].mode, false)}${body}</div>` : '<p class="mute">Off this week.</p>'}${plus}</div>`;
}
/* When a lift does the same every week, weeks 2 onwards fold away and week 1 is every week. */
const setsHtml = (w, rows, exId, at, tight, many, uni) => `<div class="wcol ${uni && w > 0 ? 'off' : ''}" data-w="${w}"><div class="wbody">${weekBox(w, rows, exId, at, tight, many, uni)}</div></div>`;
function foldWeeks(root, on, gen){
  root.querySelectorAll('.wcol').forEach(c => {
    const w = +c.dataset.w;
    if (w === 0){ const t = c.querySelector('.tgl'); if (t) t.setAttribute('aria-checked', String(on)); const h = c.querySelector('.whead b'); if (h) h.textContent = on ? 'Every week' : 'Week 1'; return; }
    if (!on){ c.querySelector('.wbody').innerHTML = gen(w); c.getBoundingClientRect(); }
    c.classList.toggle('off', on);
  });
}
const copyWeeks = weeks => weeks.map((_, w) => w ? JSON.parse(JSON.stringify(weeks[0])) : weeks[0]);
const blockAt = exId => (k, w, s) => `data-pw="${k}" data-wk="${w}" data-s="${s}" data-ex="${esc(exId)}"`;
const sheetAt = (k, w, s) => `data-g="${k}" data-k="${w}" data-s="${s}"`;
function progWeeks(b, exId){
  const uni = !!(b.prog && b.prog[exId] && b.prog[exId].uniform), at = blockAt(exId);
  return `<div class="pweeks">${Array.from({ length:b.weeks }, (_, w) => { const rows = weekRows(S, b, exId, w); return rows ? setsHtml(w, rows, exId, at, false, b.weeks > 1, uni) : ''; }).join('')}</div>`;
}
const weeksOf = (b, exId) => Array.from({ length:b.weeks }, (_, w) => weekRows(S, b, exId, w));
/* The block of the session being edited from the calendar. A saved workout opened from Plan has none: week-by-week sets
   belong to a workout once it is in a block, so they are edited only there. */
function blockOfEdit(){
  const a = view.arg; if (!a || !a.pid) return { p:null, b:null };
  const p = planById(a.pid), e = p && p.entries.find(x => x.id === a.eid);
  return { p, b:e && p.blocks.find(x => x.id === e.blockId) };
}
function storeWeeks(p, b, exId, weeks, uniform){
  const cur = (b.prog && b.prog[exId]) || {}, on = uniform === undefined ? !!cur.uniform : uniform;
  freezeBlock(p, b);                                  /* sessions already trained keep what they had */
  b.prog = { ...b.prog, [exId]:{ ...cur, cat:catIn(S, b, exId), weeks:on ? copyWeeks(weeks) : weeks, uniform:on } };
  save();
}
/* A new set starts as a copy of the one before it, else the last set of an earlier week, else the block's own step. */
function newSet(weeks, w, b, exId){
  const prev = weeks[w][weeks[w].length - 1] || weeks.slice(0, w).reverse().map(x => x && x[x.length - 1]).find(Boolean);
  if (prev) return { ...prev, sets:1 };
  const base = PROG[catIn(S, b, exId)] && asRows(PROG[catIn(S, b, exId)][stepFor(w, b.weeks)]);
  return base && base[0] ? { ...base[0] } : { sets:1, reps:5, repsHi:'', mode:'pct', val:70 };
}
/* A change to one box of one set. Returns false when nothing changed. */
function setField(r, k, el, committed){
  if (k === 'mode'){
    if (!committed || r.mode === el.value) return false;
    r.mode = el.value; r.val = r.mode === 'rpe' ? 8 : r.mode === 'pct' ? 75 : r.mode === 'speed' ? 60 : ''; delete r.valHi;
    if (r.mode === 'speed') r.speed = .75;
    return true;
  }
  r[k] = el.value === '' ? '' : toNum(el.value);
  if (k === 'reps') r.repsHi = ''; if (k === 'val') delete r.valHi;       /* typing a number replaces any older range */
  return true;
}
function weekEdit(el, committed){
  const { p, b } = blockOfEdit(); if (!b) return;
  const exId = el.dataset.ex, weeks = weeksOf(b, exId), r = weeks[+el.dataset.wk] && weeks[+el.dataset.wk][+el.dataset.s];
  if (!r || !setField(r, el.dataset.pw, el, committed)) return;
  storeWeeks(p, b, exId, weeks);
  const ld = el.closest('.pset') && el.closest('.pset').querySelector('.ld'); if (ld){ cache = new Map(); ld.textContent = calcText(exOf(exId), r) || '–'; }
  if (committed && el.dataset.pw === 'mode') render();
}
/* Each week of one lift. Changes are held in the pop-up until saved. */
function progSheet(ctx){
  const old = $('.sheet'), top = old ? old.scrollTop : 0;
  sheet(`<h2>${esc(exOf(ctx.exId).name)}${ctx.later ? ', later days' : ''}</h2>${ctx.later ? '<p class="mute">Used the second and any further time the lift is trained in a week. Remove every set to leave it out that week.</p>' : ''}<div class="pweeks">${ctx.rows.map((rows, w) => setsHtml(w, rows, '', sheetAt, true, !ctx.later && ctx.rows.length > 1, ctx.uniform)).join('')}</div>
    <button class="btn pri wide" data-act="progsave">Save</button><button class="btn wide" data-act="progreset">Use the default</button><button class="btn wide" data-act="close">Cancel</button>`, ctx);
  $('.sheet').scrollTop = top;
}
function progEdit(el, committed){
  const k = el.dataset.g;
  if (k === 'cat'){
    if (!committed) return;
    const p = curBlockPlan(), b = curBlock();
    freezeBlock(p, b);
    b.prog = { ...b.prog, [el.dataset.ex]:{ cat:el.value } };
    save(); return render();
  }
  const r = sheetCtx.rows[+el.dataset.k][+el.dataset.s];
  if (r && setField(r, k, el, committed) && k === 'mode') progSheet(sheetCtx);
}

/* Move one session; offer to do the same to later weeks when it stays in its own week. */
function moveSession(from, date){
  const p = curBlockPlan(), o = occAt(p, from.e, from.n), range = blockRanges(p)[view.open];
  if (!o || o.date === date) return;
  const weekOf = d => Math.floor(diffDays(range.start, d) / 7);
  const later = o.entry.repeat !== 'none' && weekOf(o.home) === weekOf(date)
    && occurrences(p).some(x => x.entry === o.entry && x.n > o.n && !doneSession(p.id, x.entry.id, x.n));
  const before = planState(p);
  if (!moveWorkout(S, p, { entryId:from.e, n:from.n }, date, 'one')) return;
  view.moved = { before, after:planState(p), date, later, from };
  save(); render();
}
function restore(p, state){ const [entries, overrides] = JSON.parse(state); p.entries = entries; p.overrides = overrides; }

function pasteOn(date){
  const p = curBlockPlan(), place = view.place;
  if (place.mode === 'move'){ view.place = null; moveSession(place.from, date); return render(); }
  copySession(S, p, view.open, { entryId:place.from.e, n:place.from.n }, date, place.weekly ? 'weekly' : 'none', uid);
  save(); render(); toast(`Pasted on ${shortDay(date)}`);
}

const isDoneFor = (p, entryId) => n => !!doneSession(p.id, entryId, n);
const sheetOcc = () => { const p = curBlockPlan(); return { p, o:occAt(p, sheetCtx.e, sheetCtx.n) }; };

Object.assign(ACT, {
  progon(){ const p = curBlockPlan(), b = curBlock(); freezeBlock(p, b); b.progress = true; save(); render(); },
  progedit(d){
    const b = curBlock();
    const later = !!d.later;
    progSheet({ exId:d.ex, bid:b.id, later, uniform:!later && !!(b.prog && b.prog[d.ex] && b.prog[d.ex].uniform), rows:Array.from({ length:b.weeks }, (_, w) => weekRows(S, b, d.ex, w, later)) });
  },
  progsave(){
    const p = curBlockPlan(), b = curBlock(), { exId, later } = sheetCtx, rows = sheetCtx.uniform ? copyWeeks(sheetCtx.rows) : sheetCtx.rows;
    if (rows.some(w => (!later && !w.length) || w.some(r => !(+r.reps >= 1)))) return toast(later ? 'Every set needs reps.' : 'Every week needs at least one set, and every set needs reps.');
    freezeBlock(p, b);
    b.prog = { ...b.prog, [exId]:{ ...(b.prog || {})[exId], cat:catIn(S, b, exId), [later ? 'second' : 'weeks']:rows, ...(later ? {} : { uniform:!!sheetCtx.uniform }) } };
    save(); closeSheet(); render();
  },
  pwadd(d){
    if (sheetCtx && sheetCtx.rows){ const w = +d.wk; sheetCtx.rows[w].push(newSet(sheetCtx.rows, w, curBlock(), sheetCtx.exId)); return progSheet(sheetCtx); }
    const { p, b } = blockOfEdit(); if (!b) return;
    const weeks = weeksOf(b, d.ex), w = +d.wk;
    weeks[w].push(newSet(weeks, w, b, d.ex)); storeWeeks(p, b, d.ex, weeks); render();
  },
  pwuniform(d, el){                                     /* the toggle: week 1 becomes every week, or the weeks are set free again */
    const root = el.closest('.pweeks'), on = el.getAttribute('aria-checked') !== 'true';
    if (sheetCtx && sheetCtx.rows){
      if (on) sheetCtx.rows = copyWeeks(sheetCtx.rows);
      sheetCtx.uniform = on;
      return foldWeeks(root, on, w => weekBox(w, sheetCtx.rows[w], '', sheetAt, true, false, false));
    }
    const { p, b } = blockOfEdit(); if (!b) return;
    storeWeeks(p, b, d.ex, weeksOf(b, d.ex), on);
    const nb = blockOfEdit().b;
    foldWeeks(root, on, w => weekBox(w, weekRows(S, nb, d.ex, w), d.ex, blockAt(d.ex), false, false, false));
  },
  pwrm(d){
    if (sheetCtx && sheetCtx.rows){ sheetCtx.rows[+d.wk].splice(+d.s, 1); return progSheet(sheetCtx); }
    const { p, b } = blockOfEdit(); if (!b) return;
    const weeks = weeksOf(b, d.ex); weeks[+d.wk].splice(+d.s, 1); storeWeeks(p, b, d.ex, weeks); render();
  },
  progreset(){
    const p = curBlockPlan(), b = curBlock(), { exId, later } = sheetCtx, keep = { ...(b.prog || {})[exId], cat:catIn(S, b, exId) };
    freezeBlock(p, b);
    delete keep[later ? 'second' : 'weeks']; if (!later) delete keep.uniform;
    b.prog = { ...b.prog, [exId]:keep };
    save(); closeSheet(); render();
  },
  dayadd(d){ if (view.place) return pasteOn(d.date); entrySheet(curBlockPlan(), null, { blockId:view.open, date:d.date }); },
  sess(d, el){
    if (view.place) return pasteOn(el.closest('.day').dataset.date);
    const p = curBlockPlan(), o = occAt(p, d.e, +d.n), ov = o.override, done = doneSession(p.id, d.e, +d.n);
    const at = `data-pid="${p.id}" data-e="${d.e}" data-n="${d.n}"`, repeats = o.entry.repeat !== 'none', skipped = ov && ov.skip;
    sheet(`<h2>${esc(nameOf(o))}</h2><p class="mute">${day(o.date, { weekday:'long', month:'long', day:'numeric' })}${done ? ', done' : skipped ? ', skipped' : ov && ov.items && !ov.frozen ? ', changed for this date' : ''}</p>
      <ul class="lifts">${itemsOn(S, o).map(it => `<li><span>${esc(exOf(it.exId).name)}</span><span>${esc(rxText(it))}</span></li>`).join('') || '<li class="mute">No exercises yet</li>'}</ul>
      <div class="sessrow">${repeats && !done && !skipped
        ? `<div class="editmenu"><button class="btn dd" data-act="editmenu" aria-haspopup="true" aria-expanded="false">Edit</button>
          <button class="btn opt" data-act="sessedit">Whole block</button><button class="btn opt" data-act="editocc" ${at}>This date only</button></div>`
        : `<button class="btn" data-act="sessedit">Edit</button>`}<button class="btn" data-act="copysess">Copy</button>${done && !repeats ? '' : '<button class="btn bad" data-act="rmsess">Remove</button>'}</div>
      ${done ? `<button class="btn sessmain" data-act="summary" data-id="${done.id}">History</button>` : skipped ? `<button class="btn sessmain" data-act="skipocc" ${at}>Put it back</button>` : `<button class="btn pri sessmain" data-act="startocc" ${at}>Start</button>`}`, { e:d.e, n:+d.n });
  },
  editmenu(d, el){                                    /* Edit splits sideways into its two choices */
    const menu = el.closest('.editmenu'), open = !menu.classList.contains('open');
    menu.classList.toggle('open', open); el.setAttribute('aria-expanded', String(open));
  },
  sessedit(){
    const { p, o } = sheetOcc(), e = o.entry, from = e.workoutId;
    const frozen = freezeDone(S, p, e, isDoneFor(p, e.id)), w = ownWorkout(S, e, uid);
    save(); closeSheet();
    go('blockedit', { pid:p.id, eid:e.id, date:o.date, wid:w.id, from: w.id === from ? null : from, frozen });
  },
  copysess(){ const { o } = sheetOcc(); view.place = { mode:'copy', name:nameOf(o), from:{ e:o.entry.id, n:o.n } }; closeSheet(); render(); },
  movesess(){ const { o } = sheetOcc(); view.place = { mode:'move', name:nameOf(o), from:{ e:o.entry.id, n:o.n } }; closeSheet(); render(); },
  weekly(){ view.place.weekly = !view.place.weekly; render(); },
  placedone(){ view.place = null; render(); },
  movelater(){
    const p = curBlockPlan(), m = view.moved;
    restore(p, m.before); moveWorkout(S, p, { entryId:m.from.e, n:m.from.n }, m.date, 'all');
    view.moved = null; save(); render(); toast('Later weeks moved too');
  },
  undomove(){ const p = curBlockPlan(); restore(p, view.moved.before); view.moved = null; save(); render(); },
  rmsess(){
    const { p, o } = sheetOcc(), from = { entryId:o.entry.id, n:o.n };
    const gone = scope => { removeSession(p, from, scope, isDoneFor(p, from.entryId)); prune(); save(); closeSheet(); render(); };
    if (o.entry.repeat === 'none') return ask('Remove this session?', `${nameOf(o)} on ${shortDay(o.date)}. Your history stays.`, 'Remove', () => gone('one'));
    sheet(`<h2>Remove ${esc(nameOf(o))}</h2><p class="mute">Dates you have trained, and your history, stay.</p>
      ${doneSession(p.id, o.entry.id, o.n) ? '' : `<button class="btn wide bad" data-act="gone" data-k="one">Only ${shortDay(o.date)}</button>`}<button class="btn wide bad" data-act="gone" data-k="all">Every week of this block</button><button class="btn wide" data-act="close">Cancel</button>`, { gone });
  },
  gone(d){ sheetCtx.gone(d.k); }
});

/* Dragging. A mouse drags straight away; a finger has to hold first, so that swiping still scrolls.
   Built on pointer and touch events because the browser's own drag and drop does not work by touch. */
let drag = null, press = null, swallowClick = false;
const sessionAt = t => S && t.closest ? t.closest('.sess[data-drag]') : null;
function startDrag(el, x, y){
  if (!el.isConnected || view.place) return;
  const ghost = document.createElement('div'); ghost.className = 'ghost'; ghost.textContent = el.querySelector('b').textContent;
  document.body.appendChild(ghost); el.classList.add('dragging');
  drag = { el, ghost, from:{ e:el.dataset.e, n:+el.dataset.n }, x0:x, y0:y, far:false };
  moveDrag(x, y);
  drag.frame = requestAnimationFrame(dragFrame);
}
const dayAt = (x, y) => { const el = document.elementFromPoint(x, y); return el && el.closest('.day'); };
function moveDrag(x, y){
  drag.x = x; drag.y = y; drag.far = drag.far || Math.hypot(x - drag.x0, y - drag.y0) > 8;
  drag.ghost.style.left = x + 'px'; drag.ghost.style.top = y + 'px';
  mark(dayAt(x, y));
}
function mark(d){
  document.querySelectorAll('.over-drop').forEach(e => e.classList.remove('over-drop'));
  if (d) d.classList.add('over-drop');
}
function dragFrame(){
  if (!drag) return;
  const edge = drag.y < 90 ? -9 : drag.y > innerHeight - 130 ? 9 : 0;   /* scroll while held near an edge */
  if (edge && drag.far){ nudgeY(edge); mark(dayAt(drag.x, drag.y)); }
  drag.frame = requestAnimationFrame(dragFrame);
}
function endDrag(){
  if (press){ clearTimeout(press.timer); press = null; }
  if (!drag) return;
  cancelAnimationFrame(drag.frame); drag.ghost.remove(); drag.el.classList.remove('dragging'); mark(null); drag = null;
}
function drop(x, y){
  const t = dayAt(x, y), from = drag.from;
  endDrag();
  swallowClick = true; setTimeout(() => swallowClick = false, 50);
  if (t) moveSession(from, t.dataset.date);
}
document.addEventListener('click', ev => { if (swallowClick){ ev.stopPropagation(); ev.preventDefault(); } }, true);

document.addEventListener('pointerdown', ev => {
  const el = ev.pointerType === 'mouse' && ev.button === 0 && sessionAt(ev.target);
  if (el) press = { el, x:ev.clientX, y:ev.clientY };
});
document.addEventListener('pointermove', ev => {
  if (ev.pointerType !== 'mouse') return;
  if (drag) return moveDrag(ev.clientX, ev.clientY);
  if (press && Math.hypot(ev.clientX - press.x, ev.clientY - press.y) > 6){ const el = press.el; press = null; startDrag(el, ev.clientX, ev.clientY); }
});
document.addEventListener('pointerup', ev => {
  if (ev.pointerType !== 'mouse') return;
  if (drag) drop(ev.clientX, ev.clientY); else press = null;
});

document.addEventListener('touchstart', ev => {
  endDrag();
  const el = ev.touches.length === 1 && sessionAt(ev.target); if (!el) return;
  const t = ev.touches[0];
  press = { el, x:t.clientX, y:t.clientY, timer:setTimeout(() => { const s = press; press = null; startDrag(s.el, s.x, s.y); if (navigator.vibrate) navigator.vibrate(10); }, 300) };
}, { passive:true });
document.addEventListener('touchmove', ev => {
  const t = ev.touches[0];
  if (drag){ ev.preventDefault(); return moveDrag(t.clientX, t.clientY); }
  if (press && Math.hypot(t.clientX - press.x, t.clientY - press.y) > 10) endDrag();   /* it is a scroll */
}, { passive:false });
document.addEventListener('touchend', ev => {
  if (!drag) return endDrag();
  ev.preventDefault();
  if (drag.far) return drop(drag.x, drag.y);
  const el = drag.el; endDrag(); el.click();            /* held but not moved: same as a tap */
}, { passive:false });
document.addEventListener('touchcancel', endDrag);
document.addEventListener('contextmenu', ev => { if (ev.target.closest && ev.target.closest('.week')) ev.preventDefault(); });

/* A tap anywhere else in the pop-up folds the two choices back into Edit. */
if (typeof document !== 'undefined') document.addEventListener('click', ev => {
  const m = document.querySelector('.editmenu.open');
  if (m && !m.contains(ev.target)){ m.classList.remove('open'); const b = m.querySelector('.dd'); if (b) b.setAttribute('aria-expanded', 'false'); }
});

/* Swipe a set to the left to remove it: it follows the finger (or the mouse), a red trash grows in behind it, and letting go past
   the line takes the set out with the row closing up; short of the line it springs back.
   A workout in History (data-ask) works the same way, and asks before it is deleted. */
let rowSwipe = null, noClickUntil = 0, swipedOut = null;          /* swipedOut: the History card that is out while its delete is asked, so a redraw (a sync) keeps it out */
document.addEventListener('pointerdown', ev => {
  if (rowSwipe || (ev.pointerType === 'mouse' && ev.button !== 0)) return;
  const row = ev.target.closest && ev.target.closest('.swrow'); if (!row) return;
  const card = !!row.dataset.ask;
  if (ev.pointerType === 'mouse' && !card && ev.target.closest('input,select,textarea,button')) return;      /* a mouse drag in a box selects text */
  rowSwipe = { row, dir:-1, front:row.querySelector('.swfront'), bg:row.querySelector('.swbg'), id:ev.pointerId, x:ev.clientX, y:ev.clientY, on:false, off:0, th:Math.min(110, row.offsetWidth * .35) };
});
document.addEventListener('pointermove', ev => {
  const s = rowSwipe; if (!s || ev.pointerId !== s.id) return;
  const dx = (ev.clientX - s.x) * -s.dir, dy = ev.clientY - s.y;          /* negative is the way this row swipes */
  if (!s.on){
    if (Math.abs(dy) > 8 && Math.abs(dy) > Math.abs(dx)){ rowSwipe = null; return; }       /* scrolling */
    if (dx > 8 && dx > Math.abs(dy)){ s.wrong = true; return; }          /* to the right does nothing, and does not count as a tap */
    if (dx > -10 || -dx < Math.abs(dy) * 1.5) return;
    s.on = true; s.row.classList.add('swiping'); s.row.classList.toggle('toleft', s.dir < 0); s.front.style.transition = s.bg.style.transition = 'none';
    try { s.front.setPointerCapture(s.id); } catch (e) {}
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  }
  ev.preventDefault();
  s.off = Math.max(-s.row.offsetWidth, Math.min(0, dx + 10));
  s.front.style.transform = `translateX(${s.off * -s.dir}px)`; s.bg.style.width = -s.off + 'px';
  s.bg.style.setProperty('--p', Math.min(1, -s.off / s.th)); s.bg.classList.toggle('armed', -s.off >= s.th);
});
const endRowSwipe = ev => {
  const s = rowSwipe; if (!s || ev.pointerId !== s.id) return; rowSwipe = null;
  if (!s.on){ if (s.wrong) noClickUntil = Date.now() + 60; return; }
  noClickUntil = Date.now() + 60;
  let { row, front, bg } = s; const { dir, th } = s, T = 'transform .2s cubic-bezier(.4,0,.2,1), width .2s cubic-bezier(.4,0,.2,1)';
  front.style.transition = bg.style.transition = T;
  const again = () => {          /* the screen was redrawn while it asked: carry on with the new copy of the card */
    swipedOut = null; if (row.isConnected) return;
    const r = [...document.querySelectorAll('.hswipe .swrow')].find(x => x.dataset.id === row.dataset.id); if (!r) return;
    row = r; front = r.querySelector('.swfront'); bg = r.querySelector('.swbg'); r.getBoundingClientRect(); front.style.transition = bg.style.transition = T.replace(/\.2s/g, '.3s');
  };
  const away = () => {
    again();
    front.style.transform = `translateX(${dir * 105}%)`; bg.style.width = '100%';
    const h = row.offsetHeight; row.style.height = h + 'px'; row.getBoundingClientRect();
    row.style.transition = 'height .22s .12s cubic-bezier(.4,0,.2,1), padding .22s .12s, margin .22s .12s, opacity .22s .12s';
    row.style.height = '0'; row.style.paddingTop = row.style.marginTop = row.style.marginBottom = '0'; row.style.opacity = '0';
    setTimeout(() => ACT[row.dataset.del || 'pwrm']({ ...row.dataset }), 360);
  };
  const back = () => {
    again();
    front.style.transform = ''; bg.style.width = '0';
    setTimeout(() => { if (row.isConnected) row.classList.remove('swiping'); }, 320);
  };
  if (ev.type !== 'pointerup' || -s.off < th) return back();
  if (!row.dataset.ask) return away();
  front.style.transition = bg.style.transition = T.replace(/\.2s/g, '.3s');
  front.style.transform = `translateX(${dir * 105}%)`; bg.style.width = '100%';          /* all the way out, and it stays out while it asks */
  swipedOut = { id:row.dataset.id, dir };
  ACT[row.dataset.ask]({ ...row.dataset }, away, back);
};
document.addEventListener('pointerup', endRowSwipe);
document.addEventListener('pointercancel', endRowSwipe);
document.addEventListener('click', ev => { if (Date.now() < noClickUntil){ ev.stopPropagation(); ev.preventDefault(); } }, true);
