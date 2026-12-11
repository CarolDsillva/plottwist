// The case screen, in tabs:
//   Overview          verdict, what was checked, what the papers cover, the sale being checked
//   Ownership history the whole chain in date order, and cards for every document, person and plot
//   Findings          each finding (what happened / why it matters / evidence / what next) beside the
//                     graph, which lights up the finding's path. Also the plot and person views.
//   Evidence          what the papers cover, and every source page with the facts that cite it
//   Graph             the whole Relate graph with controls and a details panel
//   Report            the printable report (#/report/<id>)
// Everything shown comes from the checks (result.flags, chain, graph, coverage). Nothing here
// decides anything.
import cytoscape from "../vendor/cytoscape/cytoscape.esm.min.mjs";
import { SEVERITY_LABEL, VERDICT_NOTE, RULE_FILES, validateCase } from "../engine.js";
import { buildElements, STYLE, highlight, clearHighlight, showPages } from "../graph.js";
import { chainSteps, drawChain } from "../../plottwist/templates/chain.js";
import { el, button, count, areaText, term, deedType, personLabel, plotFamily, neighbourhood, nodeCount, coverageList, coverageKey, severityKey, isGap,
         techMode, VERDICT_ICON, verdictClass, SEVERITY_ICON, WHY, COVERAGE_LABEL } from "../ui.js";
import { deedForm, deathForm, heirForm, personForm, plotForm, offerForm, pageForm } from "./forms.js";
import { proposalsBanner, waiting, PENDING } from "./proposals.js";
import { CHECKS } from "./demo.js";

const BIG = 60;   // above this many nodes, the findings graph shows only the part around what's selected
export const TABS = [["overview", "Overview"], ["history", "Ownership history"], ["findings", "Findings"],
                     ["evidence", "Evidence"], ["graph", "Graph"]];
const CHECK_NAME = Object.fromEntries(CHECKS.map(([id, name]) => [id, name]));

let cy = null;
let graphFlag = null;

const caseHref = (app, rest = "") => `#/case/${encodeURIComponent(app.case.id)}${rest}`;

// ---- Layout ----
export function renderCase(root, app) {
  const c = app.case;
  const r = app.result;
  const tab = app.view.tab;
  const flags = r.flags.length;
  const tabs = el("nav", { class: "case-tabs", "aria-label": "Case sections" },
    ...TABS.map(([id, label]) => el("a", { href: caseHref(app, id === "overview" ? "" : `/${id}`),
      "aria-current": tab === id ? "page" : null },
      label, id === "findings" && flags ? el("span", { class: "tab-count" }, findingsBadge(r.flags)) : null)),
    el("a", { href: `#/report/${encodeURIComponent(c.id)}` }, "Report"));

  root.replaceChildren(el("div", { class: `case tab-${tab}` },
    el("div", { class: "case-bar" },
      el("div", { class: "case-title" },
        el("a", { href: "#/cases", class: "back" }, "My investigations"),
        el("h2", {}, c.title),
        el("p", { class: "case-sub" }, `${app.region.name}. ${count(c.facts.deeds.length, "document")}, ` +
          `${count(c.facts.parties.length, "person", "people")}, ${count(c.facts.parcels.length, "parcel")}.`),
        (c.source === c.id || c.source === `real_cases/${c.id.slice(3)}`) && app.edited ? el("p", { class: "case-sub edited" }, "Your edited copy of a sample case. ",
          button("Reset to the original", () => app.resetCase(), { class: "link" })) : null),
      searchBox(app),
      el("div", { class: "case-actions" },
        menuButton("Add", [
          ["Document", () => deedForm(app)], ["Death record", () => deathForm(app)],
          [term(app.region, "heir"), () => heirForm(app)], ["Person", () => personForm(app)],
          [term(app.region, "parcel_id"), () => plotForm(app)], ["The sale you are checking", () => offerForm(app)],
        ]),
        el("a", { class: "btn", href: `#/new/${encodeURIComponent(c.id)}/2` }, "Step-by-step editor"),
        button("Export JSON", () => app.exportCase())),
      waiting(c) ? pendingStamp(waiting(c)) : verdictStamp(r),
      proposalsBanner(app)),
    tabs,
    el("div", { class: "case-main" }, ...tabBody(app, tab))));
  afterMount(app, tab);
}

function tabBody(app, tab) {
  if (tab === "history") return [historyTab(app)];
  if (tab === "evidence") return [evidenceTab(app)];
  if (tab === "graph") return [graphTab(app)];
  if (tab === "findings") return [findingsTab(app)];
  return [overviewTab(app)];
}

function afterMount(app, tab) {
  if (tab === "findings") { drawFindings(app); drawFocus(app); }
  else if (tab === "graph") drawGraph(app, app.result.graph, null, "Whole case");
  else if (tab === "history") fixChainLinks(app, document.querySelector(".history-chain"));
  else if (cy) { cy.destroy(); cy = null; }
}

// While proposed facts wait, the checks have only run on part of the papers: say that instead
// of a verdict (display only; the checks themselves are unchanged).
function pendingStamp(n) {
  return el("div", { class: "stamp v-ask", role: "status", "aria-live": "polite" },
    el("b", {}, el("span", { class: "v-icon", "aria-hidden": "true" }, "?"), PENDING),
    el("span", {}, `${count(n, "proposed fact")} to confirm before the verdict means anything.`));
}

export function verdictStamp(r) {
  return el("div", { class: `stamp ${verdictClass(r.verdict)}`, role: "status", "aria-live": "polite" },
    el("b", {}, el("span", { class: "v-icon", "aria-hidden": "true" }, VERDICT_ICON[r.verdict] || ""), r.verdict),
    el("span", {}, VERDICT_NOTE[r.verdict] || ""));
}

function menuButton(label, items) {
  const menu = el("div", { class: "menu", hidden: true, role: "menu" },
    ...items.map(([text, fn]) => el("button", { type: "button", role: "menuitem",
      onclick: () => { menu.hidden = true; fn(); } }, text)));
  const btn = el("button", { type: "button", "aria-haspopup": "menu",
    onclick: () => { menu.hidden = !menu.hidden; } }, `${label} ▾`);
  document.addEventListener("click", (e) => { if (!btn.parentElement?.contains(e.target)) menu.hidden = true; });
  return el("div", { class: "menu-wrap" }, btn, menu);
}

// ---- Search (Relate full-text + substring, in the worker) ----
function searchBox(app) {
  const input = el("input", { type: "search", id: "search", placeholder: `Search a name or ${term(app.region, "parcel_id").toLowerCase()}`,
                              "aria-label": "Search people and land", autocomplete: "off" });
  const list = el("ul", { class: "search-results", role: "listbox", hidden: true });
  let timer = null, seq = 0;
  input.addEventListener("input", () => {
    clearTimeout(timer);
    timer = setTimeout(async () => {
      const mine = ++seq;
      const hits = await app.search(input.value);
      if (mine !== seq) return;
      list.hidden = !input.value.trim();
      list.replaceChildren(...(hits.length ? hits.map((h) => el("li", { role: "option" },
        el("a", { href: caseHref(app, `/${h.kind}/${encodeURIComponent(h.id)}`),
                  onclick: () => { list.hidden = true; } },
          el("span", { class: `k k-${h.kind === "plot" ? "parcel" : "party"}` }),
          h.kind === "person" ? personLabel(app.region, app.idx.party.get(h.id)) : h.name)))
        : [el("li", { class: "hint" }, "Nothing found. Try fewer letters.")]));
    }, 120);
  });
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter") list.querySelector("a")?.click();
    if (e.key === "Escape") { list.hidden = true; input.blur(); }
  });
  return el("div", { class: "search" }, input, list);
}

// ---- Overview ----
// Per check: what the rule files returned. A check with no finding found nothing in the papers
// entered; that is all it means.
function checkRows(app) {
  return RULE_FILES.map((f) => {
    const id = f.split("_")[0];
    const hits = app.result.flags.filter((x) => x.rule === id);
    let status = "clear", word = "No problem found";
    if (hits.length && id === "R0") { status = "cant"; word = `Can't check: ${count(hits.length, "fact")} missing`; }
    else if (hits.length && id === "R6") { status = "ask"; word = `${count(hits.length, "question")} for you`; }
    else if (hits.length) { status = hits.some((h) => h.severity === "high") ? "issue" : "ask"; word = `Issue found (${hits.length})`; }
    return { id, name: CHECK_NAME[id] || f, status, word, first: hits[0] };
  });
}
const STATUS_ICON = { clear: "✓", issue: "✕", ask: "!", cant: "?" };

function overviewTab(app) {
  const f = app.case.facts;
  const r = app.result;
  const sale = f.proposed_sale;
  const plot = sale ? app.idx.parcel.get(sale.parcel) : f.parcels[0];
  const gaps = r.coverage.filter(isGap);
  const rows = checkRows(app);
  const firstIndex = (flag) => r.flags.indexOf(flag) + 1;
  return el("div", { class: "overview-tab" },
    el("section", { class: "ov-summary", "aria-label": "Summary" },
      el("dl", { class: "ov-facts" },
        el("div", {}, el("dt", {}, "Property"), el("dd", {}, plot ? app.labelOf(plot) : "No plot entered yet")),
        el("div", {}, el("dt", {}, "Region"), el("dd", {}, app.region.name)),
        el("div", {}, el("dt", {}, "Status"), waiting(app.case)
          ? el("dd", { class: "v-ask" }, el("span", { "aria-hidden": "true" }, "? "), PENDING)
          : el("dd", { class: verdictClass(r.verdict) }, el("span", { "aria-hidden": "true" }, `${VERDICT_ICON[r.verdict]} `), r.verdict)),
        el("div", {}, el("dt", {}, "Checks run"), el("dd", {}, String(RULE_FILES.length))),
        el("div", {}, el("dt", {}, "Findings on this plot"), el("dd", {}, String(r.flags.length),
          r.elsewhere?.length ? el("span", { class: "dd-sub" }, ` (+${r.elsewhere.length} elsewhere)`) : null)),
        el("div", {}, el("dt", {}, "Missing or unconfirmed"), el("dd", {}, gaps.length ? `${gaps.length} section${gaps.length === 1 ? " needs" : "s need"} confirmation` : "None noted"))),
      el("p", { class: "ov-note" }, waiting(app.case)
        ? "The checks have only seen the facts you confirmed. Review the proposed facts first." : VERDICT_NOTE[r.verdict]),
      saleBox(app),
      el("div", { class: "ov-next" },
        r.flags.length ? el("a", { class: "btn primary", href: caseHref(app, "/finding/1") }, "Review the findings") : null,
        el("a", { class: "btn", href: caseHref(app, "/history") }, "See the ownership history"),
        el("a", { class: "btn", href: `#/report/${encodeURIComponent(app.case.id)}` }, "Printable report"))),

    el("section", { class: "ov-checks", "aria-labelledby": "ov-checks-h" },
      el("h3", { id: "ov-checks-h" }, "What was checked"),
      el("p", { class: "hint" }, "Each check is a fixed Cypher rule run on the graph of the papers you entered. " +
        "\"No problem found\" means that check found nothing in these papers, not that the papers were verified."),
      el("ul", { class: "check-status" }, ...rows.map((x) => el("li", { class: `cs-${x.status}` },
        el("span", { class: "cs-icon", "aria-hidden": "true" }, STATUS_ICON[x.status]),
        el("span", { class: "rule" }, x.id),
        el("span", { class: "cs-name" }, x.name),
        x.first ? el("a", { class: "cs-word", href: caseHref(app, `/finding/${firstIndex(x.first)}`) }, x.word)
                : el("span", { class: "cs-word" }, x.word))))),

    el("section", { class: "ov-cover", "aria-labelledby": "ov-cover-h" },
      el("h3", { id: "ov-cover-h" }, "What the papers cover"),
      el("p", { class: "hint" }, "A separate layer from the findings: gaps never change the verdict, but a clean " +
        "result means less where the papers are thin. Everything here was entered by a person; nothing was verified " +
        "against a registry."),
      coverageKey(), coverageList(r.coverage)));
}

function saleBox(app) {
  const sale = app.case.facts.proposed_sale;
  if (!sale) {
    return el("div", { class: "offer-box" }, el("p", {}, "No sale to check yet. Checks R7 and R8 look at it. "),
      button("Add the sale you are checking", () => offerForm(app), { class: "primary" }));
  }
  return el("div", { class: "offer-box" },
    el("p", {}, el("b", {}, "The sale you are checking: "),
      `${personLabel(app.region, app.idx.party.get(sale.seller))} offers `,
      el("a", { href: caseHref(app, `/plot/${encodeURIComponent(sale.parcel)}`) }, app.labelOf(app.idx.parcel.get(sale.parcel))), "."),
    button("Edit", () => offerForm(app), { class: "link" }));
}

// ---- Ownership history: the chain, then cards ----
function historyTab(app) {
  const f = app.case.facts;
  const r = app.region;
  const chain = app.result.chain;
  return el("div", { class: "history-tab" },
    el("section", { class: "history-chain", "aria-labelledby": "hist-h" },
      el("h3", { id: "hist-h" }, "Every document, in date order"),
      el("p", { class: "hint" }, "From the graph (chain.cypher). Items without a date are listed last, marked \"date missing\". " +
        "Badges are findings that point at a document."),
      chain.length ? drawChain(document, chainSteps(chain, app.result.flags, r.deed_types))
        : emptyState("No documents yet.", "Add the first document: the earliest deed you have for this land.",
                     button("Add a document", () => deedForm(app), { class: "primary" }))),
    el("div", { class: "history-cards" },
      cardSection("Documents", f.deeds.length, button("Add a document", () => deedForm(app)),
        sortByDate(f.deeds).map((d) => docCard(app, d))),
      cardSection("People and organisations", f.parties.length, button("Add a person", () => personForm(app)),
        f.parties.map((p) => personCard(app, p))),
      cardSection(`Land (${term(r, "parcel_id")})`, f.parcels.length, button(`Add a ${term(r, "parcel_id").toLowerCase()}`, () => plotForm(app)),
        f.parcels.map((c) => plotCard(app, c)))));
}

const sortByDate = (deeds) => [...deeds].sort((a, b) => (a.date || "9999").localeCompare(b.date || "9999") || a.id.localeCompare(b.id));

export function cardSection(title, n, addButton, cards) {
  return el("section", { class: "card-section" },
    el("div", { class: "card-section-head" }, el("h3", {}, `${title} (${n})`), addButton),
    cards.length ? el("ul", { class: "entity-cards" }, ...cards) : el("p", { class: "hint" }, "None entered yet."));
}

export function emptyState(title, text, action) {
  return el("div", { class: "empty" }, el("p", { class: "empty-title" }, title), el("p", { class: "hint" }, text), action);
}

// Remove something after a confirmation. If other facts still point at it, say which.
async function removeWith(app, what, change) {
  if (!confirm(`Remove ${what}? The checks will run again. You can add it back later.`)) return;
  const problems = await app.commit(change);
  if (problems.length) alert(`Can't remove ${what} yet, because other facts point at it:\n- ${problems.slice(0, 6).join("\n- ")}`);
}

const names = (app, ids) => ids.map((id) => app.idx.party.get(id)?.name || id).join(", ") || "nobody entered";

export function docCard(app, d) {
  const r = app.region;
  const flags = app.result.flags.filter((x) => x.deeds.includes(d.id));
  const plot = d.parcel ? app.idx.parcel.get(d.parcel) : null;
  return el("li", { class: `entity-card k-deed${flags.length ? " flagged" : ""}` },
    el("p", { class: "ec-kind" }, el("span", { class: "k k-deed", "aria-hidden": "true" }), deedType(r, d.type),
      d.doc_no ? ` ${d.doc_no}` : ""),
    el("p", { class: "ec-title" }, d.date || "Date unavailable"),
    el("p", { class: "ec-line" }, `${names(app, d.grantors)}${d.grantees.length ? ` → ${names(app, d.grantees)}` : ""}`),
    plot ? el("p", { class: "ec-line" }, el("a", { href: caseHref(app, `/plot/${encodeURIComponent(plot.id)}`) }, app.labelOf(plot)),
      d.area != null ? `, ${areaText(r, d.area)}` : "") : null,
    flags.length ? el("p", { class: "ec-flags" }, ...flags.map((x) => el("a", {
      href: caseHref(app, `/finding/${app.result.flags.indexOf(x) + 1}`), class: `badge t-${x.severity}` },
      `${SEVERITY_ICON[x.severity]} ${x.rule}`))) : null,
    el("div", { class: "ec-actions" },
      d.page ? button("Read page", () => app.openPage(d.page), { class: "link" }) : null,
      button("Edit", () => deedForm(app, d), { class: "link" }),
      button("Remove", () => removeWith(app, `this ${deedType(r, d.type).toLowerCase()}`, (next) => {
        next.facts.deeds = next.facts.deeds.filter((x) => x.id !== d.id);
      }), { class: "link danger" })));
}

export function personCard(app, p) {
  const f = app.case.facts;
  const r = app.region;
  const docs = f.deeds.filter((d) => d.grantors.includes(p.id) || d.grantees.includes(p.id)).length;
  const death = f.deaths.find((x) => x.party === p.id);
  const heirs = f.heirs.filter((h) => h.of === p.id).length;
  return el("li", { class: "entity-card k-party" },
    el("p", { class: "ec-kind" }, el("span", { class: "k k-party", "aria-hidden": "true" }), "Person"),
    el("p", { class: "ec-title" }, personLabel(r, p)),
    el("p", { class: "ec-line" }, count(docs, "document"),
      death ? `. Died ${death.date || "(date unavailable)"}` : "", heirs ? `. ${count(heirs, term(r, "heir").toLowerCase())} listed` : ""),
    el("div", { class: "ec-actions" },
      el("a", { href: caseHref(app, `/person/${encodeURIComponent(p.id)}`), class: "link-a" }, "View"),
      button("Edit", () => personForm(app, p), { class: "link" }),
      button("Add a document", () => deedForm(app, null, { grantors: [p.id] }), { class: "link" }),
      death ? button(`Add ${term(r, "heir").toLowerCase()}`, () => heirForm(app, null, p.id), { class: "link" })
            : button("Add death record", () => deathForm(app, null, p.id), { class: "link" }),
      button("Remove", () => removeWith(app, p.name, (next) => {
        next.facts.parties = next.facts.parties.filter((x) => x.id !== p.id);
      }), { class: "link danger" })));
}

export function plotCard(app, c) {
  const f = app.case.facts;
  const r = app.region;
  const docs = f.deeds.filter((d) => d.parcel === c.id).length;
  const flags = app.result.flags.filter((x) => x.nodes.includes(c.id));
  return el("li", { class: `entity-card k-parcel${flags.length ? " flagged" : ""}` },
    el("p", { class: "ec-kind" }, el("span", { class: "k k-parcel", "aria-hidden": "true" }), term(r, "parcel_id")),
    el("p", { class: "ec-title" }, app.labelOf(c)),
    el("p", { class: "ec-line" }, c.area != null ? areaText(r, c.area) : "Area not given",
      c.parent ? `, carved out of ${app.labelOf(app.idx.parcel.get(c.parent))}` : "", `. ${count(docs, "document")}`),
    flags.length ? el("p", { class: "ec-flags" }, ...flags.map((x) => el("a", {
      href: caseHref(app, `/finding/${app.result.flags.indexOf(x) + 1}`), class: `badge t-${x.severity}` },
      `${SEVERITY_ICON[x.severity]} ${x.rule}`))) : null,
    el("div", { class: "ec-actions" },
      el("a", { href: caseHref(app, `/plot/${encodeURIComponent(c.id)}`), class: "link-a" }, "View history"),
      button("Edit", () => plotForm(app, c), { class: "link" }),
      button("Add a document", () => deedForm(app, null, { parcel: c.id }), { class: "link" }),
      button("Split off a plot", () => plotForm(app, null, { parent: c.id }), { class: "link" }),
      button("Remove", () => removeWith(app, app.labelOf(c), (next) => {
        next.facts.parcels = next.facts.parcels.filter((x) => x.id !== c.id);
      }), { class: "link danger" })));
}

// ---- Evidence ----
// Which facts cite each page. Pages come from the packet (a sample) or were typed in.
export function citations(app) {
  const f = app.case.facts;
  const r = app.region;
  const by = new Map(f.pages.map((p) => [p.id, []]));
  const add = (page, text) => { if (page && by.has(page)) by.get(page).push(text); };
  for (const d of f.deeds) add(d.page, `${deedType(r, d.type)}${d.doc_no ? ` ${d.doc_no}` : ""} (${d.date || "date unavailable"})`);
  for (const x of f.deaths) add(x.page, `Death of ${app.idx.party.get(x.party)?.name || x.party}`);
  for (const h of f.heirs) add(h.page, `${app.idx.party.get(h.heir)?.name || h.heir}, ${term(r, "heir").toLowerCase()} of ${app.idx.party.get(h.of)?.name || h.of}`);
  for (const c of f.parcels) add(c.page, app.labelOf(c));
  if (f.proposed_sale) add(f.proposed_sale.page, "The sale you are checking");
  return by;
}

function evidenceTab(app) {
  const f = app.case.facts;
  const cites = citations(app);
  const fromSample = Boolean(app.case.source);
  return el("div", { class: "evidence-tab" },
    el("section", { "aria-labelledby": "ev-cover-h" },
      el("h3", { id: "ev-cover-h" }, "What the papers cover"),
      el("p", { class: "hint" }, "Entered is not the same as verified. Plot Twist checks that the facts you entered " +
        "agree with each other; it cannot tell whether a page is genuine."),
      coverageKey(), coverageList(app.result.coverage)),
    el("section", { "aria-labelledby": "ev-pages-h" },
      el("div", { class: "card-section-head" }, el("h3", { id: "ev-pages-h" }, `Source pages (${f.pages.length})`)),
      el("p", { class: "hint" }, fromSample
        ? "These pages come with the fictional sample case. Every finding links back to them."
        : "Each page holds what you typed as \"what the document says\". Plot Twist does not read scans or PDFs."),
      f.pages.length ? el("ul", { class: "page-cards" }, ...f.pages.map((p) => pageCard(app, p, cites))) : emptyState("No source pages yet.", "Pages are created when you add a document, death record or heir and fill in what it says.",
                       button("Add a document", () => deedForm(app), { class: "primary" }))));
}

// One source page: what it says, which facts cite it, and how to change them. Pages typed in
// here can be edited directly; a sample page stays as it is, and editing the fact that cites it
// gives the user their own page (see setPageText in forms.js).
export function pageCard(app, p, cites) {
  const f = app.case.facts;
  const r = app.region;
  const facts = cites.get(p.id) || [];
  const own = p.id.startsWith("u-page-");
  const edits = [
    ...f.deeds.filter((d) => d.page === p.id).map((d) => [`Edit ${deedType(r, d.type).toLowerCase()}`, () => deedForm(app, d)]),
    ...f.deaths.filter((d) => d.page === p.id).map((d) => ["Edit death record", () => deathForm(app, d)]),
    ...f.heirs.filter((h) => h.page === p.id).map((h) => [`Edit ${term(r, "heir").toLowerCase()} record`, () => heirForm(app, h)]),
    ...(f.proposed_sale?.page === p.id ? [["Edit the sale being checked", () => offerForm(app)]] : []),
  ];
  return el("li", { class: `page-card${facts.length ? "" : " unused"}` },
    el("p", { class: "ec-kind" }, el("span", { class: "k k-page", "aria-hidden": "true" }), p.id,
      el("span", { class: "pc-origin" }, own || app.case.pageText[p.id] != null ? " Entered by hand" : " From the sample packet")),
    el("p", { class: "pc-excerpt" }, p.excerpt),
    el("p", { class: "ec-line" }, facts.length ? `Cited by: ${facts.join("; ")}` : "Not cited by any fact."),
    el("div", { class: "ec-actions" },
      button("Read", () => app.openPage(p.id), { class: "link" }),
      own ? button("Edit text", () => pageForm(app, p), { class: "link" }) : null,
      ...edits.map(([label, fn]) => button(label, fn, { class: "link" }))));
}

// ---- Findings ----
function findingsTab(app) {
  return el("div", { class: "case-body" },
    graphPane(app, "overlay"),
    el("aside", { class: "panel", "aria-label": "Findings and details" },
      el("div", { id: "focus" }),
      el("div", { id: "findings" })));
}

function drawFindings(app) {
  const flags = app.result.flags;
  const box = document.getElementById("findings");
  const kids = [el("h3", {}, flags.length ? `Findings: ${findingsBadge(flags)}` : "Findings")];
  if (!flags.length) {
    kids.push(el("p", { class: "hint" }, "No problems found in these papers. That is not a promise the " +
      "title is good: the checks only see the documents in this case. See what the papers leave out below."));
  } else {
    kids.push(el("p", { class: "hint" }, "Pick one to light up its path in the graph."));
    kids.push(severityKey());
    const list = el("ol", { class: "findings" });
    flags.forEach((f, i) => list.append(findingCard(app, f, i)));
    kids.push(list);
  }
  const elsewhere = app.result.elsewhere || [];
  if (elsewhere.length) kids.push(elsewhereBox(app, elsewhere));
  const gaps = app.result.coverage.filter(isGap).length;
  kids.push(el("details", { class: "coverage-box", open: gaps && !flags.length ? "" : null },
    el("summary", {}, "What the papers cover ", el("span", { class: "cov-count" },
      gaps ? `${gaps} to confirm` : "nothing to confirm")),
    el("p", { class: "hint" }, "The checks only see what is entered here. Gaps are not findings, " +
      "but a clean result means less where the papers are thin."),
    coverageList(app.result.coverage)));
  box.replaceChildren(...kids);
}

// Findings on other plots in the same records: listed, never part of the verdict.
function elsewhereBox(app, list) {
  return el("details", { class: "elsewhere-box" },
    el("summary", {}, `Elsewhere in these records (${list.length})`),
    el("p", { class: "hint" }, "These are not on the chain of the plot being checked, so they don't change the verdict."),
    el("ul", { class: "elsewhere" }, ...list.map((f) => el("li", { class: `s-${f.severity}` },
      el("span", { class: "badge" }, SEVERITY_LABEL[f.severity]), " ", el("b", {}, f.rule), " ", f.summary,
      f.pages.length ? el("span", { class: "page-links" }, " ",
        ...f.pages.map((p) => button(p, () => app.openPage(p), { class: "page-link" }))) : null))));
}

function findingCard(app, f, i) {
  const open = app.selected === i;
  const li = el("li", { class: `finding s-${f.severity}${open ? " open" : ""}`, id: `f${i + 1}` });
  const head = el("button", { type: "button", class: "finding-head", "aria-expanded": String(open),
    onclick: () => app.go(caseHref(app, open ? "/findings" : `/finding/${i + 1}`)) },
    el("span", { class: "badge" }, el("span", { "aria-hidden": "true" }, `${SEVERITY_ICON[f.severity]} `), SEVERITY_LABEL[f.severity]),
    el("span", { class: "rule" }, f.rule), el("span", { class: "rule-name" }, CHECK_NAME[f.rule] || ""),
    el("span", { class: "summary" }, f.summary));
  li.append(head);
  if (!open) return li;
  const q = (title, ...kids) => el("section", { class: "fq" }, el("h4", {}, title), ...kids);
  const body = el("div", { class: "finding-body" });
  body.append(q("What happened?",
    f.steps.length ? el("ol", { class: "steps" }, ...f.steps.map((s) => el("li", {}, s))) : el("p", {}, f.summary)));
  if (WHY[f.rule]) body.append(q("Why does it matter?", el("p", {}, WHY[f.rule])));
  const plots = [...new Set(f.nodes.filter((n) => app.idx.parcel.has(n)))];
  body.append(q("What evidence supports this?",
    f.missing.length ? el("p", { class: "missing-note" }, "Missing link (dashed red in the graph): " +
      f.missing.map((m) => m.label).join(", ") + ".") : null,
    f.pages.length ? el("p", { class: "sources" }, "Source pages: ",
      ...f.pages.map((p) => button(p, () => app.openPage(p), { class: "page-link" }))) : el("p", { class: "hint" }, "This finding is about something missing from the papers, so there is no page to point at; the steps above say what to ask for."),
    plots.length ? el("p", { class: "sources" }, "History of: ",
      ...plots.map((p) => el("a", { href: caseHref(app, `/plot/${encodeURIComponent(p)}`), class: "page-link" },
        app.labelOf(app.idx.parcel.get(p))))) : null));
  const next = [];
  if (f.rule === "R6") next.push(sameButtons(app, f));
  if (f.question) next.push(el("p", { class: "ask" }, el("b", {}, "Ask the seller: "), f.question));
  if (next.length) body.append(q("What should I investigate next?", ...next));
  body.append(el("details", { class: "cypher tech-details", open: techMode() ? "" : null },
    el("summary", {}, "Technical details"),
    el("dl", { class: "tech-dl" },
      el("dt", {}, "Rule"), el("dd", {}, `${f.rule} (${RULE_FILES.find((x) => x.startsWith(f.rule)) || ""})`),
      el("dt", {}, "Graph nodes"), el("dd", {}, f.nodes.join(", ") || "none"),
      el("dt", {}, "Missing links"), el("dd", {}, f.missing.map((m) => `${m.from} → ${m.to ?? "(nothing)"}: ${m.label}`).join("; ") || "none")),
    el("pre", {}, app.ruleText[f.rule] || "")));
  li.append(body);
  return li;
}

// Where one record appears: its documents (date, plot, page), death record and heirship.
function appearances(app, id) {
  const f = app.case.facts, rows = [];
  for (const d of f.deeds) {
    if (!(d.grantors || []).includes(id) && !(d.grantees || []).includes(id)) continue;
    const plot = d.parcel && app.idx.parcel.get(d.parcel);
    rows.push([d.date || "", `${deedType(app.region, d.type)} ${d.date || "(no date)"}${plot ? ` on ${app.labelOf(plot)}` : ""}`, d.page]);
  }
  for (const e of f.deaths || []) if (e.party === id) rows.push([e.date || "", `Death record ${e.date || "(no date)"}`, e.page]);
  for (const h of f.heirs || []) if (h.heir === id)
    rows.push(["", `Named as a legal heir of ${app.idx.party.get(h.of)?.name || h.of}`, h.page]);
  rows.sort((x, y) => (x[0] < y[0] ? -1 : x[0] > y[0] ? 1 : 0));
  return el("ul", { class: "appears" }, ...(rows.length ? rows.map(([, text, page]) => el("li", {}, text,
    page ? button(`page ${page}`, () => app.openPage(page), { class: "page-link" }) : null))
    : [el("li", { class: "hint" }, "Not on any document yet.")]));
}

function sameButtons(app, f) {
  const { from: a, to: b } = f.missing[0];
  const [pa, pb] = [app.idx.party.get(a), app.idx.party.get(b)];
  return el("div", { class: "same-q" },
    el("p", {}, el("b", {}, "Are these the same person? "),
      `${personLabel(app.region, pa)} and ${personLabel(app.region, pb)}`),
    el("div", { class: "same-records" },
      el("div", {}, el("h5", {}, `Record 1: ${personLabel(app.region, pa)}`), appearances(app, a)),
      el("div", {}, el("h5", {}, `Record 2: ${personLabel(app.region, pb)}`), appearances(app, b))),
    el("div", { class: "same-actions" },
      button("Yes, same person", () => app.answer(a, b, true), { class: "primary" }),
      button("No, different people", () => app.answer(a, b, false))),
    el("p", { class: "rerun-hint" }, el("b", {}, "Your answer re-runs every check. "),
      "It is stored in the graph as a SAME_AS or NOT_SAME link, and the verdict may change (for example, " +
      "\"same person\" can reveal a sale twice by one owner)."));
}

// ---- Focus panel: a plot, a person, or the whole case ----
function drawFocus(app) {
  const box = document.getElementById("focus");
  const v = app.view;
  if (v.kind === "plot" && app.idx.parcel.has(v.id)) return plotFocus(app, box, v.id);
  if (v.kind === "person" && app.idx.party.has(v.id)) return personFocus(app, box, v.id);
  box.replaceChildren(saleBox(app));
  const flag = v.kind === "finding" ? app.result.flags[app.selected] : null;
  if (flag) {
    const rows = nodeCount(app.result.graph) > BIG ? neighbourhood(app.result.graph, flag.nodes) : app.result.graph;
    drawGraph(app, rows, flag, rows === app.result.graph ? "Whole case" : "The part of the graph this finding is about");
  } else if (nodeCount(app.result.graph) > BIG) {
    const start = app.case.facts.proposed_sale?.parcel;
    const rows = start ? neighbourhood(app.result.graph, plotFamily(app.case.facts, start)) : [];
    drawGraph(app, rows, null, start ? "Around the sale you're checking. Search or pick a finding to see other parts."
                                     : "Search for a name or plot to see its part of the graph.");
  } else {
    drawGraph(app, app.result.graph, null, "Whole case");
  }
}

function documentList(app, deeds, title) {
  const r = app.region;
  return el("details", { class: "doc-list", open: deeds.length <= 8 },
    el("summary", {}, `${title} (${deeds.length})`),
    el("ul", {}, ...sortByDate(deeds).map((d) => el("li", {},
      el("span", { class: "doc-date" }, d.date || "date unavailable"), " ",
      el("b", {}, deedType(r, d.type)), ` ${names(app, d.grantors)}`, d.grantees.length ? ` to ${names(app, d.grantees)}` : "",
      " ", button("Edit", () => deedForm(app, d), { class: "link" }),
      button(d.page, () => app.openPage(d.page), { class: "link" })))),
    button("Add a document", () => deedForm(app), { class: "link" }));
}

function plotFocus(app, box, id) {
  const f = app.case.facts;
  const plot = app.idx.parcel.get(id);
  const family = plotFamily(f, id);
  const r = app.region;
  const deeds = f.deeds.filter((d) => family.has(d.parcel));
  const chainRows = app.result.chain.filter((row) =>
    (row.kind === "deed" && deeds.some((d) => d.id === row.id)) ||
    (row.kind === "offer" && family.has(f.proposed_sale?.parcel)) ||
    (row.kind === "death" && f.deaths.some((x) => `death:${x.party}` === row.id &&
      deeds.some((d) => [...d.grantors, ...d.grantees].includes(x.party)))));
  const flags = app.result.flags.filter((fl) => fl.nodes.some((n) => family.has(n)));
  const kids = family.size > 1 ? [...family].filter((x) => x !== id).map((x) => app.idx.parcel.get(x)) : [];
  box.replaceChildren(el("div", { class: "focus-card" },
    el("a", { href: caseHref(app, "/findings"), class: "back" }, "Back to all findings"),
    el("p", { class: "focus-kind" }, term(r, "parcel_id")),
    el("h3", {}, app.labelOf(plot)),
    el("p", { class: "case-sub" }, [plot.area != null ? areaText(r, plot.area) : "Area not given",
      plot.parent ? `carved out of ${app.labelOf(app.idx.parcel.get(plot.parent))}` : null].filter(Boolean).join(", ")),
    kids.length ? el("p", { class: "case-sub" }, "Related plots: ", ...kids.flatMap((k, i) => [i ? ", " : "",
      el("a", { href: caseHref(app, `/plot/${encodeURIComponent(k.id)}`) }, app.labelOf(k))])) : null,
    flags.length ? el("p", { class: `focus-flags s-${flags[0].severity}` },
      `${flags.length} finding${flags.length > 1 ? "s" : ""} on ${app.labelOf(plot)}: `,
      ...flags.map((fl) => el("a", { href: caseHref(app, `/finding/${app.result.flags.indexOf(fl) + 1}`) },
        `${fl.rule} `))) : el("p", { class: "focus-flags ok" }, `✓ No findings on ${app.labelOf(plot)}.`),
    el("h4", {}, "History"),
    chainRows.length ? drawChain(document, chainSteps(chainRows, app.result.flags, app.region.deed_types)) : el("p", { class: "hint" }, "No documents yet."),
    el("div", { class: "focus-actions" },
      button("Add a document for this land", () => deedForm(app, null, { parcel: id })),
      button("Edit this plot", () => plotForm(app, plot), { class: "link" }))));
  fixChainLinks(app, box);
  drawGraph(app, neighbourhood(app.result.graph, family), null, `The deed chain of ${app.labelOf(plot)}`);
}

// The chain drawing links badges to "#f<n>" and pages to "#<pageId>" (report anchors).
// In the app they should select the finding / open the page instead.
function fixChainLinks(app, box) {
  if (!box) return;
  for (const a of box.querySelectorAll(".timeline a[href]")) {
    const href = a.getAttribute("href");
    const f = href.match(/^#f(\d+)$/);
    const p = !f && !href.startsWith("#/") ? href.match(/^#(.+)$/) : null;
    if (f) a.setAttribute("href", caseHref(app, `/finding/${f[1]}`));
    if (p) a.addEventListener("click", (e) => { e.preventDefault(); app.openPage(p[1]); });
  }
}

function personFocus(app, box, id) {
  const f = app.case.facts;
  const r = app.region;
  const p = app.idx.party.get(id);
  const deeds = f.deeds.filter((d) => d.grantors.includes(id) || d.grantees.includes(id));
  const death = f.deaths.find((x) => x.party === id);
  const heirsOf = f.heirs.filter((h) => h.of === id);
  const heirTo = f.heirs.filter((h) => h.heir === id);
  const maybe = app.result.flags.filter((fl) => fl.rule === "R6" && fl.missing.some((m) => m.from === id || m.to === id));
  const answered = f.identity.filter((i) => i.a === id || i.b === id);
  const link = (pid) => el("a", { href: caseHref(app, `/person/${encodeURIComponent(pid)}`) },
    personLabel(r, app.idx.party.get(pid)));
  box.replaceChildren(el("div", { class: "focus-card" },
    el("a", { href: caseHref(app, "/findings"), class: "back" }, "Back to all findings"),
    el("p", { class: "focus-kind" }, "Person"),
    el("h3", {}, personLabel(r, p)),
    death ? el("p", { class: "case-sub" }, `Died ${death.date || "(date unavailable)"} `,
      button("Edit", () => deathForm(app, death), { class: "link" }))
      : button("Add a death record", () => deathForm(app, null, id), { class: "link" }),
    heirsOf.length ? el("p", {}, `${term(r, "heir")}s: `, ...heirsOf.flatMap((h, i) => [i ? ", " : "", link(h.heir),
      " ", button("Edit", () => heirForm(app, h), { class: "link" })])) : null,
    heirTo.length ? el("p", {}, `${term(r, "heir")} of `, ...heirTo.flatMap((h, i) => [i ? ", " : "", link(h.of)])) : null,
    death ? button(`Add a ${term(r, "heir").toLowerCase()}`, () => heirForm(app, null, id), { class: "link" }) : null,
    maybe.length ? el("div", { class: "maybe" }, el("h4", {}, "Might be the same person as"),
      ...maybe.map((fl) => {
        const other = fl.missing[0].from === id ? fl.missing[0].to : fl.missing[0].from;
        return el("div", { class: "maybe-row" }, link(other),
          el("ul", { class: "reasons" }, ...fl.steps.map((s) => el("li", {}, s))),
          sameButtons(app, fl));
      })) : null,
    answered.length ? el("p", { class: "case-sub" }, "You said: ", ...answered.flatMap((i, n) => [n ? "; " : "",
      i.same ? "same person as " : "not the same person as ", link(i.a === id ? i.b : i.a), " ",
      button("Undo", () => app.unanswer(i.a, i.b), { class: "link" })])) : null,
    documentList(app, deeds, "Documents with this name"),
    el("div", { class: "focus-actions" }, button("Edit this person", () => personForm(app, p), { class: "link" }))));
  const plots = new Set(deeds.map((d) => d.parcel).filter(Boolean));
  drawGraph(app, neighbourhood(app.result.graph, new Set([...plots, id])), null, `Land and documents of ${p.name}`);
}

// ---- Graph ----
function graphTab(app) {
  return el("div", { class: "graph-tab" },
    graphPane(app, "side"),
    el("aside", { class: "panel node-panel", "aria-label": "Selected item" },
      el("h3", {}, "Details"),
      el("div", { id: "node-info", class: "node-info side" },
        el("p", { class: "hint" }, "Select a node to see what it is, where it came from, and how it connects. " +
          "Drag nodes to move them; Reset layout puts them back."))));
}

function graphPane(app, infoMode) {
  const find = el("input", { type: "search", placeholder: "Find in graph", "aria-label": "Find a node in the drawn graph",
                             class: "graph-find" });
  find.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); findInGraph(app, find.value); } });
  const tool = (label, text, fn) => button(text, fn, { "aria-label": label, title: label, class: "gt" });
  return el("section", { class: "graph-pane", "aria-label": "The case as a graph" },
    el("div", { class: "graph-tools", role: "toolbar", "aria-label": "Graph controls" },
      tool("Zoom in", "+", () => cy && cy.zoom({ level: cy.zoom() * 1.25, renderedPosition: centre() })),
      tool("Zoom out", "−", () => cy && cy.zoom({ level: cy.zoom() / 1.25, renderedPosition: centre() })),
      tool("Fit to screen", "Fit", () => cy && cy.fit(cy.elements(":visible"), 40)),
      tool("Reset layout", "Reset", () => resetLayout()),
      tool("Show what the selected node connects to", "Connected", () => showConnected(app)),
      tool("Clear selection", "Clear", () => clearSelection(app)),
      find,
      el("label", {}, el("input", { type: "checkbox", id: "show-pages" }), " Source pages"),
      el("span", { id: "graph-scope", class: "graph-scope" })),
    el("div", { id: "graph", role: "img", "aria-label": "Graph of people, documents and land. Use the findings list or the details panel for the same information as text." }),
    infoMode === "overlay" ? el("div", { id: "node-info", class: "node-info", hidden: true }) : null,
    legend());
}

function legend() {
  const item = (cls, text) => el("li", {}, el("i", { class: cls }), text);
  return el("ul", { class: "legend", "aria-label": "Legend" },
    item("k-party", "Person"), item("k-deed", "Document"), item("k-parcel", "Land"),
    item("k-event", "Death"), item("k-offer", "Sale you're checking"), item("k-hit", "Part of a finding"),
    item("k-missing", "Missing link"));
}

const centre = () => {
  const c = document.getElementById("graph");
  return { x: c.clientWidth / 2, y: c.clientHeight / 2 };
};

function resetLayout() {
  if (!cy) return;
  cy.nodes().forEach((n) => { const h = n.data("home"); if (h) n.position(h); });
  cy.fit(cy.elements(":visible"), 40);
}

function showConnected(app) {
  if (!cy) return;
  const sel = cy.nodes(":selected");
  if (!sel.length) return note("Select a node first, then choose Connected.");
  cy.batch(() => {
    cy.elements().addClass("faded");
    sel.closedNeighborhood().removeClass("faded");
  });
  cy.animate({ fit: { eles: sel.closedNeighborhood(), padding: 60 } }, { duration: 300 });
}

function clearSelection(app) {
  if (!cy) return;
  cy.elements().unselect();
  clearHighlight(cy);
  if (graphFlag) highlight(cy, graphFlag);
  const info = document.getElementById("node-info");
  if (info?.classList.contains("side")) info.replaceChildren(el("p", { class: "hint" }, "Nothing selected."));
  else if (info) info.hidden = true;
}

function findInGraph(app, text) {
  if (!cy || !text.trim()) return;
  const t = text.trim().toLowerCase();
  const hits = cy.nodes(":visible").filter((n) => {
    const row = n.data("row") || {};
    return [n.data("caption"), row.name, row.id, row.label].some((v) => v && String(v).toLowerCase().includes(t));
  });
  if (!hits.length) return note(`Nothing called "${text}" in the drawn graph. The search box at the top searches the whole case.`);
  cy.elements().unselect();
  hits.select();
  cy.animate({ fit: { eles: hits, padding: 80 } }, { duration: 300 });
  showNode(app, hits[0]);
}

function note(text) {
  const s = document.getElementById("graph-scope");
  if (s) s.textContent = text;
}

function drawGraph(app, rows, flag, scope) {
  const container = document.getElementById("graph");
  if (!container) return;
  const nodes = nodeCount(rows);
  document.getElementById("graph-scope").textContent = `${scope}: ${count(nodes, "node")}, ${count(rows.length - nodes, "link")}`;
  if (cy) cy.destroy();
  graphFlag = flag;
  cy = cytoscape({ container, elements: buildElements(rows, app.region.deed_types), style: STYLE,
    layout: { name: "preset" }, wheelSensitivity: 0.25, minZoom: 0.15, maxZoom: 2.5 });
  const pages = document.getElementById("show-pages");
  showPages(cy, pages.checked);
  pages.onchange = (e) => cy && showPages(cy, e.target.checked);
  // A big graph (the village) doesn't fit the timeline rows: lay it out as a network instead,
  // so each plot's family of documents and people clusters together. Drawing only.
  if (nodes > BIG) cy.elements(":visible").layout({ name: "cose", animate: false, randomize: true,
    nodeRepulsion: () => 6000, idealEdgeLength: () => 40, gravity: 40, componentSpacing: 30, numIter: 1500, fit: false }).run();
  cy.nodes().forEach((n) => n.data("home", { ...n.position() }));
  cy.fit(cy.elements(":visible"), 40);
  cy.on("tap", "node", (e) => showNode(app, e.target));
  cy.on("tap", (e) => {
    if (e.target !== cy) return;
    const info = document.getElementById("node-info");
    if (info && !info.classList.contains("side")) info.hidden = true;
  });
  if (flag) {
    highlight(cy, flag);
    const lit = cy.nodes(".hit");
    if (lit.length) cy.fit(lit, 60);
  } else {
    clearHighlight(cy);
  }
}

const LABEL_WORD = { Party: "Person", Deed: "Document", Parcel: "Land", Event: "Death", Offer: "Sale being checked", SourcePage: "Source page" };

function showNode(app, node) {
  const d = { ...node.data().row, label: node.data("label") };
  if (!d.label) return;
  const box = document.getElementById("node-info");
  const caseId = encodeURIComponent(app.case.id);
  const open = d.label === "Parcel" ? el("a", { href: `#/case/${caseId}/plot/${encodeURIComponent(d.id)}` }, "Open its history")
    : d.label === "Party" ? el("a", { href: `#/case/${caseId}/person/${encodeURIComponent(d.id)}` }, "Open this person")
    : d.label === "Deed" && app.idx.deed.get(d.id) ? button("Edit this document", () => deedForm(app, app.idx.deed.get(d.id)), { class: "link" })
    : d.label === "SourcePage" ? button("Read this page", () => app.openPage(d.id), { class: "link" }) : null;
  const links = node.connectedEdges().not(".page").map((e) => {
    const other = e.source().id() === node.id() ? e.target() : e.source();
    const dir = e.source().id() === node.id() ? "→" : "←";
    return el("li", {}, el("span", { class: "rel" }, `${dir} ${e.data("rel")}`), " ",
      String(other.data("caption") || other.id()).replace(/\n/g, " "));
  });
  const flags = app.result.flags.filter((f) => f.nodes.includes(d.id));
  box.replaceChildren(...[
    el("p", { class: "ni-kind" }, LABEL_WORD[d.label] || d.label, el("code", { class: "tech-only" }, ` (:${d.label})`)),
    el("p", { class: "ni-name" }, d.name || String(node.data("caption") || d.id).replace(/\n/g, " ")),
    flags.length ? el("p", { class: "ec-flags" }, ...flags.map((x) => el("a", {
      href: `#/case/${caseId}/finding/${app.result.flags.indexOf(x) + 1}`, class: `badge t-${x.severity}` },
      `${SEVERITY_ICON[x.severity]} ${x.rule}`))) : null,
    links.length ? el("ul", { class: "ni-links", "aria-label": "Connections" }, ...links) : null,
    el("details", { class: "tech-details", open: techMode() ? "" : null }, el("summary", {}, "Stored properties"),
      el("dl", {}, ...Object.entries(d).filter(([k, v]) => v != null && v !== "" &&
          !["kind", "source", "target", "rel"].includes(k))
        .flatMap(([k, v]) => [el("dt", {}, k), el("dd", {}, String(v))]))), open,
  ].filter(Boolean)); // replaceChildren would print a null as the text "null"
  box.hidden = false;
}

export { CHECK_NAME, validateCase };

// "N problems · M questions": same-person questions (R6) are questions, everything else a problem.
export function findingsBadge(flags) {
  const q = flags.filter((f) => f.rule === "R6").length, p = flags.length - q;
  // Both parts always show, so "0 problems · 1 question" reads as a question, not a problem.
  return `${p} problem${p === 1 ? "" : "s"} · ${q} question${q === 1 ? "" : "s"}`;
}
