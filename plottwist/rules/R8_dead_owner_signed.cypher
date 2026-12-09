// R8: a transfer (or the sale being checked) is in the name of someone already dead.
// Typical of seller impersonation: vacant land whose real owner has died is "sold" by
// someone claiming to be them. Signing under a power of attorney is R3's job, so skipped here.
CALL {
  MATCH (p:Party)-[:GRANTOR]->(d:Deed)-[:CONVEYS]->(c:Parcel), (p)-[:DIED_ON]->(death:Event)
  WHERE d.type IN ['Sale','Gift','Release'] AND NOT (d)-[:EXECUTED_UNDER]->(:Deed)
    AND d.date IS NOT NULL AND death.date IS NOT NULL AND d.date > death.date
  RETURN p.id AS pid, p.name AS who, death.id AS death_id, toString(death.date) AS died,
         d.id AS doc, toString(d.date) AS signed, c.id AS cid, c.label AS land, [d.id] AS deeds
  UNION ALL
  MATCH (o:Offer)-[:SELLER]->(p:Party)-[:DIED_ON]->(death:Event), (o)-[:OF]->(c:Parcel)
  WHERE death.date IS NOT NULL
  RETURN p.id AS pid, p.name AS who, death.id AS death_id, toString(death.date) AS died,
         o.id AS doc, null AS signed, c.id AS cid, c.label AS land,
         // the document that made the dead person the owner
         [(p)<-[:GRANTEE]-(got:Deed)-[:CONVEYS]->(c) | got.id] AS deeds
}
OPTIONAL MATCH (:Event {id: death_id})-[:CITED_IN]->(dp:SourcePage)
OPTIONAL MATCH (signed_doc {id: doc})-[:CITED_IN]->(sp:SourcePage)
RETURN 'R8' AS rule, 'high' AS severity,
  CASE WHEN signed IS NULL
    THEN who + ' is named as the seller of ' + land + ', but ' + who + ' died on ' + died + '.'
    ELSE land + ' was transferred in the name of ' + who + ' on ' + signed + ', but ' + who + ' died on ' + died + '.'
  END AS summary,
  [who + ' died (' + died + ')',
   CASE WHEN signed IS NULL THEN 'The sale you are checking names ' + who + ' as the seller'
        ELSE 'A transfer was signed in their name (' + signed + ')' END,
   'A dead person cannot sign: someone may be pretending to be the owner'] AS steps,
  [x IN [dp.id, sp.id] WHERE x IS NOT NULL] AS pages,
  deeds,
  [pid, death_id, doc, cid] AS nodes,
  [{from: death_id, to: doc, label: 'signed after death'}] AS missing,
  'Ask to meet the seller with photo ID, and check the death record and who now holds the estate.' AS question
