/* Calendar maths for plans, upgrades of saved data, and end-of-workout numbers. Pure, so Node can test it. */
'use strict';
if (typeof require !== 'undefined' && typeof estimate === 'undefined') Object.assign(globalThis, require('./core.js'));

const pad2 = n => String(n).padStart(2, '0');
const isoOf = d => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
const parseIso = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (s, n) => { const d = parseIso(s); d.setDate(d.getDate() + n); return isoOf(d); };
const diffDays = (a, b) => Math.round((parseIso(b) - parseIso(a)) / 864e5);
const mondayOf = s => addDays(s, -((parseIso(s).getDay() + 6) % 7));

/* Blocks run one after another from the plan's start date. */
function blockRanges(plan){
  const out = {}; let from = plan.start;
  (plan.blocks || []).forEach(b => { out[b.id] = { start:from, end:addDays(from, b.weeks * 7 - 1) }; from = addDays(from, b.weeks * 7); });
  return out;
}

/* When an entry starts and stops. Entries inside a block are stored relative to it, so they move with it. */
function entrySpan(plan, e){
  const r = e.blockId ? blockRanges(plan)[e.blockId] : null;
  if (e.blockId && r){
    const start = addDays(r.start, e.offset || 0);
    let until = e.untilOffset == null ? r.end : addDays(r.start, e.untilOffset);
    if (until > r.end) until = r.end;
    return { start, until };
  }
  return { start:e.date, until:e.repeat === 'none' ? e.date : (e.until || addDays(e.date, 55)) };
}

/* Every date an entry falls on. n counts occurrences, so one-off edits stay attached if dates move. */
function entryDates(plan, e){
  const { start, until } = entrySpan(plan, e), out = [];
  if (!start || start > until) return out;
  if (e.repeat === 'monthly'){
    const first = parseIso(start);
    for (let k = 0; k < 120; k++){
      const d = new Date(first.getFullYear(), first.getMonth() + k, first.getDate());
      if (isoOf(d) > until) break;
      if (d.getDate() === first.getDate()) out.push({ n:k, date:isoOf(d) });   /* short months are skipped, as in Apple Calendar */
    }
    return out;
  }
  const step = e.repeat === 'weekly' ? 7 : e.repeat === 'biweekly' ? 14 : 0;
  for (let n = 0, d = start; d <= until && n < 520; n++, d = addDays(d, step)){
    out.push({ n, date:d });
    if (!step) break;
  }
  return out;
}

const occKey = (entryId, n) => entryId + '|' + n;
function occurrences(plan, from, to){
  const out = [];
  (plan.entries || []).forEach(e => entryDates(plan, e).forEach(o => {
    const override = (plan.overrides || {})[occKey(e.id, o.n)] || null, date = (override && override.date) || o.date;
    if ((from && date < from) || (to && date > to)) return;
    out.push({ entry:e, n:o.n, date, home:o.date, override });
  }));
  return out.sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : 0);
}

/* Version 1 plans were "N weeks of these days". Turn each day into a weekly repeating entry. */
function upgrade(state, today){
  if (state.v >= 2) return state;
  const spread = { 1:[0], 2:[0,3], 3:[0,2,4], 4:[0,1,3,4] };
  state.workouts.forEach(w => { w.type = w.type || 'workout'; });
  state.plans = state.plans.map(p => {
    const start = addDays(mondayOf(today), -7 * ((p.pos && p.pos.w) || 0));
    const days = p.days || [], offs = spread[days.length] || days.map((_, i) => i % 7);
    const next = { id:p.id, name:p.name, start, blocks:[], entries:[], overrides:{} };
    days.forEach((wid, i) => {
      const w = state.workouts.find(x => x.id === wid); if (!w) return;
      const date = addDays(start, offs[i]);
      const entry = { id:p.id + '-' + i, workoutId:wid, blockId:null, date, repeat:'weekly', until:addDays(date, 7 * (p.weeks - 1)) };
      next.entries.push(entry);
      for (let k = 0; k < p.weeks; k++){
        const a = (p.adj || [])[k] || {};
        if (!(a.rpe || a.pct || a.sets || a.deload)) continue;
        const items = JSON.parse(JSON.stringify(w.items));
        items.forEach(it => it.rows.forEach(r => {
          if (r.warm) return;
          r.sets = Math.max(1, (+r.sets || 1) + (+a.sets || 0));
          if (r.mode === 'rpe' && r.val !== '') r.val = Math.min(10, Math.max(5, +r.val + (+a.rpe || 0)));
          if (r.mode === 'pct' && r.val !== '') r.val = +r.val + (+a.pct || 0);
        }));
        next.overrides[occKey(entry.id, k)] = { items, deload:!!a.deload };
      }
    });
    return next;
  });
  /* Keep finished days marked as done: old references were week and day numbers. */
  [...state.sessions, state.active].forEach(x => {
    const r = x && x.planRef;
    if (r && r.d != null) x.planRef = { planId:r.planId, entryId:r.planId + '-' + r.d, n:r.w };
  });
  state.v = 2;
  return state;
}

/* "A1, A2" for supersetted neighbours; '' for exercises on their own. */
function supersetLabels(items){
  const groups = [];
  items.forEach((it, i) => { if (i && it.ss) groups[groups.length - 1].push(i); else groups.push([i]); });
  const out = items.map(() => ''); let letter = 0;
  groups.forEach(g => { if (g.length < 2) return; g.forEach((i, k) => out[i] = String.fromCharCode(65 + letter) + (k + 1)); letter++; });
  return out;
}

/* Move an exercise up or down. Inside a superset it swaps with its partner; otherwise whole supersets move together. */
function moveItem(items, i, by){
  const groups = [];
  items.forEach((it, k) => { if (k && it.ss) groups[groups.length - 1].push(it); else groups.push([it]); });
  const item = items[i], g = groups.findIndex(x => x.includes(item)), k = groups[g].indexOf(item);
  if (groups[g][k + by]) [groups[g][k], groups[g][k + by]] = [groups[g][k + by], groups[g][k]];
  else if (groups[g + by]) [groups[g], groups[g + by]] = [groups[g + by], groups[g]];
  else return items;
  groups.forEach(x => x.forEach((it, n) => it.ss = n > 0));
  items.splice(0, items.length, ...groups.flat());
  return items;
}

/* A block is called by its type. */
const blockTitle = (b, i) => [...(b.emph || []), b.note].filter(Boolean).join(' + ') || `Block ${i + 1}`;

/* ---- dragging things around the block calendar ---- */
const copy = x => JSON.parse(JSON.stringify(x));
const findOcc = (plan, entryId, n) => occurrences(plan).find(o => o.entry.id === entryId && o.n === n);
const itemsOn = (state, o) => (o.override && o.override.items) || (state.workouts.find(w => w.id === o.entry.workoutId) || { items:[] }).items;
function takeOut(items, i){ const [it] = items.splice(i, 1); if (items[i] && !it.ss) items[i].ss = false; if (items[0]) items[0].ss = false; return it; }
function setOverride(plan, entryId, n, patch){ const k = occKey(entryId, n); plan.overrides[k] = { ...plan.overrides[k], ...patch }; }
function dropEntry(plan, entry){
  plan.entries = plan.entries.filter(e => e !== entry);
  Object.keys(plan.overrides).forEach(k => { if (k.startsWith(entry.id + '|')) delete plan.overrides[k]; });
}
/* A change to later weeks leaves the earlier ones as they were, so training history stays put. */
function keepEarlier(state, plan, entry, n){
  occurrences(plan).filter(o => o.entry === entry && o.n < n).forEach(o => {
    if (o.override && o.override.skip) setOverride(plan, entry.id, o.n, { date:o.date });
    else setOverride(plan, entry.id, o.n, { date:o.date, items:copy(itemsOn(state, o)) });
  });
}
/* Stop an entry repeating from occurrence `o` on; drop it if nothing visible is left. */
function endBefore(plan, entry, o){
  const range = entry.blockId && blockRanges(plan)[entry.blockId];
  if (range) entry.untilOffset = diffDays(range.start, o.home) - 1;
  else entry.until = addDays(o.home, -1);
  Object.keys(plan.overrides).forEach(k => { const [id, n] = k.split('|'); if (id === entry.id && +n >= o.n) delete plan.overrides[k]; });
  if (occurrences(plan).every(x => x.entry !== entry || (x.override && x.override.moved))) dropEntry(plan, entry);
}
/* Changing later weeks must not alter a saved workout or one shared with another date, so take a private copy. */
function ownWorkout(state, entry, newId){
  const w = state.workouts.find(x => x.id === entry.workoutId);
  const uses = state.plans.flatMap(p => p.entries).filter(e => e.workoutId === w.id).length;
  if (w.planOnly && uses === 1) return w;
  const mine = { ...copy(w), id:newId(), planOnly:true };
  state.workouts.push(mine); entry.workoutId = mine.id;
  return mine;
}
/* Where a new entry goes: the same kind of position as `like`, landing on `date`. */
function placed(plan, like, date, repeat, workoutId, id){
  const range = like.blockId && blockRanges(plan)[like.blockId];
  if (range && date >= range.start && date <= range.end) return { id, workoutId, blockId:like.blockId, repeat, offset:diffDays(range.start, date), untilOffset:null };
  return { id, workoutId, blockId:null, repeat, date, until:repeat === 'none' ? null : entrySpan(plan, like).until };
}
function shiftEntry(plan, e, delta){
  const range = e.blockId && blockRanges(plan)[e.blockId];
  if (range){
    e.offset = (e.offset || 0) + delta; if (e.offset < 0) e.offset += 7;
    if (e.untilOffset != null) e.untilOffset += delta;
  } else {
    e.date = addDays(e.date, delta); if (e.until) e.until = addDays(e.until, delta);
  }
}

/* scope 'one' changes this date only; 'all' changes this week and every later one. */
function moveWorkout(state, plan, from, toDate, scope){
  const o = findOcc(plan, from.entryId, from.n); if (!o || o.date === toDate) return false;
  if (scope === 'all' && o.entry.repeat !== 'none'){
    const delta = diffDays(o.date, toDate);
    keepEarlier(state, plan, o.entry, o.n);
    Object.keys(plan.overrides).forEach(k => { const [id, n] = k.split('|'); if (id === o.entry.id && +n >= o.n) delete plan.overrides[k].date; });
    shiftEntry(plan, o.entry, delta);
  } else setOverride(plan, o.entry.id, o.n, { date: toDate === o.home ? undefined : toDate });
  return true;
}

/* to = { date, entryId?, n? }; without a workout named, the first one on that date takes the exercise. */
function moveExercise(state, plan, from, index, to, scope, newId){
  const o = findOcc(plan, from.entryId, from.n); if (!o) return false;
  const src = state.workouts.find(w => w.id === o.entry.workoutId), item = copy(itemsOn(state, o)[index]);
  if (!item) return false;
  const there = occurrences(plan, to.date, to.date).filter(x => !(x.override && x.override.skip));
  const target = there.find(x => x.entry.id === to.entryId && x.n === to.n) || there.find(x => !(x.entry === o.entry && x.n === o.n));
  if (to.date === o.date && (!target || (target.entry === o.entry && target.n === o.n))) return false;
  const moved = { ...item, ss:false };

  const inBase = src.items.findIndex((it, k) => it.exId === item.exId && (k === index || !src.items[index] || src.items[index].exId !== item.exId));
  if (scope === 'all' && o.entry.repeat !== 'none' && inBase >= 0){
    const later = (entry, n) => Object.keys(plan.overrides).filter(k => k.startsWith(entry.id + '|') && +k.split('|')[1] >= n).map(k => plan.overrides[k]);
    const delta = diffDays(o.date, to.date);
    let dest = target && target.entry !== o.entry && target.entry.repeat === o.entry.repeat ? target.entry : null;
    keepEarlier(state, plan, o.entry, o.n);
    if (dest) keepEarlier(state, plan, dest, target.n);
    const mine = ownWorkout(state, o.entry, newId);
    takeOut(mine.items, inBase);
    later(o.entry, o.n).forEach(ov => { const at = ov.items ? ov.items.findIndex(it => it.exId === item.exId) : -1; if (at >= 0) takeOut(ov.items, at); });
    if (dest){
      ownWorkout(state, dest, newId).items.push(copy(moved));
      later(dest, target.n).forEach(ov => { if (ov.items) ov.items.push(copy(moved)); });
    } else {
      const w = { id:newId(), name:src.name, type:src.type, planOnly:true, items:[copy(moved)] };
      state.workouts.push(w);
      const next = { ...o.entry, id:newId(), workoutId:w.id };
      shiftEntry(plan, next, delta); plan.entries.push(next);
      for (let n = 0; n < o.n; n++) setOverride(plan, next.id, n, { skip:true, moved:true });
    }
    if (!mine.items.length) endBefore(plan, o.entry, o);   /* nothing left to do on the old day */
    return true;
  }

  const left = copy(itemsOn(state, o)); takeOut(left, index);
  if (target){
    setOverride(plan, target.entry.id, target.n, { items:[...copy(itemsOn(state, target)), moved] });
  } else {
    const w = { id:newId(), name:src.name, type:src.type, planOnly:true, items:[moved] };
    state.workouts.push(w);
    plan.entries.push(placed(plan, o.entry, to.date, 'none', w.id, newId()));
  }
  if (left.length) setOverride(plan, o.entry.id, o.n, { items:left });
  else if (o.entry.repeat === 'none') dropEntry(plan, o.entry);
  else plan.overrides[occKey(o.entry.id, o.n)] = { skip:true, moved:true };
  return true;
}

const workingSets = it => it.sets.filter(x => x.done && !x.warm && +x.r >= 1);
function sessionVolume(exById, s){
  return s.items.reduce((sum, it) => { const ex = exById[it.exId] || {}; return sum + workingSets(it).reduce((a, x) => a + loadOf(ex, x) * +x.r, 0); }, 0);
}
/* Records beaten in this session, compared with everything logged before it. A first attempt is not a record. */
function sessionRecords(exById, sessions, s){
  const out = [];
  if (s.type === 'primer') return out;
  sessions = sessions.filter(o => o.type !== 'primer');
  [...new Set(s.items.map(i => i.exId))].forEach(id => {
    const ex = exById[id]; if (!ex) return;
    const now = s.items.filter(i => i.exId === id).flatMap(workingSets);
    const before = sessions.filter(o => o.id !== s.id && o.start < s.start).flatMap(o => o.items.filter(i => i.exId === id).flatMap(workingSets));
    if (!now.length || !before.length) return;
    const top = l => Math.max(...l.map(x => loadOf(ex, x)));
    const est = l => Math.max(0, ...l.map(x => estimate(ex, x) || 0));
    if (top(now) > top(before)) out.push({ exId:id, kind:'weight', value:top(now) });
    if (est(now) > est(before) * 1.001) out.push({ exId:id, kind:'max', value:est(now) });
    const repPR = now.filter(x => { const prior = before.filter(y => +y.r >= +x.r); return prior.length && loadOf(ex, x) > top(prior) && !(top(now) > top(before) && loadOf(ex, x) === top(now)); })
      .sort((a, b) => loadOf(ex, b) - loadOf(ex, a))[0];
    if (repPR) out.push({ exId:id, kind:'reps', value:loadOf(ex, repPR), reps:+repPR.r });
  });
  return out;
}

if (typeof module !== 'undefined') module.exports = { isoOf, parseIso, addDays, diffDays, mondayOf, blockRanges, entrySpan, entryDates, occurrences, occKey, upgrade, supersetLabels, moveItem, blockTitle, moveWorkout, moveExercise, itemsOn, sessionVolume, sessionRecords };
