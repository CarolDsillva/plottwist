// Runs Relate (WebAssembly) off the main thread. Each message is one packet to check:
//   in:  {facts, region}    out: {ok:true, result} or {ok:false, error}
// Every check is a fresh in-memory graph, so edits on the page never leak between runs.
import init, { RelateDb } from "./vendor/relate-wasm/relate.js";
import { RULE_FILES, checkPacket } from "./engine.js";

const ready = (async () => {
  await init();
  // Same .cypher files the Python CLI runs (the site is served from the repo root).
  // "no-cache" = always ask the server, so a rule update is never hidden by an old copy.
  const get = async (path) => {
    const res = await fetch(new URL(`../plottwist/${path}`, import.meta.url), { cache: "no-cache" });
    if (!res.ok) throw new Error(`Could not load ${path} (${res.status})`);
    return res.text();
  };
  const rules = await Promise.all(RULE_FILES.map(async (f) => [f, await get(`rules/${f}`)]));
  return { rules, chainQuery: await get("queries/chain.cypher"), graphQuery: await get("queries/graph.cypher") };
})();

self.onmessage = async ({ data }) => {
  try {
    const { rules, chainQuery, graphQuery } = await ready;
    self.postMessage({ ok: true, result: checkPacket(RelateDb, data.facts, data.region, rules, chainQuery, graphQuery) });
  } catch (err) {
    self.postMessage({ ok: false, error: String(err && err.message ? err.message : err) });
  }
};
