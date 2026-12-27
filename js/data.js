/*
  Capa de datos compartida por la tienda y el panel.
  - Modo "live": Supabase (cuando js/config.js tiene URL y llave).
  - Modo "demo": data/*.json + cambios guardados en localStorage.
*/
(function () {
  const script = document.currentScript;
  const BASE = new URL('../', script.src).href;           // raíz del sitio
  const cfg = window.LEGRA_CONFIG || {};
  const LIVE = !!(cfg.supabaseUrl && cfg.supabaseAnonKey);
  const LS_KEY = 'legra_demo_v2';
  const SB_CDN = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/dist/umd/supabase.min.js';
  let sb = null, ready = null;

  const clone = o => JSON.parse(JSON.stringify(o));
  const uid = (t = 'item') => (t.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'item') + '-' + Math.random().toString(36).slice(2, 7);

  function loadScript(src) {
    return new Promise((res, rej) => {
      const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('Could not load ' + src));
      document.head.appendChild(s);
    });
  }
  async function fetchJSON(path) {
    const r = await fetch(BASE + path, { cache: 'no-store' });
    if (!r.ok) throw new Error('Could not read ' + path);
    return r.json();
  }

  /* ---------- demo store (localStorage) ---------- */
  let demo = null;
  function readLS() { try { return JSON.parse(localStorage.getItem(LS_KEY)); } catch (e) { return null; } }
  function writeLS() {
    demo.updated = new Date().toISOString();
    try { localStorage.setItem(LS_KEY, JSON.stringify(demo)); }
    catch (e) { throw new Error('This browser’s storage is full. Use smaller photos, or export your data and reset the demo.'); }
  }
  async function seedDemo() {
    const [products, settings] = await Promise.all([fetchJSON('data/products.json'), fetchJSON('data/settings.json')]);
    return { products, settings, orders: [], updated: null };
  }

  async function init() {
    if (ready) return ready;
    ready = (async () => {
      if (LIVE) {
        if (!window.supabase) await loadScript(SB_CDN);
        sb = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseAnonKey);
      } else {
        demo = readLS() || await seedDemo();
      }
    })();
    return ready;
  }

  const sortP = a => a.sort((x, y) => (x.sort ?? 999) - (y.sort ?? 999) || String(y.created_at || '').localeCompare(String(x.created_at || '')));

  /* ---------- API ---------- */
  const API = {
    BASE, get mode() { return LIVE ? 'live' : 'demo'; },
    init,
    img(u) { if (!u) return ''; return /^(data:|https?:|blob:)/.test(u) ? u : BASE + u.replace(/^\//, ''); },
    uid,

    async products({ admin = false } = {}) {
      await init();
      if (LIVE) {
        let q = sb.from('products').select('*');
        if (!admin) q = q.neq('status', 'hidden');
        const { data, error } = await q; if (error) throw error;
        return sortP(data || []);
      }
      const list = clone(demo.products);
      return sortP(admin ? list : list.filter(p => p.status !== 'hidden'));
    },

    async saveProduct(p) {
      await init();
      p = clone(p);
      if (!p.id) p.id = uid(p.title);
      p.updated_at = new Date().toISOString();
      if (!p.created_at) p.created_at = p.updated_at;
      if (LIVE) {
        const { data, error } = await sb.from('products').upsert(p).select().single();
        if (error) throw error; return data;
      }
      const i = demo.products.findIndex(x => x.id === p.id);
      if (i >= 0) demo.products[i] = p; else demo.products.unshift(p);
      writeLS(); return p;
    },

    async deleteProduct(id) {
      await init();
      if (LIVE) { const { error } = await sb.from('products').delete().eq('id', id); if (error) throw error; return; }
      demo.products = demo.products.filter(p => p.id !== id); writeLS();
    },

    async settings() {
      await init();
      if (LIVE) {
        const { data, error } = await sb.from('settings').select('data').eq('id', 1).maybeSingle();
        if (error) throw error;
        if (data && data.data) return data.data;
        return fetchJSON('data/settings.json');
      }
      return clone(demo.settings);
    },

    async saveSettings(s) {
      await init();
      if (LIVE) { const { error } = await sb.from('settings').upsert({ id: 1, data: s }); if (error) throw error; return; }
      demo.settings = clone(s); writeLS();
    },

    async resizeImage(file, max = 1400, q = 0.82) {
      const url = URL.createObjectURL(file);
      const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
      const k = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      return new Promise(res => c.toBlob(b => res({ blob: b, dataUrl: null, canvas: c }), 'image/jpeg', q));
    },

    async uploadImage(file, productId = 'misc') {
      await init();
      if (LIVE) {
        const { blob } = await API.resizeImage(file, 1600, 0.85);
        const path = `${productId}/${Date.now()}-${Math.random().toString(36).slice(2, 6)}.jpg`;
        const { error } = await sb.storage.from(cfg.imageBucket || 'product-images').upload(path, blob, { contentType: 'image/jpeg', upsert: false });
        if (error) throw error;
        return sb.storage.from(cfg.imageBucket || 'product-images').getPublicUrl(path).data.publicUrl;
      }
      // demo: guarda una versión liviana dentro del navegador
      const { canvas } = await API.resizeImage(file, 900, 0.75);
      return canvas.toDataURL('image/jpeg', 0.72);
    },

    async uploadFile(file, productId = 'misc') {
      await init();
      const ext = (file.name.split('.').pop() || 'bin').toLowerCase().replace(/[^a-z0-9]/g, '');
      if (LIVE) {
        const bucket = cfg.fileBucket || 'manifests';
        const path = `${productId}/${Date.now()}.${ext}`;
        const { error } = await sb.storage.from(bucket).upload(path, file, { contentType: file.type || 'application/octet-stream', upsert: false });
        if (error) throw error;
        return sb.storage.from(bucket).getPublicUrl(path).data.publicUrl;
      }
      if (file.size > 2.5 * 1024 * 1024) throw new Error('In demo mode the file must be under 2.5 MB');
      return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(file); });
    },

    async createOrder(o) {
      await init();
      const order = Object.assign({ status: 'new', created_at: new Date().toISOString() }, o);
      if (LIVE) {
        const { error } = await sb.from('orders').insert(order);
        if (error) throw error; return order;
      }
      order.id = uid('order'); demo.orders.unshift(order); writeLS(); return order;
    },

    async orders() {
      await init();
      if (LIVE) {
        const { data, error } = await sb.from('orders').select('*').order('created_at', { ascending: false });
        if (error) throw error; return data || [];
      }
      return clone(demo.orders);
    },

    async updateOrder(id, patch) {
      await init();
      if (LIVE) { const { error } = await sb.from('orders').update(patch).eq('id', id); if (error) throw error; return; }
      const o = demo.orders.find(x => x.id === id); if (o) Object.assign(o, patch); writeLS();
    },

    async deleteOrder(id) {
      await init();
      if (LIVE) { const { error } = await sb.from('orders').delete().eq('id', id); if (error) throw error; return; }
      demo.orders = demo.orders.filter(x => x.id !== id); writeLS();
    },

    /* ---------- pagos con tarjeta (Stripe, solo modo live) ---------- */
    // La Edge Function "checkout" lee los precios de la base de datos; aquí solo van ids y cantidades.
    async checkout(action, payload = {}) {
      if (!LIVE) throw new Error('Card payments need the live store.');
      const r = await fetch(cfg.supabaseUrl.replace(/\/+$/, '') + '/functions/v1/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', apikey: cfg.supabaseAnonKey },
        body: JSON.stringify(Object.assign({ action }, payload))
      });
      let data = {}; try { data = await r.json(); } catch (e) { /* respuesta vacía */ }
      if (!r.ok) { const er = new Error(data.error || 'Payment service unavailable'); er.status = r.status; er.data = data; throw er; }
      return data;
    },

    /* ---------- analítica ---------- */
    // type: visit | view | cart | order | contact
    track(type, extra = {}) {
      try {
        const ss = sessionStorage;
        let sid = ss.getItem('legra_sid'); if (!sid) { sid = Math.random().toString(36).slice(2, 12); ss.setItem('legra_sid', sid); }
        if (type === 'visit') { if (ss.getItem('legra_visited')) return; ss.setItem('legra_visited', '1'); }
        if (type === 'view' && extra.product_id) { const k = 'legra_v_' + extra.product_id; if (ss.getItem(k)) return; ss.setItem(k, '1'); }
        let src = ss.getItem('legra_src');
        if (!src) {
          const q = new URLSearchParams(location.search), r = (document.referrer || '').toLowerCase(), u = (q.get('utm_source') || '').toLowerCase();
          const s = u || r;
          src = /instagram|ig\b/.test(s) ? 'instagram' : /facebook|fb\b|messenger/.test(s) ? 'facebook' : /whatsapp|wa\.me/.test(s) ? 'whatsapp' : /tiktok/.test(s) ? 'tiktok' : /whatnot/.test(s) ? 'whatnot' : /google|bing|yahoo|duckduckgo/.test(s) ? 'google' : (r && !r.includes(location.host)) ? 'other' : 'direct';
          ss.setItem('legra_src', src);
        }
        const ev = { type, product_id: extra.product_id || null, value: extra.value ?? null, source: src, device: matchMedia('(max-width: 820px)').matches ? 'mobile' : 'desktop', session_id: sid, created_at: new Date().toISOString() };
        if (LIVE) { init().then(() => sb.from('events').insert(ev)).catch(() => {}); return; }
        const all = JSON.parse(localStorage.getItem('legra_events') || '[]'); all.push(ev);
        localStorage.setItem('legra_events', JSON.stringify(all.slice(-3000)));
      } catch (e) { /* la analítica nunca rompe la tienda */ }
    },
    async events(days = 90) {
      await init();
      const since = new Date(Date.now() - days * 864e5).toISOString();
      if (LIVE) {
        const out = []; let from = 0;
        for (;;) {
          const { data, error } = await sb.from('events').select('type,product_id,value,source,device,session_id,created_at').gte('created_at', since).order('created_at').range(from, from + 999);
          if (error) throw error; out.push(...data); if (data.length < 1000) break; from += 1000;
        }
        return out;
      }
      try { return JSON.parse(localStorage.getItem('legra_events') || '[]').filter(e => e.created_at >= since); } catch (e) { return []; }
    },

    /* ---------- sesión ---------- */
    async user() {
      await init();
      if (LIVE) { const { data } = await sb.auth.getSession(); return data.session ? data.session.user : null; }
      return sessionStorage.getItem('legra_demo_login') ? { email: 'demo@legra', demo: true } : null;
    },
    async signIn(email, password) {
      await init();
      if (LIVE) { const { data, error } = await sb.auth.signInWithPassword({ email, password }); if (error) throw error; return data.user; }
      sessionStorage.setItem('legra_demo_login', '1'); return { email: 'demo@legra', demo: true };
    },
    async signOut() {
      await init();
      if (LIVE) { await sb.auth.signOut(); return; }
      sessionStorage.removeItem('legra_demo_login');
    },

    /* ---------- utilidades demo ---------- */
    async exportAll() {
      return { products: await API.products({ admin: true }), settings: await API.settings(), orders: await API.orders() };
    },
    async resetDemo() { if (LIVE) return; localStorage.removeItem(LS_KEY); demo = await seedDemo(); },
    hasDemoChanges() { return !LIVE && !!(readLS() && readLS().updated); }
  };

  window.LegraData = API;
})();
