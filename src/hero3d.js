/* Legra Liquidations: the pallet in the hero.
   Every labelled box is a product that is in stock right now (see mount()).
   Build: npx esbuild src/hero3d.js --bundle --minify --format=esm --outfile=js/hero3d.min.js   (needs `npm i three`) */
import {
  WebGLRenderer, Scene, PerspectiveCamera, Group, Mesh, MeshStandardMaterial, MeshBasicMaterial, PlaneGeometry, BoxGeometry,
  CanvasTexture, SRGBColorSpace, NeutralToneMapping, PCFShadowMap, SpotLight, DirectionalLight, HemisphereLight,
  Raycaster, Vector2, Vector3, PMREMGenerator, ShadowMaterial, Points, BufferGeometry, BufferAttribute, PointsMaterial, AdditiveBlending, RepeatWrapping
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

const NAVY = '#0B1E4D', GOLD = '#FFD02B', KRAFT = ['#c08d57', '#b5834e', '#c99862', '#bb8850'];
const FONT = 'Archivo, system-ui, sans-serif';
let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

/* Slots on the pallet: centre x, bottom y, centre z, width, height, depth, small twist.
   f = faces the customer, filled with products first; t = fixed carton (logo, slogan, plain). */
const SLOTS = [
  { x: -1.13, y: 0, z: .92, w: 2.5, h: 1.72, d: 2.1, f: 3 }, { x: 1.3, y: 0, z: .92, w: 2.2, h: 1.72, d: 2.1, f: 4 },
  { x: -1.2, y: 0, z: -1.1, w: 2.3, h: 1.72, d: 1.75, t: 'plain' }, { x: 1.2, y: 0, z: -1.1, w: 2.35, h: 1.72, d: 1.75, f: 7 },
  { x: -1.42, y: 1.74, z: .95, w: 1.85, h: 1.55, d: 1.95, f: 2, r: .02 }, { x: .82, y: 1.74, z: .98, w: 2.42, h: 1.55, d: 1.9, f: 1, r: -.015 },
  { x: -1.1, y: 1.74, z: -1.08, w: 2.5, h: 1.55, d: 1.7, t: 'plain' }, { x: 1.32, y: 1.74, z: -1.06, w: 2, h: 1.55, d: 1.7, f: 8 },
  { x: -1.2, y: 3.31, z: .72, w: 2.2, h: 1.42, d: 1.8, f: 0, r: .05 }, { x: 1.13, y: 3.31, z: .6, w: 2, h: 1.5, d: 1.8, f: 5, r: -.07 },
  { x: -.1, y: 3.31, z: -1.12, w: 3.4, h: 1.25, d: 1.45, t: 'plain', r: .02 },
  { x: -.62, y: 4.76, z: .35, w: 1.95, h: 1.5, d: 1.6, t: 'logo', r: .16 }, { x: 1.2, y: 4.83, z: .45, w: 1.3, h: .95, d: 1.2, f: 6, r: -.22 }
];

function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; }
function tex(c, aniso) { const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; t.anisotropy = aniso; return t; }
function kraft(g, w, h, base) {
  g.fillStyle = base; g.fillRect(0, 0, w, h);
  for (let i = 0; i < w * h / 260; i++) { g.fillStyle = rnd() < .5 ? 'rgba(80,45,15,.07)' : 'rgba(255,235,205,.08)'; g.fillRect(rnd() * w, rnd() * h, 2 + rnd() * 26, 1); }
  const v = g.createLinearGradient(0, 0, 0, h); v.addColorStop(0, 'rgba(255,240,215,.16)'); v.addColorStop(.5, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(60,30,5,.2)'); g.fillStyle = v; g.fillRect(0, 0, w, h);
}
function tape(g, x, y, w, h) { g.fillStyle = 'rgba(226,196,146,.72)'; g.fillRect(x, y, w, h); g.fillStyle = 'rgba(255,255,255,.16)'; g.fillRect(x, y, w, Math.max(2, h * .12)); }
function round(g, x, y, w, h, r) { g.beginPath(); g.roundRect(x, y, w, h, r); }
function cover(g, im, x, y, w, h) { const k = Math.max(w / im.width, h / im.height), sw = w / k, sh = h / k; g.drawImage(im, (im.width - sw) / 2, (im.height - sh) * .42, sw, sh, x, y, w, h); }
function arrows(g, x, y, s, col) {
  g.strokeStyle = g.fillStyle = col; g.lineWidth = s * .09;
  [0, .62].forEach(o => { const cx = x + s * (.25 + o); g.beginPath(); g.moveTo(cx, y + s * .78); g.lineTo(cx, y + s * .3); g.stroke(); g.beginPath(); g.moveTo(cx - s * .2, y + s * .36); g.lineTo(cx, y); g.lineTo(cx + s * .2, y + s * .36); g.fill(); });
  g.fillRect(x, y + s * .9, s * 1.12, s * .08);
}
function fit(g, text, max, size, weight, stretch) { g.fontStretch = stretch; do { g.font = `${weight} ${size}px ${FONT}`; size -= 2; } while (g.measureText(text).width > max && size > 12); return size + 2; }
const priceText = p => p.price == null ? 'Ask for price' : '$' + Math.round(p.price).toLocaleString('en-US') + (p.from ? '+' : '');

function labelFace(p, im, w, h, base, R) {
  const W = Math.round(w * R), H = Math.round(h * R), [c, g] = canvas(W, H); kraft(g, W, H, base);
  tape(g, W * .44, 0, W * .12, H);
  const m = H * .085, x = m, y = m, lw = W - m * 2, lh = H - m * 2, foot = lh * .25;
  g.shadowColor = 'rgba(40,20,0,.45)'; g.shadowBlur = 10; g.shadowOffsetY = 3; g.fillStyle = '#fff'; round(g, x, y, lw, lh, 10); g.fill(); g.shadowColor = 'transparent';
  g.save(); round(g, x, y, lw, lh, 10); g.clip();
  if (im) cover(g, im, x, y, lw, lh - foot);
  const pt = priceText(p); let ps = fit(g, pt, lw * .42, foot * .84, 800, 'condensed'); const pw = g.measureText(pt).width + foot * .5;
  g.fillStyle = GOLD; g.fillRect(x, y + lh - foot, pw, foot); g.fillStyle = NAVY; g.textBaseline = 'middle'; g.fillText(pt, x + foot * .25, y + lh - foot * .46);
  g.fillStyle = '#fff'; g.fillRect(x + pw, y + lh - foot, lw - pw, foot); g.fillStyle = NAVY; g.fontStretch = 'normal';
  const tw = lw - pw - foot * .5; let s = foot * .38, lines;
  for (;;) { g.font = `700 ${s}px ${FONT}`; lines = ['']; p.title.split(' ').forEach(q => { const l = lines[lines.length - 1]; if (l && g.measureText(l + ' ' + q).width > tw) lines.push(q); else lines[lines.length - 1] = l ? l + ' ' + q : q; }); if (lines.length < 3 || s < 11) break; s -= 1; }
  lines.slice(0, 2).forEach((l, i, a) => g.fillText(l, x + pw + foot * .25, y + lh - foot / 2 + (i - (a.length - 1) / 2) * s * 1.15));
  g.restore(); return c;
}
function sideFace(p, w, h, base, R) {
  const W = Math.round(w * R), H = Math.round(h * R), [c, g] = canvas(W, H); kraft(g, W, H, base); g.globalAlpha = .82;
  arrows(g, W * .08, H * .1, H * .17, NAVY);
  if (p) { const t = priceText(p); g.fillStyle = NAVY; g.textBaseline = 'alphabetic'; fit(g, t, W * .84, H * .44, 800, 'condensed'); g.fillText(t, W * .08, H * .84); }
  else { g.fillStyle = NAVY; fit(g, 'LEGRA', W * .8, H * .26, 800, 'expanded'); g.fillText('LEGRA', W * .08, H * .82); }
  g.globalAlpha = 1; return c;
}
function logoFace(im, w, h, R) {
  const W = Math.round(w * R), H = Math.round(h * R), [c, g] = canvas(W, H); g.fillStyle = '#fbfcff'; g.fillRect(0, 0, W, H);
  if (im) { const k = Math.min(W * .9 / im.width, H * .92 / im.height); g.drawImage(im, (W - im.width * k) / 2, (H - im.height * k) / 2, im.width * k, im.height * k); }
  return c;
}
function topFace(w, d, base, R, white) {
  const W = Math.round(w * R), H = Math.round(d * R), [c, g] = canvas(W, H);
  if (white) { g.fillStyle = '#f4f6fb'; g.fillRect(0, 0, W, H); } else kraft(g, W, H, base);
  g.fillStyle = 'rgba(50,25,0,.5)'; g.fillRect(0, H / 2 - 1, W, 2); if (white) { g.fillStyle = GOLD; g.fillRect(0, H * .43, W, H * .14); } else tape(g, 0, H * .43, W, H * .14);
  return c;
}
function wood() {
  const [c, g] = canvas(512, 64); g.fillStyle = '#b98d5b'; g.fillRect(0, 0, 512, 64);
  for (let i = 0; i < 90; i++) { g.strokeStyle = `rgba(${rnd() < .6 ? '80,45,15' : '240,205,150'},${.08 + rnd() * .16})`; g.lineWidth = .6 + rnd() * 1.6; const y = rnd() * 64; g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(160, y + rnd() * 8 - 4, 340, y + rnd() * 8 - 4, 512, y); g.stroke(); }
  for (let i = 0; i < 3; i++) { g.fillStyle = 'rgba(70,38,12,.45)'; g.beginPath(); g.ellipse(rnd() * 512, rnd() * 64, 9, 4, 0, 0, 7); g.fill(); }
  return c;
}
const load = u => new Promise(r => { if (!u) return r(null); const i = new Image(); i.crossOrigin = 'anonymous'; i.onload = () => r(i); i.onerror = () => r(null); i.src = u; });
const bounce = t => { const n = 7.5625, d = 2.75; if (t < 1 / d) return n * t * t; if (t < 2 / d) return n * (t -= 1.5 / d) * t + .75; if (t < 2.5 / d) return n * (t -= 2.25 / d) * t + .9375; return n * (t -= 2.625 / d) * t + .984375; };
const settle = t => t >= 1 ? 1 : 1 - (1 - bounce(t)) * .55 - (t < .3636 ? (1 - 7.5625 * t * t) * .45 : 0);

/* items: [{id,title,price,img}], logo: url. onFocus(item) fires when a box slides out, onOpen(id) when it is tapped. */
export async function mount(el, { items, logo, area, onFocus, onOpen }) {
  const still = matchMedia('(prefers-reduced-motion:reduce)').matches, small = matchMedia('(max-width:820px)').matches;
  const renderer = new WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, small ? 2 : 1.75));
  renderer.toneMapping = NeutralToneMapping; renderer.toneMappingExposure = .92;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = PCFShadowMap;
  const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const scene = new Scene(), cam = new PerspectiveCamera(26, 1, .1, 120);
  const pm = new PMREMGenerator(renderer); scene.environment = pm.fromScene(new RoomEnvironment(), .04).texture; scene.environmentIntensity = .38;

  const [imgs, logoIm] = await Promise.all([Promise.all(items.map(i => load(i.img))), load(logo), document.fonts.load(`800 40px Archivo`)]).then(r => [r[0], r[1]]);

  scene.add(new HemisphereLight('#bcd0ff', '#1a1208', .55));
  const key = new SpotLight('#fff1d8', 1150, 0, .5, .75, 2); key.position.set(-6, 19, 11); key.target.position.set(0, 2, 0); key.castShadow = true;
  key.shadow.mapSize.set(small ? 1024 : 2048, small ? 1024 : 2048); key.shadow.bias = -.0004; key.shadow.normalBias = .03; key.shadow.radius = 5; key.shadow.camera.near = 4; key.shadow.camera.far = 42; scene.add(key, key.target);
  const rimB = new DirectionalLight('#4f86ff', 3.6); rimB.position.set(9, 5, -7); scene.add(rimB);
  const rimG = new DirectionalLight('#ffc23b', 1.5); rimG.position.set(-9, 3, -5); scene.add(rimG);

  const floor = new Mesh(new PlaneGeometry(26, 26), new ShadowMaterial({ opacity: .5, color: '#01040f' })); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);
  // pool of light on the concrete
  { const [c, g] = canvas(512, 512), r = g.createRadialGradient(256, 256, 20, 256, 256, 256); r.addColorStop(0, 'rgba(120,160,255,.55)'); r.addColorStop(.45, 'rgba(60,100,220,.2)'); r.addColorStop(1, 'rgba(20,40,120,0)'); g.fillStyle = r; g.fillRect(0, 0, 512, 512);
    const m = new Mesh(new PlaneGeometry(21, 21), new MeshBasicMaterial({ map: tex(c, 1), transparent: true, depthWrite: false })); m.rotation.x = -Math.PI / 2; m.position.y = -.01; m.renderOrder = -1; scene.add(m); }

  const rig = new Group(); scene.add(rig);
  const wt = tex(wood(), aniso); wt.wrapS = wt.wrapT = RepeatWrapping; const wm = new MeshStandardMaterial({ map: wt, roughness: .88 });
  const plank = (x, y, z, w, h, d) => { const m = new Mesh(new BoxGeometry(w, h, d), wm); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; rig.add(m); };
  for (let i = 0; i < 7; i++) plank(0, .62, -1.95 + i * .65, 5.1, .1, .5);
  [-1.95, 0, 1.95].forEach(z => { plank(0, .05, z, 5.1, .1, .5); [-2.3, 0, 2.3].forEach(x => plank(x, .33, z, .5, .46, .5)); });
  const BASE = .68;

  const slots = SLOTS.map(s => ({ ...s })), order = slots.filter(s => s.f != null).sort((a, b) => a.f - b.f);
  order.forEach((s, i) => { if (items[i]) { s.item = items[i]; s.im = imgs[i]; } });
  const R = small ? 230 : 290, boxes = [];
  slots.forEach((s, i) => {
    const base = KRAFT[i % KRAFT.length], mat = c => new MeshStandardMaterial({ map: tex(c, aniso), roughness: s.t === 'logo' ? .5 : .84 });
    const isLogo = s.t === 'logo', fr = mat(isLogo ? logoFace(logoIm, s.w, s.h, R) : s.item ? labelFace(s.item, s.im, s.w, s.h, base, R) : sideFace(null, s.w, s.h, base, R * .6));
    const sd = mat(isLogo ? logoFace(logoIm, s.d, s.h, R * .8) : sideFace(s.item, s.d, s.h, base, R * .6)), tp = mat(topFace(s.w, s.d, base, 90, isLogo));
    const m = new Mesh(new RoundedBoxGeometry(s.w, s.h, s.d, 3, .045), [sd, sd, tp, tp, fr, fr]);
    m.castShadow = m.receiveShadow = true; const home = new Vector3(s.x, BASE + s.y + s.h / 2, s.z);
    const b = { m, home, item: s.item, r: s.r || 0, delay: .12 + i * .085 + rnd() * .04, out: 0, to: 0, spin: (rnd() - .5) * .9, dir: new Vector3(s.x * .55, (s.y - 1.6) * .32, s.z * .75) };
    m.userData = b; m.position.copy(home); m.rotation.y = b.r; rig.add(m); boxes.push(b);
  });
  const live = boxes.filter(b => b.item);

  let dust; if (!still) { const n = small ? 60 : 130, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { a[i * 3] = (rnd() - .5) * 18; a[i * 3 + 1] = rnd() * 10; a[i * 3 + 2] = (rnd() - .5) * 12; } const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(a, 3)); dust = new Points(g, new PointsMaterial({ color: '#cfe0ff', size: .035, transparent: true, opacity: .5, blending: AdditiveBlending, depthWrite: false })); scene.add(dust); }

  const cv = renderer.domElement; cv.setAttribute('aria-hidden', 'true'); el.appendChild(cv);
  let W = 1, H = 1;
  function size() {
    W = el.clientWidth || 1; H = el.clientHeight || 1; renderer.setSize(W, H, false); cam.aspect = W / H;
    // fit the pallet (about 6.4 wide, 7.7 tall) into the free part of the hero, given by area() in px
    const a = area(), t = Math.tan(cam.fov * Math.PI / 360);
    cam.userData.d = Math.max(7.7 * H / a.h, 6.4 * H / a.w) / (2 * t) + 2;
    cam.setViewOffset(W, H, W / 2 - (a.x + a.w / 2), H / 2 - (a.y + a.h / 2), W, H); cam.updateProjectionMatrix();
  }
  size(); new ResizeObserver(() => { size(); if (still) draw(0); }).observe(el);

  /* drag to turn, tap to open. Vertical swipes still scroll the page (touch-action: pan-y). */
  const ray = new Raycaster(), pt = new Vector2(); let yaw = -.5, vel = 0, drag = null, hover = null, tilt = 0, tiltTo = 0, touched = 0;
  const pick = e => { const r = cv.getBoundingClientRect(); pt.set((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2); ray.setFromCamera(pt, cam); const h = ray.intersectObjects(boxes.map(b => b.m), false)[0]; return h ? h.object.userData : null; };
  cv.addEventListener('pointerdown', e => { drag = { x: e.clientX, y: e.clientY, moved: 0, id: e.pointerId }; vel = 0; });
  addEventListener('pointermove', e => {
    if (drag && e.pointerId === drag.id) { const dx = e.clientX - drag.x; drag.moved += Math.abs(dx) + Math.abs(e.clientY - drag.y); drag.x = e.clientX; drag.y = e.clientY; yaw += dx * .0075; vel = dx * .0075; touched = now; if (still) draw(0); return; }
    if (e.pointerType === 'mouse') { tiltTo = (e.clientY / innerHeight - .5); if (e.target === cv) { const b = pick(e); hover = b && b.item ? b : null; cv.style.cursor = hover ? 'pointer' : 'grab'; if (hover) focus(hover); } else hover = null; }
  }, { passive: true });
  const end = e => { if (!drag || e.pointerId !== drag.id) return; const tap = drag.moved < 8 && e.type === 'pointerup'; drag = null; if (tap) { const b = pick(e); if (b && b.item) { focus(b); setTimeout(() => onOpen(b.item.id), still ? 0 : 260); } } };
  addEventListener('pointerup', end); addEventListener('pointercancel', end);

  let cur = null, next = 0, now = 0;
  function focus(b) { next = now + 4.2; if (cur === b) return; if (cur) cur.to = 0; cur = b; b.to = 1; onFocus && onFocus(b.item); }
  const n3 = new Vector3();
  // boxes that currently face the camera, so the one that slides out is always one you can see
  const facing = () => live.filter(b => { n3.set(0, 0, 1).applyAxisAngle(cam.up, yaw + shown); return b.home.z > 0 || n3.z < 0; });
  let shown = 0, turn = 0;

  function draw(dt) {
    now += dt; const intro = still ? 9 : now;
    const sc = Math.min(1, Math.max(0, scrollY / Math.max(1, el.clientHeight * .9))), open = still ? 0 : sc * sc * (3 - 2 * sc);
    if (!drag) { yaw += vel; vel *= .94; if (now - touched > 3.5) yaw += (-.5 - yaw) * Math.min(1, dt * .9); }
    shown = still ? 0 : Math.sin(now * .32) * .16; tilt += (tiltTo - tilt) * Math.min(1, dt * 3);
    rig.rotation.y = yaw + shown + (1 - Math.min(1, intro / 2.2)) ** 3 * -1.5 + open * .7;
    boxes.forEach(b => {
      const t = still ? 1 : Math.min(1, Math.max(0, (now - b.delay) / 1.05)), k = settle(t);
      b.out += (b.to - b.out) * Math.min(1, dt * 7);
      b.m.visible = t > 0; b.m.position.copy(b.home); b.m.position.y += (1 - k) * 11; b.m.position.addScaledVector(b.dir, open * 1.7); b.m.position.z += b.out * .55 * Math.sign(b.home.z || 1);
      b.m.rotation.set((1 - k) * b.spin * .5 + open * b.spin * .35, b.r + (1 - k) * b.spin + open * b.spin * .5, 0);
    });
    if (now > 2.6 && now > next && live.length && !hover && !still) { const f = facing(), i = f.indexOf(cur); focus(f[(i + 1) % f.length] || live[0]); }
    const d = cam.userData.d; cam.position.set(0, 5.4 + tilt * -1.1, d); cam.lookAt(0, 3.5, 0);
    if (dust) { dust.rotation.y = now * .012; dust.position.y = Math.sin(now * .2) * .25; }
    renderer.render(scene, cam);
  }
  if (still) { draw(0); if (live[0]) onFocus && onFocus(live[0].item); return; }
  let on = true, last = 0, raf = 0;
  const loop = t => { raf = 0; if (!on || document.hidden) { last = 0; return; } const dt = last ? Math.min(.05, (t - last) / 1000) : .016; last = t; draw(dt); raf = requestAnimationFrame(loop); };
  const go = () => { if (!raf) raf = requestAnimationFrame(loop); };
  new IntersectionObserver(e => { on = e[0].isIntersecting; if (on) go(); }).observe(el); document.addEventListener('visibilitychange', go); go();
}
