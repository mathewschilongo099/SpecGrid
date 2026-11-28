import { getList, setList, toggle, MAX_ITEMS } from './store.js';
import { loadIndex, esc } from './data.js';

/* ---------- Compare tray + toggle buttons ---------- */
const tray = document.getElementById('tray');

function render(list = getList()) {
  document.querySelectorAll('[data-compare-toggle]').forEach((btn) => {
    const on = list.includes(btn.dataset.compareToggle);
    btn.setAttribute('aria-pressed', String(on));
    btn.textContent = on ? '✓ Added' : '+ Compare';
  });

  const badge = document.getElementById('nav-count');
  if (badge) {
    badge.textContent = String(list.length);
    badge.hidden = list.length === 0;
  }

  if (tray) {
    const onComparePage = location.pathname.startsWith('/compare');
    tray.hidden = list.length === 0 || onComparePage;
    document.getElementById('tray-count').textContent = `${list.length} selected`;
    document.getElementById('tray-link').setAttribute('href', `/compare?d=${list.join(',')}`);
  }
}

document.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-compare-toggle]');
  if (btn) {
    const slug = btn.dataset.compareToggle;
    const list = getList();
    if (!list.includes(slug) && list.length >= MAX_ITEMS) {
      const label = document.getElementById('tray-count');
      if (label) {
        label.textContent = `Up to ${MAX_ITEMS} devices`;
        setTimeout(() => render(), 1800);
      }
      return;
    }
    toggle(slug);
    return;
  }
  if (e.target.closest('#tray-clear')) setList([]);
});

window.addEventListener('sg:compare', (e) => render(e.detail));
window.addEventListener('storage', () => render());
render();

/* ---------- Header search suggestions ---------- */
const input = document.getElementById('q');
const box = document.getElementById('suggest');

if (input && box) {
  const close = () => {
    box.hidden = true;
    box.innerHTML = '';
  };

  const run = async () => {
    const term = input.value.trim().toLowerCase();
    if (!term) return close();
    try {
      const { devices } = await loadIndex();
      const words = term.split(/\s+/);
      const hits = devices
        .filter((d) => words.every((w) => `${d.brand} ${d.name}`.toLowerCase().includes(w)))
        .slice(0, 6);
      box.innerHTML = hits.length
        ? hits.map((d) => `<a href="/${d.category}/${esc(d.slug)}"><span>${esc(d.name)}</span><small>${esc(d.brand)}</small></a>`).join('')
        : '<div class="suggest-empty">No matches</div>';
      box.hidden = false;
    } catch {
      close();
    }
  };

  input.addEventListener('input', run);
  input.addEventListener('focus', run);
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') close();
  });
  document.addEventListener('click', (e) => {
    if (!e.target.closest('.search')) close();
  });
}
