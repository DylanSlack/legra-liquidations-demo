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
const COND_C = { 'New': 'green', 'Like New': 'green', 'Overstock': 'green', 'Open Box': 'navy', 'Shelf Pulls': 'navy', 'Customer Returns': 'red', 'Mixed': 'gold', 'As Is': 'red' };
const BUDGETS = [{ id: 'b1', label: 'Under $100', min: 0, max: 100, sub: 'Kids & small deals', cls: '' }, { id: 'b2', label: '$100–$300', min: 100, max: 300, sub: 'Totes & scooters', cls: 'alt' }, { id: 'b3', label: '$300–$600', min: 300, max: 600, sub: 'E-bikes & more', cls: '' }, { id: 'b4', label: '$600+', min: 600, max: 1e9, sub: 'Full pallets', cls: 'alt2' }];
const LOTS = ['pallet', 'tote', 'box', 'truckload'];

let P = [], S = {}, CATS = [];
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
const pill = p => p.condition ? `<span class="pill ${COND_C[p.condition] || 'soft'}">${esc(p.condition)}</span>` : `<span class="pill navy">${KIND[p.kind] || 'Deal'}</span>`;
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
  const icons = ['truck', 'flame', 'play', 'layers', 'tag', 'star'];
  const row = ann.map((t, i) => `<span>${ic(icons[i % icons.length])}${esc(t)}</span>`).join('');
  $('#ann').innerHTML = row + row;

  const feat = P.filter(p => !isSold(p) && (p.images || []).length);
  const a = feat.find(p => p.kind === 'pallet') || feat[0], b = feat.find(p => p !== a && p.featured) || feat[1] || a;
  const heroV = a ? `<div class="sticker"><div><small>Below</small><big>Retail</big><small>Prices</small></div></div>
   <div class="hv-card hv-a"><img src="${img(a)}" alt="${esc(a.title)}"></div>
   <div class="hv-card hv-b"><img src="${img(b)}" alt="${esc(b.title)}"></div>
   <div class="tag-float"><div class="ic">${ic('pin')}</div><div>Local pickup<small>${esc(S.pickup_note || 'By appointment')}</small></div></div>` : '';
  $('#heroD').innerHTML = heroV; $('#heroM').innerHTML = heroV;

  const TRUST = [['image', 'Real photos', 'What you see is what you get'], ['pin', 'Local pickup', S.pickup_note || 'By appointment'], ['wa', 'Easy ordering', 'Confirm on WhatsApp'], ['layers', 'Bulk deals', 'Pallets & totes'], ['play', 'Live on Whatnot', 'Bid on bins & lots']];
  $('#trust').innerHTML = TRUST.map(t => `<div class="t-item"><span class="ic">${ic(t[0])}</span><div>${t[1]}<small>${esc(t[2])}</small></div></div>`).join('');

  const used = CATS.filter(c => P.some(p => p.category === c.id && !isSold(p)));
  $('#cats').innerHTML = used.map(c => { const n = P.filter(p => p.category === c.id && !isSold(p)).length; return `<button class="cat" data-cat="${c.id}"><div class="ic">${ic(c.icon || 'box')}</div><h3>${esc(c.name)}</h3><span>${n} available ${ic('chev')}</span></button>`; }).join('');
  $$('#cats .cat').forEach(b => b.onclick = () => pickCat(b.dataset.cat));
  $('#budget').innerHTML = BUDGETS.map(b => `<button class="bud ${b.cls}" data-b="${b.id}"><small>Shop by budget</small><b>${b.label}</b><span>${b.sub} ${ic('arrow')}</span></button>`).join('');
  $$('#budget .bud').forEach(b => b.onclick = () => pickBudget(b.dataset.b));

  const STEPS = [['search', 'Pick your deal', 'Browse pallets, totes and single items with real photos from our warehouse.'], ['wa', 'Send your order', 'Add to cart and send it. We confirm availability with you on WhatsApp.'], ['cal', 'Pay & pick up', 'We agree on payment and a pickup time. Pallets are loaded for you.'], ['dollar', 'Resell & profit', 'Flip it on Whatnot, eBay, Marketplace, flea markets or your own bin store.']];
  $('#steps').innerHTML = STEPS.map(s => `<div class="step"><div class="ic">${ic(s[0])}</div><h3>${s[1]}</h3><p>${s[2]}</p></div>`).join('');

  const faq = S.faq || [];
  $('#faqs').innerHTML = faq.map(f => `<div class="faq"><button>${esc(f[0])}<span>${ic('plus')}</span></button><div class="ans"><p>${esc(f[1])}</p></div></div>`).join('');
  $$('#faqs .faq button').forEach(b => b.onclick = () => { const f = b.parentElement, a = f.querySelector('.ans'); const open = f.classList.toggle('open'); a.style.maxHeight = open ? a.scrollHeight + 'px' : 0; });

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
  $('#dealsCount').textContent = list.length + ' item' + (list.length > 1 ? 's' : '');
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
    return `<button class="chip ${on ? 'on' : ''}" data-c="${c.id}">${c.id === 'saved' ? ic('heart') : ''}${esc(c.short || c.name)}<span class="n">${n}</span></button>`;
  }).join('');
  $$('#chips .chip').forEach(b => b.onclick = () => b.dataset.c === 'saved' ? showSaved() : pickCat(b.dataset.c, true));
}
function goShop() { const y = $('#shop').getBoundingClientRect().top + scrollY - (isM() ? 8 : 60); scrollTo({ top: y, behavior: 'smooth' }); }
function pickCat(id, stay) { state.cat = id; state.saved = false; renderChips(); render(); if (!stay) goShop(); else { const c = [...$$('.chip')].find(x => x.classList.contains('on')); c && c.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' }); } }
function pickBudget(id) { state.budget = BUDGETS.find(b => b.id === id); state.cat = 'all'; state.saved = false; renderChips(); render(); goShop(); }
function showSaved() { if (!saved.size) { toast('Tap the heart on any product to save it'); return; } state.saved = true; state.cat = 'all'; renderChips(); render(); goShop(); }
function clearF(k) { if (k === 'budget') state.budget = null; if (k === 'q') { state.q = ''; $$('.qinput').forEach(i => i.value = ''); } if (k === 'lots') { state.lots = false; $('#lotsOnly').checked = false; } render(); }

function priceHTML(p) {
  if (p.price === null || p.price === undefined || p.price === '') return `<span class="price ask">Ask for price</span>`;
  return `<span class="price">${p.price_from ? '<small class="from">Starting at</small>' : ''}${fmt(p.price)}</span>${p.msrp ? `<span class="msrp">${fmt(p.msrp)}</span>` : ''}`;
}
function btnHTML(p, long) {
  if (isSold(p)) return '<button class="add sold" disabled>Sold out</button>';
  if (isHeld(p)) return `<button class="add hold" disabled>${ic('clock')}On hold</button>`;
  if (p.price === null || p.price === undefined || p.price === '') return `<button class="add ask" data-ask="${esc(p.id)}">${ic('wa')}Ask price</button>`;
  return `<button class="add" data-add="${esc(p.id)}">${ic(long ? 'cart' : 'plus')}${long ? 'Add to cart · ' + fmt(p.price) : 'Add<span class="lbl-long">&nbsp;to cart</span>'}</button>`;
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
  $('#resLine').innerHTML = `<span>${avail} available${list.length > avail ? ` · ${list.length - avail} sold` : ''}</span>${tags.join('')}`;
  $$('#resLine [data-clear]').forEach(b => b.onclick = () => clearF(b.dataset.clear));
  $('#grid').innerHTML = list.length ? list.map((p, i) => {
    const sold = isSold(p), n = (p.images || []).length, q = p.kind === 'item' ? null : p.quantity, lw = typeof q === 'number' && q > 0 && q <= 2;
    return `<article class="card" style="animation-delay:${i * 55}ms">
      <div class="media" data-open="${esc(p.id)}"><img src="${img(p)}" alt="${esc(p.title)}" loading="${i < 4 ? 'eager' : 'lazy'}">
        <div class="p-tl">${pill(p)}</div>
        <button class="heart ${saved.has(p.id) ? 'on' : ''}" data-save="${esc(p.id)}" aria-label="Save">${ic('heart')}</button>
        ${pct(p) ? `<div class="off">-${pct(p)}%<small>MSRP</small></div>` : ''}
        ${p.hot && !sold ? `<span class="hot">${ic('flame')}Hot</span>` : ''}
        ${n > 1 ? `<span class="img-count">${ic('image')}${n}</span>` : ''}
        ${sold ? '<div class="sold-ov">Sold out</div>' : isHeld(p) ? '<div class="reserved-ov">On hold</div>' : ''}
      </div>
      <div class="body">
        <div class="meta"><span>${esc(catName(p.category))}</span><span>${KIND[p.kind] || ''}</span></div>
        <h3 data-open="${esc(p.id)}">${esc(p.title)}</h3>
        <div class="specs"><span>${ic('box')}${esc(uLabel(p))}</span></div>
        ${!sold && typeof q === 'number' && q > 1 ? `<div class="stock"><div class="bar"><i style="width:${Math.min(100, q * 20)}%"></i></div><b class="${lw ? '' : 'ok'}">${q} left</b></div>` : (!sold && lw ? `<div class="stock"><div class="bar"><i style="width:15%"></i></div><b>Only ${q} left</b></div>` : '')}
        <div class="price-row">${priceHTML(p)}</div>
        ${btnHTML(p)}
      </div></article>`;
  }).join('') : `<div class="empty">${ic('box')}Nothing matches those filters right now.<br>New merchandise drops all the time.</div>`;
  bindCards($('#grid'));
}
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
$('#searchBtn').onclick = () => { goShop(); setTimeout(() => $('#mq').focus({ preventScroll: true }), 450); };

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
  if (!cart.length) { drawerView = 'cart'; $('#items').innerHTML = `<div class="d-empty">${ic('box')}<b style="color:var(--navy);font-size:18px">Your cart is empty</b><p style="margin:6px 0 18px">Grab a deal before someone else does.</p><a href="#shop" data-close class="btn btn-navy">Shop now</a></div>`; $('#dfoot').innerHTML = ''; bindClose(); return; }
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
    ${fulfil === 'delivery' ? `<div><label>Delivery ZIP code</label><input name="zip" inputmode="numeric" required value="${esc(f.zip || '')}"></div>` : ''}
    <div><label>Notes (optional)</label><textarea name="note" placeholder="${fulfil === 'pickup' ? 'Best day/time to pick up…' : 'Address details, questions…'}"></textarea></div>
    <div class="co-sum">${cart.map(c => { const p = byId(c.id); return `<div><span>${c.q} × ${esc(p.title)}</span><b>${fmt(p.price * c.q)}</b></div>`; }).join('')}<div style="border-top:1px solid var(--line);margin-top:6px;padding-top:8px"><span>${fulfil === 'pickup' ? 'Local pickup' : 'Delivery (quoted)'}</span><b>${fmt(subtotal())}</b></div></div>
  </form>`;
  $('#dfoot').innerHTML = `${payHTML()}<button class="btn btn-wa" style="width:100%" id="coSend">${ic('wa')}Place order on WhatsApp</button><p style="font-size:12px;color:var(--muted);text-align:center;margin-top:10px">No payment is taken on this site. ${esc(S.payment_note || '')}</p>`;
  $('#coBack').onclick = () => { drawerView = 'cart'; drawCart(); };
  $('#coSend').onclick = sendOrder;
}
function payHTML() {
  const m = S.payment_methods || []; if (!m.length) return '';
  return `<div class="pay-box"><b>${ic('card')}Accepted payments</b><div class="pay-tags">${m.map(x => `<span>${esc(x)}</span>`).join('')}</div></div>`;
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
  <div class="m-body"><div style="display:flex;gap:6px;flex-wrap:wrap">${pill(p)}${p.condition ? `<span class="pill soft">${KIND[p.kind] || ''}</span>` : ''}${p.hot && !isSold(p) ? `<span class="pill red">${ic('flame')}Hot</span>` : ''}${isSold(p) ? '<span class="pill navy">Sold out</span>' : isHeld(p) ? '<span class="pill gold">On hold</span>' : ''}</div>
  <h2>${esc(p.title)}</h2><p class="desc">${esc(p.description || '')}</p>
  <div class="kv"><div>${ic('box')}<span>Contents<b>${esc(uLabel(p))}</b></span></div><div>${ic('dollar')}<span>Price<b>${p.price == null ? 'Ask us' : (p.price_from ? 'From ' : '') + fmt(p.price)}</b></span></div>
  ${p.msrp ? `<div>${ic('tag')}<span>Retail value<b>${fmt(p.msrp)}</b></span></div><div>${ic('trend')}<span>You save<b style="color:var(--green)">${pct(p)}%</b></span></div>` : `<div>${ic('layers')}<span>Category<b>${esc(catName(p.category))}</b></span></div><div>${ic('pin')}<span>Pickup<b>${esc(S.pickup_note || 'By appointment')}</b></span></div>`}</div>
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
  animNum($('#oProfit'), profit); $('#oProfit').style.color = profit < 0 ? '#ff8a8a' : 'var(--gold)';
  $('#oRoi').innerHTML = ic('trend') + roi + '% ROI'; $('#oRoi').style.cssText = profit < 0 ? 'background:rgba(224,36,47,.2);color:#ff9b9b' : '';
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
})();
})();
