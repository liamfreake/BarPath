/* ---------- bar speed from video: the measuring parts (no screen code) ----------
   Used by the Analyze tab and by the tests. The frames of an MP4 or MOV file are found from its index (so a phone can
   decode them as fast as it can, with each frame's own timestamp), the rim of the biggest plate is fitted in every frame,
   and the path of the plate's centre becomes the mean speed of each rep on the way up.
   Units: image positions in pixels, times in seconds, the plate's diameter and the bar's path in metres. */

/* ---------- reading an MP4 or MOV file's index ---------- */
const str4 = (d, o) => String.fromCharCode(d[o], d[o + 1], d[o + 2], d[o + 3]);
const hex2 = n => n.toString(16).padStart(2, '0');
function* boxesIn(d, dv, start, end){
  let o = start;
  while (o + 8 <= end){
    let len = dv.getUint32(o), hdr = 8;
    const type = str4(d, o + 4);
    if (len === 1){ if (o + 16 > end) return; len = dv.getUint32(o + 8) * 4294967296 + dv.getUint32(o + 12); hdr = 16; }
    else if (len === 0) len = end - o;
    if (len < hdr || o + len > end) return;
    yield { type, at:o, body:o + hdr, end:o + len };
    o += len;
  }
}
/* read(offset, length) gives the bytes of the file there. Only the box headers and the movie index ('moov') are read. */
async function mp4Index(read, size){
  let o = 0, first = true;
  while (o + 8 <= size){
    const h = await read(o, Math.min(16, size - o)), dv = new DataView(h.buffer, h.byteOffset, h.byteLength);
    let len = dv.getUint32(0);
    const type = str4(h, 4);
    if (first && !/^[a-z0-9 ]{4}$/i.test(type)) throw new Error('not-mp4');
    first = false;
    if (len === 1) len = dv.getUint32(8) * 4294967296 + dv.getUint32(12); else if (len === 0) len = size - o;
    if (len < 8) break;
    if (type === 'moov') return parseMoov(await read(o, len));
    o += len;
  }
  throw new Error('no-index');
}
/* The 'codecs' string a browser decoder wants for an HEVC track, from its hvcC box (ISO/IEC 14496-15, annex E). */
function hevcCodec(fmt, c){
  const space = c[1] >> 6, tier = (c[1] >> 5) & 1, idc = c[1] & 31;
  let flags = ((c[2] << 24) | (c[3] << 16) | (c[4] << 8) | c[5]) >>> 0, rev = 0;
  for (let i = 0; i < 32; i++){ rev = (rev << 1) | (flags & 1); flags >>>= 1; }
  const cons = [c[6], c[7], c[8], c[9], c[10], c[11]];
  while (cons.length && !cons[cons.length - 1]) cons.pop();
  return `${fmt}.${['', 'A', 'B', 'C'][space]}${idc}.${(rev >>> 0).toString(16).toUpperCase()}.${tier ? 'H' : 'L'}${c[12]}${cons.map(x => '.' + x.toString(16).toUpperCase()).join('')}`;
}
function parseMoov(d){
  const dv = new DataView(d.buffer, d.byteOffset, d.byteLength);
  const root = boxesIn(d, dv, 0, d.length).next().value;
  if (!root || root.type !== 'moov') throw new Error('no-index');
  const kids = b => [...boxesIn(d, dv, b.body, b.end)];
  const find = (b, ...path) => path.reduce((x, t) => x && kids(x).find(k => k.type === t), b);
  const mvhd = find(root, 'mvhd'), mvts = mvhd ? dv.getUint32(mvhd.body + (d[mvhd.body] === 1 ? 20 : 12)) || 1000 : 1000;
  for (const trak of kids(root).filter(k => k.type === 'trak')){
    const hdlr = find(trak, 'mdia', 'hdlr');
    if (!hdlr || str4(d, hdlr.body + 8) !== 'vide') continue;
    const tk = find(trak, 'tkhd'), mo = tk.body + (d[tk.body] === 1 ? 52 : 40);
    let rot = Math.round(Math.atan2(dv.getInt32(mo + 4) / 65536, dv.getInt32(mo) / 65536) * 180 / Math.PI);
    rot = (Math.round(rot / 90) * 90 % 360 + 360) % 360;
    const mdhd = find(trak, 'mdia', 'mdhd'), ts = dv.getUint32(mdhd.body + (d[mdhd.body] === 1 ? 20 : 12));
    const stbl = find(trak, 'mdia', 'minf', 'stbl'), tbl = t => find(stbl, t);
    const stsd = tbl('stsd'), entry = boxesIn(d, dv, stsd.body + 8, stsd.end).next().value;
    const fmt = entry.type, cw = dv.getUint16(entry.at + 32), ch = dv.getUint16(entry.at + 34);
    const ext = [...boxesIn(d, dv, entry.at + 86, entry.end)], avcC = ext.find(b => b.type === 'avcC'), hvcC = ext.find(b => b.type === 'hvcC');
    let codec, desc;
    if (avcC){ desc = d.slice(avcC.body, avcC.end); codec = fmt + '.' + hex2(desc[1]) + hex2(desc[2]) + hex2(desc[3]); }
    else if (hvcC){ desc = d.slice(hvcC.body, hvcC.end); codec = hevcCodec(fmt, desc); }
    else throw new Error('format:' + fmt);
    /* sample sizes */
    const stsz = tbl('stsz'), one = dv.getUint32(stsz.body + 4), n = dv.getUint32(stsz.body + 8);
    const size = new Uint32Array(n);
    for (let i = 0; i < n; i++) size[i] = one || dv.getUint32(stsz.body + 12 + 4 * i);
    /* where each sample is: chunks (stco or co64) and how many samples each chunk holds (stsc) */
    const stco = tbl('stco'), co64 = tbl('co64'), cb = stco || co64, nc = dv.getUint32(cb.body + 4), chunk = new Float64Array(nc);
    for (let i = 0; i < nc; i++) chunk[i] = co64 ? dv.getUint32(cb.body + 8 + 8 * i) * 4294967296 + dv.getUint32(cb.body + 12 + 8 * i) : dv.getUint32(cb.body + 8 + 4 * i);
    const stsc = tbl('stsc'), ns = dv.getUint32(stsc.body + 4), off = new Float64Array(n);
    for (let e = 0, k = 0; e < ns && k < n; e++){
      const first = dv.getUint32(stsc.body + 8 + 12 * e), spc = dv.getUint32(stsc.body + 12 + 12 * e);
      const next = e + 1 < ns ? dv.getUint32(stsc.body + 8 + 12 * (e + 1)) : nc + 1;
      for (let c = first; c < next && k < n; c++){ let o = chunk[c - 1]; for (let s = 0; s < spc && k < n; s++){ off[k] = o; o += size[k]; k++; } }
    }
    /* decode times (stts), and presentation times (ctts) where frames are reordered */
    const dts = new Float64Array(n), pts = new Float64Array(n), stts = tbl('stts');
    for (let e = 0, k = 0, t = 0, m = dv.getUint32(stts.body + 4); e < m; e++){
      const cnt = dv.getUint32(stts.body + 8 + 8 * e), del = dv.getUint32(stts.body + 12 + 8 * e);
      for (let i = 0; i < cnt && k < n; i++){ dts[k++] = t; t += del; }
    }
    pts.set(dts);
    const ctts = tbl('ctts');
    if (ctts) for (let e = 0, k = 0, m = dv.getUint32(ctts.body + 4); e < m; e++){
      const cnt = dv.getUint32(ctts.body + 8 + 8 * e), o = dv.getInt32(ctts.body + 12 + 8 * e);
      for (let i = 0; i < cnt && k < n; i++) pts[k++] += o;
    }
    /* keyframes (stss); without it every sample is one */
    const key = new Uint8Array(n), stss = tbl('stss');
    if (stss) for (let i = 0, m = dv.getUint32(stss.body + 4); i < m; i++){ const s = dv.getUint32(stss.body + 8 + 4 * i) - 1; if (s < n) key[s] = 1; }
    else key.fill(1);
    /* the edit list moves the timeline, so times here match what a <video> element shows */
    let shift = 0, delay = 0;
    const elst = find(trak, 'edts', 'elst');
    if (elst){
      const v = d[elst.body], m = dv.getUint32(elst.body + 4);
      for (let i = 0, o = elst.body + 8; i < m; i++, o += v ? 20 : 12){
        const dur = v ? dv.getUint32(o) * 4294967296 + dv.getUint32(o + 4) : dv.getUint32(o);
        const mt = v ? dv.getInt32(o + 8) * 4294967296 + dv.getUint32(o + 12) : dv.getInt32(o + 4);
        if (mt === -1){ delay += dur / mvts; continue; }
        shift = mt; break;
      }
    }
    for (let i = 0; i < n; i++){ pts[i] = (pts[i] - shift) / ts + delay; dts[i] = (dts[i] - shift) / ts + delay; }
    const sorted = Array.from(pts).sort((a, b) => a - b), gaps = [];
    for (let i = 1; i < sorted.length; i++) if (sorted[i] > sorted[i - 1]) gaps.push(sorted[i] - sorted[i - 1]);
    const fps = gaps.length ? 1 / median(gaps) : 0;
    return { codec, desc, cw, ch, rot, n, size, off, dts, pts, key, fps, dur:n ? sorted[n - 1] - sorted[0] + (gaps.length ? median(gaps) : 0) : 0 };
  }
  throw new Error('no-video');
}

/* ---------- the plate in one picture ----------
   An image here is { g: grey values 0-255, w, h, x0, y0 }: a crop whose top left corner sits at (x0, y0) in the frame. */
function median(a){
  const s = Array.from(a).filter(x => x === x).sort((x, y) => x - y), n = s.length;
  return n ? (n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2) : NaN;
}
function grayOf(rgba, w, h){
  const g = new Float32Array(w * h);
  for (let i = 0, j = 0; i < g.length; i++, j += 4) g[i] = .299 * rgba[j] + .587 * rgba[j + 1] + .114 * rgba[j + 2];
  return g;
}
/* A pixel's value is the average over its square, so it belongs to the square's centre: pixel i covers i to i + 1. */
function pix(img, x, y){
  x -= img.x0 + .5; y -= img.y0 + .5;
  if (!(x >= 0 && y >= 0 && x < img.w - 1 && y < img.h - 1)) return NaN;
  const i = x | 0, j = y | 0, fx = x - i, fy = y - j, w = img.w, p = j * w + i, g = img.g;
  return (g[p] * (1 - fx) + g[p + 1] * fx) * (1 - fy) + (g[p + w] * (1 - fx) + g[p + w + 1] * fx) * fy;
}
/* Along one ray from a centre: the strongest edge between r0 and r1, the one nearest rE when several are close in strength. */
function rayEdge(img, cx, cy, ux, uy, r0, r1, rE){
  const st = .5, N = Math.max(9, Math.round((r1 - r0) / st) + 1), p = new Float32Array(N), d = new Float32Array(N);
  let n = N;
  for (let k = 0; k < N; k++){ const r = r0 + k * st, v = pix(img, cx + ux * r, cy + uy * r); if (v !== v){ n = k; break; } p[k] = v; }
  /* a ray that runs out of the picture is cut short there, and kept if it still reaches a little past where the rim
     should be (a plate near the edge of the frame) */
  if (n < 9 || n < (rE - r0) / st + 5) return null;
  let m = 0;
  for (let k = 2; k < n - 2; k++){ d[k] = p[k + 1] + p[k + 2] - p[k - 1] - p[k - 2]; const a = Math.abs(d[k]); if (a > m) m = a; }
  if (!(m > 0)) return null;
  let best = -1, far = Infinity;
  for (let k = 3; k < n - 3; k++){
    const a = Math.abs(d[k]);
    if (a >= .6 * m && a >= Math.abs(d[k - 1]) && a >= Math.abs(d[k + 1])){ const dist = Math.abs(r0 + k * st - rE); if (dist < far){ far = dist; best = k; } }
  }
  if (best < 0) return null;
  /* where the edge is. A sharp edge: its peak, to a fraction of a sample. A blurred one (a fast bar smears the rim
     along its path) has a wide flat top, and its peak could be anywhere on it, often the end nearest the guess, so
     the size would follow the guess and not the rim: there, the middle of the slope (its points over half the
     peak's height, weighted by how far over), where the real rim is. */
  const c = Math.abs(d[best]), sg = Math.sign(d[best]), half = .5 * c;
  let lo = best, hi = best;                                        /* one slope only: a dip, then a rise, is another edge */
  while (lo > 2 && sg * d[lo - 1] > half && sg * d[lo - 1] <= sg * d[lo] + .15 * c) lo--;
  while (hi < n - 3 && sg * d[hi + 1] > half && sg * d[hi + 1] <= sg * d[hi] + .15 * c) hi++;
  if (hi - lo <= 3){
    const l = Math.abs(d[best - 1]), r = Math.abs(d[best + 1]), den = l - 2 * c + r;
    const sub = den < 0 ? Math.max(-.5, Math.min(.5, .5 * (l - r) / den)) : 0;
    return { r:r0 + (best + sub) * st, s:c / 6 };
  }
  let sw = 0, sk = 0;
  for (let k = lo; k <= hi; k++){ const wk = sg * d[k] - half; sw += wk; sk += wk * k; }
  return { r:r0 + (sw > 0 ? sk / sw : best) * st, s:c / 6 };
}
function solve3(a11, a12, a13, a22, a23, a33, b1, b2, b3){
  const c11 = a22 * a33 - a23 * a23, c12 = a13 * a23 - a12 * a33, c13 = a12 * a23 - a13 * a22;
  const det = a11 * c11 + a12 * c12 + a13 * c13;
  if (!(Math.abs(det) > 1e-12)) return null;
  const c22 = a11 * a33 - a13 * a13, c23 = a12 * a13 - a11 * a23, c33 = a11 * a22 - a12 * a12;
  return [(c11 * b1 + c12 * b2 + c13 * b3) / det, (c12 * b1 + c22 * b2 + c23 * b3) / det, (c13 * b1 + c23 * b2 + c33 * b3) / det];
}
/* Weighted geometric circle fit (Gauss-Newton), started from a close guess. fix: the radius is held and only the centre
   moves (a short arc of rim, as when most of the plate is out of the frame, pins its centre far better than its size). */
function fitCircle(px, py, w, n, c, fix){
  let { x, y, r } = c;
  for (let it = 0; it < 8; it++){
    let a11 = 0, a12 = 0, a13 = 0, a22 = 0, a23 = 0, a33 = 0, b1 = 0, b2 = 0, b3 = 0;
    for (let i = 0; i < n; i++){
      const wi = w[i]; if (!wi) continue;
      const dx = px[i] - x, dy = py[i] - y, di = Math.hypot(dx, dy) || 1e-9, res = di - r, j1 = -dx / di, j2 = -dy / di;
      a11 += wi * j1 * j1; a12 += wi * j1 * j2; a13 -= wi * j1; a22 += wi * j2 * j2; a23 -= wi * j2; a33 += wi;
      b1 -= wi * j1 * res; b2 -= wi * j2 * res; b3 += wi * res;
    }
    let s;
    if (fix){ const det = a11 * a22 - a12 * a12; if (!(Math.abs(det) > 1e-12)) break; s = [(a22 * b1 - a12 * b2) / det, (a11 * b2 - a12 * b1) / det, 0]; }
    else s = solve3(a11, a12, a13, a22, a23, a33, b1, b2, b3);
    if (!s) break;
    x += s[0]; y += s[1]; r += s[2];
    if (Math.abs(s[0]) + Math.abs(s[1]) + Math.abs(s[2]) < 1e-4) break;
  }
  return { x, y, r };
}
/* The plate's rim near a guess { cx, cy, a, b } (a: half its width, b: half its height): edges found along rays, then an
   ellipse of the same shape fitted to them, ignoring rays that hit a hand, a leg or the floor. Two passes, the second
   with a narrower search. aspect:true also lets the width-to-height shape change (used when the plate is first found);
   fixR:true keeps the size and finds only the centre. How much rim must be found is counted on the part of the rim
   inside the picture (vis, the share of rays whose rim is in it), so a plate partly out of the frame still counts. */
function fitRim(img, pr, o = {}){
  const N = o.rays || 96, passes = o.passes || 2;
  let cx = pr.cx, cy = pr.cy, A = pr.a, B = pr.b, band = o.band || .12, out = { ok:false, inl:0 };
  const xs = new Float64Array(N), ys = new Float64Array(N), qx = new Float64Array(N), ss = new Float64Array(N), cs = new Float64Array(N), sn = new Float64Array(N), w = new Float64Array(N);
  for (let pass = 0; pass < passes; pass++){
    let n = 0, vis = 0;
    for (let i = 0; i < N; i++){
      const t = 2 * Math.PI * (i + .5 * (pass & 1)) / N, ux = Math.cos(t), uy = Math.sin(t), rE = A * B / Math.hypot(B * ux, A * uy);
      const X = cx + ux * rE, Y = cy + uy * rE;
      if (X >= img.x0 + 1 && Y >= img.y0 + 1 && X <= img.x0 + img.w - 1 && Y <= img.y0 + img.h - 1) vis++;
      const e = rayEdge(img, cx, cy, ux, uy, rE * (1 - band), rE * (1 + band), rE);
      if (!e) continue;
      xs[n] = cx + ux * e.r; ys[n] = cy + uy * e.r; ss[n] = e.s; cs[n] = ux; sn[n] = uy; n++;
    }
    const seen = Math.max(vis, N * .5);
    if (n < seen * .3 || n < 12) return { ok:false, inl:n / N, vis:vis / N };
    const floor = .35 * median(ss.subarray(0, n)), q = B / A;
    for (let i = 0; i < n; i++){ qx[i] = cx + (xs[i] - cx) * q; w[i] = ss[i] >= floor ? 1 : 0; }
    let c = { x:cx, y:cy, r:B };
    for (let round = 0; round < 3; round++){
      c = fitCircle(qx, ys, w, n, c, o.fixR);
      const lim = Math.max(1.2, .035 * c.r);
      for (let i = 0; i < n; i++){
        if (ss[i] < floor){ w[i] = 0; continue; }
        const e = Math.abs(Math.hypot(qx[i] - c.x, ys[i] - c.y) - c.r);
        w[i] = e < lim ? (1 - (e / lim) ** 2) ** 2 : 0;
      }
    }
    if (!(c.r > 2) || !isFinite(c.x) || !isFinite(c.y)) return { ok:false, inl:0 };
    const ncx = cx + (c.x - cx) / q;
    cx = ncx; cy = c.y; B = c.r; A = c.r / q;
    let inl = 0, se = 0, h = 0, v = 0;
    const lim = Math.max(1.2, .035 * c.r);
    for (let i = 0; i < n; i++){
      const e = Math.hypot(qx[i] - c.x, ys[i] - c.y) - c.r;
      if (Math.abs(e) < lim && ss[i] >= floor){ inl++; se += e * e; w[i] = 1; if (Math.abs(cs[i]) > .8) h++; if (Math.abs(sn[i]) > .8) v++; } else w[i] = 0;
    }
    /* the width-to-height shape, from the points on the rim: (x/a)^2 + (y/b)^2 = 1 solved for 1/a^2 and 1/b^2 */
    if (o.aspect && !o.fixR && h >= 6 && v >= 6){
      let s11 = 0, s12 = 0, s22 = 0, r1 = 0, r2 = 0;
      for (let i = 0; i < n; i++){ if (!w[i]) continue; const X = (xs[i] - cx) ** 2, Y = (ys[i] - cy) ** 2; s11 += X * X; s12 += X * Y; s22 += Y * Y; r1 += X; r2 += Y; }
      const det = s11 * s22 - s12 * s12;
      if (det > 0){ const al = (r1 * s22 - r2 * s12) / det, be = (s11 * r2 - s12 * r1) / det; if (al > 0 && be > 0){ const na = 1 / Math.sqrt(al), nb = 1 / Math.sqrt(be); if (na / nb > .6 && na / nb < 1.67){ A = na; B = nb; } } }
    }
    out = { ok:inl >= seen * (o.minInl || .4) && inl >= 12, cx, cy, a:A, b:B, inl:inl / N, vis:vis / N, rms:Math.sqrt(se / Math.max(1, inl)) };
    band = Math.max(.05, band * .5);
  }
  return out;
}
/* Finding the plate from a tap: every strong edge votes for centres along its gradient (a circle Hough transform kept
   to a window around the tap). The strongest few centres are each given their biggest well-supported circle, support
   being the share of its rim found as edges, counted on the part of the circle inside the picture (a plate can be cut
   off by the edge of the frame). Of the circles that hold the tap, the biggest of the well-supported ones wins, so
   the outer rim beats the hub, the rings on the plate's face and a grip hole tapped on. */
function findPlate(img, tx, ty, rMin, rMax, win){
  const { g, w, h, x0, y0 } = img, n = w * h, gxA = new Float32Array(n), gyA = new Float32Array(n), mag = new Float32Array(n);
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++){
    const i = y * w + x;
    const gx = g[i - w + 1] + 2 * g[i + 1] + g[i + w + 1] - g[i - w - 1] - 2 * g[i - 1] - g[i + w - 1];
    const gy = g[i + w - 1] + 2 * g[i + w] + g[i + w + 1] - g[i - w - 1] - 2 * g[i - w] - g[i - w + 1];
    gxA[i] = gx; gyA[i] = gy; mag[i] = Math.hypot(gx, gy);
  }
  const sample = []; for (let i = 0; i < n; i += 7) sample.push(mag[i]);
  sample.sort((a, b) => a - b);
  const thr = Math.max(40, sample[Math.floor(sample.length * .85)] || 0);
  const ex = [], ey = [], enx = [], eny = [];
  for (let i = 0; i < n; i++) if (mag[i] > thr){ ex.push(i % w + x0 + .5); ey.push(((i / w) | 0) + y0 + .5); enx.push(gxA[i] / mag[i]); eny.push(gyA[i] / mag[i]); }
  if (ex.length < 20) return null;
  const q = 8, pw = win + q + 1, W = 2 * pw + 1, acc = new Float32Array(W * W), ax = tx - pw, ay = ty - pw;   /* the window, and a margin for the average below */
  for (let e = 0; e < ex.length; e++){
    for (const sg of [1, -1]){
      const dx = sg * enx[e], dy = sg * eny[e], X = ex[e], Y = ey[e];
      let lo = rMin, hi = rMax;
      if (Math.abs(dx) > 1e-6){ const r1 = (ax - X) / dx, r2 = (ax + W - 1 - X) / dx; lo = Math.max(lo, Math.min(r1, r2)); hi = Math.min(hi, Math.max(r1, r2)); } else if (X < ax || X > ax + W - 1) continue;
      if (Math.abs(dy) > 1e-6){ const r1 = (ay - Y) / dy, r2 = (ay + W - 1 - Y) / dy; lo = Math.max(lo, Math.min(r1, r2)); hi = Math.min(hi, Math.max(r1, r2)); } else if (Y < ay || Y > ay + W - 1) continue;
      for (let r = Math.ceil(lo); r <= hi; r++){
        const cx = Math.round(X + r * dx - ax), cy = Math.round(Y + r * dy - ay);
        if (cx >= 0 && cy >= 0 && cx < W && cy < W) acc[cy * W + cx] += 1;
      }
    }
  }
  const S = new Float32Array(W * W), peaks = [];
  for (let y = 1; y < W - 1; y++) for (let x = 1; x < W - 1; x++){
    let s = 0; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) s += acc[(y + j) * W + x + i];
    S[y * W + x] = s;
  }
  /* a centre stands out from the votes around it: clutter (a rack's uprights) raises the votes over a broad area, a
     circle makes a sharp peak. So the peaks are found in the votes less their average over the 17 x 17 around. */
  const I = new Float64Array((W + 1) * (W + 1)), P = new Float32Array(W * W);
  for (let y = 0; y < W; y++){ let row = 0; for (let x = 0; x < W; x++){ row += S[y * W + x]; I[(y + 1) * (W + 1) + x + 1] = I[y * (W + 1) + x + 1] + row; } }
  for (let y = 0; y < W; y++) for (let x = 0; x < W; x++){
    const xa = Math.max(0, x - q), xb = Math.min(W, x + q + 1), ya = Math.max(0, y - q), yb = Math.min(W, y + q + 1);
    const sum = I[yb * (W + 1) + xb] - I[ya * (W + 1) + xb] - I[yb * (W + 1) + xa] + I[ya * (W + 1) + xa];
    P[y * W + x] = S[y * W + x] - sum / ((xb - xa) * (yb - ya));
  }
  for (let y = q + 1; y < W - q - 1; y++) for (let x = q + 1; x < W - q - 1; x++){                /* inside the margin, where the average is whole */
    const s = P[y * W + x]; if (!(s > 0)) continue;
    let top = true;
    for (let j = -2; j <= 2 && top; j++) for (let i = -2; i <= 2; i++) if ((i || j) && P[(y + j) * W + x + i] > s){ top = false; break; }
    if (top) peaks.push({ x:x + ax, y:y + ay, s });
  }
  peaks.sort((p, q) => q.s - p.s);
  const R = Math.ceil(rMax) + 2, cands = [];
  for (const pk of peaks.slice(0, 20)){
    const hist = new Float32Array(R + 2), inPic = new Float32Array(R + 2);
    for (let e = 0; e < ex.length; e++){
      const dx = ex[e] - pk.x, dy = ey[e] - pk.y, d = Math.hypot(dx, dy);
      if (d < rMin - 1 || d > R) continue;
      if (Math.abs(dx * enx[e] + dy * eny[e]) / d > .9) hist[Math.round(d)] += 1;
    }
    for (let r = Math.max(2, Math.floor(rMin) - 1); r <= R; r++){
      let k = 0; for (let a = 0; a < 48; a++){ const X = pk.x + r * Math.cos(a * Math.PI / 24), Y = pk.y + r * Math.sin(a * Math.PI / 24); if (X >= x0 && Y >= y0 && X < x0 + w && Y < y0 + h) k++; }
      inPic[r] = k / 48;
    }
    /* support: the edges on the circle over the usual count at radii a little in or out (clutter, like a rack, puts
       edges at every radius; a rim puts them at one) */
    const base = new Float32Array(R + 2);
    for (let r = 1; r <= R; r++){
      const near = [];
      for (let k = 8; k <= 20; k += 2){ if (r - k >= 1) near.push(hist[r - k]); if (r + k <= R) near.push(hist[r + k]); }
      base[r] = near.length ? median(near) : 0;
    }
    const sup = r => inPic[r] < .4 ? 0 : Math.max(0, hist[r - 1] + hist[r] + hist[r + 1] - 3 * base[r]) / (2 * Math.PI * r * inPic[r]);
    let top = 0;
    for (let r = Math.max(2, Math.ceil(rMin)); r < R; r++) top = Math.max(top, sup(r));
    if (top < .2) continue;
    let rr = 0;
    for (let r = Math.max(2, Math.ceil(rMin)); r < R; r++){
      const s = sup(r);
      if (s >= .35 * top && s >= .3 && s >= sup(r - 1) && s >= sup(r + 1)) rr = r;
    }
    if (rr && sup(rr) >= .3 && Math.hypot(tx - pk.x, ty - pk.y) < .9 * rr) cands.push({ cx:pk.x, cy:pk.y, r:rr, sup:sup(rr) });   /* under 30% of a rim is not a plate */
  }
  if (!cands.length) return null;
  /* the best-backed circle, unless a bigger one round the same centre is backed well too (the rim round the hub or a
     ring on the face), or one far bigger elsewhere is (the plate round a grip hole that was tapped on) */
  const top = cands.reduce((p, q) => q.sup > p.sup ? q : p);
  const ok = c => c === top || (c.r > top.r && (Math.hypot(c.cx - top.cx, c.cy - top.cy) < .1 * c.r ? c.sup >= .5 * top.sup : c.r >= 1.5 * top.r && c.sup >= .7 * top.sup));
  return cands.filter(ok).sort((p, q) => q.r - p.r || q.sup - p.sup)[0];
}

/* The rim from a circle found from a tap, fitted from its size and from a little smaller and bigger: from one start the
   rings on a plate's face can pull the fit off the rim, and the fit that explains the most rim (then the closest one)
   wins. */
function plateFit(img, p){
  let best = null;
  for (const s of [1, .94, 1.06]){
    const f = fitRim(img, { cx:p.cx, cy:p.cy, a:p.r * s, b:p.r * s }, { band:.25, aspect:true, passes:3 });
    if (f.ok && (!best || f.inl > best.inl + .02 || (f.inl > best.inl - .02 && f.rms < best.rms))) best = f;
  }
  return best;
}
/* The plate's look from its centre outwards: mean grey in 12 rings (the bright hub, the rubber, a ring on its face).
   It does not change as the plate spins, and it changes a lot if the centre is put off the real one, so it tells the
   plate from another circle that its rim happens to fit (after the plate was hidden for a moment, say). */
function ringProfile(img, cx, cy, a, b){
  const n = 12, out = new Float64Array(n);
  for (let k = 0; k < n; k++){
    const r = (k + .5) / n * .95;
    let s = 0, c = 0;
    for (let i = 0; i < 24; i++){ const t = 2 * Math.PI * (i + .5 * (k & 1)) / 24, v = pix(img, cx + Math.cos(t) * a * r, cy + Math.sin(t) * b * r); if (v === v){ s += v; c++; } }
    out[k] = c > 12 ? s / c : NaN;
  }
  return out;
}
/* How alike two such looks are: 1 the same shape (whatever the brightness), 0 unrelated. */
function profileMatch(p, q){
  let ma = 0, mb = 0, n = 0;
  for (let k = 0; k < p.length; k++) if (p[k] === p[k] && q[k] === q[k]){ ma += p[k]; mb += q[k]; n++; }
  if (n < 8) return NaN;                                            /* too little of it in the picture to tell */
  ma /= n; mb /= n;
  let ab = 0, aa = 0, bb = 0;
  for (let k = 0; k < p.length; k++) if (p[k] === p[k] && q[k] === q[k]){ const x = p[k] - ma, y = q[k] - mb; ab += x * y; aa += x * x; bb += y * y; }
  if (!(aa > 1e-9 && bb > 1e-9)) return -1;
  /* a flat patch (someone's shirt in front of the plate) has no real shape, and its little bit of noise can correlate
     with anything: a look with under half the plate's contrast counts for that much less */
  return ab / Math.sqrt(aa * bb) * Math.min(1, 2 * Math.sqrt(bb / aa));
}

/* ---------- the phone moving ----------
   A patch of background taken from the first frame, looked for again within r pixels of where it was (normalised cross-
   correlation, refined to a fraction of a pixel). If the phone moves, every such patch moves together. */
function patchRef(img, x, y, n){
  const ref = new Float32Array(n * n);
  let m = 0;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++){ const v = img.g[(y + j) * img.w + x + i]; ref[j * n + i] = v; m += v; }
  m /= n * n;
  let s = 0;
  for (let k = 0; k < ref.length; k++){ ref[k] -= m; s += ref[k] * ref[k]; }
  return { x, y, n, ref, norm:Math.sqrt(s), sd:Math.sqrt(s / ref.length) };
}
function patchShift(img, p, r){
  const { x, y, n, ref, norm } = p, w = img.w, g = img.g, R = 2 * r + 1, sc = new Float32Array(R * R).fill(-2);
  let best = -2, bi = -1;
  for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++){
    const X = x + dx, Y = y + dy;
    if (X < 0 || Y < 0 || X + n > w || Y + n > img.h) continue;
    let m = 0;
    for (let j = 0; j < n; j++){ const o = (Y + j) * w + X; for (let i = 0; i < n; i++) m += g[o + i]; }
    m /= n * n;
    let num = 0, den = 0;
    for (let j = 0; j < n; j++){ const o = (Y + j) * w + X; for (let i = 0; i < n; i++){ const v = g[o + i] - m; num += v * ref[j * n + i]; den += v * v; } }
    const s = den > 0 ? num / (Math.sqrt(den) * norm) : -1, k = (dy + r) * R + dx + r;
    sc[k] = s;
    if (s > best){ best = s; bi = k; }
  }
  if (bi < 0) return null;
  /* to a fraction of a pixel: a quadratic surface fitted to the 3x3 scores around the best one, so a peak that runs on a
     slant (a diagonal texture) is placed right too */
  const bx = bi % R, by = (bi / R) | 0;
  let ox = 0, oy = 0;
  if (bx > 0 && by > 0 && bx < R - 1 && by < R - 1){
    let b = 0, c = 0, e = 0, d = 0, f = 0, ok = true;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++){
      const v = sc[(by + j) * R + bx + i];
      if (v < -1){ ok = false; continue; }
      b += i * v / 6; c += j * v / 6; e += i * j * v / 4; d += (i * i - 2 / 3) * v / 2; f += (j * j - 2 / 3) * v / 2;
    }
    const det = 4 * d * f - e * e;
    if (ok && d < 0 && det > 0){ ox = (-b * 2 * f + c * e) / det; oy = (-c * 2 * d + b * e) / det; if (Math.abs(ox) > 1 || Math.abs(oy) > 1) ox = oy = 0; }
  }
  return { dx:bx - r + ox, dy:by - r + oy, s:best };
}
/* Background patches for that: away (sideways) from the plate, whose lifter moves with it, and textured in every direction
   (a corner, not a straight edge: along an edge a patch could slide without anything changing). */
function pickAnchors(img, plateX, plateR, n){
  const cand = [], w = img.w, g = img.g;
  for (let y = 2; y + n < img.h - 2; y += Math.ceil(n / 2)) for (let x = 2; x + n < w - 2; x += Math.ceil(n / 2)){
    if (x < 1 || y < 1 || x + n >= w - 1 || y + n >= img.h - 1 || Math.abs(x + n / 2 - plateX) < 4 * plateR + n / 2) continue;
    let sxx = 0, syy = 0, sxy = 0;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++){
      const o = (y + j) * w + x + i, gx = (g[o + 1] - g[o - 1]) / 2, gy = (g[o + w] - g[o - w]) / 2;
      sxx += gx * gx; syy += gy * gy; sxy += gx * gy;
    }
    sxx /= n * n; syy /= n * n; sxy /= n * n;
    const lmin = (sxx + syy) / 2 - Math.sqrt(((sxx - syy) / 2) ** 2 + sxy * sxy);
    if (lmin > 1.5) cand.push({ x, y, lmin });
  }
  cand.sort((p, q) => q.lmin - p.lmin);
  const out = [];
  for (const c of cand){ if (out.length < 4 && out.every(p => Math.abs(p.x - c.x) >= n || Math.abs(p.y - c.y) >= n)) out.push(Object.assign(patchRef(img, c.x, c.y, n), { lmin:c.lmin })); }
  return out;
}
/* Where the phone has moved since the first frame, from the patches that are found clearly; null when they disagree. */
function cameraShift(img, anchors, r, prev){
  const got = anchors.map(p => patchShift(img, p, r)).filter(m => m && m.s > .75);
  if (!got.length) return null;
  const mx = median(got.map(m => m.dx)), my = median(got.map(m => m.dy));
  const agree = got.filter(m => Math.abs(m.dx - mx) < 1 && Math.abs(m.dy - my) < 1);
  if (agree.length >= 2 || (agree.length === 1 && prev && Math.abs(mx - prev.x) < 1.5 && Math.abs(my - prev.y) < 1.5)) return { x:mx, y:my };
  return null;
}

/* ---------- following the plate from frame to frame ----------
   tr holds where the plate is, its size and speed, in the pixels of the picture being read. grab(x0, y0, w, h) returns
   that part of the frame as an image. Each frame the rim is looked for around where the plate is heading.
   Which fits are kept:
   - one with a good share of the rim (40% of the rays), the same size (a plate cannot change size from one frame to the
     next) and close to where the plate was heading: it is the plate. Its look from the centre out (ringProfile) then
     refreshes the plate's look, which drifts as the plate moves (through grip holes the background shows; light changes);
   - one with less of the rim showing (a paper tag over it, the other end's plates behind it, arms): only if it also still
     looks like the plate;
   - after the plate was lost (someone walked past): the places nearby that look most like it are fitted, searched
     further the longer it has been gone, and a fit must look like the plate as well as it usually does. */
/* The plate's picture, to find where it moved before its rim is fitted: a fast bar filmed at 30 fps moves a fifth of
   the plate's size from one frame to the next, and is blurred, so a guess from its speed alone lags and the rim fit
   then starts in the wrong place. The picture is a shrunken square over the plate and its rim (the dark disk against
   whatever is behind is what stays, blur or not), matched by normalised correlation. */
function shrink(img, s){
  const w = Math.floor(img.w / s), h = Math.floor(img.h / s), g = new Float32Array(w * h), k = 1 / (s * s);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++){
    let v = 0; for (let j = 0; j < s; j++){ const o = (y * s + j) * img.w + x * s; for (let i = 0; i < s; i++) v += img.g[o + i]; }
    g[y * w + x] = v * k;
  }
  return { g, w, h, x0:img.x0, y0:img.y0, s };
}
const TPL_R = .92, TPL_R0 = .45;   /* the face without its middle: the sleeve end (and anything taped to it) sits nearer the phone and moves more */
function plateTpl(img, cx, cy, R){
  /* the plate's face (hub, holes, lettering): inside the rim only, since whatever is behind the plate stays put while
     it moves, and a black plate against a dark shirt has hardly any rim to see */
  const s = Math.max(1, Math.round(R / 14)), m = shrink(img, s), hr = Math.ceil(TPL_R * R / s), n = 2 * hr + 1;
  const ox = Math.round((cx - m.x0) / s - .5) - hr, oy = Math.round((cy - m.y0) / s - .5) - hr;
  if (ox < 0 || oy < 0 || ox + n > m.w || oy + n > m.h) return null;
  const ccx = (cx - m.x0) / s - .5 - ox, ccy = (cy - m.y0) / s - .5 - oy, lim = (TPL_R * R / s) ** 2, idx = [], val = [];
  const lim0 = (TPL_R0 * R / s) ** 2;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++){ const q = (x - ccx) ** 2 + (y - ccy) ** 2; if (q > lim || q < lim0) continue; idx.push(y * 4096 + x); val.push(m.g[(oy + y) * m.w + ox + x]); }
  const g = Float32Array.from(val), mu = g.reduce((p, q) => p + q, 0) / g.length; let ss = 0;
  for (let i = 0; i < g.length; i++){ g[i] -= mu; ss += g[i] * g[i]; }
  if (!(ss > 1e-6) || g.length < 30) return null;
  const xs = Int32Array.from(idx.map(k => k % 4096)), ys = Int32Array.from(idx.map(k => Math.floor(k / 4096)));
  return { g, xs, ys, n, s, ss, dx:cx - (m.x0 + (ox + .5) * s), dy:cy - (m.y0 + (oy + .5) * s) };
}
function tplFind(img, T, px, py, rad){
  const m = shrink(img, T.s), n = T.n, r = Math.ceil(rad / T.s), N = T.g.length;
  const bx = Math.round((px - T.dx - m.x0) / T.s - .5), by = Math.round((py - T.dy - m.y0) / T.s - .5);
  const sc = new Float32Array((2 * r + 1) * (2 * r + 1)).fill(-2); let best = -2, bi = -99, bj = -99;
  for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++){
    const ox = bx + i, oy = by + j; if (ox < 0 || oy < 0 || ox + n > m.w || oy + n > m.h) continue;
    let s1 = 0, s2 = 0, st = 0;
    for (let k = 0; k < N; k++){ const v = m.g[(oy + T.ys[k]) * m.w + ox + T.xs[k]]; s1 += v; s2 += v * v; st += v * T.g[k]; }
    const vv = s2 - s1 * s1 / N, c = vv > 1e-6 ? st / Math.sqrt(vv * T.ss) : -1;
    sc[(j + r) * (2 * r + 1) + i + r] = c;
    if (c > best){ best = c; bi = i; bj = j; }
  }
  if (bi < -r) return null;
  const at = (i, j) => Math.abs(i) <= r && Math.abs(j) <= r ? sc[(j + r) * (2 * r + 1) + i + r] : -2;
  const sub = (l, c, rr) => { const d = l - 2 * c + rr; return l > -2 && rr > -2 && d < 0 ? Math.max(-.5, Math.min(.5, .5 * (l - rr) / d)) : 0; };
  const fx = bi + sub(at(bi - 1, bj), best, at(bi + 1, bj)), fy = bj + sub(at(bi, bj - 1), best, at(bi, bj + 1));
  return { cx:m.x0 + (bx + fx + .5) * T.s + T.dx, cy:m.y0 + (by + fy + .5) * T.s + T.dy, score:best };
}
function trackStart(p){ return { cx:p.cx, cy:p.cy, a:p.a, b:p.b, b0:p.b, vx:0, vy:0, t:null, lost:0, prof:null, base:.95 }; }
function trackStep(tr, t, W, H, grab){
  const dt = tr.t == null ? 0 : t - tr.t;
  if (tr.t != null && dt <= 1e-6) return null;
  let px = tr.cx + tr.vx * dt, py = tr.cy + tr.vy * dt;
  const R = Math.max(tr.a, tr.b), reach = tr.lost ? Math.min(3, .8 + 4 * tr.lost) * R : 0;
  const search = .3 * R + Math.hypot(tr.vx, tr.vy) * dt;                  /* how far the picture match looks around the guess */
  const half = Math.ceil(R * 1.3 + 8 + Math.max(reach, search + .3 * R) + Math.hypot(tr.vx, tr.vy) * dt * .5);
  const x0 = Math.max(0, Math.floor(px - half)), y0 = Math.max(0, Math.floor(py - half));
  const w = Math.min(Math.ceil(W), Math.ceil(px + half)) - x0, h = Math.min(Math.ceil(H), Math.ceil(py + half)) - y0;
  let f = { ok:false, inl:0 }, sure = false;
  if (w > 16 && h > 16){
    const img = grab(x0, y0, w, h);
    const look = r => tr.prof ? profileMatch(tr.prof, ringProfile(img, r.cx, r.cy, r.a, r.b)) : 1;
    const need = Math.max(.5, tr.base - .15);
    const fit = (cx, cy, band, lost, s = 1) => {
      const r = fitRim(img, { cx, cy, a:tr.a * s, b:tr.b * s }, { band, minInl:.22 });
      if (!r.ok) return r;
      r.look = look(r);
      const sameSize = Math.abs(r.b / tr.b - 1) <= (s === 1 ? .07 : .12), near = Math.hypot(r.cx - px, r.cy - py) <= .3 * R;
      if (!sameSize) r.ok = false;
      else if (lost) r.ok = r.inl >= .3 && r.look >= need;
      else if (r.inl >= .4 && near && !(r.look < .3)) r.sure = true;      /* a look that cannot be told (the centre out of the frame) does not stop a clear fit */
      else r.ok = near && r.look >= need;
      return r;
    };
    /* first where the face moved to; the rim is then fitted from there, and must agree with it */
    let m = null;
    const inside = px > R && py > R && px < W - R && py < H - R;           /* near the frame's edge the picture does not fit */
    if (tr.tpl && inside){ m = tplFind(img, tr.tpl, px, py, tr.lost ? Math.max(search, reach) : search); if (m && m.score >= (tr.lost ? .75 : .6)){ px = m.cx; py = m.cy; } else m = null; }
    const agrees = r => !m || Math.hypot(r.cx - m.cx, r.cy - m.cy) <= .12 * R;
    if (!tr.lost || m){
      f = fit(px, py, .12, false); if (!f.ok) f = fit(px, py, .3, false);
      /* the size can creep: a fast bar blurs the rim and the search, started from the last size, keeps finding edges
         near it (the rack, the far plate). So the rim is also looked for from a size a little smaller and a little
         bigger, and a fit that clearly explains more of the rim, and looks like the plate, puts the size right. */
      for (const s of [.93, 1.07]){
        const r = fit(px, py, .12, false, s);
        if (r.ok && r.look >= need && r.inl >= (f.ok ? f.inl : 0) + .12 && agrees(r)) f = r;
      }
      /* a smaller fit may be a ring on the plate's face (bumpers have one at about nine tenths of the rim, crisp all
         round, while the rim itself can be faint against a dark shirt): the size only shrinks when no rim is found at
         the size it had */
      if (f.ok && f.b < .96 * tr.b){
        const o = fitRim(img, { cx:f.cx, cy:f.cy, a:tr.a, b:tr.b }, { band:.05, minInl:.22 });
        if (o.ok && o.inl >= .6 * f.inl && Math.abs(o.b / tr.b - 1) < .04){ o.look = f.look; o.sure = f.sure; f = o; }
      }
      /* the size from the tap: the bar coming toward the phone makes the plate bigger by a tenth or so; the ring on a
         bumper's face is a tenth smaller, so smaller is held tighter */
      if (f.ok && tr.b0 && (f.b / tr.b0 < .91 || f.b / tr.b0 > 1.15)) f = { ok:false, inl:0 };
      if (f.ok && !agrees(f)) f = { ok:false, inl:0 };
      /* with the face found, it says where the plate is: the rim, which a dark shirt or hair behind the plate can pull
         toward them, gives only the size, and only when it sits right on the face's place */
      if (m && !tr.lost){
        const on = f.ok && Math.hypot(f.cx - m.cx, f.cy - m.cy) <= .12 * R;
        f = on ? { ...f, sure:!!f.sure } : { ok:true, cx:m.cx, cy:m.cy, a:tr.a, b:tr.b, inl:f.inl || 0, look:f.ok ? f.look : NaN, sure:false, byPic:true };   /* on the face's place, the rim's own centre is the finer */
      }
    }
    else {
      const cands = [], step = .2 * R;
      for (let oy = -reach; oy <= reach + 1e-9; oy += step) for (let ox = -reach; ox <= reach + 1e-9; ox += step){
        if (ox * ox + oy * oy > reach * reach) continue;
        cands.push({ x:px + ox, y:py + oy, m:tr.prof ? profileMatch(tr.prof, ringProfile(img, px + ox, py + oy, tr.a, tr.b)) || -1 : 0 });
      }
      cands.sort((p, q) => q.m - p.m);
      for (const c of cands.slice(0, 4)){ const r = fit(c.x, c.y, .2, true); if (r.ok && (!f.ok || r.look > f.look)) f = r; }
    }
    /* most of the plate out of the frame: its arc of rim gives the centre well, the size badly, so the size is kept */
    if (f.ok && f.vis < .55){
      const r = fitRim(img, { cx:f.cx, cy:f.cy, a:tr.a, b:tr.b }, { band:.08, minInl:.22, fixR:true });
      if (r.ok && Math.hypot(r.cx - f.cx, r.cy - f.cy) < .1 * R){ r.look = f.look; r.sure = f.sure; f = r; }
    }
    /* a blurred frame whose rim cannot be fitted: where the picture matched well is where the plate is */
    if (!f.ok && m && m.score >= .7) f = { ok:true, cx:m.cx, cy:m.cy, a:tr.a, b:tr.b, inl:0, look:NaN, byPic:true };
    /* the face's picture is renewed (it turns, the light changes) only from a clear rim fit that agrees with it, so it
       cannot slide onto something else */
    /* the face's picture is renewed (it turns, the light changes) at where it was found, now and then or when it
       matches less well, and never from a poor match, so it cannot slide onto something else */
    const firm = f.ok && f.sure;
    tr.age = (tr.age || 0) + 1;
    if (!tr.tpl ? firm : m && !tr.lost && m.score >= .7 && (m.score < .9 || tr.age >= 15)){ const T = plateTpl(img, f.cx, f.cy, R); if (T){ tr.tpl = T; tr.age = 0; } }
    if (f.ok && (firm || !tr.prof)){
      const now = ringProfile(img, f.cx, f.cy, f.a, f.b);
      if (!tr.prof) tr.prof = now;
      else if (f.look === f.look){
        tr.base = .9 * tr.base + .1 * f.look;
        for (let k = 0; k < now.length; k++) if (now[k] === now[k]) tr.prof[k] = tr.prof[k] === tr.prof[k] ? .85 * tr.prof[k] + .15 * now[k] : now[k];
      }
    }
  }
  if (f.ok){
    /* its speed: from frame to frame, but not across a gap (finding it again after a loss is a jump, not a speed), and
       never more than a bar moves (18 plate radii a second is 4 m/s) */
    if (tr.lost){ tr.vx = 0; tr.vy = 0; }
    else if (dt > 0){ tr.vx = .5 * tr.vx + .5 * (f.cx - tr.cx) / dt; tr.vy = .5 * tr.vy + .5 * (f.cy - tr.cy) / dt; }
    const sp = Math.hypot(tr.vx, tr.vy), top = 18 * R;
    if (sp > top){ tr.vx *= top / sp; tr.vy *= top / sp; }
    tr.cx = f.cx; tr.cy = f.cy; tr.a = .6 * tr.a + .4 * f.a; tr.b = .6 * tr.b + .4 * f.b; tr.lost = 0;
  } else { tr.cx = px; tr.cy = py; tr.lost += Math.max(dt, 1e-3); tr.vx *= .8; tr.vy *= .8; }       /* coasting slows, so a guess cannot fly off */
  tr.t = t;
  return { ok:!!f.ok, cx:tr.cx, cy:tr.cy, a:f.ok ? f.a : tr.a, b:f.ok ? f.b : tr.b, inl:f.inl || 0, look:f.look, byPic:!!f.byPic, sure:!!f.sure };
}

/* ---------- contrast ----------
   A black bumper in front of a dark shirt, filmed in HDR and toned down by the browser, has its rim in the deep
   shadows, where little contrast is left. mode 1 stretches the frame to its full range and lifts the shadows; mode 2
   rescales every pixel by the brightness and spread around it (about a plate's radius), so a dark rim on a dark shirt
   stands out as well as one on a bright wall. In place. */
function boost(g, w, h, mode, r){
  const N = w * h;
  if (mode === 1){
    const s = []; for (let i = 0; i < N; i += 7) s.push(g[i]); s.sort((p, q) => p - q);
    const lo = s[Math.floor(s.length * .01)], hi = s[Math.floor(s.length * .99)], d = Math.max(8, hi - lo);
    for (let i = 0; i < N; i++){ const v = Math.max(0, Math.min(1, (g[i] - lo) / d)); g[i] = 255 * Math.pow(v, .6); }
    return g;
  }
  const q = Math.max(4, Math.round(r || 16)), I = new Float64Array((w + 1) * (h + 1)), J = new Float64Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++){ let a = 0, b = 0; for (let x = 0; x < w; x++){ const v = g[y * w + x]; a += v; b += v * v; const k = (y + 1) * (w + 1) + x + 1; I[k] = I[k - w - 1] + a; J[k] = J[k - w - 1] + b; } }
  const out = new Float32Array(N);
  for (let y = 0; y < h; y++){ const ya = Math.max(0, y - q), yb = Math.min(h, y + q + 1);
    for (let x = 0; x < w; x++){ const xa = Math.max(0, x - q), xb = Math.min(w, x + q + 1), n = (xb - xa) * (yb - ya);
      const k1 = yb * (w + 1) + xb, k2 = ya * (w + 1) + xb, k3 = yb * (w + 1) + xa, k4 = ya * (w + 1) + xa;
      const m = (I[k1] - I[k2] - I[k3] + I[k4]) / n, v = Math.max(0, (J[k1] - J[k2] - J[k3] + J[k4]) / n - m * m);
      out[y * w + x] = Math.max(0, Math.min(255, 128 + 64 * (g[y * w + x] - m) / (Math.sqrt(v) + 10))); } }
  g.set(out); return g;
}

/* ---------- the whole set at once ----------
   Following the plate from frame to frame carries any mistake forward: at 30 fps a fast bar is a blur for a few frames,
   and a black bumper in front of a dark shirt has little rim, so a tracker can slip onto the shirt or the rack and stay
   there. So each frame also lists every circle of about the plate's size in a band around where it was tapped (a
   circle Hough transform at that size), the tracker's own answer among them, and at the end the one path through the
   set that is most plate-like and moves the way a bar can is chosen (dynamic programming), across a few blurred frames
   where need be. */
function plateCands(full, o){
  const sc = 1, img = o.local ? { ...full, g:boost(Float32Array.from(full.g), full.w, full.h, 2, o.b0) } : full;   /* the circle search sees local contrast */
  const { g, w, h } = img, x0 = 0, y0 = 0, b0 = o.b0 / sc, asp = o.asp || 1, N = w * h;
  const toFull = (x, y) => ({ x:full.x0 + x * sc, y:full.y0 + y * sc });
  const rlo = Math.max(3, Math.floor(b0 * .84)), rhi = Math.ceil(b0 * 1.16);
  const gx = new Float32Array(N), gy = new Float32Array(N), mg = new Float32Array(N);
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++){
    const i = y * w + x;
    const X = g[i - w + 1] + 2 * g[i + 1] + g[i + w + 1] - g[i - w - 1] - 2 * g[i - 1] - g[i + w - 1];
    const Y = g[i + w - 1] + 2 * g[i + w] + g[i + w + 1] - g[i - w - 1] - 2 * g[i - w] - g[i - w + 1];
    gx[i] = X; gy[i] = Y; mg[i] = Math.sqrt(X * X + Y * Y);
  }
  const smp = []; for (let i = 0; i < N; i += 5) smp.push(mg[i]); smp.sort((p, q) => p - q);
  const thr = Math.max(40, smp[Math.floor(smp.length * .85)] || 0), acc = new Float32Array(N), ex = [], ey = [], enx = [], eny = [];
  for (let i = 0; i < N; i++){
    if (mg[i] <= thr) continue;
    const X = i % w, Y = (i / w) | 0, nx = gx[i] / mg[i], ny = gy[i] / mg[i];
    ex.push(X); ey.push(Y); enx.push(nx); eny.push(ny);
    for (let sg = -1; sg <= 1; sg += 2){ const ux = sg * nx * asp, uy = sg * ny;          /* every other radius: the 3 x 3 sum below fills in */
      for (let r = rlo; r <= rhi; r += 2){
        const cx = (X + ux * r + .5) | 0, cy = (Y + uy * r + .5) | 0;
        if (cx >= 0 && cy >= 0 && cx < w && cy < h) acc[cy * w + cx] += 2;
      } }
  }
  const S = new Float32Array(N);
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++){ let s = 0; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) s += acc[(y + j) * w + x + i]; S[y * w + x] = s; }
  const I = new Float64Array((w + 1) * (h + 1)), q = Math.round(8 / sc), P = new Float32Array(N), nm = sc > 1 ? 2 : 3;
  for (let y = 0; y < h; y++){ let row = 0; for (let x = 0; x < w; x++){ row += S[y * w + x]; I[(y + 1) * (w + 1) + x + 1] = I[y * (w + 1) + x + 1] + row; } }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++){
    const xa = Math.max(0, x - q), xb = Math.min(w, x + q + 1), ya = Math.max(0, y - q), yb = Math.min(h, y + q + 1);
    P[y * w + x] = S[y * w + x] - (I[yb * (w + 1) + xb] - I[ya * (w + 1) + xb] - I[yb * (w + 1) + xa] + I[ya * (w + 1) + xa]) / ((xb - xa) * (yb - ya));
  }
  const pk = [];
  let pmax = 0; for (let i = 0; i < N; i++) if (P[i] > pmax) pmax = P[i];
  for (let y = nm; y < h - nm; y++) for (let x = nm; x < w - nm; x++){
    const s = P[y * w + x]; if (!(s > .2 * pmax)) continue;
    let top = true;
    for (let j = -nm; j <= nm && top; j++) for (let i = -nm; i <= nm; i++) if ((i || j) && P[(y + j) * w + x + i] > s){ top = false; break; }
    if (top) pk.push({ x:x + .5, y:y + .5, s });
  }
  pk.sort((p, q2) => q2.s - p.s);
  const list = pk.slice(0, 10);
  if (o.extra) list.push({ x:(o.extra.cx - full.x0) / sc, y:(o.extra.cy - full.y0) / sc, src:1 });
  const out = [];
  for (const c of list){
    /* the radius best backed by edges whose slope points along it */
    const hist = new Float32Array(rhi + 3);
    for (let e = 0; e < ex.length; e++){
      const dy = ey[e] + .5 + y0 - c.y; if (dy > rhi + 1 || dy < -rhi - 1) continue;
      const dx = (ex[e] + .5 + x0 - c.x) / asp; if (dx > rhi + 1 || dx < -rhi - 1) continue;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d < rlo - 1 || d > rhi + 1) continue;
      if (Math.abs(dx * enx[e] + dy * eny[e]) / d > .9) hist[Math.round(d)]++;
    }
    let br = b0, bs = 0;
    for (let r = rlo; r <= rhi; r++){ const s = (hist[r - 1] + hist[r] + hist[r + 1]) / (2 * Math.PI * r); if (s > bs){ bs = s; br = r; } }
    if (c.src){ const e = o.extra; out.push({ x:e.cx, y:e.cy, a:e.a, b:e.b, s:bs, inl:e.inl || 0, src:e.sure ? 2 : 1 }); continue; }
    const at = toFull(c.x, c.y), B = br * sc, f = fitRim(full, { cx:at.x, cy:at.y, a:B * asp, b:B }, { band:.1, minInl:.2 });
    out.push(f.ok ? { x:f.cx, y:f.cy, a:f.a, b:f.b, s:bs, inl:f.inl } : { x:at.x, y:at.y, a:B * asp, b:B, s:bs, inl:0 });
  }
  return out;
}
/* frames: [{ t, c:[candidates] }]; start: where the plate was tapped; R: its size. Returns the chosen candidate for each
   frame, or null where none fits (a gap of up to 4 frames may be crossed). */
/* What does not move: the middle value of each pixel over frames spread through the set (shrunk by s). The rack, the
   lights and the stored plates are in it; the plate, whenever it moves, is not. lows: [Uint8Array] of w x h. */
function stillOf(lows, w, h){
  const pick = lows.filter((_, i) => i % Math.max(1, Math.floor(lows.length / 41)) === 0), n = pick.length, B = new Uint8Array(w * h), col = new Uint8Array(n);
  for (let i = 0; i < w * h; i++){ for (let j = 0; j < n; j++) col[j] = pick[j][i]; col.sort(); B[i] = col[n >> 1]; }
  return B;
}
/* How much a circle at (x, y) of size b differs from what does not move, in that frame (0 to 1): its rim and face
   sampled against the still picture. */
function moving(low, B, w, h, s, x, y, b){
  let d = 0, n = 0;
  for (const f of [.35, .6, .85, 1]) for (let k = 0; k < 24; k++){
    const X = Math.round((x + f * b * Math.cos(k * Math.PI / 12)) / s - .5), Y = Math.round((y + f * b * Math.sin(k * Math.PI / 12)) / s - .5);
    if (X < 0 || Y < 0 || X >= w || Y >= h) continue;
    d += Math.abs(low[Y * w + X] - B[Y * w + X]); n++;
  }
  return n ? Math.min(1, d / n / 40) : 0;
}

function bestPath(frames, start, R){
  const T = frames.length, cost = [], back = [], vmax = 12 * R, GAP = 4, SKIP = 1, BON2 = .4, BON1 = .1, MW = 2, SW = 4;   /* 12 plate radii a second is 2.7 m/s */
  /* plate-like: edges all round at its size, a rim fit; the tracker's own answer counts for more when its rim and the
     plate's face agreed (in a softer picture other round things can score as well as the plate) */
  const emit = c => -(.5 * c.s + c.inl + (c.src === 2 ? BON2 : c.src ? BON1 : 0) + MW * (c.mv || 0)) + SW * Math.abs(Math.log(c.b / R));
  for (let t = 0; t < T; t++){ const n = frames[t].c.length; cost.push(new Float64Array(n).fill(Infinity)); back.push(new Int32Array(n).fill(-1)); }
  let first = -1;
  for (let t = 0; t < T && first < 0; t++) frames[t].c.forEach((c, i) => { if (Math.hypot(c.x - start.x, c.y - start.y) < .3 * R){ cost[t][i] = emit(c) + SKIP * t; first = t; } });
  if (first < 0) return frames.map(() => null);
  for (let t = first + 1; t < T; t++) for (let i = 0; i < frames[t].c.length; i++){
    const c = frames[t].c[i]; let bc = Infinity, bp = -1;
    for (let gp = 1; gp <= GAP && t - gp >= first; gp++){
      const dt = frames[t].t - frames[t - gp].t;
      for (let j = 0; j < frames[t - gp].c.length; j++){
        const pc = cost[t - gp][j]; if (pc === Infinity) continue;
        const p = frames[t - gp].c[j], d = Math.hypot(c.x - p.x, c.y - p.y);
        if (d > vmax * dt + .15 * R) continue;
        const tc = pc + 2.5 * (d / R) ** 2 / gp + 8 * Math.abs(Math.log(c.b / p.b)) + SKIP * (gp - 1);
        if (tc < bc){ bc = tc; bp = (t - gp) * 64 + j; }
      }
    }
    if (bp >= 0 && c.b >= .91 * R){ cost[t][i] = bc + emit(c); back[t][i] = bp; }
  }
  let best = Infinity, at = -1;
  for (let t = Math.max(first, T - GAP); t < T; t++) for (let i = 0; i < frames[t].c.length; i++){ const v = cost[t][i] + SKIP * (T - 1 - t); if (v < best){ best = v; at = t * 64 + i; } }
  const pick = frames.map(() => null);
  while (at >= 0){ const t = Math.floor(at / 64), i = at % 64; pick[t] = frames[t].c[i]; at = back[t][i]; }
  return pick;
}

/* ---------- from the plate's path to reps ---------- */
/* Local quadratic regression (tricube weights) over a window of half-width h seconds: a smoothed value and its slope at
   every sample. It works with uneven frame times and gaps, unlike a filter that assumes a fixed frame rate. */
function loess(t, y, h){
  const n = t.length, ys = new Float64Array(n), vs = new Float64Array(n);
  let lo = 0, hi = 0;
  for (let i = 0; i < n; i++){
    while (t[i] - t[lo] > h) lo++;
    if (hi < i) hi = i;
    while (hi + 1 < n && t[hi + 1] - t[i] <= h) hi++;
    let s0 = 0, s1 = 0, s2 = 0, s3 = 0, s4 = 0, b0 = 0, b1 = 0, b2 = 0, m = 0;
    for (let j = lo; j <= hi; j++){
      const u = (t[j] - t[i]) / h, a = Math.abs(u);
      if (a >= 1) continue;
      const wt = (1 - a * a * a) ** 3, u2 = u * u;
      s0 += wt; s1 += wt * u; s2 += wt * u2; s3 += wt * u2 * u; s4 += wt * u2 * u2;
      b0 += wt * y[j]; b1 += wt * u * y[j]; b2 += wt * u2 * y[j]; m++;
    }
    const c = m >= 4 ? solve3(s0, s1, s2, s2, s3, s4, b0, b1, b2) : null;
    if (c){ ys[i] = c[0]; vs[i] = c[1] / h; }
    else {
      const d = s0 * s2 - s1 * s1;
      if (m >= 2 && Math.abs(d) > 1e-12){ ys[i] = (b0 * s2 - b1 * s1) / d; vs[i] = (s0 * b1 - s1 * b0) / d / h; }
      else { ys[i] = y[i]; vs[i] = 0; }
    }
  }
  return { y:ys, v:vs };
}
/* Turning points: a low or a high counts once the path has moved at least H away from it. */
function zigzag(Y, H){
  const ext = [];
  let mode = 0, lo = 0, hi = 0, cur = 0;
  for (let i = 1; i < Y.length; i++){
    if (mode === 0){
      if (Y[i] > Y[hi]) hi = i;
      if (Y[i] < Y[lo]) lo = i;
      if (Y[hi] - Y[lo] >= H){ if (hi > lo){ ext.push({ i:lo, hi:false }); mode = 1; cur = hi; } else { ext.push({ i:hi, hi:true }); mode = -1; cur = lo; } }
    } else if (mode === 1){
      if (Y[i] > Y[cur]) cur = i; else if (Y[cur] - Y[i] >= H){ ext.push({ i:cur, hi:true }); mode = -1; cur = i; }
    } else {
      if (Y[i] < Y[cur]) cur = i; else if (Y[i] - Y[cur] >= H){ ext.push({ i:cur, hi:false }); mode = 1; cur = i; }
    }
  }
  if (mode) ext.push({ i:cur, hi:mode === 1 });
  return ext;
}
/* The exact moment the bar turns at the bottom (dir 1) or the top (dir -1), from the raw positions near a first guess tb.
   Around a turn the bar moves at a near-constant acceleration on each side, or stands still through a pause or a hold:
   height = c + aL (t - tau)^2 before tau, c + aR (t - tau)^2 after, each side curving the right way or flat. tau is
   searched in 1 ms steps; c, aL and aR are solved for each. A smoothed speed would put a sharp stop late. */
function turn(T, Y, tb, dir, dt){
  const L = Math.max(.12, 4 * dt), idx = [];
  for (let i = 0; i < T.length; i++) if (Math.abs(T[i] - tb) <= L) idx.push(i);
  if (idx.length < 6) return null;
  const n = idx.length;
  let best = null;
  for (let tau = tb - L + 2 * dt; tau <= tb + L - 2 * dt + 1e-9; tau += .001){
    let sl = 0, sr = 0, sll = 0, srr = 0, sy = 0, sly = 0, sry = 0;
    for (const i of idx){
      const u = T[i] - tau, l = u < 0 ? u * u : 0, r = u > 0 ? u * u : 0;
      sl += l; sr += r; sll += l * l; srr += r * r; sy += Y[i]; sly += l * Y[i]; sry += r * Y[i];
    }
    /* least squares for c, aL, aR; a side that curves the wrong way is held flat instead */
    const fits = [], s3 = solve3(n, sl, sr, sll, 0, srr, sy, sly, sry);
    if (s3) fits.push(s3);
    if (sll > 0){ const d = n * sll - sl * sl; if (d > 1e-18) fits.push([(sy * sll - sl * sly) / d, (n * sly - sl * sy) / d, 0]); }
    if (srr > 0){ const d = n * srr - sr * sr; if (d > 1e-18) fits.push([(sy * srr - sr * sry) / d, 0, (n * sry - sr * sy) / d]); }
    for (const [c, aL, aR] of fits){
      if (aL * dir < 0 || aR * dir < 0) continue;
      let e = 0;
      for (const i of idx){ const u = T[i] - tau, m = c + (u < 0 ? aL : aR) * u * u; e += (Y[i] - m) ** 2; }
      if (!best || e < best.e) best = { e, t:tau, y:c };
    }
  }
  return best;
}
/* One rep's way up: from where the bar turns at the bottom to where it stops at the top, as a linear transducer counts it
   (a pause at the bottom and a lockout hold are left out). The first guesses are where the smoothed speed passes 15% of
   the rep's peak, where the bar is clearly moving; turn() then finds the exact turns from the raw heights. A sticking
   point that slows the bar partway is bridged while it is still well short of the top. */
function repBounds(T, Y, V, c, raw, dt){
  const { i0, i1, lo, hi, rise } = c;
  let p = i0;
  for (let i = i0; i <= i1; i++) if (V[i] > V[p]) p = i;
  const pv = V[p], thr = .15 * pv;
  let s = p;
  for (;;){ while (s > lo && V[s - 1] > thr) s--; if (s <= lo || Y[s] - Y[i0] <= .2 * rise) break; s--; }
  let e = p;
  for (;;){ while (e < hi && V[e + 1] > thr) e++; if (e >= hi || Y[i1] - Y[e] <= .2 * rise) break; e++; }
  const cross = (i, j) => { const f = (thr - V[i]) / ((V[j] - V[i]) || 1e-12); return { t:T[i] + f * (T[j] - T[i]), slope:(V[j] - V[i]) / ((T[j] - T[i]) || 1e-9) }; };
  const a0 = s > 0 ? cross(s - 1, s) : { t:T[s], slope:0 }, b0 = e + 1 < T.length ? cross(e, e + 1) : { t:T[e], slope:0 };
  /* without the raw heights (or if a fit fails): run the speed down to zero along its slope at the 15% mark */
  let ts = a0.slope > 0 ? a0.t - thr / a0.slope : a0.t, te = b0.slope < 0 ? b0.t - thr / b0.slope : b0.t;
  const at = t => { let k = 1; while (k < T.length - 1 && T[k] < t) k++; const f = (t - T[k - 1]) / ((T[k] - T[k - 1]) || 1e-9); return Y[k - 1] + Math.max(0, Math.min(1, f)) * (Y[k] - Y[k - 1]); };
  let ys = at(ts), ye = at(te);
  if (raw){
    const A = turn(T, raw, a0.t, 1, dt), B = turn(T, raw, b0.t, -1, dt);
    if (A && A.t < T[p]){ ts = A.t; ys = A.y; }
    if (B && B.t > T[p]){ te = B.t; ye = B.y; }
  }
  return { t0:ts, t1:te, rom:ye - ys, mcv:(ye - ys) / Math.max(1e-6, te - ts), pv };
}
/* Reps: each low followed by a high that rises at least minRom, with more up-and-down than sideways travel (so a walkout,
   unracking or re-racking does not count), and at least 55% of the set's typical rise (so a half-bounce does not count).
   Y and V are the smoothed height and speed; o.raw, the unsmoothed heights, places each rep's turns exactly. */
function findReps(T, Y, V, X, o = {}){
  const H = o.hyst || .05, minRom = o.minRom || .1, ext = zigzag(Y, H), cands = [];
  for (let k = 0; k + 1 < ext.length; k++){
    if (ext[k].hi || !ext[k + 1].hi) continue;
    const i0 = ext[k].i, i1 = ext[k + 1].i, rise = Y[i1] - Y[i0];
    if (rise < minRom) continue;
    let xl = Infinity, xh = -Infinity;
    for (let i = i0; i <= i1; i++){ xl = Math.min(xl, X[i]); xh = Math.max(xh, X[i]); }
    if (xh - xl > .8 * rise) continue;
    cands.push({ i0, i1, rise, lo:k > 0 ? ext[k - 1].i : 0, hi:k + 2 < ext.length ? ext[k + 2].i : T.length - 1 });
  }
  const med = median(cands.map(c => c.rise));
  const dt = o.dt || (T.length > 1 ? (T[T.length - 1] - T[0]) / (T.length - 1) : .033);
  /* a rep's start and end must lie within its own stretch of the path (a fit across a gap in the tracking can land
     anywhere); otherwise the lowest and highest points of that stretch are used */
  return cands.filter(c => c.rise >= .55 * med).map(c => {
    const r = repBounds(T, Y, V, c, o.raw, dt), lo = T[c.lo] - dt, hi = T[c.hi] + dt;
    const bad0 = !(r.t0 >= lo && r.t0 <= hi), bad1 = !(r.t1 >= lo && r.t1 <= hi && r.t1 > r.t0 + dt);
    if (bad0 || bad1 || !(r.rom > 0) || !(r.mcv > 0)){
      r.t0 = T[c.i0]; r.t1 = T[c.i1]; r.rom = Y[c.i1] - Y[c.i0]; r.mcv = r.rom / Math.max(dt, r.t1 - r.t0);
    }
    return r;
  });
}
function medFilter(a, half){
  const out = new Float64Array(a.length);
  for (let i = 0; i < a.length; i++) out[i] = median(a.slice(Math.max(0, i - half), Math.min(a.length, i + half + 1)));
  return out;
}
/* The whole measurement, from the tracked frames: [{ t, x, y, a, b, ok, inl }] in pixels of the shown picture.
   o: { W, H: picture size; diam: the plate's diameter in metres; capture: the slow-motion capture rate (0 if none);
   fullPx: the plate's diameter in the video's own pixels }.
   Vertical travel is scaled by the plate's height in the picture and sideways travel by its width, so a phone turned a
   little off square to the bar, or tilted up or down, still measures true distances. Positions are taken from the
   middle of the picture, so a bar drifting toward or away from the camera keeps its scale. */
function analyseTrack(frames, o){
  const ok = frames.filter(f => f.ok), warn = [];
  if (ok.length < 12) return { reps:[], warn:['short'], fps:0, path:[], angle:0 };
  const raw = [];
  for (let i = 1; i < ok.length; i++){ const d = ok[i].t - ok[i - 1].t; if (d > 0) raw.push(d); }
  const fileDt = median(raw) || 1 / 30, slow = o.capture ? Math.min(1, (1 / fileDt) / o.capture) : 1;
  const t0 = ok[0].t, T = ok.map(f => (f.t - t0) * slow), dt = fileDt * slow, fps = 1 / dt;
  const half = Math.max(1, Math.round(.15 / dt));
  const sb = loess(T, medFilter(ok.map(f => f.b), half), .5).y, sa = loess(T, medFilter(ok.map(f => f.a), half), .5).y;
  /* the phone moving: where it was measured in enough frames (the screen checks every third) and moved more than about
     3 pixels, its smoothed movement is taken off the plate's path */
  const known = [];
  ok.forEach((f, i) => { if (f.cam) known.push(i); });
  let camX = null, camY = null, moved = 0;
  if (known.length >= Math.max(12, ok.length * .2)){
    const Tk = known.map(i => T[i]), cx = loess(Tk, known.map(i => ok[i].cam.x), .08).y, cy = loess(Tk, known.map(i => ok[i].cam.y), .08).y;
    camX = new Float64Array(ok.length); camY = new Float64Array(ok.length);
    for (let i = 0, j = 0; i < ok.length; i++){
      while (j + 1 < Tk.length && Tk[j + 1] <= T[i]) j++;
      const f = j + 1 < Tk.length && T[i] > Tk[j] ? (T[i] - Tk[j]) / (Tk[j + 1] - Tk[j]) : 0;
      camX[i] = cx[j] + f * ((j + 1 < Tk.length ? cx[j + 1] : cx[j]) - cx[j]); camY[i] = cy[j] + f * ((j + 1 < Tk.length ? cy[j + 1] : cy[j]) - cy[j]);
      moved = Math.max(moved, Math.hypot(camX[i], camY[i]));
    }
    if (moved < Math.max(3, .02 * median(sb))){ camX = camY = null; }
  }
  const Y = ok.map((f, i) => (o.H / 2 - f.y + (camY ? camY[i] : 0)) * o.diam / (2 * sb[i])), X = ok.map((f, i) => (f.x - (camX ? camX[i] : 0) - o.W / 2) * o.diam / (2 * sa[i]));
  const h = Math.max(.05, 2.6 * dt), sy = loess(T, Y, h), sx = loess(T, X, h);
  /* a rep rises about as far as the others: one under half the usual rise is a jolt or a slip of the tracking */
  const reps0 = findReps(T, sy.y, sy.v, sx.y, { ...o, raw:Y, dt }), romMed = median(reps0.map(r => r.rom));
  const reps = reps0.filter(r => r.rom >= .5 * romMed);
  /* how far off square the camera was, how much the plate's size changed, and how many frames lost the plate */
  const aspect = median(ok.map(f => Math.min(f.a, f.b) / Math.max(f.a, f.b))), angle = Math.acos(Math.min(1, aspect)) * 180 / Math.PI;
  /* the size's spread, leaving out its top and bottom 3% (a hand over the rim for a moment is not the bar moving) */
  const sbs = Array.from(sb).sort((p, q) => p - q), pc = f => sbs[Math.min(sbs.length - 1, Math.floor(f * sbs.length))];
  const bMed = median(sb), change = (pc(.97) - pc(.03)) / bMed;
  const all = frames.map(f => ({ T:(f.t - t0) * slow, ok:f.ok, inl:f.inl || 0 })), lostShare = 1 - ok.length / frames.length;
  reps.forEach(r => {
    const inside = all.filter(f => f.T >= r.t0 - 1e-9 && f.T <= r.t1 + 1e-9), good = inside.filter(f => f.ok);
    let gap = 0, last = r.t0;
    good.forEach(f => { gap = Math.max(gap, f.T - last); last = f.T; });
    gap = Math.max(gap, r.t1 - last);
    const miss = 1 - good.length / Math.max(1, (r.t1 - r.t0) * fps), weak = good.length && good.reduce((a, f) => a + f.inl, 0) / good.length < .55;
    const why = [];
    if (gap > 4 / fps || miss > .25) why.push('lost');
    else if (miss > .08 || weak) why.push('weak');
    if (fps < 45) why.push('fps');
    if (angle > 15) why.push('angle');
    r.q = why.includes('lost') || angle > 25 ? 'poor' : why.length ? 'check' : 'good';
    r.why = why;
  });
  if (fps < 45) warn.push('fps');
  if (angle > 15) warn.push('angle');
  if (change > .04) warn.push('depth');
  if (lostShare > .05) warn.push('lost');
  if (o.fullPx && o.fullPx < 70) warn.push('small');
  if (camX) warn.push('moved');
  if (!reps.length) warn.push('norep');
  /* the path, thinned to at most about 320 points, for drawing later */
  const step = Math.max(1, Math.ceil(T.length / 320)), path = [];
  for (let i = 0; i < T.length; i += step) path.push([+T[i].toFixed(3), +sx.y[i].toFixed(4), +sy.y[i].toFixed(4)]);
  return { reps, warn, fps, angle, change, lostShare, path, span:[t0, ok[ok.length - 1].t], moved:camX ? moved * o.diam / (2 * bMed) : 0 };
}

if (typeof module !== 'undefined') module.exports = { mp4Index, parseMoov, hevcCodec, median, grayOf, pix, rayEdge, fitCircle, fitRim, findPlate, plateFit, plateCands, bestPath, boost, stillOf, moving, ringProfile, profileMatch, trackStart, trackStep, patchRef, patchShift, pickAnchors, cameraShift, loess, zigzag, findReps, repBounds, analyseTrack };
