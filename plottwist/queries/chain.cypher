// The chain of documents in date order, for drawing it: every deed, every death,
// and the sale being checked last. Items with no date come after the dated ones.
// Used by the HTML report and the browser demo (not a check: it decides nothing).
CALL {
  MATCH (d:Deed)
  OPTIONAL MATCH (d)-[:CONVEYS]->(c:Parcel)
  OPTIONAL MATCH (d)-[:CITED_IN]->(sp:SourcePage)
  OPTIONAL MATCH (d)-[:EXECUTED_UNDER]->(:Deed)<-[:GRANTOR]-(pr:Party)
  RETURN 'deed' AS kind, d.id AS id, d.type AS type, d.doc_no AS doc_no, d.date AS date,
         [(g:Party)-[:GRANTOR]->(d) | g.name] AS givers, [(d)-[:GRANTEE]->(t:Party) | t.name] AS takers,
         c.label AS parcel, pr.name AS on_behalf_of, sp.id AS page
  UNION ALL
  MATCH (p:Party)-[:DIED_ON]->(e:Event)
  OPTIONAL MATCH (e)-[:CITED_IN]->(sp:SourcePage)
  RETURN 'death' AS kind, null AS id, 'Death' AS type, null AS doc_no, e.date AS date,
         [p.name] AS givers, [] AS takers, null AS parcel, null AS on_behalf_of, sp.id AS page
  UNION ALL
  MATCH (o:Offer)-[:SELLER]->(s:Party)
  OPTIONAL MATCH (o)-[:OF]->(c:Parcel)
  OPTIONAL MATCH (o)-[:CITED_IN]->(sp:SourcePage)
  RETURN 'offer' AS kind, null AS id, 'Offer' AS type, null AS doc_no, null AS date,
         [s.name] AS givers, [] AS takers, c.label AS parcel, null AS on_behalf_of, sp.id AS page
}
RETURN kind, id, type, doc_no, toString(date) AS date, givers, takers, parcel, on_behalf_of, page
ORDER BY kind = 'offer', date IS NULL, date, id
