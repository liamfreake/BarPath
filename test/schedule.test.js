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
assert.strictEqual(show(s.dropItem(mk(), 1, 4)), 'x y a +b', 'a superset moves as one');
assert.strictEqual(show(s.dropItem(mk(), 2, 1)), 'x b +a y', 'dropped inside itself, only the order changes');
assert.strictEqual(show(s.dropItem(mk(), 2, 0)), 'a +b x y', 'either member moves both');
assert.strictEqual(show(s.dropItem(mk(), 1, 1)), 'x a +b y', 'dropped where it was');
assert.strictEqual(show(s.dropItem(mk(), 1, 2)), 'x a +b y', 'dropped just after itself');
assert.strictEqual(show(s.dropItem(mk(), 9, 0)), 'x a +b y', 'bad index ignored');
assert.strictEqual(show(s.dropItem(mk(), 1, 3)), 'x b +a y', 'the first one put after its partner');
{
  const two = () => [{n:'a'},{n:'b',ss:true},{n:'c'},{n:'d',ss:true},{n:'e',ss:true}];
  assert.strictEqual(show(s.dropItem(two(), 0, 4)), 'c +d +e a +b', 'a superset never lands inside another');
  assert.strictEqual(show(s.dropItem(two(), 4, 1)), 'c +d +e a +b');
  const t = two(); s.takeItem(t, 2); assert.strictEqual(show(t), 'a +b d +e', 'the rest does not join the superset above');
  assert.strictEqual(show(s.joinItems(mk(), 0, 3)), 'x +y a +b'); assert.strictEqual(show(s.joinItems(mk(), 1, 0)), 'a +b +x y'); assert.strictEqual(show(s.joinItems(mk(), 0, 1)), 'x +a b y');
  assert.strictEqual(show(s.leaveSuperset(mk(), 1)), 'x a b y'); assert.strictEqual(show(s.leaveSuperset(mk(), 2)), 'x a b y'); assert.strictEqual(show(s.leaveSuperset(two(), 3)), 'a +b c +e d');
}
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
/* empty leftovers of "New workout" are cleared; named, filled or scheduled ones stay */
{
  const st = { workouts:[{ id:'a', name:'', items:[] }, { id:'b', name:'  ', items:[] }, { id:'c', name:'Legs', items:[] },
    { id:'d', name:'', items:[{ exId:'x', rows:[] }] }, { id:'e', name:'', items:[] }, { id:'f' }],
    plans:[{ entries:[{ workoutId:'e' }] }] };
  s.dropEmptyWorkouts(st);
  assert.deepStrictEqual(st.workouts.map(w => w.id), ['c', 'd', 'e'], 'blank unnamed leftovers go');
  const none = { workouts:[{ id:'z', name:'', items:[] }] };
  s.dropEmptyWorkouts(none);
  assert.deepStrictEqual(none.workouts, [], 'works without plans');
}
/* blocks dragged into a new order: the marker shows the gap it lands in */
{
  const ids = l => l.join('');
  assert.strictEqual(ids(s.moveTo(['a','b','c','d'], 0, 3)), 'bcad', 'forward, into the gap before d');
  assert.strictEqual(ids(s.moveTo(['a','b','c','d'], 0, 4)), 'bcda', 'to the end');
  assert.strictEqual(ids(s.moveTo(['a','b','c','d'], 3, 0)), 'dabc', 'to the start');
  assert.strictEqual(ids(s.moveTo(['a','b','c','d'], 2, 1)), 'acbd', 'back one');
  assert.strictEqual(ids(s.moveTo(['a','b','c','d'], 1, 1)), 'abcd', 'dropped where it was');
  assert.strictEqual(ids(s.moveTo(['a','b','c','d'], 1, 2)), 'abcd', 'dropped just after itself');
  assert.strictEqual(ids(s.moveTo(['a','b','c','d'], 9, 0)), 'abcd', 'bad index ignored');
  assert.strictEqual(ids(s.moveTo(['a','b','c','d'], 0, 9)), 'abcd', 'bad target ignored');
}
/* a week can be a list of sets, each with its own reps and weight */
{
  const st = { exercises:[{ id:'e1', name:'X', m:{} }] };
  const block = { weeks:4, progress:true, prog:{ e1:{ cat:'main', weeks:[[{ sets:1, reps:6, mode:'pct', val:70 }, { sets:1, reps:3, mode:'pct', val:80 }], []] } } };
  const item = { exId:'e1', ss:false, rows:[{ warm:true, sets:1, reps:5, mode:'pct', val:40 }, { warm:false, sets:9, reps:9, mode:'none', val:'' }] };
  const w0 = s.progressed(st, block, 0, item, false);
  assert.deepStrictEqual(w0.rows.map(r => [!!r.warm, r.reps, r.val]), [[true, 5, 40], [false, 6, 70], [false, 3, 80]], 'a list of sets replaces the working sets and keeps the warm-ups');
  assert.strictEqual(s.progressed(st, block, 1, item, false), null, 'an empty week leaves the lift out');
  const w2 = s.progressed(st, block, 2, item, false);
  assert.deepStrictEqual(w2.rows.filter(r => !r.warm).map(r => [r.sets, r.reps, r.val]), [[4, 4, 80]], 'a week nobody changed still uses the block default');
  assert.strictEqual(s.weekRows(st, block, 'e1', 2).length, 4, 'a default row of 4 sets lists as 4 sets');
  assert.deepStrictEqual(s.weekRows(st, block, 'e1', 1), [], 'an empty week lists as no sets');
  assert.strictEqual(s.weekRows(st, block, 'e1', 0)[1].reps, 3);
  const copy = s.weekRows(st, block, 'e1', 0); copy[0].reps = 99;
  assert.strictEqual(block.prog.e1.weeks[0][0].reps, 6, 'the list is a copy');
  assert.strictEqual(s.weekRows(st, { ...block, prog:{ e1:{ cat:'own' } } }, 'e1', 0), null, 'a lift with no progression has no weeks');
  const later = s.weekRows(st, block, 'e1', 3, true);
  assert.deepStrictEqual(later.map(r => r.reps), [], 'the default later-day week 4 is off');
}
{
  /* The way a lift's weight is worked out is set on the lift and followed everywhere. */
  const st2 = { exercises:[{ id:'squat', name:'Back squat', m:{}, by:'rpe' }], workouts:[], plans:[] };
  const blk = { id:'b', weeks:4, prog:{} };
  const wk1 = s.weekRows(st2, blk, 'squat', 1);
  assert.ok(wk1.length === 3 && wk1.every(r => r.mode === 'rpe' && r.val === 8), 'a lift set to RPE gets RPE rows in a block that works by percent');
  assert.strictEqual(s.weekRows({ exercises:[{ id:'squat', name:'Back squat', m:{} }], workouts:[], plans:[] }, blk, 'squat', 1)[0].mode, 'pct', 'with no setting the lift keeps its kind of progression');
  assert.strictEqual(s.retarget({ mode:'pct', val:75, warm:true }, 'rpe').mode, 'pct', 'warm-up sets keep their own');
  assert.deepStrictEqual(s.retarget({ mode:'rpe', val:8, valHi:10, reps:8 }, 'speed'), { mode:'speed', val:60, speed:.75, reps:8 });
  const st3 = { exercises:[], workouts:[{ id:'w', items:[{ exId:'e1', rows:[{ mode:'pct', val:70, reps:5 }, { mode:'pct', val:50, reps:5, warm:true }] }, { exId:'e2', rows:[{ mode:'pct', val:70, reps:5 }] }] }],
    plans:[{ overrides:{ k:{ items:[{ exId:'e1', rows:[{ mode:'wt', val:100, reps:5 }] }] } }, blocks:[{ prog:{ e1:{ weeks:[[{ mode:'pct', val:70, reps:5 }], { mode:'pct', val:75, reps:5, sets:3 }] } } }] }] };
  s.applyBy(st3, 'e1', 'rpe');
  assert.deepStrictEqual(st3.workouts[0].items[0].rows.map(r => r.mode), ['rpe', 'pct'], 'saved workouts follow the lift, warm-ups excepted');
  assert.strictEqual(st3.workouts[0].items[1].rows[0].mode, 'pct', 'other lifts are untouched');
  assert.strictEqual(st3.plans[0].overrides.k.items[0].rows[0].mode, 'rpe', 'a changed date follows too');
  assert.ok(st3.plans[0].blocks[0].prog.e1.weeks.flat().every(r => r.mode === 'rpe'), 'stored progression weeks follow too');
}
{
  const stU = { exercises:[], workouts:[], plans:[] }, blkU = { id:'b', weeks:4, prog:{ squat:{ cat:'main', uniform:true, weeks:[[{ sets:1, reps:5, mode:'pct', val:72 }, { sets:1, reps:5, mode:'pct', val:72 }]] } } };
  assert.deepStrictEqual([0, 1, 3].map(w => s.weekRows(stU, blkU, 'squat', w).length), [2, 2, 2], 'a uniform lift does week 1 every week');
  blkU.prog.squat.uniform = false; blkU.prog.squat.weeks = [blkU.prog.squat.weeks[0], [{ sets:1, reps:3, mode:'pct', val:85 }]];
  assert.strictEqual(s.weekRows(stU, blkU, 'squat', 1)[0].reps, 3, 'without uniform each week is its own');
}
{
  /* week streak */
  const at = iso => new Date(iso + 'T12:00').getTime();
  const free = { sessions:[at('2026-11-24'), at('2026-12-02'), at('2026-12-09')].map(start => ({ start })), workouts:[] };
  let r = s.weekStreak(free, null, '2026-12-17');
  assert.strictEqual(r.current, 3, 'no plan: one lift a week counts, this week not done yet does not break it');
  free.sessions.push({ start:at('2026-12-15') });
  assert.strictEqual(s.weekStreak(free, null, '2026-12-17').current, 4, 'this week counts once a lift is done');
  free.sessions.splice(1, 1);
  r = s.weekStreak(free, null, '2026-12-17');
  assert.deepStrictEqual([r.current, r.best], [2, 2], 'a missed week breaks it');
  /* a block from Dec 7, lifts on Monday and Thursday */
  const plan = { id:'p', start:'2026-12-07', blocks:[{ id:'b', weeks:3 }], overrides:{}, entries:[
    { id:'m', workoutId:'w', blockId:'b', offset:0, repeat:'weekly' }, { id:'t', workoutId:'w', blockId:'b', offset:3, repeat:'weekly' }] };
  const ref = (e, n, d) => ({ start:at(d), planRef:{ planId:'p', entryId:e, n } });
  const st = { workouts:[{ id:'w' }], sessions:[{ start:at('2026-11-30') }, ref('m', 0, '2026-12-07'), ref('t', 0, '2026-12-10'), ref('m', 1, '2026-12-14')] };
  r = s.weekStreak(st, plan, '2026-12-17');
  assert.deepStrictEqual([r.current, r.now.planned, r.now.done, r.now.counts], [2, 2, 1, false], 'week in progress with one of two planned lifts done');
  st.sessions.splice(2, 1, { start:at('2026-12-10') });
  assert.strictEqual(s.weekStreak(st, plan, '2026-12-17').current, 0, 'an unplanned lift does not stand in for a planned one');
  plan.overrides['t|0'] = { skip:true };
  assert.strictEqual(s.weekStreak(st, plan, '2026-12-17').current, 2, 'a skipped date is not asked for');
  st.sessions.push(ref('t', 1, '2026-12-17'));
  r = s.weekStreak(st, plan, '2026-12-17');
  assert.deepStrictEqual([r.current, r.best, r.recent.length, r.recent[7].start], [3, 3, 8, '2026-12-14'], 'all planned done this week');
}
console.log('schedule ok');
/* power movements, and bar speed only on them */
{
  const P = (name, more) => s.isPower({ id:'x', name, eq:'barbell', m:{}, ...more });
  ['Power clean','Hang clean','Clean pull','Snatch','Push jerk','Push press','Jump squat','Trap bar jump','Jump shrug','Box jump','Bench throw','Medicine ball slam','Kettlebell swing','Hang high pull','Clap push-up','Pogo hop','Explosive step up','Explosive step-up','Speed bench','Plyometric push-up','Broad jump'].forEach(n => assert(P(n), n));
  ['Back squat','Step-up','Step up','Bench press','Deadlift','Snatch-grip deadlift','Snatch grip RDL','Overhead press','Jumping jack','Jump rope','Lateral raise','Hip thrust','Barbell row','Walking lunge'].forEach(n => assert(!P(n), n));
  assert(P('Step-up', { explosive:true })); assert(!P('Jump rope', { eq:'cardio' })); assert(!P('Explosive hold', { eq:'timed' }));
  s && require('../src/core.js').SEED.forEach(([id, name, eq]) => assert.strictEqual(s.isPower({ id, name, eq }), ['pclean','hclean','psnatch','pushpress','jumpsquat','tbjump'].includes(id), name));
  const row = () => ({ sets:3, reps:3, mode:'speed', val:60, speed:.75 });
  const st = { exercises:[{ id:'squat', name:'Back squat', eq:'barbell', m:{}, by:'speed' }, { id:'pclean', name:'Power clean', eq:'barbell', m:{}, by:'speed' }],
    workouts:[{ items:['squat','pclean'].map(exId => ({ exId, rows:[row()] })) }], active:{ items:[{ exId:'squat', sets:[{ v:.8, t:row() }] }] },
    plans:[{ overrides:{ a:{ items:[{ exId:'squat', rows:[row()] }], frozen:true } }, blocks:[{ prog:{ squat:{ cat:'power', weeks:[row(), [row()], null] }, pclean:{ cat:'power', weeks:[row()] } } }] }] };
  s.dropSpeed(st); s.dropSpeed(st);
  const pct = { sets:3, reps:3, mode:'pct', val:60 }, prog = st.plans[0].blocks[0].prog;
  assert.deepStrictEqual(st.workouts[0].items.map(i => i.rows[0]), [pct, row()]);
  assert.deepStrictEqual(prog, { squat:{ weeks:[pct, [pct], null] }, pclean:{ cat:'power', weeks:[row()] } });
  assert.deepStrictEqual([st.exercises[0].by, st.exercises[1].by], [undefined, 'speed']);
  assert.deepStrictEqual(st.active.items[0].sets[0], { v:.8, t:pct }, 'a logged speed stays');
  assert.strictEqual(st.plans[0].overrides.a.items[0].rows[0].mode, 'speed', 'what was trained keeps its plan');
  console.log('power ok');
}
