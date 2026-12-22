# Udyam loan-scheme matcher

A free, single-page wizard for Indian micro entrepreneurs and first-time borrowers. Answer three
short steps (your business, the loan, and you) and it ranks the four main Government credit
schemes for your case: **MUDRA (PMMY)**, **CGTMSE**, **PMEGP** and **Stand-Up India**. For each
one it shows the limit, the subsidy, the collateral rule, where to apply, and every condition with
a tick, a cross or a question mark. It ends with one document checklist to carry to the bank.
Part of **Open MSME**, open-source tools for micro and small businesses in **India and the
Philippines**.

Live: <https://sreenivas-sadhu-prabhakara.github.io/udyam-loan-scheme-matcher/>

## What it does

1. **Three steps.** Udyam category (micro, small, medium or not registered yet), new or running
   unit, sector; what the loan is for, the loan amount and (optionally) the total project cost;
   urban or rural, and the owner's category.
2. **Tests every scheme condition.** Each scheme is a short list of conditions. A scheme is
   **Eligible** when all are met, **Confirm** when one cannot be seen by the tool (the point is
   marked "?"), and **Not a fit** when one fails, with the reason shown.
3. **Ranks them.** Eligible first, then Confirm, then Not a fit. Ties go to the larger subsidy,
   then to the scheme with no collateral, then to a fixed order (PMEGP, MUDRA, Stand-Up India,
   CGTMSE). There is no invented "score".
4. **Works out the PMEGP money.** Subsidy, your own contribution, the bank loan and what is left
   to repay after the subsidy, for your category and area, capped at the scheme's maximum
   project cost.
5. **Builds one document checklist** across every scheme still in play, de-duplicated, with the
   schemes each paper is for. Ticks are saved in the browser.

Worked example (the "Try an example" button): a woman starting a manufacturing unit in a rural
area, project cost ₹10,00,000, loan ₹9,50,000. PMEGP ranks first: subsidy 35% = ₹3,50,000, own
contribution 5% = ₹50,000, bank loan ₹9,50,000, left to repay ₹6,00,000 plus interest. MUDRA
(Tarun band) and CGTMSE are also eligible. Stand-Up India is not a fit: the loan is below
₹10 lakh.

## Who it's for

Micro entrepreneurs and first-time borrowers who do not know which Government credit scheme fits
them, and would otherwise pay a middleman to find out.

## The named rules it implements

| rule | what the tool does with it |
|---|---|
| Udyam Registration (MSMED Act, 2006) | takes your Udyam category as an input; MUDRA and CGTMSE are closed to medium enterprises; tells an unregistered unit to register first |
| Pradhan Mantri MUDRA Yojana (PMMY) | bands Shishu ≤ ₹50,000, Kishore ≤ ₹5 lakh, Tarun ≤ ₹10 lakh, Tarun Plus ≤ ₹20 lakh (only for borrowers who repaid a Tarun loan); non-farm micro and small units plus activities allied to agriculture; no collateral (lender covered by CGFMU) |
| Credit Guarantee Scheme for Micro and Small Enterprises (CGTMSE) | guarantee on a bank loan up to a ceiling per borrower (default ₹10 crore at public, private and foreign banks; ₹5 crore until 31 March 2025; the result names the lower caps of ₹2 crore at small finance, regional rural and co-operative banks and ₹50 lakh at microfinance institutions); micro and small enterprises only; no collateral or third-party guarantee on the covered loan; trade at the same ceiling; farm-linked loans marked Confirm. Source: [CGTMSE scheme document CGS-I, updated as on 1 April 2025](https://www.cgtmse.in/Default/ViewFile/?id=1743176302611_CGTMSE+-+Scheme+Document+CGS+I_updated+as+on+Apr+1+2025.pdf&path=Page), para 4, read 22 December 2026 |
| RBI Master Direction on lending to the MSME sector | scheduled commercial banks other than regional rural banks not to take collateral on micro and small enterprise loans up to **₹20 lakh** (parameter), for loans sanctioned or renewed on or after 1 April 2026; ₹10 lakh for a loan sanctioned before that and not renewed since. Source: [RBI Master Direction, para 4.1 and footnote 1, as amended 9 February 2026](https://www.rbi.org.in/Scripts/BS_ViewMasDirections.aspx?id=11060), read 22 December 2026 |
| Prime Minister's Employment Generation Programme (PMEGP) | new units only, with capital expenditure; project cost up to ₹50 lakh (manufacturing) / ₹20 lakh (service or business); subsidy 15% urban / 25% rural (general) and 25% / 35% (special category); own contribution 10% / 5%; class VIII pass above ₹10 lakh (manufacturing) / ₹5 lakh (service); collateral judged on the bank loan, not the project cost |
| Stand-Up India | SC, ST or women entrepreneurs; greenfield unit; loan ₹10 lakh to ₹1 crore, up to 85% of project cost; collateral or CGFSIL guarantee as the bank decides; always shown as Confirm at best (see below) |

Every amount and rate in the table is an editable parameter in the page, under
"Scheme limits and rates", labelled **check current rules**.

## Install and run

It is a static page: no build step, no dependencies, no network calls. Serve the folder and open it:

```sh
python3 -m http.server 8212
# then open http://localhost:8212/
```

Opening `index.html` directly also works. Answers are saved in your browser's localStorage and
nowhere else.

Tests (Node 20+, nothing to install):

```sh
node --test
```

The rules are in `assets/matcher.js` (pure functions, no DOM). `assets/app.js` wires up the
page. Money is held as integer paise (BigInt) and percentages as integer basis points. No binary
floats are used for money.

## Scope and accuracy

- This is a **guide to which door to knock on, not a sanction and not financial advice**. The
  lender decides on your credit record, your project and its own policy.
- **Every limit and rate is editable** because the Government revises them. The defaults are our
  understanding as of 2026; **check current rules** with the bank or the scheme office.
- **Limits you saved earlier are never changed for you.** If this browser still holds the old RBI
  limit of ₹10 lakh, the page says so and offers one button to take the ₹20 lakh figure.
- **Stand-Up India is never shown as better than Confirm.** The scheme was notified up to
  31 March 2025, and the Union Budget 2025-26 announced a newer scheme for first-time women, SC
  and ST entrepreneurs. The tool does not know which one a bank is sanctioning under today.
- **PMEGP may not pay subsidy on a new application.** The last approval we found runs to 31 March 2026.
  On 3 August 2026 the Government told the Rajya Sabha that further subsidy depended on approval to
  continue the scheme ([report](https://kashmirlife.net/pmegp-subsidy-release-put-on-hold-pending-scheme-extension-approval-jammu-kashmir-had-1-46-lakh-beneficiaries-centre-446210/));
  on 28 October 2026 it released ₹1,000 crore ([DD News](https://ddnews.gov.in/en/jitan-ram-manjhi-releases-%e2%82%b91000-crore-pmegp-subsidy-to-support-11333-new-micro-enterprises/)).
  We found no approval order as of 22 December 2026. The result says so beside the subsidy.
- The CGTMSE ceiling is **not picked by lender**, and the cap for NBFCs is not stated: ask the NBFC.
- It covers **only these four schemes**. It does not cover PM Vishwakarma, PM SVANidhi, the
  Kisan Credit Card, State subsidy schemes, or ordinary bank and NBFC loans. A crop farmer is
  told plainly that none of the four fits.
- It does **not** state interest rates, CGTMSE guarantee-fee rates or guarantee-cover
  percentages; these change by lender, slab and year.
- **Simplifications made in this build** (reasonable calls, noted here):
  - Sector is one of five choices. A unit doing more than one should run its main activity.
  - Trading units are marked **Confirm** for PMEGP, and farm-linked units for PMEGP and CGTMSE,
    instead of a guess, because the rules turn on details the tool cannot see (the PMEGP negative
    list, how the bank classifies the loan).
  - If the project cost is left blank it is taken as equal to the loan.
  - For PMEGP, trading and farm-linked units are worked at the service ceiling. Subsidy and own
    contribution are worked on the project cost up to the scheme maximum; the part above it is
    treated as ordinary bank finance with no subsidy.
  - PMEGP "special category" is taken from three tick-boxes (woman, SC/ST, other). The tool does
    not verify the category and does not apply the one-person-per-family rule, the second loan
    for upgradation, or the lock-in period for the subsidy.
  - The business's legal form (proprietorship, partnership, company) is not asked. Stand-Up
    India's 51% ownership rule is shown as a condition and a checklist item, not tested.
  - The document checklist is the usual set. The lender's own list is final.

MIT licensed. Part of Open MSME: <https://sreenivas-sadhu-prabhakara.github.io/openmsme/>.
