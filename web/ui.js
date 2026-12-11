// Small shared helpers for the views. No checking logic lives here.

export const $ = (id) => document.getElementById(id);

// Build DOM. Text always goes in through text nodes, so document text can't inject HTML.
// attrs: plain attributes; `onclick: fn` or `on: {click: fn}` attach listeners.
export function el(tag, attrs = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (k === "on") for (const [ev, fn] of Object.entries(v)) n.addEventListener(ev, fn);
    else if (k.startsWith("on") && typeof v === "function") n.addEventListener(k.slice(2), v);
    else if (v === true) n.setAttribute(k, "");
    else if (v !== false && v !== null && v !== undefined) n.setAttribute(k, v);
  }
  for (const k of kids.flat()) if (k !== null && k !== undefined && k !== false) n.append(k);
  return n;
}

export const button = (text, onClick, attrs = {}) =>
  el("button", { type: "button", ...attrs, on: { click: onClick } }, text);

// ---- Region pack words (every local term on screen comes from regions/<id>.json) ----
export const term = (region, key) => region.terms[key] || key;
export const deedType = (region, type) => region.deed_types[type] || type;

// Party label with the clues that tell namesakes apart, e.g. "Ramesh (s/o Ramaiah)",
// "John Mercer (middle name: R, suffix: Jr)". Which clues exist comes from the region pack.
export function personLabel(region, p) {
  if (!p) return "?";
  const c = p.clues || {};
  if (c.relation && c.relative) return `${p.name} (${c.relation} ${c.relative})`;
  const parts = region.name_clues
    .filter((k) => c[k.key] && !p.name.toLowerCase().includes(String(c[k.key]).toLowerCase()))
    .map((k) => `${k.label.split(" (")[0].toLowerCase()}: ${c[k.key]}`);
  return parts.length ? `${p.name} (${parts.join(", ")})` : p.name;
}

// ---- Facts lookups ----
export function index(facts) {
  return {
    party: new Map(facts.parties.map((p) => [p.id, p])),
    parcel: new Map(facts.parcels.map((c) => [c.id, c])),
    deed: new Map(facts.deeds.map((d) => [d.id, d])),
    page: new Map(facts.pages.map((p) => [p.id, p])),
  };
}

// A plot, the plots carved out of it, and the plot it was carved from (all levels).
export function plotFamily(facts, id) {
  const family = new Set([id]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const c of facts.parcels) {
      const down = c.parent && family.has(c.parent) && !family.has(c.id);
      const up = family.has(c.id) && c.parent && !family.has(c.parent);
      if (down) { family.add(c.id); grew = true; }
      if (up) { family.add(c.parent); grew = true; }
    }
  }
  return family;
}

// ---- Graph neighbourhoods (for the plot view and for findings in a big case) ----
// rows: output of plottwist/queries/graph.cypher. Returns the rows for the part of the
// graph around `seeds`: the plots (and their family), every document on them, documents those
// point at, the people on them, their deaths, heirs and the sale being checked.
export function neighbourhood(rows, seeds) {
  const nodes = new Map(rows.filter((r) => r.kind === "node").map((r) => [r.id, r]));
  const edges = rows.filter((r) => r.kind === "edge" && r.rel !== "CITED_IN");
  const keep = new Set([...seeds].filter((id) => nodes.has(id)));
  const label = (id) => nodes.get(id)?.label;
  const grow = (from, to, rels) => {
    for (const e of edges) {
      if (rels && !rels.includes(e.rel)) continue;
      for (const [a, b] of [[e.source, e.target], [e.target, e.source]]) {
        if (keep.has(a) && from.includes(label(a)) && to.includes(label(b))) keep.add(b);
      }
    }
  };
  grow(["Parcel"], ["Parcel"], ["SUBDIVIDED_INTO"]);
  grow(["Parcel"], ["Parcel"], ["SUBDIVIDED_INTO"]);
  grow(["Parcel"], ["Deed", "Offer"]);
  grow(["Deed"], ["Deed"], ["EXECUTED_UNDER", "REVOKES", "RELEASES"]);
  grow(["Deed", "Offer"], ["Party"]);
  grow(["Party"], ["Event"], ["DIED_ON"]);
  return rows.filter((r) => (r.kind === "node" ? keep.has(r.id)
    : r.rel !== "CITED_IN" && keep.has(r.source) && keep.has(r.target)));
}

export function nodeCount(rows) {
  return rows.filter((r) => r.kind === "node").length;
}

// An area in the region pack's unit, plus the pack's everyday unit when it has one:
// "87,120 sq ft (2 acres)" in the US pack, "10,890 sq ft" in India, "2.5 ha" in Kenya.
export function areaText(region, n) {
  const main = `${Number(n).toLocaleString("en-US")} ${region.area_unit}`;
  const also = region.area_also;
  if (!also) return main;
  const v = Math.round((n / also.per) * 100) / 100;
  return `${main} (${v.toLocaleString("en-US")} ${v === 1 ? also.one : also.unit})`;
}
// The label of an area field: "Area (sq ft; 1 acre = 43,560 sq ft)" in the US pack.
export const areaLabel = (region) => `Area (${region.area_unit}` +
  (region.area_also ? `; 1 ${region.area_also.one} = ${region.area_also.per.toLocaleString("en-US")} ${region.area_unit})` : ")");
export const count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export const today = () => new Date().toISOString().slice(0, 10);

// A fresh id not used by anything in the case, e.g. "u-deed-3".
export function freshId(facts, kind) {
  const used = new Set([...facts.pages, ...facts.parcels, ...facts.parties, ...facts.deeds].map((x) => x.id));
  let n = 1;
  while (used.has(`u-${kind}-${n}`)) n += 1;
  return `u-${kind}-${n}`;
}

export function download(name, text) {
  const a = el("a", { href: URL.createObjectURL(new Blob([text], { type: "application/json" })), download: name });
  document.body.append(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 0);
}

// The Plot Twist mark: two linked documents and one broken link. Fixed markup, no user text.
export function mark() {
  const s = document.createElement("span");
  s.className = "mark";
  s.setAttribute("aria-hidden", "true");
  s.innerHTML = '<svg viewBox="0 0 32 32" width="22" height="22"><circle cx="7" cy="16" r="4.5" fill="currentColor"/>' +
    '<circle cx="25" cy="8" r="4.5" fill="currentColor" opacity=".55"/><circle cx="25" cy="24" r="4.5" fill="#ff6b5e"/>' +
    '<path d="M11 14.2 21 9.6" stroke="currentColor" stroke-width="2"/>' +
    '<path d="M11 17.8 21 22.4" stroke="#ff6b5e" stroke-width="2" stroke-dasharray="3 2.5"/></svg>';
  return s;
}

// "What the papers cover": rows from plottwist/queries/coverage.cypher. Decides nothing.
export const COVERAGE_LABEL = { supplied: "Supplied", partial: "Gaps", not_supplied: "Not supplied",
                                unverified: "Not verified", not_needed: "Not needed" };
export const isGap = (c) => ["partial", "not_supplied", "unverified"].includes(c.status);   // worth asking about; never a finding
const COVERAGE_ICON = { supplied: "✓", partial: "◐", not_supplied: "○", unverified: "?", not_needed: "–" };
// What each coverage status means; shown next to the list. Gaps never change the verdict.
export function coverageKey() {
  return el("details", { class: "cov-key" }, el("summary", {}, "What these mean"),
    el("dl", {},
      el("dt", {}, "✓ Supplied"), el("dd", {}, "The papers for this were entered."),
      el("dt", {}, "◐ Gaps"), el("dd", {}, "Some were entered, but something expected is missing (for example, an owner died and no heirs are listed)."),
      el("dt", {}, "○ Not supplied"), el("dd", {}, "Nothing was entered for this, so the checks that need it could not look."),
      el("dt", {}, "? Not verified"), el("dd", {}, "Entered, but nobody has confirmed it is complete or genuine (for example, whether older deeds exist)."),
      el("dt", {}, "– Not needed"), el("dd", {}, "Nothing in these papers calls for it.")));
}

export function coverageList(rows) {
  return el("ul", { class: "coverage" }, ...rows.map((c) => el("li", { class: `cov-${c.status}` },
    el("span", { class: "cov-status" }, el("span", { "aria-hidden": "true" }, `${COVERAGE_ICON[c.status] || ""} `),
      COVERAGE_LABEL[c.status] || c.status),
    el("span", { class: "cov-text" }, el("b", {}, c.area), " ", c.detail,
      c.ask && isGap(c) ? el("span", { class: "cov-ask" }, `Ask for: ${c.ask}`) : null))));
}

// ---- Technical mode: shows Cypher, timings and graph internals open by default ----
export const techMode = () => localStorage.getItem("plottwist-tech") === "1";
export function setTechMode(on) {
  localStorage.setItem("plottwist-tech", on ? "1" : "0");
  document.body.classList.toggle("tech", on);
}

// Verdicts never rely on colour alone: each has a symbol and words.
export const VERDICT_ICON = { STOP: "✕", "ASK YOUR LAWYER": "!", INCOMPLETE: "?", "NO PROBLEMS FOUND": "✓" };
export const verdictClass = (v) => `v-${v.split(" ")[0].toLowerCase()}`;
export const SEVERITY_ICON = { high: "✕", medium: "!", cant_check: "?" };
export function severityKey() {
  return el("details", { class: "cov-key" }, el("summary", {}, "What the labels mean"),
    el("dl", {},
      el("dt", {}, "✕ HIGH"), el("dd", {}, "A broken link in the chain. Don't pay until it is explained and fixed."),
      el("dt", {}, "! MEDIUM"), el("dd", {}, "Something to confirm, such as an unpaid loan or whether two names are one person."),
      el("dt", {}, "? CAN'T CHECK"), el("dd", {}, "A fact a check needs (like a date) is missing, so that check could not run.")));
}

// Why each kind of finding matters to a buyer, in plain words. Keyed by rule id; the finding
// itself (what happened, its steps, pages and question) always comes from the Cypher rule.
export const WHY = {
  R0: "Without this date, checks that compare dates cannot run, so a problem could be hiding there.",
  R1: "If the seller never received the land, they may have nothing to sell you.",
  R2: "If the land was already sold to someone else, that earlier buyer may have the better claim.",
  R3: "A power of attorney ends when the owner dies or cancels it. A sale signed with it afterwards may not bind the owner's estate.",
  R4: "Someone ends up holding paper for land that does not exist. Your plot could be the one that is short.",
  R5: "An unpaid loan usually stays attached to the land, so the lender may still be able to claim it after you buy.",
  R6: "If these are one person, the chain may connect (or a double sale may appear). If not, a link may be missing.",
  R7: "An heir who never signed may still own a share, and can challenge the sale later.",
  R8: "A dead person cannot sign. This is a common sign of someone impersonating the owner.",
};
