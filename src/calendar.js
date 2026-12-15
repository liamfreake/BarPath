/* ---------- inside one block: every week on a calendar, then how each lift progresses ---------- */
function rxText(it){
  const ex = exOf(it.exId);
  return it.rows.filter(r => !r.warm).map(r => {
    if (isCardio(ex)) return `${r.sets > 1 ? r.sets + ' × ' : ''}${r.min || '-'} min`;
    const sets = +r.setsHi > +r.sets ? `${r.sets}-${r.setsHi}` : r.sets, reps = +r.repsHi > +r.reps ? `${r.reps}-${r.repsHi}` : r.reps;
    const how = r.mode === 'speed' ? `, ${+r.speed || .75} m/s or faster` : r.val === '' || r.mode === 'none' ? '' : r.mode === 'rpe' ? ` @${effortRange(r)}` : r.mode === 'pct' ? ` at ${r.val}%` : `, ${r.val} ${u()}`;
    return `${sets} × ${reps}${how}`;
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
const progText = (b, exId, later) => Array.from({ length:b.weeks }, (_, w) => { const r = weekRow(S, b, exId, w, later); return r ? `W${w + 1} ${+r.sets > 0 ? rxText({ exId, rows:[{ ...r, warm:false }] }) : 'off'}` : ''; }).filter(Boolean).join('; ');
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
  let h = '<h3>Progressive overload</h3>';
  if (!b.progress) return h + `<p class="mute">Off for this block, so every week uses the sets saved in each workout.</p><button class="btn wide" data-act="progon">Turn it on</button>`;
  const lifts = liftsIn(p, b);
  if (!lifts.length) return h + '<p class="mute">Add a lift to the calendar and each exercise in it gets its own week-by-week plan here.</p>';
  return h + lifts.map(id => {
    const cat = catIn(S, b, id), custom = b.prog && b.prog[id] && (b.prog[id].weeks || b.prog[id].second);
    return `<div class="prog"><header><b>${esc(exOf(id).name)}</b><select data-g="cat" data-ex="${esc(id)}" aria-label="Kind of lift for ${esc(exOf(id).name)}">${options(CATS, cat)}</select></header>
      ${cat === 'own' ? '<p class="mute">Uses the sets saved in the workout.</p>' : `<p class="mute">${custom ? 'Your own. ' : ''}${esc(progText(b, id))}</p>${twiceIn(p, b, id) && progText(b, id, true) !== progText(b, id) ? `<p class="mute">Later days that week: ${esc(progText(b, id, true))}</p>` : ''}<div class="row"><button class="btn sm" data-act="progedit" data-ex="${esc(id)}">Edit weeks</button>${twiceIn(p, b, id) ? `<button class="btn sm" data-act="progedit" data-ex="${esc(id)}" data-later="1">Edit later days</button>` : ''}</div>`}</div>`;
  }).join('');
}
/* The same weeks, as fields in the exercise card of a block's workout. The block's own steps are the starting values; a change is saved at once. */
function progWeeks(b, exId){
  const field = (w, k, label, value, mode = 'numeric') => `<label class="field"><span>${label}</span><input data-pw="${k}" data-wk="${w}" data-ex="${esc(exId)}" inputmode="${mode}" value="${esc(value ?? '')}"></label>`;
  return Array.from({ length:b.weeks }, (_, w) => {
    const r = weekRow(S, b, exId, w); if (!r) return '';
    const at = `data-wk="${w}" data-ex="${esc(exId)}"`;
    return `<div class="pweek"><b>Week ${w + 1}</b>
      <div class="wkgrid">${field(w, 'sets', 'Sets', r.sets)}${field(w, 'reps', 'Reps', r.reps)}${field(w, 'repsHi', 'Reps up to', r.repsHi)}<label class="field wide2"><span>Weight by</span><select data-pw="mode" ${at}>${options(SET_BY(), r.mode)}</select></label>
      ${r.mode === 'none' ? '' : r.mode === 'rpe' ? `<label class="field"><span>${effortName()}</span><select data-pw="val" ${at}>${options(RPES.slice(2).map(v => [v, effortLabel(v)]), r.val)}</select></label>` : field(w, 'val', r.mode === 'pct' ? 'Percent' : r.mode === 'speed' ? 'Start at % of max' : 'Weight, ' + u(), r.val, 'decimal')}
      ${r.mode === 'rpe' ? `<label class="field"><span>${effortName()} up to</span><select data-pw="valHi" ${at}>${options([['', 'No range'], ...RPES.slice(2).map(v => [v, effortLabel(v)])], r.valHi ?? '')}</select></label>` : ''}
      ${r.mode === 'speed' ? field(w, 'speed', 'Slowest m/s', r.speed, 'decimal') : ''}</div></div>`;
  }).join('');
}
function weekEdit(el, committed){
  const a = view.arg, p = planById(a.pid), e = p && p.entries.find(x => x.id === a.eid), b = e && p.blocks.find(x => x.id === e.blockId);
  if (!b) return;
  const exId = el.dataset.ex, k = el.dataset.pw, cur = (b.prog && b.prog[exId]) || {};
  const rows = Array.from({ length:b.weeks }, (_, i) => ({ ...((cur.weeks && cur.weeks[i]) || weekRow(S, b, exId, i)) }));
  const r = rows[+el.dataset.wk];
  if (k === 'mode'){
    if (!committed || r.mode === el.value) return;
    r.mode = el.value; r.val = r.mode === 'rpe' ? 8 : r.mode === 'pct' ? 75 : r.mode === 'speed' ? 60 : ''; delete r.valHi;
    if (r.mode === 'speed') r.speed = .75;
  } else r[k] = el.value === '' ? '' : toNum(el.value);
  freezeBlock(p, b);
  b.prog = { ...b.prog, [exId]:{ ...cur, cat:catIn(S, b, exId), weeks:rows } };
  save();
  if (committed && (k === 'mode')) render();
}
/* Each week of one lift. Changes are held in the pop-up until saved. */
function progSheet(ctx){
  const old = $('.sheet'), top = old ? old.scrollTop : 0;
  const field = (w, k, label, value, mode = 'numeric') => `<label class="field"><span>${label}</span><input data-g="${k}" data-k="${w}" inputmode="${mode}" value="${esc(value ?? '')}"></label>`;
  sheet(`<h2>${esc(exOf(ctx.exId).name)}${ctx.later ? ', later days' : ''}</h2>${ctx.later ? '<p class="mute">Used the second and any further time the lift is trained in a week. 0 sets leaves it out that week.</p>' : ''}${ctx.rows.map((r, w) => `<div class="pweek"><b>Week ${w + 1}</b>
    <div class="four">${field(w, 'sets', 'Sets', r.sets)}${field(w, 'reps', 'Reps', r.reps)}${field(w, 'repsHi', 'up to', r.repsHi)}<span></span></div>
    <div class="two"><label class="field"><span>Set the weight by</span><select data-g="mode" data-k="${w}">${options(SET_BY(), r.mode)}</select></label>
    ${r.mode === 'none' ? '<span></span>' : r.mode === 'rpe' ? `<label class="field"><span>${effortName()}</span><select data-g="val" data-k="${w}">${options(RPES.slice(2).map(v => [v, effortLabel(v)]), r.val)}</select></label>` : field(w, 'val', r.mode === 'pct' ? 'Percent' : r.mode === 'speed' ? 'Start at % of max' : 'Weight, ' + u(), r.val, 'decimal')}</div>
    ${r.mode === 'rpe' ? `<div class="two"><label class="field"><span>Up to (optional)</span><select data-g="valHi" data-k="${w}">${options([['', 'No range'], ...RPES.slice(2).map(v => [v, effortLabel(v)])], r.valHi ?? '')}</select></label><span></span></div>` : ''}
    ${r.mode === 'speed' ? `<div class="two">${field(w, 'speed', 'Slowest bar speed, m/s', r.speed, 'decimal')}<span></span></div>` : ''}</div>`).join('')}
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
  const r = sheetCtx.rows[+el.dataset.k];
  if (k === 'mode'){
    if (!committed || r.mode === el.value) return;
    r.mode = el.value; r.val = r.mode === 'rpe' ? 8 : r.mode === 'pct' ? 75 : r.mode === 'speed' ? 60 : ''; delete r.valHi;
    if (r.mode === 'speed') r.speed = .75;
    return progSheet(sheetCtx);
  }
  r[k] = el.value === '' ? '' : toNum(el.value);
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
    progSheet({ exId:d.ex, bid:b.id, later, rows:Array.from({ length:b.weeks }, (_, w) => ({ ...weekRow(S, b, d.ex, w, later) })) });
  },
  progsave(){
    const p = curBlockPlan(), b = curBlock(), { exId, rows, later } = sheetCtx;
    if (rows.some(r => !(+r.sets >= (later ? 0 : 1)) || (+r.sets > 0 && !(+r.reps >= 1)))) return toast(later ? 'Each week needs a number of sets, and reps if it has sets.' : 'Every week needs at least one set and one rep.');
    freezeBlock(p, b);
    b.prog = { ...b.prog, [exId]:{ ...(b.prog || {})[exId], cat:catIn(S, b, exId), [later ? 'second' : 'weeks']:rows } };
    save(); closeSheet(); render();
  },
  progreset(){
    const p = curBlockPlan(), b = curBlock(), { exId, later } = sheetCtx, keep = { ...(b.prog || {})[exId], cat:catIn(S, b, exId) };
    freezeBlock(p, b);
    delete keep[later ? 'second' : 'weeks'];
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
      <button class="btn pri wide" data-act="sessedit">${repeats ? 'Edit for the whole block' : 'Edit'}</button>
      ${repeats && !done && !skipped ? `<button class="btn wide" data-act="editocc" ${at}>Edit this date only</button>` : ''}
      <div class="two"><button class="btn wide" data-act="copysess">Copy</button><button class="btn wide" data-act="movesess" ${done || skipped ? 'disabled' : ''}>Move</button></div>
      <button class="btn wide" data-act="occ" ${at}>${done ? 'See what you did' : 'Start or skip'}</button>
      ${done && !repeats ? '' : '<button class="btn wide bad" data-act="rmsess">Remove</button>'}<button class="btn wide" data-act="close">Close</button>`, { e:d.e, n:+d.n });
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
