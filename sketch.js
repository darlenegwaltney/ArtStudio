// Realistic drawings from an image: fine ink lines, and a soft graphite sketch with a little shading.
const Sketch = (() => {
  const blur = (a, W, H, s) => { // three box passes, close to a Gaussian
    const r = Math.max(1, Math.round(s * .95)), n = 2 * r + 1; let A = a, B = new Float32Array(a.length);
    for (let p = 0; p < 3; p++) {
      for (let y = 0; y < H; y++) { const o = y * W; let t = A[o] * r; for (let i = 0; i < r; i++) t += A[o + Math.min(W - 1, i)]; for (let x = 0; x < W; x++) { t += A[o + Math.min(W - 1, x + r)]; B[o + x] = t / n; t -= A[o + Math.max(0, x - r)]; } }
      const C = p ? A : new Float32Array(a.length), t = new Float32Array(W); for (let x = 0; x < W; x++) t[x] = B[x] * r;
      for (let i = 0; i < r; i++) for (let x = 0, o = Math.min(H - 1, i) * W; x < W; x++) t[x] += B[o + x];
      for (let y = 0; y < H; y++) { const a1 = Math.min(H - 1, y + r) * W, a0 = Math.max(0, y - r) * W, o = y * W; for (let x = 0; x < W; x++) { t[x] += B[a1 + x]; C[o + x] = t[x] / n; t[x] -= B[a0 + x]; } } A = C;
    } return A;
  };
  // Kuwahara filter: flat areas get flatter, edges stay put
  const flatten = (px, W, H, r, passes) => {
    const w1 = W + 1;
    for (let pass = 0; pass < passes; pass++) {
      const [S0, S1, S2, S3] = [0, 1, 2, 3].map(() => new Float64Array(w1 * (H + 1))), out = new Float32Array(px.length);
      for (let y = 0; y < H; y++) { let a = 0, b = 0, c = 0, d = 0; for (let x = 0; x < W; x++) { const o = (y * W + x) * 4, R = px[o], G = px[o + 1], B = px[o + 2], L = R * .3 + G * .59 + B * .11, i = (y + 1) * w1 + x + 1; a += R; b += G; c += B; d += L * L; S0[i] = S0[i - w1] + a; S1[i] = S1[i - w1] + b; S2[i] = S2[i - w1] + c; S3[i] = S3[i - w1] + d; } }
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let best = 1e18, R = 0, G = 0, B = 0;
        for (let q = 0; q < 4; q++) { const x0 = Math.max(0, q & 1 ? x : x - r), x1 = Math.min(W, (q & 1 ? x + r : x) + 1), y0 = Math.max(0, q & 2 ? y : y - r), y1 = Math.min(H, (q & 2 ? y + r : y) + 1), a = 1 / ((x1 - x0) * (y1 - y0)), i = y1 * w1 + x1, j = y0 * w1 + x1, k = y1 * w1 + x0, l = y0 * w1 + x0, sr = (S0[i] - S0[j] - S0[k] + S0[l]) * a, sg = (S1[i] - S1[j] - S1[k] + S1[l]) * a, sb = (S2[i] - S2[j] - S2[k] + S2[l]) * a, lu = sr * .3 + sg * .59 + sb * .11, v = (S3[i] - S3[j] - S3[k] + S3[l]) * a - lu * lu; if (v < best) { best = v; R = sr; G = sg; B = sb; } }
        const o = (y * W + x) * 4; out[o] = R; out[o + 1] = G; out[o + 2] = B; out[o + 3] = 255; }
      px = out;
    } return px;
  };
  // Returns a canvas: black with alpha = pencil or ink strength
  function draw(src, W, H, style) {
    const c = document.createElement('canvas'), g = c.getContext('2d', { willReadFrequently: true }), k = 900 / Math.max(W, H) * 1.25, w = Math.round(W * k), h = Math.round(H * k), n = w * h; c.width = w; c.height = h;
    g.imageSmoothingQuality = 'high'; g.drawImage(src, 0, 0, w, h); const im = g.getImageData(0, 0, w, h), soft = style === 'gentle', px = flatten(Float32Array.from(im.data), w, h, soft ? 3 : 4, soft ? 1 : 2);
    const L = new Float32Array(n), C = new Float32Array(n); for (let i = 0; i < n; i++) { const o = i * 4, l = px[o] * .3 + px[o + 1] * .59 + px[o + 2] * .11; L[i] = 34 * Math.log(1 + l / 12); C[i] = (px[o] - px[o + 2]) * .32; } // log: shadows get lines too
    const line = new Float32Array(n), dog = (A, s, t) => { const a = blur(A, w, h, s), b = blur(A, w, h, s * 1.9); for (let i = 0; i < n; i++) { let v = (b[i] - a[i] - t); if (v > line[i]) line[i] = v; } };
    dog(L, soft ? 1.3 : 1.1, soft ? .5 : .6); dog(C, soft ? 1.6 : 1.3, soft ? 1 : 1.1); const out = im.data;
    if (soft) { const wide = blur(L, w, h, 40), fine = blur(L, w, h, 2); for (let i = 0; i < n; i++) { const x = i % w, y = i / w | 0, gr = Noise.fine[(y & 511) * 512 + (x & 511)], hatch = Noise.wob[((x + y * 2 & 511)) * 512 + ((x * 2 - y >> 1) & 511)], tone = Math.max(0, Math.min(1, (wide[i] - fine[i] - 2) / 34)), a = Math.min(.8, line[i] * .2) + tone * .4 * (.6 + .8 * hatch); out[i * 4 + 3] = 255 * Math.min(.78, a * (.45 + gr * .95)); out[i * 4] = 62; out[i * 4 + 1] = 60; out[i * 4 + 2] = 68; } }
    else { // keep long strokes, drop specks
      const seen = new Uint8Array(n), q = new Int32Array(n), keep = new Uint8Array(n);
      for (let i = 0; i < n; i++) if (!seen[i] && line[i] > .25) { let a = 0, b = 0, top = 0; q[b++] = i; seen[i] = 1; while (a < b) { const j = q[a++], x = j % w; if (line[j] > top) top = line[j]; for (let dy = -w; dy <= w; dy += w) for (let dx = -1; dx <= 1; dx++) { const t = j + dy + dx; if (t < 0 || t >= n || (x + dx < 0) || x + dx >= w || seen[t] || line[t] <= .25) continue; seen[t] = 1; q[b++] = t; } } if (b > 60 && top > .95) for (let t = 0; t < b; t++) keep[q[t]] = 1; }
      for (let i = 0; i < n; i++) { const a = keep[i] ? Math.min(1, (line[i] - .2) * .8) : 0; out[i * 4] = 26; out[i * 4 + 1] = 24; out[i * 4 + 2] = 30; out[i * 4 + 3] = 235 * a; } }
    g.putImageData(im, 0, 0); return c;
  }
  return { draw, flatten };
})();
