const KEY = 'specgrid:compare';
// Set in the admin dashboard and written onto the page by src/layouts/Base.astro.
// At most 3 devices fit side by side on a phone, so the limit never goes above 3.
export const MAX_ITEMS = Math.min(3, Number(document.documentElement.dataset.compareMax) || 3);

export function getList() {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || '[]');
    return Array.isArray(v) ? v.slice(0, MAX_ITEMS) : [];
  } catch {
    return [];
  }
}

export function setList(list) {
  const next = Array.from(new Set(list)).slice(0, MAX_ITEMS);
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* storage unavailable: selection just won't persist */
  }
  window.dispatchEvent(new CustomEvent('sg:compare', { detail: next }));
  return next;
}

export function toggle(slug) {
  const list = getList();
  return setList(list.includes(slug) ? list.filter((s) => s !== slug) : [...list, slug]);
}
