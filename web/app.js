// The demo page: pick a sample packet, optionally edit a date, run the checks in the
// worker, and draw the same report as `plottwist report` (same classes, same CSS).
import { SEVERITY_LABEL, VERDICT_NOTE } from "./engine.js";
import { chainSteps, drawChain } from "../plottwist/templates/chain.js";

const $ = (id) => document.getElementById(id);
const worker = new Worker(new URL("worker.js", import.meta.url), { type: "module" });
let current = null; // {name, facts, pageText}

// Small DOM helper. Text always goes in via textContent, so document text can't inject HTML.
function el(tag, attrs = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  for (const k of kids) n.append(k);
  return n;
}

function setStatus(text, isError = false) {
  $("status").textContent = text;
  $("status").className = isError ? "error" : "";
}

async function loadPacket(name) {
  setStatus("Loading packet…");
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

// One date box per death record in the packet: the live "what if" for check R3.
function drawDeathFields(facts) {
  const box = $("death-fields");
  box.replaceChildren();
  const names = Object.fromEntries(facts.parties.map((p) => [p.id, p.name]));
  (facts.deaths || []).forEach((d, i) => {
    const input = el("input", { type: "date", "data-death": String(i) });
    input.value = d.date || "";
    box.append(el("label", {}, `${names[d.party] || d.party} died on`, input,
      el("span", { class: "hint" }, "Leave empty to see “can't check”.")));
  });
  $("deaths").hidden = !(facts.deaths || []).length;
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
    worker.postMessage({ facts });
  });
}

function drawReport(result, facts) {
  const out = [];
  out.push(el("h2", {}, result.name));
  out.push(el("div", { class: `verdict v-${result.verdict.split(" ")[0]}` },
    el("b", {}, result.verdict), " ", VERDICT_NOTE[result.verdict] || ""));

  out.push(el("h2", {}, "The chain of documents"));
  out.push(el("p", { class: "sub" },
    "Every document in date order. A coloured mark means a finding below points at it."));
  out.push(drawChain(document, chainSteps(result.chain, result.flags)));
  if (result.flags.length) out.push(el("h2", {}, "Findings"));

  for (const [i, f] of result.flags.entries()) {
    const sec = el("section", { class: `flag s-${f.severity}`, id: `f${i + 1}` },
      el("span", { class: `tag t-${f.severity}` }, SEVERITY_LABEL[f.severity] || f.severity), " ",
      el("span", { class: "file" }, `Check ${f.rule}`),
      el("p", { class: "summary" }, f.summary));
    if (f.steps.length) sec.append(el("ol", { class: "chain" }, ...f.steps.map((s) => el("li", {}, s))));
    if (f.pages.length) {
      sec.append(el("div", { class: "pages" }, "Source pages: ",
        ...f.pages.map((p) => el("a", { href: `#${p}` }, p))));
    }
    if (f.question) sec.append(el("div", { class: "ask" }, el("b", {}, "Ask the seller:"), " ", f.question));
    out.push(sec);
  }

  out.push(el("h2", {}, "Source pages"));
  for (const p of facts.pages) {
    out.push(el("div", { class: "page", id: p.id },
      el("b", {}, p.id), " ", el("span", { class: "file" }, p.file),
      el("pre", {}, current.pageText[p.id] ?? p.excerpt)));
  }
  $("report").replaceChildren(...out);
}

async function run() {
  $("run").disabled = true;
  setStatus("Checking the documents…");
  try {
    const facts = editedFacts();
    const t0 = performance.now();
    const result = await runChecks(facts);
    drawReport(result, facts);
    const n = result.flags.length;
    setStatus(`Done in ${Math.round(performance.now() - t0)} ms: ${n} finding${n === 1 ? "" : "s"}.`);
  } catch (err) {
    setStatus(`Could not run the checks: ${err.message}`, true);
  } finally {
    $("run").disabled = false;
  }
}

$("controls").addEventListener("submit", (e) => { e.preventDefault(); run(); });
$("packet").addEventListener("change", async (e) => {
  try { await loadPacket(e.target.value); await run(); }
  catch (err) { setStatus(`Could not load the packet: ${err.message}`, true); }
});

loadPacket($("packet").value).then(run).catch((err) => setStatus(`Could not load the packet: ${err.message}`, true));
