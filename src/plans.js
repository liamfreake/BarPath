/* ---------- the plan: blocks strung together, repeating workouts, one-off edits ---------- */
const TYPES = [['primer','Primer'],['workout','Workout'],['finisher','Finisher'],['mobility','Mobility'],['cardio','Cardio']];
const typeName = t => (TYPES.find(x => x[0] === t) || TYPES[1])[1];
const EMPHASES = ['Hypertrophy','Strength (general)','Strength (concentric)','Strength (eccentric)','Strength (isometric)','Power','Speed'];
const REPEATS = [['none','Does not repeat'],['weekly','Every week'],['biweekly','Every 2 weeks'],['monthly','Every month']];
const today = () => isoOf(new Date());
const day = (iso, opts = { weekday:'short', month:'short', day:'numeric' }) => parseIso(iso).toLocaleDateString(undefined, opts);
const planById = id => S.plans.find(p => p.id === id);
let draft = null;   /* a workout begun with Add workout; it joins the saved ones only when Save is tapped */
const workoutById = id => S.workouts.find(w => w.id === id) || (draft && draft.id === id ? draft : undefined);
const saved = () => S.workouts.filter(w => !w.planOnly);
/* A block entry uses this saved workout, or the private copy a block makes when it is changed there (same name). */
const usesWorkout = w => e => { const x = workoutById(e.workoutId); return !!x && (x.id === w.id || (!!x.planOnly && x.name === w.name)); };
/* An opened saved-workout card: each exercise with its sets, like the calendar. A workout in a block takes its working sets
   from the block, so those of its next date on the calendar are shown. */
function workoutPreview(w){
  const p = mainPlan(), now = today(), mine = usesWorkout(w);
  const o = p ? occurrences(p).filter(x => x.date >= now && mine(x.entry) && !(x.override && x.override.skip) && !doneSession(p.id, x.entry.id, x.n)).sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : 0)[0] : null;
  const items = o ? itemsOn(S, o) : w.items;
  const when = o ? `<p class="mute">Sets for ${day(o.date, { weekday:'short', month:'short', day:'numeric' })}${o.block ? `, ${esc(blockTitle(o.block, p.blocks.indexOf(o.block)))}, week ${o.week + 1}` : ''}.</p>` : '';
  return when + `<ul class="lifts">${items.map(it => `<li><span>${esc(exOf(it.exId).name)}</span><span>${esc(rxText(it)) || 'No sets yet'}</span></li>`).join('') || '<li class="mute">No exercises yet</li>'}</ul>
    <div class="row"><button class="btn" data-act="workout" data-id="${w.id}">Edit workout</button></div>`;
}
/* In the saved-workout editor, an opened exercise also shows the working sets that each block using the workout gives it, week by week. */
function blockSetsFor(w){
  const p = mainPlan(), mine = usesWorkout(w);
  if (!p || !progresses(w)) return null;
  const uses = p.blocks.filter(b => b.progress && p.entries.some(e => e.blockId === b.id && mine(e)));
  if (!uses.length) return null;
  return exId => uses.filter(b => catIn(S, b, exId) !== 'own').map(b => {
    const weeks = Array.from({ length:b.weeks }, (_, k) => weekRows(S, b, exId, k));
    return `<div class="bweeks"><p class="mute">Working sets in ${esc(blockTitle(b, p.blocks.indexOf(b)))}, set by the block. Change them in the block on Plan.</p><ul class="lifts">${weeks.map((rows, k) => {
      const work = rows && rows.filter(r => +r.sets > 0);
      return `<li><span>Week ${k + 1}</span><span>${rows == null ? 'Its own sets, below' : work.length ? esc(rxText({ exId, rows:work })) : 'Not this week'}</span></li>`;
    }).join('')}</ul></div>`;
  }).join('');
}
const doneSession = (planId, entryId, n) => S.sessions.find(s => s.planRef && s.planRef.planId === planId && s.planRef.entryId === entryId && s.planRef.n === n);

/* Plan-only workouts that nothing points to any more are thrown away. */
function prune(){
  const used = new Set(S.plans.flatMap(p => p.entries.map(e => e.workoutId)));
  S.workouts = S.workouts.filter(w => !w.planOnly || used.has(w.id));
}

/* There is one plan. Data from before may hold several; the one in use is remembered and the rest are kept aside. */
function mainPlan(){
  let p = S.plans.find(x => x.id === S.planId);
  if (!p){
    const now = today();
    const covers = x => { const r = blockRanges(x); return x.blocks.some(b => now >= r[b.id].start && now <= r[b.id].end); };
    const used = [...S.plans].reverse().filter(x => x.blocks.length || x.entries.length);
    const lastTrained = [...S.sessions].reverse().map(s => s.planRef && used.find(x => x.id === s.planRef.planId)).find(Boolean);
    p = used.find(covers) || lastTrained || used[0];
    if (!p){ p = { id:uid(), name:'', start:mondayOf(now), blocks:[], entries:[], overrides:{} }; S.plans.push(p); }
    S.planId = p.id; save();
  }
  return p;
}

function entryText(p, e){
  const span = entrySpan(p, e), rep = (REPEATS.find(r => r[0] === e.repeat) || REPEATS[0])[1];
  if (e.repeat === 'none') return `${day(span.start)}, once`;
  return `${rep} from ${day(span.start, { month:'short', day:'numeric' })} to ${day(span.until, { month:'short', day:'numeric' })}`;
}

SCREENS.build = () => {
  const p = mainPlan(), ranges = blockRanges(p);
  let h = head('Plan') + '<h2>Blocks</h2>';
  if (!p.blocks.length) h += '<p class="mute">Your plan is a string of training blocks, one after another. Add the first one.</p>';
  if (p.blocks.length){
    h += `<div class="blocks ${p.blocks.length > 1 ? 'multi' : ''}">`;
    p.blocks.forEach((b, i) => {
      const open = view.open === b.id, r = ranges[b.id];
      h += `<section class="blk ${open ? 'open' : ''}" data-bi="${i}"><button class="item blockhead" data-act="block" data-bid="${b.id}" aria-expanded="${open}"${p.blocks.length > 1 ? ' aria-keyshortcuts="Shift+ArrowLeft Shift+ArrowRight"' : ''}><span class="tile-top"><span class="num">${i + 1}</span><span class="mute">${open ? 'Close' : 'Open'}</span></span><span class="tile-text"><b>${esc(blockTitle(b, i))}</b><span class="mute">${day(r.start, { month:'short', day:'numeric' })} to ${day(r.end, { month:'short', day:'numeric' })}</span><span class="mute">${b.weeks} ${b.weeks === 1 ? 'week' : 'weeks'}</span></span></button></section>`;
    });
    h += '</div>';
  }
  /* The open block's calendar sits under the whole list, so every block stays in view at the top. */
  const oi = p.blocks.findIndex(b => b.id === view.open);
  const unfold = view.unfold; view.unfold = false;     /* set by tapping a tile: the calendar and buttons grow open */
  if (oi >= 0) h += `<div class="blockopen ${unfold ? 'unfold' : ''}" id="blk-${p.blocks[oi].id}">${blockBody(p, p.blocks[oi])}</div>`;
  h += '<button class="btn wide pri" data-act="addblock">Add block</button>';
  const loose = p.entries.filter(e => !p.blocks.some(b => b.id === e.blockId));
  if (loose.length) h += `<h2>Not in a block</h2><div class="list">${loose.map(e => `<button class="item" data-act="entry" data-e="${e.id}"><span class="grow"><b>${esc((workoutById(e.workoutId) || {}).name || 'Untitled workout')}</b><span class="mute">${entryText(p, e)}</span></span><span class="mute">Edit</span></button>`).join('')}</div>`;
  h += `<h2>Saved workouts</h2>${saved().length ? `<div class="list split">${saved().map(w => xcard('w:' + w.id, `<span class="grow"><b>${esc(w.name || 'Untitled workout')}</b><span class="mute">${typeName(w.type)}, ${w.items.length} ${w.items.length === 1 ? 'exercise' : 'exercises'}</span></span>`, workoutPreview(w))).join('')}</div>` : ''}
    <button class="btn wide pri apart" data-act="newworkout">Add workout</button>`;
  const older = S.plans.filter(x => x !== p && (x.blocks.length || x.entries.length));
  if (older.length) h += `<h2>Earlier plans</h2><p class="mute">Made before there was a single plan. They are kept here and do not show on your Train screen.</p><div class="list">${older.map(x => `<div class="item"><span class="grow"><b>${esc(x.name || (x.blocks[0] ? blockTitle(x.blocks[0], 0) : 'Plan'))}</b><span class="mute">${x.blocks.length} ${x.blocks.length === 1 ? 'block' : 'blocks'}, ${x.entries.length} scheduled</span></span><button class="btn sm" data-act="useplan" data-id="${x.id}">Use</button><button class="btn sm bad" data-act="dropplan" data-id="${x.id}">Delete</button></div>`).join('')}</div>`;
  return h;
};

/* The pop-up that asks what a block is, for a new one or one being changed. */
function blockSheet(p, b){
  const i = b ? p.blocks.indexOf(b) : p.blocks.length, ranges = blockRanges(p);
  const start = i === 0 ? (p.blocks.length ? p.start : mondayOf(today())) : b ? ranges[b.id].start : addDays(ranges[p.blocks[i - 1].id].end, 1);
  const types = b ? b.emph : [];
  sheet(`<h2>${b ? 'Edit block' : 'Add block'}</h2><p class="mute">Block type. Pick one or combine several.</p>
    <div class="chips" role="group" aria-label="Block type">${EMPHASES.map(x => `<button data-act="spectype" data-k="${x}" aria-pressed="${types.includes(x)}">${x}</button>`).join('')}</div>
    <label class="field"><span>Or type your own</span><input id="bn" value="${esc(b ? b.note : '')}"></label>
    <div class="two"><label class="field"><span>Length</span><select id="bw">${options(Array.from({ length:24 }, (_, k) => [k + 1, `${k + 1} ${k ? 'weeks' : 'week'}`]), b ? b.weeks : 4)}</select></label>
    ${i === 0 ? `<label class="field"><span>Starts</span><input type="date" id="bs" value="${start}"></label>` : `<label class="field"><span>Starts after block ${i}</span><input value="${day(start)}" disabled></label>`}</div>
    <label class="row"><input type="checkbox" id="bp" ${!b || b.progress ? 'checked' : ''}> Progressive overload</label>
    <p class="mute">Each repeated lift changes week by week. You can change any week once the block has lifts in it.</p>
    <button class="btn pri wide" data-act="saveblock" data-bid="${b ? b.id : ''}">${b ? 'Save' : 'Add block'}</button><button class="btn wide" data-act="close">Cancel</button>`);
}

/* Where the row of blocks has been scrolled to, kept across redraws. */
let blocksX = 0;
document.addEventListener('scroll', ev => { const t = ev.target; if (t && t.classList && t.classList.contains('blocks')) blocksX = t.scrollLeft; }, true);
const trainedIn = (p, b) => S.sessions.some(s => s.planRef && s.planRef.planId === p.id && p.entries.some(e => e.blockId === b.id && e.id === s.planRef.entryId));
/* Before a block changes, dates already trained take a copy of what was planned. */
function freezeBlock(p, b){ p.entries.filter(e => e.blockId === b.id).forEach(e => freezeDone(S, p, e, n => !!doneSession(p.id, e.id, n))); }
/* Moves the block at `from` to land before position `to`, as the drag marker showed. Each block starts where the one before ends,
   so the dates and the lifts in them follow. Blocks you have trained in stay put, and so do those they would push along. */
function moveBlockTo(from, to){
  const p = curPlan(), dest = to > from ? to - 1 : to;
  if (!(from >= 0 && from < p.blocks.length) || dest === from) return false;
  if (p.blocks.slice(Math.min(from, dest), Math.max(from, dest) + 1).some(b => trainedIn(p, b))){ toast('A block you have already trained in cannot change places.'); return false; }
  moveTo(p.blocks, from, to); save(); render();
  return true;
}
/* The block being trained now, or the next one to start if today falls in a gap. */
function currentBlock(p){
  const now = today(), r = blockRanges(p);
  return p.blocks.find(b => r[b.id].start <= now && now <= r[b.id].end) || p.blocks.find(b => r[b.id].start > now) || null;
}
function openBlock(id){
  view.open = id; view.place = view.moved = null; render();
  const strip = document.querySelector('.blocks'), tile = strip && strip.querySelector('.blk.open');
  if (tile){                                    /* bring the open block into view along the row */
    const left = tile.offsetLeft - 8, right = tile.offsetLeft + tile.offsetWidth + 8 - strip.clientWidth;
    if (left < strip.scrollLeft) strip.scrollLeft = left; else if (right > strip.scrollLeft) strip.scrollLeft = right;
  }
  if (strip && strip.getBoundingClientRect().top < 0) strip.scrollIntoView({ block:'start' });   /* only scroll when the row has gone off the top */
}

function entrySheet(p, e, at = {}){
  const b = e ? e.blockId : at.blockId, span = e ? entrySpan(p, e) : null, fixed = !e && at.blockId;   /* added from inside a block */
  const w = e && workoutById(e.workoutId);
  const names = [...saved(), ...(w && w.planOnly ? [w] : [])].map(x => x.name).filter(Boolean);
  sheet(`<h2>${e ? 'Edit scheduled workout' : 'Add a lift'}</h2>
    <label class="field"><span>Workout name</span><input id="ew" list="wl" autocomplete="off" value="${esc(w ? w.name : '')}" placeholder="e.g. Lower A"></label>
    <datalist id="wl">${[...new Set(names)].map(n => `<option value="${esc(n)}">`).join('')}</datalist>
    <p class="mute">Type a new name to build a workout, or the name of a saved one to use it.</p>
    ${fixed ? `<input type="hidden" id="eb" value="${b}">` : p.blocks.length ? `<label class="field"><span>Block</span><select id="eb">${options([['', 'No block'], ...p.blocks.map((x, i) => [x.id, blockTitle(x, i)])], b || '')}</select></label>` : ''}
    <label class="field"><span>First date (leave as is to start with the block)</span><input type="date" id="ed" value="${span ? span.start : at.date || ''}"></label>
    <label class="field"><span>Repeat</span><select id="er">${options(REPEATS, e ? e.repeat : 'weekly')}</select></label>
    <label class="field"><span>Until (blank means end of block, or 8 weeks)</span><input type="date" id="eu" value="${e && e.repeat !== 'none' && (b ? e.untilOffset != null : e.until) ? span.until : ''}"></label>
    <button class="btn pri wide" data-act="saveentry" data-e="${e ? e.id : ''}">${e ? 'Save' : 'Add'}</button>
    ${e ? `<button class="btn wide bad" data-act="rmentry" data-e="${e.id}">Remove from plan</button>` : ''}<button class="btn wide" data-act="close">Cancel</button>`);
}

/* Closing a block. The tile turns back to closed at once (colours ease over). The calendar rolls up into it: the lowest rows on screen
   fade and lift first, the top ones last. The space closes from the height that is on screen, not the block's full height, so a tall
   block is seen moving from the first frame instead of vanishing at the end. */
const FOLD_MS = 460;
function foldBlock(box){
  const tile = document.querySelector('.blk.open');
  if (tile){
    tile.classList.remove('open');
    const hd = tile.querySelector('.blockhead'), lab = hd && hd.querySelector('.tile-top .mute');
    if (hd) hd.setAttribute('aria-expanded', 'false');
    if (lab){ lab.classList.add('swap'); setTimeout(() => { lab.textContent = 'Open'; lab.classList.remove('swap'); }, 120); }
  }
  const r = box.getBoundingClientRect(), h = Math.max(1, Math.min(r.height, window.innerHeight - r.top + 40));
  box.querySelectorAll('.blockbody > :not(.week), .week > *').forEach(el => {
    const t = el.getBoundingClientRect().top - r.top;
    if (t <= h) el.style.transitionDelay = Math.round((1 - Math.max(0, t) / h) * 170) + 'ms';
  });
  box.style.height = h + 'px'; box.classList.add('shutting');
  box.getBoundingClientRect(); box.classList.add('go');
}

Object.assign(ACT, {
  useplan(d){ S.planId = d.id; view.open = view.place = view.moved = null; save(); render(); setY(0); },
  dropplan(d){ ask('Delete this earlier plan?', 'Your saved workouts and history stay.', 'Delete plan', () => { S.plans = S.plans.filter(p => p.id !== d.id); prune(); save(); render(); }); },
  addblock(){ blockSheet(curPlan(), null); },

  editblock(d){ const p = curPlan(); blockSheet(p, p.blocks.find(b => b.id === d.bid)); },
  spectype(d, el){ el.setAttribute('aria-pressed', el.getAttribute('aria-pressed') !== 'true'); },
  saveblock(d){
    const p = curPlan(), old = p.blocks.find(b => b.id === d.bid);
    const emph = [...document.querySelectorAll('[data-act="spectype"][aria-pressed="true"]')].map(x => x.dataset.k);
    const spec = { emph, note:$('#bn').value.trim(), weeks:+$('#bw').value, progress:$('#bp').checked };
    if (old) freezeBlock(p, old);
    if ($('#bs') && $('#bs').value) p.start = $('#bs').value;
    const b = old || { id:uid(), prog:{} };
    Object.assign(b, spec);
    if (!old) p.blocks.push(b);
    save(); closeSheet();
    if (old) render(); else openBlock(b.id);
  },
  block(d){
    if (view.open !== d.bid){ view.unfold = true; return openBlock(d.bid); }
    const box = document.querySelector('.blockopen'), bid = d.bid, shut = () => { if (view.open !== bid) return; view.open = view.place = view.moved = null; render(); };
    if (!box || matchMedia('(prefers-reduced-motion: reduce)').matches) return shut();
    if (box.classList.contains('shutting')) return;
    foldBlock(box);
    setTimeout(shut, FOLD_MS + 30);     /* then the screen is redrawn without it */
  },
  copyblock(d){
    const p = curPlan(), b = copyBlock(S, p, d.bid, uid);
    save(); openBlock(b.id);
    toast(`Copied. The new block starts ${day(blockRanges(p)[b.id].start)}.`);
  },
  rmblock(d){
    const p = curPlan(), b = p.blocks.find(x => x.id === d.bid);
    ask('Remove this block?', 'The lifts scheduled in it go too, and later blocks move earlier. Your saved workouts and history stay.', 'Remove block', () => {
      p.entries.filter(e => e.blockId === b.id).forEach(e => Object.keys(p.overrides).forEach(k => { if (k.startsWith(e.id + '|')) delete p.overrides[k]; }));
      p.entries = p.entries.filter(e => e.blockId !== b.id);
      p.blocks = p.blocks.filter(x => x !== b);
      view.open = null; prune(); save(); render();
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
    const typed = $('#ew').value.trim(), was = old && workoutById(old.workoutId);
    if (!typed) return toast('Type a name for the workout.');
    const same = typed.toLowerCase(), match = [...saved(), ...(was && was.planOnly ? [was] : [])].find(x => (x.name || '').trim().toLowerCase() === same);
    let workoutId, made = null;
    if (match) workoutId = match.id;
    else if (was && was.planOnly){ was.name = typed; workoutId = was.id; }      /* renaming a workout that belongs to this plan */
    else {
      made = { id:uid(), name:typed, type:'workout', items:was ? JSON.parse(JSON.stringify(was.items)) : [], planOnly:true };
      S.workouts.push(made); workoutId = made.id;
      if (was) made = null;                                                       /* a renamed copy needs no editor */
    }
    const e = { id:old ? old.id : uid(), workoutId, blockId, repeat };
    if (range){ e.offset = diffDays(range.start, date); e.untilOffset = until ? diffDays(range.start, until) : null; }
    else { e.date = date; e.until = until || null; }
    if (old) p.entries[p.entries.indexOf(old)] = e; else p.entries.push(e);
    prune(); save(); closeSheet();
    if (!made) render();
    else if (blockId) go('blockedit', { pid:p.id, eid:e.id, date, wid:made.id, from:null, frozen:[] });
    else go('workout', made.id);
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
      ${done ? `<button class="btn pri wide" data-act="summary" data-id="${done.id}">History</button>` : `<button class="btn pri wide" data-act="startocc" ${at}>Start this workout</button>`}
      <button class="btn wide" data-act="editocc" ${at}>Change sets, reps or weight for this date</button>
      <button class="btn wide" data-act="skipocc" ${at}>${ov && ov.skip ? 'Put it back' : 'Skip this date'}</button>
      ${ov && !ov.skip && !done ? `<button class="btn wide" data-act="resetocc" ${at}>Undo changes to this date</button>` : ''}`);
  },
  startocc(d){
    const p = planById(d.pid), o = occurrences(p).find(x => x.entry.id === d.e && x.n === +d.n), w = workoutById(o.entry.workoutId);
    if (!w) return toast('That workout no longer exists.');
    const ov = o.override && !o.override.skip ? o.override : null;
    closeSheet();
    startSession({ workout:{ ...w, items:itemsOn(S, ov ? o : { ...o, override:null }) }, ref:{ planId:p.id, entryId:d.e, n:+d.n }, deload:ov && ov.deload });
  },
  editocc(d){
    const p = planById(d.pid), e = p.entries.find(x => x.id === d.e), key = occKey(d.e, +d.n);
    const old = p.overrides[key] && !p.overrides[key].skip ? p.overrides[key] : {};
    const at = occurrences(p).find(x => x.entry.id === d.e && x.n === +d.n);
    p.overrides[key] = { deload:false, ...old, items:old.items || JSON.parse(JSON.stringify(itemsOn(S, { ...at, override:null }))) };
    delete p.overrides[key].frozen;
    save(); closeSheet(); go('occedit', { pid:p.id, key, wid:e.workoutId, date:occurrences(p).find(x => x.entry.id === d.e && x.n === +d.n).date });
  },
  skipocc(d){ const p = planById(d.pid), ov = p.overrides[occKey(d.e, +d.n)]; setOverride(p, d.e, +d.n, { skip: ov && ov.skip ? undefined : true }); save(); closeSheet(); render(); },
  resetocc(d){ delete planById(d.pid).overrides[occKey(d.e, +d.n)]; save(); closeSheet(); render(); }
});
