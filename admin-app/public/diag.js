(function () {
  var out = document.getElementById('out');
  var lines = [];
  var say = function (cls, text) {
    lines.push('<span class="' + cls + '">' + String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;') + '</span>');
    out.innerHTML = lines.join('\n');
  };
  async function call(name, url, headers) {
    try {
      var r = await fetch(url, { headers: headers, cache: 'no-store' });
      var body = (await r.text()).slice(0, 300);
      say(r.ok ? 'ok' : 'bad', name + ': HTTP ' + r.status + ' ' + body);
      return r.ok;
    } catch (e) {
      say('bad', name + ': the browser blocked or could not send the request (' + e.message + ').');
      return false;
    }
  }
  document.getElementById('go').addEventListener('click', async function () {
    lines = [];
    var token = document.getElementById('t').value.trim();
    var base = document.getElementById('u').value.trim().replace(/\/+$/, '');
    if (!token) { say('bad', 'Paste your token first.'); return; }
    say('ok', 'This page runs on: ' + location.origin);
    await call('1 GitHub sign-in check', 'https://api.github.com/user', { Authorization: 'Bearer ' + token });
    await call('2 Backend health', base + '/api/health', {});
    await call('3 Backend who-am-I', base + '/api/me', { Authorization: 'Bearer ' + token });
    await call('4 Backend messages', base + '/api/messages?status=new', { Authorization: 'Bearer ' + token });
    say('ok', 'Done. Send a screenshot of this page.');
  });
})();
