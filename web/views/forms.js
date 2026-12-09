// Forms to add, edit and delete what a case is made of. Every label comes from the region
// pack. A change only goes through if validateCase() (the port of schema.check_references)
// finds nothing broken; otherwise the dialog stays open and says what is wrong.
import { el, button, term, deedType, personLabel, freshId, today } from "../ui.js";

const LAND_TYPES = ["Sale", "Gift", "Partition", "Release", "Inheritance"];
const SIDES = {
  Sale: ["Seller(s)", "Buyer(s)"], Gift: ["Giver(s)", "Receiver(s)"], Partition: ["Owner(s) dividing", "Who gets this part"],
  Release: ["Who gives up their share", "Who receives it"], Inheritance: ["Owner who died", "Heir(s) who receive it"],
  POA: ["Owner giving the power", "Agent who may sign"], Revocation: ["Owner cancelling the power", "Agent (optional)"],
  Lien: ["Owner borrowing", "Lender"], LienRelease: ["Lender", "Owner"],
};

// ---- A generic dialog form ----
// fields: [{key, label, type, options, hint, show(values), required}]
// onSave(values) -> problems (string[]); an empty list closes the dialog.
export function openForm({ title, intro, fields, values = {}, onSave, onDelete, deleteLabel = "Delete" }) {
  const dlg = el("dialog", { class: "form-dialog", "aria-label": title });
  const form = el("form", { method: "dialog", novalidate: true });
  const errors = el("div", { class: "form-errors", role: "alert" });
  const state = structuredClone(values);
  const rows = [];

  for (const f of fields) {
    const id = `fld-${f.key}`;
    let input;
    if (f.type === "select") {
      input = el("select", { id },
        ...(f.required ? [] : [el("option", { value: "" }, f.empty || "None")]),
        ...f.options.map(([v, label]) => el("option", { value: v }, label)));
      input.value = state[f.key] ?? "";
    } else if (f.type === "textarea") {
      input = el("textarea", { id, rows: 5 });
      input.value = state[f.key] ?? "";
    } else if (f.type === "people") {
      input = peoplePicker(id, f.options, state[f.key] || [], (list) => { state[f.key] = list; });
    } else {
      input = el("input", { id, type: f.type || "text", ...(f.type === "number" ? { step: "any", min: "0" } : {}),
                            ...(f.placeholder ? { placeholder: f.placeholder } : {}) });
      input.value = state[f.key] ?? "";
    }
    if (f.type !== "people") {
      input.addEventListener("input", () => { state[f.key] = input.value; refresh(); });
      input.addEventListener("change", () => { state[f.key] = input.value; refresh(); });
    }
    const label = typeof f.label === "function" ? f.label(state) : f.label;
    const row = el("div", { class: "field" },
      el("label", { for: id }, label, f.required ? el("span", { class: "req", title: "required" }, " *") : null),
      input, f.hint ? el("p", { class: "field-hint" }, f.hint) : null);
    rows.push([f, row]);
    form.append(row);
  }

  function refresh() {
    for (const [f, row] of rows) {
      row.hidden = f.show ? !f.show(state) : false;
      if (typeof f.label === "function") row.querySelector("label").firstChild.textContent = f.label(state);
    }
  }
  refresh();

  const save = el("button", { type: "submit", class: "primary" }, "Save and re-check");
  const actions = el("div", { class: "form-actions" }, save,
    button("Cancel", () => dlg.close()),
    onDelete ? button(deleteLabel, async () => {
      if (!confirm(`${deleteLabel}? You can add it again later.`)) return;
      const problems = await onDelete();
      if (problems.length) showProblems(problems); else dlg.close();
    }, { class: "danger" }) : null);
  form.append(errors, actions);

  function showProblems(problems) {
    errors.replaceChildren(el("p", {}, "This change can't be saved yet:"),
      el("ul", {}, ...problems.map((p) => el("li", {}, p))));
  }

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const missing = fields.filter((f) => f.required && (!f.show || f.show(state)) &&
      (Array.isArray(state[f.key]) ? !state[f.key].length : !String(state[f.key] ?? "").trim()));
    if (missing.length) return showProblems(missing.map((f) => `Fill in: ${typeof f.label === "function" ? f.label(state) : f.label}`));
    save.disabled = true;
    try {
      const problems = await onSave(state);
      if (problems.length) showProblems(problems); else dlg.close();
    } finally {
      save.disabled = false;
    }
  });

  dlg.append(...[el("h2", {}, title), intro ? el("p", { class: "hint" }, intro) : null, form].filter(Boolean));
  dlg.addEventListener("close", () => dlg.remove());
  document.body.append(dlg);
  dlg.showModal();
  return dlg;
}

// Pick several people: type to search, Enter or "Add" to add, × to remove.
function peoplePicker(id, options, chosen, onChange) {
  const listId = `${id}-list`;
  const byLabel = new Map(options.map(([v, label]) => [label, v]));
  const byId = new Map(options.map(([v, label]) => [v, label]));
  const list = [...chosen];
  const chips = el("div", { class: "chips" });
  const input = el("input", { id, list: listId, placeholder: "Type a name" });
  const draw = () => {
    chips.replaceChildren(...list.map((pid) => el("span", { class: "chip" }, byId.get(pid) || pid,
      button("×", () => { list.splice(list.indexOf(pid), 1); draw(); onChange([...list]); },
             { "aria-label": `Remove ${byId.get(pid) || pid}` }))));
  };
  const add = () => {
    const pid = byLabel.get(input.value) || (byId.has(input.value) ? input.value : null);
    if (pid && !list.includes(pid)) { list.push(pid); draw(); onChange([...list]); }
    input.value = "";
  };
  input.addEventListener("change", add);
  input.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); add(); } });
  draw();
  return el("div", { class: "people-picker" }, chips,
    el("div", { class: "picker-row" }, input, button("Add", add)),
    el("datalist", { id: listId }, ...options.map(([, label]) => el("option", { value: label }))));
}

// ---- Option lists ----
const peopleOptions = (app) => app.case.facts.parties
  .map((p) => [p.id, personLabel(app.region, p)])
  .sort((a, b) => a[1].localeCompare(b[1]));
const plotOptions = (app) => app.case.facts.parcels
  .map((c) => [c.id, app.labelOf(c)])
  .sort((a, b) => a[1].localeCompare(b[1], undefined, { numeric: true }));
const deedOptions = (app, type) => app.case.facts.deeds.filter((d) => d.type === type)
  .map((d) => [d.id, `${deedType(app.region, d.type)} ${d.doc_no || d.id} (${d.date || "no date"})`]);

// Page text for a fact: edits go to a page of the user's own, never over a sample page.
function setPageText(next, pageId, text, fallbackTitle) {
  const f = next.facts;
  const current = pageId ? next.pageText[pageId] ?? f.pages.find((p) => p.id === pageId)?.excerpt : null;
  if (pageId && (text ?? "") === (current ?? "")) return pageId;
  const own = pageId && pageId.startsWith("u-page-") ? pageId : freshId(f, "page");
  const body = (text || "").trim() || `${fallbackTitle}\n\n(Entered by hand on ${today()}.)`;
  const excerpt = body.split("\n").find((l) => l.trim())?.trim().slice(0, 120) || fallbackTitle;
  const page = f.pages.find((p) => p.id === own);
  if (page) page.excerpt = excerpt;
  else f.pages.push({ id: own, file: `pages/${own}.md`, excerpt });
  next.pageText[own] = body;
  return own;
}

const pageTextOf = (app, pageId) => (pageId ? app.case.pageText[pageId] ??
  app.case.facts.pages.find((p) => p.id === pageId)?.excerpt ?? "" : "");

const textField = { key: "text", label: "What the document says", type: "textarea",
  hint: "Shown as this fact's source page. Leave it as it is to keep the original page." };

// ---- The forms ----
// preset: starting values for a new document (e.g. {parcel} from a plot card).
export function deedForm(app, deed = null, preset = {}) {
  const r = app.region;
  const types = Object.keys(r.deed_types).map((t) => [t, deedType(r, t)]);
  const values = deed ? { ...deed, area: deed.area ?? "", text: pageTextOf(app, deed.page) }
                      : { type: "Sale", grantors: [], grantees: [], date: "", text: "",
                          // one plot in the case (or the one on sale): start with it chosen
                          parcel: app.case.facts.parcels.length === 1 ? app.case.facts.parcels[0].id
                            : app.case.facts.proposed_sale?.parcel || "", ...preset };
  openForm({
    title: deed ? `Edit: ${deedType(r, deed.type)} ${deed.doc_no || ""}` : "Add a document",
    intro: "Every change saves to this browser and re-runs all the checks.",
    values,
    fields: [
      { key: "type", label: "Kind of document", type: "select", options: types, required: true },
      { key: "doc_no", label: "Document number", placeholder: "as written on it, e.g. 1432/2009" },
      { key: "date", label: "Date", type: "date", hint: "Leave empty if the date can't be read: checks that need it will say \"can't check\" instead of guessing." },
      { key: "grantors", label: (s) => (SIDES[s.type] || SIDES.Sale)[0], type: "people", options: peopleOptions(app), required: true },
      { key: "grantees", label: (s) => (SIDES[s.type] || SIDES.Sale)[1], type: "people", options: peopleOptions(app),
        show: (s) => s.type !== "Revocation" },
      { key: "parcel", label: term(r, "parcel_id"), type: "select", options: plotOptions(app),
        show: (s) => !["POA", "Revocation"].includes(s.type), required: true },
      { key: "area", label: `Area (${r.area_unit})`, type: "number", show: (s) => LAND_TYPES.includes(s.type),
        hint: "Only needed when part of a plot is sold." },
      { key: "under_poa", label: "Signed using this power of attorney", type: "select", options: deedOptions(app, "POA"),
        empty: "No: the owner signed", show: (s) => LAND_TYPES.includes(s.type) },
      { key: "revokes", label: "Power of attorney it cancels", type: "select", options: deedOptions(app, "POA"),
        show: (s) => s.type === "Revocation", required: true },
      { key: "releases", label: "Loan it releases", type: "select", options: deedOptions(app, "Lien"),
        show: (s) => s.type === "LienRelease", required: true },
      textField,
    ],
    onSave: (s) => app.commit((next) => {
      const f = next.facts;
      const id = deed ? deed.id : freshId(f, "deed");
      const land = LAND_TYPES.includes(s.type);
      const obj = {
        id, type: s.type, doc_no: s.doc_no || null, date: s.date || null,
        grantors: s.grantors || [], grantees: s.type === "Revocation" ? (s.grantees || []) : (s.grantees || []),
        parcel: ["POA", "Revocation"].includes(s.type) ? null : (s.parcel || null),
        area: land && s.area !== "" && s.area !== null && s.area !== undefined ? Number(s.area) : null,
        under_poa: land ? s.under_poa || null : null,
        revokes: s.type === "Revocation" ? s.revokes || null : null,
        releases: s.type === "LienRelease" ? s.releases || null : null,
      };
      obj.page = setPageText(next, deed?.page, s.text, `${deedType(r, s.type)} ${s.doc_no || ""}`.trim());
      if (deed) f.deeds[f.deeds.findIndex((d) => d.id === deed.id)] = obj;
      else f.deeds.push(obj);
    }),
    onDelete: deed ? () => app.commit((next) => {
      next.facts.deeds = next.facts.deeds.filter((d) => d.id !== deed.id);
    }) : null,
  });
}

export function deathForm(app, death = null, partyId = null) {
  const values = death ? { ...death, text: pageTextOf(app, death.page) } : { party: partyId || "", date: "", text: "" };
  openForm({
    title: death ? "Edit death record" : "Add a death record",
    values,
    fields: [
      { key: "party", label: "Who died", type: "select", options: peopleOptions(app), required: true },
      { key: "date", label: "Date of death", type: "date", hint: "Leave empty if unknown: checks R3 and R7 will say they could not run." },
      textField,
    ],
    onSave: (s) => app.commit((next) => {
      const f = next.facts;
      const name = f.parties.find((p) => p.id === s.party)?.name || s.party;
      const obj = { party: s.party, date: s.date || null,
                    page: setPageText(next, death?.page, s.text, `Death record: ${name}`) };
      if (death) f.deaths[f.deaths.findIndex((d) => d.party === death.party)] = obj;
      else f.deaths.push(obj);
    }),
    onDelete: death ? () => app.commit((next) => {
      next.facts.deaths = next.facts.deaths.filter((d) => d.party !== death.party);
    }) : null,
  });
}

export function heirForm(app, heir = null, ofId = null) {
  const r = app.region;
  const values = heir ? { ...heir, text: pageTextOf(app, heir.page) } : { heir: "", of: ofId || "", text: "" };
  openForm({
    title: heir ? `Edit ${term(r, "heir").toLowerCase()}` : `Add a ${term(r, "heir").toLowerCase()}`,
    values,
    fields: [
      { key: "heir", label: term(r, "heir"), type: "select", options: peopleOptions(app), required: true },
      { key: "of", label: "Heir of (the person who died)", type: "select", options: peopleOptions(app), required: true },
      textField,
    ],
    onSave: (s) => app.commit((next) => {
      const f = next.facts;
      const name = f.parties.find((p) => p.id === s.of)?.name || s.of;
      const obj = { heir: s.heir, of: s.of, page: setPageText(next, heir?.page, s.text, `Heirs of ${name}`) };
      if (heir) f.heirs[f.heirs.findIndex((h) => h.heir === heir.heir && h.of === heir.of)] = obj;
      else f.heirs.push(obj);
    }),
    onDelete: heir ? () => app.commit((next) => {
      next.facts.heirs = next.facts.heirs.filter((h) => !(h.heir === heir.heir && h.of === heir.of));
    }) : null,
  });
}

export function personForm(app, person = null) {
  const r = app.region;
  const values = person ? { name: person.name, ...(person.clues || {}) } : { name: "" };
  openForm({
    title: person ? `Edit ${person.name}` : "Add a person or organisation",
    intro: "The extra fields help tell apart people with similar names.",
    values,
    fields: [
      { key: "name", label: "Name, as written on the documents", required: true },
      ...r.name_clues.map((c) => ({ key: c.key, label: c.label })),
    ],
    onSave: (s) => app.commit((next) => {
      const clues = Object.fromEntries(r.name_clues.map((c) => [c.key, (s[c.key] || "").trim()]).filter(([, v]) => v));
      const obj = { id: person ? person.id : freshId(next.facts, "person"), name: s.name.trim(), clues };
      const f = next.facts;
      if (person) f.parties[f.parties.findIndex((p) => p.id === person.id)] = obj;
      else f.parties.push(obj);
    }),
    onDelete: person ? () => app.commit((next) => {
      next.facts.parties = next.facts.parties.filter((p) => p.id !== person.id);
    }) : null,
  });
}

// preset.parent: open as "split a plot out of this one".
export function plotForm(app, plot = null, preset = {}) {
  const r = app.region;
  const parent = preset.parent ? app.case.facts.parcels.find((c) => c.id === preset.parent) : null;
  const values = plot ? { ...plot, area: plot.area ?? "" }
    : { parcel_id: "", place: parent?.place || app.defaultPlace(), area: "", parent: "", ...preset };
  openForm({
    title: plot ? `Edit ${app.labelOf(plot)}` : parent ? `Split a plot out of ${app.labelOf(parent)}`
      : `Add a ${term(r, "parcel_id").toLowerCase()}`,
    intro: plot ? null : "If land was divided, add each piece with \"Carved out of\" set to the bigger plot. With areas " +
      "filled in, the check for overselling (R4) adds the pieces up against the plot they came from.",
    values,
    fields: [
      { key: "parcel_id", label: term(r, "parcel_id"), required: true, placeholder: r.parcel_id_example,
        hint: `For example ${r.parcel_id_example}.` },
      { key: "place", label: term(r, "place"), required: true },
      { key: "area", label: `Area (${r.area_unit})`, type: "number" },
      { key: "parent", label: "Carved out of", type: "select", hint: "Leave empty for a plot that wasn't split off another one.",
        options: plotOptions(app).filter(([id]) => !plot || id !== plot.id), empty: "Not carved out of another plot" },
    ],
    onSave: (s) => app.commit((next) => {
      const f = next.facts;
      const obj = { id: plot ? plot.id : freshId(f, "plot"), parcel_id: s.parcel_id.trim(), place: s.place.trim(),
                    area: s.area === "" || s.area === null ? null : Number(s.area), parent: s.parent || null,
                    page: plot?.page ?? null };
      if (plot) f.parcels[f.parcels.findIndex((c) => c.id === plot.id)] = obj;
      else f.parcels.push(obj);
    }),
    onDelete: plot ? () => app.commit((next) => {
      next.facts.parcels = next.facts.parcels.filter((c) => c.id !== plot.id);
    }) : null,
  });
}

export function offerForm(app) {
  const sale = app.case.facts.proposed_sale;
  openForm({
    title: "The sale you are checking",
    intro: "Who is offering to sell you which plot. Checks R7 and R8 look at this.",
    values: sale ? { ...sale, text: pageTextOf(app, sale.page) }
      : { seller: "", parcel: app.case.facts.parcels.length === 1 ? app.case.facts.parcels[0].id : "", text: "" },
    fields: [
      { key: "seller", label: "Seller (as named in the offer)", type: "select", options: peopleOptions(app), required: true },
      { key: "parcel", label: term(app.region, "parcel_id"), type: "select", options: plotOptions(app), required: true },
      { ...textField, label: "What the offer or agreement says" },
    ],
    onSave: (s) => app.commit((next) => {
      next.facts.proposed_sale = { seller: s.seller, parcel: s.parcel,
        page: setPageText(next, sale?.page, s.text, "The sale being checked") };
    }),
    onDelete: sale ? () => app.commit((next) => { next.facts.proposed_sale = null; }) : null,
    deleteLabel: "Remove the offer",
  });
}

export function newCaseForm(regions, regionId, onCreate) {
  openForm({
    title: "Start a new case",
    intro: "Type in the seller's papers yourself. Nothing leaves this browser.",
    values: { title: "", region: regionId, place: "" },
    fields: [
      { key: "title", label: "Name for this case", required: true, placeholder: "e.g. Plot near the lake" },
      { key: "region", label: "Where is the land?", type: "select", required: true,
        options: Object.values(regions).map((r) => [r.id, r.name]) },
      { key: "place", label: "Place (village, county or registration section)" },
    ],
    onSave: async (s) => { await onCreate(s); return []; },
  });
}

// Edit the text of a page you typed in (pages from a sample packet are read-only).
export function pageForm(app, page) {
  openForm({
    title: `Edit page ${page.id}`,
    intro: "This is what you typed as the document's text. Plot Twist does not read scans; it shows this text as the source.",
    values: { text: pageTextOf(app, page.id) },
    fields: [{ key: "text", label: "What the document says", type: "textarea", required: true }],
    onSave: (s) => app.commit((next) => { setPageText(next, page.id, s.text, page.id); }),
  });
}
