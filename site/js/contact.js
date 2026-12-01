import { $, $$, t, reduced } from './common.js';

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

/* ---------------- The office band: the photo drifts a little slower than the page ---------------- */
const band = $('.c-band');
const photo = $('.c-band__bg img');
if (!reduced && band && photo) {
  let raf = 0;
  const drift = () => {
    raf = 0;
    const r = band.getBoundingClientRect();
    if (r.bottom < 0 || r.top > innerHeight) return;
    const p = (r.top + r.height / 2 - innerHeight / 2) / (innerHeight + r.height);
    photo.style.transform = `translate3d(0, ${(p * 18).toFixed(2)}%, 0) scale(1.04)`;
  };
  addEventListener('scroll', () => { if (!raf) raf = requestAnimationFrame(drift); }, { passive: true });
  addEventListener('resize', drift);
  drift();
}
