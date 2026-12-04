/* Install-readiness check for the demo app. Runs in your own browser, against this site only. */
(function () {
  'use strict';
  var btn = document.getElementById('runcheck'), out = document.getElementById('checks');
  if (!btn || !out) return;
  function row(ok, title, detail) {
    var li = document.createElement('li'); if (!ok) li.className = 'no';
    var m = document.createElement('span'); m.className = 'm'; m.textContent = ok ? '✓' : '!';
    var d = document.createElement('div'); d.textContent = title;
    if (detail) { var s = document.createElement('small'); s.textContent = detail; d.appendChild(s); }
    li.appendChild(m); li.appendChild(d); out.appendChild(li);
  }
  function run() {
    out.textContent = ''; btn.disabled = true;
    var scope = new URL('app/', location.href).href;
    row(!!window.isSecureContext, 'Secure context', window.isSecureContext ? 'Served over HTTPS (or localhost), which installing requires.' : 'This page is not on HTTPS, so browsers will not offer to install.');
    fetch('app/manifest.webmanifest', { cache: 'no-store' }).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }).then(function (m) {
      var sizes = (m.icons || []).map(function (i) { return i.sizes; });
      var mask = (m.icons || []).some(function (i) { return /maskable/.test(i.purpose || ''); });
      row(!!(m.name && m.start_url && m.display === 'standalone'), 'Web app manifest', 'Name "' + m.short_name + '", display ' + m.display + ', start_url ' + m.start_url);
      row(sizes.indexOf('192x192') >= 0 && sizes.indexOf('512x512') >= 0 && mask, 'Icons', (m.icons || []).length + ' icons: 192 px, 512 px' + (mask ? ', maskable' : '') + ', SVG');
    }).catch(function (e) { row(false, 'Web app manifest', 'Could not be read: ' + e.message); }).then(function () {
      if (!('serviceWorker' in navigator)) { row(false, 'Service worker', 'This browser does not support service workers.'); return; }
      return navigator.serviceWorker.getRegistration(scope).then(function (reg) {
        var w = reg && (reg.active || reg.waiting || reg.installing);
        row(!!(reg && reg.active), 'Service worker', w ? 'State: ' + w.state + ', scope ' + new URL(reg.scope).pathname : 'Not registered yet. Let the demo load, then run the check again.');
      });
    }).then(function () {
      if (!('caches' in window)) { row(false, 'Offline copy', 'Cache storage is not available here.'); return; }
      return caches.keys().then(function (keys) {
        var k = keys.filter(function (x) { return x.indexOf('daymark-') === 0; })[0];
        if (!k) { row(false, 'Offline copy', 'Nothing stored yet. Let the demo load, then run the check again.'); return; }
        return caches.open(k).then(function (c) { return c.keys(); }).then(function (reqs) {
          row(reqs.length > 0, 'Offline copy', reqs.length + ' files stored on this device in "' + k + '". Switch on flight mode and reload the demo to see it start.');
        });
      });
    }).catch(function (e) { row(false, 'Check stopped', String(e && e.message || e)); }).then(function () { btn.disabled = false; btn.textContent = 'Run the check again'; });
  }
  btn.addEventListener('click', run);
})();
