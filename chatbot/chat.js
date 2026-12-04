/* Demo chat widget: BM25 retrieval over a small knowledge base, all in the browser.
   No language model, no network request, nothing stored. The engine (CB.search) has no DOM in it,
   so the same file is used by the test run. */
(function (root) {
  "use strict";
  var STOP = {};
  ("a an the is are am was were be been do does did can could would should will shall may might i me my mine we our us you your " +
   "he she it its they them their this that these those of in on at to for from with by about as and or but if so than then " +
   "there here what which who whom how when where why have has had get got any some please tell just also into out up not no " +
   "want need like know one s t im ive id hello hi hey thanks thank you good morning afternoon evening").split(" ").forEach(function (w) { STOP[w] = 1; });

  function stem(w) {
    if (w.length > 4) w = w.replace(/ies$/, "y").replace(/(ss|x|ch|sh)es$/, "$1");
    if (w.length > 3 && /[^s]s$/.test(w)) w = w.slice(0, -1);
    if (w.length > 7) w = w.replace(/(ations?|ment|ship|able)$/, "");
    if (w.length > 5) {
      var cut = w.replace(/(ing|ed)$/, "");
      if (cut !== w) w = cut.replace(/([b-df-hj-np-tv-z])\1$/, "$1");
    }
    if (w.length > 4) w = w.replace(/e$/, "");
    return w;
  }

  function makeEngine(kb) {
    var canon = {};
    (kb.synonyms || []).forEach(function (group) {
      var head = stem(group[0]);
      group.forEach(function (w) { canon[stem(w)] = head; });
    });
    function tokens(text) {
      var out = [];
      String(text).toLowerCase().replace(/[’']/g, "").split(/[^a-z0-9]+/).forEach(function (w) {
        if (!w || STOP[w]) return;
        w = stem(w);
        out.push(canon[w] || w);
      });
      return out;
    }
    var docs = kb.chunks.map(function (c) {
      // title counts three times, the example phrasings twice, the passage once
      var t = tokens(c.title), a = tokens((c.ask || []).join(" ")), b = tokens(c.text);
      var all = t.concat(t, t, a, a, b), tf = {};
      all.forEach(function (w) { tf[w] = (tf[w] || 0) + 1; });
      return { c: c, tf: tf, len: all.length };
    });
    var N = docs.length, df = {}, avg = 0;
    docs.forEach(function (d) { avg += d.len; Object.keys(d.tf).forEach(function (w) { df[w] = (df[w] || 0) + 1; }); });
    avg /= N;
    function idf(w) { var n = df[w] || 0; return Math.log(1 + (N - n + 0.5) / (n + 0.5)); }
    var K1 = 1.4, B = 0.75, MIN_SCORE = 2.2, MIN_COVER = 0.5, STRONG_COVER = 0.8;

    function search(question) {
      var q = tokens(question), seen = {}, terms = [];
      q.forEach(function (w) { if (!seen[w]) { seen[w] = 1; terms.push(w); } });
      if (!terms.length) return { kind: "empty", terms: [], hits: [] };
      var total = 0;
      terms.forEach(function (w) { total += idf(w); });
      var hits = docs.map(function (d) {
        var s = 0, got = 0, matched = [];
        terms.forEach(function (w) {
          var f = d.tf[w];
          if (!f) return;
          var i = idf(w);
          s += i * (f * (K1 + 1)) / (f + K1 * (1 - B + B * d.len / avg));
          got += i; matched.push(w);
        });
        return { chunk: d.c, score: s, cover: got / total, matched: matched };
      }).filter(function (h) { return h.score > 0; })
        .sort(function (x, y) { return y.score - x.score; });
      var top = hits[0];
      if (!top || top.score < MIN_SCORE || top.cover < MIN_COVER) {
        return { kind: "none", terms: terms, hits: hits.slice(0, 3) };
      }
      return { kind: top.cover >= STRONG_COVER ? "strong" : "partial", terms: terms, hits: hits.slice(0, 3) };
    }
    return { search: search, tokens: tokens, size: N };
  }

  root.CB = { makeEngine: makeEngine };
  if (typeof document === "undefined") return;

  /* ---------- the widget ---------- */
  var UPWORK = "https://www.upwork.com/freelancers/~014e9e395b6da03f6e";
  var kb = root.CB_KB, engine = makeEngine(kb);
  var log = document.getElementById("cb-log"), form = document.getElementById("cb-form"),
      input = document.getElementById("cb-input"), chips = document.getElementById("cb-chips"),
      kbList = document.getElementById("cb-kb");
  if (!log || !form || !input) return;

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function add(who, nodes) {
    var row = el("div", "cb-row cb-" + who), bub = el("div", "cb-bubble");
    nodes.forEach(function (n) { bub.appendChild(typeof n === "string" ? el("p", null, n) : n); });
    row.appendChild(bub); log.appendChild(row);
    log.scrollTop = log.scrollHeight;
    return bub;
  }
  function chip(text, cls) {
    var b = el("button", cls || "cb-chip", text);
    b.type = "button";
    b.addEventListener("click", function () { ask(text); });
    return b;
  }
  function showSource(id) {
    var d = document.getElementById("kb-" + id);
    if (!d) return;
    Array.prototype.forEach.call(kbList.querySelectorAll("details"), function (x) { x.open = false; x.classList.remove("cb-hit"); });
    d.open = true; d.classList.add("cb-hit");
    kbList.scrollTop = Math.max(0, d.offsetTop - 8); // scroll the list only, never the page
  }
  function answer(question) {
    var r = engine.search(question);
    if (r.kind === "empty") {
      return add("bot", ["Ask me something about Fernhollow Pottery Studio: classes, booking, fees, firing or visiting. The buttons below are a good start."]);
    }
    if (r.kind === "none") {
      var p = el("p", null, "I don't know: nothing in Fernhollow's content answers that, and I will not guess. On a client's site this is where the widget hands over to a person. If your question is about having a chatbot like this built, ");
      var a = el("a", null, "ask on Upwork"); a.href = UPWORK; a.rel = "noopener";
      p.appendChild(a); p.appendChild(document.createTextNode("."));
      var bub = add("bot", [el("span", "cb-badge cb-none", "No answer in the content"), p]);
      bub.parentNode.setAttribute("data-kind", "none");
      return bub;
    }
    var top = r.hits[0], c = top.chunk;
    var nodes = [el("span", "cb-badge cb-" + r.kind, r.kind === "strong" ? "Strong match" : "Closest match")];
    if (r.kind === "partial") nodes.push(el("p", "cb-hedge", "This is the closest passage I have. It may not cover every part of your question."));
    nodes.push(el("p", null, c.text));
    var src = el("button", "cb-src", "Source: " + c.source + " › " + c.title);
    src.type = "button";
    src.addEventListener("click", function () { showSource(c.id); });
    nodes.push(src);
    var why = el("details", "cb-why");
    why.appendChild(el("summary", null, "Why this answer"));
    why.appendChild(el("p", null, "Matched words: " + top.matched.join(", ") + ". Share of your question covered: " +
      Math.round(top.cover * 100) + "%. BM25 score " + top.score.toFixed(1) + ", best of " + engine.size + " passages."));
    nodes.push(why);
    var rel = r.hits.slice(1).filter(function (h) { return h.score >= top.score * 0.45; });
    if (rel.length) {
      var box = el("div", "cb-rel"); box.appendChild(el("span", null, "Related: "));
      rel.forEach(function (h) { box.appendChild(chip(h.chunk.ask[0], "cb-chip cb-chip-s")); });
      nodes.push(box);
    }
    var b2 = add("bot", nodes);
    b2.parentNode.setAttribute("data-kind", r.kind);
    b2.parentNode.setAttribute("data-source", c.id);
    showSource(c.id);
    return b2;
  }
  function ask(text) {
    text = String(text).trim().slice(0, 300);
    if (!text) return;
    add("user", [text]);
    answer(text);
  }
  form.addEventListener("submit", function (e) {
    e.preventDefault();
    var v = input.value; input.value = "";
    ask(v); input.focus();
  });
  kb.suggest.forEach(function (s) { chips.appendChild(chip(s)); });
  kb.chunks.forEach(function (c) {
    var d = el("details"); d.id = "kb-" + c.id;
    var s = el("summary"); s.appendChild(el("b", null, c.title)); s.appendChild(el("span", null, c.source));
    d.appendChild(s); d.appendChild(el("p", null, c.text));
    kbList.appendChild(d);
  });
  var cnt = document.getElementById("cb-count");
  if (cnt) {
    var srcs = {}; kb.chunks.forEach(function (c) { srcs[c.source] = 1; });
    cnt.textContent = kb.chunks.length + " passages from " + Object.keys(srcs).length + " sources";
  }
  add("bot", ["Hello. I answer questions about Fernhollow Pottery Studio from its own pages and documents, and I show the source every time. If the answer is not in there, I say so."]);
  // a link such as ?q=Do+you+take+cash#demo opens the page with that question already asked
  try {
    new URLSearchParams(location.search).getAll("q").slice(0, 3).forEach(ask);
  } catch (e) { /* older browser: no deep link */ }
})(typeof window !== "undefined" ? window : globalThis);
