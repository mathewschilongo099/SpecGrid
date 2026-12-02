// Turns simple page text from the admin into safe HTML. Same rules as the preview in admin-app/public/app.js.
// Each line is a paragraph. "## " starts a heading, "- " a list item, [text](https://…) a link.
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

const inline = (t: string) =>
  esc(t).replace(/\[([^\]]+)\]\(((?:https:\/\/|\/(?![\/\\]))[^\s)]*)\)/g, (_m, label: string, url: string) => `<a href="${url}" rel="nofollow noopener">${label}</a>`);

export function richText(src: string): string {
  const out: (string | string[])[] = [];
  let list: string[] | null = null;
  for (const line of String(src || '').replace(/\r/g, '').split('\n')) {
    if (line.startsWith('- ')) {
      if (!list) {
        list = [];
        out.push(list);
      }
      list.push(inline(line.slice(2)));
      continue;
    }
    list = null;
    if (line.startsWith('## ')) out.push(`<h2>${inline(line.slice(3))}</h2>`);
    else if (line.trim()) out.push(`<p>${inline(line)}</p>`);
  }
  return out.map((x) => (Array.isArray(x) ? `<ul>${x.map((i) => `<li>${i}</li>`).join('')}</ul>` : x)).join('');
}
