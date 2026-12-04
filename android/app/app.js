/* Daymark demo - a small habit tracker. No network calls, no libraries. State lives in localStorage. */
(function () {
  'use strict';
  var VERSION = '1.0.0';
  var KEY = 'daymark.v1';
  var $ = function (id) { return document.getElementById(id); };

  function dayKey(d) { return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
  function daysAgo(n) { var d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() - n); return d; }

  var memory = null; // fallback when storage is blocked (private mode, sandboxed frame)
  function load() {
    try { var raw = localStorage.getItem(KEY); if (raw) return JSON.parse(raw); } catch (e) { if (memory) return memory; }
    return null;
  }
  function save() { memory = state; try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* kept in memory */ } }

  function sample() {
    // Sample habits so the demo is not empty. History is generated on first run and clearly resettable.
    function hist(pattern) { var o = {}; pattern.forEach(function (on, i) { if (on) o[dayKey(daysAgo(i + 1))] = 1; }); return o; }
    return { v: 1, nextId: 4, habits: [
      { id: 1, name: 'Drink water before coffee', days: hist([1, 1, 1, 1, 0, 1]) },
      { id: 2, name: 'Walk 20 minutes', days: hist([1, 1, 0, 1, 1, 0]) },
      { id: 3, name: 'Read 10 pages', days: hist([0, 1, 1, 0, 0, 1]) }
    ] };
  }

  var state = load();
  if (!state || !Array.isArray(state.habits)) { state = sample(); save(); }
  var editing = false;

  function streak(h) {
    var n = 0, i = h.days[dayKey(daysAgo(0))] ? 0 : 1;
    while (h.days[dayKey(daysAgo(i))]) { n++; i++; }
    return n;
  }

  function render() {
    var today = dayKey(daysAgo(0));
    $('date').textContent = new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
    var list = $('list'); list.textContent = '';
    var done = 0;
    state.habits.forEach(function (h) {
      var isDone = !!h.days[today]; if (isDone) done++;
      var li = document.createElement('li'); li.className = 'habit' + (isDone ? ' done' : '');
      var main = document.createElement('div'); main.className = 'h-main';
      var name = document.createElement('div'); name.className = 'h-name'; name.textContent = h.name;
      var meta = document.createElement('div'); meta.className = 'h-meta';
      var week = document.createElement('div'); week.className = 'week'; week.setAttribute('aria-label', 'Last 7 days');
      for (var i = 6; i >= 0; i--) {
        var dot = document.createElement('span');
        dot.className = 'dot' + (h.days[dayKey(daysAgo(i))] ? ' on' : '') + (i === 0 ? ' now' : '');
        week.appendChild(dot);
      }
      var s = streak(h); var st = document.createElement('span');
      st.textContent = s === 0 ? 'No streak yet' : s + '-day streak';
      meta.appendChild(week); meta.appendChild(st); main.appendChild(name); main.appendChild(meta); li.appendChild(main);
      var btn = document.createElement('button'); btn.type = 'button';
      if (editing) {
        btn.className = 'del'; btn.textContent = '×'; btn.setAttribute('aria-label', 'Remove ' + h.name);
        btn.addEventListener('click', function () { state.habits = state.habits.filter(function (x) { return x.id !== h.id; }); save(); render(); });
      } else {
        btn.className = 'check'; btn.setAttribute('aria-pressed', String(isDone));
        btn.setAttribute('aria-label', (isDone ? 'Undo ' : 'Mark done: ') + h.name);
        btn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
        btn.addEventListener('click', function () {
          if (h.days[today]) delete h.days[today]; else h.days[today] = 1;
          save(); render();
          if (navigator.vibrate) { try { navigator.vibrate(12); } catch (e) {} }
        });
      }
      li.appendChild(btn); list.appendChild(li);
    });
    var total = state.habits.length;
    $('count').textContent = done + ' / ' + total;
    $('countsub').textContent = total === 0 ? 'nothing to track yet' : (done === total ? 'all done today' : 'done today');
    $('ringfg').style.strokeDashoffset = String(314.16 * (1 - (total ? done / total : 0)));
    $('empty').hidden = total !== 0;
    $('editbtn').textContent = editing ? 'Done' : 'Edit';
    $('editbtn').setAttribute('aria-pressed', String(editing));
    $('editbtn').hidden = total === 0 && !editing;
  }

  $('addform').addEventListener('submit', function (e) {
    e.preventDefault();
    var name = $('newname').value.replace(/\s+/g, ' ').trim();
    if (!name) return;
    state.habits.push({ id: state.nextId++, name: name.slice(0, 40), days: {} });
    $('newname').value = ''; save(); render();
  });
  $('editbtn').addEventListener('click', function () { editing = !editing; render(); });
  $('resetbtn').addEventListener('click', function () {
    if (!confirm('Reset to the sample habits? Your changes on this device are removed.')) return;
    state = sample(); editing = false; save(); render();
  });

  function net() { $('netpill').hidden = navigator.onLine !== false; }
  window.addEventListener('online', net); window.addEventListener('offline', net); net();
  document.addEventListener('visibilitychange', function () { if (!document.hidden) render(); }); // new day while open

  // Install prompt (Chrome / Edge / Android). Shown only when the browser offers it.
  var deferred = null;
  window.addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); deferred = e; $('installbtn').hidden = false; });
  $('installbtn').addEventListener('click', function () {
    if (!deferred) return; deferred.prompt();
    deferred.userChoice.then(function () { deferred = null; $('installbtn').hidden = true; });
  });
  window.addEventListener('appinstalled', function () { $('installbtn').hidden = true; });

  // Service worker: offline start + the update banner.
  var sw = $('swstate');
  if (location.hostname === 'appassets.androidplatform.net') {
    // Inside the Android wrapper: the web files are bundled in the APK, so it always starts offline.
    sw.textContent = 'Installed app: its files are on this device, so it opens with no connection.';
  } else if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
    var reloading = false;
    navigator.serviceWorker.addEventListener('controllerchange', function () { if (reloading) location.reload(); });
    navigator.serviceWorker.register('sw.js').then(function (reg) {
      function waiting(w) {
        if (!w || !navigator.serviceWorker.controller) return;
        $('updbar').hidden = false;
        $('updbtn').onclick = function () { reloading = true; w.postMessage('skipWaiting'); };
      }
      waiting(reg.waiting);
      reg.addEventListener('updatefound', function () {
        var w = reg.installing; if (!w) return;
        w.addEventListener('statechange', function () { if (w.state === 'installed') waiting(w); });
      });
      return navigator.serviceWorker.ready;
    }).then(function () { sw.textContent = 'Ready to work offline.'; })
      .catch(function () { sw.textContent = 'Offline start is not available in this browser.'; });
  } else {
    sw.textContent = 'Running as a packaged app.';
  }

  $('ver').textContent = 'v' + VERSION;
  render();
})();
