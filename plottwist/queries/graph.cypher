// Every node and relationship in the packet, for drawing the graph. Decides nothing.
// Run/Flag nodes (the saved check results) are left out: the findings panel shows those.
CALL {
  MATCH (n)
  WHERE NOT n:Run AND NOT n:Flag AND NOT n:Packet
  RETURN 'node' AS kind, n.id AS id, labels(n)[0] AS label,
         coalesce(n.name, n.label, n.doc_no, n.type, n.note, n.id) AS name,
         n.type AS type, toString(n.date) AS date, n.survey_no AS survey_no,
         null AS source, null AS target, null AS rel
  UNION ALL
  MATCH (a)-[r]->(b)
  WHERE NOT a:Run AND NOT a:Flag AND NOT b:Flag AND NOT a:Packet
  RETURN 'edge' AS kind, null AS id, null AS label, null AS name, null AS type,
         null AS date, null AS survey_no, a.id AS source, b.id AS target, type(r) AS rel
}
RETURN kind, id, label, name, type, date, survey_no, source, target, rel
ORDER BY kind DESC, label, id, source, target, rel
