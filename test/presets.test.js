/* Presets and the Your lifts order. presets.js runs in the browser, so it is loaded here with a few stand-ins. */
const assert = require('assert'), fs = require('fs'), vm = require('vm');
const core = require('../src/core.js');
const ctx = { S:null, cache:null, save(){}, uid:(() => { let n = 0; return () => 'id' + (++n); })(), effortName:() => 'RPE', effortLabel:v => String(v), effortRange:r => String(r.val),
  esc:s => String(s), typeName:t => t, ACT:{}, sheet(){}, closeSheet(){}, render(){}, toast(){}, $(){ return { value:'' }; }, startSession(){}, Object, JSON, Math, Map, Set };
ctx.saved = () => ctx.S.workouts.filter(w => !w.planOnly);
ctx.exOf = id => ctx.S.exercises.find(e => e.id === id) || { id, name:'?', eq:'machine', m:{} };
ctx.isCardio = ex => ex.eq === 'cardio';
ctx.NOW = '2026-12-15'; ctx.today = () => ctx.NOW;
ctx.workoutById = id => ctx.S.workouts.find(w => w.id === id);
ctx.mainPlan = () => ctx.S.plans && ctx.S.plans[0];
vm.createContext(ctx);
vm.runInContext(fs.readFileSync('src/schedule.js', 'utf8').split('if (typeof module')[0], ctx);
vm.runInContext(`currentBlock = p => { const now = today(), r = blockRanges(p); return p.blocks.find(b => r[b.id].start <= now && now <= r[b.id].end) || p.blocks.find(b => r[b.id].start > now) || null; };`, ctx);
vm.runInContext(fs.readFileSync('src/presets.js', 'utf8') + '\nthis.api = { liftMinutes, PRESETS, PRESET_EX, PRESET_CATS, presetLift, orderedLifts, liftFromSession, yourLifts, workOnly };', ctx);
const api = ctx.api, loc = x => JSON.parse(JSON.stringify(x));   /* values from the sandbox, as plain objects here */
const fresh = () => ({ exercises:core.SEED.map(([id, name, eq, m, bw]) => ({ id, name, eq, m, bw:!!bw })), workouts:[], sessions:[] });

{ /* every preset exercise exists, and each category has some */
  ctx.S = fresh();
  api.PRESETS.forEach(p => p.items.forEach(([id]) => assert(ctx.S.exercises.some(e => e.id === id) || api.PRESET_EX[id], p.id + ' ' + id)));
  api.PRESET_CATS.forEach(([cat]) => assert(api.PRESETS.some(p => p.cat === cat), cat));
  assert.strictEqual(new Set(api.PRESETS.map(p => p.id)).size, api.PRESETS.length);
  const w = api.presetLift(api.PRESETS.find(p => p.id === 'pr-lower'));
  assert.strictEqual(w.type, 'primer'); assert(ctx.S.exercises.some(e => e.id === 'p_glutebridge'));
  assert.strictEqual(api.presetLift(api.PRESETS.find(p => p.id === 'pr-lower')), w, 'added once');
  assert.strictEqual(ctx.S.workouts.length, 1);
  ctx.S.exercises.push({ id:'mine', name:'cat-cow', eq:'bodyweight', m:{} });
  api.presetLift(api.PRESETS.find(p => p.id === 'mb-full'));
  assert(!ctx.S.exercises.some(e => e.id === 'p_catcow'), 'an exercise with the same name is reused');
}
{ /* most recently used first, then the newest you have not used */
  ctx.S = fresh();
  const mk = (id, created) => ({ id, name:id, type:'workout', created, items:[] });
  ctx.S.workouts = [mk('a', 1), mk('b', 2), mk('c', 3), mk('d', 4), mk('e', 5), mk('f', 6), { ...mk('hidden', 9), planOnly:true }];
  assert.deepStrictEqual(loc(api.orderedLifts().map(w => w.id)), ['f','e','d','c','b','a'], 'nothing used: newest created first');
  ctx.S.sessions = [{ id:'1', start:100, name:'x', workoutId:'a', type:'workout' }, { id:'2', start:200, name:'c', type:'workout' }, { id:'3', start:50, name:'x', workoutId:'hidden' }];
  assert.deepStrictEqual(loc(api.orderedLifts().map(w => w.id)), ['c','a','f','e','d','b'], 'used by date (older sessions matched by name), then newest unused');
  assert(!api.yourLifts().includes('hidden'));
}
{ /* a finished lift becomes a lift: equal sets are grouped */
  ctx.S = fresh();
  const s = { type:'workout', items:[
    { exId:'squat', ss:false, sets:[{ w:135, r:5, rpe:null, warm:true, done:true }, { w:225, r:5, rpe:8, warm:false, done:true }, { w:225, r:5, rpe:8, warm:false, done:true }, { w:225, r:3, rpe:9, warm:false, done:true }] },
    { exId:'run', ss:false, sets:[{ min:20, dist:3, rpe:7, done:true }] },
    { exId:'dbcurl', ss:true, sets:[{ w:30, r:10, rpe:null, done:true }] }] };
  const w = api.liftFromSession(s, 'My day');
  assert.strictEqual(w.name, 'My day');
  assert.deepStrictEqual(loc(w.items[0].rows.map(r => [r.sets, r.reps, r.mode, r.val, r.warm])), [[1,5,'wt',135,true], [2,5,'rpe',8,false], [1,3,'rpe',9,false]]);
  assert.deepStrictEqual(loc(w.items[1].rows), [{ sets:1, min:20, dist:3, val:7 }]);
  assert.strictEqual(w.items[2].rows[0].mode, 'wt'); assert.strictEqual(w.items[2].ss, true);
}
{ /* the next week of the current block comes first */
  const mk = (id, created) => ({ id, name:id, type:'workout', created, items:[] });
  ctx.S = fresh(); ctx.S.workouts = [mk('a', 1), mk('b', 2), mk('c', 3), mk('d', 4), mk('e', 5)];
  ctx.S.sessions = [{ id:'1', start:100, name:'x', workoutId:'e', type:'workout' }];
  const ent = (id, w, off, more) => ({ id, workoutId:w, blockId:'blk', offset:off, repeat:'weekly', ...more });
  ctx.S.plans = [{ id:'p', start:'2026-12-07', blocks:[{ id:'blk', weeks:4 }], overrides:{}, entries:[ent('e1', 'a', 2), ent('e2', 'c', 0), ent('e3', 'b', 4, { repeat:'none' })] }];
  /* today is Tuesday of week 2 of 4, so next week is 21 to 27 December: c on Monday, a on Wednesday; b is once only, in week 1 */
  assert.deepStrictEqual(loc(api.orderedLifts().map(w => w.id)), ['c','a','e','d','b']);
  ctx.NOW = '2026-12-30';           /* the last week of the block: nothing after it */
  assert.deepStrictEqual(loc(api.orderedLifts().map(w => w.id)), ['e','d','c','b','a']);
  ctx.NOW = '2026-12-01';           /* before the block starts: its first week counts as next */
  assert.deepStrictEqual(loc(api.orderedLifts().map(w => w.id)), ['c','a','b','e','d'], 'first week of an upcoming block, by date');
  ctx.S.plans[0].overrides['e2|2'] = { skip:true };
  ctx.NOW = '2026-12-15';
  assert.deepStrictEqual(loc(api.orderedLifts().map(w => w.id)), ['a','e','d','c','b'], 'a skipped day is not counted');
}

{ /* the estimated time on a lift card */
  ctx.S = fresh();
  const w = { type:'workout', items:[{ exId:'squat', rows:[{ sets:3, reps:5 }, { sets:2, reps:5, warm:true }] }] };
  assert.strictEqual(api.liftMinutes(w), 10, '3 working sets (7.5) and 2 warm-ups (2), nearest 5');
  assert.strictEqual(api.liftMinutes({ type:'primer', items:[{ exId:'squat', rows:[{ sets:3 }] }] }), 5, 'a primer counts 1 minute a set, never under 5');
  ctx.S.exercises.push({ id:'run1', name:'Run', eq:'cardio', m:{} });
  assert.strictEqual(api.liftMinutes({ type:'cardio', items:[{ exId:'run1', rows:[{ sets:4, min:4 }] }] }), 30, '4 x 4 min with rests: 28 to 30');
}

{ /* previews leave warm-ups out, except in a lift that is all warm-up */
  const it = (id, ...rows) => ({ exId:id, rows:rows.map(w => ({ sets:1, warm:w })) }), ids = l => loc(api.workOnly(l).map(x => x.exId + x.rows.length));
  assert.deepStrictEqual(ids([it('a', true), it('b', true, false), it('c', false)]), ['b1', 'c1']);
  assert.deepStrictEqual(ids([it('a', true), it('b', true)]), ['a1', 'b1']);
  assert.deepStrictEqual(ids([it('a'), it('b', false)]), ['a0', 'b1']);
}
console.log('presets ok');
/* what is on the bar at the end of a workout */
{
  const c2 = vm.createContext({ ACT:{}, document:{ addEventListener(){} } });
  vm.runInContext(fs.readFileSync('src/finish.js', 'utf8') + '\nthis.t = finTier;', c2);
  const load = (v, un = 'lb') => c2.t(v, un).load;
  assert.deepStrictEqual([0, 2499, 2500, 5000, 7500, 9999, 10000, 15000, 20000, 30000, 40000, 50000, 99999].map(v => load(v)), [95, 95, 135, 185, 225, 225, 275, 315, 405, 495, 585, 675, 675]);
  assert.deepStrictEqual([0, 1000, 3500, 7000, 23000].map(v => load(v, 'kg')), [40, 60, 100, 140, 300]);
  assert.strictEqual(c2.t(60000, 'lb').next, null); assert(c2.t(60000, 'lb').gold);
  console.log('finish bar ok');
}
