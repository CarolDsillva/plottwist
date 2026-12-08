// Run the browser engine in Node on one facts.json and print the result as JSON.
// Used by tests/test_web_parity.py to prove the browser gives the same answer as Python.
//   node web/parity.mjs packets/hosakere/facts.json
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import init, { RelateDb } from "./vendor/relate-wasm/relate.js";
import { RULE_FILES, checkPacket } from "./engine.js";

const here = dirname(fileURLToPath(import.meta.url));
const wasm = join(here, "vendor", "relate-wasm", "relate_bg.wasm");
await init({ module_or_path: readFileSync(wasm) });

const facts = JSON.parse(readFileSync(process.argv[2], "utf8"));
const rules = RULE_FILES.map((f) => [f, readFileSync(join(here, "..", "plottwist", "rules", f), "utf8")]);
const chainQuery = readFileSync(join(here, "..", "plottwist", "queries", "chain.cypher"), "utf8");
process.stdout.write(JSON.stringify(checkPacket(RelateDb, facts, rules, chainQuery)));
