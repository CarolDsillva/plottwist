// The printable report: verdict, every finding with its steps and the text of its source
// pages, the history of each plot a finding touches, and the warnings. Print CSS hides the
// app around it, so "Print" gives a clean document.
import { SEVERITY_LABEL, VERDICT_NOTE } from "../engine.js";
import { findingsBadge } from "./case.js";
import { chainSteps, drawChain } from "../../plottwist/templates/chain.js";
import { el, button, count, term, plotFamily, today, coverageList } from "../ui.js";

export function renderReport(root, app) {
  const c = app.case;
  const r = app.result;
  const f = c.facts;
  const region = app.region;
  const word = r.verdict.split(" ")[0].toLowerCase();

  const plots = [...new Set(r.flags.flatMap((fl) => fl.nodes.filter((n) => app.idx.parcel.has(n))))];
  if (!plots.length && f.proposed_sale) plots.push(f.proposed_sale.parcel);
  const shown = new Set();
  const histories = plots.filter((p) => !shown.has(p)).map((p) => {
    const family = plotFamily(f, p);
    family.forEach((x) => shown.add(x));
    const deeds = new Set(f.deeds.filter((d) => family.has(d.parcel)).map((d) => d.id));
    const rows = r.chain.filter((row) => (row.kind === "deed" && deeds.has(row.id)) ||
      (row.kind === "offer" && family.has(f.proposed_sale?.parcel)) ||
      (row.kind === "death" && f.deaths.some((x) => `death:${x.party}` === row.id &&
        f.deeds.some((d) => deeds.has(d.id) && [...d.grantors, ...d.grantees].includes(x.party)))));
    return el("section", { class: "r-history" }, el("h3", {}, app.labelOf(app.idx.parcel.get(p))),
      drawChain(document, chainSteps(rows, r.flags, region.deed_types)));
  });

  const pageText = (id) => c.pageText[id] ?? app.idx.page.get(id)?.excerpt ?? "";
  const cited = [...new Set(r.flags.flatMap((fl) => fl.pages))];

  root.replaceChildren(el("article", { class: "report-view" },
    el("div", { class: "no-print report-tools" },
      el("a", { href: `#/case/${encodeURIComponent(c.id)}` }, "Back to the case"),
      button("Print or save as PDF", () => window.print(), { class: "primary" })),
    el("p", { class: "r-banner" }, "Fictional samples only where marked. Plot Twist is not legal advice."),
    el("header", { class: "r-head" },
      el("h1", {}, "Plot Twist report"),
      el("p", {}, el("b", {}, c.title), ` (${region.name}). Checked ${today()}: ${f.deeds.length} documents, ` +
        `${count(f.parties.length, "person", "people")}, ${count(f.parcels.length, "parcel")}.`),
      f.proposed_sale ? el("p", {}, "Sale being checked: ",
        `${app.idx.party.get(f.proposed_sale.seller)?.name} offers ${app.labelOf(app.idx.parcel.get(f.proposed_sale.parcel))}.`) : null,
      el("div", { class: `stamp v-${word}` }, el("b", {}, r.verdict), el("span", {}, VERDICT_NOTE[r.verdict] || ""))),
    el("section", {},
      el("h2", {}, r.flags.length ? `Findings: ${findingsBadge(r.flags)}` : "Findings"),
      r.flags.length ? el("ol", { class: "r-findings" }, ...r.flags.map((fl, i) => el("li", { class: `s-${fl.severity}`, id: `f${i + 1}` },
        el("p", {}, el("span", { class: "badge" }, SEVERITY_LABEL[fl.severity]), ` ${fl.rule}: ${fl.summary}`),
        fl.steps.length ? el("ol", { class: "steps" }, ...fl.steps.map((s) => el("li", {}, s))) : null,
        fl.question ? el("p", {}, el("b", {}, "Ask the seller: "), fl.question) : null,
        fl.pages.length ? el("p", { class: "r-pages" }, "Sources: ", fl.pages.map((p) => `page ${p}`).join(", ")) : null)))
        : el("p", {}, "No problems found in these papers. The checks only see the documents in this case.")),
    r.elsewhere?.length ? el("section", {}, el("h2", {}, "Elsewhere in these records"),
      el("p", {}, "These are not on the chain of the plot being checked, so they don't change the verdict."),
      el("ul", {}, ...r.elsewhere.map((fl) => el("li", {}, el("span", { class: "badge" }, SEVERITY_LABEL[fl.severity]),
        ` ${fl.rule}: ${fl.summary}`)))) : null,
    el("section", {}, el("h2", {}, "What the papers cover"),
      el("p", {}, "The checks only see what is entered. Gaps are not findings, but a clean result means less where the papers are thin."),
      coverageList(r.coverage)),
    histories.length ? el("section", {}, el("h2", {}, "History of the land involved"), ...histories) : null,
    cited.length ? el("section", {}, el("h2", {}, "Source pages cited"),
      ...cited.map((id) => el("div", { class: "r-page", id }, el("h3", {}, `Page ${id}`), el("pre", {}, pageText(id))))) : null,
    el("footer", { class: "r-foot" },
      el("p", {}, `Rules: ${region.rule_pack}. Fixed Cypher rules; no AI decides the verdict. ` +
        "A finding means: look closer. No findings does not mean the title is good."),
      el("p", {}, el("b", {}, "Sample data is fictional. This is not legal advice.")))));
  for (const a of root.querySelectorAll(".timeline a[href]")) {
    const href = a.getAttribute("href");
    if (!/^#f\d+$/.test(href) && !cited.includes(href.slice(1))) a.removeAttribute("href");
  }
}
