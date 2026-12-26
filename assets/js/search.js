/* Search.
   - Shared helpers (window.SiteSearch), also used by the content editor (admin.js)
   - The search window of the public website: reads what is on the page, so new
     papers, projects and text from the editor are found without any change here. */
(function (g) {
  "use strict";

  function esc(s) { return g.PortfolioCore.esc(s); }

  /* Text without HTML tags. A <template> is inert: nothing in it loads or runs. */
  function plain(html) {
    var t = document.createElement("template");
    t.innerHTML = String(html == null ? "" : html);
    return t.content.textContent.replace(/\s+/g, " ").trim();
  }

  function norm(s) {
    return String(s || "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
      .replace(/[^\p{L}\p{M}\p{N}]+/gu, " ").trim();
  }
  /* "Ph.D." is also found as "phd", "XLM-RoBERTa" as "xlmroberta" */
  function hay(s) { return " " + norm(s) + " " + norm(String(s || "").replace(/[.\-]/g, "")) + " "; }

  /* items: [{ title, text, section, ... }]. Every typed word must be found; title matches come first. */
  function find(items, query) {
    var words = norm(query).split(" ").filter(Boolean);
    if (!words.length) return [];
    var phrase = words.join(" ");
    return items.map(function (it, i) {
      var title = hay(it.title), all = title + hay(it.text) + hay(it.section);
      var score = 0;
      for (var k = 0; k < words.length; k++) {
        var w = words[k];
        if (all.indexOf(w) < 0) return null;
        score += title.indexOf(" " + w) > -1 ? 4 : title.indexOf(w) > -1 ? 2 : all.indexOf(" " + w) > -1 ? 1 : 0;
      }
      if (title.indexOf(phrase) > -1) score += 5;
      return { it: it, score: score, i: i };
    }).filter(Boolean).sort(function (a, b) { return b.score - a.score || a.i - b.i; })
      .map(function (r) { return r.it; });
  }

  function wordsRe(query) {
    var words = String(query).split(/[^\p{L}\p{M}\p{N}]+/u).filter(Boolean)
      .sort(function (a, b) { return b.length - a.length; });
    return words.length ? new RegExp("(" + words.join("|") + ")", "giu") : null;
  }
  function mark(text, query) {
    var re = wordsRe(query);
    if (!re) return esc(text);
    return String(text).split(re).map(function (part, i) {
      return i % 2 ? "<mark>" + esc(part) + "</mark>" : esc(part);
    }).join("");
  }
  /* The part of a long text around the first match */
  function snippet(text, query) {
    var re = wordsRe(query), max = 130;
    text = String(text || "");
    if (text.length <= max) return text;
    var at = re ? text.search(re) : 0;
    var from = at > 50 ? text.indexOf(" ", at - 45) + 1 : 0;
    return (from ? "… " : "") + text.slice(from, from + max).trim() + (from + max < text.length ? " …" : "");
  }

  function resultsHtml(list, query) {
    return list.map(function (it, i) {
      var sub = snippet(it.text, query);
      return '<li><button type="button" class="ss-hit" data-hit="' + i + '">' +
        '<span class="ss-where">' + esc(it.section) + '</span>' +
        '<b>' + mark(snippet(it.title, query), query) + '</b>' +
        (sub ? '<span class="ss-text">' + mark(sub, query) + '</span>' : "") +
        '</button></li>';
    }).join("");
  }

  /* Up / Down between the box and the results; Enter in the box opens the first one */
  function bindKeys(input, list) {
    function move(e) {
      if (e.isComposing) return;
      var hits = Array.from(list.querySelectorAll(".ss-hit"));
      if (!hits.length) return;
      var at = hits.indexOf(document.activeElement);
      if (e.key === "ArrowDown") { e.preventDefault(); hits[Math.min(at + 1, hits.length - 1)].focus(); }
      else if (e.key === "ArrowUp") { e.preventDefault(); (at > 0 ? hits[at - 1] : input).focus(); }
      else if (e.key === "Enter" && e.target === input) { e.preventDefault(); hits[0].click(); }
    }
    input.addEventListener("keydown", move);
    list.addEventListener("keydown", move);
  }

  /* Scroll to an element below the fixed header and highlight it for a moment */
  function goTo(el, offset) {
    var calm = g.matchMedia("(prefers-reduced-motion: reduce)").matches;
    var y = el.getBoundingClientRect().top + g.pageYOffset - offset;
    g.scrollTo({ top: Math.max(0, y), behavior: calm ? "auto" : "smooth" });
    document.querySelectorAll(".ss-found").forEach(function (x) { x.classList.remove("ss-found"); });
    el.classList.add("ss-found");
    clearTimeout(goTo._t);
    goTo._t = setTimeout(function () { el.classList.remove("ss-found"); }, 3500);
  }

  g.SiteSearch = { plain: plain, find: find, resultsHtml: resultsHtml, bindKeys: bindKeys, goTo: goTo };

  /* ---------------- public website ---------------- */
  var dlg = document.getElementById("ss-dialog");
  if (!dlg || !dlg.showModal) return;
  var input = document.getElementById("ss-input");
  var list = document.getElementById("ss-results");
  var info = document.getElementById("ss-info");
  var HINT = info.textContent;
  var LIMIT = 30;
  var hits = [];
  var waiting = null;

  /* section name, blocks to look in, where the title of a block is (none: its first words are the title) */
  var BLOCKS = [
    ["Overview", "#hero-role, #hero-affil, .goal-box, #hero-headline, #cv-btn"],
    ["Overview", "#profile-links a"],
    ["Overview", "#snapshot-list > li"],
    ["Overview", "#metrics > *"],
    ["About", "#profile-paragraphs > p, #profile-tags > .tag"],
    ["About", "#profile-cards > .ev-card", "h3"],
    ["Updates", "#news-list > .sys-row", "p"],
    ["Research Plan", "#future-plan-lead"],
    ["Research Plan", "#future-plan-list > .future-card", "h3"],
    ["Education", "#education-list > .edu-card", "h3"],
    ["Experience", "#experience-list > .experience-card", "h3"],
    ["Honors", "#honors-list li"],
    ["Skills", "#skills-list > .sk-card", "h3"],
    ["References", "#references-note"],
    ["References", "#references-list > .reference-card", "h3"],
    ["Contact", "#contact-list > .final-contact-card", "strong"]
  ];

  /* Visible text with a space between neighbouring elements ("Year2024" -> "Year 2024") */
  function textOf(el, skip) {
    var out = [], node;
    var walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    while ((node = walk.nextNode())) {
      if (!(skip && skip.contains(node)) && !node.parentElement.closest(".ref-n,.future-n,.ev-n,.edu-index,.sys-n,.skill-icon,.final-contact-icon")) out.push(node.nodeValue);
    }
    return out.join(" ").replace(/\s+/g, " ").trim();
  }

  function buildIndex() {
    var items = [];
    document.querySelectorAll("#sb-nav a[href^='#']").forEach(function (a) {
      var sec = document.querySelector(a.getAttribute("href"));
      var name = a.children[1].textContent.trim();
      if (sec && !sec.hidden) items.push({ section: "Section", title: name, text: "", el: function () { return sec; } });
    });
    BLOCKS.forEach(function (b) {
      document.querySelectorAll(b[1]).forEach(function (el) {
        if (el.closest("[hidden]")) return;
        var head = b[2] && el.querySelector(b[2]);
        var title = textOf(head || el);
        if (title) items.push({ section: b[0], title: title, text: head ? textOf(el, head) : "", el: function () { return el; } });
      });
    });
    /* Papers and projects come from the data: a filter button may have taken some off the page */
    var C = g.PortfolioCore, D = g.PORTFOLIO_DATA;
    function join(a) { return plain(a.filter(Boolean).join(" · ")); }
    C.websitePubs(D).forEach(function (p) {
      items.push({
        section: "Publications", title: plain(p.title),
        text: join([p.status, p.year, p.authors, p.venue || p.conference, p.area, p.role, p.type, p.publisher, p.doi, p.detail, p.keywords]),
        el: function () { return card("#pub-list", ".pub-card", "pub", p.title); }
      });
    });
    C.websiteProjects(D).forEach(function (p) {
      items.push({
        section: "Projects", title: plain(p.title),
        text: join([p.type, p.category, p.description].concat(p.highlights || [], p.tools || [])),
        el: function () { return card("#project-list", ".proj-card", "project", p.title); }
      });
    });
    return items;
  }

  function card(listSel, cardSel, scope, title) {
    var want = plain(title);
    function look() {
      return Array.from(document.querySelectorAll(listSel + " " + cardSel)).find(function (c) {
        return plain(c.querySelector("h3").innerHTML) === want;
      });
    }
    var el = look();
    if (!el) {
      document.querySelector('.filt[data-scope="' + scope + '"][data-filter="all"]').click();
      el = look();
    }
    return el || document.querySelector(listSel);
  }

  function run() {
    clearTimeout(waiting);
    var q = input.value.trim();
    hits = [];
    if (!q) { list.innerHTML = ""; info.textContent = HINT; return; }
    if (!g.PORTFOLIO_DATA) {          // the content is still on its way
      list.innerHTML = ""; info.textContent = "Loading…";
      waiting = setTimeout(run, 300);
      return;
    }
    var found = find(buildIndex(), q);
    hits = found.slice(0, LIMIT);
    list.innerHTML = resultsHtml(hits, q);
    list.scrollTop = 0;
    info.textContent = !found.length ? "Nothing found for “" + q + "”."
      : found.length > LIMIT ? "First " + LIMIT + " of " + found.length + " results"
      : found.length + (found.length === 1 ? " result" : " results");
  }

  function open() {
    if (dlg.open) return;
    dlg.showModal();
    input.focus();
    input.select();
    run();
  }

  document.querySelectorAll("[data-ss-open]").forEach(function (b) { b.addEventListener("click", open); });
  document.addEventListener("keydown", function (e) {
    if (e.key !== "/" || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.target.closest && e.target.closest("input, textarea, select, [contenteditable]")) return;
    e.preventDefault();
    open();
  });
  input.addEventListener("input", run);
  bindKeys(input, list);
  /* Without this, Chrome uses the first Escape only to empty the box */
  dlg.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && !e.isComposing) { e.preventDefault(); dlg.close(); }
  });
  document.getElementById("ss-close").addEventListener("click", function () { dlg.close(); });
  dlg.addEventListener("click", function (e) { if (e.target === dlg) dlg.close(); });
  dlg.addEventListener("close", function () { clearTimeout(waiting); });
  list.addEventListener("click", function (e) {
    var b = e.target.closest("[data-hit]");
    if (!b) return;
    var hit = hits[+b.dataset.hit];
    dlg.close();
    goTo(hit.el(), 112);
  });
})(window);
