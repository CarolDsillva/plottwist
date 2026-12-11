// Runs Relate (WebAssembly) off the main thread.
//   {type:"check", facts, region, trace?} -> {ok, result}  builds a fresh in-memory graph and runs
//                                           every rule; the graph stays open. trace: also return
//                                           every query that ran (the guided demo shows them)
//   {type:"search", text}                 -> {ok, hits}    searches the graph from the last check
// Each check rebuilds the graph from the case JSON, so an edit can never leave stale data.
import init, { RelateDb } from "./vendor/relate-wasm/relate.js";
import { RULE_FILES, checkOpen, searchCase } from "./engine.js";

const ready = (async () => {
  await init();
  const get = async (path) => {
    const res = await fetch(new URL(`../plottwist/${path}`, import.meta.url), { cache: "no-cache" });
    if (!res.ok) throw new Error(`Could not load ${path} (${res.status})`);
    return res.text();
  };
  const rules = await Promise.all(RULE_FILES.map(async (f) => [f, await get(`rules/${f}`)]));
  const queries = {};
  for (const q of ["chain", "graph", "coverage", "scope"]) queries[q] = await get(`queries/${q}.cypher`);
  return { rules, queries };
})();

let db = null;   // the graph of the case last checked

self.onmessage = async ({ data }) => {
  try {
    if (data.type === "check") {
      const { rules, queries } = await ready;
      if (db) db.free();
      db = new RelateDb();
      self.postMessage({ ok: true, result: checkOpen(db, data.facts, data.region, rules, queries, !!data.trace) });
    } else if (data.type === "search") {
      self.postMessage({ ok: true, hits: db ? searchCase(db, data.text) : [] });
    } else {
      throw new Error(`Unknown request: ${data.type}`);
    }
  } catch (err) {
    self.postMessage({ ok: false, error: String(err && err.message ? err.message : err) });
  }
};
