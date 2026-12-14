/* ---------- the block builder: type, length and a week you can rearrange by dragging ---------- */
function rxText(it){
  const ex = exOf(it.exId);
  return it.rows.filter(r => !r.warm).map(r => {
    if (isCardio(ex)) return `${r.sets > 1 ? r.sets + ' × ' : ''}${r.min || '-'} min`;
    const sets = +r.setsHi > +r.sets ? `${r.sets}-${r.setsHi}` : r.sets, reps = +r.repsHi > +r.reps ? `${r.reps}-${r.repsHi}` : r.reps;
    const how = r.val === '' || r.mode === 'none' ? '' : r.mode === 'rpe' ? ` @${effortLabel(+r.val)}` : r.mode === 'pct' ? ` at ${r.val}%` : `, ${r.val} ${u()}`;
    return `${sets} × ${reps}${how}`;
  }).join('; ');
}

SCREENS.block = a => {
  const p = planById(a.pid), i = p ? p.blocks.findIndex(b => b.id === a.bid) : -1;
  if (i < 0) return head('Block removed');
  const b = p.blocks[i], range = blockRanges(p)[b.id];
  const now = today(), auto = now >= range.start && now <= range.end ? Math.floor(diffDays(range.start, now) / 7) : 0;
  const wk = Math.min(b.weeks - 1, Math.max(0, view.week ?? auto)), first = addDays(range.start, wk * 7);
  const occ = occurrences(p, first, addDays(first, 6)).filter(o => !(o.override && o.override.moved) && workoutById(o.entry.workoutId));

  let h = head(blockTitle(b, i)) + `<p class="mute">Block type. Pick one or combine several.</p>
    <div class="chips" role="group" aria-label="Block type">${EMPHASES.map(x => `<button data-act="emph" data-i="${i}" data-k="${x}" aria-pressed="${b.emph.includes(x)}">${x}</button>`).join('')}</div>
    <label class="field"><span>Or type your own</span><input data-p="bnote" data-i="${i}" value="${esc(b.note)}"></label>
    <div class="two"><label class="field"><span>Length</span><select data-p="bweeks" data-i="${i}">${options(Array.from({ length:24 }, (_, k) => [k + 1, `${k + 1} ${k ? 'weeks' : 'week'}`]), b.weeks)}</select></label>
    ${i === 0 ? `<label class="field"><span>Starts</span><input type="date" data-p="start" value="${p.start}"></label>` : `<label class="field"><span>Starts after block ${i}</span><input value="${day(range.start)}" disabled></label>`}</div>
    <h2>Calendar</h2><p class="mute">Drag ⠿ to move a lift or a whole workout to another day. Tap a name for more options.</p>
    <div class="weeknav"><button class="btn sm" data-act="week" data-k="${wk - 1}" ${wk ? '' : 'disabled'} aria-label="Previous week">‹</button><b>Week ${wk + 1} of ${b.weeks}</b><button class="btn sm" data-act="week" data-k="${wk + 1}" ${wk < b.weeks - 1 ? '' : 'disabled'} aria-label="Next week">›</button></div>
    <div class="week">`;
  for (let k = 0; k < 7; k++){
    const date = addDays(first, k);
    h += `<section class="day ${date === now ? 'today' : ''}" data-date="${date}"><header><b>${day(date, { weekday:'short', day:'numeric' })}</b><button class="btn sm" data-act="dayadd" data-date="${date}" aria-label="Add a workout on ${day(date)}">+</button></header>`;
    occ.filter(o => o.date === date).forEach(o => {
      const w = workoutById(o.entry.workoutId), ov = o.override, skipped = ov && ov.skip, done = doneSession(p.id, o.entry.id, o.n);
      const at = `data-pid="${p.id}" data-e="${o.entry.id}" data-n="${o.n}"`, fixed = done || skipped;
      h += `<div class="wo ${skipped ? 'skipped' : ''}" ${at} data-date="${date}"><div class="wohead">${fixed ? '<span class="grip" aria-hidden="true">' + (done ? '✓' : '') + '</span>' : `<span class="grip" data-drag="workout" aria-hidden="true">⠿</span>`}<button data-act="occ" ${at}>${esc(w.name || 'Workout')}</button></div>`;
      itemsOn(S, o).forEach((it, x) => {
        h += `<div class="lift">${fixed ? '<span class="grip"></span>' : `<span class="grip" data-drag="lift" data-x="${x}" aria-hidden="true">⠿</span>`}<button data-act="liftmenu" ${at} data-x="${x}">${esc(exOf(it.exId).name)}<small>${esc(rxText(it))}</small></button></div>`;
      });
      h += '</div>';
    });
    h += '</section>';
  }
  return h + `</div><button class="btn wide bad" data-act="rmblock" data-i="${i}">Remove block</button>`;
};

const curBlockPlan = () => planById(view.arg.pid);
function weekDates(){ return [...document.querySelectorAll('.day')].map(d => d.dataset.date); }

/* Perform a move; `what` is a workout or one lift inside it. */
function applyMove(what, to, scope){
  const p = curBlockPlan(), from = { entryId:what.e, n:what.n };
  const moved = what.x == null ? moveWorkout(S, p, from, to.date, scope) : moveExercise(S, p, from, what.x, to, scope, uid);
  if (!moved) return;
  prune(); save(); closeSheet(); render();
}
/* Repeating workouts need to know whether the move is for this week or every week. */
function requestMove(what, to){
  const p = curBlockPlan(), e = p.entries.find(x => x.id === what.e), week = weekDates();
  const src = occurrences(p).find(o => o.entry.id === what.e && o.n === what.n);
  if (!e || !src || (src.date === to.date && (what.x == null || !to.entryId || (to.entryId === what.e && to.n === what.n)))) return;
  if (e.repeat === 'none' || !week.includes(to.date)) return applyMove(what, to, 'one');
  sheet(`<h2>Move to ${day(to.date, { weekday:'long' })}</h2><p>${esc(what.label)}</p>
    <button class="btn pri wide" data-act="movescope" data-k="one">This week only</button><button class="btn wide" data-act="movescope" data-k="all">This week and later</button><button class="btn wide" data-act="close">Cancel</button>`, { what, to });
}

Object.assign(ACT, {
  week(d){ view.week = +d.k; render(); },
  dayadd(d){ entrySheet(curBlockPlan(), null, { blockId:view.arg.bid, date:d.date }); },
  movescope(d){ const { what, to } = sheetCtx; closeSheet(); applyMove(what, to, d.k); },
  /* The same moves without dragging. */
  liftmenu(d){
    const p = curBlockPlan(), o = occurrences(p).find(x => x.entry.id === d.e && x.n === +d.n), name = exOf(itemsOn(S, o)[+d.x].exId).name;
    const what = { e:d.e, n:+d.n, x:+d.x, label:name }, fixed = doneSession(p.id, d.e, +d.n) || (o.override && o.override.skip);
    sheet(`<h2>${esc(name)}</h2>${fixed ? '<p class="mute">This date is already done or skipped.</p>' : `<p class="mute">Move to</p><div class="chips">${weekDates().filter(x => x !== o.date).map(x => `<button data-act="moveto" data-date="${x}">${day(x, { weekday:'short', day:'numeric' })}</button>`).join('')}</div>`}
      <button class="btn wide" data-act="editocc" data-pid="${p.id}" data-e="${d.e}" data-n="${d.n}">Change sets, reps or weight for this date</button>
      <button class="btn wide" data-act="exercise" data-id="${esc(itemsOn(S, o)[+d.x].exId)}">See exercise history</button><button class="btn wide" data-act="close">Close</button>`, { what });
  },
  moveto(d){ const { what } = sheetCtx; closeSheet(); requestMove(what, { date:d.date }); }
});

/* Pointer events, because the browser's built-in drag and drop is unreliable with a finger. */
let drag = null;
function dropTarget(x, y){
  const el = document.elementFromPoint(x, y), d = el && el.closest('.day');
  if (!d) return null;
  const w = el.closest('.wo');
  return { dayEl:d, woEl: drag.what.x != null && w && !w.classList.contains('skipped') ? w : null };
}
function mark(t){
  document.querySelectorAll('.over-drop').forEach(e => e.classList.remove('over-drop'));
  if (t) (t.woEl || t.dayEl).classList.add('over-drop');
}
function dragFrame(){
  if (!drag) return;
  const edge = drag.y < 90 ? -9 : drag.y > innerHeight - 130 ? 9 : 0;   /* scroll while held near an edge */
  if (edge && drag.far){ scrollBy(0, edge); mark(dropTarget(drag.x, drag.y)); }
  drag.frame = requestAnimationFrame(dragFrame);
}
function endDrag(){
  if (!drag) return;
  cancelAnimationFrame(drag.frame); drag.ghost.remove(); drag.row.classList.remove('dragging'); mark(null); drag = null;
}
document.addEventListener('pointerdown', ev => {
  const g = ev.target.closest('[data-drag]');
  if (!g || drag || !S) return;
  ev.preventDefault();
  const wo = g.closest('.wo'), lift = g.dataset.drag === 'lift', row = lift ? g.closest('.lift') : wo;
  const label = row.querySelector('button').firstChild.textContent;
  const ghost = document.createElement('div'); ghost.className = 'ghost'; ghost.textContent = label;
  ghost.style.left = ev.clientX + 'px'; ghost.style.top = ev.clientY + 'px'; document.body.appendChild(ghost);
  row.classList.add('dragging');
  drag = { what:{ e:wo.dataset.e, n:+wo.dataset.n, x: lift ? +g.dataset.x : null, label }, ghost, row, x:ev.clientX, y:ev.clientY, x0:ev.clientX, y0:ev.clientY, far:false, id:ev.pointerId };
  drag.frame = requestAnimationFrame(dragFrame);
});
document.addEventListener('pointermove', ev => {
  if (!drag || ev.pointerId !== drag.id) return;
  drag.x = ev.clientX; drag.y = ev.clientY;
  drag.far = drag.far || Math.hypot(drag.x - drag.x0, drag.y - drag.y0) > 8;
  drag.ghost.style.left = drag.x + 'px'; drag.ghost.style.top = drag.y + 'px';
  mark(dropTarget(drag.x, drag.y));
});
document.addEventListener('pointerup', ev => {
  if (!drag || ev.pointerId !== drag.id) return;
  const t = drag.far && dropTarget(ev.clientX, ev.clientY), what = drag.what;
  endDrag();
  if (!t) return;
  requestMove(what, { date:t.dayEl.dataset.date, ...(t.woEl ? { entryId:t.woEl.dataset.e, n:+t.woEl.dataset.n } : {}) });
});
document.addEventListener('pointercancel', endDrag);
