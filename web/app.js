// The demo page: pick a sample packet, run the Cypher checks on Relate (in a worker),
// draw the packet's graph, and light up whichever finding is selected.
import cytoscape from "./vendor/cytoscape/cytoscape.esm.min.mjs";
import { SEVERITY_LABEL, VERDICT_NOTE, RULE_FILES, PARTY_SEARCH } from "./engine.js";
import { buildElements, STYLE, highlight, clearHighlight, showPages } from "./graph.js";

const $ = (id) => document.getElementById(id);
const worker = new Worker(new URL("worker.js", import.meta.url), { type: "module" });
let current = null;  // {name, facts, pageText}
let cy = null;
let flags = [];
let selected = -1;

// Small DOM helper. Text always goes in via textContent, so document text can't inject HTML.
function el(tag, attrs = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  for (const k of kids) n.append(k);
  return n;
}

// The Cypher behind each rule, as shown under "Cypher for check Rn".
const ruleText = {};
async function loadRuleText() {
  await Promise.all(RULE_FILES.map(async (f) => {
    const res = await fetch(new URL(`../plottwist/rules/${f}`, import.meta.url), { cache: "no-cache" });
    ruleText[f.split("_")[0]] = res.ok ? await res.text() : "";
  }));
  ruleText.R6 = "// R6: fuzzy name and survey-number match on Relate's full-text index,\n" +
                "// then a sale query for each similar pair (web/engine.js).\n" + PARTY_SEARCH;
}

async function loadPacket(name) {
  const base = new URL(`../packets/${name}/`, import.meta.url);
  const facts = await (await fetch(new URL("facts.json", base), { cache: "no-cache" })).json();
  const pageText = {};
  await Promise.all(facts.pages.map(async (p) => {
    const res = await fetch(new URL(p.file, base), { cache: "no-cache" });
    pageText[p.id] = res.ok ? await res.text() : null;
  }));
  current = { name, facts, pageText };
  drawDeathFields(facts);
}

// One date box per death record: the live "what if" for checks R3 and R7.
function drawDeathFields(facts) {
  const names = Object.fromEntries(facts.parties.map((p) => [p.id, p.name]));
  $("death-fields").replaceChildren(...(facts.deaths || []).map((d, i) => {
    const input = el("input", { type: "date", "data-death": String(i) });
    input.value = d.date || "";
    return el("label", {}, `${names[d.party] || d.party} died on`, input,
      el("span", { class: "hint" }, "Move it after the 2018 sale, or clear it, then check again."));
  }));
  $("whatif").hidden = !(facts.deaths || []).length;
}

function editedFacts() {
  const facts = structuredClone(current.facts);
  for (const input of document.querySelectorAll("[data-death]")) {
    facts.deaths[Number(input.dataset.death)].date = input.value || null;
  }
  return facts;
}

function runChecks(facts) {
  return new Promise((resolve, reject) => {
    worker.onmessage = ({ data }) => (data.ok ? resolve(data.result) : reject(new Error(data.error)));
    worker.onerror = (e) => reject(new Error(e.message || "The checker could not start."));
    fetch(new URL(`../regions/${facts.region ?? "in"}.json`, import.meta.url), { cache: "no-cache" })
      .then((r) => r.json()).then((region) => worker.postMessage({ facts, region }), reject);
  });
}

function drawVerdict(result) {
  const word = result.verdict.split(" ")[0];
  $("verdict").className = `stamp v-${word}`;
  $("verdict").replaceChildren(el("b", {}, result.verdict), el("span", {}, VERDICT_NOTE[result.verdict] || ""));
}

function drawGraph(result) {
  if (cy) cy.destroy();
  cy = cytoscape({
    container: $("graph"), elements: buildElements(result.graph), style: STYLE,
    layout: { name: "preset" }, minZoom: 0.2, maxZoom: 2.5, wheelSensitivity: 0.25,
  });
  showPages(cy, $("show-pages").checked);
  cy.fit(undefined, 40);
  cy.on("tap", "node", (e) => showNode(e.target.data("row")));
  cy.on("tap", (e) => { if (e.target === cy) $("node-info").hidden = true; });
}

// A clicked node, written the way Cypher writes it: (:Label {key: value, ...}).
function showNode(row) {
  if (!row) return;
  const props = Object.entries(row)
    .filter(([k, v]) => v !== null && !["kind", "label", "source", "target", "rel"].includes(k))
    .map(([k, v]) => `  ${k}: ${JSON.stringify(v)}`);
  const close = el("button", { type: "button", class: "close", "aria-label": "Close node details" }, "Close");
  close.onclick = () => { $("node-info").hidden = true; };
  $("node-info").replaceChildren(close, el("h2", {}, "Node in the graph"),
    el("pre", {}, `(:${row.label} {\n${props.join(",\n")}\n})`));
  $("node-info").hidden = false;
}

function openPage(id) {
  const page = current.facts.pages.find((p) => p.id === id);
  $("page-title").textContent = `${id}: ${page ? page.file : ""}`;
  $("page-text").textContent = current.pageText[id] ?? (page ? page.excerpt : "");
  $("page-dialog").showModal();
}

function drawFindings() {
  $("findings-title").textContent = flags.length ? `Findings (${flags.length})` : "Findings";
  $("findings-hint").textContent = flags.length
    ? "Pick one to light up its path in the graph."
    : "No problems found in these documents. Every check ran and none of them matched.";
  $("findings").replaceChildren(...flags.map((f, i) => {
    const open = i === selected;
    const head = el("button", { type: "button", class: "finding-head", "aria-expanded": String(open) },
      el("span", { class: `tag t-${f.severity}` }, SEVERITY_LABEL[f.severity] || f.severity),
      el("span", { class: "rule" }, f.rule),
      el("span", { class: "summary" }, f.summary));
    head.onclick = () => select(open ? -1 : i);
    const li = el("li", { class: `finding s-${f.severity}${open ? " open" : ""}` }, head);
    if (open) li.append(findingDetail(f));
    return li;
  }));
}

function findingDetail(f) {
  const box = el("div", { class: "detail" });
  if (f.steps.length) box.append(el("ol", { class: "steps" }, ...f.steps.map((s) => el("li", {}, s))));
  if (f.missing.length) {
    box.append(el("p", { class: "missing-note" },
      "Dashed red line: ", f.missing.map((m) => m.label).join("; "), "."));
  }
  if (f.question) box.append(el("p", { class: "ask" }, el("b", {}, "Ask the seller: "), f.question));
  if (f.pages.length) {
    const pages = el("p", { class: "pages" }, "Read the source: ");
    for (const p of f.pages) {
      const b = el("button", { type: "button", class: "page-link" }, p);
      b.onclick = () => openPage(p);
      pages.append(b);
    }
    box.append(pages);
  }
  box.append(el("details", { class: "cypher" },
    el("summary", {}, `Cypher for check ${f.rule}`),
    el("pre", {}, ruleText[f.rule] || "")));
  return box;
}

function select(i) {
  selected = i;
  drawFindings();
  if (!cy) return;
  if (i < 0) { clearHighlight(cy); cy.animate({ fit: { padding: 40 } }, { duration: 300 }); return; }
  const lit = highlight(cy, flags[i]);
  if (lit.length) cy.animate({ fit: { eles: lit, padding: 70 } }, { duration: 350 });
}

async function run() {
  $("run").disabled = true;
  $("engine").textContent = "Running the checks on Relate…";
  try {
    const t0 = performance.now();
    const result = await runChecks(editedFacts());
    const ms = Math.round(performance.now() - t0);
    flags = result.flags;
    selected = -1;
    drawVerdict(result);
    drawGraph(result);
    drawFindings();
    if (flags.length) select(0);
    const nodes = result.graph.filter((r) => r.kind === "node").length;
    const rels = result.graph.length - nodes;
    $("engine").textContent = `Relate (WebAssembly, in memory): ${nodes} nodes and ${rels} relationships. ` +
      `${RULE_FILES.length} Cypher rule files plus the full-text name check ran in ${ms} ms.`;
  } catch (err) {
    $("engine").textContent = `Could not run the checks: ${err.message}. Reload the page to try again.`;
  } finally {
    $("run").disabled = false;
  }
}

$("whatif").addEventListener("submit", (e) => { e.preventDefault(); run(); });
$("packet").addEventListener("change", async (e) => {
  try { await loadPacket(e.target.value); await run(); }
  catch (err) { $("engine").textContent = `Could not load the documents: ${err.message}`; }
});
$("show-pages").addEventListener("change", (e) => cy && showPages(cy, e.target.checked));
$("fit").addEventListener("click", () => cy && cy.animate({ fit: { padding: 40 } }, { duration: 300 }));
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && selected >= 0 && !$("page-dialog").open) select(-1);
});

Promise.all([loadRuleText(), loadPacket($("packet").value)]).then(run)
  .catch((err) => { $("engine").textContent = `Could not load the documents: ${err.message}`; });
