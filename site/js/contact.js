import { $, t } from './common.js';

// With no server behind the site yet, the letter opens the visitor's email app, addressed to the office.
const form = $('#letter');
const status = $('.status', form);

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
    t('form.thanks'),
  ].join('\n');
  status.textContent = t('form.ok');
  location.href = `mailto:intzi@idoffice.eu?subject=${encodeURIComponent(`id office: ${name}`)}&body=${encodeURIComponent(body)}`;
});
