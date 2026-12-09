// R4: one owner sold more land out of a parcel than the parcel has.
// Each plot counts once per owner (selling the same plot twice is R2's job).
// If a sale's area is missing, report "can't check" instead of guessing.
MATCH (p:Parcel) WHERE p.extent_sqft IS NOT NULL
MATCH (s:Party)-[:GRANTOR]->(:Deed)<-[:EXECUTED_UNDER*0..1]-(sale:Deed {type:'Sale'})-[r:CONVEYS]->(x:Parcel)
MATCH (p)-[:SUBDIVIDED_INTO*0..]->(x)
OPTIONAL MATCH (sale)-[:CITED_IN]->(sp:SourcePage)
WITH p, s, x, max(coalesce(r.extent_sqft, x.extent_sqft)) AS area,
     min(sale.date) AS first_sold, collect(DISTINCT sp.id) AS sale_pages,
     collect(DISTINCT sale.id) AS sale_ids
ORDER BY first_sold
WITH p, s,
     sum(area) AS total,
     sum(CASE WHEN area IS NULL THEN 1 ELSE 0 END) AS unknown,
     count(x) AS plots,
     collect(x.label + ': ' + coalesce(toString(area), 'area missing') + ' sq ft (first sold ' + toString(first_sold) + ')') AS sold,
     collect(sale_pages) AS page_lists,
     collect(sale_ids) AS id_lists,
     collect(x.id) AS plot_ids
WHERE total > p.extent_sqft OR (unknown > 0 AND plots > 1)
OPTIONAL MATCH (p)-[:CITED_IN]->(pp:SourcePage)
WITH p, s, total, unknown, sold, page_lists, pp, plot_ids,
     reduce(acc = [], l IN page_lists | acc + l) AS flat,
     reduce(acc = [], l IN id_lists | acc + l) AS deed_ids
RETURN 'R4' AS rule,
  CASE WHEN total > p.extent_sqft THEN 'high' ELSE 'cant_check' END AS severity,
  CASE WHEN total > p.extent_sqft
    THEN s.name + ' sold ' + toString(total) + ' sq ft out of ' + p.label + ', but it has only ' + toString(p.extent_sqft) + ' sq ft.'
    ELSE "Can't check: the area of a sale out of " + p.label + ' is missing.' END AS summary,
  [p.label + ' has ' + toString(p.extent_sqft) + ' sq ft'] + sold +
    ['Total sold by ' + s.name + ': ' + toString(total) + ' sq ft'] AS steps,
  [x IN [pp.id] + flat WHERE x IS NOT NULL] AS pages,
  deed_ids AS deeds,
  [p.id, s.id] + plot_ids + deed_ids AS nodes,
  [] AS missing,
  'Ask for a survey sketch showing where each plot sold out of ' + p.label + ' lies.' AS question
