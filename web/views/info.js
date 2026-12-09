// Three reading pages:
//   #/how   How it works: the three steps, what goes in, the nine checks, what it can't do
//   #/help  Help & FAQs: storage, privacy, verdict words, import/export, limits
//   #/tech  Technical view: every query Relate ran for a case, with timings and row counts,
//           the graph model, the stored file (packet.rl), the CLI and the MCP server.
// Nothing here decides anything; the timings come from a real traced run in the worker.
import { RULE_FILES, VERDICT_NOTE } from "../engine.js";
import { el, count, VERDICT_ICON, verdictClass } from "../ui.js";
import { CHECKS, DEMO_CASE } from "./demo.js";

export async function renderInfo(root, app, page) {
  const body = page === "how" ? how() : page === "help" ? help() : await tech(app);
  document.title = `${page === "how" ? "How it works" : page === "help" ? "Help & FAQs" : "Technical view"}: Plot Twist`;
  root.replaceChildren(el("div", { class: "info" }, ...body));
}

const how = () => [
  el("h2", {}, "How Plot Twist works"),
  el("p", { class: "lede" }, "Plot Twist checks that the papers a seller shows you join up into one unbroken chain, " +
    "from the first owner to the person selling to you. It points at the exact link that breaks."),
  el("ol", { class: "how-steps" },
    el("li", {}, el("h3", {}, "Enter the papers"),
      el("p", {}, "Type in the facts from each document: who gave land to whom, when, which plot, deaths and heirs, " +
        "loans and releases. Or import a case file. There is no PDF or scan reading.")),
    el("li", {}, el("h3", {}, "Plot Twist builds a graph"),
      el("p", {}, "Every person, document, plot and page becomes a node in a Relate graph database running in your " +
        "browser. Every fact keeps a link to the page it came from.")),
    el("li", {}, el("h3", {}, "Fixed checks walk the chain"),
      el("p", {}, `${RULE_FILES.length} checks written in Cypher look for broken links. Each finding shows its steps, ` +
        "the pages behind it, and what to ask the seller. No AI decides anything."))),
  el("h3", {}, "What you'll need"),
  el("p", {}, "The papers the seller gave you. Missing ones are fine: the checks that need them say \"can't check\", " +
    "and the results list which papers to ask for."),
  el("table", { class: "needs" },
    el("thead", {}, el("tr", {}, el("th", {}, "Item"), el("th", {}, "Needed?"), el("th", {}, "Used by"))),
    el("tbody", {}, ...[
      ["The plot number and place", "To start", "Everything"],
      ["Each sale, gift, partition or inheritance document you were shown", "As many as you have; a missing date gives \"can't check\"", "R0, R1, R2"],
      ["Who is offering to sell to you", "For the checks on the sale itself", "R7, R8"],
      ["Death certificates of past owners", "If an owner died", "R3, R7, R8"],
      ["Heirship papers (legal heirs)", "If an owner died", "R7"],
      ["Powers of attorney and cancellations", "If anyone signed for someone else", "R3"],
      ["Loans on the land and their releases", "If any", "R5"],
      ["Plot areas", "Optional", "R4 (split plots)"],
      ["Father's name, middle name, suffix and similar clues", "Optional", "R6 (same person?)"],
    ].map(([a, b, c]) => el("tr", {}, el("td", {}, a), el("td", {}, b), el("td", {}, c))))),
  el("h3", {}, "The checks"),
  el("ul", { class: "check-list" }, ...CHECKS.map(([id, name, what]) =>
    el("li", {}, el("span", { class: "rule" }, id), el("b", {}, `${name}: `), what))),
  el("h3", {}, "Results"),
  el("ul", { class: "verdict-list" }, ...Object.entries(VERDICT_NOTE).map(([v, note]) =>
    el("li", {}, el("span", { class: `stamp-mini ${verdictClass(v)}` }, `${VERDICT_ICON[v]} ${v}`), " ", note))),
  el("h3", {}, "What it can't do"),
  el("ul", {},
    el("li", {}, "It can't tell whether a document is genuine. It only checks that the facts entered agree with each other."),
    el("li", {}, "It only sees what you enter. A missing document can hide a problem; the \"What the papers cover\" list shows where."),
    el("li", {}, "It doesn't search any land registry, and it doesn't work out heirs' shares."),
    el("li", {}, "Region packs change the words and name clues, not the law. It is not legal advice.")),
  el("p", {}, el("a", { class: "btn primary", href: "#/demo" }, "Watch the product demo"), " ",
    el("a", { class: "btn", href: "#/new" }, "Start my property check")),
];

const faq = (q, ...a) => el("details", { class: "faq" }, el("summary", {}, q), ...a.map((x) => el("p", {}, x)));
const help = () => [
  el("h2", {}, "Help and FAQs"),
  faq("Where is my case saved?", "Only in this browser, on this device (in the browser's private file storage, or " +
    "local storage if that isn't available). Nothing is uploaded. It does not sync to other devices or browsers.",
    "Clearing this site's data in your browser deletes your cases. To keep a copy or move a case, export it as JSON " +
    "from the case screen and import it elsewhere."),
  faq("Can I upload a PDF or a photo of a document?", "No. Plot Twist does not read scans or PDFs. You type in the facts " +
    "and, if you like, the key lines of each document; those lines are shown as the source page."),
  faq("Does \"No problems found\" mean the land is safe to buy?", VERDICT_NOTE["NO PROBLEMS FOUND"],
    "It only covers the papers entered. Check the \"What the papers cover\" list and get a lawyer to check originals."),
  faq("What do the results mean?", ...Object.entries(VERDICT_NOTE).map(([v, n]) => `${v}: ${n}`)),
  faq("What does \"can't check\" mean?", "A fact a check needs, such as a date, is missing. Plot Twist says so instead of " +
    "guessing. Add the fact and the checks run again."),
  faq("It asks whether two people are the same person. Why?", "Names are spelled differently across documents. When two " +
    "names look alike and another clue agrees (such as the same father's name, or the same plot), Plot Twist asks you. " +
    "Your answer is stored, and the checks run again. It never merges people on its own."),
  faq("Is any AI used?", "No AI decides anything. Every check is a fixed Cypher query, and the same files run in the " +
    "browser and the command-line tool."),
  faq("Are the sample cases real?", "No. Every person, place and plot number in them is made up."),
  faq("How do I delete a case?", "In My investigations, choose Delete next to it. You'll be asked to confirm; it can't be undone."),
  faq("Is this legal advice?", "No. It is a checklist of questions to take to a property lawyer."),
  el("p", {}, "Still stuck? ", el("a", { href: "#/how" }, "Read how it works"), " or ",
    el("a", { href: "#/demo" }, "watch the example investigation"), "."),
];

// ---- Technical view ----
async function tech(app) {
  const forCase = app.case && app.result;
  let run, label;
  try {
    if (forCase) { run = await app.traceOpen(); label = app.case.title; }
    else { run = (await app.traceCase(DEMO_CASE)).result; label = "the example case (fictional)"; }
  } catch (err) {
    return [el("h2", {}, "Technical view"), el("p", {}, `Could not run the trace: ${err.message}`)];
  }
  const t = run.trace;
  const total = (xs) => xs.reduce((s, x) => s + x.ms, 0);
  const nodes = run.graph.filter((r) => r.kind === "node").length;
  const ruleRows = t.rules.map((q, i) => {
    const id = RULE_FILES[i]?.split("_")[0];
    const hits = run.flags.filter((f) => f.rule === id).length;
    return queryRow(`${id} ${RULE_FILES[i] || ""}`, q, hits ? count(hits, "finding") : "no finding");
  });
  return [
    el("h2", {}, "Technical view"),
    el("p", { class: "lede" }, `Every query Relate ran for ${label}, in order, timed in this browser. ` +
      "This is the same Cypher the Python CLI and MCP server run (a test checks they agree)."),
    forCase ? el("p", { class: "hint" }, el("a", { href: `#/case/${encodeURIComponent(app.case.id)}` }, "Back to the case")) :
      el("p", { class: "hint" }, "Open a case first to see its own run here."),
    el("dl", { class: "ov-facts" },
      el("div", {}, el("dt", {}, "Engine"), el("dd", {}, "relate-wasm 1.5.0, :memory:, in a Web Worker")),
      el("div", {}, el("dt", {}, "Graph"), el("dd", {}, `${nodes} nodes, ${run.graph.length - nodes} relationships`)),
      el("div", {}, el("dt", {}, "Load"), el("dd", {}, `${t.load.length} queries, ${total(t.load).toFixed(1)} ms`)),
      el("div", {}, el("dt", {}, "Matcher"), el("dd", {}, `${t.match.length} queries, ${total(t.match).toFixed(1)} ms`)),
      el("div", {}, el("dt", {}, "Checks"), el("dd", {}, `${t.rules.length} rule files, ${total(t.rules).toFixed(1)} ms`)),
      el("div", {}, el("dt", {}, "Result"), el("dd", { class: verdictClass(run.verdict) }, `${VERDICT_ICON[run.verdict]} ${run.verdict}`))),
    el("h3", {}, "The checks"),
    el("table", { class: "trace" }, traceHead(), el("tbody", {}, ...ruleRows)),
    el("h3", {}, "Same-person matcher"),
    el("p", { class: "hint" }, "Full-text fuzzy SEARCH on the party_name index, then clue and shared-plot queries."),
    el("table", { class: "trace" }, traceHead(), el("tbody", {}, ...t.match.map((q, i) => queryRow(`match ${i + 1}`, q)))),
    el("details", {}, el("summary", {}, `Loading the graph (${t.load.length} queries)`),
      el("table", { class: "trace" }, traceHead(), el("tbody", {}, ...t.load.map((q, i) => queryRow(`load ${i + 1}`, q))))),
    el("h3", {}, "Graph model"),
    el("pre", { class: "model" }, [
      "(:Party)-[:GRANTOR]->(:Deed)-[:GRANTEE]->(:Party)",
      "(:Deed)-[:CONVEYS]->(:Parcel)    (:Parcel)-[:SUBDIVIDED_INTO]->(:Parcel)",
      "(:Deed)-[:EXECUTED_UNDER]->(:Deed {type:'POA'})",
      "(:Deed)-[:REVOKES|RELEASES]->(:Deed)",
      "(:Party)-[:DIED_ON]->(:Event)    (:Party)-[:HEIR_OF]->(:Party)",
      "(:Party)-[:MAYBE_SAME|SAME_AS|NOT_SAME]->(:Party)",
      "(:Offer)-[:SELLER]->(:Party)     (:Offer)-[:OF]->(:Parcel)",
      "every fact -[:CITED_IN]->(:SourcePage)",
    ].join("\n")),
    el("h3", {}, "The stored graph, the CLI and MCP"),
    el("p", {}, "In the browser the graph lives in memory and is rebuilt from the case JSON on every change. The " +
      "command-line tool writes it to one Relate file per packet, packet.rl, and appends every run to it: " +
      "(:Run)-[:RAISED]->(:Flag)-[:EVIDENCED_BY]->(:SourcePage). Earlier runs are kept."),
    el("pre", { class: "model" }, [
      "pip install -e .",
      "plottwist check packets/in-heir-missing      # verdict, findings, coverage",
      "plottwist history packets/in-heir-missing    # every run stored in packet.rl",
      "plottwist report packets/in-heir-missing -o report.html",
      "plottwist mcp                                # MCP server over stdio",
    ].join("\n")),
    el("p", {}, "The MCP server offers list_packets, check_packet, read_page and query_graph (read-only), so an AI " +
      "assistant can ask questions of the graph. It answers questions; the verdict still comes only from the rules."),
    el("p", { class: "hint" }, el("a", { href: "https://github.com/CarolDsillva/plottwist" }, "Source on GitHub"),
      ". Rule files: plottwist/rules/*.cypher. Coverage: plottwist/queries/coverage.cypher."),
  ];
}

const traceHead = () => el("thead", {}, el("tr", {}, el("th", {}, "Query"), el("th", {}, "Rows"),
  el("th", {}, "Time"), el("th", {}, "Cypher")));

function queryRow(name, q, extra = "") {
  return el("tr", {},
    el("td", {}, el("b", {}, name), extra ? el("span", { class: "hint" }, ` ${extra}`) : null),
    el("td", { class: "num" }, String(q.rows)),
    el("td", { class: "num" }, `${q.ms.toFixed(1)} ms`),
    el("td", {}, el("details", {}, el("summary", {}, q.query.trim().split("\n").find((l) => l.trim() && !l.trim().startsWith("//"))?.slice(0, 70) || "query"),
      el("pre", {}, q.query.trim()))));
}

