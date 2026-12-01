import * as THREE from 'three';
import { $, $$, t, reduced } from './common.js';
import { buildFloorTypes, FLOOR_SEQ } from './tower.js';

/* ---------------- The letter ---------------- */
// With no server behind the site yet, the letter opens the visitor's email app, addressed to the office.
const form = $('#letter');
const status = $('.status', form);
const sign = $('.letter__name', form);

// each blank grows with what is typed into it, like handwriting on a line
const ruler = document.createElement('canvas').getContext('2d');
const fit = (input) => {
  const cs = getComputedStyle(input);
  ruler.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
  const text = input.value.length > (input.placeholder || '').length ? input.value : input.placeholder;
  const px = ruler.measureText(text || '00000').width;
  input.style.width = `${Math.ceil(px + parseFloat(cs.fontSize) * 0.45)}px`;
};
document.fonts?.ready.then(() => $$('.blank input', form).forEach(fit));
$$('.blank input', form).forEach((input) => {
  fit(input);
  input.addEventListener('input', () => {
    fit(input);
    if (input.getAttribute('aria-invalid') === 'true' && input.value.trim()) input.removeAttribute('aria-invalid');
  });
});
form.name.addEventListener('input', () => { sign.textContent = form.name.value.trim(); });
window.addEventListener('langchange', () => $$('.blank input', form).forEach(fit));

form.addEventListener('submit', (e) => {
  e.preventDefault();
  const name = form.name.value.trim();
  const message = form.message.value.trim();
  const email = form.email.value.trim();
  const phone = form.phone.value.trim();
  const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
  form.name.setAttribute('aria-invalid', String(!name));
  form.message.setAttribute('aria-invalid', String(!message));
  form.email.setAttribute('aria-invalid', String(!emailOk));
  if (!name || !message || !emailOk) {
    status.textContent = t('form.err');
    status.classList.add('is-error');
    (!name ? form.name : !message ? form.message : form.email).focus();
    return;
  }
  status.classList.remove('is-error');
  const body = [
    t('form.dear'), '',
    `${t('form.name')} ${name}.`,
    `${t('form.interest')} ${message}.`,
    `${t('form.email')} ${email}${phone ? ` ${t('form.phone')} ${phone}` : ''}.`, '',
    t('form.thanks'), `— ${name}`,
  ].join('\n');
  status.textContent = t('form.ok');
  location.href = `mailto:intzi@idoffice.eu?subject=${encodeURIComponent(`id office: ${name}`)}&body=${encodeURIComponent(body)}`;
});

/* ---------------- Local time at the office ---------------- */
const clock = $('.c-clock');
const fmt = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Athens', hour: '2-digit', minute: '2-digit', hour12: false });
const tick = () => {
  const now = new Date();
  clock.textContent = fmt.format(now);
  clock.dateTime = now.toISOString();
};
tick();
setInterval(tick, 15000);

/* ---------------- The finished building: a model that assembles itself and turns slowly ---------------- */
const fig = $('.c-model');
const stage = $('.c-model__stage');
const canvas = $('canvas', stage);
let renderer = null;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
} catch { /* no WebGL */ }
if (!renderer) fig.classList.add('no-gl');
else model();

function model() {
  const D_Y = 0.29, COUNT = 16;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setClearColor(0x000000, 0);

  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight('#ffffff', '#cfc9bd', 1.6));
  const sun = new THREE.DirectionalLight('#fff6ea', 1.7);
  sun.position.set(-4, 8, 6);
  scene.add(sun);

  const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 100);
  const pivot = new THREE.Group();
  scene.add(pivot);

  const kit = buildFloorTypes(D_Y);
  const list = [...FLOOR_SEQ.slice(0, COUNT), ['roof', 0]];
  const floors = list.map(([type, quarter], j) => {
    const geo = kit[type];
    const g = new THREE.Group();
    const mats = [
      new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88, transparent: true, opacity: 0 }),
      new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.25, transparent: true, opacity: 0, depthWrite: false }),
      new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0 }),
    ];
    g.add(new THREE.Mesh(geo.solid, mats[0]));
    if (geo.glass) g.add(new THREE.Mesh(geo.glass, mats[1]));
    g.add(new THREE.LineSegments(geo.lines, mats[2]));
    g.rotation.y = j * 0.05 + quarter * Math.PI / 2;
    pivot.add(g);
    return { g, mats, y: j * D_Y };
  });
  const top = list.length * D_Y;

  // a drawn site plan under the model
  {
    const lm = new THREE.LineBasicMaterial({ color: '#171715', transparent: true, opacity: 0.16 });
    const circle = (r) => { const p = []; for (let k = 0; k <= 96; k++) { const a = (k / 96) * Math.PI * 2; p.push(new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r)); } return p; };
    for (const r of [2.3, 2.7]) pivot.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(circle(r)), lm));
    const rays = [];
    for (let k = 0; k < 12; k++) { const a = (k / 12) * Math.PI * 2; rays.push(new THREE.Vector3(Math.cos(a) * 1.6, 0, Math.sin(a) * 1.6), new THREE.Vector3(Math.cos(a) * 2.7, 0, Math.sin(a) * 2.7)); }
    pivot.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(rays), lm));
  }

  function resize() {
    const w = stage.clientWidth, h = stage.clientHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    // fit the whole model, plan included
    const fitH = (top + 1.2) / 2 / Math.tan((camera.fov * Math.PI) / 360);
    const fitW = 3.3 / Math.tan((camera.fov * Math.PI) / 360) / camera.aspect;
    camera.userData.dist = Math.max(fitH, fitW) * 0.92;
  }
  new ResizeObserver(resize).observe(stage);
  resize();

  // drag to turn; it keeps a little momentum and settles back into a slow spin
  let angle = 0.6, spin = reduced ? 0 : 0.12, drag = null, px = 0, py = 0;
  stage.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, v: 0 }; stage.setPointerCapture(e.pointerId); });
  stage.addEventListener('pointermove', (e) => {
    const r = stage.getBoundingClientRect();
    px = ((e.clientX - r.left) / r.width) * 2 - 1;
    py = ((e.clientY - r.top) / r.height) * 2 - 1;
    if (!drag) return;
    const dx = e.clientX - drag.x;
    drag.x = e.clientX;
    angle += dx * 0.008;
    drag.v = dx * 0.008;
  });
  const release = () => { if (drag) spin = clamp(drag.v * 40, -2, 2); drag = null; };
  stage.addEventListener('pointerup', release);
  stage.addEventListener('pointercancel', release);
  stage.addEventListener('pointerleave', () => { px = 0; py = 0; });

  // assemble once the model is on screen
  let t0 = null;
  new IntersectionObserver((entries, io) => {
    if (entries.some((e) => e.isIntersecting)) { t0 = performance.now(); io.disconnect(); }
  }).observe(stage);

  const clock3 = new THREE.Clock();
  let tilt = 0, lift = 0;
  function frame() {
    requestAnimationFrame(frame);
    const dt = Math.min(clock3.getDelta(), 0.05);
    if (!drag) {
      spin += ((reduced ? 0 : 0.12) - spin) * (1 - Math.exp(-dt * 1.5));
      angle += spin * dt;
    }
    pivot.rotation.y = angle;

    const elapsed = t0 === null ? -1 : reduced ? 1e9 : performance.now() - t0;
    floors.forEach((f, j) => {
      const u = elapsed < 0 ? 0 : clamp((elapsed - 250 - j * 85) / 700, 0, 1);
      const e = 1 - Math.pow(1 - u, 3);
      f.g.position.y = f.y + (1 - e) * 0.7;
      f.g.scale.setScalar(0.92 + 0.08 * e);
      f.mats[0].opacity = e;
      f.mats[1].opacity = e * 0.55;
      f.mats[2].opacity = e * 0.5;
      f.g.visible = u > 0;
    });

    tilt += (px - tilt) * (1 - Math.exp(-dt * 3));
    lift += (py - lift) * (1 - Math.exp(-dt * 3));
    const d = camera.userData.dist;
    camera.position.set(tilt * 0.8, top * 0.5 + 2.2 - lift * 0.6, d);
    camera.lookAt(0, top * 0.5 - 0.2, 0);
    renderer.render(scene, camera);
  }
  requestAnimationFrame(frame);
}

function clamp(v, a, b) { return Math.min(b, Math.max(a, v)); }
