// The case screen: verdict, search, findings (steps, source pages, Cypher, same-person
// answers), the graph, and a focus panel that shows one plot (timeline + small graph) or one
// person (documents, death, heirs, possible matches). Everything shown comes from the checks.
import cytoscape from "../vendor/cytoscape/cytoscape.esm.min.mjs";
import { SEVERITY_LABEL, VERDICT_NOTE } from "../engine.js";
import { buildElements, STYLE, highlight, clearHighlight, showPages } from "../graph.js";
import { chainSteps, drawChain } from "../../plottwist/templates/chain.js";
import { el, button, count, term, deedType, personLabel, index, plotFamily, neighbourhood, nodeCount, coverageList, isGap } from "../ui.js";
import { deedForm, deathForm, heirForm, personForm, plotForm, offerForm } from "./forms.js";

const BIG = 60;   // above this many nodes, the graph shows only the part around what's selected

let cy = null;

// ---- Layout ----
export function renderCase(root, app) {
  const c = app.case;
  const r = app.result;
  root.replaceChildren(el("div", { class: "case" },
    el("div", { class: "case-bar" },
      el("div", { class: "case-title" },
        el("a", { href: "#/", class: "back" }, "All cases"),
        el("h2", {}, c.title),
        el("p", { class: "case-sub" }, `${app.region.name}. ${count(c.facts.deeds.length, "document")}, ` +
          `${count(c.facts.parties.length, "person", "people")}, ${count(c.facts.parcels.length, "parcel")}.`),
        c.source === c.id && app.edited ? el("p", { class: "case-sub edited" }, "Your edited copy of a sample case. ",
          button("Reset to the original", () => app.resetCase(), { class: "link" })) : null),
      searchBox(app),
      el("div", { class: "case-actions" },
        menuButton("Add", [
          ["Document", () => deedForm(app)], ["Death record", () => deathForm(app)],
          [term(app.region, "heir"), () => heirForm(app)], ["Person", () => personForm(app)],
          [term(app.region, "parcel_id"), () => plotForm(app)], ["The sale you are checking", () => offerForm(app)],
        ]),
        el("a", { class: "btn", href: `#/report/${encodeURIComponent(c.id)}` }, "Printable report"),
        button("Export JSON", () => app.exportCase())),
      verdictStamp(r)),
    el("div", { class: "case-body" },
      el("section", { class: "graph-pane", "aria-label": "The case as a graph" },
        el("div", { class: "graph-tools" },
          el("label", {}, el("input", { type: "checkbox", id: "show-pages" }), " Show source pages"),
          button("Fit to screen", () => cy && cy.fit(undefined, 40)),
          el("span", { id: "graph-scope", class: "graph-scope" })),
        el("div", { id: "graph", role: "img", "aria-label": "Graph of people, documents and land" }),
        el("div", { id: "node-info", class: "node-info", hidden: true }),
        legend()),
      el("aside", { class: "panel", "aria-label": "Findings and details" },
        el("div", { id: "focus" }),
        el("div", { id: "findings" })),
    ),
  ));
  root.querySelector("#show-pages").addEventListener("change", (e) => cy && showPages(cy, e.target.checked));
  drawFindings(app);
  drawFocus(app);
}

function verdictStamp(r) {
  const word = r.verdict.split(" ")[0].toLowerCase();
  return el("div", { class: `stamp v-${word}`, role: "status", "aria-live": "polite" },
    el("b", {}, r.verdict), el("span", {}, VERDICT_NOTE[r.verdict] || ""));
}

function legend() {
  const item = (cls, text) => el("li", {}, el("i", { class: cls }), text);
  return el("ul", { class: "legend", "aria-label": "Legend" },
    item("k-party", "Person"), item("k-deed", "Document"), item("k-parcel", "Land"),
    item("k-event", "Death"), item("k-offer", "Sale you're checking"), item("k-missing", "Missing link"));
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
        el("a", { href: `#/case/${encodeURIComponent(app.case.id)}/${h.kind}/${encodeURIComponent(h.id)}`,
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

// ---- Findings ----
function drawFindings(app) {
  const flags = app.result.flags;
  const box = document.getElementById("findings");
  const kids = [el("h3", {}, flags.length ? `Findings (${flags.length})` : "Findings")];
  if (!flags.length) {
    kids.push(el("p", { class: "hint" }, "No problems found in these papers. That is not a promise the " +
      "title is good: the checks only see the documents in this case. See what the papers leave out below."));
  } else {
    kids.push(el("p", { class: "hint" }, "Pick one to light up its path in the graph."));
    const list = el("ol", { class: "findings" });
    flags.forEach((f, i) => list.append(findingCard(app, f, i)));
    kids.push(list);
  }
  const gaps = app.result.coverage.filter(isGap).length;
  kids.push(el("details", { class: "coverage-box", open: gaps && !flags.length ? "" : null },
    el("summary", {}, "What the papers cover ", el("span", { class: "cov-count" },
      gaps ? `${gaps} to confirm` : "nothing to confirm")),
    el("p", { class: "hint" }, "The checks only see what is entered here. Gaps are not findings, " +
      "but a clean result means less where the papers are thin."),
    coverageList(app.result.coverage)));
  box.replaceChildren(...kids);
}

function findingCard(app, f, i) {
  const open = app.selected === i;
  const li = el("li", { class: `finding s-${f.severity}${open ? " open" : ""}`, id: `f${i + 1}` });
  const head = el("button", { type: "button", class: "finding-head", "aria-expanded": String(open),
    onclick: () => app.go(`#/case/${encodeURIComponent(app.case.id)}/finding/${i + 1}`) },
    el("span", { class: "badge" }, SEVERITY_LABEL[f.severity]), el("span", { class: "rule" }, f.rule),
    el("span", { class: "summary" }, f.summary));
  li.append(head);
  if (!open) return li;
  const body = el("div", { class: "finding-body" });
  if (f.steps.length) body.append(el("ol", { class: "steps" }, ...f.steps.map((s) => el("li", {}, s))));
  if (f.missing.length) {
    body.append(el("p", { class: "missing-note" }, "Dashed red line: " + f.missing.map((m) => m.label).join(", ") + "."));
  }
  if (f.rule === "R6") body.append(sameButtons(app, f));
  if (f.question) body.append(el("p", { class: "ask" }, el("b", {}, "Ask the seller: "), f.question));
  if (f.pages.length) {
    body.append(el("p", { class: "sources" }, "Read the source: ",
      ...f.pages.map((p) => button(p, () => app.openPage(p), { class: "page-link" }))));
  }
  const plots = [...new Set(f.nodes.filter((n) => app.idx.parcel.has(n)))];
  if (plots.length) {
    body.append(el("p", { class: "sources" }, "Open the history of: ",
      ...plots.map((p) => el("a", { href: `#/case/${encodeURIComponent(app.case.id)}/plot/${encodeURIComponent(p)}`,
                                    class: "page-link" }, app.labelOf(app.idx.parcel.get(p))))));
  }
  body.append(el("details", { class: "cypher" }, el("summary", {}, `Cypher for check ${f.rule}`),
    el("pre", {}, app.ruleText[f.rule] || "")));
  li.append(body);
  return li;
}

function sameButtons(app, f) {
  const { from: a, to: b } = f.missing[0];
  const [pa, pb] = [app.idx.party.get(a), app.idx.party.get(b)];
  return el("div", { class: "same-q" },
    el("p", {}, el("b", {}, "Are these the same person? "),
      `${personLabel(app.region, pa)} and ${personLabel(app.region, pb)}`),
    el("div", { class: "same-actions" },
      button("Yes, same person", () => app.answer(a, b, true), { class: "primary" }),
      button("No, different people", () => app.answer(a, b, false))),
    el("p", { class: "field-hint" }, "Your answer is stored in the graph as SAME_AS or NOT_SAME, and the checks run again."));
}

// ---- Focus panel: a plot, a person, or the whole case ----
function drawFocus(app) {
  const box = document.getElementById("focus");
  const v = app.view;
  if (v.kind === "plot" && app.idx.parcel.has(v.id)) return plotFocus(app, box, v.id);
  if (v.kind === "person" && app.idx.party.has(v.id)) return personFocus(app, box, v.id);
  box.replaceChildren(caseOverview(app));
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

function caseOverview(app) {
  const f = app.case.facts;
  const sale = f.proposed_sale;
  const kids = [];
  if (sale) {
    const plot = app.idx.parcel.get(sale.parcel);
    kids.push(el("div", { class: "offer-box" },
      el("p", {}, el("b", {}, "The sale you are checking: "),
        `${personLabel(app.region, app.idx.party.get(sale.seller))} offers `,
        el("a", { href: `#/case/${encodeURIComponent(app.case.id)}/plot/${encodeURIComponent(sale.parcel)}` }, app.labelOf(plot)), "."),
      button("Edit", () => offerForm(app), { class: "link" })));
  } else {
    kids.push(el("div", { class: "offer-box" }, el("p", {}, "No sale to check yet. "),
      button("Add the sale you are checking", () => offerForm(app), { class: "primary" })));
  }
  if (f.deeds.length <= 30) kids.push(documentList(app, f.deeds, "Documents"));
  return el("div", { class: "overview" }, ...kids);
}

function documentList(app, deeds, title) {
  const r = app.region;
  const sorted = [...deeds].sort((a, b) => (a.date || "9999").localeCompare(b.date || "9999") || a.id.localeCompare(b.id));
  const names = (ids) => ids.map((id) => app.idx.party.get(id)?.name || id).join(", ");
  return el("details", { class: "doc-list", open: deeds.length <= 8 },
    el("summary", {}, `${title} (${deeds.length})`),
    el("ul", {}, ...sorted.map((d) => el("li", {},
      el("span", { class: "doc-date" }, d.date || "no date"), " ",
      el("b", {}, deedType(r, d.type)), ` ${names(d.grantors)}`, d.grantees.length ? ` to ${names(d.grantees)}` : "",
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
    el("p", { class: "focus-kind" }, term(r, "parcel_id")),
    el("h3", {}, app.labelOf(plot)),
    el("p", { class: "case-sub" }, [plot.area != null ? `${plot.area} ${r.area_unit}` : "Area not given",
      plot.parent ? `carved out of ${app.labelOf(app.idx.parcel.get(plot.parent))}` : null].filter(Boolean).join(", ")),
    kids.length ? el("p", { class: "case-sub" }, "Related plots: ", ...kids.flatMap((k, i) => [i ? ", " : "",
      el("a", { href: `#/case/${encodeURIComponent(app.case.id)}/plot/${encodeURIComponent(k.id)}` }, app.labelOf(k))])) : null,
    flags.length ? el("p", { class: `focus-flags s-${flags[0].severity}` },
      `${flags.length} finding${flags.length > 1 ? "s" : ""} on this land: `,
      ...flags.map((fl) => el("a", { href: `#/case/${encodeURIComponent(app.case.id)}/finding/${app.result.flags.indexOf(fl) + 1}` },
        `${fl.rule} `))) : el("p", { class: "focus-flags ok" }, "No findings on this land."),
    el("h4", {}, "History"),
    chainRows.length ? drawChain(document, chainSteps(chainRows, app.result.flags, app.region.deed_types)) : el("p", { class: "hint" }, "No documents yet."),
    el("div", { class: "focus-actions" },
      button("Add a document for this land", () => deedForm(app, null)),
      button("Edit this plot", () => plotForm(app, plot), { class: "link" }))));
  fixChainLinks(app, box);
  drawGraph(app, neighbourhood(app.result.graph, family), null, `The deed chain of ${app.labelOf(plot)}`);
}

// The chain drawing links badges to "#f<n>" and pages to "#<pageId>" (report anchors).
// In the app they should select the finding / open the page instead.
function fixChainLinks(app, box) {
  for (const a of box.querySelectorAll(".timeline a[href]")) {
    const href = a.getAttribute("href");
    const f = href.match(/^#f(\d+)$/);
    const p = !f && !href.startsWith("#/") ? href.match(/^#(.+)$/) : null;
    if (f) a.setAttribute("href", `#/case/${encodeURIComponent(app.case.id)}/finding/${f[1]}`);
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
  const link = (pid) => el("a", { href: `#/case/${encodeURIComponent(app.case.id)}/person/${encodeURIComponent(pid)}` },
    personLabel(r, app.idx.party.get(pid)));
  box.replaceChildren(el("div", { class: "focus-card" },
    el("p", { class: "focus-kind" }, "Person"),
    el("h3", {}, personLabel(r, p)),
    death ? el("p", { class: "case-sub" }, `Died ${death.date || "(date not known)"} `,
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
function drawGraph(app, rows, flag, scope) {
  const container = document.getElementById("graph");
  document.getElementById("graph-scope").textContent = `${scope}: ${nodeCount(rows)} nodes`;
  if (cy) cy.destroy();
  cy = cytoscape({ container, elements: buildElements(rows, app.region.deed_types), style: STYLE,
    layout: { name: "preset" }, wheelSensitivity: 0.25, minZoom: 0.15, maxZoom: 2.5 });
  showPages(cy, document.getElementById("show-pages").checked);
  cy.fit(undefined, 40);
  cy.on("tap", "node", (e) => showNode(app, e.target));
  cy.on("tap", (e) => { if (e.target === cy) document.getElementById("node-info").hidden = true; });
  if (flag) {
    highlight(cy, flag);
    const lit = cy.nodes(".hit");
    if (lit.length) cy.fit(lit, 60);
  } else {
    clearHighlight(cy);
  }
}

function showNode(app, node) {
  const d = { ...node.data().row, label: node.data("label") };
  const box = document.getElementById("node-info");
  const caseId = encodeURIComponent(app.case.id);
  const open = d.label === "Parcel" ? el("a", { href: `#/case/${caseId}/plot/${encodeURIComponent(d.id)}` }, "Open its history")
    : d.label === "Party" ? el("a", { href: `#/case/${caseId}/person/${encodeURIComponent(d.id)}` }, "Open this person")
    : d.label === "Deed" ? button("Edit this document", () => deedForm(app, app.idx.deed.get(d.id)), { class: "link" })
    : d.label === "SourcePage" ? button("Read this page", () => app.openPage(d.id), { class: "link" }) : null;
  box.replaceChildren(el("b", {}, `(:${d.label})`), " ", d.name || d.id,
    el("dl", {}, ...Object.entries(d).filter(([k, v]) => v != null && v !== "" &&
        !["kind", "label", "source", "target", "rel"].includes(k))
      .flatMap(([k, v]) => [el("dt", {}, k), el("dd", {}, String(v))])), open);
  box.hidden = false;
}
