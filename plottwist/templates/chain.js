// Draws "the chain": every document in date order, with the findings that point at it.
// One file, used twice: inlined into the HTML report, and imported by the browser demo.
// It only displays what the checks already found; it decides nothing.

const RANK = { high: 0, medium: 1, cant_check: 2 };

const WHAT = {
  Sale: "Sale", Gift: "Gift", Partition: "Partition", Release: "Release of share",
  POA: "Power of attorney", Revocation: "Power of attorney cancelled",
  Lien: "Loan secured on the land", LienRelease: "Loan repaid", Inheritance: "Inheritance",
};

// Pure: chain rows + findings -> plain steps to draw. Tested in Node.
// A finding points at a deed through its `deeds`, and at a death through its `pages`.
// words (optional): the region pack's deed_types, e.g. {Lien: "Deed of trust"}.
export function chainSteps(rows, flags, words = {}) {
  return rows.map((r) => {
    const hits = flags
      .map((f, i) => ({ f, n: i + 1 }))
      .filter(({ f }) => (r.kind === "deed" ? f.deeds.includes(r.id)
                          : r.kind === "death" && r.page ? f.pages.includes(r.page) : false));
    const worst = hits.map(({ f }) => f.severity).sort((a, b) => (RANK[a] ?? 9) - (RANK[b] ?? 9))[0];
    const who = r.givers.join(", ");
    let title; let line;
    if (r.kind === "death") {
      title = `${who} died`;
      line = "";
    } else if (r.kind === "offer") {
      title = "Now: the sale you are checking";
      line = `${who} offers ${r.parcel ?? "the land"} for sale`;
    } else {
      title = words[r.type] ?? WHAT[r.type] ?? r.type;
      line = `${who} → ${r.takers.join(", ")}`;
      if (r.on_behalf_of) line += ` (signed for ${r.on_behalf_of}, using a power of attorney)`;
    }
    return {
      kind: r.kind,
      date: r.kind === "offer" ? "" : (r.date ?? "date missing"),
      title,
      line,
      parcel: r.kind === "deed" ? (r.parcel ?? "") : "",
      docNo: r.doc_no ?? "",
      page: r.page ?? "",
      severity: worst ?? "",
      badges: hits.map(({ f, n }) => ({ rule: f.rule, severity: f.severity, href: `#f${n}` })),
    };
  });
}

// DOM: text only ever goes in through textContent, so document text can't inject HTML.
export function drawChain(doc, steps) {
  const el = (tag, cls, text) => {
    const n = doc.createElement(tag);
    if (cls) n.className = cls;
    if (text) n.textContent = text;
    return n;
  };
  const ol = el("ol", "timeline");
  for (const s of steps) {
    const li = el("li", `step k-${s.kind}${s.severity ? ` s-${s.severity}` : ""}`);
    const head = el("div", "step-head");
    if (s.date) head.append(el("span", "when", s.date));
    head.append(el("b", "", s.title));
    for (const b of s.badges) {
      const a = el("a", `badge t-${b.severity}`, b.rule);
      a.href = b.href;
      a.title = `Finding ${b.href.slice(2)} (${b.rule}) points at this document`;
      head.append(a);
    }
    li.append(head);
    if (s.line) li.append(el("div", "step-line", s.line));
    const meta = [s.parcel, s.docNo].filter(Boolean).join(" · ");
    if (meta || s.page) {
      const m = el("div", "step-meta", meta);
      if (s.page) {
        if (meta) m.append(" · ");
        const a = el("a", "", `page ${s.page}`);
        a.href = `#${s.page}`;
        m.append(a);
      }
      li.append(m);
    }
    ol.append(li);
  }
  return ol;
}
