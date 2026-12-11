// Run the browser engine in Node on one facts.json and print the result as JSON.
// Used by tests/test_web_parity.py to prove the browser gives the same answer as Python.
//   node web/parity.mjs packets/hosakere/facts.json
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import init, { RelateDb } from "./vendor/relate-wasm/relate.js";
import { RULE_FILES, checkPacket, checkOpen, validateCase } from "./engine.js";

const here = dirname(fileURLToPath(import.meta.url));
const wasm = join(here, "vendor", "relate-wasm", "relate_bg.wasm");
await init({ module_or_path: readFileSync(wasm) });

const facts = JSON.parse(readFileSync(process.argv[2], "utf8"));
if (process.argv[3] === "--validate") {          // only the reference checks (forms use these)
  process.stdout.write(JSON.stringify(validateCase(facts)));
  process.exit(0);
}
const region = JSON.parse(readFileSync(join(here, "..", "regions", `${facts.region ?? "in"}.json`), "utf8"));
const rules = RULE_FILES.map((f) => [f, readFileSync(join(here, "..", "plottwist", "rules", f), "utf8")]);
const query = (f) => readFileSync(join(here, "..", "plottwist", "queries", f), "utf8");
const queries = { chain: query("chain.cypher"), graph: query("graph.cypher"), coverage: query("coverage.cypher"), scope: query("scope.cypher") };
if (process.argv[3] === "--trace") {             // with every query recorded (the guided demo uses this)
  process.stdout.write(JSON.stringify(checkOpen(new RelateDb(), facts, region, rules, queries, true)));
  process.exit(0);
}
process.stdout.write(JSON.stringify(checkPacket(RelateDb, facts, region, rules, queries)));
