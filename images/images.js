/* Gallery filter + lightbox. No dependencies, no network calls. The page works without this file (plain images + captions). */
(function () {
  var shots = [].slice.call(document.querySelectorAll('.shot'));
  var count = document.getElementById('count');
  var filters = [].slice.call(document.querySelectorAll('.filters button'));
  function visible() { return shots.filter(function (s) { return !s.hidden; }); }
  function apply(f) {
    shots.forEach(function (s) { s.hidden = !(f === 'all' || s.dataset.brand === f || s.dataset.kind === f); });
    filters.forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.f === f)); });
    if (count) count.textContent = 'Showing ' + visible().length + ' of ' + shots.length + ' images';
  }
  filters.forEach(function (b) { b.addEventListener('click', function () { apply(b.dataset.f); }); });
  apply('all');

  var lb = document.getElementById('lb');
  if (!lb || !lb.showModal) return;
  var img = lb.querySelector('.stage img'), cur = 0, list = [], opener = null;
  function q(c) { return lb.querySelector(c); }
  function show(i) {
    list = visible(); if (!list.length) return;
    cur = (i + list.length) % list.length;
    var s = list[cur], d = s.dataset;
    img.src = d.full; img.alt = s.querySelector('img').alt;
    img.width = d.w; img.height = d.h;
    q('.t').textContent = d.title; q('.sum').textContent = d.sum;
    q('.d-model').textContent = d.model; q('.d-size').textContent = d.w + ' x ' + d.h + ' px';
    q('.d-seed').textContent = d.seed; q('.d-kind').textContent = d.kindlabel;
    q('.prompt').textContent = s.querySelector('template').content.textContent.trim();
    q('.pos').textContent = (cur + 1) + ' / ' + list.length;
  }
  shots.forEach(function (s) {
    s.querySelector('button').addEventListener('click', function () {
      opener = this; show(visible().indexOf(s)); lb.showModal();
    });
  });
  q('.prev').addEventListener('click', function () { show(cur - 1); });
  q('.next').addEventListener('click', function () { show(cur + 1); });
  q('.close').addEventListener('click', function () { lb.close(); });
  lb.addEventListener('click', function (e) { if (e.target === lb || e.target.classList.contains('stage')) lb.close(); });
  lb.addEventListener('keydown', function (e) {
    if (e.key === 'ArrowLeft') show(cur - 1);
    if (e.key === 'ArrowRight') show(cur + 1);
  });
  lb.addEventListener('close', function () { img.removeAttribute('src'); if (opener) opener.focus(); });
})();
