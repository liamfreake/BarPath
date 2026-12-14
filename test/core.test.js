const assert = require('assert');
const c = require('../src/core.js');
const ex = { id:'squat', m:{quad:1,glute:.75} };
let n = 0;
const sess = (sets, extra) => ({ id:'s'+(++n), start:n, items:[{exId:'squat', sets}], ...extra });
const s = (w,r,rpe,warm) => ({ w, r, rpe, warm:!!warm, done:true });
const max = (list, sens='balanced') => c.maxHistory(ex, list, [], sens).max;

assert(Math.abs(c.estimate(ex, s(300,1,10)) - 300) < 1e-9);
const base = sess([s(315,5,8)]);                       // about 388
const m0 = max([base]);
assert(Math.abs(m0 - 315/.811) < .01);
assert.strictEqual(max([base, sess([s(135,5,5,true), s(225,3,null,true)])]), m0, 'warm-ups never lower');
assert.strictEqual(max([base, sess([s(285,5,8), s(285,5,8)])]), m0, 'one bad day holds');
assert(max([base, sess([s(285,5,8)]), sess([s(285,5,8)])]) < m0, 'two bad days lower');
assert.strictEqual(max([base, sess([s(285,5,8)]), sess([s(285,5,8)])], 'steady'), m0);
assert(max([base, sess([s(285,5,8)])], 'responsive') < m0);
assert.strictEqual(max([base, sess([s(285,5,8)],{deload:true}), sess([s(285,5,8)],{deload:true})]), m0);
assert(max([base, sess([s(330,5,8)])]) > m0, 'raises');
assert(max([base, sess([s(315,5,5,true)])]) > m0, 'an easy warm-up can raise');
assert(max([base, sess([s(3150,5,8)])]) <= m0*1.1 + 1e-9, 'typo capped');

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
