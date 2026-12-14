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
    if ((from && o.date < from) || (to && o.date > to)) return;
    out.push({ entry:e, n:o.n, date:o.date, override:(plan.overrides || {})[occKey(e.id, o.n)] || null });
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

if (typeof module !== 'undefined') module.exports = { isoOf, parseIso, addDays, diffDays, mondayOf, blockRanges, entrySpan, entryDates, occurrences, occKey, upgrade, supersetLabels, moveItem, sessionVolume, sessionRecords };
