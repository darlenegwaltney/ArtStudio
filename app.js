{
const $ = id => document.getElementById(id), all = (q, el = document) => [...el.querySelectorAll(q)];
const mk = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const press = (box, key, val) => all(`[data-${key}]`, box).forEach(b => b.setAttribute('aria-pressed', b.dataset[key] === val));
const el = (t, x, ...kids) => { const e = document.createElement(t); if (x) e.textContent = x; e.append(...kids); return e; };
const nameFile = t => String(t).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50) || 'painting';
const idle = () => new Promise(r => setTimeout(r, 30));
const COLORS = ['#e0344b', '#ff6b4a', '#ff9a2e', '#ffc62e', '#fff07a', '#c5dd5a', '#6db35a', '#2f7a4b', '#16a596', '#7fd3cf', '#8fd0f5', '#2f8fe0', '#2849a8', '#5b4fb0', '#8e5cc9', '#c9a5ec', '#f58ac0', '#d6307f', '#8a2846', '#ffd9bf', '#e5a67e', '#b5733f', '#7a4a2b', '#43291c', '#d9d6cf', '#8f8b93', '#4a4754', '#17151f'];
const pages = Object.fromEntries(SUBJECTS.map(p => [p.id, { ...p, src: `img/${p.id}.jpg` }]));
const INK = '#17151f', FREE = ['felt', 'graphite', 'charcoal'], // mediums without color, for freeform only
   dims = p => p.land ? [1500, 1200] : [1200, 1500];

/* ---------- storage: one record per page in progress ---------- */
// Pictures are stored as plain bytes: iPhones can lose track of stored Blobs, and can drop the database while the app is in the background.
const within = (p, ms) => new Promise((ok, no) => { const t = setTimeout(() => no(new Error('Storage did not answer')), ms); p.then(v => { clearTimeout(t); ok(v); }, e => { clearTimeout(t); no(e); }); });
const store = (() => {
  let db; const open = () => db ||= new Promise((ok, no) => { const r = indexedDB.open('coloring', 1); r.onupgradeneeded = () => r.result.createObjectStore('works', { keyPath: 'id' }); r.onsuccess = () => { const d = r.result; d.onclose = () => { db = null; }; ok(d); }; r.onerror = () => no(r.error); });
  const once = async (mode, fn) => { const d = await open(); return new Promise((ok, no) => { const t = d.transaction('works', mode), q = fn(t.objectStore('works')); t.oncomplete = () => ok(q.result); t.onerror = t.onabort = () => no(t.error || q.error || new Error('Storage stopped')); }); };
  const run = async (mode, fn) => { const ms = mode === 'readwrite' ? 20000 : 6000; try { return await within(once(mode, fn), ms); } catch { db = null; return within(once(mode, fn), ms); } }; // connect again, then try once more
  const PICS = ['png', 'photo', 'shot'], pack = async b => { if (!(b instanceof Blob)) return b; try { return { buf: await b.arrayBuffer(), type: b.type }; } catch { return b; } }, back = b => b?.buf ? new Blob([b.buf], { type: b.type }) : b;
  const wrap = async w => { const o = { ...w }; for (const k of PICS) if (o[k]) o[k] = await pack(o[k]); if (o.page?.src) o.page = { ...o.page, src: await pack(o.page.src) }; return o; };
  const unwrap = w => { if (!w) return w; for (const k of PICS) if (w[k]) w[k] = back(w[k]); if (w.page?.src) w.page.src = back(w.page.src); return w; };
  return { put: async w => { const o = await wrap(w); return run('readwrite', s => s.put(o)); }, del: id => run('readwrite', s => s.delete(id)), get: id => run('readonly', s => s.get(id)).then(unwrap), all: () => run('readonly', s => s.getAll()).then(l => l.map(unwrap)) };
})();

/* ---------- drawing a page's lines ---------- */
const loadPic = u => new Promise((ok, no) => { const i = new Image(), t = setTimeout(() => no(new Error('The picture did not load')), 15000), end = f => { clearTimeout(t); f(); }; i.onload = () => end(() => ok(i)); i.onerror = () => end(() => no(new Error('The picture could not be read'))); i.src = u; });
const dataUrl = b => within(new Promise((ok, no) => { const f = new FileReader(); f.onload = () => ok(f.result); f.onerror = () => no(f.error || new Error('The picture could not be read')); f.readAsDataURL(b); }), 8000);
const image = async src => { if (src.getContext) return src; if (!(src instanceof Blob)) return loadPic(src); const u = URL.createObjectURL(src); try { return await loadPic(u); } catch { return loadPic(await dataUrl(src)); } finally { setTimeout(() => URL.revokeObjectURL(u), 5000); } };
async function drawLines(ctx, p, W, H) { // dark lines on white
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H);
  const im = await image(p.trace.ink), k = W / im.width; ctx.imageSmoothingQuality = 'high'; let n = 0; // jittered copies soften the pixel steps
  for (const [x, y] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [.8, .8], [-.8, .8], [.8, -.8], [-.8, -.8]]) { ctx.globalAlpha = 1 / ++n; ctx.drawImage(im, x * k * 1.1, y * k * 1.1, W, H); } ctx.globalAlpha = 1;
}
function inkOnly(ctx, p, W, H) { // white becomes see-through
  for (let y = 0; y < H; y += 300) { const h = Math.min(300, H - y), d = ctx.getImageData(0, y, W, h), a = d.data;
    for (let i = 0; i < a.length; i += 4) { let v = 255 - a[i]; if (p.trace) { const t = Math.max(0, Math.min(1, (v - 66) / 40)); v = 255 * t * t * (3 - 2 * t); } a[i] = 28; a[i + 1] = 23; a[i + 2] = 51; a[i + 3] = v; } ctx.putImageData(d, 0, y); }
}
const crisp = (g, W, H) => { for (let y = 0; y < H; y += 300) { const h = Math.min(300, H - y), d = g.getImageData(0, y, W, h), a = d.data; for (let i = 3; i < a.length; i += 4) if (a[i]) { const t = Math.max(0, Math.min(1, (a[i] - 70) / 90)); a[i] = 255 * t * t * (3 - 2 * t); } g.putImageData(d, 0, y); } };
async function preview(p, c, style, w = 520) { // the drawing you will paint on
  const [W, H] = dims(p), g = c.getContext('2d'); c.width = w; c.height = Math.round(w * H / W); g.fillStyle = '#fffefa'; g.fillRect(0, 0, c.width, c.height);
  if (p.src) g.drawImage(Sketch.draw(await image(p.src), W, H, style), 0, 0, c.width, c.height); else await drawLines(g, p, c.width, c.height);
}

/* ---------- home ---------- */
let cat = 'All', fit4 = 'all';
const DEL = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>';
// How the originals were made, and which of them suit each medium
const MADE = { oil: ['Oil paintings', 'Strong color and visible brushwork.'], watercolor: ['Watercolors', 'Pale layers with bare paper for the lights.'], pastel: ['Pastels', 'Soft color with chalky strokes.'], chalk: ['Chalk and pencil drawings', 'Tone, line and shading.'], print: ['Color woodblock prints', 'Clear outlines and flat areas of color.'], ink: ['Pen, etching and woodcut', 'Hatching, dots and pure line.'] };
const FIT = { oil: ['oil'], acrylic: ['oil', 'print'], watercolor: ['watercolor', 'print'], pencil: ['chalk', 'watercolor'], pastel: ['pastel', 'chalk'], marker: ['print'], crayon: ['pastel', 'chalk'], gel: ['print', 'ink'], felt: ['ink', 'chalk'], graphite: ['chalk', 'ink'], charcoal: ['chalk', 'pastel'] };
const listOf = (box, L, tag = 'li') => box.replaceChildren(...L.map(t => el(tag, t)));
function home() {
  $('fit').innerHTML = '<option value="all">Anything</option>' + ORDER.map(m => `<option value="${m.id}">${m.name}</option>`).join(''); $('fit').value = fit4;
  $('cats').innerHTML = ['All', ...new Set(SUBJECTS.map(p => p.cat))].map(c => `<option>${c}</option>`).join(''); $('cats').value = cat;
  const T = fit4 !== 'all' && Coach.C[fit4]; $('tech').hidden = !T; if (T) { $('tech').firstElementChild.textContent = `${ORDER.find(m => m.id === fit4).name} techniques`; $('techs').replaceChildren(...T.map(c => el('div', '', el('h4', c.q[0]), el('ol', '', ...c.q.slice(1).map(t => el('li', t)))))); }
  $('pages').innerHTML = (FIT[fit4] || Object.keys(MADE)).map(k => { const L = SUBJECTS.filter(p => p.made === k && (cat === 'All' || p.cat === cat)); return L.length ? `<h3>${MADE[k][0]}</h3><p>${MADE[k][1]}</p><div class="grid">${L.map(p => `<button class="tile" data-page="${p.id}"><img src="thumb/${p.id}.webp" alt="" loading="lazy" width="${p.land ? 440 : 352}" height="${p.land ? 352 : 440}"><span>${p.title}</span><small>${p.artist}, ${p.year}</small></button>`).join('')}</div>` : ''; }).join('') || '<p>No pictures of that subject suit this medium yet. Try another subject.</p>';
}
const day = t => new Date(t).toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric' }), nameOf = m => (MEDIA.find(x => x.id === m) || MEDIA[0]).name;
// The menu and the pages behind it
const at2 = () => $('home').dataset.at, goTo = p => { $('home').dataset.at = p; scrollTo(0, 0); }, newKind = k => { spot = k; $('newT').textContent = k === 'easel' ? 'New physical art project' : 'New digital art project'; };
$('home').addEventListener('click', e => { const b = e.target.closest('[data-go]'), k = e.target.closest('[data-start]'); if (k) { newKind(k.dataset.start); goTo('new'); } else if (b) goTo(b.dataset.go); else if (e.target.closest('.toMenu')) goTo('menu'); });
const ICON = { mine: '<path d="M4 20c4 0 6-1 6-4a3 3 0 0 0-5-2c-1 1 0 4-1 6zM10 13L19 4l1 1-8 10"/>', done: '<path d="M4 4h16v16H4zM8 8h8v8H8z"/>', sup: '<path d="M12 3a9 9 0 1 0 0 18c2 0 2-1.500 1.500-2.500-.8-1.500.3-2.500 2-2.500H18a3 3 0 0 0 3-3c0-5.500-4-10-9-10zM7.500 11h.01M11 7.500h.01M15.500 8.500h.01"/>' };
const rowPic = (id, src, kind) => { if (src) { const i = el('img'); i.src = src; i.alt = ''; $(id).replaceChildren(i); } else $(id).innerHTML = `<svg viewBox="0 0 24 24">${ICON[kind]}</svg>`; };
let urls = [];
async function shelf() {
  let got; try { got = await store.all(); $('mineNote').textContent = ''; } catch (e) { rowPic('mPic', '', 'mine'); rowPic('dPic', '', 'done'); $('mineNone').hidden = $('doneNone').hidden = true; $('mSum').textContent = $('dSum').textContent = 'Saved work did not load. Close this page and open it again.'; $('mineNote').textContent = 'Your saved work did not load. Close this page, open it again, and it should come back.'; return; }
  const all = got.filter(w => w.id !== SUP), w = shelfW = all.filter(x => !x.done).sort((a, b) => b.t - a.t), bad = trail.get()?.id, d = all.filter(x => x.done).sort((a, b) => b.done - a.done); $('mineNone').hidden = !!w.length; $('mineFoot').hidden = !w.length; $('doneNone').hidden = !!d.length;
  const f = w[0]; rowPic('mPic', f?.thumb, 'mine'); $('mSum').textContent = !f ? 'Nothing in progress yet' : f.title + (f.easel ? `, step ${((f.guide?.here ?? f.guide?.step) | 0) + 1}` : '') + (w.length > 1 ? `, and ${w.length - 1} more` : ''); $('dSum').textContent = d.length ? `${d.length} ${d.length > 1 ? 'pieces' : 'piece'}` : 'None yet';
  $('works').innerHTML = w.map(x => `<div class="work"><button class="tile" data-work="${esc(x.id)}"><img src="${esc(x.thumb)}" alt=""><span>${esc(x.title)}</span><small>${x.easel ? `Physical, step ${((x.guide?.here ?? x.guide?.step) | 0) + 1}` : 'Digital'}</small>${x.id === bad ? '<small><b>Did not open last time</b></small>' : ''}</button><button class="ic" data-del="${esc(x.id)}" aria-label="Delete ${esc(x.title)}">${DEL}</button></div>`).join('');
  urls.forEach(u => URL.revokeObjectURL(u)); urls = []; const pic = x => { if (!x.photo) return x.thumb; const u = URL.createObjectURL(x.photo); urls.push(u); return u; };
  $('gallery').innerHTML = d.map(x => `<button class="tile" data-done="${esc(x.id)}"><img src="${esc(pic(x))}" alt=""><span>${esc(x.title)}</span><small>${esc(nameOf(x.medium))}, ${esc(day(x.done))}</small></button>`).join(''); rowPic('dPic', d[0] && pic(d[0]), 'done');
}
$('cats').onchange = e => { cat = e.target.value; home(); }; $('fit').onchange = e => { fit4 = e.target.value; $('tech').open = false; home(); };
$('pages').onclick = e => { const b = e.target.closest('[data-page]'); if (b) setup(pages[b.dataset.page]); };
$('gallery').onclick = async e => { const b = e.target.closest('[data-done]'); if (b) finishing(await store.get(b.dataset.done)); };
$('works').onclick = async e => {
  const o = e.target.closest('[data-work]'), d = e.target.closest('[data-del]');
  if (o) { if (trail.get()?.id === o.dataset.work) return rescue(o.dataset.work); if (o.dataset.wait) return; trail.set(o.dataset.work, 'reading it from storage'); o.dataset.wait = 1; $('mineNote').textContent = 'Opening'; try { const w = await store.get(o.dataset.work); if (!w) throw new Error('This piece was not found in storage'); $('mineNote').textContent = ''; await openWork(w); } catch (err) { stuck(null, err, o.dataset.work); } finally { delete o.dataset.wait; $('mineNote').textContent = ''; } }
  else if (d) { if (d.dataset.sure) { await store.del(d.dataset.del); shelf(); } else { d.dataset.sure = 1; const s = d.parentNode.querySelector('span'), was = s.textContent; s.textContent = 'Tap the x again to delete'; setTimeout(() => { if (d.isConnected) { delete d.dataset.sure; s.textContent = was; } }, 3500); } }
};

/* ---------- inspiration: a random picture with a medium that suits it ---------- */
let idea; const seenIdeas = [], any = L => L[Math.random() * L.length | 0];
function inspire() {
  const has = m => stock.own[m.id] && (stock.own[m.id].colors.length || stock.own[m.id].tools.length), mine = ORDER.filter(has), other = L => { const M = L.filter(m => m.id !== idea?.med.id); return M.length ? M : L; };
  const med = any(other(mine.length && Math.random() < .75 ? mine : ORDER)), L = SUBJECTS.filter(p => FIT[med.id].includes(p.made)), fresh = L.filter(p => !seenIdeas.includes(p.id)), p = pages[any(fresh.length ? fresh : L).id]; // mostly mediums they own
  idea = { p, med }; seenIdeas.push(p.id); if (seenIdeas.length > 40) seenIdeas.shift();
  $('inPic').src = `thumb/${p.id}.webp`; $('inPic').alt = p.title; $('inName').textContent = p.title; $('inBy').textContent = `${p.artist}, ${p.year}`; $('inWith').textContent = `Try it in ${med.name.toLowerCase()}`; $('inWhy').textContent = has(med) ? 'From your supplies' : med.note; $('inTip').textContent = 'Where to begin: ' + Coach.note(p.id, med.id)[0];
  const c = $('inSw'); c.width = 340; swatch(c, med, {}, med.r > 30 ? .6 : med.r < 10 ? 1.4 : .95, 45, 100, 19); if (!$('inspire').open) $('inspire').showModal(); $('inspire').scrollTop = 0;
}
const takeIdea = easel => { $('inspire').close(); openWork({ id: 'w' + Date.now(), page: idea.p.id, title: idea.p.title, mode: 'free', lines: 'gentle', level: 'medium', medium: idea.med.id, easel }); };
const offer = k => { $('inApp').hidden = k === 'easel'; $('inEasel').hidden = k === 'app'; $('inApp').textContent = k ? 'Start this project' : 'Digital project'; $('inEasel').textContent = k ? 'Start this project' : 'Physical project'; inspire(); };
$('surprise').onclick = () => offer(); $('surprise2').onclick = () => offer(spot); $('inNext').onclick = inspire; $('inEasel').onclick = () => takeIdea(true); $('inApp').onclick = () => takeIdea(false);

/* ---------- choose lines, mode and medium ---------- */
let spot = 'app', next, mode = 'free', lines = 'gentle', level = 'medium';
const NOTE = { free: 'Paint anywhere, in any color.', num: 'Each shape has a number that matches a color.' }, LNOTE = { gentle: 'A soft sketch. Oil, pastel and gel cover it as you paint.', sharp: 'Crisp lines that stay on top of the paint.' };
const setMode = m => { mode = m; press($('mode'), 'mode', m); $('modeNote').textContent = NOTE[m]; $('lvRow').hidden = m !== 'num'; };
const setLines = l => { lines = l; press($('lines'), 'lines', l); $('lineNote').textContent = LNOTE[l]; preview(next, $('setPic'), l).catch(() => {}); };
$('mode').onclick = e => e.target.dataset.mode && setMode(e.target.dataset.mode);
$('lines').onclick = e => e.target.dataset.lines && setLines(e.target.dataset.lines);
$('level').onclick = e => { if (e.target.dataset.level) press($('level'), 'level', level = e.target.dataset.level); };
const setPlace = p => { const E = p === 'easel'; spot = p; press($('place'), 'place', p); $('appOpts').hidden = E; $('placeNote').hidden = !E; $('medT').textContent = E ? 'What are you painting with?' : 'Choose a medium to start'; };
$('place').onclick = e => e.target.dataset.place && setPlace(e.target.dataset.place);
const swatch = (c, m, tip, k, y1, y2, amp) => { const e = new Engine(c), W = c.width; (m.id === 'felt' ? [[INK, y1], [INK, y2]] : Supplies.isTone(m.id) ? [['#201f21', y1], ['#747373', y2]] : [['#1c5fa8', y1], ['#cf4a2c', y2]]).forEach(([col, y], j) => { if (!y) return; e.begin(m, col, m.r * (tip.r || 1) * k, -1, 900 + j, tip); for (let t = 0; t <= 40; t++) e.move(W * .08 + t * W * .021, y + Math.sin(t / 2.6 + j) * amp); e.end(); }); };
const ORDER = ['oil', 'acrylic', 'watercolor', 'graphite', 'charcoal', 'pencil', 'pastel', 'marker', 'crayon', 'gel', 'felt'].map(id => MEDIA.find(m => m.id === id));
function cards(box) {
  if (box.children.length) return; box.innerHTML = ORDER.map(m => `<button data-med="${m.id}"><canvas width="340" height="150"></canvas><span>${m.name}</span><small>${m.note}</small></button>`).join('');
  all('canvas', box).forEach((c, i) => { const m = ORDER[i]; swatch(c, m, {}, m.r > 30 ? .6 : m.r < 10 ? 1.4 : .95, 45, 100, 19); });
}
function setup(p) {
  next = p; $('setName').textContent = p.title; $('setBy').textContent = p.artist ? `${p.artist}, ${p.year}. The Met, public domain.` : ''; setPlace(spot); setMode(mode); setLines(lines); press($('level'), 'level', level); $('setup').showModal(); $('setup').scrollTop = 0; cards($('cards')); press($('cards'), 'med', fit4);
}
$('cards').onclick = e => { const b = e.target.closest('[data-med]'); if (!b) return; $('setup').close(); openWork({ id: 'w' + Date.now(), page: pages[next.id] ? next.id : next, title: next.title, mode: spot === 'easel' || FREE.includes(b.dataset.med) ? 'free' : mode, lines, level, medium: b.dataset.med, easel: spot === 'easel' }); };

/* ---------- studio ---------- */
let gCache = {}, work, page, art, eng, ink, tool, med, tip = {}, color, size = 1, stay = false, num, plan, sel, dirty = false, saving, saveT; const tipOf = {};
const paint = $('paint'), stage = $('stage'), sheet = $('sheet');
const toast = (t, ms = 2200) => { const e = $('toast'); e.textContent = t; e.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => e.classList.remove('on'), ms); };

// Hand back the big canvases when leaving a piece, since iPhones limit how much canvas memory a page may hold
const rest = () => { if (work) return; for (const id of ['paint', 'ink', 'hint', 'gA', 'gB', 'wPic']) $(id).width = $(id).height = 1; $('nums').innerHTML = ''; gCache = {}; eng = art = plan = num = null; };
// A piece that will not open says why, and a lost reference photo can be put back without losing any painting
// The trail notes how far opening got. If the app closes or freezes partway, the note is still there next time.
const trail = { set: (id, at) => { try { localStorage.setItem('opening', JSON.stringify({ id, at })); } catch {} }, get: () => { try { return JSON.parse(localStorage.getItem('opening')); } catch { return null; } }, clear: () => { try { localStorage.removeItem('opening'); } catch {} } };
let shelfW = [], reW; // what the shelf last read, so a rescue does not depend on reading the piece again
function rescue(id) {
  const L = shelfW; if (!L.length) return; $('reWhich').replaceChildren(...L.map(w => { const o = el('option', w.title + (w.easel ? ', physical' : ', digital')); o.value = w.id; return o; })); $('rePick').hidden = L.length < 2; $('reWhich').value = L.some(w => w.id === id) ? id : L[0].id; $('reNote').textContent = ''; rePick(); if (!$('rescue').open) $('rescue').showModal();
}
function rePick() {
  reW = shelfW.find(w => w.id === $('reWhich').value); const own = typeof reW.page === 'object', t = trail.get(); $('reThumb').hidden = !reW.thumb; $('reThumb').src = reW.thumb || '';
  $('reHow').textContent = own ? 'Choose the same photo you started with. If you do not have it, the small saved picture works too, but it is less sharp.' : 'This piece uses a library picture, so there is no photo to choose.'; $('reAdd').hidden = !own; $('reSmall').hidden = own && !reW.thumb; $('reSmall').textContent = own ? 'Use the small saved picture' : 'Bring it back';
  $('reErr').textContent = t?.id === reW.id ? `Details: opening stopped at "${t.at}".` : '';
}
async function comeBack(file) { // a new record, built only from parts that can still be read
  const w = reW, own = typeof w.page === 'object'; $('reNote').textContent = 'Bringing it back'; $('rePhoto').disabled = $('reSmall').disabled = true;
  try {
    let pg = w.page; if (own) { const p = await cropPhoto(file || w.thumb, w.page.land); pg = { id: 'c' + Date.now(), title: w.title, land: p.land, src: p.src }; }
    const n = { id: 'w' + Date.now(), page: pg, title: w.title, t: Date.now() }; for (const k of ['mode', 'lines', 'level', 'medium', 'easel', 'color', 'sel', 'guide', 'checks', 'thumb', 'tip', 'filled']) if (w[k] !== undefined) n[k] = w[k];
    let lost = false; if (w.png) try { const im = await within(image(w.png), 9000), c = mk(im.naturalWidth || im.width, im.naturalHeight || im.height); c.getContext('2d').drawImage(im, 0, 0); n.png = await new Promise(r => c.toBlob(r)); c.width = c.height = 1; } catch { lost = true; }
    await store.put(n); trail.clear(); $('rescue').close(); await openWork(n); if (lost && !w.easel) toast('Your step came back, but the painting made in the app could not be read.', 6000);
  } catch (e) { $('reNote').textContent = 'That did not work. Try another photo, or send me the details below.'; $('reErr').textContent = `Details: ${e?.name || 'Error'}, ${e?.message || 'unknown'}`; } finally { $('rePhoto').disabled = $('reSmall').disabled = false; }
}
$('reWhich').onchange = rePick; $('fixOpen').onclick = () => rescue(trail.get()?.id); $('reSmall').onclick = () => comeBack(); $('rePhoto').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) comeBack(f); };
$('reTry').onclick = async () => { const w = reW; $('rescue').close(); trail.set(w.id, 'reading it from storage'); $('mineNote').textContent = 'Opening'; try { await openWork(await store.get(w.id)); } catch (e) { stuck(w, e, w.id); } $('mineNote').textContent = ''; };
$('stBack').onclick = () => { $('stuck').close(); rescue(stuckId); };
let stuckId, stuckW;
function stuck(w, e, id, noPhoto) { trail.clear(); stuckId = id; stuckW = w; const own = noPhoto && w && typeof w.page === 'object'; $('stWhy').textContent = own ? 'Your piece is still saved, but this device can no longer read the reference photo stored with it. Choose the same photo again, and your painting and your step will come back.' : 'Your piece is still saved. Try again, or close this page and reopen it.'; $('stErr').textContent = `Details: ${e?.name || 'Error'}, ${e?.message || 'unknown'}`; $('stPick').hidden = !own; $('stuck').showModal(); }
$('stAgain').onclick = async () => { $('stuck').close(); try { await openWork(await store.get(stuckId)); } catch (e) { stuck(stuckW, e, stuckId); } };
$('stPhoto').onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if (!f || !stuckW) return; const w = stuckW; try { const p = await cropPhoto(f, w.page.land); w.page = { ...w.page, src: p.src }; await store.put(w).catch(() => {}); $('stuck').close(); await openWork(w); } catch { $('stErr').textContent = 'That photo would not open. Try another one.'; } };
async function openWork(w) {
  if (!w || (work && !$('busy').hidden)) return; work = w; page = typeof w.page === 'string' ? pages[w.page] : w.page; const [W, H] = dims(page);
  trail.set(w.id, 'loading the reference photo'); document.body.dataset.view = 'studio'; $('busy').hidden = false; $('name').textContent = w.title; paint.width = W; paint.height = H; ink = $('ink'); $('nums').innerHTML = ''; num = null; await idle();
  let readRef = false; try {
    const im = page.src && await image(page.src); readRef = true; trail.set(w.id, 'finding shapes in the photo'); await idle(); art = im ? { land: page.land, im, trace: tracePhoto(im, w.level || 'medium', page.land) } : page;
    trail.set(w.id, 'drawing the sketch'); await idle(); eng = new Engine(paint); const l = mk(W, H), lg = l.getContext('2d', { willReadFrequently: true }); await drawLines(lg, art, W, H); eng.setLines(lg, art.trace ? 80 : 110); l.width = 0; plan = await numbers(); num = w.mode === 'num' ? plan : null; await applyLines();
  } catch (e) { console.error(e); $('busy').hidden = true; work = null; document.body.dataset.view = 'home'; rest(); return stuck(w, e, w.id, !readRef); }
  let kept = true; if (w.png) trail.set(w.id, 'loading your paint'); if (w.png) try { eng.load(await image(w.png)); } catch { kept = false; toast('The saved paint could not be read, so this starts blank.'); }
  $('gOpen').hidden = !page.src; gCache = {}; gOpenLabel(); const pk = $('peek'); pk.hidden = !page.src; pk.className = 'off'; if (page.src) { const c = pk.firstChild; c.width = W / 2; c.height = H / 2; peekPic(art.im, 'Reference'); }
  stay = false; $('stay').checked = stay; // freeform strokes may cross any line
  color = w.color || (page.src ? plan.pal[plan.pal.length >> 1] : COLORS[0]) || COLORS[0]; sel = w.sel || 1; medium(w.medium); setTool(w.mode === 'num' ? 'fill' : 'brush'); showMode(); fit(); buttons(); $('busy').hidden = true; dirty = !w.png; later(); if (w.png && kept) store.put(w).catch(() => {}); // rewrites older saves as plain bytes
  if (w.easel) { trail.set(w.id, 'opening the easel guide'); await idle(); openGuide(); return void setTimeout(trail.clear, 50); } trail.clear();
  if (w.mode === 'num' && !w.png) toast('Tap the shaded shapes, or brush them in', 3000);
}
const medium = id => { if (id === 'glitter') id = 'gel'; if (FREE.includes(id)) { if (num) return toast(`${nameOf(id)} is for freeform drawing.`, 3200); const L = Supplies.TONES[id]; if (!L) color = work.color = INK; else if (!L.includes(color)) color = work.color = L.at(-2); } if (med && med.id !== id) gCache = {}; med = MEDIA.find(m => m.id === id) || MEDIA[0]; // glitter glue was retired
  work.medium = med.id; $('medBtn').textContent = med.name + ' ▾';
  $('tips').innerHTML = TIPS[id = med.id].map((t, i) => `<button data-tip="${i}"><canvas width="148" height="52"></canvas>${t.n}</button>`).join(''); all('canvas', $('tips')).forEach((c, i) => swatch(c, med, TIPS[med.id][i], med.r > 30 ? .3 : med.r > 16 ? .45 : .7, 26, 0, 9)); setTip(work.tip ?? tipOf[id] ?? 0); delete work.tip; if (tool !== 'brush' && tool !== 'fill') setTool('brush'); tray(); };
const setTip = i => { tip = TIPS[med.id][i] || {}; tipOf[med.id] = i; press($('tips'), 'tip', String(i)); dot(); };
const setTool = t => { tool = t; press($('tools'), 'tool', t); dot(); };
const radius = () => (tool === 'eraser' ? ERASER.r : tool === 'blend' ? BLEND.r : med.r * (tip.r || 1)) * size;
const dot = () => $('dot').style.setProperty('--d', Math.max(3, Math.min(30, radius() * 2 * (scale() || .3))) + 'px');
const buttons = () => { $('undo').disabled = !eng.undoS.length; $('redo').disabled = !eng.redoS.length; };

// Swatches take the shape of the medium
const SHAPES = {
  crayon: c => `<path d="M17 14L22 3L27 14Z" fill="${c}"/><rect x="13" y="14" width="18" height="40" rx="2" fill="${c}"/><path d="M13 21h18v26H13z" fill="#0002"/><path d="M13 24h18M13 44h18" stroke="#0005" stroke-width="2"/>`,
  pencil: c => `<path d="M14 20L22 3L30 20Z" fill="#efcf9f"/><path d="M19 10L22 3L25 10Z" fill="${c}"/><path d="M14 20q4-4 8 0q4-4 8 0V54H14Z" fill="${c}"/><path d="M19 20V54" stroke="#fff5" stroke-width="3"/>`,
  marker: c => `<path d="M18 10L26 4V14H18Z" fill="${c}"/><path d="M15 14h14l2 8H13Z" fill="#fff" stroke="#0003"/><rect x="11" y="22" width="22" height="32" rx="3" fill="${c}"/><path d="M16 26V50" stroke="#fff6" stroke-width="3"/>`,
  watercolor: c => `<rect x="5" y="10" width="34" height="36" rx="6" fill="#fff" stroke="#0003"/><rect x="9" y="14" width="26" height="28" rx="4" fill="${c}"/><path d="M13 22q6-6 14-3" stroke="#fff8" stroke-width="3" fill="none" stroke-linecap="round"/>`,
  oil: c => `<path d="M8 32Q4 18 16 18Q16 6 26 12Q38 10 36 24Q44 36 30 40Q20 50 13 42Q4 42 8 32Z" fill="${c}"/><path d="M15 26Q22 16 30 22M16 35Q24 28 32 32" stroke="#fff7" stroke-width="3" fill="none" stroke-linecap="round"/><path d="M12 40Q22 48 32 38" stroke="#0003" stroke-width="3" fill="none"/>`,
  pastel: c => `<rect x="11" y="6" width="22" height="48" rx="3" fill="${c}"/><path d="M11 6h8v48h-8z" fill="#fff3"/><path d="M12 9l6-3 7 3 7-3" stroke="#fff8" stroke-width="2" fill="none"/>`,
  gel: c => `<path d="M20 10L22 3L24 10Z" fill="#999"/><path d="M17 10h10l3 9H14Z" fill="${c}"/><rect x="14" y="19" width="16" height="35" rx="2" fill="#fff" stroke="#0003"/><rect x="19" y="21" width="6" height="33" fill="${c}"/>`,
  felt: c => `<path d="M19 12L22 3L25 12Z" fill="${c}"/><path d="M17 12h10l2 7H15Z" fill="#888"/><rect x="13" y="19" width="18" height="35" rx="3" fill="${c}" stroke="#8886"/><path d="M17 23V50" stroke="#fff4" stroke-width="3"/>`,
};
SHAPES.graphite = c => `<path d="M14 20L22 3L30 20Z" fill="#efcf9f"/><path d="M18.500 11L22 3L25.500 11Z" fill="${c}"/><path d="M14 20q4-4 8 0q4-4 8 0V44H14Z" fill="#3d6b52"/><path d="M14 44h16v10H14Z" fill="${c}" stroke="#0003"/><path d="M19 20V44" stroke="#fff5" stroke-width="3"/>`;
SHAPES.charcoal = c => `<path d="M14 8q5-5 9-2q6-3 8 3l-1 20l1 22q-8 4-17 1l1-21Z" fill="${c}" stroke="#0003"/><path d="M18 12l1 34M25 11l-1 14" stroke="#fff3" stroke-width="2" fill="none"/>`;
SHAPES.acrylic = c => `<rect x="17" y="3" width="10" height="8" rx="2" fill="#444"/><path d="M14 11h16l4 41H10Z" fill="#fff" stroke="#0003"/><path d="M12.6 26h18.8l2 22H10.6Z" fill="${c}"/>`;
const sw = c => `<svg viewBox="0 0 44 54">${SHAPES[med.id](c)}</svg>`;
function tray() {
  const T = $('tray'), x = T.scrollLeft;
  if (num) T.innerHTML = num.pal.map((c, i) => { const left = num.left[i + 1]; return `<button data-n="${i + 1}" class="${left ? '' : 'ok'}" aria-pressed="${sel === i + 1}" aria-label="Color ${i + 1}, ${left} areas left">${sw(c)}<b>${left ? i + 1 : '✓'}</b></button>`; }).join('');
  else { const own = page.src ? plan.pal : [], btn = c => `<button data-c="${c}" aria-pressed="${c === color}" aria-label="Color ${c}">${sw(c)}</button>`, mixed = med.id === 'felt' || own.includes(color) || COLORS.includes(color) ? [] : [color]; T.innerHTML = med.id === 'felt' ? btn(INK) : Supplies.isTone(med.id) ? Supplies.TONES[med.id].map(c => btn(c).replace(`Color ${c}`, Supplies.mix(c, med.id).text)).join('') : `<label class="mix" for="mix"><i></i><input type="color" id="mix" value="${color}" aria-label="Mix your own color"></label>` + [...mixed, ...own].map(btn).join('') + (own.length ? '<i class="sep"></i>' : '') + COLORS.map(btn).join(''); }
  T.scrollLeft = x;
}
const showSel = () => $('tray').querySelector('[aria-pressed=true]')?.scrollIntoView({ block: 'nearest', inline: 'center' });
$('medBtn').onclick = () => { $('mediums').showModal(); cards($('cards2')); press($('cards2'), 'med', med.id); };
$('cards2').onclick = e => { const b = e.target.closest('[data-med]'); if (b) { $('mediums').close(); medium(b.dataset.med); $('tips').scrollLeft = 0; touch(); } };
$('tips').onclick = e => { const b = e.target.closest('[data-tip]'); if (b) { setTip(+b.dataset.tip); if (tool !== 'brush') setTool('brush'); } };
const peekPic = (src, name) => { const k = $('peek').firstChild; k.getContext('2d').drawImage(src, 0, 0, k.width, k.height); $('peek').querySelector('span').textContent = name; };
$('peek').onclick = () => { const p = $('peek'); if (p.className === 'big') peekPic(art.im, 'Reference'); p.className = p.className === 'off' ? '' : p.className === '' ? 'big' : 'off'; };
$('tray').onclick = e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.n) { sel = work.sel = +b.dataset.n; hint(); } else color = work.color = b.dataset.c; if (tool !== 'brush' && tool !== 'fill') setTool('brush'); tray(); };
$('tray').addEventListener('change', e => { if (e.target.id === 'mix') { color = work.color = e.target.value; tray(); $('tray').scrollLeft = 0; } });
all('[data-tool]').forEach(b => b.onclick = () => setTool(b.dataset.tool));
$('size').oninput = e => { size = e.target.value / 100; dot(); };

/* ---------- paint by number ---------- */
async function applyMode() { num = work.mode === 'num' ? plan : null; await applyLines(); showMode(); buttons(); }
function showMode() { $('nums').innerHTML = num ? num.of.map((v, a) => v ? `<text id="n${a}" x="${num.spot[a] % eng.W}" y="${num.spot[a] / eng.W | 0}" font-size="${fs(a).toFixed(1)}">${v}</text>` : '').join('') : ''; $('stayRow').hidden = !!num; if (num) { num.left = []; check(); } hint(); tray(); }
// Sharp lines sit on top of the paint. Gentle ones are part of the paper, so paint can cover them.
async function applyLines() {
  const { W, H } = eng, K = work.lines === 'gentle' ? 1 : 2; ink.width = W * K; ink.height = H * K; const g = ink.getContext('2d', { willReadFrequently: true }); // sharp lines need double size, gentle ones leave this layer empty
  g.imageSmoothingQuality = 'high'; const contours = !page.src || num;
  if (work.lines !== 'gentle') { if (contours) { await drawLines(g, art, W * 2, H * 2); inkOnly(g, art, W * 2, H * 2); } else { g.drawImage(Sketch.draw(art.im, W, H, 'sharp'), 0, 0, W * 2, H * 2); crisp(g, W * 2, H * 2); } return eng.setPaper(null); }
  const c = mk(W, H), p = c.getContext('2d', { willReadFrequently: true }); p.fillStyle = `rgb(${PAPER})`; p.fillRect(0, 0, W, H); p.imageSmoothingQuality = 'high'; if (page.src) { p.globalAlpha = num ? .5 : 1; p.drawImage(Sketch.draw(art.im, W, H, 'gentle'), 0, 0, W, H); }
  if (contours) { const l = mk(W, H), lg = l.getContext('2d', { willReadFrequently: true }); await drawLines(lg, art, W, H); inkOnly(lg, art, W, H); p.globalAlpha = .34; p.drawImage(l, 0, 0); } eng.setPaper(c);
}
async function numbers() {
  const { W, H, label, areas } = eng, n = W * H, D = new Float32Array(n), best = new Float32Array(areas.length), spot = new Int32Array(areas.length);
  // Distance to the nearest edge finds the roomiest place for each number
  for (let y = 0, k = 0; y < H; y++) for (let x = 0; x < W; x++, k++) { const v = label[k]; D[k] = !x || !y || x === W - 1 || y === H - 1 ? 1 : 1 + Math.min(label[k - 1] === v ? D[k - 1] : 0, label[k - W] === v ? D[k - W] : 0, label[k - W - 1] === v ? D[k - W - 1] + .4 : 0, label[k - W + 1] === v ? D[k - W + 1] + .4 : 0); }
  for (let y = H - 2; y > 0; y--) for (let x = W - 2, k = y * W + x; x > 0; x--, k--) { const v = label[k], d = Math.min(D[k], 1 + Math.min(label[k + 1] === v ? D[k + 1] : 0, label[k + W] === v ? D[k + W] : 0, label[k + W + 1] === v ? D[k + W + 1] + .4 : 0, label[k + W - 1] === v ? D[k + W - 1] + .4 : 0)); D[k] = d; if (d > best[v]) { best[v] = d; spot[v] = k; } }
  if (page.src) { // slivers too thin for a number join the shape they touch most, so nothing is left unpaintable
    const touch = new Map(), add = (a, b) => { if (a !== b && best[a] < 5) { let m = touch.get(a); if (!m) touch.set(a, m = new Map()); m.set(b, (m.get(b) || 0) + (best[b] < 5 ? .01 : 1)); } };
    for (let y = 1; y < H; y++) for (let x = 1, k = y * W + 1; x < W; x++, k++) { const v = label[k], l = label[k - 1], u = label[k - W]; if (v !== l) { add(v, l); add(l, v); } if (v !== u) { add(v, u); add(u, v); } }
    const to = areas.map((_, i) => i); for (const [a, m] of touch) { const t = [...m].sort((p, q) => q[1] - p[1])[0][0]; if (best[t] >= 5) { to[a] = t; areas[t] += areas[a]; areas[a] = 0; } } for (let k = 0; k < n; k++) label[k] = to[label[k]];
  }
  const r = mk(W, H), g = r.getContext('2d', { willReadFrequently: true });
  if (art.trace) { g.imageSmoothingEnabled = false; g.drawImage(await image(art.trace.ref), 0, 0, W, H); } 
  const px = g.getImageData(0, 0, W, H).data; let pal = []; const of = [];
  for (let a = 1; a < areas.length; a++) { const o = spot[a] * 4, c = [px[o], px[o + 1], px[o + 2]]; if (best[a] < 5 || !page.src && Math.min(...c) > 246) continue; let p = pal.find(q => q.c.every((v, i) => v === c[i])); if (!p) pal.push(p = { c, w: 0, m: [] }); p.w += areas[a]; p.m.push(a); }
  const gap = (a, b) => a.c.reduce((t, v, i) => t + (v - b.c[i]) ** 2, 0);
  for (;;) { let m = 1e9, A, B; for (const a of pal) for (const b of pal) if (a !== b && a.w >= b.w && gap(a, b) < m) { m = gap(a, b); A = a; B = b; } if (!A || (pal.length <= 28 && m > 110)) break; A.w += B.w; A.m.push(...B.m); pal = pal.filter(p => p !== B); }
  const lum = p => p.c[0] * .3 + p.c[1] * .59 + p.c[2] * .11; pal.sort((a, b) => lum(b) - lum(a)); pal.forEach((p, i) => p.m.forEach(a => of[a] = i + 1));
  $('nums').setAttribute('viewBox', `0 0 ${W} ${H}`); const out = { pal: pal.map(p => '#' + p.c.map(v => v.toString(16).padStart(2, '0')).join('')), of, best, spot, done: [], left: [] }; out.pal = out.pal.map(c => /^#(f[c-f]){3}$/.test(c) ? '#f6f4ee' : c); return out;
}
const fs = a => Math.max(9, Math.min(34, num.best[a] * (num.of[a] > 9 ? .95 : 1.15)));
function check() { // which areas are painted now?
  if (!num) return; if (sel > num.pal.length) sel = 1; const { W, H, label, base, areas, papB } = eng, hit = new Uint32Array(areas.length), was = num.left.reduce((a, b) => a + b, 0), old = [...num.left];
  for (let y = 0; y < H; y += 2) for (let x = 0; x < W; x += 2) { const k = y * W + x, o = k * 4; if (Math.abs(papB[o] - base[o]) + Math.abs(papB[o + 1] - base[o + 1]) + Math.abs(papB[o + 2] - base[o + 2]) > 11) hit[label[k]]++; }
  num.left = Array(num.pal.length + 1).fill(0); num.of.forEach((v, a) => { const d = num.done[a] = hit[a] * 4 > areas[a] * .55; $('n' + a).style.display = d ? 'none' : ''; if (!d) num.left[v]++; });
  const now = num.left.reduce((a, b) => a + b, 0); if (was && !now) toast('All painted. Tap Print to save it.', 5000);
  else if (old[sel] && !num.left[sel]) { const n = num.left.findIndex((v, i) => i && v); if (n > 0) { sel = work.sel = n; toast(`Color done. Next up: ${n}`); } }
}
function hint() {
  const c = $('hint'); if (!num) { c.width = c.height = 1; return; } const { W, H, label } = eng, w = W / 2, h = H / 2; c.width = w; c.height = h; const g = c.getContext('2d'), d = g.createImageData(w, h), p = new Uint32Array(d.data.buffer);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const a = label[y * 2 * W + x * 2]; if (num.of[a] === sel && !num.done[a] && (x + y) % 9 < 3) p[y * w + x] = 0x50903050; } g.putImageData(d, 0, 0);
}

/* ---------- after every change ---------- */
function touch() { dirty = true; later(); }
function changed() { buttons(); if (num) { const s = sel; check(); hint(); tray(); if (s !== sel) showSel(); } touch(); }
const later = () => { clearTimeout(saveT); saveT = setTimeout(save, 1200); };
async function save() {
  clearTimeout(saveT); if (!work || !dirty) return saving; if (eng.s) return later(); dirty = false; const w = work, t = mk(260, Math.round(260 * eng.H / eng.W)), g = t.getContext('2d'); g.imageSmoothingQuality = 'high'; if (work.easel) g.drawImage(art.im, 0, 0, t.width, t.height); else { g.drawImage(paint, 0, 0, t.width, t.height); g.drawImage(ink, 0, 0, t.width, t.height); }
  w.thumb = t.toDataURL('image/jpeg', .8); w.t = Date.now();
  return saving = new Promise(r => paint.toBlob(r)).then(b => { w.png = b; return store.put(w); }).catch(() => { if (!save.told) { save.told = 1; toast('This browser is not letting me save. Print or save your page before you leave.', 6000); } });
}
document.addEventListener('visibilitychange', () => document.hidden && save()); addEventListener('pagehide', save);
$('back').onclick = async () => { eng.end(); await save(); work = null; document.body.dataset.view = 'home'; rest(); goTo('mine'); shelf(); };
$('undo').onclick = () => { if (!eng.s && eng.undo()) changed(); }; $('redo').onclick = () => { if (!eng.s && eng.redo()) changed(); };
addEventListener('keydown', e => { if (document.body.dataset.view !== 'studio' || document.querySelector('dialog[open]')) return; const z = e.key.toLowerCase() === 'z' && (e.ctrlKey || e.metaKey); if (z) { e.preventDefault(); $(e.shiftKey ? 'redo' : 'undo').click(); } else if (!e.ctrlKey && !e.metaKey && (e.key === '[' || e.key === ']')) { $('size').value = +$('size').value + (e.key === ']' ? 15 : -15); $('size').oninput({ target: $('size') }); } });
$('more').onclick = () => { press($('mode2'), 'mode', work.mode); press($('lines2'), 'lines', work.lines || 'sharp'); $('menu').showModal(); };
$('lines2').onclick = async e => { const l = e.target.dataset.lines; if (!l || l === (work.lines || 'sharp')) return; work.lines = l; $('menu').close(); await idle(); await applyLines(); buttons(); touch(); };
$('mode2').onclick = async e => { const m = e.target.dataset.mode; if (!m || m === work.mode) return; if (m === 'num' && FREE.includes(med.id)) { $('menu').close(); return toast(`${med.name} is for freeform drawing.`, 3200); } work.mode = m; press($('mode2'), 'mode', m); $('menu').close(); await applyMode(); touch(); };
$('stay').onchange = e => stay = e.target.checked;
$('clear').onclick = () => { eng.clear(); changed(); $('menu').close(); toast('Cleared. Undo brings it back.'); };

/* ---------- pointer, pinch and zoom ---------- */
let z = 1, tx = 0, ty = 0, base = 1; const scale = () => base * z, ptr = new Map(); let draw = null, pinch = null, penSeen = false;
function place() { sheet.style.transform = `translate(${tx}px,${ty}px) scale(${z})`; $('zfit').hidden = z <= 1.01; dot(); }
function fit() { if (!eng) return; const b = stage.getBoundingClientRect(); base = Math.min((b.width - 16) / eng.W, (b.height - 16) / eng.H); sheet.style.width = eng.W * base + 'px'; sheet.style.height = eng.H * base + 'px'; z = 1; tx = (b.width - eng.W * base) / 2; ty = (b.height - eng.H * base) / 2; place(); }
function zoomAt(nz, cx, cy) { nz = Math.max(1, Math.min(10, nz)); if (nz === 1) return fit(); tx = cx - (cx - tx) * nz / z; ty = cy - (cy - ty) * nz / z; z = nz; keep(); place(); }
function keep() { const b = stage.getBoundingClientRect(), w = eng.W * scale(), h = eng.H * scale(); tx = Math.max(80 - w, Math.min(b.width - 80, tx)); ty = Math.max(80 - h, Math.min(b.height - 80, ty)); }
const mid = f => { const b = stage.getBoundingClientRect(); zoomAt(z * f, b.width / 2, b.height / 2); };
$('zin').onclick = () => mid(1.6); $('zout').onclick = () => mid(1 / 1.6); $('zfit').onclick = fit; const ro = new ResizeObserver(() => { if (work && z === 1) fit(); }); ro.observe(stage);
stage.addEventListener('wheel', e => { e.preventDefault(); const b = stage.getBoundingClientRect(); if (e.ctrlKey || e.metaKey || z === 1) zoomAt(z * Math.exp(-e.deltaY * (e.ctrlKey ? .01 : .002)), e.clientX - b.left, e.clientY - b.top); else { tx -= e.deltaX; ty -= e.deltaY; keep(); place(); } }, { passive: false });
const at = e => { const b = stage.getBoundingClientRect(); return [(e.clientX - b.left - tx) / scale(), (e.clientY - b.top - ty) / scale()]; };
const pr = e => e.pointerType === 'pen' ? .35 + e.pressure * 1.1 : 1;
let frame = 0; const paintSoon = () => frame ||= requestAnimationFrame(() => { frame = 0; eng.flush(); });

stage.addEventListener('pointerdown', e => {
  if (e.target.closest('#zoom,#peek,#gOpen') || !work || !$('busy').hidden || e.button > 0) return; e.preventDefault(); if (e.pointerType === 'pen') penSeen = true;
  try { stage.setPointerCapture(e.pointerId); } catch {} ptr.set(e.pointerId, [e.clientX, e.clientY]);
  if (ptr.size === 2) { if (draw?.on) eng.cancel(); draw = null; pinch = grip(); return; } if (ptr.size > 2) return;
  if (penSeen && e.pointerType === 'touch') { pinch = grip(); return; } // with a pencil in hand, fingers only move the page
  const [x, y] = at(e); if (x < 0 || y < 0 || x >= eng.W || y >= eng.H) return; const area = eng.areaAt(x, y); draw = { id: e.pointerId, x, y, area, on: false, sx: e.clientX, sy: e.clientY };
  if (tool === 'fill' || tool === 'pick') return;
  if (num && tool === 'brush' && !right(area)) { draw = null; return; }
  eng.begin(tool === 'eraser' ? ERASER : tool === 'blend' ? BLEND : med, num ? num.pal[sel - 1] : color, radius(), num && tool !== 'blend' || !num && stay ? area : -1, undefined, tool === 'brush' ? tip : {}); draw.on = true; eng.move(x, y, pr(e)); paintSoon();
});
const right = a => { const n = num.of[a]; if (n === sel) return true; toast(n ? `That shape is a ${n}` : 'That sliver has no number'); return false; };
const grip = () => { const p = [...ptr.values()], b = stage.getBoundingClientRect(), a = p[0], c = p[1] || a; return { d: Math.hypot(a[0] - c[0], a[1] - c[1]) || 1, x: (a[0] + c[0]) / 2 - b.left, y: (a[1] + c[1]) / 2 - b.top }; };
stage.addEventListener('pointermove', e => {
  if (!ptr.has(e.pointerId)) return; ptr.set(e.pointerId, [e.clientX, e.clientY]);
  if (pinch) { const g = grip(); tx += g.x - pinch.x; ty += g.y - pinch.y; if (ptr.size > 1) { const nz = Math.max(1, Math.min(10, z * g.d / pinch.d)); tx = g.x - (g.x - tx) * nz / z; ty = g.y - (g.y - ty) * nz / z; z = nz; } pinch = g; keep(); place(); return; }
  if (draw?.on && draw.id === e.pointerId) { const list = e.getCoalescedEvents?.() || []; for (const c of list.length ? list : [e]) eng.move(...at(c), pr(c)); paintSoon(); }
});
function up(e) {
  if (!ptr.delete(e.pointerId)) return; if (pinch) { if (!ptr.size) { pinch = null; if (z < 1.05) fit(); } else pinch = grip(); return; }
  const d = draw; draw = null; if (!d) return; if (e.type === 'pointercancel') { if (d.on) eng.cancel(); return; }
  if (d.on) { if (eng.end()) changed(); return; } if (Math.hypot(e.clientX - d.sx, e.clientY - d.sy) > 14) return;
  if (tool === 'fill') { if (num && !right(d.area)) return; if (eng.fill(med, num ? num.pal[sel - 1] : color, d.area)) changed(); }
  else if (tool === 'pick') { if (num) { const n = num.of[d.area]; if (!n) return; sel = work.sel = n; hint(); } else { const o = ((d.y | 0) * eng.W + (d.x | 0)) * 4; color = work.color = '#' + [0, 1, 2].map(i => eng.base[o + i].toString(16).padStart(2, '0')).join(''); $('tray').scrollLeft = 0; } setTool('brush'); tray(); showSel(); }
}
stage.addEventListener('pointerup', up); stage.addEventListener('pointercancel', up);

/* ---------- start from a photo ---------- */
const mkButtons = list => { $('mkBtns').replaceChildren(...list.map(([t, fn, cls]) => { const b = document.createElement('button'); b.type = 'button'; b.className = cls || 'btn'; b.textContent = t; b.onclick = fn; return b; })); };
const jpeg = c => new Promise(r => c.toBlob(r, 'image/jpeg', .9));

const cropPhoto = async (f, shape) => { const im = await image(f), w = im.naturalWidth, h = im.naturalHeight, land = shape ?? (w > h * 1.05 ? 1 : 0), W = land ? 1250 : 1000, H = land ? 1000 : 1250, k = Math.max(W / w, H / h), c = mk(W, H), g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, W, H); g.imageSmoothingQuality = 'high'; g.drawImage(im, (W - w * k) / 2, (H - h * k) / 2, w * k, h * k); return { land, src: await jpeg(c) }; };
$('photo').onchange = async e => { // crop to the canvas shape, keep a copy as the reference
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  try { setup({ id: 'c' + Date.now(), title: 'My photo', ...await cropPhoto(f) }); }
  catch { $('mkTitle').textContent = 'That photo did not open'; $('mkNote').textContent = 'Try a JPEG or PNG, or take a screenshot of the photo and use that.'; $('maker').showModal(); mkButtons([['Close', () => $('maker').close(), 'go']]); }
};

/* ---------- supplies ---------- */
const SUP = '_supplies'; let stock = { id: SUP, own: {} }, supM = 'oil';
const supply = m => { const o = stock.own[m] ||= { colors: [], tools: [] }; return o; }, keepStock = () => store.put(stock).catch(() => { $('supNote').textContent = 'This browser is not letting me save your supplies.'; });
function supSum() { const L = ORDER.filter(m => stock.own[m.id] && (stock.own[m.id].colors.length || stock.own[m.id].tools.length)).map(m => { const o = stock.own[m.id], a = o.colors.length, b = o.tools.length; return `${m.name}: ${[a && `${a} ${{ graphite: 'pencil', charcoal: 'type' }[m.id] || 'color'}${a > 1 ? 's' : ''}`, b && `${b} tool${b > 1 ? 's' : ''}`].filter(Boolean).join(', ')}`; }); $('supSum').textContent = L.length > 2 ? `${L.length} mediums listed` : L.join('. ') || 'List what you own, and the easel guide will use it'; const C = ORDER.flatMap(m => stock.own[m.id]?.colors || []).slice(0, 9); if (C.length > 2) { $('sPic').className = 'dots'; $('sPic').replaceChildren(...C.map(c => { const b = el('b'); b.style.background = c[1]; return b; })); } else { $('sPic').className = ''; rowPic('sPic', '', 'sup'); } }
function supShow() {
  const o = supply(supM), list = Supplies.colors(supM), extra = o.colors.filter(c => !list.some(l => l[0] === c[0])), chip = (kind, name, hex, on) => { const b = el('button', '', ...(hex ? [Object.assign(el('i'), { style: `background:${hex}` })] : []), name); b.type = 'button'; b.dataset[kind] = name; b.setAttribute('aria-pressed', on); return b; };
  $('supMed').value = supM; const tone = Supplies.isTone(supM); $('supCT').textContent = tone ? (supM === 'graphite' ? 'Pencils' : 'Charcoal') : 'Colors'; $('supAdd').hidden = tone; $('supColors').hidden = !list.length; $('supC').replaceChildren(...[...extra, ...list].map(c => chip('color', c[0], c[1], o.colors.some(x => x[0] === c[0])))); $('supTT').textContent = Supplies.isPaint(supM) ? 'Brushes and tools' : supM === 'felt' ? 'Pens' : 'Tools'; $('supT').replaceChildren(...Supplies.tools(supM).map(t => chip('tool2', t, '', o.tools.includes(t)))); supSum();
}
const openSup = m => { supM = m || supM; $('supMed').innerHTML = ORDER.map(m => `<option value="${m.id}">${m.name}</option>`).join(''); $('supNote').textContent = ''; $('supplies').showModal(); $('supplies').scrollTop = 0; supShow(); };
$('supOpen').onclick = () => openSup(fit4 !== 'all' ? fit4 : supM); $('gSup').onclick = () => openSup(med.id); $('supMed').onchange = e => { supM = e.target.value; $('supNote').textContent = ''; supShow(); };
$('supC').onclick = e => { const b = e.target.closest('button'); if (!b) return; const o = supply(supM), n = b.dataset.color, i = o.colors.findIndex(c => c[0] === n); if (i >= 0) o.colors.splice(i, 1); else o.colors.push(Supplies.colors(supM).find(c => c[0] === n).slice(0, 3)); keepStock(); if (i >= 0 && !Supplies.colors(supM).some(c => c[0] === n)) supShow(); else { b.setAttribute('aria-pressed', i < 0); supSum(); } };
$('supT').onclick = e => { const b = e.target.closest('button'); if (!b) return; const o = supply(supM), n = b.dataset.tool2, i = o.tools.indexOf(n); if (i >= 0) o.tools.splice(i, 1); else o.tools.push(n); b.setAttribute('aria-pressed', i < 0); keepStock(); supSum(); };
const addColor = (name, hex) => { const o = supply(supM), known = Supplies.colors(supM).find(c => c[0].toLowerCase() === name.toLowerCase()); if (o.colors.some(c => c[0].toLowerCase() === name.toLowerCase())) return false; o.colors.push(known ? known.slice(0, 3) : [name, hex, 1]); return true; };
$('supAdd').onsubmit = e => { e.preventDefault(); const n = $('supName').value.trim(); if (!n) return $('supName').focus(); const ok = addColor(n, $('supHex').value); $('supName').value = ''; $('supNote').textContent = ok ? `${n} added.` : `${n} is already on your list.`; keepStock(); supShow(); };
$('supplies').addEventListener('close', () => { if ($('guide').open) guide(); });

// A smaller copy of a photo, so it fits in the browser's storage
const shrink = async (f, max = 1280, q = .85) => { const im = await image(f), w = im.naturalWidth || im.width, h = im.naturalHeight || im.height, k = Math.min(1, max / Math.max(w, h)), c = mk(Math.round(w * k), Math.round(h * k)), g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(im, 0, 0, c.width, c.height); return new Promise(r => c.toBlob(r, 'image/jpeg', q)); };

/* ---------- finished pieces ---------- */
let fin, finPic;
const finShow = () => { const p = finPic || fin.photo, i = $('fiPic'); i.hidden = false; if (p) { const u = URL.createObjectURL(p); i.onload = () => URL.revokeObjectURL(u); i.src = u; } else if (fin.png && !fin.easel) { finArt(fin).then(b => { const u = URL.createObjectURL(b); i.onload = () => URL.revokeObjectURL(u); i.src = u; }).catch(() => i.src = fin.thumb); } else i.src = fin.thumb; i.alt = fin.title; $('fiPick').textContent = p ? 'Change the photo' : 'Add a photo of it'; $('fiNote').textContent = fin.done ? `${nameOf(fin.medium)}, finished ${day(fin.done)}` : fin.easel && !p ? 'Add a photo of your finished piece, so the gallery shows your work and not the reference.' : 'It moves from In progress to your finished pieces.'; };
const finArt = async w => { if (w === work) { const c = mk(eng.W, eng.H), g = c.getContext('2d'); g.drawImage(paint, 0, 0); g.drawImage(ink, 0, 0, eng.W, eng.H); return new Promise(r => c.toBlob(r, 'image/jpeg', .92)); } if (w.shot) return w.shot; return w.png; };
async function finishing(w) { if (!w) return; if (w === work) { eng.end(); await save(); } fin = w; finPic = null; $('fiT').textContent = w.done ? w.title : 'Mark as finished'; $('fiName').value = w.title; $('fiText').value = w.notes || ''; $('fiSave').textContent = w.done ? 'Save changes' : 'Add to finished pieces'; $('fiBack').hidden = $('fiDel').hidden = !w.done; $('fiGet').hidden = !w.done || w.easel && !w.photo; delete $('fiDel').dataset.sure; $('fiDel').textContent = 'Delete'; $('finish').showModal(); $('finish').scrollTop = 0; finShow(); }
$('markDone').onclick = () => { $('menu').close(); finishing(work); };
$('fiPhoto').onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; try { finPic = await shrink(f, 2400, .9); finShow(); } catch { $('fiNote').textContent = 'That photo would not open. Try another one.'; } };
const leave = () => { $('finish').close(); if (work) { work = null; if ($('guide').open) $('guide').close(); document.body.dataset.view = 'home'; rest(); } };
$('fiSave').onclick = async () => {
  const w = fin, was = { title: w.title, notes: w.notes, photo: w.photo, done: w.done, shot: w.shot }; w.title = $('fiName').value.trim() || w.title; w.notes = $('fiText').value.trim(); if (finPic) w.photo = finPic;
  try { if (w === work && !w.easel) w.shot = await finArt(w); const fresh = !w.done; w.done ||= Date.now(); await store.put(w); dirty = false; clearTimeout(saveT); leave(); await shelf(); if (fresh) goTo('done'); } catch { Object.assign(w, was); $('fiNote').textContent = 'This browser is not letting me save. Free some space and try again.'; }
};
$('fiBack').onclick = async () => { delete fin.done; fin.t = Date.now(); await store.put(fin); leave(); goTo('mine'); shelf(); };
$('fiDel').onclick = async e => { if (!e.target.dataset.sure) { e.target.dataset.sure = 1; e.target.textContent = 'Tap again to delete'; return; } await store.del(fin.id); leave(); shelf(); };
$('fiGet').onclick = async () => { try { const b = finPic || fin.photo || await finArt(fin); if (!b) throw 0; const name = nameFile(fin.title) + (b.type === 'image/png' ? '.png' : '.jpg'); await saver.save({ filename: name, data: b }); } catch (e) { if (e?.code !== 'declined') $('fiNote').textContent = 'That did not save. Press and hold the picture instead.'; } };

/* ---------- easel guide ---------- */
const SIZES = [['8x10', 8, 10], ['16x20', 16, 20], ['24x30', 24, 30]]; $('gSize').innerHTML = SIZES.map(([v, a, b]) => `<option value="${v}">${a} × ${b} in</option>`).join('') + '<option value="own">My own size</option>';
/* any size: shared by the easel guide and printing */
const inch = (v, u) => u === 'cm' ? v / 2.54 : v, unit = u => u === 'cm' ? 'cm' : 'inch', okSize = o => o && [o.w, o.h].every(v => Number.isFinite(v) && inch(v, o.u) >= 1 && inch(v, o.u) <= 120) && Math.max(o.w / o.h, o.h / o.w) <= 6;
const num8 = (v, u) => { if (u === 'cm') return String(Math.round(v * 10) / 10); const e = Math.round(v * 8), w = e >> 3, f = ['', '⅛', '¼', '⅜', '½', '⅝', '¾', '⅞'][e & 7]; return (w || !f ? w : '') + f; }; // inches to the nearest eighth
const cut = (from, to, pos) => { const w = Math.min(1, to / from), h = Math.min(1, from / to); return [(1 - w) * pos, (1 - h) * pos, w, h]; }; // the part of a picture kept when it is trimmed to a new shape
const BAD_SIZE = 'Type a width and a height from 1 to 120 inches (3 to 300 cm), no more than six times longer than it is wide.';
function sizeUI(p, o, isOwn, R, onChange) { // fills in one set of size controls and listens to them
  const off = isOwn && okSize(o) && Math.abs(o.w / o.h / R - 1) > .015; $(p + 'Own').hidden = !isOwn; $(p + 'FitRow').hidden = !off; $(p + 'PosRow').hidden = o?.fit === 'whole'; if (!isOwn) return off;
  if (document.activeElement !== $(p + 'W')) $(p + 'W').value = o.w || ''; if (document.activeElement !== $(p + 'H')) $(p + 'H').value = o.h || ''; $(p + 'U').value = o.u; $(p + 'Pos').value = o.pos * 100; press($(p + 'Fit'), 'fit', o.fit);
  $(p + 'W').onchange = $(p + 'H').onchange = () => { o.w = parseFloat($(p + 'W').value); o.h = parseFloat($(p + 'H').value); onChange(true); };
  $(p + 'U').onchange = e => { const k = e.target.value === 'cm' ? 2.54 : 1 / 2.54, r = v => Math.round(v * k * 100) / 100; if (e.target.value !== o.u) { o.u = e.target.value; o.w = r(o.w) || 0; o.h = r(o.h) || 0; } onChange(true); };
  $(p + 'Fit').onclick = e => { if (e.target.dataset.fit) { o.fit = e.target.dataset.fit; onChange(); } }; $(p + 'Pos').onchange = e => { o.pos = e.target.value / 100; onChange(); }; return off;
}
const firstOwn = (w, h) => ({ w, h, u: 'in', ...(stock.size || {}), fit: 'crop', pos: .5 }), keepSize = o => { if (okSize(o)) { stock.size = { w: o.w, h: o.h, u: o.u }; keepStock(); } };
const gR = () => eng.W / eng.H;
// What goes on the real canvas: its size, the size of the picture on it, and the part of the reference that shows
// Pencil and charcoal work from a gray version of the picture, stretched so it runs from paper white to near black
const grayOf = i => { const w = i.naturalWidth || i.width, h = i.naturalHeight || i.height, c = mk(w, h), g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(i, 0, 0, w, h); const d = g.getImageData(0, 0, w, h), a = d.data, n = new Uint32Array(256), L = o => a[o] * .3 + a[o + 1] * .59 + a[o + 2] * .11 | 0; for (let o = 0; o < a.length; o += 4) n[L(o)]++; const at = q => { let t = 0, v = 0; while (v < 255 && (t += n[v]) < w * h * q) v++; return v; }, lo = at(.01), hi = Math.max(lo + 40, at(.97)); for (let o = 0; o < a.length; o += 4) { const v = Math.max(0, Math.min(1, (L(o) - lo) / (hi - lo))); a[o] = 30 + v * 218; a[o + 1] = 29 + v * 217; a[o + 2] = 31 + v * 209; } g.putImageData(d, 0, 0); return c; };
const refIm = () => Supplies.isTone(med.id) ? gCache.gray ||= grayOf(art.im) : art.im, look3 = () => med.id === 'felt' || (Supplies.isTone(med.id) ? 'tone' : false), palNow = () => Supplies.TONES[med.id] || plan.pal;
function view() {
  if (gCache.view) return gCache.view; const G = gState(), R = gR(), o = G.size === 'own' && okSize(G.own) ? G.own : null, p = SIZES.find(z => z[0] === G.size) || SIZES[1], w = o ? o.w : page.land ? p[2] : p[1], h = o ? o.h : page.land ? p[1] : p[2], u = o ? o.u : 'in', off = o && Math.abs(w / h / R - 1) > .015, whole = off && o.fit === 'whole', V = { w, h, u, whole, pw: whole ? Math.min(w, h * R) : w, ph: whole ? Math.min(h, w / R) : h, crop: off && !whole ? cut(R, w / h, o.pos) : [0, 0, 1, 1], im: refIm() };
  const s = Math.min(inch(w, u), inch(h, u)); V.kit = s < 12 ? '8x10' : s < 20 ? '16x20' : '24x30'; V.note = whole ? `The picture will be ${num8(V.pw, u)} × ${num8(V.ph, u)} ${u === 'cm' ? 'cm' : 'inches'}, centered, with a ${num8(Math.max(w - V.pw, h - V.ph) / 2, u)} ${unit(u)} border ${w - V.pw > h - V.ph ? 'at the left and right' : 'at the top and bottom'}.` : off ? `The ${V.crop[2] < 1 ? 'left and right' : 'top and bottom'} of the picture are trimmed to fit your canvas.` : '';
  if (off && !whole) { const i = refIm(), c = V.im = mk(Math.round(i.width * V.crop[2]), Math.round(i.height * V.crop[3])); c.getContext('2d').drawImage(i, i.width * V.crop[0], i.height * V.crop[1], c.width, c.height, 0, 0, c.width, c.height); }
  return gCache.view = V;
}
const HEAVY = ['oil', 'acrylic', 'pastel', 'charcoal']; // mediums worked from dark to light
const steps = () => Guide.STEPS[med.id] || Guide.STEPS.oil, gState = () => work.guide ||= { step: 0, size: '16x20' };
const gOpenLabel = () => { const n = work.guide?.here ?? work.guide?.step; $('gOpen').textContent = n ? `Easel guide, step ${n + 1}` : 'Easel guide'; };
const target = k => { const wet = !HEAVY.includes(med.id), felt = look3(), key = k + wet + felt; return gCache[key] ||= Guide.stage(view().im, k, wet, felt); };
function pane(c, src, grid, sq, marks) { // a picture, with lettered squares and numbered starting points if asked
  const im = view().im, k = view().crop, R = im.width / im.height, W = c.width = Math.round(900 * Math.min(1, R)), H = c.height = Math.round(900 * Math.min(1, 1 / R)), g = c.getContext('2d'), w = W / sq.X, h = H / sq.Y; g.imageSmoothingQuality = 'high'; for (const s of src) if (s === paint || s === ink) g.drawImage(s, s.width * k[0], s.height * k[1], s.width * k[2], s.height * k[3], 0, 0, W, H); else g.drawImage(s, 0, 0, W, H);
  if (grid) { g.font = '700 26px Figtree, sans-serif'; g.textBaseline = 'top'; for (const [t, col] of [[5, '#fffb'], [2, '#1d4e8f']]) { g.lineWidth = t; g.strokeStyle = col; g.beginPath(); for (let x = 1; x < sq.X; x++) { g.moveTo(w * x, 0); g.lineTo(w * x, H); } for (let y = 1; y < sq.Y; y++) { g.moveTo(0, h * y); g.lineTo(W, h * y); } g.stroke(); }
    for (let y = 0; y < sq.Y; y++) for (let x = 0; x < sq.X; x++) { const t = 'ABCDEFGHIJKL'[x] + (y + 1); g.lineWidth = 6; g.strokeStyle = '#fff'; g.strokeText(t, w * x + 8, h * y + 8); g.fillStyle = '#1d4e8f'; g.fillText(t, w * x + 8, h * y + 8); } }
  (marks || []).forEach((q, i) => { const x = q.x * w, y = q.y * h; g.lineWidth = 12; g.strokeStyle = '#fff'; g.strokeRect(x + 6, y + 6, w - 12, h - 12); g.lineWidth = 6; g.strokeStyle = '#c8321f'; g.strokeRect(x + 6, y + 6, w - 12, h - 12); g.beginPath(); g.arc(x + w / 2, y + h / 2, 34, 0, 7); g.fillStyle = '#c8321f'; g.fill(); g.lineWidth = 5; g.strokeStyle = '#fff'; g.stroke(); g.fillStyle = '#fff'; g.font = '700 42px Figtree, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(i + 1, x + w / 2, y + h / 2 + 2); g.textAlign = 'left'; });
}
// Which squares to start on for each kind of step, and why
const WHY = { sketch: ['busy', 'Begin with the most detailed squares. Once they are in the right place, the rest is easy to fit around them.'], values: ['dark', 'Begin with the darkest squares. Every other tone is judged against them.'], block: ['dark', 'Begin with the darkest large shapes, then work out to the lighter ones.'], mid: ['busy', 'Begin at the main subject, then work outward to the background.'], detail: ['busy', 'Stay in these squares. They hold the detail people will look at first.'], final: ['light', 'Begin with the lightest squares. A few bright touches here finish the picture.'] };
const LIGHTFIRST = { block: ['light', 'Begin with the lightest areas. This layer goes from light to dark, so nothing dark can run into them.'], detail: ['dark', 'Begin with the darkest squares. Strong darks make the light areas glow.'], final: ['busy', 'Add accents only here, where the eye lands first.'] };
const squares = () => gCache.sq ||= Guide.squares(view().im, palNow()), whyFor = s => { const light = !HEAVY.includes(med.id); return med.id === 'charcoal' && s.k === 'block' ? ['light', 'Lift out these squares first. Once the lightest shapes are clear, the rest is easier to judge.'] : med.id === 'felt' && s.k === 'block' ? ['dark', 'Begin hatching in the darkest squares. They will take the most layers.'] : light && LIGHTFIRST[s.k] || (med.id === 'pastel' && s.k === 'block' ? ['busy', 'Begin at the main subject, then work outward to the background.'] : WHY[s.k]); };
const pics = () => { const i = gState().step, s = steps()[i], q = squares(), grid = $('gGrid').checked; pane($('gA'), [target(s.k)], grid, q, i && $('gMarks').checked ? q.set[whyFor(s)[0]] : null); $('gBt').textContent = work.easel ? 'The finished picture' : 'Your painting in the app'; pane($('gB'), work.easel ? [view().im] : [paint, ink], grid, q); };
// Checks are kept with the piece, per medium: got = supplies set out, did = tasks finished in each step
const ticks = () => { const G = gState(), t = (G.ticks ||= {}); return t[med.id] ||= { got: {}, did: {} }; };
const taskIds = n => { const s = steps()[n]; return [...s.e.map((_, i) => 'e' + i), ...(s.k === 'sketch' ? ['m'] : [])]; }, didOf = n => ticks().did[n] ||= {}, countOf = n => taskIds(n).filter(i => didOf(n)[i]).length, isDone = n => countOf(n) === taskIds(n).length;
// Where they are: the furthest step with a check in it, or the one after it once that step is finished
const hereNow = () => { const S = steps(); let h = null; S.forEach((_, n) => { if (countOf(n)) h = isDone(n) ? Math.min(n + 1, S.length - 1) : n; }); return h; };
const tickRow = (kind, id, on, ...kids) => { const i = el('input'), w = el('span', '', ...kids); i.type = 'checkbox'; i.checked = !!on; i.dataset[kind] = id; w.className = 'what'; return el('li', '', el('label', '', i, w)); };
// A color row: the box checks it off, the rest opens the picture of where it goes
const colorRow = (id, on, i, c, name, ...more) => { const k = el('input'), d = el('i'), b = el('button', '', d, el('span', name, ...more, el('em', 'See where it goes'))); k.type = 'checkbox'; k.checked = !!on; k.dataset.got = id; k.setAttribute('aria-label', name); d.style.background = c; b.className = 'what'; b.dataset.col = i; return el('li', '', el('label', '', k), b); };
let whereL = [], whereI = 0; // the colors on show: { hex, name, on: () => palette numbers }
const areasNow = () => gCache.areas ||= Guide.areas(view().im, palNow());
function whereShow() {
  const { hex, name, on, tube } = whereL[whereI], q = squares(), r = Guide.spots(areasNow(), on(), q.X, q.Y, $('wFade').checked, { block: 10, values: 10, mid: 6 }[steps()[gState().step].k] || 4), pc = Math.round(r.share * 100), L = r.top;
  $('wCol').firstElementChild.style.background = hex; $('wCol').lastElementChild.textContent = name; pane($('wPic'), [r.c], $('gGrid').checked, q);
  $('wNote').textContent = (tube ? 'The outlined areas use mixes with this color in them. ' : '') + (r.share > .4 ? 'It goes across much of the picture' : r.share < .02 ? 'Only small touches' : `It covers about ${pc}% of the picture`) + (L.length ? `, mostly in ${L.length > 1 ? `squares ${L.slice(0, -1).join(', ')} and ${L.at(-1)}` : `square ${L[0]}`}.` : '.') + (name === 'Bare paper' ? ' Keep these areas clean, or lift them back out with an eraser.' : ' The edges are approximate, so blend past them.');
  $('wPrev').disabled = !whereI; $('wNext').disabled = whereI === whereL.length - 1;
}
$('gCols').addEventListener('click', e => { const b = e.target.closest('[data-col]'); if (!b) return; whereI = +b.dataset.col; $('where').showModal(); whereShow(); $('where').scrollTop = 0; });
$('wPrev').onclick = () => { whereI--; whereShow(); }; $('wNext').onclick = () => { whereI++; whereShow(); }; $('wFade').onchange = whereShow;
function progress() { // the step list, the count of tasks left, and the way back to where they were
  const G = gState(), S = steps(), h = hereNow(), at = h ?? G.step, done = S.filter((_, n) => isDone(n)).length, left = taskIds(G.step).length - countOf(G.step); G.here = h ?? undefined;
  $('gSteps').firstElementChild.textContent = `All steps: ${done} of ${S.length} finished`; $('gLeft').textContent = left ? (countOf(G.step) ? `${left} left in this step.` : '') : G.step === S.length - 1 ? 'Every task here is finished.' : 'This step is finished.'; $('gClear').hidden = !Object.keys(ticks().got).length && !S.some((_, n) => countOf(n));
  $('gStepList').replaceChildren(...S.map((x, n) => { const c = el('input'), b = el('button', `${n + 1}. ${x.t}`, el('small', n === at && !isDone(n) ? 'You are here' : isDone(n) ? 'Finished' : countOf(n) ? `${countOf(n)} of ${taskIds(n).length} tasks done` : x.tm[0].toUpperCase() + x.tm.slice(1))), l = el('li', '', c, b); c.type = 'checkbox'; c.checked = isDone(n); c.dataset.step = n; c.setAttribute('aria-label', `Step ${n + 1} finished`); b.dataset.go = n; if (n === G.step) b.setAttribute('aria-current', 'step'); if (n === at && !isDone(n)) l.className = 'here'; return l; }));
  $('gHere').hidden = h === null || h === G.step; $('gHere').textContent = h === null ? '' : `Go to where I am: step ${h + 1}`; gOpenLabel();
}
const goStep = n => { gState().step = n; $('gSteps').open = false; guide(); $('gBody').scrollTop = 0; touch(); };
$('gStepList').onclick = e => { const b = e.target.closest('[data-go]'); if (b) goStep(+b.dataset.go); }; $('gHere').onclick = () => goStep(hereNow());
$('gClear').onclick = e => { const b = e.target; if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = 'Tap again to clear every check'; return; } gState().ticks[med.id] = { got: {}, did: {} }; guide(); touch(); };
$('gBody').addEventListener('change', e => { const d = e.target.dataset, on = e.target.checked, set = (o, k) => { if (on) o[k] = 1; else delete o[k]; }; if (d.step) { taskIds(+d.step).forEach(i => set(didOf(+d.step), i)); if (+d.step === gState().step) all('[data-task]', $('gEasel')).forEach(i => i.checked = on); } else if (d.task) set(didOf(gState().step), d.task); else if (d.got) set(ticks().got, d.got); else return; const y = document.activeElement?.dataset?.step; progress(); if (y) $('gStepList').querySelector(`[data-step="${y}"]`)?.focus(); touch(); });
function guide() {
  const G = gState(), S = steps(); G.step = Math.min(G.step, S.length - 1); const n = G.step, s = S[n], co = (Coach.C[med.id] || Coach.C.oil)[n], sq = squares(), Q = view(), U = unit(Q.u), dim = `${num8(Q.w, Q.u)} × ${num8(Q.h, Q.u)} ${U}`, kit = Coach.kit(med.id, Q.kit), mixT = Supplies.isPaint(med.id), have = supply(med.id), felt = med.id === 'felt';
  const cw = num8(Q.pw / sq.X, Q.u), chh = num8(Q.ph / sq.Y, Q.u), marks = (n, len) => Array.from({ length: n - 1 }, (_, i) => num8(len * (i + 1) / n, Q.u)).join(', ');
  const V = { S: cw === chh ? (Q.u === 'cm' ? `${cw} cm` : `${cw}-inch`) : `${cw} × ${chh} ${U}`, Z: dim, X: sq.X, Y: sq.Y, dark: sq.dark, light: sq.light, busy: sq.busy }, say = t => t.replace(/\{(\w+)\}/g, (m, k) => V[k]), list = (box, L) => box.replaceChildren(...L.map(t => el('li', say(t)))), swatchLine = c => { const i = el('i'); i.style.background = c; return el('span', '', i, Supplies.mix(c, med.id, have.colors).text); };
  $('gCount').textContent = `${work.title}: ${med.name.toLowerCase()}, step ${n + 1} of ${S.length}`; $('gTitle').textContent = s.t; $('gTime').textContent = `Allow ${s.tm}.`; $('gSize').value = G.size === 'own' ? 'own' : SIZES.some(z => z[0] === G.size) ? G.size : '16x20'; sizeUI('g', G.own, G.size === 'own', gR(), typed => { if (typed) keepSize(G.own); gCache = {}; guide(); touch(); }); $('gSizeNote').textContent = G.size === 'own' && !okSize(G.own) ? BAD_SIZE : Q.note; $('gMed').value = med.id; press($('gWhere'), 'where', work.easel ? 'easel' : 'both'); $('gAppBox').hidden = !!work.easel; $('guide').classList.toggle('solo', !!work.easel);
  const [set, why] = whyFor(s), start = $('gStart').parentNode; start.hidden = !n; $('gMarks').parentNode.hidden = !n; $('gWhy').textContent = why;
  $('gStart').replaceChildren(...sq.set[set].map((q, i) => { const c = mk(208, 208), src = s.k === 'detail' || s.k === 'final' ? Q.im : target(s.k), w = src.width / sq.X, h = src.height / sq.Y; c.getContext('2d').drawImage(src, q.x * w, q.y * h, w, h, 0, 0, 208, 208); return el('li', '', c, el('b', `${i + 1}. Square ${q.n}, ${q.where}`), ...(s.k === 'sketch' ? [el('span', 'Mark where the outlines cross its four edges, then join them.')] : [el('span', q.dir), ...(s.k === 'values' && med.id !== 'pastel' || felt || Supplies.isTone(med.id) ? [] : q.cols.map(swatchLine))])); }));
  const note = Coach.note(page.id, med.id), N = { block: 0, mid: 1, detail: 2 }[s.k]; $('gNote').hidden = N === undefined; $('gNote').textContent = N === undefined ? '' : note[N];
  const T = ticks(); const own = x => { const k = /\{(\w+)\}/.exec(x), h = have.tools.length && (k ? Supplies.brush(k[1], med.id, have.tools) : have.tools.includes(x) && x); return h ? [el('small', k ? `From your supplies: ${h.toLowerCase()}` : 'You have this')] : []; };
  $('gBrushT').textContent = mixT ? 'Brushes for this step' : 'Tools for this step'; $('gBrush').replaceChildren(...co.b.map(([x, y]) => tickRow('got', kit(x), T.got[kit(x)], el('b', kit(x), ...own(x)), el('span', y[0].toUpperCase() + y.slice(1) + '.')))); $('gExtraBox').hidden = !!n; if (!n) $('gExtra').replaceChildren(...Coach.extra(med.id).map(x => tickRow('got', x, T.got[x], say(x))));
  const D = didOf(n), jobs = s.e.map((t, i) => ['e' + i, t]); if (s.k === 'sketch') { if (Q.whole) jobs[0][1] = Q.note + ' ' + jobs[0][1]; jobs.splice(1, 0, ['m', `For even squares, measure every mark from the same edge of the picture. Across: ${marks(sq.X, Q.pw)}. Down: ${marks(sq.Y, Q.ph)} (${Q.u === 'cm' ? 'cm' : 'inches'}).`]); } $('gEasel').replaceChildren(...jobs.map(([id, t]) => tickRow('task', id, D[id], say(t)))); $('gTech').textContent = 'Technique: ' + co.q[0].toLowerCase(); list($('gHow'), co.q.slice(1)); $('gBad').textContent = co.x; $('gOk').textContent = co.ok; list($('gApp'), s.a); $('gSet').hidden = !s.set; $('gPrev').disabled = !n; $('gNext').textContent = n === S.length - 1 ? 'Finish' : 'Next step';
  const tone = Supplies.isTone(med.id), P = palNow(), m = P.length, pick = (from, to) => { const L = P.slice(Math.floor(m * from), Math.max(1, Math.ceil(m * to))), k = Math.min(6, L.length); return Array.from({ length: k }, (_, i) => L[Math.floor(i * L.length / k)]); };
  const cover = s.k === 'block' && s.c === 'dark', C = s.tones ? Object.keys(s.tones).map(k => P[k]) : cover ? pick(0, 1).reverse() : s.c === 'dark' ? pick(.62, 1) : s.c === 'mid' ? pick(.25, .8) : s.c === 'light' ? pick(0, .3) : []; const first = !n && !felt, use = first ? P : C, mixed = use.map(c => [c, Supplies.mix(c, med.id, have.colors)]); $('gMix').hidden = !use.length || felt;
  $('gMixT').textContent = first ? (tone ? med.id === 'graphite' ? 'Pencils to set out' : 'Charcoal to set out' : 'Colors to set out') : tone ? 'Tones for this step' : mixT ? 'Mix these colors' : 'Have these colors ready'; $('gMixN').textContent = (have.colors.length ? `Worked out from the ${tone ? med.name.toLowerCase() : 'colors'}${med.id === 'graphite' ? 's' : ''} in your supplies. ` : '') + (mixT ? 'Numbers are parts. These are estimates, so test a dab on scrap and hold it up to the screen.' : tone ? 'Pressing lighter or adding a layer shifts the tone, so test on scrap first.' : 'These are the closest matches. Layer two to get nearer.');
  const buy = [...new Set(mixed.map(m => m[1].help).filter(Boolean))]; $('gBuy').textContent = buy.length ? `Your supplies cannot get close to every ${tone ? 'tone' : 'color'} here. ${buy.slice(0, 3).join(', ')} would help.` : ''; $('gSup').textContent = have.colors.length ? 'Edit my supplies' : tone ? `Add the ${med.id === 'graphite' ? 'pencils' : 'charcoal'} I own` : 'Add the colors I own';
  if (first) { const names = [...new Set(mixed.flatMap(m => m[1].used))], hexOf = nm => [...have.colors, ...Supplies.all].find(t => t[0] === nm)?.[1] || '#888'; whereL = names.map(nm => ({ hex: hexOf(nm), name: nm, tube: mixT, on: () => new Set(P.map((_, k) => k).filter(k => mixed[k][1].used.includes(nm))) })); $('gCols').replaceChildren(...names.map((nm, i) => colorRow(nm, T.got[nm], i, hexOf(nm), nm))); }
  else { // colors that come out as the same mix share one row
    const rows = [...mixed.reduce((M, [c, m], i) => M.set(m.text, [...(M.get(m.text) || []), { c, m, i }]), new Map()).values()], own = L => new Set(L.map(x => x.i));
    whereL = rows.map(L => ({ hex: L[0].c, name: L[0].m.text, on: () => { if (s.tones) return new Set(L.flatMap(x => s.tones[P.indexOf(x.c)])); const W = Guide.standIn(areasNow(), P, use, cover ? 999 : 20), mine = own(L); return new Set(W.map((v, k) => mine.has(v) ? k : -1)); } }));
    $('gCols').replaceChildren(...rows.map(([{ c, m }], i) => colorRow(`${n}:${c}`, T.got[`${n}:${c}`], i, c, m.text, ...(m.help ? [el('small', `Not a close match. ${m.help} would help.`)] : [])))); }
  $('gTap').textContent = `Tap ${tone ? 'one' : 'a color'} to see about where it goes in the picture.`; $('wPrev').textContent = `Previous ${tone ? 'tone' : 'color'}`; $('wNext').textContent = `Next ${tone ? 'tone' : 'color'}`; delete $('gClear').dataset.sure; $('gClear').textContent = 'Clear all checks'; progress(); pics(); gOpenLabel();
}
const gGo = d => { const G = gState(); if (d > 0 && G.step === steps().length - 1) { if (!work.easel) return gShut(); return finishing(work); } G.step += d; guide(); $('gBody').scrollTop = 0; touch(); };
$('gMed').innerHTML = ORDER.map(m => `<option value="${m.id}">${m.name}</option>`).join('');
$('gMed').onchange = e => { medium(e.target.value); guide(); touch(); }; $('gMarks').onchange = () => pics();
$('gWhere').onclick = e => { const w = e.target.dataset.where; if (w) { work.easel = w === 'easel'; guide(); touch(); } };
let lock; const awake = async on => { try { if (on) lock = await navigator.wakeLock?.request('screen'); else { await lock?.release(); lock = null; } } catch {} };
const gShut = () => $('guide').close(); $('guide').addEventListener('close', () => { awake(false); if (work?.easel) $('back').onclick(); });
const openGuide = () => { eng.end(); awake(true); if (!$('guide').open) $('guide').showModal(); const h = hereNow(); if (h !== null) gState().step = h; $('gSteps').open = false; guide(); $('gBody').scrollTop = 0; }; $('gOpen').onclick = openGuide;
$('gClose').onclick = gShut; $('gNext').onclick = () => gGo(1); $('gPrev').onclick = () => gGo(-1); $('gGrid').onchange = () => pics(); $('gSize').onchange = e => { const G = gState(); if (e.target.value === 'own') G.own ||= firstOwn(view().w, view().h); G.size = e.target.value; gCache = {}; guide(); touch(); if (G.size === 'own') $('gW').focus(); };
document.querySelector('.pair').onclick = e => { const b = e.target.closest('button'), p = e.currentTarget; if (!b) return; p.classList.toggle('one'); all('button', p).forEach(x => x.classList.toggle('on', x === b)); };
$('gSet').onclick = () => { // tool, tip, size, and the step's picture as the reference
  const s = steps()[gState().step], [t, i, z, c] = s.set; setTool(t); setTip(i); $('size').value = z; size = z / 100; if (!num) { if (c) color = work.color = c; else if (s.c) { const P = palNow(), n = P.length; color = work.color = P[s.c === 'dark' ? n - 2 : s.c === 'light' ? 1 : n >> 1] || color; } } tray(); showSel(); dot();
  peekPic(view().im === refIm() ? target(s.k) : Guide.stage(refIm(), s.k, !HEAVY.includes(med.id), look3()), 'This step'); $('peek').className = ''; gShut(); touch(); toast('Ready. The small picture shows this step.', 3000);
};

/* ---------- print and save ---------- */
let what = 'art';
// Phones get the share sheet (Print, Save Image, Files). Computers get a normal download.
const saver = { save: async ({ filename, data }) => {
  const f = new File([data], filename, { type: data.type }), touch = matchMedia('(pointer: coarse)').matches;
  if (touch && navigator.canShare?.({ files: [f] })) try { return await navigator.share({ files: [f] }); } catch (e) { if (e.name === 'AbortError') throw { code: 'declined' }; } // any other error: download instead
  const u = URL.createObjectURL(data), l = el('a'); l.href = u; l.download = filename; document.body.append(l); l.click(); l.remove(); setTimeout(() => URL.revokeObjectURL(u), 60000);
} };
const FILES = [['jpg', 'Photo (JPEG)', 'For Photos and print shops'], ['png', 'PNG', 'Best quality, larger file'], ['letter', 'PDF, US Letter', 'Print at home, 8.5 × 11 in'], ['a4', 'PDF, A4', 'Print at home, A4'], ['full', 'PDF, exact size', 'The page is your print size']];
const PRINTS = [['5x7', 5, 7], ['8x10', 8, 10], ['11x14', 11, 14], ['16x20', 16, 20]]; let exSize = '8x10', exOwn, exPreset;
$('exSize').innerHTML = PRINTS.map(([v, a, b]) => `<option value="${v}">${a} × ${b} in</option>`).join('') + '<option value="own">My own size</option>';
$('exSize').onchange = e => { exSize = e.target.value; if (exSize === 'own') exOwn ||= firstOwn(page.land ? 10 : 8, page.land ? 8 : 10); $('exImg').hidden = true; exShow(); };
// The print: size in inches, how the picture fits, and pixels, held under the canvas limit of phones
function layout() {
  const R = gR(), p = PRINTS.find(z => z[0] === exSize), o = p ? { ...exPreset, w: page.land ? p[2] : p[1], h: page.land ? p[1] : p[2], u: 'in' } : exOwn; if (!okSize(o)) return null; const w = inch(o.w, o.u), h = inch(o.h, o.u), off = Math.abs(w / h / R - 1) > .015, whole = off && (o.fit === 'whole' || num && what === 'blank'), dpi = Math.min(300, Math.floor(Math.sqrt(11e6 / (w * h)))); return { o, w, h, off, whole, dpi, W: Math.round(w * dpi), H: Math.round(h * dpi) };
}
function printed(c, L, W) { // draws the finished print, W pixels wide
  const H = Math.round(W * L.h / L.w), R = gR(), b = mk(1, 1); if (!L.off) { compose(b, W / eng.W); } else compose(b, Math.min(2.4, (L.whole ? 1 : Math.max(1, R * L.h / L.w)) * W / eng.W)); c.width = W; c.height = H; const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);
  if (L.whole) { const k = Math.min(W / b.width, H / b.height), w = b.width * k, h = b.height * k; g.drawImage(b, (W - w) / 2, (H - h) / 2, w, h); } else { const [x, y, w, h] = L.off ? cut(R, L.w / L.h, L.o.pos) : [0, 0, 1, 1]; g.drawImage(b, b.width * x, b.height * y, b.width * w, b.height * h, 0, 0, W, H); } b.width = 0;
}
$('exFiles').innerHTML = FILES.map(f => `<button data-file="${f[0]}">${f[1]}<small>${f[2]}</small></button>`).join('');
const exShow = () => { press($('exWhat'), 'what', what); $('exLines').parentNode.hidden = what !== 'art' || work.lines === 'gentle'; exPreset ||= { fit: 'crop', pos: .5 }; const L = layout(), own = exSize === 'own'; $('exSize').value = exSize;
  sizeUI('ex', own ? exOwn : L.o, own, gR(), typed => { if (typed) keepSize(exOwn); $('exImg').hidden = true; exShow(); }); if (!own) { $('exFitRow').hidden = !L.off; press($('exFit'), 'fit', exPreset.fit); $('exPosRow').hidden = exPreset.fit === 'whole'; $('exPos').value = exPreset.pos * 100; $('exFit').onclick = e => { if (e.target.dataset.fit) { exPreset.fit = e.target.dataset.fit; exShow(); } }; $('exPos').onchange = e => { exPreset.pos = e.target.value / 100; exShow(); }; }
  if (num && what === 'blank') $('exFitRow').hidden = true; all('button', $('exFiles')).forEach(b => b.disabled = !L); if (!L) { $('exSizeNote').textContent = BAD_SIZE; $('exNote').textContent = ''; return; }
  $('exSizeNote').textContent = L.off ? (L.whole ? 'The whole picture shows, with a white border.' : 'The edges are trimmed to fit.') : ''; $('exNote').textContent = `Prints at ${sizeText(L)}, ${L.dpi} dpi.${L.dpi < 150 ? ' At this size it will look softer up close.' : ''} On an iPhone, choose Print or Save Image from the share sheet.`; printed($('exPic'), L, 600); };
const sizeText = L => `${num8(L.o.w, L.o.u)} by ${num8(L.o.h, L.o.u)} ${L.o.u === 'cm' ? 'cm' : 'inches'}`;
$('print').onclick = () => { eng.end(); save(); $('exImg').hidden = true; $('exWhat').children[1].textContent = num ? 'Blank with numbers' : 'Blank drawing'; exShow(); $('exporter').showModal(); };
$('exWhat').onclick = e => { if (e.target.dataset.what) { what = e.target.dataset.what; exShow(); } }; $('exLines').onchange = exShow;
function compose(c, k) {
  const W = c.width = Math.round(eng.W * k), H = c.height = Math.round(eng.H * k), g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);
  if (what === 'art') { g.drawImage(paint, 0, 0, W, H); if ($('exLines').checked) g.drawImage(ink, 0, 0, W, H); return; }
  const bare = mk(eng.W, eng.H); bare.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(eng.papB), eng.W, eng.H), 0, 0); const drawing = () => { if (work.lines === 'gentle') g.drawImage(bare, 0, 0, W, H); else g.drawImage(ink, 0, 0, W, H); };
  if (!num) return drawing();
  const key = .085 * H, q = (H - key) / H, ox = (W - W * q) / 2; g.save(); g.translate(ox, 0); g.scale(q, q); drawing(); g.lineWidth = 3 * k; g.strokeStyle = '#1c1733'; g.strokeRect(0, 0, W, H); g.fillStyle = '#3a3358'; g.textAlign = 'center'; g.textBaseline = 'middle';
  num.of.forEach((v, a) => { if (v) { g.font = `700 ${fs(a) * k}px Figtree, sans-serif`; g.fillText(v, num.spot[a] % eng.W * k, (num.spot[a] / eng.W | 0) * k); } }); g.restore(); g.textAlign = 'center'; g.textBaseline = 'middle';
  const n = num.pal.length, s = Math.min(W * q / n, key * 1.1), r = s * .3; num.pal.forEach((col, i) => { const x = W / 2 + (i - (n - 1) / 2) * s, y = H - key * .62; g.beginPath(); g.arc(x, y, r, 0, 7); g.fillStyle = col; g.fill(); g.lineWidth = 2 * k; g.stroke(); g.fillStyle = '#1c1733'; g.font = `700 ${key * .2}px Figtree, sans-serif`; g.fillText(i + 1, x, H - key * .14); });
}
async function pdf(jpg, W, H, size, L) { // one page, picture centered at true size, or shrunk to fit the paper
  let w = L.w * 72, h = L.h * 72, [pw, ph] = size === 'full' ? [w, h] : size === 'a4' ? [595.28, 841.89] : [612, 792]; if (size !== 'full' && W > H) [pw, ph] = [ph, pw];
  const fitK = size === 'full' ? 1 : Math.min(1, (pw - 18) / w, (ph - 18) / h); w *= fitK; h *= fitK; const T = new TextEncoder(), parts = [], off = []; let len = 0; const add = x => { const b = typeof x === 'string' ? T.encode(x) : x; parts.push(b); len += b.length; }, obj = (n, ...x) => { off[n] = len; add(`${n} 0 obj\n`); x.forEach(add); add('\nendobj\n'); };
  const draw = `q ${w.toFixed(2)} 0 0 ${h.toFixed(2)} ${((pw - w) / 2).toFixed(2)} ${((ph - h) / 2).toFixed(2)} cm /I Do Q`; add('%PDF-1.4\n');
  obj(1, '<</Type/Catalog/Pages 2 0 R>>'); obj(2, '<</Type/Pages/Kids[3 0 R]/Count 1>>'); obj(3, `<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${pw} ${ph}]/Resources<</XObject<</I 4 0 R>>>>/Contents 5 0 R>>`);
  obj(4, `<</Type/XObject/Subtype/Image/Width ${W}/Height ${H}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length ${jpg.length}>>\nstream\n`, jpg, '\nendstream'); obj(5, `<</Length ${draw.length}>>\nstream\n${draw}\nendstream`);
  const x = len; add(`xref\n0 6\n0000000000 65535 f \n${off.slice(1).map(o => String(o).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<</Size 6/Root 1 0 R>>\nstartxref\n${x}\n%%EOF`); return new Blob(parts, { type: 'application/pdf' });
}
async function build(kind) {
  const L = layout(), c = mk(1, 1); printed(c, L, L.W); const W = c.width, H = c.height; let b = await new Promise(r => c.toBlob(r, kind === 'png' ? 'image/png' : 'image/jpeg', .94)); c.width = 0; if (!b) throw 0; if (kind === 'png') return b;
  const a = new Uint8Array(await b.arrayBuffer()); if (a[6] === 74 && a[7] === 70) { a[13] = 1; a[14] = a[16] = L.dpi >> 8; a[15] = a[17] = L.dpi & 255; } // stamp the dpi, so it prints at the right size
  return kind === 'jpg' ? new Blob([a], { type: 'image/jpeg' }) : pdf(a, W, H, kind, L);
}
$('exFiles').onclick = async e => {
  const k = e.target.closest('[data-file]')?.dataset.file, N = $('exNote'); if (!k) return; const bs = all('button', $('exFiles')); bs.forEach(b => b.disabled = true); N.textContent = 'Making your file'; $('exImg').hidden = true; await idle();
  try {
    const blob = await build(k), name = (work.title.normalize('NFD').replace(/[^\w ]+/g, '').trim().replace(/\s+/g, '-').toLowerCase() || 'painting') + (what === 'blank' ? '-blank' : '') + '.' + (k === 'jpg' || k === 'png' ? k : 'pdf');
    let ok = false, code = 'unavailable'; if (saver) try { await saver.save({ filename: name, data: blob }); ok = true; } catch (x) { code = x?.code; }
    if (ok) { const L = layout(), P = k === 'a4' ? [8.27, 11.69] : [8.5, 11], [a, b] = L.w > L.h ? [L.h, L.w] : [L.w, L.h], big = (k === 'letter' || k === 'a4') && (a > P[0] - .25 || b > P[1] - .25); N.textContent = big ? `Your file is ready. ${sizeText(L)} is larger than this paper, so the picture is shrunk to fit it. Use “PDF, exact size” for a print shop.` : `Your file is ready. When you print, choose “Actual size” to get ${sizeText(L)}.`; } else if (code === 'declined') N.textContent = 'Not saved. Pick a file whenever you are ready.'; else if (code === 'rate_limited') N.textContent = 'A save is already waiting. Finish that one, then try again.';
    else { const j = k === 'jpg' ? blob : await build('jpg'); URL.revokeObjectURL($('exImg').src); $('exImg').src = URL.createObjectURL(j); $('exImg').hidden = false; N.textContent = 'Files cannot be saved from this view. Press and hold the picture below, or right-click it, to save it.'; }
  } catch { N.textContent = 'That file could not be made. Close other tabs and try again.'; } bs.forEach(b => b.disabled = false);
};

/* ---------- start, and pick up where you were after an update ---------- */
const start = async s => { home(); shelf(); stock = await store.get(SUP).catch(() => null) || stock; supSum(); if (s?.kind) newKind(s.kind); if (s?.at) goTo(s.at); if (s?.id) { const w = await store.get(s.id).catch(() => null); if (w) openWork(w); } };
start();
Object.assign(window, { __app: () => ({ eng, num, work, scale: scale(), tx, ty, sel }) }); // handy when testing
}
