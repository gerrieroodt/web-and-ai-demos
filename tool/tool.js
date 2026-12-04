/* Booking tracker demo - Saltmarsh Kayak Co. (an invented business).
   Runs fully in the browser: plain JavaScript, data kept in localStorage, no server, no libraries. */
(function () {
  'use strict';

  var KEY = 'gr-upwork-tool-demo-v1';
  var TOURS = [
    { id: 'sunrise', name: 'Sunrise paddle', short: 'Sunrise', time: '07:00', cap: 8 },
    { id: 'estuary', name: 'Estuary wildlife tour', short: 'Estuary', time: '10:00', cap: 10 },
    { id: 'charter', name: 'Private group charter', short: 'Charter', time: '13:30', cap: 12 },
    { id: 'sunset', name: 'Sunset paddle', short: 'Sunset', time: '17:30', cap: 8 }
  ];
  var STATUS = { confirmed: 'Confirmed', pending: 'Pending', cancelled: 'Cancelled' };
  /* Seed rows: [days from this week's Monday, tour, name, guests, status, note]. All names are invented. */
  var SEED = [
    [-6, 'estuary', 'Marlow Finch', 4, 'confirmed', ''],
    [-5, 'sunset', 'Ines Calloway', 2, 'confirmed', 'Anniversary'],
    [-3, 'sunrise', 'Tobias Renner', 3, 'confirmed', ''],
    [-2, 'charter', 'Quill & Tide Book Club', 9, 'confirmed', 'Needs 2 double kayaks'],
    [-1, 'estuary', 'Priya Vandermeer', 2, 'cancelled', 'Cancelled: weather'],
    [0, 'sunrise', 'Dale Okonjo', 2, 'confirmed', ''],
    [0, 'estuary', 'Hattie Brisbane', 5, 'confirmed', 'Two children under 12'],
    [0, 'sunset', 'Leonie Achterberg', 4, 'pending', 'Waiting for deposit'],
    [1, 'estuary', 'Rufus Delacroix', 3, 'confirmed', ''],
    [1, 'estuary', 'Mina Hollis', 4, 'confirmed', 'First time paddling'],
    [1, 'sunset', 'Gideon Park', 2, 'confirmed', ''],
    [2, 'sunrise', 'Saskia Thorne', 6, 'confirmed', ''],
    [2, 'charter', 'Northpier Rowing Club', 12, 'confirmed', 'Full charter'],
    [2, 'sunset', 'Elio Marchetti', 2, 'cancelled', 'Cancelled by guest'],
    [3, 'estuary', 'Wren Abernathy', 2, 'pending', 'Asked about wheelchair access'],
    [3, 'sunset', 'Caspian Lowe', 5, 'confirmed', ''],
    [4, 'sunrise', 'Odette Farrow', 2, 'confirmed', ''],
    [4, 'estuary', 'Bram Kessler', 6, 'confirmed', ''],
    [4, 'sunset', 'Thandi Mercer', 3, 'confirmed', 'Birthday'],
    [4, 'sunset', 'Joss Whitlock', 4, 'pending', ''],
    [5, 'sunrise', 'Anouk Sterling', 4, 'confirmed', ''],
    [5, 'estuary', 'Felix Navarro', 7, 'confirmed', ''],
    [5, 'charter', 'Harbourside Design Studio', 10, 'pending', 'Team day, invoice requested'],
    [5, 'sunset', 'Imogen Vale', 6, 'confirmed', ''],
    [6, 'sunrise', 'Kofi Lindqvist', 3, 'confirmed', ''],
    [6, 'estuary', 'Selma Greaves', 4, 'confirmed', ''],
    [8, 'estuary', 'Arlo Bexley', 2, 'confirmed', ''],
    [9, 'charter', 'Fenwick Family', 8, 'pending', 'Reunion'],
    [10, 'sunset', 'Noor Castellan', 2, 'confirmed', ''],
    [12, 'sunrise', 'Petra Oyelaran', 5, 'confirmed', '']
  ];

  /* ---------- dates (local time, ISO yyyy-mm-dd strings) ---------- */
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function iso(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function parse(s) { var p = s.split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }
  function addDays(d, n) { var x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); x.setDate(x.getDate() + n); return x; }
  function monday(d) { return addDays(d, -((d.getDay() + 6) % 7)); }
  function fmt(d, o) { return d.toLocaleDateString('en-GB', o); }
  function dayLabel(s) { return fmt(parse(s), { weekday: 'short', day: 'numeric', month: 'short' }); }

  /* ---------- storage ---------- */
  var memoryOnly = false;
  function seed() {
    var m = monday(new Date());
    return SEED.map(function (r, i) {
      return { id: 'B' + (1001 + i), date: iso(addDays(m, r[0])), tour: r[1], name: r[2], guests: r[3], status: r[4], note: r[5] };
    });
  }
  function load() {
    try {
      var raw = localStorage.getItem(KEY);
      if (raw) {
        var d = JSON.parse(raw);
        if (d && Array.isArray(d.bookings)) return d.bookings.filter(valid);
      }
    } catch (e) { memoryOnly = true; }
    return null;
  }
  function valid(b) {
    return b && typeof b.id === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(b.date) && tourOf(b.tour) && STATUS[b.status] &&
      typeof b.name === 'string' && b.guests >= 1;
  }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify({ v: 1, bookings: bookings })); memoryOnly = false; }
    catch (e) { memoryOnly = true; }
    storeNote();
  }
  function tourOf(id) { for (var i = 0; i < TOURS.length; i++) if (TOURS[i].id === id) return TOURS[i]; return null; }
  function nextId() {
    var max = 1000;
    bookings.forEach(function (b) { var n = parseInt(b.id.slice(1), 10); if (n > max) max = n; });
    return 'B' + (max + 1);
  }

  /* ---------- state ---------- */
  var bookings = load();
  var firstRun = !bookings;
  if (firstRun) { bookings = seed(); }
  var weekStart = monday(new Date());
  var filter = { q: '', tour: '', status: '', range: 'week' };
  /* ---------- EXPORTS: under node (no document) hand the pure logic to module.exports and stop before any DOM code ---------- */
  if (typeof document === 'undefined') {
    module.exports = {
      version: 1,
      key: KEY,
      sampleBookings: function () { return seed(); },
      tours: function () { return TOURS.map(function (t) { return { id: t.id, name: t.name, time: t.time, cap: t.cap }; }); },
      iso: iso,
      valid: valid,
      matches: matches,
      setFilter: function (f) { filter = { q: f.q || '', tour: f.tour || '', status: f.status || '', range: f.range || 'week' }; },
      seatsTaken: seatsTaken,
      stats: function (list) {
        var live = list.filter(function (b) { return b.status !== 'cancelled'; });
        return {
          total: list.length,
          confirmed: list.filter(function (b) { return b.status === 'confirmed'; }).length,
          pending: list.filter(function (b) { return b.status === 'pending'; }).length,
          cancelled: list.filter(function (b) { return b.status === 'cancelled'; }).length,
          guests: live.reduce(function (n, b) { return n + b.guests; }, 0)
        };
      },
      addBooking: function (list, b) {
        var out = list.slice();
        if (!b || !b.id || !/^\d{4}-\d{2}-\d{2}$/.test(b.date) || !tourOf(b.tour) ||
            !STATUS[b.status] || typeof b.name !== 'string' || !b.name || !(b.guests >= 1)) {
          throw new Error('bad booking');
        }
        out.push({ id: b.id, date: b.date, tour: b.tour, name: b.name, guests: b.guests, status: b.status, note: b.note || '' });
        return out;
      }
    };
    return;
  }

  var $ = function (id) { return document.getElementById(id); };
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined && text !== null) e.textContent = text;
    return e;
  }
  function byWhen(a, b) {
    return (a.date + tourOf(a.tour).time + a.id).localeCompare(b.date + tourOf(b.tour).time + b.id);
  }
  function inWeek(b) { return b.date >= iso(weekStart) && b.date <= iso(addDays(weekStart, 6)); }
  function matches(b) {
    if (filter.tour && b.tour !== filter.tour) return false;
    if (filter.status && b.status !== filter.status) return false;
    if (filter.q) {
      var hay = (b.name + ' ' + b.note + ' ' + b.id + ' ' + tourOf(b.tour).name).toLowerCase();
      if (hay.indexOf(filter.q.toLowerCase()) < 0) return false;
    }
    return true;
  }
  function seatsTaken(tour, date, exceptId) {
    var n = 0;
    bookings.forEach(function (b) {
      if (b.tour === tour && b.date === date && b.status !== 'cancelled' && b.id !== exceptId) n += b.guests;
    });
    return n;
  }

  /* ---------- render ---------- */
  function renderStats() {
    var wk = bookings.filter(inWeek);
    var live = wk.filter(function (b) { return b.status !== 'cancelled'; });
    var guests = live.reduce(function (n, b) { return n + b.guests; }, 0);
    var seats = TOURS.reduce(function (n, t) { return n + t.cap; }, 0) * 7;
    var pending = wk.filter(function (b) { return b.status === 'pending'; }).length;
    var cancelled = wk.length - live.length;
    var perTour = {}, busiest = null;
    live.forEach(function (b) { perTour[b.tour] = (perTour[b.tour] || 0) + b.guests; });
    TOURS.forEach(function (t) { if (perTour[t.id] && (!busiest || perTour[t.id] > perTour[busiest.id])) busiest = t; });
    var items = [
      ['Bookings', String(live.length), cancelled ? cancelled + ' cancelled, not counted' : 'none cancelled'],
      ['Guests', String(guests), 'across ' + live.length + ' booking' + (live.length === 1 ? '' : 's')],
      ['Seats filled', Math.round(guests / seats * 100) + '%', guests + ' of ' + seats + ' seats on offer'],
      ['Awaiting confirmation', String(pending), pending ? 'pending, follow up' : 'nothing to chase'],
      ['Busiest tour', busiest ? busiest.name : 'None yet', busiest ? perTour[busiest.id] + ' guests' : 'no bookings this week']
    ];
    var box = $('bt-stats');
    box.textContent = '';
    items.forEach(function (it) {
      var d = el('div', 'bt-stat');
      d.appendChild(el('span', 'bt-stat-k', it[0]));
      d.appendChild(el('b', it[0] === 'Busiest tour' ? 'bt-stat-v small' : 'bt-stat-v', it[1]));
      d.appendChild(el('span', 'bt-stat-s', it[2]));
      box.appendChild(d);
    });
  }

  function renderWeek() {
    var end = addDays(weekStart, 6);
    $('bt-weeklabel').textContent = fmt(weekStart, { day: 'numeric', month: 'short' }) + ' to ' +
      fmt(end, { day: 'numeric', month: 'short', year: 'numeric' });
    var today = iso(new Date());
    var grid = $('bt-week');
    grid.textContent = '';
    for (var i = 0; i < 7; i++) {
      var d = addDays(weekStart, i), ds = iso(d);
      var col = el('div', 'bt-day' + (ds === today ? ' today' : ''));
      var head = el('div', 'bt-day-h');
      var t = el('span', 'bt-day-n');
      t.appendChild(el('b', null, fmt(d, { weekday: 'short' })));
      t.appendChild(document.createTextNode(' ' + fmt(d, { day: 'numeric', month: 'short' })));
      if (ds === today) t.appendChild(el('span', 'bt-today', 'Today'));
      head.appendChild(t);
      var add = el('button', 'bt-add', '+');
      add.type = 'button';
      add.title = 'Add a booking on ' + dayLabel(ds);
      add.setAttribute('aria-label', add.title);
      add.dataset.add = ds;
      head.appendChild(add);
      col.appendChild(head);
      var rows = bookings.filter(function (b) { return b.date === ds && matches(b); }).sort(byWhen);
      if (!rows.length) col.appendChild(el('p', 'bt-empty', 'No bookings'));
      rows.forEach(function (b) {
        var tour = tourOf(b.tour);
        var chip = el('button', 'bt-chip s-' + b.status + ' t-' + b.tour);
        chip.type = 'button';
        chip.dataset.edit = b.id;
        chip.setAttribute('aria-label', 'Edit booking ' + b.id + ': ' + b.name + ', ' + tour.name + ', ' + STATUS[b.status]);
        var l1 = el('span', 'bt-chip-1');
        l1.appendChild(el('b', null, tour.time));
        l1.appendChild(el('span', 'bt-short', ' ' + tour.short));
        l1.appendChild(el('span', 'bt-long', ' ' + tour.name));
        chip.appendChild(l1);
        chip.appendChild(el('span', 'bt-chip-2', b.name));
        var l3 = el('span', 'bt-chip-3', b.guests + (b.guests === 1 ? ' guest' : ' guests'));
        if (b.status !== 'confirmed') l3.appendChild(el('em', null, STATUS[b.status]));
        chip.appendChild(l3);
        col.appendChild(chip);
      });
      grid.appendChild(col);
    }
  }

  function tableRows() {
    var today = iso(new Date());
    return bookings.filter(function (b) {
      if (!matches(b)) return false;
      if (filter.range === 'week') return inWeek(b);
      if (filter.range === 'upcoming') return b.date >= today;
      return true;
    }).sort(byWhen);
  }

  function renderTable() {
    var rows = tableRows();
    var body = $('bt-rows');
    body.textContent = '';
    rows.forEach(function (b) {
      var tour = tourOf(b.tour);
      var tr = el('tr', b.status === 'cancelled' ? 'is-cancelled' : '');
      function td(label, text, cls) {
        var c = el('td', cls, text);
        c.dataset.label = label;
        tr.appendChild(c);
        return c;
      }
      td('Ref', b.id, 'bt-ref');
      td('Date', dayLabel(b.date), 'bt-nw');
      td('Time', tour.time, 'bt-nw');
      td('Tour', tour.name);
      td('Booked by', b.name, 'bt-name');
      td('Guests', String(b.guests), 'bt-num');
      var s = td('Status', '');
      s.appendChild(el('span', 'bt-pill s-' + b.status, STATUS[b.status]));
      td('Note', b.note || '-', 'bt-note');
      var a = td('', '', 'bt-act');
      var e = el('button', 'bt-link', 'Edit');
      e.type = 'button'; e.dataset.edit = b.id;
      e.setAttribute('aria-label', 'Edit booking ' + b.id);
      a.appendChild(e);
      var c = el('button', 'bt-link' + (b.status === 'cancelled' ? '' : ' danger'), b.status === 'cancelled' ? 'Restore' : 'Cancel');
      c.type = 'button';
      c.dataset[b.status === 'cancelled' ? 'restore' : 'cancel'] = b.id;
      c.setAttribute('aria-label', (b.status === 'cancelled' ? 'Restore booking ' : 'Cancel booking ') + b.id);
      a.appendChild(c);
      body.appendChild(tr);
    });
    $('bt-none').hidden = rows.length > 0;
    $('bt-tablewrap').hidden = rows.length === 0;
    var scope = { week: 'in the week shown', upcoming: 'from today onwards', all: 'on all dates' }[filter.range];
    $('bt-count').textContent = rows.length + ' booking' + (rows.length === 1 ? '' : 's') + ' ' + scope +
      (filter.q || filter.tour || filter.status ? ' (filtered)' : '');
  }

  function storeNote() {
    $('bt-store').textContent = memoryOnly
      ? 'This browser blocks storage, so your changes last only until you close this page.'
      : 'Your changes are saved in this browser only (localStorage). Nothing is sent to a server.';
  }
  function render() { renderStats(); renderWeek(); renderTable(); storeNote(); }

  var toastTimer;
  function toast(msg) {
    var t = $('bt-toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove('show'); }, 3200);
  }

  /* ---------- add / edit dialog ---------- */
  var dlg = $('bt-dialog'), form = $('bt-form');
  function openDialog(b, date) {
    form.reset();
    $('bt-err').textContent = '';
    $('f-id').value = b ? b.id : '';
    $('bt-dtitle').textContent = b ? 'Edit booking ' + b.id : 'New booking';
    $('f-name').value = b ? b.name : '';
    $('f-tour').value = b ? b.tour : TOURS[0].id;
    $('f-date').value = b ? b.date : (date || iso(new Date()));
    $('f-guests').value = b ? b.guests : 2;
    $('f-status').value = b ? b.status : 'confirmed';
    $('f-note').value = b ? b.note : '';
    var cb = $('f-cancel');
    cb.hidden = !b || b.status === 'cancelled';
    seatHint();
    if (dlg.showModal) dlg.showModal(); else dlg.setAttribute('open', '');
    $('f-name').focus();
  }
  function closeDialog() { if (dlg.close) dlg.close(); else dlg.removeAttribute('open'); }
  function seatHint() {
    var t = tourOf($('f-tour').value), d = $('f-date').value;
    if (!t || !d) { $('f-seats').textContent = ''; return; }
    var left = t.cap - seatsTaken(t.id, d, $('f-id').value);
    $('f-seats').textContent = t.name + ' leaves at ' + t.time + ' and takes ' + t.cap + ' guests. ' +
      (left > 0 ? 'This booking can have up to ' + left + (left === 1 ? ' guest on ' : ' guests on ') + dayLabel(d) + '.' : 'Fully booked on ' + dayLabel(d) + '.');
  }
  function find(id) { for (var i = 0; i < bookings.length; i++) if (bookings[i].id === id) return bookings[i]; return null; }

  form.addEventListener('submit', function (ev) {
    ev.preventDefault();
    var id = $('f-id').value;
    var name = $('f-name').value.trim().slice(0, 60);
    var tour = tourOf($('f-tour').value);
    var date = $('f-date').value;
    var guests = parseInt($('f-guests').value, 10);
    var status = $('f-status').value;
    var note = $('f-note').value.trim().slice(0, 140);
    var err = '';
    if (!name) err = 'Enter the name of the person or group booking.';
    else if (!tour) err = 'Choose a tour.';
    else if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || isNaN(parse(date).getTime())) err = 'Choose a date.';
    else if (!(guests >= 1 && guests <= tour.cap)) err = tour.name + ' takes between 1 and ' + tour.cap + ' guests.';
    else if (!STATUS[status]) err = 'Choose a status.';
    else if (status !== 'cancelled') {
      var left = tour.cap - seatsTaken(tour.id, date, id);
      if (guests > left) {
        err = left > 0
          ? 'Only ' + left + ' seat' + (left === 1 ? '' : 's') + ' left on the ' + tour.time + ' ' + tour.name + ' on ' + dayLabel(date) + '.'
          : 'The ' + tour.time + ' ' + tour.name + ' on ' + dayLabel(date) + ' is fully booked.';
      }
    }
    if (err) { $('bt-err').textContent = err; return; }
    var b = id ? find(id) : null;
    if (b) { b.name = name; b.tour = tour.id; b.date = date; b.guests = guests; b.status = status; b.note = note; }
    else { b = { id: nextId(), date: date, tour: tour.id, name: name, guests: guests, status: status, note: note }; bookings.push(b); }
    save();
    weekStart = monday(parse(date));
    closeDialog();
    render();
    toast((id ? 'Saved ' : 'Added ') + b.id + ' for ' + dayLabel(date) + '.');
  });
  $('f-tour').addEventListener('change', seatHint);
  $('f-date').addEventListener('change', seatHint);
  $('f-close').addEventListener('click', closeDialog);
  $('f-cancel').addEventListener('click', function () {
    var id = $('f-id').value;
    closeDialog();
    setStatus(id, 'cancelled');
  });
  dlg.addEventListener('click', function (ev) { if (ev.target === dlg) closeDialog(); });

  function setStatus(id, status) {
    var b = find(id);
    if (!b) return;
    if (status !== 'cancelled') {
      var t = tourOf(b.tour), left = t.cap - seatsTaken(b.tour, b.date, b.id);
      if (b.guests > left) { toast('Cannot restore ' + b.id + ': only ' + Math.max(left, 0) + ' seats left on that departure.'); return; }
    }
    b.status = status;
    save();
    render();
    toast(status === 'cancelled' ? 'Cancelled ' + b.id + '. It stays on record and its seats are free again.' : 'Restored ' + b.id + ' as confirmed.');
  }

  /* ---------- events ---------- */
  document.addEventListener('click', function (ev) {
    var t = ev.target.closest ? ev.target.closest('[data-edit],[data-add],[data-cancel],[data-restore]') : null;
    if (!t) return;
    if (t.dataset.edit) openDialog(find(t.dataset.edit));
    else if (t.dataset.add) openDialog(null, t.dataset.add);
    else if (t.dataset.cancel) setStatus(t.dataset.cancel, 'cancelled');
    else if (t.dataset.restore) setStatus(t.dataset.restore, 'confirmed');
  });
  $('bt-new').addEventListener('click', function () {
    var today = new Date(), ws = iso(weekStart), we = iso(addDays(weekStart, 6)), td = iso(today);
    openDialog(null, td >= ws && td <= we ? td : ws);
  });
  $('bt-prev').addEventListener('click', function () { weekStart = addDays(weekStart, -7); render(); });
  $('bt-next').addEventListener('click', function () { weekStart = addDays(weekStart, 7); render(); });
  $('bt-this').addEventListener('click', function () { weekStart = monday(new Date()); render(); });
  $('bt-q').addEventListener('input', function () { filter.q = this.value.trim(); renderWeek(); renderTable(); });
  $('bt-ftour').addEventListener('change', function () { filter.tour = this.value; renderWeek(); renderTable(); });
  $('bt-fstatus').addEventListener('change', function () { filter.status = this.value; renderWeek(); renderTable(); });
  $('bt-range').addEventListener('change', function () { filter.range = this.value; renderTable(); });
  $('bt-clear').addEventListener('click', function () {
    filter.q = filter.tour = filter.status = '';
    $('bt-q').value = ''; $('bt-ftour').value = ''; $('bt-fstatus').value = '';
    renderWeek(); renderTable();
  });

  /* CSV export of the rows the table shows now */
  function csvCell(v) {
    v = String(v);
    if (/^[=+\-@\t\r]/.test(v)) v = "'" + v;           /* stop a spreadsheet reading a cell as a formula */
    return /[",\r\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
  }
  function buildCsv() {
    var lines = [['ref', 'date', 'time', 'tour', 'booked_by', 'guests', 'status', 'note'].join(',')];
    tableRows().forEach(function (b) {
      var t = tourOf(b.tour);
      lines.push([b.id, b.date, t.time, t.name, b.name, b.guests, b.status, b.note].map(csvCell).join(','));
    });
    return lines.join('\r\n') + '\r\n';
  }
  $('bt-csv').addEventListener('click', function () {
    var n = tableRows().length;
    if (!n) { toast('Nothing to export: no bookings match the filters.'); return; }
    var blob = new Blob(['﻿' + buildCsv()], { type: 'text/csv;charset=utf-8' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'saltmarsh-bookings-' + iso(new Date()) + '.csv';
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
    toast('Exported ' + n + ' booking' + (n === 1 ? '' : 's') + ' to CSV.');
  });

  /* Reset: two clicks, no pop-up */
  var resetTimer, resetArmed = false;
  $('bt-reset').addEventListener('click', function () {
    var btn = this;
    if (!resetArmed) {
      resetArmed = true;
      btn.textContent = 'Click again to reset';
      btn.classList.add('armed');
      resetTimer = setTimeout(function () { resetArmed = false; btn.textContent = 'Reset demo'; btn.classList.remove('armed'); }, 4000);
      return;
    }
    clearTimeout(resetTimer);
    resetArmed = false; btn.textContent = 'Reset demo'; btn.classList.remove('armed');
    bookings = seed();
    weekStart = monday(new Date());
    save();
    $('bt-clear').click();
    $('bt-range').value = 'week'; filter.range = 'week';
    render();
    toast('Demo reset: ' + bookings.length + ' sample bookings restored.');
  });

  /* fill the selects from the one tour list */
  [['bt-ftour', true], ['f-tour', false]].forEach(function (p) {
    var sel = $(p[0]);
    TOURS.forEach(function (t) {
      var o = el('option', null, p[1] ? t.name : t.time + '  ' + t.name + ' (max ' + t.cap + ')');
      o.value = t.id;
      sel.appendChild(o);
    });
  });

  if (firstRun) save();
  render();
  window.__bookingDemo = { csv: buildCsv, key: KEY };   /* used by the page's own test run */
})();
