/* ---------- finishing a workout ----------
   The screen fills with green, a bar is loaded plate by plate, clipped, chalked and driven up to lockout, where confetti goes off.
   Then what was done: volume counting up, records, the week streak. A tap skips to the end; the button lifts the green away from
   the summary, which is already open underneath.
   Easter egg: what is on the bar comes from the workout's volume (FIN_TIERS). More volume, more plates: the bar bends further and
   goes up slower, and the top one is gold. Nothing says so until you tap the bar, which does another rep and tells you. */
const FIN_TIERS = [          /* volume from (lb, kg), then per side: full plates (45 lb or 20 kg), small plates (25 lb or 10 kg) */
  [0, 0, 0, 1], [2500, 1000, 1, 0], [5000, 2500, 1, 1], [7500, 3500, 2, 0], [10000, 4500, 2, 1],
  [15000, 7000, 3, 0], [20000, 9000, 4, 0], [30000, 14000, 5, 0], [40000, 18000, 6, 0], [50000, 23000, 7, 0]
];
function finTier(vol, unit){
  const kg = unit === 'kg', from = t => t[kg ? 1 : 0], load = t => kg ? 20 + 40 * t[2] + 20 * t[3] : 45 + 90 * t[2] + 50 * t[3];
  let k = 0; FIN_TIERS.forEach((t, n) => { if (vol >= from(t)) k = n; });
  const t = FIN_TIERS[k], next = FIN_TIERS[k + 1];
  return { k, full:t[2], small:t[3], load:load(t), gold:!next, next:next ? { at:from(next), load:load(next) } : null };
}
let finRun = null;

/* The bar, moved by a small simulation: it is a spring that bends with what is on it and how hard it is being pushed, so it sags as
   each plate lands, bows on the drive and whips at lockout. `at(t)` draws it `t` seconds in; `rest()` draws it held still. */
function finBar(tier){
  const n = tier.full + tier.small, w = Math.min(12, 66 / n - 1.5), gap = Math.min(.15, .85 / n);
  const T0 = .42, plates = [];
  let x = 4;
  for (let k = 0; k < n; k++){ const big_ = k < tier.full; plates.push({ x, w:big_ ? w : w * .8, h:big_ ? 104 : 72, c:tier.gold ? 'g' : k % 2 ? 'b' : 'a', in:T0 + k * gap }); x += (big_ ? w : w * .8) + 1.5; }
  plates.push({ x:x + .5, w:4, h:20, c:'clip', in:T0 + n * gap + .1 });
  const slide = .22, loaded = plates[n].in + slide, dip = loaded + .22, drive = dip + .3, D = .5 + tier.k * .06, lock = drive + D, LOW = 150, DEEP = 172;
  /* How far through the drive: quick off the bottom, and a sticking point past half way that gets worse with the weight. */
  const stick = Math.min(.88, tier.k * .1), sum = [0];
  for (let i = 1; i <= 100; i++){ const p = i / 100; sum.push(sum[i - 1] + Math.pow(Math.sin(Math.PI * Math.pow(p, .8)), .8) * (1 - stick * Math.exp(-Math.pow((p - .62) / .12, 2))) || sum[i - 1]); }
  const prog = p => { const f = Math.max(0, Math.min(1, p)) * 100, i = Math.min(99, Math.floor(f)); return (sum[i] + (sum[i + 1] - sum[i]) * (f - i)) / sum[100]; };
  const ease = p => p <= 0 ? 0 : p >= 1 ? 1 : p * p * (3 - 2 * p);
  let kick = null;
  const height = t => {
    let y = t < dip ? LOW : t < drive ? LOW + (DEEP - LOW) * ease((t - dip) / .3) : t < lock ? DEEP * (1 - prog((t - drive) / D)) : -9 * Math.exp(-7 * (t - lock)) * Math.sin(15 * (t - lock));
    if (kick != null && t > kick && t < kick + .62) y += 16 * Math.pow(Math.sin(Math.PI * (t - kick) / .62), 2);
    return y;
  };
  const sag = (.5 + tier.k * .62) / n, dt = 1 / 240;
  let el = null, now = 0, b = 0, v = 0;
  const q = s => el.querySelector(s);
  const html = `<svg viewBox="-160 -62 320 124"><circle class="fring" r="60"/>
    <g class="fchalk" transform="translate(0 ${LOW})">${[-46, 46].map(gx => Array.from({ length:7 }, (_, k) => `<circle cx="${gx}" r="${3 + k % 3 * 1.6}" style="--x:${Math.round(Math.cos(k * .9) * (14 + k * 2))}px;--y:${-Math.round(8 + (k * 37 % 22))}px;--d:${Math.round(dip * 1000 - 190 + k * 14)}ms"/>`).join('')).join('')}</g>
    <g class="frig"><path class="fshaft"/>${[-1, 1].map(() => `<g class="fend"><rect class="shaft" x="-2" y="-7" width="5" height="14" rx="1.5"/><rect class="shaft" x="0" y="-4" width="76" height="8" rx="2"/>${plates.map(p => `<rect class="${p.c}" y="${-p.h / 2}" width="${p.w}" height="${p.h}" rx="${p.c === 'clip' ? 1.5 : 3}"/>`).join('')}</g>`).join('')}</g></svg>`;
  function draw(t){
    const c = b / 22500, yi = c * 76 * 76, deg = Math.atan(2 * c * 76) * 180 / Math.PI;        /* a parabola between the collars, straight sleeves outside */
    const p = (t - drive) / D, shake = p > .4 && p < .85 ? tier.k * .22 * Math.sin(t * 95) : 0;   /* the grind */
    q('.frig').setAttribute('transform', `translate(${shake.toFixed(2)} ${height(t).toFixed(2)})`);
    q('.fshaft').setAttribute('d', `M-77 ${yi.toFixed(2)}Q0 ${(-yi).toFixed(2)} 77 ${yi.toFixed(2)}`);
    el.querySelectorAll('.fend').forEach((g, side) => {
      g.setAttribute('transform', `${side ? '' : 'scale(-1 1) '}translate(76 ${yi.toFixed(2)}) rotate(${deg.toFixed(2)})`);
      g.querySelectorAll('rect:not(.shaft)').forEach((r, k) => {
        const m = plates[k], f = (t - m.in) / slide, after = t - m.in - slide, rattle = t > lock ? Math.abs(Math.sin((t - lock) * 26 + k)) * 1.6 * Math.exp(-6 * (t - lock)) * (k / n) : 0;
        r.setAttribute('x', (m.x + (f < 1 ? 120 * (1 - f * f) : Math.abs(Math.sin(after * 30)) * 3 * Math.exp(-16 * after)) + rattle).toFixed(2));
        r.setAttribute('opacity', Math.max(0, Math.min(1, f * 4)).toFixed(2));
      });
    });
    const s = q('svg'), jolt = t > lock ? (1.5 + tier.k * .6) * Math.exp(-9 * (t - lock)) * Math.cos((t - lock) * 60) : 0;
    s.style.transform = Math.abs(jolt) > .05 ? `translateY(${jolt.toFixed(2)}px)` : '';
  }
  function at(t){
    if (t - now > 6) now = t - .01;
    while (now < t){
      const on = plates.slice(0, n).filter(m => now >= m.in + slide).length;
      const acc = -(height(now + .008) - 2 * height(now) + height(now - .008)) / 6.4e-5;
      const want = sag * on * (1 + Math.max(-4, Math.min(4.5, acc / 1100)));
      v += ((want - b) * 620 - v * 7.5) * dt; b += v * dt; now += dt;
    }
    draw(t);
  }
  return { html, plates, lock, land:plates.map(m => m.in + slide), calm:lock + 1.8, mount(e){ el = e; at(0); }, at,
    rest(){ now = lock + 30; b = sag * n; v = 0; kick = null; draw(now); return now; },
    rep(){ kick = now; } };
}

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
  const f = finFacts(s, streakBefore), sets = sets_(s);
  const tier = finTier(f.vol, u()), bar = finBar(tier), after = Math.round(bar.lock * 1000);
  const C = tier.gold ? ['#E8C547', '#FFFDF3', '#F4DE8B'] : ['#FFFDF3', '#CBDAE8', '#E8C547', '#8FD3A6'];
  const bits = Array.from({ length:30 + tier.k * 7 }, (_, k) => {
    const a = -Math.PI * (.08 + .84 * Math.random()), r = 130 + tier.k * 8 + Math.random() * 200;
    return `<i style="--x:${Math.round(Math.cos(a) * r)}px;--y:${Math.round(Math.sin(a) * r)}px;--r:${Math.round(Math.random() * 900 - 450)}deg;--d:${after + Math.round(Math.random() * 90)}ms;--c:${C[k % C.length]};${k % 4 ? '' : 'border-radius:50%'}"></i>`;
  }).join('');
  const hero = f.vol ? [f.vol, u() + ' lifted'] : [sets, sets === 1 ? 'set done' : 'sets done'];
  const rec = r => `${r.kind === 'reps' ? `Best for ${r.reps} ${r.reps === 1 ? 'rep' : 'reps'}` : r.kind === 'max' ? 'Best estimated max' : 'Heaviest weight'}`;
  const facts = [span_(minutes(s)), f.vol ? `${sets} ${sets === 1 ? 'set' : 'sets'}` : '', f.more > 0 ? `+${big(f.more)} ${u()} on last time` : ''].filter(Boolean);
  let d = after + 760; const later = () => `style="--d:${d += 130}ms"`;
  const el = document.createElement('div');
  el.id = 'fin'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-labelledby', 'fint');
  el.style.cssText = `--after:${after}ms`;
  el.innerHTML = `<div class="fin">
    <div class="fstage"><div class="fglow" aria-hidden="true"></div><div class="fburst" aria-hidden="true">${bits}</div><button class="fbar" data-act="finbar" aria-label="The bar">${bar.html}</button></div>
    <p class="fhero num"><b data-fin="${hero[0]}" role="text" aria-label="${big(hero[0])}" style="--len:${big(hero[0]).length}">${finReels(big(hero[0]))}</b><span>${esc(hero[1])}</span></p>
    <h1 id="fint" class="fname">${esc(s.name)}</h1>
    <p class="ffacts" ${later()}>${facts.map(t => `<span>${esc(t)}</span>`).join('')}</p>
    ${f.records.length ? `<div class="frecs" ${later()}><h2>${f.records.length} new ${f.records.length === 1 ? 'record' : 'records'}</h2>${f.records.slice(0, 3).map(r => `<div class="frec" ${later()}><span><b>${esc(exOf(r.exId).name)}</b><small>${rec(r)}</small></span><b class="num">${whole(r.value)} ${u()}</b></div>`).join('')}</div>` : ''}
    ${f.streak ? `<p class="fstreak ${f.up ? 'up' : ''}" ${later()}>${f.streak} week streak${f.up ? ', up one' : ''}</p>` : ''}
    <button class="btn fgo" data-act="finclose" ${later()}>See summary</button></div>`;
  document.body.appendChild(el);
  const go = el.querySelector('.fgo'); go.focus({ preventScroll:true });
  finRun = { el, bar, tier, timers:[], end:false, name:s.name };
  bar.mount(el.querySelector('.fbar'));
  const at = (ms, fn) => finRun.timers.push(setTimeout(fn, ms)), buzz = p => { if (navigator.vibrate) try { navigator.vibrate(p); } catch (e) {} };
  if (lvReduced.matches) return finSkip();
  bar.land.forEach((t, k) => at(t * 1000, () => buzz(k === bar.land.length - 1 ? 14 : 8)));
  at(after, () => buzz([40, 60, 20]));
  const run = finRun, num = el.querySelector('[data-fin]'), reels = [...num.querySelectorAll('.reel i')];
  /* The number rolls like a counter: every digit spins from lockout, and they stop one by one from the left. */
  reels.forEach((x, k) => x.animate([{ transform:'translateY(0)' }, { transform:getComputedStyle(x).transform }], { duration:800 + k * 130, delay:after, easing:'cubic-bezier(.15,.75,.2,1)', fill:'backwards' }));
  at(after + 800 + (reels.length - 1) * 130 - 120, () => { num.parentNode.classList.add('land'); buzz(16); });
  finPlay(run, 0);
  at(d + 150, () => { run.end = true; });
}
/* Each digit is a strip of numbers in a window one digit tall, resting on its last one. Strips further right turn more. */
const finReels = t => { let k = 0; return [...t].map(c => {
  if (!/\d/.test(c)) return `<span aria-hidden="true">${esc(c)}</span>`;
  const n = 10 * (1 + Math.min(3, k++)) + +c; return `<span class="reel" aria-hidden="true"><i style="--n:${n}">${Array.from({ length:n + 1 }, (_, i) => `<u>${i % 10}</u>`).join('')}</i></span>`;
}).join(''); };
/* Runs the bar from `t` seconds until it has settled. */
function finPlay(run, t){
  const s0 = performance.now() - t * 1000, id = run.play = {}, till = Math.max(run.bar.calm, t + 2.2);
  const tick = now => {
    if (finRun !== run || run.play !== id) return;
    const at = Math.max(t, (now - s0) / 1000); run.bar.at(at); run.t = at;
    if (at < till) requestAnimationFrame(tick); else run.t = run.bar.rest();
  };
  requestAnimationFrame(tick);
}
/* The easter egg: tap the bar for another rep, and for what is on it. Tap again for the workout's name. */
function finTap(){
  const r = finRun; if (!r) return;
  if (!r.end) return finSkip();
  const el = r.el.querySelector('.fname'), t = r.tier; r.egg = !r.egg;
  el.textContent = !r.egg ? r.name : t.next ? `${t.load} ${u()} on the bar. ${t.next.load} at ${big(t.next.at)} ${u()}.` : `${t.load} ${u()} on the bar. Every plate in the gym.`;
  el.classList.remove('swap'); void el.offsetWidth; el.classList.add('swap');
  if (lvReduced.matches) return;
  if (navigator.vibrate) try { navigator.vibrate([10, 260, 24]); } catch (e) {}
  if (r.t == null) r.t = r.bar.rest();
  r.bar.rep(); finPlay(r, r.t);
}
/* Straight to the end: everything in place, nothing moving. */
function finSkip(){
  const r = finRun; if (!r || r.end) return;
  r.end = true; r.timers.forEach(clearTimeout); r.el.classList.add('still');
  r.el.querySelectorAll('.reel i').forEach(x => x.getAnimations().forEach(y => y.cancel()));          /* the digits rest on the real number */
  r.play = null; r.t = r.bar.rest();
}
function finClose(animate = true){
  const r = finRun; if (!r) return;
  finRun = null; r.end = true; r.timers.forEach(clearTimeout);
  if (!animate || lvReduced.matches) return r.el.remove();
  r.el.classList.add('leaving'); setTimeout(() => r.el.remove(), 460);
}
document.addEventListener('pointerdown', ev => { if (finRun && !finRun.end && finRun.el.contains(ev.target) && !ev.target.closest('.fgo, .fbar')) finSkip(); });
document.addEventListener('keydown', ev => {
  if (!finRun) return;
  if (ev.key === 'Escape'){ ev.preventDefault(); ev.stopImmediatePropagation(); finClose(); }
  else if (ev.key === 'Tab'){ ev.preventDefault(); const go = finRun.el.querySelector('.fgo'); (document.activeElement === go ? finRun.el.querySelector('.fbar') : go).focus(); }          /* only these two */
}, true);
ACT.finclose = () => finRun && !finRun.end ? finSkip() : finClose();          /* before the button has come in, a tap there skips too */
ACT.finbar = finTap;
