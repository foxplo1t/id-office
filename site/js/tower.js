// The tower's floor kit: ten floor types and a crown, built once and shared by every floor.
// Three lineages, one model: Fallingwater (stone, cantilevered terraces, Cherokee-red frames),
// the Eames House (steel grid, coloured infill, X-bracing, translucent screens) and
// Casa Batlló (undulating slabs, bone columns, mask balconies, mosaic, the dragon-back roof).
// Every floor shares the slab thickness, the line weight and a limited palette so they stack as one building.
import * as THREE from 'three';

const INK = '#2a2926';
const WHITE = '#f6f3ec';
const BONE = '#eee5d3';
const CREAM = '#e8dcc3';
const GLASS = '#d9e1dd';
const GLASS_B = '#cbdcd7';
const FROST = '#f7f5ef';
const STONES = ['#c7baa0', '#b8aa8f', '#d3c7ae', '#ad9e83', '#c1b397'];
const STONE_LINE = '#8a7f69';
const CHEROKEE = '#9b4430';
const STEEL = '#2d2d2a';
const EAMES = ['#b5473a', '#3e5f86', '#2d2d2a', '#c59638'];
const MOSAIC = ['#5e9690', '#6b8eb0', '#6d9a5c', '#c8a04c', '#c48878', '#8fb3a9'];
const LEAF = ['#7f9466', '#6c875b', '#91a273'];

const S = 1.12;   // slab half-size
const T = 0.05;   // slab thickness
const F = 0.97;   // facade line
const PI = Math.PI;

function rng(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const pick = (rnd, arr) => arr[Math.floor(rnd() * arr.length)];

/* ---------- shapes (shape y maps to world -z after extrusion) ---------- */
function rrect(hw, hd, r, cx = 0, cz = 0) {
  const s = new THREE.Shape();
  const x0 = cx - hw, x1 = cx + hw, y0 = -cz - hd, y1 = -cz + hd;
  s.moveTo(x0 + r, y0); s.lineTo(x1 - r, y0); s.quadraticCurveTo(x1, y0, x1, y0 + r);
  s.lineTo(x1, y1 - r); s.quadraticCurveTo(x1, y1, x1 - r, y1); s.lineTo(x0 + r, y1);
  s.quadraticCurveTo(x0, y1, x0, y1 - r); s.lineTo(x0, y0 + r); s.quadraticCurveTo(x0, y0, x0 + r, y0);
  return s;
}
const superR = (th) => Math.pow(Math.pow(Math.abs(Math.cos(th)), 5) + Math.pow(Math.abs(Math.sin(th)), 5), -1 / 5);
// an undulating, softly squared outline: radius as a function of angle (world x = r cos, z = r sin)
const wave = (half, amp, freq, phase) => (th) => half * superR(th) * (1 + amp * Math.sin(freq * th + phase));
function waveShape(fn, seg = 144) {
  const pts = [];
  for (let k = 0; k < seg; k++) { const th = (k / seg) * PI * 2, r = fn(th); pts.push(new THREE.Vector2(r * Math.cos(th), -r * Math.sin(th))); }
  return new THREE.Shape(pts);
}
function ring(outer, inner) { outer.holes.push(inner); return outer; }
function extrude(shape, depth, y0, curveSegments = 8) {
  const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments });
  g.rotateX(-PI / 2);
  g.translate(0, y0, 0);
  return g;
}
function maskShape() {
  // Batlló balcony: a mask with two eye openings
  const s = new THREE.Shape();
  s.moveTo(-0.16, 0.105);
  s.quadraticCurveTo(-0.08, 0.135, 0, 0.088);
  s.quadraticCurveTo(0.08, 0.135, 0.16, 0.105);
  s.quadraticCurveTo(0.16, 0.02, 0.075, 0);
  s.lineTo(-0.075, 0);
  s.quadraticCurveTo(-0.16, 0.02, -0.16, 0.105);
  for (const sx of [-1, 1]) { const h = new THREE.Path(); h.absellipse(sx * 0.066, 0.062, 0.034, 0.019, 0, PI * 2, false, 0); s.holes.push(h); }
  return s;
}

/* ---------- the four facade sides: local (u along the side, o outward) -> world ---------- */
const SIDES = [0, PI / 2, PI, -PI / 2].map((ry) => ({
  ry,
  at: (u, o) => [u * Math.cos(ry) + o * Math.sin(ry), -u * Math.sin(ry) + o * Math.cos(ry)],
}));

/* ---------- a kit collects parts into one solid, one glass and one line geometry ---------- */
class Kit {
  constructor() { this.solid = []; this.glass = []; this.lp = []; this.lc = []; }
  put(geo, color, o = {}) {
    if (geo.index) geo = geo.toNonIndexed();
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(o.x || 0, o.y || 0, o.z || 0),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(o.rx || 0, o.ry || 0, o.rz || 0)),
      o.s ? new THREE.Vector3(...o.s) : new THREE.Vector3(1, 1, 1),
    );
    geo.applyMatrix4(m);
    if (!geo.attributes.normal) geo.computeVertexNormals();
    if (o.edges !== false) this.edges(geo, o.edge || INK, o.thresh || 28);
    const c = new THREE.Color(color), n = geo.attributes.position.count, col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    (o.glass ? this.glass : this.solid).push(geo);
  }
  box(w, h, d, x, y, z, color, o = {}) { this.put(new THREE.BoxGeometry(w, h, d), color, { ...o, x, y, z }); }
  edges(geo, color, thresh) {
    const e = new THREE.EdgesGeometry(geo, thresh), p = e.attributes.position.array, c = new THREE.Color(color);
    for (let i = 0; i < p.length; i++) this.lp.push(p[i]);
    for (let i = 0; i < p.length / 3; i++) this.lc.push(c.r, c.g, c.b);
    e.dispose();
  }
  line(a, b, color = INK) {
    const c = new THREE.Color(color);
    this.lp.push(a[0], a[1], a[2], b[0], b[1], b[2]);
    this.lc.push(c.r, c.g, c.b, c.r, c.g, c.b);
  }
  build() {
    const lines = new THREE.BufferGeometry();
    lines.setAttribute('position', new THREE.Float32BufferAttribute(this.lp, 3));
    lines.setAttribute('color', new THREE.Float32BufferAttribute(this.lc, 3));
    return { solid: merge(this.solid), glass: merge(this.glass), lines };
  }
}
function merge(list) {
  if (!list.length) return null;
  let n = 0;
  for (const g of list) n += g.attributes.position.count;
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3);
  let o = 0;
  for (const g of list) {
    pos.set(g.attributes.position.array, o * 3);
    nor.set(g.attributes.normal.array, o * 3);
    col.set(g.attributes.color.array, o * 3);
    o += g.attributes.position.count;
    g.dispose();
  }
  const m = new THREE.BufferGeometry();
  m.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  m.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  m.setAttribute('color', new THREE.BufferAttribute(col, 3));
  m.computeBoundingSphere();
  return m;
}

/* ---------- the floor types ---------- */
export function buildFloorTypes(H) {
  const W = H - T; // wall height

  // shared pieces
  const slab = (k, color = WHITE, r = 0.26) => k.put(extrude(rrect(S, S, r), T, 0), color);
  const core = (k, half = 0.96, color = GLASS) => k.put(extrude(rrect(half, half, 0.2), W, T), color, { glass: true });
  const frames = (k, color, n = 8, sides = [0, 1, 2, 3], half = 0.965) => {
    for (const si of sides) {
      const sd = SIDES[si];
      for (let i = 1; i < n; i++) {
        const u = -0.76 + (1.52 * i) / n, [x, z] = sd.at(u, half);
        k.line([x, T, z], [x, H, z], color);
      }
      const [ax, az] = sd.at(-0.76, half), [bx, bz] = sd.at(0.76, half);
      k.line([ax, T + W * 0.62, az], [bx, T + W * 0.62, bz], color);
    }
  };
  const stoneRun = (k, rnd, side, u0, u1, o = 0.985, thick = 0.11) => {
    const sd = SIDES[side], courses = 3, ch = W / courses;
    for (let c = 0; c < courses; c++) {
      let u = u0, first = true;
      while (u < u1 - 0.02) {
        let len = 0.13 + rnd() * 0.22;
        if (first && c % 2) len *= 0.55;
        first = false;
        len = Math.min(len, u1 - u);
        const h = ch * (0.8 + rnd() * 0.16);
        const [x, z] = sd.at(u + len / 2, o + (rnd() - 0.5) * 0.022);
        k.box(len - 0.008, h, thick * (0.85 + rnd() * 0.3), x, T + ch * c + ch / 2, z, pick(rnd, STONES), { ry: sd.ry, edge: STONE_LINE });
        u += len;
      }
    }
  };
  const stonePier = (k, rnd, x, z, w = 0.2) => {
    const courses = 3, ch = W / courses;
    for (let c = 0; c < courses; c++) {
      const h = ch * (0.84 + rnd() * 0.12);
      k.box(w * (0.9 + rnd() * 0.2), h, w * (0.9 + rnd() * 0.2), x + (rnd() - 0.5) * 0.02, T + ch * c + ch / 2, z + (rnd() - 0.5) * 0.02, pick(rnd, STONES), { edge: STONE_LINE, ry: (rnd() - 0.5) * 0.08 });
    }
  };
  const terrace = (k, side, u0, u1, depth) => {
    // Fallingwater: a deep cantilevered tray with a cream parapet, thicker than the floor slab
    const sd = SIDES[side], hw = (u1 - u0) / 2, hd = depth / 2;
    const [x, z] = sd.at((u0 + u1) / 2, F - 0.03 + hd);
    k.put(extrude(rrect(hw, hd, 0.05), T + 0.035, -0.035), CREAM, { x, z, ry: sd.ry });
    k.put(extrude(ring(rrect(hw, hd, 0.05), rrect(hw - 0.038, hd - 0.038, 0.03)), 0.085, T), CREAM, { x, z, ry: sd.ry });
  };

  // Eames: a crisp steel frame with infill bays
  const eames = (k, rnd, { bays, mode }) => {
    slab(k, WHITE, 0.1);
    k.put(extrude(ring(rrect(S + 0.006, S + 0.006, 0.1), rrect(S - 0.012, S - 0.012, 0.09)), 0.016, T - 0.018), '#55544f', { edges: false });
    k.box(2 * F - 0.03, W, 2 * F - 0.03, 0, T + W / 2, 0, mode === 'screen' ? FROST : GLASS, { glass: true, edge: STEEL });
    const bw = (2 * F) / bays;
    let colours = mode === 'grid' ? 3 : 0;
    SIDES.forEach((sd, si) => {
      for (let i = 0; i < bays; i++) {
        const u = -F + i * bw, [cx, cz] = sd.at(u, F + 0.004);
        k.box(0.024, W, 0.024, cx, T + W / 2, cz, STEEL, { edges: false });
        const uc = u + bw / 2, roll = rnd();
        const [px, pz] = sd.at(uc, F + 0.008), [lx, lz] = sd.at(u + 0.012, F + 0.014), [rx, rz] = sd.at(u + bw - 0.012, F + 0.014);
        if (mode === 'screen') {
          // translucent panels with a shoji-like grid; one open bay per side
          if (i === (si + 1) % bays) { k.line([lx, T + W * 0.5, lz], [rx, T + W * 0.5, rz], STEEL); continue; }
          k.box(bw - 0.03, W - 0.01, 0.01, px, T + W / 2, pz, FROST, { glass: true, ry: sd.ry, edge: STEEL });
          for (const f of [0.34, 0.67]) {
            const [ax, az] = sd.at(u + bw * f, F + 0.016);
            k.line([ax, T, az], [ax, H, az], STEEL);
            k.line([lx, T + W * f, lz], [rx, T + W * f, rz], STEEL);
          }
        } else if (mode === 'brace') {
          if (roll < 0.34) {
            k.line([lx, T, lz], [rx, H, rz], STEEL);
            k.line([rx, T, rz], [lx, H, lz], STEEL);
          } else if (roll < 0.5) {
            k.box(bw - 0.03, W * 0.4, 0.012, px, T + W * 0.2, pz, WHITE, { ry: sd.ry, edge: STEEL });
          } else {
            k.line([lx, T + W * 0.55, lz], [rx, T + W * 0.55, rz], STEEL);
          }
        } else {
          if (roll < 0.42) {
            k.line([lx, T + W * 0.55, lz], [rx, T + W * 0.55, rz], STEEL);
          } else if (roll < 0.7 || colours <= 0) {
            k.box(bw - 0.03, W - 0.01, 0.012, px, T + W / 2, pz, WHITE, { ry: sd.ry, edge: STEEL });
          } else {
            colours--;
            k.box(bw - 0.03, W * 0.55, 0.012, px, T + W * 0.275, pz, pick(rnd, EAMES), { ry: sd.ry, edge: STEEL });
            k.line([lx, T + W * 0.55, lz], [rx, T + W * 0.55, rz], STEEL);
          }
        }
      }
    });
    if (mode === 'brace') {
      // corrugated deck edge and a light steel balcony
      SIDES.forEach((sd) => {
        for (let u = -S + 0.12; u < S - 0.1; u += 0.045) {
          const [x, z] = sd.at(u, S + 0.008);
          k.line([x, T - 0.03, z], [x, T - 0.002, z], STEEL);
        }
      });
      const sd = SIDES[0], [bx, bz] = sd.at(0.15, S + 0.12);
      k.box(0.8, 0.018, 0.26, bx, T - 0.01, bz, WHITE, { edge: STEEL });
      const rail = T + 0.085;
      const corners = [[-0.25, S], [-0.25, S + 0.24], [0.55, S + 0.24], [0.55, S]].map(([u, o]) => sd.at(u, o));
      for (let c = 0; c < 3; c++) k.line([corners[c][0], rail, corners[c][1]], [corners[c + 1][0], rail, corners[c + 1][1]], STEEL);
      for (let u = -0.25; u <= 0.551; u += 0.1) { const [x, z] = sd.at(u, S + 0.24); k.line([x, T, z], [x, rail, z], STEEL); }
    }
  };

  // Batlló: undulating slab and glass, plus whatever the type adds
  const batllo = (k, slabFn, coreFn, coreTop = H) => {
    k.put(extrude(waveShape(slabFn), T, 0), BONE);
    k.put(extrude(waveShape(coreFn), coreTop - T, T), GLASS_B, { glass: true });
  };
  const mullionsOnWave = (k, fn, n, skip = () => false, top = H) => {
    for (let i = 0; i < n; i++) {
      const th = (i / n) * PI * 2;
      if (skip(th)) continue;
      const r = fn(th) + 0.003;
      k.line([r * Math.cos(th), T, r * Math.sin(th)], [r * Math.cos(th), top, r * Math.sin(th)], INK);
    }
  };
  const boneProfile = (h) => [[0, 0], [0.034, 0], [0.04, 0.06], [0.025, 0.3], [0.034, 0.47], [0.045, 0.5], [0.034, 0.53], [0.024, 0.72], [0.036, 0.93], [0.052, 1], [0, 1]]
    .map(([r, y]) => new THREE.Vector2(r, y * h));

  const types = {
    // 1. Fallingwater stone: rough masonry walls holding a red-framed ribbon of glass
    stone(k, rnd) {
      slab(k);
      core(k);
      stoneRun(k, rnd, 2, -0.8, 0.8);
      stoneRun(k, rnd, 3, -0.8, 0.15);
      frames(k, CHEROKEE, 8, [0, 1]);
      stonePier(k, rnd, 0.98, 0.98, 0.18);
    },
    // 2. Fallingwater terrace: one long cantilever
    terrace(k, rnd) {
      slab(k);
      core(k);
      frames(k, CHEROKEE, 8);
      terrace(k, 0, -0.75, 0.55, 0.62);
      stonePier(k, rnd, -0.98, -0.98);
    },
    // 3. Fallingwater cross: two trays at right angles, stone at the back
    cross(k, rnd) {
      slab(k);
      core(k);
      frames(k, CHEROKEE, 6, [0, 1]);
      terrace(k, 0, -0.15, 0.85, 0.48);
      terrace(k, 1, -0.85, 0.15, 0.7);
      stoneRun(k, rnd, 2, -0.6, 0.6);
    },
    // 4. Eames grid: steel bays with white, glass and coloured infill
    grid(k, rnd) { eames(k, rnd, { bays: 5, mode: 'grid' }); },
    // 5. Eames bracing: open glass bays, X-braces, corrugated deck, steel balcony
    brace(k, rnd) { eames(k, rnd, { bays: 4, mode: 'brace' }); },
    // 6. Eames screens: translucent panels on a fine grid
    screen(k, rnd) { eames(k, rnd, { bays: 4, mode: 'screen' }); },
    // 7. Batlló masks: undulating slab with skull-like balconies
    bone(k) {
      const sf = wave(1.06, 0.035, 8, 0.4), cf = wave(0.92, 0.035, 8, 0.4);
      batllo(k, sf, cf);
      const spots = [PI / 2 - 0.5, PI / 2, PI / 2 + 0.5, -0.28, 0.28];
      mullionsOnWave(k, cf, 36, (th) => spots.some((a) => Math.abs(Math.atan2(Math.sin(th - a), Math.cos(th - a))) < 0.09));
      for (const th of spots) {
        const r = cf(th), ry = PI / 2 - th;
        const [px, pz] = [Math.cos(th) * (r + 0.03), Math.sin(th) * (r + 0.03)];
        const plat = new THREE.Shape(); plat.absellipse(0, 0, 0.17, 0.15, 0, PI * 2, false, 0);
        k.put(extrude(plat, 0.022, T, 16), BONE, { x: px, z: pz, ry });
        const m = new THREE.ExtrudeGeometry(maskShape(), { depth: 0.014, bevelEnabled: false, curveSegments: 8 });
        m.translate(0, 0, -0.007);
        k.put(m, CREAM, { x: Math.cos(th) * (r + 0.165), y: T + 0.02, z: Math.sin(th) * (r + 0.165), ry, thresh: 40 });
      }
    },
    // 8. Batlló wave: rolling glass under a band of mosaic
    wave(k, rnd) {
      const sf = wave(1.07, 0.045, 5, 1.1), cf = wave(0.9, 0.045, 5, 1.1), band = 0.062;
      batllo(k, sf, cf, H - band);
      const of = wave(0.935, 0.045, 5, 1.1);
      k.put(extrude(ring(waveShape(of), waveShape(wave(0.88, 0.045, 5, 1.1))), band, H - band), BONE);
      const n = 120;
      for (let row = 0; row < 2; row++) {
        for (let i = 0; i < n; i++) {
          const th = ((i + row * 0.5) / n) * PI * 2, r = of(th) + 0.004;
          k.box(0.044, 0.022, 0.008, r * Math.cos(th), H - band + 0.017 + row * 0.027, r * Math.sin(th), pick(rnd, MOSAIC), { ry: PI / 2 - th, edges: false });
        }
      }
      mullionsOnWave(k, cf, 28, () => false, H - band);
    },
    // 9. Batlló loggia: a ring of bone columns around recessed glass
    loggia(k) {
      const sf = wave(1.08, 0.03, 6, 0), cf = wave(0.8, 0.03, 6, 0), cols = wave(1.0, 0.03, 6, 0);
      batllo(k, sf, cf);
      const lathe = new THREE.LatheGeometry(boneProfile(W - 0.03), 9);
      for (let i = 0; i < 22; i++) {
        const th = (i / 22) * PI * 2, r = cols(th);
        k.put(lathe.clone(), BONE, { x: r * Math.cos(th), y: T, z: r * Math.sin(th), edges: false });
      }
      lathe.dispose();
      k.put(extrude(ring(waveShape(wave(1.05, 0.03, 6, 0)), waveShape(wave(0.95, 0.03, 6, 0))), 0.03, H - 0.03), BONE);
      mullionsOnWave(k, cf, 24);
    },
    // 10. Garden: an open floor under a timber trellis, planters and trees (Fallingwater's woods)
    garden(k, rnd) {
      slab(k);
      k.put(extrude(rrect(0.46, 0.42, 0.12, -0.42, -0.4), W, T), GLASS, { glass: true });
      stoneRun(k, rnd, 2, -0.92, -0.05);
      stonePier(k, rnd, -0.98, 0.98);
      for (const [x, z] of [[0.98, 0.98], [0.98, -0.98], [0.98, 0.1]]) k.box(0.03, W, 0.03, x, T + W / 2, z, WHITE, { edges: false });
      for (let z = 0.02; z <= 0.98; z += 0.08) k.box(1.08, 0.014, 0.016, 0.46, H - 0.012, z, CREAM, { edge: STONE_LINE });
      for (const x of [-0.06, 0.98]) k.box(0.022, 0.02, 1.04, x, H - 0.03, 0.5, CREAM, { edge: STONE_LINE });
      k.box(0.72, 0.07, 0.14, 0.38, T + 0.035, 0.95, CREAM);
      k.box(0.7, 0.018, 0.12, 0.38, T + 0.075, 0.95, LEAF[1], { edges: false });
      for (const [x, z, sc] of [[0.55, 0.4, 1], [0.18, 0.62, 0.8], [0.8, -0.5, 0.9], [0.3, -0.85, 0.7]]) {
        k.put(new THREE.IcosahedronGeometry(0.1 * sc, 0), pick(rnd, LEAF), { x, y: T + 0.09 + 0.06 * sc, z, s: [1, 1.15, 1], edges: false });
        k.line([x, T, z], [x, T + 0.08, z], STONE_LINE);
      }
    },
    // 11. Fallingwater ribbon: cream parapet and fascia bands, red ribbon windows meeting at glass corners, an eyebrow canopy
    ribbon(k) {
      slab(k);
      core(k);
      const band = (y0, h) => k.put(extrude(ring(rrect(1.0, 1.0, 0.22), rrect(0.955, 0.955, 0.2)), h, y0), CREAM);
      band(T, W * 0.36);
      band(H - 0.045, 0.045);
      const y0 = T + W * 0.36, y1 = H - 0.045;
      for (const sd of SIDES) {
        for (let i = 1; i < 10; i++) {
          const u = -0.78 + (1.56 * i) / 10, [x, z] = sd.at(u, 1.002);
          k.line([x, y0, z], [x, y1, z], CHEROKEE);
        }
      }
      const [cx, cz] = SIDES[1].at(-0.1, 1.0 + 0.17);
      k.box(0.34, 0.022, 1.3, cx, H - 0.06, cz, CREAM);
    },
    // 12. Fallingwater pool: a cantilevered tray holding water, stone behind
    pool(k, rnd) {
      slab(k);
      core(k);
      frames(k, CHEROKEE, 8, [0, 1, 2]);
      terrace(k, 1, -0.82, 0.82, 0.58);
      const [wx, wz] = SIDES[1].at(0, F - 0.03 + 0.29);
      k.box(0.46, 0.03, 1.5, wx + 0.02, T + 0.012, wz, '#94b3b6', { edge: '#6f8f92' });
      for (let s = 0; s < 3; s++) k.box(0.16, 0.02, 0.07, wx + 0.38 + s * 0.06, T - 0.04 - s * 0.045, wz + 0.5, CREAM, { edge: STONE_LINE });
      stoneRun(k, rnd, 3, -0.8, 0.8);
    },
    // 13. Eames mondrian: irregular bays, two tiers, a bolder colour composition
    mondrian(k, rnd) {
      slab(k, WHITE, 0.1);
      k.put(extrude(ring(rrect(S + 0.006, S + 0.006, 0.1), rrect(S - 0.012, S - 0.012, 0.09)), 0.016, T - 0.018), '#55544f', { edges: false });
      k.box(2 * F - 0.03, W, 2 * F - 0.03, 0, T + W / 2, 0, GLASS, { glass: true, edge: STEEL });
      const widths = [[0.5, 0.26, 0.42, 0.22, 0.54], [0.3, 0.55, 0.3, 0.45, 0.34], [0.44, 0.24, 0.6, 0.3, 0.36], [0.28, 0.48, 0.24, 0.5, 0.44]];
      SIDES.forEach((sd, si) => {
        const ws = widths[si], sum = ws.reduce((a, b) => a + b, 0);
        let u = -F;
        ws.forEach((w0) => {
          const w = (w0 / sum) * 2 * F, split = 0.35 + rnd() * 0.3;
          const [cx, cz] = sd.at(u, F + 0.004);
          k.box(0.024, W, 0.024, cx, T + W / 2, cz, STEEL, { edges: false });
          const [px, pz] = sd.at(u + w / 2, F + 0.008), [lx, lz] = sd.at(u + 0.012, F + 0.014), [rx, rz] = sd.at(u + w - 0.012, F + 0.014);
          k.line([lx, T + W * split, lz], [rx, T + W * split, rz], STEEL);
          for (const [h0, h1] of [[0, split], [split, 1]]) {
            const roll = rnd();
            if (roll < 0.4) continue; // glass
            const col = roll < 0.62 ? WHITE : roll < 0.75 ? EAMES[0] : roll < 0.86 ? EAMES[1] : roll < 0.94 ? EAMES[3] : EAMES[2];
            k.box(w - 0.03, W * (h1 - h0) - 0.01, 0.012, px, T + W * (h0 + h1) / 2, pz, col, { ry: sd.ry, edge: STEEL });
          }
          u += w;
        });
      });
    },
    // 14. Batlló ovals: a rendered undulating wall with oval windows under a collar of scale tiles
    oval(k, rnd) {
      const sf = wave(1.06, 0.03, 7, 2.0), wf = wave(0.93, 0.03, 7, 2.0);
      k.put(extrude(waveShape(sf), T, 0), BONE);
      k.put(extrude(waveShape(wf), W, T), BONE, { thresh: 50 });
      const frame = new THREE.Shape(); frame.absellipse(0, 0, 0.078, 0.07, 0, PI * 2, false, 0);
      const hole = new THREE.Path(); hole.absellipse(0, 0, 0.056, 0.05, 0, PI * 2, true, 0);
      frame.holes.push(hole);
      const pane = new THREE.Shape(); pane.absellipse(0, 0, 0.058, 0.052, 0, PI * 2, false, 0);
      for (let i = 0; i < 18; i++) {
        const th = (i / 18) * PI * 2 + 0.09, r = wf(th) + 0.004, ry = PI / 2 - th, y = T + W * 0.42;
        const fg = new THREE.ExtrudeGeometry(frame, { depth: 0.016, bevelEnabled: false, curveSegments: 14 });
        k.put(fg, CREAM, { x: r * Math.cos(th), y, z: r * Math.sin(th), ry, thresh: 40 });
        const pg = new THREE.ExtrudeGeometry(pane, { depth: 0.006, bevelEnabled: false, curveSegments: 14 });
        k.put(pg, '#53656a', { x: (r + 0.004) * Math.cos(th), y, z: (r + 0.004) * Math.sin(th), ry, edges: false });
      }
      const tile = new THREE.SphereGeometry(1, 6, 4), n = 84;
      for (let row = 0; row < 2; row++) {
        for (let i = 0; i < n; i++) {
          const th = ((i + row * 0.5) / n) * PI * 2, r = wf(th) + 0.01;
          k.put(tile.clone(), pick(rnd, row ? ['#5e9690', '#6b8eb0', '#8fb3a9'] : ['#6d9a5c', '#5e9690', '#c8a04c']), {
            x: r * Math.cos(th), y: H - 0.05 + row * 0.024, z: r * Math.sin(th), ry: PI / 2 - th, s: [0.034, 0.02, 0.014], edges: false,
          });
        }
      }
      tile.dispose();
    },
    // 15. Batlló bay: a bulging glass bay framed by bone columns, the piano nobile
    bay(k) {
      const sf = wave(1.07, 0.03, 8, 0.9), cf = wave(0.9, 0.03, 8, 0.9);
      batllo(k, sf, cf);
      const a = 0.72, b = 0.34, z0 = cf(PI / 2) - 0.04;
      const half = (ra, rb) => { const pts = []; for (let i = 0; i <= 32; i++) { const t = (i / 32) * PI; pts.push(new THREE.Vector2(ra * Math.cos(t), -rb * Math.sin(t))); } return pts; };
      k.put(extrude(new THREE.Shape(half(a, b)), W, T, 1), GLASS_B, { z: z0, glass: true, thresh: 40 });
      const lintel = new THREE.Shape([...half(a + 0.04, b + 0.04), ...half(a - 0.02, b - 0.02).reverse()]);
      k.put(extrude(lintel, 0.034, H - 0.034, 1), BONE, { z: z0, thresh: 40 });
      k.put(extrude(lintel, 0.03, T, 1), BONE, { z: z0, thresh: 40 });
      const lathe = new THREE.LatheGeometry(boneProfile(W - 0.064), 9);
      for (let i = 0; i <= 6; i++) {
        const t = (i / 6) * PI;
        k.put(lathe.clone(), BONE, { x: (a + 0.01) * Math.cos(t), y: T + 0.03, z: z0 + (b + 0.01) * Math.sin(t), edges: false });
      }
      lathe.dispose();
      mullionsOnWave(k, cf, 30, (th) => Math.sin(th) > 0.55);
    },
    // the crown: Batlló's dragon-back roof, mosaic chimneys and a turret
    roof(k, rnd) {
      slab(k);
      k.put(extrude(ring(rrect(S, S, 0.26), rrect(S - 0.04, S - 0.04, 0.22)), 0.04, T), WHITE);
      // the dragon's back: a vault that swells towards one end, covered in overlapping scales
      const AZ = 0.5, AY = 0.24, L = 0.82, VZ = -0.12;
      const hump = (x) => 0.7 + 0.3 * Math.sin(PI * (x / L * 0.5 + 0.5)) + 0.12 * (x / L);
      const arch = new THREE.Shape();
      arch.moveTo(AZ, 0); arch.absellipse(0, 0, AZ, AY, 0, PI, false, 0); arch.lineTo(AZ, 0);
      const vault = new THREE.ExtrudeGeometry(arch, { depth: 2 * L, bevelEnabled: false, curveSegments: 18, steps: 16 });
      vault.translate(0, 0, -L);
      vault.rotateY(PI / 2);
      const vp = vault.attributes.position;
      for (let i = 0; i < vp.count; i++) vp.setY(i, vp.getY(i) * hump(vp.getX(i)));
      vault.computeVertexNormals();
      k.put(vault, BONE, { y: T, z: VZ, thresh: 40 });
      const ramp = ['#5e9690', '#6d9a5c', '#c8a04c', '#c48878'].map((c) => new THREE.Color(c));
      const tile = new THREE.SphereGeometry(1, 6, 4);
      const NX = 30;
      for (let i = 0; i <= NX; i++) {
        const x0 = -L + 0.04 + (i / NX) * (2 * L - 0.08), f = (i / NX) * (ramp.length - 1), a = Math.min(Math.floor(f), ramp.length - 2);
        for (let r = -7; r <= 7; r++) {
          const phi = r * 0.19, ridge = r === 0, x = x0 + (r % 2 ? 0.026 : 0);
          if (x > L - 0.03) continue;
          const c = ramp[a].clone().lerp(ramp[a + 1], f - a);
          if (rnd() < 0.22) c.lerp(new THREE.Color(pick(rnd, MOSAIC)), 0.55);
          const h = hump(x), rad = ridge ? 0.045 : 0.034;
          k.put(tile.clone(), '#' + c.getHexString(), {
            x, y: T + AY * h * Math.cos(phi) + (ridge ? 0.012 : 0.004), z: VZ + AZ * Math.sin(phi),
            rx: Math.atan2(Math.sin(phi) / AZ, Math.cos(phi) / (AY * h)), s: [rad, rad * (ridge ? 0.9 : 0.42), rad * 1.15], edges: false,
          });
        }
      }
      tile.dispose();
      const chimney = new THREE.LatheGeometry([[0, 0], [0.03, 0], [0.024, 0.09], [0.03, 0.16], [0.056, 0.172], [0.062, 0.2], [0.034, 0.235], [0, 0.245]].map(([r, y]) => new THREE.Vector2(r, y)), 10);
      for (const [x, z] of [[0.62, 0.7], [0.8, 0.58], [0.84, 0.82], [0.64, 0.9]]) k.put(chimney.clone(), pick(rnd, MOSAIC), { x, y: T, z, edges: false });
      chimney.dispose();
      k.put(new THREE.CylinderGeometry(0.07, 0.08, 0.3, 16), BONE, { x: -0.78, y: T + 0.15, z: 0.72, thresh: 40 });
      k.put(new THREE.SphereGeometry(0.08, 14, 10), '#c8a04c', { x: -0.78, y: T + 0.36, z: 0.72, edges: false });
      k.line([-0.78, T + 0.44, 0.72], [-0.78, T + 0.53, 0.72], INK);
    },
  };

  const out = {};
  let seed = 11;
  for (const [name, fn] of Object.entries(types)) {
    const k = new Kit();
    fn(k, rng(seed++ * 977));
    out[name] = k.build();
  }
  return out;
}

// Floor order from the ground up. The three lineages take turns (Fallingwater, Batlló, Eames, ...) and each
// walks through its own types, a quarter-turn apart, so neighbouring floors never repeat and the cantilevers
// reach out in different directions.
const FAMILIES = {
  f: ['terrace', 'garden', 'ribbon', 'cross', 'pool', 'stone'],
  b: ['bone', 'wave', 'bay', 'loggia', 'oval'],
  e: ['grid', 'brace', 'mondrian', 'screen'],
};
const PATTERN = 'fbefebfeb';
export const FLOOR_SEQ = (() => {
  const seq = [['stone', 0], ['stone', 1]];
  const next = { f: 0, b: 0, e: 0 };
  for (let j = 2; seq.length < 49; j++) {
    const fam = PATTERN[(j - 2) % PATTERN.length], list = FAMILIES[fam], n = next[fam]++;
    seq.push([list[n % list.length], (j * 3 + n) % 4]);
  }
  return seq;
})();
