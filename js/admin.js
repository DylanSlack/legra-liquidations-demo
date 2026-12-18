/* Legra Liquidations — Panel administrativo */
(function () {
const D = window.LegraData;
const ic = (n, s = '') => `<svg class="i" ${s}><use href="#i-${n}"/></svg>`;
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = n => n == null || n === '' ? '—' : '$' + Number(n).toLocaleString('en-US', { maximumFractionDigits: 2 });
const clone = o => JSON.parse(JSON.stringify(o));
const view = $('#view');

const KINDS = [['pallet', 'Pallet'], ['tote', 'Tote'], ['box', 'Caja'], ['item', 'Artículo'], ['truckload', 'Truckload']];
const KIND = Object.fromEntries(KINDS);
const CONDS = ['', 'New', 'Like New', 'Overstock', 'Open Box', 'Shelf Pulls', 'Customer Returns', 'Mixed', 'As Is'];
const COND_ES = { '': 'Sin especificar', 'New': 'Nuevo (New)', 'Like New': 'Como nuevo (Like New)', 'Overstock': 'Sobrestock (Overstock)', 'Open Box': 'Caja abierta (Open Box)', 'Shelf Pulls': 'Retirado de tienda (Shelf Pulls)', 'Customer Returns': 'Devoluciones (Customer Returns)', 'Mixed': 'Mixto (Mixed)', 'As Is': 'Tal cual (As Is)' };
const STATUS = [['available', 'Disponible'], ['reserved', 'Apartado'], ['sold', 'Vendido'], ['hidden', 'Oculto']];
const ST = Object.fromEntries(STATUS);
const OSTATUS = [['new', 'Nuevo'], ['awaiting', 'Esperando pago'], ['paid', 'Pagado'], ['done', 'Entregado'], ['cancelled', 'Cancelado']];
const OST = Object.fromEntries(OSTATUS);
const ICONS = ['layers', 'shoe', 'scooter', 'gift', 'sofa', 'kitchen', 'box', 'truck', 'tag', 'star'];

let P = [], S = {}, O = [];
let pFilter = { q: '', st: 'all' }, oFilter = 'open';
let dirty = false;

/* ---------- ui helpers ---------- */
let tt;
function toast(m, bad) { $('#toastT').textContent = m; const t = $('#toast'); t.classList.toggle('bad', !!bad); t.querySelector('.ic').innerHTML = ic(bad ? 'x' : 'check', 'style="stroke-width:3"'); t.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => t.classList.remove('on'), 2600); }
function dialog({ title, text, ok = 'Aceptar', cancel = 'Cancelar', danger = false }) {
  return new Promise(res => {
    $('#dlgBox').innerHTML = `<h3 class="hc">${esc(title)}</h3><p>${esc(text)}</p><div class="row">${cancel ? `<button class="btn b-ghost" data-v="0">${esc(cancel)}</button>` : ''}<button class="btn ${danger ? 'b-red' : 'b-navy'}" data-v="1">${esc(ok)}</button></div>`;
    const w = $('#dlg'); w.classList.add('on');
    const done = v => { w.classList.remove('on'); res(v); };
    $$('#dlgBox [data-v]').forEach(b => b.onclick = () => done(b.dataset.v === '1'));
    w.onclick = e => { if (e.target === w) done(false); };
  });
}
function errMsg(e) { return (e && (e.message || e.error_description)) || 'Algo salió mal'; }
function ago(iso) {
  if (!iso) return ''; const s = (Date.now() - new Date(iso)) / 1000;
  if (s < 60) return 'hace un momento'; if (s < 3600) return `hace ${Math.floor(s / 60)} min`; if (s < 86400) return `hace ${Math.floor(s / 3600)} h`;
  return new Date(iso).toLocaleDateString('es', { day: 'numeric', month: 'short' });
}
const thumb = p => (p.images || [])[0] ? D.img(p.images[0]) : '';
const catName = id => ((S.categories || []).find(c => c.id === id) || {}).name || 'Sin categoría';
const stPill = s => `<span class="pill st-${s || 'available'}">${ST[s] || 'Disponible'}</span>`;
const oPill = s => `<span class="pill os-${s || 'new'}">${OST[s] || 'Nuevo'}</span>`;
const setTitle = t => { $('#topTitle').textContent = t; document.title = t + ' — Legra Panel'; };
function setNav(r) { $$('[data-r]').forEach(a => a.classList.toggle('on', a.dataset.r === r)); }
function loading() { view.innerHTML = `<div class="loading"><div class="spin"></div>Cargando…</div>`; }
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
    const leave = await dialog({ title: 'Cambios sin guardar', text: 'Si sales ahora se pierden los cambios de esta pantalla.', ok: 'Salir sin guardar', cancel: 'Quedarme', danger: true });
    if (!leave) { history.replaceState(null, '', lastHash); return; }
  }
  dirty = false; route();
});
async function route() {
  lastHash = location.hash || '#/inicio';
  const [, r, id] = lastHash.split('/');
  window.scrollTo(0, 0);
  if (r === 'productos') return vProducts();
  if (r === 'producto') return vEdit(id);
  if (r === 'pedidos') return vOrders();
  if (r === 'pedido') return vOrder(id);
  if (r === 'ajustes') return vSettings();
  return vHome();
}

/* ---------- INICIO ---------- */
function vHome() {
  setNav('inicio'); setTitle('Inicio');
  const av = P.filter(p => p.status === 'available' || !p.status), sold = P.filter(p => p.status === 'sold'), res = P.filter(p => p.status === 'reserved');
  const val = av.reduce((a, p) => a + (Number(p.price) || 0) * (typeof p.quantity === 'number' ? Math.max(p.quantity, 0) : 1), 0);
  const newO = O.filter(o => (o.status || 'new') === 'new');
  const noPhoto = P.filter(p => p.status !== 'sold' && !(p.images || []).length), noPrice = P.filter(p => p.status === 'available' && (p.price == null || p.price === ''));
  const h = new Date().getHours(), hi = h < 12 ? 'Buenos días' : h < 19 ? 'Buenas tardes' : 'Buenas noches';
  view.innerHTML = `
  <div class="hello"><small>${esc(S.store_name || 'Legra Liquidations')}</small><h2 class="hc">${hi}</h2>
    <div class="row"><a href="#/producto/nuevo" class="btn b-gold sm">${ic('plus')}Agregar producto</a><button class="btn sm" style="background:rgba(255,255,255,.12);color:#fff" id="shareStore">${ic('copy')}Copiar link de la tienda</button></div></div>
  ${D.mode === 'demo' ? `<div class="warnbox sec"><b>Estás en modo demo.</b> Los cambios se guardan solo en este navegador y no los ven los clientes todavía. Cuando se conecte la base de datos, todo lo que hagas aquí se publica al instante.
    <div class="row"><button class="btn sm b-ghost" id="expBtn">${ic('download')}Exportar datos</button><button class="btn sm b-ghost" id="rstBtn">${ic('refresh')}Reiniciar demo</button></div></div>` : ''}
  <div class="stats">
    <a class="stat" href="#/productos?st=available"><span class="ic" style="background:#e3f6ee;color:#0b7a50">${ic('box')}</span><b>${av.length}</b><span>Disponibles</span></a>
    <a class="stat" href="#/pedidos"><span class="ic" style="background:#fde8ea;color:#b41822">${ic('receipt')}</span><b>${newO.length}</b><span>Pedidos nuevos</span></a>
    <a class="stat" href="#/productos?st=reserved"><span class="ic" style="background:#fff3d6;color:#8a5a00">${ic('clock')}</span><b>${res.length}</b><span>Apartados</span></a>
    <a class="stat" href="#/productos?st=sold"><span class="ic" style="background:#eceff5;color:#5b6782">${ic('check')}</span><b>${sold.length}</b><span>Vendidos</span></a>
  </div>
  <div class="card sec row"><span class="ic" style="width:42px;height:42px;border-radius:12px;background:var(--mist);display:grid;place-items:center;font-size:20px;color:var(--navy)">${ic('dollar')}</span><div class="sp"><div class="sub" style="font-weight:700;text-transform:uppercase;font-size:12px;letter-spacing:.06em">Valor del inventario disponible</div><div class="hc" style="font-size:30px;color:var(--ink)">${money(val)}</div></div></div>
  ${noPhoto.length || noPrice.length ? `<div class="sec-t"><h3>${ic('alert')}Para revisar</h3></div><div class="plist">${[...noPhoto.map(p => [p, 'Sin fotos']), ...noPrice.map(p => [p, 'Sin precio (sale "Ask for price")'])].map(([p, w]) => rowHTML(p, w)).join('')}</div>` : ''}
  <div class="sec-t"><h3>${ic('receipt')}Últimos pedidos</h3><a href="#/pedidos">Ver todos ${ic('chev')}</a></div>
  <div class="plist" style="grid-template-columns:1fr">${O.slice(0, 3).map(orderRow).join('') || `<div class="card empty" style="padding:24px">${ic('receipt')}Todavía no hay pedidos. Llegan aquí cuando un cliente envía su carrito.</div>`}</div>
  <div class="sec-t"><h3>${ic('box')}Últimos productos</h3><a href="#/productos">Ver todos ${ic('chev')}</a></div>
  <div class="plist">${[...P].sort((a, b) => String(b.updated_at || b.created_at || '').localeCompare(String(a.updated_at || a.created_at || ''))).slice(0, 4).map(p => rowHTML(p)).join('')}</div>`;
  $('#shareStore').onclick = async () => { const u = new URL('../', location.href).href; try { await navigator.clipboard.writeText(u); toast('Link copiado'); } catch (e) { toast(u); } };
  if ($('#expBtn')) { $('#expBtn').onclick = exportData; $('#rstBtn').onclick = resetDemo; }
  bindRows();
}

/* ---------- PRODUCTOS ---------- */
function rowHTML(p, warn) {
  const t = thumb(p), sold = p.status === 'sold';
  return `<div class="pi" data-edit="${esc(p.id)}">
    ${t ? `<img class="th" src="${t}" alt="" loading="lazy">` : `<div class="th empty">${ic('image')}</div>`}
    <div class="mid"><h4>${esc(p.title || 'Sin título')}</h4><div class="meta">${esc(catName(p.category))} · ${KIND[p.kind] || ''}${typeof p.quantity === 'number' ? ' · ' + p.quantity + ' disp.' : ''}</div>
      <div class="bot"><span class="pr">${p.price == null || p.price === '' ? 'Preguntar' : (p.price_from ? 'Desde ' : '') + money(p.price)}</span>${stPill(p.status)}${p.hot ? `<span class="pill" style="background:#fde8ea;color:#b41822">${ic('flame')}Hot</span>` : ''}${warn ? `<span class="pill" style="background:#fff3d6;color:#8a5a00">${esc(warn)}</span>` : ''}</div></div>
    <div class="qa"><button class="qbtn ${sold ? 'on' : ''}" data-sold="${esc(p.id)}" aria-label="${sold ? 'Marcar disponible' : 'Marcar vendido'}" title="${sold ? 'Marcar disponible' : 'Marcar vendido'}">${ic(sold ? 'refresh' : 'check')}</button></div>
  </div>`;
}
function bindRows() {
  $$('[data-edit]').forEach(el => el.onclick = e => { if (e.target.closest('[data-sold]')) return; location.hash = '#/producto/' + encodeURIComponent(el.dataset.edit); });
  $$('[data-sold]').forEach(b => b.onclick = async e => {
    e.stopPropagation(); const p = P.find(x => x.id === b.dataset.sold); if (!p) return;
    const toSold = p.status !== 'sold';
    try { await D.saveProduct(Object.assign(clone(p), { status: toSold ? 'sold' : 'available', quantity: !toSold && p.quantity === 0 ? 1 : p.quantity })); await reload(['p']); route(); toast(toSold ? 'Marcado como vendido' : 'Disponible otra vez'); }
    catch (er) { toast(errMsg(er), true); }
  });
}
function vProducts() {
  setNav('productos'); setTitle('Productos');
  const qs = new URLSearchParams(location.hash.split('?')[1] || ''); if (qs.get('st')) pFilter.st = qs.get('st');
  const counts = { all: P.length }; STATUS.forEach(([k]) => counts[k] = P.filter(p => (p.status || 'available') === k).length);
  view.innerHTML = `
  <div class="row" style="margin-bottom:4px"><h1 class="h1 hc sp">Productos</h1><a href="#/producto/nuevo" class="btn b-red sm">${ic('plus')}Nuevo</a></div>
  <label class="search">${ic('search')}<input id="pq" placeholder="Buscar por nombre, categoría…" value="${esc(pFilter.q)}"></label>
  <div class="chips">${[['all', 'Todos'], ...STATUS].map(([k, l]) => `<button class="chip ${pFilter.st === k ? 'on' : ''}" data-st="${k}">${l}<span class="n">${counts[k] || 0}</span></button>`).join('')}</div>
  <div class="plist" id="plist"></div>`;
  const draw = () => {
    const q = pFilter.q.toLowerCase();
    const list = P.filter(p => (pFilter.st === 'all' || (p.status || 'available') === pFilter.st) && [p.title, p.description, catName(p.category), KIND[p.kind]].join(' ').toLowerCase().includes(q));
    $('#plist').innerHTML = list.map(p => rowHTML(p)).join('') || `<div class="card empty">${ic('box')}No hay productos aquí.<br><a href="#/producto/nuevo" class="btn b-navy sm" style="margin-top:14px">${ic('plus')}Agregar producto</a></div>`;
    bindRows();
  };
  $('#pq').oninput = e => { pFilter.q = e.target.value; draw(); };
  $$('[data-st]').forEach(b => b.onclick = () => { pFilter.st = b.dataset.st; history.replaceState(null, '', '#/productos'); vProducts(); });
  draw();
}

/* ---------- EDITOR ---------- */
function blankProduct() {
  return { id: '', title: '', category: (S.categories || [])[0]?.id || '', kind: 'pallet', condition: '', price: '', price_from: false, msrp: null, units_label: '', quantity: 1, status: 'available', hot: false, featured: false, description: '', manifest: [], images: [], sort: 50 };
}
let xlsxReady = null;
function loadXLSX() { return xlsxReady || (xlsxReady = new Promise((res, rej) => { if (window.XLSX) return res(); const s = document.createElement('script'); s.src = D.BASE + 'js/vendor/xlsx.full.min.js'; s.onload = res; s.onerror = () => rej(new Error('No se pudo cargar el lector de Excel')); document.head.appendChild(s); })); }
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
  const isNew = !id || id === 'nuevo';
  const src = isNew ? blankProduct() : P.find(p => p.id === decodeURIComponent(id));
  if (!src) { view.innerHTML = `<div class="card empty">${ic('alert')}Este producto ya no existe.<br><a class="btn b-navy sm" href="#/productos" style="margin-top:12px">Volver</a></div>`; return; }
  setNav('productos'); setTitle(isNew ? 'Nuevo producto' : 'Editar producto');
  const p = clone(src); let ask = !isNew && (p.price == null || p.price === '');
  p.manifest = (p.manifest || []).map(m => Array.isArray(m) ? { item: m[0], qty: m[1], msrp: m[2] } : m);
  const cats = S.categories || [];
  view.innerHTML = `
  <div class="fhead"><a class="qbtn" href="#/productos" aria-label="Volver">${ic('chevl')}</a><h2 class="hc">${isNew ? 'Nuevo producto' : esc(p.title)}</h2>${!isNew ? `<a class="qbtn" href="../#p=${encodeURIComponent(p.id)}" target="_blank" rel="noopener" aria-label="Ver en tienda">${ic('ext')}</a>` : ''}</div>
  <div class="two">
  <div>
    <div class="fgrp"><h3>${ic('image')}Fotos</h3><p class="help">La primera foto es la portada. Usa las flechas para cambiar el orden.</p><div class="photos" id="photos"></div></div>
    <div class="fgrp"><h3>${ic('edit')}Información</h3>
      <div class="fld"><label>Título <i>(en inglés para los clientes)</i></label><input class="in" id="fTitle" maxlength="90" value="${esc(p.title)}" placeholder="Ej. Mixed General Merchandise Pallet"></div>
      <div class="fld"><label>Descripción</label><textarea class="in" id="fDesc" placeholder="Qué trae, estado, marcas, medidas…">${esc(p.description)}</textarea></div>
      <div class="g2"><div class="fld"><label>Categoría</label><select class="in" id="fCat">${cats.map(c => `<option value="${esc(c.id)}" ${c.id === p.category ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></div>
      <div class="fld"><label>Condición</label><select class="in" id="fCond">${CONDS.map(c => `<option value="${esc(c)}" ${c === (p.condition || '') ? 'selected' : ''}>${COND_ES[c]}</option>`).join('')}</select></div></div>
      <div class="fld"><label>Tipo</label><div class="seg" id="fKind">${KINDS.map(([k, l]) => `<button type="button" data-v="${k}" class="${p.kind === k ? 'on' : ''}">${l}</button>`).join('')}</div></div>
    </div>
    <div class="fgrp"><h3>${ic('list')}Contenido del lote <span class="sub" style="font-family:Barlow;font-style:normal;text-transform:none;font-size:13px;font-weight:600">(opcional)</span></h3>
      <p class="help">Sube el manifiesto (Excel, CSV o PDF). Si es Excel o CSV se lee solo y aparece como tabla en la tienda; si es PDF, el cliente lo puede ver o descargar. También puedes escribir o pegar filas.</p>
      <div class="mfile" id="mfile"></div>
      <div class="rep-head"><span>Producto</span><span>Cant.</span><span>Retail $</span><span></span></div>
      <div class="rep" id="man"></div>
      <div class="row add-row"><button type="button" class="btn b-ghost sm" id="manAdd">${ic('plus')}Agregar fila</button><button type="button" class="btn b-ghost sm" id="manPaste">${ic('copy')}Pegar de Excel</button></div>
    </div>
  </div>
  <div>
    <div class="fgrp"><h3>${ic('dollar')}Precio</h3>
      <div class="fld"><label>Precio de venta</label><div class="money"><input class="in" id="fPrice" type="number" inputmode="decimal" min="0" step="1" value="${ask ? '' : esc(p.price)}" ${ask ? 'disabled' : ''}></div></div>
      <label class="tg"><span class="tx"><b>Preguntar precio</b><small>No muestra precio; el cliente pregunta por WhatsApp.</small></span><input type="checkbox" id="fAsk" ${ask ? 'checked' : ''}><i></i></label>
      <label class="tg"><span class="tx"><b>Mostrar "Starting at"</b><small>Para precios que empiezan desde (ej. totes).</small></span><input type="checkbox" id="fFrom" ${p.price_from ? 'checked' : ''}><i></i></label>
      <div class="fld" style="margin-top:12px"><label>Valor retail / MSRP <i>(opcional — muestra el % de descuento)</i></label><div class="money"><input class="in" id="fMsrp" type="number" inputmode="decimal" min="0" step="1" value="${p.msrp ?? ''}"></div></div>
      <div class="fld" style="margin-top:12px"><label>Link de pago en línea <i>(opcional — Stripe Payment Link)</i></label><input class="in" id="fPay" type="url" value="${esc(p.pay_link || '')}" placeholder="https://buy.stripe.com/..."></div>
    </div>
    <div class="fgrp"><h3>${ic('box')}Inventario</h3>
      <div class="fld"><label>Estado</label><div class="seg status" id="fStatus">${STATUS.map(([k, l]) => `<button type="button" data-v="${k}" class="${(p.status || 'available') === k ? 'on' : ''}">${l}</button>`).join('')}</div></div>
      <div class="g2"><div class="fld"><label>Contenido</label><input class="in" id="fUnits" value="${esc(p.units_label)}" placeholder="Full pallet, 1 tote…"></div>
      <div class="fld"><label>Cantidad disp. <i>(vacío = no mostrar)</i></label><input class="in" id="fQty" type="number" inputmode="numeric" min="0" value="${p.quantity ?? ''}"></div></div>
    </div>
    <div class="fgrp"><h3>${ic('star')}Destacar</h3>
      <label class="tg"><span class="tx"><b>Etiqueta "Hot"</b><small>Muestra la etiqueta roja en la tarjeta.</small></span><input type="checkbox" id="fHot" ${p.hot ? 'checked' : ''}><i></i></label>
      <label class="tg"><span class="tx"><b>Destacado</b><small>Aparece primero en la tienda.</small></span><input type="checkbox" id="fFeat" ${p.featured ? 'checked' : ''}><i></i></label>
      <div class="fld" style="margin-top:12px"><label>Posición <i>(número menor = más arriba)</i></label><input class="in" id="fSort" type="number" inputmode="numeric" value="${p.sort ?? 50}"></div>
    </div>
    ${!isNew ? `<div class="fgrp"><h3>${ic('gear')}Más acciones</h3><div class="row" style="flex-wrap:wrap"><button type="button" class="btn b-ghost sm" id="dupBtn">${ic('copy')}Duplicar</button><button type="button" class="btn b-danger sm" id="delBtn">${ic('trash')}Eliminar</button></div></div>` : ''}
  </div></div>
  <div class="savebar"><button class="btn b-navy" id="saveBtn">${ic('check')}Guardar</button></div>`;

  const mark = () => { dirty = true; };
  $$('#view .in').forEach(el => el.addEventListener('input', mark));
  $$('#view .tg input').forEach(el => el.addEventListener('change', mark));
  const seg = (sel, key) => $$(sel + ' button').forEach(b => b.onclick = () => { $$(sel + ' button').forEach(x => x.classList.remove('on')); b.classList.add('on'); p[key] = b.dataset.v; mark(); if (key === 'kind' && !$('#fUnits').value) $('#fUnits').placeholder = { pallet: 'Full pallet', tote: '1 tote', box: '1 box', item: '1 unit', truckload: '26 pallets' }[p.kind]; });
  seg('#fKind', 'kind'); seg('#fStatus', 'status');
  $('#fAsk').onchange = e => { ask = e.target.checked; $('#fPrice').disabled = ask; if (ask) $('#fPrice').value = ''; mark(); };

  /* photos */
  const drawPhotos = (busy = 0) => {
    $('#photos').innerHTML = p.images.map((u, i) => `<div class="ph"><img src="${D.img(u)}" alt="">${i === 0 ? '<span class="cover">Portada</span>' : ''}
      <div class="acts"><button type="button" data-mv="${i}" data-d="-1" aria-label="Mover a la izquierda" ${i === 0 ? 'style="visibility:hidden"' : ''}>${ic('chevl')}</button><button type="button" class="del" data-del="${i}" aria-label="Quitar foto">${ic('trash')}</button><button type="button" data-mv="${i}" data-d="1" aria-label="Mover a la derecha" ${i === p.images.length - 1 ? 'style="visibility:hidden"' : ''}>${ic('chev')}</button></div></div>`).join('')
      + Array.from({ length: busy }, () => '<div class="ph busy"></div>').join('')
      + `<label class="addph">${ic('upload')}Agregar fotos<input type="file" accept="image/*" multiple id="phIn"></label>`;
    $$('[data-mv]').forEach(b => b.onclick = () => { const i = +b.dataset.mv, j = i + +b.dataset.d; [p.images[i], p.images[j]] = [p.images[j], p.images[i]]; mark(); drawPhotos(); });
    $$('[data-del]').forEach(b => b.onclick = () => { p.images.splice(+b.dataset.del, 1); mark(); drawPhotos(); });
    $('#phIn').onchange = async e => {
      const files = [...e.target.files]; if (!files.length) return;
      if (!p.id) p.id = D.uid($('#fTitle').value || 'producto');
      let left = files.length; drawPhotos(left);
      for (const f of files) {
        try { const url = await D.uploadImage(f, p.id); p.images.push(url); mark(); }
        catch (er) { toast('No se pudo subir una foto: ' + errMsg(er), true); }
        left--; drawPhotos(left);
      }
    };
  };
  drawPhotos();

  /* manifest */
  const drawMan = () => {
    $('#man').innerHTML = p.manifest.map((m, i) => `<div class="rep-row"><input class="in" data-m="${i}" data-k="item" value="${esc(m.item)}" placeholder="Producto"><input class="in" data-m="${i}" data-k="qty" type="number" inputmode="numeric" value="${esc(m.qty ?? '')}"><input class="in" data-m="${i}" data-k="msrp" type="number" inputmode="decimal" value="${esc(m.msrp ?? '')}"><button type="button" class="qbtn" data-mdel="${i}" aria-label="Quitar fila" style="color:var(--red)">${ic('trash')}</button></div>`).join('');
    $$('[data-m]').forEach(el => el.oninput = () => { const m = p.manifest[+el.dataset.m]; m[el.dataset.k] = el.dataset.k === 'item' ? el.value : (el.value === '' ? null : Number(el.value)); mark(); });
    $$('[data-mdel]').forEach(b => b.onclick = () => { p.manifest.splice(+b.dataset.mdel, 1); mark(); drawMan(); });
  };
  drawMan();
  $('#manAdd').onclick = () => { p.manifest.push({ item: '', qty: 1, msrp: null }); mark(); drawMan(); $$('#man [data-k="item"]').pop()?.focus(); };
  $('#manPaste').onclick = async () => {
    let txt = '';
    try { txt = await navigator.clipboard.readText(); } catch (e) { txt = prompt('Pega aquí las filas copiadas de Excel (producto, cantidad, precio retail):') || ''; }
    const rows = txt.split(/\r?\n/).map(l => l.split(/\t|;|,(?=\s*\d)/).map(s => s.trim())).filter(r => r[0]);
    if (!rows.length) { toast('No encontré filas para pegar', true); return; }
    rows.forEach(r => p.manifest.push({ item: r[0], qty: r[1] ? Number(String(r[1]).replace(/[^\d.]/g, '')) || null : null, msrp: r[2] ? Number(String(r[2]).replace(/[^\d.]/g, '')) || null : null }));
    mark(); drawMan(); toast(rows.length + ' filas agregadas');
  };

  /* manifest file (Excel / CSV / PDF) */
  const drawMFile = (busy) => {
    const f = p.manifest_file;
    $('#mfile').innerHTML = busy ? `<div class="mf-row"><div class="spin" style="width:22px;height:22px;border-width:3px;margin:0"></div><span class="sp">Leyendo archivo…</span></div>`
      : f ? `<div class="mf-row"><span class="mf-ic">${ic('list')}</span><span class="sp"><b>${esc(p.manifest_file_name || 'Manifiesto')}</b><small>${p.manifest.length ? p.manifest.length + ' filas en la tabla' : 'Se muestra como archivo para ver o descargar'}</small></span><button type="button" class="qbtn" id="mfDel" aria-label="Quitar archivo" style="color:var(--red)">${ic('trash')}</button></div>`
      : `<label class="addph mf-add">${ic('upload')}Subir manifiesto (Excel, CSV o PDF)<input type="file" id="mfIn" accept=".csv,.xlsx,.xls,.pdf,text/csv,application/pdf,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"></label>`;
    if ($('#mfDel')) $('#mfDel').onclick = async () => { const keep = p.manifest.length && await dialog({ title: 'Quitar archivo', text: '¿Quieres borrar también las filas de la tabla?', ok: 'Borrar filas también', cancel: 'Solo el archivo' }); p.manifest_file = null; p.manifest_file_name = null; if (keep) p.manifest = []; mark(); drawMFile(); drawMan(); };
    if ($('#mfIn')) $('#mfIn').onchange = async e => {
      const file = e.target.files[0]; if (!file) return;
      if (!p.id) p.id = D.uid($('#fTitle').value || 'producto');
      drawMFile(true);
      try {
        if (/\.(csv|xlsx|xls)$/i.test(file.name)) {
          const rows = await parseSheet(file);
          if (!rows.length) throw new Error('No encontré filas con productos en el archivo');
          if (p.manifest.length && !await dialog({ title: 'Reemplazar tabla', text: `El archivo trae ${rows.length} filas. ¿Reemplazo las filas actuales?`, ok: 'Reemplazar', cancel: 'Agregar al final' })) p.manifest.push(...rows); else p.manifest = rows;
          toast(rows.length + ' filas leídas del manifiesto');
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
    if (!title) { toast('Ponle un título al producto', true); $('#fTitle').focus(); return; }
    if (!ask && price === '') { toast('Pon un precio o activa "Preguntar precio"', true); $('#fPrice').focus(); return; }
    Object.assign(p, {
      title, description: $('#fDesc').value.trim(), category: $('#fCat').value, condition: $('#fCond').value,
      price: ask ? null : Number(price), price_from: $('#fFrom').checked, msrp: $('#fMsrp').value === '' ? null : Number($('#fMsrp').value),
      units_label: $('#fUnits').value.trim(), quantity: $('#fQty').value === '' ? null : Math.max(0, parseInt($('#fQty').value, 10)),
      hot: $('#fHot').checked, featured: $('#fFeat').checked, sort: $('#fSort').value === '' ? 50 : Number($('#fSort').value),
      manifest: p.manifest.filter(m => m.item && String(m.item).trim()), pay_link: $('#fPay').value.trim() || null
    });
    if (p.quantity === 0 && p.status === 'available') p.status = 'sold';
    const btn = $('#saveBtn'); btn.disabled = true; btn.innerHTML = ic('refresh') + 'Guardando…';
    try {
      const saved = await D.saveProduct(p); dirty = false; await reload(['p']);
      toast(isNew ? 'Producto publicado' : 'Cambios guardados');
      location.hash = '#/productos'; if (!isNew) setTimeout(() => { const el = document.querySelector(`[data-edit="${CSS.escape(saved.id)}"]`); el && el.scrollIntoView({ block: 'center' }); }, 50);
    } catch (er) { toast(errMsg(er), true); btn.disabled = false; btn.innerHTML = ic('check') + 'Guardar'; }
  };
  if ($('#dupBtn')) $('#dupBtn').onclick = async () => {
    const c = clone(src); delete c.id; delete c.created_at; c.title = src.title + ' (copia)'; c.status = 'hidden';
    try { const n = await D.saveProduct(c); await reload(['p']); dirty = false; toast('Copia creada (oculta)'); location.hash = '#/producto/' + encodeURIComponent(n.id); } catch (er) { toast(errMsg(er), true); }
  };
  if ($('#delBtn')) $('#delBtn').onclick = async () => {
    if (!await dialog({ title: 'Eliminar producto', text: `Se va a borrar "${src.title}" de la tienda. Esta acción no se puede deshacer. Si solo se vendió, mejor márcalo como Vendido.`, ok: 'Eliminar', danger: true })) return;
    try { await D.deleteProduct(src.id); dirty = false; await reload(['p']); toast('Producto eliminado'); location.hash = '#/productos'; } catch (er) { toast(errMsg(er), true); }
  };
}

/* ---------- PEDIDOS ---------- */
function orderRow(o) {
  const items = o.items || [];
  return `<div class="oi" data-order="${esc(o.id)}"><div class="row"><b class="sp">${esc(o.customer_name || 'Cliente')}</b>${oPill(o.status)}</div>
    <div class="its">${items.map(i => `${i.qty}× ${esc(i.title)}`).join(', ')}</div>
    <div class="row"><span class="tot">${money(o.subtotal)}</span><span class="sp"></span><span class="sub">${o.fulfillment === 'delivery' ? 'Delivery' : 'Recoge'} · ${ago(o.created_at)}</span></div></div>`;
}
function vOrders() {
  setNav('pedidos'); setTitle('Pedidos');
  const F = [['open', 'Abiertos', o => !['done', 'cancelled'].includes(o.status)], ...OSTATUS.map(([k, l]) => [k, l, o => (o.status || 'new') === k]), ['all', 'Todos', () => true]];
  const cur = F.find(f => f[0] === oFilter) || F[0];
  view.innerHTML = `<div class="row"><h1 class="h1 hc sp">Pedidos</h1><button class="qbtn" id="oRef" aria-label="Actualizar">${ic('refresh')}</button></div>
  <p class="sub">Los pedidos llegan aquí cuando un cliente envía su carrito por WhatsApp desde la tienda.</p>
  <div class="chips">${F.map(([k, l, fn]) => `<button class="chip ${oFilter === k ? 'on' : ''}" data-of="${k}">${l}<span class="n">${O.filter(fn).length}</span></button>`).join('')}</div>
  <div class="plist" style="grid-template-columns:1fr">${O.filter(cur[2]).map(orderRow).join('') || `<div class="card empty">${ic('receipt')}No hay pedidos en esta vista.</div>`}</div>`;
  $$('[data-of]').forEach(b => b.onclick = () => { oFilter = b.dataset.of; vOrders(); });
  $$('[data-order]').forEach(el => el.onclick = () => location.hash = '#/pedido/' + encodeURIComponent(el.dataset.order));
  $('#oRef').onclick = async () => { loading(); await reload(['o']); vOrders(); };
}
function vOrder(id) {
  const o = O.find(x => x.id === decodeURIComponent(id));
  setNav('pedidos'); setTitle('Pedido');
  if (!o) { view.innerHTML = `<div class="card empty">${ic('alert')}No encontré este pedido.<br><a class="btn b-navy sm" href="#/pedidos" style="margin-top:12px">Volver</a></div>`; return; }
  const phone = String(o.phone || '').replace(/\D/g, ''), waNum = phone.length === 10 ? '1' + phone : phone;
  view.innerHTML = `
  <div class="fhead"><a class="qbtn" href="#/pedidos" aria-label="Volver">${ic('chevl')}</a><h2 class="hc">${esc(o.customer_name || 'Pedido')}</h2>${oPill(o.status)}</div>
  <div class="two"><div>
  <div class="fgrp"><h3>${ic('user')}Cliente</h3><div class="kvs">
    <div><span>Nombre</span><b>${esc(o.customer_name || '—')}</b></div><div><span>Teléfono</span><b>${esc(o.phone || '—')}</b></div>
    <div><span>Entrega</span><b>${o.fulfillment === 'delivery' ? 'Delivery' + (o.zip ? ' · ZIP ' + esc(o.zip) : '') : 'Recoge en bodega'}</b></div>
    <div><span>Fecha</span><b>${o.created_at ? new Date(o.created_at).toLocaleString('es', { dateStyle: 'medium', timeStyle: 'short' }) : '—'}</b></div>
    ${o.note ? `<div><span>Nota</span><b style="font-weight:500">${esc(o.note)}</b></div>` : ''}</div>
    ${waNum ? `<div class="row" style="margin-top:14px"><a class="btn b-green sm sp" href="https://wa.me/${waNum}" target="_blank" rel="noopener">${ic('wa')}WhatsApp</a><a class="btn b-ghost sm sp" href="tel:${esc(o.phone)}">${ic('phone')}Llamar</a></div>` : ''}</div>
  <div class="fgrp"><h3>${ic('box')}Productos</h3>${(o.items || []).map(i => { const p = P.find(x => x.id === i.id); return `<div class="oitem">${p && thumb(p) ? `<img src="${thumb(p)}" alt="">` : `<img alt="">`}<span class="t">${i.qty}× ${esc(i.title)}${p ? `<br><small class="sub">${ST[p.status] || ''}</small>` : '<br><small class="sub">Producto eliminado</small>'}</span><b>${money(i.price * i.qty)}</b></div>`; }).join('')}
    <div class="row" style="margin-top:12px"><span class="sub sp" style="font-weight:700">Total</span><span class="hc" style="font-size:26px">${money(o.subtotal)}</span></div></div>
  </div><div>
  <div class="fgrp"><h3>${ic('check')}Estado del pedido</h3><div class="seg" id="oSt">${OSTATUS.map(([k, l]) => `<button type="button" data-v="${k}" class="${(o.status || 'new') === k ? 'on' : ''}">${l}</button>`).join('')}</div>
    <p class="help" style="margin:12px 0 0;font-size:13px;color:var(--muted)">Al marcar <b>Pagado</b> o <b>Entregado</b> te ofrezco marcar los productos como vendidos.</p></div>
  <div class="fgrp"><h3>${ic('gear')}Acciones</h3><div class="row" style="flex-wrap:wrap"><button class="btn b-ghost sm" id="markSold">${ic('check')}Marcar productos vendidos</button><button class="btn b-danger sm" id="oDel">${ic('trash')}Eliminar pedido</button></div></div>
  </div></div>`;
  const sellItems = async () => {
    for (const i of (o.items || [])) {
      const p = P.find(x => x.id === i.id); if (!p) continue;
      const c = clone(p);
      if (typeof c.quantity === 'number') { c.quantity = Math.max(0, c.quantity - (i.qty || 1)); if (c.quantity === 0) c.status = 'sold'; } else c.status = 'sold';
      await D.saveProduct(c);
    }
    await reload(['p']); toast('Inventario actualizado');
  };
  $$('#oSt button').forEach(b => b.onclick = async () => {
    try {
      await D.updateOrder(o.id, { status: b.dataset.v }); await reload(['o']);
      if (['paid', 'done'].includes(b.dataset.v) && !['paid', 'done'].includes(o.status) && await dialog({ title: '¿Actualizar inventario?', text: 'Marcar los productos de este pedido como vendidos (o restar la cantidad).', ok: 'Sí, actualizar', cancel: 'Ahora no' })) await sellItems();
      toast('Pedido: ' + OST[b.dataset.v]); vOrder(id);
    } catch (er) { toast(errMsg(er), true); }
  });
  $('#markSold').onclick = async () => { try { await sellItems(); vOrder(id); } catch (er) { toast(errMsg(er), true); } };
  $('#oDel').onclick = async () => { if (!await dialog({ title: 'Eliminar pedido', text: 'Se borra este pedido del panel. No se puede deshacer.', ok: 'Eliminar', danger: true })) return; try { await D.deleteOrder(o.id); await reload(['o']); toast('Pedido eliminado'); location.hash = '#/pedidos'; } catch (er) { toast(errMsg(er), true); } };
}

/* ---------- AJUSTES ---------- */
function vSettings() {
  setNav('ajustes'); setTitle('Ajustes');
  const s = clone(S); s.shows = s.shows || []; s.faq = s.faq || []; s.categories = s.categories || []; s.announcements = s.announcements || [];
  const toLocal = iso => { if (!iso) return ''; const d = new Date(iso); const z = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}T${z(d.getHours())}:${z(d.getMinutes())}`; };
  const f = (k, label, ph = '', type = 'text', help = '') => `<div class="fld"><label>${label}${help ? ` <i>${help}</i>` : ''}</label><input class="in" data-s="${k}" type="${type}" value="${esc(s[k] || '')}" placeholder="${esc(ph)}"></div>`;
  view.innerHTML = `
  <h1 class="h1 hc">Ajustes</h1><p class="sub">Esta información aparece en la tienda.</p>
  <div class="two"><div>
  <div class="fgrp"><h3>${ic('phone')}Contacto y recogida</h3>
    ${f('whatsapp', 'WhatsApp para pedidos', '19085551234', 'tel', '(con código de país, solo números)')}
    ${f('phone', 'Teléfono visible', '+1 (908) 555-1234', 'tel')}
    ${f('email', 'Correo', 'ventas@ejemplo.com', 'email')}
    ${f('address', 'Dirección de la bodega', 'Calle, ciudad, NJ')}
    ${f('hours', 'Horario', 'Mon–Sat 10am–6pm')}
    ${f('pickup_note', 'Nota de recogida', 'Pickup by appointment')}</div>
  <div class="fgrp"><h3>${ic('card')}Formas de pago</h3><p class="help">Se muestran en el carrito. Los datos bancarios NO se publican: se mandan por privado.</p>
    <div class="fld"><label>Formas de pago aceptadas <i>(una por línea)</i></label><textarea class="in" id="payM" style="min-height:110px">${esc((s.payment_methods || []).join('\n'))}</textarea></div>
    <div class="fld"><label>Nota para el cliente</label><input class="in" id="payN" value="${esc(s.payment_note || '')}"></div></div>
  <div class="fgrp"><h3>${ic('play')}Redes y Whatnot</h3>
    ${f('whatnot_url', 'Link de Whatnot', 'https://www.whatnot.com/user/…', 'url')}
    ${f('instagram_url', 'Instagram', 'https://instagram.com/…', 'url')}
    ${f('facebook_url', 'Facebook', 'https://facebook.com/…', 'url')}
    ${f('tiktok_url', 'TikTok', 'https://tiktok.com/@…', 'url')}</div>
  <div class="fgrp"><h3>${ic('cal')}Shows en vivo</h3><p class="help">La tienda muestra la cuenta regresiva al próximo show. Hora de tu celular.</p><div class="rep" id="shows"></div><button type="button" class="btn b-ghost sm add-row" id="showAdd">${ic('plus')}Agregar show</button></div>
  </div><div>
  <div class="fgrp"><h3>${ic('flame')}Barra de anuncios</h3><p class="help">Un anuncio por línea. Se mueven arriba de la tienda.</p><textarea class="in" id="ann" style="min-height:130px">${esc(s.announcements.join('\n'))}</textarea>
    <label class="tg" style="margin-top:12px"><span class="tx"><b>Banner "Preview version"</b><small>Franja amarilla arriba mientras la tienda está en preparación.</small></span><input type="checkbox" id="prev" ${s.preview_banner ? 'checked' : ''}><i></i></label></div>
  <div class="fgrp"><h3>${ic('layers')}Categorías</h3><div class="rep" id="cats"></div><button type="button" class="btn b-ghost sm add-row" id="catAdd">${ic('plus')}Agregar categoría</button></div>
  <div class="fgrp"><h3>${ic('chat')}Preguntas frecuentes</h3><div class="rep" id="faq"></div><button type="button" class="btn b-ghost sm add-row" id="faqAdd">${ic('plus')}Agregar pregunta</button></div>
  <div class="fgrp"><h3>${ic('user')}Cuenta y datos</h3><p class="help">${D.mode === 'demo' ? 'Modo demo: los cambios viven solo en este navegador. Exporta los datos para subirlos a la tienda.' : 'Conectado a la base de datos: los cambios se publican al instante.'}</p>
    <div class="row" style="flex-wrap:wrap"><button type="button" class="btn b-ghost sm" id="expBtn">${ic('download')}Exportar datos</button>${D.mode === 'demo' ? `<button type="button" class="btn b-ghost sm" id="rstBtn">${ic('refresh')}Reiniciar demo</button>` : ''}<button type="button" class="btn b-danger sm" id="outBtn">${ic('logout')}Cerrar sesión</button></div></div>
  </div></div>
  <div class="savebar"><button class="btn b-navy" id="saveSet">${ic('check')}Guardar ajustes</button></div>`;
  const mark = () => dirty = true;
  $$('[data-s]').forEach(el => el.oninput = () => { s[el.dataset.s] = el.value.trim(); mark(); });
  $('#ann').oninput = mark; $('#payM').oninput = mark; $('#payN').oninput = mark; $('#prev').onchange = mark;

  const drawShows = () => {
    $('#shows').innerHTML = s.shows.map((x, i) => `<div class="blk"><button type="button" class="qbtn del" data-shd="${i}" style="color:var(--red)">${ic('trash')}</button>
      <div class="fld" style="margin:0;padding-right:48px"><label>Nombre del show</label><input class="in" data-sh="${i}" data-k="title" value="${esc(x.title)}" placeholder="Women's Shoes — All Sizes"></div>
      <div class="g2"><div class="fld" style="margin:0"><label>Fecha y hora</label><input class="in" type="datetime-local" data-sh="${i}" data-k="date" value="${toLocal(x.date)}"></div><div class="fld" style="margin:0"><label>Detalle</label><input class="in" data-sh="${i}" data-k="note" value="${esc(x.note || '')}" placeholder="Bids from $1"></div></div></div>`).join('') || `<p class="sub">No hay shows programados.</p>`;
    $$('[data-sh]').forEach(el => el.oninput = () => { const x = s.shows[+el.dataset.sh]; x[el.dataset.k] = el.dataset.k === 'date' ? (el.value ? new Date(el.value).toISOString() : '') : el.value; mark(); });
    $$('[data-shd]').forEach(b => b.onclick = () => { s.shows.splice(+b.dataset.shd, 1); mark(); drawShows(); });
  };
  const drawCats = () => {
    $('#cats').innerHTML = s.categories.map((c, i) => `<div class="blk"><div class="g2"><div class="fld" style="margin:0"><label>Nombre</label><input class="in" data-ct="${i}" data-k="name" value="${esc(c.name)}"></div><div class="fld" style="margin:0"><label>Nombre corto</label><input class="in" data-ct="${i}" data-k="short" value="${esc(c.short || '')}"></div></div>
      <div class="row"><select class="in sp" data-ct="${i}" data-k="icon">${ICONS.map(n => `<option ${c.icon === n ? 'selected' : ''}>${n}</option>`).join('')}</select><span class="qbtn" style="pointer-events:none">${ic(c.icon || 'box')}</span>${P.some(p => p.category === c.id) ? '' : `<button type="button" class="qbtn" data-ctd="${i}" style="color:var(--red)" aria-label="Quitar">${ic('trash')}</button>`}</div></div>`).join('');
    $$('[data-ct]').forEach(el => el.oninput = el.onchange = () => { s.categories[+el.dataset.ct][el.dataset.k] = el.value; mark(); if (el.dataset.k === 'icon') drawCats(); });
    $$('[data-ctd]').forEach(b => b.onclick = () => { s.categories.splice(+b.dataset.ctd, 1); mark(); drawCats(); });
  };
  const drawFaq = () => {
    $('#faq').innerHTML = s.faq.map((q, i) => `<div class="blk"><button type="button" class="qbtn del" data-fqd="${i}" style="color:var(--red)">${ic('trash')}</button>
      <div class="fld" style="margin:0;padding-right:48px"><label>Pregunta</label><input class="in" data-fq="${i}" data-k="0" value="${esc(q[0])}"></div>
      <div class="fld" style="margin:0"><label>Respuesta</label><textarea class="in" data-fq="${i}" data-k="1" style="min-height:70px">${esc(q[1])}</textarea></div></div>`).join('');
    $$('[data-fq]').forEach(el => el.oninput = () => { s.faq[+el.dataset.fq][+el.dataset.k] = el.value; mark(); });
    $$('[data-fqd]').forEach(b => b.onclick = () => { s.faq.splice(+b.dataset.fqd, 1); mark(); drawFaq(); });
  };
  drawShows(); drawCats(); drawFaq();
  $('#showAdd').onclick = () => { s.shows.push({ title: '', date: '', note: '' }); mark(); drawShows(); };
  $('#catAdd').onclick = () => { const n = prompt('Nombre de la categoría (en inglés, ej. "Electronics"):'); if (!n) return; s.categories.push({ id: D.uid(n).replace(/-[a-z0-9]{5}$/, ''), name: n.trim(), short: n.trim().split(' ')[0], icon: 'box' }); mark(); drawCats(); };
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
    const btn = $('#saveSet'); btn.disabled = true;
    try { await D.saveSettings(s); S = s; dirty = false; toast('Ajustes guardados'); vSettings(); } catch (er) { toast(errMsg(er), true); btn.disabled = false; }
  };
}

/* ---------- datos (demo) ---------- */
async function exportData() {
  const all = await D.exportAll();
  const dl = (name, obj) => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json' })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); };
  dl('products.json', all.products); setTimeout(() => dl('settings.json', all.settings), 400);
  toast('Descargando products.json y settings.json');
}
async function resetDemo() {
  if (!await dialog({ title: 'Reiniciar demo', text: 'Se borran los cambios hechos en este navegador y vuelven los productos publicados en la tienda.', ok: 'Reiniciar', danger: true })) return;
  await D.resetDemo(); await reload(); toast('Demo reiniciada'); route();
}

/* ---------- login / boot ---------- */
async function boot() {
  $('#modeBadge').textContent = D.mode === 'demo' ? 'Demo' : 'En vivo'; $('#modeBadge').classList.toggle('live', D.mode === 'live');
  let user = null;
  try { user = await D.user(); } catch (e) { console.error(e); }
  if (!user) {
    $('#app').classList.add('hidden'); $('#loginView').classList.remove('hidden');
    const demo = D.mode === 'demo';
    $('#demoNote').classList.toggle('hidden', !demo); $('#demoBtn').classList.toggle('hidden', !demo);
    $('#loginForm').onsubmit = async e => {
      e.preventDefault(); const f = Object.fromEntries(new FormData(e.target)); const b = $('#loginBtn'); b.disabled = true; $('#loginErr').classList.add('hidden');
      try { await D.signIn(f.email, f.password); boot(); }
      catch (er) { $('#loginErr').textContent = /invalid/i.test(errMsg(er)) ? 'Correo o contraseña incorrectos.' : errMsg(er); $('#loginErr').classList.remove('hidden'); }
      b.disabled = false;
    };
    $('#demoBtn').onclick = async () => { await D.signIn('demo', 'demo'); boot(); };
    return;
  }
  $('#loginView').classList.add('hidden'); $('#app').classList.remove('hidden');
  loading();
  try { await reload(); } catch (e) { view.innerHTML = `<div class="card empty">${ic('alert')}No se pudieron cargar los datos.<br><small>${esc(errMsg(e))}</small></div>`; return; }
  if (!location.hash || location.hash === '#') history.replaceState(null, '', '#/inicio');
  route();
}
boot();
})();
