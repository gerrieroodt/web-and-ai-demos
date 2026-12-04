/* Demo form: validates in the browser and shows a local confirmation. Nothing is sent anywhere. */
(function () {
  var form = document.querySelector('form[data-demo-form]');
  if (!form) return;
  var done = document.getElementById('form-done');
  var list = document.getElementById('form-summary');
  var fields = Array.prototype.slice.call(form.querySelectorAll('input,select,textarea'));

  fields.forEach(function (el) {
    if (el.type === 'date' && el.hasAttribute('data-from-today')) {
      var d = new Date(); d.setDate(d.getDate() + 1);
      el.min = d.toISOString().slice(0, 10);
    }
    var err = document.createElement('p');
    err.className = 'err'; err.id = el.id + '-err'; err.hidden = true;
    (el.closest('.field') || el.parentNode).appendChild(err);
    el.setAttribute('aria-describedby', err.id);
    el.addEventListener('blur', function () { check(el); });
    el.addEventListener('input', function () { if (el.getAttribute('aria-invalid') === 'true') check(el); });
    el.addEventListener('change', function () { check(el); });
  });

  function message(el) {
    var v = el.validity;
    if (v.valid) return '';
    if (v.valueMissing) return el.getAttribute('data-required') || 'Please fill this in.';
    if (v.rangeUnderflow) return el.getAttribute('data-min') || 'Please choose a later date.';
    if (v.tooShort) return el.getAttribute('data-short') || 'That looks too short.';
    return el.getAttribute('data-invalid') || 'Please check this field.';
  }

  function check(el) {
    if (typeof el.value === 'string' && el.type !== 'checkbox' && el.tagName !== 'SELECT' && el.value !== el.value.trim() && el.type !== 'date') {
      if (!el.value.trim()) el.value = '';
    }
    var m = message(el), err = document.getElementById(el.id + '-err');
    el.setAttribute('aria-invalid', m ? 'true' : 'false');
    err.textContent = m; err.hidden = !m;
    return !m;
  }

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var bad = fields.filter(function (el) { return !check(el); });
    if (bad.length) { bad[0].focus(); return; }
    list.textContent = '';
    fields.forEach(function (el) {
      var label = el.getAttribute('data-label');
      if (!label) return;
      var value = el.type === 'checkbox' ? (el.checked ? 'Yes' : 'No')
        : el.tagName === 'SELECT' ? el.options[el.selectedIndex].text : el.value.trim();
      if (!value) return;
      var dt = document.createElement('dt'), dd = document.createElement('dd');
      dt.textContent = label; dd.textContent = value;
      list.appendChild(dt); list.appendChild(dd);
    });
    form.hidden = true; done.hidden = false; done.focus();
  });

  document.getElementById('form-again').addEventListener('click', function () {
    form.reset();
    fields.forEach(function (el) {
      el.removeAttribute('aria-invalid');
      var err = document.getElementById(el.id + '-err'); err.hidden = true; err.textContent = '';
    });
    done.hidden = true; form.hidden = false; fields[0].focus();
  });
})();
