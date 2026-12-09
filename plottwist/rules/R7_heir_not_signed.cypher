// R7: an owner died still holding the land, the land then moved on (a later sale, or the sale
// being checked), and one of their heirs never signed it away
MATCH (o:Party)-[:DIED_ON]->(death:Event)
MATCH (o)<-[:GRANTEE]-(acq:Deed)-[:CONVEYS]->(c:Parcel)
WHERE acq.type IN ['Sale','Gift','Partition','Release','Inheritance'] AND acq.date < death.date
OPTIONAL MATCH (o)-[:GRANTOR]->(own:Deed)-[:CONVEYS]->(c)
  WHERE own.type IN ['Sale','Gift','Partition','Release'] AND own.date < death.date
WITH o, death, c, count(own) AS sold_while_alive
WHERE sold_while_alive = 0
  AND size([(later:Deed {type:'Sale'})-[:CONVEYS]->(c) WHERE later.date > death.date | later])
    + size([(offer:Offer)-[:OF]->(c) | offer]) > 0
MATCH (h:Party)-[hr:HEIR_OF]->(o)
OPTIONAL MATCH (h)-[:GRANTOR]->(sig:Deed)-[:CONVEYS]->(c)
  WHERE sig.type IN ['Sale','Release','Gift','Partition'] AND sig.date > death.date
WITH o, death, c, h, hr, count(sig) AS signed
WHERE signed = 0
OPTIONAL MATCH (death)-[:CITED_IN]->(dp:SourcePage)
MATCH (fp:SourcePage {id: hr.page})
RETURN 'R7' AS rule, 'high' AS severity,
  h.name + ' is a legal heir of ' + o.name + ' (died ' + toString(death.date) + '), but never signed away their share of ' + c.label + '.' AS summary,
  [o.name + ' owned ' + c.label, o.name + ' died (' + toString(death.date) + ')',
   h.name + ' became a legal heir', 'No document signed by ' + h.name] AS steps,
  [x IN [dp.id, fp.id] WHERE x IS NOT NULL] AS pages,
  // the later sales of the land that the heir never signed
  [(later:Deed {type:'Sale'})-[:CONVEYS]->(c) WHERE later.date > death.date | later.id] AS deeds,
  [o.id, death.id, h.id, c.id] + [(later:Deed {type:'Sale'})-[:CONVEYS]->(c) WHERE later.date > death.date | later.id] AS nodes,
  [{from: h.id, to: c.id, label: 'never signed'}] AS missing,
  'Ask for a release or transfer signed by ' + h.name + '.' AS question
