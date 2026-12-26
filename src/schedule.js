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
  const out = [], ranges = plan.start ? blockRanges(plan) : {};
  (plan.entries || []).forEach(e => entryDates(plan, e).forEach(o => {
    const override = (plan.overrides || {})[occKey(e.id, o.n)] || null;
    const date = override && override.shift ? addDays(o.date, override.shift) : (override && override.date) || o.date;
    if ((from && date < from) || (to && date > to)) return;
    const block = e.blockId ? (plan.blocks || []).find(b => b.id === e.blockId) || null : null;
    const week = block ? Math.min(block.weeks - 1, Math.max(0, Math.floor(diffDays(ranges[block.id].start, date) / 7))) : null;
    out.push({ entry:e, n:o.n, date, home:o.date, override, block, week, plan });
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

/* Moves the item at `from` so it lands before position `to` (0 to length), where a drag marker showed it. */
function moveTo(list, from, to){
  if (!(from >= 0 && from < list.length && to >= 0 && to <= list.length)) return list;
  const [x] = list.splice(from, 1);
  list.splice(to > from ? to - 1 : to, 0, x);
  return list;
}

/* A workout with no name and no exercises is a leftover of an empty "New workout". Nothing points to it, so it goes. */
function dropEmptyWorkouts(state){
  const used = new Set((state.plans || []).flatMap(p => p.entries.map(e => e.workoutId)));
  state.workouts = state.workouts.filter(w => used.has(w.id) || String(w.name || '').trim() || (w.items || []).length);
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

/* The first and last exercise of the superset that the exercise at `i` is in (the same one twice when it is on its own). */
function itemGroup(items, i){
  let a = i, b = i;
  while (a > 0 && items[a].ss) a--;
  while (b + 1 < items.length && items[b + 1].ss) b++;
  return [a, b];
}
/* Take one exercise out. The rest of its superset stays together. */
function takeItem(items, i){
  const [d] = items.splice(i, 1);
  if (d && !d.ss && items[i]) items[i].ss = false;      /* the one after it now starts the superset */
  if (items[0]) items[0].ss = false;
  return d;
}
/* Drag and drop: move the exercise at `from` so it sits before the one now at `to` (`to` = items.length puts it last).
   A superset moves as one, wherever it is taken; dropped inside itself, only its order changes. An exercise on its own that is
   dropped between two exercises of a superset joins them. */
function dropItem(items, from, to){
  if (!(from >= 0 && from < items.length && to >= 0 && to <= items.length)) return items;
  const [a, b] = itemGroup(items, from);
  if (a !== b){
    if (to >= a && to <= b + 1){
      const [d] = items.splice(from, 1); items.splice(to > from ? to - 1 : to, 0, d);
      for (let k = a; k <= b; k++) items[k].ss = k > a;
      return items;
    }
    if (to < items.length && items[to].ss){ const g = itemGroup(items, to); to = to > b ? g[1] + 1 : g[0]; }      /* never into the middle of another superset */
    const block = items.splice(a, b - a + 1);
    items.splice(to > b ? to - block.length : to, 0, ...block);
    return items;
  }
  if (to === from || to === from + 1) return items;
  const d = takeItem(items, from);
  if (to > from) to--;
  d.ss = !!(items[to] && items[to].ss);
  items.splice(to, 0, d);
  return items;
}
/* Superset the exercise at `j` with the one at `i`: it moves to the end of that one's superset. */
function joinItems(items, i, j){
  if (i === j || !items[i] || !items[j]) return items;
  const into = items[i], d = takeItem(items, j);
  d.ss = true; items.splice(itemGroup(items, items.indexOf(into))[1] + 1, 0, d);
  return items;
}
/* Take the exercise at `i` out of its superset but keep it in the workout. */
function leaveSuperset(items, i){
  const [a, b] = itemGroup(items, i); if (a === b) return items;
  if (i > a && i < b){ items.splice(b, 0, items.splice(i, 1)[0]); i = b; }          /* from the middle it goes after the others */
  items[i === a ? i + 1 : i].ss = false;
  return items;
}

/* A block is called by its type. */
const blockTitle = (b, i) => [...(b.emph || []), b.note].filter(Boolean).join(' + ') || `Block ${i + 1}`;

/* ---- progressive overload: what each repeated lift does week by week inside a block ---- */
const CATS = [['main','Key strength'],['comp','Compound accessory'],['iso','Isolated accessory'],['power','Power'],['own','No progression']];
const wk = (sets, reps, mode, val, more) => ({ sets, reps, repsHi:'', mode, val, ...more });
const PROG = {
  main:  [wk(2,6,'pct',70), wk(3,5,'pct',75), wk(4,4,'pct',80), wk(2,3,'pct',85)],
  comp:  [wk(2,5,'rpe',8,{ repsHi:8 }), wk(2,5,'rpe',9,{ repsHi:8 }), wk(2,5,'rpe',10,{ repsHi:8 }), wk(1,5,'rpe',6,{ repsHi:8 })],
  iso:   Array(4).fill(wk(2,8,'rpe',8,{ repsHi:12, valHi:10 })),
  power: [wk(2,6,'speed',60,{ speed:.75 }), wk(2,5,'speed',60,{ speed:.75 }), wk(2,4,'speed',60,{ speed:.75 }), wk(1,3,'speed',60,{ speed:.75 })]
};
/* A lift that comes round twice in a week does its heavy work first. The later days are one lighter set, and the last week is left off. */
const off = (reps, val) => wk(0, reps, 'pct', val);
const SECOND = { main: [wk(1,5,'pct',70), wk(1,4,'pct',75), wk(1,3,'pct',80), off(3,85)] };
const MAIN = ['squat','fsquat','bench','deadlift','sumo','ohp'];
const ISOLATED = ['legext','legcurl','lyingcurl','calfraise','seatcalf','fly','pecdeck','latraise','cablelat','reardelt','facepull','shrug','bbcurl','dbcurl','hammer','preacher','pushdown','ohext','skull','wristcurl','cablecrunch','legraise','abwheel'];
/* Power (speed) movements, the only lifts that use bar speed. The line follows the strength and conditioning literature: ballistic lifts,
   where the load or body is accelerated through the whole range (jumps, throws, swings, plyometrics), and weightlifting movements with
   their pulling and overhead variations. Sources: NSCA, Developing Power; NSCA position statement on weightlifting; Cormie et al. 2011.
   A lift that can be done either way (step-up, squat, bench) is strength unless it is named or tagged explosive. */
const POWER_NAMES = /\b(explosive|ballistic|plyo\w*|speed|power|dynamic effort)\b|\bcleans?\b|\bsnatch(es)?\b(?![- ]grip)|\bjerks?\b|jump(?!ing jack|[- ]?rope)|\b(throws?|toss(es)?|slams?|hops?|bounds?|bounding|pogos?|sprints?)\b|\bpush[- ]?press|\bhigh[- ]pulls?\b|\b(kettlebell|kb|dumbbell|db|russian|american) swings?\b|\bclap(ping)?\b/i;
const powerName = name => POWER_NAMES.test(name || '');
const isPower = ex => !!ex && ex.eq !== 'cardio' && ex.eq !== 'timed' && (!!ex.explosive || powerName(ex.name));
/* Bar speed on any other lift is taken out of what is still to come: those sets keep the same share of the max, written as a %.
   Speeds already logged are left where they are. Safe to run again. */
function dropSpeed(state){
  const slow = new Set((state.exercises || []).filter(e => !isPower(e)).map(e => e.id));
  (state.exercises || []).forEach(e => { if (slow.has(e.id) && e.by === 'speed') delete e.by; });
  const fix = r => { if (!r || r.mode !== 'speed') return r; const { speed, load, ...rest } = r; return { ...rest, mode:'pct' }; };
  const entry = e => Array.isArray(e) ? e.map(fix) : fix(e);
  [...(state.workouts || []), ...(state.plans || []).flatMap(p => Object.values(p.overrides || {}).filter(o => !o.frozen))]
    .forEach(w => (w.items || []).forEach(i => { if (slow.has(i.exId) && i.rows) i.rows = i.rows.map(fix); }));
  (state.plans || []).forEach(p => (p.blocks || []).forEach(b => Object.keys(b.prog || {}).forEach(id => {
    const x = b.prog[id]; if (!x || !slow.has(id)) return;
    if (x.cat === 'power') delete x.cat;
    ['weeks', 'second'].forEach(k => { if (x[k]) x[k] = x[k].map(entry); });
  })));
  if (state.active) state.active.items.forEach(i => { if (slow.has(i.exId)) i.sets.forEach(x => { if (x.t) x.t = fix(x.t); }); });
}
/* A starting guess at what kind of lift this is. It can be changed for each block. */
function catOf(ex){
  if (!ex || ex.eq === 'cardio' || ex.eq === 'timed') return 'own';
  if (isPower(ex)) return 'power';
  if (MAIN.includes(ex.id)) return 'main';
  if (ISOLATED.includes(ex.id)) return 'iso';
  return Object.values(ex.m || {}).filter(v => v >= .5).length > 1 || !ex.id.startsWith('c_') ? 'comp' : 'iso';
}
/* The four steps are written for four weeks. Longer blocks spread the first three out and finish on the fourth. */
const stepFor = (week, weeks) => weeks < 4 ? week : week === weeks - 1 ? 3 : Math.floor(week * 3 / (weeks - 1));
const exerciseIn = (state, id) => (state.exercises || []).find(e => e.id === id) || { id, name:'', m:{} };
const catIn = (state, block, exId) => (block.prog && block.prog[exId] && block.prog[exId].cat) || catOf(exerciseIn(state, exId));
/* `later` is true for the second and any further time the lift is trained in the same week.
   A week is one row (sets x reps), or a list of rows with one for each set the user has added. */
/* How a lift's weight is worked out (`by`: rpe, pct, speed, wt or none) is a setting of the lift itself. A set written another way is
   switched to it, with that way's usual starting value. Warm-up sets keep their own. */
const BY_START = { rpe:{ val:8 }, pct:{ val:75 }, speed:{ val:60, speed:.75 }, wt:{ val:'' }, none:{ val:'' } };
function retarget(r, by){
  if (!r || !by || !BY_START[by] || r.mode === by || r.warm) return r;
  const out = { ...r, mode:by, ...BY_START[by] };
  delete out.valHi; if (by !== 'speed') delete out.speed;
  return out;
}
const retargetEntry = (e, by) => !by || e == null ? e : Array.isArray(e) ? e.map(r => retarget(r, by)) : retarget(e, by);
/* Setting a lift's way of working the weight changes every set of it that is written another way. */
function applyBy(state, exId, by){
  if (!by || !BY_START[by]) return;
  const fix = rows => rows.map(r => retarget(r, by));
  [...(state.workouts || []), ...(state.plans || []).flatMap(p => Object.values(p.overrides || {}))]
    .forEach(w => (w.items || []).forEach(i => { if (i.exId === exId && i.rows) i.rows = fix(i.rows); }));
  (state.plans || []).forEach(p => p.blocks.forEach(b => {
    const x = b.prog && b.prog[exId]; if (!x) return;
    ['weeks', 'second'].forEach(k => { if (x[k]) x[k] = x[k].map(e => retargetEntry(e, by)); });
  }));
}
function weekEntry(state, block, exId, week, later){
  return retargetEntry(weekEntryRaw(state, block, exId, week, later), (ex => ex.eq === 'timed' ? 'wt' : ex.by)(exerciseIn(state, exId)));
}
function weekEntryRaw(state, block, exId, week, later){
  const cat = catIn(state, block, exId); if (cat === 'own') return null;
  const mine = block.prog && block.prog[exId];
  const step = stepFor(week, block.weeks);
  if (later){
    const own = mine && mine.second && mine.second[week];
    if (own) return own;
    if (SECOND[cat]) return SECOND[cat][step];
  }
  return (mine && mine.weeks && (mine.uniform ? mine.weeks[0] : mine.weeks[week])) || PROG[cat][step];     /* `uniform`: every week is week 1 */
}
/* A week as a list of single sets, for editing: a row of 3 sets becomes 3 rows. An empty list means the lift is left out. */
const asRows = e => e == null ? null : Array.isArray(e) ? e : (+e.sets > 0 ? Array.from({ length:Math.round(+e.sets) }, () => ({ ...e, sets:1 })) : []);
const weekRows = (state, block, exId, week, later) => { const e = weekEntry(state, block, exId, week, later); return e == null ? null : asRows(e).map(r => ({ ...r })); };
/* How many times before this one the lift is trained in the same block week. */
function timesBefore(state, o, exId){
  if (!o.plan || !o.block) return 0;
  const start = addDays(blockRanges(o.plan)[o.block.id].start, o.week * 7);
  const week = occurrences(o.plan, start, addDays(start, 6)).filter(x => x.block === o.block && x.week === o.week && !(x.override && x.override.skip));
  const at = week.findIndex(x => x.entry === o.entry && x.n === o.n);
  return week.slice(0, at < 0 ? 0 : at).filter(x => { const w = state.workouts.find(y => y.id === x.entry.workoutId); return w && progresses(w) && w.items.some(it => it.exId === exId); }).length;
}
/* Primers, finishers and cardio keep their own sets. */
const progresses = w => (w.type || 'workout') === 'workout';
/* The workout supplies the exercises and warm-ups; the block supplies the working sets. */
function progressed(state, block, week, item, later){
  const entry = weekEntry(state, block, item.exId, week, later);
  if (!entry) return item;
  const work = (Array.isArray(entry) ? entry : [entry]).filter(r => +r.sets > 0).map(r => ({ setsHi:'', ...r, warm:false }));
  if (!work.length) return null;                          /* this week the lift is left out of this day */
  return { ...item, rows:[...item.rows.filter(r => r.warm), ...work] };
}

/* ---- rearranging, editing and copying on the block calendar ---- */
const copy = x => JSON.parse(JSON.stringify(x));
const findOcc = (plan, entryId, n) => occurrences(plan).find(o => o.entry.id === entryId && o.n === n);
function itemsOn(state, o){
  if (o.override && o.override.items) return o.override.items;          /* a change to one date wins */
  const w = state.workouts.find(x => x.id === o.entry.workoutId) || { items:[] };
  return o.block && o.block.progress && progresses(w) ? w.items.map(it => progressed(state, o.block, o.week, it, timesBefore(state, o, it.exId) > 0)).filter(Boolean) : w.items;
}
const ofEntry = (plan, entry) => occurrences(plan).filter(o => o.entry === entry);
/* Keys set to undefined are removed, and an override with nothing left in it goes too. */
function setOverride(plan, entryId, n, patch){
  const k = occKey(entryId, n), ov = { ...plan.overrides[k], ...patch };
  Object.keys(ov).forEach(x => { if (ov[x] === undefined) delete ov[x]; });
  if (Object.keys(ov).length) plan.overrides[k] = ov; else delete plan.overrides[k];
}
function dropEntry(plan, entry){
  plan.entries = plan.entries.filter(e => e !== entry);
  Object.keys(plan.overrides).forEach(k => { if (k.startsWith(entry.id + '|')) delete plan.overrides[k]; });
}
/* Changing a block must not alter a saved workout or one shared with another day, so take a private copy. */
function ownWorkout(state, entry, newId){
  const w = state.workouts.find(x => x.id === entry.workoutId);
  const uses = state.plans.flatMap(p => p.entries).filter(e => e.workoutId === w.id).length;
  if (w.planOnly && uses === 1) return w;
  const mine = { ...copy(w), id:newId(), planOnly:true };
  state.workouts.push(mine); entry.workoutId = mine.id;
  return mine;
}
/* Before editing every week: dates already trained keep showing what was planned then. */
function freezeDone(state, plan, entry, isDone){
  const keys = [];
  ofEntry(plan, entry).forEach(o => {
    if (!isDone(o.n) || (o.override && o.override.items)) return;
    setOverride(plan, entry.id, o.n, { items:copy(itemsOn(state, o)), frozen:true });
    keys.push(occKey(entry.id, o.n));
  });
  return keys;
}
/* Where a new entry goes: inside the block if the date is, otherwise on the date itself. */
function placed(plan, blockId, date, repeat, workoutId, id){
  const range = blockId && blockRanges(plan)[blockId];
  if (range && date >= range.start && date <= range.end) return { id, workoutId, blockId, repeat, offset:diffDays(range.start, date), untilOffset:null };
  return { id, workoutId, blockId:null, repeat, date, until:null };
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

/* scope 'one' moves this date only; 'all' moves this week's and every later one to the same weekday. */
function moveWorkout(state, plan, from, toDate, scope){
  const o = findOcc(plan, from.entryId, from.n); if (!o || o.date === toDate) return false;
  const delta = diffDays(o.home, toDate);
  if (o.entry.repeat === 'none'){ setOverride(plan, o.entry.id, o.n, { shift:undefined, date:undefined }); shiftEntry(plan, o.entry, delta); }
  else if (scope === 'all'){
    ofEntry(plan, o.entry).forEach(x => setOverride(plan, o.entry.id, x.n, { date:undefined, shift: x.n < o.n ? (diffDays(x.home, x.date) - delta) || undefined : undefined }));
    shiftEntry(plan, o.entry, delta);
  } else setOverride(plan, o.entry.id, o.n, { date:undefined, shift:delta || undefined });
  return true;
}

/* A copy of one session, on another date. It can then be changed without touching the original. */
function copySession(state, plan, blockId, from, toDate, repeat, newId){
  const o = findOcc(plan, from.entryId, from.n); if (!o) return null;
  const w = state.workouts.find(x => x.id === o.entry.workoutId); if (!w) return null;
  let workoutId = w.id;
  if (w.planOnly){
    const mine = { id:newId(), name:w.name, type:w.type, planOnly:true, items:copy(w.items) };
    state.workouts.push(mine); workoutId = mine.id;
  }
  const entry = placed(plan, blockId, toDate, repeat, workoutId, newId());
  plan.entries.push(entry);
  /* changes made to just that date come along to the first pasted date */
  const ov = o.override;
  if (ov && ov.items && !ov.frozen) setOverride(plan, entry.id, 0, { items:copy(ov.items), deload:ov.deload || undefined });
  return entry;
}

/* Removing hides dates rather than deleting them when some of them have already been trained. */
function removeSession(plan, from, scope, isDone){
  const entry = plan.entries.find(e => e.id === from.entryId); if (!entry) return;
  if (entry.repeat === 'none') return dropEntry(plan, entry);
  const all = ofEntry(plan, entry);
  all.filter(o => scope === 'all' ? !isDone(o.n) : o.n === from.n).forEach(o => setOverride(plan, entry.id, o.n, { skip:true, moved:true }));
  if (ofEntry(plan, entry).every(o => o.override && o.override.moved)) dropEntry(plan, entry);
}

/* A second copy of a block, added after the last one, with everything that was scheduled in it. */
function copyBlock(state, plan, blockId, newId){
  const src = plan.blocks.find(b => b.id === blockId), from = blockRanges(plan)[blockId];
  const block = { ...copy(src), id:newId() };   /* including its progression */
  plan.blocks.push(block);
  const delta = diffDays(from.start, blockRanges(plan)[block.id].start);
  plan.entries.slice().forEach(e => {
    const span = entrySpan(plan, e);
    if (!(e.blockId === blockId || (!e.blockId && span.start >= from.start && span.until <= from.end))) return;
    const w = state.workouts.find(x => x.id === e.workoutId);
    const next = { ...copy(e), id:newId() };
    if (w && w.planOnly){ const mine = { ...copy(w), id:newId() }; state.workouts.push(mine); next.workoutId = mine.id; }
    if (e.blockId) next.blockId = block.id;
    else { next.date = addDays(e.date, delta); if (e.until) next.until = addDays(e.until, delta); }
    plan.entries.push(next);
    Object.keys(plan.overrides).forEach(k => {
      const [id, n] = k.split('|'); if (id !== e.id) return;
      const ov = copy(plan.overrides[k]);
      if (ov.skip && !ov.moved) return;                 /* a skipped day is not part of the plan */
      if (ov.frozen){ delete ov.items; delete ov.frozen; }
      if (ov.date) ov.date = addDays(ov.date, delta);
      if (Object.keys(ov).length) plan.overrides[occKey(next.id, +n)] = ov;
    });
  });
  return block;
}

const workingSets = it => it.sets.filter(x => x.done && !x.warm && +x.r >= 1);
function sessionVolume(exById, s){
  return s.items.reduce((sum, it) => { const ex = exById[it.exId] || {}; return sum + workingSets(it).reduce((a, x) => a + loadOf(ex, x) * +x.r, 0); }, 0);
}
/* Records beaten in this session, compared with everything logged before it. A first attempt is not a record. */
function sessionRecords(exById, sessions, s){
  const out = [];
  if (s.type === 'primer' || s.type === 'mobility') return out;
  sessions = sessions.filter(o => o.type !== 'primer' && o.type !== 'mobility');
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

/* Week streak, Monday to Sunday. A week with lifts planned counts when every one of them is done (skipped dates are not asked for).
   A week with nothing planned counts with any one lift. The week in progress adds to the streak once it counts and never breaks it. */
function weekStreak(state, plan, now){
  const sessions = state.sessions || [], workouts = state.workouts || [], thisWeek = mondayOf(now);
  const lifts = {}, planned = {};
  sessions.forEach(s => { const w = mondayOf(isoOf(new Date(s.start))); lifts[w] = (lifts[w] || 0) + 1; });
  const done = new Set(sessions.filter(s => plan && s.planRef && s.planRef.planId === plan.id).map(s => occKey(s.planRef.entryId, s.planRef.n)));
  if (plan) occurrences(plan).forEach(o => {
    if ((o.override && o.override.skip) || !workouts.some(w => w.id === o.entry.workoutId)) return;
    const w = mondayOf(o.date); (planned[w] = planned[w] || []).push(done.has(occKey(o.entry.id, o.n)));
  });
  const week = w => {
    const p = planned[w] || [], n = p.filter(Boolean).length, l = lifts[w] || 0;
    return { start:w, planned:p.length, done:n, lifts:l, counts:p.length ? n === p.length : l > 0 };
  };
  const first = Object.keys(lifts).concat(Object.keys(planned)).sort()[0] || thisWeek;
  const cur = week(thisWeek);
  let current = cur.counts ? 1 : 0;
  for (let w = addDays(thisWeek, -7); w >= first; w = addDays(w, -7)){ if (!week(w).counts) break; current++; }
  let best = 0, run = 0;
  for (let w = first; w <= thisWeek; w = addDays(w, 7)){
    if (week(w).counts){ run++; if (run > best) best = run; }
    else if (w !== thisWeek) run = 0;
  }
  const recent = Array.from({ length:8 }, (_, i) => week(addDays(thisWeek, -7 * (7 - i))));
  return { current, best, now:cur, recent };
}

if (typeof module !== 'undefined') module.exports = { weekStreak, isoOf, parseIso, addDays, diffDays, mondayOf, blockRanges, entrySpan, entryDates, occurrences, occKey, upgrade, dropEmptyWorkouts, moveTo, supersetLabels, dropItem, itemGroup, takeItem, joinItems, leaveSuperset, blockTitle, moveWorkout, progresses, timesBefore, CATS, isPower, dropSpeed, catOf, catIn, weekEntry, retarget, applyBy, weekRows, asRows, progressed, stepFor, copySession, removeSession, copyBlock, freezeDone, ownWorkout, setOverride, itemsOn, sessionVolume, sessionRecords };
