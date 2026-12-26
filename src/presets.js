/* ---------- Train tab: your lifts, explore, and saving a finished lift as a preset ---------- */

/* Exercises the presets use that are not in the starting list. Added to the person's exercises when a preset is added. */
const PRESET_EX = {
  p_glutebridge:['Glute bridge','bodyweight',{glute:1,ham:.25},true],
  p_bwsquat:['Bodyweight squat','bodyweight',{quad:1,glute:.5},true],
  p_deadbug:['Dead bug','bodyweight',{abs:1}],
  p_birddog:['Bird dog','bodyweight',{abs:.5,lback:.5,glute:.25}],
  p_pullapart:['Band pull-apart','bodyweight',{rdelt:1,uback:.5}],
  p_pushup:['Push-up','bodyweight',{chest:1,tri:.5,fdelt:.5},true],
  p_pogo:['Pogo hop','bodyweight',{calf:1,quad:.25}],
  p_broadjump:['Broad jump','bodyweight',{quad:.5,glute:.75,ham:.5,calf:.5}],
  p_clappush:['Clap push-up','bodyweight',{chest:.75,tri:.5,fdelt:.5}],
  p_rope:['Jump rope','cardio',{}],
  p_catcow:['Cat-cow','bodyweight',{}],
  p_9090:['90/90 hip switch','bodyweight',{}],
  p_wgs:["World's greatest stretch (each side)",'bodyweight',{}],
  p_deepsq:['Deep squat hold (seconds)','bodyweight',{}],
  p_hipflex:['Half-kneeling hip flexor stretch (seconds each side)','bodyweight',{}],
  p_ankle:['Ankle rock (each side)','bodyweight',{}],
  p_throt:['Thoracic rotation (each side)','bodyweight',{}],
  p_wallslide:['Wall slide','bodyweight',{}],
  p_pecstretch:['Doorway pec stretch (seconds each side)','bodyweight',{}],
  p_armcircle:['Arm circles','bodyweight',{}],
  p_hamstretch:['Standing hamstring stretch (seconds each side)','bodyweight',{}],
  p_childs:["Child's pose (seconds)",'bodyweight',{}],
  p_airplane:['Hip airplane (each side)','bodyweight',{glute:.5,abduct:.5}],
  p_latbound:['Lateral bound, stick the landing (each side)','bodyweight',{glute:.75,quad:.5,abduct:.5,calf:.5}],
  p_slhop:['Single-leg forward hop, stick the landing (each side)','bodyweight',{glute:.5,quad:.75,calf:.75,ham:.25}],
  p_splithold:['Split squat hold, back foot on box (each side)','timed',{quad:1,glute:.75}],
  p_slrdl:['Single-leg dumbbell Romanian deadlift (each side)','dumbbell',{ham:1,glute:.75,lback:.5,fore:.25}],
  p_hkpress:['Half-kneeling dumbbell press (each side)','dumbbell',{fdelt:1,sdelt:.5,tri:.5,abs:.25}],
  p_calfhold:['Single-leg calf raise hold (each side)','timed',{calf:1}],
  p_copen:['Copenhagen side plank, top leg on box (each side)','timed',{adduct:1,abs:.75}]
};
/* Row shapes: W working sets at an effort, I isolation sets (8-12 at 8-10), B plain sets, C cardio intervals. */
const pW = (sets, reps, val = 8) => ({ sets, setsHi:'', reps, repsHi:'', mode:'rpe', val, valHi:'', warm:false });
const pI = (sets = 2) => ({ sets, setsHi:'', reps:8, repsHi:12, mode:'rpe', val:8, valHi:10, warm:false });
const pB = (sets, reps, warm = false) => ({ sets, setsHi:'', reps, repsHi:'', mode:'none', val:'', valHi:'', warm });
const pC = (sets, min, val) => ({ sets, min, dist:'', val });
const PRESET_CATS = [['primer','Primers','primer'],['lift','Lifts','workout'],['mobility','Mobility','mobility'],['cardio','Cardio','cardio']];
const PRESETS = [
  { id:'pr-lower', cat:'primer', name:'Lower body primer', blurb:'Wake up hips and legs before squats or deadlifts.', min:8,
    items:[['p_glutebridge', pB(2,10,true)], ['p_bwsquat', pB(2,10,true)], ['lunge', pB(1,8,true)], ['p_deadbug', pB(2,8,true)]] },
  { id:'pr-upper', cat:'primer', name:'Upper body primer', blurb:'Shoulders and upper back ready for pressing and rowing.', min:8,
    items:[['p_pullapart', pB(2,15,true)], ['p_pushup', pB(2,8,true)], ['facepull', pB(2,12,true)], ['p_birddog', pB(2,8,true)]] },
  { id:'pr-power', cat:'primer', name:'Power primer', blurb:'Short, fast jumps and throws before heavy or explosive work.', min:8,
    items:[['p_pogo', pB(2,10,true)], ['p_broadjump', pB(3,3,true)], ['p_clappush', pB(2,3,true)]] },

  /* Prep, then jumps while fresh (45 hard landings), then holds and single-leg strength in supersets, tendon and trunk holds, and a cool-down. */
  { id:'lf-homeath', cat:'lift', name:'Home athletic lift', blurb:'Jumps, holds and single-leg strength with dumbbells and a box.', min:55,
    items:[['p_wgs', pB(1,5,true)], ['p_ankle', pB(1,10,true)], ['p_airplane', pB(2,5,true)], ['p_pogo', pB(2,20,true)],
      ['p_latbound', pB(3,3)], ['p_slhop', pB(3,3)], ['p_broadjump', pB(3,3)],
      ['p_splithold', pB(3,30)], ['dbrow', pW(3,10), true], ['p_slrdl', pW(3,8,7)], ['p_hkpress', pW(3,8), true],
      ['p_calfhold', pB(2,45)], ['p_copen', pB(2,20), true], ['p_9090', pB(1,8)], ['p_hipflex', pB(1,30)]] },
  { id:'lf-full', cat:'lift', name:'Full body strength', blurb:'Squat, bench, row and hinge in one session.', min:60,
    items:[['squat', pW(3,5)], ['bench', pW(3,5)], ['row', pW(3,8)], ['rdl', pW(2,8)], ['cablecrunch', pI(2)]] },
  { id:'lf-upper', cat:'lift', name:'Upper body', blurb:'Press, pull and arm work.', min:60,
    items:[['bench', pW(4,6)], ['row', pW(4,8)], ['ohp', pW(3,8)], ['pulldown', pW(3,10)], ['dbcurl', pI(2)], ['pushdown', pI(2)]] },
  { id:'lf-lower', cat:'lift', name:'Lower body', blurb:'Squat, hinge, then legs and calves.', min:60,
    items:[['squat', pW(4,5)], ['rdl', pW(3,8)], ['legpress', pW(3,10)], ['legcurl', pW(3,12)], ['calfraise', pW(3,12)]] },
  { id:'lf-push', cat:'lift', name:'Push day', blurb:'Chest, shoulders and triceps.', min:55,
    items:[['bench', pW(4,6)], ['dbincline', pW(3,10)], ['dbohp', pW(3,10)], ['latraise', pI(3)], ['pushdown', pI(2)]] },
  { id:'lf-pull', cat:'lift', name:'Pull day', blurb:'Back and biceps.', min:55,
    items:[['row', pW(4,8)], ['pulldown', pW(3,10)], ['dbrow', pW(3,10)], ['facepull', pI(2)], ['dbcurl', pI(2)]] },

  { id:'mb-hips', cat:'mobility', name:'Hips and lower body', blurb:'Open up hips, ankles and hip flexors. Holds are in seconds.', min:10,
    items:[['p_9090', pB(2,8)], ['p_wgs', pB(2,5)], ['p_deepsq', pB(2,30)], ['p_hipflex', pB(2,30)], ['p_ankle', pB(2,10)]] },
  { id:'mb-shoulders', cat:'mobility', name:'Shoulders and upper back', blurb:'Free up the thoracic spine, chest and shoulders.', min:10,
    items:[['p_catcow', pB(2,10)], ['p_throt', pB(2,8)], ['p_wallslide', pB(2,10)], ['p_pecstretch', pB(2,30)], ['p_armcircle', pB(2,10)]] },
  { id:'mb-full', cat:'mobility', name:'Full body reset', blurb:'One pass through the main joints. Good for a rest day.', min:10,
    items:[['p_catcow', pB(1,10)], ['p_wgs', pB(1,5)], ['p_deepsq', pB(1,30)], ['p_throt', pB(1,8)], ['p_hamstretch', pB(1,30)], ['p_childs', pB(1,30)]] },

  { id:'cd-bike', cat:'cardio', name:'Easy bike, 40 min', blurb:'Steady and conversational.', min:40, items:[['bike', pC(1,40,6)]] },
  { id:'cd-walk', cat:'cardio', name:'Brisk walk, 30 min', blurb:'Low effort, good for recovery days.', min:30, items:[['walk', pC(1,30,6)]] },
  { id:'cd-run', cat:'cardio', name:'Run intervals, 6 × 2 min', blurb:'Hard 2 minute runs. Rest about 2 minutes between.', min:30, items:[['run', pC(6,2,8)]] },
  { id:'cd-row', cat:'cardio', name:'Rowing, 4 × 4 min', blurb:'Four hard 4 minute pieces. Rest 3 minutes between.', min:30, items:[['rower', pC(4,4,8)]] },
  { id:'cd-stairs', cat:'cardio', name:'Stair climber, 20 min', blurb:'Steady, strong effort.', min:20, items:[['stairs', pC(1,20,7)]] },
  { id:'cd-rope', cat:'cardio', name:'Jump rope, 10 × 1 min', blurb:'One minute on, then rest 30 seconds.', min:15, items:[['p_rope', pC(10,1,8)]] }
];

/* What a preview or overview lists: the work, without its warm-ups. A lift that is nothing but warm-up (a primer) is shown whole, as plain sets. */
function workOnly(items){
  const work = items.map(it => ({ ...it, rows:(it.rows || []).filter(r => !r.warm) })).filter((it, i) => it.rows.length || !(items[i].rows || []).length);
  return work.some(it => it.rows.length) ? work : items.map(it => ({ ...it, rows:(it.rows || []).map(r => ({ ...r, warm:false })) }));
}

const rxShort = it => rxText(it).split('; ').map(t => t.replace(/ /g, '\u00a0')).join('; ');          /* breaks between groups of sets, never inside one */

/* ---- turning a preset into the person's own saved lift ---- */
function presetExId(id){
  if (S.exercises.some(e => e.id === id)) return id;
  const spec = PRESET_EX[id]; if (!spec) return id;
  const same = S.exercises.find(e => e.name.toLowerCase() === spec[0].toLowerCase());
  if (same) return same.id;
  S.exercises.push({ id, name:spec[0], eq:spec[1], m:{ ...spec[2] }, bw:!!spec[3] }); cache = new Map();
  return id;
}
function presetLift(pr){
  const have = S.workouts.find(w => !w.planOnly && w.preset === pr.id);
  if (have) return have;
  const type = PRESET_CATS.find(c => c[0] === pr.cat)[2];
  const w = { id:uid(), name:pr.name, type, preset:pr.id, created:Date.now(), items:pr.items.map(([id, row, ss]) => ({ exId:presetExId(id), ss:!!ss, rows:[{ ...row }] })) };
  S.workouts.push(w); save();
  return w;
}
const rowText = (ex, r) => {
  if (isCardio(ex)) return `${+r.sets > 1 ? r.sets + ' × ' : ''}${r.min} min${r.val !== '' && r.val != null ? ' : ' + effortName() + ' ' + effortLabel(+r.val) : ''}`;
  if (isTimed(ex)) return `${r.sets} × ${r.reps} s${+r.val > 0 ? ' : +' + r.val + ' ' + u() : ''}`;
  return `${r.sets} × ${r.reps}${+r.repsHi > +r.reps ? '-' + r.repsHi : ''}${r.mode === 'rpe' ? howText(r) : ''}${r.warm ? ' (warm-up)' : ''}`;
};

/* ---- your lifts: the next week of your block first, then most recently used, then the newest you have not used ---- */
/* The lifts scheduled in the week after this one, inside the block you are in, soonest first. */
function nextWeekLifts(){
  const mp = mainPlan(), here = mp && mp.start ? currentBlock(mp) : null, range = here && blockRanges(mp)[here.id];
  if (!range) return [];
  const from = addDays(range.start, 7 * Math.max(0, Math.floor(diffDays(range.start, today()) / 7) + 1)), seen = new Set();
  if (from > range.end) return [];
  return occurrences(mp, from, addDays(from, 6)).filter(o => o.block === here && !(o.override && o.override.skip))
    .map(o => workoutById(o.entry.workoutId)).filter(w => w && !seen.has(w.id) && seen.add(w.id));
}
function orderedLifts(){
  const next = nextWeekLifts(), list = saved().filter(w => !next.includes(w)), last = new Map();
  S.sessions.forEach(s => {
    const w = (s.workoutId && list.find(x => x.id === s.workoutId)) || (!s.workoutId && list.find(x => x.name && x.name === s.name && (x.type || 'workout') === (s.type || 'workout')));
    if (w) last.set(w.id, Math.max(last.get(w.id) || 0, s.start));
  });
  const used = list.filter(w => last.has(w.id)).sort((a, b) => last.get(b.id) - last.get(a.id));
  const rest = list.filter(w => !last.has(w.id)).reverse().sort((a, b) => (b.created || 0) - (a.created || 0));
  return [...next, ...used, ...rest];
}
/* Rough length of a saved lift: about 2.5 minutes for each working set (the rest is in that), 1.5 for a hold or a bodyweight set with no effort set, 1 for a warm-up set, 1 for each set of a
   primer or mobility lift, and for cardio the minutes of each interval with as long a rest between. To the nearest 5 minutes. */
function liftMinutes(w){
  const light = w.type === 'primer' || w.type === 'mobility';
  let m = 0;
  w.items.forEach(it => { const ex = exOf(it.exId); (it.rows || []).forEach(r => {
    const n = Math.max(1, +r.sets || 1);
    m += isCardio(ex) ? Math.max(0, +r.min || 0) * (2 * n - 1) : n * (light || r.warm ? 1 : ex.eq === 'timed' || (ex.eq === 'bodyweight' && r.mode === 'none') ? 1.5 : 2.5);
  }); });
  return Math.max(5, Math.round(m / 5) * 5);
}
const liftTime = w => { const m = liftMinutes(w); return '~' + (m >= 60 ? Math.floor(m / 60) + ' h' + (m % 60 ? ' ' + m % 60 + ' min' : '') : m + ' min'); };
const liftItem = w => `<button class="item lift" data-act="liftinfo" data-id="${w.id}"><span class="grow"><b>${esc(w.name || 'Untitled lift')}</b></span><span class="mute tag">${liftTime(w)}</span></button>`;
function liftList(q){
  const t = String(q || '').trim().toLowerCase();
  const list = orderedLifts().filter(w => !t || (w.name || '').toLowerCase().includes(t) || w.items.some(i => exOf(i.exId).name.toLowerCase().includes(t)));
  return list.length ? list.map(liftItem).join('') : '<p class="mute">No lifts match.</p>';
}
function yourLifts(){
  const all = orderedLifts(), top = all.slice(0, 3);
  let h = '<h2>Your Lifts</h2>';
  if (!all.length) return h + '<div class="card"><p class="mute">No lifts yet. Add one from Explore below, build your own, or finish an empty lift and save it.</p><button class="btn wide" data-act="newworkout">Build a lift</button></div>';
  h += `<div class="lifts-col">${top.map(w => `<button class="pcard lcard" data-act="liftinfo" data-id="${w.id}"><b>${esc(w.name || 'Untitled lift')}</b><span class="mute">${liftTime(w)}</span></button>`).join('')}</div>`;
  if (all.length > top.length) h += `<button class="btn wide spans" data-act="seeall">See all ${all.length}</button>`;
  return h;
}
/* Explore rows show three cards at a time. A mouse wheel over one turns a page (to the next three), and the dots under it follow. */
let wheelAt = 0, wheelLock = 0;
const pageDots = row => {
  const d = row.parentElement && row.parentElement.querySelector('.dots'); if (!d) return;
  const room = row.scrollWidth - row.clientWidth, i = room <= 1 ? 0 : Math.round(row.scrollLeft / room * (d.children.length - 1));
  [...d.children].forEach((x, k) => x.classList.toggle('on', k === i));
};
/* Cards that are not fully inside the frame fade out, and fade back in as their page turns. */
const faded = new WeakSet();
const fadeCards = () => document.querySelectorAll('.pager .hscroll').forEach(row => {
  if (faded.has(row) || typeof IntersectionObserver === 'undefined') return;
  faded.add(row);
  const io = new IntersectionObserver(es => es.forEach(e => e.target.classList.toggle('out', e.intersectionRatio < .85)), { root:row, threshold:[0, .5, .85, 1] });
  row.querySelectorAll('.pcard').forEach(c => io.observe(c));
});
if (typeof document !== 'undefined'){
  new MutationObserver(fadeCards).observe(document.getElementById('app') || document.body, { childList:true, subtree:true });
  document.addEventListener('scroll', ev => { if (ev.target.classList && ev.target.classList.contains('hscroll')) pageDots(ev.target); }, true);
  document.addEventListener('wheel', ev => {
    const row = ev.target.closest && ev.target.closest('.hscroll');
    if (!row || ev.ctrlKey || Math.abs(ev.deltaX) > Math.abs(ev.deltaY)) return;
    const dir = Math.sign(ev.deltaY), room = row.scrollWidth - row.clientWidth;
    if (!dir || room <= 1 || (dir < 0 && row.scrollLeft <= 1) || (dir > 0 && row.scrollLeft >= room - 1)) return;
    ev.preventDefault();
    const now = Date.now(), fresh = now - wheelAt > 120; wheelAt = now;
    if (!fresh && now < wheelLock) return;
    wheelLock = now + 450;
    row.scrollBy({ left:dir * (row.clientWidth + 8), behavior:'smooth' });
  }, { passive:false });
}

/* ---- explore: ready-made sessions in a row you scroll sideways ---- */
function explore(){
  return '<h2>Explore</h2><div class="xbox">' + PRESET_CATS.map(([cat, title]) => {
    const items = PRESETS.filter(p => p.cat === cat), pages = Math.ceil(items.length / 3);
    return `<h3 class="rowhead">${title}</h3><div class="pager"><div class="hscroll">${items.map((p, i) =>
      `<button class="pcard${i % 3 ? '' : ' first'}" data-act="preset" data-id="${p.id}"><b>${esc(p.name)}</b><span class="mute">${p.min} min</span><span class="mute">${esc(p.blurb)}</span></button>`).join('')}</div>${pages > 1 ? `<div class="dots" aria-hidden="true">${Array.from({ length:pages }, (_, i) => `<span${i ? '' : ' class="on"'}></span>`).join('')}</div>` : ''}</div>`;
  }).join('') + '</div>';
}

/* ---- a finished lift, kept as a preset ---- */
function liftFromSession(s, name){
  const items = s.items.map(it => {
    const ex = exOf(it.exId), rows = [];
    it.sets.forEach(x => {
      const r = isCardio(ex) ? { sets:1, min:x.min, dist:x.dist || '', val:x.rpe != null && x.rpe >= 6 ? x.rpe : '' }
        : { sets:1, setsHi:'', reps:+x.r || '', repsHi:'', mode:x.rpe != null ? 'rpe' : x.w !== '' && x.w != null ? 'wt' : 'none', val:x.rpe != null ? x.rpe : x.w !== '' && x.w != null ? +x.w : '', valHi:'', warm:!!x.warm };
      const prev = rows[rows.length - 1], same = prev && JSON.stringify({ ...prev, sets:0 }) === JSON.stringify({ ...r, sets:0 });
      if (same) prev.sets++; else rows.push(r);
    });
    return { exId:it.exId, ss:!!it.ss, rows };
  }).filter(it => it.rows.length);
  if (items[0]) items[0].ss = false;
  return { id:uid(), name, type:s.type || 'workout', created:Date.now(), items };
}

/* Tapping a lift shows what is in it, with a Start button, in a pop-up over the Train screen. */
if (typeof SCREENS !== 'undefined') SCREENS.liftinfo = id => {
  const w = workoutById(id);
  if (!w) return head('Lift') + '<p class="mute">That lift no longer exists.</p>';
  const items = workOnly(w.items), n = items.length;
  return head(w.name || 'Untitled lift') + `<p class="mute">${esc(typeName(w.type))}, ${n} ${n === 1 ? 'exercise' : 'exercises'}, about ${liftTime(w).slice(1)}</p>
    <ul class="lifts">${items.map(it => `<li><span>${esc(exOf(it.exId).name)}</span><span>${esc(rxShort(it))}</span></li>`).join('') || '<li class="mute">No exercises yet</li>'}</ul>
    <button class="btn pri wide" data-act="startw" data-id="${esc(w.id)}">Start</button>`;
};
Object.assign(ACT, {
  liftinfo(d){ closeSheet(); go('liftinfo', d.id); },
  seeall(){
    sheet(`<h2>All lifts</h2><input id="lq" placeholder="Search lifts" aria-label="Search lifts" autocomplete="off" autocapitalize="off"><div class="list" id="lifts" style="margin:10px 0">${liftList('')}</div>`);
  },
  preset(d){
    const pr = PRESETS.find(p => p.id === d.id); if (!pr) return;
    const items = workOnly(pr.items.map(([id, row, ss]) => ({ id, ss:!!ss, rows:[row] }))), tags = supersetLabels(items);
    sheet(`<h2>${esc(pr.name)}</h2><p class="mute">${pr.min} min. ${esc(pr.blurb)}</p><div class="list">${items.map(({ id, rows:[r] }, i) => { const e = PRESET_EX[id] && !S.exercises.some(x => x.id === id) ? { id, name:PRESET_EX[id][0], eq:PRESET_EX[id][1] } : exOf(id); return `<div class="item"><span class="grow"><b>${tags[i] ? `<span class="sstag">${tags[i]}</span> ` : ''}${esc(e.name)}</b><span class="mute">${esc(rowText(e, r))}</span></span></div>`; }).join('')}</div>
      <button class="btn pri wide" data-act="startpreset" data-id="${pr.id}" style="margin-top:12px">Start now</button><button class="btn wide" data-act="addpreset" data-id="${pr.id}">Add to my lifts</button>`);
  },
  startpreset(d){ const pr = PRESETS.find(p => p.id === d.id); if (!pr) return; closeSheet(); if (!freeUp(pr.name, () => ACT.startpreset(d))) return; startSession({ workout:presetLift(pr) }); },
  addpreset(d){ const pr = PRESETS.find(p => p.id === d.id); if (!pr) return; const had = S.workouts.some(w => !w.planOnly && w.preset === pr.id); presetLift(pr); closeSheet(); render(); toast(had ? 'Already in your lifts.' : 'Added to your lifts.'); },
  savepreset(d){
    const s = S.sessions.find(x => x.id === d.id), name = ($('#pn').value || '').trim();
    if (!s) return;
    if (!name) return toast('Name it first.');
    const w = liftFromSession(s, name);
    if (!w.items.length) return toast('There are no sets to save.');
    S.workouts.push(w); s.workoutId = w.id; s.name = name; save(); render(); toast('Saved to your lifts.');
  }
});
