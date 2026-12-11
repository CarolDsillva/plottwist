// The Plot Twist pipeline for the browser (and for the Node parity check).
// It is a line-by-line port of plottwist/loader.py and plottwist/checks.py:
// same Cypher statements, same rule files, same same-person matcher, same verdict.
// tests/test_web_parity.py fails if the two drift apart.

// Must match sorted(plottwist/rules/*.cypher); a test checks this.
export const RULE_FILES = [
  "R0_missing_dates.cypher",
  "R1_seller_never_owned.cypher",
  "R2_sold_twice.cypher",
  "R3_poa_after_death.cypher",
  "R4_oversold.cypher",
  "R5_unpaid_loan.cypher",
  "R6_possible_same_person.cypher",
  "R7_heir_not_signed.cypher",
  "R8_dead_owner_signed.cypher",
];

export const SEVERITY_ORDER = { high: 0, medium: 1, cant_check: 2 };
export const SEVERITY_LABEL = { high: "HIGH", medium: "MEDIUM", cant_check: "CAN'T CHECK" };

// Same words as VERDICT_NOTE in plottwist/report.py (a test checks they match).
export const VERDICT_NOTE = {
  "STOP": "Serious problems found. Do not pay until each one below is explained and fixed.",
  "ASK YOUR LAWYER": "Some problems found. Ask a property lawyer about each one before you pay.",
  "INCOMPLETE": "Some checks could not run because facts are missing. Get the missing papers first.",
  "NO PROBLEMS FOUND": "These checks found no problems in the papers given. " +
                       "That does not mean the title is safe; it only means these checks passed.",
};

// db: a RelateDb from @relate/relate-wasm. Returns rows, or throws on an engine error.
// When set, every query run is recorded as {query, rows, ms} (the guided demo shows them).
let tracer = null;

function run(db, query, params) {
  const t0 = tracer ? performance.now() : 0;
  const env = JSON.parse(db.execute(query, params ? JSON.stringify(params) : null));
  if (env.error) throw new Error(env.error);
  if (tracer) tracer.push({ query, rows: env.rows.length, ms: performance.now() - t0 });
  return env.rows;
}

// Fill the same defaults pydantic fills in schema.py, so missing keys behave the same.
function withDefaults(f) {
  return {
    fictional: true,
    region: "in",
    proposed_sale: null,
    ...f,
    parties: f.parties.map((p) => ({ clues: {}, ...p })),
    parcels: f.parcels.map((p) => ({ area: null, parent: null, page: null, ...p })),
    deeds: f.deeds.map((d) => ({
      doc_no: null, date: null, grantors: [], grantees: [], parcel: null, area: null,
      under_poa: null, revokes: null, releases: null, ...d,
    })),
    deaths: (f.deaths || []).map((d) => ({ date: null, ...d })),
    heirs: f.heirs || [],
    identity: (f.identity || []).map((i) => ({ note: null, ...i })),
  };
}

// Port of schema.Packet.check_references(): the same problems, in the same order and words.
// The forms refuse a change while this returns anything.
export function validateCase(facts) {
  const f = withDefaults(facts);
  const problems = [];
  for (const [kind, items] of [["page", f.pages], ["parcel", f.parcels], ["party", f.parties], ["deed", f.deeds]]) {
    const seen = new Set();
    for (const it of items) {
      if (seen.has(it.id)) problems.push(`${kind} ${it.id}: id used twice`);
      seen.add(it.id);
    }
  }
  const dead = new Set();
  for (const x of f.deaths) {
    if (dead.has(x.party)) problems.push(`death: ${x.party} has two death records`);
    dead.add(x.party);
  }
  const pageIds = new Set(f.pages.map((p) => p.id));
  const partyIds = new Set(f.parties.map((p) => p.id));
  const parcelIds = new Set(f.parcels.map((p) => p.id));
  const deedIds = new Set(f.deeds.map((d) => d.id));
  for (const d of f.deeds) {
    if (!pageIds.has(d.page)) problems.push(`deed ${d.id}: unknown page ${d.page}`);
    for (const pid of [...d.grantors, ...d.grantees]) {
      if (!partyIds.has(pid)) problems.push(`deed ${d.id}: unknown party ${pid}`);
    }
    if (d.parcel && !parcelIds.has(d.parcel)) problems.push(`deed ${d.id}: unknown parcel ${d.parcel}`);
    for (const ref of [d.under_poa, d.revokes, d.releases]) {
      if (ref && !deedIds.has(ref)) problems.push(`deed ${d.id}: unknown deed ${ref}`);
    }
  }
  for (const c of f.parcels) {
    if (c.parent && !parcelIds.has(c.parent)) problems.push(`parcel ${c.id}: unknown parent ${c.parent}`);
    if (c.page && !pageIds.has(c.page)) problems.push(`parcel ${c.id}: unknown page ${c.page}`);
  }
  for (const x of f.deaths) {
    if (!partyIds.has(x.party)) problems.push(`death: unknown party ${x.party}`);
    if (!pageIds.has(x.page)) problems.push(`death of ${x.party}: unknown page ${x.page}`);
  }
  for (const h of f.heirs) {
    if (!partyIds.has(h.heir) || !partyIds.has(h.of)) problems.push(`heir ${h.heir} of ${h.of}: unknown party`);
    if (!pageIds.has(h.page)) problems.push(`heir ${h.heir} of ${h.of}: unknown page ${h.page}`);
  }
  for (const i of f.identity) {
    if (!partyIds.has(i.a) || !partyIds.has(i.b) || i.a === i.b) {
      problems.push(`identity ${i.a} / ${i.b}: unknown or same party`);
    }
  }
  const s = f.proposed_sale;
  if (s) {
    if (!partyIds.has(s.seller)) problems.push("proposed_sale: unknown seller");
    if (!parcelIds.has(s.parcel)) problems.push("proposed_sale: unknown parcel");
    if (s.page && !pageIds.has(s.page)) problems.push(`proposed_sale: unknown page ${s.page}`);
  }
  return problems;
}

// Same as regions.parcel_label() in Python.
export function parcelLabel(region, parcelId, place) {
  return region.parcel_label.replaceAll("{parcel_id}", parcelId).replaceAll("{place}", place);
}

// Port of loader.build_graph(): build the graph from facts.json into an empty db.
// region: the parsed regions/<facts.region>.json pack.
export function loadFacts(db, facts, region) {
  const p = withDefaults(facts);
  if (region.id !== p.region) throw new Error(`Region pack ${region.id} does not match the case (${p.region}).`);
  const x = (q, params) => run(db, q, params);

  x("CREATE (:Packet {name:$name, fictional:$fictional, region:$region, rule_pack:$rule_pack, area_unit:$unit})",
    { name: p.name, fictional: p.fictional, region: p.region, rule_pack: region.rule_pack, unit: region.area_unit });
  x("UNWIND $rows AS r CREATE (:SourcePage {id:r.id, file:r.file, excerpt:r.excerpt})", { rows: p.pages });
  x("UNWIND $rows AS r CREATE (p:Party {id:r.id, name:r.name}) SET p += r.clues", { rows: p.parties });
  x(`UNWIND $rows AS r
     CREATE (:Parcel {id:r.id, parcel_id:r.parcel_id, place:r.place, area:r.area,
                      unit:$unit, label:r.label})`,
    { unit: region.area_unit,
      rows: p.parcels.map((c) => ({ ...c, label: parcelLabel(region, c.parcel_id, c.place) })) });
  x(`UNWIND $rows AS r
     MATCH (c:Parcel {id:r.id}) MATCH (p:Parcel {id:r.parent})
     CREATE (p)-[:SUBDIVIDED_INTO]->(c)`, { rows: p.parcels.filter((c) => c.parent) });
  x(`UNWIND $rows AS r
     MATCH (c:Parcel {id:r.id}) MATCH (s:SourcePage {id:r.page})
     CREATE (c)-[:CITED_IN]->(s)`, { rows: p.parcels.filter((c) => c.page) });

  const deeds = p.deeds;
  x(`UNWIND $rows AS r
     CREATE (d:Deed {id:r.id, type:r.type, doc_no:r.doc_no, date:date(r.date),
                     area:r.area})
     WITH d, r
     MATCH (s:SourcePage {id:r.page})
     CREATE (d)-[:CITED_IN]->(s)`, { rows: deeds });
  x(`UNWIND $rows AS r UNWIND r.grantors AS g
     MATCH (d:Deed {id:r.id}) MATCH (p:Party {id:g})
     CREATE (p)-[:GRANTOR]->(d)`, { rows: deeds });
  x(`UNWIND $rows AS r UNWIND r.grantees AS g
     MATCH (d:Deed {id:r.id}) MATCH (p:Party {id:g})
     CREATE (d)-[:GRANTEE]->(p)`, { rows: deeds });
  x(`UNWIND $rows AS r
     MATCH (d:Deed {id:r.id}) MATCH (c:Parcel {id:r.parcel})
     CREATE (d)-[:CONVEYS {area:r.area}]->(c)`, { rows: deeds.filter((d) => d.parcel) });
  for (const [field, rel] of [["under_poa", "EXECUTED_UNDER"], ["revokes", "REVOKES"], ["releases", "RELEASES"]]) {
    x(`UNWIND $rows AS r
       MATCH (d:Deed {id:r.id}) MATCH (t:Deed {id:r.${field}})
       CREATE (d)-[:${rel}]->(t)`, { rows: deeds.filter((d) => d[field]) });
  }

  x(`UNWIND $rows AS r
     MATCH (p:Party {id:r.party}) MATCH (s:SourcePage {id:r.page})
     CREATE (p)-[:DIED_ON]->(e:Event {id:'death:' + r.party, type:'Death', date:date(r.date)})-[:CITED_IN]->(s)`, { rows: p.deaths });
  x(`UNWIND $rows AS r
     MATCH (h:Party {id:r.heir}) MATCH (o:Party {id:r.of}) MATCH (s:SourcePage {id:r.page})
     CREATE (h)-[:HEIR_OF {page:r.page}]->(o)`, { rows: p.heirs });
  if (p.proposed_sale) {
    x(`MATCH (p:Party {id:$seller}) MATCH (c:Parcel {id:$parcel})
       CREATE (o:Offer {id:'offer', note:'sale being checked'}), (o)-[:SELLER]->(p), (o)-[:OF]->(c)`,
      { seller: p.proposed_sale.seller, parcel: p.proposed_sale.parcel });
    if (p.proposed_sale.page) {
      x("MATCH (o:Offer) MATCH (s:SourcePage {id:$page}) CREATE (o)-[:CITED_IN]->(s)",
        { page: p.proposed_sale.page });
    }
  }

  for (const [same, rel] of [[true, "SAME_AS"], [false, "NOT_SAME"]]) {
    x(`UNWIND $rows AS r
       MATCH (a:Party {id:r.a}) MATCH (b:Party {id:r.b})
       CREATE (a)-[:${rel} {note:r.note}]->(b)`, { rows: p.identity.filter((i) => i.same === same) });
  }

  x("CREATE FULLTEXT INDEX party_name IF NOT EXISTS FOR (n:Party) ON EACH [n.name]");
  x("CREATE FULLTEXT INDEX parcel_label IF NOT EXISTS FOR (n:Parcel) ON EACH [n.label]");
}

// ---- Same-person matcher: port of plottwist/matching.py (see its docstring) ----
export const NAME_MIN = 0.75;

// The candidate search on Relate's full-text index ("Gowramma~" also finds "Gauramma").
// Exported so the demo can show the exact query.
export const PARTY_SEARCH =
  "MATCH (n:Party) SEARCH n IN (FULLTEXT INDEX party_name FOR $q LIMIT 10) SCORE AS score " +
  "WHERE n.id <> $id RETURN n.id AS id";

const SHARED_PLOTS = `
MATCH (a:Party {id:$a})-[:GRANTOR|GRANTEE]-(d1:Deed)-[:CONVEYS]->(c:Parcel)<-[:CONVEYS]-(d2:Deed)-[:GRANTOR|GRANTEE]-(b:Party {id:$b})
RETURN c.id AS id, c.label AS label, collect(DISTINCT d1.id) + collect(DISTINCT d2.id) AS deeds
ORDER BY id
`;

const ANSWERED = `
MATCH (a:Party)-[:NOT_SAME]-(b:Party) RETURN a.id AS a, b.id AS b
UNION
MATCH (a:Party)-[:SAME_AS*1..]-(b:Party) WHERE a <> b RETURN a.id AS a, b.id AS b
`;

export function words(text) {
  return text.toLowerCase().match(/[a-z0-9]+/g) || [];
}

function lev(a, b) {
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur.push(Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] !== b[j - 1] ? 1 : 0)));
    }
    prev = cur;
  }
  return prev[b.length];
}

function wordSim(a, b) {
  if (a.length === 1 || b.length === 1) return a[0] === b[0] ? 0.9 : 0.0;
  return 1 - lev(a, b) / Math.max(a.length, b.length);
}

export function nameSim(a, b) {
  const wa = words(a), wb = words(b);
  if (!wa.length || !wb.length || wordSim(wa[0], wb[0]) < NAME_MIN) return 0.0;
  const [short, long] = wa.length <= wb.length ? [wa, wb] : [wb, wa];
  let total = 0;
  for (const w of short) total += Math.max(...long.map((x) => wordSim(w, x)));
  return total / short.length;
}

export function compareClue(clue, a, b) {
  const va = (a[clue.key] || "").trim(), vb = (b[clue.key] || "").trim();
  if (!va || !vb) return null;
  const how = clue.compare || "same";
  let agree;
  if (how === "initial") {
    const x = words(va), y = words(vb);
    agree = x.length > 0 && y.length > 0 && x[0][0] === y[0][0];
  } else if (how === "overlap") {
    agree = words(va).some((x) => words(vb).some((y) => wordSim(x, y) >= NAME_MIN));
  } else {
    agree = nameSim(va, vb) >= NAME_MIN;
  }
  if (agree) return "same";
  return clue.conflict ? "conflict" : null;
}

const pct = (x) => Math.floor(x * 100 + 0.5);

function fuzzyQuery(name) {
  const w = words(name).filter((x) => x.length > 2);
  return w.length ? w.map((x) => `${x}~`).join(" OR ") : name;
}

const pairKey = (a, b) => [a, b].sort().join("|");

export function suggestMatches(db, region) {
  const people = new Map(run(db, "MATCH (p:Party) RETURN p.id AS id, properties(p) AS p ORDER BY id")
    .map((r) => [r.id, r.p]));
  const answered = new Set(run(db, ANSWERED).map((r) => pairKey(r.a, r.b)));
  const seen = new Set(), out = [];
  for (const [pid, p] of people) {
    for (const hit of run(db, PARTY_SEARCH, { q: fuzzyQuery(p.name), id: pid })) {
      const other = people.get(hit.id);
      const key = pairKey(pid, other.id);
      if (seen.has(key) || answered.has(key)) continue;
      seen.add(key);
      const [a, b] = [p, other].sort((x, y) => (x.id < y.id ? -1 : x.id > y.id ? 1 : 0));
      const sim = nameSim(a.name, b.name);
      if (sim < NAME_MIN) continue;
      const verdicts = region.name_clues.map((c) => [c, compareClue(c, a, b)]);
      if (verdicts.some(([, v]) => v === "conflict")) continue;
      const reasons = [`Names are alike: '${a.name}' and '${b.name}' (${pct(sim)}% similar)`];
      let evidence = 0;
      for (const [c, v] of verdicts) {
        if (v === "same" && (c.evidence ?? true)) {
          evidence += 1;
          reasons.push(`Same ${c.label.toLowerCase()}: ${a[c.key]}` + (b[c.key] !== a[c.key] ? ` / ${b[c.key]}` : ""));
        }
      }
      const plots = run(db, SHARED_PLOTS, { a: a.id, b: b.id });
      for (const plot of plots) {
        evidence += 1;
        reasons.push(`Both names are on the papers for ${plot.label}`);
      }
      if (evidence === 0) continue;
      out.push({ a: a.id, b: b.id, score: pct(sim) / 100, reasons,
                 parcels: plots.map((x) => x.id),
                 deeds: [...new Set(plots.flatMap((x) => x.deeds))].sort() });
    }
  }
  out.sort((x, y) => (x.a < y.a ? -1 : x.a > y.a ? 1 : x.b < y.b ? -1 : x.b > y.b ? 1 : 0));
  // Ask each pair of names once (same as matching.py): same names and clues, either order.
  const sig = (id) => { const p = people.get(id);
    return [p.name, ...region.name_clues.map((c) => String(p[c.key] ?? ""))].join("|"); };
  const shown = new Set();
  for (const m of out) { const k = [sig(m.a), sig(m.b)].sort().join("||"); m.ask = !shown.has(k); shown.add(k); }
  return out;
}

export function writeMatches(db, suggestions) {
  run(db, "MATCH ()-[m:MAYBE_SAME]->() DELETE m");
  run(db, `UNWIND $rows AS r
           MATCH (a:Party {id:r.a}) MATCH (b:Party {id:r.b})
           CREATE (a)-[:MAYBE_SAME {score:r.score, reasons:r.reasons, deeds:r.deeds,
                                    parcels:r.parcels, ask:r.ask}]->(b)`, { rows: suggestions });
}

// Port of checks.run_checks(). rules: [[fileName, cypherText], ...] in RULE_FILES order.
export function runChecks(db, rules, region) {
  writeMatches(db, suggestMatches(db, region));
  return runRules(db, rules);
}

// Runs the rule files only (the matcher has already written its MAYBE_SAME edges).
function runRules(db, rules) {
  const flags = [];
  for (const [name, text] of rules) {
    const stem = name.replace(/\.cypher$/, "");
    try {
      flags.push(...run(db, text));
    } catch (exc) { // one broken check must not hide the others
      flags.push({ rule: stem.split("_")[0], severity: "cant_check",
                   summary: `Check ${stem} failed to run: ${exc.message}`,
                   steps: [], pages: [], deeds: [], nodes: [], missing: [], question: "" });
    }
  }
  for (const f of flags) { f.pages = [...new Set(f.pages)]; f.deeds = [...new Set(f.deeds)];
    f.nodes = [...new Set(f.nodes)]; }
  const rank = (s) => SEVERITY_ORDER[s] ?? 9;
  flags.sort((a, b) => rank(a.severity) - rank(b.severity) || (a.rule < b.rule ? -1 : a.rule > b.rule ? 1 : 0));
  return flags;
}

// Same as split_scope in plottwist/checks.py: findings on the chain of the plot being checked
// decide the verdict; the rest are "elsewhere in these records".
export function splitScope(db, flags, scopeQuery) {
  const rows = run(db, scopeQuery);
  if (!rows.length) return [flags, []];
  const [deeds, parcels, people] = ["deeds", "parcels", "people"].map((k) => new Set(rows[0][k]));
  const onChain = (f) => f.deeds.some((d) => deeds.has(d)) || f.nodes.some((n) => parcels.has(n)) ||
    (!f.deeds.length && f.nodes.some((n) => people.has(n)));
  return [flags.filter(onChain), flags.filter((f) => !onChain(f))];
}

export function verdict(flags) {
  if (flags.some((f) => f.severity === "high")) return "STOP";
  if (flags.some((f) => f.severity === "medium")) return "ASK YOUR LAWYER";
  if (flags.some((f) => f.severity === "cant_check")) return "INCOMPLETE";
  return "NO PROBLEMS FOUND";
}

// Whole pipeline on a fresh in-memory db. Returns {name, fictional, verdict, flags}.
// queries: {chain, graph, coverage}, the text of plottwist/queries/*.cypher.
export function checkPacket(RelateDb, facts, region, rules, queries) {
  const db = new RelateDb();
  try {
    return checkOpen(db, facts, region, rules, queries);
  } finally {
    db.free();
  }
}

// Same as checkPacket, on a db the caller owns (the worker keeps it open for searching).
// trace: also return every query that ran, in order, split into load / match / rules.
export function checkOpen(db, facts, region, rules, queries, trace = false) {
  const started = Date.now();
  const log = trace ? { load: [], match: [], rules: [] } : null;
  try {
    tracer = log && log.load;
    loadFacts(db, facts, region);
    tracer = log && log.match;
    writeMatches(db, suggestMatches(db, region));
    tracer = log && log.rules;
    const all = runRules(db, rules);
    tracer = null;
    const [flags, elsewhere] = splitScope(db, all, queries.scope);
    const result = { name: facts.name, fictional: facts.fictional ?? true, verdict: verdict(flags), flags, elsewhere,
                     coverage: run(db, queries.coverage), chain: run(db, queries.chain), graph: run(db, queries.graph),
                     ms: Date.now() - started };
    if (log) result.trace = log;
    return result;
  } finally {
    tracer = null;
  }
}

// Search box: Relate's full-text index for whole (misspelt) words, plus plain substring
// matching for partly typed names, parcel numbers and father's/husband's names.
// Not part of any check; it only finds things to open.
export const SEARCH_QUERIES = {
  peopleFuzzy: "MATCH (n:Party) SEARCH n IN (FULLTEXT INDEX party_name FOR $fuzzy LIMIT 12) SCORE AS score " +
               "RETURN n.id AS id, n.name AS name, score",
  plotsFuzzy: "MATCH (n:Parcel) SEARCH n IN (FULLTEXT INDEX parcel_label FOR $fuzzy LIMIT 12) SCORE AS score " +
              "RETURN n.id AS id, n.label AS name, score",
  people: "MATCH (n:Party) WHERE toLower(n.name) CONTAINS $s OR toLower(coalesce(n.relative, '')) CONTAINS $s " +
          "OR toLower(coalesce(n.surnames, '')) CONTAINS $s RETURN n.id AS id, n.name AS name, 2.0 AS score LIMIT 30",
  plots: "MATCH (n:Parcel) WHERE toLower(n.label) CONTAINS $s OR toLower(n.parcel_id) STARTS WITH $s " +
         "RETURN n.id AS id, n.label AS name, 2.0 AS score LIMIT 30",
};

export function searchCase(db, text) {
  const s = text.trim().toLowerCase();
  if (!s) return [];
  const fuzzy = fuzzyQuery(s);
  const hits = new Map();
  const add = (kind, rows) => {
    for (const r of rows) {
      const key = `${kind}:${r.id}`;
      if (!hits.has(key) || hits.get(key).score < r.score) hits.set(key, { kind, ...r });
    }
  };
  add("person", run(db, SEARCH_QUERIES.people, { s }));
  add("plot", run(db, SEARCH_QUERIES.plots, { s }));
  if (fuzzy !== s) {          // fuzzy only for words of 3+ letters
    add("person", run(db, SEARCH_QUERIES.peopleFuzzy, { fuzzy }));
    add("plot", run(db, SEARCH_QUERIES.plotsFuzzy, { fuzzy }));
  }
  return [...hits.values()].sort((a, b) => b.score - a.score || a.name.localeCompare(b.name)).slice(0, 20);
}
