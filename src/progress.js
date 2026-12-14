/* ---------- end-of-workout report and the Progress tab ---------- */
const exMap = () => Object.fromEntries(S.exercises.map(e => [e.id, e]));
const minutes = s => Math.max(0, Math.round(((s.end || s.start) - s.start) / 60000));
const span_ = m => m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`;
const big = n => Math.round(n).toLocaleString();
const sets_ = s => s.items.reduce((n, i) => n + i.sets.length, 0);
const ROLE = c => c >= 1 ? 'primary' : c >= .5 ? 'secondary' : 'minor';

SCREENS.summary = id => {
  const s = S.sessions.find(x => x.id === id);
  if (!s) return head('Workout deleted');
  const by = exMap(), records = sessionRecords(by, S.sessions, s), m = muscleScores(by, [s], 0, Infinity);
  const cardio = s.items.flatMap(i => i.sets).reduce((a, x) => a + (+x.min || 0), 0);
  const worked = MUSCLES.map(([k, l]) => ({ k, l, v:m.total[k] })).filter(x => x.v > 0).sort((a, b) => b.v - a.v), top_ = worked.length ? worked[0].v : 1;
  let h = head(s.name) + `<p class="mute">${new Date(s.start).toLocaleDateString(undefined, { weekday:'long', month:'long', day:'numeric' })}</p>
    <div class="stats"><div class="card"><span class="mute">Duration</span><b class="num">${span_(minutes(s))}</b></div>
    <div class="card"><span class="mute">Total volume</span><b class="num">${big(sessionVolume(by, s))} ${u()}</b></div>
    <div class="card"><span class="mute">Sets</span><b class="num">${sets_(s)}</b></div>${cardio ? `<div class="card"><span class="mute">Cardio</span><b class="num">${fmt(cardio)} min</b></div>` : ''}</div>`;
  h += `<h2>Personal records</h2>` + (records.length ? `<div class="list">${records.map(r => `<div class="item"><span class="grow"><b>${esc(exOf(r.exId).name)}</b><span class="mute">${r.kind === 'weight' ? 'Heaviest weight' : r.kind === 'max' ? 'Best estimated max' : `Most weight for ${r.reps} reps`}</span></span><span class="num">${whole(r.value)} ${u()}</span></div>`).join('')}</div>` : '<p class="mute">No new records this time.</p>');
  h += `<h2>Muscles trained</h2><p class="mute">Hypertrophy sets: each set counts by effort and by how much the exercise recruits the muscle.</p>` + (worked.length ? `<div class="list">${worked.map(x => `<div class="m"><span class="lab"><span>${x.l}</span><span class="num">${x.v.toFixed(1)}</span></span>
    <span class="track" style="display:block"><span class="fill in" style="width:${x.v / top_ * 100}%"></span></span>
    <span class="mute" style="display:block;margin-top:4px">${Object.entries(m.by[x.k]).sort((a, b) => b[1] - a[1]).map(([e, v]) => `${esc(exOf(e).name)} ${v.toFixed(1)} (${ROLE(exOf(e).m[x.k])})`).join(', ')}</span></div>`).join('')}</div>` : '<p class="mute">No sets that count toward muscle growth.</p>');
  return h + `<button class="btn wide" data-act="session" data-id="${s.id}">View or edit sets</button><button class="btn wide pri" data-act="tab" data-k="train">Done</button>`;
};

function weekBars(){
  const by = exMap(), start = mondayOf(today());
  const weeks = Array.from({ length:8 }, (_, i) => addDays(start, -7 * (7 - i)));
  const data = weeks.map(w => {
    const list = S.sessions.filter(s => mondayOf(isoOf(new Date(s.start))) === w);
    return { w, vol:list.reduce((a, s) => a + sessionVolume(by, s), 0), min:list.reduce((a, s) => a + minutes(s), 0), n:list.length };
  });
  const hi = Math.max(1, ...data.map(d => d.vol)), cur = data[7];
  return `<div class="card"><span class="mute">This week</span><p><b class="num" style="font-size:30px">${big(cur.vol)} ${u()}</b></p><p class="mute">${cur.n} ${cur.n === 1 ? 'workout' : 'workouts'}, ${span_(cur.min)}</p>
    <svg class="chart" viewBox="0 0 342 112" role="img" aria-label="Volume for each of the last 8 weeks">${data.map((d, i) => `<rect x="${i * 43 + 4}" y="${92 - d.vol / hi * 86}" width="34" height="${d.vol / hi * 86 + 1}" rx="3" fill="var(--${i === 7 ? 'blue' : 'line'})"/><text x="${i * 43 + 21}" y="108" text-anchor="middle">${parseIso(d.w).getMonth() + 1}/${parseIso(d.w).getDate()}</text>`).join('')}</svg></div>`;
}

SCREENS.progress = () => {
  const mode = view.mode || 'activity';
  let h = head('Progress') + `<div class="seg">${[['activity','Activity'],['body','Muscles']].map(([k, l]) => `<button data-act="mode" data-k="${k}" aria-pressed="${k === mode}">${l}</button>`).join('')}</div>`;
  if (mode === 'body') return h + muscleBody();
  if (!S.sessions.length) return h + '<p class="mute">Finish a workout and its duration, volume and muscles show up here.</p>';
  const by = exMap(), list = [...S.sessions].reverse();
  h += weekBars() + `<h2>History</h2><div class="list">${list.slice(0, view.all ? 1e4 : 15).map(s => {
    const m = muscleScores(by, [s], 0, Infinity).total, names = MUSCLES.filter(([k]) => m[k] > 0).sort((a, b) => m[b[0]] - m[a[0]]).slice(0, 3).map(x => x[1]);
    return `<button class="item" data-act="summary" data-id="${s.id}"><span class="grow"><b>${esc(s.name)}</b><span class="mute">${span_(minutes(s))}, ${big(sessionVolume(by, s))} ${u()}${names.length ? '. ' + names.join(', ') : ''}</span></span><span class="mute">${dstr(s.start)}</span></button>`;
  }).join('')}</div>`;
  if (!view.all && list.length > 15) h += '<button class="link" data-act="allhistory">Show all</button>';
  return h;
};

Object.assign(ACT, {
  mode(d){ view.mode = d.k; render(); },
  summary(d){ closeSheet(); go('summary', d.id); }
});
