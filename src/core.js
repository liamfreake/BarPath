/* Pure calculations. No DOM, so it can be tested in Node. */
'use strict';

const MUSCLES = [
  ['chest','Chest'],['fdelt','Front delts'],['sdelt','Side delts'],['rdelt','Rear delts'],
  ['tri','Triceps'],['bi','Biceps'],['fore','Forearms'],['uback','Upper back'],['lats','Lats'],
  ['lback','Lower back'],['abs','Abs'],['glute','Glutes'],['abduct','Abductors'],['adduct','Adductors'],['quad','Quads'],['ham','Hamstrings'],['calf','Calves']
];

/* id, name, equipment, {muscle: how hard one set taxes it, 0 to 1}, uses bodyweight */
const SEED = [
  ['squat','Back squat','barbell',{quad:1,glute:.75,lback:.5,abs:.25,ham:.25}],
  ['fsquat','Front squat','barbell',{quad:1,glute:.5,uback:.25,abs:.5,lback:.25}],
  ['pausesquat','Paused squat','barbell',{quad:1,glute:.75,lback:.5,abs:.25,ham:.25}],
  ['hacksquat','Hack squat','machine',{quad:1,glute:.5}],
  ['legpress','Leg press','machine',{quad:1,glute:.5,ham:.25}],
  ['bss','Bulgarian split squat','dumbbell',{quad:1,glute:.75,ham:.25}],
  ['lunge','Walking lunge','dumbbell',{quad:.75,glute:1,ham:.25}],
  ['legext','Leg extension','machine',{quad:1}],
  ['hipabd','Hip abduction machine','machine',{abduct:1,glute:.5}],
  ['hipadd','Hip adduction machine','machine',{adduct:1}],
  ['deadlift','Deadlift','barbell',{glute:1,ham:.75,lback:1,quad:.5,uback:.5,lats:.25,fore:.5}],
  ['sumo','Sumo deadlift','barbell',{glute:1,quad:.75,ham:.5,lback:.75,uback:.5,fore:.5}],
  ['rdl','Romanian deadlift','barbell',{ham:1,glute:.75,lback:.75,fore:.25}],
  ['hipthrust','Hip thrust','barbell',{glute:1,ham:.25}],
  ['legcurl','Seated leg curl','machine',{ham:1}],
  ['lyingcurl','Lying leg curl','machine',{ham:1,calf:.25}],
  ['backext','Back extension','bodyweight',{lback:1,glute:.5,ham:.5}],
  ['calfraise','Standing calf raise','machine',{calf:1}],
  ['seatcalf','Seated calf raise','machine',{calf:1}],
  ['bench','Bench press','barbell',{chest:1,tri:.5,fdelt:.5}],
  ['pausebench','Paused bench press','barbell',{chest:1,tri:.5,fdelt:.5}],
  ['cgbench','Close-grip bench press','barbell',{tri:1,chest:.75,fdelt:.5}],
  ['incline','Incline bench press','barbell',{chest:.75,fdelt:.75,tri:.5}],
  ['dbbench','Dumbbell bench press','dumbbell',{chest:1,tri:.5,fdelt:.5}],
  ['dbincline','Incline dumbbell press','dumbbell',{chest:.75,fdelt:.75,tri:.5}],
  ['machpress','Chest press machine','machine',{chest:1,tri:.5,fdelt:.25}],
  ['fly','Cable fly','cable',{chest:1,fdelt:.25}],
  ['pecdeck','Pec deck','machine',{chest:1}],
  ['dip','Dip','bodyweight',{chest:.75,tri:.75,fdelt:.5},true],
  ['ohp','Overhead press','barbell',{fdelt:1,tri:.5,sdelt:.5,abs:.25,uback:.25}],
  ['dbohp','Dumbbell shoulder press','dumbbell',{fdelt:1,sdelt:.5,tri:.5}],
  ['latraise','Lateral raise','dumbbell',{sdelt:1}],
  ['cablelat','Cable lateral raise','cable',{sdelt:1}],
  ['reardelt','Reverse fly','machine',{rdelt:1,uback:.5}],
  ['facepull','Face pull','cable',{rdelt:1,uback:.5,sdelt:.25}],
  ['row','Barbell row','barbell',{uback:1,lats:.75,rdelt:.5,bi:.5,lback:.5,fore:.25}],
  ['dbrow','Dumbbell row','dumbbell',{lats:1,uback:.75,bi:.5,rdelt:.25,fore:.25}],
  ['cablerow','Seated cable row','cable',{uback:1,lats:.75,bi:.5,rdelt:.25}],
  ['chestrow','Chest-supported row','machine',{uback:1,lats:.5,rdelt:.5,bi:.5}],
  ['pullup','Pull-up','bodyweight',{lats:1,bi:.5,uback:.5,fore:.25,abs:.25},true],
  ['chinup','Chin-up','bodyweight',{lats:1,bi:.75,uback:.5,fore:.25},true],
  ['pulldown','Lat pulldown','cable',{lats:1,bi:.5,uback:.5}],
  ['shrug','Shrug','dumbbell',{uback:1,fore:.5}],
  ['bbcurl','Barbell curl','barbell',{bi:1,fore:.5}],
  ['dbcurl','Dumbbell curl','dumbbell',{bi:1,fore:.25}],
  ['hammer','Hammer curl','dumbbell',{bi:.75,fore:.75}],
  ['preacher','Preacher curl','machine',{bi:1,fore:.25}],
  ['pushdown','Triceps pushdown','cable',{tri:1}],
  ['ohext','Overhead triceps extension','cable',{tri:1}],
  ['skull','Skull crusher','barbell',{tri:1}],
  ['wristcurl','Wrist curl','dumbbell',{fore:1}],
  ['cablecrunch','Cable crunch','cable',{abs:1}],
  ['legraise','Hanging leg raise','bodyweight',{abs:1,fore:.25}],
  ['abwheel','Ab wheel','bodyweight',{abs:1,lats:.25}],
  ['pclean','Power clean','barbell',{glute:.75,quad:.75,ham:.5,uback:.75,lback:.5,calf:.25,fore:.25}],
  ['hclean','Hang power clean','barbell',{glute:.75,quad:.5,ham:.5,uback:.75,lback:.5,fore:.25}],
  ['psnatch','Power snatch','barbell',{glute:.75,quad:.75,ham:.5,uback:.75,sdelt:.5,lback:.5}],
  ['pushpress','Push press','barbell',{fdelt:1,tri:.5,sdelt:.5,quad:.25,glute:.25}],
  ['jumpsquat','Jump squat','barbell',{quad:1,glute:.75,calf:.5}],
  ['tbjump','Trap bar jump','barbell',{quad:1,glute:.75,calf:.5,uback:.25}],
  ['run','Running','cardio',{}],
  ['walk','Walking','cardio',{}],
  ['bike','Stationary bike','cardio',{}],
  ['rower','Rowing machine','cardio',{}],
  ['stairs','Stair climber','cardio',{}],
  ['elliptical','Elliptical','cardio',{}]
];

const INC = { lb:{barbell:5,dumbbell:5,machine:5,cable:5,bodyweight:5,timed:5},
              kg:{barbell:2.5,dumbbell:2,machine:2.5,cable:2.5,bodyweight:2.5,timed:2.5} };

/* Share of 1RM by reps to failure (reps done + reps left in the tank). */
const PCT = [[1,100],[1.5,97.8],[2,95.5],[2.5,93.9],[3,92.2],[3.5,90.7],[4,89.2],[4.5,87.8],[5,86.3],[5.5,85],
  [6,83.7],[6.5,82.4],[7,81.1],[7.5,79.9],[8,78.6],[8.5,77.4],[9,76.2],[9.5,75.1],[10,73.9],[10.5,72.3],[11,70.7],[11.5,69.4],[12,68]];

function pctFor(rtf){
  if (rtf <= 1) return 1;
  if (rtf >= 12) return Math.max(40, 68 - 1.9 * (rtf - 12)) / 100;
  for (let i = 1; i < PCT.length; i++){
    if (rtf <= PCT[i][0]){
      const [a,pa] = PCT[i-1], [b,pb] = PCT[i];
      return (pa + (pb - pa) * (rtf - a) / (b - a)) / 100;
    }
  }
  return .68;
}

const SENS = {
  steady: { label:'Steady', raise:.015, gain:.75, jump:.05, warm:.06, drop:.05, need:3 }
};

function loadOf(ex, set){ return (+set.w || 0) + (ex.bw ? (+set.bw || 0) : 0); }

function estimate(ex, set){
  if (ex.eq === 'timed') return null;                 /* seconds held say nothing about a one-rep max */
  const reps = +set.r, load = loadOf(ex, set);
  if (!set.done || !(reps >= 1) || !(load > 0)) return null;
  const rpe = set.rpe == null || set.rpe === '' ? 10 : +set.rpe;
  const rtf = reps + (10 - rpe);
  if (rtf > 15) return null;               /* too far from a max to say anything */
  return load / pctFor(rtf);
}

/* Replays every session in order and returns the current max for one exercise. */
function maxHistory(ex, sessions, manual, sensKey, activeId){
  const c = SENS.steady;
  const events = [];
  sessions.forEach(s => {
    if (s.type === 'primer' || s.type === 'mobility') return;
    const sets = [];
    s.items.forEach(it => { if (it.exId === ex.id) it.sets.forEach(x => sets.push(x)); });
    if (sets.some(x => x.done)) events.push({ t:s.start, s, sets });
  });
  (manual || []).filter(m => m.exId === ex.id).forEach(m => events.push({ t:m.date, manual:m.value }));
  events.sort((a,b) => a.t - b.t);

  let cur = null, lows = [];
  const points = [];
  for (const ev of events){
    if (ev.manual != null){ cur = ev.manual; lows = []; points.push({t:ev.t, max:cur, manual:true}); continue; }
    const work = [], other = [];
    ev.sets.forEach(x => {
      const e = estimate(ex, x);
      if (e == null) return;
      const noRpe = x.rpe == null || x.rpe === '';
      if (!x.warm && !noRpe && +x.rpe >= 6.5) work.push(e);
      else other.push({ e, warm: x.warm || (!noRpe && +x.rpe < 6.5) });
    });
    if (!work.length && !other.length) continue;
    const best = Math.max(...work, ...other.map(o => o.e));
    const note = [];
    if (cur == null){
      cur = work.length ? Math.max(...work) : best;
    } else {
      const start = cur;
      /* A set a little above the max moves it most of the way there; a big jump (5% or more past the line) moves it all the way.
         There is no cap: a typo is fixed by fixing the set, since the max is replayed from history every time. */
      const pull = (e, need) => { const over = e / cur - 1 - need; return over > 0 ? c.gain + (1 - c.gain) * Math.min(1, over / c.jump) : 0; };
      work.forEach(e => { const g = pull(e, c.raise); if (g) cur += (e - cur) * g; });
      other.forEach(o => { const g = pull(o.e, o.warm ? c.warm : c.raise); if (g) cur += (o.e - cur) * g; });
      if (cur > start) note.push('up');
      /* Lowering needs real working sets, and never happens on a deload. */
      const enough = work.length >= (ev.s.id === activeId ? 2 : 1);
      if (enough && !ev.s.deload){
        const top = Math.max(...work);
        if (top < start * (1 - c.drop) && cur <= start){
          lows.push(top);
          if (lows.length >= c.need){
            cur -= (cur - Math.max(...lows.slice(-c.need))) * .5;
            lows = []; note.push('down');
          }
        } else lows = [];
      }
    }
    points.push({ t:ev.t, max:cur, best, sid:ev.s.id, change:note[0] || null });
  }
  return { max:cur, points, lowStreak:lows.length, need:c.need };
}

/* What each finished set did to the estimated max: the max with the sets up to and including it, less the max just before it.
   Sessions are replayed in order, one set at a time within a session. Every set of the session that gives a lift its first max gets null. */
function setEffects(ex, sessions, manual, activeId, only){          /* `only`: the sessions wanted, to save working out years of them */
  const own = sessions.filter(s => s.type !== 'primer' && s.type !== 'mobility' && s.items.some(it => it.exId === ex.id && it.sets.some(x => x.done)))
    .sort((a, b) => a.start - b.start);
  const out = new Map();
  own.forEach((s, k) => {
    if (only && !only.has(s)) return;
    const earlier = own.slice(0, k), man = (manual || []).filter(m => m.exId === ex.id && m.date <= s.start);
    const sets = s.items.filter(it => it.exId === ex.id).flatMap(it => it.sets).filter(x => x.done);
    const upTo = n => {
      let c = 0;
      const cut = { ...s, items:s.items.map(it => it.exId !== ex.id ? it : { ...it, sets:it.sets.map(x => x.done && c++ < n ? x : { ...x, done:false }) }) };
      return maxHistory(ex, [...earlier, cut], man, 'steady', activeId).max;
    };
    let before = upTo(0);
    if (before == null){ const first = upTo(sets.length) != null; sets.forEach(x => out.set(x, first ? null : 0)); return; }     /* the session that sets the first max */
    sets.forEach((x, i) => { const after = upTo(i + 1); out.set(x, after - before); before = after; });
  });
  return out;
}

function roundTo(x, inc){ return Math.round(x / inc) * inc; }
function clean(x){ return Math.round(x * 100) / 100; }

/* Weight to put on for a prescription. Returns null when it can't be worked out. */
function prescribe(ex, t, max, bw, inc){
  if (!t) return null;
  const val = +t.val;
  if (t.mode === 'wt') return isFinite(val) && t.val !== '' ? val : null;
  let load;
  if (t.mode === 'speed' && t.load > 0) load = t.load;          /* worked out from your own bar speeds */
  else if (!max || !(val > 0)) return null;
  else if (t.mode === 'pct' || t.mode === 'speed') load = max * val / 100;
  else if (t.mode === 'rpe') { if (!(+t.reps >= 1)) return null; const reps = +t.repsHi > +t.reps ? (+t.aim || Math.round((+t.reps + +t.repsHi) / 2)) : +t.reps; load = max * pctFor(reps + (10 - val)); }   /* a range aims at what you usually do in it, else its middle */
  else return null;
  const added = ex.bw ? load - (bw || 0) : load;
  return clean(Math.max(0, roundTo(added, inc)));
}

/* Reps, effort and bar speed to assume for a set that is ticked done with those boxes empty: what the plan prescribed.
   A rep range takes the reps you usually do in it (`aim`), else its middle, the same reps its weight was worked out for. */
function assumedFill(t, warm){
  t = t || {};
  const out = {}, low = +t.reps, high = +t.repsHi;
  if (low >= 1) out.r = high > low ? (+t.aim || Math.round((low + high) / 2)) : low;
  if (t.mode === 'rpe' && t.val !== '' && t.val != null && isFinite(+t.val)) out.rpe = +t.val;
  if (t.mode === 'speed' && !warm) out.v = +t.speed || .75;
  return out;
}

/* The load that should move at `target` m/s, going by the bar speeds you have logged. Null until there are any. */
function speedLoad(ex, sessions, target){
  const pts = [];
  sessions.slice(-12).forEach(s => s.items.forEach(it => { if (it.exId === ex.id) it.sets.forEach(x => {
    const v = +x.v, load = loadOf(ex, x);
    if (x.done && !x.warm && v > 0 && load > 0) pts.push([load, v]);
  }); }));
  if (!pts.length) return null;
  const loads = pts.map(p => p[0]), low = Math.min(...loads), high = Math.max(...loads);
  if (high > low){
    const n = pts.length, mx = loads.reduce((a, b) => a + b, 0) / n, mv = pts.reduce((a, p) => a + p[1], 0) / n;
    const slope = pts.reduce((a, p) => a + (p[0] - mx) * (p[1] - mv), 0) / pts.reduce((a, p) => a + (p[0] - mx) ** 2, 0);
    if (slope < 0) return Math.min(high * 1.15, Math.max(low * .8, mx + (target - mv) / slope));
  }
  const [load, v] = pts[pts.length - 1];
  return v < target ? load * .95 : load;
}

/* How much of a full hard set this was, by effort. */
function effort(set){
  if (set.warm) return 0;
  if (set.rpe == null || set.rpe === '') return .7;
  const r = +set.rpe;
  const k = [[4,0],[5,.3],[6,.5],[7,.7],[8,.85],[9,1],[10,1]];
  if (r <= 4) return 0;
  for (let i = 1; i < k.length; i++) if (r <= k[i][0]) {
    return k[i-1][1] + (k[i][1] - k[i-1][1]) * (r - k[i-1][0]) / (k[i][0] - k[i-1][0]);
  }
  return 1;
}

/* The kind of movement an exercise is, read from the muscles it works, so an exercise you add yourself is sorted too.
   One muscle doing nearly all the work is isolation; a squat is led by the quads, a hinge by the hips and back. */
const MOVES = ['Push', 'Pull', 'Squat', 'Hinge', 'Isolation', 'Core', 'Cardio', 'Other'];
function moveType(ex){
  if (!ex) return 'Other';
  if (ex.eq === 'cardio') return 'Cardio';
  const m = ex.m || {}, v = k => +m[k] || 0, top = Object.keys(m).reduce((a, k) => v(k) > v(a) ? k : a, ''), two = ks => ks.filter(k => v(k) >= .5).length > 1;
  if (!v(top)) return 'Other';
  if (top === 'abs') return 'Core';
  if (['quad', 'glute', 'ham', 'lback'].includes(top)){
    if (top === 'lback' || (v('ham') >= .5 && v('lback') >= .5) || (v('glute') >= .5 && v('quad') < .5)) return 'Hinge';
    return v('quad') >= .5 && v('glute') >= .5 ? 'Squat' : 'Isolation';
  }
  if (['chest', 'fdelt', 'tri'].includes(top)) return two(['chest', 'fdelt', 'sdelt', 'tri']) ? 'Push' : 'Isolation';
  if (['lats', 'uback', 'bi'].includes(top)) return two(['lats', 'uback', 'rdelt', 'bi']) ? 'Pull' : 'Isolation';
  return 'Isolation';
}
function muscleScores(exById, sessions, from, to){
  const total = {}, by = {};
  MUSCLES.forEach(([k]) => { total[k] = 0; by[k] = {}; });
  sessions.forEach(s => {
    if (s.type === 'primer' || s.type === 'mobility' || s.start < from || s.start > to) return;
    s.items.forEach(it => {
      const ex = exById[it.exId]; if (!ex) return;
      it.sets.forEach(x => {
        if (!x.done || !(+x.r >= 1)) return;
        const e = effort(x);
        for (const k in ex.m){
          if (!(k in total)) continue;
          const v = e * ex.m[k];
          total[k] += v;
          if (v > 0) by[k][it.exId] = (by[k][it.exId] || 0) + v;
        }
      });
    });
  });
  return { total, by };
}

function platesFor(weight, bar, unit){
  const avail = unit === 'kg' ? [25,20,15,10,5,2.5,1.25] : [45,35,25,10,5,2.5];
  let side = (weight - bar) / 2;
  if (side < 0) return null;
  const out = [];
  for (const p of avail) while (side >= p - 1e-9){ out.push(p); side -= p; }
  return { plates: out, short: clean(side * 2) };
}

/* ---- two devices: merging what each has changed ---- */
/* Items new on either side are kept. Items one side has deleted (they were there at the last sync) are dropped. Items on both sides take the newer side's copy. */
function mergeList(a, b, base, key, remoteNewer){
  const ka = new Map(a.map(x => [key(x), x])), kb = new Map(b.map(x => [key(x), x])), had = new Set(base || []), out = [];
  ka.forEach((x, k) => { if (kb.has(k)) out.push(remoteNewer ? kb.get(k) : x); else if (!had.has(k)) out.push(x); });
  kb.forEach((y, k) => { if (!ka.has(k) && !had.has(k)) out.push(y); });
  return out;
}
const LISTS = { exercises:x => x.id, workouts:x => x.id, plans:x => x.id, sessions:x => x.id, body:x => x.id, maxes:x => x.exId + '|' + x.date, analyses:x => x.id };
const syncBase = state => Object.fromEntries(Object.entries(LISTS).map(([n, key]) => [n, (state[n] || []).map(key)]));
function mergeStates(local, remote, base){
  const remoteNewer = (remote.modified || 0) > (local.modified || 0), win = remoteNewer ? remote : local, out = { ...win, settings:{ ...win.settings } };
  Object.entries(LISTS).forEach(([n, key]) => { out[n] = mergeList(local[n] || [], remote[n] || [], base && base[n], key, remoteNewer); });
  out.sessions.sort((x, y) => x.start - y.start);
  out.settings.lockMin = local.settings.lockMin;
  out.active = local.active || null;
  out.modified = Math.max(local.modified || 0, remote.modified || 0);
  return out;
}

/* How long to rest after a set, in seconds. Growth stops gaining from rest past about 90 s; heavy and fast sets need nearer 3 minutes to
   keep their weight or speed (Singer et al. 2024 for growth). A time set on the exercise wins. */
function restSeconds(ex, x, power){
  if (+ex.rest > 0) return +ex.rest;
  if (ex.eq === 'cardio') return 0;
  if (x.warm || ex.eq === 'timed') return 60;
  if (power) return 180;
  if (['Isolation', 'Core', 'Other'].includes(moveType(ex))) return 90;
  return (+x.r >= 1 && +x.r <= 6) || +x.rpe >= 9 ? 180 : 120;
}
/* The plates for one side of the bar, heaviest first, and the weight they really make (never above what was asked). */
const PLATES = { lb:[45, 35, 25, 10, 5, 2.5], kg:[25, 20, 15, 10, 5, 2.5, 1.25] };
function plateSplit(total, bar, unit){
  let left = (total - bar) / 2 + 1e-6; const side = [];
  if (left < 0) return { side, total:bar, exact:false };
  PLATES[unit].forEach(p => { while (left >= p){ side.push(p); left -= p; } });
  const made = clean(bar + 2 * side.reduce((a, b) => a + b, 0));
  return { side, total:made, exact:Math.abs(made - total) < .01 };
}
/* Warm-up sets that climb to a working weight: few reps, so they prepare without tiring. */
function warmupSets(ex, w, bar, inc){
  if (!(w > 0) || ex.bw || ex.eq === 'timed' || ex.eq === 'cardio' || ex.eq === 'bodyweight') return [];
  const floor = ex.eq === 'barbell' ? bar : 0, small = ['Isolation', 'Core', 'Other'].includes(moveType(ex));
  const steps = small ? [[.6, 6]] : floor && w >= floor * 2.2 ? [[0, 8], [.5, 5], [.7, 3], [.85, 1]] : [[.5, 5], [.75, 3]], out = [];
  steps.forEach(([p, r]) => { const v = clean(Math.max(floor, roundTo(w * p, inc))); if (v > 0 && v < w && (!out.length || v > out[out.length - 1].w)) out.push({ w:v, r }); });
  return out;
}
/* Workouts, minutes, working sets and volume between two times. */
function periodStats(exById, sessions, from, to){
  const list = sessions.filter(s => s.start >= from && s.start < to);
  return { list, n:list.length, min:Math.round(list.reduce((a, s) => a + Math.max(0, (s.end || s.start) - s.start), 0) / 60000),
    sets:list.reduce((a, s) => a + s.items.reduce((b, it) => b + it.sets.filter(x => x.done && !x.warm).length, 0), 0), vol:list.reduce((a, s) => a + sessionVolume(exById, s), 0) };
}
/* Every logged set as a spreadsheet. A name that starts like a formula is kept as text. */
function csvText(exById, sessions, unit){
  const cell = v => { let t = v == null ? '' : String(v); if (typeof v === 'string' && /^[=+\-@\t\r]/.test(t)) t = "'" + t; return /[",\n\r]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t; };
  const two = n => String(n).padStart(2, '0'), rows = [['Date', 'Start', 'Minutes', 'Workout', 'Exercise', 'Set', 'Kind', `Weight (${unit})`, 'Reps', 'Seconds', 'RPE', 'Bar speed (m/s)', 'Cardio minutes', 'Distance']];
  [...sessions].sort((a, b) => a.start - b.start).forEach(s => {
    const d = new Date(s.start), at = [`${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`, `${two(d.getHours())}:${two(d.getMinutes())}`, Math.max(0, Math.round(((s.end || s.start) - s.start) / 60000)), s.name || 'Workout'];
    s.items.forEach(it => { const ex = exById[it.exId] || { name:'Removed exercise' }; it.sets.filter(x => x.done).forEach((x, k) => rows.push([...at, ex.name, k + 1, x.warm ? 'Warm-up' : 'Working', x.w, ex.eq === 'timed' ? '' : x.r, ex.eq === 'timed' ? x.r : '', x.rpe, x.v, x.min, x.dist])); });
  });
  return '\ufeff' + rows.map(r => r.map(cell).join(',')).join('\r\n') + '\r\n';
}

if (typeof module !== 'undefined') module.exports = { mergeStates, mergeList, syncBase, MUSCLES, SEED, MOVES, moveType, loadOf, restSeconds, plateSplit, warmupSets, periodStats, csvText, INC, SENS, pctFor, estimate, maxHistory, setEffects, prescribe, speedLoad, assumedFill, effort, muscleScores, platesFor };
