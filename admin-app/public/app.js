// SpecGrid admin. Edits the site's files in GitHub with a personal access token kept in this browser.
// Every action is one commit, so Cloudflare rebuilds the site once and any change can be undone from GitHub history.
(function () {
  'use strict';
  var OWNER = 'mathewschilongo099', REPO = 'SpecGrid', BRANCH = 'main', WORKFLOW = 'refresh.yml';
  var API = 'https://api.github.com/repos/' + OWNER + '/' + REPO;
  var RAW = 'https://raw.githubusercontent.com/' + OWNER + '/' + REPO + '/';
  var DIR = 'src/content/devices/', ADMIN = 'src/data/admin.json', PRICES = 'scripts/prices.json', WATCH = 'scripts/watchlist.txt';
  var GROUPS = ['Display', 'Performance', 'Memory', 'Camera', 'Battery', 'Connectivity', 'Software', 'Design'];
  var CATS = { smartphones: 'Phones', laptops: 'Laptops', tablets: 'Tablets' };
  var LABELS = ['Front', 'Back', 'Left side', 'Right side', 'Top', 'Bottom', 'Camera', 'Colour', 'In the box'];
  var PAGE = 50;

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return [].slice.call((r || document).querySelectorAll(s)); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var slugify = function (s) { return String(s).toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, ''); };
  var siteSlug = function (s) { return String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, ''); }; // same as src/lib/format.ts
  var b64d = function (s) { return new TextDecoder().decode(Uint8Array.from(atob(s.replace(/\s/g, '')), function (c) { return c.charCodeAt(0); })); };
  var clone = function (o) { return JSON.parse(JSON.stringify(o)); };
  var json = function (o) { return JSON.stringify(o, null, 2) + '\n'; };
  var without = function (list, s) { return list.filter(function (x) { return x !== s; }); };
  var today = function () { return new Date().toISOString().slice(0, 10); };

  function store(kind, value) {
    try {
      if (value === undefined) return sessionStorage.getItem('sg_token') || localStorage.getItem('sg_token') || '';
      sessionStorage.removeItem('sg_token'); localStorage.removeItem('sg_token');
      if (value) (kind === 'keep' ? localStorage : sessionStorage).setItem('sg_token', value);
    } catch (e) {}
    return '';
  }

  var app = $('#app'), token = store(), blobs = {};
  var S = { head: '', files: {}, devices: {}, admin: null, prices: {}, view: 'home', cur: null, dirty: false, sel: {}, f: { q: '', status: 'all', brand: '', cat: '', sort: 'name' }, shown: PAGE };

  function toast(msg, bad) {
    var t = $('#toast'); t.textContent = msg; t.className = 'show' + (bad ? ' bad' : '');
    clearTimeout(toast.t); toast.t = setTimeout(function () { t.className = ''; }, bad ? 8000 : 4000);
  }

  /* ---------- GitHub ---------- */
  async function gh(path, opt) {
    opt = opt || {};
    var headers = { Authorization: 'Bearer ' + token, Accept: 'application/vnd.github+json' };
    if (opt.body) headers['Content-Type'] = 'application/json';
    var res = await fetch(API + path, Object.assign({ cache: 'no-store' }, opt, { headers: headers }));
    if (res.status === 401) { logout(); throw new Error('The token was rejected or has expired. Log in again.'); }
    if (!res.ok) { var err = new Error(res.status + ' ' + (await res.text()).slice(0, 200)); err.status = res.status; throw err; }
    return res.status === 204 ? null : res.json();
  }
  var post = function (path, body, method) { return gh(path, { method: method || 'POST', body: JSON.stringify(body) }); };

  async function blobText(sha) {
    if (blobs[sha] === undefined) blobs[sha] = b64d((await gh('/git/blobs/' + sha)).content);
    return blobs[sha];
  }
  async function readJson(path, fallback) { return S.files[path] ? JSON.parse(await blobText(S.files[path])) : fallback; }

  // Reads the newest version of everything. Unchanged files come from memory.
  async function load() {
    var head = (await gh('/git/ref/heads/' + BRANCH)).object.sha;
    var commit = await gh('/git/commits/' + head);
    var tree = await gh('/git/trees/' + commit.tree.sha + '?recursive=1');
    S.head = head; S.tree = commit.tree.sha; S.files = {};
    tree.tree.forEach(function (f) { if (f.type === 'blob') S.files[f.path] = f.sha; });
    var paths = Object.keys(S.files).filter(function (p) { return p.indexOf(DIR) === 0 && /\.json$/.test(p); });
    var devices = {};
    for (var i = 0; i < paths.length; i += 8) {
      await Promise.all(paths.slice(i, i + 8).map(async function (p) {
        var slug = p.slice(DIR.length, -5);
        try { devices[slug] = JSON.parse(await blobText(S.files[p])); }
        catch (e) { if (e instanceof SyntaxError) toast('Skipped a broken file: ' + p, true); else throw e; }
      }));
    }
    S.devices = devices;
    var a = await readJson(ADMIN, {});
    S.admin = Object.assign({}, a, { hidden: a.hidden || [], deleted: a.deleted || [], affiliates: a.affiliates || {}, site: a.site || {}, brands: a.brands || {} });
    S.prices = await readJson(PRICES, {});
    Object.keys(S.sel).forEach(function (s) { if (!S.devices[s]) delete S.sel[s]; });
  }

  // One commit on top of the version just loaded. Fails safely if something else changed the site meanwhile.
  async function commit(message, files, deletes) {
    var tree = [];
    for (var i = 0; i < files.length; i++) {
      var f = files[i], item = { path: f.path, mode: '100644', type: 'blob' };
      if (f.base64) item.sha = (await post('/git/blobs', { content: f.base64, encoding: 'base64' })).sha;
      else item.content = f.text;
      tree.push(item);
    }
    (deletes || []).forEach(function (p) { if (S.files[p]) tree.push({ path: p, mode: '100644', type: 'blob', sha: null }); });
    var t = await post('/git/trees', { base_tree: S.tree, tree: tree });
    var c = await post('/git/commits', { message: message, tree: t.sha, parents: [S.head] });
    try { await post('/git/refs/heads/' + BRANCH, { sha: c.sha }, 'PATCH'); }
    catch (e) { if (e.status === 422) throw new Error('The site changed while saving. Nothing was saved. Please try again.'); throw e; }
  }

  /* ---------- device helpers ---------- */
  var photosOf = function (d) { return d.images && d.images.length ? d.images : d.image ? [{ src: d.image }] : []; };
  var repoPath = function (src) { return src && src.indexOf('/img/devices/') === 0 ? 'scripts/images/' + src.split('/').pop() : null; };
  function imgUrl(src) { var p = repoPath(src); return p ? RAW + S.head + '/' + p : src; }
  var statusOf = function (s) { return S.devices[s].draft ? 'new' : S.admin.hidden.indexOf(s) >= 0 ? 'hidden' : 'live'; };
  var priceOf = function (d) { return d.metrics && typeof d.metrics.priceUSD === 'number' ? d.metrics.priceUSD : null; };
  var missing = function (d) {
    var m = [];
    if (!photosOf(d).length) m.push('photo');
    if (priceOf(d) === null) m.push('price');
    if (!Object.keys(d.specs || {}).length) m.push('specs');
    return m;
  };

  /* ---------- views ---------- */
  function render() {
    var site = S.admin && S.admin.site.url;
    $('#logout').hidden = !token;
    $('#site').hidden = !(token && site); if (site) $('#site').href = site;
    drawNav();
    $('#selbar').hidden = true;
    if (!token) return renderLogin();
    if (!S.admin) { app.innerHTML = '<section><p>Could not load the site data.</p><button class="btn" data-act="reload">Try again</button></section>'; return; }
    ({ home: renderHome, list: renderList, edit: renderEditor, brands: renderBrands, announce: renderAnnounce, auto: renderAuto, history: renderHistory, health: renderHealth, site: renderSite })[S.view]();
  }

  var NAV = [
    ['Overview', [['home', 'Dashboard']]],
    ['Catalogue', [['list', 'Devices'], ['add', 'Add device'], ['brands', 'Brands'], ['auto', 'Device finder']]],
    ['Website', [['announce', 'Announcement & maintenance'], ['site', 'Settings & backup']]],
    ['System', [['history', 'Activity log'], ['health', 'System health']]]
  ];
  function drawNav() {
    var on = !!(token && S.admin), side = $('#side');
    side.hidden = !on; $('#menu-btn').hidden = !on; document.body.classList.toggle('in', on);
    if (!on) return setMenu(false);
    side.innerHTML = NAV.map(function (g) {
      return '<details open><summary>' + g[0] + '</summary>' + g[1].map(function (i) {
        var cur = S.view === i[0] || (S.view === 'edit' && i[0] === (S.cur.isNew ? 'add' : 'list'));
        return '<button data-act="' + (i[0] === 'add' ? 'new' : 'tab') + '" data-tab="' + i[0] + '"' + (cur ? ' class="on" aria-current="page"' : '') + '>' + i[1] + '</button>';
      }).join('') + '</details>';
    }).join('');
  }
  function setMenu(open) {
    document.body.classList.toggle('menu-open', open);
    $('#scrim').hidden = !open;
    $('#menu-btn').setAttribute('aria-expanded', String(open));
  }

  /* ---------- overview ---------- */
  var brandList = function () { return Object.keys(S.devices).map(function (s) { return S.devices[s].brand; }).filter(function (b, i, a) { return a.indexOf(b) === i; }).sort(); };
  var STATUSES = { '': 'Available (no label)', upcoming: 'Upcoming', 'new': 'New arrival', discontinued: 'Discontinued' };

  async function renderHome() {
    var ids = Object.keys(S.devices);
    var n = function (k) { return ids.filter(function (s) { return matches(s, k); }).length; };
    var cards = [['all', 'Total devices'], ['live', 'Published'], ['hidden', 'Hidden'], ['new', 'Waiting for review'], ['featured', 'Featured'], ['nophoto', 'Missing images'], ['noprice', 'Missing prices']];
    var recent = ids.filter(function (s) { return S.devices[s].updated; }).sort(function (a, b) { return String(S.devices[b].updated).localeCompare(String(S.devices[a].updated)); }).slice(0, 5);
    var perCat = Object.keys(CATS).map(function (k) { return [CATS[k], ids.filter(function (s) { return S.devices[s].category === k; }).length]; });
    var m = S.admin.maintenance || {};
    app.innerHTML = '<h2>Dashboard</h2>' +
      (m.enabled ? '<p class="alert">Maintenance mode is ON. Visitors see your maintenance message.</p>' : '') +
      '<div class="stats">' + cards.map(function (c) { return '<button data-act="goto" data-v="' + c[0] + '"><b>' + n(c[0]) + '</b>' + c[1] + '</button>'; }).join('') +
      '<button data-act="tab" data-tab="brands"><b>' + brandList().length + '</b>Brands</button><div><b>' + Object.keys(CATS).length + '</b>Categories</div></div>' +
      '<section><h3>Quick actions</h3><div class="actions"><button class="btn" data-act="new">+ Add device</button><button class="btn ghost" data-act="tab" data-tab="announce">Announcement &amp; maintenance</button><button class="btn ghost" data-act="tab" data-tab="auto">Find new devices</button></div></section>' +
      '<div class="cols"><section><h3>Devices by category</h3>' + perCat.map(function (c) { return '<label class="meter">' + c[0] + ' <b>' + c[1] + '</b><progress max="' + (ids.length || 1) + '" value="' + c[1] + '"></progress></label>'; }).join('') + '</section>' +
      '<section><h3>Recently updated</h3>' + (recent.map(function (s) { return '<button class="log" data-act="open" data-slug="' + esc(s) + '"><b>' + esc(S.devices[s].name) + '</b><span class="muted">' + esc(S.devices[s].updated) + '</span></button>'; }).join('') || '<p class="muted">Nothing yet.</p>') + '</section></div>' +
      '<section><h3>Recent changes</h3><div id="log" class="muted">Loading…</div></section>' +
      '<section><h3>Visitors and page views</h3><p class="muted">Not available. No analytics service is connected to the site yet.</p></section>';
    try {
      var list = await gh('/commits?sha=' + BRANCH + '&per_page=6');
      if ($('#log')) $('#log').innerHTML = list.map(commitLink).join('') || 'No changes yet.';
    } catch (e) { if ($('#log')) $('#log').textContent = 'Could not read recent changes.'; }
  }
  var commitLink = function (c) { return '<a class="log" target="_blank" rel="noopener" href="' + esc(c.html_url) + '"><b>' + esc(c.commit.message.split('\n')[0]) + '</b><span class="muted">' + esc(c.commit.author.name) + ' · ' + esc(new Date(c.commit.author.date).toLocaleString()) + '</span></a>'; };

  /* ---------- brands ---------- */
  function renderBrands() {
    var meta = S.admin.brands;
    app.innerHTML = '<h2>Brands</h2><p class="muted">Brands come from your devices. To add a brand, add its first device. Renaming a brand updates all of its devices.</p>' +
      (brandList().map(function (b) {
        var key = siteSlug(b), m = meta[key] || {};
        var count = Object.keys(S.devices).filter(function (s) { return S.devices[s].brand === b; }).length;
        return '<section class="brand" data-b="' + esc(b) + '"><h3>' + esc(b) + '</h3><p><button class="link" data-act="brand-devices">View ' + count + ' device(s)</button></p>' +
          '<label>Brand name<input class="b-name" maxlength="60" value="' + esc(b) + '"></label>' +
          '<label>Description (shown on the brand page)<textarea class="b-desc" rows="3" maxlength="600">' + esc(m.description || '') + '</textarea></label>' +
          '<label><input type="checkbox" class="b-feat"' + (m.featured ? ' checked' : '') + '>Feature on the home page</label>' +
          '<button class="btn" data-act="save-brand">Save brand</button></section>';
      }).join('') || '<p class="muted">No brands yet.</p>');
  }
  async function saveBrand(box) {
    var old = box.dataset.b, name = $('.b-name', box).value.trim(), desc = $('.b-desc', box).value.trim(), feat = $('.b-feat', box).checked;
    if (!siteSlug(name)) throw new Error('Enter a brand name using letters or numbers.');
    await load();
    var ids = Object.keys(S.devices).filter(function (s) { return S.devices[s].brand === old; });
    if (!ids.length) throw new Error('This brand no longer has devices.');
    if (name !== old && !confirm('Rename "' + old + '" to "' + name + '" on ' + ids.length + ' device(s)?' + (brandList().indexOf(name) >= 0 ? '\n\nThe two brands will be merged.' : '') + '\n\nThe brand page address may change.')) return;
    var admin = clone(S.admin), files = [];
    if (name !== old) ids.forEach(function (s) { var d = clone(S.devices[s]); d.brand = name; d.source = 'manual'; d.updated = today(); files.push({ path: DIR + s + '.json', text: json(d) }); });
    delete admin.brands[siteSlug(old)];
    if (desc || feat) { var m = {}; if (desc) m.description = desc; if (feat) m.featured = true; admin.brands[siteSlug(name)] = m; }
    files.push({ path: ADMIN, text: json(admin) });
    await commit('Admin: brand ' + name, files);
    await load(); render(); toast('Brand saved. The site updates in 1–2 minutes.');
  }

  /* ---------- announcement and maintenance ---------- */
  function renderAnnounce() {
    var a = S.admin.announcement || {}, m = S.admin.maintenance || {};
    var f = function (id, label, val, extra) { return '<label>' + label + '<input id="' + id + '" value="' + esc(val || '') + '"' + (extra || '') + '></label>'; };
    app.innerHTML = '<h2>Announcement &amp; maintenance</h2><section><h3>Announcement bar</h3>' +
      '<label><input id="a-on" type="checkbox"' + (a.enabled ? ' checked' : '') + '>Show the announcement</label>' + f('a-text', 'Message', a.text, ' maxlength="200"') + f('a-link', 'Link (optional): https://… or /compare', a.link) +
      f('a-start', 'Start date (optional)', a.start, ' type="date"') + f('a-end', 'Last day shown (optional)', a.end, ' type="date"') +
      '<p class="muted">Preview</p><div class="preview" id="a-prev">' + esc(a.text || 'Your message appears here.') + '</div><button class="btn" data-act="save-announce">Publish announcement settings</button></section>' +
      '<section class="danger-zone"><h3>Maintenance mode</h3><p class="muted">' + (m.enabled ? 'ON: visitors see the message below instead of the pages.' : 'OFF: the website is open.') + '</p>' +
      f('m-msg', 'Message for visitors', m.message, ' maxlength="300" placeholder="We are updating SpecGrid. Please check back soon."') +
      '<p class="muted">This covers the page content. It is not a security lock: the data files stay reachable by direct address.</p>' +
      '<div class="actions"><button class="btn ' + (m.enabled ? '' : 'danger') + '" data-act="maint" data-v="' + (m.enabled ? 'off' : 'on') + '">' + (m.enabled ? 'Turn maintenance OFF' : 'Turn maintenance ON') + '</button>' + (m.enabled ? '<button class="btn ghost" data-act="maint" data-v="on">Save message</button>' : '') + '</div></section>';
  }
  async function saveAnnounce() {
    var v = function (id) { return $('#' + id).value.trim(); };
    var a = { enabled: $('#a-on').checked, text: v('a-text'), link: v('a-link'), start: v('a-start'), end: v('a-end') };
    if (a.enabled && !a.text) throw new Error('Write a message first.');
    if (a.link && !/^(https:\/\/|\/(?![\/\\]))/i.test(a.link)) throw new Error('The link must start with https:// or /');
    if (a.start && a.end && a.end < a.start) throw new Error('The last day is before the start date.');
    await load(); var admin = clone(S.admin); admin.announcement = a;
    await commit('Admin: announcement ' + (a.enabled ? 'on' : 'off'), [{ path: ADMIN, text: json(admin) }]);
    await load(); render(); toast('Saved. The site updates in 1–2 minutes.');
  }
  async function saveMaintenance(on) {
    var message = $('#m-msg').value.trim();
    await load();
    var was = !!(S.admin.maintenance || {}).enabled;
    if (on !== was && !confirm(on ? 'Turn maintenance mode ON? Visitors will not see the website content.' : 'Turn maintenance mode OFF and open the website?')) return render();
    var admin = clone(S.admin); admin.maintenance = { enabled: on, message: message };
    await commit('Admin: maintenance ' + (on ? 'on' : 'off'), [{ path: ADMIN, text: json(admin) }]);
    await load(); render(); toast('Saved. The site updates in 1–2 minutes.');
  }

  /* ---------- system health ---------- */
  async function renderHealth() {
    app.innerHTML = '<h2>System health</h2><section><h3>GitHub connection</h3><p id="h-repo" class="muted">Checking…</p></section><section><h3>Device finder runs</h3><div id="runs" class="muted">Loading…</div></section>' +
      '<section><h3>Not monitored</h3><p class="muted">Website build status and uptime are in your Cloudflare dashboard. This admin cannot read them.</p></section>';
    try {
      var r = await gh('');
      if ($('#h-repo')) $('#h-repo').textContent = 'Connected to ' + r.full_name + ' · ' + (r.size / 1024).toFixed(1) + ' MB stored · ' + Object.keys(S.devices).length + ' device files read';
    } catch (e) { if ($('#h-repo')) $('#h-repo').textContent = 'Connection problem: ' + e.message.slice(0, 80); }
    showRuns();
  }
  async function showRuns() {
    try {
      var r = await gh('/actions/workflows/' + WORKFLOW + '/runs?per_page=5');
      if ($('#runs')) $('#runs').innerHTML = r.workflow_runs.map(function (x) {
        return '<a class="log" target="_blank" rel="noopener" href="' + esc(x.html_url) + '">' + esc(x.status === 'completed' ? x.conclusion : x.status) + ' · ' + esc(new Date(x.created_at).toLocaleString()) + '</a>';
      }).join('') || 'No runs yet.';
    } catch (e) { if ($('#runs')) $('#runs').textContent = 'Could not read this. Check it on GitHub instead.'; }
  }

  /* ---------- export ---------- */
  function exportCsv() {
    // A leading apostrophe stops spreadsheet apps from running a cell as a formula.
    var cell = function (v) { var s = String(v == null ? '' : v); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
    var rows = [['slug', 'name', 'brand', 'category', 'released', 'priceUSD', 'visibility', 'label', 'featured', 'photos', 'updated']].concat(filtered().map(function (s) {
      var d = S.devices[s];
      return [s, d.name, d.brand, d.category, d.released, priceOf(d), statusOf(s), d.status, d.featured ? 'yes' : '', photosOf(d).length, d.updated];
    }));
    download('specgrid-devices-' + today() + '.csv', '﻿' + rows.map(function (r) { return r.map(cell).join(','); }).join('\r\n'), 'text/csv');
  }
  function download(name, text, type) {
    var a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: type }));
    a.download = name; document.body.appendChild(a); a.click(); a.remove();
  }

  function renderLogin() {
    app.innerHTML = '<section><h2>Log in</h2><p class="muted">Paste a GitHub access token for this repository.</p>' +
      '<label>Access token<input id="tok" type="password" placeholder="github_pat_…" autocomplete="off"></label>' +
      '<label><input id="keep" type="checkbox">Stay logged in on this device (only on your own phone or computer)</label>' +
      '<button class="btn" data-act="login">Log in</button>' +
      '<details><summary>How to get a token</summary><ol class="muted">' +
      '<li>Open github.com/settings/personal-access-tokens/new</li>' +
      '<li>Name it "SpecGrid admin" and pick an expiry (for example 90 days).</li>' +
      '<li>Under Repository access choose <b>Only select repositories</b> and pick SpecGrid.</li>' +
      '<li>Under Repository permissions set <b>Contents</b> to <b>Read and write</b>. To start the phone finder from here, also set <b>Actions</b> to <b>Read and write</b>.</li>' +
      '<li>Generate the token, copy it and paste it above. Never share it.</li></ol></details></section>';
  }

  function renderList() {
    var ids = Object.keys(S.devices), f = S.f;
    var count = function (k) { return ids.filter(function (s) { return matches(s, k); }).length; };
    var cards = [['all', 'all devices'], ['live', 'published'], ['new', 'new, to review'], ['hidden', 'hidden'], ['featured', 'featured'], ['nophoto', 'no photo'], ['noprice', 'no price']];
    var brands = brandList();
    var opt = function (v, label, cur) { return '<option value="' + esc(v) + '"' + (v === cur ? ' selected' : '') + '>' + esc(label) + '</option>'; };
    app.innerHTML = '<h2>Devices</h2>' + '<div class="stats">' + cards.map(function (c) { return '<button data-act="status" data-v="' + c[0] + '" class="' + (f.status === c[0] ? 'on' : '') + '"><b>' + count(c[0]) + '</b>' + c[1] + '</button>'; }).join('') + '</div>' +
      '<div class="bar"><input id="q" type="search" placeholder="Search devices" value="' + esc(f.q) + '"><button class="btn" data-act="new">+ Add device</button></div>' +
      '<div class="bar"><select id="brand">' + opt('', 'All brands', f.brand) + brands.map(function (b) { return opt(b, b, f.brand); }).join('') + '</select>' +
      '<select id="cat">' + opt('', 'All types', f.cat) + Object.keys(CATS).map(function (k) { return opt(k, CATS[k], f.cat); }).join('') + '</select>' +
      '<select id="sort">' + opt('name', 'Name A–Z', f.sort) + opt('released', 'Newest release', f.sort) + opt('updated', 'Recently updated', f.sort) + '</select></div>' +
      '<div class="bar"><label><input id="all" type="checkbox">Select all shown</label><span class="muted" id="found"></span><button class="btn ghost" data-act="csv">Export CSV</button></div><div id="rows"></div>';
    drawRows();
  }
  function matches(s, status) {
    var d = S.devices[s];
    if (status === 'all') return true;
    if (status === 'featured') return !!d.featured;
    if (status === 'nophoto') return !photosOf(d).length;
    if (status === 'noprice') return priceOf(d) === null;
    return statusOf(s) === status;
  }
  function filtered() {
    var f = S.f, q = f.q.toLowerCase();
    return Object.keys(S.devices).filter(function (s) {
      var d = S.devices[s];
      return matches(s, f.status) && (!f.brand || d.brand === f.brand) && (!f.cat || d.category === f.cat) && (!q || (d.name + ' ' + d.brand).toLowerCase().indexOf(q) >= 0);
    }).sort(function (a, b) {
      var x = S.devices[a], y = S.devices[b];
      if (f.sort !== 'name') { var r = String(y[f.sort] || '').localeCompare(String(x[f.sort] || '')); if (r) return r; }
      return String(x.name).localeCompare(String(y.name));
    });
  }
  function drawRows() {
    var ids = filtered();
    $('#found').textContent = ids.length + ' shown';
    $('#all').checked = ids.length > 0 && ids.every(function (s) { return S.sel[s]; });
    $('#rows').innerHTML = (ids.slice(0, S.shown).map(function (s) {
      var d = S.devices[s], p = priceOf(d), ph = photosOf(d), st = statusOf(s), m = missing(d);
      var badge = st === 'new' ? '<span class="badge new">new</span>' : st === 'hidden' ? '<span class="badge hidden-b">hidden</span>' : '<span class="badge live">live</span>';
      return '<div class="row' + (S.sel[s] ? ' sel' : '') + '"><label><input type="checkbox" class="pick" aria-label="Select ' + esc(d.name) + '" data-slug="' + esc(s) + '"' + (S.sel[s] ? ' checked' : '') + '></label>' +
        '<button class="open" data-act="open" data-slug="' + esc(s) + '"><span class="th">' + (ph.length ? '<img loading="lazy" src="' + esc(imgUrl(ph[0].src)) + '" alt="">' : esc(String(d.brand || '?')[0])) + '</span>' +
        '<span class="t"><b>' + esc(d.name) + '</b><small>' + esc(d.brand) + ' · ' + esc(CATS[d.category] || d.category) + ' · ' + (p !== null ? '$' + p : 'no price') + ' · ' + ph.length + ' photo' + (ph.length === 1 ? '' : 's') + (d.featured ? ' · ★ featured' : '') + (d.status ? ' · ' + esc(STATUSES[d.status] || d.status) : '') + '</small>' +
        (m.length ? '<small class="warn">Missing: ' + m.join(', ') + '</small>' : '') + '</span>' + badge + '</button></div>';
    }).join('') || '<p class="muted">No devices found.</p>') + (ids.length > S.shown ? '<button class="btn ghost" data-act="more">Show more</button>' : '');
    drawSelection();
  }
  function drawSelection() {
    var n = Object.keys(S.sel).length, bar = $('#selbar');
    bar.hidden = !n || S.view !== 'list';
    bar.innerHTML = '<b>' + n + ' selected</b><button class="btn" data-act="bulk" data-v="publish">Publish</button><button class="btn ghost" data-act="bulk" data-v="hide">Hide</button><button class="btn danger" data-act="bulk" data-v="delete">Delete</button><button class="btn ghost" data-act="clear">Cancel</button>' +
      '<select id="bulk-more" aria-label="More bulk actions"><option value="">More actions…</option><option value="feature">Feature</option><option value="unfeature">Remove from featured</option>' +
      Object.keys(STATUSES).map(function (k) { return '<option value="status:' + k + '">Label: ' + STATUSES[k] + '</option>'; }).join('') +
      Object.keys(CATS).map(function (k) { return '<option value="category:' + k + '">Move to ' + CATS[k] + '</option>'; }).join('') +
      brandList().map(function (b) { return '<option value="brand:' + esc(b) + '">Set brand: ' + esc(b) + '</option>'; }).join('') + '</select>';
  }

  /* ---------- bulk actions ---------- */
  async function bulk(kind, slugs) {
    await load();
    slugs = slugs.filter(function (s) { return S.devices[s]; });
    if (!slugs.length) throw new Error('Those devices no longer exist.');
    var names = slugs.slice(0, 8).map(function (s) { return '• ' + S.devices[s].name; }).join('\n') + (slugs.length > 8 ? '\n…and ' + (slugs.length - 8) + ' more' : '');
    var question = { publish: 'Publish', hide: 'Hide', delete: 'DELETE' }[kind] + ' ' + slugs.length + ' device(s)?\n\n' + names;
    var noPhoto = slugs.filter(function (s) { return !photosOf(S.devices[s]).length; }).length;
    if (kind === 'publish' && noPhoto) question += '\n\n' + noPhoto + ' of them have no photo.';
    if (!confirm(question)) return false;
    var admin = clone(S.admin), prices = clone(S.prices), files = [], deletes = [];
    slugs.forEach(function (s) {
      var d = clone(S.devices[s]);
      admin.hidden = without(admin.hidden, s);
      if (kind === 'hide') admin.hidden.push(s);
      if (kind === 'publish') {
        admin.deleted = without(admin.deleted, s);
        if (d.draft) { delete d.draft; files.push({ path: DIR + s + '.json', text: json(d) }); }
      }
      if (kind === 'delete') {
        delete admin.affiliates[s]; delete prices[s];
        admin.deleted = without(admin.deleted, s).concat(s); // the phone finder will not add it again
        deletes.push(DIR + s + '.json');
        photosOf(d).forEach(function (p) { var path = repoPath(p.src); if (path) deletes.push(path); });
        ['jpg', 'png', 'webp', 'gif'].forEach(function (x) { deletes.push('scripts/images/' + s + '.' + x); });
      }
    });
    deletes = deletes.filter(function (p, i) { return deletes.indexOf(p) === i; });
    files.push({ path: ADMIN, text: json(admin) });
    if (kind === 'delete') files.push({ path: PRICES, text: json(prices) });
    var what = slugs.length === 1 ? S.devices[slugs[0]].name : slugs.length + ' devices';
    await commit('Admin: ' + kind + ' ' + what, files, deletes);
    S.sel = {}; S.view = 'list'; S.dirty = false;
    await load(); render(); toast({ publish: 'Published', hide: 'Hidden', delete: 'Deleted' }[kind] + ' ' + what + '. The site updates in 1–2 minutes.');
    return true;
  }

  // Changes one field on several devices in a single commit.
  async function bulkSet(action, label, slugs) {
    await load();
    slugs = slugs.filter(function (s) { return S.devices[s]; });
    if (!slugs.length) throw new Error('Those devices no longer exist.');
    if (!confirm(label + ': apply to ' + slugs.length + ' device(s)?')) return drawSelection();
    var at = action.indexOf(':'), kind = at < 0 ? action : action.slice(0, at), value = action.slice(at + 1);
    var files = slugs.map(function (s) {
      var d = clone(S.devices[s]);
      if (kind === 'feature') d.featured = true;
      else if (kind === 'unfeature') delete d.featured;
      else if (kind === 'status') { if (value) d.status = value; else delete d.status; }
      else if (kind === 'category' && CATS[value]) d.category = value;
      else if (kind === 'brand' && value) d.brand = value;
      else throw new Error('Unknown action.');
      d.source = 'manual'; d.updated = today();
      return { path: DIR + s + '.json', text: json(d) };
    });
    await commit('Admin: ' + label + ' (' + slugs.length + ' devices)', files);
    S.sel = {}; await load(); render(); toast('Saved. The site updates in 1–2 minutes.');
  }

  /* ---------- editor ---------- */
  function edit(slug, d, isNew) {
    var id = isNew ? '' : slug;
    S.cur = { slug: id, isNew: isNew, d: d, sha: S.files[DIR + id + '.json'], photos: photosOf(d).map(function (p) { return { src: p.src, label: p.label || '' }; }),
      price: priceOf(d) !== null ? String(priceOf(d)) : '', priceNote: (S.prices[id] && S.prices[id].note) || '',
      buy: clone(S.admin.affiliates[id] || []), live: !isNew && statusOf(id) === 'live' };
    S.view = 'edit'; S.dirty = false; render(); window.scrollTo(0, 0);
  }
  var blank = function () { return { name: '', brand: '', category: 'smartphones', released: String(new Date().getFullYear()), source: 'manual', metrics: {}, specs: {} }; };

  function renderEditor() {
    var c = S.cur, d = c.d, y = window.scrollY;
    var metrics = Object.keys(d.metrics || {}).filter(function (k) { return k !== 'priceUSD'; });
    var input = function (id, label, val, extra) { return '<label>' + label + '<input id="' + id + '" value="' + esc(val) + '"' + (extra || '') + '></label>'; };
    var todo = [['Photo added', c.photos.length], ['Price set', c.price !== ''], ['Specifications filled', Object.keys(d.specs || {}).length], ['Buy link added (optional)', c.buy.length]];
    app.innerHTML = '<p><button class="link" data-act="back">← All devices</button></p><h2>' + (c.isNew ? 'Add a device' : esc(d.name)) + '</h2>' +
      '<section><h3>' + (c.live ? 'Published' : 'Hidden from the site') + '</h3><ul class="checks">' + todo.map(function (t) { return '<li class="' + (t[1] ? 'done' : '') + '">' + t[0] + '</li>'; }).join('') + '</ul>' +
      '<p class="muted"><a target="_blank" rel="noopener" href="https://www.google.com/search?tbm=isch&q=' + encodeURIComponent(d.name + ' official photos') + '">Search for photos</a> (use pictures you are allowed to publish, such as the maker\'s press images or your own)</p></section>' +
      '<section><h3>Photos</h3><p class="muted">Add as many as you like. The first is the main photo. Use the arrows to change the order and pick a name for each side.</p><div class="photos">' +
      c.photos.map(function (p, i) {
        return '<div class="photo' + (i ? '' : ' main') + '" data-i="' + i + '"><div class="pic"><img src="' + esc(p.dataUrl || imgUrl(p.src)) + '" alt=""></div><select class="pl" aria-label="Photo name"><option value="">' + (i ? 'No name' : 'Main photo') + '</option>' +
          LABELS.concat(p.label && LABELS.indexOf(p.label) < 0 ? [p.label] : []).map(function (l) { return '<option' + (p.label === l ? ' selected' : '') + '>' + esc(l) + '</option>'; }).join('') + '</select>' +
          '<div class="btns"><button class="x" data-act="ph-left" aria-label="Move earlier"' + (i ? '' : ' disabled') + '>←</button><button class="x" data-act="ph-right" aria-label="Move later"' + (i < c.photos.length - 1 ? '' : ' disabled') + '>→</button><button class="x" data-act="ph-main" aria-label="Make main photo"' + (i ? '' : ' disabled') + '>★</button><button class="x bad" data-act="ph-del" aria-label="Remove photo">✕</button></div></div>';
      }).join('') + '</div><label>Add photos (you can choose several)<input id="f-files" type="file" accept="image/*" multiple></label></section>' +
      '<section><h3>Basics</h3>' + input('f-name', 'Name (include the brand)', d.name) + input('f-brand', 'Brand', d.brand) +
      '<label>Category<select id="f-cat">' + Object.keys(CATS).map(function (k) { return '<option value="' + k + '"' + (d.category === k ? ' selected' : '') + '>' + CATS[k] + '</option>'; }).join('') + '</select></label>' +
      input('f-rel', 'Released (2025 or 2025-09)', d.released) +
      '<label>Label shown on the site<select id="f-status">' + Object.keys(STATUSES).map(function (k) { return '<option value="' + k + '"' + ((d.status || '') === k ? ' selected' : '') + '>' + STATUSES[k] + '</option>'; }).join('') + '</select></label>' +
      '<label><input id="f-featured" type="checkbox"' + (d.featured ? ' checked' : '') + '>Featured on the home page</label></section>' +
      '<section><h3>Price</h3>' + input('f-price', 'Price in USD. Leave empty to show "Check price".', c.price, ' type="number" step="0.01" min="0"') + input('f-pnote', 'Note (optional)', c.priceNote, ' placeholder="US launch price, 256GB"') + '</section>' +
      '<section><h3>Buy links (affiliate)</h3><p class="muted">Paste your affiliate link for each store.</p>' +
      c.buy.map(function (b) { return '<div class="brow"><input class="bs" placeholder="Store" value="' + esc(b.store) + '"><input class="bu" placeholder="https://…" value="' + esc(b.url) + '"><button class="x bad" data-act="del-row">✕</button></div>'; }).join('') +
      '<button class="btn ghost" data-act="add-buy">+ Add buy link</button></section>' +
      '<section><h3>Key numbers</h3><p class="muted">Used for winners and scores, for example ramGB, batteryMAh, displayInches.</p>' +
      metrics.map(function (k) { return '<div class="mrow"><input class="mk" value="' + esc(k) + '"><input class="mv" type="number" step="any" value="' + esc(d.metrics[k]) + '"><button class="x bad" data-act="del-row">✕</button></div>'; }).join('') +
      '<button class="btn ghost" data-act="add-metric">+ Add number</button></section>' +
      '<section><h3>Specifications</h3>' + Object.keys(d.specs || {}).map(function (g) {
        return '<div class="sgroup" data-g="' + esc(g) + '"><h4><span>' + esc(g) + '</span><button class="x bad" data-act="del-group" data-g="' + esc(g) + '">Delete group</button></h4>' +
          Object.keys(d.specs[g]).map(function (l) { return '<div class="srow"><input class="sl" value="' + esc(l) + '"><textarea class="sv" rows="2">' + esc(d.specs[g][l]) + '</textarea><button class="x bad" data-act="del-row">✕</button></div>'; }).join('') +
          '<button class="btn ghost" data-act="add-row" data-g="' + esc(g) + '">+ Add row</button></div>';
      }).join('') + '<div class="sgroup"><label>Add a group<select id="f-newgroup">' + GROUPS.filter(function (g) { return !(d.specs || {})[g]; }).map(function (g) { return '<option>' + g + '</option>'; }).join('') + '</select></label><button class="btn ghost" data-act="add-group">+ Add group</button></div></section>' +
      (d.analysis ? '<section><h3>"Our take" text</h3><label>Summary<textarea id="f-sum" rows="3">' + esc(d.analysis.summary) + '</textarea></label>' +
        [['pros', 'Strengths'], ['cons', 'Trade-offs'], ['bestFor', 'Best for']].map(function (a) { return '<label>' + a[1] + ' (one per line)<textarea id="f-' + a[0] + '" rows="3">' + esc((d.analysis[a[0]] || []).join('\n')) + '</textarea></label>'; }).join('') +
        '<button class="btn ghost" data-act="del-analysis">Remove this text</button></section>' : '') +
      '<details><summary>Advanced: raw data (JSON)</summary><textarea id="f-json" rows="12">' + esc(json(d)) + '</textarea><button class="btn ghost" data-act="apply-json">Apply to the form</button></details>' +
      '<div class="actions"><button class="btn" data-act="save" data-v="publish">' + (c.live ? 'Save changes' : 'Save and publish') + '</button><button class="btn ghost" data-act="save" data-v="hide">' + (c.live ? 'Save and hide' : 'Save, keep hidden') + '</button></div>' +
      (c.isNew ? '' : '<div class="actions"><button class="btn ghost" data-act="copy">Duplicate</button><button class="btn danger" data-act="delete">Delete device</button></div>');
    window.scrollTo(0, y);
  }

  // Read the form back into the working copy (the form is the source of truth while editing).
  function collect() {
    if (!$('#f-name')) return;
    var c = S.cur, d = c.d, val = function (id) { return $('#' + id).value.trim(); };
    d.name = val('f-name'); d.brand = val('f-brand'); d.category = $('#f-cat').value; d.released = val('f-rel');
    if ($('#f-status').value) d.status = $('#f-status').value; else delete d.status;
    if ($('#f-featured').checked) d.featured = true; else delete d.featured;
    c.price = val('f-price'); c.priceNote = val('f-pnote');
    $$('.photo').forEach(function (el) { c.photos[+el.dataset.i].label = $('.pl', el).value; });
    c.buy = $$('.brow').map(function (r) { return { store: $('.bs', r).value.trim(), url: $('.bu', r).value.trim() }; });
    var m = {};
    $$('.mrow').forEach(function (r) { var k = $('.mk', r).value.trim(), v = $('.mv', r).value; if (k && v !== '' && !isNaN(+v)) m[k] = +v; });
    if (d.metrics && d.metrics.priceUSD != null) m.priceUSD = d.metrics.priceUSD;
    d.metrics = m;
    var sp = {};
    $$('.sgroup[data-g]').forEach(function (g) {
      var rows = {};
      $$('.srow', g).forEach(function (r) { var l = $('.sl', r).value.trim(); if (l) rows[l] = $('.sv', r).value; });
      sp[g.dataset.g] = rows;
    });
    d.specs = sp;
    if (d.analysis && $('#f-sum')) {
      d.analysis.summary = val('f-sum');
      ['pros', 'cons', 'bestFor'].forEach(function (k) { d.analysis[k] = $('#f-' + k).value.split('\n').map(function (x) { return x.trim(); }).filter(Boolean); });
    }
  }

  async function resizeImage(file) {
    var bmp = await createImageBitmap(file), k = Math.min(1, 1400 / Math.max(bmp.width, bmp.height));
    var cv = document.createElement('canvas'); cv.width = Math.round(bmp.width * k); cv.height = Math.round(bmp.height * k);
    var x = cv.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, cv.width, cv.height); x.drawImage(bmp, 0, 0, cv.width, cv.height);
    var url = cv.toDataURL('image/jpeg', 0.88);
    return { dataUrl: url, base64: url.split(',')[1], label: '' };
  }

  async function save(publish) {
    collect();
    var c = S.cur, d = clone(c.d);
    if (!d.name || !d.brand) throw new Error('Name and brand are required.');
    if (!CATS[d.category]) throw new Error('Pick a category.');
    if (!/^\d{4}(-\d{2}(-\d{2})?)?$/.test(d.released)) throw new Error('Released must look like 2025 or 2025-09.');
    var price = c.price === '' ? null : Number(c.price);
    if (price !== null && (isNaN(price) || price < 0)) throw new Error('The price must be a number.');
    var buy = c.buy.filter(function (b) { return b.store || b.url; });
    buy.forEach(function (b) { if (!b.store || !/^https?:\/\//i.test(b.url)) throw new Error('Each buy link needs a store name and a full link starting with https://'); });
    if (publish && !c.photos.length && !confirm('This device has no photo. Publish anyway?')) return;
    await load();
    var slug = c.slug;
    if (c.isNew) { slug = slugify(d.name); if (!slug) throw new Error('Enter a name.'); if (S.devices[slug]) throw new Error('A device with this name already exists.'); }
    else if (S.files[DIR + slug + '.json'] !== c.sha && !confirm('This device was changed somewhere else since you opened it. Overwrite it with your version?')) return;
    var files = [], deletes = [], stamp = Date.now().toString(36);
    var images = c.photos.map(function (p, i) {
      var src = p.src;
      if (p.base64) {
        var name = slug + '--' + stamp + '-' + i + '.jpg';
        files.push({ path: 'scripts/images/' + name, base64: p.base64 });
        src = '/img/devices/' + name;
      }
      return p.label ? { src: src, label: p.label } : { src: src };
    });
    // Remove picture files that are no longer used by any device.
    var used = images.map(function (p) { return p.src; });
    Object.keys(S.devices).forEach(function (s) { if (s !== slug) photosOf(S.devices[s]).forEach(function (p) { used.push(p.src); }); });
    if (!c.isNew) photosOf(S.devices[slug] || {}).forEach(function (p) { var path = repoPath(p.src); if (path && used.indexOf(p.src) < 0) deletes.push(path); });
    if (images.length) { d.images = images; d.image = images[0].src; } else { delete d.images; delete d.image; }
    var prices = clone(S.prices), admin = clone(S.admin);
    if (price === null) { delete prices[slug]; delete d.metrics.priceUSD; }
    else { prices[slug] = { usd: price, note: c.priceNote || 'Set in admin', source: 'admin' }; d.metrics.priceUSD = price; }
    if (buy.length) admin.affiliates[slug] = buy; else delete admin.affiliates[slug];
    admin.hidden = without(admin.hidden, slug); admin.deleted = without(admin.deleted, slug);
    if (publish) delete d.draft; else admin.hidden.push(slug);
    d.source = 'manual'; // protects these edits from being overwritten by the data refresh
    d.updated = today();
    Object.keys(d.specs).forEach(function (g) { if (!Object.keys(d.specs[g]).length) delete d.specs[g]; });
    files.push({ path: DIR + slug + '.json', text: json(d) }, { path: PRICES, text: json(prices) }, { path: ADMIN, text: json(admin) });
    await commit('Admin: ' + (c.isNew ? 'add ' : 'update ') + d.name, files, deletes);
    S.view = 'list'; S.dirty = false;
    await load(); render(); toast((publish ? 'Saved and published' : 'Saved as hidden') + '. The site updates in 1–2 minutes.');
  }

  /* ---------- phone finder ---------- */
  async function renderAuto() {
    app.innerHTML = '<h2>Device finder</h2><section><h3>Run the finder</h3><p class="muted">Looks for devices across brands and adds up to 25 per run. They arrive as <b>new</b> and stay hidden, without pictures, until you publish them. It also runs once a day.</p>' +
      '<div class="actions"><button class="btn" data-act="run">Find new phones now</button><a class="btn ghost" target="_blank" rel="noopener" href="https://github.com/' + OWNER + '/' + REPO + '/actions/workflows/' + WORKFLOW + '">Open in GitHub</a></div></section>' +
      '<section><h3>Recent runs</h3><div id="runs" class="muted">Loading…</div><button class="btn ghost" data-act="reload">Refresh</button></section>' +
      '<section><h3>Your search list</h3><p class="muted">One device per line, for example "Tecno Spark 40". Lines starting with # are ignored.</p><textarea id="watch" rows="14" disabled></textarea><button class="btn" data-act="save-watch" disabled>Save list</button></section>';
    try {
      var text = S.files[WATCH] ? await blobText(S.files[WATCH]) : '';
      if (!$('#watch')) return;
      $('#watch').value = text; $('#watch').disabled = false; $('[data-act=save-watch]').disabled = false;
      showRuns();
    } catch (e) { toast(e.message, true); }
  }
  async function runFinder() {
    try { await post('/actions/workflows/' + WORKFLOW + '/dispatches', { ref: BRANCH }); }
    catch (e) { if (e.status === 403 || e.status === 404) throw new Error('Your token cannot start it. Add Actions: Read and write to the token, or use "Open in GitHub" and press Run workflow.'); throw e; }
    toast('Started. New devices appear in a few minutes: reopen the Devices tab.');
  }
  async function saveWatch() {
    var text = $('#watch').value.replace(/\s*$/, '') + '\n';
    await load(); await commit('Admin: search list', [{ path: WATCH, text: text }]); await load(); toast('Search list saved.');
  }

  var history = [];
  async function renderHistory() {
    app.innerHTML = '<h2>Activity log</h2><section><p class="muted">The latest 100 changes. Tap one to see exactly what changed, including the old and new values.</p><div class="bar"><input id="log-q" type="search" placeholder="Search changes, for example delete or brand"></div><div id="log" class="muted">Loading…</div></section>';
    try { history = await gh('/commits?sha=' + BRANCH + '&per_page=100'); drawLog(); } catch (e) { toast(e.message, true); }
  }
  function drawLog() {
    if (!$('#log')) return;
    var q = $('#log-q').value.toLowerCase();
    $('#log').innerHTML = history.filter(function (c) { return (c.commit.message + ' ' + c.commit.author.name).toLowerCase().indexOf(q) >= 0; }).map(commitLink).join('') || 'No matching changes.';
  }

  function renderSite() {
    var s = S.admin.site, slots = s.adSlots || {}, gone = S.admin.deleted;
    var f = function (id, label, val, ph) { return '<label>' + label + '<input id="' + id + '" value="' + esc(val || '') + '" placeholder="' + esc(ph || '') + '"></label>'; };
    app.innerHTML = '<h2>Settings</h2><section><h3>Website</h3>' + f('s-url', 'Public website address (adds the "View site" link)', s.url, 'https://…workers.dev') + f('s-plain', 'Logo, first part', s.namePlain, 'Spec') + f('s-accent', 'Logo, coloured part', s.nameAccent, 'Grid') + f('s-tag', 'Tagline', s.tagline, 'Compare phones, laptops & tablets') + f('s-desc', 'Description for search engines', s.description) + '</section>' +
      '<section><h3>Ads (Google AdSense)</h3><p class="muted">Fill these in only after AdSense approves the site.</p>' + f('s-ads', 'Publisher id', s.adsenseClient, 'ca-pub-1234567890123456') + f('s-top', 'Ad unit: top of page', slots.top) + f('s-mid', 'Ad unit: middle of home page', slots['home-mid']) + f('s-side', 'Ad unit: home page sidebar', slots['home-side']) + '</section>' +
      '<div class="actions"><button class="btn" data-act="save-site">Save settings</button></div>' +
      '<section><h3>Backup</h3><p class="muted">Download all device data and settings as one file.</p><button class="btn ghost" data-act="backup">Download backup</button></section>' +
      '<section><h3>Deleted devices (' + gone.length + ')</h3><p class="muted">The phone finder skips these. Allow one again if you deleted it by mistake.</p>' +
      gone.map(function (x) { return '<div class="row"><span class="t">' + esc(x) + '</span><button class="x" data-act="allow" data-slug="' + esc(x) + '">Allow again</button></div>'; }).join('') + '</section>';
  }
  async function saveSite() {
    var v = function (id) { return $('#' + id).value.trim(); };
    var values = { url: v('s-url'), namePlain: v('s-plain'), nameAccent: v('s-accent'), tagline: v('s-tag'), description: v('s-desc'), adsenseClient: v('s-ads'), adSlots: { top: v('s-top'), 'home-mid': v('s-mid'), 'home-side': v('s-side') } };
    if (values.url && !/^https:\/\//i.test(values.url)) throw new Error('The website address must start with https://');
    await load();
    var admin = clone(S.admin), site = Object.assign({}, admin.site, values);
    Object.keys(site.adSlots).forEach(function (k) { if (!site.adSlots[k]) delete site.adSlots[k]; });
    Object.keys(site).forEach(function (k) { if (site[k] === '' || (k === 'adSlots' && !Object.keys(site[k]).length)) delete site[k]; });
    admin.site = site;
    await commit('Admin: site settings', [{ path: ADMIN, text: json(admin) }]);
    await load(); render(); toast('Saved. The site updates in 1–2 minutes.');
  }
  async function allow(slug) {
    await load();
    var admin = clone(S.admin);
    admin.deleted = without(admin.deleted, slug); admin.hidden = without(admin.hidden, slug);
    await commit('Admin: allow ' + slug + ' again', [{ path: ADMIN, text: json(admin) }]);
    await load(); render();
  }
  function backup() {
    download('specgrid-backup-' + today() + '.json', json({ date: today(), devices: S.devices, admin: S.admin, prices: S.prices }), 'application/json');
  }

  /* ---------- session ---------- */
  function logout() { token = ''; store('', ''); S.admin = null; S.sel = {}; S.view = 'home'; S.dirty = false; blobs = {}; render(); }
  async function login() {
    token = ($('#tok').value || '').trim();
    if (!token) return;
    var keep = $('#keep').checked;
    try {
      var r = await gh('');
      if (r.permissions && !r.permissions.push) throw new Error('This token cannot write to the repository. Give it Contents: Read and write.');
      await load(); store(keep ? 'keep' : 'tab', token); render();
    } catch (e) { logout(); throw e; }
  }
  var leave = function () { return !S.dirty || confirm('Leave without saving your changes?'); };

  // Runs one action at a time with a "Working" cover, so nothing is saved twice.
  var busy = false;
  async function run(task) {
    if (busy) return;
    busy = true; document.body.classList.add('busy');
    try { await task(); } catch (e) { toast(e.message, true); }
    finally { busy = false; document.body.classList.remove('busy'); }
  }

  document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-act]'); if (!b) return;
    var a = b.dataset.act, v = b.dataset.v, slug = b.dataset.slug, c = S.cur;
    if (a === 'login') return run(login);
    if (a === 'menu') return setMenu(!document.body.classList.contains('menu-open'));
    if (a === 'tab' || a === 'goto') {
      if (S.view === 'edit' && !leave()) return;
      setMenu(false);
      if (a === 'goto') S.f = { q: '', status: v, brand: '', cat: '', sort: 'name' };
      return run(async function () { S.view = a === 'goto' ? 'list' : b.dataset.tab; S.dirty = false; await load(); render(); window.scrollTo(0, 0); });
    }
    if (a === 'csv') return exportCsv();
    if (a === 'brand-devices') { S.f = { q: '', status: 'all', brand: b.closest('.brand').dataset.b, cat: '', sort: 'name' }; S.view = 'list'; return render(); }
    if (a === 'save-brand') return run(function () { return saveBrand(b.closest('.brand')); });
    if (a === 'save-announce') return run(saveAnnounce);
    if (a === 'maint') return run(function () { return saveMaintenance(v === 'on'); });
    if (a === 'reload') return run(async function () { await load(); render(); });
    if (a === 'status') { S.f.status = v; S.shown = PAGE; return render(); }
    if (a === 'more') { S.shown += PAGE; return drawRows(); }
    if (a === 'clear') { S.sel = {}; return drawRows(); }
    if (a === 'bulk') return run(function () { return bulk(v, Object.keys(S.sel)); });
    if (a === 'open') { edit(slug, clone(S.devices[slug]), false); return; }
    if (a === 'new') { if (S.view === 'edit' && !leave()) return; setMenu(false); return edit('', blank(), true); }
    if (a === 'back') { if (leave()) { S.view = 'list'; S.dirty = false; render(); } return; }
    if (a === 'save') return run(function () { return save(v === 'publish'); });
    if (a === 'delete') return run(function () { return bulk('delete', [c.slug]); });
    if (a === 'run') return run(runFinder);
    if (a === 'save-watch') return run(saveWatch);
    if (a === 'save-site') return run(saveSite);
    if (a === 'allow') return run(function () { return allow(slug); });
    if (a === 'backup') return backup();
    if (a === 'del-row') { b.closest('.brow,.mrow,.srow').remove(); S.dirty = true; return; }
    try {
      collect();
      if (a === 'copy') {
        if (!leave()) return;
        var d = clone(c.d); d.name += ' (copy)'; delete d.image; delete d.images; delete d.analysis; delete d.draft;
        var price = c.price; edit('', d, true); S.cur.price = price; S.dirty = true; return render();
      }
      var i = b.closest('.photo') ? +b.closest('.photo').dataset.i : -1;
      if (a === 'ph-left' || a === 'ph-right') { var j = i + (a === 'ph-left' ? -1 : 1), t = c.photos[i]; c.photos[i] = c.photos[j]; c.photos[j] = t; }
      else if (a === 'ph-main') c.photos.unshift(c.photos.splice(i, 1)[0]);
      else if (a === 'ph-del') c.photos.splice(i, 1);
      else if (a === 'add-buy') c.buy.push({ store: '', url: '' });
      else if (a === 'add-metric') c.d.metrics['newNumber' + Object.keys(c.d.metrics).length] = 0;
      else if (a === 'add-row') { var rows = c.d.specs[b.dataset.g], n = 1; while (rows['New row ' + n] !== undefined) n++; rows['New row ' + n] = ''; }
      else if (a === 'del-group') { if (!confirm('Delete the ' + b.dataset.g + ' group?')) return; delete c.d.specs[b.dataset.g]; }
      else if (a === 'add-group') { var g = $('#f-newgroup').value; if (g) c.d.specs[g] = { 'New row 1': '' }; }
      else if (a === 'del-analysis') delete c.d.analysis;
      else if (a === 'apply-json') { var next = JSON.parse($('#f-json').value); next.metrics = next.metrics || {}; next.specs = next.specs || {}; c.d = next; c.photos = photosOf(next).map(function (p) { return { src: p.src, label: p.label || '' }; }); c.price = priceOf(next) !== null ? String(priceOf(next)) : ''; }
      S.dirty = true; renderEditor();
    } catch (err) { toast(err.message, true); }
  });

  app.addEventListener('input', function (e) {
    if (e.target.id === 'log-q') return drawLog();
    if (e.target.id === 'a-text') { $('#a-prev').textContent = e.target.value || 'Your message appears here.'; return; }
    if (e.target.id === 'q') { S.f.q = e.target.value; S.shown = PAGE; return drawRows(); }
    if (S.view === 'edit' && e.target.type !== 'file') S.dirty = true;
  });
  app.addEventListener('change', function (e) {
    var t = e.target;
    if (t.id === 'brand' || t.id === 'cat' || t.id === 'sort') { S.f[t.id] = t.value; S.shown = PAGE; return drawRows(); }
    if (t.id === 'all') { filtered().forEach(function (s) { if (t.checked) S.sel[s] = true; else delete S.sel[s]; }); return drawRows(); }
    if (t.classList.contains('pick')) { if (t.checked) S.sel[t.dataset.slug] = true; else delete S.sel[t.dataset.slug]; return drawRows(); }
    if (t.id === 'f-files' && t.files.length) {
      var list = [].slice.call(t.files);
      run(async function () {
        collect();
        var c = S.cur, failed = 0;
        for (var i = 0; i < list.length; i++) { try { c.photos.push(await resizeImage(list[i])); S.dirty = true; } catch (err) { failed++; } }
        renderEditor();
        if (failed) toast(failed + ' picture(s) could not be read. Use JPG or PNG.', true);
      });
    }
  });
  $('#selbar').addEventListener('change', function (e) {
    var t = e.target; if (t.id !== 'bulk-more' || !t.value) return;
    var action = t.value, label = t.options[t.selectedIndex].text; t.value = '';
    run(function () { return bulkSet(action, label, Object.keys(S.sel)); });
  });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') setMenu(false); });
  $('#logout').addEventListener('click', function () { if (leave()) logout(); });
  window.addEventListener('beforeunload', function (e) { if (S.dirty) { e.preventDefault(); e.returnValue = ''; } });

  if (token) run(async function () { try { await load(); } finally { render(); } }); else render();
})();
