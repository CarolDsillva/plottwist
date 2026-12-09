// R5: land was sold while a loan secured on it (a lien) had not been repaid
MATCH (m:Deed {type:'Lien'})-[:CONVEYS]->(c:Parcel)<-[:CONVEYS]-(sale:Deed {type:'Sale'})
WHERE sale.date > m.date
OPTIONAL MATCH (dis:Deed {type:'LienRelease'})-[:RELEASES]->(m)
WITH m, c, sale, dis
WHERE dis IS NULL OR dis.date > sale.date
MATCH (lender:Party)<-[:GRANTEE]-(m)
OPTIONAL MATCH (m)-[:CITED_IN]->(mp:SourcePage)
OPTIONAL MATCH (sale)-[:CITED_IN]->(sp:SourcePage)
RETURN 'R5' AS rule, 'medium' AS severity,
  c.label + ' was pledged as security for a loan from ' + lender.name + ' on ' + toString(m.date) + ', and no document shows the loan was repaid before the sale on ' + toString(sale.date) + '.' AS summary,
  ['Pledged for a loan from ' + lender.name + ' (' + toString(m.date) + ')', 'No document shows the loan was repaid', 'Sold (' + toString(sale.date) + ')'] AS steps,
  [x IN [mp.id, sp.id] WHERE x IS NOT NULL] AS pages,
  [m.id, sale.id] AS deeds,
  [lender.id, m.id, c.id, sale.id] AS nodes,
  // to: null = there is no repayment document to point at
  [{from: m.id, to: null, label: 'no repayment document'}] AS missing,
  "Ask for the lender's written release of the loan." AS question
