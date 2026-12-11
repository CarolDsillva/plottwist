// Facts an AI assistant proposed from the user's documents (plottwist/drafts.py, via the MCP
// server), waiting for a person. They live in case.proposals and are NOT checked: a fact only
// moves into case.facts when the person accepts it here, and then the checks run again.
// Nothing in this file decides anything about the land.
import { el, button, count, areaText, deedType, personLabel } from "../ui.js";

const KINDS = ["deeds", "deaths", "heirs"];
export const PENDING = "CONFIRM FACTS FIRST";

export function waiting(c) {
  const p = c.proposals;
  if (!p) return 0;
  return KINDS.reduce((n, k) => n + (p[k] || []).length, 0) + (p.proposed_sale ? 1 : 0);
}

// The proposals as a flat list of {kind, i, item}: what the person accepts or rejects.
function items(c) {
  const p = c.proposals;
  if (!p) return [];
  const out = KINDS.flatMap((kind) => (p[kind] || []).map((item, i) => ({ kind, i, item })));
  if (p.proposed_sale) out.push({ kind: "proposed_sale", i: 0, item: p.proposed_sale });
  return out;
}

const find = (c, kind, id) => [...c.facts[kind], ...(c.proposals[kind] || [])].find((x) => x.id === id);

function describe(app, c, { kind, item }) {
  const who = (id) => { const p = find(c, "parties", id); return p ? personLabel(app.region, p) : id; };
  const plot = (id) => { const p = find(c, "parcels", id); return p ? app.labelOf(p) : id || "no plot named"; };
  if (kind === "deeds") {
    const d = item;
    return `${deedType(app.region, d.type)}${d.doc_no ? ` ${d.doc_no}` : ""}${d.date ? ` (${d.date})` : " (no date)"}: ` +
      `${d.grantors.map(who).join(", ") || "nobody"} to ${d.grantees.map(who).join(", ") || "nobody"}, ${plot(d.parcel)}` +
      `${d.area != null ? `, ${areaText(app.region, d.area)}` : ""}.`;
  }
  if (kind === "deaths") return `${who(item.party)} died${item.date ? ` on ${item.date}` : " (no date)"}.`;
  if (kind === "heirs") return `${who(item.heir)} is a legal heir of ${who(item.of)}.`;
  return `The sale being checked: ${who(item.seller)} offers ${plot(item.parcel)}.`;
}

// Everything an accepted proposal points at that is not confirmed yet (its people, its plot and
// the plots that plot was split from, its page) comes along with it.
function withDeps(next, { kind, item }) {
  const take = (k, id) => {
    if (!id || next.facts[k].some((x) => x.id === id)) return;
    const j = (next.proposals[k] || []).findIndex((x) => x.id === id);
    if (j < 0) return;
    const [x] = next.proposals[k].splice(j, 1);
    next.facts[k].push(x);
    if (k === "parcels") { take("parcels", x.parent); take("pages", x.page); }
    if (k === "parties") take("pages", x.page);
  };
  const ids = kind === "deeds" ? { parties: [...item.grantors, ...item.grantees], parcels: [item.parcel] }
    : kind === "deaths" ? { parties: [item.party] }
    : kind === "heirs" ? { parties: [item.heir, item.of] }
    : { parties: [item.seller], parcels: [item.parcel] };
  for (const [k, list] of Object.entries(ids)) list.forEach((id) => take(k, id));
  take("pages", item.page);
}

function accept(app, entry) {
  return app.commit((next) => {
    if (entry.kind === "proposed_sale") {
      const item = next.proposals.proposed_sale;
      withDeps(next, { kind: entry.kind, item });
      next.facts.proposed_sale = item;
      next.proposals.proposed_sale = null;
    } else {
      const [item] = next.proposals[entry.kind].splice(entry.i, 1);
      withDeps(next, { kind: entry.kind, item });
      next.facts[entry.kind].push(item);
    }
  });
}

function reject(app, entry) {
  return app.commit((next) => {
    if (entry.kind === "proposed_sale") next.proposals.proposed_sale = null;
    else next.proposals[entry.kind].splice(entry.i, 1);
  });
}

// Accept in an order that keeps references valid: deeds by date, then deaths, heirs, the sale.
async function acceptAll(app) {
  const order = ["deeds", "deaths", "heirs", "proposed_sale"];
  for (;;) {
    const list = items(app.case);
    if (!list.length) return [];
    list.sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind) ||
      String(a.item.date || "").localeCompare(String(b.item.date || "")));
    const problems = await accept(app, list[0]);
    if (problems && problems.length) return problems;
  }
}

export function proposalsBanner(app) {
  const n = waiting(app.case);
  if (!n) return null;
  return el("div", { class: "proposals-banner", role: "status" },
    el("p", {}, el("strong", {}, `${count(n, "fact")} read from your documents ${n === 1 ? "is" : "are"} waiting for you. `),
      "An AI assistant proposed them. The checks leave them out until you confirm each one."),
    button("Review proposed facts", () => openReview(app), { class: "primary" }));
}

export function openReview(app) {
  const dlg = el("dialog", { class: "proposals-dialog", "aria-labelledby": "prop-h" });
  const body = el("div");
  const errors = el("div", { class: "form-errors", role: "alert" });
  const render = () => {
    const list = items(app.case);
    if (!list.length) { dlg.close(); return; }
    body.replaceChildren(el("ol", { class: "proposal-list" }, ...list.map((entry) => {
      const pageId = entry.item.page;
      const page = [...app.case.facts.pages, ...app.case.proposals.pages].find((x) => x.id === pageId);
      return el("li", { class: "proposal" },
        el("p", { class: "proposal-fact" }, describe(app, app.case, entry)),
        page ? el("blockquote", {}, `"${page.excerpt}"`, el("small", {}, ` (${page.file})`)) : null,
        el("div", { class: "proposal-actions" },
          button("Accept", async () => done(await accept(app, entry)), { class: "primary small" }),
          button("Reject", async () => done(await reject(app, entry)), { class: "small" }),
          page ? button("Read the document", () => app.openPage(pageId), { class: "link" }) : null));
    })));
  };
  // commit() redraws the case screen under the dialog; the dialog itself stays open.
  const done = (problems) => {
    errors.textContent = problems && problems.length
      ? `Not accepted: ${problems.slice(0, 3).join("; ")}. Accept what it depends on first.` : "";
    render();
  };
  dlg.append(
    el("h2", { id: "prop-h" }, "Facts proposed from your documents"),
    el("p", { class: "hint" }, "Check each one against the document's own words. Accepted facts join the case and the " +
      "checks run again; rejected ones are dropped. The assistant never decides whether two names are the same person: " +
      "the checks ask you that afterwards."),
    errors, body,
    el("div", { class: "proposal-foot" },
      button("Accept all", async () => done(await acceptAll(app)), { class: "ghost" }),
      el("form", { method: "dialog" }, el("button", {}, "Close"))));
  dlg.addEventListener("close", () => dlg.remove());
  document.body.append(dlg);
  render();
  dlg.showModal();
}
