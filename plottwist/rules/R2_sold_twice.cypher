// R2: the same owner sold the same land more than once
MATCH (s:Party)-[:GRANTOR]->(:Deed)<-[:EXECUTED_UNDER*0..1]-(a:Deed {type:'Sale'})-[:CONVEYS]->(c:Parcel)
MATCH (s)-[:GRANTOR]->(:Deed)<-[:EXECUTED_UNDER*0..1]-(b:Deed {type:'Sale'})-[:CONVEYS]->(c)
WHERE a.date < b.date AND a <> b
  // fine if they got it back in between (bought it again, inherited it, were gifted it)
  AND size([(s)<-[:GRANTEE]-(back:Deed)-[:CONVEYS]->(c)
            WHERE back.date > a.date AND back.date < b.date | back]) = 0
OPTIONAL MATCH (a)-[:CITED_IN]->(ap:SourcePage)
OPTIONAL MATCH (b)-[:CITED_IN]->(bp:SourcePage)
RETURN DISTINCT 'R2' AS rule, 'high' AS severity,
  s.name + ' sold ' + c.label + ' twice: on ' + toString(a.date) + ' and again on ' + toString(b.date) + '.' AS summary,
  ['First sale (' + toString(a.date) + ')', 'Second sale of the same land (' + toString(b.date) + ')'] AS steps,
  [x IN [ap.id, bp.id] WHERE x IS NOT NULL] AS pages,
  [a.id, b.id] AS deeds,
  [s.id, a.id, b.id, c.id] AS nodes,
  [] AS missing,
  'Ask who holds the first transfer document, and why the land was sold again.' AS question
