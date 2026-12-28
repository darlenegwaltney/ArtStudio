// Software paint engine. Every medium is computed pixel by pixel from a "coverage" map,
// so wax can skip over paper bumps, watercolor can pool at its edges, and oil can hold brush ridges.
const PAPER = [255, 254, 250];
const Noise = (() => {
  const N = 512; let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const make = octaves => {
    const out = new Float32Array(N * N);
    for (const [cells, amp] of octaves) {
      const g = Float32Array.from({ length: cells * cells }, rnd), s = cells / N;
      for (let y = 0; y < N; y++) { const fy = y * s, y0 = fy | 0, y1 = (y0 + 1) % cells; let ty = fy - y0; ty = ty * ty * (3 - 2 * ty);
        for (let x = 0; x < N; x++) { const fx = x * s, x0 = fx | 0, x1 = (x0 + 1) % cells; let tx = fx - x0; tx = tx * tx * (3 - 2 * tx);
          const a = g[y0 * cells + x0], b = g[y0 * cells + x1], c = g[y1 * cells + x0], d = g[y1 * cells + x1];
          out[y * N + x] += amp * (a + (b - a) * tx + (c - a) * ty + (a - b - c + d) * tx * ty); } }
    }
    let lo = 1e9, hi = -1e9; for (const v of out) { if (v < lo) lo = v; if (v > hi) hi = v; }
    const B = 2048, h = new Uint32Array(B), k = (B - 1) / (hi - lo); for (const v of out) h[(v - lo) * k | 0]++;
    const cdf = new Float32Array(B); let t = 0; for (let i = 0; i < B; i++) { t += h[i]; cdf[i] = t / out.length; }
    for (let i = 0; i < out.length; i++) out[i] = cdf[(out[i] - lo) * k | 0]; // even spread 0..1
    return out;
  };
  return { tooth: make([[128, 1], [256, .7]]), fine: make([[256, 1], [512, .8]]), cloud: make([[6, 1], [14, .6], [34, .35]]), wob: make([[20, 1], [64, .6]]) };
})();

const MEDIA = [
  { id: 'crayon', name: 'Crayon', note: 'Waxy, skips over the paper', r: 15, step: .25, acc: 1 },
  { id: 'pencil', name: 'Colored pencil', note: 'Fine grain, builds in layers', r: 9, step: .25, acc: 1 },
  { id: 'marker', name: 'Marker', note: 'Bold and flat, darkens on overlap', r: 18, step: .2 },
  { id: 'watercolor', name: 'Watercolor', note: 'See-through, pools at the edges', r: 36, step: .15 },
  { id: 'oil', name: 'Oil paint', note: 'Thick ridges, picks up wet color', r: 26, step: .14 },
  { id: 'pastel', name: 'Soft pastel', note: 'Chalky, dusty and velvety', r: 26, step: .22, acc: 1 },
  { id: 'gel', name: 'Gel pen', note: 'Thin, smooth and solid', r: 6, step: .2 },
  { id: 'acrylic', name: 'Acrylic paint', note: 'Bold and opaque, each stroke dries fast', r: 26, step: .14, eng: 'oil' }, // eng: painted by another medium's code
  { id: 'felt', name: 'Black felt pen', note: 'Crisp black lines, hatching and dots', r: 7, step: .2, eng: 'gel' },
  { id: 'graphite', name: 'Pencil', note: 'Soft gray graphite, shaded in layers', r: 9, step: .25, acc: 1, eng: 'pencil' },
  { id: 'charcoal', name: 'Charcoal', note: 'Velvety blacks you can smudge and lift', r: 24, step: .22, acc: 1, eng: 'pastel' },
];
// Tips: r = size, asp = thickness of a flat tip, ang = fixed angle (or 'dir' to turn with the stroke), flow = how much it lays down,
// dry = how much paper it skips, taper = swells and thins with speed or pencil pressure. Oil tips also set len, gaps, slab.
const TIPS = {
  crayon: [{ n: 'Blunt' }, { n: 'Sharp point', r: .45, flow: 1.5 }, { n: 'Side of crayon', r: 2.4, asp: .32, ang: 'dir', flow: .42 }],
  pencil: [{ n: 'Sharp', r: .7, flow: 1.25 }, { n: 'Blunt', r: 1.5 }, { n: 'Side shading', r: 3.4, asp: .4, ang: 'dir', flow: .34 }],
  marker: [{ n: 'Bullet' }, { n: 'Chisel', r: 1.5, asp: .24, ang: -.75 }, { n: 'Brush tip', r: 1.35, taper: 1 }, { n: 'Fine liner', r: .26 }, { n: 'Dry marker', r: 1.3, asp: .4, ang: 'dir', dry: .5 }],
  watercolor: [{ n: 'Round', taper: .6 }, { n: 'Flat wash', r: 1.7, asp: .3, ang: 'dir' }, { n: 'Mop', r: 2.3, wet: .6 }, { n: 'Rigger', r: .24, taper: 1 }, { n: 'Dry brush', r: 1.2, asp: .45, ang: 'dir', dry: .56 }],
  oil: [{ n: 'Flat bristle' }, { n: 'Round', r: .62, len: 1, taper: .7 }, { n: 'Fan', r: 1.9, len: .24, gaps: .55 }, { n: 'Palette knife', r: 1.35, len: .3, slab: 1 }, { n: 'Liner', r: .22, len: 1, taper: .8, slab: .6 }],
  pastel: [{ n: 'Stick end' }, { n: 'Side of stick', r: 2.3, asp: .35, ang: 'dir', flow: .55 }, { n: 'Pastel pencil', r: .32, flow: 1.6 }],
  gel: [{ n: 'Medium' }, { n: 'Fine', r: .5 }, { n: 'Bold', r: 2 }, { n: 'Calligraphy', r: 2.2, asp: .25, ang: -.75 }],
  acrylic: [{ n: 'Flat' }, { n: 'Filbert', r: .85, len: .9 }, { n: 'Round', r: .6, len: 1, taper: .7 }, { n: 'Fan', r: 1.9, len: .24, gaps: .55 }, { n: 'Palette knife', r: 1.35, len: .3, slab: 1 }, { n: 'Liner', r: .22, len: 1, taper: .8, slab: .6 }],
  graphite: [{ n: 'Sharp point', r: .55, flow: 1.3 }, { n: 'Blunt point', r: 1.4 }, { n: 'Side of lead', r: 3.4, asp: .4, ang: 'dir', flow: .8 }],
  charcoal: [{ n: 'Vine stick', r: .8, flow: .7 }, { n: 'Side of stick', r: 2.4, asp: .35, ang: 'dir', flow: .5 }, { n: 'Compressed', r: .8, flow: 1.8 }, { n: 'Charcoal pencil', r: .3, flow: 1.6 }],
  felt: [{ n: 'Medium', r: .7 }, { n: 'Fine', r: .36 }, { n: 'Bold', r: 1.7 }, { n: 'Brush pen', r: 2, taper: 1 }, { n: 'Chisel', r: 2.6, asp: .25, ang: -.75 }],
};
const ERASER = { id: 'eraser', r: 24, step: .2 }, BLEND = { id: 'blend', r: 26, step: .16 };
const hex = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));
const clamp = v => v < 0 ? 0 : v > 1 ? 1 : v;

class Engine {
  constructor(canvas) {
    this.c = canvas; this.g = canvas.getContext('2d'); const W = this.W = canvas.width, H = this.H = canvas.height, n = W * H;
    this.img = this.g.createImageData(W, H); this.view = this.img.data; this.base = new Uint8ClampedArray(n * 4);
    this.v32 = new Uint32Array(this.view.buffer); this.b32 = new Uint32Array(this.base.buffer);
    this.cov = new Float32Array(n); this.label = new Int16Array(n); this.areas = [0];
    this.paper32 = (255 << 24 | PAPER[2] << 16 | PAPER[1] << 8 | PAPER[0]) >>> 0;
    this.pap = new Uint32Array(n).fill(this.paper32); this.papB = new Uint8ClampedArray(this.pap.buffer); this.undoS = []; this.redoS = []; this.reset();
  }
  reset() { this.b32.set(this.pap); this.v32.set(this.pap); this.undoS = []; this.redoS = []; this.s = null; this.cov.fill(0); this.g.putImageData(this.img, 0, 0); }
  // The drawing underneath: bare paper takes on the new sketch, painted spots keep their paint
  setPaper(c) {
    const next = c ? new Uint32Array(c.getContext('2d').getImageData(0, 0, this.W, this.H).data.buffer) : new Uint32Array(this.pap.length).fill(this.paper32), { b32, v32, pap } = this;
    for (let i = 0; i < b32.length; i++) if (b32[i] === pap[i]) b32[i] = next[i]; v32.set(b32); this.pap = next; this.papB = new Uint8ClampedArray(next.buffer); this.undoS = []; this.redoS = []; this.g.putImageData(this.img, 0, 0);
  }
  load(src) { this.g.drawImage(src, 0, 0, this.W, this.H); this.base.set(this.g.getImageData(0, 0, this.W, this.H).data); this.view.set(this.base); }

  // Split the page into closed areas, then grow each one under the ink so no white halo shows.
  setLines(ctx, cut = 110) {
    const { W, H, label } = this, d = ctx.getImageData(0, 0, W, H), p = d.data, n = W * H, q = new Int32Array(n);
    for (let i = 0; i < n; i++) { label[i] = 255 - p[i * 4] > cut ? -1 : 0; }
    this.areas = [0]; let id = 0;
    for (let i = 0; i < n; i++) if (!label[i]) {
      let a = 0, b = 0; q[b++] = i; label[i] = ++id;
      while (a < b) { const j = q[a++], x = j % W; if (x && !label[j - 1]) label[q[b++] = j - 1] = id; if (x < W - 1 && !label[j + 1]) label[q[b++] = j + 1] = id; if (j >= W && !label[j - W]) label[q[b++] = j - W] = id; if (j < n - W && !label[j + W]) label[q[b++] = j + W] = id; }
      if (b < 60 || id > 32000) { for (let k = 0; k < b; k++) label[q[k]] = -1; id--; } else this.areas[id] = b;
    }
    let a = 0, b = 0; for (let i = 0; i < n; i++) if (label[i] > 0) q[b++] = i;
    if (!b) { label.fill(1); return; }
    while (a < b) { const j = q[a++], x = j % W, v = label[j]; if (x && label[j - 1] < 0) label[q[b++] = j - 1] = v; if (x < W - 1 && label[j + 1] < 0) label[q[b++] = j + 1] = v; if (j >= W && label[j - W] < 0) label[q[b++] = j - W] = v; if (j < n - W && label[j + W] < 0) label[q[b++] = j + W] = v; }
  }
  areaAt(x, y) { return this.label[(y | 0) * this.W + (x | 0)]; }

  begin(med, color, r, area, seed = Math.random() * 1e5 | 0, tip = {}) {
    this.s = { med, tip, sp: 1, id: med.eng || med.id, flat: med.id === 'acrylic', c: hex(color), r, area, seed, x0: 1e9, y0: 1e9, x1: -1, y1: -1, dist: 0, last: null, mid: null, left: 0, dir: [1, 0], res: hex(color) };
    if (med.id === 'watercolor') { const L = this.s.lut = []; for (const v of this.s.c) { const t = new Float32Array(128), k = Math.max(v, 14) / 255; for (let i = 0; i < 128; i++) t[i] = k ** (i / 64); L.push(t); } }
    if (tip.dry) this.s.br = Float32Array.from({ length: 41 }, () => Math.random());
    if ((med.eng || med.id) === 'oil') { const n = this.W * this.H; this.sc ||= new Uint8ClampedArray(n * 3); this.ht ||= new Float32Array(n); this.s.br = Float32Array.from({ length: 41 }, () => tip.slab ? .45 + Math.random() * .16 * (2 - tip.slab) : Math.random()); }
    this.d = null;
  }
  // Curve through the midpoints of the pointer samples
  move(x, y, pr = 1) {
    const s = this.s; if (!s) return; const l = s.last, tp = s.tip.taper; if (tp) { if (pr === 1) { const v = l ? Math.hypot(x - l[0], y - l[1]) / (s.r + 8) : 0; s.sp += (Math.max(.25, 1.35 - v * 1.7) - s.sp) * .25; pr = s.sp; } pr = 1 + (pr * Math.min(1, .25 + s.dist / (s.r * 3)) - 1) * tp; }
    if (!l) { s.last = [x, y, pr]; s.mid = [x, y, pr]; if (s.id !== 'oil') this.stamp(x, y, pr); return; }
    const m = [(l[0] + x) / 2, (l[1] + y) / 2, (l[2] + pr) / 2]; this.curve(s.mid, l, m); s.mid = m; s.last = [x, y, pr];
  }
  curve(a, c, b) {
    const s = this.s, len = Math.hypot(c[0] - a[0], c[1] - a[1]) + Math.hypot(b[0] - c[0], b[1] - c[1]); if (len < .01) return;
    const st = Math.max(.7, s.r * s.med.step * (s.tip.asp ? s.tip.asp * 1.3 : s.tip.slab ? .5 : s.tip.gaps ? .6 : 1)); let t = s.left;
    for (; t <= len; t += st) { const u = t / len, v = 1 - u, x = v * v * a[0] + 2 * u * v * c[0] + u * u * b[0], y = v * v * a[1] + 2 * u * v * c[1] + u * u * b[1];
      const dx = v * (c[0] - a[0]) + u * (b[0] - c[0]), dy = v * (c[1] - a[1]) + u * (b[1] - c[1]), h = Math.hypot(dx, dy); if (h > .01) s.dir = [dx / h, dy / h]; else if (s.id === 'oil') continue; s.dist += st; this.stamp(x, y, v * a[2] + u * b[2]); }
    s.left = t - len;
  }
  mark(x0, y0, x1, y1) { const s = this.s, d = this.d ||= [1e9, 1e9, -1, -1]; d[0] = Math.min(d[0], x0); d[1] = Math.min(d[1], y0); d[2] = Math.max(d[2], x1); d[3] = Math.max(d[3], y1); s.x0 = Math.min(s.x0, x0); s.y0 = Math.min(s.y0, y0); s.x1 = Math.max(s.x1, x1); s.y1 = Math.max(s.y1, y1); }
  stamp(x, y, pr) {
    const s = this.s, { W, H, cov, label } = this, area = s.area, id = s.id, tip = s.tip, r = s.r * (tip.taper ? pr : id === 'marker' || id === 'eraser' || id === 'blend' ? 1 : .6 + .4 * pr), R = Math.ceil(r) + 1;
    const x0 = Math.max(0, (x | 0) - R), x1 = Math.min(W - 1, (x | 0) + R), y0 = Math.max(0, (y | 0) - R), y1 = Math.min(H - 1, (y | 0) + R); if (x1 < x0 || y1 < y0) return;
    this.mark(x0, y0, x1, y1);
    if (id === 'oil') return this.oilStamp(x, y, r, x0, y0, x1, y1); if (id === 'blend') return this.blendStamp(x, y, r, x0, y0, x1, y1);
    const asp = tip.asp || 1, an = tip.ang === 'dir' ? Math.atan2(s.dir[0], -s.dir[1]) : tip.ang || 0, ca = Math.cos(an), sa = Math.sin(an), fl = tip.flow || 1, br = tip.dry && s.br;
    const flow = (id === 'crayon' ? .2 : id === 'pencil' ? .15 : .17) * pr * fl, cap = id === 'crayon' ? .84 : id === 'pencil' ? .8 : .86, sharp = id === 'pastel' ? 1.3 : 3;
    for (let j = y0; j <= y1; j++) for (let i = x0, k = j * W + x0; i <= x1; i++, k++) {
      if (area > 0 && label[k] !== area) continue; const ex = i - x, ey = j - y, dx = ex * ca + ey * sa, dy = (ey * ca - ex * sa) / asp, q = dx * dx + dy * dy; if (q >= r * r) continue; const d = Math.sqrt(q); if (br && br[(dx / r + 1) * 20 | 0] < .3 + Math.min(.3, s.dist / (r * 60))) continue;
      if (s.med.acc) { const v = cov[k] + clamp((1 - d / r) * sharp) * flow; cov[k] = cov[k] > cap ? cov[k] : v > cap ? cap : v; } else { const v = (r - d) * asp; if (v > cov[k]) cov[k] = v; }
    }
  }
  oilStamp(x, y, r, x0, y0, x1, y1) {
    const s = this.s, { W, cov, label, sc, ht, base } = this, [ux, uy] = s.dir, res = s.res, br = s.br, area = s.area;
    const ci = (Math.min(this.H - 1, Math.max(0, y | 0)) * W + Math.min(W - 1, Math.max(0, x | 0))); // pick up what is already on the page
    if (this.b32[ci] !== this.pap[ci] && (area < 0 || label[ci] === area)) for (let c = 0; c < 3; c++) res[c] += (base[ci * 4 + c] - res[c]) * .05;
    for (let c = 0; c < 3; c++) res[c] += (s.c[c] - res[c]) * (s.flat ? 0 : .035); // acrylic dries too fast to pick up the color below
    const load = Math.max(.25, 1.1 - s.dist / (r * 40)), tip = s.tip, len = tip.len || .5, gaps = tip.gaps || 0, slab = tip.slab || 0, ridge = slab ? .9 : .45;
    for (let j = y0; j <= y1; j++) for (let i = x0, k = j * W + x0; i <= x1; i++, k++) {
      if (area > 0 && label[k] !== area) continue; const dx = i - x, dy = j - y, al = (dx * ux + dy * uy) / (r * len), u = (dy * ux - dx * uy) / r, e = 1 - al * al - u * u; if (e <= 0) continue;
      const t = (u + 1) * 20, n = t | 0, b = br[n] + (br[n + 1] - br[n]) * (t - n), a = clamp(e * (slab ? 5 : 2.4)) * clamp(gaps ? (b - gaps) * 6 : b * 1.3 + load - .3) * .62; if (a < .02) continue;
      const first = cov[k] < .01, m = first ? 1 : a, sh = .9 + .2 * b; for (let c = 0; c < 3; c++) sc[k * 3 + c] += (res[c] * sh + (b - .5) * 14 - sc[k * 3 + c]) * m;
      ht[k] = first ? b * a : ht[k] + (b + (Math.abs(u) > .82 ? ridge : 0) - ht[k]) * a; cov[k] += (1 - cov[k]) * a;
    }
  }
  blendStamp(x, y, r, x0, y0, x1, y1) { // drag what is under the brush along with it
    const s = this.s, { W, label, view } = this, R = Math.ceil(r) + 1, n = 2 * R + 1, first = !s.buf || s.bn !== n, b = first ? (s.bn = n, s.buf = new Float32Array(n * n * 3)) : s.buf, cx = x | 0, cy = y | 0;
    for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) { const k = j * W + i; if (s.area > 0 && label[k] !== s.area) continue; const d = Math.hypot(i - x, j - y); if (d >= r) continue;
      const m = ((j - cy + R) * n + i - cx + R) * 3, o = k * 4, a = clamp((1 - d / r) * 2) * .72; if (first || !b[m] && !b[m + 1] && !b[m + 2]) { b[m] = view[o]; b[m + 1] = view[o + 1]; b[m + 2] = view[o + 2]; continue; }
      for (let c = 0; c < 3; c++) { const v = view[o + c] + (b[m + c] - view[o + c]) * a; b[m + c] += (view[o + c] - b[m + c]) * .3; view[o + c] = v; } }
  }
  // Turn coverage into color for a rectangle
  shade(x0, y0, x1, y1) {
    const s = this.s, { W, H, cov, base, view, v32, b32, sc, ht } = this, id = s.id, [cr, cg, cb] = s.c, { tooth, fine, cloud, wob } = Noise, sx = s.seed & 511, sy = (s.seed >> 4) & 511, L = s.lut, fill = s.fill, dry = s.tip.dry || 0, wet = s.tip.wet || 1, papB = this.papB, amp = Math.min(15, s.r * (s.tip.asp || 1) * .55);
    x0 = Math.max(0, x0 - 1); y0 = Math.max(0, y0 - 1); x1 = Math.min(W - 1, x1 + 1); y1 = Math.min(H - 1, y1 + 1);
    if (id !== 'blend') for (let y = y0; y <= y1; y++) for (let x = x0, k = y * W + x0; x <= x1; x++, k++) {
      const c = cov[k]; if (c <= 0 || dry && tooth[(y & 511) * 512 + (x & 511)] < dry * .8) { v32[k] = b32[k]; continue; }
      const o = k * 4, n0 = (y & 511) * 512 + (x & 511), n1 = ((y + sy) & 511) * 512 + ((x + sx) & 511); let a, m = 0, t = 1, br = base[o], bg = base[o + 1], bb = base[o + 2];
      if (id === 'watercolor') {
        const e = c + (wob[n1] - .5) * amp; if (e <= 0) { v32[k] = b32[k]; continue; }
        const q = (e - 5) / 4, D = wet * Math.min(1, e / 3) * (.42 + .5 * cloud[n1] + .5 * Math.exp(-q * q) + (fine[n0] - .5) * .14), z = Math.max(0, Math.min(127, D * 64 | 0));
        view[o] = br * L[0][z]; view[o + 1] = bg * L[1][z]; view[o + 2] = bb * L[2][z]; continue;
      }
      if (id === 'oil') {
        const h = k > W && k < cov.length - W - 1 ? (ht[k - 1 - W] - ht[k + 1 + W]) * (s.flat ? -36 : -62) : 0, i = k * 3; a = Math.min(1, c * 1.25);
        view[o] = br + (sc[i] + h - br) * a; view[o + 1] = bg + (sc[i + 1] + h - bg) * a; view[o + 2] = bb + (sc[i + 2] + h - bb) * a; continue;
      }
      if (id === 'crayon') { const g = tooth[n0] * .74 + tooth[n1] * .26; a = clamp((c * 1.12 - g) * 5 + .5) * .93; m = .3; t = .93 + .13 * fine[n1]; }
      else if (id === 'pencil') { const g = fine[n0] * .7 + fine[n1] * .3; a = clamp((c * 1.1 - g) * 1.7 + .32) * .82; m = .45; }
      else if (id === 'pastel') { const g = tooth[n0] * .5 + fine[n1] * .5; a = clamp((c * 1.2 - g * .72) * 2.6 + .3) * .95; t = 1.02 + .1 * (fine[n0] - .5); }
      else if (id === 'marker') { a = Math.min(1, c) * .93; m = .8; t = .97 + .05 * cloud[n1]; if (fill && (x * .22 + y) % 44 < 5) t -= .06; }
      else if (id === 'gel') { a = Math.min(1, c / 1.3); t = c > 1.5 && c < 3 ? 1.05 : 1; }
      else if (id === 'eraser') { a = Math.min(1, c / 4); }
      let r = cr * t, g = cg * t, b = cb * t; if (id === 'eraser') { r = papB[o]; g = papB[o + 1]; b = papB[o + 2]; }
      if (m) { r *= 1 - m + m * br / 255; g *= 1 - m + m * bg / 255; b *= 1 - m + m * bb / 255; }
      view[o] = br + (r - br) * a; view[o + 1] = bg + (g - bg) * a; view[o + 2] = bb + (b - bb) * a;
    }
    this.g.putImageData(this.img, 0, 0, x0, y0, x1 - x0 + 1, y1 - y0 + 1);
  }
  flush() { if (this.d && this.s) { this.shade(...this.d); this.d = null; } }
  box() { const s = this.s; return [Math.max(0, s.x0 - 1), Math.max(0, s.y0 - 1), Math.min(this.W - 1, s.x1 + 1), Math.min(this.H - 1, s.y1 + 1)]; }
  rows(b, fn) { for (let y = b[1]; y <= b[3]; y++) fn(y * this.W + b[0], y * this.W + b[2] + 1, (y - b[1]) * (b[2] - b[0] + 1)); }
  grab(b) { const px = new Uint32Array((b[2] - b[0] + 1) * (b[3] - b[1] + 1)); this.rows(b, (i, j, o) => px.set(this.b32.subarray(i, j), o)); return { b, px }; }
  end() {
    const s = this.s; if (!s) return false; if (s.last && s.mid) { if (s.id === 'oil' && !s.dist) { for (let i = 0; i < 6; i++) this.stamp(s.last[0] - s.r * .4 + i * s.r * .16, s.last[1], s.last[2]); } else this.curve(s.mid, s.last, s.last); }
    this.flush(); if (s.x1 < 0) { this.s = null; return false; }
    const b = this.box(); this.push(this.grab(b)); this.rows(b, (i, j) => { this.b32.set(this.v32.subarray(i, j), i); this.cov.fill(0, i, j); }); this.s = null; return true;
  }
  cancel() { const s = this.s; if (!s) return; if (s.x1 >= 0) { const b = this.box(); this.rows(b, (i, j) => { this.v32.set(this.b32.subarray(i, j), i); this.cov.fill(0, i, j); }); this.put(b); } this.s = this.d = null; }
  put(b) { this.g.putImageData(this.img, 0, 0, b[0], b[1], b[2] - b[0] + 1, b[3] - b[1] + 1); }
  push(p) { this.undoS.push(p); this.redoS = []; let t = 0; for (let i = this.undoS.length; i--;) if ((t += this.undoS[i].px.length) > 14e6) { this.undoS.splice(0, i); break; } }
  swap(from, to) { const p = from.pop(); if (!p) return false; to.push(this.grab(p.b)); this.rows(p.b, (i, j, o) => { const r = p.px.subarray(o, o + j - i); this.b32.set(r, i); this.v32.set(r, i); }); this.put(p.b); return true; }
  undo() { return this.swap(this.undoS, this.redoS); }
  redo() { return this.swap(this.redoS, this.undoS); }
  clear() { this.push(this.grab([0, 0, this.W - 1, this.H - 1])); this.b32.set(this.pap); this.v32.set(this.pap); this.g.putImageData(this.img, 0, 0); }

  // Fill one closed area the way a hand would with this medium
  fill(med, color, area) {
    const { W, H, label, cov } = this; let x0 = W, y0 = H, x1 = -1, y1 = -1, n = 0;
    for (let i = 0; i < label.length; i++) if (label[i] === area) { const x = i % W, y = i / W | 0; n++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; } if (!n) return false;
    const b = [x0, y0, x1, y1], before = this.grab(b), each = fn => this.rows(b, (i, j) => { for (let k = i; k < j; k++) if (label[k] === area) fn(k); });
    each(k => { this.b32[k] = this.pap[k]; }); const scale = W / 1200, r = Math.max(4 * scale, Math.min({ crayon: 17, pencil: 10, graphite: 10, pastel: 26, charcoal: 26, oil: 22, acrylic: 22 }[med.id] * scale || 9, Math.sqrt(n) / 3.5));
    this.begin(med, color, r, area); const s = this.s; s.fill = 1; this.mark(...b); const inside = (x, y) => { for (const [a, c] of [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]]) { const X = x + a | 0, Y = y + c | 0; if (X >= 0 && Y >= 0 && X < W && Y < H && label[Y * W + X] === area) return true; } return false; };
    if ((med.eng || med.id) === 'oil') {
      each(k => { cov[k] = 1; this.ht[k] = .4; for (let c = 0; c < 3; c++) this.sc[k * 3 + c] = s.c[c]; });
      const g = r * 1.25, own = s.c; for (let y = y0; y <= y1 + g; y += g) for (let x = x0; x <= x1 + g; x += g) { const X = x + (Math.random() - .5) * g, Y = y + (Math.random() - .5) * g; if (!inside(X, Y)) continue;
        const an = Noise.cloud[((Y / scale / 2 & 511) * 512) + (X / scale / 2 & 511)] * 4 - 1.2, l = r * 3, k = .88 + Math.random() * .24; s.dir = [Math.cos(an), Math.sin(an)]; s.c = own.map(v => v * k + (k - 1) * 30); s.res = [...s.c]; s.dist = 0; for (let i = 0; i < 41; i++) s.br[i] = Math.random();
        for (let t = -l / 2; t < l / 2; t += r * .22) this.stamp(X + s.dir[0] * t, Y + s.dir[1] * t, 1); } s.c = own;
    } else if (med.acc) {
      const an = -.62, ux = Math.cos(an), uy = Math.sin(an), cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, R = Math.hypot(x1 - x0, y1 - y0) / 2 + r, st = r * .3;
      for (let v = -R; v <= R; v += r * 1.05) { const ph = Math.random() * 9, w = r * .25; for (let t = -R; t <= R; t += st) { const o = v + Math.sin(t / (r * 6) + ph) * w, x = cx + ux * t - uy * o, y = cy + uy * t + ux * o; if (inside(x, y)) this.stamp(x, y, .95); } }
      each(k => { if (cov[k] < .42) cov[k] = .42; });
    } else if (med.id === 'watercolor') { // distance from the area's edge drives the dark rim
      this.rows([x0, y0, x1, y1], (i, j) => { for (let k = i; k < j; k++) if (label[k] === area) { const x = k % W; cov[k] = Math.min(60, 1 + Math.min(x ? (label[k - 1] === area ? cov[k - 1] : 0) : 60, k >= W ? (label[k - W] === area ? cov[k - W] : 0) : 60)); } });
      for (let y = y1; y >= y0; y--) for (let x = x1, k = y * W + x1; x >= x0; x--, k--) if (label[k] === area) cov[k] = Math.min(cov[k], 1 + Math.min(x < W - 1 ? (label[k + 1] === area ? cov[k + 1] : 0) : 60, y < H - 1 ? (label[k + W] === area ? cov[k + W] : 0) : 60));
      each(k => { cov[k] += 4; });
    } else each(k => { cov[k] = 9; });
    this.shade(...b); this.rows(b, (i, j) => { this.b32.set(this.v32.subarray(i, j), i); cov.fill(0, i, j); }); this.push(before); this.s = this.d = null; return true;
  }
}
