/* ---------- plans: optional blocks, repeating workouts, one-off edits ---------- */
const TYPES = [['primer','Primer'],['workout','Workout'],['finisher','Finisher'],['cardio','Cardio']];
const typeName = t => (TYPES.find(x => x[0] === t) || TYPES[1])[1];
const EMPHASES = ['Hypertrophy','Strength (general)','Strength (concentric)','Strength (eccentric)','Strength (isometric)','Power','Speed'];
/* Starting points for new exercises in a block with this emphasis. All are editable. */
const SUGGESTED = {
  'Hypertrophy':{ sets:3, reps:8, repsHi:12, val:8 }, 'Strength (general)':{ sets:4, reps:4, repsHi:6, val:8 },
  'Strength (concentric)':{ sets:4, reps:3, repsHi:5, val:8 }, 'Strength (eccentric)':{ sets:3, reps:4, repsHi:6, val:7.5 },
  'Strength (isometric)':{ sets:3, reps:3, repsHi:5, val:7 }, 'Power':{ sets:4, reps:2, repsHi:3, val:7 }, 'Speed':{ sets:6, reps:2, repsHi:3, val:6 }
};
const suggestLine = emph => { const g = SUGGESTED[emph]; return g ? `<p class="mute">Suggested for ${emph.toLowerCase()}: ${g.sets} sets of ${g.reps}-${g.repsHi} at ${effortName()} ${effortLabel(g.val)}.</p>` : ''; };
function curEmph(){
  if (view.name !== 'occedit') return (workoutById(view.arg) || {}).emph;
  const p = planById(view.arg.pid), e = p.entries.find(x => view.arg.key.startsWith(x.id + '|'));
  const b = e && p.blocks.find(x => x.id === e.blockId);
  return b && b.emph[0];
}
const REPEATS = [['none','Does not repeat'],['weekly','Every week'],['biweekly','Every 2 weeks'],['monthly','Every month']];
const today = () => isoOf(new Date());
const day = (iso, opts = { weekday:'short', month:'short', day:'numeric' }) => parseIso(iso).toLocaleDateString(undefined, opts);
const planById = id => S.plans.find(p => p.id === id);
const workoutById = id => S.workouts.find(w => w.id === id);
const saved = () => S.workouts.filter(w => !w.planOnly);
const doneSession = (planId, entryId, n) => S.sessions.find(s => s.planRef && s.planRef.planId === planId && s.planRef.entryId === entryId && s.planRef.n === n);

/* Plan-only workouts that nothing points to any more are thrown away. */
function prune(){
  const used = new Set(S.plans.flatMap(p => p.entries.map(e => e.workoutId)));
  S.workouts = S.workouts.filter(w => !w.planOnly || used.has(w.id));
}

SCREENS.build = () => head('Plans') + `<p class="mute">A workout is one session. A plan puts workouts on your calendar, with or without training blocks.</p>
  <h2>Plans</h2>${S.plans.length ? `<div class="list">${S.plans.map(p => `<button class="item" data-act="plan" data-id="${p.id}"><span class="grow"><b>${esc(p.name || 'Untitled plan')}</b><span class="mute">${p.entries.length} scheduled ${p.entries.length === 1 ? 'workout' : 'workouts'}${p.blocks.length ? `, ${p.blocks.length} ${p.blocks.length === 1 ? 'block' : 'blocks'}` : ''}</span></span></button>`).join('')}</div>` : ''}
  <button class="btn wide" data-act="newplan">New plan</button>
  <h2>Workouts</h2>${saved().length ? `<div class="list">${saved().map(w => `<button class="item" data-act="workout" data-id="${w.id}"><span class="grow"><b>${esc(w.name || 'Untitled workout')}</b><span class="mute">${typeName(w.type)}, ${w.items.length} ${w.items.length === 1 ? 'exercise' : 'exercises'}</span></span></button>`).join('')}</div>` : ''}
  <button class="btn wide" data-act="newworkout">New workout</button>`;

function entryText(p, e){
  const span = entrySpan(p, e), rep = (REPEATS.find(r => r[0] === e.repeat) || REPEATS[0])[1];
  if (e.repeat === 'none') return `${day(span.start)}, once`;
  return `${rep} from ${day(span.start, { month:'short', day:'numeric' })} to ${day(span.until, { month:'short', day:'numeric' })}`;
}

SCREENS.plan = id => {
  const p = planById(id);
  if (!p) return head('Plan deleted');
  const ranges = blockRanges(p);
  let h = head('Edit plan') + `<label class="field"><span>Name</span><input data-p="name" value="${esc(p.name)}" placeholder="e.g. Winter strength"></label>`;
  h += `<h2>Blocks</h2>`;
  if (!p.blocks.length) h += '<p class="mute">Optional. Add blocks to split the plan into phases with their own emphasis and length.</p>';
  else h += `<label class="field"><span>First block starts</span><input type="date" data-p="start" value="${p.start}"></label>`;
  p.blocks.forEach((b, i) => {
    h += `<div class="card"><label class="field"><span>Block ${i + 1}: ${day(ranges[b.id].start, { month:'short', day:'numeric' })} to ${day(ranges[b.id].end, { month:'short', day:'numeric' })}</span><input data-p="bname" data-i="${i}" value="${esc(b.name)}" placeholder="Block name"></label>
      <label class="field"><span>Length</span><select data-p="bweeks" data-i="${i}">${options(Array.from({ length:24 }, (_, k) => [k + 1, `${k + 1} ${k ? 'weeks' : 'week'}`]), b.weeks)}</select></label>
      <div class="chips" role="group" aria-label="Emphasis">${EMPHASES.map(x => `<button data-act="emph" data-i="${i}" data-k="${x}" aria-pressed="${b.emph.includes(x)}">${x}</button>`).join('')}</div>
      ${suggestLine(b.emph[0])}<label class="field"><span>Your own emphasis or notes</span><input data-p="bnote" data-i="${i}" value="${esc(b.note)}"></label>
      <button class="btn sm bad" data-act="rmblock" data-i="${i}">Remove block</button></div>`;
  });
  h += `<button class="btn wide" data-act="addblock">Add block</button><h2>Workouts in this plan</h2>`;
  if (p.entries.length) h += `<div class="list">${p.entries.map(e => { const w = workoutById(e.workoutId) || {}, b = p.blocks.find(x => x.id === e.blockId);
    return `<button class="item" data-act="entry" data-e="${e.id}"><span class="grow"><b>${esc(w.name || 'Untitled workout')}</b><span class="mute">${entryText(p, e)}${b ? `, ${esc(b.name || 'Block ' + (p.blocks.indexOf(b) + 1))}` : ''}</span></span><span class="mute">Edit</span></button>`; }).join('')}</div>`;
  h += `<button class="btn wide pri" data-act="entry">Add workout to plan</button>`;

  const occ = occurrences(p), from = view.allDates ? null : addDays(today(), -14);
  const shown = occ.filter(o => !from || o.date >= from), list = shown.slice(0, view.allDates ? 600 : 24);
  if (occ.length){
    h += '<h2>Schedule</h2><p class="mute">Tap a date to start it, change that one only, or skip it.</p>';
    let week = '';
    list.forEach(o => {
      const m = mondayOf(o.date);
      if (m !== week){
        const b = p.blocks.find(x => m <= ranges[x.id].end && addDays(m, 6) >= ranges[x.id].start);
        h += `${week ? '</div>' : ''}<p class="mute" style="margin:12px 0 4px">Week of ${day(m, { month:'long', day:'numeric' })}${b ? `: ${esc([b.name, ...b.emph, b.note].filter(Boolean).join(', '))}` : ''}</p><div class="list">`;
        week = m;
      }
      const w = workoutById(o.entry.workoutId) || {}, ov = o.override;
      const state = doneSession(p.id, o.entry.id, o.n) ? 'Done' : ov && ov.skip ? 'Skipped' : ov ? (ov.deload ? 'Deload' : 'Changed') : '';
      h += `<button class="item" data-act="occ" data-pid="${p.id}" data-e="${o.entry.id}" data-n="${o.n}"><span class="grow"><b>${esc(w.name || 'Untitled workout')}</b><span class="mute">${day(o.date)}</span></span><span class="mute">${state}</span></button>`;
    });
    h += '</div>';
    if (!view.allDates && (list.length < occ.length)) h += '<button class="link" data-act="alldates">Show every date</button>';
  }
  return h + '<button class="btn wide bad" data-act="delplan">Delete plan</button>';
};

function entrySheet(p, e){
  const b = e && e.blockId, span = e ? entrySpan(p, e) : null;
  const w = e && workoutById(e.workoutId);
  const list = [...saved(), ...(w && w.planOnly ? [w] : [])].map(x => [x.id, `${x.name || 'Untitled workout'} (${typeName(x.type).toLowerCase()})`]);
  sheet(`<h2>${e ? 'Edit scheduled workout' : 'Add workout to plan'}</h2>
    <label class="field"><span>Workout</span><select id="ew">${options([...list, ['__new', 'Build a new workout…']], e ? e.workoutId : (list[0] ? list[0][0] : '__new'))}</select></label>
    ${p.blocks.length ? `<label class="field"><span>Block</span><select id="eb">${options([['', 'No block'], ...p.blocks.map((x, i) => [x.id, x.name || `Block ${i + 1}`])], b || '')}</select></label>` : ''}
    <label class="field"><span>First date (leave as is to start with the block)</span><input type="date" id="ed" value="${span ? span.start : ''}"></label>
    <label class="field"><span>Repeat</span><select id="er">${options(REPEATS, e ? e.repeat : 'weekly')}</select></label>
    <label class="field"><span>Until (blank means end of block, or 8 weeks)</span><input type="date" id="eu" value="${e && e.repeat !== 'none' && (b ? e.untilOffset != null : e.until) ? span.until : ''}"></label>
    <button class="btn pri wide" data-act="saveentry" data-e="${e ? e.id : ''}">${e ? 'Save' : 'Add to plan'}</button>
    ${e ? `<button class="btn wide bad" data-act="rmentry" data-e="${e.id}">Remove from plan</button>` : ''}<button class="btn wide" data-act="close">Cancel</button>`);
}

Object.assign(ACT, {
  newplan(){ const p = { id:uid(), name:'', start:mondayOf(today()), blocks:[], entries:[], overrides:{} }; S.plans.push(p); save(); go('plan', p.id); },
  alldates(){ view.allDates = true; render(); },
  addblock(){ const p = curPlan(); p.blocks.push({ id:uid(), name:'', weeks:4, emph:[], note:'' }); save(); render(); },
  emph(d){ const b = curPlan().blocks[d.i]; b.emph = b.emph.includes(d.k) ? b.emph.filter(x => x !== d.k) : [...b.emph, d.k]; save(); render(); },
  rmblock(d){
    const p = curPlan(), b = p.blocks[d.i];
    ask('Remove this block?', 'Workouts scheduled inside it stay in the plan, on the same dates, outside any block.', 'Remove block', () => {
      p.entries.forEach(e => { if (e.blockId !== b.id) return; const s = entrySpan(p, e); Object.assign(e, { blockId:null, date:s.start, until:s.until }); delete e.offset; delete e.untilOffset; });
      p.blocks.splice(+d.i, 1); save(); render();
    });
  },
  entry(d){ const p = curPlan(); entrySheet(p, p.entries.find(e => e.id === d.e)); },
  saveentry(d){
    const p = curPlan(), old = p.entries.find(e => e.id === d.e);
    const blockId = ($('#eb') && $('#eb').value) || null, range = blockId ? blockRanges(p)[blockId] : null;
    let date = $('#ed').value; const until = $('#eu').value, repeat = $('#er').value;
    if (range && (!date || date < range.start || date > range.end)){
      if (date && !old) return toast(`Pick a date inside the block, ${day(range.start)} to ${day(range.end)}.`);
      date = range.start;
    }
    if (!date) date = today();
    if (until && repeat !== 'none' && until < date) return toast('The end date is before the first date.');
    let workoutId = $('#ew').value, made = null;
    if (workoutId === '__new'){ made = { id:uid(), name:'', type:'workout', items:[], planOnly:true, emph: blockId ? (p.blocks.find(x => x.id === blockId).emph[0] || '') : '' }; S.workouts.push(made); workoutId = made.id; }
    const e = { id:old ? old.id : uid(), workoutId, blockId, repeat };
    if (range){ e.offset = diffDays(range.start, date); e.untilOffset = until ? diffDays(range.start, until) : null; }
    else { e.date = date; e.until = until || null; }
    if (old) p.entries[p.entries.indexOf(old)] = e; else p.entries.push(e);
    prune(); save(); closeSheet();
    if (made) go('workout', made.id); else render();
  },
  rmentry(d){
    const p = curPlan();
    p.entries = p.entries.filter(e => e.id !== d.e);
    Object.keys(p.overrides).forEach(k => { if (k.startsWith(d.e + '|')) delete p.overrides[k]; });
    prune(); save(); closeSheet(); render();
  },
  occ(d){
    const p = planById(d.pid), o = occurrences(p).find(x => x.entry.id === d.e && x.n === +d.n), w = workoutById(o.entry.workoutId) || {};
    const at = `data-pid="${p.id}" data-e="${d.e}" data-n="${d.n}"`, ov = o.override, done = doneSession(p.id, d.e, +d.n);
    sheet(`<h2>${esc(w.name || 'Workout')}</h2><p class="mute">${day(o.date, { weekday:'long', month:'long', day:'numeric' })}</p>
      ${done ? `<button class="btn pri wide" data-act="summary" data-id="${done.id}">See what you did</button>` : `<button class="btn pri wide" data-act="startocc" ${at}>Start this workout</button>`}
      <button class="btn wide" data-act="editocc" ${at}>Change sets, reps or weight for this date</button>
      <button class="btn wide" data-act="skipocc" ${at}>${ov && ov.skip ? 'Put it back' : 'Skip this date'}</button>
      ${ov && !ov.skip ? `<button class="btn wide" data-act="resetocc" ${at}>Undo changes to this date</button>` : ''}
      <button class="btn wide" data-act="close">Close</button>`);
  },
  startocc(d){
    const p = planById(d.pid), o = occurrences(p).find(x => x.entry.id === d.e && x.n === +d.n), w = workoutById(o.entry.workoutId);
    if (!w) return toast('That workout no longer exists.');
    const ov = o.override && !o.override.skip ? o.override : null;
    closeSheet();
    startSession({ workout:ov ? { ...w, items:ov.items } : w, ref:{ planId:p.id, entryId:d.e, n:+d.n }, deload:ov && ov.deload });
  },
  editocc(d){
    const p = planById(d.pid), e = p.entries.find(x => x.id === d.e), key = occKey(d.e, +d.n);
    if (!p.overrides[key] || p.overrides[key].skip) p.overrides[key] = { items:JSON.parse(JSON.stringify(workoutById(e.workoutId).items)), deload:false };
    save(); closeSheet(); go('occedit', { pid:p.id, key, wid:e.workoutId, date:occurrences(p).find(x => x.entry.id === d.e && x.n === +d.n).date });
  },
  skipocc(d){ const p = planById(d.pid), k = occKey(d.e, +d.n); if (p.overrides[k] && p.overrides[k].skip) delete p.overrides[k]; else p.overrides[k] = { skip:true }; save(); closeSheet(); render(); },
  resetocc(d){ delete planById(d.pid).overrides[occKey(d.e, +d.n)]; save(); closeSheet(); render(); },
  delplan(){ const id = view.arg; ask('Delete this plan?', 'Your saved workouts and history stay.', 'Delete plan', () => { S.plans = S.plans.filter(p => p.id !== id); prune(); save(); back(); }); }
});
