const assert = require('assert');
const fs = require('fs');
const path = require('path');
const sp = require('../src/speed.js');
const near = (a, b, tol, msg) => assert(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b} (±${tol})`);

/* ---------- codec strings ---------- */
assert.strictEqual(sp.hevcCodec('hvc1', [1, 0x01, 0x60, 0, 0, 0, 0xB0, 0, 0, 0, 0, 0, 93]), 'hvc1.1.6.L93.B0', 'HEVC Main');
assert.strictEqual(sp.hevcCodec('hvc1', [1, 0x02, 0x20, 0, 0, 0, 0xB0, 0, 0, 0, 0, 0, 120]), 'hvc1.2.4.L120.B0', 'HEVC Main 10');
assert.strictEqual(sp.hevcCodec('hev1', [1, 0x21, 0x60, 0, 0, 0, 0x90, 0, 0, 0, 0, 0, 153]), 'hev1.1.6.H153.90', 'high tier');

/* ---------- MP4 and MOV index (fixtures made with ffmpeg; expected values from ffprobe) ---------- */
const reader = file => { const d = fs.readFileSync(path.join(__dirname, 'fixtures', file)); return [(o, n) => Promise.resolve(new Uint8Array(d.buffer, d.byteOffset + o, n)), d.length]; };
(async () => {
  const pts = [0, .1, .033333, .066667, .166667, .133333, .2, .3, .233333, .266667, .366667, .333333];
  for (const [file, first] of [['bframes.mp4', 1004], ['bframes_end.mp4', 40]]){
    const ix = await sp.mp4Index(...reader(file));
    assert.strictEqual(ix.codec.slice(0, 5), 'avc1.', file);
    assert.strictEqual(ix.n, 12, file + ' samples');
    assert.strictEqual(ix.cw, 64); assert.strictEqual(ix.ch, 48); assert.strictEqual(ix.rot, 0);
    pts.forEach((p, i) => near(ix.pts[i], p, 1e-5, `${file} pts ${i}`));
    near(ix.dts[0], -.066667, 1e-5, file + ' dts 0');
    assert.strictEqual(ix.off[0], first, file + ' first offset');
    assert.strictEqual(ix.size[0], 1492); assert.strictEqual(ix.size[1], 45);
    assert.deepStrictEqual(Array.from(ix.key), [1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0], file + ' keyframes');
    near(ix.fps, 30, .01, file + ' fps');
  }
  const mov = await sp.mp4Index(...reader('rot90.mov'));
  assert.strictEqual(mov.rot, 90, 'portrait rotation');
  assert.strictEqual(mov.n, 6);
  assert.strictEqual(mov.off[1], 2173);
  near(mov.fps, 60, .01, 'mov fps');
  await assert.rejects(sp.mp4Index(() => Promise.resolve(new Uint8Array([0x1A, 0x45, 0xDF, 0xA3, 0x93, 0x42, 0x82, 0x88, 0, 0, 0, 0, 0, 0, 0, 0])), 4000), /not-mp4/, 'a WebM file is refused');
  console.log('mp4 index ok');
})().catch(e => { console.error(e); process.exit(1); });

/* ---------- finding and fitting the plate on drawn pictures ---------- */
let seed = 7;
const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
/* A plate (an ellipse) with a hub, on a background with a gradient, a dark block (the lifter) and noise. 4x4 samples per pixel. */
function scene({ w = 320, h = 260, cx, cy, a, b, plate = 38, back = 150, noise = 6 }){
  const g = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++){
    let v = 0;
    for (let sy = 0; sy < 4; sy++) for (let sx = 0; sx < 4; sx++){
      const X = x + (sx + .5) / 4, Y = y + (sy + .5) / 4, dx = (X - cx) / a, dy = (Y - cy) / b, r = Math.hypot(dx, dy);
      let c = back + .15 * X - .1 * Y;
      if (X > cx - .2 * a && X < cx + 1.6 * a && Y > cy - 2.2 * b && Y < cy + 2 * b) c = 70;       /* the lifter, behind */
      if (r < 1) c = plate;
      if (r < .93 && r > .88) c = plate + 25;                                                       /* a raised ring on the face */
      if (r < .14) c = 185;                                                                          /* the hub */
      v += c;
    }
    g[y * w + x] = v / 16 + (rnd() - .5) * 2 * noise;
  }
  return { g, w, h, x0:0, y0:0 };
}
{
  const img = scene({ cx:151.3, cy:128.7, a:56, b:56 });
  const h0 = sp.findPlate(img, 158, 120, 8, 110, 40);
  const f = sp.plateFit(img, h0);
  assert(f.ok, 'rim found');
  near(f.cx, 151.3, .2, 'centre x'); near(f.cy, 128.7, .2, 'centre y');
  near(f.a, 56, .4, 'width'); near(f.b, 56, .4, 'height');
  const t = sp.fitRim(img, { cx:150, cy:130, a:56, b:56 }, { band:.12 });
  near(t.cx, 151.3, .2, 'tracked x'); near(t.cy, 128.7, .2, 'tracked y');
  /* the plate's look from its centre out matches itself, and not a centre a third of a radius off */
  const prof = sp.ringProfile(img, 151.3, 128.7, 56, 56);
  near(sp.profileMatch(prof, sp.ringProfile(img, 151.8, 128.2, 56, 56)), 1, .02, 'same look');
  assert(sp.profileMatch(prof, sp.ringProfile(img, 151.3, 128.7 + 19, 56, 56)) < .8, 'a centre off by a third of a radius looks different');
  const p = sp.findPlate(img, 158, 120, 8, 110, 40);
  assert(p, 'plate found from a tap');
  near(p.cx, 151.3, 2, 'hough x'); near(p.cy, 128.7, 2, 'hough y'); near(p.r, 56, 2, 'hough r (the rim, not the ring or the hub)');
}
{
  /* filmed about 18 degrees off square: the plate is narrower than it is tall */
  const img = scene({ cx:160.6, cy:130.2, a:53.2, b:56 });
  const h0 = sp.findPlate(img, 166, 124, 8, 110, 40);
  assert(h0, 'found off square');
  const f = sp.plateFit(img, h0);
  near(f.a, 53.2, .5, 'narrow width'); near(f.b, 56, .5, 'true height');
  near(f.cx, 160.6, .25, 'ellipse x'); near(f.cy, 130.2, .25, 'ellipse y');
}
{
  /* a hand over a third of the rim is ignored */
  const img = scene({ cx:150, cy:130, a:50, b:50 });
  for (let y = 70; y < 200; y++) for (let x = 168; x < 230; x++) img.g[y * img.w + x] = 205;
  const f = sp.fitRim(img, { cx:149, cy:131, a:50, b:50 }, { band:.12 });
  assert(f.ok, 'fits with a third hidden');
  /* the dark block behind meets the rim at the hand's corner, which pulls the fit a little (under 1% of the radius) */
  near(f.cx, 150, .4, 'occluded x'); near(f.cy, 130, .3, 'occluded y');
}
{
  /* a fast bar smears the plate up and down. Started from a size 6% too small or too big, the fit must find the rim's
     size, not stay near the guess (which let the size creep on real footage until the right fit was refused) */
  let s2 = 11; const rnd2 = () => (s2 = (s2 * 1103515245 + 12345) % 2147483648) / 2147483648;   /* its own, so the cases after keep theirs */
  const blurred = L => {
    const w = 320, h = 260, g0 = new Float32Array(w * h), g = new Float32Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++){ let v = 0;
      for (let sy = 0; sy < 4; sy++) for (let sx = 0; sx < 4; sx++){ const X = x + (sx + .5) / 4, Y = y + (sy + .5) / 4, r = Math.hypot(X - 160, Y - 130);
        let c = 150 + 60 * (Math.floor(X / 9) % 2);                                                  /* a rack behind: bars */
        if (r < 50) c = 38; if (r < 46.5 && r > 44) c = 60; if (r < 7) c = 185; v += c; }
      g0[y * w + x] = v / 16; }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++){ let s = 0, n = 0; for (let j = -L / 2; j <= L / 2; j++){ const Y = Math.round(y + j); if (Y >= 0 && Y < h){ s += g0[Y * w + x]; n++; } } g[y * w + x] = s / n + (rnd2() - .5) * 8; }
    return { g, w, h, x0:0, y0:0 };
  };
  const img = blurred(10);
  for (const s of [.94, 1.06]){
    const f = sp.fitRim(img, { cx:160, cy:130, a:50 * s, b:50 * s }, { band:.12 });
    assert(f.ok, 'blurred rim found'); near(f.b, 50, 1.4, `blurred rim size from a guess ${s}`); near(f.cy, 130, .3, `blurred rim height from a guess ${s}`);
  }
  near(sp.fitRim(blurred(6), { cx:160, cy:130, a:53, b:53 }, { band:.12 }).b, 50, .5, 'lightly blurred rim size');
}
{
  /* a plate cut off by the left edge of the frame, in front of a rack (uprights, every 9 px), with grip holes; tapped on
     a grip hole, off its centre. The rack makes votes for centres everywhere; the plate's centre still stands out. */
  let s3 = 5; const rnd3 = () => (s3 = (s3 * 1103515245 + 12345) % 2147483648) / 2147483648;
  const rack = (cx, cy, R) => {
    const w = 320, h = 260, g = new Float32Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++){ let v = 0;
      for (let sy = 0; sy < 4; sy++) for (let sx = 0; sx < 4; sx++){ const X = x + (sx + .5) / 4, Y = y + (sy + .5) / 4, r = Math.hypot(X - cx, Y - cy);
        let c = 120 + 80 * (Math.floor(X / 9) % 2) + .2 * Y;
        if (r < R) c = 38; if (r < .93 * R && r > .88 * R) c = 60; if (r < .14 * R) c = 185;
        if (((X - cx) / (.28 * R)) ** 2 + ((Y - cy + .6 * R) / (.12 * R)) ** 2 < 1) c = 170;                 /* grip holes, the room behind */
        if (((X - cx) / (.28 * R)) ** 2 + ((Y - cy - .6 * R) / (.12 * R)) ** 2 < 1) c = 170;
        v += c; }
      g[y * w + x] = v / 16 + (rnd3() - .5) * 8; }
    return { g, w, h, x0:0, y0:0 };
  };
  const img = rack(36, 130, 50);
  for (const [tx, ty, what] of [[36, 100, 'grip hole'], [60, 150, 'off centre'], [14, 128, 'by the frame edge']]){
    const p = sp.findPlate(img, tx, ty, 8, 117, 31), f = p && sp.plateFit(img, p);
    assert(f && f.ok, 'plate cut off by the frame found from a tap on the ' + what);
    near(f.cx, 36, .6, `cut-off plate x (${what})`); near(f.cy, 130, .6, `cut-off plate y (${what})`); near(f.b, 50, .8, `cut-off plate size (${what})`);
  }
  /* tracked as it slides out of the frame until 60% of it is gone: the centre is followed and its size kept */
  const tr = sp.trackStart({ cx:100, cy:130, a:50, b:50 });
  let last;
  for (let k = 0; k <= 12; k++){
    const cx = 100 - 8.5 * k, im = rack(cx, 130, 50);
    last = sp.trackStep(tr, k / 60, im.w, im.h, (x0, y0, w, h) => { const o = new Float32Array(w * h); for (let j = 0; j < h; j++) o.set(im.g.subarray((y0 + j) * im.w + x0, (y0 + j) * im.w + x0 + w), j * w); return { g:o, w, h, x0, y0 }; });
    assert(last.ok, `followed at ${cx.toFixed(1)}`); near(last.cx, cx, .6, `followed x at ${cx.toFixed(1)}`);
  }
  near(last.b, 50, 1, 'size kept while mostly out of the frame');
}
{
  /* the phone moving: a textured picture moved 2.3 px right and 1.6 px up is found to have moved that much */
  const w = 160, h = 120, base = new Float32Array(w * h), noise = new Float32Array(w * h).map(() => rnd() * 255);
  /* a background like a wall or a rack: random texture, blurred so it has coarse and fine detail */
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++){ let s = 0, c = 0; for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++){ const X = x + i, Y = y + j; if (X >= 0 && Y >= 0 && X < w && Y < h){ s += noise[Y * w + X]; c++; } } base[y * w + x] = s / c; }
  const img0 = { g:base, w, h, x0:0, y0:0 }, moved = { g:new Float32Array(w * h), w, h, x0:0, y0:0 };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++){ const v = sp.pix(img0, x + .5 - 2.3, y + .5 + 1.6); moved.g[y * w + x] = v === v ? v : 120; }
  const anchors = sp.pickAnchors(img0, 80, 6, 14);
  assert(anchors.length >= 2, 'anchors found');
  const c = sp.cameraShift(moved, anchors, 6, null);
  assert(c, 'camera shift found');
  near(c.x, 2.3, .15, 'camera x'); near(c.y, -1.6, .15, 'camera y');
  assert.strictEqual(sp.cameraShift({ g:new Float32Array(w * h).fill(100), w, h, x0:0, y0:0 }, anchors, 6, null), null, 'a blank picture gives no shift');
}
console.log('plate fit ok');

/* ---------- smoothing ---------- */
{
  const t = [], y = [];
  for (let i = 0; i < 180; i++){ t.push(i / 60); y.push(Math.sin(2 * Math.PI * 1.5 * i / 60)); }
  const s = sp.loess(t, y, .05);
  for (let i = 10; i < 170; i++){ near(s.y[i], y[i], .01, 'smooth value'); near(s.v[i], 3 * Math.PI * Math.cos(3 * Math.PI * t[i]), .12, 'smooth slope'); }
  const tg = t.filter((_, i) => i % 7 !== 3), yg = tg.map(x => x * x);
  const sg = sp.loess(tg, yg, .06);
  tg.forEach((x, i) => { if (i > 5 && i < tg.length - 5) near(sg.v[i], 2 * x, 1e-6, 'slope with gaps'); });
}
console.log('smoothing ok');

/* ---------- reps from a path ---------- */
/* A made-up set. Each rep goes down over `down` s, pauses `pause` s, then up over `up` s with a sine speed profile, so its
   true mean speed on the way up is rom / up. Extra moves: unracking (5 cm up, then 30 cm back) and re-racking. */
function setPath(reps, o = {}){
  const fps = o.fps || 60, seg = [];
  let t = 0, y = o.floor ? 1.4 - reps[0].rom : 1.4, x = 0;
  const add = (dur, f) => { seg.push({ t0:t, t1:t + dur, f, y0:y, x0:x }); t += dur; };
  add(.6, () => [0, 0]);
  if (o.rack){ add(.5, u => [0, .05 * (1 - Math.cos(Math.PI * u)) / 2]); y += .05; add(1, u => [-.3 * (1 - Math.cos(Math.PI * u)) / 2, 0]); x -= .3; add(.5, () => [0, 0]); }
  const truth = [];
  for (const r of reps){
    if (r.down){ add(r.down, u => [0, -r.rom * (1 - Math.cos(Math.PI * u)) / 2]); y -= r.rom; }
    if (r.pause) add(r.pause, () => [0, 0]);
    const s = t;
    add(r.up, u => [.02 * Math.sin(Math.PI * u), r.rom * (1 - Math.cos(Math.PI * u)) / 2]); y += r.rom;
    truth.push({ t0:s, t1:t, mcv:r.rom / r.up, pv:r.rom * Math.PI / (2 * r.up) });
    add(r.hold || .5, () => [0, 0]);
  }
  if (o.rack){ add(1, u => [.3 * (1 - Math.cos(Math.PI * u)) / 2, 0]); x += .3; add(.4, u => [0, -.04 * (1 - Math.cos(Math.PI * u)) / 2]); y -= .04; }
  add(.6, () => [0, 0]);
  const T = [], X = [], Y = [];
  for (let k = 0; k / fps <= t; k++){
    const tt = k / fps, s2 = seg.find(s => tt >= s.t0 && tt <= s.t1) || seg[seg.length - 1], u = Math.min(1, (tt - s2.t0) / (s2.t1 - s2.t0)), [dx, dy] = s2.f(u);
    if (o.drop && k % o.drop === 5) continue;
    T.push(tt); X.push(s2.x0 + dx + (o.noise ? (rnd() - .5) * 2 * o.noise : 0)); Y.push(s2.y0 + dy + (o.noise ? (rnd() - .5) * 2 * o.noise : 0));
  }
  return { T, X, Y, truth };
}
function measure(p, fps = 60){
  const h = Math.max(.05, 2.6 / fps), sy = sp.loess(p.T, p.Y, h), sx = sp.loess(p.T, p.X, h);
  return sp.findReps(p.T, sy.y, sy.v, sx.y, { raw:p.Y, dt:1 / fps });
}
{
  const reps = [{ down:1.1, up:.75, rom:.62 }, { down:1.1, up:.8, rom:.62 }, { down:1.2, up:.9, rom:.61 }, { down:1.2, up:1.05, rom:.6 }, { down:1.3, up:1.3, rom:.6, pause:.6 }];
  for (const [label, o, tol] of [['clean', {}, .01], ['noise 1.5 mm', { noise:.0015 }, .02], ['30 fps', { fps:30, noise:.0015 }, .025], ['dropped frames', { drop:9, noise:.001 }, .02], ['unrack and rerack', { rack:true, noise:.001 }, .02]]){
    const p = setPath(reps, o), got = measure(p, o.fps || 60);
    assert.strictEqual(got.length, reps.length, `${label}: rep count`);
    got.forEach((g, i) => {
      near(g.mcv, p.truth[i].mcv, tol * p.truth[i].mcv + .004, `${label}: rep ${i + 1} mean speed`);
      near(g.t0, p.truth[i].t0, .012, `${label}: rep ${i + 1} start`);
      near(g.t1, p.truth[i].t1, .012, `${label}: rep ${i + 1} end`);
    });
  }
  /* a deadlift: starts on the floor, so each rep goes up first */
  const dl = setPath([{ down:0, up:.7, rom:.55, hold:.8 }, { down:1, up:.8, rom:.55, hold:.8, pause:.4 }, { down:1, up:.95, rom:.55, pause:.4 }], { noise:.001, floor:true });
  const g = measure(dl);
  assert.strictEqual(g.length, 3, 'deadlift reps');
  g.forEach((x, i) => near(x.mcv, dl.truth[i].mcv, .015 * dl.truth[i].mcv + .003, `deadlift rep ${i + 1}`));
  /* a half bounce between reps is not a rep */
  const hb = setPath([{ down:1, up:.8, rom:.6 }, { down:.3, up:.3, rom:.12 }, { down:1, up:.8, rom:.6 }], { noise:.001 });
  assert.strictEqual(measure(hb).length, 2, 'half bounce ignored');
}
console.log('reps ok');

/* ---------- the whole measurement from tracked frames ---------- */
{
  /* the path of a 450 mm plate filmed 1.7 mm per pixel; the bar drifts 4 cm toward the camera during the set */
  const reps = [{ down:1, up:.7, rom:.6 }, { down:1, up:.8, rom:.6 }, { down:1.1, up:1, rom:.6 }];
  const p = setPath(reps, {}), mpp = .0017, W = 1280, H = 720;
  const frames = p.T.map((t, i) => {
    const grow = 1 + .03 * t / p.T[p.T.length - 1], s = mpp / grow, b = .225 / s;
    return { t:t + 3, x:W / 2 + (p.X[i] + .1) / s, y:H / 2 - (p.Y[i] - 1) / s, a:b * .97, b, ok:true, inl:.9 };
  });
  const r = sp.analyseTrack(frames, { W, H, diam:.45, capture:0, fullPx:265 });
  assert.strictEqual(r.reps.length, 3, 'track reps');
  r.reps.forEach((g, i) => near(g.mcv, p.truth[i].mcv, .012 * p.truth[i].mcv + .003, `track rep ${i + 1}`));
  near(r.fps, 60, .01, 'fps');
  near(r.angle, 14.07, .3, 'angle from the plate shape');
  assert(r.reps.every(x => x.q === 'good'), 'all good: ' + r.reps.map(x => x.q + x.why));
  assert(r.path.length <= 330 && r.path.length > 100, 'thinned path');
  /* slow motion: filmed at 60 fps, saved to play at half speed (its frames 1/30 s apart in the file) */
  const slow = frames.map(f => ({ ...f, t:(f.t - 3) * 2 + 3 }));
  const rs = sp.analyseTrack(slow, { W, H, diam:.45, capture:60 });
  assert.strictEqual(rs.reps.length, 3, 'slow motion reps');
  near(rs.fps, 60, .01, 'slow motion fps is the capture rate');
  rs.reps.forEach((g, i) => near(g.mcv, p.truth[i].mcv, .012 * p.truth[i].mcv + .003, `slow motion rep ${i + 1}`));
}
console.log('analysis ok');
