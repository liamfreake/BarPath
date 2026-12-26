/* ---------- finishing a workout ----------
   The screen fills with green, a bar is loaded (a pair of plates for each exercise, up to five), driven up to lockout, and gets
   three white lights, the way a good lift is judged. Then what was done: volume counting up, records, the week streak.
   A tap skips to the end; the button lifts the green away from the summary, which is already open underneath. */
const FIN_PLATES = [[12, 100], [12, 100], [11, 82], [10, 64], [9, 48]];
const FIN = { load:420, gap:130 };          /* ms: when the first plates slide on, and the time between pairs */
let finRun = null;

/* What the finish screen says. `prev` is the last time this same workout was done. */
function finFacts(s, streakBefore){
  const by = exMap(), vol = Math.round(sessionVolume(by, s)), rank = { max:0, weight:1, reps:2 }, seen = new Set();
  const records = sessionRecords(by, S.sessions, s).sort((a, b) => rank[a.kind] - rank[b.kind]).filter(r => !seen.has(r.exId) && seen.add(r.exId));
  const prev = [...S.sessions].reverse().find(o => o.id !== s.id && o.start < s.start && (s.workoutId ? o.workoutId === s.workoutId : s.name !== 'Open workout' && o.name === s.name));
  const more = prev && vol ? vol - Math.round(sessionVolume(by, prev)) : 0, streak = weekStreak(S, mainPlan(), today()).current;
  return { vol, records, more, streak, up:streak > streakBefore };
}
function finShow(s, streakBefore){
  finClose(false);
  const f = finFacts(s, streakBefore), sets = sets_(s), lift = !['cardio', 'mobility', 'primer'].includes(s.type || 'workout');
  const n = Math.min(FIN_PLATES.length, Math.max(2, new Set(s.items.map(i => i.exId)).size));
  const drive = FIN.load + n * FIN.gap + 330, light = drive + 640, after = light + 3 * 170;
  let x = 80;
  const plates = FIN_PLATES.slice(0, n).map(([w, h], k) => { const p = `<rect class="${k % 2 ? 'b' : 'a'}" style="--d:${FIN.load + k * FIN.gap}ms" x="${x}" y="${-h / 2}" width="${w}" height="${h}" rx="3"/>`; x += w + 2; return p; }).join('');
  const half = side => `<g transform="scale(${side} 1)"><g class="fhalf"><rect class="shaft" x="-4" y="-2.5" width="80" height="5"/><rect class="shaft" x="74" y="-7" width="5" height="14" rx="1.5"/><rect class="shaft" x="78" y="-4" width="74" height="8" rx="2"/>${plates}</g></g>`;
  const C = ['#FFFDF3', '#CBDAE8', '#E8C547', '#8FD3A6'];
  const bits = Array.from({ length:44 }, (_, k) => {
    const a = -Math.PI * (.08 + .84 * Math.random()), r = 130 + Math.random() * 200;
    return `<i style="--x:${Math.round(Math.cos(a) * r)}px;--y:${Math.round(Math.sin(a) * r)}px;--r:${Math.round(Math.random() * 900 - 450)}deg;--d:${after + Math.round(Math.random() * 90)}ms;--c:${C[k % C.length]};${k % 4 ? '' : 'border-radius:50%'}"></i>`;
  }).join('');
  const hero = f.vol ? [f.vol, u() + ' lifted'] : [sets, sets === 1 ? 'set done' : 'sets done'];
  const rec = r => `${r.kind === 'reps' ? `Best for ${r.reps} ${r.reps === 1 ? 'rep' : 'reps'}` : r.kind === 'max' ? 'Best estimated max' : 'Heaviest weight'}`;
  const facts = [span_(minutes(s)), f.vol ? `${sets} ${sets === 1 ? 'set' : 'sets'}` : '', f.more > 0 ? `+${big(f.more)} ${u()} on last time` : ''].filter(Boolean);
  let d = after + 420; const later = () => `style="--d:${d += 130}ms"`;
  const el = document.createElement('div');
  el.id = 'fin'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-labelledby', 'fint');
  el.style.cssText = `--drive:${drive}ms;--light:${light}ms;--after:${after}ms;--load:${FIN.load}ms;--n:${n}`;
  el.innerHTML = `<div class="fin">
    <div class="flights" aria-hidden="true"><i></i><i></i><i></i></div>
    <div class="fstage" aria-hidden="true"><div class="fburst">${bits}</div><svg viewBox="-160 -62 320 124"><g class="frise"><g class="fshake">${half(-1)}${half(1)}</g></g></svg></div>
    <h1 id="fint">${lift ? 'Good lift!' : 'Nice work!'}</h1><p class="fname">${esc(s.name)}</p>
    <p class="fhero num"><b data-fin="${hero[0]}" aria-label="${big(hero[0])}">0</b><span>${esc(hero[1])}</span></p>
    <p class="ffacts" ${later()}>${facts.map(t => `<span>${esc(t)}</span>`).join('')}</p>
    ${f.records.length ? `<div class="frecs" ${later()}><h2>${f.records.length} new ${f.records.length === 1 ? 'record' : 'records'}</h2>${f.records.slice(0, 3).map(r => `<div class="frec" ${later()}><span><b>${esc(exOf(r.exId).name)}</b><small>${rec(r)}</small></span><b class="num">${whole(r.value)} ${u()}</b></div>`).join('')}</div>` : ''}
    ${f.streak ? `<p class="fstreak ${f.up ? 'up' : ''}" ${later()}>${f.streak} week streak${f.up ? ', up one' : ''}</p>` : ''}
    <button class="btn fgo" data-act="finclose" ${later()}>See summary</button></div>`;
  document.body.appendChild(el);
  const go = el.querySelector('.fgo'); go.focus({ preventScroll:true });
  finRun = { el, timers:[], end:false };
  const at = (ms, fn) => finRun.timers.push(setTimeout(fn, ms)), buzz = p => { if (navigator.vibrate) try { navigator.vibrate(p); } catch (e) {} };
  if (lvReduced.matches) return finSkip();
  for (let k = 0; k < n; k++) at(FIN.load + k * FIN.gap + 230, () => buzz(8));
  at(drive + 420, () => buzz(30));
  at(light, () => buzz([14, 156, 14, 156, 50]));
  const run = finRun, num = el.querySelector('[data-fin]'), t0 = performance.now() + after + 120, len = 1000;
  const step = now => {
    if (run.end || finRun !== run) return;
    const p = Math.max(0, Math.min(1, (now - t0) / len));
    num.textContent = big(hero[0] * (1 - Math.pow(1 - p, 4)));
    if (p < 1) requestAnimationFrame(step); else num.parentNode.classList.add('land');
  };
  requestAnimationFrame(step);
  at(d + 150, () => { run.end = true; });
}
/* Straight to the end: everything in place, nothing moving. */
function finSkip(){
  const r = finRun; if (!r || r.end) return;
  r.end = true; r.timers.forEach(clearTimeout); r.el.classList.add('still');
  const n = r.el.querySelector('[data-fin]'); n.textContent = big(+n.dataset.fin);
}
function finClose(animate = true){
  const r = finRun; if (!r) return;
  finRun = null; r.end = true; r.timers.forEach(clearTimeout);
  if (!animate || lvReduced.matches) return r.el.remove();
  r.el.classList.add('leaving'); setTimeout(() => r.el.remove(), 460);
}
document.addEventListener('pointerdown', ev => { if (finRun && !finRun.end && finRun.el.contains(ev.target) && !ev.target.closest('.fgo')) finSkip(); });
document.addEventListener('keydown', ev => {
  if (!finRun) return;
  if (ev.key === 'Escape'){ ev.preventDefault(); ev.stopImmediatePropagation(); finClose(); }
  else if (ev.key === 'Tab'){ ev.preventDefault(); finRun.el.querySelector('.fgo').focus(); }          /* the one button there is */
}, true);
ACT.finclose = () => finRun && !finRun.end ? finSkip() : finClose();          /* before the button has come in, a tap there skips too */
