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
function finBar(tier, stand){          /* `stand`: it is loaded where it stands on the floor and never lifted, with no chalk or ring */
  const n = tier.full + tier.small, w = Math.min(12, 66 / n - 1.5), gap = Math.min(.08, .42 / n);
  const T0 = .3, plates = [];
  let x = 4;
  for (let k = 0; k < n; k++){ const big_ = k < tier.full; plates.push({ x, w:big_ ? w : w * .8, h:big_ ? 104 : 72, c:tier.gold ? 'g' : k % 2 ? 'b' : 'a', in:T0 + k * gap }); x += (big_ ? w : w * .8) + 1.5; }
  plates.push({ x:x + .5, w:4, h:20, c:'clip', in:T0 + n * gap + .04 });
  const slide = .14, loaded = plates[n].in + slide, dip = loaded + .22, drive = dip + .3, D = .5 + tier.k * .06, lock = stand ? loaded : drive + D, free = stand ? loaded : lock + 1.25;
  const mass = (45 + 90 * tier.full + 50 * tier.small) / 100, turn = mass * 92 * 92;          /* most of the weight is out at the plates */
  const R = Math.max(...plates.map(m => m.h)) / 2, edge = [76 + plates[0].x, 76 + plates[n - 1].x + plates[n - 1].w], home = FIN_FLOOR - R, LOW = 70, DEEP = 88, UP = -40;
  /* How far through the drive: quick off the bottom, and a sticking point past half way that gets worse with the weight. */
  const stick = Math.min(.88, tier.k * .1), sum = [0];
  for (let i = 1; i <= 100; i++){ const p = i / 100; sum.push(sum[i - 1] + Math.pow(Math.sin(Math.PI * Math.pow(p, .8)), .8) * (1 - stick * Math.exp(-Math.pow((p - .62) / .12, 2))) || sum[i - 1]); }
  const prog = p => { const f = Math.max(0, Math.min(1, p)) * 100, i = Math.min(99, Math.floor(f)); return (sum[i] + (sum[i + 1] - sum[i]) * (f - i)) / sum[100]; };
  const ease = p => p <= 0 ? 0 : p >= 1 ? 1 : p * p * (3 - 2 * p);
  const height = t => stand ? home : t < dip ? LOW : t < drive ? LOW + (DEEP - LOW) * ease((t - dip) / .3) : t < lock ? UP + (DEEP - UP) * (1 - prog((t - drive) / D)) : UP - 9 * Math.exp(-7 * (t - lock)) * Math.sin(15 * (t - lock));
  const sag = (.5 + tier.k * .62) / n, dt = 1 / 960;
  let el = null, now = 0, b = 0, v = 0, body = null, hand = null, hits = stand ? [] : [{ t:lock, a:1.5 + tier.k * .6 }], onHit = null;
  const q = s => el.querySelector(s);
  const html = `<svg viewBox="-160 -58 320 112">${stand ? '' : `<g transform="translate(0 ${UP})"><circle class="fring" r="60"/></g>
    <g class="fchalk" transform="translate(0 ${LOW})">${[-46, 46].map(gx => Array.from({ length:7 }, (_, k) => `<circle cx="${gx}" r="${3 + k % 3 * 1.6}" style="--x:${Math.round(Math.cos(k * .9) * (14 + k * 2))}px;--y:${-Math.round(8 + (k * 37 % 22))}px;--d:${Math.round(dip * 1000 - 190 + k * 14)}ms"/>`).join('')).join('')}</g>`}
    <g class="frig"><path class="fshaft"/>${[-1, 1].map(() => `<g class="fend"><rect class="shaft" x="-2" y="-7" width="5" height="14" rx="1.5"/><rect class="shaft" x="0" y="-4" width="76" height="8" rx="2"/>${plates.map(p => `<rect class="${p.c}" y="${-p.h / 2}" width="${p.w}" height="${p.h}" rx="${p.c === 'clip' ? 1.5 : 3}"/>`).join('')}</g>`).join('')}</g></svg>`;
  function draw(t){
    const c = b / 22500, yi = c * 76 * 76, deg = Math.atan(2 * c * 76) * 180 / Math.PI;        /* a parabola between the collars, straight sleeves outside */
    const p = (t - drive) / D, at_ = body || { x:0, y:height(t), a:0 }, shake = !stand && p > .4 && p < .85 ? tier.k * .22 * Math.sin(t * 95) : 0;   /* the grind */
    q('.frig').setAttribute('transform', `translate(${(shake + at_.x).toFixed(2)} ${at_.y.toFixed(2)}) rotate(${(at_.a * 180 / Math.PI).toFixed(3)})`);
    q('.fshaft').setAttribute('d', `M-77 ${yi.toFixed(2)}Q0 ${(-yi).toFixed(2)} 77 ${yi.toFixed(2)}`);
    el.querySelectorAll('.fend').forEach((g, side) => {
      g.setAttribute('transform', `${side ? '' : 'scale(-1 1) '}translate(76 ${yi.toFixed(2)}) rotate(${deg.toFixed(2)})`);
      g.querySelectorAll('rect:not(.shaft)').forEach((r, k) => {
        const m = plates[k], f = (t - m.in) / slide, after = t - m.in - slide, rattle = !stand && t > lock ? Math.abs(Math.sin((t - lock) * 26 + k)) * 1.6 * Math.exp(-6 * (t - lock)) * (k / n) : 0;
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
        want = stand ? 0 : sag * on * (1 + Math.max(-4, Math.min(4.5, acc / 1100)));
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
  /* The five muscles that got the most, and how the sets split over the kinds of movement. */
  const m = muscleScores(by, [s], 0, Infinity).total, muscles = MUSCLES.map(([k, l]) => [l, m[k]]).filter(x => x[1] >= .05).sort((a, b) => b[1] - a[1]).slice(0, 5);
  const n = {}; s.items.forEach(i => { const k = moveType(by[i.exId]); n[k] = (n[k] || 0) + i.sets.length; });
  const moves = MOVES.filter(k => n[k]).map(k => [k, n[k]]);
  return { vol, records, more, muscles, moves:moves.some(x => x[0] !== 'Other') ? moves : [] };
}
const MOVE_COLOR = { Push:'#E8C547', Pull:'#7FB2EA', Squat:'#F08A6C', Hinge:'#9BE0B2', Isolation:'#C9A2EA', Core:'#FFFDF3', Cardio:'#F59AC0', Other:'#A9C1D6' };
/* The muscles as bars beside a pie of the movement types. Slices sweep in one after another; the names and counts are in the key. */
function finSplit(f, d){
  if (!f.muscles.length && !f.moves.length) return '';
  const all = f.moves.reduce((n, x) => n + x[1], 0), L = 2 * Math.PI * 25; let done = 0;
  const slices = f.moves.map(([k, n]) => { const from = done / all, len = n / all * L; done += n; return `<circle r="25" stroke="${MOVE_COLOR[k]}" stroke-dasharray="${len.toFixed(2)} ${L.toFixed(2)}" transform="rotate(${(from * 360 - 90).toFixed(2)})" style="--d:${Math.round(d + 150 + from * 700)}ms;--t:${Math.round(n / all * 700)}ms"><title>${k}: ${n} ${n === 1 ? 'set' : 'sets'}</title></circle>`; });
  const cuts = f.moves.length > 1 ? (done = 0, f.moves.map(([, n]) => { const a = done / all * 2 * Math.PI; done += n; return `<path d="M0 0L${(Math.sin(a) * 51).toFixed(2)} ${(-Math.cos(a) * 51).toFixed(2)}"/>`; }).join('')) : '';
  return `<div class="fsplit${f.muscles.length && f.moves.length ? '' : ' one'}" style="--d:${d}ms">${f.muscles.length ? `<div><h3>Muscles trained</h3>${f.muscles.map(([l, v], k) => `<div class="fmus"><span>${l}</span><span class="num">${v.toFixed(1)}</span><i><b style="width:${(v / f.muscles[0][1] * 100).toFixed(1)}%;--d:${d + 150 + k * 90}ms"></b></i></div>`).join('')}</div>` : ''}${f.moves.length ? `<div><h3>Movement types</h3><svg class="fpie" viewBox="-50 -50 100 100" aria-hidden="true">${slices.join('')}${cuts}</svg><ul>${f.moves.map(([k, n]) => `<li><i style="background:${MOVE_COLOR[k]}"></i><span>${k}</span><span class="num">${n}</span></li>`).join('')}</ul></div>` : ''}</div>`;
}
/* How wide the big line is, in its own font size, so it can be made as large as fits. A volume is centred without its unit, so the unit counts on both sides. */
const finWide = (words, vol) => (vol ? words[0].replace(/\D/g, '').length * .48 + words[0].replace(/\d/g, '').length * .24 + 1.12
  : words.reduce((n, w, k) => n + (/^\d/.test(w) ? w.length * .5 + (k ? .3 : 0) : w.length * .21) + (k ? .1 : 0), 0)).toFixed(2);
function finShow(s, was){          /* `was`: the workout as it stood before it was finished */
  finClose(false);
  const f = finFacts(s), sets = sets_(s);
  const tier = finTier(f.vol, u()), bar = finBar(tier), after = Math.round(bar.lock * 1000), show = after + 1000;          /* lockout; the numbers come once the headline and the bar have shrunk into place */
  const C = tier.gold ? ['#E8C547', '#FFFDF3', '#F4DE8B'] : ['#FFFDF3', '#CBDAE8', '#E8C547', '#8FD3A6'];
  const rec = r => `${r.kind === 'reps' ? `Best for ${r.reps} ${r.reps === 1 ? 'rep' : 'reps'}` : r.kind === 'max' ? 'Best estimated max' : 'Heaviest weight'}`;
  const thick = t => esc(t).replace(/[+\d][\d,.]*/g, '<b>$&</b>');          /* figures large, their units small */
  const secs = Math.max(0, Math.round((s.end - s.start) / 1000));
  const time = secs < 60 ? `${secs} sec` : span_(Math.floor(secs / 60)), did = `${sets} ${sets === 1 ? 'set' : 'sets'}`;
  /* The big line is the volume; with no weight on the bar it is the sets and the time, side by side. */
  const hero = f.vol ? `${big(f.vol)} ${u()}` : `${did} ${time}`, words = hero.split(' ');
  const facts = f.vol ? [time, did, f.more > 0 ? `+${big(f.more)} ${u()} on last time` : ''].filter(Boolean) : [];
  let d = show + 760; const later = () => `style="--d:${d += 130}ms"`;
  const el = document.createElement('div');
  el.id = 'fin'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-labelledby', 'fint');
  el.style.cssText = `--after:${after}ms;--show:${show}ms`;
  const cheer = s.type === 'primer' || s.type === 'mobility' || !s.items.some(i => !isCardio(exOf(i.exId))) ? 'Great work!' : 'Great Lift!';
  el.innerHTML = `<div class="fground" aria-hidden="true"></div><canvas class="fconf" aria-hidden="true"></canvas><div class="fin">
    <p class="fcheer" style="--cl:${cheer === 'Great Lift!' ? 3.75 : 4.5}">${cheer.split(' ').map((w, k) => `<span style="--k:${k}">${w}</span>`).join(' ')}</p>
    <div class="fstage"><div class="fbar" data-act="finbar" aria-hidden="true">${bar.html}</div></div>
    <h1 id="fint" class="fname">${esc(s.name)}</h1>
    <p class="fhero num${f.vol ? ' vol' : ''}" role="text" aria-label="${esc(hero)}" style="--em:${finWide(words, f.vol)}">${words.map(w => /^\d/.test(w) ? `<b>${finReels(w)}</b>` : `<span aria-hidden="true">${esc(w)}</span>`).join('')}</p>
    ${facts.length ? `<div class="ffacts">${facts.map(t => `<div ${later()}><span class="num">${thick(t)}</span></div>`).join('')}</div>` : ''}
    ${finSplit(f, d += 130)}
    ${f.records.length ? `<div class="frecs" ${later()}><h2><span class="num"><b>${f.records.length}</b></span> new ${f.records.length === 1 ? 'record' : 'records'}</h2>${f.records.slice(0, 3).map(r => `<div class="frec" ${later()}><span><b>${esc(exOf(r.exId).name)}</b><small>${rec(r)}</small></span><span class="num">${thick(`${big(r.value)} ${u()}`)}</span></div>`).join('')}</div>` : ''}
    <button class="btn donebtn fgo" data-act="finclose" ${later()}>Done</button></div>
    <button class="btn ftop fback" data-act="finback" aria-label="Back to the lift" title="Back to the lift" ${later()}>${FIN_BACK}</button><button class="btn ftop fshare" data-act="finshare" aria-label="Share" title="Share" ${later()}>${FIN_SHARE}</button>`;
  document.body.appendChild(el);
  finGround(el);
  if (!lvReduced.matches) finOpen(el);
  const go = el.querySelector('.fgo'); go.focus({ preventScroll:true });
  finRun = { el, bar, tier, timers:[], end:false, name:s.name, id:s.id, was, card:{ cheer, name:s.name, words, facts, muscles:f.muscles, moves:f.moves, records:f.records.slice(0, 3).map(x => [exOf(x.exId).name, rec(x), `${big(x.value)} ${u()}`]), count:f.records.length, plates:bar.plates } };
  bar.mount(el.querySelector('.fbar'), f => { if (f > .3 && navigator.vibrate) try { navigator.vibrate(Math.round(8 + f * 22)); } catch (e) {} });
  const at = (ms, fn) => finRun.timers.push(setTimeout(fn, ms)), buzz = p => { if (navigator.vibrate) try { navigator.vibrate(p); } catch (e) {} };
  if (lvReduced.matches) return finSkip();
  bar.land.forEach((t, k) => at(t * 1000, () => buzz(k === bar.land.length - 1 ? 14 : 8)));
  at(after, () => buzz([40, 60, 20]));
  const run = finRun, num = el.querySelector('.fhero'), reels = [...num.querySelectorAll('.reel i')];
  /* The number rolls like a counter: every digit spins from lockout, and they stop one by one from the left. */
  reels.forEach((x, k) => x.animate([{ transform:'translateY(0)' }, { transform:getComputedStyle(x).transform }], { duration:800 + k * 130, delay:show, easing:'cubic-bezier(.15,.75,.2,1)', fill:'backwards' }));
  at(show + 800 + (reels.length - 1) * 130 - 120, () => { num.classList.add('land'); buzz(16); });
  finPlay(run);
  /* Confetti: a little drifts down while the bar is loaded, then it all goes off at lockout, again as the number lands, and in gold on a record. */
  const conf = run.conf = finConfetti(el.querySelector('.fconf'), C), mid = q => { const b = el.querySelector(q).getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; };
  const W = innerWidth, H = innerHeight, more = 1 + tier.k * .08, UPW = -Math.PI / 2;
  conf.rain(Math.round(W / 16), after / 1000);
  const guns = n => { conf.burst(-10, H * .8, n, UPW + .42, .5, H * 1.9); conf.burst(W + 10, H * .8, n, UPW - .42, .5, H * 1.9); };
  at(after, () => { conf.burst(...mid('.fstage'), Math.round(80 * more), UPW, 2.6, 1500); guns(Math.round(34 * more)); conf.rain(Math.round(W / 7), 3.2); });
  at(after + 420, () => guns(Math.round(22 * more)));
  at(show + 800 + (reels.length - 1) * 130 - 120, () => conf.burst(...mid('.fhero'), 46, UPW, 3, 1200));
  if (f.records.length) at(show + 1500, () => conf.burst(...mid('.frecs h2'), 44, UPW, 2.4, 1200, ['#E8C547', '#F4DE8B', '#FFFDF3']));
  at(d + 150, () => { run.end = true; });
}
/* Paper confetti on one canvas behind the text: discs, slips that tumble as they fall, and a few streamers. */
function finConfetti(cv, colors){
  const g = cv.getContext('2d'), R = (a, b) => a + Math.random() * (b - a); let bits = [], on = false, last = 0;
  const add = (x, y, vx, vy, c, wait, soft) => bits.push({ x, y, vx, vy, c, t:-wait, soft, life:R(3.4, 5.2), kind:Math.random() < .1 ? 2 : Math.random() < .22 ? 1 : 0, s:R(7, 12), a:R(0, 7), va:R(-5, 5), f:R(0, 7), vf:R(5, 12), drag:R(2.6, 3.8) });
  const draw = now => {
    if (!cv.isConnected || !on) return;
    const dt = Math.min(.04, Math.max(0, (now - last) / 1000)), k = Math.min(2, devicePixelRatio || 1), W = cv.clientWidth, H = cv.clientHeight; last = now;
    if (cv.width !== Math.round(W * k) || cv.height !== Math.round(H * k)){ cv.width = Math.round(W * k); cv.height = Math.round(H * k); }
    g.setTransform(k, 0, 0, k, 0, 0); g.clearRect(0, 0, W, H);
    bits = bits.filter(b => b.t < b.life && b.y < H + 40);
    bits.forEach(b => {
      b.t += dt; if (b.t < 0) return;
      const slow = Math.exp(-b.drag * dt); b.vx *= slow; b.vy = b.vy * slow + 620 * dt; b.a += b.va * dt; b.f += b.vf * dt;
      b.x += (b.vx + Math.sin(b.f * .5) * 34) * dt; b.y += b.vy * dt;
      g.globalAlpha = Math.min(1, b.soft ? b.t / .6 : 1, (b.life - b.t) / .8);
      g.save(); g.translate(b.x, b.y); g.rotate(b.a); g.fillStyle = g.strokeStyle = b.c;
      if (b.kind === 2){ g.lineWidth = 3; g.lineCap = 'round'; g.beginPath(); for (let i = 0; i <= 12; i++) g.lineTo((i - 6) * b.s * .36, Math.sin(i * .95 + b.f) * b.s * .42); g.stroke(); }
      else { g.scale(1, Math.cos(b.f)); g.beginPath(); if (b.kind) g.arc(0, 0, b.s * .45, 0, 7); else g.rect(-b.s / 2, -b.s * .32, b.s, b.s * .64); g.fill(); }
      g.restore();
    });
    if (bits.length) requestAnimationFrame(draw); else { on = false; g.clearRect(0, 0, W, H); }
  };
  const go = () => { if (!on){ on = true; last = performance.now(); requestAnimationFrame(draw); } }, pick = c => c[Math.floor(Math.random() * c.length)];
  return {
    burst(x, y, n, dir, spread, speed, c = colors){ for (let i = 0; i < n; i++){ const a = dir + R(-.5, .5) * spread, v = speed * R(.25, 1); add(x, y, Math.cos(a) * v, Math.sin(a) * v, pick(c), 0); } go(); },
    rain(n, secs){ for (let i = 0; i < n; i++) add(R(0, cv.clientWidth), R(-20, cv.clientHeight * .25), 0, R(40, 160), pick(colors), R(0, secs), true); go(); },
    stop(){ bits = []; },
  };
}
/* The opening: the headline and the bar fill the screen until lockout, then shrink into their places (finshrink in the stylesheet).
   This works out how far each one is from its place. On a tall screen the two words stand one above the other. */
const finSpot = (x, el) => { let l = 0, t = 0; const w = x.offsetWidth, h = x.offsetHeight; for (; x && x !== el; x = x.offsetParent){ l += x.offsetLeft; t += x.offsetTop; } return { x:l + w / 2, y:t + h / 2, w, h }; };
function finOpen(el){
  const W = el.clientWidth, H = el.clientHeight, spans = [...el.querySelectorAll('.fcheer span')], words = spans.map(x => finSpot(x, el)), stage = el.querySelector('.fstage'), b = finSpot(stage, el);
  const put = (x, from, cx, cy, k) => { x.style.setProperty('--bx', (cx - from.x).toFixed(1) + 'px'); x.style.setProperty('--by', (cy - from.y).toFixed(1) + 'px'); x.style.setProperty('--bs', k.toFixed(3)); };
  const tall = W < H * .8, h = words[0].h, left = words[0].x - words[0].w / 2, right = words[1].x + words[1].w / 2, top = H * .05;
  const k = tall ? Math.min(W * .9 / Math.max(...words.map(q => q.w)), H * .24 / h) : Math.min(W * .88 / (right - left), H * .38 / h);
  words.forEach((q, i) => tall ? put(spans[i], q, W / 2, top + h * k * (.5 + i * .92), k) : put(spans[i], q, W / 2 + (q.x - (left + right) / 2) * k, top + h * k / 2, k));
  const from = top + h * k * (tall ? 1.92 : 1), low = H * .97, unit = b.w / 320, z = Math.min(W * 1.06 / (304 * unit), (low - from) / (232 * unit));
  put(stage, b, W / 2, low - 142 * unit * z, z);          /* the plates reach 92 units above the middle at lockout and 140 below it while loading */
}
/* The background is one smooth run over the whole page, however tall it is. */
function finGround(el){
  const g = el.querySelector('.fground');
  g.style.height = '100%'; if (el.scrollHeight > el.clientHeight) g.style.height = el.scrollHeight + 'px';
}
if (typeof window !== 'undefined') window.addEventListener('resize', () => { if (finRun) finGround(finRun.el); });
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
/* The same bar on the sign-in screens: 225 lb, already loaded and standing still, there to be pulled or tapped. */
let gateRun = null;
const barRun = () => finRun || (gateRun && gateRun.el.isConnected ? gateRun : null);
const GATE_BAR = '<div class="gbar"></div>';
function gateBar(){
  const el = document.querySelector('.gbar'); if (!el) return;
  const bar = finBar(finTier(7500, 'lb'), true);
  const h = el.closest('.gate').querySelector('h1'); el.style.top = h.offsetTop + h.offsetHeight + 'px';          /* stands level with the name */
  el.innerHTML = `<div class="fbar" data-act="gatebar" aria-hidden="true">${bar.html}</div>`;
  gateRun = { el, bar }; bar.mount(el.firstChild);
  bar.rest();          /* it is simply there: nothing plays until it is touched */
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
  if (r.conf) r.conf.stop();
  r.play = null; r.bar.rest();
}
function finClose(animate = true){
  const r = finRun; if (!r) return;
  finRun = null; r.end = true; r.timers.forEach(clearTimeout);
  if (!animate || lvReduced.matches) return r.el.remove();
  r.el.classList.add('leaving'); setTimeout(() => r.el.remove(), 460);
}
document.addEventListener('pointerdown', ev => { if (finRun && !finRun.end && finRun.el.contains(ev.target) && !ev.target.closest('.btn, .fbar')) finSkip(); });
document.addEventListener('keydown', ev => {
  if (!finRun) return;
  if (ev.key === 'Escape'){ ev.preventDefault(); ev.stopImmediatePropagation(); finClose(); }
  else if (ev.key === 'Tab'){ ev.preventDefault(); const all = [...finRun.el.querySelectorAll('.btn')]; all[(all.indexOf(document.activeElement) + (ev.shiftKey ? all.length - 1 : 1)) % all.length].focus(); }          /* only this screen's buttons */
}, true);
ACT.finclose = () => finRun && !finRun.end ? finSkip() : finClose();          /* before the button has come in, a tap there skips too */
ACT.finbar = finTap;
/* Share: the result as a picture, handed to the phone's share sheet, or saved where there is none. */
const FIN_SHARE = '<svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M12 15V3M7.5 7.5 12 3l4.5 4.5M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7"/></svg>';
const FIN_BACK = '<svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M15 5l-7 7 7 7"/></svg>';
/* Back takes the workout out of history again and reopens the lift as it was, unticked sets and all. Finishing again saves it once.
   Done leaves for Train, which is waiting underneath. */
ACT.finback = () => {
  const r = finRun; if (!r) return; if (!r.end) return finSkip();
  if (r.was && !S.active){ S.sessions = S.sessions.filter(x => x.id !== r.id); S.active = r.was; save(); trail = []; view = { name:'train' }; go('live'); }
  finClose();
};
async function finCard(c){
  const W = 1080, cv = document.createElement('canvas'), g = cv.getContext('2d'), F = getComputedStyle(document.documentElement).getPropertyValue('--num') || 'sans-serif', cream = '#FFFDF3', blue = '#A9C1D6', pale = '#CBDAE8';
  try { await document.fonts.load(`700 90px ${F}`); } catch (e) {}
  const font = z => { g.font = `700 ${z}px ${F}`; };
  /* A line of words, figures large on a light blue edge and their units small, centred on x or against one side. */
  const line = (words, x, y, z, unit, max, side = 0, tint = cream) => {          /* `side` 2 centres the figure alone, its unit hanging to the right */
    const size = w => /^[+\d]/.test(w) ? z : unit, wide = () => words.reduce((n, w, i) => { font(size(w)); return n + g.measureText(w).width + (i ? (/^[+\d]/.test(w) && words[i - 1] !== 'h' ? z * .32 : unit * .22) : 0); }, 0);
    const k = Math.min(1, max / wide()); z *= k; unit *= k; let at = side === 2 ? (font(z), x - g.measureText(words[0]).width / 2) : side > 0 ? x - wide() : side < 0 ? x : x - wide() / 2;
    words.forEach((w, i) => { const num = /^[+\d]/.test(w); if (i) at += num && words[i - 1] !== 'h' ? z * .32 : unit * .22; font(num ? z : unit); if (num){ g.fillStyle = blue; for (let j = 5; j; j--) g.fillText(w, at, y + z * .012 * j); } g.fillStyle = num ? cream : tint; g.fillText(w, at, y); at += g.measureText(w).width; });
  };
  const rows = c.records.length, H = Math.max(1350, 1120 + (c.facts.length ? 90 : 0) + (rows ? 100 + rows * 104 : 0) + (c.muscles.length || c.moves.length ? 400 : 0) + 150);
  cv.width = W; cv.height = H; g.textBaseline = 'alphabetic'; g.lineJoin = 'round';
  const bg = g.createLinearGradient(0, 0, 0, H); [[0, '#196432'], [0.1, '#196432'], [0.2, '#1B6533'], [0.3, '#1E6736'], [0.4, '#226A3A'], [0.5, '#296E3F'], [0.6, '#317446'], [0.7, '#3C7B50'], [0.8, '#49845B'], [0.9, '#598F68'], [1, '#6C9B77']].forEach(q => bg.addColorStop(...q)); g.fillStyle = bg; g.fillRect(0, 0, W, H);
  let z = 230; font(z); z *= Math.min(1, 900 / g.measureText(c.cheer).width); font(z); g.textAlign = 'center';
  for (let j = 8; j; j--){ g.fillStyle = blue; g.fillText(c.cheer, W / 2, 285 + j * 2); } g.fillStyle = cream; g.fillText(c.cheer, W / 2, 285); g.textAlign = 'left';
  g.save(); g.translate(W / 2, 510); g.scale(2.75, 2.75);
  const box = (x, y, w, h, q, fill) => { g.fillStyle = fill; g.beginPath(); g.roundRect ? g.roundRect(x, y, w, h, q) : g.rect(x, y, w, h); g.fill(); };
  box(-77, -2.5, 154, 5, 0, pale);
  [-1, 1].forEach(m => { g.save(); g.scale(m, 1); g.translate(76, 0); box(-2, -7, 5, 14, 1.5, pale); box(0, -4, 76, 8, 2, pale); c.plates.forEach(q => box(q.x, -q.h / 2, q.w, q.h, q.c === 'clip' ? 1.5 : 3, { a:cream, b:blue, g:'#E8C547', clip:'#8FD3A6' }[q.c])); g.restore(); });
  g.restore();
  g.fillStyle = cream; g.textAlign = 'center'; let n = 72; font(n); n *= Math.min(1, 940 / g.measureText(c.name).width); font(n); g.fillText(c.name, W / 2, 752); g.textAlign = 'left';
  line(c.words, W / 2, 1000, 270, 110, c.words.length === 2 ? 860 : 940, c.words.length === 2 ? 2 : 0, pale); let y = 1000;
  if (c.facts.length) line(c.facts.flatMap(t => t.split(' ')), W / 2, y += 118, 92, 50, 940);
  if (c.muscles.length || c.moves.length){
    const t = y + 95; y += 400;
    if (c.muscles.length){
      g.fillStyle = cream; font(46); g.fillText('Muscles trained', 90, t);
      c.muscles.forEach(([l, v], k) => { const a = t + 54 + k * 58; g.fillStyle = cream; font(36); g.fillText(l, 90, a, 300); g.textAlign = 'right'; g.fillText(v.toFixed(1), 490, a); g.textAlign = 'left'; box(90, a + 9, 400, 10, 5, 'rgba(255,253,243,.2)'); box(90, a + 9, Math.max(10, 400 * v / c.muscles[0][1]), 10, 5, blue); });
    }
    if (c.moves.length){
      const all = c.moves.reduce((n, x) => n + x[1], 0), px = 680, py = t + 165, R = 115; let a = -Math.PI / 2;
      g.fillStyle = cream; font(46); g.fillText('Movement types', 565, t);
      c.moves.forEach(([k, n], i) => { const b = a + n / all * 2 * Math.PI; g.fillStyle = MOVE_COLOR[k]; g.beginPath(); g.moveTo(px, py); g.arc(px, py, R, a, b); g.closePath(); g.fill(); if (c.moves.length > 1){ g.strokeStyle = '#3A7A50'; g.lineWidth = 5; g.stroke(); } a = b;
        const ly = t + 74 + i * 44; box(820, ly - 24, 24, 24, 6, MOVE_COLOR[k]); g.fillStyle = cream; font(36); g.fillText(`${k} ${n}`, 856, ly); });
    }
  }
  if (rows){
    line([String(c.count), 'new', c.count === 1 ? 'record' : 'records'], 90, y += 122, 92, 62, 900, -1);
    c.records.forEach(q => { y += 104; g.fillStyle = cream; font(50); g.fillText(q[0], 90, y - 34, 600); font(34); g.fillText(q[1], 90, y + 4, 600); line(q[2].split(' '), W - 90, y, 80, 44, 300, 1); });
  }
  g.fillStyle = cream; g.textAlign = 'center'; font(64); g.fillText('BarPath', W / 2, H - 50);
  return new Promise(ok => cv.toBlob(ok, 'image/png'));
}
ACT.finshare = async () => {
  const r = finRun; if (!r || r.sharing) return; if (!r.end) return finSkip(); r.sharing = true;
  const b = r.el.querySelector('.fshare'), say = (mark, t) => { b.innerHTML = mark; b.setAttribute('aria-label', t); setTimeout(() => { b.innerHTML = FIN_SHARE; b.setAttribute('aria-label', 'Share'); }, 2200); };          /* a tick when it was saved, a cross when it failed */
  const mark = d => FIN_SHARE.replace(/<path.*?>/, `<path d="${d}"/>`);
  try {
    const file = new File([await finCard(r.card)], 'BarPath workout.png', { type:'image/png' });
    if (navigator.canShare && navigator.canShare({ files:[file] })){
      try { await navigator.share({ files:[file] }); return; } catch (e) { if (e.name === 'AbortError') return; }          /* if sharing fails, save it instead */
    }
    const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = file.name; document.body.appendChild(a); a.click(); setTimeout(() => { a.remove(); URL.revokeObjectURL(a.href); }, 1000);
    say(mark('M5 12.5l4.5 4.5L19 7.5'), 'Saved');
  } catch (e) { say(mark('M6 6l12 12M18 6L6 18'), 'Sharing failed, try again'); }
  finally { r.sharing = false; }
};
