import { $, $$, t, lang } from './common.js';
import { PROJECTS } from './data.js';

const slug = new URLSearchParams(location.search).get('p');
const index = Math.max(0, PROJECTS.findIndex((p) => p.slug === slug));
const p = PROJECTS[index];
const next = PROJECTS[(index + 1) % PROJECTS.length];

// Phones get the smaller copy of each photo (900px, or 1200px for covers) when one exists.
function srcset(g) {
  const cover = g.src.endsWith('-cover.webp');
  const [suffix, limit, w] = cover ? ['-1200', 1350, 1200] : ['-900', 1050, 900];
  return g.w > limit ? `${g.src.replace(/\.webp$/, `${suffix}.webp`)} ${w}w, ${g.src} ${g.w}w` : '';
}
const imgAttrs = (g, sizes) => {
  const set = srcset(g);
  return `src="${g.src}"${set ? ` srcset="${set}" sizes="${sizes}"` : ''} width="${g.w}" height="${g.h}"`;
};

// Wide photos take a full row when they sit next to a portrait, so the rhythm follows the pictures.
function galleryHTML(list, label) {
  let html = '';
  list.forEach((g, i) => {
    const landscape = g.w / g.h > 1.2;
    const nextImg = list[i + 1];
    const alone = i === list.length - 1 && list.length % 2 === 1;
    const wide = (landscape && g.w / g.h > 1.7) || alone || (landscape && nextImg && nextImg.w / nextImg.h < 0.9);
    html += `<figure class="${wide ? 'is-wide' : ''}" data-i="${i}" tabindex="0" role="button" aria-label="${label} ${i + 1}">
      <img ${imgAttrs(g, wide ? '(max-width: 640px) 100vw, 92vw' : '(max-width: 640px) 100vw, 46vw')} alt="" loading="lazy" decoding="async"></figure>`;
  });
  return html;
}

function render() {
  document.title = `${p.title[lang]} · id office`;
  $('#p-title').textContent = p.title[lang];
  $('#p-cat').innerHTML = `<a class="link-under" href="projects.html?c=${p.cat}">${t('cat.' + p.cat)}</a>`;
  const total = p.gallery.length + p.before.length;
  $('#p-count').textContent = `${total} ${t('project.photos')}`;
  $('#p-cover').innerHTML = `<img ${imgAttrs(p.cover, '100vw')} alt="${p.title[lang]}" fetchpriority="high">`;
  const base = (s) => s.split('/').pop().replace('-cover', '');
  const rest = p.gallery.filter((g) => base(g.src) !== base(p.cover.src));
  $('#p-gallery').innerHTML = galleryHTML(rest, p.title[lang]);
  $('#p-before').innerHTML = p.before.length
    ? `<h2 class="p-section-title">${t('project.before')}</h2><div class="p-gallery" id="p-before-g">${galleryHTML(p.before, t('project.before'))}</div>`
    : '';
  const nx = $('#p-next');
  nx.href = `project.html?p=${next.slug}`;
  $('.p-next__title', nx).textContent = next.title[lang];
  $('.p-next__img img', nx).src = next.thumb.src;

  $('#p-cover img').addEventListener('click', () => open([p.cover, ...rest], 0));
  $$('#p-gallery figure').forEach((f) => bindOpen(f, rest));
  $$('#p-before-g figure').forEach((f) => bindOpen(f, p.before));
}
function bindOpen(fig, set) {
  const go = () => open(set, +fig.dataset.i);
  fig.addEventListener('click', go);
  fig.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } });
}

/* Lightbox */
const lb = $('#lightbox');
const lbImg = $('img', lb);
let set = [], at = 0, opener = null;
function open(s, i) { set = s; at = i; opener = document.activeElement; lb.hidden = false; show(); $('.lightbox__close', lb).focus(); }
function close() { lb.hidden = true; opener?.focus?.(); }
function show() {
  lbImg.src = set[at].src;
  lbImg.alt = `${p.title[lang]}, ${at + 1}`;
  $('.lightbox__count', lb).textContent = `${at + 1} / ${set.length}`;
}
const step = (d) => { at = (at + d + set.length) % set.length; show(); };
$('.lightbox__prev', lb).addEventListener('click', () => step(-1));
$('.lightbox__next', lb).addEventListener('click', () => step(1));
$('.lightbox__close', lb).addEventListener('click', close);
lb.addEventListener('click', (e) => { if (e.target === lb) close(); });
window.addEventListener('keydown', (e) => {
  if (lb.hidden) return;
  if (e.key === 'Escape') close();
  if (e.key === 'ArrowRight') step(1);
  if (e.key === 'ArrowLeft') step(-1);
});
let sx = 0;
lb.addEventListener('touchstart', (e) => { sx = e.touches[0].clientX; }, { passive: true });
lb.addEventListener('touchend', (e) => { const dx = e.changedTouches[0].clientX - sx; if (Math.abs(dx) > 50) step(dx < 0 ? 1 : -1); });

render();
window.addEventListener('langchange', render);
