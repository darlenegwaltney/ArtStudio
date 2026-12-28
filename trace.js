// Turn a photo into a page: smooth it, reduce it to a few flat colors, tidy the shapes, then ink the borders.
const tracePhoto = (src, level, land) => {
  const [colors, minArea, smooth] = { simple: [14, 420, 5], medium: [20, 170, 4], detailed: [28, 75, 3] }[level];
  const W = land ? 750 : 600, H = land ? 600 : 750, n = W * H;
  const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d', { willReadFrequently: true });
  const k = Math.max(W / src.width, H / src.height), sw = W / k, sh = H / k; g.imageSmoothingQuality = 'high';
  g.fillStyle = '#fff'; g.fillRect(0, 0, W, H); g.drawImage(src, (src.width - sw) / 2, (src.height - sh) / 2, sw, sh, 0, 0, W, H);
  let img = g.getImageData(0, 0, W, H), px = Float32Array.from(img.data);
  px = Sketch.flatten(px, W, H, smooth, 2);
  // k-means in a luma/chroma space, so hue differences count
  const P = new Float32Array(n * 3); for (let i = 0; i < n; i++) { const r = px[i * 4], gg = px[i * 4 + 1], b = px[i * 4 + 2], l = r * .3 + gg * .59 + b * .11; P[i * 3] = l; P[i * 3 + 1] = (r - l) * 1.8; P[i * 3 + 2] = (b - l) * 1.5; }
  const dist = (i, m) => (P[i] - m[0]) ** 2 + (P[i + 1] - m[1]) ** 2 + (P[i + 2] - m[2]) ** 2, sample = []; for (let i = 0; i < n; i += 37) sample.push(i * 3);
  let M = [[P[0], P[1], P[2]]]; while (M.length < colors) { let far = 0, fd = -1; for (let j = 0; j < sample.length; j += 3) { let d = 1e18; for (const m of M) d = Math.min(d, dist(sample[j], m)); d *= .3 + ((j * 7919) % 1000) / 1000; if (d > fd) { fd = d; far = sample[j]; } } M.push([P[far], P[far + 1], P[far + 2]]); }
  const near = i => { let b = 0, bd = 1e18; for (let q = 0; q < M.length; q++) { const d = dist(i, M[q]); if (d < bd) { bd = d; b = q; } } return b; };
  for (let it = 0; it < 12; it++) { const a = M.map(() => [0, 0, 0, 0]); for (const i of sample) { const t = a[near(i)]; t[0] += P[i]; t[1] += P[i + 1]; t[2] += P[i + 2]; t[3]++; } M = M.map((m, q) => a[q][3] ? a[q].slice(0, 3).map(v => v / a[q][3]) : m); }
  let L = new Uint8Array(n); for (let i = 0; i < n; i++) L[i] = near(i * 3);
  const mode = r => { const o = new Uint8Array(n), h = new Uint16Array(M.length); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { h.fill(0); let b = L[y * W + x], bn = 0; for (let j = Math.max(0, y - r); j <= Math.min(H - 1, y + r); j++) for (let i = Math.max(0, x - r); i <= Math.min(W - 1, x + r); i++) { const v = L[j * W + i]; if (++h[v] > bn) { bn = h[v]; b = v; } } o[y * W + x] = b; } L = o; };
  mode(smooth); mode(2);
  // Absorb tiny shapes into the neighbor they touch most
  const q = new Int32Array(n);
  for (let round = 0; round < 8; round++) { const seen = new Uint8Array(n); let changed = 0;
    for (let i = 0; i < n; i++) if (!seen[i]) { const v = L[i], edge = new Uint32Array(M.length); let a = 0, b = 0; q[b++] = i; seen[i] = 1;
      while (a < b) { const j = q[a++], x = j % W, nb = [x ? j - 1 : -1, x < W - 1 ? j + 1 : -1, j - W, j + W < n ? j + W : -1]; for (const t of nb) if (t >= 0) { if (L[t] !== v) edge[L[t]]++; else if (!seen[t]) { seen[t] = 1; q[b++] = t; } } }
      if (b < minArea) { let e = -1, m = 0; edge.forEach((c, t) => { if (c > m) { m = c; e = t; } }); if (e >= 0) { for (let t = 0; t < b; t++) L[q[t]] = e; changed++; } } }
    if (!changed) break; }
  // Average real color per shape group
  const A = M.map(() => [0, 0, 0, 0]); for (let i = 0; i < n; i++) { const a = A[L[i]]; a[0] += px[i * 4]; a[1] += px[i * 4 + 1]; a[2] += px[i * 4 + 2]; a[3]++; }
  const out = fn => { const o = document.createElement('canvas'); o.width = W; o.height = H; const d = g.createImageData(W, H); for (let i = 0; i < n; i++) { const [r, gg, b] = fn(i); d.data.set([r, gg, b, 255], i * 4); } o.getContext('2d').putImageData(d, 0, 0); return o; };
  const flat = A.map(a => a[3] ? a.slice(0, 3).map(v => Math.round(v / a[3])) : [255, 255, 255]);
  const ref = out(i => flat[L[i]]);
  const ink = out(i => { const x = i % W, v = L[i]; return (x < W - 1 && L[i + 1] !== v) || (i + W < n && L[i + W] !== v) || (x < W - 1 && i + W + 1 < n && L[i + W + 1] !== v) ? [0, 0, 0] : [255, 255, 255]; });
  return { ink, ref };
};
