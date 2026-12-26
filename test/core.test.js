const assert = require('assert');
const c = require('../src/core.js');
const ex = { id:'squat', m:{quad:1,glute:.75} };
let n = 0;
const sess = (sets, extra) => ({ id:'s'+(++n), start:n, items:[{exId:'squat', sets}], ...extra });
const s = (w,r,rpe,warm) => ({ w, r, rpe, warm:!!warm, done:true });
const max = list => c.maxHistory(ex, list, [], 'steady').max;

assert(Math.abs(c.estimate(ex, s(300,1,10)) - 300) < 1e-9);
const base = sess([s(315,5,8)]);                       // about 388
const m0 = max([base]);
assert(Math.abs(m0 - 315/.811) < .01);
assert.strictEqual(max([base, sess([s(135,5,5,true), s(225,3,null,true)])]), m0, 'warm-ups never lower');
assert.strictEqual(max([base, sess([s(285,5,8), s(285,5,8)])]), m0, 'one bad day holds');
assert.strictEqual(max([base, sess([s(285,5,8)]), sess([s(285,5,8)])]), m0, 'two bad days still hold');
assert(max([base, sess([s(285,5,8)]), sess([s(285,5,8)]), sess([s(285,5,8)])]) < m0, 'three bad days in a row lower it');
assert.strictEqual(max([base, sess([s(285,5,8)],{deload:true}), sess([s(285,5,8)],{deload:true})]), m0);
assert(max([base, sess([s(330,5,8)])]) > m0, 'raises');
assert(max([base, sess([s(315,5,5,true)])]) > m0, 'an easy warm-up can raise');
{ const big = c.estimate(ex, s(365,5,8));             // a 50 lb jump: about 450 against 388
  assert(Math.abs(max([base, sess([s(365,5,8)])]) - big) < 1e-9, 'a big jump is taken in full, no cap'); }
{ const near = c.estimate(ex, s(325,5,8)), got = max([base, sess([s(325,5,8)])]);   // just past the line: most of the way, not all
  assert(got > m0 && got < near, 'a small step moves it most of the way'); }

assert.strictEqual(c.prescribe(ex, {mode:'pct', val:80, reps:5}, 400, 0, 5), 320);
assert.strictEqual(c.prescribe(ex, {mode:'rpe', val:8, reps:5}, 400, 0, 5), 325);
assert.strictEqual(c.prescribe({bw:true}, {mode:'pct', val:80, reps:5}, 250, 180, 5), 20);
assert.strictEqual(c.prescribe(ex, {mode:'rpe', val:8, reps:5}, null, 0, 5), null);
const sc = c.muscleScores({squat:ex}, [sess([s(300,5,9), s(300,5,8), s(135,5,5,true)])], 0, 1e12);
assert(Math.abs(sc.total.quad - 1.85) < 1e-9 && Math.abs(sc.total.glute - 1.3875) < 1e-9);
assert.deepStrictEqual(c.platesFor(315,45,'lb').plates, [45,45,45]);
assert.strictEqual(max([base, sess([s(400,5,8)], {type:'primer'})]), m0, 'primers never move the max');
assert.strictEqual(c.muscleScores({squat:ex}, [sess([s(300,5,9)], {type:'primer'})], 0, 1e12).total.quad, 0);
assert(c.prescribe(ex, {mode:'rpe', val:8, reps:5, repsHi:10, aim:10}, 400, 0, 5) < c.prescribe(ex, {mode:'rpe', val:8, reps:5, repsHi:10, aim:5}, 400, 0, 5));
console.log('core ok');

{ /* bar speed: a starting percentage until you log speeds, then your own line */
  const assert = require('assert'), c = require('../src/core.js');
  const ex = { id:'pc', eq:'barbell' }, t = { mode:'speed', val:60, speed:.75, reps:3 };
  assert.strictEqual(c.prescribe(ex, t, 200, 0, 5), 120);
  const day = sets => [{ items:[{ exId:'pc', sets:sets.map(([w, v]) => ({ w, v, r:3, done:true })) }] }];
  assert.strictEqual(c.speedLoad(ex, day([]), .75), null);
  assert.strictEqual(Math.round(c.speedLoad(ex, day([[100, 1.0], [140, .8]]), .75)), 150);
  assert.strictEqual(c.speedLoad(ex, day([[140, .6]]), .75), 133, 'too slow, so lighter');
  assert.strictEqual(c.speedLoad(ex, day([[140, .9]]), .75), 140);
  assert.strictEqual(c.prescribe(ex, { ...t, load:133 }, null, 0, 5), 135);
  console.log('bar speed ok');
}

{
  /* two devices */
  const st = (extra, mod) => ({ settings:{ lockMin:5 }, exercises:[], workouts:[], plans:[], sessions:[], maxes:[], body:[], modified:mod, ...extra });
  const ses = (id, start) => ({ id, start, items:[] }), ids = l => l.map(x => x.id).sort().join();
  const base = c.syncBase(st({ sessions:[ses('a', 1), ses('b', 2)], plans:[{ id:'p', name:'old' }] }, 1));
  const phone = st({ sessions:[ses('a', 1), ses('b', 2), ses('c', 3)], plans:[{ id:'p', name:'old' }] }, 5);
  const laptop = st({ sessions:[ses('a', 1), ses('d', 4)], plans:[{ id:'p', name:'new' }, { id:'q', name:'extra' }], settings:{ lockMin:30 } }, 9);
  const m = c.mergeStates(phone, laptop, base);
  assert.strictEqual(ids(m.sessions), 'a,c,d', 'both new sessions kept, the one the laptop deleted is gone');
  assert.deepStrictEqual(m.plans.map(x => x.name).sort(), ['extra', 'new'], 'the newer copy wins');
  assert.strictEqual(m.settings.lockMin, 5, 'lock time stays per device');
  assert.strictEqual(m.modified, 9);
  assert.strictEqual(c.mergeStates(phone, phone, c.syncBase(phone)).sessions.length, 3, 'nothing changes when both agree');
  assert.strictEqual(ids(c.mergeStates(phone, laptop, null).sessions), 'a,b,c,d', 'first sync keeps everything');
  assert.strictEqual(c.mergeStates({ ...phone, active:{ id:'live' } }, laptop, base).active.id, 'live', 'a workout in progress stays here');
}

{ /* a set ticked done with empty boxes takes what was prescribed */
  const f = c.assumedFill;
  assert.deepStrictEqual(f({ reps:5, mode:'rpe', val:8 }), { r:5, rpe:8 });
  assert.deepStrictEqual(f({ reps:8, repsHi:12, mode:'rpe', val:8, valHi:10 }), { r:10, rpe:8 }, 'a range takes its middle, effort its low end');
  assert.deepStrictEqual(f({ reps:8, repsHi:12, mode:'rpe', val:8, aim:9 }), { r:9, rpe:8 }, 'or the reps you usually do');
  assert.deepStrictEqual(f({ reps:6, mode:'speed', val:60, speed:.75 }), { r:6, v:.75 });
  assert.deepStrictEqual(f({ reps:6, mode:'speed', val:60 }), { r:6, v:.75 }, 'no speed set means 0.75');
  assert.deepStrictEqual(f({ reps:6, mode:'speed', speed:.9 }, true), { r:6 }, 'no bar speed for a warm-up');
  assert.deepStrictEqual(f({ reps:5, mode:'pct', val:75 }), { r:5 }, 'nothing to assume for effort when the plan gave none');
  assert.deepStrictEqual(f({ reps:5, mode:'none', val:'' }), { r:5 });
  assert.deepStrictEqual(f(undefined), {});
}

{ // setEffects: each set's change to the max; the first max has none; sets that move nothing give 0
  const a = sess([s(315,5,8), s(200,5,6)]), b = sess([s(135,5,5,true), s(330,5,8), s(285,5,8)]);
  const fx = c.setEffects(ex, [b, a], [], null);
  assert.strictEqual(fx.get(a.items[0].sets[0]), null, 'first max');
  assert.strictEqual(fx.get(a.items[0].sets[1]), null, 'first session');
  assert.strictEqual(fx.get(b.items[0].sets[0]), 0, 'warm-up does nothing');
  assert(fx.get(b.items[0].sets[1]) > 0, 'heavier set raises');
  const total = [...b.items[0].sets].reduce((t, x) => t + fx.get(x), 0);
  assert(Math.abs(total - (max([a, b]) - max([a]))) < 1e-9, 'effects add up to the session change');
}
console.log('setEffects ok');
/* movement types come from the muscle ratings */
{
  const T = Object.fromEntries(c.SEED.map(([id, name, eq, m]) => [id, c.moveType({ id, name, eq, m })]));
  const want = { Squat:'squat fsquat legpress bss lunge jumpsquat', Hinge:'deadlift sumo rdl hipthrust backext pclean psnatch', Push:'bench cgbench incline dip ohp dbohp pushpress machpress', Pull:'row dbrow cablerow pullup pulldown', Isolation:'legext legcurl hipabd hipadd calfraise fly latraise bbcurl pushdown shrug wristcurl', Core:'cablecrunch legraise abwheel', Cardio:'run bike' };
  for (const k in want) want[k].split(' ').forEach(id => assert.strictEqual(T[id], k, id));
  assert.strictEqual(c.moveType({ eq:'timed', m:{} }), 'Other'); assert.strictEqual(c.moveType(null), 'Other');
  assert(c.SEED.every(([id]) => c.MOVES.includes(T[id])));
  console.log('moves ok');
}

/* rest, plates, warm-ups, totals and the spreadsheet */
{
  Object.assign(globalThis, c); const sessionVolume = globalThis.sessionVolume = require('../src/schedule.js').sessionVolume;
  const E = Object.fromEntries(c.SEED.map(([id, name, eq, m, bw]) => [id, { id, name, eq, m, bw:!!bw }])), R = (id, x, p) => c.restSeconds(E[id], x, p);
  assert.deepStrictEqual([R('squat', {r:5,rpe:8}), R('bench', {r:10,rpe:8}), R('bench', {r:10,rpe:9.5}), R('latraise', {r:12,rpe:9}), R('squat', {r:5,warm:true}), R('pclean', {r:3}, true), R('run', {})], [180,120,180,90,60,180,0]);
  assert.strictEqual(c.restSeconds({ ...E.squat, rest:240 }, {r:5,warm:true}), 240);
  assert.deepStrictEqual(c.plateSplit(260, 45, 'lb'), { side:[45,45,10,5,2.5], total:260, exact:true });
  assert.deepStrictEqual(c.plateSplit(45, 45, 'lb'), { side:[], total:45, exact:true });
  assert.deepStrictEqual(c.plateSplit(102.5, 20, 'kg'), { side:[25,15,1.25], total:102.5, exact:true });
  assert.deepStrictEqual(c.plateSplit(148, 45, 'lb'), { side:[45,5], total:145, exact:false }); assert.strictEqual(c.plateSplit(30, 45, 'lb').exact, false);
  const W = (id, w, bar = 45, inc = 5) => c.warmupSets(E[id], w, bar, inc).map(x => x.w + 'x' + x.r).join(' ');
  assert.strictEqual(W('squat', 260), '45x8 130x5 180x3 220x1'); assert.strictEqual(W('ohp', 80), '45x5 60x3'); assert.strictEqual(W('ohp', 45), '');
  assert.strictEqual(W('latraise', 25), '15x6'); assert.strictEqual(W('pullup', 25), ''); assert.strictEqual(W('legpress', 300), '150x5 225x3');
  const T = new Date(2026, 11, 5, 9, 30).getTime(), S = [{ start:T, end:T + 36e5, name:'=Day, "1"', items:[{ exId:'squat', sets:[{w:45,r:8,warm:true,done:true},{w:100,r:5,rpe:8,done:true},{w:100,r:5,done:false}] }] }];
  const p = c.periodStats(E, S, T - 1, T + 1); assert.deepStrictEqual([p.n, p.min, p.sets, p.vol], [1, 60, 1, sessionVolume(E, S[0])]); assert.strictEqual(c.periodStats(E, S, T + 1, T + 9).n, 0);
  const csv = c.csvText(E, S, 'lb').split('\r\n'); assert.strictEqual(csv.length, 4); assert.strictEqual(csv[2], `2026-12-05,09:30,60,"'=Day, ""1""",Back squat,2,Working,100,5,,8,,,`);
  console.log('tools ok');
}
