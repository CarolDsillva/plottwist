// The Plot Twist pipeline for the browser (and for the Node parity check).
// It is a line-by-line port of plottwist/loader.py and plottwist/checks.py:
// same Cypher statements, same rule files, same R6 logic, same verdict.
// tests/test_web_parity.py fails if the two drift apart.

// Must match sorted(plottwist/rules/*.cypher); a test checks this.
export const RULE_FILES = [
  "R0_missing_dates.cypher",
  "R1_seller_never_owned.cypher",
  "R2_sold_twice.cypher",
  "R3_poa_after_death.cypher",
  "R4_oversold.cypher",
  "R5_unpaid_loan.cypher",
  "R7_heir_not_signed.cypher",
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
function run(db, query, params) {
  const env = JSON.parse(db.execute(query, params ? JSON.stringify(params) : null));
  if (env.error) throw new Error(env.error);
  return env.rows;
}

// Fill the same defaults pydantic fills in schema.py, so missing keys behave the same.
function withDefaults(f) {
  return {
    fictional: true,
    region: "in",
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
  x(`MATCH (p:Party {id:$seller}) MATCH (c:Parcel {id:$parcel})
     CREATE (o:Offer {id:'offer', note:'sale being checked'}), (o)-[:SELLER]->(p), (o)-[:OF]->(c)`,
    { seller: p.proposed_sale.seller, parcel: p.proposed_sale.parcel });
  if (p.proposed_sale.page) {
    x("MATCH (o:Offer) MATCH (s:SourcePage {id:$page}) CREATE (o)-[:CITED_IN]->(s)",
      { page: p.proposed_sale.page });
  }

  for (const [same, rel] of [[true, "SAME_AS"], [false, "NOT_SAME"]]) {
    x(`UNWIND $rows AS r
       MATCH (a:Party {id:r.a}) MATCH (b:Party {id:r.b})
       CREATE (a)-[:${rel} {note:r.note}]->(b)`, { rows: p.identity.filter((i) => i.same === same) });
  }

  x("CREATE FULLTEXT INDEX party_name IF NOT EXISTS FOR (n:Party) ON EACH [n.name]");
  x("CREATE FULLTEXT INDEX parcel_label IF NOT EXISTS FOR (n:Parcel) ON EACH [n.label]");
}

function fuzzyQuery(text) {
  const words = text.match(/[A-Za-z0-9]+/g) || [];
  return words.filter((w) => w.length > 2).map((w) => `${w}~`).join(" OR ") || text;
}

// R6's fuzzy name match: Relate's full-text index ("Lakshmamma~" also finds "Lakshmama").
// Exported so the demo can show the exact query.
export const PARTY_SEARCH =
  "MATCH (n:Party) SEARCH n IN (FULLTEXT INDEX party_name FOR $q LIMIT 5) SCORE AS score " +
  "WHERE n.id <> $id RETURN n.id AS id, n.name AS name, score";

// Port of checks.check_spelling_variants() (R6), using Relate's full-text index.
export function checkSpellingVariants(db) {
  const flags = [];
  const partyPairs = new Map();
  for (const row of run(db, "MATCH (p:Party) RETURN p.id AS id, p.name AS name")) {
    const hits = run(db, PARTY_SEARCH, { q: fuzzyQuery(row.name), id: row.id });
    for (const h of hits) partyPairs.set([row.id, h.id].sort().join("\u0000"), [row.name, h.name]);
  }
  const parcelPairs = new Map();
  for (const row of run(db, "MATCH (c:Parcel) RETURN c.id AS id, c.label AS label")) {
    const hits = run(db,
      "MATCH (n:Parcel) SEARCH n IN (FULLTEXT INDEX parcel_label FOR $q LIMIT 5) SCORE AS score " +
      "WHERE n.id <> $id RETURN n.id AS id, n.label AS label, score",
      { q: fuzzyQuery(row.label), id: row.id });
    for (const h of hits) parcelPairs.set([row.id, h.id].sort().join("\u0000"), [row.label, h.label]);
  }

  for (const pk of partyPairs.keys()) {
    for (const ck of parcelPairs.keys()) {
      const rows = run(db,
        `MATCH (x:Party)-[:GRANTOR]->(:Deed)<-[:EXECUTED_UNDER*0..1]-(s1:Deed {type:'Sale'})-[:CONVEYS]->(c1:Parcel)
         MATCH (y:Party)-[:GRANTOR]->(:Deed)<-[:EXECUTED_UNDER*0..1]-(s2:Deed {type:'Sale'})-[:CONVEYS]->(c2:Parcel)
         WHERE x.id IN $ps AND y.id IN $ps AND x <> y AND c1.id IN $cs AND c2.id IN $cs AND c1 <> c2
         OPTIONAL MATCH (s1)-[:CITED_IN]->(p1:SourcePage)
         OPTIONAL MATCH (s2)-[:CITED_IN]->(p2:SourcePage)
         MATCH (s1)-[:GRANTEE]->(b1:Party)
         MATCH (s2)-[:GRANTEE]->(b2:Party)
         RETURN x.name AS x, y.name AS y, c1.label AS c1, c2.label AS c2,
                toString(s1.date) AS d1, toString(s2.date) AS d2,
                b1.name AS b1, b2.name AS b2, p1.id AS p1, p2.id AS p2,
                s1.id AS s1, s2.id AS s2, x.id AS xid, y.id AS yid,
                c1.id AS c1id, c2.id AS c2id, b1.id AS b1id, b2.id AS b2id
         ORDER BY d1 LIMIT 1`,
        { ps: pk.split("\u0000"), cs: ck.split("\u0000") });
      if (rows.length) {
        const r = rows[0];
        flags.push({
          rule: "R6", severity: "high",
          summary: `'${r.x}' and '${r.y}' may be the same person, and '${r.c1}' and ` +
                   `'${r.c2}' may be the same land. If so, it was sold twice: to ${r.b1} ` +
                   `on ${r.d1} and to ${r.b2} on ${r.d2}.`,
          steps: [`${r.x} sold ${r.c1} to ${r.b1} (${r.d1})`,
                  `Similar spelling: ${r.y} / ${r.c2}`,
                  `${r.y} side sold ${r.c2} to ${r.b2} (${r.d2})`],
          pages: [r.p1, r.p2].filter(Boolean),
          deeds: [r.s1, r.s2],
          nodes: [r.xid, r.s1, r.b1id, r.c1id, r.yid, r.s2, r.b2id, r.c2id],
          missing: [{ from: r.xid, to: r.yid, label: "same person?" },
                    { from: r.c1id, to: r.c2id, label: "same land?" }],
          question: "Ask whether these are the same person and the same survey number, and who holds each sale deed.",
        });
        return flags;
      }
    }
  }
  for (const [key, [na, nb]] of partyPairs) {
    const [pa, pb] = key.split(" ");
    flags.push({ rule: "R6", severity: "medium",
                 summary: `'${na}' and '${nb}' are spelled similarly and may be the same person.`,
                 steps: [na, nb], pages: [], deeds: [], nodes: [pa, pb],
                 missing: [{ from: pa, to: pb, label: "same person?" }],
                 question: "Ask whether these names refer to the same person." });
  }
  return flags;
}

// Port of checks.run_checks(). rules: [[fileName, cypherText], ...] in RULE_FILES order.
export function runChecks(db, rules) {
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
  flags.push(...checkSpellingVariants(db));
  for (const f of flags) { f.pages = [...new Set(f.pages)]; f.deeds = [...new Set(f.deeds)];
    f.nodes = [...new Set(f.nodes)]; }
  const rank = (s) => SEVERITY_ORDER[s] ?? 9;
  flags.sort((a, b) => rank(a.severity) - rank(b.severity) || (a.rule < b.rule ? -1 : a.rule > b.rule ? 1 : 0));
  return flags;
}

export function verdict(flags) {
  if (flags.some((f) => f.severity === "high")) return "STOP";
  if (flags.some((f) => f.severity === "medium")) return "ASK YOUR LAWYER";
  if (flags.some((f) => f.severity === "cant_check")) return "INCOMPLETE";
  return "NO PROBLEMS FOUND";
}

// Whole pipeline on a fresh in-memory db. Returns {name, fictional, verdict, flags}.
// chainQuery / graphQuery: the text of plottwist/queries/{chain,graph}.cypher (drawing only).
export function checkPacket(RelateDb, facts, region, rules, chainQuery, graphQuery) {
  const db = new RelateDb();
  try {
    loadFacts(db, facts, region);
    const flags = runChecks(db, rules);
    return { name: facts.name, fictional: facts.fictional ?? true, verdict: verdict(flags), flags,
             chain: run(db, chainQuery), graph: run(db, graphQuery) };
  } finally {
    db.free();
  }
}
