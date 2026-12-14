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
assert.strictEqual(show(s.moveItem(mk(), 2, -1)), 'x b +a y');
assert.strictEqual(show(s.moveItem(mk(), 1, -1)), 'a +b x y');
assert.strictEqual(show(s.moveItem(mk(), 0, 1)), 'a +b x y');
assert.strictEqual(show(s.moveItem(mk(), 3, -1)), 'x y a +b');
{
  let k = 0; const id = () => 'new' + (++k);
  const fresh = () => ({ workouts:[{ id:'w', name:'Lower', type:'workout', items:[{exId:'squat'},{exId:'rdl', ss:true},{exId:'calf'}] }],
    plans:[{ start:'2026-12-14', blocks:[{id:'b', weeks:3, emph:['Power'], note:''}], overrides:{}, entries:[{id:'e', workoutId:'w', blockId:'b', offset:0, repeat:'weekly'}] }] });
  const on = (st, d) => s.occurrences(st.plans[0], d, d).filter(o => !(o.override && o.override.skip)).map(o => s.itemsOn(st, o).map(i => i.exId).join(','));
  let st = fresh(); s.moveExercise(st, st.plans[0], {entryId:'e', n:0}, 0, {date:'2026-12-16'}, 'one', id);
  assert.deepStrictEqual([on(st,'2026-12-14'), on(st,'2026-12-16'), on(st,'2026-12-21')], [['rdl,calf'], ['squat'], ['squat,rdl,calf']]);
  assert.strictEqual(st.plans[0].overrides['e|0'].items[0].ss, false, 'superset partner stands alone');
  st = fresh(); s.moveExercise(st, st.plans[0], {entryId:'e', n:1}, 2, {date:'2026-12-25'}, 'all', id);
  assert.deepStrictEqual([on(st,'2026-12-14'), on(st,'2026-12-18'), on(st,'2026-12-21'), on(st,'2026-12-25'), on(st,'2027-01-01')], [['squat,rdl,calf'], [], ['squat,rdl'], ['calf'], ['calf']]);
  assert.strictEqual(st.workouts[0].items.length, 3, 'saved workout untouched');
  s.moveExercise(st, st.plans[0], {entryId:st.plans[0].entries[1].id, n:1}, 0, {date:'2026-12-21'}, 'all', id);
  assert.deepStrictEqual([on(st,'2026-12-21'), on(st,'2026-12-25'), on(st,'2027-01-01')], [['squat,rdl,calf'], [], []]);
  assert.strictEqual(st.plans[0].entries.length, 1, 'emptied day is removed');
  st = fresh(); s.moveWorkout(st, st.plans[0], {entryId:'e', n:0}, '2026-12-15', 'one');
  assert.deepStrictEqual([on(st,'2026-12-14').length, on(st,'2026-12-15').length, on(st,'2026-12-21').length], [0,1,1]);
  s.moveWorkout(st, st.plans[0], {entryId:'e', n:1}, '2026-12-24', 'all');
  assert.deepStrictEqual([on(st,'2026-12-15').length, on(st,'2026-12-17').length, on(st,'2026-12-24').length, on(st,'2026-12-31').length], [1,0,1,1]);
  assert.strictEqual(s.blockTitle(st.plans[0].blocks[0], 0), 'Power');
  /* moving from week 2 leaves week 1 exactly as it was */
  st = fresh(); s.moveExercise(st, st.plans[0], {entryId:'e', n:1}, 0, {date:'2026-12-23'}, 'all', id);
  assert.deepStrictEqual([on(st,'2026-12-14'), on(st,'2026-12-16'), on(st,'2026-12-23'), on(st,'2026-12-30')], [['squat,rdl,calf'], [], ['squat'], ['squat']]);
  st = fresh(); s.moveWorkout(st, st.plans[0], {entryId:'e', n:1}, '2026-12-23', 'all');
  assert.deepStrictEqual([on(st,'2026-12-14').length, on(st,'2026-12-16').length, on(st,'2026-12-21').length, on(st,'2026-12-23').length, on(st,'2026-12-30').length], [1,0,0,1,1]);
  st = fresh(); st.workouts[0].items = [{exId:'squat'}]; s.moveExercise(st, st.plans[0], {entryId:'e', n:1}, 0, {date:'2026-12-22'}, 'all', id);
  assert.deepStrictEqual([on(st,'2026-12-14'), on(st,'2026-12-21'), on(st,'2026-12-22'), on(st,'2026-12-29')], [['squat'], [], ['squat'], ['squat']]);
  assert.strictEqual(st.plans[0].entries.length, 2, 'week 1 keeps the old entry');
}
console.log('schedule ok');
