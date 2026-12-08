// R0: a check can't run because a date is missing
MATCH (d:Deed) WHERE d.date IS NULL
OPTIONAL MATCH (d)-[:CITED_IN]->(sp:SourcePage)
RETURN 'R0' AS rule, 'cant_check' AS severity,
  "Can't check the " + d.type + ' (' + coalesce(d.doc_no, d.id) + '): its date is missing.' AS summary,
  ['Date missing on ' + d.type + ' ' + coalesce(d.doc_no, d.id)] AS steps,
  [x IN [sp.id] WHERE x IS NOT NULL] AS pages,
  'Ask for a copy that shows the registration date.' AS question
