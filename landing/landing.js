/* Live previews: scales each demo page into its frame and switches between desktop and phone width. */
(function () {
  var DESK = { w: 1280, h: 800 }, PHONE = { w: 390, h: 720 };
  var items = Array.prototype.map.call(document.querySelectorAll('.pv'), function (pv) {
    var it = { stage: pv.querySelector('.pv-stage'), frame: pv.querySelector('iframe'),
               buttons: pv.querySelectorAll('.pv-toggle button'), mode: null };
    Array.prototype.forEach.call(it.buttons, function (b) {
      b.addEventListener('click', function () { it.mode = b.getAttribute('data-mode'); fit(it); });
    });
    return it;
  });

  function fit(it) {
    var w = it.stage.clientWidth;
    if (!it.mode) it.mode = window.innerWidth < 700 ? 'phone' : 'desktop';
    var phone = it.mode === 'phone', d = phone ? PHONE : DESK;
    var s = phone ? Math.min(0.8, (w - 28) / d.w) : w / d.w;
    it.frame.style.width = d.w + 'px';
    it.frame.style.height = d.h + 'px';
    it.frame.style.transform = 'scale(' + s + ')';
    it.frame.style.left = phone ? Math.round((w - d.w * s) / 2) + 'px' : '0';
    it.stage.style.height = Math.round(d.h * s + (phone ? 24 : 0)) + 'px';
    it.stage.classList.toggle('phone', phone);
    Array.prototype.forEach.call(it.buttons, function (b) {
      b.setAttribute('aria-pressed', b.getAttribute('data-mode') === it.mode ? 'true' : 'false');
    });
  }

  function all() { items.forEach(fit); }
  all();
  window.addEventListener('resize', all);
})();
