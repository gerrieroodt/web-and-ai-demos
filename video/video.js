/* P9 AI short video page: clip players and the brief builder. No network calls: everything stays in this page. */
(function () {
  'use strict';
  var clips = Array.prototype.slice.call(document.querySelectorAll('.clip'));
  clips.forEach(function (c) {
    var v = c.querySelector('video'), b = c.querySelector('.play');
    if (!v || !b) return;
    b.addEventListener('click', function () { v.play(); });
    v.addEventListener('play', function () {
      c.classList.add('playing'); v.controls = true;
      clips.forEach(function (o) { var ov = o.querySelector('video'); if (ov && ov !== v) ov.pause(); });
    });
    v.addEventListener('pause', function () { if (v.currentTime === 0 || v.ended) c.classList.remove('playing'); });
  });

  var f = document.getElementById('brief-form'), out = document.getElementById('brief-out'), said = document.getElementById('brief-said');
  if (!f || !out) return;
  var PLAN = { '15': ['Starter', 3], '30': ['Standard', 6], '60': ['Premium', 12] };
  function val(name) { var e = f.elements[name]; return e ? String(e.value || '').trim() : ''; }
  function build() {
    var len = val('len') || '15', p = PLAN[len], fmt = val('fmt') || '16:9';
    var lines = [
      'AI short video brief',
      'Package: ' + p[0] + ' (up to ' + len + ' s, up to ' + p[1] + ' shots)',
      'Format: ' + fmt,
      'Business / product: ' + (val('what') || '(please fill in)'),
      'Message or on-screen text: ' + (val('msg') || '(none)'),
      'Look and mood: ' + (val('mood') || '(your choice)'),
      'I will attach: ' + (val('have') || 'nothing yet'),
      'Sound: ' + (val('sound') || 'silent')
    ];
    out.textContent = lines.join('\n');
    if (said) said.textContent = '';
  }
  f.addEventListener('input', build); f.addEventListener('change', build);
  f.addEventListener('submit', function (e) { e.preventDefault(); build(); });
  var copy = document.getElementById('brief-copy');
  if (copy) copy.addEventListener('click', function () {
    var t = out.textContent;
    function ok() { said.textContent = 'Copied. Paste it into your Upwork message.'; }
    function manual() {
      var r = document.createRange(); r.selectNodeContents(out);
      var s = window.getSelection(); s.removeAllRanges(); s.addRange(r);
      said.textContent = 'Selected. Press Ctrl+C (or Cmd+C) to copy.';
    }
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(ok, manual); else manual();
  });
  build();
})();
