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
/* A starting guess at what kind of lift this is. It can be changed for each block. */
function catOf(ex){
  if (!ex || ex.eq === 'cardio') return 'own';
  if (/clean|snatch|jerk|jump|throw|push press/i.test(ex.name)) return 'power';
  if (MAIN.includes(ex.id)) return 'main';
  if (ISOLATED.includes(ex.id)) return 'iso';
  return Object.values(ex.m || {}).filter(v => v >= .5).length > 1 || !ex.id.startsWith('c_') ? 'comp' : 'iso';
}
/* The four steps are written for four weeks. Longer blocks spread the first three out and finish on the fourth. */
const stepFor = (week, weeks) => weeks < 4 ? week : week === weeks - 1 ? 3 : Math.floor(week * 3 / (weeks - 1));
const exerciseIn = (state, id) => (state.exercises || []).find(e => e.id === id) || { id, name:'', m:{} };
const catIn = (state, block, exId) => (block.prog && block.prog[exId] && block.prog[exId].cat) || catOf(exerciseIn(state, exId));
/* `later` is true for the second and any further time the lift is trained in the same week. */
function weekRow(state, block, exId, week, later){
  const cat = catIn(state, block, exId); if (cat === 'own') return null;
  const mine = block.prog && block.prog[exId];
  const step = stepFor(week, block.weeks);
  if (later){
    const own = mine && mine.second && mine.second[week];
    if (own) return own;
    if (SECOND[cat]) return SECOND[cat][step];
  }
  return (mine && mine.weeks && mine.weeks[week]) || PROG[cat][step];
}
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
  const row = weekRow(state, block, item.exId, week, later);
  if (!row) return item;
  if (!(+row.sets > 0)) return null;                      /* this week the lift is left out of this day */
  return { ...item, rows:[...item.rows.filter(r => r.warm), { setsHi:'', ...row, warm:false }] };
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

/* ---- ready-made blocks: training written out elsewhere, added to a block in one step ---- */
const row = (sets, reps, more) => ({ sets, setsHi:'', reps, repsHi:'', mode:'none', val:'', warm:false, ...more });
const ISO_ROW = row(2, 8, { repsHi:12, mode:'rpe', val:8, valHi:10 });
const KINDS = { main:PROG.main[0], comp:PROG.comp[0], iso:PROG.iso[0], power:PROG.power[0] };
const READY = {
  'ecc-dec-2026': {
    title:'Eccentric focused block',
    note:'Day 1 to Day 5 from your December 2026 plan, Monday to Friday.',
    exercises:{
      c_hurdlebox:['Hurdle to box','bodyweight',{quad:.75,glute:.5,calf:.5}],
      c_landmine:['Landmine rotation','barbell',{abs:1,lback:.25}],
      c_boxjump:['Box jump','bodyweight',{quad:.75,glute:.5,calf:.5}],
      c_clappush:['Clap push-up','bodyweight',{chest:.75,tri:.5,fdelt:.5}],
      c_situp:['Weighted sit-up','bodyweight',{abs:1}],
      c_broadjump:['Broad jump','bodyweight',{quad:.5,glute:.75,ham:.5,calf:.5}],
      c_stepup:['Explosive step-up','barbell',{quad:1,glute:.75,calf:.25}],
      c_nordic:['Nordic hamstring curl','bodyweight',{ham:1,glute:.25}],
      c_slcalf:['Single-leg calf raise','dumbbell',{calf:1}],
      c_sprint:['Sprint intervals / jump session','cardio',{}],
      c_pullpunch:['Pull to punch','cable',{lats:.5,uback:.5,chest:.5,tri:.25,abs:.5}],
      c_bbbulg:['Barbell Bulgarian split squat','barbell',{quad:1,glute:.75,ham:.25}],
      c_copen:['Copenhagen plank','bodyweight',{abs:.5}],
      c_sadb:['Single-arm dumbbell bench press','dumbbell',{chest:1,tri:.5,fdelt:.5}],
      c_highpull:['High pull','barbell',{uback:.75,glute:.5,quad:.5,ham:.25,sdelt:.25}]
    },
    /* the kind of lift in this block, and own sets where the plan gives them */
    kinds:{ fsquat:'main', bench:'main', pullup:'comp', c_nordic:'comp', dbohp:'comp', c_slcalf:'iso', latraise:'iso', dbcurl:'iso', reardelt:'iso',
      c_pullpunch:'comp', c_bbbulg:'comp', backext:'comp', row:'comp', c_highpull:'power',
      c_hurdlebox:'own', c_landmine:'own', c_situp:'own', hammer:'own', ohext:'own', c_broadjump:'own', c_stepup:'own', c_sprint:'own', c_copen:'own',
      c_boxjump:'comp', c_clappush:'comp' },
    /* one rep after each set of the lift it follows */
    weeks:{ c_boxjump:[2,3,4,2].map(n => row(n, 1)), c_clappush:[2,3,4,2].map(n => row(n, 1)) },
    days:[
      ['Day 1 - anterior', 0, [['c_hurdlebox', row(3,3)], ['c_landmine', row(2,6)], ['fsquat'], ['c_boxjump', null, true], ['bench'], ['c_clappush', null, true],
        ['c_situp', row(2,8,{ repsHi:10 })], ['hammer', row(2,6,{ repsHi:8 })], ['ohext', row(2,6,{ repsHi:8 })]]],
      ['Day 2 - posterior', 1, [['c_broadjump', row(3,2)], ['c_stepup', row(2,5)], ['pullup'], ['c_nordic'], ['dbohp'], ['c_slcalf']]],
      ['Day 3 - accessories', 2, [['c_sprint', { sets:1, min:20, dist:'', val:'' }], ['latraise'], ['ohext', ISO_ROW], ['dbcurl'], ['reardelt']]],
      ['Day 4 - lower', 3, [['c_pullpunch'], ['fsquat'], ['c_bbbulg'], ['c_copen', row(2,30)], ['backext']]],
      ['Day 5 - upper', 4, [['c_highpull'], ['bench'], ['row'], ['ohext', ISO_ROW], ['latraise'], ['dbcurl']]]
    ]
  }
};
/* Makes sure the block's own exercises exist, and says which id each one has here. */
function readyExercises(state, spec){
  const idOf = {};
  Object.entries(spec.exercises).forEach(([id, [name, eq, m]]) => {
    const have = state.exercises.find(e => e.id === id || e.name.toLowerCase() === name.toLowerCase());
    if (have) return void (idOf[id] = have.id);
    state.exercises.push({ id, name, eq, m, bw:false }); idOf[id] = id;
  });
  return id => idOf[id] || id;
}
/* Puts a ready-made block's workouts, exercises and lift kinds into a block. Nothing already there is changed. */
function addReady(state, plan, blockId, key, newId){
  const spec = READY[key], block = plan.blocks.find(b => b.id === blockId), range = blockRanges(plan)[blockId];
  if (!spec || !block || !range) return null;
  const real = readyExercises(state, spec);
  block.progress = true; block.prog = block.prog || {};
  Object.entries(spec.kinds).forEach(([id, cat]) => {
    if (block.prog[real(id)]) return;
    block.prog[real(id)] = spec.weeks[id] ? { cat, weeks:copy(spec.weeks[id]) } : { cat };
  });
  const monday = mondayOf(range.start), made = [];
  spec.days.forEach(([name, dow, items]) => {
    const w = { id:newId(), name, type:'workout', planOnly:true, items:items.map(([id, rows, ss]) => {
      const ex = state.exercises.find(e => e.id === real(id)), r = rows || copy(KINDS[spec.kinds[id]] || KINDS.comp);
      return { exId:real(id), ss:!!ss, rows:[ex && ex.eq === 'cardio' && !rows ? { sets:1, min:20, dist:'', val:'' } : { setsHi:'', ...copy(r), warm:false }] };
    }) };
    state.workouts.push(w);
    const offset = ((diffDays(range.start, addDays(monday, dow)) % 7) + 7) % 7;
    const e = { id:newId(), workoutId:w.id, blockId, repeat:'weekly', offset, untilOffset:null };
    plan.entries.push(e); made.push(w.id);
  });
  return made;
}

/* Sessions already trained, written as: exercise, then "weight x reps @ effort"; f is a set taken to failure and *2 means twice. */
READY['ecc-dec-2026'].history = [
  [0, 1, [['c_landmine','70x6@6'], ['fsquat','155x6@7 185x5@8'], ['c_sadb','40x7@10 40x7@10'], ['dbrow','70x8@8'], ['ohext','12.5x6 22.5x6f'], ['preacher','150x6f']]],
  [0, 2, [['c_stepup','185x4@6*2'], ['c_nordic','25x8@7 35x6@9'], ['pulldown','160x8@7 200x6'], ['c_slcalf','50x8@9']]],
  [1, 1, [['c_landmine','75x6@7 75x6@8'], ['fsquat','185x6@6.5 185x6 185x6@7'], ['c_sadb','42.5x8@8 45x9@9']]],
  [1, 2, [['c_stepup','225x5@8*2'], ['pullup','0x8 0x10'], ['c_nordic','35x6@8 35x7@9'], ['latraise','20x7f 20x6f'], ['preacher','30x8f']]],
  [1, 3, [['c_bbbulg','165x6@8*2'], ['c_slcalf','65x8@8'], ['cablelat','22.5x5f 17.5x7f'], ['ohext','22.5x8f 12.5x8f 22.5x8f 12.5x8f']]],
  [1, 4, [['c_pullpunch','60x4@8 60x4@7'], ['fsquat','185x5@6 195x4@7 205x3@7'], ['backext','90x6@8 90x10@7'], ['c_copen','0x30 0x30'], ['latraise','19x7@9 20.5x8@9'], ['ohext','22.5x10@9 12.5x10 24x9f 14x8f']]],
  [1, 5, [['c_highpull','185x4@7*2'], ['c_sadb','47.5x9@8 50x7f'], ['row','175x6@8*2'], ['cablelat','20x9f 22.5x6f'], ['dbcurl','50x6f*2'], ['reardelt','15x8@8']]],
  [2, 1, [['c_hurdlebox','0x3*2'], ['c_landmine','75x5@7'], ['fsquat','195x5@7*2'], ['c_sadb','55x7f'], ['fly','135x8'], ['preacher','35x4f 30x7f'], ['cablelat','22.5x7f']]],
  [2, 2, [['c_broadjump','0x3*2'], ['c_stepup','230x4@8*2'], ['pullup','25x6f*2'], ['c_nordic','35x8@9 35x7']]]
];
/* "185x6@6.5 195x5f*2" into sets */
function parseSets(text){
  const out = [];
  text.split(' ').filter(Boolean).forEach(tok => {
    const m = /^([\d.]+)x([\d.]+)(?:@([\d.]+)|(f))?(?:\*(\d+))?$/.exec(tok);
    if (!m) throw new Error('Cannot read ' + tok);
    for (let i = 0; i < (+m[5] || 1); i++) out.push({ w:m[1], r:m[2], rpe:m[4] ? 10 : m[3] ? +m[3] : null, warm:false, done:true });
  });
  return out;
}
/* Puts the sessions already trained into the history, and ticks off the block days they were. Each date is a Monday-to-Friday day of its week, week 1 being the block's first. */
function addReadyHistory(state, plan, blockId, key, newId){
  const spec = READY[key], range = blockRanges(plan)[blockId];
  if (!spec || !spec.history || !range) return null;
  const real = readyExercises(state, spec), monday = mondayOf(range.start), made = [], marked = new Map();
  spec.history.forEach(([week, day, lifts]) => {
    const date = addDays(monday, (week - 1) * 7 + day - 1), name = spec.days[day - 1][0];
    const [y, m, d] = date.split('-').map(Number), start = new Date(y, m - 1, d, 12).getTime();
    const entry = week >= 1 ? plan.entries.find(e => e.blockId === blockId && (state.workouts.find(w => w.id === e.workoutId) || {}).name === name) : null;
    const sess = { id:newId(), start, end:start + 36e5, name, type:'workout', deload:false, ready:key,
      planRef:entry ? { planId:plan.id, entryId:entry.id, n:week - 1 } : null,
      items:lifts.map(([id, text]) => ({ exId:real(id), ss:false, sets:parseSets(text) })) };
    state.sessions.push(sess); made.push(sess.id);
    if (entry){ if (!marked.has(entry)) marked.set(entry, new Set()); marked.get(entry).add(week - 1); }
  });
  state.sessions.sort((a, b) => a.start - b.start);
  marked.forEach((ns, entry) => freezeDone(state, plan, entry, n => ns.has(n)));
  return made;
}

if (typeof module !== 'undefined') module.exports = { isoOf, parseIso, addDays, diffDays, mondayOf, blockRanges, entrySpan, entryDates, occurrences, occKey, upgrade, supersetLabels, moveItem, blockTitle, moveWorkout, progresses, timesBefore, CATS, catOf, catIn, weekRow, stepFor, copySession, removeSession, copyBlock, freezeDone, ownWorkout, setOverride, itemsOn, sessionVolume, sessionRecords, READY, addReady, addReadyHistory, parseSets };
