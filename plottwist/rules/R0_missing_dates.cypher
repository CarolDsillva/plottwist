// R0: a check can't run because a date is missing
MATCH (d:Deed) WHERE d.date IS NULL
OPTIONAL MATCH (d)-[:CITED_IN]->(sp:SourcePage)
RETURN 'R0' AS rule, 'cant_check' AS severity,
  "Can't check the " + d.type + ' (' + coalesce(d.doc_no, d.id) + '): its date is missing.' AS summary,
  ['Date missing on ' + d.type + ' ' + coalesce(d.doc_no, d.id)] AS steps,
  [x IN [sp.id] WHERE x IS NOT NULL] AS pages,
  [d.id] AS deeds,
  [d.id] AS nodes,
  [] AS missing,
  'Ask for a copy that shows the registration date.' AS question
UNION ALL
// a death with no date: checks R3 (power of attorney) and R7 (heirs) can't run
MATCH (p:Party)-[:DIED_ON]->(e:Event) WHERE e.date IS NULL
OPTIONAL MATCH (e)-[:CITED_IN]->(sp:SourcePage)
RETURN 'R0' AS rule, 'cant_check' AS severity,
  "Can't check: " + p.name + "'s date of death is missing, so checks R3 and R7 could not run for them." AS summary,
  ['Death of ' + p.name + ': date missing'] AS steps,
  [x IN [sp.id] WHERE x IS NOT NULL] AS pages,
  [] AS deeds,
  [p.id, e.id] AS nodes,
  [] AS missing,
  'Ask for the death certificate that shows the date of death.' AS question
