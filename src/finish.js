/* ---------- finishing a workout ----------
   The screen fills with green, a bar is loaded plate by plate, clipped, chalked and driven up to lockout, where confetti goes off.
   Then what was done: volume counting up, time, sets, records. A tap skips to the end; the button lifts the green away from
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

/* The bar. It bends like a spring with what is on it and how hard it is being pushed, so it sags as each plate lands, bows on the
   drive and whips at lockout. A moment after lockout it is let go and becomes a rigid body: it falls, bounces and settles on its
   plates just above the workout's name. From then on it can be pulled (`grab`, `pull`, `drop`): the hand is a spring with a limited
   reach, so a heavier bar comes up less and slower, and pulling away from the middle turns it about the plates still on the floor.
   `at(t)` draws it `t` seconds in; `rest()` puts it down at once. Lengths are drawing units (the bar is 304 long), y points down. */
const FIN_FLOOR = 52, FIN_G = 1400, FIN_HAND = 160, FIN_REACH = 64, FIN_EVEN = 64;
/* Where a hold pulls from. Anywhere within FIN_EVEN of the middle counts as a balanced grip; further out it eases into a one-sided one. */
const finGrip = a => a * .04 + Math.sign(a) * Math.max(0, Math.abs(a) - FIN_EVEN) * .9;
function finBar(tier, rise){          /* `rise`: start on the floor and go up this far, for a bar that stands on its own */
  const n = tier.full + tier.small, w = Math.min(12, 66 / n - 1.5), gap = Math.min(.15, .85 / n);
  const T0 = .42, plates = [];
  let x = 4;
  for (let k = 0; k < n; k++){ const big_ = k < tier.full; plates.push({ x, w:big_ ? w : w * .8, h:big_ ? 104 : 72, c:tier.gold ? 'g' : k % 2 ? 'b' : 'a', in:T0 + k * gap }); x += (big_ ? w : w * .8) + 1.5; }
  plates.push({ x:x + .5, w:4, h:20, c:'clip', in:T0 + n * gap + .1 });
  const slide = .22, loaded = plates[n].in + slide, dip = loaded + .22, drive = dip + .3, D = .5 + tier.k * .06, lock = drive + D, free = lock + .7;
  const mass = (45 + 90 * tier.full + 50 * tier.small) / 100, turn = mass * 92 * 92;          /* most of the weight is out at the plates */
  const R = Math.max(...plates.map(m => m.h)) / 2, edge = [76 + plates[0].x, 76 + plates[n - 1].x + plates[n - 1].w], home = FIN_FLOOR - R, LOW = rise ? home : 150, DEEP = rise ? home : 172, UP = rise ? home - rise : -40;
  /* How far through the drive: quick off the bottom, and a sticking point past half way that gets worse with the weight. */
  const stick = Math.min(.88, tier.k * .1), sum = [0];
  for (let i = 1; i <= 100; i++){ const p = i / 100; sum.push(sum[i - 1] + Math.pow(Math.sin(Math.PI * Math.pow(p, .8)), .8) * (1 - stick * Math.exp(-Math.pow((p - .62) / .12, 2))) || sum[i - 1]); }
  const prog = p => { const f = Math.max(0, Math.min(1, p)) * 100, i = Math.min(99, Math.floor(f)); return (sum[i] + (sum[i + 1] - sum[i]) * (f - i)) / sum[100]; };
  const ease = p => p <= 0 ? 0 : p >= 1 ? 1 : p * p * (3 - 2 * p);
  const height = t => t < dip ? LOW : t < drive ? LOW + (DEEP - LOW) * ease((t - dip) / .3) : t < lock ? UP + (DEEP - UP) * (1 - prog((t - drive) / D)) : UP - 9 * Math.exp(-7 * (t - lock)) * Math.sin(15 * (t - lock));
  const sag = (.5 + tier.k * .62) / n, dt = 1 / 960;
  let el = null, now = 0, b = 0, v = 0, body = null, hand = null, hits = [{ t:lock, a:1.5 + tier.k * .6 }], onHit = null;
  const q = s => el.querySelector(s);
  const html = `<svg viewBox="-160 -58 320 112"><g transform="translate(0 ${UP})"><circle class="fring" r="60"/></g>
    <g class="fchalk" transform="translate(0 ${LOW})">${[-46, 46].map(gx => Array.from({ length:7 }, (_, k) => `<circle cx="${gx}" r="${3 + k % 3 * 1.6}" style="--x:${Math.round(Math.cos(k * .9) * (14 + k * 2))}px;--y:${-Math.round(8 + (k * 37 % 22))}px;--d:${Math.round(dip * 1000 - 190 + k * 14)}ms"/>`).join('')).join('')}</g>
    <defs>${[['a', '#D9DCD2', '#FFFDF3', '#8FA08F'], ['b', '#8AA5BD', '#CBDAE8', '#4E6A83'], ['g', '#D9B136', '#FFF0A8', '#8F6D14'], ['clip', '#6FBF8B', '#C4F0D2', '#2F7A4A'], ['shaft', '#A9BCCD', '#FFFFFF', '#5F7990']].map(([c, top, lit, low]) => `<linearGradient id="fg-${c}" x2="0" y2="1"><stop stop-color="${top}"/><stop offset=".28" stop-color="${lit}"/><stop offset="1" stop-color="${low}"/></linearGradient>`).join('')}</defs>
    <ellipse class="fshade" cy="${FIN_FLOOR + 1}" rx="146" ry="5"/>
    <g class="frig"><path class="fshaft"/><path class="fshaft lit"/>${[-1, 1].map(() => `<g class="fend"><rect class="shaft" x="-2" y="-7" width="5" height="14" rx="1.5"/><rect class="shaft" x="0" y="-4" width="76" height="8" rx="2"/>${plates.map(p => `<rect class="${p.c}" y="${-p.h / 2}" width="${p.w}" height="${p.h}" rx="${p.c === 'clip' ? 1.5 : 3}"/>`).join('')}</g>`).join('')}</g></svg>`;
  function draw(t){
    const c = b / 22500, yi = c * 76 * 76, deg = Math.atan(2 * c * 76) * 180 / Math.PI;        /* a parabola between the collars, straight sleeves outside */
    const p = (t - drive) / D, at_ = body || { x:0, y:height(t), a:0 }, shake = p > .4 && p < .85 ? tier.k * .22 * Math.sin(t * 95) : 0;   /* the grind */
    q('.frig').setAttribute('transform', `translate(${(shake + at_.x).toFixed(2)} ${at_.y.toFixed(2)}) rotate(${(at_.a * 180 / Math.PI).toFixed(3)})`);
    el.querySelectorAll('.fshaft').forEach((g, k) => { const y = yi - k * 1.1; g.setAttribute('d', `M-77 ${y.toFixed(2)}Q0 ${(y - 2 * yi).toFixed(2)} 77 ${y.toFixed(2)}`); });
    const near = Math.max(0, 1 - Math.abs(home - at_.y) / 130);          /* the shadow on the floor gathers as the bar comes down */
    q('.fshade').setAttribute('transform', `translate(${at_.x.toFixed(2)} 0) scale(${(.55 + .45 * near).toFixed(3)} 1)`); q('.fshade').setAttribute('opacity', (body ? near * .5 : 0).toFixed(3));
    el.querySelectorAll('.fend').forEach((g, side) => {
      g.setAttribute('transform', `${side ? '' : 'scale(-1 1) '}translate(76 ${yi.toFixed(2)}) rotate(${deg.toFixed(2)})`);
      g.querySelectorAll('rect:not(.shaft)').forEach((r, k) => {
        const m = plates[k], f = (t - m.in) / slide, after = t - m.in - slide, rattle = t > lock ? Math.abs(Math.sin((t - lock) * 26 + k)) * 1.6 * Math.exp(-6 * (t - lock)) * (k / n) : 0;
        r.setAttribute('x', (m.x + (f < 1 ? 120 * (1 - f * f) : Math.abs(Math.sin(after * 30)) * 3 * Math.exp(-16 * after)) + rattle).toFixed(2));
        r.setAttribute('opacity', Math.max(0, Math.min(1, f * 4)).toFixed(2));
      });
    });
    const s = q('svg'), jolt = hits.reduce((sum_, h) => sum_ + (t > h.t ? h.a * Math.exp(-9 * (t - h.t)) * Math.cos((t - h.t) * 60) : 0), 0);
    s.style.transform = Math.abs(jolt) > .05 ? `translateY(${jolt.toFixed(2)}px)` : '';
  }
  /* One step of the free bar: its weight, the hand if it is held (which also steadies it against tipping), and the floor pushing up under each edge of the plates. */
  function move(){
    const o = body, sin = Math.sin(o.a), cos = Math.cos(o.a);
    let fx = 0, fy = mass * FIN_G, tq = 0, down = 0;
    o.lift = 0;
    if (hand){
      const px = hand.at * cos, py = hand.at * sin, hx = FIN_HAND * .5 * (hand.x - o.x - px) - 14 * (o.vx - o.w * py), hy = FIN_HAND * (hand.y - o.y - py) - 16 * (o.vy + o.w * px);
      fx += hx; fy += hy; tq += px * hy - py * hx - turn * (60 * o.a + 6 * o.w); o.lift = Math.max(0, -hy);
    }
    for (const side of [-1, 1]) for (const e of edge){
      const px = side * e * cos - R * sin, py = side * e * sin + R * cos, deep = o.y + py - FIN_FLOOR;
      if (deep <= 0) continue;
      const vy = o.vy + o.w * px, vx = o.vx - o.w * py, N = Math.max(0, mass * (6000 * deep + 26 * vy)), rub = -.6 * N * Math.max(-1, Math.min(1, vx / 12));
      fy -= N; fx += rub; tq += -px * N - py * rub; down++;
      if (vy > 130 && now - o.hit > .12){ o.hit = now; const f = Math.min(1, vy / 420); hits = hits.filter(h => now - h.t < 1).concat({ t:now, a:f * (1.2 + tier.k * .7) }); v += f * (2 + tier.k * 1.6) * 9; if (onHit) onHit(f); }
    }
    o.vx += (fx / mass - o.vx * .6 - Math.max(0, Math.abs(o.x) - 34) * Math.sign(o.x) * 220) * dt; o.vy += fy / mass * dt; o.w += (tq / turn - o.w * 1.2) * dt;
    o.x += o.vx * dt; o.y += o.vy * dt; o.a += o.w * dt; o.down = down;
  }
  function at(t){
    if (t - now > 6) now = t - .01;
    while (now < t){
      let want;
      if (now >= free && !body) body = { x:0, y:height(now), a:0, vx:0, vy:0, w:0, hit:-1, down:0, lift:0 };
      if (body){ move(); want = sag * n * Math.min(2.2, body.lift / (mass * FIN_G)) * (hand ? 1 - Math.abs(hand.at) / 190 : 0); }      /* it only sags where it is held up */
      else {
        const on = plates.slice(0, n).filter(m => now >= m.in + slide).length;
        const acc = -(height(now + .008) - 2 * height(now) + height(now - .008)) / 6.4e-5;
        want = sag * on * (1 + Math.max(-4, Math.min(4.5, acc / 1100)));
      }
      v += ((want - b) * 620 - v * 7.5) * dt; b += v * dt; now += dt;
    }
    draw(t);
  }
  return { html, plates, lock, land:plates.map(m => m.in + slide), mount(e, hit){ el = e; onHit = hit; at(0); }, at,
    get time(){ return now; }, get body(){ return body; }, get held(){ return !!hand; },
    still:() => !!body && !hand && now > lock + 1.8 && body.down > 1 && Math.abs(body.vy) + Math.abs(body.vx) + Math.abs(body.w) * 90 < 1.2 && Math.abs(b) + Math.abs(v) * .02 < .06,
    rest(){ now = Math.max(now, lock + 30); b = v = 0; hand = null; hits = []; body = { x:0, y:home, a:0, vx:0, vy:0, w:0, hit:now, down:4, lift:0 }; draw(now); },
    hop(){ if (body && !hand){ body.vy = -Math.sqrt(2 * FIN_G * (5 + 34 / mass)); body.hit = now; } },
    /* Take hold where the pointer is; the hand then moves with the pointer, no further than its reach. */
    grab(x, y){ if (!body) return false; const a = finGrip(Math.max(-150, Math.min(150, (x - body.x) * Math.cos(body.a) + (y - body.y) * Math.sin(body.a)))); hand = { at:a, x0:body.x + a * Math.cos(body.a), y0:body.y + a * Math.sin(body.a), px:x, py:y }; hand.x = hand.x0; hand.y = hand.y0; return true; },
    pull(x, y){ if (!hand) return; const dx = x - hand.px, dy = y - hand.py, far = Math.hypot(dx, dy), k = far > FIN_REACH ? FIN_REACH / far : 1; hand.x = hand.x0 + dx * k; hand.y = hand.y0 + dy * k; },
    drop(){ hand = null; } };
}

/* What the finish screen says. `prev` is the last time this same workout was done. */
function finFacts(s){
  const by = exMap(), vol = Math.round(sessionVolume(by, s)), rank = { max:0, weight:1, reps:2 }, seen = new Set();
  const records = sessionRecords(by, S.sessions, s).sort((a, b) => rank[a.kind] - rank[b.kind]).filter(r => !seen.has(r.exId) && seen.add(r.exId));
  const prev = [...S.sessions].reverse().find(o => o.id !== s.id && o.start < s.start && (s.workoutId ? o.workoutId === s.workoutId : s.name !== 'Open workout' && o.name === s.name));
  const more = prev && vol ? vol - Math.round(sessionVolume(by, prev)) : 0;
  return { vol, records, more };
}
function finShow(s){
  finClose(false);
  const f = finFacts(s), sets = sets_(s);
  const tier = finTier(f.vol, u()), bar = finBar(tier), after = Math.round(bar.lock * 1000);
  const C = tier.gold ? ['#E8C547', '#FFFDF3', '#F4DE8B'] : ['#FFFDF3', '#CBDAE8', '#E8C547', '#8FD3A6'];
  const bits = Array.from({ length:30 + tier.k * 7 }, (_, k) => {
    const a = -Math.PI * (.08 + .84 * Math.random()), r = 130 + tier.k * 8 + Math.random() * 200;
    return `<i style="--x:${Math.round(Math.cos(a) * r)}px;--y:${Math.round(Math.sin(a) * r)}px;--r:${Math.round(Math.random() * 900 - 450)}deg;--d:${after + Math.round(Math.random() * 90)}ms;--c:${C[k % C.length]};${k % 4 ? '' : 'border-radius:50%'}"></i>`;
  }).join('');
  const hero = f.vol ? [f.vol, u()] : [sets, sets === 1 ? 'set' : 'sets'];
  const rec = r => `${r.kind === 'reps' ? `Best for ${r.reps} ${r.reps === 1 ? 'rep' : 'reps'}` : r.kind === 'max' ? 'Best estimated max' : 'Heaviest weight'}`;
  const thick = t => esc(t).replace(/[+\d][\d,.]*/g, '<b>$&</b>');          /* figures large, their units small */
  const secs = Math.max(0, Math.round((s.end - s.start) / 1000));
  const facts = [secs < 60 ? `${secs} sec` : span_(Math.floor(secs / 60)), f.vol ? `${sets} ${sets === 1 ? 'set' : 'sets'}` : '', f.more > 0 ? `+${big(f.more)} ${u()} on last time` : ''].filter(Boolean);
  let d = after + 760; const later = () => `style="--d:${d += 130}ms"`;
  const el = document.createElement('div');
  el.id = 'fin'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-labelledby', 'fint');
  el.style.cssText = `--after:${after}ms`;
  const cheer = s.type === 'primer' || s.type === 'mobility' || !s.items.some(i => !isCardio(exOf(i.exId))) ? 'Great work!' : 'Great Lift!';
  el.innerHTML = `<div class="fin">
    <p class="fcheer">${cheer}</p>
    <div class="fstage"><div class="fglow" aria-hidden="true"></div><div class="fburst" aria-hidden="true">${bits}</div><button class="fbar" data-act="finbar" aria-label="The bar">${bar.html}</button></div>
    <h1 id="fint" class="fname">${esc(s.name)}</h1>
    <p class="fhero num" role="text" aria-label="${big(hero[0])} ${esc(hero[1])}" style="--len:${big(hero[0]).length + .5 + hero[1].length * .42}"><b data-fin="${hero[0]}">${finReels(big(hero[0]))}</b><span aria-hidden="true">${esc(hero[1])}</span></p>
    <div class="ffacts">${facts.map(t => `<div ${later()}><span class="num">${thick(t)}</span></div>`).join('')}</div>
    ${f.records.length ? `<div class="frecs" ${later()}><h2><span class="num"><b>${f.records.length}</b></span> new ${f.records.length === 1 ? 'record' : 'records'}</h2>${f.records.slice(0, 3).map(r => `<div class="frec" ${later()}><span><b>${esc(exOf(r.exId).name)}</b><small>${rec(r)}</small></span><span class="num">${thick(`${big(r.value)} ${u()}`)}</span></div>`).join('')}</div>` : ''}
    <button class="btn fgo" data-act="finclose" ${later()}>See summary</button></div>`;
  document.body.appendChild(el);
  const go = el.querySelector('.fgo'); go.focus({ preventScroll:true });
  finRun = { el, bar, tier, timers:[], end:false, name:s.name };
  bar.mount(el.querySelector('.fbar'), f => { if (f > .3 && navigator.vibrate) try { navigator.vibrate(Math.round(8 + f * 22)); } catch (e) {} });
  const at = (ms, fn) => finRun.timers.push(setTimeout(fn, ms)), buzz = p => { if (navigator.vibrate) try { navigator.vibrate(p); } catch (e) {} };
  if (lvReduced.matches) return finSkip();
  bar.land.forEach((t, k) => at(t * 1000, () => buzz(k === bar.land.length - 1 ? 14 : 8)));
  at(after, () => buzz([40, 60, 20]));
  const run = finRun, num = el.querySelector('[data-fin]'), reels = [...num.querySelectorAll('.reel i')];
  /* The number rolls like a counter: every digit spins from lockout, and they stop one by one from the left. */
  reels.forEach((x, k) => x.animate([{ transform:'translateY(0)' }, { transform:getComputedStyle(x).transform }], { duration:800 + k * 130, delay:after, easing:'cubic-bezier(.15,.75,.2,1)', fill:'backwards' }));
  at(after + 800 + (reels.length - 1) * 130 - 120, () => { num.parentNode.classList.add('land'); buzz(16); });
  finPlay(run);
  at(d + 150, () => { run.end = true; });
}
/* Each digit is a strip of numbers in a window one digit tall, resting on its last one. Strips further right turn more. */
const finReels = t => { let k = 0; return [...t].map(c => {
  if (!/\d/.test(c)) return `<span aria-hidden="true">${esc(c)}</span>`;
  const n = 10 * (1 + Math.min(3, k++)) + +c; return `<span class="reel" aria-hidden="true"><i style="--n:${n}">${Array.from({ length:n + 1 }, (_, i) => `<u>${i % 10}</u>`).join('')}</i></span>`;
}).join(''); };
/* Runs the bar until it has settled on the floor. Safe to call while it is already running. */
function finPlay(run){
  if (run.play) return;
  const id = run.play = {}; let last = performance.now();
  const tick = now => {
    if (!run.el.isConnected || run.play !== id) return;
    run.bar.at(run.bar.time + Math.min(.05, Math.max(0, (now - last) / 1000))); last = now;
    if (run.bar.still()) run.play = null; else requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}
/* The same bar on the sign-in screens: 225 lb, lifted off the floor once and put down, then there to be pulled or tapped. */
let gateRun = null;
const barRun = () => finRun || (gateRun && gateRun.el.isConnected ? gateRun : null);
const GATE_BAR = '<div class="gbar"></div>';
function gateBar(){
  const el = document.querySelector('.gbar'); if (!el) return;
  const bar = finBar(finTier(7500, 'lb'), 34);
  const h = el.closest('.gate').querySelector('h1'); el.style.top = h.offsetTop + h.offsetHeight + 'px';          /* stands level with the name */
  el.style.setProperty('--after', Math.round(bar.lock * 1000) + 'ms');
  el.innerHTML = `<button type="button" class="fbar" data-act="gatebar" tabindex="-1" aria-label="The bar">${bar.html}</button>`;
  gateRun = { el, bar }; bar.mount(el.firstChild);
  if (lvReduced.matches) bar.rest(); else finPlay(gateRun);
}
ACT.gatebar = () => { const r = gateRun; if (!r) return; if (r.pulled){ r.pulled = false; return; } if (!lvReduced.matches){ r.bar.hop(); finPlay(r); } };
/* Pulling the bar, with the mouse or a finger. A press that does not move is a tap. */
const finPoint = (r, ev) => { const q = r.el.querySelector('.fbar').getBoundingClientRect(), k = 320 / q.width; return [(ev.clientX - q.left) * k - 160, (ev.clientY - q.top) * k - 58]; };
document.addEventListener('pointerdown', ev => {
  const r = barRun(); if (!r || (ev.pointerType === 'mouse' && ev.button !== 0) || !ev.target.closest('.fbar')) return;
  r.pull = { id:ev.pointerId, x:ev.clientX, y:ev.clientY, from:finPoint(r, ev), on:false }; r.pulled = false;
});
document.addEventListener('pointermove', ev => {
  const r = barRun(), p = r && r.pull; if (!p || ev.pointerId !== p.id) return;
  if (!p.on){
    if (Math.hypot(ev.clientX - p.x, ev.clientY - p.y) < 5 || !r.bar.grab(...p.from)) return;
    p.on = r.pulled = true; r.el.classList.add('pulling');
    try { r.el.querySelector('.fbar').setPointerCapture(p.id); } catch (e) {}
  }
  r.bar.pull(...finPoint(r, ev)); finPlay(r);
});
const finLetGo = ev => { const r = barRun(); if (!r || !r.pull || ev.pointerId !== r.pull.id) return; r.pull = null; r.bar.drop(); r.el.classList.remove('pulling'); };
document.addEventListener('pointerup', finLetGo);
document.addEventListener('pointercancel', finLetGo);
/* The easter egg: tap the bar and it hops, and says what is on it. Tap again for the workout's name. */
function finTap(){
  const r = finRun; if (!r) return;
  if (r.pulled){ r.pulled = false; return; }          /* the end of a pull, not a tap */
  if (!r.end) return finSkip();
  const el = r.el.querySelector('.fname'), t = r.tier; r.egg = !r.egg;
  el.textContent = !r.egg ? r.name : t.next ? `${t.load} ${u()} on the bar. ${t.next.load} at ${big(t.next.at)} ${u()}.` : `${t.load} ${u()} on the bar. Every plate in the gym.`;
  el.classList.remove('swap'); void el.offsetWidth; el.classList.add('swap');
  if (lvReduced.matches) return;
  r.bar.hop(); finPlay(r);
}
/* Straight to the end: everything in place, nothing moving. */
function finSkip(){
  const r = finRun; if (!r || r.end) return;
  r.end = true; r.timers.forEach(clearTimeout); r.el.classList.add('still');
  r.el.querySelectorAll('.reel i').forEach(x => x.getAnimations().forEach(y => y.cancel()));          /* the digits rest on the real number */
  r.play = null; r.bar.rest();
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
