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
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, small ? 1.5 : 1.75));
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
      dirty = true;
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
     The real streets and building footprints of Gerakas from OpenStreetMap: faint street lines on the ground
     and small, dull 3D houses, with the tower standing where the office is. It stays still while the tower
     turns and falls away as you climb. */
  const cityOn = (() => {
    try {
      const q = new URLSearchParams(location.search).get('city');
      if (q === '1') localStorage.setItem('id-city', '1');
      if (q === '0') localStorage.removeItem('id-city');
      return localStorage.getItem('id-city') === '1';
    } catch { return false; }
  })();
  const cityFade = { value: 0 };
  const cityGroup = new THREE.Group();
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
    const city = cityGroup;
    city.position.y = -CARD_H * 0.5 - 0.006;
    city.renderOrder = -1;
    world.add(city);

    /* The town around the office, built like an architect's site model from the real footprints:
       pale plaster blocks of one to three storeys with a faint grid of windows, parapets on the flat roofs,
       balcony slabs along the long side of the taller blocks, some tiled pitched roofs, water heaters,
       olive trees and the odd cypress. Thin drawn edges like the tower's. All of it quiet, so the tower leads;
       it sinks into the paper with distance, clears near the camera, and leaves a plaza around the tower. */
    function buildTown(data) {
      const LEVEL = 3.1 / M;
      const PLAZA = R + 1.7;
      const u = 1 / M;                  // one metre
      let seed = 20011;
      const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
      const WALLS = ['#ebe7de', '#e6e1d6', '#e9e4da', '#e2ddd1', '#ece8e0'].map((c) => new THREE.Color(c));
      const FLAT = new THREE.Color('#dcd6ca');
      const TILE = new THREE.Color('#c4ad9c');
      const SLAB = new THREE.Color('#f0ede6');
      const GEAR = new THREE.Color('#c9c4ba');
      const PANEL = new THREE.Color('#9ea4a3');
      const OLIVE = new THREE.Color('#b8bda9');
      const CYPRESS = new THREE.Color('#9da690');
      const TRUNK = new THREE.Color('#b0a797');
      const pos = [], nor = [], col = [], wu = [], top = [];
      const lines = [];
      const V = (x, y, z) => new THREE.Vector3(x, y, z);
      const n3 = new THREE.Vector3(), e1 = new THREE.Vector3(), e2 = new THREE.Vector3();
      // wall u (metres along the facade) and wall top (metres) drive the window grid; -1 = not a facade
      const tri = (a, b, c, color, out, us = [-1, -1, -1], t = 0) => {
        e1.subVectors(b, a); e2.subVectors(c, a); n3.crossVectors(e1, e2).normalize();
        if (out && n3.dot(out) < 0) n3.negate();
        [a, b, c].forEach((v, i) => {
          pos.push(v.x, v.y, v.z); nor.push(n3.x, n3.y, n3.z); col.push(color.r, color.g, color.b); wu.push(us[i]); top.push(t);
        });
      };
      const quad = (a, b, c, d, color, out, us, t) => {
        tri(a, b, c, color, out, us && [us[0], us[1], us[2]], t);
        tri(a, c, d, color, out, us && [us[0], us[2], us[3]], t);
      };
      const addGeo = (g, color) => {
        const p = g.attributes.position.array, q = g.attributes.normal.array;
        for (let i = 0; i < p.length; i += 3) {
          pos.push(p[i], p[i + 1], p[i + 2]); nor.push(q[i], q[i + 1], q[i + 2]); col.push(color.r, color.g, color.b); wu.push(-1); top.push(0);
        }
        g.dispose();
      };
      const box = (cx, cy, cz, w, h, d, color, ry = 0, rx = 0) => {
        const g = new THREE.BoxGeometry(w, h, d).toNonIndexed();
        g.rotateX(rx); g.rotateY(ry); g.translate(cx, cy, cz);
        addGeo(g, color);
      };
      const line = (a, b) => lines.push(a.x, a.y, a.z, b.x, b.y, b.z);

      for (const b of data.buildings) {
        const pts = [];
        for (let i = 0; i + 1 < b.length; i += 2) pts.push(new THREE.Vector2(b[i] / M, b[i + 1] / M));
        if (pts.length > 2 && pts[0].equals(pts[pts.length - 1])) pts.pop();
        if (pts.length < 3) continue;
        const c = pts.reduce((acc, p) => acc.add(p), new THREE.Vector2()).divideScalar(pts.length);
        if (c.length() < PLAZA) continue;
        let area = 0;
        for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; area += p.x * q.y - q.x * p.y; }
        area = Math.abs(area / 2);
        if (area < 0.15) continue;
        // small houses keep to one or two storeys; the rest are two- to four-storey apartment blocks
        const small = area < 2.5;
        const levels = small ? 1 + Math.floor(rnd() * 2) : Math.min(4, 2 + Math.floor(rnd() * 2.6));
        const h = levels * LEVEL;
        const wall = WALLS[Math.floor(rnd() * WALLS.length)];
        const pitched = pts.length === 4 && small && rnd() < 0.6;
        const wallTop = pitched ? h : h + 0.9 * u;          // flat roofs get a parapet
        const topM = wallTop * M;

        // facades, with u running along the perimeter so windows line up around corners
        let run = 0;
        for (let i = 0; i < pts.length; i++) {
          const p = pts[i], q = pts[(i + 1) % pts.length];
          const len = p.distanceTo(q) * M;
          const out = V((p.x + q.x) / 2 - c.x, 0, (p.y + q.y) / 2 - c.y);
          quad(V(p.x, 0, p.y), V(q.x, 0, q.y), V(q.x, wallTop, q.y), V(p.x, wallTop, p.y), wall, out, [run, run + len, run + len, run], topM);
          run += len + 1.1;
          line(V(p.x, 0, p.y), V(p.x, wallTop, p.y));
          line(V(p.x, wallTop, p.y), V(q.x, wallTop, q.y));
        }

        const up = V(0, 1, 0);
        if (pitched) {
          let [p0, p1, p2, p3] = pts;
          if (p0.distanceTo(p1) < p1.distanceTo(p2)) [p0, p1, p2, p3] = [p1, p2, p3, p0];
          const rh = p1.distanceTo(p2) * 0.28;
          const m0 = new THREE.Vector2().addVectors(p3, p0).multiplyScalar(0.5);
          const m1 = new THREE.Vector2().addVectors(p1, p2).multiplyScalar(0.5);
          const A = (p, y) => V(p.x, y, p.y);
          quad(A(p0, h), A(p1, h), A(m1, h + rh), A(m0, h + rh), TILE, up);
          quad(A(p2, h), A(p3, h), A(m0, h + rh), A(m1, h + rh), TILE, up);
          tri(A(p1, h), A(p2, h), A(m1, h + rh), wall, V(m1.x - c.x, 0, m1.y - c.y));
          tri(A(p3, h), A(p0, h), A(m0, h + rh), wall, V(m0.x - c.x, 0, m0.y - c.y));
          line(A(m0, h + rh), A(m1, h + rh));
          for (const [p, m] of [[p0, m0], [p3, m0], [p1, m1], [p2, m1]]) line(A(p, h), A(m, h + rh));
        } else {
          for (const [i, j, k] of THREE.ShapeUtils.triangulateShape(pts, [])) {
            tri(V(pts[i].x, h, pts[i].y), V(pts[j].x, h, pts[j].y), V(pts[k].x, h, pts[k].y), FLAT, up);
          }
          if (rnd() < 0.55) {
            const ry = rnd() * Math.PI;
            box(c.x, h + 0.4 * u, c.y, 1.4 * u, 0.6 * u, 0.6 * u, GEAR, ry);
            box(c.x + Math.sin(ry) * 0.9 * u, h + 0.5 * u, c.y + Math.cos(ry) * 0.9 * u, 2 * u, 0.08 * u, 1.1 * u, PANEL, ry, -0.5);
          }
        }

        // balcony slabs along the longest facade of the taller blocks
        if (levels >= 2 && rnd() < 0.65) {
          let bi = 0, bl = 0;
          for (let i = 0; i < pts.length; i++) { const L = pts[i].distanceTo(pts[(i + 1) % pts.length]); if (L > bl) { bl = L; bi = i; } }
          if (bl * M > 5) {
            const p = pts[bi], q = pts[(bi + 1) % pts.length];
            const dx = (q.x - p.x) / bl, dz = (q.y - p.y) / bl;
            let nx = dz, nz = -dx;
            if (nx * ((p.x + q.x) / 2 - c.x) + nz * ((p.y + q.y) / 2 - c.y) < 0) { nx = -nx; nz = -nz; }
            const ry = Math.atan2(-dz, dx), depth = 1.2 * u, mx = (p.x + q.x) / 2 + nx * depth / 2, mz = (p.y + q.y) / 2 + nz * depth / 2;
            for (let k = 1; k < levels; k++) {
              box(mx, k * LEVEL, mz, bl * 0.86, 0.22 * u, depth, SLAB, ry);
              const half = bl * 0.43;
              line(V(mx - dx * half + nx * depth / 2, k * LEVEL + 0.11 * u, mz - dz * half + nz * depth / 2), V(mx + dx * half + nx * depth / 2, k * LEVEL + 0.11 * u, mz + dz * half + nz * depth / 2));
            }
          }
        }
      }

      // trees along the smaller roads: grey-green olives, and now and then a dark slim cypress
      let trees = 0;
      for (const f of data.roads.minor) {
        for (let i = 0; i + 3 < f.length && trees < 300; i += 2) {
          const ax = f[i] / M, az = f[i + 1] / M, bx = f[i + 2] / M, bz = f[i + 3] / M;
          const L = Math.hypot(bx - ax, bz - az);
          if (L < 0.01) continue;
          for (let t = 1.2; t < L; t += 3.4) {
            if (rnd() < 0.55) continue;
            const side = rnd() < 0.5 ? 1 : -1;
            const x = ax + (bx - ax) * (t / L) + (-(bz - az) / L) * side * 0.8;
            const z = az + (bz - az) * (t / L) + ((bx - ax) / L) * side * 0.8;
            const r = Math.hypot(x, z);
            if (r < PLAZA || r > 50) continue;
            if (rnd() < 0.22) {
              const hgt = (6 + rnd() * 3) * u;
              const g = new THREE.ConeGeometry(0.55 * u, hgt, 7).toNonIndexed();
              g.translate(x, hgt / 2 + 0.3 * u, z);
              addGeo(g, CYPRESS);
            } else {
              box(x, 0.9 * u, z, 0.25 * u, 1.8 * u, 0.25 * u, TRUNK);
              const g = new THREE.IcosahedronGeometry((1.6 + rnd() * 0.7) * u, 1).toNonIndexed();
              g.scale(1.15, 0.72, 1.15); g.translate(x, 2.6 * u, z);
              addGeo(g, OLIVE);
            }
            trees++;
          }
        }
      }

      const fog = /* glsl */`
        float townFog(float r, float depth, float fade) {
          // far away it sinks into the paper; close to the camera it clears, so nothing blocks the view
          return max(max(smoothstep(10.0, 44.0, r), 1.0 - fade), 1.0 - smoothstep(6.5, 10.5, depth));
        }`;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
      g.setAttribute('aCol', new THREE.Float32BufferAttribute(col, 3));
      g.setAttribute('aU', new THREE.Float32BufferAttribute(wu, 1));
      g.setAttribute('aTop', new THREE.Float32BufferAttribute(top, 1));
      const shared = { uPaper: { value: new THREE.Color('#eeece7') }, uFade: cityFade, uM: { value: M } };
      const townMat = new THREE.ShaderMaterial({
        transparent: true, side: THREE.DoubleSide, uniforms: shared,
        vertexShader: /* glsl */`
          attribute vec3 aCol;
          attribute float aU;
          attribute float aTop;
          varying vec3 vCol;
          varying vec3 vN;
          varying float vY;
          varying float vR;
          varying float vDepth;
          varying float vU;
          varying float vTop;
          void main() {
            vCol = aCol; vN = normal; vY = position.y; vR = length(position.xz); vU = aU; vTop = aTop;
            vec4 mv = modelViewMatrix * vec4(position, 1.0);
            vDepth = -mv.z;
            gl_Position = projectionMatrix * mv;
          }`,
        fragmentShader: /* glsl */`
          uniform vec3 uPaper;
          uniform float uFade;
          uniform float uM;
          varying vec3 vCol;
          varying vec3 vN;
          varying float vY;
          varying float vR;
          varying float vDepth;
          varying float vU;
          varying float vTop;
          ${fog}
          float band(float x, float a, float b, float s) { return smoothstep(a - s, a + s, x) * (1.0 - smoothstep(b - s, b + s, x)); }
          void main() {
            vec3 n = normalize(vN);
            float key = max(dot(n, normalize(vec3(-0.55, 0.8, 0.4))), 0.0);
            float fill = max(dot(n, normalize(vec3(0.6, 0.3, -0.5))), 0.0);
            float shade = 0.7 + 0.24 * key + 0.06 * fill;
            vec3 c = vCol;
            float ym = vY * uM;
            if (vU >= 0.0) {
              // a quiet grid of windows, set back from the corners and below the roofline
              float near = 1.0 - smoothstep(18.0, 40.0, vR);
              float wx = band(fract(vU / 3.2), 0.3, 0.72, 0.03);
              float wy = band(fract(ym / 3.1), 0.3, 0.78, 0.03);
              float inside = step(0.4, ym) * (1.0 - step(vTop - 1.0, ym));
              c = mix(c, vec3(0.66, 0.69, 0.7), wx * wy * inside * 0.5 * near);
              // darker where the walls meet the ground
              shade *= mix(0.84, 1.0, smoothstep(0.0, 1.6, ym));
            }
            c *= shade;
            float f = townFog(vR, vDepth, uFade);
            c = mix(c, uPaper, f);
            float a = 1.0 - smoothstep(0.7, 1.0, f);
            if (a < 0.01) discard;
            gl_FragColor = vec4(c, a);
            #include <colorspace_fragment>
          }`,
      });
      const lineGeo = new THREE.BufferGeometry();
      lineGeo.setAttribute('position', new THREE.Float32BufferAttribute(lines, 3));
      const lineMat = new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, uniforms: shared,
        vertexShader: /* glsl */`
          varying float vR;
          varying float vDepth;
          void main() {
            vR = length(position.xz);
            vec4 mv = modelViewMatrix * vec4(position, 1.0);
            vDepth = -mv.z;
            gl_Position = projectionMatrix * mv;
          }`,
        fragmentShader: /* glsl */`
          uniform float uFade;
          varying float vR;
          varying float vDepth;
          ${fog}
          void main() {
            float a = 0.2 * (1.0 - townFog(vR, vDepth, uFade));
            if (a < 0.004) discard;
            gl_FragColor = vec4(0.09, 0.09, 0.08, a);
            #include <colorspace_fragment>
          }`,
      });
      const town = new THREE.Group();
      town.add(new THREE.Mesh(g, townMat), new THREE.LineSegments(lineGeo, lineMat));
      return town;
    }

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
      city.add(buildTown(data));
      dirty = true;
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
  window.addEventListener('resize', () => { resize(); dirty = true; });

  /* ---------------- Input ---------------- */
  let dirty = true;                // something changed that the loop has not drawn yet
  const nudge = (d) => {
    target = Math.max(0, target + d);
    lastInput = performance.now();
    hint.classList.add('is-gone');
    dirty = true;
  };
  window.addEventListener('wheel', (e) => {
    e.preventDefault();
    const unit = e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? vh : 1;
    nudge((e.deltaY + e.deltaX * 0.6) * unit * 0.0024);
  }, { passive: false });

  // pick the card under a screen point
  const pick = (x, y) => {
    ray.setFromCamera(new THREE.Vector2((x / vw) * 2 - 1, -(y / vh) * 2 + 1), camera);
    const hit = ray.intersectObjects(cards.filter((c) => c.mesh.visible && c.mat.uniforms.uAlpha.value > 0.5).map((c) => c.mesh), false)[0];
    return hit ? hit.object.userData.index : -1;
  };
  const openCard = (i) => {
    if (i < 0) return;
    if (i === Math.round(s)) go(`project.html?p=${PROJECTS[i % N].slug}`);
    else { target = i; lastInput = 0; dirty = true; }
  };

  // drag with a mouse, swipe on a phone: a short, deliberate swipe always moves at least one card,
  // a fast flick moves several, and a tap opens the card under the finger
  let drag = null;
  canvas.addEventListener('pointerdown', (e) => {
    const now = performance.now();
    drag = { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, moved: 0, start: target, v: 0, t: now, touch: e.pointerType !== 'mouse' };
    try { canvas.setPointerCapture(e.pointerId); } catch { /* the pointer is already gone */ }
  });
  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'mouse') { pointer.set((e.clientX / vw) * 2 - 1, -(e.clientY / vh) * 2 + 1); dirty = true; }
    if (!drag) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    drag.x = e.clientX; drag.y = e.clientY; drag.moved += Math.abs(dx) + Math.abs(dy);
    // on touch, half the screen width (or a third of its height) is one card; with a mouse it stays finer
    const d = drag.touch ? -dx / (vw * 0.45) - dy / (vh * 0.33) : -dx * 0.006 - dy * 0.012;
    const now = performance.now(), dtm = Math.max(1, now - drag.t);
    drag.v = drag.v * 0.6 + (d / dtm) * 0.4;   // cards per millisecond, smoothed
    drag.t = now;
    nudge(d);
  });
  const endDrag = (e) => {
    if (!drag) return;
    const d = drag;
    drag = null;
    if (d.moved < 8) {
      openCard(e && e.type === 'pointerup' ? pick(e.clientX, e.clientY) : -1);
      return;
    }
    // settle on a whole card in the direction of travel, carried further by a quick flick
    const from = Math.round(d.start);
    const travel = target - d.start;
    const thrown = target + d.v * 110;
    let to = Math.round(thrown);
    if (Math.abs(travel) > 0.22 || Math.abs(d.v) > 0.0035) {
      const dir = Math.sign(Math.abs(travel) > 0.22 ? travel : d.v);
      to = dir > 0 ? Math.max(from + 1, to) : Math.min(from - 1, to);
    }
    target = Math.max(0, to);
    lastInput = 0;
    dirty = true;
  };
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', () => { if (drag) { target = Math.max(0, Math.round(target)); drag = null; dirty = true; } });
  canvas.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse' && !drag) { pointer.set(9, 9); hovered = -1; dirty = true; } });
  window.addEventListener('keydown', (e) => {
    if (document.body.classList.contains('menu-open')) return;
    dirty = true;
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
  let settleUntil = 0;            // keep drawing until the last easing has died down
  function frame() {
    requestAnimationFrame(frame);
    const raw = clock.getDelta();
    // at rest nothing moves, so nothing is drawn: no work for the GPU until the next input
    const easing = drag || intro < 1 || Math.abs(target - s) > 1e-4 || Math.abs(Math.round(target) - target) > 1e-4;
    const now = performance.now();
    if (easing || dirty) settleUntil = now + 1500;
    if (now > settleUntil) return;
    dirty = false;
    const dt = Math.min(raw, 0.05);
    if (!lowered && raw < 0.5) { slowFrames = raw > 0.045 ? slowFrames + 1 : Math.max(0, slowFrames - 1); if (slowFrames > 20) { lowered = true; renderer.setPixelRatio(1); resize(); } }

    intro = INTRO_MS ? clamp((performance.now() - t0) / INTRO_MS, 0, 1) : 1;
    // snap to the nearest card once input settles
    if (performance.now() - lastInput > 220 && !drag) target += (Math.round(target) - target) * (1 - Math.exp(-dt * 8));
    s += (target - s) * (1 - Math.exp(-dt * 5));

    const climbY = s * D_Y;
    world.position.y = -climbY;
    if (cityOn) { cityFade.value = easeOut(intro) * (1 - smooth((s - 4) / 16)); cityGroup.visible = cityFade.value > 0.005; }
    helix.rotation.y = -s * D_ANGLE;
    tower.rotation.y = -s * D_ANGLE * TOWER_SPIN;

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
