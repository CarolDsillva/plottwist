// "Start a property check": a step-by-step editor over the same case JSON the rest of the app
// uses (facts.json shape). Every step saves to this browser through app.commit(), which runs
// validateCase() and re-runs the real checks, so nothing here decides anything.
//   #/new                 step 1 for a brand-new case (nothing is saved until you continue)
//   #/new/<case>/<step>   steps 1-4 for a saved case
import { validateCase, RULE_FILES } from "../engine.js";
import { saveCase } from "../store.js";
import { el, button, count, areaLabel as areaFieldLabel, term, personLabel, coverageList, coverageKey, isGap, VERDICT_ICON, verdictClass } from "../ui.js";
import { deedForm, deathForm, heirForm, personForm, offerForm, plotForm } from "./forms.js";
import { docCard, personCard, plotCard, pageCard, cardSection, emptyState, citations } from "./case.js";

const STEPS = [
  ["Property", "Which land are you checking?"],
  ["Ownership history", "Who owned it, and every document that moved it"],
  ["Evidence", "The text each fact comes from"],
  ["Review and run", "What's entered, what's missing, and the result"],
];

export async function renderWizard(root, app, caseId, step) {
  step = Math.min(Math.max(step, 1), STEPS.length);
  if (!caseId) step = 1;
  const href = (n) => (caseId ? `#/new/${encodeURIComponent(caseId)}/${n}` : "#/new");
  const progress = el("ol", { class: "wiz-progress", "aria-label": "Progress" },
    ...STEPS.map(([name], i) => el("li", { class: i + 1 < step ? "done" : i + 1 === step ? "now" : "",
      "aria-current": i + 1 === step ? "step" : null },
      caseId ? el("a", { href: href(i + 1) }, el("span", { class: "wp-n" }, String(i + 1)), name)
             : el("span", {}, el("span", { class: "wp-n" }, String(i + 1)), name))));
  const body = [stepOne, stepTwo, stepThree, stepFour][step - 1](app, caseId);
  const nav = el("div", { class: "wiz-nav" },
    step > 1 ? el("a", { class: "btn", href: href(step - 1) }, "Previous") : el("a", { class: "btn", href: "#/cases" }, "Cancel"),
    el("a", { class: "btn quiet", href: "#/cases",
      onclick: () => setTimeout(() => flash("Saved in this browser. Open it again from My investigations."), 50) },
      "Save and continue later"),
    step < STEPS.length ? el("a", { class: "btn primary", href: href(step + 1) }, "Continue")
      : el("a", { class: "btn primary", href: `#/case/${encodeURIComponent(caseId)}` }, "Open the full results"));
  root.replaceChildren(el("div", { class: "wizard" },
    el("header", { class: "wiz-head" },
      el("p", { class: "wiz-kicker" }, caseId ? app.case.title : "New property check"),
      el("h2", {}, `Step ${step} of ${STEPS.length}: ${STEPS[step - 1][1]}`),
      progress),
    body,
    step === 1 ? null : nav));
}

function flash(text) {
  const s = document.getElementById("status");
  if (s) { s.textContent = text; s.classList.remove("error"); }
}

const listErrors = (box, items) => box.replaceChildren(el("p", {}, "This can't be saved yet:"),
  el("ul", {}, ...items.map((m) => el("li", {}, m))));

// ---- Step 1: the property ----
function stepOne(app, caseId) {
  const c = caseId ? app.case : null;
  const plot = c ? (c.facts.parcels.find((p) => p.id === c.facts.proposed_sale?.parcel) || c.facts.parcels[0]) : null;
  const req = (on) => (on ? el("span", { class: "req" }, " (required)") : el("span", { class: "opt" }, " (optional)"));
  const regionSel = el("select", { id: "w-region", disabled: c ? "" : null },
    ...Object.values(app.regions).map((r) => el("option", { value: r.id }, r.name)));
  regionSel.value = c ? c.region : app.homeRegion;
  const region = () => app.regions[regionSel.value];
  const title = el("input", { id: "w-title", value: c?.title || "", placeholder: "e.g. Plot near the lake", autocomplete: "off" });
  const pid = el("input", { id: "w-pid", value: plot?.parcel_id || "", autocomplete: "off", "aria-describedby": "w-pid-hint" });
  const place = el("input", { id: "w-place", value: plot?.place || "", placeholder: "Village, town or area", autocomplete: "off" });
  const area = el("input", { id: "w-area", type: "number", min: "0", step: "any", value: plot?.area ?? "", "aria-describedby": "w-area-hint" });
  const pidLabel = el("span", {});
  const areaLabel = el("span", {});
  const pidHint = el("p", { class: "field-hint", id: "w-pid-hint" });
  const words = () => {
    const r = region();
    pidLabel.textContent = r.terms.parcel_id;
    areaLabel.textContent = areaFieldLabel(r);
    pid.placeholder = `e.g. ${r.parcel_id_example}`;
    pidHint.textContent = `As written on the papers, e.g. ${r.parcel_id_example}.`;
  };
  regionSel.addEventListener("change", words);
  words();
  const errors = el("div", { class: "form-errors", role: "alert" });

  const save = async (e) => {
    e.preventDefault();
    const missing = [[title, "a name for this check"], [pid, region().terms.parcel_id], [place, "the place"]]
      .filter(([i]) => !i.value.trim()).map(([, w]) => `Fill in ${w}.`);
    if (area.value !== "" && !(Number(area.value) >= 0)) missing.push("Area must be a number of zero or more.");
    if (missing.length) return listErrors(errors, missing);
    const values = { parcel_id: pid.value.trim(), place: place.value.trim(), area: area.value === "" ? null : Number(area.value) };
    if (c) {
      const problems = await app.commit((next) => {
        next.title = title.value.trim();
        if (plot) Object.assign(next.facts.parcels.find((p) => p.id === plot.id), values);
        else next.facts.parcels.push({ id: "u-plot-1", ...values, parent: null, page: null });
      });
      if (problems.length) return listErrors(errors, problems);
      return app.go(`#/new/${encodeURIComponent(c.id)}/2`);
    }
    const id = `case-${Date.now().toString(36)}`;
    const r = region().id;
    const next = { id, title: title.value.trim(), region: r, source: null, pageText: {},
      facts: { name: `${title.value.trim()} (entered by hand)`, fictional: false, region: r, pages: [],
               parcels: [{ id: "u-plot-1", ...values, parent: null, page: null }],
               parties: [], deeds: [], deaths: [], heirs: [], identity: [], proposed_sale: null } };
    const problems = validateCase(next.facts);
    if (problems.length) return listErrors(errors, problems);
    await saveCase(next);
    app.go(`#/new/${encodeURIComponent(id)}/2`);
  };

  const fileInput = el("input", { type: "file", accept: "application/json,.json", hidden: true });
  fileInput.addEventListener("change", async () => {
    const file = fileInput.files[0];
    fileInput.value = "";
    if (file) await app.importCase(await file.text(), file.name);
  });

  return el("div", { class: "wiz-body" },
    c ? null : el("section", { class: "onboard", "aria-labelledby": "ob-h" },
      el("h3", { id: "ob-h" }, "Before you start"),
      el("ol", { class: "ob-steps" },
        el("li", {}, el("b", {}, "Have the seller's papers in front of you. "),
          "Sale deeds, inheritance or partition papers, death certificates, loan and release papers."),
        el("li", {}, el("b", {}, "Type in what they say. "),
          "Plot Twist does not read scans or PDFs, and nothing is uploaded: your case stays in this browser."),
        el("li", {}, el("b", {}, "You get questions to ask, not a ruling on the land. "),
          `${RULE_FILES.length} fixed checks look for broken links. They can't tell if a paper is genuine, and this is not legal advice.`)),
      el("p", { class: "hint" }, "Want to see one first? ", el("a", { href: "#/demo" }, "Watch the product demo"),
        " or open a ", el("a", { href: "#/cases" }, "fictional sample case"), ".")),
    el("form", { class: "wiz-form", novalidate: true, onsubmit: save },
      el("div", { class: "field" }, el("label", { for: "w-title" }, "Name for this check", req(true)), title,
        el("p", { class: "field-hint" }, "Only you see this.")),
      el("div", { class: "field" }, el("label", { for: "w-region" }, "Where is the land?", req(true)), regionSel,
        el("p", { class: "field-hint" }, c ? "Fixed once a check is started." :
          "Sets the words used for documents, plot numbers and name clues. The checks are the same everywhere.")),
      el("div", { class: "field" }, el("label", { for: "w-pid" }, pidLabel, req(true)), pid, pidHint),
      el("div", { class: "field" }, el("label", { for: "w-place" }, "Place", req(true)), place),
      el("div", { class: "field" }, el("label", { for: "w-area" }, areaLabel, req(false)), area,
        el("p", { class: "field-hint", id: "w-area-hint" }, "Only needed to check that split plots don't add up to more land than exists.")),
      errors,
      el("div", { class: "wiz-nav" },
        el("a", { class: "btn", href: c ? `#/case/${encodeURIComponent(c.id)}` : "#/cases" }, c ? "Back to results" : "Cancel"),
        el("button", { type: "submit", class: "primary" }, c ? "Save and continue" : "Create and continue"))),
    c ? null : el("details", { class: "advanced" }, el("summary", {}, "Advanced: import a case file (JSON)"),
      el("p", { class: "hint" }, "A case exported from Plot Twist, or a packet's facts.json. It is checked before it is loaded."),
      button("Choose a JSON file", () => fileInput.click()), fileInput));
}

// ---- Step 2: owners and transfers, in date order ----
function stepTwo(app) {
  const f = app.case.facts;
  const r = app.region;
  const deeds = [...f.deeds].sort((a, b) => (a.date || "9999").localeCompare(b.date || "9999") || a.id.localeCompare(b.id));
  return el("div", { class: "wiz-body" },
    el("p", { class: "lede" }, "Start with the oldest document you have (how the first owner got the land), then add " +
      "each later one. Dates put them in order. A document without a date is listed last, and checks that need it " +
      "will say \"can't check\" until it has one."),
    el("div", { class: "wiz-actions" },
      button("Add a person", () => personForm(app), { class: f.parties.length ? "" : "primary" }),
      button("Add a document", () => deedForm(app), { class: f.parties.length ? "primary" : "" }),
      button("Add a death record", () => deathForm(app)),
      button(`Add ${term(r, "heir").toLowerCase()}`, () => heirForm(app)),
      button(`Add a ${term(r, "parcel_id").toLowerCase()}`, () => plotForm(app)),
      f.parcels.length ? button("Split a plot", () => plotForm(app, null,
        { parent: f.proposed_sale?.parcel || f.parcels.find((c) => !c.parent)?.id || f.parcels[0].id })) : null,
      button(f.proposed_sale ? "Edit the sale you are checking" : "Add the sale you are checking", () => offerForm(app))),
    f.parties.length ? cardSection("People and organisations", f.parties.length, null, f.parties.map((p) => personCard(app, p)))
      : emptyState("No people yet.", "Add the owners, buyers, lenders and heirs named on the papers. Then add the documents between them.",
          button("Add the first person", () => personForm(app), { class: "primary" })),
    cardSection("Documents, oldest first", f.deeds.length, null, deeds.map((d) => docCard(app, d))),
    cardSection(`Land (${term(r, "parcel_id")})`, f.parcels.length,
      button(`Add a ${term(r, "parcel_id").toLowerCase()}`, () => plotForm(app), { class: "link" }),
      f.parcels.map((c) => plotCard(app, c))),
    f.parcels.length ? el("p", { class: "hint" }, "Was the land divided? Use \"Split off a plot\" on the bigger plot and " +
      "give each piece its area, so Plot Twist can check that the pieces sold don't add up to more land than exists.") : null,
    deathsAndHeirs(app));
}

function deathsAndHeirs(app) {
  const f = app.case.facts;
  const r = app.region;
  if (!f.deaths.length && !f.heirs.length) return null;
  const name = (id) => personLabel(r, app.idx.party.get(id));
  return el("section", { class: "card-section" },
    el("div", { class: "card-section-head" }, el("h3", {}, `Deaths and ${term(r, "heir").toLowerCase()}s`)),
    el("ul", { class: "plain-list" },
      ...f.deaths.map((d) => el("li", {}, `${name(d.party)} died ${d.date || "(date unavailable)"} `,
        button("Edit", () => deathForm(app, d), { class: "link" }))),
      ...f.heirs.map((h) => el("li", {}, `${name(h.heir)} is ${term(r, "heir").toLowerCase()} of ${name(h.of)} `,
        button("Edit", () => heirForm(app, h), { class: "link" })))));
}

// ---- Step 3: evidence pages ----
function stepThree(app) {
  const f = app.case.facts;
  const cites = citations(app);
  return el("div", { class: "wiz-body" },
    el("p", { class: "lede" }, "Every fact keeps a link to the page it came from, and every finding shows those pages. " +
      "When you add a document, what you type under \"What the document says\" becomes its page."),
    el("p", { class: "hint" }, "Plot Twist cannot tell whether a page is genuine: entered is not verified. Check originals " +
      "at the registry or with a lawyer. There is no PDF or scan upload; type in the key lines."),
    f.pages.length ? el("ul", { class: "page-cards" }, ...f.pages.map((p) => pageCard(app, p, cites))) : emptyState("No pages yet.", "Pages appear here as you add documents in step 2.",
      el("a", { class: "btn", href: `#/new/${encodeURIComponent(app.case.id)}/2` }, "Go to ownership history")),
    el("details", { class: "advanced" }, el("summary", {}, "Advanced: work with a JSON file"),
      el("p", { class: "hint" }, "Export this case to keep a copy, move it to another browser, or run it with the " +
        "command line (plottwist check). Import from My investigations."),
      button("Export this case as JSON", () => app.exportCase())));
}

// ---- Step 4: review ----
function stepFour(app) {
  const f = app.case.facts;
  const r = app.result;
  const problems = validateCase(f);
  const gaps = r.coverage.filter(isGap);
  const todo = [];
  if (!f.deeds.length) todo.push("No documents yet: the checks have nothing to walk.");
  if (!f.proposed_sale) todo.push("No sale to check: add who is offering the land, so the checks on the sale itself can run.");
  const undated = f.deeds.filter((d) => !d.date).length;
  if (undated) todo.push(`${count(undated, "document")} without a date: check R0 will say "can't check".`);
  return el("div", { class: "wiz-body" },
    el("dl", { class: "ov-facts" },
      el("div", {}, el("dt", {}, "People"), el("dd", {}, String(f.parties.length))),
      el("div", {}, el("dt", {}, "Documents"), el("dd", {}, String(f.deeds.length))),
      el("div", {}, el("dt", {}, "Land"), el("dd", {}, String(f.parcels.length))),
      el("div", {}, el("dt", {}, "Source pages"), el("dd", {}, String(f.pages.length))),
      el("div", {}, el("dt", {}, "Deaths"), el("dd", {}, String(f.deaths.length))),
      el("div", {}, el("dt", {}, "Sale to check"), el("dd", {}, f.proposed_sale ? "Yes" : "Not yet"))),
    problems.length ? el("section", { class: "form-errors" }, el("h3", {}, "Fix these first"),
      el("ul", {}, ...problems.map((p) => el("li", {}, p)))) : null,
    todo.length ? el("section", { class: "wiz-todo" }, el("h3", {}, "Known missing information"),
      el("ul", {}, ...todo.map((t) => el("li", {}, t))),
      f.proposed_sale ? null : button("Add the sale you are checking", () => offerForm(app))) : null,
    el("section", {}, el("h3", {}, "What the papers cover"),
      el("p", { class: "hint" }, gaps.length ? `${count(gaps.length, "area")} to confirm. Gaps don't change the result.` : "Nothing flagged."),
      coverageKey(), coverageList(r.coverage)),
    el("section", { class: "wiz-result" }, el("h3", {}, "Result"),
      el("p", { class: "hint" }, `The ${RULE_FILES.length} checks ran on Relate when you last saved.`),
      el("div", { class: `stamp ${verdictClass(r.verdict)}` },
        el("b", {}, el("span", { class: "v-icon", "aria-hidden": "true" }, VERDICT_ICON[r.verdict]), r.verdict),
        el("span", {}, count(r.flags.length, "finding")))));
}
