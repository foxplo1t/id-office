// Shared behaviour for every page: language, header, menu, page curtain, smooth scroll.
import { DICT } from './i18n.js';

export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ---------------- Language ---------------- */
function storedLang() {
  try { return localStorage.getItem('id-lang'); } catch { return null; }
}
export let lang = storedLang() || ((navigator.language || '').toLowerCase().startsWith('el') ? 'el' : 'en');
if (!DICT[lang]) lang = 'en';
export const t = (k) => DICT[lang][k] ?? DICT.en[k] ?? k;

function applyLang() {
  document.documentElement.lang = lang;
  $$('[data-i18n]').forEach((el) => { el.innerHTML = t(el.dataset.i18n); });
  $$('[data-i18n-ph]').forEach((el) => { el.placeholder = t(el.dataset.i18nPh); });
  $$('[data-i18n-label]').forEach((el) => { el.setAttribute('aria-label', t(el.dataset.i18nLabel)); });
  const titleKey = document.body.dataset.title;
  if (titleKey) document.title = t(titleKey);
  $$('.lang button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.lang === lang)));
  window.dispatchEvent(new CustomEvent('langchange', { detail: lang }));
}
export function setLang(next) {
  if (!DICT[next] || next === lang) return;
  lang = next;
  try { localStorage.setItem('id-lang', lang); } catch { /* storage unavailable */ }
  applyLang();
}
$$('.lang button').forEach((b) => b.addEventListener('click', () => setLang(b.dataset.lang)));

/* ---------------- Header & menu ---------------- */
const header = $('.header');
const onScroll = () => header?.classList.toggle('is-scrolled', window.scrollY > 8);
window.addEventListener('scroll', onScroll, { passive: true });
onScroll();

const menuBtn = $('.menu-btn');
function setMenu(open) {
  document.body.classList.toggle('menu-open', open);
  menuBtn?.setAttribute('aria-expanded', String(open));
  $('.menu')?.toggleAttribute('inert', !open);
  if (!menuBtn) return;
  const label = t(open ? 'nav.close' : 'nav.menu');
  if (reduced || !menuBtn.animate) { menuBtn.textContent = label; return; }
  // the label rolls over: out upwards, the new word in from below
  menuBtn.getAnimations().forEach((a) => a.cancel());
  menuBtn.animate([{ transform: 'none', opacity: 1 }, { transform: 'translateY(-60%)', opacity: 0 }], { duration: 160, easing: 'cubic-bezier(.65,0,.35,1)' })
    .finished.then(() => {
      menuBtn.textContent = label;
      menuBtn.animate([{ transform: 'translateY(60%)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 280, easing: 'cubic-bezier(.16,1,.3,1)' });
    }).catch(() => { menuBtn.textContent = label; });
}
menuBtn?.addEventListener('click', () => setMenu(!document.body.classList.contains('menu-open')));
window.addEventListener('keydown', (e) => { if (e.key === 'Escape' && document.body.classList.contains('menu-open')) setMenu(false); });
$('.menu')?.setAttribute('inert', '');

/* ---------------- Page curtain ---------------- */
const curtain = document.createElement('div');
curtain.className = 'curtain';
curtain.setAttribute('aria-hidden', 'true');
document.body.appendChild(curtain);

let arrived = false;
try { arrived = sessionStorage.getItem('id-curtain') === '1'; sessionStorage.removeItem('id-curtain'); } catch { /* ignore */ }
if (arrived && !reduced) {
  curtain.style.transform = 'scaleY(1)';
  requestAnimationFrame(() => requestAnimationFrame(() => { curtain.style.transform = ''; curtain.classList.add('is-out'); }));
}

export function go(url) {
  if (reduced) { location.href = url; return; }
  try { sessionStorage.setItem('id-curtain', '1'); } catch { /* ignore */ }
  curtain.classList.remove('is-out');
  curtain.classList.add('is-in');
  setTimeout(() => { location.href = url; }, 480);
}
document.addEventListener('click', (e) => {
  const a = e.target.closest('a[href]');
  if (!a || e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0 || a.target === '_blank') return;
  const url = new URL(a.href, location.href);
  if (url.origin !== location.origin || !/\.html$|\/$/.test(url.pathname)) return;
  if (url.pathname === location.pathname && url.search === location.search) { if (url.hash) return; e.preventDefault(); return; }
  e.preventDefault();
  setMenu(false);
  go(url.href);
});
window.addEventListener('pageshow', (e) => { if (e.persisted) curtain.classList.remove('is-in'); });

/* ---------------- Smooth scroll (content pages only) ---------------- */
export let lenis = null;
if (!reduced && window.Lenis && !document.body.classList.contains('home')) {
  lenis = new window.Lenis({ lerp: 0.11, smoothWheel: true });
  const raf = (time) => { lenis.raf(time); requestAnimationFrame(raf); };
  requestAnimationFrame(raf);
}

const year = $('.year');
if (year) year.textContent = String(new Date().getFullYear());

applyLang();
