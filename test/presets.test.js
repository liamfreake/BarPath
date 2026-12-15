/* Presets and the Your lifts order. presets.js runs in the browser, so it is loaded here with a few stand-ins. */
const assert = require('assert'), fs = require('fs'), vm = require('vm');
const core = require('../src/core.js');
const ctx = { S:null, cache:null, save(){}, uid:(() => { let n = 0; return () => 'id' + (++n); })(), effortName:() => 'RPE', effortLabel:v => String(v), effortRange:r => String(r.val),
  esc:s => String(s), typeName:t => t, ACT:{}, sheet(){}, closeSheet(){}, render(){}, toast(){}, $(){ return { value:'' }; }, startSession(){}, Object, JSON, Math, Map, Set };
ctx.saved = () => ctx.S.workouts.filter(w => !w.planOnly);
ctx.exOf = id => ctx.S.exercises.find(e => e.id === id) || { id, name:'?', eq:'machine', m:{} };
ctx.isCardio = ex => ex.eq === 'cardio';
vm.createContext(ctx);
vm.runInContext(fs.readFileSync('src/presets.js', 'utf8') + '\nthis.api = { PRESETS, PRESET_EX, PRESET_CATS, presetLift, orderedLifts, liftFromSession, yourLifts };', ctx);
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
console.log('presets ok');
