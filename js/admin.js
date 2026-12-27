/* Legra Liquidations — Admin panel */
(function () {
const D = window.LegraData;
const ic = (n, s = '') => `<svg class="i" ${s}><use href="#i-${n}"/></svg>`;
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = n => n == null || n === '' ? '—' : '$' + Number(n).toLocaleString('en-US', { maximumFractionDigits: 2 });
const clone = o => JSON.parse(JSON.stringify(o));
const view = $('#view');

const KINDS = [['pallet', 'Pallet'], ['tote', 'Tote'], ['box', 'Box'], ['item', 'Single item'], ['truckload', 'Truckload']];
const KIND = Object.fromEntries(KINDS);
const CONDS = ['', 'New', 'Like New', 'Overstock', 'Open Box', 'Shelf Pulls', 'Customer Returns', 'Mixed', 'As Is'];
const COND_ES = { '': 'Not specified', 'New': 'New', 'Like New': 'Like new', 'Overstock': 'Overstock', 'Open Box': 'Open box', 'Shelf Pulls': 'Shelf pulls', 'Customer Returns': 'Customer returns', 'Mixed': 'Mixed', 'As Is': 'As is' };
const STATUS = [['available', 'Available'], ['reserved', 'On hold'], ['sold', 'Sold'], ['hidden', 'Hidden']];
const ST = Object.fromEntries(STATUS);
const OSTATUS = [['new', 'New'], ['awaiting', 'Awaiting payment'], ['paid', 'Paid'], ['done', 'Completed'], ['cancelled', 'Cancelled']];
const OST = Object.fromEntries(OSTATUS);
const ICONS = ['layers', 'shoe', 'scooter', 'gift', 'sofa', 'kitchen', 'box', 'truck', 'tag', 'star'];

let P = [], S = {}, O = [];
let pFilter = { q: '', st: 'all', sort: 'recent' }, sel = null, oFilter = 'open';
let dirty = false;

/* ---------- ui helpers ---------- */
let tt;
function toast(m, bad) { $('#toastT').textContent = m; const t = $('#toast'); t.classList.toggle('bad', !!bad); t.querySelector('.ic').innerHTML = ic(bad ? 'x' : 'check', 'style="stroke-width:3"'); t.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => t.classList.remove('on'), 2600); }
function dialog({ title, text, ok = 'OK', cancel = 'Cancel', danger = false }) {
  return new Promise(res => {
    $('#dlgBox').innerHTML = `<h3 class="hc">${esc(title)}</h3><p>${esc(text)}</p><div class="row">${cancel ? `<button class="btn b-ghost" data-v="0">${esc(cancel)}</button>` : ''}<button class="btn ${danger ? 'b-red' : 'b-navy'}" data-v="1">${esc(ok)}</button></div>`;
    const w = $('#dlg'); w.classList.add('on');
    const done = v => { w.classList.remove('on'); res(v); };
    $$('#dlgBox [data-v]').forEach(b => b.onclick = () => done(b.dataset.v === '1'));
    w.onclick = e => { if (e.target === w) done(false); };
  });
}
function errMsg(e) { return (e && (e.message || e.error_description)) || 'Something went wrong'; }
function ago(iso) {
  if (!iso) return ''; const s = (Date.now() - new Date(iso)) / 1000;
  if (s < 60) return 'just now'; if (s < 3600) return `${Math.floor(s / 60)} min ago`; if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return new Date(iso).toLocaleDateString('en-US', { day: 'numeric', month: 'short' });
}
const thumb = p => (p.images || [])[0] ? D.img(p.images[0]) : '';
const catName = id => ((S.categories || []).find(c => c.id === id) || {}).name || 'No category';
const stPill = s => `<span class="pill st-${s || 'available'}">${ST[s] || 'Available'}</span>`;
const oPill = s => `<span class="pill os-${s || 'new'}">${OST[s] || 'New'}</span>`;
const setTitle = t => { $('#topTitle').textContent = t; document.title = t + ' — Legra Panel'; };
function setNav(r) { $$('[data-r]').forEach(a => a.classList.toggle('on', a.dataset.r === r)); }
function loading() { view.innerHTML = `<div class="loading"><div class="spin"></div>Loading…</div>`; }
function updBadge() { const n = O.filter(o => (o.status || 'new') === 'new').length; const b = $('#ordBadge'); b.textContent = n; b.classList.toggle('hidden', !n); }

async function reload(what = ['p', 's', 'o']) {
  const jobs = [];
  if (what.includes('p')) jobs.push(D.products({ admin: true }).then(r => P = r));
  if (what.includes('s')) jobs.push(D.settings().then(r => S = r));
  if (what.includes('o')) jobs.push(D.orders().then(r => O = r).catch(() => O = []));
  await Promise.all(jobs); updBadge();
}

/* ---------- router ---------- */
window.addEventListener('beforeunload', e => { if (dirty) { e.preventDefault(); e.returnValue = ''; } });
let lastHash = location.hash;
window.addEventListener('hashchange', async () => {
  if (dirty && !location.hash.startsWith(lastHash.split('?')[0])) {
    const leave = await dialog({ title: 'Unsaved changes', text: 'If you leave now, the changes on this screen will be lost.', ok: 'Leave without saving', cancel: 'Stay', danger: true });
    if (!leave) { history.replaceState(null, '', lastHash); return; }
  }
  dirty = false; route();
});
async function route() {
  lastHash = location.hash || '#/home';
  const [, r0, id] = lastHash.split('/'); const r = (r0 || '').split('?')[0];
  if (r !== 'products') sel = null;
  window.scrollTo(0, 0);
  if (r === 'products') return vProducts();
  if (r === 'product') return vEdit(id);
  if (r === 'orders') return vOrders();
  if (r === 'order') return vOrder(id);
  if (r === 'settings') return vSettings();
  if (r === 'analytics') return vAnalytics();
  return vHome();
}

/* ---------- HOME ---------- */
function vHome() {
  setNav('home'); setTitle('Home');
  const av = P.filter(p => p.status === 'available' || !p.status), sold = P.filter(p => p.status === 'sold'), res = P.filter(p => p.status === 'reserved');
  const val = av.reduce((a, p) => a + (Number(p.price) || 0) * (typeof p.quantity === 'number' ? Math.max(p.quantity, 0) : 1), 0);
  const newO = O.filter(o => (o.status || 'new') === 'new');
  const noPhoto = P.filter(p => p.status !== 'sold' && !(p.images || []).length), noPrice = P.filter(p => p.status === 'available' && (p.price == null || p.price === ''));
  const h = new Date().getHours(), hi = h < 12 ? 'Good morning' : h < 19 ? 'Good afternoon' : 'Good evening';
  view.innerHTML = `
  <div class="hello"><small>${esc(S.store_name || 'Legra Liquidations')}</small><h2 class="hc">${hi}</h2>
    <div class="row"><a href="#/product/new" class="btn b-gold sm">${ic('plus')}Add product</a><button class="btn sm" style="background:rgba(255,255,255,.12);color:#fff" id="shareStore">${ic('copy')}Copy store link</button></div></div>
  ${D.mode === 'demo' ? `<div class="infobox sec">${ic('eye')}<span><b>Demo mode.</b> Explore freely: changes you make here stay in this browser and don’t affect the live store yet.</span></div>` : ''}
  <div class="stats">
    <a class="stat" href="#/products?st=available"><span class="ic" style="background:#e3f6ee;color:#0b7a50">${ic('box')}</span><b>${av.length}</b><span>Available</span></a>
    <a class="stat" href="#/orders"><span class="ic" style="background:#fde8ea;color:#b41822">${ic('receipt')}</span><b>${newO.length}</b><span>New orders</span></a>
    <a class="stat" href="#/products?st=reserved"><span class="ic" style="background:#fff3d6;color:#8a5a00">${ic('clock')}</span><b>${res.length}</b><span>On hold</span></a>
    <a class="stat" href="#/products?st=sold"><span class="ic" style="background:#eceff5;color:#5b6782">${ic('check')}</span><b>${sold.length}</b><span>Sold</span></a>
  </div>
  <a class="card sec wk" href="#/analytics" id="wk"><div class="ch-h"><h3>${ic('trend')}Last 7 days</h3><span class="lnk">Analytics ${ic('chev')}</span></div><div class="wk-b"><div class="loading" style="padding:18px"><div class="spin"></div></div></div></a>
  <div class="card sec row"><span class="ic" style="width:42px;height:42px;border-radius:12px;background:var(--mist);display:grid;place-items:center;font-size:20px;color:var(--navy)">${ic('dollar')}</span><div class="sp"><div class="sub" style="font-weight:700;font-size:13px">Value of available inventory</div><div class="hc" style="font-size:30px;color:var(--ink)">${money(val)}</div></div></div>
  ${noPhoto.length || noPrice.length ? `<div class="sec-t"><h3>${ic('alert')}Needs attention</h3></div><div class="plist">${[...noPhoto.map(p => [p, 'No photos']), ...noPrice.map(p => [p, 'No price (shows as "Price on request")'])].map(([p, w]) => rowHTML(p, w)).join('')}</div>` : ''}
  <div class="sec-t"><h3>${ic('receipt')}Latest orders</h3><a href="#/orders">See all ${ic('chev')}</a></div>
  <div class="plist" style="grid-template-columns:1fr">${O.slice(0, 3).map(orderRow).join('') || `<div class="card empty" style="padding:24px">${ic('receipt')}No orders yet. They show up here when a customer sends their cart.</div>`}</div>
  <div class="sec-t"><h3>${ic('box')}Latest products</h3><a href="#/products">See all ${ic('chev')}</a></div>
  <div class="plist">${[...P].sort((a, b) => String(b.updated_at || b.created_at || '').localeCompare(String(a.updated_at || a.created_at || ''))).slice(0, 4).map(p => rowHTML(p)).join('')}</div>`;
  $('#shareStore').onclick = async () => { const u = new URL('../', location.href).href; try { await navigator.clipboard.writeText(u); toast('Link copied'); } catch (e) { toast(u); } };
  if ($('#expBtn')) { $('#expBtn').onclick = exportData; $('#rstBtn').onclick = resetDemo; }
  bindRows();
  loadEvents().then(() => {
    VW = viewsBy(30); const st = stats(7), a = st.a, el = $('#wk .wk-b'); if (!el) return;
    const mx = Math.max(1, ...st.daysArr.map(d => d.v));
    el.innerHTML = `<div class="wk-n"><div><b>${nf(a.visit)}</b><span>visits ${delta(a.visit, st.b.visit)}</span></div><div><b>${nf(a.view)}</b><span>product views</span></div><div><b>${nf(a.order)}</b><span>orders</span></div></div><div class="spark">${st.daysArr.map(d => `<span title="${nf(d.v)}"><em><i style="height:${Math.max(4, d.v / mx * 100)}%"></i></em><small>${DOW[d.d.getDay()][0]}</small></span>`).join('')}</div>${evSample ? '<p class="hint" style="margin:8px 0 0">Sample data</p>' : ''}`;
  });
}

/* ---------- PRODUCTS ---------- */
let VW = {};
function rowHTML(p, warn) {
  const t = thumb(p), sold = p.status === 'sold', hid = p.status === 'hidden', on = sel && sel.has(p.id), vw = VW[p.id] || 0;
  return `<div class="pi ${sel ? 'selmode' : ''} ${on ? 'picked' : ''} ${sold ? 'is-sold' : ''}" data-edit="${esc(p.id)}">
    ${sel ? `<span class="ck">${ic('check')}</span>` : ''}
    <div class="thw">${t ? `<img class="th" src="${t}" alt="" loading="lazy">` : `<div class="th empty">${ic('image')}</div>`}${sold ? '<span class="sold-tag">Sold</span>' : ''}</div>
    <div class="mid"><h4>${esc(p.title || 'Untitled')}</h4><div class="meta">${esc(catName(p.category))}${typeof p.quantity === 'number' ? ' · ' + p.quantity + ' available' : ''}${vw ? ` · <span class="vw">${ic('eye')}${nf(vw)}</span>` : ''}</div>
      <div class="bot"><span class="pr">${p.price == null || p.price === '' ? 'Ask for price' : (p.price_from ? 'From ' : '') + money(p.price)}</span>${stPill(p.status)}${p.hot ? `<span class="pill" style="background:#fde8ea;color:#b41822">${ic('flame')}Hot</span>` : ''}${warn ? `<span class="pill" style="background:#fff3d6;color:#8a5a00">${esc(warn)}</span>` : ''}</div></div>
    ${sel ? '' : `<div class="qa"><button class="qbtn ${sold ? 'on' : ''}" data-sold="${esc(p.id)}" aria-label="${sold ? 'Mark as available' : 'Mark as sold'}" title="${sold ? 'Mark as available' : 'Mark as sold'}">${ic(sold ? 'refresh' : 'check')}</button><button class="qbtn del" data-del="${esc(p.id)}" aria-label="Delete" title="Delete">${ic('trash')}</button></div>`}
  </div>`;
}
async function setStatus(ids, status) {
  for (const id of ids) { const p = P.find(x => x.id === id); if (!p) continue; await D.saveProduct(Object.assign(clone(p), { status, quantity: status === 'available' && p.quantity === 0 ? 1 : p.quantity })); }
  await reload(['p']);
}
async function delProducts(ids) {
  const n = ids.length, one = n === 1 ? P.find(x => x.id === ids[0]) : null;
  if (!await dialog({ title: n === 1 ? 'Delete product' : `Delete ${n} products`, text: n === 1 ? `"${one ? one.title : ''}" will be removed from the store. This can’t be undone.` : 'They will be removed from the store. This can’t be undone.', ok: 'Delete', danger: true })) return false;
  try { for (const id of ids) await D.deleteProduct(id); await reload(['p']); toast(n === 1 ? 'Product deleted' : n + ' products deleted'); return true; }
  catch (er) { toast(errMsg(er), true); return false; }
}
function bindRows() {
  $$('[data-edit]').forEach(el => el.onclick = e => {
    if (e.target.closest('[data-sold],[data-del]')) return;
    if (sel) { const id = el.dataset.edit; sel.has(id) ? sel.delete(id) : sel.add(id); el.classList.toggle('picked'); updSel(); return; }
    location.hash = '#/product/' + encodeURIComponent(el.dataset.edit);
  });
  $$('[data-sold]').forEach(b => b.onclick = async e => {
    e.stopPropagation(); const p = P.find(x => x.id === b.dataset.sold); if (!p) return;
    const toSold = p.status !== 'sold';
    try { await setStatus([p.id], toSold ? 'sold' : 'available'); route(); toast(toSold ? 'Marked as sold' : 'Available again'); }
    catch (er) { toast(errMsg(er), true); }
  });
  $$('[data-del]').forEach(b => b.onclick = async e => { e.stopPropagation(); if (await delProducts([b.dataset.del])) route(); });
}
function updSel() {
  const bar = $('#selbar'); if (!bar) return;
  const n = sel ? sel.size : 0; $('#selN').textContent = n ? `${n} selected` : 'Tap products to select them';
  $$('#selbar [data-bulk]').forEach(b => b.disabled = !n);
}
function vProducts() {
  setNav('products'); setTitle('Products');
  const qs = new URLSearchParams(location.hash.split('?')[1] || ''); if (qs.get('st')) pFilter.st = qs.get('st'); if (qs.get('sort')) pFilter.sort = qs.get('sort');
  const counts = { all: P.length }; STATUS.forEach(([k]) => counts[k] = P.filter(p => (p.status || 'available') === k).length);
  view.innerHTML = `
  <div class="row" style="margin-bottom:4px"><h1 class="h1 hc sp">Products</h1>
    <button class="btn b-ghost sm" id="selTog">${ic(sel ? 'x' : 'list')}${sel ? 'Done' : 'Select'}</button>
    <a href="#/product/new" class="btn b-red sm only-wide">${ic('plus')}New</a></div>
  <div class="ptools"><label class="search">${ic('search')}<input id="pq" placeholder="Search by name or category" value="${esc(pFilter.q)}"></label>
    <label class="sortsel">${ic('filter')}<select id="psort" aria-label="Sort">${[['recent', 'Newest'], ['views', 'Most viewed'], ['price_d', 'Price: high to low'], ['price_a', 'Price: low to high'], ['name', 'Name']].map(([v, l]) => `<option value="${v}" ${pFilter.sort === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label></div>
  <div class="chips">${[['all', 'All'], ...STATUS].map(([k, l]) => `<button class="chip ${pFilter.st === k ? 'on' : ''}" data-st="${k}">${l}<span class="n">${counts[k] || 0}</span></button>`).join('')}</div>
  ${pFilter.st === 'sold' && counts.sold && !sel ? `<div class="infobox sec">${ic('alert')}<span class="sp">Sold products stay in the store with a "Sold out" label. Delete them if you no longer want them to show.</span><button class="btn sm b-red" id="delSold">${ic('trash')}Delete sold (${counts.sold})</button></div>` : ''}
  <div class="plist" id="plist"></div>
  ${sel ? `<div class="selbar" id="selbar"><span id="selN" class="sp"></span><button class="btn sm b-ghost" data-bulk="all">${ic('check')}All</button><button class="btn sm b-navy" data-bulk="sold" disabled>${ic('check')}Sold</button><button class="btn sm b-ghost" data-bulk="hidden" disabled>${ic('eyeoff')}Hide</button><button class="btn sm b-red" data-bulk="del" disabled>${ic('trash')}Delete</button></div>` : ''}`;
  let shown = [];
  const draw = () => {
    const q = pFilter.q.toLowerCase();
    shown = P.filter(p => (pFilter.st === 'all' || (p.status || 'available') === pFilter.st) && [p.title, p.description, catName(p.category), KIND[p.kind]].join(' ').toLowerCase().includes(q));
    const pr = p => p.price == null || p.price === '' ? -1 : Number(p.price);
    const s = pFilter.sort;
    if (s === 'views') shown.sort((a, b) => (VW[b.id] || 0) - (VW[a.id] || 0));
    else if (s === 'price_d') shown.sort((a, b) => pr(b) - pr(a));
    else if (s === 'price_a') shown.sort((a, b) => (pr(a) < 0 ? 1e9 : pr(a)) - (pr(b) < 0 ? 1e9 : pr(b)));
    else if (s === 'name') shown.sort((a, b) => String(a.title).localeCompare(String(b.title)));
    else shown.sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')));
    $('#plist').innerHTML = shown.map(p => rowHTML(p)).join('') || `<div class="card empty">${ic('box')}No products here.</div>`;
    bindRows(); updSel();
  };
  $('#pq').oninput = e => { pFilter.q = e.target.value; draw(); };
  $('#psort').onchange = e => { pFilter.sort = e.target.value; draw(); };
  $$('[data-st]').forEach(b => b.onclick = () => { pFilter.st = b.dataset.st; history.replaceState(null, '', '#/products'); vProducts(); });
  $('#selTog').onclick = () => { sel = sel ? null : new Set(); vProducts(); };
  if ($('#delSold')) $('#delSold').onclick = async () => { if (await delProducts(P.filter(p => p.status === 'sold').map(p => p.id))) vProducts(); };
  $$('#selbar [data-bulk]').forEach(b => b.onclick = async () => {
    const k = b.dataset.bulk;
    if (k === 'all') { const all = shown.every(p => sel.has(p.id)); shown.forEach(p => all ? sel.delete(p.id) : sel.add(p.id)); draw(); return; }
    const ids = [...sel]; if (!ids.length) return;
    try {
      if (k === 'del') { if (!await delProducts(ids)) return; }
      else { await setStatus(ids, k); toast(k === 'sold' ? `${ids.length} marked as sold` : `${ids.length} hidden from the store`); }
      sel = null; vProducts();
    } catch (er) { toast(errMsg(er), true); }
  });
  draw();
  if (!EV) loadEvents().then(() => { VW = viewsBy(30); if (location.hash.startsWith('#/products')) draw(); });
}
function leaveSel() { sel = null; }

function blankProduct() {
  return { id: '', title: '', category: (S.categories || [])[0]?.id || '', kind: 'pallet', condition: '', price: '', price_from: false, msrp: null, units_label: '', quantity: 1, status: 'available', hot: false, featured: false, description: '', manifest: [], images: [], sort: 50 };
}
let xlsxReady = null;
function loadXLSX() { return xlsxReady || (xlsxReady = new Promise((res, rej) => { if (window.XLSX) return res(); const s = document.createElement('script'); s.src = D.BASE + 'js/vendor/xlsx.full.min.js'; s.onload = res; s.onerror = () => rej(new Error('Couldn’t load the Excel reader')); document.head.appendChild(s); })); }
async function parseSheet(file) {
  await loadXLSX();
  const wb = XLSX.read(await file.arrayBuffer(), { type: 'array' });
  const grid = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: '', raw: true });
  const norm = v => String(v).toLowerCase().replace(/[^a-z0-9 ]/g, ' ').trim();
  const find = (row, keys) => row.findIndex(c => keys.some(k => norm(c).includes(k)));
  let h = -1, ci = -1, cq = -1, cp = -1, ct = -1;
  for (let r = 0; r < Math.min(grid.length, 15); r++) {
    const row = grid[r]; ci = find(row, ['description', 'item', 'product', 'title', 'name', 'producto']);
    if (ci >= 0) { h = r; cq = find(row, ['qty', 'quantity', 'units', 'cant', 'count']); cp = find(row, ['unit retail', 'retail', 'msrp', 'unit price', 'price', 'precio']); ct = find(row, ['ext', 'total']); if (ct === cp) ct = -1; break; }
  }
  const n = v => { const x = Number(String(v).replace(/[^\d.\-]/g, '')); return isFinite(x) && String(v).trim() !== '' ? x : null; };
  if (h < 0) { ci = 0; cq = 1; cp = 2; }
  return grid.slice(h + 1).map(r => {
    const item = String(r[ci] ?? '').trim(); if (!item) return null;
    const qty = cq >= 0 ? n(r[cq]) : null; let msrp = cp >= 0 ? n(r[cp]) : null;
    if (msrp == null && ct >= 0 && n(r[ct]) != null) msrp = qty ? Math.round(n(r[ct]) / qty * 100) / 100 : n(r[ct]);
    return { item, qty, msrp };
  }).filter(Boolean).filter(m => !/^(total|subtotal|grand total)/i.test(m.item));
}
function vEdit(id) {
  const isNew = !id || id === 'new';
  const src = isNew ? blankProduct() : P.find(p => p.id === decodeURIComponent(id));
  if (!src) { view.innerHTML = `<div class="card empty">${ic('alert')}This product no longer exists.<br><a class="btn b-navy sm" href="#/products" style="margin-top:12px">Back</a></div>`; return; }
  setNav('products'); setTitle(isNew ? 'New product' : 'Edit product');
  const p = clone(src); let ask = !isNew && (p.price == null || p.price === '');
  p.manifest = (p.manifest || []).map(m => Array.isArray(m) ? { item: m[0], qty: m[1], msrp: m[2] } : m);
  const cats = S.categories || [];
  view.innerHTML = `
  <div class="fhead"><a class="qbtn" href="#/products" aria-label="Back">${ic('chevl')}</a><h2 class="hc">${isNew ? 'New product' : esc(p.title)}</h2>${!isNew ? `<a class="qbtn" href="../#p=${encodeURIComponent(p.id)}" target="_blank" rel="noopener" aria-label="View in store">${ic('ext')}</a>` : ''}</div>
  <div class="two">
  <div>
    <div class="fgrp"><h3>${ic('image')}Photos</h3><p class="help">The first photo is the cover. Use the arrows to change the order.</p><div class="photos" id="photos"></div></div>
    <div class="fgrp"><h3>${ic('edit')}Details</h3>
      <div class="fld"><label>Title</label><input class="in" id="fTitle" maxlength="90" value="${esc(p.title)}" placeholder="e.g. Mixed General Merchandise Pallet"></div>
      <div class="fld"><label>Description</label><textarea class="in" id="fDesc" placeholder="What’s included, condition, brands, sizes">${esc(p.description)}</textarea></div>
      <div class="g2"><div class="fld"><label>Category</label><select class="in" id="fCat">${cats.map(c => `<option value="${esc(c.id)}" ${c.id === p.category ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></div>
      <div class="fld"><label>Condition</label><select class="in" id="fCond">${CONDS.map(c => `<option value="${esc(c)}" ${c === (p.condition || '') ? 'selected' : ''}>${COND_ES[c]}</option>`).join('')}</select></div></div>
      <div class="fld"><label>Type</label><div class="seg" id="fKind">${KINDS.map(([k, l]) => `<button type="button" data-v="${k}" class="${p.kind === k ? 'on' : ''}">${l}</button>`).join('')}</div></div>
    </div>
    <div class="fgrp"><h3>${ic('list')}What’s in the lot <span class="sub" style="font-size:13px;font-weight:600">(optional)</span></h3>
      <p class="help">Upload the manifest (Excel, CSV or PDF). Excel and CSV files are read automatically and show as a table in the store. Customers can view or download a PDF. You can also type or paste rows.</p>
      <div class="mfile" id="mfile"></div>
      <div class="rep-head"><span>Product</span><span>Qty</span><span>Retail $</span><span></span></div>
      <div class="rep" id="man"></div>
      <div class="row add-row"><button type="button" class="btn b-ghost sm" id="manAdd">${ic('plus')}Add row</button><button type="button" class="btn b-ghost sm" id="manPaste">${ic('copy')}Paste from Excel</button></div>
    </div>
  </div>
  <div>
    <div class="fgrp"><h3>${ic('dollar')}Price</h3>
      <div class="fld"><label>Selling price</label><div class="money"><input class="in" id="fPrice" type="number" inputmode="decimal" min="0" step="1" value="${ask ? '' : esc(p.price)}" ${ask ? 'disabled' : ''}></div></div>
      <label class="tg"><span class="tx"><b>Ask for price</b><small>Hides the price. Customers ask on WhatsApp.</small></span><input type="checkbox" id="fAsk" ${ask ? 'checked' : ''}><i></i></label>
      <label class="tg"><span class="tx"><b>Show "from"</b><small>For prices that start at an amount, like totes.</small></span><input type="checkbox" id="fFrom" ${p.price_from ? 'checked' : ''}><i></i></label>
      <div class="fld" style="margin-top:12px"><label>Retail value / MSRP <i>(optional, shows the % off)</i></label><div class="money"><input class="in" id="fMsrp" type="number" inputmode="decimal" min="0" step="1" value="${p.msrp ?? ''}"></div></div>
      <div class="fld" style="margin-top:12px"><label>Online payment link <i>(optional, Stripe Payment Link)</i></label><input class="in" id="fPay" type="url" value="${esc(p.pay_link || '')}" placeholder="https://buy.stripe.com/..."></div>
    </div>
    <div class="fgrp"><h3>${ic('box')}Inventory</h3>
      <div class="fld"><label>Status</label><div class="seg status" id="fStatus">${STATUS.map(([k, l]) => `<button type="button" data-v="${k}" class="${(p.status || 'available') === k ? 'on' : ''}">${l}</button>`).join('')}</div></div>
      <div class="g2"><div class="fld"><label>Contents</label><input class="in" id="fUnits" value="${esc(p.units_label)}" placeholder="Full pallet, 1 tote…"></div>
      <div class="fld"><label>Quantity <i>(blank = don’t show)</i></label><input class="in" id="fQty" type="number" inputmode="numeric" min="0" value="${p.quantity ?? ''}"></div></div>
    </div>
    <div class="fgrp"><h3>${ic('star')}Highlight</h3>
      <label class="tg"><span class="tx"><b>"Hot" label</b><small>Shows a red label on the product.</small></span><input type="checkbox" id="fHot" ${p.hot ? 'checked' : ''}><i></i></label>
      <label class="tg"><span class="tx"><b>Featured</b><small>Shows first in the store.</small></span><input type="checkbox" id="fFeat" ${p.featured ? 'checked' : ''}><i></i></label>
      <div class="fld" style="margin-top:12px"><label>Position <i>(lower number = higher up)</i></label><input class="in" id="fSort" type="number" inputmode="numeric" value="${p.sort ?? 50}"></div>
    </div>
    ${!isNew ? `<div class="fgrp"><h3>${ic('gear')}More actions</h3><div class="row" style="flex-wrap:wrap"><button type="button" class="btn b-ghost sm" id="dupBtn">${ic('copy')}Duplicate</button><button type="button" class="btn b-danger sm" id="delBtn">${ic('trash')}Delete</button></div></div>` : ''}
  </div></div>
  <div class="savebar"><button class="btn b-navy" id="saveBtn">${ic('check')}Save</button></div>`;

  const mark = () => { dirty = true; };
  $$('#view .in').forEach(el => el.addEventListener('input', mark));
  $$('#view .tg input').forEach(el => el.addEventListener('change', mark));
  const seg = (sel, key) => $$(sel + ' button').forEach(b => b.onclick = () => { $$(sel + ' button').forEach(x => x.classList.remove('on')); b.classList.add('on'); p[key] = b.dataset.v; mark(); if (key === 'kind' && !$('#fUnits').value) $('#fUnits').placeholder = { pallet: 'Full pallet', tote: '1 tote', box: '1 box', item: '1 unit', truckload: '26 pallets' }[p.kind]; });
  seg('#fKind', 'kind'); seg('#fStatus', 'status');
  $('#fAsk').onchange = e => { ask = e.target.checked; $('#fPrice').disabled = ask; if (ask) $('#fPrice').value = ''; mark(); };

  /* photos */
  const drawPhotos = (busy = 0) => {
    $('#photos').innerHTML = p.images.map((u, i) => `<div class="ph"><img src="${D.img(u)}" alt="">${i === 0 ? '<span class="cover">Cover</span>' : ''}
      <div class="acts"><button type="button" data-mv="${i}" data-d="-1" aria-label="Move left" ${i === 0 ? 'style="visibility:hidden"' : ''}>${ic('chevl')}</button><button type="button" class="del" data-del="${i}" aria-label="Remove photo">${ic('trash')}</button><button type="button" data-mv="${i}" data-d="1" aria-label="Move right" ${i === p.images.length - 1 ? 'style="visibility:hidden"' : ''}>${ic('chev')}</button></div></div>`).join('')
      + Array.from({ length: busy }, () => '<div class="ph busy"></div>').join('')
      + `<label class="addph">${ic('upload')}Add photos<input type="file" accept="image/*" multiple id="phIn"></label>`;
    $$('[data-mv]').forEach(b => b.onclick = () => { const i = +b.dataset.mv, j = i + +b.dataset.d; [p.images[i], p.images[j]] = [p.images[j], p.images[i]]; mark(); drawPhotos(); });
    $$('[data-del]').forEach(b => b.onclick = () => { p.images.splice(+b.dataset.del, 1); mark(); drawPhotos(); });
    $('#phIn').onchange = async e => {
      const files = [...e.target.files]; if (!files.length) return;
      if (!p.id) p.id = D.uid($('#fTitle').value || 'product');
      let left = files.length; drawPhotos(left);
      for (const f of files) {
        try { const url = await D.uploadImage(f, p.id); p.images.push(url); mark(); }
        catch (er) { toast('Couldn’t upload a photo: ' + errMsg(er), true); }
        left--; drawPhotos(left);
      }
    };
  };
  drawPhotos();

  /* manifest */
  const drawMan = () => {
    $('#man').innerHTML = p.manifest.map((m, i) => `<div class="rep-row"><input class="in" data-m="${i}" data-k="item" value="${esc(m.item)}" placeholder="Product"><input class="in" data-m="${i}" data-k="qty" type="number" inputmode="numeric" value="${esc(m.qty ?? '')}"><input class="in" data-m="${i}" data-k="msrp" type="number" inputmode="decimal" value="${esc(m.msrp ?? '')}"><button type="button" class="qbtn" data-mdel="${i}" aria-label="Remove row" style="color:var(--red)">${ic('trash')}</button></div>`).join('');
    $$('[data-m]').forEach(el => el.oninput = () => { const m = p.manifest[+el.dataset.m]; m[el.dataset.k] = el.dataset.k === 'item' ? el.value : (el.value === '' ? null : Number(el.value)); mark(); });
    $$('[data-mdel]').forEach(b => b.onclick = () => { p.manifest.splice(+b.dataset.mdel, 1); mark(); drawMan(); });
  };
  drawMan();
  $('#manAdd').onclick = () => { p.manifest.push({ item: '', qty: 1, msrp: null }); mark(); drawMan(); $$('#man [data-k="item"]').pop()?.focus(); };
  $('#manPaste').onclick = async () => {
    let txt = '';
    try { txt = await navigator.clipboard.readText(); } catch (e) { txt = prompt('Paste the rows copied from Excel (product, quantity, retail price):') || ''; }
    const rows = txt.split(/\r?\n/).map(l => l.split(/\t|;|,(?=\s*\d)/).map(s => s.trim())).filter(r => r[0]);
    if (!rows.length) { toast('No rows found to paste', true); return; }
    rows.forEach(r => p.manifest.push({ item: r[0], qty: r[1] ? Number(String(r[1]).replace(/[^\d.]/g, '')) || null : null, msrp: r[2] ? Number(String(r[2]).replace(/[^\d.]/g, '')) || null : null }));
    mark(); drawMan(); toast(rows.length + ' rows added');
  };

  /* manifest file (Excel / CSV / PDF) */
  const drawMFile = (busy) => {
    const f = p.manifest_file;
    $('#mfile').innerHTML = busy ? `<div class="mf-row"><div class="spin" style="width:22px;height:22px;border-width:3px;margin:0"></div><span class="sp">Reading file…</span></div>`
      : f ? `<div class="mf-row"><span class="mf-ic">${ic('list')}</span><span class="sp"><b>${esc(p.manifest_file_name || 'Manifest')}</b><small>${p.manifest.length ? p.manifest.length + ' rows in the table' : 'Shown as a file to view or download'}</small></span><button type="button" class="qbtn" id="mfDel" aria-label="Remove file" style="color:var(--red)">${ic('trash')}</button></div>`
      : `<label class="addph mf-add">${ic('upload')}Upload manifest (Excel, CSV or PDF)<input type="file" id="mfIn" accept=".csv,.xlsx,.xls,.pdf,text/csv,application/pdf,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"></label>`;
    if ($('#mfDel')) $('#mfDel').onclick = async () => { const keep = p.manifest.length && await dialog({ title: 'Remove file', text: 'Do you also want to delete the rows in the table?', ok: 'Delete rows too', cancel: 'File only' }); p.manifest_file = null; p.manifest_file_name = null; if (keep) p.manifest = []; mark(); drawMFile(); drawMan(); };
    if ($('#mfIn')) $('#mfIn').onchange = async e => {
      const file = e.target.files[0]; if (!file) return;
      if (!p.id) p.id = D.uid($('#fTitle').value || 'product');
      drawMFile(true);
      try {
        if (/\.(csv|xlsx|xls)$/i.test(file.name)) {
          const rows = await parseSheet(file);
          if (!rows.length) throw new Error('No product rows found in the file');
          if (p.manifest.length && !await dialog({ title: 'Replace table', text: `The file has ${rows.length} rows. Replace the current ones?`, ok: 'Replace', cancel: 'Add to the end' })) p.manifest.push(...rows); else p.manifest = rows;
          toast(rows.length + ' rows read from the manifest');
        }
        p.manifest_file = await D.uploadFile(file, p.id); p.manifest_file_name = file.name; mark();
      } catch (er) { toast(errMsg(er), true); }
      drawMFile(); drawMan();
    };
  };
  drawMFile();

  /* save */
  $('#saveBtn').onclick = async () => {
    const title = $('#fTitle').value.trim();
    $('#fTitle').classList.toggle('err', !title);
    const price = $('#fPrice').value;
    $('#fPrice').classList.toggle('err', !ask && price === '');
    if (!title) { toast('Add a title for the product', true); $('#fTitle').focus(); return; }
    if (!ask && price === '') { toast('Enter a price or turn on "Ask for price"', true); $('#fPrice').focus(); return; }
    Object.assign(p, {
      title, description: $('#fDesc').value.trim(), category: $('#fCat').value, condition: $('#fCond').value,
      price: ask ? null : Number(price), price_from: $('#fFrom').checked, msrp: $('#fMsrp').value === '' ? null : Number($('#fMsrp').value),
      units_label: $('#fUnits').value.trim(), quantity: $('#fQty').value === '' ? null : Math.max(0, parseInt($('#fQty').value, 10)),
      hot: $('#fHot').checked, featured: $('#fFeat').checked, sort: $('#fSort').value === '' ? 50 : Number($('#fSort').value),
      manifest: p.manifest.filter(m => m.item && String(m.item).trim()), pay_link: $('#fPay').value.trim() || null
    });
    if (p.quantity === 0 && p.status === 'available') p.status = 'sold';
    const btn = $('#saveBtn'); btn.disabled = true; btn.innerHTML = ic('refresh') + 'Saving…';
    try {
      const saved = await D.saveProduct(p); dirty = false; await reload(['p']);
      toast(isNew ? 'Product published' : 'Changes saved');
      location.hash = '#/products'; if (!isNew) setTimeout(() => { const el = document.querySelector(`[data-edit="${CSS.escape(saved.id)}"]`); el && el.scrollIntoView({ block: 'center' }); }, 50);
    } catch (er) { toast(errMsg(er), true); btn.disabled = false; btn.innerHTML = ic('check') + 'Save'; }
  };
  if ($('#dupBtn')) $('#dupBtn').onclick = async () => {
    const c = clone(src); delete c.id; delete c.created_at; c.title = src.title + ' (copy)'; c.status = 'hidden';
    try { const n = await D.saveProduct(c); await reload(['p']); dirty = false; toast('Copy created (hidden)'); location.hash = '#/product/' + encodeURIComponent(n.id); } catch (er) { toast(errMsg(er), true); }
  };
  if ($('#delBtn')) $('#delBtn').onclick = async () => {
    if (!await dialog({ title: 'Delete product', text: `"${src.title}" will be deleted from the store. This can’t be undone. If it was sold, mark it as Sold instead.`, ok: 'Delete', danger: true })) return;
    try { await D.deleteProduct(src.id); dirty = false; await reload(['p']); toast('Product deleted'); location.hash = '#/products'; } catch (er) { toast(errMsg(er), true); }
  };
}

/* ---------- ORDERS ---------- */
function orderRow(o) {
  const items = o.items || [];
  return `<div class="oi" data-order="${esc(o.id)}"><div class="row"><b class="sp">${esc(o.customer_name || 'Customer')}</b>${oPill(o.status)}</div>
    <div class="its">${items.map(i => `${i.qty}× ${esc(i.title)}`).join(', ')}</div>
    <div class="row"><span class="tot">${money(o.subtotal)}</span><span class="sp"></span><span class="sub">${o.payment === 'card' ? (o.status === 'paid' || o.status === 'done' ? 'Paid by card · ' : 'Card checkout · ') : ''}${o.fulfillment === 'delivery' ? 'Delivery' : 'Pickup'} · ${ago(o.created_at)}</span></div></div>`;
}
function vOrders() {
  setNav('orders'); setTitle('Orders');
  const F = [['open', 'Open', o => !['done', 'cancelled'].includes(o.status)], ...OSTATUS.map(([k, l]) => [k, l, o => (o.status || 'new') === k]), ['all', 'Todos', () => true]];
  const cur = F.find(f => f[0] === oFilter) || F[0];
  view.innerHTML = `<div class="row"><h1 class="h1 hc sp">Orders</h1><button class="qbtn" id="oRef" aria-label="Refresh">${ic('refresh')}</button></div>
  <p class="sub">Orders show up here when a customer sends their cart on WhatsApp or pays by card in the store.</p>
  <div class="chips">${F.map(([k, l, fn]) => `<button class="chip ${oFilter === k ? 'on' : ''}" data-of="${k}">${l}<span class="n">${O.filter(fn).length}</span></button>`).join('')}</div>
  <div class="plist" style="grid-template-columns:1fr">${O.filter(cur[2]).map(orderRow).join('') || `<div class="card empty">${ic('receipt')}No orders in this view.</div>`}</div>`;
  $$('[data-of]').forEach(b => b.onclick = () => { oFilter = b.dataset.of; vOrders(); });
  $$('[data-order]').forEach(el => el.onclick = () => location.hash = '#/order/' + encodeURIComponent(el.dataset.order));
  $('#oRef').onclick = async () => { loading(); await reload(['o']); vOrders(); };
}
function vOrder(id) {
  const o = O.find(x => x.id === decodeURIComponent(id));
  setNav('orders'); setTitle('Order');
  if (!o) { view.innerHTML = `<div class="card empty">${ic('alert')}This order wasn’t found.<br><a class="btn b-navy sm" href="#/orders" style="margin-top:12px">Back</a></div>`; return; }
  const phone = String(o.phone || '').replace(/\D/g, ''), waNum = phone.length === 10 ? '1' + phone : phone;
  view.innerHTML = `
  <div class="fhead"><a class="qbtn" href="#/orders" aria-label="Back">${ic('chevl')}</a><h2 class="hc">${esc(o.customer_name || 'Order')}</h2>${oPill(o.status)}</div>
  <div class="two"><div>
  <div class="fgrp"><h3>${ic('user')}Customer</h3><div class="kvs">
    <div><span>Name</span><b>${esc(o.customer_name || '—')}</b></div><div><span>Phone</span><b>${esc(o.phone || '—')}</b></div>
    <div><span>Fulfillment</span><b>${o.fulfillment === 'delivery' ? 'Delivery' + (o.zip ? ' · ZIP ' + esc(o.zip) : '') : 'Warehouse pickup'}</b></div>
    <div><span>Date</span><b>${o.created_at ? new Date(o.created_at).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' }) : '—'}</b></div>
    <div><span>Payment</span><b>${o.payment === 'card' ? (o.paid_at ? `Card (Stripe) · ${money(o.amount_paid)} on ${new Date(o.paid_at).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' })}` : o.status === 'cancelled' ? 'Card checkout not completed' : 'Card checkout in progress') : 'Arranged on WhatsApp'}</b></div>
    ${o.email ? `<div><span>Email</span><b>${esc(o.email)}</b></div>` : ''}
    ${o.note ? `<div><span>Note</span><b style="font-weight:500">${esc(o.note)}</b></div>` : ''}</div>
    ${waNum ? `<div class="row" style="margin-top:14px"><a class="btn b-green sm sp" href="https://wa.me/${waNum}" target="_blank" rel="noopener">${ic('wa')}WhatsApp</a><a class="btn b-ghost sm sp" href="tel:${esc(o.phone)}">${ic('phone')}Call</a></div>` : ''}</div>
  <div class="fgrp"><h3>${ic('box')}Products</h3>${(o.items || []).map(i => { const p = P.find(x => x.id === i.id); return `<div class="oitem">${p && thumb(p) ? `<img src="${thumb(p)}" alt="">` : `<img alt="">`}<span class="t">${i.qty}× ${esc(i.title)}${p ? `<br><small class="sub">${ST[p.status] || ''}</small>` : '<br><small class="sub">Product deleted</small>'}</span><b>${money(i.price * i.qty)}</b></div>`; }).join('')}
    <div class="row" style="margin-top:12px"><span class="sub sp" style="font-weight:700">Total</span><span class="hc" style="font-size:26px">${money(o.subtotal)}</span></div></div>
  </div><div>
  <div class="fgrp"><h3>${ic('check')}Order status</h3><div class="seg" id="oSt">${OSTATUS.map(([k, l]) => `<button type="button" data-v="${k}" class="${(o.status || 'new') === k ? 'on' : ''}">${l}</button>`).join('')}</div>
    <p class="help" style="margin:12px 0 0;font-size:13px;color:var(--muted)">When you choose <b>Paid</b> or <b>Completed</b>, you’ll be asked whether to mark the products as sold.</p></div>
  <div class="fgrp"><h3>${ic('gear')}Actions</h3><div class="row" style="flex-wrap:wrap"><button class="btn b-ghost sm" id="markSold">${ic('check')}Mark products as sold</button><button class="btn b-danger sm" id="oDel">${ic('trash')}Delete order</button></div></div>
  </div></div>`;
  const sellItems = async () => {
    for (const i of (o.items || [])) {
      const p = P.find(x => x.id === i.id); if (!p) continue;
      const c = clone(p);
      if (typeof c.quantity === 'number') { c.quantity = Math.max(0, c.quantity - (i.qty || 1)); if (c.quantity === 0) c.status = 'sold'; } else c.status = 'sold';
      await D.saveProduct(c);
    }
    await reload(['p']); toast('Inventory updated');
  };
  $$('#oSt button').forEach(b => b.onclick = async () => {
    try {
      await D.updateOrder(o.id, { status: b.dataset.v }); await reload(['o']);
      if (['paid', 'done'].includes(b.dataset.v) && !['paid', 'done'].includes(o.status) && await dialog({ title: 'Update inventory?', text: 'Mark the products in this order as sold, or subtract the quantity.', ok: 'Yes, update', cancel: 'Not now' })) await sellItems();
      toast('Order: ' + OST[b.dataset.v]); vOrder(id);
    } catch (er) { toast(errMsg(er), true); }
  });
  $('#markSold').onclick = async () => { try { await sellItems(); vOrder(id); } catch (er) { toast(errMsg(er), true); } };
  $('#oDel').onclick = async () => { if (!await dialog({ title: 'Delete order', text: 'This order will be deleted from the panel. This can’t be undone.', ok: 'Delete', danger: true })) return; try { await D.deleteOrder(o.id); await reload(['o']); toast('Order deleted'); location.hash = '#/orders'; } catch (er) { toast(errMsg(er), true); } };
}

/* ---------- SETTINGS ---------- */
function vSettings() {
  setNav('settings'); setTitle('Settings');
  const s = clone(S); s.shows = s.shows || []; s.faq = s.faq || []; s.categories = s.categories || []; s.announcements = s.announcements || [];
  const toLocal = iso => { if (!iso) return ''; const d = new Date(iso); const z = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}T${z(d.getHours())}:${z(d.getMinutes())}`; };
  const f = (k, label, ph = '', type = 'text', help = '') => `<div class="fld"><label>${label}${help ? ` <i>${help}</i>` : ''}</label><input class="in" data-s="${k}" type="${type}" value="${esc(s[k] || '')}" placeholder="${esc(ph)}"></div>`;
  view.innerHTML = `
  <h1 class="h1 hc">Settings</h1><p class="sub">This information appears in the store.</p>
  <div class="two"><div>
  <div class="fgrp"><h3>${ic('phone')}Contact and pickup</h3>
    ${f('whatsapp', 'WhatsApp for orders', '19085551234', 'tel', '(with country code, numbers only)')}
    ${f('phone', 'Phone shown in the store', '+1 (908) 555-1234', 'tel')}
    ${f('email', 'Email', 'sales@example.com', 'email')}
    ${f('address', 'Warehouse address', 'Street, city, NJ')}
    ${f('hours', 'Hours', 'Mon–Sat 10am–6pm')}
    ${f('pickup_note', 'Pickup note', 'Pickup by appointment')}</div>
  <div class="fgrp"><h3>${ic('card')}Payment methods</h3><p class="help">Shown at checkout. Bank details are NOT published; you send them privately.</p>
    <div class="fld"><label>Accepted payment methods <i>(one per line)</i></label><textarea class="in" id="payM" style="min-height:110px">${esc((s.payment_methods || []).join('\n'))}</textarea></div>
    <div class="fld"><label>Note for the customer</label><input class="in" id="payN" value="${esc(s.payment_note || '')}"></div>
    <label class="tg" style="margin-top:12px"><span class="tx"><b>Online card payments (Stripe)</b><small>${D.mode === 'live' ? 'Customers picking up can pay by card, Apple Pay or Google Pay at checkout. Paid orders are marked Paid and the products Sold automatically.' : 'Available once the store is connected to the database (live mode) and Stripe is set up.'}</small></span><input type="checkbox" id="payCard" ${s.card_checkout ? 'checked' : ''} ${D.mode === 'live' ? '' : 'disabled'}><i></i></label></div>
  <div class="fgrp"><h3>${ic('play')}Social media and Whatnot</h3>
    ${f('whatnot_url', 'Whatnot link', 'https://www.whatnot.com/user/…', 'url')}
    ${f('instagram_url', 'Instagram', 'https://instagram.com/…', 'url')}
    ${f('facebook_url', 'Facebook', 'https://facebook.com/…', 'url')}
    ${f('tiktok_url', 'TikTok', 'https://tiktok.com/@…', 'url')}</div>
  <div class="fgrp"><h3>${ic('cal')}Live shows</h3><p class="help">The store shows a countdown to the next show. Times use your device’s time zone.</p><div class="rep" id="shows"></div><button type="button" class="btn b-ghost sm add-row" id="showAdd">${ic('plus')}Add show</button></div>
  </div><div>
  <div class="fgrp"><h3>${ic('flame')}Announcements</h3><p class="help">One per line. They take turns below the top photo in the store.</p><textarea class="in" id="ann" style="min-height:130px">${esc(s.announcements.join('\n'))}</textarea>
    <label class="tg" style="margin-top:12px"><span class="tx"><b>Banner "Preview version"</b><small>A strip at the top while the store is being prepared.</small></span><input type="checkbox" id="prev" ${s.preview_banner ? 'checked' : ''}><i></i></label></div>
  <div class="fgrp"><h3>${ic('layers')}Categories</h3><div class="rep" id="cats"></div><button type="button" class="btn b-ghost sm add-row" id="catAdd">${ic('plus')}Add category</button></div>
  <div class="fgrp"><h3>${ic('chat')}Frequently asked questions</h3><div class="rep" id="faq"></div><button type="button" class="btn b-ghost sm add-row" id="faqAdd">${ic('plus')}Add question</button></div>
  <div class="fgrp"><h3>${ic('user')}Account and data</h3><p class="help">${D.mode === 'demo' ? 'Demo mode: changes stay in this browser only. Export the data to publish it to the store.' : 'Connected to the database: changes are published instantly.'}</p>
    <div class="row" style="flex-wrap:wrap"><button type="button" class="btn b-ghost sm" id="expBtn">${ic('download')}Export data</button>${D.mode === 'demo' ? `<button type="button" class="btn b-ghost sm" id="rstBtn">${ic('refresh')}Reset demo</button>` : ''}<button type="button" class="btn b-danger sm" id="outBtn">${ic('logout')}Sign out</button></div></div>
  </div></div>
  <div class="savebar"><button class="btn b-navy" id="saveSet">${ic('check')}Save settings</button></div>`;
  const mark = () => dirty = true;
  $$('[data-s]').forEach(el => el.oninput = () => { s[el.dataset.s] = el.value.trim(); mark(); });
  $('#ann').oninput = mark; $('#payM').oninput = mark; $('#payN').oninput = mark; $('#prev').onchange = mark;

  const drawShows = () => {
    $('#shows').innerHTML = s.shows.map((x, i) => `<div class="blk"><button type="button" class="qbtn del" data-shd="${i}" style="color:var(--red)">${ic('trash')}</button>
      <div class="fld" style="margin:0;padding-right:48px"><label>Show name</label><input class="in" data-sh="${i}" data-k="title" value="${esc(x.title)}" placeholder="Women's Shoes — All Sizes"></div>
      <div class="g2"><div class="fld" style="margin:0"><label>Date and time</label><input class="in" type="datetime-local" data-sh="${i}" data-k="date" value="${toLocal(x.date)}"></div><div class="fld" style="margin:0"><label>Details</label><input class="in" data-sh="${i}" data-k="note" value="${esc(x.note || '')}" placeholder="Bids from $1"></div></div></div>`).join('') || `<p class="sub">No shows scheduled.</p>`;
    $$('[data-sh]').forEach(el => el.oninput = () => { const x = s.shows[+el.dataset.sh]; x[el.dataset.k] = el.dataset.k === 'date' ? (el.value ? new Date(el.value).toISOString() : '') : el.value; mark(); });
    $$('[data-shd]').forEach(b => b.onclick = () => { s.shows.splice(+b.dataset.shd, 1); mark(); drawShows(); });
  };
  const drawCats = () => {
    $('#cats').innerHTML = s.categories.map((c, i) => `<div class="blk"><div class="g2"><div class="fld" style="margin:0"><label>Name</label><input class="in" data-ct="${i}" data-k="name" value="${esc(c.name)}"></div><div class="fld" style="margin:0"><label>Short name</label><input class="in" data-ct="${i}" data-k="short" value="${esc(c.short || '')}"></div></div>
      <div class="row"><select class="in sp" data-ct="${i}" data-k="icon">${ICONS.map(n => `<option ${c.icon === n ? 'selected' : ''}>${n}</option>`).join('')}</select><span class="qbtn" style="pointer-events:none">${ic(c.icon || 'box')}</span>${P.some(p => p.category === c.id) ? '' : `<button type="button" class="qbtn" data-ctd="${i}" style="color:var(--red)" aria-label="Remove">${ic('trash')}</button>`}</div></div>`).join('');
    $$('[data-ct]').forEach(el => el.oninput = el.onchange = () => { s.categories[+el.dataset.ct][el.dataset.k] = el.value; mark(); if (el.dataset.k === 'icon') drawCats(); });
    $$('[data-ctd]').forEach(b => b.onclick = () => { s.categories.splice(+b.dataset.ctd, 1); mark(); drawCats(); });
  };
  const drawFaq = () => {
    $('#faq').innerHTML = s.faq.map((q, i) => `<div class="blk"><button type="button" class="qbtn del" data-fqd="${i}" style="color:var(--red)">${ic('trash')}</button>
      <div class="fld" style="margin:0;padding-right:48px"><label>Question</label><input class="in" data-fq="${i}" data-k="0" value="${esc(q[0])}"></div>
      <div class="fld" style="margin:0"><label>Answer</label><textarea class="in" data-fq="${i}" data-k="1" style="min-height:70px">${esc(q[1])}</textarea></div></div>`).join('');
    $$('[data-fq]').forEach(el => el.oninput = () => { s.faq[+el.dataset.fq][+el.dataset.k] = el.value; mark(); });
    $$('[data-fqd]').forEach(b => b.onclick = () => { s.faq.splice(+b.dataset.fqd, 1); mark(); drawFaq(); });
  };
  drawShows(); drawCats(); drawFaq();
  $('#showAdd').onclick = () => { s.shows.push({ title: '', date: '', note: '' }); mark(); drawShows(); };
  $('#catAdd').onclick = () => { const n = prompt('Category name (e.g. "Electronics"):'); if (!n) return; s.categories.push({ id: D.uid(n).replace(/-[a-z0-9]{5}$/, ''), name: n.trim(), short: n.trim().split(' ')[0], icon: 'box' }); mark(); drawCats(); };
  $('#faqAdd').onclick = () => { s.faq.push(['', '']); mark(); drawFaq(); };
  $('#expBtn').onclick = exportData; if ($('#rstBtn')) $('#rstBtn').onclick = resetDemo;
  $('#outBtn').onclick = async () => { await D.signOut(); dirty = false; boot(); };
  $('#saveSet').onclick = async () => {
    s.announcements = $('#ann').value.split('\n').map(x => x.trim()).filter(Boolean);
    s.preview_banner = $('#prev').checked;
    s.whatsapp = String(s.whatsapp || '').replace(/\D/g, '');
    s.shows = s.shows.filter(x => x.title && x.date);
    s.faq = s.faq.filter(q => q[0] && q[1]);
    s.payment_methods = $('#payM').value.split('\n').map(x => x.trim()).filter(Boolean); s.payment_note = $('#payN').value.trim();
    s.card_checkout = D.mode === 'live' && $('#payCard').checked;
    const btn = $('#saveSet'); btn.disabled = true;
    try { await D.saveSettings(s); S = s; dirty = false; toast('Settings saved'); vSettings(); } catch (er) { toast(errMsg(er), true); btn.disabled = false; }
  };
}

/* ---------- data (demo) ---------- */
async function exportData() {
  const all = await D.exportAll();
  const dl = (name, obj) => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json' })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); };
  dl('products.json', all.products); setTimeout(() => dl('settings.json', all.settings), 400);
  toast('Downloading products.json and settings.json');
}
async function resetDemo() {
  if (!await dialog({ title: 'Reset demo', text: 'This clears the changes made in this browser and brings back the products published in the store.', ok: 'Reset', danger: true })) return;
  await D.resetDemo(); await reload(); toast('Demo reset'); route();
}

/* ---------- login / boot ---------- */
/* ---------- ANALYTICS ---------- */
let EV = null, evSample = false, aDays = 30;
const DAY = 864e5;
const dKey = d => { const x = new Date(d); return x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0'); };
const SRC = { instagram: ['Instagram', 'ig'], facebook: ['Facebook', 'fb'], whatsapp: ['WhatsApp', 'wa'], tiktok: ['TikTok', 'tt'], whatnot: ['Whatnot', 'play'], google: ['Google', 'search'], direct: ['Direct / link', 'ext'], other: ['Other sites', 'ext'] };
const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const pct = (a, b) => b ? Math.round(a / b * 1000) / 10 : 0;
const nf = n => Number(n || 0).toLocaleString('en-US');

// Sample data (demo mode only, never saved): shows how the panel will look with real visits.
function sampleEvents() {
  let a = 20261217; const rnd = () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const pick = w => { let r = rnd() * w.reduce((s, x) => s + x[1], 0); for (const x of w) { r -= x[1]; if (r <= 0) return x[0]; } return w[0][0]; };
  const prods = P.filter(p => p.status !== 'hidden').map(p => [p, (p.hot ? 3 : 1) * (p.featured ? 2 : 1) * (p.category === 'pallets' ? 1.6 : 1)]);
  const srcW = [['instagram', 34], ['facebook', 22], ['whatsapp', 18], ['direct', 13], ['google', 8], ['tiktok', 4], ['whatnot', 1]];
  const out = []; const now = Date.now();
  for (let i = 179; i >= 0; i--) {
    const day = new Date(now - i * DAY); const dw = day.getDay();
    const n = Math.round((14 + (179 - i) * 0.16) * ([1.35, .9, .85, .95, 1, 1.2, 1.45][dw]) * (0.75 + rnd() * 0.5));
    for (let v = 0; v < n; v++) {
      const t = new Date(day); t.setHours(pick([[8, 1], [10, 2], [12, 3], [14, 2], [17, 3], [19, 5], [21, 4], [23, 1]]), Math.floor(rnd() * 60));
      if (t.getTime() > now) t.setTime(now - rnd() * 36e5);
      const ts = t.toISOString(), sid = 's' + i + '_' + v, source = pick(srcW), device = rnd() < .79 ? 'mobile' : 'desktop';
      const base = { source, device, session_id: sid, created_at: ts, value: null, product_id: null };
      out.push(Object.assign({}, base, { type: 'visit' }));
      if (rnd() < .64 && prods.length) {
        const k = 1 + Math.floor(rnd() * 3.2), seen = [];
        for (let j = 0; j < k; j++) { const p = pick(prods); if (!seen.includes(p)) { seen.push(p); out.push(Object.assign({}, base, { type: 'view', product_id: p.id })); } }
        if (rnd() < .13) {
          const p = seen[0]; const val = Number(p.price) || 150;
          out.push(Object.assign({}, base, { type: 'cart', product_id: p.id, value: val }));
          if (rnd() < .42) out.push(Object.assign({}, base, { type: 'order', value: val }));
        }
      }
      if (rnd() < .05) out.push(Object.assign({}, base, { type: 'contact' }));
    }
  }
  return out;
}
async function loadEvents(force) {
  if (EV && !force) return EV;
  let real = [];
  try { real = await D.events(180); } catch (e) { console.warn(e); }
  evSample = D.mode === 'demo' && real.filter(e => e.type === 'visit').length < 25;
  EV = evSample ? sampleEvents() : real;
  return EV;
}
function viewsBy(days) { const since = new Date(Date.now() - days * DAY).toISOString(), m = {}; (EV || []).forEach(e => { if (e.type === 'view' && e.created_at >= since) m[e.product_id] = (m[e.product_id] || 0) + 1; }); return m; }

function stats(days) {
  const now = Date.now(), from = now - days * DAY, prevFrom = from - days * DAY;
  const cur = [], prev = [];
  for (const e of EV) { const t = Date.parse(e.created_at); if (t >= from) cur.push(e); else if (t >= prevFrom) prev.push(e); }
  const sum = list => {
    const c = { visit: 0, view: 0, cart: 0, order: 0, contact: 0, sales: 0 }, sV = new Set(), sC = new Set(), sO = new Set();
    for (const e of list) { c[e.type]++; if (e.type === 'view') sV.add(e.session_id); if (e.type === 'cart') sC.add(e.session_id); if (e.type === 'order') { sO.add(e.session_id); c.sales += Number(e.value) || 0; } }
    return Object.assign(c, { sView: sV.size, sCart: sC.size, sOrder: sO.size });
  };
  const a = sum(cur), b = sum(prev);
  const daysArr = []; for (let i = days - 1; i >= 0; i--) daysArr.push({ k: dKey(now - i * DAY), d: new Date(now - i * DAY), v: 0, o: 0 });
  const idx = Object.fromEntries(daysArr.map((d, i) => [d.k, i]));
  const src = {}, dev = { mobile: 0, desktop: 0 }, dow = [0, 0, 0, 0, 0, 0, 0], hours = new Array(24).fill(0), pv = {}, pc = {};
  for (const e of cur) {
    if (e.type === 'visit') { const i = idx[dKey(e.created_at)]; if (i != null) daysArr[i].v++; src[e.source || 'direct'] = (src[e.source || 'direct'] || 0) + 1; dev[e.device === 'desktop' ? 'desktop' : 'mobile']++; dow[new Date(e.created_at).getDay()]++; hours[new Date(e.created_at).getHours()]++; }
    if (e.type === 'order') { const i = idx[dKey(e.created_at)]; if (i != null) daysArr[i].o++; }
    if (e.type === 'view') pv[e.product_id] = (pv[e.product_id] || 0) + 1;
    if (e.type === 'cart') pc[e.product_id] = (pc[e.product_id] || 0) + 1;
  }
  return { a, b, daysArr, src, dev, dow, hours, pv, pc };
}
function delta(a, b) {
  if (!b) return a ? `<span class="dl up">${ic('trend')}new</span>` : '';
  const d = Math.round((a - b) / b * 100);
  return `<span class="dl ${d >= 0 ? 'up' : 'down'}">${ic(d >= 0 ? 'up' : 'down')}${Math.abs(d)}%</span>`;
}
function lineChart(days, W = 640) {
  const H = W < 600 ? 200 : 240, pl = 34, pr = 10, pt = 14, pb = 26, n = days.length;
  const max = Math.max(4, ...days.map(d => d.v)), nice = Math.ceil(max / 4) * 4;
  const x = i => pl + (n === 1 ? 0 : i * (W - pl - pr) / (n - 1)), y = v => pt + (H - pt - pb) * (1 - v / nice);
  const pts = days.map((d, i) => [x(i), y(d.v)]);
  const line = pts.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join('');
  const area = line + `L${x(n - 1)} ${y(0)}L${x(0)} ${y(0)}Z`;
  const grid = [0, .25, .5, .75, 1].map(f => `<line x1="${pl}" x2="${W - pr}" y1="${y(nice * f)}" y2="${y(nice * f)}" class="gl"/><text x="${pl - 6}" y="${y(nice * f) + 4}" text-anchor="end" class="ax">${Math.round(nice * f)}</text>`).join('');
  const step = Math.ceil(n / 6), fmt = d => d.toLocaleDateString('en-US', { day: 'numeric', month: 'short' });
  const xl = days.map((d, i) => (i % step === 0 || i === n - 1) && !(i !== n - 1 && n - 1 - i < step / 2) ? `<text x="${x(i)}" y="${H - 6}" text-anchor="${i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle'}" class="ax">${fmt(d.d)}</text>` : '').join('');
  return `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Visits per day">
    <defs><linearGradient id="ga" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#16307A" stop-opacity=".22"/><stop offset="1" stop-color="#16307A" stop-opacity="0"/></linearGradient></defs>
    ${grid}<path d="${area}" fill="url(#ga)"/><path d="${line}" fill="none" stroke="#16307A" stroke-width="2" vector-effect="non-scaling-stroke" stroke-linejoin="round"/>
    ${xl}<line class="xh" x1="0" x2="0" y1="${pt}" y2="${H - pb}"/><circle class="xd" r="4.5" cx="-20" cy="-20"/></svg>
    <div class="tip"></div>`;
}
function bindLine(el, days) {
  if (!el) return;
  const W = Math.max(280, Math.round(el.clientWidth)); el.innerHTML = lineChart(days, W);
  const svg = el.querySelector('svg'), tip = el.querySelector('.tip'), xh = el.querySelector('.xh'), xd = el.querySelector('.xd');
  const H = W < 600 ? 200 : 240, pl = 34, pr = 10, pt = 14, pb = 26, n = days.length;
  const max = Math.max(4, ...days.map(d => d.v)), nice = Math.ceil(max / 4) * 4;
  const move = ev => {
    const r = svg.getBoundingClientRect(), cx = ((ev.touches ? ev.touches[0].clientX : ev.clientX) - r.left) / r.width * W;
    const i = Math.max(0, Math.min(n - 1, Math.round((cx - pl) / ((W - pl - pr) / Math.max(1, n - 1))))); const d = days[i];
    const px = pl + i * (W - pl - pr) / Math.max(1, n - 1), py = pt + (H - pt - pb) * (1 - d.v / nice);
    xh.setAttribute('x1', px); xh.setAttribute('x2', px); xh.style.opacity = 1; xd.style.opacity = 1; xd.setAttribute('cx', px); xd.setAttribute('cy', py);
    tip.innerHTML = `<small>${d.d.toLocaleDateString('en-US', { weekday: 'short', day: 'numeric', month: 'short' })}</small><b>${nf(d.v)} visits</b>${d.o ? `<span>${d.o} order${d.o > 1 ? 's' : ''}</span>` : ''}`;
    tip.style.opacity = 1; const lx = px / W * r.width; tip.style.left = Math.max(60, Math.min(r.width - 60, lx)) + 'px';
  };
  const out = () => { tip.style.opacity = 0; xh.style.opacity = 0; xd.style.opacity = 0; };
  svg.addEventListener('pointermove', move); svg.addEventListener('pointerdown', move); svg.addEventListener('pointerleave', out);
}
const barList = (rows, total, opts = {}) => rows.length ? `<div class="bl">${rows.map(r => `<div class="br" ${r.title ? `title="${esc(r.title)}"` : ''}>
  <div class="bl-l">${r.lead || ''}<span class="nm">${esc(r.label)}</span><span class="vv">${r.right != null ? r.right : nf(r.v)}</span></div>
  <div class="bt"><i style="width:${Math.max(2, total ? r.v / total * 100 : 0)}%"></i></div></div>`).join('')}</div>` : `<div class="empty sm">${opts.empty || 'No data yet'}</div>`;

async function vAnalytics() {
  setNav('analytics'); setTitle('Analytics'); loading();
  await loadEvents();
  const st = stats(aDays), { a, b } = st;
  const conv = pct(a.sOrder, a.visit), convB = pct(b.sOrder, b.visit), avg = a.order ? a.sales / a.order : 0;
  const top = Object.entries(st.pv).sort((x, y) => y[1] - x[1]).slice(0, 8).map(([id, v]) => { const p = P.find(q => q.id === id); return p ? { p, v, c: st.pc[id] || 0 } : null; }).filter(Boolean);
  const srcRows = Object.entries(st.src).sort((x, y) => y[1] - x[1]).map(([k, v]) => ({ label: (SRC[k] || SRC.other)[0], lead: `<span class="sic">${ic((SRC[k] || SRC.other)[1])}</span>`, v, right: pct(v, a.visit) + '%' }));
  const dowMax = Math.max(1, ...st.dow), bestDow = st.dow.indexOf(Math.max(...st.dow));
  const hb = [[6, 12, 'Morning', '6 am – 12 pm'], [12, 18, 'Afternoon', '12 – 6 pm'], [18, 24, 'Evening', '6 pm – 12 am'], [0, 6, 'Overnight', '12 – 6 am']].map(([f, t, l, r]) => ({ l, r, v: st.hours.slice(f, t).reduce((s, x) => s + x, 0) }));
  const hbBest = hb.reduce((m, x) => x.v > m.v ? x : m, hb[0]);
  const funnel = [['Visited the store', a.visit, 'store'], ['Viewed a product', a.sView, 'eye'], ['Added to cart', a.sCart, 'cart'], ['Sent an order', a.sOrder, 'wa']];
  const mob = pct(st.dev.mobile, st.dev.mobile + st.dev.desktop);
  view.innerHTML = `
  <div class="row" style="margin-bottom:2px;align-items:flex-end"><div class="sp"><h1 class="h1 hc">Analytics</h1><p class="sub" style="margin-top:4px">How the store did in the last ${aDays} days</p></div></div>
  <div class="chips">${[[7, '7 days'], [30, '30 days'], [90, '90 days']].map(([d, l]) => `<button class="chip ${aDays === d ? 'on' : ''}" data-days="${d}">${l}</button>`).join('')}</div>
  ${evSample ? `<div class="infobox sec">${ic('sparkle')}<span><b>Sample data.</b> This is how it will look once the store gets visits. When it goes live, these numbers fill in with real visits and orders.</span></div>` : ''}
  <div class="kpis">
    <div class="kpi"><span class="kl">${ic('user')}Visits</span><b>${nf(a.visit)}</b>${delta(a.visit, b.visit)}</div>
    <div class="kpi"><span class="kl">${ic('eye')}Product views</span><b>${nf(a.view)}</b>${delta(a.view, b.view)}</div>
    <div class="kpi"><span class="kl">${ic('wa')}Orders sent</span><b>${nf(a.order)}</b>${delta(a.order, b.order)}</div>
    <div class="kpi"><span class="kl">${ic('dollar')}Order value</span><b>${money(Math.round(a.sales))}</b>${delta(a.sales, b.sales)}</div>
  </div>
  <div class="minis">
    <div class="mini"><span>Conversion</span><b>${conv}%</b><small>of visits send an order${convB ? ` · before ${convB}%` : ''}</small></div>
    <div class="mini"><span>Average order</span><b>${money(Math.round(avg))}</b><small>per order sent</small></div>
    <div class="mini"><span>WhatsApp inquiries</span><b>${nf(a.contact)}</b><small>clicks on "Ask" and contact</small></div>
  </div>
  <div class="card sec chart-card"><div class="ch-h"><h3>${ic('trend')}Visits per day</h3><span class="sub">${nf(a.visit)} total</span></div><div class="lc"></div></div>
  <div class="agrid">
    <div class="card"><div class="ch-h"><h3>${ic('filter')}From click to order</h3></div>
      <div class="fun">${funnel.map(([l, v, i], k) => `<div class="fr"><div class="fl"><span class="sic">${ic(i)}</span><span class="nm">${l}</span><b>${nf(v)}</b>${k ? `<em>${pct(v, a.visit)}%</em>` : ''}</div><div class="bt"><i style="width:${Math.max(2, pct(v, a.visit))}%"></i></div></div>`).join('')}</div>
      <p class="hint">${a.sCart && a.sOrder < a.sCart ? `${nf(a.sCart - a.sOrder)} people added to cart but didn’t send the order.` : 'Percentages are out of all visits.'}</p></div>
    <div class="card"><div class="ch-h"><h3>${ic('pin')}Where visitors come from</h3></div>${barList(srcRows, Math.max(1, ...srcRows.map(r => r.v)))}
      <div class="devs"><div><span class="sic">${ic('phone')}</span><b>${mob}%</b> on a phone</div><div><span class="sic">${ic('grid')}</span><b>${a.visit ? Math.round((100 - mob) * 10) / 10 : 0}%</b> on a computer</div></div></div>
  </div>
  <div class="card sec"><div class="ch-h"><h3>${ic('flame')}Most viewed products</h3><a href="#/products?sort=views" class="lnk">See all ${ic('chev')}</a></div>
    ${top.length ? `<div class="tops">${top.map((t, i) => `<a class="tp" href="#/product/${encodeURIComponent(t.p.id)}"><span class="rk">${i + 1}</span>${thumb(t.p) ? `<img src="${thumb(t.p)}" alt="" loading="lazy">` : `<span class="noimg">${ic('image')}</span>`}<span class="tx"><b>${esc(t.p.title)}</b><small>${t.p.price == null || t.p.price === '' ? 'Ask for price' : money(t.p.price)} · ${stPillTxt(t.p.status)}</small><span class="bt"><i style="width:${t.v / top[0].v * 100}%"></i></span></span><span class="nums"><b>${nf(t.v)}</b><small>views</small>${t.c ? `<em>${t.c} added to cart</em>` : ''}</span></a>`).join('')}</div>` : `<div class="empty sm">Nobody has opened a product in this period yet.</div>`}</div>
  <div class="agrid">
    <div class="card"><div class="ch-h"><h3>${ic('cal')}Busiest days</h3></div>
      <div class="dow">${[1, 2, 3, 4, 5, 6, 0].map(d => `<div class="dc ${d === bestDow && st.dow[d] ? 'best' : ''}" title="${nf(st.dow[d])} visits"><span class="bar"><i style="height:${Math.max(3, st.dow[d] / dowMax * 100)}%"></i></span><small>${DOW[d]}</small></div>`).join('')}</div>
      <p class="hint">${st.dow[bestDow] ? `<b>${['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][bestDow]}</b> is your busiest day, so it’s a good day to post new products.` : 'No visits yet.'}</p></div>
    <div class="card"><div class="ch-h"><h3>${ic('clock')}Busiest times</h3></div>${barList(hb.map(h => ({ label: h.l + ' · ' + h.r, v: h.v, right: pct(h.v, a.visit) + '%' })), Math.max(1, ...hb.map(h => h.v)))}
      <p class="hint">${hbBest.v ? `Busiest time of day: <b>${hbBest.l.toLowerCase()}</b> (your device’s time zone).` : ''}</p></div>
  </div>
  <div class="card sec inv"><div class="ch-h"><h3>${ic('box')}Inventory</h3><a href="#/products" class="lnk">Products ${ic('chev')}</a></div>
    <div class="minis invg">${invMinis()}</div></div>`;
  $$('[data-days]').forEach(b => b.onclick = () => { aDays = +b.dataset.days; vAnalytics(); });
  bindLine($('.lc'), st.daysArr);
  window.onresize = () => { clearTimeout(window._lcT); window._lcT = setTimeout(() => { if (location.hash.startsWith('#/analytics')) bindLine($('.lc'), st.daysArr); }, 150); };
}
const stPillTxt = s => ST[s] || 'Available';
function invMinis() {
  const av = P.filter(p => (p.status || 'available') === 'available'), sold = P.filter(p => p.status === 'sold');
  const val = av.reduce((s, p) => s + (Number(p.price) || 0) * (typeof p.quantity === 'number' ? Math.max(p.quantity, 0) : 1), 0);
  const ages = av.map(p => p.created_at ? (Date.now() - Date.parse(p.created_at)) / DAY : null).filter(x => x != null && isFinite(x));
  const old = ages.length ? Math.round(ages.reduce((s, x) => s + x, 0) / ages.length) : null;
  return `<div class="mini"><span>Available</span><b>${av.length}</b><small>products in the store</small></div>
    <div class="mini"><span>Available value</span><b>${money(Math.round(val))}</b><small>at selling price</small></div>
    <div class="mini"><span>Sold</span><b>${sold.length}</b><small>marked as sold</small></div>
    ${old != null ? `<div class="mini"><span>Time in store</span><b>${old} d</b><small>average for available products</small></div>` : ''}`;
}

async function boot() {
  $('#modeBadge').textContent = D.mode === 'demo' ? 'Demo' : 'Live'; $('#modeBadge').classList.toggle('live', D.mode === 'live');
  let user = null;
  try { user = await D.user(); } catch (e) { console.error(e); }
  if (!user) {
    $('#app').classList.add('hidden'); $('#loginView').classList.remove('hidden');
    const demo = D.mode === 'demo';
    $('#demoNote').classList.toggle('hidden', !demo); $('#demoBtn').classList.add('hidden');
    if (demo) { $('#lgEmail').value = 'legraliquidationnj@gmail.com'; $('#lgPass').value = 'legra2026'; }
    $('#loginForm').onsubmit = async e => {
      e.preventDefault(); const f = Object.fromEntries(new FormData(e.target)); const b = $('#loginBtn'); b.disabled = true; $('#loginErr').classList.add('hidden');
      try { await D.signIn(f.email, f.password); boot(); }
      catch (er) { $('#loginErr').textContent = /invalid/i.test(errMsg(er)) ? 'Wrong email or password.' : errMsg(er); $('#loginErr').classList.remove('hidden'); }
      b.disabled = false;
    };
    $('#demoBtn').onclick = async () => { await D.signIn('demo', 'demo'); boot(); };
    return;
  }
  $('#loginView').classList.add('hidden'); $('#app').classList.remove('hidden');
  loading();
  try { await reload(); } catch (e) { view.innerHTML = `<div class="card empty">${ic('alert')}Couldn’t load the data.<br><small>${esc(errMsg(e))}</small></div>`; return; }
  if (!location.hash || location.hash === '#') history.replaceState(null, '', '#/home');
  route();
}
boot();
})();
