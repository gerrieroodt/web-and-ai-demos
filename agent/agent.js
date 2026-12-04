/* Viewer for the recorded run in run.js. No network calls, no storage, no third-party code. */
(function () {
  var run = window.ORDER_DESK_RUN, root = document.getElementById('run');
  if (!run || !root) return;
  var KIND = {ok: 'OK', 'tool-error': 'Tool error', 'protocol-error': 'Protocol error', none: 'No answer due'};
  var state = {i: 0, filter: 'all', raw: false};

  function esc(s) { return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
  function paint(json) {
    return esc(json).replace(/("(?:\\.|[^"\\])*")(\s*:)?|\b(true|false|null)\b|(-?\d+(?:\.\d+)?)/g,
      function (m, str, colon, word, num) {
        if (str) return colon ? '<span class="k">' + str + '</span>' + colon : '<span class="s">' + str + '</span>';
        if (word) return '<span class="b">' + word + '</span>';
        return '<span class="n">' + num + '</span>';
      });
  }
  function pretty(line) {
    try { return paint(JSON.stringify(JSON.parse(line), null, 2)); }
    catch (e) { return esc(line) + '\n<span class="c">(not valid JSON: sent like this on purpose)</span>'; }
  }
  function shown() {
    return run.steps.map(function (s, n) { return {s: s, n: n}; }).filter(function (x) {
      if (state.filter === 'errors') return x.s.kind === 'tool-error' || x.s.kind === 'protocol-error';
      if (state.filter === 'calls') return x.s.sent.indexOf('"tools/call"') !== -1;
      return true;
    });
  }
  function el(tag, cls, html) { var e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }

  var bar = el('div', 'run-bar'), list = el('ol', 'steplist'), pane = el('div', 'pane');
  pane.setAttribute('aria-live', 'polite');
  [['all', 'All ' + run.steps.length + ' steps'], ['calls', 'Tool calls'], ['errors', 'Errors only']].forEach(function (f) {
    var b = el('button', 'chip', f[1]); b.type = 'button'; b.dataset.filter = f[0];
    b.onclick = function () { state.filter = f[0]; var v = shown(); state.i = v.length ? v[0].n : 0; draw(); };
    bar.appendChild(b);
  });
  bar.appendChild(el('span', 'sp'));
  var rawBtn = el('button', 'chip', 'Show raw lines'); rawBtn.type = 'button';
  rawBtn.onclick = function () { state.raw = !state.raw; draw(); };
  bar.appendChild(rawBtn);
  root.textContent = ''; root.appendChild(bar); root.appendChild(list); root.appendChild(pane);

  function go(delta) {
    var v = shown(), at = 0;
    v.forEach(function (x, k) { if (x.n === state.i) at = k; });
    var next = v[Math.max(0, Math.min(v.length - 1, at + delta))];
    if (next) { state.i = next.n; draw(true); }
  }
  root.addEventListener('keydown', function (e) {
    if (e.key === 'ArrowDown' || e.key === 'ArrowRight') { go(1); e.preventDefault(); }
    if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') { go(-1); e.preventDefault(); }
  });

  function draw(focus) {
    var v = shown();
    Array.prototype.forEach.call(bar.querySelectorAll('[data-filter]'), function (b) {
      b.setAttribute('aria-pressed', b.dataset.filter === state.filter ? 'true' : 'false');
    });
    rawBtn.setAttribute('aria-pressed', state.raw ? 'true' : 'false');
    rawBtn.textContent = state.raw ? 'Raw lines: on' : 'Show raw lines';
    list.textContent = '';
    v.forEach(function (x) {
      var li = el('li'), b = el('button', '', '<span class="no">' + (x.n + 1) + '</span><span class="dot ' + x.s.kind +
        '"></span><span>' + esc(x.s.label) + '</span>');
      b.type = 'button'; b.setAttribute('aria-current', x.n === state.i ? 'true' : 'false');
      b.onclick = function () { state.i = x.n; draw(true); };
      li.appendChild(b); list.appendChild(li);
      if (x.n === state.i) {
        if (focus) b.focus({preventScroll: true});
        if (list.scrollWidth > list.clientWidth) list.scrollLeft = Math.max(0, li.offsetLeft - list.offsetLeft - 10);
      }
    });
    var s = run.steps[state.i], at = 0;
    v.forEach(function (x, k) { if (x.n === state.i) at = k; });
    var h = '<span class="badge ' + s.kind + '">' + KIND[s.kind] + '</span>' +
      (s.ms != null ? '<span class="small">answered in ' + s.ms.toFixed(2) + ' ms</span>' : '') +
      '<h3>' + (state.i + 1) + '. ' + esc(s.label) + '</h3><p class="why">' + esc(s.why) + '</p>' +
      '<div class="wire"><div class="lbl"><span>Client to server (stdin)</span><span>' + s.sent.length + ' bytes</span></div>' +
      '<pre class="code' + (state.raw ? ' raw' : '') + '" tabindex="0">' + (state.raw ? esc(s.sent) : pretty(s.sent)) + '</pre></div>' +
      '<div class="wire"><div class="lbl"><span>Server to client (stdout)</span><span>' + (s.received != null ? s.received.length + ' bytes' : '') + '</span></div>' +
      '<pre class="code' + (state.raw ? ' raw' : '') + '" tabindex="0">' + (s.received == null
        ? '<span class="c">(nothing: a notification has no id, so no answer is sent)</span>'
        : (state.raw ? esc(s.received) : pretty(s.received))) + '</pre></div>';
    pane.innerHTML = h;
    var pager = el('div', 'pager'), prev = el('button', 'chip', 'Previous'), next = el('button', 'chip', 'Next step');
    prev.type = next.type = 'button'; prev.disabled = at === 0; next.disabled = at >= v.length - 1;
    prev.onclick = function () { go(-1); }; next.onclick = function () { go(1); };
    pager.appendChild(prev); pager.appendChild(next); pager.appendChild(el('span', 'sp'));
    pager.appendChild(el('span', 'small', 'Step ' + (at + 1) + ' of ' + v.length));
    pane.appendChild(pager);
  }
  draw();

  /* the measured facts: every number comes from run.js */
  function put(id, text) { var e = document.getElementById(id); if (e) e.textContent = text; }
  put('f-msgs', run.counts.messages_sent); put('f-answers', run.counts.answers);
  put('f-errors', run.counts.tool_errors + run.counts.protocol_errors);
  put('f-tests', run.tests.passed ? run.tests.ran + ' of ' + run.tests.ran : 'failed');
  put('f-lines', run.source.server_lines);
  put('f-when', run.recorded); put('f-env', 'Python ' + run.python + ', ' + run.machine);
  put('f-median', run.timing_ms.median.toFixed(2) + ' ms'); put('f-slowest', run.timing_ms.slowest.toFixed(2) + ' ms');
  var log = document.getElementById('audit'); if (log) log.textContent = run.audit_log.join('\n');
})();
