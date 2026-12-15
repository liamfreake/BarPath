const assert = require('assert');
const s = require('../src/schedule.js');
const plan = { start:'2026-12-14', blocks:[{id:'a',weeks:2},{id:'b',weeks:3}], overrides:{}, entries:[] };
assert.deepStrictEqual(s.blockRanges(plan).b, { start:'2026-12-28', end:'2027-01-17' });
const dates = e => s.entryDates(plan, e).map(o => o.date);
assert.deepStrictEqual(dates({ blockId:'a', offset:2, repeat:'weekly' }), ['2026-12-16','2026-12-23']);
assert.deepStrictEqual(dates({ blockId:'b', offset:0, repeat:'biweekly' }), ['2026-12-28','2027-01-11']);
assert.deepStrictEqual(dates({ date:'2027-01-31', repeat:'monthly', until:'2027-04-30' }), ['2027-01-31','2027-03-31']);
assert.deepStrictEqual(dates({ date:'2027-03-08', repeat:'weekly', until:'2027-03-22' }), ['2027-03-08','2027-03-15','2027-03-22'], 'clock change');
assert.deepStrictEqual(dates({ date:'2027-01-05', repeat:'none' }), ['2027-01-05']);
const mk = () => [{n:'x'},{n:'a',ss:false},{n:'b',ss:true},{n:'y',ss:false}];
const show = l => l.map(i => (i.ss ? '+' : '') + i.n).join(' ');
/* drag and drop: x, a +b, y */
assert.strictEqual(show(s.dropItem(mk(), 3, 0)), 'y x a +b', 'to the top');
assert.strictEqual(show(s.dropItem(mk(), 0, 4)), 'a +b y x', 'to the end');
assert.strictEqual(show(s.dropItem(mk(), 0, 2)), 'a +x +b y', 'dropped between two members, it joins the superset');
assert.strictEqual(show(s.dropItem(mk(), 3, 2)), 'x a +y +b', 'dropped between two members, it joins the superset');
assert.strictEqual(show(s.dropItem(mk(), 1, 4)), 'x b y a', 'the partner is left alone when the other leaves');
assert.strictEqual(show(s.dropItem(mk(), 2, 1)), 'x b a y', 'a member dragged out becomes alone');
assert.strictEqual(show(s.dropItem(mk(), 2, 0)), 'b x a y', 'to the top, first never joined');
assert.strictEqual(show(s.dropItem(mk(), 1, 1)), 'x a +b y', 'dropped where it was');
assert.strictEqual(show(s.dropItem(mk(), 1, 2)), 'x a +b y', 'dropped just after itself');
assert.strictEqual(show(s.dropItem(mk(), 9, 0)), 'x a +b y', 'bad index ignored');
{
  let k = 0; const id = () => 'new' + (++k);
  const fresh = () => ({ workouts:[{ id:'w', name:'Lower', type:'workout', items:[{exId:'squat', rows:[{reps:5}]}] }],
    plans:[{ start:'2026-12-14', blocks:[{id:'b', weeks:3, emph:['Power'], note:''}], overrides:{}, entries:[{id:'e', workoutId:'w', blockId:'b', offset:0, repeat:'weekly'}] }] });
  const dates = st => s.occurrences(st.plans[0]).filter(o => !(o.override && o.override.skip)).map(o => o.date.slice(5));
  let st = fresh(), p = st.plans[0];
  s.moveWorkout(st, p, {entryId:'e', n:0}, '2026-12-16', 'one');
  assert.deepStrictEqual(dates(st), ['12-16','12-21','12-28']);
  assert.strictEqual(p.overrides['e|0'].shift, 2);
  p.start = '2027-01-04';
  assert.deepStrictEqual(dates(st), ['01-06','01-11','01-18'], 'a moved date travels with its block');

  st = fresh(); p = st.plans[0];
  s.moveWorkout(st, p, {entryId:'e', n:1}, '2026-12-23', 'all');
  assert.deepStrictEqual(dates(st), ['12-14','12-23','12-30'], 'earlier weeks stay put');
  s.moveWorkout(st, p, {entryId:'e', n:2}, '2026-12-19', 'one');   /* across weeks */
  assert.deepStrictEqual(dates(st), ['12-14','12-19','12-23']);

  st = fresh(); p = st.plans[0];
  s.moveWorkout(st, p, {entryId:'e', n:0}, '2026-12-15', 'one');
  s.moveWorkout(st, p, {entryId:'e', n:0}, '2026-12-14', 'one');
  assert.deepStrictEqual(p.overrides, {}, 'moving back leaves nothing behind');

  /* edit for the whole block: trained dates keep the old plan, the saved workout is untouched */
  st = fresh(); p = st.plans[0];
  s.freezeDone(st, p, p.entries[0], n => n === 0);
  s.ownWorkout(st, p.entries[0], id).items[0].rows[0].reps = 3;
  const reps = x => s.occurrences(x.plans[0]).map(o => s.itemsOn(x, o)[0].rows[0].reps);
  assert.deepStrictEqual(reps(st), [5,3,3]);
  assert.strictEqual(st.workouts[0].items[0].rows[0].reps, 5);

  /* copying a block gives independent sessions on the following weeks */
  const b = s.copyBlock(st, p, 'b', id);
  assert.deepStrictEqual(dates(st), ['12-14','12-21','12-28','01-04','01-11','01-18']);
  assert.deepStrictEqual(reps(st), [5,3,3,3,3,3], 'the copy takes the plan, not the trained history');
  s.ownWorkout(st, p.entries[1], id).items[0].rows[0].reps = 8;
  assert.deepStrictEqual(reps(st), [5,3,3,8,8,8]);
  assert.strictEqual(s.blockTitle(b, 1), 'Power');

  st = fresh(); p = st.plans[0];
  s.copySession(st, p, 'b', {entryId:'e', n:0}, '2026-12-17', 'none', id);
  assert.deepStrictEqual(dates(st), ['12-14','12-17','12-21','12-28']);
  s.copySession(st, p, 'b', {entryId:'e', n:0}, '2026-12-18', 'weekly', id);
  assert.deepStrictEqual(dates(st), ['12-14','12-17','12-18','12-21','12-25','12-28','01-01']);

  st = fresh(); p = st.plans[0];
  s.removeSession(p, {entryId:'e', n:1}, 'one', () => false);
  assert.deepStrictEqual(dates(st), ['12-14','12-28']);
  s.removeSession(p, {entryId:'e', n:2}, 'all', n => n === 0);
  assert.deepStrictEqual(dates(st), ['12-14'], 'the trained date stays');
  s.removeSession(p, {entryId:'e', n:0}, 'all', () => false);
  assert.strictEqual(p.entries.length, 0);
}
{
  /* progressive overload: the defaults exactly as specified */
  const ex = (id, name, m = { quad:1, glute:1 }) => ({ id, name, eq:'barbell', m });
  const state = { exercises:[ex('squat','Back squat'), ex('rdl','Romanian deadlift'), ex('legext','Leg extension', {quad:1}), ex('pclean','Power clean'), ex('c_x','Jump thing', {})],
    workouts:[{ id:'w', name:'Lower', type:'workout', items:['squat','rdl','legext','pclean'].map(id => ({ exId:id, rows:[{sets:1,reps:10,warm:true},{sets:3,reps:5,mode:'rpe',val:8}] })) }],
    plans:[{ start:'2026-12-14', blocks:[{id:'b', weeks:4, emph:[], note:'', progress:true, prog:{}}], overrides:{}, entries:[{id:'e', workoutId:'w', blockId:'b', offset:0, repeat:'weekly'}] }] };
  const p = state.plans[0], b = p.blocks[0];
  const show = k => s.occurrences(p).map(o => { const r = s.itemsOn(state, o)[k].rows.filter(x => !x.warm)[0]; return `${r.sets}x${r.reps}${r.repsHi ? '-' + r.repsHi : ''} ${r.mode} ${r.val}${r.valHi ? '-' + r.valHi : ''}`; });
  assert.deepStrictEqual(show(0), ['2x6 pct 70','3x5 pct 75','4x4 pct 80','2x3 pct 85']);
  assert.deepStrictEqual(show(1), ['2x5-8 rpe 8','2x5-8 rpe 9','2x5-8 rpe 10','1x5-8 rpe 6']);
  assert.deepStrictEqual(show(2), Array(4).fill('2x8-12 rpe 8-10'));
  assert.deepStrictEqual(show(3), ['2x6 speed 60','2x5 speed 60','2x4 speed 60','1x3 speed 60']);
  assert.strictEqual(s.itemsOn(state, s.occurrences(p)[0])[0].rows[0].warm, true, 'warm-ups stay');
  assert.strictEqual(state.workouts[0].items[0].rows[1].reps, 5, 'the saved workout is not rewritten');
  assert.strictEqual(s.catOf(state.exercises[4]), 'power');
  assert.deepStrictEqual([0,1,2,3,4,5].map(w => s.stepFor(w, 6)), [0,0,1,1,2,3]);
  assert.deepStrictEqual([0,1,2,3].map(w => s.stepFor(w, 4)), [0,1,2,3]);
  b.prog.squat = { cat:'main', weeks:[null, { sets:5, reps:2, mode:'pct', val:90 }] };
  assert.deepStrictEqual(show(0), ['2x6 pct 70','5x2 pct 90','4x4 pct 80','2x3 pct 85'], 'own weeks win, the rest follow the default');
  b.prog.squat = { cat:'own' };
  assert.strictEqual(show(0)[0], '3x5 rpe 8');
  state.workouts[0].type = 'primer';
  assert.strictEqual(show(1)[2], '3x5 rpe 8', 'primers keep their own sets');
  state.workouts[0].type = 'workout';
  b.progress = false;
  assert.strictEqual(show(1)[2], '3x5 rpe 8');
  /* a session dragged into another week takes that week's numbers */
  b.progress = true; b.prog = {};
  s.moveWorkout(state, p, {entryId:'e', n:0}, '2026-12-30', 'one');
  assert.deepStrictEqual(show(0), ['3x5 pct 75','4x4 pct 80','1x3 pct 80','2x3 pct 85'], 'the second time in a week is the lighter later-day set');
}
{
  /* a lift trained twice in a week: heavy first, one lighter set later, last week off */
  const squat = { id:'squat', name:'Back squat', eq:'barbell', m:{ quad:1 } }, row = { sets:3, reps:5, mode:'rpe', val:8 };
  const st = { exercises:[squat], workouts:[{ id:'w', name:'Lower', type:'workout', items:[{ exId:'squat', rows:[row] }] }, { id:'f', name:'Fin', type:'finisher', items:[{ exId:'squat', rows:[row] }] }],
    plans:[{ start:'2026-12-14', blocks:[{ id:'b', weeks:4, emph:[], note:'', progress:true, prog:{} }], overrides:{},
      entries:[{ id:'e', workoutId:'w', blockId:'b', offset:0, repeat:'weekly' }, { id:'e2', workoutId:'w', blockId:'b', offset:3, repeat:'weekly' }, { id:'e3', workoutId:'f', blockId:'b', offset:4, repeat:'weekly' }] }] };
  const p = st.plans[0], b = p.blocks[0];
  const see = () => s.occurrences(p).map(o => { const it = s.itemsOn(st, o).find(i => i.exId === 'squat'); const r = it && it.rows.filter(x => !x.warm).at(-1); return r ? `${r.sets}x${r.reps}${r.val ? '@' + r.val : ''}` : '-'; });
  assert.deepStrictEqual(see(), ['2x6@70','1x5@70','3x5@8','3x5@75','1x4@75','3x5@8','4x4@80','1x3@80','3x5@8','2x3@85','-','3x5@8']);
  b.prog.squat = { cat:'main', second:[null, { sets:2, reps:3, mode:'pct', val:82.5 }] };
  assert.deepStrictEqual(see().filter((_, i) => [1,4,7,10].includes(i)), ['1x5@70','2x3@82.5','1x3@80','-'], 'own weeks replace the default, the rest stay');
  b.prog.squat = { cat:'main', second:[{ sets:2, reps:5, mode:'pct', val:60 }, null, null, null] };
  assert.deepStrictEqual(see().filter((_, i) => [1,4,7,10].includes(i)), ['2x5@60','1x4@75','1x3@80','-'], 'weeks left blank in a custom list use the default');
  b.prog.squat = { cat:'comp' };
  assert.deepStrictEqual(see().filter((_, i) => [0,1].includes(i)), ['2x5@8','2x5@8'], 'other kinds of lift repeat the same');
  p.entries.splice(1, 1);
  b.prog = {}; assert.deepStrictEqual(see().filter((_, i) => i % 2 === 0).slice(0, 4), ['2x6@70','3x5@75','4x4@80','2x3@85'], 'once a week is only the first format');
  assert.deepStrictEqual(see().filter(x => x.startsWith('1x')), [], 'no later-day sets with a single day');
  assert.strictEqual(s.timesBefore(st, s.occurrences(p)[0], 'squat'), 0);
}
{
  /* a ready-made block goes into an existing block once, without changing what is there */
  const core = require('../src/core.js');
  const st = { exercises:core.SEED.map(([id, name, eq, m, bw]) => ({ id, name, eq, m, bw:!!bw })), workouts:[], sessions:[],
    plans:[{ start:'2026-12-07', blocks:[{ id:'b', weeks:4, emph:[], note:'', progress:false, prog:{ bench:{ cat:'own' } } }], overrides:{}, entries:[] }] };
  const p = st.plans[0]; let k = 0; const nid = () => 'n' + (++k);
  const made = s.addReady(st, p, 'b', 'ecc-dec-2026', nid);
  assert.strictEqual(made.length, 5);
  assert.strictEqual(p.entries.length, 5);
  assert.deepStrictEqual(p.entries.map(e => e.offset), [0,1,2,3,4], 'Monday to Friday');
  assert.deepStrictEqual(s.occurrences(p).slice(0, 5).map(o => o.date), ['2026-12-07','2026-12-08','2026-12-09','2026-12-10','2026-12-11']);
  assert.strictEqual(p.blocks[0].progress, true);
  assert.strictEqual(p.blocks[0].prog.bench.cat, 'own', 'what was already set stays');
  assert.strictEqual(p.blocks[0].prog.fsquat.cat, 'main');
  const lifts = o => s.itemsOn(st, o).map(i => { const r = i.rows.at(-1); return `${i.exId} ${r.sets}x${r.reps}${r.repsHi ? '-' + r.repsHi : ''}${r.mode === 'pct' ? '@' + r.val : ''}`; });
  const occ = s.occurrences(p), d1 = occ.filter(o => o.entry.offset === 0), d4 = occ.filter(o => o.entry.offset === 3);
  assert.deepStrictEqual(lifts(d1[0]).slice(0, 6), ['c_hurdlebox 3x3','c_landmine 2x6','fsquat 2x6@70','c_boxjump 2x1','bench 2x6@70','c_clappush 2x1']);
  assert.strictEqual(lifts(d1[2]).find(x => x.startsWith('fsquat')), 'fsquat 4x4@80');
  assert.strictEqual(lifts(d1[2]).find(x => x.startsWith('c_boxjump')), 'c_boxjump 4x1', 'one rep after each set of the lift it follows');
  assert.strictEqual(lifts(d4[0]).find(x => x.startsWith('fsquat')), 'fsquat 1x5@70', 'second front squat of the week');
  assert.ok(!lifts(d4[3]).some(x => x.startsWith('fsquat')), 'off in week 4');
  assert.deepStrictEqual(s.supersetLabels(st.workouts[0].items).slice(2, 6), ['A1','A2','B1','B2']);
  assert.ok(st.exercises.some(e => e.id === 'c_nordic'));
  /* what was already trained */
  assert.deepStrictEqual(s.parseSets('185x6@6.5 195x5f*2'), [{ w:'185', r:'6', rpe:6.5, warm:false, done:true }, { w:'195', r:'5', rpe:10, warm:false, done:true }, { w:'195', r:'5', rpe:10, warm:false, done:true }]);
  p.id = 'p1';
  const log = s.addReadyHistory(st, p, 'b', 'ecc-dec-2026', nid);
  assert.strictEqual(log.length, 9);
  const byName = st.sessions.map(x => `${s.isoOf(new Date(x.start))} ${x.name}${x.planRef ? ' n' + x.planRef.n : ''}`);
  assert.deepStrictEqual(byName, ['2026-11-30 Day 1 - anterior','2026-12-01 Day 2 - posterior','2026-12-07 Day 1 - anterior n0','2026-12-08 Day 2 - posterior n0','2026-12-09 Day 3 - accessories n0','2026-12-10 Day 4 - lower n0','2026-12-11 Day 5 - upper n0','2026-12-14 Day 1 - anterior n1','2026-12-15 Day 2 - posterior n1']);
  const w1 = st.sessions[2], fs = w1.items.find(i => i.exId === 'fsquat');
  assert.deepStrictEqual(fs.sets.map(x => x.w + 'x' + x.r), ['185x6','185x6','185x6']);
  assert.ok(st.sessions.every(x => x.items.every(i => i.sets.length && i.sets.every(y => +y.r > 0))));
  const first = s.occurrences(p).find(o => o.entry.offset === 0 && o.n === 0);
  assert.ok(first.override && first.override.frozen, 'trained days keep what was planned');
  assert.strictEqual(s.occurrences(p).filter(o => o.override && o.override.frozen).length, 7, 'week 1 and the first two days of week 2');
  const core2 = require('../src/core.js'), fsx = st.exercises.find(e => e.id === 'fsquat');
  assert.ok(core2.maxHistory(fsx, st.sessions, [], 'steady').max > 200, 'the logged squats give a max');
}
console.log('schedule ok');
