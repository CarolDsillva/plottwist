// R2: the same owner sold the same land more than once.
// A name the user confirmed is the same person (SAME_AS, any chain of answers) counts as the same owner.
MATCH (s:Party)-[:GRANTOR]->(:Deed)<-[:EXECUTED_UNDER*0..1]-(a:Deed {type:'Sale'})-[:CONVEYS]->(c:Parcel)
MATCH (s)-[:SAME_AS*0..]-(s2:Party)-[:GRANTOR]->(:Deed)<-[:EXECUTED_UNDER*0..1]-(b:Deed {type:'Sale'})-[:CONVEYS]->(c)
WHERE a.date < b.date AND a <> b
  // fine if they got it back in between (bought it again, inherited it, were gifted it)
  AND size([(s)-[:SAME_AS*0..]-(:Party)<-[:GRANTEE]-(back:Deed)-[:CONVEYS]->(c)
            WHERE back.date > a.date AND back.date < b.date | back]) = 0
OPTIONAL MATCH (a)-[:CITED_IN]->(ap:SourcePage)
OPTIONAL MATCH (b)-[:CITED_IN]->(bp:SourcePage)
RETURN DISTINCT 'R2' AS rule, 'high' AS severity,
  s.name + CASE WHEN s2 <> s THEN ' (also written ' + s2.name + ')' ELSE '' END +
    ' sold ' + c.label + ' twice: on ' + toString(a.date) + ' and again on ' + toString(b.date) + '.' AS summary,
  ['First sale (' + toString(a.date) + ')',
   'Second sale of the same land (' + toString(b.date) + ')' +
     CASE WHEN s2 <> s THEN ', signed as ' + s2.name + ', confirmed to be the same person' ELSE '' END] AS steps,
  [x IN [ap.id, bp.id] WHERE x IS NOT NULL] AS pages,
  [a.id, b.id] AS deeds,
  [x IN [s.id, s2.id, a.id, b.id, c.id] WHERE x IS NOT NULL] AS nodes,
  [] AS missing,
  'Ask who holds the first transfer document, and why the land was sold again.' AS question
