/* ---------- Analyze: bar speed from a video ----------
   Choose or record a video filmed from the side, tap the biggest plate, and each rep's mean speed on the way up comes out
   (the measuring is in speed.js). The video is read on this device and is never kept or sent anywhere; only the numbers
   are: in Recent, and in a set's m/s box when saved to one.
   Frames are decoded straight from the file with the browser's video decoder where it can (fast, with each frame's own
   timestamp); otherwise the video is played slowly and every frame is read as it is shown. */
const AZ = { step:'home', t0:0, t1:0, slow:0 };
const AZ_PX = 56;                       /* the plate's half-height, in pixels, in the picture the tracker reads */
let azEl = null, azCrop = null, azLow = null, azPaintAt = 0, azTipEl = null;

const azT = s => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0')}`;
const ms2 = v => (Math.round(v * 100) / 100).toFixed(2);
const azLen = m => u() === 'kg' ? `${Math.round(m * 100)} cm` : `${Math.round(m / .0254)} in`;
const azDiam = () => +set_().plateMm || 450;
const azOn = rec => rec.reps.filter(r => r.on !== false);
const azSession = id => S.active && S.active.id === id ? S.active : S.sessions.find(s => s.id === id);
const azSetText = x => +x.w ? `${fmt(+x.w)} ${u()} × ${x.r || '–'}` : x.r ? `${x.r} reps` : 'Not logged yet';
function azExDefault(){
  const want = (AZ.target && AZ.target.exId) || set_().azEx;
  if (want && S.exercises.some(e => e.id === want)) return want;
  const e = S.exercises.find(x => /squat/i.test(x.name) && x.eq === 'barbell') || S.exercises.find(x => x.eq === 'barbell') || S.exercises[0];
  return e && e.id;
}

/* ---------- the picture area: one element kept between redraws, so a measurement keeps going ---------- */
function azStage(){
  if (azEl) return azEl;
  azEl = document.createElement('div');
  azEl.className = 'azstage';
  azEl.innerHTML = '<div class="azframe"><canvas class="azcan" role="img" aria-label="The video. Tap the middle of the biggest plate."></canvas><svg class="azov" preserveAspectRatio="none" aria-hidden="true"></svg></div><video class="azvid" muted playsinline preload="auto"></video>';
  azEl.querySelector('.azframe').addEventListener('click', azTap);
  return azEl;
}
const azVideo = () => azStage().querySelector('video');
const azCanvas = () => azStage().querySelector('canvas');
/* After every redraw of the screen (render calls this), the picture area goes back into its place. */
function azMount(){
  const slot = document.getElementById('azslot');
  if (slot && azEl && azEl.parentNode !== slot) slot.appendChild(azEl);
}
/* A frame's pixels are stored as recorded; a phone held upright records sideways and marks the file to be turned. */
function azRot(ctx, rot, cw, ch){
  if (rot === 90) ctx.transform(0, 1, -1, 0, ch, 0);
  else if (rot === 180) ctx.transform(-1, 0, 0, -1, cw, ch);
  else if (rot === 270) ctx.transform(0, -1, 1, 0, 0, cw);
}

/* ---------- screens ---------- */
function azScreen(){
  if (AZ.step === 'view') return azResult((S.analyses || []).find(r => r.id === AZ.viewId), false);
  if (AZ.step === 'done') return azResult(AZ.rec, true);
  if (AZ.step === 'open' || AZ.step === 'setup') return azSetup();
  if (AZ.step === 'run') return azRunning();
  return azHome();
}
function azTargetText(){
  const t = AZ.target; if (!t) return '';
  const s = azSession(t.sid), it = s && s.items[t.i], x = it && it.sets[t.j];
  if (!x) return '';
  return `${exOf(it.exId).name}, set ${it.sets.slice(0, t.j + 1).filter(y => !y.warm).length} (${azSetText(x)})`;
}
function azLine(r){
  const on = azOn(r);
  return on.length ? `${on.length} ${on.length === 1 ? 'rep' : 'reps'}, best ${ms2(Math.max(...on.map(x => x.mcv)))} m/s` : 'No reps found';
}
function azHome(){
  const tg = azTargetText(), list = [...(S.analyses || [])].sort((a, b) => b.at - a.at);
  return head('Analyze') + `<div class="card azintro">
      <h3>Bar speed from video</h3>
      <p class="mute">Each rep's mean speed on the way up, from a video filmed from the side. The video is read on this device and is not kept.</p>
      ${tg ? `<div class="aztarget"><span>For ${esc(tg)}</span><button class="btn sm" data-act="azuntarget" aria-label="Not for this set">Clear</button></div>` : ''}
      <label class="btn pri wide azpick">Choose or record a video<input type="file" id="azfile" accept="video/*" aria-label="Choose or record a video"></label>
      <details class="aztips"><summary>How to film</summary><ul>
        <li>Phone on a stand or propped up, not held.</li>
        <li>Side on, level with the end of the bar, about 3 m away.</li>
        <li>The whole biggest plate in the picture for the whole set.</li>
        <li>The normal 1× lens, at 60 fps or more if your phone offers it.</li>
        <li>Good light; a plain background behind the plate helps.</li></ul></details>
      ${AZ.err ? `<p class="azerr" role="alert">${esc(AZ.err)}</p>` : ''}
    </div>
    <h2>Recent</h2>` + (list.length ? `<div class="list split">${list.map(r => `<button class="item" data-act="azopen" data-id="${esc(r.id)}"><span class="grow"><b>${esc(exOf(r.exId).name)}</b><span class="mute">${azLine(r)}</span></span><span class="mute">${dstr(r.at)}</span></button>`).join('')}</div>` : '<p class="mute">Nothing measured yet.</p>');
}
function azHint(){
  if (AZ.step === 'open') return 'Opening the video…';
  if (AZ.plate) return 'Check that the ring sits on the outer edge of the biggest plate. Tap again to move it.';
  if (AZ.miss) return 'No plate rim found there. Tap the middle of the biggest plate.';
  return 'Tap the middle of the biggest plate.';
}
function azSetup(){
  const open = AZ.step === 'open';
  return `<div class="top"><button class="btn sm" data-act="azhome" aria-label="Back">‹ Back</button><h1>Bar speed</h1></div>
    <p class="azhint" id="azhint" aria-live="polite">${azHint()}</p>
    <div id="azslot" class="azslot"></div>` + (open ? '' : `
    <div class="azrange">
      <label><span>Start <b id="azt0v">${azT(AZ.t0)}</b></span><input type="range" id="azt0" min="0" max="${AZ.dur.toFixed(2)}" step="0.01" value="${AZ.t0.toFixed(2)}" style="--p:${azPct(AZ.t0)}" aria-label="Start of the set"></label>
      <label><span>End <b id="azt1v">${azT(AZ.t1)}</b></span><input type="range" id="azt1" min="0" max="${AZ.dur.toFixed(2)}" step="0.01" value="${AZ.t1.toFixed(2)}" style="--p:${azPct(AZ.t1)}" aria-label="End of the set"></label>
    </div>
    ${AZ.plate ? '<div class="row azsize"><span class="mute">Ring size</span><button class="btn sm" data-act="azsize" data-k="-1" aria-label="Make the ring smaller">−</button><button class="btn sm" data-act="azsize" data-k="1" aria-label="Make the ring bigger">+</button></div>' : ''}
    <div class="card azset">
      <div class="field"><span>Exercise</span><button class="btn wide soft azex" data-act="azex">${esc(exOf(AZ.exId).name)}</button></div>
      <label class="field"><span>Biggest plate</span><select id="azplate">${options([['450', 'Bumper or competition plate, 450 mm'], ['other', 'Another size']], AZ.other ? 'other' : '450')}</select></label>
      ${AZ.other ? `<label class="field"><span>Its diameter, mm</span><input id="azmm" inputmode="decimal" value="${azDiam()}"></label>` : ''}
      <label class="field"><span>Slow motion</span><select id="azslow">${options([['0', 'No, normal speed'], ['120', 'Yes, filmed at 120 fps'], ['240', 'Yes, filmed at 240 fps']], AZ.slow || 0)}</select></label>
    </div>
    <button class="btn pri wide azgo" data-act="azgo" ${AZ.plate ? '' : 'disabled'}>Measure bar speed</button>`);
}
const azPct = v => (AZ.dur > 0 ? Math.max(0, Math.min(100, v / AZ.dur * 100)) : 0).toFixed(1) + '%';
const azProgText = () => `Frame ${AZ.frames.length} of about ${AZ.expect}`;
function azRunning(){
  return `<div class="top"><h1>Measuring</h1></div>
    <p class="azhint">Following the plate through the set…</p>
    <div id="azslot" class="azslot"></div>
    <div class="azprog" role="progressbar" aria-label="Measuring" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(AZ.prog * 100)}"><span id="azbar" style="width:${(AZ.prog * 100).toFixed(1)}%"></span></div>
    <p class="mute" id="azprogtxt">${azProgText()}</p>
    <button class="btn wide" data-act="azstop">Stop</button>`;
}
const AZQ = { good:'✓ Good', check:'! Check', poor:'✕ Poor' };
const AZWHY = { lost:'plate lost for part of it', weak:'rim hard to see', fps:'low frame rate', angle:'filmed off square' };
const AZWARN = {
  fps:r => `Filmed at ${Math.round(r.fps)} fps, so a rep's start and end can be a frame off. Film at 60 fps or more for steadier numbers.`,
  angle:r => `The phone was about ${Math.round(r.angle)}° off square to the bar. The numbers allow for it, but level with the end of the bar is better.`,
  depth:r => `The bar moved toward or away from the phone (the plate's size changed ${Math.round(r.change * 100)}%). The numbers allow for it.`,
  lost:r => `The plate was lost in ${Math.round(r.lostShare * 100)}% of the frames. Reps with gaps are marked.`,
  small:() => 'The plate was small in the picture. Film a little closer for steadier numbers.',
  norep:() => 'No reps found. Check that the whole set is in the clip and that the ring sat on the outer edge of the plate.',
  short:() => 'Too few frames showed the plate to measure anything.',
  stopped:r => `Stopped at ${azT(r.stopAt || 0)}: the plate was lost there.`,
  read:() => 'The video stopped part way through, so only the part before it was measured.',
  moved:r => `The phone moved during the set (up to ${azLen(r.moved || 0)}). The numbers allow for it, but a stand is better.`
};
function azResult(rec, fresh){
  if (!rec) return head('Analyze') + '<p class="mute">This measurement was deleted.</p><button class="btn wide" data-act="azhome">Back to Analyze</button>';
  const on = azOn(rec), best = on.length ? Math.max(...on.map(r => r.mcv)) : 0, last = on.length ? on[on.length - 1].mcv : 0;
  const loss = on.length > 1 && best > 0 ? Math.max(0, (best - last) / best) : null, kept = (S.analyses || []).includes(rec), tg = fresh && azTargetText();
  const setNote = rec.set && azSetNote(rec.set);
  let h = `<div class="top"><button class="btn sm" data-act="azhome" aria-label="Back">‹ Back</button><h1>Bar speed</h1></div>
    <p class="mute azmeta"><button class="link" data-act="azex">${esc(exOf(rec.exId).name)}</button> · ${dstr(rec.at)} · ${Math.round(rec.fps)} fps${rec.slow ? ', slow motion' : ''}</p>
    <div class="stats azstats"><div class="card"><span class="mute">Reps</span><b class="num">${on.length}</b></div>
      <div class="card"><span class="mute">Best rep</span><b class="num">${on.length ? ms2(best) : '–'}<small> m/s</small></b></div>
      <div class="card"><span class="mute">Speed loss</span><b class="num">${loss == null ? '–' : Math.round(loss * 100) + '%'}</b></div></div>`;
  if (rec.reps.length) h += `<h2>Each rep</h2>${azBars(rec)}<h2>Bar path</h2>${azPathSvg(rec)}
    <h2>Reps</h2><div class="list azreps">${rec.reps.map((r, i) => `<label class="item azrep${r.on === false ? ' off' : ''}"><input type="checkbox" data-azrep="${i}" ${r.on === false ? '' : 'checked'} aria-label="Count rep ${i + 1}"><span class="grow"><b>Rep ${i + 1}</b><span class="mute">Peak ${ms2(r.pv)} m/s · ${azLen(r.rom)}${r.q !== 'good' && r.why && r.why.length ? ' · ' + r.why.map(w => AZWHY[w]).join(', ') : ''}</span></span><span class="azq ${r.q}">${AZQ[r.q] || ''}</span><span class="azv">${ms2(r.mcv)}<small> m/s</small></span></label>`).join('')}</div>
    <p class="mute azfoot">Mean speed from the moment the bar leaves the bottom to the moment it stops at the top. Untick a rep to leave it out.</p>`;
  const warn = (rec.warn || []).filter(w => AZWARN[w]);
  if (warn.length) h += `<div class="note azwarn">${warn.map(w => `<p>${esc(AZWARN[w](rec))}</p>`).join('')}</div>`;
  if (setNote) h += `<p class="azsaved">Saved to ${esc(setNote)}.</p>`;
  if (fresh && !kept) h += (tg ? `<button class="btn pri wide" data-act="azsave" data-to="target">Save to ${esc(tg)}</button>` : '')
    + `<button class="btn wide${tg ? '' : ' pri'}" data-act="azsave">Save to Recent</button>`;
  if (on.length) h += `<button class="btn wide" data-act="azsets">${rec.set ? 'Save to another set' : 'Save to a set'}</button>`;
  if (kept) h += `<button class="btn wide bad" data-act="azdel" data-id="${esc(rec.id)}">Delete this measurement</button>`;
  return h + '<button class="btn wide" data-act="aznew">Measure another video</button>';
}
function azSetNote(ref){
  const s = azSession(ref.sid), it = s && s.items[ref.i], x = it && it.sets[ref.j];
  if (!x) return '';
  return `${S.active && s === S.active ? "today's workout" : dstr(s.start)}, ${exOf(it.exId).name} set ${it.sets.slice(0, ref.j + 1).filter(y => !y.warm).length}`;
}

/* ---------- charts (one series each; the rep list above is their table) ---------- */
function azBars(rec){
  const reps = rec.reps, n = reps.length, W = 340, H = 176, L = 38, R = 10, T0 = 20, base = H - 24, tgt = +rec.tgt || 0;
  const top = Math.max(.25, tgt, ...reps.map(r => r.mcv)), step = top > 1.5 ? .5 : .25, ymax = Math.ceil((top + .03) / step) * step;
  const y = v => T0 + (base - T0) * (1 - v / ymax), slot = (W - L - R) / n, bw = Math.min(24, slot * .6);
  const on = reps.map((r, i) => i).filter(i => reps[i].on !== false);
  const best = on.length ? on.reduce((a, i) => reps[i].mcv > reps[a].mcv ? i : a) : -1, last = on.length ? on[on.length - 1] : -1;
  let g = `<text x="${L - 6}" y="10" text-anchor="end">m/s</text>`;
  for (let v = 0; v <= ymax + 1e-9; v += step){ const yy = y(v).toFixed(1); g += `<line class="${v ? 'grid' : 'base'}" x1="${L}" x2="${W - R}" y1="${yy}" y2="${yy}"/><text x="${L - 6}" y="${(+yy + 4).toFixed(1)}" text-anchor="end">${v.toFixed(2)}</text>`; }
  const bars = reps.map((r, i) => {
    const cx = L + slot * (i + .5), x = cx - bw / 2, tp = Math.min(base - 2, y(r.mcv)), rad = Math.min(4, (base - tp) / 2), off = r.on === false;
    const d = `M${x.toFixed(1)} ${base}V${(tp + rad).toFixed(1)}Q${x.toFixed(1)} ${tp.toFixed(1)} ${(x + rad).toFixed(1)} ${tp.toFixed(1)}H${(x + bw - rad).toFixed(1)}Q${(x + bw).toFixed(1)} ${tp.toFixed(1)} ${(x + bw).toFixed(1)} ${(tp + rad).toFixed(1)}V${base}Z`;
    const tip = `${ms2(r.mcv)} m/s|Rep ${i + 1}, mean speed up${off ? ', not counted' : ''}|Peak ${ms2(r.pv)} m/s · ${azLen(r.rom)}`;
    return `<g class="${off ? 'off' : 'on'}"><path class="bar${off ? ' off' : ''}" style="--i:${i}" d="${d}"/>`
      + ((i === best || i === last) && !off ? `<text class="val" x="${cx.toFixed(1)}" y="${(tp - 6).toFixed(1)}" text-anchor="middle">${ms2(r.mcv)}</text>` : '')
      + `<text x="${cx.toFixed(1)}" y="${H - 6}" text-anchor="middle">${i + 1}</text><rect class="hit" x="${(cx - slot / 2).toFixed(1)}" y="0" width="${slot.toFixed(1)}" height="${H}" tabindex="0" data-tip="${esc(tip)}" aria-label="${esc(tip.replace(/\|/g, '. '))}"/></g>`;
  }).join('');
  const t = tgt ? `<line class="tgt" x1="${L}" x2="${W - R}" y1="${y(tgt).toFixed(1)}" y2="${y(tgt).toFixed(1)}"/><text x="${W - R}" y="${(y(tgt) - 5).toFixed(1)}" text-anchor="end">Target ${ms2(tgt)}</text>` : '';
  return `<svg class="azchart azbars" viewBox="0 0 ${W} ${H}" role="img" aria-label="Mean speed of each rep on the way up, in metres per second">${g}${bars}${t}</svg>`;
}
function azPathSvg(rec){
  const on = rec.reps.filter(r => r.on !== false), from = on.length ? on[0].t0 - .6 : -Infinity, to = on.length ? on[on.length - 1].t1 + .3 : Infinity;
  const P = (rec.path || []).filter(p => p[0] >= from && p[0] <= to);
  if (P.length < 3) return '';
  const xs = P.map(p => p[1]), ys = P.map(p => p[2]), xl = Math.min(...xs), xh = Math.max(...xs), yl = Math.min(...ys), yh = Math.max(...ys);
  const xr = Math.max(.12, xh - xl), yr = Math.max(.12, yh - yl), s = Math.min(280 / xr, 180 / yr), W = 340, H = Math.round(yr * s + 46);
  const ox = W / 2 - (xl + xh) / 2 * s, oy = 14 + yh * s, X = x => (ox + x * s).toFixed(1), Y = y => (oy - y * s).toFixed(1);
  const pts = arr => arr.map(p => X(p[1]) + ',' + Y(p[2])).join(' ');
  const ups = on.map(r => P.filter(p => p[0] >= r.t0 - .02 && p[0] <= r.t1 + .02)).filter(seg => seg.length > 1);
  const bar = u() === 'kg' ? .1 : .1016;
  return `<div class="azkey" aria-hidden="true"><span><i></i>Way up, counted reps</span><span><i class="all"></i>Way down and between reps</span></div>
    <svg class="azchart azpath" viewBox="0 0 ${W} ${H}" role="img" aria-label="The bar's path seen from the side">
      <polyline class="all" points="${pts(P)}"/>${ups.map((seg, k) => `<polyline class="up" pathLength="1" style="--i:${k}" points="${pts(seg)}"/>`).join('')}
      <line class="base" x1="10" x2="${(10 + bar * s).toFixed(1)}" y1="${H - 10}" y2="${H - 10}"/><text x="10" y="${H - 16}">${u() === 'kg' ? '10 cm' : '4 in'}</text>
    </svg>`;
}
/* Hover or focus a bar for its numbers; values lead, the label follows. */
function azTip(el){
  if (!azTipEl){ azTipEl = document.createElement('div'); azTipEl.className = 'aztip'; azTipEl.setAttribute('role', 'tooltip'); document.body.appendChild(azTipEl); }
  if (!el) return azTipEl.classList.remove('on');
  const [v, ...rest] = el.dataset.tip.split('|'), b = document.createElement('b');
  b.textContent = v;
  azTipEl.replaceChildren(b, ...rest.map(t => { const d = document.createElement('div'); d.textContent = t; return d; }));
  azTipEl.classList.add('on');
  const r = el.getBoundingClientRect(), tw = azTipEl.offsetWidth, th = azTipEl.offsetHeight;
  azTipEl.style.left = Math.max(8, Math.min(innerWidth - tw - 8, r.left + r.width / 2 - tw / 2)) + 'px';
  azTipEl.style.top = Math.max(8, r.top + 8 - th) + 'px';
}
document.addEventListener('pointerover', ev => { const el = ev.target.closest && ev.target.closest('[data-tip]'); if (el || azTipEl) azTip(el); });
document.addEventListener('focusin', ev => { const el = ev.target.closest && ev.target.closest('[data-tip]'); if (el || azTipEl) azTip(el); });
document.addEventListener('scroll', () => azTipEl && azTip(null), true);

/* ---------- opening a video ---------- */
async function azOpen(file){
  const v = azVideo();
  azStop();
  if (AZ.url) URL.revokeObjectURL(AZ.url);
  Object.assign(AZ, { step:'open', file, url:URL.createObjectURL(file), plate:null, miss:false, err:null, idx:null, rec:null, t0:0, t1:0, dur:0 });
  AZ.exId = AZ.exId && S.exercises.some(e => e.id === AZ.exId) ? AZ.exId : azExDefault();
  AZ.other = azDiam() !== 450;
  render();
  const ok = await new Promise(res => {
    const off = () => { v.removeEventListener('loadeddata', yes); v.removeEventListener('error', no); clearTimeout(slow); };
    const yes = () => { off(); res(true); }, no = () => { off(); res(false); };
    const slow = setTimeout(() => { if (v.readyState >= 1) v.play().then(() => v.pause()).catch(() => {}); }, 2500);   /* some phones load nothing until asked to play */
    v.addEventListener('loadeddata', yes); v.addEventListener('error', no);
    v.src = AZ.url; v.load();
  });
  if (!ok || !v.videoWidth){ AZ.step = 'home'; AZ.err = 'This video could not be opened here. Try one recorded with the camera app.'; return render(); }
  AZ.W = v.videoWidth; AZ.H = v.videoHeight; AZ.dur = isFinite(v.duration) ? v.duration : 0; AZ.t1 = AZ.dur;
  try { AZ.idx = await mp4Index((o, n) => file.slice(o, o + n).arrayBuffer().then(b => new Uint8Array(b)), file.size); } catch (e) { AZ.idx = null; }
  if (AZ.idx){
    const dw = AZ.idx.rot % 180 ? AZ.idx.ch : AZ.idx.cw, dh = AZ.idx.rot % 180 ? AZ.idx.cw : AZ.idx.ch;
    if (dw !== AZ.W || dh !== AZ.H) AZ.idx = null;                    /* cropped or stretched: let the video element show it */
  }
  const c = azCanvas(), ps = Math.min(1, 960 / Math.max(AZ.W, AZ.H));
  c.width = Math.round(AZ.W * ps); c.height = Math.round(AZ.H * ps);
  await azShow(0);
  AZ.step = 'setup'; render(); azOverlay();
}
async function azShow(t){
  const v = azVideo();
  t = Math.min(Math.max(0, t), Math.max(0, AZ.dur - .001));
  if (!(Math.abs(v.currentTime - t) < 1e-3 && v.readyState >= 2)){
    await new Promise(res => { const fin = () => { clearTimeout(k); v.removeEventListener('seeked', fin); res(); }, k = setTimeout(fin, 2000); v.addEventListener('seeked', fin); v.currentTime = t; });
    if (v.requestVideoFrameCallback) await Promise.race([new Promise(r => v.requestVideoFrameCallback(() => r())), new Promise(r => setTimeout(r, 200))]);
  }
  const c = azCanvas(), ctx = c.getContext('2d'), ps = c.width / AZ.W;
  ctx.setTransform(ps, 0, 0, ps, 0, 0); ctx.drawImage(v, 0, 0, AZ.W, AZ.H);
}
function azOverlay(){
  const svg = azStage().querySelector('.azov'), p = AZ.plate;
  svg.setAttribute('viewBox', `0 0 ${AZ.W || 1} ${AZ.H || 1}`);
  svg.innerHTML = p && AZ.step === 'setup' ? `<ellipse class="azring-back" cx="${p.cx.toFixed(1)}" cy="${p.cy.toFixed(1)}" rx="${p.a.toFixed(1)}" ry="${p.b.toFixed(1)}"/><ellipse class="azring" pathLength="100" cx="${p.cx.toFixed(1)}" cy="${p.cy.toFixed(1)}" rx="${p.a.toFixed(1)}" ry="${p.b.toFixed(1)}"/><circle class="azdot" cx="${p.cx.toFixed(1)}" cy="${p.cy.toFixed(1)}" r="${Math.max(3, p.b * .05).toFixed(1)}"/>` : '';
}
/* The picture as it is shown, as grey values, around a point (in the shown picture's pixels). */
function azGrab(cx, cy, half){
  const c = azCanvas(), ctx = c.getContext('2d'), x0 = Math.max(0, Math.floor(cx - half)), y0 = Math.max(0, Math.floor(cy - half));
  const w = Math.min(c.width, Math.ceil(cx + half)) - x0, h = Math.min(c.height, Math.ceil(cy + half)) - y0;
  return { g:grayOf(ctx.getImageData(x0, y0, w, h).data, w, h), w, h, x0, y0 };
}
function azTap(ev){
  if (AZ.step !== 'setup') return;
  const c = azCanvas(), r = c.getBoundingClientRect(), ps = c.width / AZ.W;
  const x = (ev.clientX - r.left) / r.width * c.width, y = (ev.clientY - r.top) / r.height * c.height;
  const md = Math.min(c.width, c.height), rMax = .45 * md, win = Math.round(Math.max(24, .12 * Math.max(c.width, c.height)));
  const img = azGrab(x, y, rMax + win + 3), p = findPlate(img, x, y, Math.max(6, .03 * md), rMax, win);
  const f = p && plateFit(img, p);
  if (f && f.ok && Math.hypot(f.cx - x, f.cy - y) < Math.max(f.a, f.b)){
    AZ.plate = { cx:f.cx / ps, cy:f.cy / ps, a:f.a / ps, b:f.b / ps }; AZ.miss = false;
    if (navigator.vibrate) try { navigator.vibrate(8); } catch (e) {}
  } else { AZ.plate = null; AZ.miss = true; }
  render(); azOverlay();
}
/* The start and end sliders show the frame under them while dragged; the setup frame is always the start frame. */
async function azRange(el, done){
  const start = el.id === 'azt0', t = +el.value;
  if (start) AZ.t0 = Math.min(t, Math.max(0, AZ.t1 - .5)); else AZ.t1 = Math.max(t, Math.min(AZ.dur, AZ.t0 + .5));
  const lab = $(start ? '#azt0v' : '#azt1v'); if (lab) lab.textContent = azT(start ? AZ.t0 : AZ.t1);
  el.style.setProperty('--p', azPct(start ? AZ.t0 : AZ.t1));
  if (start && AZ.plate){ AZ.plate = null; azOverlay(); }              /* a new first frame: the plate is somewhere else */
  if (!done){
    if (AZ.seeking) return;
    AZ.seeking = true;
    try { await azShow(start ? AZ.t0 : AZ.t1); } finally { AZ.seeking = false; }
    return;
  }
  while (AZ.seeking) await new Promise(r => setTimeout(r, 30));
  AZ.seeking = true;
  try { await azShow(AZ.t0); } finally { AZ.seeking = false; }
  el.value = (start ? AZ.t0 : AZ.t1).toFixed(2);
  render(); azOverlay();
}

/* ---------- measuring ---------- */
async function azCanDecode(ix){
  try { const s = await VideoDecoder.isConfigSupported({ codec:ix.codec, description:ix.desc, codedWidth:ix.cw, codedHeight:ix.ch }); return !!s.supported; }
  catch (e) { return false; }
}
/* Frames straight from the file: from the last keyframe before the start, in decode order, each handed over with its own
   timestamp and closed straight away. */
async function azDecode(file, ix, t0, t1, onFrame){
  let i0 = 0, err = null;
  for (let i = 0; i < ix.n; i++) if (ix.key[i] && ix.pts[i] <= t0 + 1e-6) i0 = i;
  const dec = new VideoDecoder({
    output:fr => { const t = fr.timestamp / 1e6; try { if (!err && !AZ.stop && t >= t0 - 1e-4 && t <= t1 + 1e-4) onFrame(fr, t); } catch (e) { err = err || e; } finally { fr.close(); } },
    error:e => { err = err || e; }
  });
  dec.configure({ codec:ix.codec, description:ix.desc, codedWidth:ix.cw, codedHeight:ix.ch });
  for (let i = i0; i < ix.n && !err && !AZ.stop;){
    let j = i, bytes = 0;
    while (j < ix.n && bytes < 4e6 && (j === i || ix.off[j] === ix.off[j - 1] + ix.size[j - 1])){ bytes += ix.size[j]; j++; }
    const buf = new Uint8Array(await file.slice(ix.off[i], ix.off[i] + bytes).arrayBuffer());
    for (let s = i, o = 0; s < j && !err && !AZ.stop; o += ix.size[s], s++){
      dec.decode(new EncodedVideoChunk({ type:ix.key[s] ? 'key' : 'delta', timestamp:Math.round(ix.pts[s] * 1e6), data:buf.subarray(o, o + ix.size[s]) }));
      while (dec.decodeQueueSize > 6 && !err) await new Promise(r => setTimeout(r, 1));
    }
    if (ix.dts[j - 1] > t1 + .3) break;
    i = j;
    await new Promise(r => setTimeout(r, 0));
  }
  if (!err && !AZ.stop) await dec.flush().catch(e => { err = err || e; });
  try { dec.close(); } catch (e) {}
  if (err) throw err;
}
/* Without a decoder: the video plays slowly (about 20 frames a second) and each frame is read as it is shown. */
function azPlay(v, t0, t1, onFrame){
  return new Promise((res, rej) => {
    if (!v.requestVideoFrameCallback) return rej(new Error('rvfc'));
    let n = 0, last = null, dmin = Infinity, done = false;
    const end = () => { if (done) return; done = true; v.pause(); v.playbackRate = 1; res(); };
    const cb = (now, md) => {
      if (done) return;
      const t = md.mediaTime;
      if (last != null && t - last > 1e-4) dmin = Math.min(dmin, t - last);
      last = t; n++;
      if (n === 6 && isFinite(dmin)) v.playbackRate = Math.min(1, Math.max(.0625, 20 * dmin));
      try { if (t >= t0 - 1e-3 && t <= t1 + 1e-3) onFrame(v, t); } catch (e) { done = true; v.pause(); return rej(e); }
      if (t >= t1 || v.ended || AZ.stop) end(); else v.requestVideoFrameCallback(cb);
    };
    v.addEventListener('ended', end, { once:true });
    const go = () => { v.playbackRate = .25; v.requestVideoFrameCallback(cb); v.play().catch(e => { if (!done){ done = true; rej(e); } }); };
    if (Math.abs(v.currentTime - t0) < 1e-3) go(); else { v.addEventListener('seeked', go, { once:true }); v.currentTime = t0; }
  });
}
function azStop(){ if (AZ.step === 'run') AZ.stop = 'user'; const v = azEl && azVideo(); if (v && !v.paused) v.pause(); }
/* The phone moving: each frame is also drawn small (384 pixels wide); a few well textured background patches from the
   first frame are found again in it, and where they agree, that is how far the picture has moved (in shown pixels). */
function azCam(src, rot, cw, ch, first){
  const f = Math.min(1, 384 / AZ.W), w = Math.round(AZ.W * f), h = Math.round(AZ.H * f);
  if (!azLow) azLow = document.createElement('canvas');
  if (azLow.width !== w || azLow.height !== h){ azLow.width = w; azLow.height = h; }
  const ctx = azLow.getContext('2d', { willReadFrequently:true });
  ctx.setTransform(f, 0, 0, f, 0, 0); azRot(ctx, rot, cw, ch); ctx.drawImage(src, 0, 0, cw, ch);
  const img = { g:grayOf(ctx.getImageData(0, 0, w, h).data, w, h), w, h, x0:0, y0:0 };
  if (first){ AZ.anchors = pickAnchors(img, AZ.plate.cx * f, Math.max(AZ.plate.a, AZ.plate.b) * f, 14); AZ.camPrev = { x:0, y:0 }; return { x:0, y:0 }; }
  if (!AZ.anchors || AZ.anchors.length < 2) return null;
  const c = cameraShift(img, AZ.anchors, 6, AZ.camPrev);
  if (c) AZ.camPrev = c;
  return c && { x:c.x / f, y:c.y / f };
}
/* One frame: the tracker (trackStep in speed.js) asks for a small crop around where the plate is heading, drawn at a scale
   where the plate is about 112 pixels tall. Its centre and size are kept for every frame, in the shown picture's pixels. */
function azStep(src, t, tr, rot, cw, ch){
  if (AZ.stop) return;
  const k = AZ.k;
  /* the frame is shrunk once to the working size, with the browser's best smoothing (a plain shrink to a third skips
     pixels and leaves the rim jagged), and every part that is looked at is cut from that */
  const Wk = Math.round(AZ.W * k), Hk = Math.round(AZ.H * k);
  if (!azCrop) azCrop = document.createElement('canvas');
  if (azCrop.width !== Wk || azCrop.height !== Hk){ azCrop.width = Wk; azCrop.height = Hk; }
  const cx2 = azCrop.getContext('2d', { willReadFrequently:true });
  cx2.imageSmoothingEnabled = true; cx2.imageSmoothingQuality = 'high';
  cx2.setTransform(k, 0, 0, k, 0, 0); azRot(cx2, rot, cw, ch); cx2.drawImage(src, 0, 0, cw, ch);
  const G = grayOf(cx2.getImageData(0, 0, Wk, Hk).data, Wk, Hk);
  /* a half-size copy, to tell at the end what moves from what does not (stillOf, moving) */
  const lw = Wk >> 1, lh = Hk >> 1, low = new Uint8Array(lw * lh);
  for (let y = 0; y < lh; y++) for (let x = 0; x < lw; x++){ const i = 2 * y * Wk + 2 * x; low[y * lw + x] = (G[i] + G[i + 1] + G[i + Wk] + G[i + Wk + 1]) / 4; }
  const grab = (x0, y0, w, h) => {
    x0 = Math.max(0, x0 | 0); y0 = Math.max(0, y0 | 0); w = Math.min(Wk - x0, w | 0); h = Math.min(Hk - y0, h | 0);
    const o = new Float32Array(w * h);
    for (let j = 0; j < h; j++) o.set(G.subarray((y0 + j) * Wk + x0, (y0 + j) * Wk + x0 + w), j * w);
    return { g:o, w, h, x0, y0 };
  };
  const f = trackStep(tr, t, AZ.W * k, AZ.H * k, grab);
  if (!f) return;
  /* every circle of the plate's size in a band around it, for choosing the whole path at the end (azPath) */
  const [bx0, bx1] = AZ.band, pl = AZ.plate;
  /* the full search every 4th frame and whenever the tracker is unsure; in between its answer is the one candidate */
  const n = AZ.frames.length, full = !f.ok || !f.sure || n % 4 === 0;
  const c = full ? plateCands(grab(bx0, 0, bx1 - bx0, Hk), { b0:pl.b * k, asp:pl.a / pl.b, extra:f.ok ? f : null, local:true })
    : [{ x:f.cx, y:f.cy, a:f.a, b:f.b, s:.5, inl:f.inl || 0, src:2 }];
  const cam = AZ.frames.length % 3 ? null : azCam(src, rot, cw, ch, !AZ.frames.length);   /* every third frame is plenty for a phone drifting */
  AZ.frames.push({ t, x:f.cx / k, y:f.cy / k, a:f.a / k, b:f.b / k, ok:f.ok, sure:f.sure, inl:f.inl, cam, c, low });
  if (tr.lost > 3){ AZ.stop = 'lost'; AZ.stopAt = t; }
  AZ.prog = Math.min(1, (t - AZ.t0) / Math.max(1e-3, AZ.t1 - AZ.t0));
  azRunPaint(src, rot, cw, ch);
}
/* While measuring, the picture shows the frame being read, the ring on the plate and the path so far (about 16 times a
   second, so the reading is not slowed down). */
function azRunPaint(src, rot, cw, ch){
  const now = performance.now();
  if (now - azPaintAt < 60) return;
  azPaintAt = now;
  const c = azCanvas(), ctx = c.getContext('2d'), ps = c.width / AZ.W;
  ctx.setTransform(ps, 0, 0, ps, 0, 0); azRot(ctx, rot, cw, ch); ctx.drawImage(src, 0, 0, cw, ch);
  ctx.setTransform(ps, 0, 0, ps, 0, 0);
  const pts = AZ.frames.slice(-300).filter(f => f.ok), f = AZ.frames[AZ.frames.length - 1];
  const stroke = (col, wd, draw) => { ctx.beginPath(); draw(); ctx.strokeStyle = col; ctx.lineWidth = wd / ps; ctx.lineJoin = ctx.lineCap = 'round'; ctx.stroke(); };
  if (pts.length > 1) for (const [col, wd] of [['rgba(0,0,0,.45)', 5], ['#5CB97E', 2.5]]) stroke(col, wd, () => pts.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
  if (f) for (const [col, wd] of [['rgba(0,0,0,.45)', 6], [f.ok ? '#5CB97E' : '#FF9A8F', 3]]) stroke(col, wd, () => ctx.ellipse(f.x, f.y, f.a, f.b, 0, 0, 2 * Math.PI));
  const bar = $('#azbar'); if (bar){ bar.style.width = (AZ.prog * 100).toFixed(1) + '%'; bar.parentNode.setAttribute('aria-valuenow', Math.round(AZ.prog * 100)); }
  const tx = $('#azprogtxt'); if (tx) tx.textContent = azProgText();
}
/* The plate's path through the whole set, chosen from each frame's circles (bestPath); the frames then carry it. */
function azPath(){
  const k = AZ.k, pl = AZ.plate, fr = AZ.frames.filter(f => f.c);
  if (fr.length < 3) return;
  const lw = Math.round(AZ.W * k) >> 1, lh = Math.round(AZ.H * k) >> 1, B = stillOf(fr.map(f => f.low), lw, lh);
  fr.forEach(f => f.c.forEach(c => { c.mv = moving(f.low, B, lw, lh, 2, c.x, c.y, c.b); }));
  const pick = bestPath(fr, { x:pl.cx * k, y:pl.cy * k }, pl.b * k);
  if (pick.filter(Boolean).length < .5 * fr.length) return;              /* too little found: keep what the tracker had */
  fr.forEach((f, i) => {
    const p = pick[i];
    /* where the path agrees with the tracker, the tracker's own fit (finer) stands */
    if (f.ok && (f.sure || (p && Math.hypot(p.x / k - f.x, p.y / k - f.y) < .1 * pl.b))){}   /* a sure tracker frame stands */
    else if (p) Object.assign(f, { x:p.x / k, y:p.y / k, a:p.a / k, b:p.b / k, ok:true, inl:p.inl });
    else f.ok = false;
    delete f.c; delete f.low;
  });
}
async function azRun(){
  const pl = AZ.plate;
  if (!pl || AZ.step !== 'setup') return;
  AZ.k = Math.min(1, Math.max(.12, AZ_PX / pl.b));
  AZ.band = [Math.max(0, Math.floor((pl.cx - 4 * pl.b) * AZ.k)), Math.min(Math.round(AZ.W * AZ.k), Math.ceil((pl.cx + 4 * pl.b) * AZ.k))];
  Object.assign(AZ, { frames:[], stop:false, stopAt:null, prog:0, step:'run', readErr:false, expect:Math.max(1, Math.round((AZ.t1 - AZ.t0) * ((AZ.idx && AZ.idx.fps) || 30))) });
  render(); azOverlay();
  const fresh = () => trackStart({ cx:pl.cx * AZ.k, cy:pl.cy * AZ.k, a:pl.a * AZ.k, b:pl.b * AZ.k });
  let tr = fresh(), way = 'play';
  const play = () => { AZ.way = 'play'; return azPlay(azVideo(), AZ.t0, AZ.t1, (v, t) => azStep(v, t, tr, 0, AZ.W, AZ.H)); };
  try {
    if (AZ.idx && window.VideoDecoder && window.EncodedVideoChunk && !AZ.forcePlay && await azCanDecode(AZ.idx)) way = 'decode';
    AZ.way = way;
    if (way === 'decode') await azDecode(AZ.file, AZ.idx, AZ.t0, AZ.t1, (fr, t) => azStep(fr, t, tr, AZ.idx.rot, AZ.idx.cw, AZ.idx.ch));
    else await play();
  } catch (e) {
    if (way === 'decode' && AZ.frames.length < 3 && !AZ.stop){
      AZ.frames = []; tr = fresh();
      try { await play(); } catch (e2) { AZ.readErr = true; }
    } else if (!AZ.stop) AZ.readErr = true;
  }
  if (AZ.step !== 'run') return;
  if (AZ.stop === 'user'){ AZ.step = 'setup'; render(); await azShow(AZ.t0); azOverlay(); return; }
  if (!AZ.frames.length){ AZ.step = 'home'; AZ.err = 'This video could not be read here. Try one recorded with the camera app.'; return render(); }
  azPath();
  const r = analyseTrack(AZ.frames, { W:AZ.W, H:AZ.H, diam:azDiam() / 1000, capture:+AZ.slow || 0, fullPx:2 * pl.b });
  if (AZ.stopAt != null) r.warn.push('stopped');
  if (AZ.readErr) r.warn.push('read');
  const t = AZ.target && azSession(AZ.target.sid), x = t && t.items[AZ.target.i] && t.items[AZ.target.i].sets[AZ.target.j];
  AZ.rec = { id:uid(), at:Date.now(), exId:AZ.exId, diam:azDiam(), fps:+r.fps.toFixed(2), slow:+AZ.slow || 0, angle:+r.angle.toFixed(1), change:+(r.change || 0).toFixed(3),
    lostShare:+(r.lostShare || 0).toFixed(3), moved:+(r.moved || 0).toFixed(3), warn:r.warn, stopAt:AZ.stopAt, path:r.path, tgt:x && x.t && x.t.mode === 'speed' ? +x.t.speed || .75 : 0,
    reps:r.reps.map(q => ({ t0:+q.t0.toFixed(3), t1:+q.t1.toFixed(3), mcv:+q.mcv.toFixed(3), pv:+q.pv.toFixed(3), rom:+q.rom.toFixed(3), q:q.q, why:q.why })) };
  AZ.step = 'done'; render(); setY(0);
}

/* ---------- saving ---------- */
function azKeep(rec){ S.analyses = S.analyses || []; if (!S.analyses.includes(rec)) S.analyses.push(rec); }
/* The set's m/s box gets the average of the counted reps; every counted rep is kept with it. */
function azPut(rec, ref, quiet){
  const s = azSession(ref.sid), x = s && s.items[ref.i] && s.items[ref.i].sets[ref.j];
  if (!x){ if (!quiet) toast('That set is no longer there.'); return false; }
  const on = azOn(rec);
  if (!on.length){ if (!quiet) toast('No counted reps to save.'); return false; }
  const best = on.reduce((p, r) => p + r.mcv, 0) / on.length;           /* the set's speed: the average of its counted reps */
  x.v = +ms2(best); x.vr = on.map(r => +ms2(r.mcv)); x.az = rec.id;
  rec.set = { sid:s.id, i:+ref.i, j:+ref.j };
  if (AZ.target && AZ.target.sid === s.id && AZ.target.i === +ref.i && AZ.target.j === +ref.j) AZ.target = null;   /* done with it */
  azKeep(rec); save();
  if (!quiet){ closeSheet(); toast(`Saved ${ms2(best)} m/s to the set`); render(); }
  return true;
}
function azSets(rec){
  if (!isPower(exOf(rec.exId))) return sheet(`<h2>Save to a set</h2><p class="mute">Only power and explosive lifts keep a bar speed on their sets. ${esc(exOf(rec.exId).name)} is not one, but you can still save this measurement to Recent. If you do it for speed, turn on Explosive in its details.</p><button class="btn wide" data-act="close">OK</button>`);
  const rows = [], add = (s, when) => s.items.forEach((it, i) => { if (it.exId !== rec.exId) return; let n = 0; it.sets.forEach((x, j) => { if (!x.warm){ n++; rows.push({ sid:s.id, i, j, n, when, x }); } }); });
  if (S.active) add(S.active, 'Now');
  [...S.sessions].reverse().filter(s => s.items.some(it => it.exId === rec.exId)).slice(0, 6).forEach(s => add(s, dstr(s.start)));
  const on = azOn(rec), best = on.length ? on.reduce((p, r) => p + r.mcv, 0) / on.length : 0, name = exOf(rec.exId).name;
  sheet(`<h2>Save to a set</h2><p class="mute">${esc(name)}. The set's bar speed becomes the average of the counted reps, ${ms2(best)} m/s.</p>`
    + (rows.length ? `<div class="list">${rows.map(r => `<button class="item" data-act="azput" data-sid="${esc(r.sid)}" data-i="${r.i}" data-j="${r.j}"><span class="grow"><b>${r.when} · set ${r.n}</b><span class="mute">${esc(azSetText(r.x))}</span></span>${+r.x.v ? `<span class="mute">${ms2(+r.x.v)} m/s</span>` : ''}</button>`).join('')}</div>`
      : `<p class="mute">No ${esc(name)} sets logged yet. Log the set in a workout, then save to it from here or from Recent.</p>`)
    + '<button class="btn wide" data-act="close">Cancel</button>', { rec });
}
/* From a set's menu in a workout: measure for that set. */
function azFor(d){
  const s = sessionOf(d.sid), it = s && s.items[d.i];
  if (it){ AZ.target = { sid:s.id, i:+d.i, j:+d.j, exId:it.exId }; AZ.exId = it.exId; }
  if (AZ.step !== 'run'){ AZ.step = 'home'; AZ.rec = null; AZ.err = null; }
  tab('analyze');
}
const azRec = () => AZ.step === 'view' ? (S.analyses || []).find(r => r.id === AZ.viewId) : AZ.rec;

Object.assign(ACT, {
  azhome(){ azStop(); AZ.step = 'home'; AZ.err = null; render(); setY(0); },
  aznew(){ azStop(); AZ.step = 'home'; AZ.rec = null; AZ.err = null; render(); const f = $('#azfile'); if (f) f.click(); },
  azuntarget(){ AZ.target = null; render(); },
  azex(){ picker('Exercise', null, id => { AZ.exId = id; set_().azEx = id; const rec = (AZ.step === 'done' || AZ.step === 'view') && azRec(); if (rec){ rec.exId = id; if ((S.analyses || []).includes(rec)) save(); } save(); render(); if (AZ.step === 'setup') azOverlay(); }); },
  azsize(d){
    const p = AZ.plate; if (!p) return;
    const c = azCanvas(), ps = c.width / AZ.W, m = +d.k > 0 ? 1.06 : 1 / 1.06, a = p.a * m * ps, b = p.b * m * ps;
    const img = azGrab(p.cx * ps, p.cy * ps, Math.max(a, b) * 1.4 + 6), f = fitRim(img, { cx:p.cx * ps, cy:p.cy * ps, a, b }, { band:.05 });
    AZ.plate = f.ok && Math.abs(f.b / b - 1) < .05 ? { cx:f.cx / ps, cy:f.cy / ps, a:f.a / ps, b:f.b / ps } : { cx:p.cx, cy:p.cy, a:a / ps, b:b / ps };
    azOverlay();
  },
  azgo(){ azRun(); },
  azstop(){ AZ.stop = 'user'; const v = azVideo(); if (!v.paused) v.pause(); },
  azsave(d){
    const rec = AZ.rec; if (!rec) return;
    if (d.to === 'target' && AZ.target) return azPut(rec, AZ.target);
    azKeep(rec); save(); toast('Saved in Recent'); render();
  },
  azsets(){ const rec = azRec(); if (rec) azSets(rec); },
  azput(d){ const rec = sheetCtx && sheetCtx.rec; if (rec) azPut(rec, d); },
  azopen(d){ AZ.viewId = d.id; AZ.step = 'view'; render(); setY(0); },
  azdel(d){ ask('Delete this measurement?', 'It is removed from Recent. A speed already saved to a set stays there.', 'Delete', () => { S.analyses = (S.analyses || []).filter(r => r.id !== d.id); if (AZ.rec && AZ.rec.id === d.id) AZ.rec = null; save(); AZ.step = 'home'; render(); }, true); }
});
/* the controls on the Analyze screens */
document.addEventListener('input', ev => { const el = ev.target; if (el.id === 'azt0' || el.id === 'azt1') azRange(el, false); });
document.addEventListener('change', ev => {
  const el = ev.target;
  if (el.id === 'azt0' || el.id === 'azt1') azRange(el, true);
  else if (el.id === 'azplate'){ AZ.other = el.value === 'other'; if (!AZ.other && azDiam() !== 450){ set_().plateMm = 450; save(); } render(); azOverlay(); }
  else if (el.id === 'azmm'){ const n = toNum(el.value); if (n >= 100 && n <= 600){ set_().plateMm = n; save(); } else { toast('Enter the plate diameter in mm, from 100 to 600.'); el.value = azDiam(); } }
  else if (el.id === 'azslow') AZ.slow = +el.value;
  else if (el.dataset && el.dataset.azrep != null){
    const rec = azRec(); if (!rec) return;
    const r = rec.reps[+el.dataset.azrep]; if (!r) return;
    if (el.checked) delete r.on; else r.on = false;
    if (rec.set) azPut(rec, rec.set, true);
    else if ((S.analyses || []).includes(rec)) save();
    render();
  }
});
