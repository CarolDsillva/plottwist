// R1: someone sold land that no earlier document gave them
MATCH (s:Party)-[:GRANTOR]->(sale:Deed {type:'Sale'})-[:CONVEYS]->(c:Parcel)
WHERE NOT (sale)-[:EXECUTED_UNDER]->(:Deed)
// getting the whole parcel counts as getting each plot later carved from it.
// `who` is the seller, or a name confirmed (SAME_AS, any chain of answers) or suggested (MAYBE_SAME, reported by R6)
// to be the same person; a NOT_SAME answer keeps the names apart.
OPTIONAL MATCH (s)-[:SAME_AS*0..]-(:Party)-[:MAYBE_SAME*0..1]-(who:Party)<-[:GRANTEE]-(acq:Deed)-[:CONVEYS]->(:Parcel)-[:SUBDIVIDED_INTO*0..]->(c)
  WHERE acq.type IN ['Sale','Gift','Partition','Release','Inheritance'] AND acq.date < sale.date
OPTIONAL MATCH (s)-[:SAME_AS*0..]-(:Party)-[:MAYBE_SAME*0..1]-(:Party)-[:HEIR_OF]->(prev:Party)<-[:GRANTEE]-(pacq:Deed)-[:CONVEYS]->(:Parcel)-[:SUBDIVIDED_INTO*0..]->(c)
WITH s, sale, c, count(acq) + count(pacq) AS sources
WHERE sources = 0
// the earliest deed in the packet is the starting document, not a break
OPTIONAL MATCH (earlier:Deed)-[:CONVEYS]->(c) WHERE earlier.date < sale.date
WITH s, sale, c, count(earlier) AS earlier_deeds
WHERE earlier_deeds > 0
OPTIONAL MATCH (sale)-[:CITED_IN]->(sp:SourcePage)
OPTIONAL MATCH (c)-[:CITED_IN]->(cp:SourcePage)
RETURN 'R1' AS rule, 'high' AS severity,
  s.name + ' sold ' + c.label + ' on ' + toString(sale.date) + ', but no earlier document in the packet shows them getting it.' AS summary,
  ['No deed, gift, partition or inheritance gives ' + c.label + ' to ' + s.name,
   s.name + ' sold it anyway (' + toString(sale.date) + ')'] AS steps,
  [x IN [cp.id, sp.id] WHERE x IS NOT NULL] AS pages,
  [sale.id] AS deeds,
  [s.id, sale.id, c.id] AS nodes,
  [{from: c.id, to: s.id, label: 'no document gives it to them'}] AS missing,
  'Ask for the document that made ' + s.name + ' the owner.' AS question
