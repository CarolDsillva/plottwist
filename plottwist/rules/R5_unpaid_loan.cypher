// R5: land was sold while a mortgage on it had no discharge
MATCH (m:Deed {type:'Mortgage'})-[:CONVEYS]->(c:Parcel)<-[:CONVEYS]-(sale:Deed {type:'Sale'})
WHERE sale.date > m.date
OPTIONAL MATCH (dis:Deed {type:'Discharge'})-[:DISCHARGES]->(m)
WITH m, c, sale, dis
WHERE dis IS NULL OR dis.date > sale.date
MATCH (lender:Party)<-[:GRANTEE]-(m)
OPTIONAL MATCH (m)-[:CITED_IN]->(mp:SourcePage)
OPTIONAL MATCH (sale)-[:CITED_IN]->(sp:SourcePage)
RETURN 'R5' AS rule, 'medium' AS severity,
  c.label + ' was mortgaged to ' + lender.name + ' on ' + toString(m.date) + ', and no document shows the loan was repaid before the sale on ' + toString(sale.date) + '.' AS summary,
  ['Mortgaged to ' + lender.name + ' (' + toString(m.date) + ')', 'No discharge document', 'Sold (' + toString(sale.date) + ')'] AS steps,
  [x IN [mp.id, sp.id] WHERE x IS NOT NULL] AS pages,
  [m.id, sale.id] AS deeds,
  [lender.id, m.id, c.id, sale.id] AS nodes,
  // to: null = there is no discharge document to point at
  [{from: m.id, to: null, label: 'no discharge document'}] AS missing,
  "Ask for the bank's loan discharge letter." AS question
