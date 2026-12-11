// The guided demo (#/demo/<step>[/<region>]). It runs one example case through Relate with every query
// recorded, then replays what happened one step at a time on the live graph: which nodes and
// relationships each step created, the Cypher that created them, the checks, and the broken link.
// Steps change only when the user asks (buttons, arrow keys, the progress bar). Nothing is timed,
// and the page never scrolls: it always fits the window.
import cytoscape from "../vendor/cytoscape/cytoscape.esm.min.mjs";
import { RULE_FILES, VERDICT_NOTE } from "../engine.js";
import { buildElements, STYLE, LABEL_COLOUR, highlight, clearHighlight, showPages } from "../graph.js";
import { el, button, count, mark, deedType, personLabel, isGap } from "../ui.js";

// One example case per region; the United States comes first. Each is a plot sold on after the
// owner's death with a legal heir who never signed (Kenya: the same owner sold it twice).
// The steps below read everything from the case itself.
export const DEMO_CASES = { us: "us-heir-and-split", in: "in-heir-missing", ke: "ke-double-sale" };
export const DEMO_CASE = DEMO_CASES.us;
const DEMO_REGIONS = [["us", "United States"], ["in", "India"], ["ke", "Kenya"]];

// What each rule file checks, in plain words (the landing page lists them too).
export const CHECKS = [
  ["R0", "Can't check", "a deed date or a date of death is missing, so it says so instead of guessing."],
  ["R1", "Seller never owned it", "no earlier document gave the land to the person now selling it."],
  ["R2", "Sold twice", "the same owner sold the same land to two buyers."],
  ["R3", "Dead power of attorney", "an agent signed after the owner died or cancelled the power."],
  ["R4", "More land than exists", "the plots sold out of a parcel add up to more than the parcel."],
  ["R5", "Unpaid loan", "a loan on the land was never released before the land was sold."],
  ["R6", "Same person?", "two spellings may be one person. It asks you; it never decides."],
  ["R7", "Heir never signed", "the land moved on after a death without every heir's signature."],
  ["R8", "Seller already dead", "a transfer, or the sale you're offered, is in a dead person's name."],
];
const CHECK_NAME = Object.fromEntries(CHECKS.map(([id, name]) => [id, name]));

const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const query = (ctx, part, needle) => ctx.result.trace[part].find((q) => q.query.includes(needle));
const year = (d) => (d ? d.slice(0, 4) : "no date");
const list = (xs) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);
// Links that belong to a later step than both their ends: they appear with that step's label.
const LATE_REL = { HEIR_OF: "Event", DIED_ON: "Event" };
const LABEL_NAME = { SourcePage: "Page", Party: "Person", Parcel: "Land", Deed: "Deed", Event: "Death", Offer: "Offer" };
const NOUN = { SourcePage: ["page"], Party: ["person", "people"], Parcel: ["parcel"], Deed: ["deed"],
               Event: ["death"], Offer: ["offer"] };

// Extra Cytoscape styles for the demo: fade in what each step adds, ring what is new.
const DEMO_STYLE = [
  { selector: "node, edge", style: { "transition-property": "opacity, border-width, border-color, width, line-color",
                                     "transition-duration": 450 } },
  { selector: ".off", style: { opacity: 0, events: "no" } },
  { selector: "node", style: { "font-size": 14 } },
  { selector: "edge", style: { "font-size": 10 } },
  { selector: "node.new", style: { "border-color": "#9fe2c0", "border-width": 5 } },
  { selector: "edge.new", style: { "line-color": "#9fe2c0", "target-arrow-color": "#9fe2c0", width: 2.5, color: "#c4f1db" } },
];

// Each step: which node labels are on the graph (edges show once both ends are on), the words,
// the Cypher Relate ran for it, and an optional panel. Names and dates come from the case itself.
const STEPS = [
  {
    short: "The papers",
    labels: ["SourcePage"],
    title: () => "Someone offers you a plot.",
    body: (c) => `${personLabel(c.region, c.seller)} offers ${c.parcelLabel} for sale. ` +
      `Before you pay, you gather the papers: ${count(c.facts.pages.length, "page")}. ` +
      "Each page goes into Relate first, so every fact can point back at where it came from.",
    cypher: (c) => ({ label: "Load the pages", q: query(c, "load", ":SourcePage") }),
    panel: (c, d) => pageCards(c, d),
  },
  {
    short: "People and land",
    labels: ["Party", "Parcel"],
    title: () => "People and land become nodes.",
    body: (c) => `Everyone named in the papers is a node, and so is the land: ` +
      `${list(c.facts.parties.map((p) => personLabel(c.region, p)))}, and ${c.parcelLabel}. ` +
      "Each one keeps a CITED_IN link to its page; the pages are hidden from here on to keep the picture clear.",
    cypher: (c) => ({ label: "Create the people", q: query(c, "load", "CREATE (p:Party") }),
  },
  {
    short: "The deed",
    labels: ["Party", "Parcel", "Deed"],
    title: (c) => (c.facts.deeds.length === 1 ? "The deed links them." : "The deeds link them."),
    body: (c) => {
      const names = (ids) => list(ids.map((id) => c.people[id].name));
      const deeds = [...c.facts.deeds].sort((a, b) => (a.date || "").localeCompare(b.date || ""));
      return "Each document is a node with three kinds of link: who signed it (GRANTOR), who received the land " +
        "(GRANTEE), and which land it covers (CONVEYS). " + deeds.map((d) =>
          `${year(d.date)}, ${deedType(c.region, d.type).toLowerCase()}: ${names(d.grantors)} to ${names(d.grantees)}.`).join(" ");
    },
    cypher: (c) => ({ label: "Create the deeds", q: query(c, "load", "CREATE (d:Deed") }),
  },
  {
    short: "Death and heirs",
    labels: ["Party", "Parcel", "Deed", "Event"],
    title: (c) => (c.heirs.length ? "A death, and the heirs." : "A death record joins the graph."),
    body: (c) => `${c.death.name} died on ${c.death.date}. The death is an event node linked to the person ` +
      "(DIED_ON), so any check can compare it with the date of a later signature." +
      (c.heirs.length ? ` The heirship papers name ${list(c.heirs)} as legal heirs (HEIR_OF).` : ""),
    cypher: (c) => ({ label: "Record the death", q: query(c, "load", "DIED_ON") }),
  },
  {
    short: "The offer",
    labels: ["Party", "Parcel", "Deed", "Event", "Offer"],
    title: () => "The sale you're being offered.",
    body: (c) => `The offer in front of you is a node too. Its SELLER link points at ${c.seller.name}. ` +
      `The graph now holds the whole case: ${count(c.nodes, "node")} and ` +
      `${count(c.rels, "relationship")}.`,
    cypher: (c) => ({ label: "Add the offer", q: query(c, "load", "CREATE (o:Offer") }),
  },
  {
    short: "Names",
    labels: "all",
    pulse: "Party",
    title: () => "Relate looks for look-alike names.",
    body: (c) => "Papers spell names differently, and different people share names. Relate's full-text " +
      `index finds similar spellings; a second clue (${clueWords(c.region)}, or a shared parcel) must agree before Plot Twist ` +
      `asks you. In this case: ${c.matches ? count(c.matches, "question") + " to ask" : "no look-alikes, so nothing to ask"}.`,
    cypher: (c) => ({ label: "Full-text fuzzy search", q: query(c, "match", "FULLTEXT INDEX party_name FOR") }),
  },
  {
    short: "Checks",
    labels: "all",
    title: (c) => `${RULE_FILES.length} checks run as Cypher.`,
    body: () => "Each check is a Cypher file that walks the graph and returns a finding with its steps and " +
      "pages. They are the same files the command line runs. No AI decides anything here.",
    panel: (c) => ruleList(c),
  },
  {
    short: "Broken link",
    labels: "all",
    lit: true,
    title: (c) => (c.flag ? "There's the broken link." : "No broken link."),
    body: (c) => (c.flag ? `${c.flag.rule} found it: ${c.flag.summary}` : "None of the checks found a problem."),
    cypher: (c) => c.flag && ({ label: `The ${c.flag.rule} check`, q: query(c, "rules", `// ${c.flag.rule}:`) }),
    panel: (c) => c.flag && el("div", { class: "d-finding" },
      c.flag.missing.length ? el("p", { class: "missing-note" }, `Missing link: ${c.flag.missing[0].label}`) : null,
      el("ol", { class: "d-steps" }, ...c.flag.steps.map((s) => el("li", {}, s)))),
  },
  {
    short: "Verdict",
    labels: "all",
    lit: true,
    title: (c) => `Verdict: ${c.result.verdict}.`,
    body: (c) => VERDICT_NOTE[c.result.verdict].replace(" below", ""),
    panel: (c, d) => el("div", { class: "d-verdict" },
      c.flag && c.flag.question ? el("div", { class: "ask" }, el("strong", {}, "Ask the seller: "), c.flag.question) : null,
      c.flag ? el("p", { class: "d-cited" }, "Evidence: ",
        ...c.flag.pages.map((id) => button(pageName(c, id), () => d.openPage(id), { class: "page-link" }))) : null,
      gapNote(c),
      el("div", { class: "d-next" },
        el("a", { class: "btn primary", href: `#/case/${c.caseId}` }, "Open this case in the app"),
        el("a", { class: "btn ghost", href: "#/cases" }, "Try another case"))),
  },
];

// "middle name or initial" (US), "father's or husband's name" (India): from the region pack.
const clueWords = (region) => region.name_clues.filter((x) => x.evidence).map((x) => x.label.toLowerCase()).join(", ") || "another clue";

// The verdict only covers what was entered: say what the papers leave out (coverage.cypher).
function gapNote(c) {
  const gaps = c.result.coverage.filter(isGap);
  if (!gaps.length) return null;
  return el("div", { class: "d-gaps" }, el("strong", {}, "What these papers leave out"),
    el("ul", {}, ...gaps.map((g) => el("li", {}, el("b", {}, `${g.area}: `), g.detail))));
}

const pageName = (c, id) => {
  const p = c.facts.pages.find((x) => x.id === id);
  return p ? p.file.replace(/^pages\/\d+-/, "").replace(/\.md$/, "").replace(/-/g, " ") : id;
};

function pageCards(c, d) {
  return el("ul", { class: "d-pages" }, ...c.facts.pages.map((p, i) =>
    el("li", { style: `--i:${i}` }, el("button", { type: "button", on: { click: () => d.openPage(p.id) } },
      el("span", { class: "d-page-name" }, pageName(c, p.id)),
      el("span", { class: "d-page-text" }, p.excerpt)))));
}

function ruleList(c) {
  const runs = c.result.trace.rules;
  return el("ul", { class: "d-rules" }, ...RULE_FILES.map((f, i) => {
    const id = f.split("_")[0];
    const hits = c.result.flags.filter((x) => x.rule === id);
    const run = runs[i];
    return el("li", { class: hits.length ? "hit" : "", style: `--i:${i}` },
      el("span", { class: "rule" }, id),
      el("span", { class: "d-rule-name" }, CHECK_NAME[id] || f),
      el("span", { class: "d-rule-out" }, hits.length ? count(hits.length, "finding") : "clear"),
      el("span", { class: "d-rule-ms" }, run ? `${run.ms.toFixed(1)} ms` : ""));
  }));
}

function cypherCard(info, d) {
  if (!info || !info.q) return null;
  const all = info.q.query.trim().split("\n");
  const code = all.filter((l) => !l.trim().startsWith("//"));   // the preview skips comments
  const MAX = 7;
  return el("div", { class: "d-cypher" },
    el("div", { class: "d-cypher-head" },
      el("span", {}, el("span", { class: "live-dot", "aria-hidden": "true" }), `Relate ran: ${info.label}`),
      el("span", { class: "d-cypher-stat" }, `${info.q.ms.toFixed(1)} ms`)),
    el("pre", {}, code.slice(0, MAX).join("\n")),
    code.length > MAX || code.length < all.length ? button(`Show all ${all.length} lines`, () => d.openText(info.label, info.q.query.trim()),
                              { class: "link" }) : null);
}

// ---- The demo screen ----
let current = null;   // the mounted demo, so moving between steps keeps the same graph

export async function renderDemo(root, app, stepNo, regionId) {
  const n = Math.min(Math.max(1, stepNo || 1), STEPS.length) - 1;
  const rid = DEMO_CASES[regionId] ? regionId : "us";
  const caseId = DEMO_CASES[rid];
  if (current && current.node.isConnected && current.rid === rid) return current.show(n);

  const story = el("section", { class: "d-story", "aria-live": "polite" }, el("p", { class: "d-count" }, "Loading the example…"));
  const stage = el("div", { class: "d-graph", "aria-label": "Live Relate graph of the example case" });
  const tag = el("p", { class: "d-tag" });
  const ran = el("div", { class: "d-ran", "aria-live": "polite" });
  const back = button("Back", () => { stopPlay(); go(n0 - 1); }, { class: "ghost" });
  const next = button("Next", () => { stopPlay(); n0 === STEPS.length - 1 ? location.assign(`#/case/${caseId}`) : go(n0 + 1); },
                      { class: "primary" });
  const bar = el("ol", { class: "d-bar" }, ...STEPS.map((s, i) =>
    el("li", {}, el("button", { type: "button", "aria-label": `Step ${i + 1}: ${s.short}`, on: { click: () => go(i) } },
      el("span", { class: "d-seg" }), el("span", { class: "d-seg-label" }, s.short)))));
  const legend = el("ul", { class: "d-legend", "aria-label": "Legend" }, ...Object.entries(LABEL_NAME).map(([k, v]) =>
    el("li", {}, el("span", { class: "sw", style: `background:${LABEL_COLOUR[k]}` }), v)));
  const dialog = el("dialog", { class: "page-dialog" });
  // Play advances one step every few seconds; it is off until pressed and stops on the last step.
  const BROKEN = STEPS.findIndex((s) => s.lit);
  let timer = null;
  const stopPlay = () => { clearInterval(timer); timer = null; play.textContent = "Play"; play.setAttribute("aria-pressed", "false"); };
  const play = button("Play", () => {
    if (timer) return stopPlay();
    play.textContent = "Pause"; play.setAttribute("aria-pressed", "true");
    timer = setInterval(() => {
      if (!node.isConnected || n0 >= STEPS.length - 1) return stopPlay();
      go(n0 + 1);
    }, 7000);
  }, { class: "ghost small", "aria-pressed": "false" });
  const restart = button("Restart", () => { stopPlay(); go(0); }, { class: "ghost small" });
  const skip = button("Skip to findings", () => { stopPlay(); go(BROKEN >= 0 ? BROKEN : STEPS.length - 1); }, { class: "ghost small" });
  const node = el("div", { class: "demo" },
    el("header", { class: "d-top" },
      el("a", { href: "#/", class: "l-logo" }, mark(), "Plot Twist"),
      el("p", { class: "d-title" }, el("span", { class: "demo-badge" }, "Demo data"), " Guided demo on a fictional case"),
      el("nav", { class: "d-regions", "aria-label": "Example region" }, ...DEMO_REGIONS.map(([id, name]) =>
        el("a", { href: `#/demo/1/${id}`, "aria-current": id === rid ? "true" : null }, name))),
      el("div", { class: "d-tools" }, play, restart, skip),
      el("a", { href: "#/", class: "d-exit" }, "Exit demo")),
    el("div", { class: "d-body" }, story,
      el("section", { class: "d-stage" }, stage, tag, ran, legend)),
    el("footer", { class: "d-controls" }, back, bar, next),
    dialog);
  root.replaceChildren(node);

  let n0 = n;
  // Move at once (so fast key presses each count), then put the step in the address bar.
  // The router calls show() again for the same step, which does nothing.
  const go = (i) => {
    if (i < 0 || i >= STEPS.length || !current) return;
    show(i);
    location.replace(`#/demo/${i + 1}/${rid}`);
  };
  const onKey = (e) => {
    if (!node.isConnected) return document.removeEventListener("keydown", onKey);
    if (dialog.open || e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === "ArrowRight") { e.preventDefault(); stopPlay(); go(n0 + 1); }
    if (e.key === "ArrowLeft") { e.preventDefault(); stopPlay(); go(n0 - 1); }
  };
  document.addEventListener("keydown", onKey);

  // Run the case with every query recorded.
  let run;
  try {
    run = await app.traceCase(caseId);
  } catch (err) {
    story.replaceChildren(el("h1", {}, "The demo could not start"), el("p", {}, err.message));
    return;
  }
  const { facts, region, result } = run;
  const people = Object.fromEntries(facts.parties.map((p) => [p.id, p]));
  const parcel = facts.parcels.find((p) => p.id === facts.proposed_sale?.parcel) || facts.parcels[0];
  const ctx = {
    facts, region, result, people, caseId,
    seller: people[facts.proposed_sale?.seller] || facts.parties[0],
    parcelLabel: app.labelOfIn(region, parcel),
    death: { name: people[facts.deaths[0]?.party]?.name, date: facts.deaths[0]?.date },
    heirs: facts.heirs.filter((h) => h.of === facts.deaths[0]?.party).map((h) => people[h.heir].name),
    // The heir check is the story the demo tells when it fires (display only).
    flag: result.flags.find((f) => f.rule === "R7") || result.flags.find((f) => f.severity === "high") || result.flags[0],
    matches: result.flags.filter((f) => f.rule === "R6").length,
    nodes: result.graph.filter((r) => r.kind === "node").length,
    rels: result.graph.filter((r) => r.kind === "edge").length,
  };

  const cy = cytoscape({ container: stage, elements: buildElements(result.graph, region.deed_types),
    style: [...STYLE, ...DEMO_STYLE], layout: { name: "preset" }, maxZoom: 1.4, minZoom: 0.3,
    userZoomingEnabled: false, userPanningEnabled: false, boxSelectionEnabled: false,
    autoungrabify: true, autounselectify: true });
  showPages(cy, true);
  // Page nodes show the page's name, one word per line, instead of an id.
  cy.nodes('[label = "SourcePage"]').forEach((x) => x.data("caption", pageName({ facts }, x.id()).split(" ").join("\n")));
  cy.elements().addClass("off");
  const onResize = () => { if (!node.isConnected) return window.removeEventListener("resize", onResize);
    cy.resize(); frame(false); };
  window.addEventListener("resize", onResize);

  const d = {
    async openPage(id) {
      const p = facts.pages.find((x) => x.id === id);
      let text = p.excerpt;
      try { text = await (await fetch(`../packets/${caseId}/${p.file}`, { cache: "no-cache" })).text(); } catch { /* excerpt */ }
      d.openText(pageName(ctx, id), text);
    },
    openText(title, text) {
      dialog.replaceChildren(el("h2", {}, title), el("pre", {}, text),
        el("form", { method: "dialog" }, el("button", { class: "primary" }, "Close")));
      dialog.showModal();
    },
  };

  let visible = cy.collection();
  function frame(animate) {
    const eles = visible.nodes().length ? visible : cy.elements();
    if (animate && !reduced()) cy.animate({ fit: { eles, padding: 50 } }, { duration: 600, easing: "ease-in-out-cubic" });
    else cy.fit(eles, 50);
  }

  let first = true;
  function show(i) {
    if (i === n0 && !first) return;
    const step = STEPS[i];
    // The Cypher card sits under the graph; set it first so the graph is framed in the space left.
    ran.replaceChildren(...[step.cypher ? cypherCard(step.cypher(ctx), d) : null].filter(Boolean));
    cy.resize();
    const before = n0;
    n0 = i;
    // Graph: which nodes are on, what is new since the previous step, what is lit.
    // Pages are shown on step 1 only; after that their CITED_IN links would crowd the picture.
    const on = step.labels === "all" ? cy.nodes().not('[label = "SourcePage"]')
      : cy.nodes().filter((x) => step.labels.includes(x.data("label")) && (i === 0 || x.data("label") !== "SourcePage"));
    const shownLabels = step.labels === "all" ? null : step.labels;
    const now = on.union(on.edgesWith(on).filter((e) =>
      !shownLabels || !LATE_REL[e.data("rel")] || shownLabels.includes(LATE_REL[e.data("rel")])));
    cy.stop(true, true);
    cy.batch(() => {
      clearHighlight(cy);
      cy.elements().removeClass("new");
      cy.elements().addClass("off");
      now.removeClass("off");
      if (i === before + 1 || first) now.difference(visible).addClass("new");   // ring what is new, going forward
      if (step.pulse) cy.nodes(`[label = "${step.pulse}"]`).addClass("new");
    });
    let lit = null;
    if (step.lit && ctx.flag) lit = highlight(cy, ctx.flag);
    visible = now;
    if (lit && lit.length) {
      if (reduced()) cy.fit(lit, 50);
      else cy.animate({ fit: { eles: lit, padding: 50 } }, { duration: 600, easing: "ease-in-out-cubic" });
    } else frame(true);

    const added = step.labels === "all" ? [] : step.labels.filter((l, k) => !(STEPS[i - 1]?.labels || []).includes(l));
    tag.replaceChildren(...(lit ? [el("span", { class: "d-tag-hit" }, `${ctx.flag.rule} lights up the broken link`)]
      : added.map((l) => el("span", {}, `+ ${count(cy.nodes(`[label = "${l}"]`).length, ...NOUN[l])}`))));

    // Words.
    story.replaceChildren(...[
      el("p", { class: "d-count" }, `Step ${i + 1} of ${STEPS.length}`),
      el("h1", {}, step.title(ctx)),
      el("p", { class: "d-text" }, step.body(ctx)),
      i === 0 ? el("p", { class: "d-intro" }, "This walks through one fictional case, a step at a time, on the real " +
        "Relate graph built in your browser. Use Next or the arrow keys, or press Play.") : null,
      step.panel ? step.panel(ctx, d) : null].filter(Boolean));

    story.classList.remove("enter");
    void story.offsetWidth;                 // restart the entrance animation
    story.classList.add("enter");

    back.disabled = i === 0;
    next.textContent = i === STEPS.length - 1 ? "Open the case" : "Next";
    [...bar.children].forEach((li, k) => {
      li.classList.toggle("done", k < i);
      li.classList.toggle("now", k === i);
      li.firstChild.setAttribute("aria-current", k === i ? "step" : "false");
    });
    first = false;
    document.title = `Plot Twist demo, step ${i + 1} of ${STEPS.length}: ${STEPS[i].short}`;
  }

  current = { node, show, rid };
  show(n0);
  frame(false);
}
