/* Viewer for the sample run. It reads the files the script really wrote (output/*.txt) and shows them.
   No data is embedded in the page, nothing is sent anywhere, no external requests. */
(function () {
  "use strict";
  var OPEN = ["price_missing", "currency_unknown", "weight_missing", "weight_unit_missing", "date_missing",
              "date_invalid", "brand_missing", "stock_unknown", "duplicate_price_conflict"];
  var CHIPS = [
    ["all", "All rows", null],
    ["dup", "Duplicates merged", ["duplicate_merged"]],
    ["cur", "Currency converted", ["price_converted"]],
    ["unit", "Weight converted", ["weight_converted"]],
    ["date", "Date rewritten", ["date_reformatted"]],
    ["open", "Open question", OPEN]
  ];
  var NUMERIC = { price_usd: 1, price_original: 1, weight_g: 1, stock_qty: 1 };
  var data = { raw: null, clean: null, review: null }, tab = "clean", chip = "all";
  var $ = function (id) { return document.getElementById(id); };

  function parseCSV(text) {                     // RFC 4180: quoted fields, doubled quotes, newlines in quotes
    var rows = [], row = [], cell = "", q = false, i = 0, c;
    for (; i < text.length; i++) {
      c = text[i];
      if (q) {
        if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; }
        else cell += c;
      } else if (c === '"') q = true;
      else if (c === ",") { row.push(cell); cell = ""; }
      else if (c === "\n") { row.push(cell); rows.push(row); row = []; cell = ""; }
      else if (c !== "\r") cell += c;
    }
    if (cell !== "" || row.length) { row.push(cell); rows.push(row); }
    var head = rows.shift() || [];
    return { head: head, rows: rows.map(function (r) { var o = {}; head.forEach(function (h, n) { o[h] = r[n] === undefined ? "" : r[n]; }); return o; }) };
  }
  function get(path) {
    return fetch(path).then(function (r) { if (!r.ok) throw new Error(path + ": HTTP " + r.status); return r.text(); });
  }
  function el(tag, text, cls) { var e = document.createElement(tag); if (text != null) e.textContent = text; if (cls) e.className = cls; return e; }

  function visibleRows() {
    var set = data[tab], q = $("q").value.trim().toLowerCase(), want = null;
    if (tab === "clean") CHIPS.forEach(function (c) { if (c[0] === chip) want = c[2]; });
    return set.rows.filter(function (r) {
      if (want) { var f = r.flags.split(";"); if (!want.some(function (w) { return f.indexOf(w) >= 0; })) return false; }
      if (!q) return true;
      return set.head.some(function (h) { return r[h].toLowerCase().indexOf(q) >= 0; });
    });
  }
  function render() {
    var set = data[tab]; if (!set) return;
    var rows = visibleRows(), grid = $("grid"), frag = document.createDocumentFragment();
    var tr = el("tr"); set.head.forEach(function (h) { tr.appendChild(el("th", h)); });
    var thead = el("thead"); thead.appendChild(tr); frag.appendChild(thead);
    var body = el("tbody");
    rows.forEach(function (r) {
      var tr = el("tr");
      set.head.forEach(function (h) {
        var v = r[h], td = el("td");
        if (h === "source_page") { var a = el("a", v); a.href = "source-site/" + v; td.appendChild(a); }
        else if (h === "flags") v.split(";").forEach(function (f) { if (f) td.appendChild(el("span", f.replace(/_/g, " "), OPEN.indexOf(f) >= 0 ? "flag open" : "flag")); });
        else if (v === "") { td.textContent = tab === "raw" ? "(empty)" : "–"; td.className = "empty"; }
        else { td.textContent = v; if (tab !== "clean" && h !== "reason" && h !== "category") td.className = "raw"; else if (NUMERIC[h]) td.className = "num"; }
        tr.appendChild(td);
      });
      body.appendChild(tr);
    });
    frag.appendChild(body); grid.textContent = ""; grid.appendChild(frag);
    var what = { raw: "records exactly as they were scraped", clean: "rows in the clean file", review: "records held back for a person" }[tab];
    $("count").textContent = "Showing " + rows.length + " of " + set.rows.length + " " + what + "." +
      (tab === "raw" ? " Nothing has been changed here: compare the price, weight and date columns with the clean file." : "") +
      (tab === "review" ? " These have no SKU, so they cannot be matched or de-duplicated safely." : "");
    $("chips").hidden = tab !== "clean";
    Array.prototype.forEach.call(document.querySelectorAll(".tabs button"), function (b) { b.setAttribute("aria-selected", b.dataset.tab === tab ? "true" : "false"); });
    Array.prototype.forEach.call($("chips").children, function (b) { b.setAttribute("aria-pressed", b.dataset.chip === chip ? "true" : "false"); });
  }
  function colour(pre, text, rules) {             // text only, built with DOM nodes: nothing from a file is used as HTML
    pre.textContent = "";
    text.replace(/\n$/, "").split("\n").forEach(function (line, n) {
      var cls = null; rules.forEach(function (r) { if (!cls && r[0].test(line)) cls = r[1]; });
      if (n) pre.appendChild(document.createTextNode("\n"));
      pre.appendChild(cls ? el("span", line, cls) : document.createTextNode(line));
    });
  }

  CHIPS.forEach(function (c) { var b = el("button", c[1]); b.type = "button"; b.dataset.chip = c[0]; $("chips").appendChild(b); });
  $("chips").addEventListener("click", function (e) { var b = e.target.closest("button"); if (b) { chip = b.dataset.chip; render(); } });
  document.querySelector(".tabs").addEventListener("click", function (e) { var b = e.target.closest("button"); if (b) { tab = b.dataset.tab; render(); } });
  $("q").addEventListener("input", render);

  Promise.all([get("output/raw_records.csv.txt"), get("output/clean_catalogue.csv.txt"), get("output/needs_review.csv.txt")]).then(function (t) {
    data.raw = parseCSV(t[0]); data.clean = parseCSV(t[1]); data.review = parseCSV(t[2]);
    $("n-raw").textContent = "(" + data.raw.rows.length + ")"; $("n-clean").textContent = "(" + data.clean.rows.length + ")"; $("n-review").textContent = "(" + data.review.rows.length + ")";
    CHIPS.forEach(function (c, n) {
      if (!c[2]) return;
      var k = data.clean.rows.filter(function (r) { var f = r.flags.split(";"); return c[2].some(function (w) { return f.indexOf(w) >= 0; }); }).length;
      $("chips").children[n].textContent = c[1] + " (" + k + ")";
    });
    render();
  }).catch(function (e) { $("count").textContent = "The files of the run could not be loaded (" + e.message + "). Use the file links below."; });

  get("output/run_summary.txt").then(function (t) {
    var kv = {}; t.split("\n").forEach(function (l) { var p = l.indexOf("="); if (p > 0) kv[l.slice(0, p)] = l.slice(p + 1); });
    Array.prototype.forEach.call(document.querySelectorAll("#stats b"), function (b) { if (kv[b.dataset.k] !== undefined) b.textContent = kv[b.dataset.k]; });
    if (kv.started) $("stats-src").insertBefore(document.createTextNode("Run of " + kv.started.slice(0, 16) + ". "), $("stats-src").firstChild);
  }).catch(function () {});
  get("output/run_log.txt").then(function (t) { colour($("log"), t, [[/\] (FAIL|HOLD)/, "bad"], [/\] (SKIP|NOTE|STOP)/, "bad"], [/\] MERGE/, "ok"]]); })
    .catch(function () { $("log").textContent = "run_log.txt could not be loaded."; });
  get("output/verification.txt").then(function (t) { colour($("verify"), t, [[/MISMATCH|FAILED/, "bad"], [/ALL CHECKS PASS/, "ok"]]); })
    .catch(function () { $("verify").textContent = "verification.txt could not be loaded."; });
  var loaded = false;
  $("src").addEventListener("toggle", function () {
    if (loaded || !$("src").open) return; loaded = true;
    get("catalogue_cleaner.txt").then(function (t) { $("source").textContent = t; }).catch(function () { $("source").textContent = "Could not load the source. Use the download link."; });
  });
  get("catalogue_cleaner.txt").then(function (t) { $("src-n").textContent = "(" + t.replace(/\n$/, "").split("\n").length + " lines)"; }).catch(function () {});
})();
