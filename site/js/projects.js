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
  if (gl) gl.reflow(applyFilter); else applyFilter();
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
});

/* ---------------- Drag to scroll with the mouse ----------------
   Press anywhere on the grid and drag up or down; letting go carries the page on a little.
   A drag never opens the card it started on; a plain click still does. */
(() => {
  let d = null, swallow = false;
  const jump = (y) => { if (lenis) lenis.scrollTo(y, { immediate: true }); else window.scrollTo(0, y); };
  grid.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'mouse' || e.button !== 0) return;
    d = { y0: e.clientY, s0: window.scrollY, last: e.clientY, t: performance.now(), v: 0, moved: false };
  });
  window.addEventListener('pointermove', (e) => {
    if (!d) return;
    const dy = e.clientY - d.y0;
    if (!d.moved) {
      if (Math.abs(dy) < 6) return;
      d.moved = true;
      document.body.classList.add('is-dragging');
    }
    const now = performance.now();
    d.v = d.v * 0.6 + ((e.clientY - d.last) / Math.max(1, now - d.t)) * 0.4;   // px per ms
    d.last = e.clientY; d.t = now;
    jump(d.s0 - dy);
  });
  const end = () => {
    if (!d) return;
    if (d.moved) {
      swallow = true;
      setTimeout(() => { swallow = false; }, 60);
      document.body.classList.remove('is-dragging');
      const fling = Math.max(-900, Math.min(900, -d.v * 420));
      if (Math.abs(fling) > 8) {
        if (lenis) lenis.scrollTo(window.scrollY + fling, { duration: 1.1 });
        else window.scrollBy({ top: fling, behavior: reduced ? 'auto' : 'smooth' });
      }
    }
    d = null;
  };
  window.addEventListener('pointerup', end);
  window.addEventListener('pointercancel', end);
  grid.addEventListener('click', (e) => { if (swallow) { e.preventDefault(); e.stopPropagation(); swallow = false; } }, true);
  grid.addEventListener('dragstart', (e) => e.preventDefault());
})();

/* ---------------- WebGL layer ----------------
   Each photo fades away as it rises to a line just under the filters, and the title under it fades
   at the same line. Layout is measured only when it changes, and the canvas is redrawn
   only while something is moving. */
const gl = reduced ? null : createGL();

function createGL() {
  let renderer;
  try {
    const canvas = document.createElement('canvas');
    canvas.className = 'gl-canvas';
    canvas.setAttribute('aria-hidden', 'true');
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
    document.body.appendChild(canvas);
  } catch {
    return null; // no WebGL: the plain images stay visible
  }
  document.body.classList.add('gl-on');
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(45, 1, 10, 4000);
  const loader = new THREE.TextureLoader();
  const geo = new THREE.PlaneGeometry(1, 1, 8, 20);

  const vertex = /* glsl */`
    uniform vec2 uView;      // viewport size in px
    uniform float uVel;      // smoothed scroll velocity, px per frame
    uniform float uTop;      // y (from top of viewport) of the fold line
    varying vec2 vUv;
    varying float vShade;
    varying float vGone;
    void main() {
      vUv = uv;
      vec4 world = modelMatrix * vec4(position, 1.0);
      float fromTop = uView.y * 0.5 - world.y;
      // as a card rises to the line under the filters it simply fades away, from its top edge down
      float t = 1.0 - smoothstep(uTop - 4.0, uTop + 90.0, fromTop);
      vShade = t * 0.4;
      vGone = t;
      // a gentle bow while scrolling: the middle trails the edges a little
      float bow = sin(uv.x * 3.14159);
      float v = clamp(uVel, -30.0, 30.0);
      world.y += bow * v * 0.4;
      world.z -= bow * abs(v) * 0.5;
      gl_Position = projectionMatrix * viewMatrix * world;
    }`;
  const fragment = /* glsl */`
    uniform sampler2D uMap;
    uniform vec2 uSize;
    uniform vec2 uImg;
    uniform float uHover;
    uniform float uAlpha;
    uniform vec3 uPaper;
    varying vec2 vUv;
    varying float vShade;
    varying float vGone;
    void main() {
      // object-fit: cover
      float pa = uSize.x / uSize.y, ia = uImg.x / uImg.y;
      vec2 s = pa > ia ? vec2(1.0, ia / pa) : vec2(pa / ia, 1.0);
      vec2 uv = (vUv - 0.5) * s / (1.0 + uHover * 0.035) + 0.5;
      vec3 c = texture2D(uMap, uv).rgb;
      c = mix(c, uPaper, vShade * 0.35);
      float a = uAlpha * (1.0 - vGone);
      if (a < 0.003) discard;
      gl_FragColor = vec4(c, a);
      #include <colorspace_fragment>
    }`;

  const paper = new THREE.Color('#eeece7');
  const shared = { uView: { value: new THREE.Vector2(1, 1) }, uVel: { value: 0 }, uTop: { value: 220 } };
  const items = $$('.card', grid).map((card, i) => {
    const img = $('img', card);
    const mat = new THREE.ShaderMaterial({
      vertexShader: vertex, fragmentShader: fragment, transparent: true, depthWrite: false,
      uniforms: {
        ...shared,
        uMap: { value: null }, uSize: { value: new THREE.Vector2(1, 1) }, uImg: { value: new THREE.Vector2(16, 10) },
        uHover: { value: 0 }, uAlpha: { value: 0 }, uPaper: { value: paper },
      },
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.visible = false;
    mesh.renderOrder = i;
    scene.add(mesh);
    const it = {
      i, card, img, meta: $('.card__meta', card), mesh, mat,
      // page-space layout, measured only when it changes
      x: 0, y: 0, w: 0, h: 0, metaY: 0,
      hover: 0, shown: 0, metaOp: -1,
      // filter animation: offset from the new slot, or a fade in / out
      anim: null,
    };
    card.addEventListener('mouseenter', () => { it.hover = 1; wake(); });
    card.addEventListener('mouseleave', () => { it.hover = 0; wake(); });
    return it;
  });

  // load a photo once its card is near the viewport
  const io = new IntersectionObserver((entries) => entries.forEach((e) => {
    if (!e.isIntersecting) return;
    const it = items.find((x) => x.card === e.target);
    if (!it || it.mat.uniforms.uMap.value || it.loading) return;
    it.loading = true;
    io.unobserve(e.target);
    loader.load(it.img.currentSrc || it.img.src, (tex) => {
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.minFilter = THREE.LinearMipmapLinearFilter;
      tex.anisotropy = 4;
      it.mat.uniforms.uMap.value = tex;
      it.mat.uniforms.uImg.value.set(tex.image.width, tex.image.height);
      wake();
    });
  }), { rootMargin: '700px 0px' });
  items.forEach((it) => io.observe(it.card));

  /* ---- layout cache ---- */
  const head = $('.projects-head');
  let vw = 0, vh = 0;
  function measure() {
    const sy = window.scrollY;
    for (const it of items) {
      if (it.card.hidden) continue;
      const r = it.img.getBoundingClientRect();
      it.x = r.left; it.y = r.top + sy; it.w = r.width; it.h = r.height;
      it.metaY = it.meta.getBoundingClientRect().top + sy;
    }
    wake();
  }
  function resize() {
    vw = window.innerWidth; vh = window.innerHeight;
    renderer.setSize(vw, vh, false);
    const dist = 1200;
    camera.position.set(0, 0, dist);
    camera.fov = (2 * Math.atan(vh / 2 / dist) * 180) / Math.PI;
    camera.aspect = vw / vh;
    camera.updateProjectionMatrix();
    shared.uView.value.set(vw, vh);
    measure();
  }

  /* ---- filter change: cards that stay glide to their new place, the others fade out,
     and the newcomers fade up into their slots one after another ---- */
  const easeOut = (x) => 1 - Math.pow(1 - x, 4);
  function reflow(change) {
    const sy0 = window.scrollY;
    const before = new Map();
    for (const it of items) {
      if (it.card.hidden) continue;
      const top = it.y - sy0;
      if (top < vh + 40 && top + it.h > -40) before.set(it, { x: it.x, y: top });
    }
    change();
    measure();
    const now = performance.now();
    let k = 0, n = 0;
    for (const it of items) {
      const was = before.get(it);
      if (it.card.hidden) {
        // leaving: fade out where it stood
        it.anim = was ? { kind: 'out', t0: now, dur: 280, x: was.x, y: was.y } : null;
        continue;
      }
      const top = it.y - window.scrollY;
      const onScreen = top < vh + 40 && top + it.h > -40;
      if (was && onScreen) {
        it.anim = { kind: 'move', t0: now + k++ * 30, dur: 760, dx: was.x - it.x, dy: Math.max(-vh, Math.min(vh, was.y - top)) };
      } else if (onScreen) {
        it.shown = 1;
        it.anim = { kind: 'in', t0: now + 140 + n++ * 55, dur: 700 };
      } else {
        it.anim = null;
      }
    }
    wake();
  }

  /* ---- render loop: sleeps when nothing moves ---- */
  let lastY = window.scrollY, vel = 0, raf = 0, lastT = 0;
  function wake() { if (!raf) raf = requestAnimationFrame(frame); }
  window.addEventListener('scroll', wake, { passive: true });

  function frame(tNow) {
    raf = 0;
    // time-based easing, so fades take the same time at any frame rate
    const dt = lastT ? Math.min((tNow - lastT) / 1000, 0.1) : 1 / 60;
    lastT = tNow;
    const kFade = 1 - Math.exp(-dt * 6), kHover = 1 - Math.exp(-dt * 7);
    const sy = window.scrollY;
    const d = sy - lastY;
    lastY = sy;
    vel += (d - vel) * 0.14;
    if (Math.abs(vel) < 0.02) vel = 0;
    shared.uVel.value = vel;
    const topCurl = head ? head.getBoundingClientRect().bottom + 6 : 220;
    shared.uTop.value = topCurl;
    const now = performance.now();
    let moving = vel !== 0 || d !== 0;

    for (const it of items) {
      const a = it.anim;
      let p = 1;
      if (a) {
        p = Math.min(1, Math.max(0, (now - a.t0) / a.dur));
        moving = true;
        if (p >= 1) it.anim = null;
      }
      const leaving = a && a.kind === 'out' && p < 1;
      if ((it.card.hidden && !leaving) || !it.mat.uniforms.uMap.value) {
        it.mesh.visible = false;
        continue;
      }

      // where the card is on screen
      let x = leaving ? a.x : it.x;
      let y = leaving ? a.y : it.y - sy;
      let alpha = 1, scale = 1;
      if (leaving) {
        alpha = 1 - p; scale = 1 - 0.05 * p;
      } else if (a && p < 1) {
        const e = easeOut(p);
        if (a.kind === 'move') { x += a.dx * (1 - e); y += a.dy * (1 - e); }
        else { y += 46 * (1 - e); alpha = e; scale = 0.97 + 0.03 * e; }
      }

      // the title under the photo fades at the fold line, and while its card is on the move
      if (!it.card.hidden) {
        const mt = it.metaY - sy;
        let op = Math.min(1, Math.max(0, (mt - topCurl) / 44));
        if (a && !leaving && p < 1) op *= a.kind === 'in' ? easeOut(p) : Math.max(0, (p - 0.6) / 0.4);
        op = Math.round(op * 50) / 50;
        if (op !== it.metaOp) { it.metaOp = op; it.meta.style.opacity = String(op); }
      }

      if (y + it.h < topCurl - 60 || y > vh + 80) { it.mesh.visible = false; continue; }
      it.mesh.visible = true;
      it.mesh.scale.set(it.w * scale, it.h * scale, 1);
      it.mesh.position.set(x + it.w / 2 - vw / 2, -(y + it.h / 2) + vh / 2, 0);
      const u = it.mat.uniforms;
      u.uSize.value.set(it.w, it.h);
      const hv = u.uHover.value + (it.hover - u.uHover.value) * kHover;
      if (Math.abs(hv - it.hover) > 0.002) moving = true;
      u.uHover.value = hv;
      if (it.shown < 0.995) { it.shown += (1 - it.shown) * kFade; moving = true; } else it.shown = 1;
      u.uAlpha.value = it.shown * alpha;
    }
    renderer.render(scene, camera);
    if (moving) raf = requestAnimationFrame(frame);
    else lastT = 0;
  }

  resize();
  window.addEventListener('resize', resize);
  new ResizeObserver(() => measure()).observe(grid);
  document.fonts?.ready.then(measure);

  return { reflow };
}
