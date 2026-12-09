// R6: two names may belong to one person, spelled differently. The matcher
// (plottwist/matching.py) suggests the pair as a MAYBE_SAME edge with its reasons; this rule
// reports it so a person can confirm (SAME_AS) or reject (NOT_SAME). It never decides.
MATCH (a:Party)-[m:MAYBE_SAME]->(b:Party)
OPTIONAL MATCH (d:Deed)-[:CITED_IN]->(pg:SourcePage) WHERE d.id IN m.deeds
WITH a, b, m, collect(DISTINCT pg.id) AS pages
RETURN 'R6' AS rule, 'medium' AS severity,
  "'" + a.name + "' and '" + b.name + "' may be the same person. Confirm before relying on either name." AS summary,
  m.reasons AS steps,
  pages,
  m.deeds AS deeds,
  [a.id, b.id] + m.parcels + m.deeds AS nodes,
  [{from: a.id, to: b.id, label: 'same person?'}] AS missing,
  "Ask the seller for identity documents showing whether '" + a.name + "' and '" + b.name + "' are one person." AS question
