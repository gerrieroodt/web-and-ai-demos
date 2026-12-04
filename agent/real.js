/* Viewer for the real-client runs in real_run.js. No network calls, no storage, no third-party code. */
(function () {
  var runs = window.REAL_RUNS, root = document.getElementById('realrun');
  if (!runs || !root) return;
  var KIND = {ok: 'OK', 'tool-error': 'Tool refused', 'protocol-error': 'Protocol error', none: 'No answer due',
    person: 'Person', assistant: 'Claude'};
  var state = {r: 0, i: 0};

  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
  function paint(json) {
    return esc(json).replace(/("(?:\\.|[^"\\])*")(\s*:)?|\b(true|false|null)\b|(-?\d+(?:\.\d+)?)/g,
      function (m, str, colon, word, num) {
        if (str) return colon ? '<span class="k">' + str + '</span>' + colon : '<span class="s">' + str + '</span>';
        if (word) return '<span class="b">' + word + '</span>';
        return '<span class="n">' + num + '</span>';
      });
  }
  function pretty(line) {
    try { return paint(JSON.stringify(JSON.parse(line), null, 2)); } catch (e) { return esc(line); }
  }
  function inline(s) { return esc(s).replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>'); }
  /* just enough Markdown for the assistant's replies: paragraphs, lists, pipe tables, bold */
  function md(text) {
    var out = [], lines = text.split('\n'), k = 0;
    while (k < lines.length) {
      var l = lines[k];
      if (/^\|/.test(l)) {
        var rows = [];
        while (k < lines.length && /^\|/.test(lines[k])) { rows.push(lines[k]); k++; }
        var cells = function (r) { return r.replace(/^\||\|$/g, '').split('|'); };
        var h = '<div class="tbl"><table><thead><tr>' + cells(rows[0]).map(function (c) { return '<th>' + inline(c.trim()) + '</th>'; }).join('') + '</tr></thead><tbody>';
        rows.slice(2).forEach(function (r) { h += '<tr>' + cells(r).map(function (c) { return '<td>' + inline(c.trim()) + '</td>'; }).join('') + '</tr>'; });
        out.push(h + '</tbody></table></div>'); continue;
      }
      if (/^(- |\d+\. )/.test(l)) {
        var ordered = /^\d/.test(l), items = [];
        while (k < lines.length && /^(- |\d+\. )/.test(lines[k])) { items.push(lines[k].replace(/^(- |\d+\. )/, '')); k++; }
        out.push((ordered ? '<ol>' : '<ul>') + items.map(function (x) { return '<li>' + inline(x) + '</li>'; }).join('') + (ordered ? '</ol>' : '</ul>'));
        continue;
      }
      if (l.trim()) out.push('<p>' + inline(l) + '</p>');
      k++;
    }
    return out.join('');
  }
  function el(tag, cls, html) { var e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }

  var bar = el('div', 'run-bar'), list = el('ol', 'steplist'), pane = el('div', 'pane');
  pane.setAttribute('aria-live', 'polite');
  runs.forEach(function (run, n) {
    var b = el('button', 'chip', n === 0 ? 'Claude in Claude Code' : 'MCP Python SDK'); b.type = 'button'; b.dataset.run = n;
    b.onclick = function () { state.r = n; state.i = 0; draw(); };
    bar.appendChild(b);
  });
  var who = el('span', 'small'); bar.appendChild(el('span', 'sp')); bar.appendChild(who);
  root.textContent = ''; root.appendChild(bar); root.appendChild(list); root.appendChild(pane);

  function go(delta) {
    var n = runs[state.r].steps.length, next = Math.max(0, Math.min(n - 1, state.i + delta));
    if (next !== state.i) { state.i = next; draw(true); }
  }
  root.addEventListener('keydown', function (e) {
    if (e.target.tagName === 'PRE') return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowRight') { go(1); e.preventDefault(); }
    if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') { go(-1); e.preventDefault(); }
  });

  function wire(w) {
    return '<div class="wire"><div class="lbl"><span>Client to server (stdin)</span><span>' + w.sent.length + ' bytes</span></div>' +
      '<pre class="code" tabindex="0">' + pretty(w.sent) + '</pre></div>' +
      '<div class="wire"><div class="lbl"><span>Server to client (stdout)</span><span>' +
      (w.received != null ? w.received.length + ' bytes, ' + w.ms.toFixed(2) + ' ms' : '') + '</span></div>' +
      '<pre class="code" tabindex="0">' + (w.received == null
        ? '<span class="c">(nothing: a notification has no id, so no answer is sent)</span>' : pretty(w.received)) + '</pre></div>';
  }

  function draw(focus) {
    var run = runs[state.r];
    Array.prototype.forEach.call(bar.querySelectorAll('[data-run]'), function (b) {
      b.setAttribute('aria-pressed', +b.dataset.run === state.r ? 'true' : 'false');
    });
    who.textContent = run.client + (run.model ? ', model ' + run.model : ', no language model') + ', ' + run.recorded;
    list.textContent = '';
    run.steps.forEach(function (s, n) {
      var li = el('li'), b = el('button', '', '<span class="no">' + (n + 1) + '</span><span class="dot ' + s.kind +
        '"></span><span>' + esc(s.label) + '</span>');
      b.type = 'button'; b.setAttribute('aria-current', n === state.i ? 'true' : 'false');
      b.onclick = function () { state.i = n; draw(true); };
      li.appendChild(b); list.appendChild(li);
      if (n === state.i) {
        if (focus) b.focus({preventScroll: true});
        if (list.scrollWidth > list.clientWidth) list.scrollLeft = Math.max(0, li.offsetLeft - list.offsetLeft - 10);
      }
    });
    var s = run.steps[state.i];
    var h = '<span class="badge ' + s.kind + '">' + KIND[s.kind] + '</span>' +
      '<h3>' + (state.i + 1) + '. ' + esc(s.label) + '</h3>' + (s.why ? '<p class="why">' + esc(s.why) + '</p>' : '');
    if (s.text) h += '<div class="bubble ' + s.kind + '"><div class="who">' + esc(s.who) + '</div>' + md(s.text) + '</div>';
    (s.wire || []).forEach(function (w) { h += wire(w); });
    if (s.kind === 'assistant' || s.kind === 'person') {
      h += '<p class="small">' + (s.kind === 'person' ? 'Typed by the person; nothing is sent to the server yet.'
        : 'Shown as the client printed it. The assistant\'s words never reach the server: only tool calls do.') + '</p>';
    }
    pane.innerHTML = h;
    var pager = el('div', 'pager'), prev = el('button', 'chip', 'Previous'), next = el('button', 'chip', 'Next step');
    prev.type = next.type = 'button'; prev.disabled = state.i === 0; next.disabled = state.i >= run.steps.length - 1;
    prev.onclick = function () { go(-1); }; next.onclick = function () { go(1); };
    pager.appendChild(prev); pager.appendChild(next); pager.appendChild(el('span', 'sp'));
    pager.appendChild(el('span', 'small', 'Step ' + (state.i + 1) + ' of ' + run.steps.length));
    pane.appendChild(pager);
  }
  draw();

  /* facts come from real_run.js */
  function put(id, text) { var e = document.getElementById(id); if (e) e.textContent = text; }
  var c = runs[0], d = runs[1];
  put('r-client', c.client.replace(/ \(.*/, '')); put('r-model', c.model); put('r-calls', c.counts.tool_calls);
  put('r-sdk', d.counts.tool_calls); put('r-when', c.recorded.slice(0, 10));
  var log = document.getElementById('realaudit');
  if (log) log.textContent = c.audit.concat(['', '(MCP Python SDK run)'], d.audit).join('\n');
})();
