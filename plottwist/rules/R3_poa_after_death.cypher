// R3: a power of attorney was used after the owner died or cancelled it
MATCH (pr:Party)-[:GRANTOR]->(gpa:Deed {type:'GPA'})<-[:EXECUTED_UNDER]-(sale:Deed)
MATCH (agent:Party)-[:GRANTOR]->(sale)
OPTIONAL MATCH (pr)-[:DIED_ON]->(death:Event)
OPTIONAL MATCH (rev:Deed {type:'Revocation'})-[:REVOKES]->(gpa)
WITH pr, gpa, sale, agent, death, rev
WHERE (death.date IS NOT NULL AND sale.date >= death.date)
   OR (rev.date IS NOT NULL AND sale.date >= rev.date)
OPTIONAL MATCH (gpa)-[:CITED_IN]->(gp:SourcePage)
OPTIONAL MATCH (death)-[:CITED_IN]->(dp:SourcePage)
OPTIONAL MATCH (rev)-[:CITED_IN]->(rp:SourcePage)
OPTIONAL MATCH (sale)-[:CITED_IN]->(sp:SourcePage)
RETURN 'R3' AS rule, 'high' AS severity,
  agent.name + ' sold this land on ' + toString(sale.date) + ' using a power of attorney from ' + pr.name +
  CASE WHEN death.date IS NOT NULL AND sale.date >= death.date
       THEN ', who had died on ' + toString(death.date)
       ELSE ', who had cancelled it on ' + toString(rev.date) END + '. The power ended then, so this sale may be invalid.' AS summary,
  [pr.name + ' gave a power of attorney to ' + agent.name + ' (' + toString(gpa.date) + ')',
   CASE WHEN death.date IS NOT NULL THEN pr.name + ' died (' + toString(death.date) + ')'
        ELSE pr.name + ' cancelled it (' + toString(rev.date) + ')' END,
   agent.name + ' still used it to sell (' + toString(sale.date) + ')'] AS steps,
  [x IN [gp.id, dp.id, rp.id, sp.id] WHERE x IS NOT NULL] AS pages,
  [x IN [gpa.id, rev.id, sale.id] WHERE x IS NOT NULL] AS deeds,
  [x IN [pr.id, agent.id, gpa.id, sale.id, rev.id] +
     CASE WHEN death.date IS NOT NULL AND sale.date >= death.date THEN [death.id] ELSE [] END
   WHERE x IS NOT NULL] AS nodes,
  // the power ended (death or cancellation) before it was used for this sale
  [{from: CASE WHEN death.date IS NOT NULL AND sale.date >= death.date THEN death.id ELSE rev.id END,
    to: sale.id, label: 'power had already ended'}] AS missing,
  'Ask the seller for a sale deed signed by the owner while alive, or signed by all legal heirs.' AS question
