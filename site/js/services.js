import { $$, t } from './common.js';

function render() {
  $$('[data-list]').forEach((dl) => {
    dl.replaceChildren(...t(dl.dataset.list).map(([term, desc]) => {
      const row = document.createElement('div');
      row.append(
        Object.assign(document.createElement('dt'), { textContent: term }),
        Object.assign(document.createElement('dd'), { textContent: desc.charAt(0).toLocaleUpperCase() + desc.slice(1) }),
      );
      return row;
    }));
  });
  // Hide lines a service doesn't have (the fourth has no question/answer pair).
  $$('.service [data-i18n]').forEach((el) => { el.hidden = !el.textContent.trim(); });
}
render();
window.addEventListener('langchange', render);
