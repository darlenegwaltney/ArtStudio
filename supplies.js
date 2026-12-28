// The painter's own supplies: what can be ticked, and how to mix or choose from what they own.
const Supplies = (() => {
  // Tube colors for oil, acrylic and watercolor: approximate masstone and tinting strength. The last 1 marks a basic starter color.
  const TUBES = [['Titanium White', '#f8f7f2', 1, 1], ['Zinc White', '#f6f6f1', .5], ['Ivory Black', '#1f1e1f', 1], ['Mars Black', '#19181a', 1.3], ['Payne’s Gray', '#2b3440', 1.1],
    ['Lemon Yellow', '#f8e03a', .9], ['Cadmium Yellow Light', '#fccf0c', 1, 1], ['Cadmium Yellow', '#f8b40a', 1], ['Naples Yellow', '#f0d493', .8], ['Yellow Ochre', '#c08a2c', 1, 1], ['Raw Sienna', '#ab6f2c', .9],
    ['Cadmium Orange', '#ee7318', 1], ['Cadmium Red Light', '#e23d22', 1], ['Cadmium Red', '#d62c1f', 1, 1], ['Alizarin Crimson', '#6f1224', 1.2, 1], ['Quinacridone Magenta', '#8c1650', 1.2], ['Quinacridone Rose', '#b3214f', 1.1], ['Venetian Red', '#9c3a26', 1.1],
    ['Dioxazine Purple', '#2e1745', 1.4], ['Ultramarine Violet', '#4b3a7c', .8], ['Ultramarine Blue', '#1c2a86', 1.2, 1], ['Cobalt Blue', '#2450a4', 1], ['Cerulean Blue', '#1f7fae', .9, 1], ['Phthalo Blue', '#0b2a5c', 1.8], ['Prussian Blue', '#10273f', 1.6], ['Phthalo Turquoise', '#06505a', 1.5], ['Cobalt Teal', '#25a69a', .8],
    ['Viridian', '#0b5a4a', 1.1, 1], ['Phthalo Green', '#04443b', 1.7], ['Sap Green', '#3d5423', 1], ['Permanent Green Light', '#4aa03a', 1], ['Chromium Oxide Green', '#54703c', 1], ['Hooker’s Green', '#1f4a2d', 1.2], ['Olive Green', '#5c5a26', 1],
    ['Burnt Sienna', '#7e3a1c', 1, 1], ['Raw Umber', '#544227', 1], ['Burnt Umber', '#40291d', 1.1, 1], ['Van Dyke Brown', '#33241c', 1.1]];
  const STICKS = [['White', '#fbfaf5'], ['Cream', '#f4e6c2'], ['Light gray', '#c6c6c4'], ['Medium gray', '#8d8e90'], ['Dark gray', '#55565a'], ['Black', '#1d1c1f'], ['Lemon yellow', '#f7e04b'], ['Golden yellow', '#eeb12d'], ['Ochre', '#bf8d3c'], ['Orange', '#e8772e'], ['Peach', '#efbf9f'], ['Tan', '#c39b74'], ['Light brown', '#9a6a43'], ['Dark brown', '#54362a'], ['Red', '#c9302c'], ['Dark red', '#7f2028'], ['Pink', '#e59aa8'], ['Purple', '#6c4a91'], ['Lavender', '#a9a0cc'], ['Navy', '#27335f'], ['Blue', '#2f62ad'], ['Sky blue', '#86b8dc'], ['Blue gray', '#7688a0'], ['Teal', '#2d7d7c'], ['Dark green', '#2c4a34'], ['Green', '#4f8a4b'], ['Olive', '#767540'], ['Light green', '#a5bd72']];
  // Pencil and charcoal work in tones: what each one gives with firm, even shading. TONES are the ones a drawing starts from.
  const DRY = { graphite: [['6H', '#e2e1df'], ['4H', '#dad9d7'], ['2H', '#cdccca'], ['H', '#bebdbb'], ['F', '#b4b3b1'], ['HB', '#a8a7a6'], ['B', '#979695'], ['2B', '#838282'], ['3B', '#747373'], ['4B', '#636262'], ['5B', '#565556'], ['6B', '#484748'], ['8B', '#302f31'], ['9B', '#29282a']].map(x => [x[0] + ' pencil', x[1]]),
    charcoal: [['Hard vine charcoal', '#c4c2bf'], ['Medium vine charcoal', '#9a9895'], ['Soft vine charcoal', '#6f6d6b'], ['Charcoal pencil', '#474546'], ['Compressed charcoal', '#201f21']] };
  const PAPER = '#f7f5ef', TONES = { graphite: ['2H', 'HB', '2B', '4B', '6B', '8B'].map(g => DRY.graphite.find(d => d[0] === g + ' pencil')[1]), charcoal: DRY.charcoal.map(d => d[1]) }; for (const m in TONES) TONES[m].unshift(PAPER);
  const isTone = m => m in TONES;
  const wetMedia = ['oil', 'acrylic', 'watercolor'], isPaint = m => wetMedia.includes(m);
  const colors = m => m === 'felt' ? [] : isTone(m) ? DRY[m] : !isPaint(m) ? STICKS : m === 'watercolor' ? TUBES.filter(t => !/White/.test(t[0])) : TUBES;
  const BRUSH = ['Flat', 'Filbert', 'Round', 'Liner', 'Mop', 'Fan'];
  const tools = m => isPaint(m) ? [...BRUSH.flatMap(b => b === 'Liner' || b === 'Fan' ? [b] : ['Small', 'Medium', 'Large'].map(s => `${s} ${b.toLowerCase()}`)), ...(m === 'watercolor' ? ['Masking fluid', 'Natural sponge'] : ['Palette knife'])]
    : { graphite: ['Kneaded eraser', 'White eraser', 'Eraser pencil', 'Paper stump', 'Sharpener', 'Sandpaper block', 'Fixative'], charcoal: ['Kneaded eraser', 'White eraser', 'White chalk', 'Paper stump', 'Chamois or soft cloth', 'Sandpaper block', 'Fixative'], pastel: ['Hard sticks', 'Soft sticks', 'Pastel pencils', 'Paper stump', 'Fixative'], pencil: ['Colorless blender', 'Kneaded eraser', 'White gel pen', 'Sharpener'], crayon: ['Kneaded eraser', 'White gel pen', 'Sharpener'], marker: ['Chisel tips', 'Brush tips', 'Fine liners', 'Colorless blender', 'White gel pen'], gel: ['Fine pens', 'Medium pens', 'Bold pens', 'White gel pen'], felt: ['Extra fine pen (0.1 mm)', 'Fine pen (0.3 mm)', 'Medium pen (0.5 mm)', 'Bold pen (0.8 mm)', 'Brush pen', 'Chisel marker', 'White gel pen'] }[m] || [];

  const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)), lin = v => { v /= 255; return Math.max(.035, v <= .04 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); }, srgb = v => 255 * (v <= .0031 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - .055);
  const ks = p => rgb(p[1]).map(v => { const R = lin(v); return (1 - R) ** 2 / (2 * R) * (p[2] || 1); });
  const far = (a, b) => { const la = a[0] * .3 + a[1] * .59 + a[2] * .11, lb = b[0] * .3 + b[1] * .59 + b[2] * .11; return (la - lb) ** 2 * 1.5 + (a[0] - a[2] - b[0] + b[2]) ** 2 * .7 + (a[0] + a[2] - 2 * a[1] - b[0] - b[2] + 2 * b[1]) ** 2 * .5; };
  const WATER = ['Water', '#f8f7f2', 1], P = [1, 2, 3, 5, 8];
  // Best blend of up to three paints, by parts: try every pair, then add a third paint to the best few
  function blend(hex, set) {
    const t = rgb(hex), K = set.map(ks), N = set.length, hits = [], score = l => { let n = 0; const k = [0, 0, 0]; for (const [i, p] of l) { n += p; for (let c = 0; c < 3; c++) k[c] += K[i][c] * p; } const d = far(t, k.map(v => { v /= n; return srgb(1 + v - Math.sqrt(v * v + 2 * v)); })); return { l, d, s: d + l.length * 20 + Math.max(...l.map(x => x[1])) * 4 }; };
    for (let a = 0; a < N; a++) { hits.push(score([[a, 1]])); for (let b = a + 1; b < N; b++) for (const p of P) { hits.push(score([[a, p], [b, 1]])); if (p > 1) hits.push(score([[a, 1], [b, p]])); } }
    hits.sort((a, b) => a.s - b.s); let best = hits[0];
    for (const h of hits.filter(h => h.l.length === 2).slice(0, 24)) for (let c = 0; c < N; c++) if (!h.l.some(x => x[0] === c)) for (const [x, y, z] of [[1, 1, 1], [2, 2, 1], [3, 3, 1], [1, 1, 2], [1, 1, 3]]) { const [[a, p], [b, q]] = h.l, l = [[a, p * x], [b, q * y], [c, z]]; if (l.some(v => v[1] > 9)) continue; const e = score(l); if (e.s < best.s) best = e; }
    return { d: best.d, l: best.l.map(([i, p]) => [set[i][0], p]).sort((a, b) => b[1] - a[1]) };
  }
  const memo = new Map();
  // text = what to mix or pick up. used = paints in it. help = a color to buy when what they own cannot get close.
  function mix(hex, m, own) {
    const key = hex + m + (own || []).map(o => o[0] + o[1]).join(); if (memo.has(key)) return memo.get(key); let out;
    if (hex === PAPER && isTone(m)) out = { text: 'Bare paper', used: [], help: '' }; else if (!isPaint(m)) { const SET = isTone(m) ? DRY[m] : STICKS, t = rgb(hex), near = L => L.map(s => [s, far(t, rgb(s[1]))]).sort((a, b) => a[1] - b[1])[0], a = near(own?.length ? own : SET), b = near(SET); out = { text: a[0][0], used: [a[0][0]], help: own?.length && a[1] > 900 && b[1] < a[1] * .6 ? b[0][0] : '' }; }
    else {
      const wc = m === 'watercolor', set = L => wc ? [WATER, ...L.filter(p => !/White/i.test(p[0]))] : L, basic = TUBES.filter(p => p[3]), r = blend(hex, set(own?.length ? own : basic)); let help = '';
      if (own?.length && r.d > 700) { const f = blend(hex, set([...own, ...basic.filter(b => !own.some(o => o[0] === b[0]))])); if (f.d < r.d * .5) help = f.l.map(x => x[0]).find(n => n !== 'Water' && !own.some(o => o[0] === n)) || ''; }
      const l = r.l, w = l.find(x => x[0] === 'Water'), p = l.filter(x => x[0] !== 'Water'); let text;
      if (wc) { if (!p.length) text = 'Bare paper'; else { const sum = p.reduce((a, x) => a + x[1], 0), low = Math.min(...p.map(x => x[1])), q = w ? w[1] / sum : 0; text = p.map(x => p.length > 1 ? `${Math.round(x[1] / low)} ${x[0]}` : x[0]).join(' + ') + (q > 3 ? ', very watery' : q > .8 ? ', watery' : q ? ', a little water' : ', strong'); } }
      else text = l.length === 1 ? l[0][0] + ', straight from the tube' : l.map(x => `${x[1]} ${x[0]}`).join(' + ');
      out = { text, used: p.map(x => x[0]), help };
    }
    memo.set(key, out); return out;
  }
  // The nearest brush they own to the one a step calls for
  const WANT = { big: [['flat', 'mop', 'filbert', 'round'], 3], med: [['filbert', 'flat', 'round'], 2], small: [['round', 'filbert', 'flat'], 1], fine: [['liner', 'round'], 1] };
  function brush(kind, m, have) {
    let best, bs = 9; const w = WANT[kind]; if (!w) return ''; const types = m === 'watercolor' && kind === 'med' ? ['round', 'filbert', 'flat', 'mop'] : w[0];
    for (const h of have) { const [a, b] = h.toLowerCase().split(' '), type = types.indexOf(b || a); if (type < 0) continue; const s = type * 1.5 + (b ? Math.abs(['small', 'medium', 'large'].indexOf(a) + 1 - w[1]) : 0); if (s < bs) { bs = s; best = h; } }
    return best || '';
  }
  return { colors, tools, mix, brush, isPaint, isTone, TONES, all: [...TUBES, ...STICKS, ...DRY.graphite, ...DRY.charcoal] };
})();
