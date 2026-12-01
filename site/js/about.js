import { $, lang } from './common.js';
import { CLIENTS } from './i18n.js';

const render = (l = lang) => {
  const ul = $('#clients');
  ul.replaceChildren(...CLIENTS[l].map((name) => Object.assign(document.createElement('li'), { textContent: name })));
};
render();
window.addEventListener('langchange', (e) => render(e.detail));
