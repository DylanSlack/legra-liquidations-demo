/* Legra Liquidations — tienda (lee productos y ajustes desde LegraData) */
(function () {
const D = window.LegraData;
const ic = (n, s = '') => `<svg class="i" ${s}><use href="#i-${n}"/></svg>`;
const $ = s => document.querySelector(s), $$ = s => document.querySelectorAll(s);
const fmt = n => '$' + Math.round(n).toLocaleString('en-US');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const isM = () => matchMedia('(max-width:820px)').matches;
const LS = { get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} } };

const KIND = { pallet: 'Pallet', tote: 'Tote', box: 'Box', item: 'Single item', truckload: 'Truckload' };
const BUDGETS = [{ id: 'b1', label: 'Under $100', min: 0, max: 100 }, { id: 'b2', label: '$100 to $300', min: 100, max: 300 }, { id: 'b3', label: '$300 to $600', min: 300, max: 600 }, { id: 'b4', label: '$600 and up', min: 600, max: 1e9 }];
const LOTS = ['pallet', 'tote', 'box', 'truckload'];

let P = [], S = {}, CATS = [], annTimer;
let state = { cat: 'all', q: '', lots: false, sort: 'feat', budget: null, saved: false };
let cart = LS.get('legra_cart', []), saved = new Set(LS.get('legra_saved', [])), fulfil = 'pickup', drawerView = 'cart';

const byId = id => P.find(p => p.id === id);
const img = p => D.img((p.images || [])[0] || 'assets/brand/logo.jpg');
const catName = id => (CATS.find(c => c.id === id) || {}).name || '';
const pct = p => (p.price && p.msrp && p.msrp > p.price) ? Math.round((1 - p.price / p.msrp) * 100) : null;
const isSold = p => p.status === 'sold' || p.quantity === 0;
const isHeld = p => p.status === 'reserved';
const maxQ = p => (typeof p.quantity === 'number' ? p.quantity : 99);
const uLabel = p => p.units_label || KIND[p.kind] || '';
const kindLine = p => [KIND[p.kind], p.condition].filter(Boolean).join(', ');
const stateTag = p => isSold(p) ? '<span class="tag">Sold out</span>' : isHeld(p) ? '<span class="tag gold">On hold</span>' : p.hot ? '<span class="tag red">Hot</span>' : '';
const waNum = () => String(S.whatsapp || '').replace(/\D/g, '');
function wa(text) {
  const n = waNum();
  if (!n) { toast('Contact info coming soon'); return false; }
  if (!/I'd like to order/.test(text)) D.track('contact');
  window.open(`https://wa.me/${n}?text=${encodeURIComponent(text)}`, '_blank', 'noopener');
  return true;
}
const shopUrl = id => location.href.split('#')[0] + '#p=' + encodeURIComponent(id);

/* ---------- static parts driven by settings ---------- */
function renderChrome() {
  $('#previewBar').hidden = !S.preview_banner;
  const ann = (S.announcements && S.announcements.length ? S.announcements : ['Cheaper than wholesale']);
  let ai = 0; const annEl = $('#ann'); annEl.textContent = ann[0]; clearInterval(annTimer);
  if (ann.length > 1) annTimer = setInterval(() => { annEl.classList.add('out'); setTimeout(() => { ai = (ai + 1) % ann.length; annEl.textContent = ann[ai]; annEl.classList.remove('out'); }, 260); }, 4500);

  renderHero();

  $('#budget').innerHTML = '<option value="">Any price</option>' + BUDGETS.map(b => `<option value="${b.id}">${b.label}</option>`).join('');
  $('#budget').onchange = e => { state.budget = BUDGETS.find(b => b.id === e.target.value) || null; render(); };

  const STEPS = [['Add what you want to the cart', 'Pallets, totes and single items can go in the same order.'], ['Send the order on WhatsApp', 'No payment is taken on this site. We check that everything is still available.'], ['Agree on payment and a time', 'We send you the payment details privately and set your pickup appointment.'], ['Pick it up', 'Come by the warehouse, or ask us for a delivery quote.']];
  $('#steps').innerHTML = STEPS.map(s => `<li><h3>${s[0]}</h3><p>${s[1]}</p></li>`).join('');
  $('#mapBtn').hidden = !S.address; $('#mapBtn').href = 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(S.address || '');
  $('#bulkPics').innerHTML = P.filter(p => LOTS.includes(p.kind) && !isSold(p) && (p.images || []).length).slice(0, 4).map(p => `<button data-lot="${esc(p.id)}"><img src="${img(p)}" alt="${esc(p.title)}" loading="lazy"></button>`).join('');
  $$('#bulkPics button').forEach(b => b.onclick = () => openP(b.dataset.lot));

  const faq = S.faq || [];
  $('#faqs').innerHTML = faq.map(f => `<div class="faq"><button aria-expanded="false">${esc(f[0])}${ic('plus')}</button><div class="ans"><p>${esc(f[1])}</p></div></div>`).join('');
  $$('#faqs .faq button').forEach(b => b.onclick = () => { const f = b.parentElement, a = f.querySelector('.ans'); const open = f.classList.toggle('open'); b.setAttribute('aria-expanded', open); a.style.maxHeight = open ? a.scrollHeight + 'px' : 0; });

  const visit = [[S.address, 'pin'], [S.phone, 'phone'], [S.email, 'mail'], [S.hours, 'clock'], [S.pickup_note, 'cal']].filter(x => x[0]);
  $('#visit').innerHTML = visit.map(([t, i]) => `<li>${ic(i)}${esc(t)}</li>`).join('') || `<li>${ic('cal')}Pickup by appointment</li>`;
  const soc = [[S.instagram_url, 'ig', 'Instagram'], [S.facebook_url, 'fb', 'Facebook'], [S.tiktok_url, 'tt', 'TikTok'], [S.whatnot_url, 'play', 'Whatnot']].filter(x => x[0]);
  $('#socials').innerHTML = soc.map(([u, i, l]) => `<a href="${esc(u)}" target="_blank" rel="noopener" aria-label="${l}">${ic(i)}</a>`).join('') + (waNum() ? `<a href="#" class="js-wa" aria-label="WhatsApp">${ic('wa')}</a>` : '');
  $('#yr').textContent = new Date().getFullYear();

  const hello = `Hi ${S.store_name || 'Legra Liquidations'}! I saw your website and I have a question.`;
  [$('#footWa'), $('#mWa'), ...$$('.js-wa')].forEach(a => a && (a.onclick = e => { e.preventDefault(); wa(hello); }));
  $('#mCall').onclick = e => { e.preventDefault(); const n = String(S.phone || S.whatsapp || '').replace(/[^\d+]/g, ''); if (n) location.href = 'tel:' + n; else toast('Contact info coming soon'); };
  const wn = e => { if (!S.whatnot_url) { e.preventDefault(); toast('Whatnot link coming soon'); } };
  [$('#whatnotBtn'), $('#mWhatnot')].forEach(a => { if (S.whatnot_url) { a.href = S.whatnot_url; a.target = '_blank'; a.rel = 'noopener'; } a.onclick = wn; });

  renderShows();
}

/* ---------- hero: the 3D pallet, one labelled box per product in stock ---------- */
let heroId;
function heroLot(p) {
  heroId = p.id; const b = $('#heroLot'), first = b.hidden; b.hidden = false;
  const fill = () => { b.innerHTML = `<img src="${img(p)}" alt=""><span class="lot-t">${esc(p.title)}<small>${p.price == null ? 'Ask for price' : (p.price_from ? 'From ' : '') + fmt(p.price)}</small></span>${ic('arrow')}`; };
  if (first) fill(); else { b.classList.add('swap'); setTimeout(() => { fill(); b.classList.remove('swap'); }, 180); }
}
$('#heroLot').onclick = () => heroId && openP(heroId);
function renderHero() {
  const list = P.filter(p => !isSold(p) && !isHeld(p) && (p.images || []).length).sort((a, b) => (b.featured ? 1 : 0) - (a.featured ? 1 : 0) || (a.sort ?? 999) - (b.sort ?? 999)).slice(0, 9);
  if (!list.length) return;
  heroLot(list[0]);
  const flat = () => { $('#hero').classList.add('flat'); $('#stage').innerHTML = `<img src="${img(list[0])}" alt="">`; };
  let gl = false; try { gl = !!document.createElement('canvas').getContext('webgl2'); } catch (e) {}
  if (!gl) return flat();
  import('./hero3d.min.js').then(m => m.mount($('#stage'), {
    items: list.map(p => ({ id: p.id, title: p.title, price: p.price, from: p.price_from, img: img(p) })), logo: D.img('assets/brand/logo.jpg'),
    area() {
      const s = $('#stage').getBoundingClientRect(), c = $('.hero-copy').getBoundingClientRect(), a = $('.hero-act').getBoundingClientRect(), h = $('#hdr').offsetHeight;
      if (isM()) return { x: 10, y: c.bottom - s.top + 12, w: s.width - 20, h: a.top - c.bottom - 30 };
      const x = s.width * .52, right = Math.max(24, (s.width - 1500) / 2); return { x, y: h + 16, w: s.width - x - right, h: s.height - h - 64 };
    },
    onFocus: i => { if (i.id !== heroId) heroLot(byId(i.id)); }, onOpen: openP
  })).catch(e => { console.warn(e); $('#stage').textContent = ''; flat(); });
}

/* ---------- live shows ---------- */
let timer;
function renderShows() {
  const now = Date.now();
  const list = (S.shows || []).filter(s => s.date && new Date(s.date).getTime() > now - 3 * 36e5).sort((a, b) => new Date(a.date) - new Date(b.date));
  clearInterval(timer);
  if (!list.length) {
    $('#countWrap').innerHTML = `<div class="show-empty"><span class="ic">${ic('bell')}</span><div><b>Next show coming soon</b><small>Follow us on Whatnot to get notified when we go live.</small></div></div>`;
    $('#shows').innerHTML = ''; return;
  }
  const target = new Date(list[0].date).getTime();
  $('#countWrap').innerHTML = `<div class="count-lbl">${ic('clock')}Next show starts in</div><div class="count" id="countdown"></div>`;
  const tick = () => {
    let d = Math.max(0, target - Date.now()); const u = [[864e5, 'Days'], [36e5, 'Hours'], [6e4, 'Mins'], [1e3, 'Secs']];
    const el = $('#countdown'); if (!el) return;
    if (d === 0) { el.outerHTML = `<div class="show-empty" style="margin-bottom:20px"><span class="ic">${ic('play')}</span><div><b>We're live now!</b><small>Jump in on Whatnot.</small></div></div>`; clearInterval(timer); return; }
    el.innerHTML = u.map(([ms, l]) => { const v = Math.floor(d / ms); d -= v * ms; return `<div><b>${String(v).padStart(2, '0')}</b><span>${l}</span></div>`; }).join('');
  };
  tick(); timer = setInterval(tick, 1000);
  const tz = { timeZone: 'America/New_York' };
  $('#shows').innerHTML = list.slice(0, 4).map((s, i) => { const d = new Date(s.date);
    const t = d.toLocaleTimeString('en-US', { ...tz, hour: 'numeric', minute: '2-digit' }) + ' ET';
    return `<div class="show"><div class="d"><small>${d.toLocaleString('en-US', { ...tz, month: 'short' }).toUpperCase()}</small><b>${d.toLocaleString('en-US', { ...tz, day: 'numeric' })}</b></div><div class="t">${esc(s.title)}<small>${t}${s.note ? ' · ' + esc(s.note) : ''}</small></div><button class="remind" data-i="${i}" aria-label="Remind me">${ic('bell')}<span class="lbl">Remind me</span></button></div>`; }).join('');
  $$('#shows .remind').forEach(b => b.onclick = () => { const s = list[+b.dataset.i]; const on = b.classList.toggle('on'); b.innerHTML = ic(on ? 'check' : 'bell') + `<span class="lbl">${on ? 'Reminded' : 'Remind me'}</span>`; if (on) { const ok = wa(`Hi! Please remind me about your Whatnot show "${s.title}".`); if (!ok) b.classList.remove('on'); } });
}

/* ---------- discounted items ---------- */
function renderDeals() {
  const sec = $('#deals'); if (!sec) return;
  const list = P.filter(p => p.category === 'discount' && !isSold(p)).sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')));
  sec.hidden = !list.length; if (!list.length) return;
  $('#dealsCount').textContent = list.length;
  $('#dealsGrid').innerHTML = list.slice(0, 24).map(p => `<article class="deal" data-open="${esc(p.id)}">
    <div class="deal-img"><img src="${img(p)}" alt="${esc(p.title)}" loading="lazy">${isHeld(p) ? '<span class="deal-hold">On hold</span>' : ''}</div>
    <div class="deal-b"><h4>${esc(p.title)}</h4><div class="deal-row"><b>${p.price == null ? 'Ask' : fmt(p.price)}</b>${p.price != null && !isHeld(p) ? `<button class="deal-add" data-add="${esc(p.id)}" aria-label="Add to cart">${ic('plus')}</button>` : ''}</div></div></article>`).join('');
  bindCards($('#dealsGrid'));
  $('#dealsAll').onclick = () => pickCat('discount');
}

/* ---------- filters + grid ---------- */
function renderChips() {
  const used = CATS.filter(c => P.some(p => p.category === c.id));
  const all = [{ id: 'all', short: 'All' }, ...used];
  $('#chips').innerHTML = (saved.size ? [{ id: 'saved', short: 'Saved' }] : []).concat(all).map(c => {
    const on = c.id === 'saved' ? state.saved : (!state.saved && state.cat === c.id);
    const n = c.id === 'all' ? P.length : c.id === 'saved' ? [...saved].filter(byId).length : P.filter(p => p.category === c.id).length;
    const ph = P.find(p => (c.id === 'saved' ? saved.has(p.id) : c.id !== 'all' && p.category === c.id) && !isSold(p) && (p.images || []).length);
    return `<button class="chip ${on ? 'on' : ''}" aria-pressed="${on}" data-c="${c.id}">${ph ? `<img src="${img(ph)}" alt="">` : `<span class="all">${ic('grid')}</span>`}<span>${esc(c.id === 'all' ? 'Everything' : c.name || c.short)}<small>${n}</small></span></button>`;
  }).join('');
  $$('#chips .chip').forEach(b => b.onclick = () => b.dataset.c === 'saved' ? showSaved() : pickCat(b.dataset.c, true));
}
function goShop() { const y = $('#shop').getBoundingClientRect().top + scrollY - (isM() ? 62 : 72); scrollTo({ top: y, behavior: 'smooth' }); }
function pickCat(id, stay) { state.cat = id; state.saved = false; renderChips(); render(); if (!stay) goShop(); else { const c = [...$$('.chip')].find(x => x.classList.contains('on')); c && c.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' }); } }
function showSaved() { if (!saved.size) { toast('Tap the heart on any product to save it'); return; } state.saved = true; state.cat = 'all'; renderChips(); render(); goShop(); }
function clearF(k) { if (k === 'budget') { state.budget = null; $('#budget').value = ''; } if (k === 'q') { state.q = ''; $$('.qinput').forEach(i => i.value = ''); } if (k === 'lots') { state.lots = false; $('#lotsOnly').checked = false; } render(); }

function priceHTML(p) {
  if (p.price === null || p.price === undefined || p.price === '') return `<span class="price ask">Price on request</span>`;
  return `<span class="price">${p.price_from ? '<small class="from">from </small>' : ''}${fmt(p.price)}</span>${p.msrp ? `<span class="msrp">${fmt(p.msrp)}</span>` : ''}`;
}
function btnHTML(p, long) {
  if (isSold(p)) return '<button class="add sold" disabled>Sold out</button>';
  if (isHeld(p)) return `<button class="add hold" disabled>${ic('clock')}On hold</button>`;
  if (p.price === null || p.price === undefined || p.price === '') return `<button class="add ask" data-ask="${esc(p.id)}">${ic('wa')}Ask for price</button>`;
  return `<button class="add" data-add="${esc(p.id)}">${long ? 'Add to cart' : 'Add to cart'}</button>`;
}

function render() {
  let list = P.filter(p => (state.saved ? saved.has(p.id) : (state.cat === 'all' || p.category === state.cat)) && (!state.lots || LOTS.includes(p.kind))
    && (!state.budget || (p.price !== null && p.price >= state.budget.min && p.price < state.budget.max))
    && [p.title, p.description, p.condition, catName(p.category), KIND[p.kind]].join(' ').toLowerCase().includes(state.q));
  const s = state.sort, v = p => p.price ?? 1e9;
  if (s === 'feat') list.sort((a, b) => (isSold(a) - isSold(b)) || ((b.featured ? 1 : 0) - (a.featured ? 1 : 0)) || ((a.sort ?? 999) - (b.sort ?? 999)));
  if (s === 'new') list.sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')));
  if (s === 'low') list.sort((a, b) => v(a) - v(b));
  if (s === 'high') list.sort((a, b) => (b.price ?? 0) - (a.price ?? 0));
  const tags = []; if (state.budget) tags.push(`<button data-clear="budget">${state.budget.label} ${ic('x')}</button>`);
  if (state.q) tags.push(`<button data-clear="q">"${esc(state.q)}" ${ic('x')}</button>`); if (state.lots) tags.push(`<button data-clear="lots">Bulk lots ${ic('x')}</button>`);
  const avail = list.filter(p => !isSold(p)).length;
  $('#resLine').innerHTML = `<span>${avail} available${list.length > avail ? `, ${list.length - avail} sold` : ''}</span>${tags.join('')}`;
  $$('#resLine [data-clear]').forEach(b => b.onclick = () => clearF(b.dataset.clear));
  const lead = list.length > 4 && state.cat === 'all' && !state.saved && !state.q && !state.lots && !state.budget && s === 'feat';
  $('#grid').innerHTML = list.length ? list.map((p, i) => {
    const sold = isSold(p), q = p.kind === 'item' ? null : p.quantity, big = lead && i === 0;
    return `<article class="card ${big ? 'big' : ''} ${sold ? 'is-sold' : ''}">
      <div class="media" data-open="${esc(p.id)}"><img src="${img(p)}" alt="" loading="${i < 4 ? 'eager' : 'lazy'}">${stateTag(p)}
        <button class="heart ${saved.has(p.id) ? 'on' : ''}" data-save="${esc(p.id)}" aria-label="Save ${esc(p.title)}">${ic('heart')}</button>
        <div class="price-tag">${priceHTML(p)}</div></div>
      <div class="body">
        <h3><button data-open="${esc(p.id)}">${esc(p.title)}</button></h3>
        <p class="meta">${esc(kindLine(p))}${!sold && typeof q === 'number' && q > 0 ? `<span class="${q <= 2 ? 'few' : ''}">${q <= 2 ? 'Only ' : ''}${q} left</span>` : ''}${pct(p) ? `<span class="few">${pct(p)}% off retail</span>` : ''}</p>
        ${big ? `<p class="desc">${esc(p.description || '')}</p>` : ''}
        ${btnHTML(p)}
      </div></article>`;
  }).join('') + `<div class="fill" id="fill"><div><h3>Looking for something else?</h3><p>Tell us what you resell and we’ll message you when it lands.</p></div><button class="btn btn-line js-ask">${ic('wa')}Message us</button></div>`
    : `<div class="empty"><h3>Nothing matches those filters</h3><p>Clear a filter to see more, or message us and we’ll tell you what’s coming in.</p></div>`;
  const askB = $('#grid .js-ask'); if (askB) askB.onclick = () => wa(`Hi ${S.store_name || 'Legra Liquidations'}! I'm looking for something I didn't see on your website: `);
  fitFill();
  bindCards($('#grid'));
}
// the closing tile takes whatever columns the last row leaves empty
function fitFill() {
  const f = $('#fill'); if (!f) return;
  const cols = getComputedStyle($('#grid')).gridTemplateColumns.split(' ').length, big = $('#grid .big');
  const cells = $$('#grid .card').length + (big ? (cols > 2 ? 3 : 0) : 0);
  f.style.gridColumn = 'span ' + (cols - cells % cols);
}
addEventListener('resize', fitFill);
function bindCards(root) {
  root.querySelectorAll('[data-open]').forEach(el => el.onclick = e => { if (e.target.closest('[data-save],[data-add]')) return; openP(el.dataset.open); });
  root.querySelectorAll('[data-save]').forEach(el => el.onclick = e => { e.stopPropagation(); toggleSave(el.dataset.save, el); });
  root.querySelectorAll('[data-add]').forEach(el => el.onclick = e => { e.stopPropagation(); add(el.dataset.add, el.classList.contains('deal-add') ? null : el); });
  root.querySelectorAll('[data-ask]').forEach(el => el.onclick = () => askPrice(el.dataset.ask));
}
function askPrice(id) { const p = byId(id); wa(`Hi! I'm interested in "${p.title}". What's the price? ${shopUrl(id)}`); }

let qt; $$('.qinput').forEach(inp => inp.addEventListener('input', e => { state.q = e.target.value.toLowerCase().trim(); $$('.qinput').forEach(o => { if (o !== e.target) o.value = e.target.value; }); clearTimeout(qt); qt = setTimeout(() => { render(); if (!isM()) goShop(); }, 180); }));
$('#lotsOnly').addEventListener('change', e => { state.lots = e.target.checked; render(); });
$('#sort').addEventListener('change', e => { state.sort = e.target.value; render(); });
$('#searchBtn').onclick = () => { goShop(); setTimeout(() => $('#mq').focus(), 450); };

/* ---------- saved ---------- */
function toggleSave(id, btn) {
  saved.has(id) ? saved.delete(id) : saved.add(id); LS.set('legra_saved', [...saved]);
  $$(`[data-save="${CSS.escape(id)}"]`).forEach(h => h.classList.toggle('on', saved.has(id)));
  if (btn) btn.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.3)' }, { transform: 'scale(1)' }], { duration: 350 });
  updSaved(); toast(saved.has(id) ? 'Saved to your list' : 'Removed from saved'); renderChips(); if (state.saved) { if (!saved.size) state.saved = false; render(); }
}
function updSaved() { const n = [...saved].filter(byId).length; const sc = $('#savedCnt'); sc.textContent = n || ''; sc.dataset.n = n; }
$('#savedBtn').onclick = showSaved;

/* ---------- cart + checkout ---------- */
function saveCart() { LS.set('legra_cart', cart); }
function add(id, btn, q = 1) {
  const p = byId(id); if (!p || isSold(p) || isHeld(p) || p.price == null) return;
  const it = cart.find(c => c.id === id); const have = it ? it.q : 0;
  if (have + q > maxQ(p)) { toast('Only ' + maxQ(p) + ' available'); return; }
  it ? it.q += q : cart.push({ id, q }); D.track('cart', { product_id: id, value: (p.price || 0) * q }); saveCart(); drawCart(); bump();
  if (btn && btn.classList) { const h = btn.innerHTML; btn.classList.add('done'); btn.innerHTML = ic('check') + 'Added'; setTimeout(() => { btn.classList.remove('done'); btn.innerHTML = h; }, 1300); }
  toast('Added to cart');
}
function bump() { $$('#cartBtn,#cartBtnM').forEach(b => b.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.18)' }, { transform: 'scale(1)' }], { duration: 420 })); }
function cleanCart() { cart = cart.filter(c => { const p = byId(c.id); return p && !isSold(p) && !isHeld(p) && p.price != null; }); saveCart(); }
const subtotal = () => cart.reduce((a, c) => a + byId(c.id).price * c.q, 0);

function drawCart() {
  const n = cart.reduce((a, c) => a + c.q, 0); $$('.cnt').forEach(e => { e.textContent = n || ''; e.dataset.n = n; });
  $('#dCount').textContent = n + ' item' + (n !== 1 ? 's' : '');
  if (drawerView === 'done') return;
  if (!cart.length) { drawerView = 'cart'; $('#items').innerHTML = `<div class="d-empty"><h4>Your cart is empty</h4><p>Add a pallet, tote or single item to start an order.</p><a href="#shop" data-close class="btn btn-navy">See what’s in stock</a></div>`; $('#dfoot').innerHTML = ''; bindClose(); return; }
  if (drawerView === 'checkout') return drawCheckout();
  $('#items').innerHTML = cart.map(c => { const p = byId(c.id); return `<div class="ci"><img src="${img(p)}" alt=""><div class="mid"><h4>${esc(p.title)}</h4><small>${esc(p.condition || KIND[p.kind] || '')} · ${esc(uLabel(p))}</small><div><div class="qty"><button data-q="-1" data-id="${esc(p.id)}" aria-label="Less">${ic('minus')}</button><b>${c.q}</b><button data-q="1" data-id="${esc(p.id)}" aria-label="More">${ic('plus')}</button></div></div></div><div style="text-align:right"><div class="p">${fmt(p.price * c.q)}</div><button class="rm" data-rm="${esc(p.id)}">${ic('trash')}Remove</button></div></div>`; }).join('');
  $$('#items [data-q]').forEach(b => b.onclick = () => { const it = cart.find(c => c.id === b.dataset.id), p = byId(b.dataset.id), d = +b.dataset.q; if (d > 0 && it.q >= maxQ(p)) { toast('Only ' + maxQ(p) + ' available'); return; } it.q += d; if (it.q <= 0) cart = cart.filter(c => c !== it); saveCart(); drawCart(); });
  $$('#items [data-rm]').forEach(b => b.onclick = () => { cart = cart.filter(c => c.id !== b.dataset.rm); saveCart(); drawCart(); });
  $('#dfoot').innerHTML = `<div class="fulfil"><button class="${fulfil === 'pickup' ? 'on' : ''}" data-f="pickup">${ic('pin')}<span>Local pickup<small>${esc(S.pickup_note || 'By appointment')}</small></span></button><button class="${fulfil === 'delivery' ? 'on' : ''}" data-f="delivery">${ic('truck')}<span>Delivery<small>Ask for a quote</small></span></button></div>
  <div class="line"><span>Subtotal</span><span>${fmt(subtotal())}</span></div>
  <div class="line"><span>${fulfil === 'pickup' ? 'Pickup' : 'Delivery'}</span><span>${fulfil === 'pickup' ? 'Free' : 'Quoted'}</span></div>
  <div class="line total"><span>Total</span><span>${fmt(subtotal())}</span></div>
  <button class="btn btn-gold" style="width:100%" id="goCheckout">Continue ${ic('arrow')}</button>`;
  $$('#dfoot [data-f]').forEach(b => b.onclick = () => { fulfil = b.dataset.f; drawCart(); });
  $('#goCheckout').onclick = () => { drawerView = 'checkout'; drawCart(); };
}
function drawCheckout() {
  const f = LS.get('legra_buyer', {});
  $('#items').innerHTML = `<button class="back-link" id="coBack">${ic('chevl')}Back to cart</button>
  <form class="co-form" id="coForm">
    <div><label>Your name</label><input name="name" required autocomplete="name" value="${esc(f.name || '')}"></div>
    <div><label>Phone / WhatsApp</label><input name="phone" type="tel" required autocomplete="tel" value="${esc(f.phone || '')}"></div>
    ${cardOn() ? `<div><label>Email (optional, for your receipt)</label><input name="email" type="email" autocomplete="email" value="${esc(f.email || '')}"></div>` : ''}
    ${fulfil === 'delivery' ? `<div><label>Delivery ZIP code</label><input name="zip" inputmode="numeric" required value="${esc(f.zip || '')}"></div>` : ''}
    <div><label>Notes (optional)</label><textarea name="note" placeholder="${fulfil === 'pickup' ? 'Best day/time to pick up…' : 'Address details, questions…'}"></textarea></div>
    <div class="co-sum">${cart.map(c => { const p = byId(c.id); return `<div><span>${c.q} × ${esc(p.title)}</span><b>${fmt(p.price * c.q)}</b></div>`; }).join('')}<div style="border-top:1px solid var(--line);margin-top:6px;padding-top:8px"><span>${fulfil === 'pickup' ? 'Local pickup' : 'Delivery (quoted)'}</span><b>${fmt(subtotal())}</b></div></div>
  </form>`;
  $('#dfoot').innerHTML = cardOn()
    ? `<button class="btn btn-gold" style="width:100%" id="coCard">${ic('card')}Pay now with card · ${fmt(subtotal())}</button><p class="co-or">Card, Apple Pay or Google Pay. Secure checkout by Stripe. Items are held for you for 30 minutes while you pay.</p><button class="btn btn-wa" style="width:100%" id="coSend">${ic('wa')}Or order on WhatsApp and pay at pickup</button>`
    : `${payHTML()}<button class="btn btn-wa" style="width:100%" id="coSend">${ic('wa')}Place order on WhatsApp</button><p style="font-size:12px;color:var(--muted);text-align:center;margin-top:10px">No payment is taken on this site. ${esc(S.payment_note || '')}</p>`;
  $('#coBack').onclick = () => { drawerView = 'cart'; drawCart(); };
  $('#coSend').onclick = sendOrder;
  if ($('#coCard')) $('#coCard').onclick = payCard;
}
function payHTML() {
  const m = S.payment_methods || []; if (!m.length) return '';
  return `<div class="pay-box"><b>${ic('card')}Accepted payments</b><div class="pay-tags">${m.map(x => `<span>${esc(x)}</span>`).join('')}</div></div>`;
}
const cardOn = () => D.mode === 'live' && !!S.card_checkout && fulfil === 'pickup';
async function payCard() {
  const form = $('#coForm'); if (!form.reportValidity()) return;
  const fd = Object.fromEntries(new FormData(form)); LS.set('legra_buyer', { name: fd.name, phone: fd.phone, zip: fd.zip, email: fd.email });
  const btn = $('#coCard'), h = btn.innerHTML; btn.disabled = true; btn.innerHTML = 'Opening secure checkout…';
  try {
    const r = await D.checkout('start', { items: cart.map(c => ({ id: c.id, qty: c.q })), name: fd.name, phone: fd.phone, email: fd.email || '', note: fd.note || '' });
    D.track('order', { value: subtotal() });
    location.href = r.url;
  } catch (e) {
    btn.disabled = false; btn.innerHTML = h;
    toast(e.message || 'Payment could not start');
    if (e.status === 409) { try { P = await D.products(); cleanCart(); render(); renderDeals(); drawCart(); } catch (er) { /* sin red */ } }
  }
}
async function payReturn() {
  const q = new URLSearchParams(location.search), sid = q.get('paid'), cancelled = q.get('checkout') === 'cancelled', oid = q.get('order');
  if (!sid && !cancelled) return;
  history.replaceState(null, '', location.pathname + location.hash);
  if (cancelled) {
    if (oid) { try { await D.checkout('cancel', { order_id: oid }); P = await D.products(); render(); renderDeals(); } catch (e) { /* el webhook lo libera igual */ } }
    toast('Payment cancelled. Your cart is still here.'); openCart(); return;
  }
  cart = []; saveCart(); drawerView = 'done'; openCart();
  $('#items').innerHTML = `<div class="co-done"><div class="big">${ic('clock')}</div><h4>Confirming your payment…</h4></div>`; $('#dfoot').innerHTML = '';
  let r = null; for (let i = 0; i < 3 && !(r && r.paid); i++) { try { r = await D.checkout('status', { session_id: sid }); } catch (e) { /* reintenta */ } if (!(r && r.paid)) await new Promise(ok => setTimeout(ok, 1500)); }
  $('#items').innerHTML = r && r.paid
    ? `<div class="co-done"><div class="big">${ic('check')}</div><h4>Payment received!</h4><p>${(r.items || []).map(esc).join('<br>')}<br><b>${fmt(r.amount)}</b> paid. We'll text you to schedule your pickup${S.address ? ' at ' + esc(S.address) : ''}.</p><button class="btn btn-navy" data-close>Keep shopping</button></div>`
    : `<div class="co-done"><div class="big">${ic('clock')}</div><h4>Thanks! We're confirming your payment</h4><p>If you were charged, your order is safe and we'll text you to schedule pickup. Questions? Message us on WhatsApp.</p><button class="btn btn-navy" data-close>Keep shopping</button></div>`;
  bindClose();
  try { P = await D.products(); render(); renderDeals(); } catch (e) { /* sin red */ }
}
async function sendOrder() {
  const form = $('#coForm'); if (!form.reportValidity()) return;
  const fd = Object.fromEntries(new FormData(form)); LS.set('legra_buyer', { name: fd.name, phone: fd.phone, zip: fd.zip });
  const items = cart.map(c => { const p = byId(c.id); return { id: p.id, title: p.title, qty: c.q, price: p.price }; });
  const total = subtotal();
  const msg = [`Hi ${S.store_name || 'Legra Liquidations'}! I'd like to order:`, ...items.map(i => `• ${i.qty} × ${i.title} — ${fmt(i.price * i.qty)}`), `Total: ${fmt(total)}`, `${fulfil === 'pickup' ? 'Local pickup' : 'Delivery to ZIP ' + (fd.zip || '')}`, `Name: ${fd.name}`, `Phone: ${fd.phone}`, fd.note ? `Note: ${fd.note}` : '', 'Please send me the payment details.'].filter(Boolean).join('\n');
  const btn = $('#coSend'); btn.disabled = true;
  D.track('order', { value: total });
  try { await D.createOrder({ customer_name: fd.name, phone: fd.phone, fulfillment: fulfil, zip: fd.zip || null, note: fd.note || null, items, subtotal: total }); } catch (e) { console.warn('Order not saved', e); }
  const ok = wa(msg); btn.disabled = false; if (!ok) return;
  cart = []; saveCart(); drawerView = 'done';
  $('#items').innerHTML = `<div class="co-done"><div class="big">${ic('check')}</div><h4>Order sent!</h4><p>Finish sending the message in WhatsApp. We'll confirm availability and send you the payment details privately, then schedule your pickup or delivery.</p><button class="btn btn-navy" data-close>Keep shopping</button></div>`;
  $('#dfoot').innerHTML = ''; bindClose(); drawCart();
}
function bindClose() { $$('#items [data-close]').forEach(b => b.onclick = () => closeAll()); }
function lock(on) { document.body.classList.toggle('lock', on); }
function openCart() { closeModal(); if (drawerView === 'done') drawerView = 'cart'; drawCart(); $('#drawer').classList.add('on'); $('#scrim').classList.add('on'); lock(true); }
function closeModal() { $('#modal').classList.remove('on'); if (location.hash.startsWith('#p=')) history.replaceState(null, '', location.pathname + location.search); }
function closeAll() { $('#drawer').classList.remove('on'); $('#scrim').classList.remove('on'); closeModal(); toggleMenu(false); lock(false); if (drawerView === 'done') { drawerView = 'cart'; drawCart(); } }
$('#cartBtn').onclick = openCart; $('#cartBtnM').onclick = openCart; $('#scrim').onclick = closeAll; $('#drawerClose').onclick = closeAll;
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeAll(); });

function swipeClose(el) {
  let y0 = null, dy = 0;
  el.addEventListener('touchstart', e => { if (e.target.closest('.gal')) return; const sc = el.querySelector('.d-items') || el; if ((el.scrollTop > 0) || (sc !== el && sc.contains(e.target) && sc.scrollTop > 0)) return; y0 = e.touches[0].clientY; dy = 0; el.style.transition = 'none'; }, { passive: true });
  el.addEventListener('touchmove', e => { if (y0 === null) return; dy = e.touches[0].clientY - y0; if (dy > 0 && isM()) el.style.transform = `translateY(${dy}px)`; }, { passive: true });
  el.addEventListener('touchend', () => { if (y0 === null) return; el.style.transition = ''; el.style.transform = ''; if (dy > 110 && isM()) closeAll(); y0 = null; });
}
swipeClose($('#drawer')); swipeClose($('#mbox'));

/* ---------- manifest ---------- */
const num = v => { const n = Number(String(v ?? '').replace(/[^\d.\-]/g, '')); return isFinite(n) ? n : 0; };
function manifestHTML(p) {
  const rows = (p.manifest || []).map(m => Array.isArray(m) ? { item: m[0], qty: m[1], msrp: m[2] } : m).filter(m => m && m.item);
  const file = p.manifest_file;
  if (!rows.length && !file) return '';
  const hasRetail = rows.some(m => m.msrp), units = rows.reduce((a, m) => a + (num(m.qty) || 0), 0);
  const total = rows.reduce((a, m) => a + num(m.msrp) * (num(m.qty) || 1), 0);
  const dl = file ? `<a href="${D.img(file)}" target="_blank" rel="noopener" download>${ic('download')}${/\.pdf($|\?)/i.test(p.manifest_file_name || file) ? 'View PDF' : 'Download'}</a>` : '';
  if (!rows.length) return `<div class="man-file"><span class="ic">${ic('list')}</span><div><b>Full manifest available</b><small>${esc(p.manifest_file_name || 'Manifest file')}</small></div>${dl}</div>`;
  const show = rows.slice(0, 60);
  return `<div class="man-t">What's inside ${dl}</div>
  <div class="man-sum"><div><b>${rows.length}</b><span>Products</span></div><div><b>${units || '—'}</b><span>Units</span></div>${hasRetail ? `<div><b>${fmt(total)}</b><span>Retail value</span></div>` : ''}</div>
  <div class="man-wrap"><table class="man"><tr><th>Item</th><th>Qty</th>${hasRetail ? '<th>Retail</th><th>Total</th>' : ''}</tr>${show.map(m => `<tr><td>${esc(m.item)}</td><td>${esc(m.qty ?? '')}</td>${hasRetail ? `<td>${m.msrp ? fmt(num(m.msrp)) : ''}</td><td>${m.msrp ? fmt(num(m.msrp) * (num(m.qty) || 1)) : ''}</td>` : ''}</tr>`).join('')}</table></div>
  ${rows.length > show.length ? `<p class="man-more">+ ${rows.length - show.length} more items in the full manifest</p>` : ''}`;
}

/* ---------- product sheet ---------- */
function openP(id) {
  const p = byId(id); if (!p) return; D.track('view', { product_id: id });
  const ims = (p.images && p.images.length ? p.images : ['assets/brand/logo.jpg']).map(D.img);
    $('#mbox').innerHTML = `<button class="x m-close" aria-label="Close">${ic('x')}</button>
  <div class="m-img"><span class="m-grab m-only" style="display:block"></span>
    <div class="gal" id="gal">${ims.map(u => `<img src="${u}" alt="${esc(p.title)}">`).join('')}</div>
    ${ims.length > 1 ? `<button class="gal-nav l d-only" data-g="-1" aria-label="Previous">${ic('chevl')}</button><button class="gal-nav r d-only" data-g="1" aria-label="Next">${ic('chev')}</button><div class="gal-dots">${ims.map((_, i) => `<i class="${i ? '' : 'on'}"></i>`).join('')}</div>` : ''}
  </div>
  <div class="m-body">${stateTag(p)}
  <h2 id="mTitle">${esc(p.title)}</h2>
  <div class="m-price"><div class="price-tag">${priceHTML(p)}</div>${pct(p) ? `<span>${pct(p)}% off retail</span>` : ''}</div>
  <p class="desc">${esc(p.description || '')}</p>
  <dl class="kv"><div><dt>You get</dt><dd>${esc(uLabel(p))}</dd></div><div><dt>Condition</dt><dd>${esc(p.condition || 'Ask us')}</dd></div><div><dt>Category</dt><dd>${esc(catName(p.category))}</dd></div><div><dt>Pickup</dt><dd>${esc(S.pickup_note || 'By appointment')}</dd></div></dl>
  ${manifestHTML(p)}
  <div class="m-cta"><button class="heart ${saved.has(p.id) ? 'on' : ''}" data-save="${esc(p.id)}" aria-label="Save">${ic('heart')}</button><button class="heart" id="shareBtn" aria-label="Share">${ic('ext')}</button>
  ${btnHTML(p, true)}</div>
  ${p.pay_link && !isSold(p) && !isHeld(p) ? `<a class="btn btn-pay" href="${esc(p.pay_link)}" target="_blank" rel="noopener">${ic('card')}Pay online now</a>` : ''}
  </div>`;
  const box = $('#mbox');
  box.querySelector('.m-close').onclick = closeAll;
  box.querySelectorAll('[data-save]').forEach(el => el.onclick = () => toggleSave(el.dataset.save, el));
  box.querySelectorAll('[data-add]').forEach(el => el.onclick = () => { add(el.dataset.add); openCart(); });
  box.querySelectorAll('[data-ask]').forEach(el => el.onclick = () => askPrice(el.dataset.ask));
  $('#shareBtn').onclick = async () => { const url = shopUrl(p.id); try { if (navigator.share) await navigator.share({ title: p.title, url }); else { await navigator.clipboard.writeText(url); toast('Link copied'); } } catch (e) {} };
  const gal = $('#gal'), dots = box.querySelectorAll('.gal-dots i');
  gal.addEventListener('scroll', () => { const i = Math.round(gal.scrollLeft / gal.clientWidth); dots.forEach((d, k) => d.classList.toggle('on', k === i)); }, { passive: true });
  box.querySelectorAll('[data-g]').forEach(b => b.onclick = () => gal.scrollBy({ left: +b.dataset.g * gal.clientWidth, behavior: 'smooth' }));
  box.scrollTop = 0; $('#modal').classList.add('on'); $('#scrim').classList.add('on'); lock(true);
  history.replaceState(null, '', '#p=' + encodeURIComponent(id));
}
$('#modal').addEventListener('click', e => { if (e.target.id === 'modal') closeAll(); });

/* ---------- menu ---------- */
function toggleMenu(on) { $('#mnav').classList.toggle('on', on); lock(on); }
$('#menuBtn').onclick = () => toggleMenu(true); $('#mnavClose').onclick = () => toggleMenu(false);
$$('#mnav a.big').forEach(a => a.addEventListener('click', () => toggleMenu(false)));

/* ---------- calculator ---------- */
function animNum(el, to) { const from = +el.dataset.v || 0; el.dataset.v = to; const t0 = performance.now(); (function f(t) { const k = Math.min(1, (t - t0) / 450), e = 1 - Math.pow(1 - k, 3), v = from + (to - from) * e; el.textContent = (v < 0 ? '-' : '') + fmt(Math.abs(v)); if (k < 1) requestAnimationFrame(f); })(t0); }
function setupCalc() {
  const loads = P.filter(p => p.price != null && !isSold(p));
  $('#cLoad').innerHTML = loads.map(p => `<option value="${esc(p.id)}">${esc(p.title)} — ${fmt(p.price)}</option>`).join('');
  const def = () => { const p = byId($('#cLoad').value); if (!p) return; $('#cResale').value = Math.round((p.msrp ? p.msrp * 0.5 : p.price * 2) / 10) * 10; };
  $('#cLoad').addEventListener('input', () => { def(); calc(); });
  ['cResale', 'cThru', 'cFee'].forEach(id => $('#' + id).addEventListener('input', calc));
  def(); calc();
}
function calc() {
  const p = byId($('#cLoad').value); if (!p) return;
  const r = +$('#cResale').value || 0, t = +$('#cThru').value, f = +$('#cFee').value;
  [['cThru', 40, 100], ['cFee', 0, 25]].forEach(([id, a, b]) => { const el = $('#' + id); el.style.setProperty('--p', ((el.value - a) / (b - a) * 100) + '%'); });
  $('#oThru').textContent = t + '%'; $('#oFee').textContent = f + '%';
  const rev = r * t / 100, fees = rev * f / 100, profit = rev - fees - p.price, roi = Math.round(profit / p.price * 100);
  $('#oCost').textContent = fmt(p.price); $('#oRev').textContent = fmt(rev); $('#oFees').textContent = '−' + fmt(fees);
  animNum($('#oProfit'), profit); $('#oProfit').classList.toggle('neg', profit < 0);
  $('#oRoi').textContent = roi + '% return on cost';
}

/* ---------- forms -> WhatsApp ---------- */
$('#quoteForm').onsubmit = e => { e.preventDefault(); const f = Object.fromEntries(new FormData(e.target)); if (wa(`Hi! Bulk quote request:\nName: ${f.name}\nPhone: ${f.phone}\nLooking for: ${f.what}\nQuantity: ${f.qty}${f.zip ? '\nZIP: ' + f.zip : ''}`)) e.target.reset(); };
$('#alertForm').onsubmit = e => { e.preventDefault(); const f = Object.fromEntries(new FormData(e.target)); if (wa(`Hi! I'm ${f.name}. Please add me to your new arrivals list.`)) e.target.reset(); };

/* ---------- toast ---------- */
let tt; function toast(m) { $('#toastT').textContent = m; $('#toast').classList.add('on'); clearTimeout(tt); tt = setTimeout(() => $('#toast').classList.remove('on'), 2300); }
window.toast = toast;

/* ---------- scroll ---------- */
let lastY = 0; const bnav = $('#bnav'), hdr = $('#hdr');
addEventListener('scroll', () => { const y = scrollY; hdr.classList.toggle('scrolled', y > 10);
  if (y > lastY + 8 && y > 500) bnav.classList.add('hide'); else if (y < lastY - 8) bnav.classList.remove('hide'); lastY = y;
  let cur = 'top'; [['shop', 'shop'], ['live', 'live']].forEach(([id, k]) => { const r = $('#' + id).getBoundingClientRect(); if (r.top < innerHeight * .5 && r.bottom > innerHeight * .3) cur = k; });
  $$('#bnav a').forEach(a => a.classList.toggle('on', a.dataset.sec === cur)); }, { passive: true });
const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { threshold: .08 });
$$('.reveal').forEach(el => io.observe(el));

/* ---------- boot ---------- */
(async function boot() {
  try {
    [P, S] = await Promise.all([D.products(), D.settings()]);
  } catch (e) {
    console.error(e); $('#grid').innerHTML = `<div class="empty">${ic('alert')}We couldn't load the products. Please refresh the page.</div>`; return;
  }
  CATS = S.categories || [];
  D.track('visit');
  cleanCart(); renderChrome(); renderDeals(); renderChips(); render(); updSaved(); drawCart(); setupCalc();
  const m = location.hash.match(/^#p=(.+)$/); if (m) openP(decodeURIComponent(m[1]));
  payReturn();
})();
})();
