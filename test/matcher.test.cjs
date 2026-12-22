"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const M = require("../assets/matcher.js");

const rs = (s) => M.parseRupees(s);
const lakh = (s) => M.parseLakh(s);
const D = M.DEFAULT_PARAMS;
const base = {
  udyam: "micro", stage: "new", sector: "manufacturing", purpose: "both",
  loan: lakh("9.5"), projectCost: lakh("10"),
  woman: false, scst: false, otherSpecial: false, rural: false, class8: true, tarunRepaid: false
};
const q = (over) => Object.assign({}, base, over);
const by = (out, id) => out.results.find((r) => r.id === id);
const ids = (out) => out.results.map((r) => r.id);

test("parsers: rupees, lakh and percent into exact integers", () => {
  assert.equal(rs("1,50,000.50"), 15000050n);
  assert.equal(rs(""), 0n);
  assert.equal(rs("0.005"), 1n); // half-up on the third decimal
  assert.equal(rs("-5"), null);
  assert.equal(rs("abc"), null);
  assert.equal(rs("."), null);
  assert.equal(lakh("0.5"), 5000000n);
  assert.equal(lakh("1000"), 10n * M.CRORE);
  assert.equal(M.parsePct("15"), 1500n);
  assert.equal(M.parsePct("12.5"), 1250n);
});

test("formatting uses Indian grouping and lakh/crore words", () => {
  assert.equal(M.formatRupees(rs("12345678")), "₹1,23,45,678");
  assert.equal(M.formatRupees(rs("350000.5")), "₹3,50,000.50");
  assert.equal(M.formatScale(lakh("0.5")), "₹50,000");
  assert.equal(M.formatScale(lakh("9.5")), "₹9.5 lakh");
  assert.equal(M.formatScale(10n * M.CRORE), "₹10 crore");
  assert.equal(M.formatPct(8500n), "85%");
  assert.equal(M.formatPct(1250n), "12.5%");
});

test("every default parameter round-trips through its edit string", () => {
  for (const m of M.PARAM_META) {
    assert.equal(M.parseParam(m.key, M.paramString(m.key, D[m.key])), D[m.key], m.key);
  }
  assert.equal(M.paramString("mudraShishu", D.mudraShishu), "0.5");
  assert.equal(M.paramString("cgtmseCeiling", D.cgtmseCeiling), "1000");
  assert.equal(M.paramString("pmegpGenUrban", D.pmegpGenUrban), "15");
  assert.equal(Object.keys(D).length, M.PARAM_META.length);
});

test("MUDRA bands are inclusive at each ceiling", () => {
  assert.equal(M.mudraTier(rs("50000"), D), "Shishu");
  assert.equal(M.mudraTier(rs("50000.01"), D), "Kishore");
  assert.equal(M.mudraTier(lakh("5"), D), "Kishore");
  assert.equal(M.mudraTier(rs("500000.01"), D), "Tarun");
  assert.equal(M.mudraTier(lakh("10"), D), "Tarun");
  assert.equal(M.mudraTier(lakh("20"), D), "Tarun Plus");
  assert.equal(M.mudraTier(rs("2000000.01"), D), null);
});

test("MUDRA: Tarun Plus only for borrowers who repaid a Tarun loan", () => {
  const big = { loan: lakh("15"), projectCost: 0n };
  assert.equal(M.mudra(q(big), D).status, "no");
  const ok = M.mudra(q(Object.assign({ tarunRepaid: true }, big)), D);
  assert.equal(ok.status, "eligible");
  assert.equal(ok.tier, "Tarun Plus");
  assert.ok(ok.docs.includes("tarun"));
  assert.equal(M.mudra(q({ loan: lakh("25"), projectCost: 0n, tarunRepaid: true }), D).status, "no");
});

test("MUDRA: medium enterprises and crop farming are out; allied activities are in", () => {
  assert.equal(M.mudra(q({ udyam: "medium" }), D).status, "no");
  assert.equal(M.mudra(q({ sector: "farming" }), D).status, "no");
  assert.equal(M.mudra(q({ sector: "allied" }), D).status, "eligible");
  assert.equal(M.mudra(q({ udyam: "none", stage: "existing", sector: "trading", purpose: "wc" }), D).status, "eligible");
});

test("PMEGP subsidy: the four rate cells and the own contribution", () => {
  const f = (over) => M.pmegpFigures(q(over), D);
  // ₹10 lakh project
  assert.equal(f({}).subsidy, lakh("1.5"));                              // general urban 15%
  assert.equal(f({ rural: true }).subsidy, lakh("2.5"));                 // general rural 25%
  assert.equal(f({ woman: true }).subsidy, lakh("2.5"));                 // special urban 25%
  assert.equal(f({ scst: true, rural: true }).subsidy, lakh("3.5"));     // special rural 35%
  assert.equal(f({ otherSpecial: true, rural: true }).subsidy, lakh("3.5"));
  assert.equal(f({}).own, lakh("1"));                                    // general 10%
  assert.equal(f({ woman: true }).own, lakh("0.5"));                     // special 5%
});

test("PMEGP worked example: woman, rural, ₹10 lakh project", () => {
  const f = M.pmegpFigures(q({ woman: true, rural: true }), D);
  assert.equal(f.subsidy, lakh("3.5"));
  assert.equal(f.own, lakh("0.5"));
  assert.equal(f.bankLoan, lakh("9.5"));
  assert.equal(f.netLoan, lakh("6"));
  assert.equal(f.own + f.bankLoan, f.eligibleCost); // nothing lost to rounding
  assert.equal(f.aboveCap, 0n);
});

test("PMEGP: subsidy is capped at the maximum project cost for the sector", () => {
  const mfg = M.pmegpFigures(q({ loan: lakh("70"), projectCost: lakh("80") }), D);
  assert.equal(mfg.eligibleCost, lakh("50"));
  assert.equal(mfg.subsidy, lakh("7.5"));
  assert.equal(mfg.aboveCap, lakh("30"));
  const svc = M.pmegpFigures(q({ sector: "services", loan: lakh("25"), projectCost: lakh("30") }), D);
  assert.equal(svc.eligibleCost, lakh("20"));
  assert.equal(svc.subsidy, lakh("3"));
  assert.equal(M.pmegp(q({ loan: lakh("70"), projectCost: lakh("80") }), D).status, "eligible");
});

test("PMEGP: odd amounts round to the paisa and still add up", () => {
  const f = M.pmegpFigures(q({ loan: rs("333333.33"), projectCost: rs("333333.33") }), D);
  assert.equal(f.subsidy, rs("50000.00")); // 15% of 3,33,333.33 = 49,999.9995 -> half-up
  assert.equal(f.own, rs("33333.33"));
  assert.equal(f.own + f.bankLoan, f.eligibleCost);
  assert.equal(f.netLoan + f.subsidy, f.bankLoan);
});

test("PMEGP: new units with capital expenditure only", () => {
  assert.equal(M.pmegp(q({}), D).status, "eligible");
  assert.equal(M.pmegp(q({ stage: "existing" }), D).status, "no");
  assert.equal(M.pmegp(q({ purpose: "wc" }), D).status, "no");
  assert.equal(M.pmegp(q({ sector: "farming" }), D).status, "no");
  assert.equal(M.pmegp(q({ sector: "trading" }), D).status, "confirm");
  assert.equal(M.pmegp(q({ sector: "allied" }), D).status, "confirm");
});

test("PMEGP: class VIII is needed only above the threshold", () => {
  const no8 = { class8: false };
  assert.equal(M.pmegp(q(no8), D).status, "eligible"); // ₹10 lakh manufacturing: at the limit, not above
  assert.equal(M.pmegp(q(Object.assign({ loan: lakh("11"), projectCost: lakh("12") }, no8)), D).status, "no");
  assert.equal(M.pmegp(q(Object.assign({ sector: "services", loan: lakh("5"), projectCost: lakh("5") }, no8)), D).status, "eligible");
  assert.equal(M.pmegp(q(Object.assign({ sector: "services", loan: lakh("6"), projectCost: lakh("6") }, no8)), D).status, "no");
  assert.ok(M.pmegp(q({ loan: lakh("11"), projectCost: lakh("12") }), D).docs.includes("education"));
  assert.ok(!M.pmegp(q({}), D).docs.includes("education"));
});

test("PMEGP: collateral-free when the bank loan, not the project cost, is within the RBI limit", () => {
  assert.equal(M.pmegp(q({}), D).collateralFree, true);
  assert.equal(M.pmegp(q({ loan: lakh("11"), projectCost: lakh("12") }), D).collateralFree, true); // was false at ₹10 lakh
  assert.equal(M.pmegp(q({ loan: lakh("19"), projectCost: lakh("20") }), D).collateralFree, true);
  const at = (o) => M.pmegp(q(o), D);
  // general category pays 10%: a ₹21 lakh project is a ₹18.9 lakh bank loan
  assert.equal(at({ loan: rs("1890000"), projectCost: lakh("21") }).collateralFree, true);
  assert.match(fact(at({ loan: rs("1890000"), projectCost: lakh("21") }), "Collateral"), /^None under RBI rules: your bank loan of ₹18,90,000 is within the limit \(₹20 lakh/);
  // woman, 5% own share: ₹21,05,263.15 project = ₹19,99,999.99 loan; ₹21,05,263.17 = ₹20,00,000.01
  assert.equal(at({ woman: true, loan: lakh("19"), projectCost: rs("2105263.15") }).collateralFree, true);
  assert.equal(at({ woman: true, loan: lakh("19"), projectCost: rs("2105263.17") }).collateralFree, false);
  assert.match(fact(at({ loan: lakh("27"), projectCost: lakh("30") }), "Collateral"), /Your bank loan of ₹27,00,000 is above the RBI collateral-free limit \(₹20 lakh/);
  // service cap ₹20 lakh: the PMEGP part is ₹18 lakh, but the whole borrowing is ₹25 lakh
  assert.equal(at({ sector: "services", loan: lakh("25"), projectCost: lakh("30") }).collateralFree, false);
});

const fact = (r, k) => r.facts.find((f) => f.k === k).v;

test("RBI limit: ₹20 lakh from 1 April 2026, ₹10 lakh for loans sanctioned earlier", () => {
  assert.equal(D.rbiCollateralFree, lakh("20"));
  const loan = (l, P) => fact(M.cgtmse(q({ loan: l, projectCost: 0n }), P), "Collateral");
  assert.match(loan(lakh("20"), D), /up to ₹20 lakh, for loans sanctioned or renewed on or after 1 April 2026/);
  assert.doesNotMatch(loan(lakh("20") + 1n, D), /RBI/);
  const old = Object.assign({}, D, { rbiCollateralFree: lakh("10") });
  assert.match(loan(lakh("10"), old), /up to ₹10 lakh, for loans sanctioned before 1 April 2026 and not renewed since/);
  assert.doesNotMatch(loan(lakh("10") + 1n, old), /RBI/);
  assert.doesNotMatch(loan(lakh("10"), Object.assign({}, D, { rbiCollateralFree: lakh("25") })), /April/); // a bank's own limit carries no date
  assert.match(fact(M.pmegp(q({}), D), "Collateral"), /None under RBI rules: .*₹20 lakh, .*not regional rural banks/);
  // someone who kept the old figure still sees the limit for a new loan beside it
  assert.match(fact(M.pmegp(q({ loan: rs("1890000"), projectCost: lakh("21") }), old), "Collateral"), /₹10 lakh, .*for a loan sanctioned now it is ₹20 lakh/);
});

test("a saved ₹10 lakh limit is reported as out of date, other figures are not", () => {
  const p = (l) => Object.assign({}, D, { rbiCollateralFree: l });
  assert.match(M.rbiOutdated(p(M.parseParam("rbiCollateralFree", "10.0"))), /out of date: it is ₹20 lakh for loans sanctioned or renewed on or after 1 April 2026/);
  assert.equal(M.rbiOutdated(D), "");
  assert.equal(M.rbiOutdated(p(lakh("25"))), "");
  assert.equal(M.rbiOutdated(p(null)), "");
});

test("CGTMSE: the lower caps of other lenders are named beside the bank ceiling", () => {
  const r = M.cgtmse(q({ udyam: "small", loan: 3n * M.CRORE, projectCost: 0n }), D);
  assert.match(fact(r, "Limit"), /₹2 crore at a small finance bank, regional rural bank, co-operative bank.*₹50 lakh at a microfinance/);
  assert.ok(r.checks.some((c) => /₹3 crore is within .* at a public, private or foreign bank/.test(c.text)));
});

test("PMEGP: the subsidy line says how far the scheme is approved", () => {
  assert.match(fact(M.pmegp(q({}), D), "Subsidy"), /last approval we found for PMEGP runs to 31 March 2026.*28 October 2026.*before you count on it/);
});

test("an amount just past a limit is not rounded back to the limit", () => {
  const bad = (r) => r.checks.filter((c) => c.ok === false).map((c) => c.text).join(" ");
  assert.match(bad(M.mudra(q({ loan: rs("2000001"), projectCost: 0n }), D)), /₹20,00,001 is above the MUDRA ceiling/);
  assert.match(bad(M.cgtmse(q({ loan: 10n * M.CRORE + 100n, projectCost: 0n }), D)), /₹10,00,00,001 is above/);
  assert.match(bad(M.standup(q({ woman: true, loan: rs("999999"), projectCost: 0n }), D)), /₹9,99,999 is below/);
});

test("CGTMSE: MSEs only, ceiling per borrower, trade covered, allied needs confirming", () => {
  assert.equal(M.cgtmse(q({}), D).status, "eligible");
  assert.equal(M.cgtmse(q({ udyam: "medium" }), D).status, "no");
  assert.equal(M.cgtmse(q({ sector: "farming" }), D).status, "no");
  assert.equal(M.cgtmse(q({ sector: "trading" }), D).status, "eligible");
  assert.equal(M.cgtmse(q({ sector: "allied" }), D).status, "confirm");
  assert.equal(M.cgtmse(q({ loan: 10n * M.CRORE, projectCost: 0n }), D).status, "eligible");
  assert.equal(M.cgtmse(q({ loan: 10n * M.CRORE + 1n, projectCost: 0n }), D).status, "no");
});

test("CGTMSE: the ceiling is a parameter", () => {
  const old = Object.assign({}, D, { cgtmseCeiling: 5n * M.CRORE });
  const seven = q({ udyam: "small", stage: "existing", loan: 7n * M.CRORE, projectCost: 0n });
  assert.equal(M.cgtmse(seven, D).status, "eligible");
  assert.equal(M.cgtmse(seven, old).status, "no");
});

test("Stand-Up India: SC/ST or women, greenfield, ₹10 lakh to ₹1 crore", () => {
  const ok = { scst: true, sector: "services", loan: lakh("50"), projectCost: lakh("60") };
  assert.equal(M.standup(q(ok), D).status, "confirm"); // never better than confirm: scheme period
  assert.equal(M.standup(q(Object.assign({}, ok, { scst: false })), D).status, "no");
  assert.equal(M.standup(q(Object.assign({}, ok, { scst: false, woman: true })), D).status, "confirm");
  assert.equal(M.standup(q(Object.assign({}, ok, { scst: false, otherSpecial: true })), D).status, "no");
  assert.equal(M.standup(q(Object.assign({}, ok, { stage: "existing" })), D).status, "no");
  assert.equal(M.standup(q(Object.assign({}, ok, { sector: "farming" })), D).status, "no");
  assert.equal(M.standup(q(Object.assign({}, ok, { sector: "trading" })), D).status, "confirm");
});

test("Stand-Up India: band edges and the 85% of project cost rule", () => {
  const w = (loan, cost) => M.standup(q({ woman: true, loan: loan, projectCost: cost }), D).status;
  assert.equal(w(lakh("10"), 0n), "confirm");
  assert.equal(w(rs("999999.99"), 0n), "no");
  assert.equal(w(M.CRORE, 0n), "confirm");
  assert.equal(w(M.CRORE + 1n, 0n), "no");
  assert.equal(w(lakh("51"), lakh("60")), "confirm"); // exactly 85%
  assert.equal(w(rs("5100000.01"), lakh("60")), "no");
  const over = M.standup(q({ woman: true, loan: lakh("55"), projectCost: lakh("60") }), D);
  assert.ok(over.checks.some((c) => c.ok === false && c.text.includes("₹4,00,000")));
});

test("ranking: eligible first, then subsidy, then collateral-free", () => {
  const out = M.match(q({ woman: true, rural: true }), D);
  assert.deepEqual(out.errors, []);
  assert.deepEqual(ids(out), ["pmegp", "mudra", "cgtmse", "standup"]);
  assert.deepEqual(out.results.map((r) => r.rank), [1, 2, 3, 4]);
  assert.equal(by(out, "standup").status, "no"); // ₹9.5 lakh is below the band
  assert.equal(out.summary.best.id, "pmegp");
  assert.equal(out.summary.eligible, 3);
  assert.equal(out.summary.confirm, 0);
});

test("ranking: a confirm ranks below an eligible, above a no", () => {
  const out = M.match(q({ udyam: "small", stage: "existing", sector: "allied", purpose: "wc", loan: lakh("3"), projectCost: 0n }), D);
  assert.deepEqual(ids(out), ["mudra", "cgtmse", "pmegp", "standup"]);
  assert.deepEqual(out.results.map((r) => r.status), ["eligible", "confirm", "no", "no"]);
  assert.equal(by(out, "mudra").tier, "Kishore");
  assert.equal(out.summary.costAssumed, true);
});

test("ranking: Stand-Up India (confirm) sits between eligible and ruled-out schemes", () => {
  const out = M.match(q({ scst: true, sector: "services", loan: lakh("50"), projectCost: lakh("60") }), D);
  assert.deepEqual(out.results.map((r) => r.id + ":" + r.status), ["pmegp:eligible", "cgtmse:eligible", "standup:confirm", "mudra:no"]);
});

test("crop farming matches none of the four", () => {
  const out = M.match(q({ sector: "farming" }), D);
  assert.ok(out.results.every((r) => r.status === "no"));
  assert.equal(out.summary.best, null);
  assert.equal(out.summary.farming, true);
  assert.deepEqual(out.checklist, []);
});

test("a medium enterprise that is already running matches nothing here", () => {
  const out = M.match(q({ udyam: "medium", stage: "existing", loan: 2n * M.CRORE, projectCost: 0n }), D);
  assert.ok(out.results.every((r) => r.status === "no"));
});

test("checklist: one de-duplicated list, only from schemes still in play", () => {
  const out = M.match(q({ scst: true, rural: true }), D);
  const list = out.checklist.map((d) => d.id);
  assert.equal(new Set(list).size, list.length);
  assert.deepEqual(out.checklist.find((d) => d.id === "kyc").schemes, ["PMEGP", "MUDRA", "CGTMSE"]);
  assert.deepEqual(out.checklist.find((d) => d.id === "edp").schemes, ["PMEGP"]);
  for (const id of ["category", "rural", "quotes", "plan"]) assert.ok(list.includes(id), id);
  for (const id of ["nodefault", "share", "financials", "tarun", "education"]) assert.ok(!list.includes(id), id); // Stand-Up is ruled out; unit is new
  const order = M.DOCS.map((d) => d.id);
  assert.deepEqual(list, order.filter((id) => list.includes(id)));
});

test("checklist: existing unit, working capital only", () => {
  const out = M.match(q({ stage: "existing", purpose: "wc", loan: rs("40000"), projectCost: 0n }), D);
  const list = out.checklist.map((d) => d.id);
  assert.ok(list.includes("financials"));
  assert.ok(!list.includes("quotes"));
  assert.ok(!list.includes("edp"));
  assert.deepEqual(out.checklist.find((d) => d.id === "plan").schemes, ["CGTMSE"]); // Shishu needs no project report
});

test("every document a scheme asks for exists in the catalogue", () => {
  const known = new Set(M.DOCS.map((d) => d.id));
  const cases = [q({}), q({ scst: true, rural: true, loan: lakh("15"), projectCost: lakh("18"), tarunRepaid: true }), q({ stage: "existing", purpose: "wc" })];
  for (const c of cases) for (const r of M.match(c, D).results) for (const d of r.docs) assert.ok(known.has(d), r.id + " → " + d);
});

test("validation: query", () => {
  assert.match(M.match(q({ loan: 0n }), D).errors[0], /loan amount/);
  assert.match(M.match(q({ loan: null }), D).errors[0], /number of rupees/);
  assert.match(M.match(q({ projectCost: lakh("5") }), D).errors[0], /cannot be less than the loan/);
  assert.match(M.match(q({ sector: "mining" }), D).errors[0], /sector/);
  assert.equal(M.match(q({ loan: 0n }), D).results.length, 0);
});

test("validation: parameters", () => {
  const p = (over) => M.validateParams(Object.assign({}, D, over));
  assert.deepEqual(p({}), []);
  assert.match(p({ mudraKishore: lakh("0.1") })[0], /MUDRA bands must rise/);
  assert.match(p({ suiMin: 2n * M.CRORE })[0], /Stand-Up India/);
  assert.match(p({ suiLoanShare: 10001n })[0], /100%/);
  assert.match(p({ cgtmseCeiling: null })[0], /CGTMSE guarantee ceiling/);
  assert.equal(p({ pmegpOwnGen: 9000n }).length, 1); // two failing pairs, one message
  assert.match(M.match(q({}), Object.assign({}, D, { suiLoanShare: null })).errors[0], /Check the limit/);
});

test("match defaults to the built-in parameters", () => {
  assert.deepEqual(ids(M.match(q({}))), ids(M.match(q({}), D)));
});
