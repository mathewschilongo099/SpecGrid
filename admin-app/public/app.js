// SpecGrid admin. Edits the site's files in GitHub with a personal access token kept in this browser.
// Every action is one commit, so Cloudflare rebuilds the site once and any change can be undone from GitHub history.
(function () {
  'use strict';
  var OWNER = 'mathewschilongo099', REPO = 'SpecGrid', BRANCH = 'main', WORKFLOW = 'refresh.yml';
  var API = 'https://api.github.com/repos/' + OWNER + '/' + REPO;
  var RAW = 'https://raw.githubusercontent.com/' + OWNER + '/' + REPO + '/';
  var DIR = 'src/content/devices/', ADMIN = 'src/data/admin.json', PRICES = 'scripts/prices.json', PAGES = 'src/data/pages.json', WATCH = 'scripts/watchlist.txt';
  var GROUPS = ['Display', 'Performance', 'Memory', 'Camera', 'Battery', 'Connectivity', 'Software', 'Design'];
  var BUILTIN = { // same defaults as src/lib/metrics.ts
    smartphones: { label: 'Phones', singular: 'Smartphone', blurb: 'Specs, scores and side-by-side comparisons for the latest smartphones.' },
    laptops: { label: 'Laptops', singular: 'Laptop', blurb: 'Compare processors, memory, battery and build across notebooks.' },
    tablets: { label: 'Tablets', singular: 'Tablet', blurb: 'Find the right tablet by display, performance and battery life.' }
  };
  var RESERVED = ['compare', 'search', 'brands', 'devices', 'img', '404', 'admin', '_astro'];
  var CATS = {}, CATINFO = {};
  function useCategories(saved) {
    CATINFO = {}; CATS = {};
    Object.keys(BUILTIN).forEach(function (k) { CATINFO[k] = Object.assign({}, BUILTIN[k]); });
    (saved || []).forEach(function (c) { CATINFO[c.slug] = { label: c.label, singular: c.singular, blurb: c.blurb }; });
    Object.keys(CATINFO).forEach(function (k) { CATS[k] = CATINFO[k].label; });
  }
  useCategories();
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
  var S = { me: null, restricted: false, msgNew: 0, mf: { status: '', q: '' }, head: '', files: {}, devices: {}, admin: null, prices: {}, view: 'home', cur: null, dirty: false, sel: {}, f: { q: '', status: 'all', brand: '', cat: '', sort: 'name' }, shown: PAGE };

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
  // The backend Worker (messages, team, visitor counts). Its address can be changed in Support & contact.
  var API_DEFAULT = 'https://specgrid-api.specgrid.workers.dev';
  var apiBase = function () { return String((S.admin && S.admin.backend && S.admin.backend.url) || API_DEFAULT).replace(/\/+$/, ''); };
  async function api(path, opt) {
    opt = opt || {};
    var headers = { Authorization: 'Bearer ' + token };
    if (opt.body) headers['Content-Type'] = 'application/json';
    var res, data;
    try { res = await fetch(apiBase() + path, Object.assign({ cache: 'no-store' }, opt, { headers: headers })); }
    catch (e) { var ne = new Error('Could not reach the backend. Check that it is deployed and allows this admin address.'); ne.status = 0; throw ne; }
    try { data = await res.json(); } catch (e) { data = null; }
    if (!res.ok) { var er = new Error((data && data.error) || 'Backend error ' + res.status); er.status = res.status; throw er; }
    return data;
  }
  var can = function (p) { return !!(S.me && S.me.can && S.me.can.indexOf(p) >= 0); };
  async function refreshMe() {
    try {
      S.me = await api('/api/me'); S.msgNew = 0;
      if (can('messages')) { var m = await api('/api/messages?status=new'); S.msgNew = (m.counts && m.counts.new) || 0; }
    } catch (e) { S.me = null; S.msgNew = 0; }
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
    S.admin = Object.assign({}, a, { hidden: a.hidden || [], deleted: a.deleted || [], affiliates: a.affiliates || {}, site: a.site || {}, brands: a.brands || {}, categories: a.categories || [], comparisons: a.comparisons || [], compareLimit: a.compareLimit || 4, contact: a.contact || {}, backend: a.backend || {}, analytics: a.analytics || {}, affiliateNote: a.affiliateNote || '', homepage: a.homepage || {}, homepageDraft: a.homepageDraft || null, navLinks: a.navLinks || [], footerLinks: a.footerLinks || [], appearance: a.appearance || {} });
    useCategories(S.admin.categories);
    S.prices = await readJson(PRICES, {});
    S.pages = await readJson(PAGES, { pages: [] }); if (!S.pages || !Array.isArray(S.pages.pages)) S.pages = { pages: [] };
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
    ({ home: renderHome, list: renderList, edit: renderEditor, brands: renderBrands, announce: renderAnnounce, categories: renderCategories, messages: renderMessages, team: renderTeam, ads: renderAds, analytics: renderAnalytics, security: renderSecurity, backups: renderBackups, support: renderSupport, access: renderAccess, homepage: renderHomepage, pages: renderPages, pageedit: renderPageEdit, menus: renderMenus, appearance: renderAppearance, seo: renderSeo, compare: renderCompare, media: renderMedia, auto: renderAuto, history: renderHistory, health: renderHealth, site: renderSite })[S.view]();
  }

  var NAV = [
    ['Overview', [['home', 'Dashboard']]],
    ['Catalogue', [['list', 'Devices'], ['add', 'Add device'], ['brands', 'Brands'], ['categories', 'Categories'], ['compare', 'Comparisons'], ['media', 'Media library'], ['auto', 'Device finder']]],
    ['Website', [['homepage', 'Homepage'], ['pages', 'Pages'], ['menus', 'Menus & footer'], ['appearance', 'Appearance'], ['seo', 'SEO'], ['announce', 'Announcement & maintenance'], ['site', 'Settings & backup']]],
    ['Business', [['messages', 'Messages'], ['ads', 'Ads & affiliates'], ['support', 'Support & contact'], ['team', 'Team & roles'], ['access', 'Access & team']]],
    ['System', [['analytics', 'Analytics'], ['security', 'Security centre'], ['backups', 'Backups & restore'], ['history', 'Activity log'], ['health', 'System health']]]
  ];
  function drawNav() {
    var on = !!(token && S.admin), side = $('#side');
    side.hidden = !on; $('#menu-btn').hidden = !on; document.body.classList.toggle('in', on);
    if (!on) return setMenu(false);
    side.innerHTML = (S.restricted ? [['Support', [['messages', 'Messages']]]] : NAV).map(function (g) {
      return '<details open><summary>' + g[0] + '</summary>' + g[1].map(function (i) {
        var cur = S.view === i[0] || (S.view === 'edit' && i[0] === (S.cur.isNew ? 'add' : 'list')) || (S.view === 'pageedit' && i[0] === 'pages');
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
  var brandList = function () {
    var names = Object.keys(S.devices).map(function (s) { return S.devices[s].brand; }), keys = names.map(siteSlug);
    Object.keys(S.admin.brands).forEach(function (k) { var n = S.admin.brands[k].name; if (n && keys.indexOf(k) < 0) names.push(n); });
    return names.filter(function (b, i, a) { return a.indexOf(b) === i; }).sort();
  };
  var STATUSES = { '': 'Available (no label)', upcoming: 'Upcoming', 'new': 'New arrival', discontinued: 'Discontinued' };

  async function renderHome() {
    var ids = Object.keys(S.devices);
    var n = function (k) { return ids.filter(function (s) { return matches(s, k); }).length; };
    var cards = [['all', 'Total devices'], ['live', 'Published'], ['hidden', 'Hidden'], ['new', 'Waiting for review'], ['featured', 'Featured'], ['nophoto', 'Missing images'], ['noprice', 'Missing prices']];
    var recent = ids.filter(function (s) { return S.devices[s].updated; }).sort(function (a, b) { return String(S.devices[b].updated).localeCompare(String(S.devices[a].updated)); }).slice(0, 5);
    var perCat = Object.keys(CATS).map(function (k) { return [CATS[k], ids.filter(function (s) { return S.devices[s].category === k; }).length]; });
    var m = S.admin.maintenance || {};
    app.innerHTML = '<h2>Dashboard</h2>' +
      (m.enabled ? '<p class="alert">Maintenance mode is ON. Visitors see your maintenance message.</p>' : '') + attention(n) +
      '<div class="stats">' + cards.map(function (c) { return '<button data-act="goto" data-v="' + c[0] + '"><b>' + n(c[0]) + '</b>' + c[1] + '</button>'; }).join('') +
      '<button data-act="tab" data-tab="brands"><b>' + brandList().length + '</b>Brands</button><div><b>' + Object.keys(CATS).length + '</b>Categories</div></div>' +
      '<section><h3>Quick actions</h3><div class="actions"><button class="btn" data-act="new">+ Add device</button><button class="btn ghost" data-act="tab" data-tab="pages">Create a page</button><button class="btn ghost" data-act="tab" data-tab="announce">Announcement &amp; maintenance</button><button class="btn ghost" data-act="tab" data-tab="auto">Find new devices</button></div></section>' +
      '<div class="cols"><section><h3>Devices by category</h3>' + perCat.map(function (c) { return '<label class="meter">' + c[0] + ' <b>' + c[1] + '</b><progress max="' + (ids.length || 1) + '" value="' + c[1] + '"></progress></label>'; }).join('') + '</section>' +
      '<section><h3>Recently updated</h3>' + (recent.map(function (s) { return '<button class="log" data-act="open" data-slug="' + esc(s) + '"><b>' + esc(S.devices[s].name) + '</b><span class="muted">' + esc(S.devices[s].updated) + '</span></button>'; }).join('') || '<p class="muted">Nothing yet.</p>') + '</section></div>' +
      '<section><h3>Recent changes</h3><div id="log" class="muted">Loading…</div></section>' +
      '<section><h3>Visitors and page views</h3>' + ((S.admin.analytics || {}).token ? '<p class="muted">Cloudflare Web Analytics is connected. View the numbers in your Cloudflare dashboard.</p>' : '<p class="muted">Not connected. Add a free Cloudflare Web Analytics token to start counting visits.</p>') + '<button class="btn ghost" data-act="tab" data-tab="analytics">Open analytics</button></section>';
    try {
      var list = await gh('/commits?sha=' + BRANCH + '&per_page=6');
      if ($('#log')) $('#log').innerHTML = list.map(commitLink).join('') || 'No changes yet.';
    } catch (e) { if ($('#log')) $('#log').textContent = 'Could not read recent changes.'; }
  }
  // Things that need the owner's attention, worked out from the site's own data. Nothing here is a guess.
  function attention(n) {
    var items = [], site = S.admin.site || {};
    if (S.msgNew) items.push(['tab', 'messages', S.msgNew + ' new message(s) from visitors']);
    if (n('new')) items.push(['goto', 'new', n('new') + ' new device(s) waiting for review']);
    if (!site.url) items.push(['tab', 'site', 'The public website address is not set. The sitemap is empty.']);
    else if (/\/\/[^/]*admin/i.test(site.url)) items.push(['tab', 'site', 'The website address looks like the admin address. Use your public site address.']);
    if (!(S.admin.contact || {}).email) items.push(['tab', 'support', 'No contact email. Visitors have no way to reach you or report errors.']);
    if ((S.admin.comparisons || []).some(function (c) { return c.devices.some(function (s) { return !S.devices[s] || statusOf(s) !== 'live'; }); })) items.push(['tab', 'compare', 'A recommended comparison includes a device that is not published.']);
    if (n('live') === 0 && Object.keys(S.devices).length) items.push(['goto', 'new', 'No device is published yet, so the public site shows no devices.']);
    var nophoto = Object.keys(S.devices).filter(function (s) { return statusOf(s) === 'live' && matches(s, 'nophoto'); }).length;
    if (nophoto) items.push(['goto', 'nophoto', nophoto + ' published device(s) have no image']);
    return '<section><h3>Needs attention</h3>' + (items.length ? items.map(function (i) { return '<button class="log" data-act="' + i[0] + '" data-' + (i[0] === 'tab' ? 'tab' : 'v') + '="' + i[1] + '"><b>' + esc(i[2]) + '</b></button>'; }).join('') : '<p class="muted">Nothing needs attention.</p>') + '<p class="muted">Worked out from your site data each time you open this page. There is no live alerting yet.</p></section>';
  }
  var commitLink = function (c) { return '<a class="log" target="_blank" rel="noopener" href="' + esc(c.html_url) + '"><b>' + esc(c.commit.message.split('\n')[0]) + '</b><span class="muted">' + esc(c.commit.author.name) + ' · ' + esc(new Date(c.commit.author.date).toLocaleString()) + '</span></a>'; };

  /* ---------- brands ---------- */
  function renderBrands() {
    var meta = S.admin.brands;
    app.innerHTML = '<h2>Brands</h2><section><h3>Add a brand</h3><label>Brand name<input id="new-brand" maxlength="60"></label><button class="btn" data-act="add-brand">+ Add brand</button><p class="muted">A brand appears on the public site once it has a published device. Renaming a brand updates all of its devices.</p></section>' +
      '<div class="bar"><input id="brand-q" type="search" placeholder="Search brands"></div>' +
      (brandList().map(function (b) {
        var key = siteSlug(b), m = meta[key] || {};
        var count = Object.keys(S.devices).filter(function (s) { return S.devices[s].brand === b; }).length;
        return '<section class="brand" data-b="' + esc(b) + '"><h3>' + esc(b) + '</h3><p><button class="link" data-act="brand-devices">View ' + count + ' device(s)</button> <span class="muted">Page address: /brands/' + esc(key) + '</span></p>' +
          (m.logo ? '<p><img class="logo-img" src="' + esc(imgUrl(m.logo)) + '" alt="' + esc(b) + ' logo"></p><label><input type="checkbox" class="b-nologo">Remove this logo</label>' : '') +
          '<label>' + (m.logo ? 'Replace logo' : 'Logo') + '<input class="b-logo" type="file" accept="image/png,image/jpeg,image/webp"></label>' +
          '<label>Brand name<input class="b-name" maxlength="60" value="' + esc(b) + '"></label>' +
          '<label>Description (shown on the brand page)<textarea class="b-desc" rows="3" maxlength="600">' + esc(m.description || '') + '</textarea></label>' +
          '<label><input type="checkbox" class="b-feat"' + (m.featured ? ' checked' : '') + '>Feature on the home page</label>' +
          '<div class="actions"><button class="btn" data-act="save-brand">Save brand</button>' + (count ? '' : '<button class="btn danger" data-act="del-brand">Delete brand</button>') + '</div></section>';
      }).join('') || '<p class="muted">No brands yet.</p>');
  }
  async function addBrand() {
    var name = $('#new-brand').value.trim(), key = siteSlug(name);
    if (!key) throw new Error('Enter a brand name using letters or numbers.');
    await load();
    if (brandList().some(function (b) { return siteSlug(b) === key; })) throw new Error('That brand already exists.');
    var admin = clone(S.admin); admin.brands[key] = { name: name };
    await commit('Admin: add brand ' + name, [{ path: ADMIN, text: json(admin) }]);
    await load(); render(); toast('Brand added.');
  }
  async function deleteBrand(box) {
    var name = box.dataset.b, key = siteSlug(name);
    await load();
    if (Object.keys(S.devices).some(function (s) { return siteSlug(S.devices[s].brand) === key; })) throw new Error('This brand still has devices.');
    if (!confirm('Delete the brand "' + name + '"?')) return;
    var admin = clone(S.admin), logo = (admin.brands[key] || {}).logo; delete admin.brands[key];
    await commit('Admin: delete brand ' + name, [{ path: ADMIN, text: json(admin) }], logo ? [repoPath(logo)] : []);
    await load(); render(); toast('Brand deleted.');
  }
  // Logos keep transparency, so they are saved as small PNG files.
  async function resizeLogo(file, max) {
    var bmp = await createImageBitmap(file), k = Math.min(1, (max || 480) / Math.max(bmp.width, bmp.height));
    var cv = document.createElement('canvas'); cv.width = Math.max(1, Math.round(bmp.width * k)); cv.height = Math.max(1, Math.round(bmp.height * k));
    cv.getContext('2d').drawImage(bmp, 0, 0, cv.width, cv.height);
    return cv.toDataURL('image/png').split(',')[1];
  }
  async function saveBrand(box) {
    var old = box.dataset.b, name = $('.b-name', box).value.trim(), desc = $('.b-desc', box).value.trim(), feat = $('.b-feat', box).checked;
    var file = $('.b-logo', box).files[0], drop = $('.b-nologo', box) && $('.b-nologo', box).checked;
    var key = siteSlug(name), oldKey = siteSlug(old);
    if (!key) throw new Error('Enter a brand name using letters or numbers.');
    var logoData = file ? await resizeLogo(file).catch(function () { throw new Error('That picture could not be read. Use PNG or JPG.'); }) : null;
    await load();
    var ids = Object.keys(S.devices).filter(function (s) { return S.devices[s].brand === old; });
    var merging = name !== old && brandList().some(function (b) { return b !== old && siteSlug(b) === key; });
    if (name !== old && !confirm('Rename "' + old + '" to "' + name + '" on ' + ids.length + ' device(s)?' + (merging ? '\n\nThe two brands will be merged.' : '') + '\n\nThe brand page address may change.')) return;
    var admin = clone(S.admin), files = [], deletes = [];
    if (name !== old) ids.forEach(function (s) { var d = clone(S.devices[s]); d.brand = name; d.source = 'manual'; d.updated = today(); files.push({ path: DIR + s + '.json', text: json(d) }); });
    var before = admin.brands[oldKey] || {}, target = key !== oldKey ? admin.brands[key] || {} : {};
    var logo = before.logo || target.logo, stale = [];
    if (drop || logoData) { if (before.logo) stale.push(before.logo); logo = ''; }
    if (logoData) {
      var fileName = 'brand--' + key + '--' + Date.now().toString(36) + '.png';
      files.push({ path: 'scripts/images/' + fileName, base64: logoData });
      logo = '/img/devices/' + fileName;
    }
    if (target.logo && target.logo !== logo) stale.push(target.logo);
    stale.forEach(function (x) { deletes.push(repoPath(x)); });
    delete admin.brands[oldKey];
    var m = { name: name };
    if (desc || target.description) m.description = desc || target.description;
    if (feat || target.featured) m.featured = true;
    if (logo) m.logo = logo;
    admin.brands[key] = m;
    files.push({ path: ADMIN, text: json(admin) });
    await commit('Admin: brand ' + name, files, deletes);
    await load(); render(); toast('Brand saved. The site updates in 1–2 minutes.');
  }

  /* ---------- categories ---------- */
  function renderCategories() {
    var field = function (cls, label, val, max) { return '<label>' + label + '<input class="' + cls + '" maxlength="' + max + '" value="' + esc(val) + '"></label>'; };
    var form = function (c) { return field('c-label', 'Name (plural), for example Smartwatches', c.label, 30) + field('c-one', 'Name for one, for example Smartwatch', c.singular, 30) + field('c-blurb', 'Short description', c.blurb, 200); };
    app.innerHTML = '<h2>Categories</h2><p class="muted">New categories appear in the website menu and home page. The automatic device finder only searches phones, laptops and tablets.</p>' +
      Object.keys(CATINFO).map(function (k) {
        var count = Object.keys(S.devices).filter(function (s) { return S.devices[s].category === k; }).length;
        return '<section class="category" data-c="' + esc(k) + '"><h3>' + esc(CATINFO[k].label) + '</h3><p class="muted">Page address: /' + esc(k) + ' · ' + count + ' device(s)</p>' + form(CATINFO[k]) +
          '<div class="actions"><button class="btn" data-act="save-cat">Save category</button>' + (!BUILTIN[k] && !count ? '<button class="btn danger" data-act="del-cat">Delete category</button>' : '') + '</div></section>';
      }).join('') + '<section class="category" data-c=""><h3>Add a category</h3>' + form({ label: '', singular: '', blurb: '' }) + '<button class="btn" data-act="save-cat">+ Add category</button></section>';
  }
  async function saveCategory(box) {
    var v = function (c) { return $('.' + c, box).value.trim(); };
    var label = v('c-label'), one = v('c-one'), blurb = v('c-blurb'), k = box.dataset.c, isNew = !k;
    if (!label || !one) throw new Error('Enter both names.');
    await load();
    if (isNew) {
      k = siteSlug(label);
      if (!k) throw new Error('The name needs letters or numbers.');
      if (CATINFO[k] || RESERVED.indexOf(k) >= 0) throw new Error('That category name is already used. Choose another.');
    } else if (!CATINFO[k]) throw new Error('This category no longer exists.');
    var admin = clone(S.admin), item = { slug: k, label: label, singular: one, blurb: blurb || 'Specifications and comparisons.' };
    var at = admin.categories.map(function (c) { return c.slug; }).indexOf(k);
    if (at < 0) admin.categories.push(item); else admin.categories[at] = item;
    await commit('Admin: category ' + label, [{ path: ADMIN, text: json(admin) }]);
    await load(); render(); toast('Category saved. The site updates in 1–2 minutes.');
  }
  async function deleteCategory(k) {
    await load();
    if (BUILTIN[k]) throw new Error('This category cannot be deleted.');
    if (Object.keys(S.devices).some(function (s) { return S.devices[s].category === k; })) throw new Error('Move or delete its devices first.');
    if (!confirm('Delete the category "' + (CATS[k] || k) + '"?')) return;
    var admin = clone(S.admin); admin.categories = admin.categories.filter(function (c) { return c.slug !== k; });
    await commit('Admin: delete category ' + k, [{ path: ADMIN, text: json(admin) }]);
    await load(); render(); toast('Category deleted.');
  }

  /* ---------- comparisons ---------- */
  function problemWith(c) {
    var gone = c.devices.filter(function (s) { return !S.devices[s]; });
    if (gone.length) return 'A device was deleted';
    if (c.devices.some(function (s) { return statusOf(s) !== 'live'; })) return 'A device is not published';
    if (c.devices.length > S.admin.compareLimit) return 'More devices than the comparison limit';
    return '';
  }
  function renderCompare() {
    var list = S.admin.comparisons, limit = S.admin.compareLimit;
    var live = Object.keys(S.devices).filter(function (s) { return statusOf(s) === 'live'; }).sort(function (a, b) { return S.devices[a].name.localeCompare(S.devices[b].name); });
    var options = '<option value="">Choose a device…</option>' + Object.keys(CATS).map(function (k) {
      var group = live.filter(function (s) { return S.devices[s].category === k; });
      return group.length ? '<optgroup label="' + esc(CATS[k]) + '">' + group.map(function (s) { return '<option value="' + esc(s) + '">' + esc(S.devices[s].name) + '</option>'; }).join('') + '</optgroup>' : '';
    }).join('');
    var picks = ''; for (var i = 0; i < limit; i++) picks += '<label>Device ' + (i + 1) + (i > 1 ? ' (optional)' : '') + '<select class="cmp-pick">' + options + '</select></label>';
    app.innerHTML = '<h2>Comparisons</h2><section><h3>Recommended comparisons</h3><p class="muted">These appear on the home page, in this order. Ones with a problem are not shown to visitors.</p>' +
      (list.map(function (c, i) {
        var names = c.devices.map(function (s) { return S.devices[s] ? S.devices[s].name : s; }).join(' vs '), bad = problemWith(c);
        return '<div class="row" data-i="' + i + '"><span class="t"><b>' + esc(c.title || names) + '</b><small>' + esc(names) + '</small>' + (bad ? '<small class="warn">' + bad + '</small>' : '') + '</span>' +
          '<button class="x" data-act="cmp-up" aria-label="Move up"' + (i ? '' : ' disabled') + '>↑</button><button class="x bad" data-act="cmp-del" aria-label="Remove comparison">✕</button></div>';
      }).join('') || '<p class="muted">None yet.</p>') + (list.some(problemWith) ? '<button class="btn ghost" data-act="cmp-clean">Remove all with problems</button>' : '') + '</section>' +
      '<section><h3>Add a comparison</h3><label>Title (optional)<input id="cmp-title" maxlength="80" placeholder="Tecno versus Infinix"></label>' + picks + '<button class="btn" data-act="cmp-add">+ Add comparison</button></section>' +
      '<section><h3>Comparison limit</h3><label>Most devices a visitor can compare at once<select id="cmp-limit">' + [2, 3, 4, 5, 6].map(function (n) { return '<option' + (n === limit ? ' selected' : '') + '>' + n + '</option>'; }).join('') + '</select></label><button class="btn" data-act="cmp-limit">Save limit</button></section>' +
      '<section><h3>Comparison statistics</h3><p class="muted">Not available. Counting visits needs an analytics service, which is not connected yet.</p></section>';
  }
  async function changeCompare(message, change) {
    await load();
    var admin = clone(S.admin);
    if (change(admin) === false) return render();
    await commit('Admin: ' + message, [{ path: ADMIN, text: json(admin) }]);
    await load(); render(); toast('Saved. The site updates in 1–2 minutes.');
  }
  function compareAction(a, b) {
    if (a === 'cmp-add') {
      var picked = $$('.cmp-pick').map(function (x) { return x.value; }).filter(Boolean), title = $('#cmp-title').value.trim();
      return changeCompare('add comparison', function (admin) {
        if (picked.length < 2) throw new Error('Choose at least two devices.');
        if (picked.some(function (s, i) { return picked.indexOf(s) !== i; })) throw new Error('Each device can only appear once.');
        if (picked.some(function (s) { return !S.devices[s]; })) throw new Error('A chosen device no longer exists.');
        if (picked.some(function (s) { return S.devices[s].category !== S.devices[picked[0]].category; })) throw new Error('Choose devices from the same category.');
        var key = picked.slice().sort().join(',');
        if (admin.comparisons.some(function (c) { return c.devices.slice().sort().join(',') === key; })) throw new Error('This comparison already exists.');
        admin.comparisons.push(title ? { title: title, devices: picked } : { devices: picked });
      });
    }
    if (a === 'cmp-limit') { var n = +$('#cmp-limit').value; return changeCompare('comparison limit ' + n, function (admin) { admin.compareLimit = n; }); }
    if (a === 'cmp-clean') return changeCompare('remove invalid comparisons', function (admin) { if (!confirm('Remove every comparison that has a problem?')) return false; admin.comparisons = admin.comparisons.filter(function (c) { return !problemWith(c); }); });
    var i = +b.closest('[data-i]').dataset.i, seen = JSON.stringify(S.admin.comparisons[i]);
    return changeCompare(a === 'cmp-up' ? 'reorder comparisons' : 'remove comparison', function (admin) {
      if (JSON.stringify(admin.comparisons[i]) !== seen) throw new Error('The list changed. Please try again.');
      if (a === 'cmp-del') { if (!confirm('Remove this comparison?')) return false; admin.comparisons.splice(i, 1); }
      else admin.comparisons.splice(i - 1, 0, admin.comparisons.splice(i, 1)[0]);
    });
  }

  /* ---------- media library ---------- */
  function mediaList() {
    var users = {};
    var use = function (src, who) { var p = repoPath(src); if (p) (users[p] = users[p] || []).push(who); };
    Object.keys(S.devices).forEach(function (s) { var d = S.devices[s]; photosOf(d).forEach(function (p) { use(p.src, d.name); }); if (d.image && d.images) use(d.image, d.name); });
    Object.keys(S.admin.brands).forEach(function (k) { var m = S.admin.brands[k]; if (m.logo) use(m.logo, (m.name || k) + ' logo'); });
    [S.admin.homepage, S.admin.homepageDraft].forEach(function (h) { if (h && h.banner) use(h.banner, 'Home page banner'); });
    if (S.admin.appearance.logo) use(S.admin.appearance.logo, 'Site logo');
    if (S.admin.appearance.favicon) use(S.admin.appearance.favicon, 'Favicon');
    S.pages.pages.forEach(function (p) { if (p.image) use(p.image, 'Page: ' + p.title); });
    return Object.keys(S.files).filter(function (p) { return /^scripts\/images\/[^/]+\.(png|jpe?g|webp|gif)$/i.test(p); }).sort().map(function (p) {
      return { path: p, users: (users[p] || []).filter(function (u, i, a) { return a.indexOf(u) === i; }) };
    });
  }
  function renderMedia() {
    var all = mediaList(), unused = all.filter(function (m) { return !m.users.length; });
    var shown = S.mediaUnused ? unused : all;
    app.innerHTML = '<h2>Media library</h2><section><p class="muted">' + all.length + ' picture(s), ' + unused.length + ' not used. Add device photos in the device editor and logos on the Brands page. Pictures in use cannot be deleted here.</p>' +
      '<label><input id="media-unused" type="checkbox"' + (S.mediaUnused ? ' checked' : '') + '>Show only unused pictures</label>' +
      (unused.length ? '<button class="btn danger" data-act="media-clean">Delete all unused (' + unused.length + ')</button>' : '') + '</section><div class="photos">' +
      (shown.slice(0, S.shown).map(function (m) {
        var name = m.path.split('/').pop();
        return '<div class="photo"><div class="pic"><img loading="lazy" src="' + esc(RAW + S.head + '/' + m.path) + '" alt=""></div><p class="muted wrap">' + esc(name) + '<br>' + (m.users.length ? 'Used by ' + esc(m.users.join(', ')) : '<b>Not used</b>') + '</p>' +
          (m.users.length ? '' : '<button class="x bad" data-act="media-del" data-v="' + esc(m.path) + '">Delete</button>') + '</div>';
      }).join('') || '<p class="muted">No pictures.</p>') + '</div>' + (shown.length > S.shown ? '<button class="btn ghost" data-act="media-more">Show more</button>' : '');
  }
  async function deleteMedia(path) {
    await load();
    if (Object.keys(S.files).filter(function (p) { return p.indexOf(DIR) === 0 && /\.json$/.test(p); }).length !== Object.keys(S.devices).length) throw new Error('A device file is broken, so it is not safe to delete pictures. Fix it first.');
    var paths = mediaList().filter(function (m) { return !m.users.length && (!path || m.path === path); }).map(function (m) { return m.path; });
    if (!paths.length) { render(); throw new Error('Nothing to delete. The picture may now be in use.'); }
    if (!confirm('Delete ' + paths.length + ' unused picture(s)?')) return;
    await commit('Admin: delete ' + paths.length + ' unused picture(s)', [], paths);
    await load(); render(); toast('Deleted.');
  }

  /* ---------- shared helpers for website management ---------- */
  var editing = function () { return ['edit', 'homepage', 'pageedit', 'menus', 'appearance', 'ads', 'support', 'analytics'].indexOf(S.view) >= 0; };
  var UP = function (a, i, j) { var t = a[i]; a[i] = a[j]; a[j] = t; };
  var okUrl = function (u) { return /^(https:\/\/|\/(?![\/\\]))\S*$/i.test(u); };
  var siteUrl = function () { return (S.admin.site.url || 'https://your-site.example').replace(/\/+$/, ''); };
  var stamp = function () { return Date.now().toString(36); };
  var fld = function (id, label, val, extra) { return '<label>' + label + '<input id="' + id + '" value="' + esc(val == null ? '' : val) + '"' + (extra || '') + '></label>'; };
  // Google-style result preview
  function gp(title, url, desc) {
    return '<div class="gp"><div class="gp-u">' + esc(url) + '</div><div class="gp-t">' + esc(String(title).slice(0, 60)) + '</div><div class="gp-d">' + esc(String(desc || 'No description yet. Search engines will pick text from the page.').slice(0, 160)) + '</div></div>';
  }
  // One line per paragraph. "## " starts a heading, "- " a list item, [text](https://…) a link. Same rules as src/lib/richtext.ts.
  function richText(src) {
    var inline = function (t) { return esc(t).replace(/\[([^\]]+)\]\(((?:https:\/\/|\/(?![\/\\]))[^\s)]*)\)/g, function (m, label, url) { return '<a href="' + url + '" rel="nofollow noopener">' + label + '</a>'; }); };
    var out = [], list = null;
    String(src || '').replace(/\r/g, '').split('\n').forEach(function (line) {
      if (/^- /.test(line)) { if (!list) { list = []; out.push(list); } list.push(inline(line.slice(2))); return; }
      list = null;
      if (/^## /.test(line)) out.push('<h2>' + inline(line.slice(3)) + '</h2>');
      else if (line.trim()) out.push('<p>' + inline(line) + '</p>');
    });
    return out.map(function (x) { return Array.isArray(x) ? '<ul>' + x.map(function (i) { return '<li>' + i + '</li>'; }).join('') + '</ul>' : x; }).join('');
  }
  function listRow(r) { return '<div class="brow lrow"><input class="l-a" maxlength="40" placeholder="Text" value="' + esc(r.a) + '"><input class="l-b" placeholder="https://… or /page" value="' + esc(r.b) + '"><button class="x bad" data-act="lr-del" aria-label="Remove">✕</button></div>'; }
  var listBox = function (id, title, hint, rows) { return '<section><h3>' + title + '</h3><p class="muted">' + hint + '</p><div id="' + id + '">' + rows.map(listRow).join('') + '</div><button class="btn ghost" data-act="lr-add" data-v="' + id + '">+ Add</button></section>'; };
  function readList(id, httpsOnly, max) {
    var rows = $$('#' + id + ' .lrow').map(function (r) { return { a: $('.l-a', r).value.trim(), b: $('.l-b', r).value.trim() }; }).filter(function (r) { return r.a || r.b; });
    if (rows.length > max) throw new Error('At most ' + max + ' links.');
    rows.forEach(function (r) {
      if (!r.a) throw new Error('Every link needs text.');
      if (httpsOnly ? !/^https:\/\/\S+$/i.test(r.b) : !okUrl(r.b)) throw new Error('"' + r.a + '": the address must start with ' + (httpsOnly ? 'https://' : 'https:// or /'));
    });
    return rows;
  }

  /* ---------- homepage ---------- */
  var SECTIONS = { featured: 'Featured devices', brands: 'Featured brands', latest: 'Latest devices', recommended: 'Recommended comparisons', popular: 'Popular comparisons (automatic)' };
  function homeData(src) {
    var d = Object.assign({ title: '', intro: '', banner: '', ctaLabel: '', ctaUrl: '', latestCount: 60, seoTitle: '', seoDescription: '' }, clone(src || {}));
    var list = (d.sections || []).filter(function (x) { return SECTIONS[x.id]; });
    Object.keys(SECTIONS).forEach(function (id) { if (!list.some(function (x) { return x.id === id; })) list.push({ id: id, on: true }); });
    d.sections = list; return d;
  }
  function renderHomepage() {
    if (!S.hp) S.hp = { d: homeData(S.admin.homepageDraft || S.admin.homepage), draft: !!S.admin.homepageDraft, dropBanner: false };
    var d = S.hp.d, tag = S.admin.site.tagline || 'Compare phones, laptops & tablets';
    app.innerHTML = '<h2>Homepage</h2>' + (S.hp.draft ? '<p class="alert">You have a saved draft. Visitors still see the published version until you publish.</p>' : '<p class="muted">Changes go live only when you press Publish changes. Save draft keeps them private.</p>') +
      '<section><h3>Top of the page</h3>' + fld('hp-title', 'Heading (empty uses the tagline)', d.title, ' maxlength="90" placeholder="' + esc(tag) + '"') +
      '<label>Introduction<textarea id="hp-intro" rows="2" maxlength="300">' + esc(d.intro) + '</textarea></label>' +
      fld('hp-cta', 'Button text (optional)', d.ctaLabel, ' maxlength="30"') + fld('hp-url', 'Button link: https://… or /compare', d.ctaUrl) +
      (d.banner && !S.hp.dropBanner ? '<p><img class="logo-img" src="' + esc(imgUrl(d.banner)) + '" alt="Banner"></p><label><input id="hp-nob" type="checkbox">Remove this banner</label>' : '') +
      '<label>' + (d.banner ? 'Replace banner picture' : 'Banner picture (optional)') + '<input id="hp-banner" type="file" accept="image/*"></label></section>' +
      '<section><h3>Sections</h3><p class="muted">Turn sections on or off and move them. A section with nothing to show stays empty.</p>' +
      d.sections.map(function (s, i) {
        return '<div class="row"><label><input type="checkbox" class="hp-on" data-id="' + s.id + '"' + (s.on ? ' checked' : '') + ' aria-label="Show ' + esc(SECTIONS[s.id]) + '"></label><span class="t"><b>' + esc(SECTIONS[s.id]) + '</b></span>' +
          '<button class="x" data-act="hp-up" data-i="' + i + '" aria-label="Move up"' + (i ? '' : ' disabled') + '>↑</button><button class="x" data-act="hp-down" data-i="' + i + '" aria-label="Move down"' + (i < d.sections.length - 1 ? '' : ' disabled') + '>↓</button></div>';
      }).join('') + fld('hp-count', 'How many latest devices to show (6 to 120)', d.latestCount, ' type="number" min="6" max="120"') +
      '<p class="muted">Featured devices and brands are chosen on the Devices and Brands pages.</p></section>' +
      '<section><h3>Search engines (home page)</h3>' + fld('hp-st', 'Page title', d.seoTitle, ' maxlength="70"') + '<label>Description<textarea id="hp-sd" rows="2" maxlength="200">' + esc(d.seoDescription) + '</textarea></label></section>' +
      '<section><h3>Preview</h3><div id="hp-prev"></div><p class="muted">A simplified preview of the text, button and section order. Check the real page after publishing.</p></section>' +
      '<div class="actions"><button class="btn" data-act="hp-save" data-v="publish">Publish changes</button><button class="btn ghost" data-act="hp-save" data-v="draft">Save draft</button>' + (S.hp.draft ? '<button class="btn danger" data-act="hp-discard">Discard draft</button>' : '') + '</div>';
    drawHomePreview();
  }
  function collectHome() {
    if (!$('#hp-title')) return;
    var d = S.hp.d, v = function (id) { return $('#' + id).value.trim(); };
    d.title = v('hp-title'); d.intro = v('hp-intro'); d.ctaLabel = v('hp-cta'); d.ctaUrl = v('hp-url'); d.latestCount = v('hp-count'); d.seoTitle = v('hp-st'); d.seoDescription = v('hp-sd');
    $$('.hp-on').forEach(function (c) { d.sections.forEach(function (s) { if (s.id === c.dataset.id) s.on = c.checked; }); });
    if ($('#hp-nob')) S.hp.dropBanner = $('#hp-nob').checked;
  }
  function drawHomePreview() {
    collectHome();
    var d = S.hp.d, box = $('#hp-prev'); if (!box) return;
    box.innerHTML = '<div class="pv"><h1>' + esc(d.title || S.admin.site.tagline || 'Compare phones, laptops & tablets') + '</h1>' + (d.intro ? '<p>' + esc(d.intro) + '</p>' : '') +
      (d.ctaLabel && okUrl(d.ctaUrl) ? '<span class="btn">' + esc(d.ctaLabel) + '</span>' : '') + (d.banner && !S.hp.dropBanner ? '<p class="muted">Banner picture is shown beside the heading.</p>' : '') +
      '<ol>' + d.sections.filter(function (s) { return s.on; }).map(function (s) { return '<li>' + esc(SECTIONS[s.id]) + '</li>'; }).join('') + '</ol></div>' + gp(d.seoTitle || (S.admin.site.namePlain || 'Spec') + (S.admin.site.nameAccent || 'Grid') + ' · ' + (S.admin.site.tagline || ''), siteUrl() + '/', d.seoDescription || S.admin.site.description || '');
  }
  async function saveHome(publish) {
    collectHome();
    var d = clone(S.hp.d), file = $('#hp-banner').files[0];
    if (d.ctaUrl && !d.ctaLabel) throw new Error('Add the button text.');
    if (d.ctaLabel && !okUrl(d.ctaUrl)) throw new Error('The button link must start with https:// or /');
    d.latestCount = Math.round(Number(d.latestCount));
    if (!(d.latestCount >= 6 && d.latestCount <= 120)) throw new Error('Latest devices must be between 6 and 120.');
    var data = file ? (await resizeImage(file).catch(function () { throw new Error('That picture could not be read. Use JPG or PNG.'); })).base64 : null;
    await load();
    var admin = clone(S.admin), files = [], before = [S.admin.homepage.banner, (S.admin.homepageDraft || {}).banner];
    if (S.hp.dropBanner) d.banner = '';
    if (data) { var name = 'banner--' + stamp() + '.jpg'; files.push({ path: 'scripts/images/' + name, base64: data }); d.banner = '/img/devices/' + name; }
    ['title', 'intro', 'ctaLabel', 'ctaUrl', 'seoTitle', 'seoDescription', 'banner'].forEach(function (k) { if (!d[k]) delete d[k]; });
    if (publish) { admin.homepage = d; delete admin.homepageDraft; } else admin.homepageDraft = d;
    var keep = [admin.homepage.banner, (admin.homepageDraft || {}).banner];
    var deletes = before.filter(function (x) { return x && keep.indexOf(x) < 0; }).map(repoPath).filter(Boolean);
    files.push({ path: ADMIN, text: json(admin) });
    await commit('Admin: homepage ' + (publish ? 'published' : 'draft'), files, deletes);
    S.hp = null; S.dirty = false; await load(); render(); toast(publish ? 'Published. The site updates in 1–2 minutes.' : 'Draft saved. Visitors do not see it yet.');
  }
  async function discardHome() {
    await load();
    if (!confirm('Discard the saved draft?')) return;
    var admin = clone(S.admin), b = (admin.homepageDraft || {}).banner; delete admin.homepageDraft;
    var deletes = b && b !== admin.homepage.banner ? [repoPath(b)] : [];
    await commit('Admin: discard homepage draft', [{ path: ADMIN, text: json(admin) }], deletes);
    S.hp = null; S.dirty = false; await load(); render(); toast('Draft discarded.');
  }

  /* ---------- pages ---------- */
  var TEMPLATES = { 'about-us': 'About Us', 'contact-us': 'Contact Us', 'privacy-policy': 'Privacy Policy', 'terms-and-conditions': 'Terms and Conditions', 'faq': 'Frequently Asked Questions' };
  function renderPages() {
    var list = S.pages.pages;
    app.innerHTML = '<h2>Pages</h2><p class="muted">Pages open at /p/their-address. Published pages are linked in the website footer.</p><section><h3>Your pages</h3>' +
      (list.map(function (p) { return '<div class="row"><button class="open" data-act="pg-open" data-slug="' + esc(p.slug) + '"><span class="t"><b>' + esc(p.title) + '</b><small>/p/' + esc(p.slug) + '</small></span><span class="badge ' + (p.status === 'published' ? 'live' : 'hidden-b') + '">' + (p.status === 'published' ? 'published' : 'draft') + '</span></button></div>'; }).join('') || '<p class="muted">No pages yet.</p>') +
      '</section><section><h3>Add a page</h3><div class="actions"><button class="btn" data-act="pg-new" data-v="">+ Blank page</button>' +
      Object.keys(TEMPLATES).map(function (k) { return '<button class="btn ghost" data-act="pg-new" data-v="' + k + '">' + (list.some(function (p) { return p.slug === k; }) ? 'Open ' : '+ ') + esc(TEMPLATES[k]) + '</button>'; }).join('') + '</div></section>';
  }
  function openPage(slug, template) {
    var d = slug ? clone(S.pages.pages.filter(function (p) { return p.slug === slug; })[0]) : { slug: template || '', title: template ? TEMPLATES[template] : '', body: '', description: '', image: '', status: 'draft' };
    if (!d) return toast('That page no longer exists.', true);
    S.pg = { orig: slug || '', d: d, dropImage: false }; S.view = 'pageedit'; S.dirty = false; render(); window.scrollTo(0, 0);
  }
  function renderPageEdit() {
    var d = S.pg.d, isNew = !S.pg.orig;
    app.innerHTML = '<p><button class="link" data-act="pg-back">← All pages</button></p><h2>' + (isNew ? 'New page' : esc(d.title)) + '</h2><section>' + fld('pg-title', 'Title', d.title, ' maxlength="90"') +
      fld('pg-slug', 'Address: letters, numbers and dashes. The page opens at /p/…', d.slug, ' maxlength="60"') +
      '<label>Text<textarea id="pg-body" rows="14" maxlength="20000">' + esc(d.body) + '</textarea></label><p class="muted">Each line is a paragraph. Start a line with <b>## </b> for a heading or <b>- </b> for a list item. Links: [text](https://example.com)</p>' +
      fld('pg-desc', 'Description for search engines (optional)', d.description, ' maxlength="200"') +
      (d.image && !S.pg.dropImage ? '<p><img class="logo-img" src="' + esc(imgUrl(d.image)) + '" alt=""></p><label><input id="pg-noimg" type="checkbox">Remove this picture</label>' : '') +
      '<label>' + (d.image ? 'Replace picture' : 'Picture (optional)') + '<input id="pg-image" type="file" accept="image/*"></label></section>' +
      '<section><h3>Preview</h3><div id="pg-prev" class="pv prose"></div></section>' +
      '<div class="actions"><button class="btn" data-act="pg-save" data-v="published">' + (d.status === 'published' ? 'Save changes' : 'Publish') + '</button><button class="btn ghost" data-act="pg-save" data-v="draft">' + (d.status === 'published' ? 'Unpublish (save as draft)' : 'Save draft') + '</button>' + (isNew ? '' : '<button class="btn danger" data-act="pg-del">Delete page</button>') + '</div>';
    drawPagePreview();
  }
  function collectPage() {
    if (!$('#pg-title')) return;
    var d = S.pg.d, v = function (id) { return $('#' + id).value.trim(); };
    d.title = v('pg-title'); d.slug = v('pg-slug').toLowerCase(); d.body = $('#pg-body').value; d.description = v('pg-desc');
    if ($('#pg-noimg')) S.pg.dropImage = $('#pg-noimg').checked;
  }
  function drawPagePreview() { collectPage(); var b = $('#pg-prev'); if (b) b.innerHTML = '<h1>' + esc(S.pg.d.title || 'Title') + '</h1>' + richText(S.pg.d.body); }
  async function savePage(status) {
    collectPage();
    var d = clone(S.pg.d), orig = S.pg.orig, file = $('#pg-image').files[0];
    if (!d.title) throw new Error('Enter a title.');
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(d.slug)) throw new Error('The address can only use lowercase letters, numbers and single dashes.');
    if (status === 'published' && !d.body.trim()) throw new Error('Write some text before publishing.');
    var data = file ? (await resizeImage(file).catch(function () { throw new Error('That picture could not be read. Use JPG or PNG.'); })).base64 : null;
    await load();
    var pages = clone(S.pages), at = orig ? pages.pages.map(function (p) { return p.slug; }).indexOf(orig) : -1;
    if (orig && at < 0) throw new Error('This page no longer exists.');
    if (pages.pages.some(function (p, i) { return p.slug === d.slug && i !== at; })) throw new Error('Another page already uses that address.');
    var files = [], oldImage = at >= 0 ? pages.pages[at].image : '';
    if (S.pg.dropImage) d.image = '';
    if (data) { var name = 'page--' + stamp() + '.jpg'; files.push({ path: 'scripts/images/' + name, base64: data }); d.image = '/img/devices/' + name; }
    if (!d.image) delete d.image; if (!d.description) delete d.description;
    d.status = status; d.updated = today();
    if (at >= 0) pages.pages[at] = d; else pages.pages.push(d);
    var deletes = oldImage && oldImage !== d.image ? [repoPath(oldImage)] : [];
    files.push({ path: PAGES, text: json(pages) });
    await commit('Admin: page ' + d.title + (status === 'published' ? ' published' : ' draft'), files, deletes);
    S.pg = null; S.dirty = false; S.view = 'pages'; await load(); render(); toast(status === 'published' ? 'Published. The site updates in 1–2 minutes.' : 'Saved as draft.');
  }
  async function deletePage() {
    var orig = S.pg.orig; await load();
    var pages = clone(S.pages), at = pages.pages.map(function (p) { return p.slug; }).indexOf(orig);
    if (at < 0) throw new Error('This page no longer exists.');
    if (!confirm('Delete the page "' + pages.pages[at].title + '"?')) return;
    var img = pages.pages[at].image; pages.pages.splice(at, 1);
    await commit('Admin: delete page ' + orig, [{ path: PAGES, text: json(pages) }], img ? [repoPath(img)] : []);
    S.pg = null; S.dirty = false; S.view = 'pages'; await load(); render(); toast('Page deleted.');
  }

  /* ---------- menus and footer ---------- */
  function renderMenus() {
    var rows = function (l) { return l.map(function (x) { return { a: x.label, b: x.href }; }); };
    app.innerHTML = '<h2>Menus &amp; footer</h2>' + listBox('m-head', 'Extra links in the top menu', 'Added after Phones, Laptops, Tablets and Compare. Up to 8.', rows(S.admin.navLinks)) +
      listBox('m-foot', 'Extra links in the footer', 'Shown with your published pages. Up to 10.', rows(S.admin.footerLinks)) + '<div class="actions"><button class="btn" data-act="menus-save">Save menus</button></div>';
  }
  async function saveMenus() {
    var head = readList('m-head', false, 8), foot = readList('m-foot', false, 10), map = function (l) { return l.map(function (r) { return { label: r.a, href: r.b }; }); };
    await load(); var admin = clone(S.admin); admin.navLinks = map(head); admin.footerLinks = map(foot);
    await commit('Admin: menus', [{ path: ADMIN, text: json(admin) }]);
    S.dirty = false; await load(); render(); toast('Saved. The site updates in 1–2 minutes.');
  }

  /* ---------- appearance ---------- */
  function renderAppearance() {
    var a = S.admin.appearance;
    app.innerHTML = '<h2>Appearance</h2><section><h3>Colour</h3><label>Accent colour (buttons, links, highlights)<input id="ap-color" type="color" value="' + esc(a.accent || '#ff7a3d') + '"></label><label><input id="ap-default" type="checkbox"' + (a.accent ? '' : ' checked') + '>Use the standard SpecGrid colours</label></section>' +
      '<section><h3>Logo and favicon</h3>' + (a.logo ? '<p><img class="logo-img" src="' + esc(imgUrl(a.logo)) + '" alt="Logo"></p><label><input id="ap-nologo" type="checkbox">Remove the logo picture</label>' : '') + '<label>' + (a.logo ? 'Replace logo' : 'Logo picture (replaces the small icon beside the name)') + '<input id="ap-logo" type="file" accept="image/png,image/jpeg,image/webp"></label>' +
      (a.favicon ? '<p><img class="logo-img" style="max-width:48px" src="' + esc(imgUrl(a.favicon)) + '" alt="Favicon"></p><label><input id="ap-nofav" type="checkbox">Remove the favicon</label>' : '') + '<label>' + (a.favicon ? 'Replace favicon' : 'Favicon (small square picture shown in browser tabs)') + '<input id="ap-fav" type="file" accept="image/png,image/jpeg,image/webp"></label></section>' +
      '<section><h3>Footer text</h3><label>Text after the site name<input id="ap-foot" maxlength="140" placeholder="Independent device specifications and comparisons." value="' + esc(a.footerText || '') + '"></label></section>' +
      listBox('ap-social', 'Social media links', 'Shown in the footer. Addresses must start with https://. Up to 8.', (a.social || []).map(function (x) { return { a: x.label, b: x.url }; })) +
      '<p class="muted">Light and dark theme switching and fonts are not editable yet.</p><div class="actions"><button class="btn" data-act="ap-save">Save appearance</button></div>';
  }
  async function saveAppearance() {
    var social = readList('ap-social', true, 8), lf = $('#ap-logo').files[0], ff = $('#ap-fav').files[0];
    var accent = $('#ap-default').checked ? '' : $('#ap-color').value.toLowerCase();
    if (accent && !/^#[0-9a-f]{6}$/.test(accent)) throw new Error('Pick a valid colour.');
    var logoData = lf ? await resizeLogo(lf, 480).catch(function () { throw new Error('The logo could not be read. Use PNG or JPG.'); }) : null;
    var favData = ff ? await resizeLogo(ff, 96).catch(function () { throw new Error('The favicon could not be read. Use PNG or JPG.'); }) : null;
    await load();
    var admin = clone(S.admin), old = S.admin.appearance, ap = { social: social.map(function (r) { return { label: r.a, url: r.b }; }) }, files = [], deletes = [];
    if (accent) ap.accent = accent;
    var footer = $('#ap-foot').value.trim(); if (footer) ap.footerText = footer;
    [['logo', logoData, $('#ap-nologo'), 'logo'], ['favicon', favData, $('#ap-nofav'), 'favicon']].forEach(function (k) {
      var cur = old[k[0]] || '';
      if (k[1]) { var name = k[3] + '--' + stamp() + '.png'; files.push({ path: 'scripts/images/' + name, base64: k[1] }); ap[k[0]] = '/img/devices/' + name; if (cur) deletes.push(repoPath(cur)); }
      else if (k[2] && k[2].checked) { if (cur) deletes.push(repoPath(cur)); }
      else if (cur) ap[k[0]] = cur;
    });
    admin.appearance = ap; files.push({ path: ADMIN, text: json(admin) });
    await commit('Admin: appearance', files, deletes.filter(Boolean));
    S.dirty = false; await load(); render(); toast('Saved. The site updates in 1–2 minutes.');
  }

  /* ---------- SEO overview ---------- */
  function renderSeo() {
    var url = S.admin.site.url, live = Object.keys(S.devices).filter(function (s) { return statusOf(s) === 'live'; });
    var gaps = live.filter(function (s) { return !(S.devices[s].seo || {}).description; });
    app.innerHTML = '<h2>SEO</h2><section><h3>Site address</h3>' + (url ? '<p class="muted">Set to ' + esc(url) + '. The sitemap is at ' + esc(url.replace(/\/+$/, '')) + '/sitemap.xml and robots.txt at /robots.txt. Both update automatically.</p>' : '<p class="alert">The public website address is not set. Add it under Settings &amp; backup, otherwise the sitemap is empty and pages have no canonical address.</p>') + '</section>' +
      '<section><h3>Where to edit</h3><ul class="muted"><li>Home page: Homepage → Search engines</li><li>Devices: the Search engines box in each device</li><li>Brands: the brand description</li><li>Pages: the page description</li></ul><p class="muted">Image alt text, Open Graph images and robots.txt rules are not editable yet. Product data uses only name, brand, image and release date: no prices, availability or ratings are claimed.</p></section>' +
      '<section><h3>Devices without a search description (' + gaps.length + ' of ' + live.length + ')</h3><p class="muted">They still get an automatic description. Tap one to write its own.</p>' +
      (gaps.slice(0, 30).map(function (s) { return '<button class="log" data-act="open" data-slug="' + esc(s) + '"><b>' + esc(S.devices[s].name) + '</b></button>'; }).join('') || '<p class="muted">All set.</p>') + (gaps.length > 30 ? '<p class="muted">…and ' + (gaps.length - 30) + ' more.</p>' : '') + '</section>';
  }

  /* ---------- ads and affiliates ---------- */
  var SLOTS = [['top', 'Top of every page'], ['home-mid', 'Middle of the home page'], ['home-side', 'Home page side']];
  var DEFAULT_NOTE = 'We may earn a commission when you buy through these links. It does not change the price you pay.';
  function renderAds() {
    var site = S.admin.site || {}, slots = site.adSlots || {}, aff = S.admin.affiliates, live = Object.keys(S.devices).filter(function (s) { return statusOf(s) === 'live'; });
    var rows = [], stores = {}, bad = 0;
    Object.keys(aff).forEach(function (s) { if (!S.devices[s]) return; aff[s].forEach(function (l) { rows.push(s); stores[l.store] = (stores[l.store] || 0) + 1; if (!/^https:\/\//i.test(l.url)) bad++; }); });
    var withLinks = live.filter(function (s) { return (aff[s] || []).length; }), without = live.filter(function (s) { return !(aff[s] || []).length; });
    var client = site.adsenseClient || '';
    app.innerHTML = '<h2>Ads &amp; affiliates</h2><section><h3>Google AdSense</h3>' +
      (client ? '<p>Publisher id: <b>' + esc(client) + '</b></p>' : '<p class="muted">Not connected. Ads stay off until AdSense approves the site and you add your publisher id.</p>') +
      SLOTS.map(function (x) { var on = client && slots[x[0]]; return '<div class="row"><span class="t"><b>' + esc(x[1]) + '</b><small>' + (on ? 'Ad unit ' + esc(slots[x[0]]) : client ? 'No ad unit id' : 'Off') + '</small></span><span class="badge ' + (on ? 'live' : 'hidden-b') + '">' + (on ? 'showing' : 'off') + '</span></div>'; }).join('') +
      '<p class="muted">Change the publisher id and ad units under Settings &amp; backup. Earnings and clicks are only visible in your AdSense account. This dashboard has no ad statistics.</p><button class="btn ghost" data-act="tab" data-tab="site">Open settings</button></section>' +
      '<section><h3>Affiliate links</h3><div class="stats"><div><b>' + withLinks.length + '</b>Published devices with links</div><div><b>' + rows.length + '</b>Links in total</div><div><b>' + Object.keys(stores).length + '</b>Stores</div></div>' +
      (bad ? '<p class="alert">' + bad + ' link(s) do not start with https://. Open those devices and fix them.</p>' : '') +
      (Object.keys(stores).sort().map(function (k) { return '<div class="row"><span class="t">' + esc(k) + '</span><span class="muted">' + stores[k] + ' link(s)</span></div>'; }).join('') || '<p class="muted">No links yet. Add them in the Buy links box of each device.</p>') +
      '<p class="muted">Click counts and commissions are not tracked here. Use your affiliate programs\' reports.</p></section>' +
      '<section><h3>Disclosure text</h3><p class="muted">Shown under the Buy buttons on device pages. Keep a clear disclosure. Many affiliate programs and laws require one.</p><label>Text<textarea id="ad-note" rows="2" maxlength="240" placeholder="' + esc(DEFAULT_NOTE) + '">' + esc(S.admin.affiliateNote || '') + '</textarea></label><div class="actions"><button class="btn" data-act="ads-save">Save disclosure</button></div></section>' +
      '<section><h3>Published devices without Buy links (' + without.length + ')</h3>' + (without.slice(0, 30).map(function (s) { return '<button class="log" data-act="open" data-slug="' + esc(s) + '"><b>' + esc(S.devices[s].name) + '</b></button>'; }).join('') || '<p class="muted">None.</p>') + (without.length > 30 ? '<p class="muted">…and ' + (without.length - 30) + ' more.</p>' : '') + '</section>';
  }
  async function saveAds() {
    var t = $('#ad-note').value.trim();
    await load(); var admin = clone(S.admin);
    if (t) admin.affiliateNote = t; else delete admin.affiliateNote;
    await commit('Admin: affiliate disclosure', [{ path: ADMIN, text: json(admin) }]);
    S.dirty = false; await load(); render(); toast('Saved. The site updates in 1–2 minutes.');
  }

  /* ---------- support and contact ---------- */
  var okEmail = function (e) { return /^[^\s@<>"'()\\,;:]+@[^\s@<>"'()\\,;:]+\.[^\s@<>"'()\\,;:]+$/.test(e) && e.length <= 120; };
  function renderSupport() {
    var c = S.admin.contact || {};
    app.innerHTML = '<h2>Support &amp; contact</h2><section><h3>Contact details</h3><p class="muted">Visitors reach you by email. With an address set, the footer gets a Contact link and every device page gets a "Report an error" link that opens their email app with the device name filled in.</p>' +
      fld('sp-email', 'Support email', c.email, ' type="email" maxlength="120" placeholder="support@yourdomain.com"') +
      fld('sp-note', 'Note for visitors, for example reply time (optional)', c.note, ' maxlength="160"') +
      fld('sp-backend', 'Backend address (optional): turns on the contact form and visit counts', (S.admin.backend || {}).url, ' type="url" maxlength="120" placeholder="' + esc(API_DEFAULT) + '"') +
      '<div class="actions"><button class="btn" data-act="support-save">Save</button></div></section>' +
      '<section><h3>Messages</h3>' + (S.admin.backend && S.admin.backend.url ? '<p class="muted">The contact form and error reports on your site go to the Messages inbox.</p>' : '<p class="muted">Without a backend address, visitors use your email. Set up the backend (see docs/backend.md in the repository), then paste its address above to switch on the contact form and the Messages inbox.</p>') + '</section>';
  }
  async function saveSupport() {
    var email = $('#sp-email').value.trim(), note = $('#sp-note').value.trim(), be = $('#sp-backend').value.trim().replace(/\/+$/, '');
    if (email && !okEmail(email)) throw new Error('Enter a valid email address.');
    if (be && !/^https:\/\/[a-z0-9.-]+\.[a-z]{2,}$/i.test(be)) throw new Error('The backend address must look like https://specgrid-api.example.workers.dev');
    await load(); var admin = clone(S.admin), c = {};
    if (email) c.email = email; if (note) c.note = note;
    if (Object.keys(c).length) admin.contact = c; else delete admin.contact;
    if (be) admin.backend = { url: be }; else delete admin.backend;
    await commit('Admin: contact details', [{ path: ADMIN, text: json(admin) }]);
    S.dirty = false; await load(); render(); toast('Saved. The site updates in 1–2 minutes.');
  }

  /* ---------- access and team ---------- */
  function renderAccess() {
    app.innerHTML = '<h2>Access &amp; team</h2><section><h3>Who can use this dashboard</h3><p>Anyone who holds a GitHub token with write access to <b>' + esc(OWNER + '/' + REPO) + '</b>. There are no separate dashboard accounts or roles.</p><div id="acc" class="muted">Checking your access…</div></section>' +
      '<section><h3>Add or remove a team member</h3><ol class="muted"><li>Open the repository on GitHub, then Settings, then Collaborators.</li><li>Invite them with the Write role. They then create their own token (Contents: Read and write) and log in here.</li><li>To remove access, remove them as a collaborator and delete their token.</li></ol><a class="btn ghost" target="_blank" rel="noopener" href="https://github.com/' + esc(OWNER + '/' + REPO) + '/settings/access">Open GitHub collaborators</a></section>' +
      '<section><h3>Who changed what</h3><p class="muted">Every change is saved as a commit, so the Activity log shows what changed and when, under the name of the token holder.</p><button class="btn ghost" data-act="tab" data-tab="history">Open activity log</button></section>' +
      '<section><h3>Not available yet</h3><p class="muted">Different roles such as editor or moderator, per-person permissions, visitor accounts, login history and suspending users need a server and database. Today everyone with write access can change everything.</p></section>';
    gh('').then(function (r) {
      var p = r.permissions || {}, box = $('#acc'); if (!box || S.view !== 'access') return;
      box.innerHTML = 'Your token can: ' + (p.admin ? 'administer' : p.push ? 'write to' : p.pull ? 'only read' : 'not access') + ' the repository.' + (p.push ? '' : ' It cannot save changes. Make a token with Contents: Read and write.');
    }).catch(function () { var box = $('#acc'); if (box) box.textContent = 'Could not check access.'; });
  }

  /* ---------- analytics ---------- */
  function renderAnalytics() {
    var t = (S.admin.analytics || {}).token || '';
    app.innerHTML = '<h2>Analytics</h2><section><h3>Cloudflare Web Analytics (free)</h3><p class="muted">Counts visits and page views without cookies. The numbers are shown in your Cloudflare dashboard, not here. This dashboard cannot read them.</p>' +
      '<ol class="muted"><li>In Cloudflare, open Analytics &amp; Logs, then Web Analytics, then Add a site.</li><li>Choose the manual setup and copy the token. It is a code of 32 letters and numbers.</li><li>Paste it below and save.</li></ol>' +
      fld('an-token', 'Web Analytics token', t, ' maxlength="32" autocomplete="off" placeholder="32 letters and numbers"') +
      '<div class="actions"><button class="btn" data-act="an-save">' + (t ? 'Save token' : 'Connect analytics') + '</button></div>' +
      '<p class="muted">Leave the box empty and save to switch analytics off. If you add analytics, mention it on your Privacy Policy page.</p></section>' +
      '<section><h3>Visits counted by your backend</h3><div id="an-live" class="muted">Loading…</div></section>' +
      '<section><h3>Not available</h3><p class="muted">Countries, devices used, unique visitors and live visitors are not collected. The backend keeps no personal data. Use the Cloudflare dashboard for traffic and AdSense for ad numbers.</p></section>';
    liveStats();
  }
  async function liveStats() {
    var box = $('#an-live'); if (!box) return;
    if (!S.me) { box.textContent = 'The backend is not connected. See Messages for the setup steps.'; return; }
    if (!can('stats')) { box.textContent = 'Your role cannot see visit numbers.'; return; }
    try {
      var s = await api('/api/stats?days=30'); box = $('#an-live'); if (!box || S.view !== 'analytics') return;
      var max = Math.max.apply(null, s.daily.map(function (d) { return d.n; }).concat([1]));
      box.className = '';
      box.innerHTML = '<div class="stats"><div><b>' + (s.totals.view || 0) + '</b>Page views, last ' + s.days + ' days</div><div><b>' + (s.totals.click || 0) + '</b>Buy-button clicks</div></div>' +
        '<h4>Per day</h4>' + (s.daily.slice(-14).map(function (d) { return '<label class="meter">' + esc(d.day) + ' <b>' + d.n + '</b><progress max="' + max + '" value="' + d.n + '"></progress></label>'; }).join('') || '<p class="muted">No visits counted yet.</p>') +
        '<h4>Most viewed pages</h4>' + (s.pages.map(function (p) { return '<div class="row"><span class="t">' + esc(p.key) + '</span><span class="muted">' + p.n + '</span></div>'; }).join('') || '<p class="muted">None yet.</p>') +
        '<h4>Most clicked Buy buttons</h4>' + (s.clicks.map(function (p) { var k = p.key.split('|'); return '<div class="row"><span class="t">' + esc(k[0]) + ' · ' + esc(k[1] || '') + '</span><span class="muted">' + p.n + '</span></div>'; }).join('') || '<p class="muted">None yet.</p>') +
        '<p class="muted">Counts are page views, not people. Visitors who send "Do Not Track" and known bots are not counted. No cookies or IP addresses are stored.</p>';
    } catch (e) { if ($('#an-live')) $('#an-live').textContent = e.message; }
  }
  async function saveAnalytics() {
    var t = $('#an-token').value.trim();
    if (t && !/^[0-9a-f]{32}$/i.test(t)) throw new Error('The token must be 32 letters and numbers, using 0-9 and a-f.');
    await load(); var admin = clone(S.admin);
    if (t) admin.analytics = { token: t.toLowerCase() }; else delete admin.analytics;
    await commit('Admin: analytics ' + (t ? 'connected' : 'off'), [{ path: ADMIN, text: json(admin) }]);
    S.dirty = false; await load(); render(); toast('Saved. The site updates in 1–2 minutes.');
  }

  /* ---------- security centre ---------- */
  var SECRETS = /(ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|sk-[A-Za-z0-9_-]{20,}|AKIA[0-9A-Z]{16}|-----BEGIN [A-Z ]*PRIVATE KEY-----|AIza[0-9A-Za-z_-]{30,})/;
  function renderSecurity() {
    app.innerHTML = '<h2>Security centre</h2><section><h3>Checks</h3><div id="sec" class="muted">Checking…</div></section>' +
      '<section><h3>Protect this dashboard</h3><p class="muted">Anyone can open the dashboard page, but only a person with a valid GitHub token can change anything. For a second lock, use Cloudflare Access (free for up to 50 people) on the admin address. It asks for an email code before the page loads. Set it up in Cloudflare under Zero Trust, then Access.</p></section>' +
      '<section><h3>Token care</h3><ul class="muted"><li>Use a fine-grained token limited to this repository with Contents: Read and write.</li><li>Set an expiry date and replace it before then.</li><li>On a shared phone or computer, log in without Keep me logged in, and press Log out when done.</li><li>If a token leaks, delete it at github.com/settings/tokens straight away.</li></ul></section>' +
      '<section><h3>Not available yet</h3><p class="muted">Login history for the repository, failed-login alerts, blocking IP addresses, forced two-step login and a firewall are not available. GitHub shows its own security log at github.com/settings/security-log. Backend activity (team changes, message deletions) is listed under Team &amp; roles.</p></section>';
    var all = JSON.stringify([S.admin, S.pages, S.prices]) + Object.keys(S.devices).map(function (s) { return JSON.stringify(S.devices[s]); }).join('');
    var aff = S.admin.affiliates, httpLinks = 0;
    Object.keys(aff).forEach(function (s) { aff[s].forEach(function (l) { if (!/^https:\/\//i.test(l.url)) httpLinks++; }); });
    var url = (S.admin.site || {}).url || '', kept = false, leaked = SECRETS.test(all);
    try { kept = !!localStorage.getItem('sg_token'); } catch (e) { }
    var rows = [];
    var add = function (ok, title, detail) { rows.push('<div class="row"><span class="t"><b>' + esc(title) + '</b><small>' + esc(detail) + '</small></span><span class="badge ' + (ok === true ? 'live' : 'hidden-b') + '">' + (ok === true ? 'ok' : ok === null ? 'info' : 'check') + '</span></div>'); };
    add(!leaked, 'No keys or tokens in site data', leaked ? 'Something in your data looks like a secret key. Find it, remove it, then replace the key.' : 'Scanned settings, pages, prices and devices for common key and token patterns. This is a basic scan, not a guarantee.');
    add(httpLinks === 0, 'Affiliate links use https', httpLinks ? httpLinks + ' link(s) are not https://' : 'All Buy links are secure');
    add(/^https:\/\//i.test(url) && !/\/\/[^/]*admin/i.test(url), 'Public site address', url ? url : 'Not set. Add your public address in Settings.');
    add(!kept, 'Login is not kept on this device', kept ? 'Your token is saved in this browser. Log out on shared devices.' : 'Your token is only kept for this tab.');
    add(null, 'Maintenance mode', (S.admin.maintenance || {}).enabled ? 'On. It shows a message to visitors but does not lock the site. It is not a security measure.' : 'Off. It is a visitor message, not a security lock.');
    $('#sec').innerHTML = rows.join('') + '<div id="sec-repo" class="muted">Reading repository settings…</div>';
    gh('').then(function (r) {
      var p = r.permissions || {}, el = $('#sec-repo'); if (!el || S.view !== 'security') return;
      el.outerHTML = '<div class="row"><span class="t"><b>Repository</b><small>' + (r.private ? 'Private. Only invited people can read the code.' : 'Public. Anyone can read the code and the data, so never put secrets in it.') + '</small></span><span class="badge ' + (r.private ? 'live' : 'hidden-b') + '">' + (r.private ? 'private' : 'public') + '</span></div>' +
        '<div class="row"><span class="t"><b>Token power</b><small>' + (p.admin ? 'This token can administer the repository, which is more than this dashboard needs. A token with only Contents: Read and write is safer.' : 'Write access only.') + '</small></span><span class="badge ' + (p.admin ? 'hidden-b' : 'live') + '">' + (p.admin ? 'check' : 'ok') + '</span></div>';
    }).catch(function () { var el = $('#sec-repo'); if (el) el.textContent = 'Could not read repository settings.'; });
  }

  /* ---------- backups and restore ---------- */
  var SLUG = /^[a-z0-9][a-z0-9-]{0,100}$/;
  function renderBackups() {
    var r = S.restore;
    app.innerHTML = '<h2>Backups &amp; restore</h2><section><h3>Download a backup</h3><p class="muted">All devices, settings, prices and pages in one file. Pictures are not inside it. They stay safe in the repository. Save the file somewhere outside this phone as well.</p><button class="btn" data-act="backup">Download backup</button></section>' +
      '<section><h3>Restore from a backup</h3>' + (r ? '<p class="alert">This backup is from ' + esc(r.date || 'an unknown date') + '. Restoring will make the site match it: <b>' + r.add + '</b> device(s) added, <b>' + r.change + '</b> changed, <b>' + r.remove + '</b> removed, plus settings, prices and pages.</p><p class="muted">Everything is saved as one change in the Activity log, so you can still go back through GitHub if needed.</p><div class="actions"><button class="btn danger" data-act="restore-go">Restore now</button><button class="btn ghost" data-act="restore-cancel">Cancel</button></div>' :
        '<p class="muted">Choose a backup file you downloaded from here. You see what will change before anything is saved.</p><input id="restore-file" type="file" accept=".json,application/json">') + '</section>' +
      '<section><h3>Automatic history</h3><p class="muted">Every change made here is a saved version on GitHub, so nothing is lost by accident. There are no scheduled backups yet. They would need a server job. Download a backup before big changes.</p><button class="btn ghost" data-act="tab" data-tab="history">Open activity log</button></section>';
  }
  async function readRestore(file) {
    if (file.size > 25 * 1024 * 1024) throw new Error('That file is too large to be a backup.');
    var b; try { b = JSON.parse(await file.text()); } catch (e) { throw new Error('That file is not a valid backup.'); }
    if (!b || typeof b !== 'object' || !b.devices || typeof b.devices !== 'object' || Array.isArray(b.devices) || !b.admin || typeof b.admin !== 'object' || Array.isArray(b.admin)) throw new Error('That file is not a SpecGrid backup.');
    var slugs = Object.keys(b.devices);
    slugs.forEach(function (s) {
      var d = b.devices[s];
      if (!SLUG.test(s)) throw new Error('Backup contains an invalid device address: ' + s.slice(0, 30));
      if (!d || typeof d.name !== 'string' || !d.name || typeof d.brand !== 'string' || typeof d.category !== 'string') throw new Error('Backup device "' + s + '" is missing a name, brand or category.');
    });
    if (b.pages && (!Array.isArray(b.pages.pages) || b.pages.pages.some(function (p) { return !p || !SLUG.test(String(p.slug)) || typeof p.title !== 'string' || typeof p.body !== 'string'; }))) throw new Error('Backup pages are not valid.');
    if (b.prices && (typeof b.prices !== 'object' || Array.isArray(b.prices))) throw new Error('Backup prices are not valid.');
    ['hidden', 'deleted'].forEach(function (k) { if (b.admin[k] && !Array.isArray(b.admin[k])) throw new Error('Backup settings are not valid.'); });
    await load();
    var add = 0, change = 0, remove = 0;
    slugs.forEach(function (s) { if (!S.devices[s]) add++; else if (json(S.devices[s]) !== json(b.devices[s])) change++; });
    Object.keys(S.devices).forEach(function (s) { if (!b.devices[s]) remove++; });
    S.restore = { data: b, date: b.date, add: add, change: change, remove: remove }; renderBackups();
  }
  async function doRestore() {
    var r = S.restore; if (!r) return;
    if (!confirm('Restore this backup? The site will match it after the rebuild.')) return;
    await load();
    var b = r.data, files = [], deletes = [], admin = clone(b.admin);
    Object.keys(b.devices).forEach(function (s) { files.push({ path: DIR + s + '.json', text: json(b.devices[s]) }); });
    Object.keys(S.devices).forEach(function (s) { if (!b.devices[s]) deletes.push(DIR + s + '.json'); });
    if (!admin.homepageDraft) delete admin.homepageDraft;
    files.push({ path: ADMIN, text: json(admin) });
    if (b.prices) files.push({ path: PRICES, text: json(b.prices) });
    if (b.pages) files.push({ path: PAGES, text: json(b.pages) });
    await commit('Admin: restore backup from ' + (r.date || 'file'), files, deletes);
    S.restore = null; await load(); render(); toast('Backup restored. The site updates in 1–2 minutes.');
  }

  /* ---------- messages (backend) ---------- */
  function backendHelp(what) {
    app.innerHTML = '<h2>' + what + '</h2><section><h3>The backend is not connected</h3><p class="muted">' + what + ' needs the SpecGrid backend: a small Cloudflare Worker with a free D1 database. It is not set up, or this GitHub account is not on the team.</p>' +
      '<ol class="muted"><li>Follow docs/backend.md in the repository to create the database and the Worker.</li><li>If your Worker has another name, paste its address in Support &amp; contact.</li><li>Then press Check again.</li></ol><div class="actions"><button class="btn" data-act="api-retry">Check again</button></div></section>';
  }
  var STATUS_LABEL = { 'new': 'New', read: 'Read', resolved: 'Resolved', spam: 'Spam' };
  async function renderMessages() {
    if (!S.me) await refreshMe();
    if (!S.me) return backendHelp('Messages');
    if (!can('messages')) { app.innerHTML = '<h2>Messages</h2><p class="muted">Your role cannot read messages.</p>'; return; }
    app.innerHTML = '<h2>Messages</h2><p class="muted">Sent from the contact form and the Report an error links on your site.</p><div id="msg-bar" class="actions"></div><div class="bar"><input id="msg-q" type="search" placeholder="Search messages" value="' + esc(S.mf.q) + '" maxlength="60"></div><div id="msg-list" class="muted">Loading…</div>';
    loadMessages();
  }
  async function loadMessages() {
    var list = $('#msg-list'); if (!list || S.view !== 'messages') return;
    try {
      var r = await api('/api/messages?status=' + encodeURIComponent(S.mf.status) + '&q=' + encodeURIComponent(S.mf.q));
      if (S.view !== 'messages' || !$('#msg-list')) return;
      S.msgNew = r.counts['new'] || 0;
      $('#msg-bar').innerHTML = [['', 'All']].concat(Object.keys(STATUS_LABEL).map(function (k) { return [k, STATUS_LABEL[k]]; })).map(function (x) {
        var n = x[0] ? (r.counts[x[0]] || 0) : Object.keys(r.counts).reduce(function (t, k) { return t + r.counts[k]; }, 0);
        return '<button class="btn ' + (S.mf.status === x[0] ? '' : 'ghost') + '" data-act="msg-filter" data-v="' + x[0] + '">' + x[1] + ' (' + n + ')</button>';
      }).join('');
      list.className = '';
      list.innerHTML = r.messages.map(function (m) {
        var from = (m.name ? m.name + ' · ' : '') + m.email, subj = m.subject || (m.kind === 'error' ? 'Error report' : 'Message');
        var dv = m.device && S.devices[m.device] ? '<button class="link" data-act="open" data-slug="' + esc(m.device) + '">' + esc(S.devices[m.device].name) + '</button>' : esc(m.device || '');
        var mail = 'mailto:' + encodeURIComponent(m.email).replace(/%40/g, '@') + '?subject=' + encodeURIComponent('Re: ' + subj);
        return '<details class="msg" data-id="' + m.id + '"' + (m.status === 'new' ? ' open' : '') + '><summary><b>' + esc(subj) + '</b> <span class="badge ' + (m.status === 'new' ? 'live' : 'hidden-b') + '">' + esc(STATUS_LABEL[m.status] || m.status) + '</span><small class="muted"> ' + esc(from) + ' · ' + esc(String(m.created_at).slice(0, 16).replace('T', ' ')) + '</small></summary>' +
          '<p class="pre">' + esc(m.body) + '</p>' + (m.device || m.page ? '<p class="muted">' + (m.kind === 'error' ? 'About: ' : 'Page: ') + dv + (m.page ? ' ' + esc(m.page) : '') + '</p>' : '') +
          '<label>Private note<textarea class="m-note" rows="2" maxlength="500">' + esc(m.note || '') + '</textarea></label>' +
          '<div class="actions"><a class="btn ghost" href="' + esc(mail) + '">Reply by email</a><button class="btn ghost" data-act="msg-note" data-id="' + m.id + '">Save note</button>' +
          ['new', 'read', 'resolved', 'spam'].filter(function (k) { return k !== m.status; }).map(function (k) { return '<button class="btn ghost" data-act="msg-st" data-id="' + m.id + '" data-v="' + k + '">Mark ' + STATUS_LABEL[k].toLowerCase() + '</button>'; }).join('') +
          (can('messages.delete') ? '<button class="btn danger" data-act="msg-del" data-id="' + m.id + '">Delete</button>' : '') + '</div></details>';
      }).join('') || '<p class="muted">No messages.</p>';
    } catch (e) { if ($('#msg-list')) $('#msg-list').textContent = e.message; }
  }
  async function msgSet(id, body) {
    await api('/api/messages/' + encodeURIComponent(id), { method: 'PATCH', body: JSON.stringify(body) });
    toast('Saved.'); await loadMessages();
  }
  async function msgDelete(id) {
    if (!confirm('Delete this message for good?')) return;
    await api('/api/messages/' + encodeURIComponent(id), { method: 'DELETE' });
    toast('Deleted.'); await loadMessages();
  }

  /* ---------- team and roles (backend) ---------- */
  var ROLE_TEXT = { owner: 'Owner: everything, including the team', editor: 'Editor: messages and visit numbers', support: 'Support: messages only' };
  async function renderTeam() {
    if (!S.me) await refreshMe();
    if (!S.me) return backendHelp('Team & roles');
    if (!can('team')) { app.innerHTML = '<h2>Team &amp; roles</h2><p class="muted">You are signed in as <b>' + esc(S.me.login) + '</b> with the role <b>' + esc(S.me.role) + '</b>. Only the owner manages the team.</p>'; return; }
    app.innerHTML = '<h2>Team &amp; roles</h2><section><h3>People</h3><div id="tm" class="muted">Loading…</div></section>' +
      '<section><h3>Add a person</h3><p class="muted">Use their GitHub username. They log in to this dashboard with a GitHub token. For Support and Editor a token with no repository access is enough, so they cannot change your site data.</p>' + fld('tm-login', 'GitHub username', '', ' maxlength="39" autocomplete="off"') +
      '<label>Role<select id="tm-role"><option value="support">' + esc(ROLE_TEXT.support) + '</option><option value="editor">' + esc(ROLE_TEXT.editor) + '</option></select></label><div class="actions"><button class="btn" data-act="team-add">Add person</button></div></section>' +
      '<section><h3>What roles cover</h3><p class="muted">Roles control the backend: messages, visit numbers and the team. They do <b>not</b> limit changes to devices, pages and settings. Anyone whose GitHub token can write to the repository can change those, whatever their role here. Give repository write access only to people you trust with the whole site.</p></section>' +
      '<section><h3>Backend activity</h3><div id="audit" class="muted">Loading…</div></section>';
    try {
      var t = await api('/api/team'); if (S.view !== 'team') return;
      $('#tm').className = '';
      $('#tm').innerHTML = '<div class="row"><span class="t"><b>' + esc(t.owner) + '</b><small>' + esc(ROLE_TEXT.owner) + '</small></span><span class="badge live">owner</span></div>' +
        t.members.map(function (m) { return '<div class="row"><span class="t"><b>' + esc(m.login) + '</b><small>Added by ' + esc(m.added_by || '') + ' · ' + esc(String(m.added_at).slice(0, 10)) + '</small></span><select class="tm-role" aria-label="Role of ' + esc(m.login) + '"><option value="support"' + (m.role === 'support' ? ' selected' : '') + '>Support</option><option value="editor"' + (m.role === 'editor' ? ' selected' : '') + '>Editor</option></select><button class="x" data-act="team-role" data-login="' + esc(m.login) + '">Save</button><button class="x bad" data-act="team-del" data-login="' + esc(m.login) + '" aria-label="Remove ' + esc(m.login) + '">✕</button></div>'; }).join('');
      var au = await api('/api/audit'); if (S.view !== 'team') return;
      $('#audit').className = ''; $('#audit').innerHTML = au.entries.map(function (e) { return '<div class="row"><span class="t"><b>' + esc(e.action) + '</b><small>' + esc(e.actor) + ' · ' + esc(String(e.at).slice(0, 16).replace('T', ' ')) + ' · ' + esc(e.detail || '') + '</small></span></div>'; }).join('') || 'Nothing yet.';
    } catch (e) { if ($('#tm')) $('#tm').textContent = e.message; }
  }
  async function teamSet(login, role) { await api('/api/team/' + encodeURIComponent(login), { method: 'PUT', body: JSON.stringify({ role: role }) }); toast('Saved.'); renderTeam(); }
  async function teamAdd() {
    var login = $('#tm-login').value.trim().replace(/^@/, '');
    if (!/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/.test(login)) throw new Error('Enter a GitHub username, like mathewschilongo099.');
    await teamSet(login, $('#tm-role').value);
  }
  async function teamDel(login) {
    if (!confirm('Remove ' + login + ' from the team?')) return;
    await api('/api/team/' + encodeURIComponent(login), { method: 'DELETE' }); toast('Removed.'); renderTeam();
  }

  /* ---------- CSV import ---------- */
  function parseCsv(text) {
    var rows = [], row = [], cell = '', quoted = false;
    text = text.replace(/^﻿/, '');
    for (var i = 0; i < text.length; i++) {
      var ch = text[i];
      if (quoted) { if (ch !== '"') cell += ch; else if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false; }
      else if (ch === '"') quoted = true;
      else if (ch === ',') { row.push(cell); cell = ''; }
      else if (ch === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
      else if (ch !== '\r') cell += ch;
    }
    if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
    return rows.filter(function (r) { return r.some(function (c) { return c.trim(); }); });
  }
  async function importCsv(file) {
    var rows = parseCsv(await file.text());
    var head = (rows.shift() || []).map(function (h) { return h.trim().toLowerCase(); });
    var col = function (r, n) { var at = head.indexOf(n); return at < 0 ? '' : String(r[at] || '').trim().replace(/^'(?=[=+\-@])/, ''); };
    var need = ['name', 'brand', 'category', 'released'].filter(function (n) { return head.indexOf(n) < 0; });
    if (need.length) throw new Error('The file needs these columns: ' + need.join(', '));
    if (rows.length > 200) throw new Error('Import at most 200 devices at a time.');
    await load();
    var files = [], skipped = [], prices = clone(S.prices), admin = clone(S.admin), added = {};
    rows.forEach(function (r, i) {
      var name = col(r, 'name'), brand = col(r, 'brand'), cat = col(r, 'category').toLowerCase(), rel = col(r, 'released'), price = col(r, 'priceusd'), slug = slugify(name);
      var why = !slug || !brand ? 'name or brand missing' : !CATS[cat] ? 'unknown category' : !/^\d{4}(-(0[1-9]|1[0-2])(-(0[1-9]|[12]\d|3[01]))?)?$/.test(rel) ? 'released must be like 2025-09' :
        price && !(Number(price) >= 0) ? 'bad price' : S.devices[slug] || added[slug] ? 'already exists' : '';
      if (why) return skipped.push('Row ' + (i + 2) + ': ' + why);
      var d = { name: name, brand: brand, category: cat, released: rel, draft: true, source: 'manual', updated: today(), metrics: {}, specs: {} };
      if (price) { d.metrics.priceUSD = Number(price); prices[slug] = { usd: Number(price), note: 'Imported', source: 'admin' }; }
      added[slug] = true; admin.deleted = without(admin.deleted, slug); admin.hidden = without(admin.hidden, slug);
      files.push({ path: DIR + slug + '.json', text: json(d) });
    });
    var report = skipped.slice(0, 8).join('\n') + (skipped.length > 8 ? '\n…and ' + (skipped.length - 8) + ' more' : '');
    if (!files.length) throw new Error('Nothing to import. ' + report);
    var n = files.length;
    if (!confirm('Import ' + n + ' device(s) as hidden drafts?' + (skipped.length ? '\n\nSkipped ' + skipped.length + ':\n' + report : ''))) return;
    files.push({ path: PRICES, text: json(prices) }, { path: ADMIN, text: json(admin) });
    await commit('Admin: import ' + n + ' devices', files);
    await load(); render(); toast('Imported ' + n + ' device(s). Find them under "new, to review".');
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
      '<div class="bar"><label><input id="all" type="checkbox">Select all shown</label><span class="muted" id="found"></span><button class="btn ghost" data-act="csv">Export CSV</button></div><details><summary>Import devices from CSV</summary><p class="muted">Columns: name, brand, category (' + esc(Object.keys(CATS).join(', ')) + '), released, priceUSD (optional). Existing devices are skipped. New ones stay hidden until you publish them.</p><input id="csv-file" type="file" accept=".csv,text/csv"></details><div id="rows"></div>';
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
      '<section><h3>Photos (' + c.photos.length + ')</h3><p class="muted">Upload multiple photos at once or add more in another batch. There is no fixed photo-count limit. The first photo is the main image; reorder photos with the arrows and choose a label for each view.</p><div class="photos">' +
      c.photos.map(function (p, i) {
        return '<div class="photo' + (i ? '' : ' main') + '" data-i="' + i + '"><div class="pic"><img src="' + esc(p.dataUrl || imgUrl(p.src)) + '" alt=""></div><select class="pl" aria-label="Photo name"><option value="">' + (i ? 'No name' : 'Main photo') + '</option>' +
          LABELS.concat(p.label && LABELS.indexOf(p.label) < 0 ? [p.label] : []).map(function (l) { return '<option' + (p.label === l ? ' selected' : '') + '>' + esc(l) + '</option>'; }).join('') + '</select>' +
          '<div class="btns"><button class="x" data-act="ph-left" aria-label="Move earlier"' + (i ? '' : ' disabled') + '>←</button><button class="x" data-act="ph-right" aria-label="Move later"' + (i < c.photos.length - 1 ? '' : ' disabled') + '>→</button><button class="x" data-act="ph-main" aria-label="Make main photo"' + (i ? '' : ' disabled') + '>★</button><button class="x bad" data-act="ph-del" aria-label="Remove photo">✕</button></div></div>';
      }).join('') + '</div><label>Add more photos (select multiple files)<input id="f-files" type="file" accept="image/*" multiple></label></section>' +
      '<section><h3>Basics</h3>' + input('f-name', 'Name (include the brand)', d.name) + input('f-brand', 'Brand', d.brand, ' list="brands-list"') + '<datalist id="brands-list">' + brandList().map(function (b) { return '<option value="' + esc(b) + '"></option>'; }).join('') + '</datalist>' +
      '<label>Category<select id="f-cat">' + Object.keys(CATS).map(function (k) { return '<option value="' + k + '"' + (d.category === k ? ' selected' : '') + '>' + CATS[k] + '</option>'; }).join('') + '</select></label>' +
      input('f-rel', 'Released (2025 or 2025-09)', d.released) +
      '<label>Label shown on the site<select id="f-status">' + Object.keys(STATUSES).map(function (k) { return '<option value="' + k + '"' + ((d.status || '') === k ? ' selected' : '') + '>' + STATUSES[k] + '</option>'; }).join('') + '</select></label>' +
      '<label><input id="f-featured" type="checkbox"' + (d.featured ? ' checked' : '') + '>Featured on the home page</label></section>' +
      '<section><h3>Search engines (SEO)</h3><p class="muted">Optional. Leave empty to use the device name and our summary.</p>' + input('f-seo-t', 'Page title (up to 60 characters)', (d.seo || {}).title, ' maxlength="70"') + '<label>Description (up to 160 characters)<textarea id="f-seo-d" rows="2" maxlength="200">' + esc((d.seo || {}).description || '') + '</textarea></label><div id="seo-prev">' + gp((d.seo || {}).title || d.name + ' · SpecGrid', siteUrl() + '/' + d.category + '/' + (c.slug || '…'), (d.seo || {}).description || (d.analysis && d.analysis.summary) || '') + '</div></section>' +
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
    var st = val('f-seo-t'), sd = val('f-seo-d');
    if (st || sd) { d.seo = {}; if (st) d.seo.title = st; if (sd) d.seo.description = sd; } else delete d.seo;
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
    if (values.url && !/^https:\/\/[^\s/]+\.[^\s/]+/i.test(values.url)) throw new Error('The website address must start with https:// and be a full address.');
    if (values.adsenseClient && !/^ca-pub-\d{10,20}$/.test(values.adsenseClient)) throw new Error('The AdSense publisher id looks like ca-pub-1234567890123456.');
    Object.keys(values.adSlots).forEach(function (k) { if (values.adSlots[k] && !/^\d{6,20}$/.test(values.adSlots[k])) throw new Error('Ad unit ids are numbers, like 1234567890.'); });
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
    download('specgrid-backup-' + today() + '.json', json({ date: today(), devices: S.devices, admin: S.admin, prices: S.prices, pages: S.pages }), 'application/json');
  }

  /* ---------- session ---------- */
  function logout() { S.me = null; S.restricted = false; S.msgNew = 0; token = ''; store('', ''); S.admin = null; S.sel = {}; S.view = 'home'; S.dirty = false; blobs = {}; render(); }
  // Opens the dashboard. A token that can write to the repository gets the full dashboard. Any other token
  // gets only what the backend allows for that person's role, such as the Messages inbox for support staff.
  async function enter() {
    var repoErr = null;
    try {
      var r = await gh('');
      if (r.permissions && !r.permissions.push) repoErr = new Error('This token cannot write to the repository. Give it Contents: Read and write.');
      else { await load(); S.restricted = false; S.view = 'home'; await refreshMe(); return; }
    } catch (e) { repoErr = e; }
    S.me = null; await refreshMe();
    if (!S.me) throw repoErr;
    S.restricted = true; S.view = 'messages'; S.devices = {};
    S.admin = { site: {}, hidden: [], deleted: [], affiliates: {}, brands: {}, categories: [], comparisons: [], homepage: {}, navLinks: [], footerLinks: [], appearance: {}, contact: {}, analytics: {}, affiliateNote: '', maintenance: {}, announcement: {}, backend: {} };
    S.pages = { pages: [] }; S.prices = {};
  }
  async function login() {
    token = ($('#tok').value || '').trim();
    if (!token) return;
    var keep = $('#keep').checked;
    try { await enter(); store(keep ? 'keep' : 'tab', token); render(); }
    catch (e) { logout(); throw e; }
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
      if (editing() && !leave()) return;
      setMenu(false);
      if (a === 'goto') S.f = { q: '', status: v, brand: '', cat: '', sort: 'name' };
      return run(async function () { S.view = a === 'goto' ? 'list' : b.dataset.tab; S.shown = PAGE; S.hp = null; S.pg = null; S.restore = null; S.dirty = false; await load(); render(); window.scrollTo(0, 0); });
    }
    if (a === 'csv') return exportCsv();
    if (a === 'brand-devices') { S.f = { q: '', status: 'all', brand: b.closest('.brand').dataset.b, cat: '', sort: 'name' }; S.view = 'list'; return render(); }
    if (a === 'save-brand') return run(function () { return saveBrand(b.closest('.brand')); });
    if (a === 'hp-up' || a === 'hp-down') { collectHome(); var hi = +b.dataset.i, hj = hi + (a === 'hp-up' ? -1 : 1), hs = S.hp.d.sections; if (hs[hj]) UP(hs, hi, hj); S.dirty = true; return renderHomepage(); }
    if (a === 'hp-save') return run(function () { return saveHome(v === 'publish'); });
    if (a === 'hp-discard') return run(discardHome);
    if (a === 'pg-new') { if (v && S.pages.pages.some(function (p) { return p.slug === v; })) { return openPage(v); } return openPage(null, v); }
    if (a === 'pg-open') return openPage(slug);
    if (a === 'pg-back') { if (leave()) { S.pg = null; S.dirty = false; S.view = 'pages'; render(); } return; }
    if (a === 'pg-save') return run(function () { return savePage(v); });
    if (a === 'pg-del') return run(deletePage);
    if (a === 'lr-add') { $('#' + v).insertAdjacentHTML('beforeend', listRow({ a: '', b: '' })); S.dirty = true; return; }
    if (a === 'lr-del') { b.closest('.lrow').remove(); S.dirty = true; return; }
    if (a === 'menus-save') return run(saveMenus);
    if (a === 'ap-save') return run(saveAppearance);
    if (a === 'ads-save') return run(saveAds);
    if (a === 'an-save') return run(saveAnalytics);
    if (a === 'msg-st') return run(function () { return msgSet(b.dataset.id, { status: v }); });
    if (a === 'msg-note') return run(function () { return msgSet(b.dataset.id, { note: $('.m-note', b.closest('.msg')).value }); });
    if (a === 'msg-del') return run(function () { return msgDelete(b.dataset.id); });
    if (a === 'msg-filter') { S.mf.status = v; return renderMessages(); }
    if (a === 'team-add') return run(teamAdd);
    if (a === 'team-role') return run(function () { return teamSet(b.dataset.login, $('.tm-role', b.closest('.row')).value); });
    if (a === 'team-del') return run(function () { return teamDel(b.dataset.login); });
    if (a === 'api-retry') return run(async function () { await refreshMe(); render(); });
    if (a === 'restore-go') return run(doRestore);
    if (a === 'restore-cancel') { S.restore = null; return renderBackups(); }
    if (a === 'support-save') return run(saveSupport);
    if (a === 'add-brand') return run(addBrand);
    if (a === 'del-brand') return run(function () { return deleteBrand(b.closest('.brand')); });
    if (a === 'save-cat') return run(function () { return saveCategory(b.closest('.category')); });
    if (a === 'del-cat') return run(function () { return deleteCategory(b.closest('.category').dataset.c); });
    if (/^cmp-/.test(a)) return run(function () { return compareAction(a, b); });
    if (a === 'media-del') return run(function () { return deleteMedia(v); });
    if (a === 'media-clean') return run(function () { return deleteMedia(''); });
    if (a === 'media-more') { S.shown += PAGE; return renderMedia(); }
    if (a === 'save-announce') return run(saveAnnounce);
    if (a === 'maint') return run(function () { return saveMaintenance(v === 'on'); });
    if (a === 'reload') return run(async function () { await load(); render(); });
    if (a === 'status') { S.f.status = v; S.shown = PAGE; return render(); }
    if (a === 'more') { S.shown += PAGE; return drawRows(); }
    if (a === 'clear') { S.sel = {}; return drawRows(); }
    if (a === 'bulk') return run(function () { return bulk(v, Object.keys(S.sel)); });
    if (a === 'open') { edit(slug, clone(S.devices[slug]), false); return; }
    if (a === 'new') { if (editing() && !leave()) return; setMenu(false); return edit('', blank(), true); }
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
    if (e.target.id === 'msg-q') { S.mf.q = e.target.value; clearTimeout(S.mt); S.mt = setTimeout(loadMessages, 300); return; }
    if (S.view === 'homepage' && /^hp-/.test(e.target.id)) return drawHomePreview();
    if (S.view === 'pageedit' && /^pg-/.test(e.target.id)) drawPagePreview();
    if (S.view === 'edit' && /^f-seo/.test(e.target.id)) { $('#seo-prev').innerHTML = gp($('#f-seo-t').value || ($('#f-name').value + ' · SpecGrid'), siteUrl() + '/' + $('#f-cat').value + '/' + (S.cur.slug || '…'), $('#f-seo-d').value); }
    if (e.target.id === 'brand-q') { var q = e.target.value.toLowerCase(); $$('.brand').forEach(function (x) { x.hidden = x.dataset.b.toLowerCase().indexOf(q) < 0; }); return; }
    if (e.target.id === 'a-text') { $('#a-prev').textContent = e.target.value || 'Your message appears here.'; return; }
    if (e.target.id === 'q') { S.f.q = e.target.value; S.shown = PAGE; return drawRows(); }
    if (editing() && e.target.type !== 'file') S.dirty = true;
  });
  app.addEventListener('change', function (e) {
    var t = e.target;
    if (t.id === 'brand' || t.id === 'cat' || t.id === 'sort') { S.f[t.id] = t.value; S.shown = PAGE; return drawRows(); }
    if (t.id === 'media-unused') { S.mediaUnused = t.checked; S.shown = PAGE; return renderMedia(); }
    if (t.id === 'restore-file' && t.files.length) { var rf = t.files[0]; t.value = ''; return run(function () { return readRestore(rf); }); }
    if (t.id === 'csv-file' && t.files.length) { var csv = t.files[0]; t.value = ''; return run(function () { return importCsv(csv); }); }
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

  if (token) run(async function () { try { await enter(); } catch (e) { toast(e.message, true); } finally { render(); } }); else render();
})();
