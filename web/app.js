// Plot Twist in the browser. Routes:
//   #/                         landing page (what Plot Twist does and how it uses Relate)
//   #/demo/<step>[/<region>]   the guided demo on one example case (US first), with the live graph
//   #/cases                    pick a region, a sample case, the village, or your own case
//   #/case/<id>                a case: verdict, findings, graph
//   #/case/<id>/finding/<n>    ... with finding n lit up
//   #/case/<id>/plot/<parcel>  ... with one plot's history and deed-chain graph
//   #/case/<id>/person/<party> ... with one person's documents and possible matches
//   #/report/<id>              printable report
//
// A case is JSON (same shape as packets/<name>/facts.json) saved in this browser. Every change
// is checked by validateCase(), saved, and sent to the worker, which rebuilds the Relate graph
// from scratch and runs the same Cypher rule files as the CLI. Nothing is uploaded anywhere.
import { RULE_FILES, PARTY_SEARCH, parcelLabel, validateCase } from "./engine.js";
import { $, el, index, download } from "./ui.js";
import { saveCase, loadCase, deleteCase } from "./store.js";
import { renderHome } from "./views/home.js";
import { renderCase, findingsBadge } from "./views/case.js";
import { waiting as waitingCount } from "./views/proposals.js";
import { renderReport } from "./views/report.js";
import { renderLanding } from "./views/landing.js";
import { renderDemo } from "./views/demo.js";
import { renderWizard } from "./views/wizard.js";
import { renderInfo } from "./views/info.js";
import { setTechMode, techMode } from "./ui.js";

const root = $("app");
const status = $("status");
const fetchText = async (path) => {
  const res = await fetch(new URL(path, import.meta.url), { cache: "no-cache" });
  if (!res.ok) throw new Error(`Could not load ${path} (${res.status})`);
  return res;
};

// ---- The worker (Relate WebAssembly) ----
// Bump BUILD whenever worker.js or what it imports changes: browsers cache files on GitHub
// Pages, and an old cached worker answering the new app broke the landing graph once.
const BUILD = "2026-12-11a";
const worker = new Worker(new URL(`./worker.js?v=${BUILD}`, import.meta.url), { type: "module" });
let pending = Promise.resolve();
function ask(message) {
  // One request at a time: the worker keeps one graph open.
  const p = pending.then(() => new Promise((resolve, reject) => {
    worker.onmessage = ({ data }) => (data.ok ? resolve(data) : reject(new Error(data.error)));
    worker.onerror = (e) => reject(new Error(e.message || "The checker could not start."));
    worker.postMessage(message);
  }));
  pending = p.catch(() => {});
  return p;
}

// ---- App state ----
const app = {
  regions: {},          // id -> region pack
  samples: [],          // packets/index.json
  ruleText: {},         // rule id -> Cypher text (shown under each finding)
  homeRegion: localStorage.getItem("plottwist-region") || "us",   // United States first; India and Kenya one click away
  case: null,           // the open case {id, title, region, source, facts, pageText}
  region: null,         // its region pack
  result: null,         // last check result
  idx: null,            // lookups over case.facts
  view: { kind: "case" },
  selected: null,       // index of the selected finding

  labelOf(c) { return this.labelOfIn(this.region, c); },
  labelOfIn(region, c) { return c ? parcelLabel(region, c.parcel_id, c.place) : "?"; },
  traced: {},           // sample id -> {facts, region, result} with every query recorded

  // Run a sample case with every query recorded (the landing page and the guided demo show
  // them). The result is kept, so moving between the two doesn't rebuild it.
  async traceCase(id) {
    if (!this.traced[id]) {
      this.traced[id] = (async () => {
        const facts = await (await fetchText(`../packets/${id}/facts.json`)).json();
        const region = this.regions[facts.region];
        const { result } = await ask({ type: "check", facts, region, trace: true });
        // The worker's open graph is now this sample, not the open case: check it again on return.
        this.result = null;
        return { facts, region, result };
      })();
      this.traced[id].catch(() => delete this.traced[id]);
    }
    return this.traced[id];
  },
  // The open case checked again with every query recorded (the technical view shows them).
  // Same facts, same worker: the verdict is the same as the last check.
  async traceOpen() {
    const { result } = await ask({ type: "check", facts: this.case.facts, region: this.region, trace: true });
    this.result = result;
    return result;
  },
  defaultPlace() { return this.case.facts.parcels[0]?.place || ""; },
  go(hash) { if (location.hash === hash) route(); else location.hash = hash; },

  setHomeRegion(id) {
    this.homeRegion = id;
    localStorage.setItem("plottwist-region", id);
    route();
  },

  // Apply a change to a copy of the case. Refused (problems returned) if it would break a
  // reference; otherwise saved and re-checked.
  async commit(change) {
    const next = structuredClone(this.case);
    change(next);
    const problems = validateCase(next.facts);
    if (problems.length) return problems;
    await this.check(next);
    await saveCase(next);
    this.edited = true;
    // Finding numbers shift when the checks change, so don't stay on "finding N".
    const caseHash = `#/case/${encodeURIComponent(next.id)}`;
    if (location.hash.includes("/finding/")) location.hash = `${caseHash}/findings`;   // hashchange re-routes
    else route();
    return [];
  },

  async check(c) {
    setStatus("Running the checks…");
    const { result } = await ask({ type: "check", facts: c.facts, region: this.regions[c.facts.region] });
    this.case = c;
    this.region = this.regions[c.facts.region];
    this.result = result;
    this.idx = index(c.facts);
    const nodes = result.graph.filter((r) => r.kind === "node").length;
    const rels = result.graph.length - nodes;
    const n = result.flags.length;
    setStatus(techMode()
      ? `Relate (WebAssembly, in memory): ${nodes} nodes and ${rels} relationships. ` +
        `${RULE_FILES.length} Cypher rule files and the same-person matcher ran in ${result.ms} ms.`
      : waitingCount(c) ? `${waitingCount(c)} proposed facts to confirm first; the checks have only seen the confirmed ones.`
      : `Check complete: ${n ? `${findingsBadge(result.flags)} on the plot being checked` : "no problems found on the plot being checked"}` +
        `${result.elsewhere?.length ? ` (${result.elsewhere.length} more elsewhere in these records)` : ""}. ` +
        "Saved in this browser.");
  },

  async answer(a, b, same) {
    const before = this.result;
    const problems = await this.commit((next) => {
      const pair = (i) => (i.a === a && i.b === b) || (i.a === b && i.b === a);
      next.facts.identity = (next.facts.identity || []).filter((i) => !pair(i));
      next.facts.identity.push({ a, b, same, note: `answered in the browser on ${new Date().toISOString().slice(0, 10)}` });
    });
    if (!problems.length) this.reran(before, same ? "same person" : "different people");
    return problems;
  },

  // Say plainly that an answer re-ran the checks, and what changed.
  reran(before, what) {
    const n = this.result.flags.length;
    setStatus(`Your answer (${what}) is now a link in the graph, and all ${RULE_FILES.length} checks ran again: ` +
      `verdict was ${before.verdict}, now ${this.result.verdict} (${n} finding${n === 1 ? "" : "s"}, was ${before.flags.length}).`);
    const note = document.getElementById("rerun-note");
    if (note) note.textContent = document.getElementById("status")?.textContent || "";
  },

  // A sample case opened in place (id == source) is saved only once edited; this throws the
  // changes away and reopens the original.
  async resetCase() {
    if (!confirm(`Undo all your changes to "${this.case.title}"? This can't be undone.`)) return;
    const id = this.case.id;
    await deleteCase(id);
    this.case = null;
    this.result = null;
    await openCase(id);
    route();
  },

  async unanswer(a, b) {
    const before = this.result;
    const problems = await this.commit((next) => {
      next.facts.identity = (next.facts.identity || []).filter((i) => !(i.a === a && i.b === b));
    });
    if (!problems.length) this.reran(before, "answer removed");
    return problems;
  },

  search(text) {
    return text.trim() ? ask({ type: "search", text }).then((d) => d.hits, () => []) : Promise.resolve([]);
  },

  async newCase({ title, region, place }) {
    const id = `case-${Date.now().toString(36)}`;
    const c = { id, title: title.trim(), region, source: null, pageText: {},
      facts: { name: `${title.trim()} (entered by hand)`, fictional: false, region, pages: [], parcels: [],
               parties: [], deeds: [], deaths: [], heirs: [], identity: [], proposed_sale: null } };
    if (place?.trim()) c.facts.parcels.push({ id: "u-plot-1", parcel_id: "1", place: place.trim(), area: null, parent: null, page: null });
    await saveCase(c);
    this.go(`#/case/${encodeURIComponent(id)}`);
  },

  exportCase() {
    const { id, title, region, source, facts, pageText, proposals } = this.case;
    download(`${id}.json`, JSON.stringify({ plottwist_case: 1, id, title, region, source, facts, pageText, proposals }, null, 2));
  },

  async importCase(text, fileName) {
    let data;
    try {
      data = JSON.parse(text);
    } catch {
      return alert(`${fileName} is not a JSON file.`);
    }
    // Accept an exported case, or a bare facts.json from a packet folder.
    const facts = data.facts || data;
    if (!facts.parties || !facts.deeds) return alert(`${fileName} doesn't look like a Plot Twist case.`);
    facts.region = facts.region || "in";
    if (!this.regions[facts.region]) return alert(`Unknown region "${facts.region}".`);
    const problems = validateCase(facts);
    if (problems.length) return alert(`Can't import ${fileName}:\n- ${problems.slice(0, 8).join("\n- ")}`);
    const id = `case-${Date.now().toString(36)}`;
    const c = { id, title: data.title || facts.name || fileName, region: facts.region,
                source: data.source || null, facts, pageText: data.pageText || {},
                // Facts an AI assistant proposed from documents: kept apart, never checked until accepted.
                proposals: data.proposals || null };
    await saveCase(c);
    this.go(`#/case/${encodeURIComponent(id)}`);
  },

  async openPage(id) {
    const page = this.idx.page.get(id) || this.case.proposals?.pages.find((p) => p.id === id);
    let text = this.case.pageText[id];
    if (text == null && this.case.source && page) {
      try {
        text = await (await fetchText(`../packets/${this.case.source}/${page.file}`)).text();
      } catch {
        text = null;
      }
    }
    const dlg = el("dialog", { class: "page-dialog", "aria-label": `Source page ${id}` },
      el("h2", {}, `Page ${id}`, page ? el("small", {}, ` ${page.file}`) : null),
      el("pre", {}, text ?? page?.excerpt ?? "This page is not in the case."),
      el("form", { method: "dialog" }, el("button", { class: "primary" }, "Close")));
    dlg.addEventListener("close", () => dlg.remove());
    document.body.append(dlg);
    dlg.showModal();
  },
};

function setStatus(text, isError = false) {
  status.textContent = text;
  status.classList.toggle("error", isError);
}

// ---- Opening a case: a saved one, or a fresh copy of a sample ----
async function openCase(id) {
  if (app.case?.id === id && app.result) return;
  let c = await loadCase(id);
  app.edited = Boolean(c);   // a sample is only in storage once it has been changed
  if (!c) {
    const sample = app.samples.find((s) => s.id === id);
    if (!sample) throw new Error(`No case called "${id}" in this browser.`);
    setStatus(`Loading ${sample.name}…`);
    const folder = sample.path || id;
    const facts = await (await fetchText(`../packets/${folder}/facts.json`)).json();
    // Not saved until the first change, so browsing samples doesn't fill "Your saved cases".
    c = { id, title: facts.name.replace(/ \(fictional\)$/, ""), region: facts.region, source: folder, facts, pageText: {} };
  }
  await app.check(c);
}

// The landing page and the demo fill the window without the app's header and status bar.
function setLayout(kind) { document.body.classList.toggle("full", kind === "full"); }

// ---- Router ----
let lastTop = null;
const NAV_OF = { "": "home", cases: "cases", case: "cases", report: "cases", new: "new", how: "how", help: "help", tech: "tech", demo: "demo" };
async function route() {
  const parts = location.hash.replace(/^#\/?/, "").split("/").map(decodeURIComponent);
  for (const a of document.querySelectorAll("#main-nav a")) {
    a.toggleAttribute("aria-current", a.dataset.nav === NAV_OF[parts[0]]);
    if (a.hasAttribute("aria-current")) a.setAttribute("aria-current", "page");
  }
  document.querySelector(".nav-toggle")?.setAttribute("aria-expanded", "false");
  document.body.classList.remove("nav-open");
  if (parts[0] !== lastTop) window.scrollTo(0, 0);   // a new screen starts at the top
  lastTop = parts[0];
  setLayout("app");
  try {
    if (parts[0] === "case" && parts[1]) {
      await openCase(parts[1]);
      const [kind, arg] = [parts[2], parts[3]];
      app.view = kind === "plot" || kind === "person" ? { kind, id: arg } : { kind: kind === "finding" ? "finding" : "case" };
      app.view.tab = ["plot", "person", "finding", "findings"].includes(kind) ? "findings"
        : ["history", "evidence", "graph"].includes(kind) ? kind : "overview";
      app.selected = kind === "finding" ? Number(arg) - 1 : null;
      renderCase(root, app);
      document.title = `${app.case.title}: Plot Twist`;
    } else if (parts[0] === "demo") {
      setLayout("full");
      await renderDemo(root, app, Number(parts[1]) || 1, parts[2]);
      return;
    } else if (parts[0] === "report" && parts[1]) {
      await openCase(parts[1]);
      renderReport(root, app);
      document.title = `Report: ${app.case.title}`;
    } else if (parts[0] === "new") {
      // The step-by-step editor: #/new (start), #/new/<case>/<step> (an open case)
      if (parts[1]) await openCase(parts[1]);
      await renderWizard(root, app, parts[1] || null, Number(parts[2]) || 1);
      document.title = "Start a property check: Plot Twist";
    } else if (parts[0] === "how" || parts[0] === "help" || parts[0] === "tech") {
      await renderInfo(root, app, parts[0]);
    } else if (parts[0] === "cases") {
      await renderHome(root, app, parts[1] === "real" ? "real" : "mine");
      document.title = "Plot Twist: check a seller's land papers";
      setStatus("Everything runs in this browser on Relate (WebAssembly). Nothing is uploaded.");
    } else {
      setLayout("full");
      document.title = "Plot Twist: find the broken link before you pay for land";
      await renderLanding(root, app);
      return;
    }
  } catch (err) {
    setStatus(err.message, true);
    root.replaceChildren(el("div", { class: "home" }, el("h2", {}, "That didn't work"),
      el("p", {}, err.message), el("p", {}, el("a", { href: "#/cases" }, "Back to all cases"))));
  }
}

// ---- Start ----
async function start() {
  const [samples, realCases, ...packs] = await Promise.all([
    fetchText("../packets/index.json").then((r) => r.json()),
    fetchText("../packets/real_cases/index.json").then((r) => r.json()),
    ...["us", "in", "ke"].map((r) => fetchText(`../regions/${r}.json`).then((x) => x.json())),
  ]);
  // Real cases open like samples; their folders sit under packets/real_cases/.
  app.samples = [...samples, ...realCases.map((r) => ({ ...r, id: `rc-${r.slug}`, path: `real_cases/${r.slug}`, real: true }))];
  for (const p of packs) app.regions[p.id] = p;
  if (!app.regions[app.homeRegion]) app.homeRegion = "us";
  await Promise.all(RULE_FILES.map(async (f) => {
    app.ruleText[f.split("_")[0]] = await (await fetchText(`../plottwist/rules/${f}`)).text();
  }));
  app.ruleText.R6 = "// The matcher's candidate search on Relate's full-text index (web/engine.js):\n" +
    PARTY_SEARCH + "\n\n" + app.ruleText.R6;
  // No hash: the landing page. (A refresh keeps the hash, so an open case stays open.)
  if (!location.hash) location.replace("#/");
  const tech = document.getElementById("tech-mode");
  setTechMode(techMode());
  tech.checked = techMode();
  tech.addEventListener("change", () => { setTechMode(tech.checked); route(); });
  const toggle = document.querySelector(".nav-toggle");
  toggle.addEventListener("click", () => {
    const open = document.body.classList.toggle("nav-open");
    toggle.setAttribute("aria-expanded", String(open));
  });
  window.addEventListener("hashchange", route);
  await route();
  document.getElementById("app").removeAttribute("aria-busy");
}

start().catch((err) => {
  setStatus(`Could not start: ${err.message}`, true);
  // Still on the loading outline: say what went wrong there too.
  const msg = document.querySelector(".boot-msg");
  if (msg) msg.textContent = `The checks could not start in this browser (${err.message}). Try reloading, or a recent Chrome, Edge or Firefox.`;
});
