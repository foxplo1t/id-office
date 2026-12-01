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
  filtersEl.innerHTML = CATS.map((c) => {
    const n = c === 'all' ? PROJECTS.length : PROJECTS.filter((p) => p.cat === c).length;
    return `<button type="button" data-cat="${c}" aria-pressed="${c === filter}">${t('cat.' + c)}<sup>${n}</sup></button>`;
  }).join('');
}
function renderGrid() {
  grid.innerHTML = PROJECTS.map((p) => `
    <a class="card" href="project.html?p=${p.slug}" data-cat="${p.cat}"${filter !== 'all' && p.cat !== filter ? ' hidden' : ''}>
      <div class="card__media"><img src="${p.thumb.src}" width="${p.thumb.w}" height="${p.thumb.h}" alt="" loading="lazy" decoding="async"></div>
      <div class="card__meta"><h2 class="card__title">${p.title[lang]}</h2><span class="card__cat">${t('cat.' + p.cat)}</span>${ARROW}</div>
    </a>`).join('');
}
filtersEl.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  filter = b.dataset.cat;
  $$('button', filtersEl).forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
  $$('.card', grid).forEach((c) => { c.hidden = filter !== 'all' && c.dataset.cat !== filter; });
  history.replaceState(null, '', filter === 'all' ? 'projects.html' : `projects.html?c=${filter}`);
  if (lenis) lenis.scrollTo(0, { immediate: true }); else window.scrollTo(0, 0);
  gl?.resync(true);
});
renderFilters();
renderGrid();
window.addEventListener('langchange', () => {
  renderFilters();
  $$('.card', grid).forEach((c, i) => {
    $('.card__title', c).textContent = PROJECTS[i].title[lang];
    $('.card__cat', c).textContent = t('cat.' + PROJECTS[i].cat);
  });
});

/* ---------------- WebGL layer: images curl over the top and bottom of the viewport while scrolling ---------------- */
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
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(45, 1, 10, 6000);
  const loader = new THREE.TextureLoader();
  const geo = new THREE.PlaneGeometry(1, 1, 24, 24);

  const vertex = /* glsl */`
    uniform vec2 uSize;      // plane size in px
    uniform vec2 uView;      // viewport size in px
    uniform float uVel;      // smoothed scroll velocity, px per frame
    uniform float uTop;      // y (from top of viewport) where the curl starts
    varying vec2 vUv;
    varying float vShade;
    varying float vBack;
    varying float vGone;
    void main() {
      vUv = uv;
      vec4 world = modelMatrix * vec4(position, 1.0);
      // world.y is up, 0 at viewport centre; convert to distance from the viewport top
      float fromTop = uView.y * 0.5 - world.y;
      // the fold line sits under the filters; the corners go over it first
      float edge = abs(uv.x * 2.0 - 1.0);
      float fold = uTop + 22.0 * edge * edge;
      float R = 34.0;
      vShade = 0.0;
      vBack = 0.0;
      vGone = 0.0;
      float over = fold - fromTop;
      if (over > 0.0) {
        // like a belt over a roller: up, over the fold, then back down behind the grid
        float a = over / R;
        float ac = min(a, 3.14159);
        float y = fold - sin(ac) * R;
        float z = -(1.0 - cos(ac)) * R;
        if (a > 3.14159) {
          float run = (a - 3.14159) * R;
          y = fold + run;
          z = -2.0 * R - run * 0.32;
          vGone = smoothstep(uView.y * 0.25, uView.y * 0.85, run);
        }
        world.y = uView.y * 0.5 - y;
        world.z += z;
        vShade = clamp(a / 3.14159, 0.0, 1.0);
        vBack = smoothstep(1.6, 3.14159, a);
      }
      // velocity bow: the middle of each image lags behind its edges
      float bow = sin(uv.x * 3.14159);
      world.y += bow * clamp(uVel, -60.0, 60.0) * 0.9;
      world.z -= bow * abs(clamp(uVel, -60.0, 60.0)) * 1.4;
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
    varying float vBack;
    varying float vGone;
    void main() {
      // object-fit: cover
      float pa = uSize.x / uSize.y, ia = uImg.x / uImg.y;
      vec2 s = pa > ia ? vec2(1.0, ia / pa) : vec2(pa / ia, 1.0);
      vec2 uv = (vUv - 0.5) * s / (1.0 + uHover * 0.035) + 0.5;
      vec3 c = texture2D(uMap, uv).rgb;
      c = mix(c, uPaper, vShade * 0.3);
      // the underside running back down: muted, half see-through
      float g = dot(c, vec3(0.299, 0.587, 0.114));
      c = mix(c, mix(vec3(g), uPaper, 0.45), vBack * 0.65);
      float a = uAlpha * (1.0 - vBack * 0.62) * (1.0 - vGone);
      if (a < 0.002) discard;
      gl_FragColor = vec4(c, a);
      #include <colorspace_fragment>
    }`;

  const paper = new THREE.Color('#eeece7');
  const items = $$('.card', grid).map((card) => {
    const img = $('img', card);
    const mat = new THREE.ShaderMaterial({
      vertexShader: vertex, fragmentShader: fragment, transparent: true, side: THREE.DoubleSide,
      uniforms: {
        uMap: { value: null }, uSize: { value: new THREE.Vector2(1, 1) }, uImg: { value: new THREE.Vector2(16, 10) },
        uView: { value: new THREE.Vector2(1, 1) }, uVel: { value: 0 }, uTop: { value: 220 },
        uHover: { value: 0 }, uAlpha: { value: 0 }, uPaper: { value: paper },
      },
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.visible = false;
    scene.add(mesh);
    const it = { card, img, meta: $('.card__meta', card), mesh, mat, hover: 0, loaded: false, shown: 0 };
    card.addEventListener('mouseenter', () => { it.hover = 1; });
    card.addEventListener('mouseleave', () => { it.hover = 0; });
    return it;
  });

  // load a texture once its card is near the viewport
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
  }), { rootMargin: '600px 0px' });
  items.forEach((it) => io.observe(it.card));

  let vw = 0, vh = 0, topCurl = 220;
  function resize() {
    vw = window.innerWidth; vh = window.innerHeight;
    renderer.setSize(vw, vh, false);
    const dist = 1200;
    camera.position.set(0, 0, dist);
    camera.fov = (2 * Math.atan(vh / 2 / dist) * 180) / Math.PI;
    camera.aspect = vw / vh;
    camera.near = 10; camera.far = dist * 3;
    camera.updateProjectionMatrix();
    const head = $('.projects-head');
    topCurl = head ? head.getBoundingClientRect().bottom + 6 : 220;
  }
  resize();
  window.addEventListener('resize', resize);

  let lastY = window.scrollY, vel = 0;
  function frame() {
    const y = window.scrollY;
    const d = y - lastY;
    lastY = y;
    vel += (d - vel) * 0.12;
    const head = $('.projects-head');
    if (head) topCurl = head.getBoundingClientRect().bottom + 6;
    for (const it of items) {
      if (it.card.hidden || !it.mat.uniforms.uMap.value) { it.mesh.visible = false; continue; }
      const r = it.img.getBoundingClientRect();
      // the title and category under each image fade as they reach the fold
      const mt = it.meta.getBoundingClientRect().top;
      it.meta.style.opacity = String(Math.min(1, Math.max(0, (mt - topCurl) / 44)));
      // above the fold an image keeps running down behind the grid for most of a screen
      if (r.bottom < topCurl - vh * 0.95 - 120 || r.top > vh + 200) { it.mesh.visible = false; continue; }
      it.mesh.visible = true;
      it.mesh.scale.set(r.width, r.height, 1);
      it.mesh.position.set(r.left + r.width / 2 - vw / 2, -(r.top + r.height / 2) + vh / 2, 0);
      const u = it.mat.uniforms;
      u.uSize.value.set(r.width, r.height);
      u.uView.value.set(vw, vh);
      u.uVel.value = vel;
      u.uTop.value = topCurl;
      u.uHover.value += (it.hover - u.uHover.value) * 0.08;
      it.shown += (1 - it.shown) * 0.08;
      u.uAlpha.value = it.shown;
    }
    renderer.render(scene, camera);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  return {
    resync(fade) { if (fade) items.forEach((it) => { it.shown = 0; }); },
  };
}
