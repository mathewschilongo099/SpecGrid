let cache = null;

/** Loads the full device index once per page view. */
export function loadIndex() {
  if (!cache) {
    cache = fetch('/devices.json')
      .then((r) => {
        if (!r.ok) throw new Error('Could not load device data');
        return r.json();
      })
      .catch((e) => {
        cache = null;
        throw e;
      });
  }
  return cache;
}

export const esc = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

/** Must match hue() in src/lib/format.ts so placeholder tiles keep the same colour. */
export const hue = (s) => {
  let h = 0;
  for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) % 360;
  return h;
};
