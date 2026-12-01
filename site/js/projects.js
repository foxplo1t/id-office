import * as THREE from 'three';
import { $, $$, t, lang, lenis, reduced } from './common.js';
import { PROJECTS } from './data.js';

const CATS = ['all', 'commercial', 'residences', 'interior', 'constructions'];
const ARROW = '<svg class="arrow" viewBox="0 0 14 14" aria-hidden="true"><path d="M2 2l10 10M12 4v8H4" fill="none" stroke="currentColor" stroke-width="1.3"/></svg>';
const grid = $('#grid');
const filtersEl = $('#filters');
let filter = new URLSearchParams(location.search).get('c');
if (!CATS.includes(filter)) filter = 'all';

/* ---------------- DOM ---------------- */
function renderFilters() {
  filtersEl.innerHTML = '<span class="filters__bg" aria-hidden="true"></span>' + CATS.map((c) =>
    `<button type="button" data-cat="${c}" aria-pressed="${c === filter}">${t('cat.' + c)}</button>`).join('');
  placePill(false);
}
// the dark pill slides to the active filter
function placePill(animate = true) {
  const bg = $('.filters__bg', filtersEl);
  const b = $('button[aria-pressed="true"]', filtersEl);
  if (!bg || !b) return;
  bg.style.transition = animate && !reduced ? '' : 'none';
  bg.style.width = `${b.offsetWidth}px`;
  bg.style.transform = `translate(${b.offsetLeft}px, ${b.offsetTop}px)`;
  if (!animate) requestAnimationFrame(() => { bg.style.transition = ''; });
}
function renderGrid() {
  grid.innerHTML = PROJECTS.map((p) => `
    <a class="card" href="project.html?p=${p.slug}" data-cat="${p.cat}"${filter !== 'all' && p.cat !== filter ? ' hidden' : ''}>
      <div class="card__media"><img src="${p.thumb.src}" width="${p.thumb.w}" height="${p.thumb.h}" alt="" loading="lazy" decoding="async"></div>
      <div class="card__meta"><h2 class="card__title">${p.title[lang]}</h2><span class="card__cat">${t('cat.' + p.cat)}</span>${ARROW}</div>
    </a>`).join('');
}
function applyFilter() {
  $$('.card', grid).forEach((c) => { c.hidden = filter !== 'all' && c.dataset.cat !== filter; });
  history.replaceState(null, '', filter === 'all' ? 'projects.html' : `projects.html?c=${filter}`);
  if (lenis) lenis.scrollTo(0, { immediate: true }); else window.scrollTo(0, 0);
}
filtersEl.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b || b.dataset.cat === filter) return;
  filter = b.dataset.cat;
  $$('button', filtersEl).forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
  placePill();
  if (gl) gl.gather(applyFilter); else applyFilter();
});
renderFilters();
renderGrid();
window.addEventListener('resize', () => placePill(false));
document.fonts?.ready.then(() => placePill(false));
window.addEventListener('langchange', () => {
  renderFilters();
  $$('.card', grid).forEach((c, i) => {
    $('.card__title', c).textContent = PROJECTS[i].title[lang];
    $('.card__cat', c).textContent = t('cat.' + PROJECTS[i].cat);
  });
  gl?.redrawText();
});

/* ---------------- WebGL layer ----------------
   As in Unseen's grid: once a card rises above the middle of the screen it bends back into depth,
   so the projects you have passed keep drifting behind, smaller and paler, with a slow ripple through them.
   Titles are drawn into textures so they bend with their image. */
const gl = reduced ? null : createGL();

function createGL() {
  let renderer;
  try {
    const canvas = document.createElement('canvas');
    canvas.className = 'gl-canvas';
    canvas.setAttribute('aria-hidden', 'true');
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    document.body.appendChild(canvas);
  } catch {
    return null; // no WebGL: the plain images stay visible
  }
  document.body.classList.add('gl-on');
  const dpr = Math.min(window.devicePixelRatio, 2);
  renderer.setPixelRatio(dpr);
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(45, 1, 10, 8000);
  const loader = new THREE.TextureLoader();
  const geo = new THREE.PlaneGeometry(1, 1, 16, 16);
  const DIST = 2000;   // camera distance; at z = 0 one unit is one CSS pixel
  const PUSH = 1200;   // how far a passed card sinks back

  const vertex = /* glsl */`
    uniform vec2 uView;     // viewport size in px
    uniform float uVel;     // smoothed scroll velocity, px per frame
    uniform float uTime;
    uniform vec2 uBend;     // y above the viewport centre where the bend starts and ends
    uniform float uPush;
    varying vec2 vUv;
    varying float vBack;
    varying float vRipple;
    varying float vFar;
    varying float vWy;
    void main() {
      vUv = uv;
      vec4 world = modelMatrix * vec4(position, 1.0);
      float wy = world.y;
      float b = smoothstep(uBend.x, uBend.y, wy);
      float noise = sin((world.x - wy * 0.1) * 0.03 - uTime * 1.1 + 10.0) * 50.0;
      float ripple = sin((world.x - wy) * 0.02 - uTime * 2.0) * 12.0;
      world.z += ripple - (uPush + noise) * b;
      // velocity bow: the middle of each card lags a little behind its edges
      float bow = sin(uv.x * 3.14159);
      float v = clamp(uVel, -60.0, 60.0);
      world.y += bow * v * 0.9 * (1.0 - b);
      world.z -= bow * abs(v) * 1.4;
      vBack = b;
      vRipple = ripple;
      vFar = smoothstep(uView.y * 0.95, uView.y * 1.7, wy);
      vWy = wy;
      gl_Position = projectionMatrix * viewMatrix * world;
    }`;
  const fragment = /* glsl */`
    uniform sampler2D uMap;
    uniform vec2 uSize;
    uniform vec2 uImg;
    uniform float uHover;
    uniform float uAlpha;
    uniform vec3 uPaper;
    uniform float uText;    // 1 for the title planes
    uniform vec2 uBend;
    varying vec2 vUv;
    varying float vWy;
    varying float vBack;
    varying float vRipple;
    varying float vFar;
    void main() {
      // object-fit: cover
      float pa = uSize.x / uSize.y, ia = uImg.x / uImg.y;
      vec2 s = pa > ia ? vec2(1.0, ia / pa) : vec2(pa / ia, 1.0);
      vec2 uv = (vUv - 0.5) * s / (1.0 + uHover * 0.035) + 0.5;
      vec4 tex = texture2D(uMap, uv);
      vec3 c = tex.rgb;
      c += smoothstep(0.0, 10.0, vRipple * 0.3) * 0.05;   // light catching the ripple
      c = mix(c, uPaper, vBack * 0.56);                     // passed cards sink into the paper
      float a = tex.a * uAlpha * (1.0 - vFar);
      a *= 1.0 - uText * smoothstep(uBend.x - 70.0, uBend.x + 6.0, vWy);   // titles are gone before they reach the filters
      if (a < 0.002) discard;
      gl_FragColor = vec4(c, a);
      #include <colorspace_fragment>
    }`;

  const paper = new THREE.Color('#eeece7');
  const shared = {
    uView: { value: new THREE.Vector2(1, 1) }, uVel: { value: 0 }, uTime: { value: 0 },
    uBend: { value: new THREE.Vector2(80, 520) }, uPush: { value: PUSH },
  };
  const makeMat = () => new THREE.ShaderMaterial({
    vertexShader: vertex, fragmentShader: fragment, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    uniforms: {
      ...shared,
      uMap: { value: null }, uSize: { value: new THREE.Vector2(1, 1) }, uImg: { value: new THREE.Vector2(16, 10) },
      uHover: { value: 0 }, uAlpha: { value: 0 }, uPaper: { value: paper }, uText: { value: 0 },
    },
  });

  const items = $$('.card', grid).map((card, i) => {
    const img = $('img', card);
    const mat = makeMat();
    const mesh = new THREE.Mesh(geo, mat);
    mesh.visible = false;
    mesh.renderOrder = i * 2;
    scene.add(mesh);
    const textMat = makeMat();
    textMat.uniforms.uText.value = 1;
    const text = new THREE.Mesh(geo, textMat);
    text.visible = false;
    text.renderOrder = i * 2 + 1;
    scene.add(text);
    const it = {
      i, card, img, meta: $('.card__meta', card), mesh, mat, text, textMat,
      hover: 0, loaded: false, shown: 0, textKey: '',
      g: 0, from: 0, to: 0, t0: 0, dur: 1, spin: (Math.random() - 0.5) * 0.22, jitter: [(Math.random() - 0.5) * 30, (Math.random() - 0.5) * 22],
      rect: null,
    };
    card.addEventListener('mouseenter', () => { it.hover = 1; });
    card.addEventListener('mouseleave', () => { it.hover = 0; });
    return it;
  });

  // load a photo once its card is near the viewport
  const io = new IntersectionObserver((entries) => entries.forEach((e) => {
    if (!e.isIntersecting) return;
    const it = items.find((x) => x.card === e.target);
    if (!it || it.loaded) return;
    it.loaded = true;
    io.unobserve(e.target);
    loader.load(it.img.currentSrc || it.img.src, (tex) => {
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.minFilter = THREE.LinearMipmapLinearFilter;
      tex.anisotropy = 4;
      it.mat.uniforms.uMap.value = tex;
      it.mat.uniforms.uImg.value.set(tex.image.width, tex.image.height);
    });
  }), { rootMargin: '900px 0px' });
  items.forEach((it) => io.observe(it.card));

  // titles: draw the DOM meta (title, category, rule, arrow) into a canvas so it bends with the photo
  const arrowPath = new Path2D('M2 2l10 10M12 4v8H4');
  function drawText(it) {
    const box = it.meta.getBoundingClientRect();
    if (!box.width) return;
    const key = `${lang}|${Math.round(box.width)}|${Math.round(box.height)}`;
    if (key === it.textKey) return;
    it.textKey = key;
    // a fresh canvas each time: a texture cannot change size once it has been uploaded
    const cvs = document.createElement('canvas');
    cvs.width = Math.ceil(box.width * dpr);
    cvs.height = Math.ceil(box.height * dpr);
    const ctx = cvs.getContext('2d');
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, box.width, box.height);
    ctx.textBaseline = 'middle';
    for (const sel of ['.card__title', '.card__cat']) {
      const el = $(sel, it.meta), r = el.getBoundingClientRect(), cs = getComputedStyle(el);
      ctx.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
      ctx.fillStyle = sel === '.card__title' ? '#171715' : '#57554f';
      ctx.fillText(el.textContent, r.left - box.left, r.top - box.top + r.height / 2 + 0.5);
    }
    ctx.fillStyle = 'rgba(23, 23, 21, 0.28)';
    ctx.fillRect(0, box.height - 1, box.width, 1);
    const a = $('.arrow', it.meta).getBoundingClientRect();
    ctx.save();
    ctx.translate(a.left - box.left, a.top - box.top);
    ctx.scale(a.width / 14, a.height / 14);
    ctx.strokeStyle = '#171715';
    ctx.lineWidth = 1.3;
    ctx.stroke(arrowPath);
    ctx.restore();
    it.textMat.uniforms.uMap.value?.dispose();
    const tex = new THREE.CanvasTexture(cvs);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.minFilter = THREE.LinearFilter;
    tex.generateMipmaps = false;
    it.textMat.uniforms.uMap.value = tex;
    it.textMat.uniforms.uImg.value.set(box.width, box.height);
  }
  let fontsReady = false;
  (document.fonts?.ready || Promise.resolve()).then(() => { fontsReady = true; });

  let vw = 0, vh = 0;
  function resize() {
    vw = window.innerWidth; vh = window.innerHeight;
    renderer.setSize(vw, vh, false);
    camera.position.set(0, 0, DIST);
    camera.fov = (2 * Math.atan(vh / 2 / DIST) * 180) / Math.PI;
    camera.aspect = vw / vh;
    camera.updateProjectionMatrix();
    shared.uView.value.set(vw, vh);
    placeBend();
  }
  // the bend starts where the sticky title and filters end, and runs on past the top of the screen
  const head = $('.projects-head');
  function placeBend() {
    const bottom = head ? head.getBoundingClientRect().bottom : vh * 0.4;
    const start = Math.max(vh * 0.04, vh / 2 - bottom - 10);
    shared.uBend.value.set(start, start + vh * 0.58);
  }
  resize();
  window.addEventListener('resize', resize);

  /* gathering: on a filter change the visible cards sweep into a little stack in the middle,
     the selection changes behind it, and the new set is dealt back out to the grid */
  const easeOut = (x) => 1 - Math.pow(1 - x, 3);
  const easeInOut = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
  let busy = false;
  function gather(change) {
    if (busy) { change(); return; }
    busy = true;
    const now = performance.now();
    const out = items.filter((it) => it.mesh.visible);
    out.sort((a, b) => a.rect.top - b.rect.top || a.rect.left - b.rect.left);
    out.forEach((it, k) => Object.assign(it, { from: it.g, to: 1, t0: now + Math.min(k * 22, 280), dur: 560, ease: easeInOut }));
    const switchAt = 280 + 560 + 80;
    setTimeout(() => {
      const before = new Set(items.filter((it) => !it.card.hidden));
      change();
      const t1 = performance.now();
      items.forEach((it) => { if (before.has(it) && it.card.hidden) Object.assign(it, { leaving: t1 }); });
      const incoming = items.filter((it) => !it.card.hidden);
      incoming.forEach((it, k) => Object.assign(it, { g: 1, from: 1, to: 0, t0: t1 + 120 + Math.min(k * 45, 540), dur: 820, ease: easeOut, leaving: 0 }));
      setTimeout(() => { busy = false; }, 120 + 540 + 820);
    }, switchAt);
  }

  const clock = new THREE.Clock();
  let lastY = window.scrollY, vel = 0;
  function frame() {
    requestAnimationFrame(frame);
    const y = window.scrollY;
    vel += ((y - lastY) - vel) * 0.12;
    lastY = y;
    shared.uVel.value = vel;
    shared.uTime.value = clock.getElapsedTime();
    placeBend();
    const now = performance.now();
    const pileX = 0, pileY = -vh * 0.06;

    for (const it of items) {
      // gather progress
      if (it.t0) {
        const p = Math.min(1, Math.max(0, (now - it.t0) / it.dur));
        it.g = it.from + (it.to - it.from) * it.ease(p);
        if (p >= 1) it.t0 = 0;
      }
      const hiddenNow = it.card.hidden;
      const fadingOut = hiddenNow && it.leaving && now - it.leaving < 260;
      if ((hiddenNow && !fadingOut) || !it.mat.uniforms.uMap.value) { it.mesh.visible = false; it.text.visible = false; continue; }

      const r = hiddenNow ? it.rect : it.img.getBoundingClientRect();
      if (!r) { it.mesh.visible = false; it.text.visible = false; continue; }
      if (!hiddenNow) it.rect = r;
      // cards far above keep drifting behind for a while; far below are skipped
      if (it.g === 0 && (r.bottom < -vh * 1.1 || r.top > vh + 200)) { it.mesh.visible = false; it.text.visible = false; continue; }

      const g = it.g;
      const fx = r.left + r.width / 2 - vw / 2, fy = -(r.top + r.height / 2) + vh / 2;
      const sc = 1 - 0.66 * g;
      it.mesh.visible = true;
      it.mesh.position.set(fx + (pileX + it.jitter[0] - fx) * g, fy + (pileY + it.jitter[1] - fy) * g, g * (it.i * 0.01));
      it.mesh.scale.set(r.width * sc, r.height * sc, 1);
      it.mesh.rotation.z = it.spin * g;
      const u = it.mat.uniforms;
      u.uSize.value.set(r.width, r.height);
      u.uHover.value += (it.hover - u.uHover.value) * 0.08;
      it.shown += (1 - it.shown) * 0.08;
      const leaveFade = fadingOut ? 1 - (now - it.leaving) / 260 : 1;
      u.uAlpha.value = it.shown * leaveFade;

      // the title plane follows its photo, and steps aside while the cards are gathered
      if (fontsReady && !hiddenNow) drawText(it);
      const m = hiddenNow ? null : it.meta.getBoundingClientRect();
      if (m && it.textMat.uniforms.uMap.value) {
        it.text.visible = g < 0.98;
        it.text.position.set(m.left + m.width / 2 - vw / 2, -(m.top + m.height / 2) + vh / 2, 0);
        it.text.scale.set(m.width, m.height, 1);
        it.textMat.uniforms.uSize.value.set(m.width, m.height);
        it.textMat.uniforms.uAlpha.value = it.shown * (1 - Math.min(1, g * 2.5));
      } else {
        it.text.visible = false;
      }
    }
    renderer.render(scene, camera);
  }
  requestAnimationFrame(frame);

  return {
    gather,
    redrawText() { items.forEach((it) => { it.textKey = ''; }); },
  };
}
