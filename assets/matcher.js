/* Udyam loan-scheme matcher — pure logic, no DOM, no network.
   Money is BigInt paise (1/100 rupee). Percentages are BigInt basis points
   (1% = 100 bps). No binary floats touch money. Browser global or CommonJS. */
(function (root) {
  "use strict";

  var LAKH = 10000000n;    // paise in ₹1 lakh
  var CRORE = 1000000000n; // paise in ₹1 crore
  var BPS = 10000n;        // 100% in basis points

  // RBI Master Direction on lending to MSMEs, para 4.1 and footnote 1 (amended 9 Feb 2026):
  // no collateral on micro and small enterprise loans up to this limit. Newest first.
  // https://www.rbi.org.in/Scripts/BS_ViewMasDirections.aspx?id=11060
  var RBI_LIMITS = [
    { limit: 20n * LAKH, when: "for loans sanctioned or renewed on or after 1 April 2026" },
    { limit: 10n * LAKH, when: "for loans sanctioned before 1 April 2026 and not renewed since" }
  ];

  // CGTMSE scheme document CGS-I, updated as on 1 Apr 2025, para 4: the ceiling is for banks; other lenders are
  // capped lower, and trade has the same ceiling as other activities. https://www.cgtmse.in/
  var CG_LENDERS = " That is the figure for public, private and foreign banks. It stops at ₹2 crore at a small finance bank, regional rural bank, co-operative bank or state financial institution, and at ₹50 lakh at a microfinance institution. An NBFC comes under a separate scheme: ask it for its ceiling.";
  // Rajya Sabha answer of 3 Aug 2026 (further subsidy depends on approval to continue the scheme) and PIB release
  // of 28 Oct 2026 (₹1,000 crore subsidy released). No approval order was found on 22 Dec 2026.
  var PMEGP_PERIOD = " The last approval we found for PMEGP runs to 31 March 2026. Subsidy was still being released on 28 October 2026, but ask KVIC or the District Industries Centre whether new applications will get it before you count on it.";

  // Every scheme limit and rate is a parameter, editable in the UI, because the
  // Government revises them. Defaults are our understanding — check current rules.
  var DEFAULT_PARAMS = {
    mudraShishu: LAKH / 2n,       // Shishu: up to ₹50,000
    mudraKishore: 5n * LAKH,      // Kishore: up to ₹5 lakh
    mudraTarun: 10n * LAKH,       // Tarun: up to ₹10 lakh
    mudraTarunPlus: 20n * LAKH,   // Tarun Plus: up to ₹20 lakh (repaid-Tarun borrowers)
    cgtmseCeiling: 10n * CRORE,   // guarantee ceiling per borrower (₹5 crore until 31 Mar 2025); other lenders: CG_LENDERS
    rbiCollateralFree: RBI_LIMITS[0].limit, // see RBI_LIMITS
    pmegpMaxMfg: 50n * LAKH,      // PMEGP maximum project cost, manufacturing
    pmegpMaxSvc: 20n * LAKH,      // PMEGP maximum project cost, service / business
    pmegpGenUrban: 1500n,         // PMEGP subsidy, general category, urban
    pmegpGenRural: 2500n,
    pmegpSplUrban: 2500n,         // special category, urban
    pmegpSplRural: 3500n,
    pmegpOwnGen: 1000n,           // own contribution, general category
    pmegpOwnSpl: 500n,
    pmegpEduMfg: 10n * LAKH,      // class VIII pass needed above this project cost
    pmegpEduSvc: 5n * LAKH,
    suiMin: 10n * LAKH,           // Stand-Up India loan band
    suiMax: 1n * CRORE,
    suiLoanShare: 8500n           // loan covers at most this share of project cost
  };

  // unit "lakh" = money entered in ₹ lakh; "pct" = percentage.
  var PARAM_META = [
    { key: "mudraShishu", group: "MUDRA", label: "Shishu up to", unit: "lakh" },
    { key: "mudraKishore", group: "MUDRA", label: "Kishore up to", unit: "lakh" },
    { key: "mudraTarun", group: "MUDRA", label: "Tarun up to", unit: "lakh" },
    { key: "mudraTarunPlus", group: "MUDRA", label: "Tarun Plus up to", unit: "lakh" },
    { key: "cgtmseCeiling", group: "CGTMSE and RBI", label: "CGTMSE guarantee ceiling", unit: "lakh" },
    { key: "rbiCollateralFree", group: "CGTMSE and RBI", label: "RBI collateral-free limit for MSE loans", unit: "lakh" },
    { key: "pmegpMaxMfg", group: "PMEGP", label: "Maximum project cost, manufacturing", unit: "lakh" },
    { key: "pmegpMaxSvc", group: "PMEGP", label: "Maximum project cost, service or business", unit: "lakh" },
    { key: "pmegpGenUrban", group: "PMEGP", label: "Subsidy, general category, urban", unit: "pct" },
    { key: "pmegpGenRural", group: "PMEGP", label: "Subsidy, general category, rural", unit: "pct" },
    { key: "pmegpSplUrban", group: "PMEGP", label: "Subsidy, special category, urban", unit: "pct" },
    { key: "pmegpSplRural", group: "PMEGP", label: "Subsidy, special category, rural", unit: "pct" },
    { key: "pmegpOwnGen", group: "PMEGP", label: "Own contribution, general category", unit: "pct" },
    { key: "pmegpOwnSpl", group: "PMEGP", label: "Own contribution, special category", unit: "pct" },
    { key: "pmegpEduMfg", group: "PMEGP", label: "Class VIII needed above (manufacturing)", unit: "lakh" },
    { key: "pmegpEduSvc", group: "PMEGP", label: "Class VIII needed above (service or business)", unit: "lakh" },
    { key: "suiMin", group: "Stand-Up India", label: "Smallest loan", unit: "lakh" },
    { key: "suiMax", group: "Stand-Up India", label: "Largest loan", unit: "lakh" },
    { key: "suiLoanShare", group: "Stand-Up India", label: "Loan as a share of project cost, at most", unit: "pct" }
  ];

  var UDYAM = ["none", "micro", "small", "medium"];
  var STAGES = ["new", "existing"];
  var SECTORS = ["manufacturing", "services", "trading", "allied", "farming"];
  var PURPOSES = ["assets", "wc", "both"];

  // ---- exact parsing and formatting -------------------------------------

  // Parse a non-negative decimal string into a BigInt with `dp` implied decimals.
  // "" -> 0n; commas and spaces ignored; invalid or negative -> null; extra digits round half-up.
  function parseScaled(text, dp) {
    var t = String(text == null ? "" : text).replace(/[,\s]/g, "");
    if (t === "") return 0n;
    var m = /^(\d*)(?:\.(\d*))?$/.exec(t);
    if (!m || (m[1] === "" && !m[2])) return null;
    var frac = m[2] || "";
    var v = BigInt((m[1] || "0") + (frac + "0".repeat(dp)).slice(0, dp));
    if (frac.length > dp && frac.charCodeAt(dp) >= 53) v += 1n; // next digit '5'..'9'
    return v;
  }
  function parseRupees(t) { return parseScaled(t, 2); } // "1,50,000.50" -> paise
  function parseLakh(t) { return parseScaled(t, 7); }   // "0.5" lakh -> paise
  function parsePct(t) { return parseScaled(t, 2); }    // "15" -> 1500 bps

  // n / d rounded half up, for n >= 0, d > 0.
  function divRound(n, d) {
    if (d <= 0n) throw new RangeError("divRound: divisor must be positive");
    return (2n * n + d) / (2n * d);
  }

  // Indian digit grouping: 12345678 -> "1,23,45,678".
  function groupIN(s) {
    if (s.length <= 3) return s;
    var head = s.slice(0, -3), out = s.slice(-3);
    while (head.length > 2) { out = head.slice(-2) + "," + out; head = head.slice(0, -2); }
    return head + "," + out;
  }
  function formatRupees(p) {
    var neg = p < 0n; if (neg) p = -p;
    var r = groupIN((p / 100n).toString()), ps = (p % 100n).toString().padStart(2, "0");
    return (neg ? "−" : "") + "₹" + r + (ps === "00" ? "" : "." + ps);
  }
  // Human scale: "₹2.5 crore", "₹40 lakh", or plain rupees below a lakh.
  function formatScale(p) {
    if (p < 0n) return "−" + formatScale(-p);
    function scaled(unit, word) {
      var h = divRound(p * 100n, unit);
      var f = (h % 100n).toString().padStart(2, "0").replace(/0+$/, "");
      return "₹" + groupIN((h / 100n).toString()) + (f ? "." + f : "") + " " + word;
    }
    if (p >= CRORE) return scaled(CRORE, "crore");
    if (p >= LAKH) return scaled(LAKH, "lakh");
    return formatRupees(p);
  }
  function formatPct(bps) {
    var f = (bps % 100n).toString().padStart(2, "0").replace(/0+$/, "");
    return (bps / 100n).toString() + (f ? "." + f : "") + "%";
  }
  // Paise or bps -> the plain string the parameter fields edit ("0.5", "1000", "15").
  function paramString(key, value) {
    var meta = PARAM_META.filter(function (m) { return m.key === key; })[0];
    var unit = meta.unit === "pct" ? 100n : LAKH, digits = meta.unit === "pct" ? 2 : 7;
    var f = (value % unit).toString().padStart(digits, "0").replace(/0+$/, "");
    return (value / unit).toString() + (f ? "." + f : "");
  }
  function parseParam(key, text) {
    var meta = PARAM_META.filter(function (m) { return m.key === key; })[0];
    return meta.unit === "pct" ? parsePct(text) : parseLakh(text);
  }

  // ---- validation --------------------------------------------------------

  function validateParams(P) {
    var errs = [];
    PARAM_META.forEach(function (m) {
      var v = P[m.key];
      if (typeof v !== "bigint" || v < 0n) errs.push("Check the limit: " + m.group + " — " + m.label + ".");
      else if (m.unit === "pct" && v > BPS) errs.push(m.group + " — " + m.label + " cannot be more than 100%.");
    });
    if (errs.length) return errs;
    if (!(P.mudraShishu <= P.mudraKishore && P.mudraKishore <= P.mudraTarun && P.mudraTarun <= P.mudraTarunPlus)) {
      errs.push("MUDRA bands must rise: Shishu ≤ Kishore ≤ Tarun ≤ Tarun Plus.");
    }
    if (P.suiMin > P.suiMax) errs.push("Stand-Up India: the smallest loan cannot be more than the largest.");
    [["pmegpGenUrban", "pmegpOwnGen"], ["pmegpGenRural", "pmegpOwnGen"], ["pmegpSplUrban", "pmegpOwnSpl"], ["pmegpSplRural", "pmegpOwnSpl"]]
      .forEach(function (pair) {
        if (P[pair[0]] + P[pair[1]] > BPS) errs.push("PMEGP: subsidy plus own contribution cannot be more than 100%.");
      });
    return errs.filter(function (e, i) { return errs.indexOf(e) === i; });
  }

  function validateQuery(q) {
    var errs = [];
    if (UDYAM.indexOf(q.udyam) < 0) errs.push("Choose your Udyam category.");
    if (STAGES.indexOf(q.stage) < 0) errs.push("Say whether the unit is new or already running.");
    if (SECTORS.indexOf(q.sector) < 0) errs.push("Choose your sector.");
    if (PURPOSES.indexOf(q.purpose) < 0) errs.push("Choose what the loan is for.");
    if (typeof q.loan !== "bigint") errs.push("Loan amount must be a number of rupees.");
    else if (q.loan <= 0n) errs.push("Enter the loan amount you need.");
    if (typeof q.projectCost !== "bigint") errs.push("Project cost must be a number of rupees.");
    else if (typeof q.loan === "bigint" && q.projectCost > 0n && q.projectCost < q.loan) {
      errs.push("Project cost cannot be less than the loan. Leave it blank if you are not sure.");
    }
    return errs;
  }

  // "₹20 lakh, for loans sanctioned or renewed on or after 1 April 2026": the date goes with a known figure only.
  function rbiText(P) {
    var r = RBI_LIMITS.filter(function (x) { return x.limit === P.rbiCollateralFree; })[0];
    return formatScale(P.rbiCollateralFree) + (r ? ", " + r.when : "") +
      (r === RBI_LIMITS[1] ? "; for a loan sanctioned now it is " + formatScale(RBI_LIMITS[0].limit) : "") + "; the rule binds commercial banks, not regional rural banks";
  }
  // A limit saved in the browser before the rule changed. Returns the message to show, or "".
  function rbiOutdated(P) {
    if (P.rbiCollateralFree !== RBI_LIMITS[1].limit) return "";
    return "Your saved RBI collateral-free limit is " + formatScale(RBI_LIMITS[1].limit) + ". It is out of date: it is " +
      formatScale(RBI_LIMITS[0].limit) + " " + RBI_LIMITS[0].when + ". Keep " + formatScale(RBI_LIMITS[1].limit) +
      " only " + RBI_LIMITS[1].when + ".";
  }

  // ---- the four schemes --------------------------------------------------
  // A check is { ok: true | false | null, text }. null = the tool cannot see the
  // condition; the user must confirm it. Any false -> "no"; else any null -> "confirm".

  function chk(ok, text) { return { ok: ok, text: text }; }
  function statusOf(checks) {
    if (checks.some(function (c) { return c.ok === false; })) return "no";
    if (checks.some(function (c) { return c.ok === null; })) return "confirm";
    return "eligible";
  }
  function costOf(q) { return q.projectCost > 0n ? q.projectCost : q.loan; }
  function isSpecial(q) { return !!(q.woman || q.scst || q.otherSpecial); }

  function mudraTier(loan, P) {
    if (loan <= P.mudraShishu) return "Shishu";
    if (loan <= P.mudraKishore) return "Kishore";
    if (loan <= P.mudraTarun) return "Tarun";
    if (loan <= P.mudraTarunPlus) return "Tarun Plus";
    return null;
  }

  function mudra(q, P) {
    var checks = [], tier = mudraTier(q.loan, P);
    var capOf = { "Shishu": P.mudraShishu, "Kishore": P.mudraKishore, "Tarun": P.mudraTarun, "Tarun Plus": P.mudraTarunPlus };

    checks.push(q.udyam === "medium"
      ? chk(false, "MUDRA loans are for micro and small units, not medium enterprises.")
      : chk(true, "Open to micro and small units, new or already running."));

    if (q.sector === "farming") checks.push(chk(false, "Crop loans and land improvement (wells, irrigation) are outside MUDRA. Ask your bank about the Kisan Credit Card instead."));
    else if (q.sector === "allied") checks.push(chk(true, "Activities allied to agriculture (dairy, poultry, fishery, beekeeping, food processing) are covered."));
    else checks.push(chk(true, "Manufacturing, trading and services are all covered."));

    if (tier === null) checks.push(chk(false, formatRupees(q.loan) + " is above the MUDRA ceiling of " + formatScale(P.mudraTarunPlus) + "."));
    else if (tier === "Tarun Plus" && !q.tarunRepaid) {
      checks.push(chk(false, "Above " + formatScale(P.mudraTarun) + " needs Tarun Plus, which is only for borrowers who have repaid an earlier Tarun loan in full."));
    } else checks.push(chk(true, formatScale(q.loan) + " falls in the " + tier + " band (up to " + formatScale(capOf[tier]) + ")."));

    var docs = ["kyc", "udyam", "bizaddr", "bank", "licences"];
    if (q.purpose !== "wc") docs.push("quotes");
    if (tier !== "Shishu") docs.push("plan");
    if (q.stage === "existing") docs.push("financials");
    if (tier === "Tarun Plus") docs.push("tarun");

    return {
      id: "mudra", short: "MUDRA", name: "Pradhan Mantri MUDRA Yojana (PMMY)", tier: tier,
      what: "A collateral-free business loan for micro units, as a term loan or working capital.",
      status: statusOf(checks), checks: checks, subsidy: 0n, collateralFree: true,
      facts: [
        { k: "Limit", v: "Shishu up to " + formatScale(P.mudraShishu) + " · Kishore up to " + formatScale(P.mudraKishore) + " · Tarun up to " + formatScale(P.mudraTarun) + " · Tarun Plus up to " + formatScale(P.mudraTarunPlus) },
        { k: "Subsidy", v: "None. You pay the lender's interest rate." },
        { k: "Your own contribution", v: "Set by the lender. Usually none is asked for a Shishu loan." },
        { k: "Collateral", v: "None. The lender is covered by the Credit Guarantee Fund for Micro Units (CGFMU)." },
        { k: "Where to apply", v: "Any bank, regional rural bank, small finance bank, MFI or NBFC; or online through the JanSamarth portal." }
      ],
      docs: docs
    };
  }

  function cgtmse(q, P) {
    var checks = [];
    checks.push(q.udyam === "medium"
      ? chk(false, "CGTMSE covers micro and small enterprises only, not medium.")
      : chk(true, "Open to micro and small enterprises, new or already running."));

    if (q.sector === "farming") checks.push(chk(false, "Agriculture loans are not covered by CGTMSE."));
    else if (q.sector === "allied") checks.push(chk(null, "Covered only if the bank books the loan as an MSE loan (for example a food or agro-processing unit), not as an agriculture loan. Confirm with the bank."));
    else if (q.sector === "trading") checks.push(chk(true, "Retail and wholesale trade are covered, with the same ceiling as other activities."));
    else checks.push(chk(true, "Manufacturing and services are covered."));

    checks.push(q.loan <= P.cgtmseCeiling
      ? chk(true, formatScale(q.loan) + " is within the guarantee ceiling of " + formatScale(P.cgtmseCeiling) + " per borrower at a public, private or foreign bank. Other lenders have lower ceilings: see Limit.")
      : chk(false, formatRupees(q.loan) + " is above the guarantee ceiling of " + formatScale(P.cgtmseCeiling) + " per borrower. The part above it needs collateral."));

    var collateral = "No collateral and no third-party guarantee on the covered loan. Assets bought with the loan stay charged to the lender.";
    if (q.loan <= P.rbiCollateralFree) collateral += " At this size RBI already tells banks not to take collateral on MSE loans (up to " + rbiText(P) + ").";

    var docs = ["kyc", "udyam", "bizaddr", "bank", "licences", "plan"];
    if (q.purpose !== "wc") docs.push("quotes");
    if (q.stage === "existing") docs.push("financials");

    return {
      id: "cgtmse", short: "CGTMSE", name: "Credit Guarantee Scheme for Micro and Small Enterprises (CGTMSE)",
      what: "Not a loan but a guarantee on your bank loan, so the bank need not ask you for collateral.",
      status: statusOf(checks), checks: checks, subsidy: 0n, collateralFree: true,
      facts: [
        { k: "Limit", v: "Guarantee on term loans and working capital up to " + formatScale(P.cgtmseCeiling) + " per borrower." + CG_LENDERS },
        { k: "Subsidy", v: "None. The lender pays a yearly guarantee fee and may pass it on to you — ask what it will cost." },
        { k: "Your own contribution", v: "The lender's normal margin." },
        { k: "Collateral", v: collateral },
        { k: "Where to apply", v: "You do not apply to CGTMSE. Ask your bank or NBFC, in writing, to sanction the loan under CGTMSE cover. The lender decides." }
      ],
      docs: docs
    };
  }

  // PMEGP money: subsidy and own contribution are worked on the project cost,
  // capped at the scheme maximum. Anything above the cap is plain bank finance.
  function pmegpFigures(q, P) {
    var cost = costOf(q), special = isSpecial(q);
    var cap = q.sector === "manufacturing" ? P.pmegpMaxMfg : P.pmegpMaxSvc;
    var eligible = cost < cap ? cost : cap;
    var rate = special ? (q.rural ? P.pmegpSplRural : P.pmegpSplUrban) : (q.rural ? P.pmegpGenRural : P.pmegpGenUrban);
    var ownRate = special ? P.pmegpOwnSpl : P.pmegpOwnGen;
    var subsidy = divRound(eligible * rate, BPS);
    var own = divRound(eligible * ownRate, BPS);
    return {
      cost: cost, cap: cap, eligibleCost: eligible, aboveCap: cost - eligible, special: special,
      rate: rate, ownRate: ownRate, subsidy: subsidy, own: own,
      bankLoan: eligible - own,          // what the bank sanctions on the eligible cost
      netLoan: eligible - own - subsidy  // what is left to repay once the subsidy is adjusted
    };
  }

  function pmegp(q, P) {
    var checks = [], f = pmegpFigures(q, P);
    var eduLimit = q.sector === "manufacturing" ? P.pmegpEduMfg : P.pmegpEduSvc;
    var needsEdu = f.cost > eduLimit;

    checks.push(q.stage === "new"
      ? chk(true, "For new units only — and yours is new. The unit must not have taken subsidy under another Government scheme.")
      : chk(false, "PMEGP is for setting up new units. If this unit was itself set up under PMEGP or MUDRA, ask KVIC or the District Industries Centre about the second loan for upgradation."));

    if (q.sector === "farming") checks.push(chk(false, "Crop cultivation is on the PMEGP negative list."));
    else if (q.sector === "trading") checks.push(chk(null, "Trading is allowed only in limited cases (for example sales outlets tied to manufacturing or service units, and certain regions). Confirm with KVIC or the District Industries Centre."));
    else if (q.sector === "allied") checks.push(chk(null, "Some farm-linked activities are on the PMEGP negative list. Confirm that yours is allowed with KVIC or the District Industries Centre."));
    else checks.push(chk(true, "Manufacturing and service units are covered."));

    checks.push(q.purpose === "wc"
      ? chk(false, "A project with no capital expenditure (working capital only) is not eligible.")
      : chk(true, "The project includes machinery or equipment. Cost of land cannot be included."));

    if (needsEdu) {
      checks.push(q.class8
        ? chk(true, "You have passed class VIII, which is needed for a project above " + formatScale(eduLimit) + ".")
        : chk(false, "A project above " + formatScale(eduLimit) + " needs the applicant to have passed at least class VIII."));
    } else checks.push(chk(true, "No education condition for a project of this size (up to " + formatScale(eduLimit) + ")."));

    if (f.aboveCap > 0n) checks.push(chk(true, "Project cost is above the PMEGP maximum of " + formatScale(f.cap) + ". Subsidy is worked on " + formatScale(f.cap) + "; the bank may fund the remaining " + formatScale(f.aboveCap) + " without subsidy."));

    // The RBI limit is on the loan, not the project cost. Above the PMEGP maximum the bank may lend more than f.bankLoan.
    var borrowed = f.aboveCap > 0n && q.loan > f.bankLoan ? q.loan : f.bankLoan, noCollateral = borrowed <= P.rbiCollateralFree;

    var area = q.rural ? "rural" : "urban", cat = f.special ? "special category" : "general category";
    var docs = ["kyc", "udyam", "bizaddr", "plan", "quotes", "bank", "licences", "edp"];
    if (q.scst || q.otherSpecial) docs.push("category");
    if (q.rural) docs.push("rural");
    if (needsEdu) docs.push("education");

    return {
      id: "pmegp", short: "PMEGP", name: "Prime Minister's Employment Generation Programme (PMEGP)",
      what: "A bank loan for a new unit with a Government subsidy (margin money) that reduces what you repay.",
      status: statusOf(checks), checks: checks, figures: f,
      subsidy: f.subsidy, collateralFree: noCollateral,
      facts: [
        { k: "Limit", v: "Project cost up to " + formatScale(P.pmegpMaxMfg) + " for manufacturing and " + formatScale(P.pmegpMaxSvc) + " for service or business units." },
        { k: "Subsidy", v: formatRupees(f.subsidy) + " — " + formatPct(f.rate) + " of " + formatScale(f.eligibleCost) + " (" + cat + ", " + area + "). It is held in a deposit for a lock-in period, then adjusted against the loan." + PMEGP_PERIOD },
        { k: "Your own contribution", v: formatRupees(f.own) + " — " + formatPct(f.ownRate) + " of the project cost. Bank loan " + formatRupees(f.bankLoan) + "; left to repay after subsidy " + formatRupees(f.netLoan) + ", plus interest." },
        { k: "Collateral", v: noCollateral
          ? "None under RBI rules: your bank loan of " + formatRupees(borrowed) + " is within the limit (" + rbiText(P) + ")."
          : "Your bank loan of " + formatRupees(borrowed) + " is above the RBI collateral-free limit (" + rbiText(P) + "). Ask the bank to use CGTMSE cover instead of collateral." },
        { k: "Where to apply", v: "Online on the PMEGP e-portal of KVIC. The application goes through KVIC, the State Khadi Board or the District Industries Centre to the bank you choose." }
      ],
      docs: docs
    };
  }

  function standup(q, P) {
    var checks = [], cost = costOf(q);

    checks.push(q.woman || q.scst
      ? chk(true, "For SC, ST or women entrepreneurs — you qualify. In a company or partnership they must hold at least 51% and control it.")
      : chk(false, "Stand-Up India is only for SC, ST or women entrepreneurs."));

    checks.push(q.stage === "new"
      ? chk(true, "For a greenfield unit — the borrower's first venture. The borrower must not be in default to any bank.")
      : chk(false, "Stand-Up India is for greenfield (first-time, new) units, not units already running."));

    checks.push(q.sector === "farming"
      ? chk(false, "Crop cultivation is not covered; only activities allied to agriculture are.")
      : chk(true, "Manufacturing, services, trading and activities allied to agriculture are covered."));

    if (q.loan < P.suiMin) checks.push(chk(false, formatRupees(q.loan) + " is below the smallest Stand-Up India loan of " + formatScale(P.suiMin) + ". Look at MUDRA for this size."));
    else if (q.loan > P.suiMax) checks.push(chk(false, formatRupees(q.loan) + " is above the largest Stand-Up India loan of " + formatScale(P.suiMax) + "."));
    else checks.push(chk(true, formatScale(q.loan) + " is within the " + formatScale(P.suiMin) + " to " + formatScale(P.suiMax) + " band."));

    var maxLoan = cost * P.suiLoanShare / BPS; // rounded down: the loan must not exceed it
    if (q.projectCost > 0n) {
      checks.push(q.loan * BPS <= cost * P.suiLoanShare
        ? chk(true, "The loan is within " + formatPct(P.suiLoanShare) + " of the project cost.")
        : chk(false, "The loan can cover at most " + formatPct(P.suiLoanShare) + " of the project cost (" + formatRupees(maxLoan) + "). Bring " + formatRupees(q.loan - maxLoan) + " more of your own money, or lower the loan."));
    }
    checks.push(chk(null, "The scheme was notified up to 31 March 2025. Ask the bank whether it still sanctions under Stand-Up India, or under the newer scheme for first-time women, SC and ST entrepreneurs announced in the Union Budget 2025-26."));

    var docs = ["kyc", "udyam", "bizaddr", "plan", "quotes", "bank", "licences", "nodefault", "share"];
    if (q.scst) docs.push("category");

    return {
      id: "standup", short: "Stand-Up India", name: "Stand-Up India",
      what: "A bank loan for a first-time (greenfield) unit owned by an SC, ST or woman entrepreneur.",
      status: statusOf(checks), checks: checks, subsidy: 0n, collateralFree: false,
      facts: [
        { k: "Limit", v: "A composite loan (term loan plus working capital) from " + formatScale(P.suiMin) + " to " + formatScale(P.suiMax) + ", covering up to " + formatPct(P.suiLoanShare) + " of the project cost." },
        { k: "Subsidy", v: "None from the scheme itself. It can be combined with a State or Central subsidy scheme to meet your margin." },
        { k: "Your own contribution", v: q.projectCost > 0n
          ? "At least " + formatRupees(cost - maxLoan) + " — the part of the project cost the loan cannot cover."
          : "At least " + formatPct(BPS - P.suiLoanShare) + " of the project cost. Enter the project cost to see the amount." },
        { k: "Collateral", v: "The assets financed, plus either collateral or a guarantee from the Credit Guarantee Fund Scheme for Stand-Up India Loans (CGFSIL). The bank decides which." },
        { k: "Where to apply", v: "At a scheduled commercial bank branch, through the Stand-Up Mitra portal, or through the Lead District Manager." }
      ],
      docs: docs
    };
  }

  // ---- ranking and checklist --------------------------------------------

  // Ranking is lexicographic, not a made-up score: eligible before confirm before
  // not eligible; then the larger subsidy; then collateral-free; then this fixed order.
  var ORDER = ["pmegp", "mudra", "standup", "cgtmse"];
  var STATUS_RANK = { eligible: 0, confirm: 1, no: 2 };

  function rank(results) {
    return results.slice().sort(function (a, b) {
      if (STATUS_RANK[a.status] !== STATUS_RANK[b.status]) return STATUS_RANK[a.status] - STATUS_RANK[b.status];
      if (a.subsidy !== b.subsidy) return a.subsidy > b.subsidy ? -1 : 1;
      if (a.collateralFree !== b.collateralFree) return a.collateralFree ? -1 : 1;
      return ORDER.indexOf(a.id) - ORDER.indexOf(b.id);
    });
  }

  // Typical documents. The lender's own list always prevails.
  var DOCS = [
    { id: "kyc", text: "Identity and address proof of every owner: Aadhaar, PAN and a recent photograph." },
    { id: "udyam", text: "Udyam Registration certificate. Registration is free on the Udyam Registration portal; a micro unit with no GST number can be registered by its lender through the Udyam Assist Platform." },
    { id: "bizaddr", text: "Proof of the business address: ownership papers, or the rent or lease agreement." },
    { id: "plan", text: "Project report or business plan showing the cost of the project and how it will be financed." },
    { id: "quotes", text: "Quotations for the machinery, equipment or fit-out to be bought with the loan." },
    { id: "bank", text: "Bank statements for the last 6 months — the business account, or the owner's account for a new unit." },
    { id: "financials", text: "Financial statements and income-tax returns for the last two years, and sales for the current year." },
    { id: "licences", text: "Licences and registrations your trade needs, such as GST registration where applicable, a shop and establishment licence, or FSSAI for food." },
    { id: "category", text: "Certificate for the category you claim: SC, ST, OBC or minority community, ex-serviceman, or disability." },
    { id: "rural", text: "Rural area certificate for the place where the unit will be set up." },
    { id: "education", text: "Education certificate showing class VIII pass or higher." },
    { id: "edp", text: "Entrepreneurship Development Programme (EDP) training certificate — needed before the loan is disbursed." },
    { id: "nodefault", text: "Declaration that you are not in default to any bank or financial institution." },
    { id: "share", text: "For a company or partnership: proof that SC, ST or women owners hold at least 51% and control the business." },
    { id: "tarun", text: "Closure or no-dues letter for the earlier Tarun loan." }
  ];

  // One de-duplicated list across every scheme that is not ruled out.
  function checklist(results) {
    var live = results.filter(function (r) { return r.status !== "no"; });
    return DOCS.map(function (d) {
      var by = live.filter(function (r) { return r.docs.indexOf(d.id) >= 0; }).map(function (r) { return r.short; });
      return { id: d.id, text: d.text, schemes: by };
    }).filter(function (d) { return d.schemes.length > 0; });
  }

  function match(q, params) {
    var P = params || DEFAULT_PARAMS;
    var errors = validateParams(P);
    if (!errors.length) errors = validateQuery(q);
    if (errors.length) return { errors: errors, results: [], checklist: [], summary: null };
    var results = rank([mudra(q, P), cgtmse(q, P), pmegp(q, P), standup(q, P)]);
    results.forEach(function (r, i) { r.rank = i + 1; });
    var best = results[0].status === "no" ? null : results[0];
    return {
      errors: [], results: results, checklist: checklist(results),
      summary: {
        best: best,
        eligible: results.filter(function (r) { return r.status === "eligible"; }).length,
        confirm: results.filter(function (r) { return r.status === "confirm"; }).length,
        loan: q.loan, projectCost: costOf(q), costAssumed: q.projectCost === 0n,
        // farmers fit none of the four; point them to the right door instead of a dead end
        farming: q.sector === "farming"
      }
    };
  }

  var api = {
    LAKH: LAKH, CRORE: CRORE, DEFAULT_PARAMS: DEFAULT_PARAMS, RBI_LIMITS: RBI_LIMITS, rbiOutdated: rbiOutdated, PARAM_META: PARAM_META, DOCS: DOCS,
    parseRupees: parseRupees, parseLakh: parseLakh, parsePct: parsePct, divRound: divRound,
    formatRupees: formatRupees, formatScale: formatScale, formatPct: formatPct,
    paramString: paramString, parseParam: parseParam,
    validateParams: validateParams, validateQuery: validateQuery,
    mudraTier: mudraTier, pmegpFigures: pmegpFigures,
    mudra: mudra, cgtmse: cgtmse, pmegp: pmegp, standup: standup,
    rank: rank, checklist: checklist, match: match
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.Matcher = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
