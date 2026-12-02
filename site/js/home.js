// Home: the projects ride a helix around a white model tower.
// Scrolling climbs the helix; the tower unfolds one floor per card, just ahead of you.
// The climb never ends: after the last project the first comes round again, one turn higher,
// and the tower keeps growing.
import * as THREE from 'three';
import { $, t, lang, go, reduced } from './common.js';
import { PROJECTS } from './data.js';
import { buildFloorTypes, FLOOR_SEQ } from './tower.js';

const N = PROJECTS.length;
const PER_TURN = 9;
const D_ANGLE = (Math.PI * 2) / PER_TURN;
const D_Y = 0.29;
const R = 3.6;
const CARD_W = 2.3;
const CARD_H = 1.53;
const POOL = 40;       // floor slots reused as you climb
const BELOW = 26;      // floors kept built below the current card
const LEAD = 5.5;      // floors unfolded above the current card
const SPAN = 2.2;      // how many floors an unfold takes
const TOWER_SPIN = 0.32;

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const smooth = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
const easeOut = (x) => 1 - Math.pow(1 - clamp(x, 0, 1), 3);

// accessible list of projects (the canvas itself is decorative to assistive tech)
const srNav = $('#sr-projects');
const renderSr = () => { srNav.innerHTML = '<ul>' + PROJECTS.map((p) => `<li><a href="project.html?p=${p.slug}">${p.title[lang]}</a></li>`).join('') + '</ul>'; };
renderSr();

const canvas = $('#stage canvas');
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
} catch {
  renderer = null;
}

if (!renderer) {
  const box = document.createElement('div');
  box.className = 'nogl';
  box.innerHTML = `<p>${t('nowebgl')}</p><ul>${PROJECTS.map((p) => `<li><a href="project.html?p=${p.slug}">${p.title[lang]}</a></li>`).join('')}</ul>`;
  document.body.appendChild(box);
  canvas.remove();
} else {
  start();
}

function start() {
  const small = window.matchMedia('(max-width: 760px)').matches;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, small ? 1.6 : 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setClearColor(0x000000, 0);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 100);
  const world = new THREE.Group();     // moves down as you climb
  const helix = new THREE.Group();     // spins with the cards
  const tower = new THREE.Group();     // spins slower, for depth
  world.add(helix, tower);
  scene.add(world);

  scene.add(new THREE.HemisphereLight('#ffffff', '#cfc9bd', 1.6));
  const sun = new THREE.DirectionalLight('#fff6ea', 1.6);
  sun.position.set(-4, 8, 6);
  scene.add(sun);

  /* ---------------- Cards ---------------- */
  const cardGeo = new THREE.PlaneGeometry(CARD_W, CARD_H, 32, 1);
  {
    const pos = cardGeo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const a = x / R;
      pos.setX(i, Math.sin(a) * R);
      pos.setZ(i, Math.cos(a) * R - R);
    }
    cardGeo.computeVertexNormals();
  }
  const paper = new THREE.Color('#eeece7');
  const cardVert = /* glsl */`
    varying vec2 vUv;
    varying vec3 vWorld;
    void main() {
      vUv = uv;
      vec4 w = modelMatrix * vec4(position, 1.0);
      vWorld = w.xyz;
      gl_Position = projectionMatrix * viewMatrix * w;
    }`;
  const cardFrag = /* glsl */`
    uniform sampler2D uMap;
    uniform float uHasMap;
    uniform vec2 uImg;
    uniform float uAlpha;
    uniform float uActive;
    uniform float uHover;
    uniform vec3 uPaper;
    uniform float uR;
    uniform float uCamY;
    varying vec2 vUv;
    varying vec3 vWorld;
    float roundRect(vec2 p, vec2 b, float r) { vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
    void main() {
      vec2 size = vec2(${CARD_W.toFixed(2)}, ${CARD_H.toFixed(2)});
      float d = roundRect((vUv - 0.5) * size, size * 0.5, 0.045);
      float mask = 1.0 - smoothstep(-0.004, 0.004, d);
      float pa = size.x / size.y, ia = uImg.x / uImg.y;
      vec2 s = pa > ia ? vec2(1.0, ia / pa) : vec2(pa / ia, 1.0);
      vec2 uv = (vUv - 0.5) * s / (1.0 + uHover * 0.04) + 0.5;
      if (!gl_FrontFacing) uv.x = 1.0 - uv.x;
      vec3 img = uHasMap > 0.5 ? texture2D(uMap, uv).rgb : uPaper * 0.92;
      float g = dot(img, vec3(0.299, 0.587, 0.114));
      img = mix(vec3(g), img, 0.55 + 0.45 * uActive);
      // depth: cards behind the tower recede into the paper
      float front = smoothstep(-uR, uR * 0.9, vWorld.z);
      float vert = 1.0 - smoothstep(2.0, 4.4, abs(vWorld.y - uCamY));
      vec3 col = mix(uPaper, img, 0.28 + 0.72 * front);
      if (!gl_FrontFacing) col = mix(uPaper, img, 0.22);
      float a = mask * uAlpha * vert * (gl_FrontFacing ? 1.0 : 0.7);
      if (a < 0.003) discard;
      gl_FragColor = vec4(col, a);
      #include <colorspace_fragment>
    }`;

  const loader = new THREE.TextureLoader();
  const cards = PROJECTS.map((p, i) => {
    const mat = new THREE.ShaderMaterial({
      vertexShader: cardVert, fragmentShader: cardFrag, transparent: true, side: THREE.DoubleSide, depthWrite: false,
      uniforms: {
        uMap: { value: null }, uHasMap: { value: 0 }, uImg: { value: new THREE.Vector2(3, 2) },
        uAlpha: { value: 0 }, uActive: { value: 0 }, uHover: { value: 0 },
        uPaper: { value: paper }, uR: { value: R }, uCamY: { value: 0 },
      },
    });
    const mesh = new THREE.Mesh(cardGeo, mat);
    const a = i * D_ANGLE;
    mesh.position.set(Math.sin(a) * R, i * D_Y, Math.cos(a) * R);
    mesh.rotation.y = a;
    mesh.userData.index = i;
    helix.add(mesh);
    return { p, mesh, mat, active: 0, hover: 0, loaded: false };
  });
  const loadCard = (c) => {
    if (c.loaded) return;
    c.loaded = true;
    loader.load(c.p.thumb.src, (tex) => {
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 4;
      c.mat.uniforms.uMap.value = tex;
      c.mat.uniforms.uHasMap.value = 1;
      c.mat.uniforms.uImg.value.set(tex.image.width, tex.image.height);
    });
  };

  /* ---------------- Tower: a study model built from ten floor types (see tower.js) ---------------- */
  const kit = buildFloorTypes(D_Y);
  // floor j (counting from the ground, without end) cycles through the sequence; the two stone floors are the plinth
  const floorType = (j) => FLOOR_SEQ[j < FLOOR_SEQ.length ? j : 2 + ((j - 2) % (FLOOR_SEQ.length - 2))];
  const makeFloor = () => {
    const g = new THREE.Group();
    const inner = new THREE.Group();
    g.add(inner);
    const slabMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88, transparent: true, opacity: 0 });
    const glassMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.25, metalness: 0, transparent: true, opacity: 0, depthWrite: false });
    const lineMat = new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0 });
    const solid = new THREE.Mesh(undefined, slabMat);
    const glass = new THREE.Mesh(undefined, glassMat);
    const lines = new THREE.LineSegments(undefined, lineMat);
    inner.add(solid, glass, lines);
    tower.add(g);
    return { g, inner, solid, glass, lines, slabMat, glassMat, lineMat, j: -1 };
  };
  const setFloor = (f, j, type, quarter) => {
    const geo = kit[type];
    f.j = j;
    f.solid.geometry = geo.solid;
    f.glass.geometry = geo.glass || geo.solid;
    f.glass.visible = !!geo.glass;
    f.lines.geometry = geo.lines;
    f.twist = j * 0.05 + quarter * Math.PI / 2;
    f.g.position.y = j * D_Y - CARD_H * 0.5;
  };
  const floors = Array.from({ length: POOL }, makeFloor);
  // the core rises with the built floors
  const core = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 1, 24, 1, true), new THREE.MeshStandardMaterial({ color: '#e9e6df', roughness: 1, side: THREE.DoubleSide }));
  core.position.y = -CARD_H * 0.5;
  tower.add(core);
  // a drawn site plan under the tower
  const plan = new THREE.Group();
  {
    const ring = (r, seg = 96) => { const pts = []; for (let k = 0; k <= seg; k++) { const a = (k / seg) * Math.PI * 2; pts.push(new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r)); } return pts; };
    const lm = new THREE.LineBasicMaterial({ color: '#171715', transparent: true, opacity: 0.18 });
    for (const r of [R + 0.2, R + 0.55]) plan.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(ring(r)), lm));
    const cross = []; for (let k = 0; k < 12; k++) { const a = (k / 12) * Math.PI * 2; cross.push(new THREE.Vector3(Math.cos(a) * 1.4, 0, Math.sin(a) * 1.4), new THREE.Vector3(Math.cos(a) * (R + 0.55), 0, Math.sin(a) * (R + 0.55))); }
    plan.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(cross), lm));
    plan.position.y = -CARD_H * 0.5 - 0.002;
  }
  tower.add(plan);

  /* ---------------- Trial: the city at your feet (?city=1 to try, ?city=0 to switch off) ----------------
     The real streets of Gerakas from OpenStreetMap, drawn as a faint plan on the ground with the tower
     standing where the office is. It stays still while the tower turns and falls away as you climb. */
  const cityOn = (() => {
    try {
      const q = new URLSearchParams(location.search).get('city');
      if (q === '1') localStorage.setItem('id-city', '1');
      if (q === '0') localStorage.removeItem('id-city');
      return localStorage.getItem('id-city') === '1';
    } catch { return false; }
  })();
  const cityFade = { value: 0 };
  if (cityOn) buildCity();
  function buildCity() {
    const M = 8;                      // metres per scene unit
    const cityVert = /* glsl */`
      varying float vR;
      void main() {
        vR = length(position.xz);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`;
    const cityFrag = /* glsl */`
      uniform vec3 uColor;
      uniform float uAlpha;
      uniform float uFade;
      varying float vR;
      void main() {
        float a = uAlpha * uFade * (1.0 - smoothstep(16.0, 62.0, vR)) * smoothstep(0.9, 1.6, vR);
        if (a < 0.003) discard;
        gl_FragColor = vec4(uColor, a);
        #include <colorspace_fragment>
      }`;
    const mat = (color, alpha) => new THREE.ShaderMaterial({
      vertexShader: cityVert, fragmentShader: cityFrag, transparent: true, depthWrite: false,
      uniforms: { uColor: { value: new THREE.Color(color) }, uAlpha: { value: alpha }, uFade: cityFade },
    });
    const city = new THREE.Group();
    city.position.y = -CARD_H * 0.5 - 0.006;
    city.renderOrder = -1;
    world.add(city);

    fetch('assets/data/gerakas-plan.json').then((r) => r.json()).then((data) => {
      const segs = (lines, offset = 0) => {
        const out = [];
        for (const f of lines) {
          for (let i = 0; i + 3 < f.length; i += 2) {
            const ax = f[i] / M, az = f[i + 1] / M, bx = f[i + 2] / M, bz = f[i + 3] / M;
            if (!offset) { out.push(ax, 0, az, bx, 0, bz); continue; }
            // main roads are drawn as two kerb lines
            const dx = bx - ax, dz = bz - az, L = Math.hypot(dx, dz) || 1;
            const nx = (-dz / L) * offset, nz = (dx / L) * offset;
            out.push(ax + nx, 0, az + nz, bx + nx, 0, bz + nz, ax - nx, 0, az - nz, bx - nx, 0, bz - nz);
          }
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(out, 3));
        return g;
      };
      // buildings: a light fill with a fine outline, like a figure-ground plan
      const fill = [], edge = [];
      for (const b of data.buildings) {
        const pts = [];
        for (let i = 0; i + 1 < b.length; i += 2) pts.push(new THREE.Vector2(b[i] / M, b[i + 1] / M));
        if (pts.length > 2 && pts[0].equals(pts[pts.length - 1])) pts.pop();
        if (pts.length < 3) continue;
        for (const [i, j, k] of THREE.ShapeUtils.triangulateShape(pts, [])) {
          for (const v of [pts[i], pts[j], pts[k]]) fill.push(v.x, 0, v.y);
        }
        for (let i = 0; i < pts.length; i++) {
          const a = pts[i], c = pts[(i + 1) % pts.length];
          edge.push(a.x, 0, a.y, c.x, 0, c.y);
        }
      }
      const fillGeo = new THREE.BufferGeometry();
      fillGeo.setAttribute('position', new THREE.Float32BufferAttribute(fill, 3));
      const fillMat = mat('#d3cdc0', 0.5);
      fillMat.side = THREE.DoubleSide;
      city.add(new THREE.Mesh(fillGeo, fillMat));
      const edgeGeo = new THREE.BufferGeometry();
      edgeGeo.setAttribute('position', new THREE.Float32BufferAttribute(edge, 3));
      city.add(new THREE.LineSegments(edgeGeo, mat('#171715', 0.2)));
      city.add(new THREE.LineSegments(segs(data.roads.path), mat('#171715', 0.1)));
      city.add(new THREE.LineSegments(segs(data.roads.minor), mat('#171715', 0.26)));
      city.add(new THREE.LineSegments(segs(data.roads.major, 1.0), mat('#171715', 0.38)));
    }).catch(() => { /* no plan, no matter */ });

    const credit = document.createElement('a');
    credit.className = 'osm-credit';
    credit.href = 'https://www.openstreetmap.org/copyright';
    credit.target = '_blank';
    credit.rel = 'noopener';
    credit.textContent = '© OpenStreetMap contributors';
    document.body.appendChild(credit);
  }

  /* ---------------- State ---------------- */
  let target = 0;
  let s = 0;                     // current position along the helix, in cards
  let intro = reduced ? 1 : 0;   // 0..1 opening sequence
  let hovered = -1;
  let lastActive = -1;
  let lastInput = 0;
  let vw = 1, vh = 1;
  const pill = $('#pill');
  const floorN = $('#floor-n');
  $('#floor-total').textContent = `/ ${N}`;
  const hint = $('#hint');

  function resize() {
    vw = window.innerWidth; vh = window.innerHeight;
    renderer.setSize(vw, vh, false);
    const aspect = vw / vh;
    camera.aspect = aspect;
    camera.fov = aspect < 0.8 ? 44 : 36;
    camera.updateProjectionMatrix();
    // keep the whole ring in frame on narrow screens
    const tanH = Math.tan((camera.fov * Math.PI) / 360) * aspect;
    camera.userData.dist = Math.max(11.2, (R + CARD_W * 0.55) / tanH * (aspect < 0.8 ? 0.68 : 0.92));
  }
  resize();
  window.addEventListener('resize', resize);

  /* ---------------- Input ---------------- */
  const nudge = (d) => {
    target = Math.max(0, target + d);
    lastInput = performance.now();
    hint.classList.add('is-gone');
  };
  window.addEventListener('wheel', (e) => {
    e.preventDefault();
    const unit = e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? vh : 1;
    nudge((e.deltaY + e.deltaX * 0.6) * unit * 0.0024);
  }, { passive: false });
  let drag = null;
  canvas.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY, moved: 0 }; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointermove', (e) => {
    pointer.set((e.clientX / vw) * 2 - 1, -(e.clientY / vh) * 2 + 1);
    if (!drag) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    drag.x = e.clientX; drag.y = e.clientY; drag.moved += Math.abs(dx) + Math.abs(dy);
    nudge(-dx * 0.006 - dy * 0.012);
  });
  canvas.addEventListener('pointerup', () => {
    if (drag && drag.moved < 6 && hovered >= 0) {
      if (hovered === Math.round(s)) go(`project.html?p=${PROJECTS[hovered % N].slug}`);
      else { target = hovered; lastInput = performance.now(); }
    }
    drag = null;
  });
  window.addEventListener('keydown', (e) => {
    if (document.body.classList.contains('menu-open')) return;
    if (['ArrowDown', 'ArrowRight', 'PageDown', ' '].includes(e.key)) { e.preventDefault(); target = Math.round(target) + 1; hint.classList.add('is-gone'); }
    if (['ArrowUp', 'ArrowLeft', 'PageUp'].includes(e.key)) { e.preventDefault(); target = Math.max(0, Math.round(target) - 1); }
    if (e.key === 'Home') target = 0;
    if (e.key === 'End') target = Math.floor(Math.round(target) / N) * N + N - 1;
  });
  const pointer = new THREE.Vector2(9, 9);
  const ray = new THREE.Raycaster();

  /* ---------------- Pill ---------------- */
  function setPill(i) {
    const p = PROJECTS[i];
    pill.hidden = false;
    pill.href = `project.html?p=${p.slug}`;
    pill.setAttribute('aria-label', `${t('home.open')}: ${p.title[lang]}`);
    pill.classList.add('is-swapping');
    clearTimeout(setPill.tm);
    setPill.tm = setTimeout(() => {
      $('.pill__title', pill).textContent = p.title[lang];
      $('.pill__cat', pill).textContent = t('cat.' + p.cat);
      $('.pill__thumb img', pill).src = p.thumb.src;
      pill.classList.remove('is-swapping');
    }, 160);
    floorN.textContent = String(i + 1);
  }
  window.addEventListener('langchange', () => { renderSr(); if (lastActive >= 0) setPill(lastActive % N); });

  /* ---------------- Intro: the original hero words while the first floors unfold ---------------- */
  const words = t('words');
  const wordsEl = $('.intro-words');
  let seen = false;
  try { seen = sessionStorage.getItem('id-intro') === '1'; sessionStorage.setItem('id-intro', '1'); } catch { /* ignore */ }
  const INTRO_MS = reduced ? 0 : seen ? 1200 : 3400;
  if (!reduced && !seen) {
    wordsEl.innerHTML = words.map((w) => `<span>${w}</span>`).join('');
    [...wordsEl.children].forEach((el, i) => {
      el.animate([
        { opacity: 0, transform: 'translateY(16px)', filter: 'blur(6px)' },
        { opacity: 1, transform: 'none', filter: 'blur(0)', offset: 0.3 },
        { opacity: 1, transform: 'none', filter: 'blur(0)', offset: 0.7 },
        { opacity: 0, transform: 'translateY(-12px)', filter: 'blur(6px)' },
      ], { duration: 640, delay: 200 + i * 520, easing: 'cubic-bezier(.16,1,.3,1)', fill: 'both' });
    });
  }
  const t0 = performance.now();

  /* ---------------- Loop ---------------- */
  const clock = new THREE.Clock();
  let slowFrames = 0, lowered = false;
  function frame() {
    requestAnimationFrame(frame);
    const raw = clock.getDelta();
    const dt = Math.min(raw, 0.05);
    if (!lowered) { slowFrames = raw > 0.045 ? slowFrames + 1 : Math.max(0, slowFrames - 1); if (slowFrames > 20) { lowered = true; renderer.setPixelRatio(1); resize(); } }

    intro = INTRO_MS ? clamp((performance.now() - t0) / INTRO_MS, 0, 1) : 1;
    // snap to the nearest card once input settles
    if (performance.now() - lastInput > 220 && !drag) target += (Math.round(target) - target) * (1 - Math.exp(-dt * 8));
    s += (target - s) * (1 - Math.exp(-dt * 5));

    const climbY = s * D_Y;
    world.position.y = -climbY;
    if (cityOn) cityFade.value = easeOut(intro) * (1 - smooth((s - 4) / 16));
    helix.rotation.y = -s * D_ANGLE;
    tower.rotation.y = -s * D_ANGLE * TOWER_SPIN + Math.sin(performance.now() * 0.00015) * 0.03;

    // tower floors: everything up to just above you is built; the floors ahead are still folded
    const towerS = s - (1 - easeOut(intro)) * (LEAD + SPAN + 1);
    const base = Math.max(0, Math.floor(towerS) - BELOW);
    floors.forEach((f, k) => {
      const j = base + ((k - base) % POOL + POOL) % POOL;
      if (f.j !== j) { const [type, quarter] = floorType(j); setFloor(f, j, type, quarter); }
      const u = smooth((towerS + LEAD - j) / SPAN);
      const e = easeOut(u);
      f.g.visible = u > 0.001;
      if (!f.g.visible) return;
      f.inner.rotation.y = f.twist + (1 - e) * Math.PI * 0.6;
      f.inner.position.y = -(1 - e) * D_Y * 2.2;
      f.inner.scale.set(0.55 + 0.45 * e, Math.max(0.001, e), 0.55 + 0.45 * e);
      f.slabMat.opacity = e;
      f.glassMat.opacity = e * 0.55;
      f.lineMat.opacity = e * 0.5;
    });
    const coreH = Math.max(0.001, (towerS + LEAD - SPAN * 0.5) * D_Y);
    core.scale.y += (coreH - core.scale.y) * (1 - Math.exp(-dt * 6));
    core.position.y = -CARD_H * 0.5 + core.scale.y / 2;

    // cards
    const active = Math.max(0, Math.round(s)); // counts on forever; the project is active % N
    const introCards = easeOut((intro - 0.45) / 0.55);
    cards.forEach((c, p) => {
      // each project sits at its nearest repeat around the endless helix (never below the ground)
      const i = p + N * Math.round((s - p) / N);
      c.mesh.userData.index = i;
      const near = i >= 0 && Math.abs(i - s) < 12;
      if (near) loadCard(c);
      c.mesh.visible = near;
      if (!near) return;
      c.active += ((i === active ? 1 : 0) - c.active) * (1 - Math.exp(-dt * 6));
      c.hover += ((i === hovered ? 1 : 0) - c.hover) * (1 - Math.exp(-dt * 8));
      const stagger = clamp(introCards * 1.6 - Math.abs(i - s) * 0.12, 0, 1);
      const u = c.mat.uniforms;
      u.uAlpha.value = easeOut(stagger);
      u.uActive.value = c.active;
      u.uHover.value = c.hover;
      u.uCamY.value = 0.45;
      const a = i * D_ANGLE;
      const rr = R + (1 - easeOut(stagger)) * 2.4;
      c.mesh.position.set(Math.sin(a) * rr, i * D_Y + (1 - easeOut(stagger)) * 1.2, Math.cos(a) * rr);
      c.mesh.rotation.y = a;
      // the active card leans forward a touch
      c.mesh.scale.setScalar(1 + c.active * 0.06);
    });

    // camera: slightly above, gently follows the pointer
    const dist = camera.userData.dist;
    camera.position.set(pointer.x < 2 ? pointer.x * 0.35 : 0, 2.7 + (pointer.y < 2 ? pointer.y * 0.2 : 0), dist + (1 - easeOut(intro)) * 6);
    camera.lookAt(0, -0.15, 0);

    // hover picking
    if (pointer.x < 2) {
      ray.setFromCamera(pointer, camera);
      const hit = ray.intersectObjects(cards.filter((c) => c.mesh.visible && c.mat.uniforms.uAlpha.value > 0.5).map((c) => c.mesh), false)[0];
      hovered = hit ? hit.object.userData.index : -1;
      canvas.classList.toggle('is-pointer', hovered >= 0);
    }

    if (intro > 0.6 && active !== lastActive) { lastActive = active; setPill(active % N); }
    renderer.render(scene, camera);
  }
  requestAnimationFrame(frame);
}
