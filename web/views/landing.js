// The landing page (#/). It says what Plot Twist does and shows how Relate does it. Every
// snippet of Cypher on this page is the real text the app runs, and the graph at the top is
// built live by Relate (WebAssembly) in this browser when the page opens.
import cytoscape from "../vendor/cytoscape/cytoscape.esm.min.mjs";
import { PARTY_SEARCH } from "../engine.js";
import { buildElements, STYLE, highlight } from "../graph.js";
import { el, button, count, mark, WHY, SEVERITY_ICON, techMode } from "../ui.js";
import { SEVERITY_LABEL } from "../engine.js";
import { DEMO_CASE, CHECKS } from "./demo.js";


// In-page links can't use #fragments: the hash is the app's route.
const jump = (id) => document.getElementById(id)?.scrollIntoView({
  behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });

// First lines of a query, trimmed for display.
const lines = (text, n) => text.trim().split("\n").slice(0, n).join("\n");
const REPO = "https://github.com/CarolDsillva/plottwist";
const firstQuery = (trace, needle) => (trace.load.find((q) => q.query.includes(needle)) || {}).query || "";

export async function renderLanding(root, app) {
  const heroGraph = el("div", { class: "hero-graph", "aria-label": "Live graph of the example case" });
  const heroNote = el("p", { class: "hero-note" }, "Relate is building the example graph in your browser…");
  const loadSnippet = el("pre", { class: "code" }, "…");
  const loadStat = el("p", { class: "tile-stat" }, "");
  const village = app.samples.find((x) => x.big);
  const realCount = app.samples.filter((x) => x.real).length;
  // The freeze's version and hash, read from the file the tests check (filled in once fetched).
  const frozen = el("code", { class: "frozen" }, "plottwist/rules/FROZEN.txt");
  fetch("../plottwist/rules/FROZEN.txt", { cache: "no-cache" }).then((r) => r.text()).then((t) => {
    const v = /rules_version:\s*(\S+)/.exec(t), h = /sha256:\s*([0-9a-f]{64})/.exec(t);
    if (v && h) frozen.textContent = `Rules v${v[1]}, SHA-256 ${h[1].slice(0, 12)}…`;
  }).catch(() => { /* keep the file name */ });
  const example = el("div", { class: "example-finding" }, el("p", { class: "hint" }, "Running the example case…"));

  // On small screens the links fold into a Menu button; the main call to action stays visible.
  const links = el("div", { class: "l-links", id: "l-links" },
    button("How it works", () => { closeMenu(); jump("steps"); }, { class: "l-jump" }),
    button("The checks", () => { closeMenu(); jump("checks"); }, { class: "l-jump" }),
    el("a", { href: "#/demo" }, "Product demo"),
    el("a", { href: "#/cases" }, "My investigations"),
    el("a", { href: "#/help" }, "Help"));
  const menu = button("Menu", () => {
    const open = links.classList.toggle("open");
    menu.setAttribute("aria-expanded", String(open));
  }, { class: "l-menu", "aria-expanded": "false", "aria-controls": "l-links" });
  const closeMenu = () => { links.classList.remove("open"); menu.setAttribute("aria-expanded", "false"); };
  root.replaceChildren(el("div", { class: "landing" },
    el("nav", { class: "l-nav", "aria-label": "Main" },
      el("a", { href: "#/", class: "l-logo" }, mark(), "Plot Twist"),
      links,
      el("div", { class: "l-nav-end" },
        el("a", { href: "#/new", class: "pill", "aria-label": "Start my property check" },
          el("span", { class: "long" }, "Start my property check"), el("span", { class: "short" }, "Start a check")),
        menu)),

    el("header", { class: "hero" },
      el("p", { class: "hero-kicker" }, mark(), "Chain-of-title checks, built on Relate"),
      el("h1", {}, el("span", {}, "Find the broken link"), el("br"), "before you pay for land."),
      el("p", { class: "hero-sub" },
        "Most checks read what is in the papers. Plot Twist also finds what should be there and isn't: " +
        "the heir who never signed, the loan never repaid, the seller nothing ever gave the land to."),
      el("div", { class: "hero-ctas" },
        el("a", { href: "#/new", class: "btn primary big" }, "Start my property check"),
        el("a", { href: "#/demo", class: "btn big cta-demo" }, el("span", { class: "cta-play", "aria-hidden": "true" }, "▶"), "Watch the product demo")),
      el("p", { class: "hero-fine" }, "Free, runs in your browser, nothing uploaded. Sample data is fictional. Not legal advice."),
      el("p", { class: "hero-fine" }, "The demo starts with a US example. Also try it on ",
        el("a", { href: "#/demo/1/in" }, "India"), " or ", el("a", { href: "#/demo/1/ke" }, "Kenya"), "."),
      el("figure", { class: "hero-stage" }, heroGraph,
        el("figcaption", {}, heroNote))),

    el("section", { class: "l-section", id: "steps" },
      el("h2", {}, "How it works"),
      el("ol", { class: "l-steps" },
        el("li", {}, el("h3", {}, "Enter the seller's papers"),
          el("p", {}, "Type in who transferred the land to whom, when, deaths, heirs and loans. A guided form takes you through it.")),
        el("li", {}, el("h3", {}, "Plot Twist connects the evidence"),
          el("p", {}, "Every person, document and plot becomes part of one graph, and every fact keeps a link to its page.")),
        el("li", {}, el("h3", {}, "See the broken link"),
          el("p", {}, `${CHECKS.length} fixed checks walk the chain and show what's wrong, the pages behind it, and what to ask the seller.`)))),

    el("section", { class: "l-section", id: "need" },
      el("h2", {}, "What you'll need: just the seller's papers"),
      el("p", { class: "l-lede" }, "You don't need to understand property law. Plot Twist helps connect the facts in " +
        "your documents, but you'll need to enter the relevant information manually. Each paper can look fine on its " +
        "own; the problem usually sits between two of them, like a sale signed after the owner died, or an heir who " +
        "never agreed."),
      el("p", { class: "l-lede" }, el("strong", {}, "Who types it in: "), "the buyer, or their lawyer or agent, from the " +
        "copies the seller hands over, or an AI assistant proposes the facts from the pages and they accept each one " +
        "(a 9-page sample: 8 minutes by hand, 50 seconds with Claude Desktop, same verdict). After that every change is re-checked in under a second."),
      el("ul", { class: "need-list" },
        el("li", {}, el("strong", {}, "To start"), el("span", {}, "Which plot it is, and who is offering to sell it to you")),
        el("li", {}, el("strong", {}, "From the seller"), el("span", {}, "The deeds they show you: sale, gift, partition or inheritance papers")),
        el("li", {}, el("strong", {}, "If someone died"), el("span", {}, "Death certificates or the list of legal heirs, if you were given them")),
        el("li", {}, el("strong", {}, "If any"), el("span", {}, "Powers of attorney, loan papers and their releases")),
        el("li", {}, el("strong", {}, "Missing something?"), el("span", {}, "Leave it out. Plot Twist says what it couldn't check, and which papers to ask the seller for.")),
        el("li", {}, el("strong", {}, "How it goes in"), el("span", {}, "For each paper you type: what kind it is, who signed, to whom, the date, which plot, and the key lines it says. Or import a case file (JSON). It doesn't read scans or PDFs.")))),

    el("section", { class: "l-section", id: "example" },
      el("h2", {}, "What a finding looks like"),
      el("p", { class: "l-lede" }, "This is a real result from the checks, run just now on a fictional example case."),
      example),

    village ? el("section", { class: "l-section", id: "village" },
      el("h2", {}, "Now the same checks on a whole village"),
      el("p", { class: "l-lede" }, `The example above is small on purpose. This fictional village has ${village.documents} ` +
        `documents and ${village.people} people, with misspelt names, look-alikes who are different people, and five ` +
        "problems hidden among the honest sales. Relate loads all of it into one graph in your browser and runs the same " +
        "9 checks."),
      el("div", { class: "hero-ctas left" },
        el("a", { href: `#/case/${village.id}/graph`, class: "btn primary big" }, "Open the village graph"),
        el("a", { href: `#/case/${village.id}/findings`, class: "btn ghost big" }, "See what it found"))) : null,

    el("section", { class: "l-section", id: "how" },
      el("h2", {}, "How Plot Twist uses Relate"),
      el("p", { class: "l-lede" },
        "Relate is an embedded graph database. There is no server: the same engine runs in Python " +
        "for the command line and as WebAssembly in this page."),
      el("div", { class: "why-graph" },
        el("h3", {}, "Why a graph"),
        el("p", {}, "\"Did anything earlier give this land to the seller?\" The seller may go by several names " +
          "you confirmed are one person, and the land may be a plot split out of a parcel, split again. " +
          "In Cypher that is one pattern with two paths of any length:"),
        el("pre", { class: "code" },
          "(s)-[:SAME_AS*0..]-(who:Party)<-[:GRANTEE]-(:Deed)\n   -[:CONVEYS]->(:Parcel)-[:SUBDIVIDED_INTO*0..]->(plot)"),
        el("p", {}, "In SQL tables it takes two recursive queries joined through the deed and party tables. " +
          "Every check is like this: a short path, and the missing step is the finding.")),
      el("div", { class: "why-graph" },
        el("h3", {}, "One set of rules, three legal systems"),
        el("p", {}, "The Cypher rules only know neutral words: owner, parcel, power of attorney, loan, heir. " +
          "Each place's own words live in a region pack, and a test fails if any of them ever appears in a rule. " +
          "The same nine files run on all three fictional regions:"),
        el("div", { class: "region-table-wrap" },
          el("table", { class: "region-table" },
            el("thead", {}, el("tr", {}, el("th", {}, "Rule says"),
              ...["us", "in", "ke"].map((r) => el("th", { title: app.regions[r].name }, app.regions[r].name.split(" (")[0])))),
            el("tbody", {},
              ...[["parcel", (p) => p.terms.parcel_id], ["power of attorney", (p) => p.deed_types.POA],
                  ["loan", (p) => p.deed_types.Lien], ["heir", (p) => p.terms.heir]].map(([word, get]) =>
                el("tr", {}, el("td", {}, el("code", {}, word)), ...["us", "in", "ke"].map((r) => el("td", {}, get(app.regions[r]))))),
              el("tr", {}, el("td", {}, "Samples that stop"),
                el("td", {}, "R8 seller already dead, R3 dead power of attorney"),
                el("td", {}, "R7 heir never signed, R4 more land than exists"),
                el("td", {}, "R2 sold twice, R5 unpaid loan")))))),
      el("details", { class: "how-more", open: techMode() ? "" : null },
        el("summary", {}, "Show the real queries, the graph model and the stored file"),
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
            "An AI assistant can read it through a read-only MCP server, but never change it."))))),

    el("section", { class: "l-section", id: "scope" },
      el("h2", {}, "What you can trust, and what you can't"),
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
          el("span", {}, "Region packs (US, India, Kenya) change the words, parcel formats and name clues. The checks themselves are the same everywhere: chain-of-title consistency, not legal validation.")),
        el("li", { class: "no" }, el("strong", {}, "Tell whether a paper is genuine"),
          el("span", {}, "It checks that the facts entered agree with each other. Entered is not verified: check originals with a lawyer.")),
        el("li", { class: "yes" }, el("strong", {}, "Keep your case private"),
          el("span", {}, "Cases are saved only in this browser. Nothing is uploaded, and nothing syncs between devices.")))),

    el("section", { class: "l-section", id: "tested" },
      el("h2", {}, "How we tested"),
      el("p", { class: "l-lede" }, "We froze the checks first, then ran them on cases they had never seen."),
      el("ul", { class: "tested" },
        el("li", {}, el("strong", {}, "Checks frozen"),
          el("span", {}, "Every rule file and the code that runs them are hashed; a test fails if one changes. ",
            frozen)),
        el("li", {}, el("strong", {}, `${realCount} real cases`),
          el("span", {}, "Each follows a published court judgment about forged or broken land papers, with names and details changed. ",
            el("a", { href: `${REPO}/blob/main/docs/REAL_CASES.md` }, "docs/REAL_CASES.md"), " · ",
            el("a", { href: "#/cases/real" }, "open them here"))),
        el("li", {}, el("strong", {}, "15 hold-out cases"),
          el("span", {}, "Written after the freeze, answers committed before any check ran. On first sight: 15 of 15 matched, " +
            "0 false alarms, 0 misses. Still 15 of 15 after the later rule changes, though by then the cases were known. ",
            el("a", { href: `${REPO}/blob/main/docs/HOLDOUT.md` }, "docs/HOLDOUT.md")))),
      el("p", { class: "hint" }, "The hold-out data is fictional and made by us, so it shows the checks generalise to new cases, not how they do on real papers."),
      el("div", { class: "mcp-card" },
        el("h3", {}, "Draft the facts with an AI assistant (MCP)"),
        el("p", {}, "A 9-page sample took 8 minutes by hand, 50 seconds with Claude Desktop, same verdict. You approve every fact."),
        el("a", { href: `${REPO}/blob/main/mcp/README.md` }, "Set it up: mcp/README.md"))),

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
      el("p", {}, "One fictional family tract in the US, step by step, with the live graph at every step. India and Kenya are one click away."),
      el("div", { class: "hero-ctas" },
        el("a", { href: "#/demo", class: "btn primary big" }, "Watch the product demo"),
        el("a", { href: "#/new", class: "btn ghost big" }, "Start my property check"))),

    el("footer", { class: "l-foot" },
      el("p", {}, "Sample data is fictional: every person, place and parcel number is made up. " +
        "This is not legal advice."),
      el("p", {}, "Built for the Relate by Neo4j hackathon. ",
        el("a", { href: REPO }, "Source on GitHub"), "."))));

  // The live part: run the example case through Relate, with every query recorded.
  let run;
  try {
    run = await app.traceCase(DEMO_CASE);
  } catch (err) {
    heroNote.textContent = `The live graph could not be built: ${err.message}`;
    example.replaceChildren(el("p", {}, `The example could not run: ${err.message}`));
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
  example.replaceChildren(flag ? el("article", { class: `ex-card s-${flag.severity}` },
    el("p", { class: "ex-label" }, "Example (fictional case)"),
    el("p", { class: "ex-head" }, el("span", { class: "badge" }, `${SEVERITY_ICON[flag.severity]} ${SEVERITY_LABEL[flag.severity]}`),
      el("span", { class: "rule" }, flag.rule), el("b", {}, flag.summary)),
    el("div", { class: "ex-grid" },
      el("div", {}, el("h4", {}, "What happened?"), el("ol", { class: "steps" }, ...flag.steps.map((x) => el("li", {}, x)))),
      el("div", {}, el("h4", {}, "Why does it matter?"), el("p", {}, WHY[flag.rule] || ""),
        el("h4", {}, "What evidence supports this?"), el("p", {}, `Source pages: ${flag.pages.join(", ") || "none"}`),
        flag.question ? el("h4", {}, "What should I investigate next?") : null,
        flag.question ? el("p", {}, flag.question) : null)),
    el("a", { href: "#/demo", class: "btn" }, "See how it was found, step by step"))
    : el("p", {}, "The example case found no problems."));
  loadStat.textContent = `${result.trace.load.length} load queries for this case, run when you opened the page.`;
}
