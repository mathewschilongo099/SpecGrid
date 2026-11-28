const KEY = 'specgrid:compare';
export const MAX_ITEMS = 4;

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
