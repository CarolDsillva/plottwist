// Runs Relate (WebAssembly) off the main thread. Each message is one packet to check:
//   in:  {facts}            out: {ok:true, result} or {ok:false, error}
// Every check is a fresh in-memory graph, so edits on the page never leak between runs.
import init, { RelateDb } from "./vendor/relate-wasm/relate.js";
import { RULE_FILES, checkPacket } from "./engine.js";

const ready = (async () => {
  await init();
  // Same .cypher files the Python CLI runs (the site is served from the repo root).
  return Promise.all(RULE_FILES.map(async (f) => {
    // "no-cache" = always ask the server, so a rule update is never hidden by an old copy.
    const res = await fetch(new URL(`../plottwist/rules/${f}`, import.meta.url), { cache: "no-cache" });
    if (!res.ok) throw new Error(`Could not load check ${f} (${res.status})`);
    return [f, await res.text()];
  }));
})();

self.onmessage = async ({ data }) => {
  try {
    const rules = await ready;
    self.postMessage({ ok: true, result: checkPacket(RelateDb, data.facts, rules) });
  } catch (err) {
    self.postMessage({ ok: false, error: String(err && err.message ? err.message : err) });
  }
};
