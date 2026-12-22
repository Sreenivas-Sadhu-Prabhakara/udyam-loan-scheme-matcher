/* Page wiring for the loan-scheme matcher. Rules live in matcher.js. No network. */
(function () {
  "use strict";
  var M = window.Matcher;
  var KEY = "omsme-loan-scheme-matcher";
  var STEPS = 3;
  var $ = function (id) { return document.getElementById(id); };
  var all = function (sel) { return Array.prototype.slice.call(document.querySelectorAll(sel)); };
  var LABEL = { eligible: "Eligible", confirm: "Confirm", no: "Not a fit" };
  var MARK = { ok: "✓", bad: "✗", ask: "?" };

  function defaultParams() {
    var p = {};
    M.PARAM_META.forEach(function (m) { p[m.key] = M.paramString(m.key, M.DEFAULT_PARAMS[m.key]); });
    return p;
  }
  function defaults() {
    return {
      step: 1, done: false,
      q: { udyam: "micro", stage: "new", sector: "manufacturing", purpose: "both", area: "urban" },
      v: { loan: "", projectCost: "" },
      c: { woman: false, scst: false, otherSpecial: false, class8: true, tarunRepaid: false },
      t: {}, // ticked checklist items
      p: defaultParams()
    };
  }
  function example() {
    var s = defaults();
    s.q = { udyam: "none", stage: "new", sector: "manufacturing", purpose: "both", area: "rural" };
    s.v = { loan: "9,50,000", projectCost: "10,00,000" };
    s.c.woman = true;
    s.step = STEPS; s.done = true;
    return s;
  }

  var state;
  try { state = JSON.parse(localStorage.getItem(KEY)); } catch (e) { state = null; }
  if (!state || !state.q || !state.v || !state.c || !state.p || !state.t) state = defaults();
  // a limit added in a later version must not come back as "undefined"
  M.PARAM_META.forEach(function (m) { if (typeof state.p[m.key] !== "string") state.p[m.key] = defaultParams()[m.key]; });

  function save() { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* storage off: still works */ } }
  function text(id, s) { $(id).textContent = s; }
  function el(tag, cls, txt) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (txt != null) n.textContent = txt;
    return n;
  }

  // Build the editable limits once, from the same table the rules use.
  (function buildParams() {
    var host = $("params"), grid = null, group = null;
    M.PARAM_META.forEach(function (m) {
      if (m.group !== group) {
        group = m.group;
        host.appendChild(el("h3", null, group));
        grid = el("div", "pgrid");
        host.appendChild(grid);
      }
      var f = el("div", "field"), lab = el("label", null, m.label + " "), inp = el("input");
      lab.htmlFor = "p-" + m.key;
      lab.appendChild(el("span", "hint", m.unit === "pct" ? "%" : "₹ lakh"));
      inp.type = "text"; inp.inputMode = "decimal"; inp.id = "p-" + m.key; inp.autocomplete = "off";
      inp.setAttribute("data-p", m.key);
      f.appendChild(lab); f.appendChild(inp); grid.appendChild(f);
    });
  })();

  function fill() {
    all("[data-q]").forEach(function (b) {
      b.setAttribute("aria-pressed", state.q[b.getAttribute("data-q")] === b.getAttribute("data-v") ? "true" : "false");
    });
    all("[data-k]").forEach(function (n) { n.value = state.v[n.getAttribute("data-k")] || ""; });
    all("[data-c]").forEach(function (n) { n.checked = !!state.c[n.getAttribute("data-c")]; });
    all("[data-p]").forEach(function (n) { n.value = state.p[n.getAttribute("data-p")]; });
  }

  function showStep() {
    all("[data-step]").forEach(function (s) { s.hidden = Number(s.getAttribute("data-step")) !== state.step; });
    all("[data-go]").forEach(function (b) {
      if (Number(b.getAttribute("data-go")) === state.step) b.setAttribute("aria-current", "step"); else b.removeAttribute("aria-current");
    });
    $("back").disabled = state.step === 1;
    text("next", state.step === STEPS ? (state.done ? "Update my schemes" : "See my schemes") : "Next");
  }

  function query() {
    return {
      udyam: state.q.udyam, stage: state.q.stage, sector: state.q.sector, purpose: state.q.purpose,
      loan: M.parseRupees(state.v.loan), projectCost: M.parseRupees(state.v.projectCost),
      woman: state.c.woman, scst: state.c.scst, otherSpecial: state.c.otherSpecial,
      rural: state.q.area === "rural", class8: state.c.class8, tarunRepaid: state.c.tarunRepaid
    };
  }
  function params() {
    var P = {};
    M.PARAM_META.forEach(function (m) { P[m.key] = M.parseParam(m.key, state.p[m.key]); });
    return P;
  }

  // What must be right before leaving a step. Returns an error string or "".
  function stepError(step) {
    if (step !== 2) return "";
    var errs = M.validateQuery(query()).filter(function (e) { return /loan|cost/i.test(e); });
    return errs.join(" ");
  }

  function schemeCard(r) {
    var card = el("article", "scheme " + r.status);
    var head = el("header"), body = el("div");
    head.appendChild(el("span", "rk", String(r.rank)));
    body.appendChild(el("h3", null, r.name + (r.tier && r.status !== "no" ? " — " + r.tier : "")));
    body.appendChild(el("p", "what", r.what));
    head.appendChild(body);
    head.appendChild(el("span", "st " + r.status, LABEL[r.status]));
    card.appendChild(head);

    if (r.status !== "no") {
      var dl = el("dl", "facts");
      r.facts.forEach(function (f) {
        var row = el("div");
        row.appendChild(el("dt", null, f.k));
        row.appendChild(el("dd", null, f.v));
        dl.appendChild(row);
      });
      card.appendChild(dl);
    }
    // a ruled-out scheme shows only the reasons it is out
    var shown = r.status === "no" ? r.checks.filter(function (c) { return c.ok === false; }) : r.checks;
    var ul = el("ul", "conds");
    shown.forEach(function (c) {
      var kind = c.ok === true ? "ok" : c.ok === false ? "bad" : "ask";
      var li = el("li", kind), mk = el("span", "mk", MARK[kind]);
      mk.setAttribute("aria-label", kind === "ok" ? "Met" : kind === "bad" ? "Not met" : "To confirm");
      li.appendChild(mk);
      li.appendChild(el("span", null, c.text));
      ul.appendChild(li);
    });
    card.appendChild(ul);
    return card;
  }

  function render() {
    ["loan", "projectCost"].forEach(function (k) {
      var p = M.parseRupees(state.v[k]);
      document.querySelector('[data-echo="' + k + '"]').textContent = p === null ? "Not a number" : (p > 0n ? "= " + M.formatScale(p) : "");
    });
    showStep();
    var stale = M.rbiOutdated(params());
    text("stale-t", stale);
    $("stale").hidden = !stale;

    var box = $("errors"), res = $("results");
    if (!state.done) { box.hidden = true; res.hidden = true; return; }

    var out = M.match(query(), params());
    box.hidden = !out.errors.length;
    box.textContent = out.errors.join(" ");
    res.hidden = !!out.errors.length;
    if (out.errors.length) {
      text("best-k", "Fix the inputs"); text("best", "—"); text("best-sub", "See the message below.");
      ["r-loan", "r-cost", "r-tier", "r-subsidy", "r-count"].forEach(function (id) { text(id, "—"); });
      text("r-cost-n", "");
      return;
    }

    var s = out.summary, find = function (id) { return out.results.filter(function (r) { return r.id === id; })[0]; };
    var mudra = find("mudra"), pmegp = find("pmegp");
    text("best-k", s.best ? "Start with" : "None of the four fits");
    text("best", s.best ? s.best.short : "No match");
    text("best-sub", s.best ? s.best.what
      : s.farming ? "These schemes do not lend for crop cultivation. Ask your bank about the Kisan Credit Card."
      : "See the reasons below. An ordinary bank or NBFC business loan may still be open to you.");
    text("r-loan", M.formatRupees(s.loan));
    text("r-cost", M.formatRupees(s.projectCost));
    text("r-cost-n", s.costAssumed ? "(taken as the loan)" : "");
    text("r-tier", mudra.status === "no" ? "—" : mudra.tier);
    text("r-subsidy", pmegp.status === "no" ? "—" : M.formatRupees(pmegp.subsidy));
    text("r-count", s.eligible + " / " + s.confirm);

    var host = $("schemes");
    host.textContent = "";
    out.results.forEach(function (r) { host.appendChild(schemeCard(r)); });

    $("udyam-todo").hidden = !(state.q.udyam === "none" && out.checklist.length);
    var list = $("checklist");
    list.textContent = "";
    if (!out.checklist.length) list.appendChild(el("li", "fine", "No scheme is in play, so there is nothing to collect yet."));
    out.checklist.forEach(function (d) {
      var li = el("li"), lab = el("label"), box2 = el("input"), body = el("span");
      box2.type = "checkbox"; box2.checked = !!state.t[d.id]; box2.setAttribute("data-t", d.id);
      body.appendChild(document.createTextNode(d.text));
      body.appendChild(el("span", "for", "For " + d.schemes.join(" · ")));
      lab.appendChild(box2); lab.appendChild(body); li.appendChild(lab); list.appendChild(li);
    });
  }

  function go(step, focus) {
    state.step = Math.max(1, Math.min(STEPS, step));
    save(); render();
    if (focus) document.querySelector('[data-step="' + state.step + '"] h3').focus();
  }

  // Events.
  document.addEventListener("click", function (e) {
    var b = e.target.closest("[data-q]");
    if (b) { state.q[b.getAttribute("data-q")] = b.getAttribute("data-v"); fill(); save(); render(); return; }
    b = e.target.closest("[data-go]");
    if (b) {
      var to = Number(b.getAttribute("data-go")), err = to > 2 ? stepError(2) : "";
      text("step-err", err);
      go(err ? 2 : to, true);
    }
  });
  document.addEventListener("input", function (e) {
    var n = e.target, k;
    if ((k = n.getAttribute("data-k"))) { state.v[k] = n.value; text("step-err", ""); }
    else if ((k = n.getAttribute("data-p"))) state.p[k] = n.value;
    else return;
    save(); render();
  });
  document.addEventListener("change", function (e) {
    var n = e.target, k;
    if (n.type !== "checkbox") return;
    if ((k = n.getAttribute("data-c"))) { state.c[k] = n.checked; save(); render(); }
    else if ((k = n.getAttribute("data-t"))) { state.t[k] = n.checked; save(); } // no re-render: keep focus on the box
  });
  $("back").addEventListener("click", function () { text("step-err", ""); go(state.step - 1, true); });
  $("next").addEventListener("click", function () {
    var err = stepError(state.step) || (state.step === STEPS ? stepError(2) : "");
    text("step-err", err);
    if (err) { if (state.step !== 2) go(2, true); return; }
    if (state.step < STEPS) { go(state.step + 1, true); return; }
    state.done = true; save(); render();
    if (!$("results").hidden) { $("ranked-h").focus(); $("ranked-h").scrollIntoView({ block: "start" }); }
  });
  $("example").addEventListener("click", function () { var p = state.p; state = example(); state.p = p; fill(); save(); render(); });
  $("reset").addEventListener("click", function () { var p = state.p; state = defaults(); state.p = p; text("step-err", ""); fill(); save(); render(); });
  $("params-reset").addEventListener("click", function () { state.p = defaultParams(); fill(); save(); render(); });
  $("stale-fix").addEventListener("click", function () {
    state.p.rbiCollateralFree = defaultParams().rbiCollateralFree; fill(); save(); render(); $("wiz-h").focus();
  });
  $("print").addEventListener("click", function () { window.print(); });

  fill();
  render();
})();
