// The landing page (#/). It says what Plot Twist does and shows how Relate does it. Every
// snippet of Cypher on this page is the real text the app runs, and the graph at the top is
// built live by Relate (WebAssembly) in this browser when the page opens.
import cytoscape from "../vendor/cytoscape/cytoscape.esm.min.mjs";
import { PARTY_SEARCH } from "../engine.js";
import { buildElements, STYLE, highlight } from "../graph.js";
import { el, button, count, mark } from "../ui.js";
import { DEMO_CASE, CHECKS } from "./demo.js";


// In-page links can't use #fragments: the hash is the app's route.
const jump = (id) => document.getElementById(id)?.scrollIntoView({
  behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });

// First lines of a query, trimmed for display.
const lines = (text, n) => text.trim().split("\n").slice(0, n).join("\n");
const firstQuery = (trace, needle) => (trace.load.find((q) => q.query.includes(needle)) || {}).query || "";

export async function renderLanding(root, app) {
  const heroGraph = el("div", { class: "hero-graph", "aria-label": "Live graph of the example case" });
  const heroNote = el("p", { class: "hero-note" }, "Relate is building the example graph in your browser…");
  const loadSnippet = el("pre", { class: "code" }, "…");
  const loadStat = el("p", { class: "tile-stat" }, "");

  root.replaceChildren(el("div", { class: "landing" },
    el("nav", { class: "l-nav" },
      el("a", { href: "#/", class: "l-logo" }, mark(), "Plot Twist"),
      el("div", { class: "l-links" },
        button("How it works", () => jump("how"), { class: "l-jump" }),
        button("The checks", () => jump("checks"), { class: "l-jump" }),
        el("a", { href: "#/cases" }, "Cases")),
      el("a", { href: "#/demo", class: "pill" }, "Watch the demo")),

    el("header", { class: "hero" },
      el("p", { class: "hero-kicker" }, mark(), "Chain-of-title checks, built on Relate"),
      el("h1", {}, el("span", {}, "Find the broken link"), el("br"), "before you pay for land."),
      el("p", { class: "hero-sub" },
        "A graph-powered due diligence engine for land. It rebuilds the ownership history from the " +
        "facts in a seller's papers, checks every link with fixed Cypher rules, and shows which document " +
        "breaks the chain and the page it came from."),
      el("div", { class: "hero-ctas" },
        el("a", { href: "#/demo", class: "btn primary big" }, "Start the step-by-step demo"),
        el("a", { href: "#/cases", class: "btn ghost big" }, "Check a case yourself")),
      el("figure", { class: "hero-stage" }, heroGraph,
        el("figcaption", {}, heroNote))),

    el("section", { class: "l-section", id: "how" },
      el("h2", {}, "How Plot Twist uses Relate"),
      el("p", { class: "l-lede" },
        "Relate is an embedded graph database. There is no server: the same engine runs in Python " +
        "for the command line and as WebAssembly in this page."),
      el("ol", { class: "how" },
        el("li", { class: "how-tile wide" },
          el("h3", {}, "Papers become a graph"),
          el("p", {}, "Every deed, death record and sale offer is a node. Who signed, who received and which " +
            "land it covers are relationships. Each fact points at the page it came from."),
          loadSnippet, loadStat),
        el("li", { class: "how-tile" },
          el("h3", {}, "The shape of a chain"),
          el("pre", { class: "code" },
            "(:Party)-[:GRANTOR]->(:Deed)\n        -[:GRANTEE]->(:Party)\n(:Deed)-[:CONVEYS]->(:Parcel)\n" +
            "(:Party)-[:DIED_ON]->(:Event)\n(:Offer)-[:SELLER]->(:Party)\n(fact)-[:CITED_IN]->(:SourcePage)")),
        el("li", { class: "how-tile" },
          el("h3", {}, "Each check is a Cypher file"),
          el("p", {}, "Nine rule files, the same in Python and the browser. A test proves both give " +
            "identical answers. No AI decides the verdict."),
          el("pre", { class: "code" }, lines(app.ruleText.R8 || "", 9))),
        el("li", { class: "how-tile" },
          el("h3", {}, "Names that don't quite match"),
          el("p", {}, "Relate's full-text fuzzy search finds \"Gauramma\" when another deed says " +
            "\"Gowramma\". A second clue must agree before it asks you."),
          el("pre", { class: "code" }, PARTY_SEARCH.trim())),
        el("li", { class: "how-tile" },
          el("h3", {}, "One file per case"),
          el("p", {}, "The command line writes the graph and every check it ran into one packet.rl file. " +
            "An AI assistant can read it through a read-only MCP server, but never change it.")))),

    el("section", { class: "l-section", id: "scope" },
      el("h2", {}, "What it does today, and what it doesn't"),
      el("p", { class: "l-lede" }, "A clean result is only as good as the papers behind it, so here is exactly where the line is."),
      el("ul", { class: "scope" },
        el("li", { class: "yes" }, el("strong", {}, "Type in the facts from the papers"),
          el("span", {}, "People, parcels, documents, deaths and heirs, each pointing at its source page. Forms check every reference.")),
        el("li", { class: "yes" }, el("strong", {}, "Import or export a case as JSON"),
          el("span", {}, "The same file the command line and the MCP server read.")),
        el("li", { class: "yes" }, el("strong", {}, "Check every link and say what's missing"),
          el("span", {}, "Nine Cypher checks, plus a list of what the papers leave out: no death records, an heir list nobody can confirm is complete, history before the oldest document.")),
        el("li", { class: "no" }, el("strong", {}, "Read scans or PDFs"),
          el("span", {}, "Not yet. A person reads the papers and enters the facts. Plot Twist never guesses a fact it wasn't given.")),
        el("li", { class: "no" }, el("strong", {}, "Apply each country's property law"),
          el("span", {}, "Region packs (India, US, Kenya) change the words, parcel formats and name clues. The checks themselves are the same everywhere: chain-of-title consistency, not legal validation.")))),

    el("section", { class: "l-section", id: "checks" },
      el("div", { class: "big-figure" },
        el("p", { class: "big-num" }, String(CHECKS.length)),
        el("p", {}, "checks run on every change. When a fact is missing, the answer is ",
          el("q", {}, "can't check"), ", never a guess. The best verdict is ",
          el("q", {}, "no problems found"), ", never ", el("q", {}, "title is clear"), ".")),
      el("ul", { class: "check-list" }, ...CHECKS.map(([id, name, what]) =>
        el("li", {}, el("span", { class: "rule" }, id), el("strong", {}, name), el("span", {}, what))))),

    el("section", { class: "l-cta" },
      el("h2", {}, "Watch it find the heir who never signed."),
      el("p", {}, "One fictional family plot in Karnataka, step by step, with the live graph at every step."),
      el("div", { class: "hero-ctas" },
        el("a", { href: "#/demo", class: "btn primary big" }, "Start the demo"),
        el("a", { href: "#/cases", class: "btn ghost big" }, "Browse every case"))),

    el("footer", { class: "l-foot" },
      el("p", {}, "Sample data is fictional: every person, place and parcel number is made up. " +
        "This is not legal advice."),
      el("p", {}, "Built for the Relate by Neo4j hackathon. ",
        el("a", { href: "https://github.com/CarolDsillva/plottwist" }, "Source on GitHub"), "."))));

  // The live part: run the example case through Relate, with every query recorded.
  let run;
  try {
    run = await app.traceCase(DEMO_CASE);
  } catch (err) {
    heroNote.textContent = `The live graph could not be built: ${err.message}`;
    return;
  }
  if (!heroGraph.isConnected) return;               // the user already left the page
  const { result, region } = run;
  const cy = cytoscape({ container: heroGraph, elements: buildElements(result.graph, region.deed_types),
    style: STYLE, layout: { name: "preset" }, userZoomingEnabled: false, userPanningEnabled: false,
    boxSelectionEnabled: false, autoungrabify: true, autounselectify: true });
  const flag = result.flags[0];
  if (flag) highlight(cy, flag);
  // Page nodes are hidden here, so frame only what is drawn.
  const fit = () => cy.fit(cy.elements(":visible"), 36);
  fit();
  const refit = () => { if (!heroGraph.isConnected) return window.removeEventListener("resize", refit);
    cy.resize(); fit(); };
  window.addEventListener("resize", refit);

  const queries = result.trace.load.length + result.trace.match.length + result.trace.rules.length;
  const nodes = result.graph.filter((r) => r.kind === "node").length;
  const rels = result.graph.filter((r) => r.kind === "edge").length;
  heroNote.replaceChildren(
    el("span", { class: "live-dot", "aria-hidden": "true" }),
    `Built just now by Relate in this browser: ${count(nodes, "node")}, ${count(rels, "relationship")}, ` +
    `${count(queries, "query", "queries")} in ${result.ms} ms. `,
    flag ? el("strong", {}, `${flag.rule}: ${flag.summary}`) : "No problems found.");
  loadSnippet.textContent = lines(firstQuery(result.trace, "CREATE (d:Deed"), 6);
  loadStat.textContent = `${result.trace.load.length} load queries for this case, run when you opened the page.`;
}
