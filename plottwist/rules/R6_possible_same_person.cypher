// R6: two names may belong to one person, spelled differently. The matcher
// (plottwist/matching.py) suggests the pair as a MAYBE_SAME edge with its reasons; this rule
// reports it so a person can confirm (SAME_AS) or reject (NOT_SAME). It never decides.
// Each record lists the documents, dates and parcels it appears on, with their pages, so two
// records with the very same name can still be told apart.
MATCH (a:Party)-[m:MAYBE_SAME]->(b:Party) WHERE coalesce(m.ask, true)
WITH a, b, m,
  [(a)-[:GRANTOR|GRANTEE]-(d:Deed) | d.type + ' ' + coalesce(toString(d.date), '(no date)')
     + head([(d)-[:CONVEYS]->(c:Parcel) | ' on ' + c.label] + [''])
     + head([(d)-[:CITED_IN]->(p:SourcePage) | ', page ' + p.id] + [''])]
  + [(a)-[:DIED_ON]->(e:Event)-[:CITED_IN]->(p:SourcePage) | 'Death record ' + coalesce(toString(e.date), '(no date)') + ', page ' + p.id]
  + [(a)-[h:HEIR_OF]->(o:Party) | 'Named as a legal heir of ' + o.name + ', page ' + h.page] AS on_a,
  [(b)-[:GRANTOR|GRANTEE]-(d:Deed) | d.type + ' ' + coalesce(toString(d.date), '(no date)')
     + head([(d)-[:CONVEYS]->(c:Parcel) | ' on ' + c.label] + [''])
     + head([(d)-[:CITED_IN]->(p:SourcePage) | ', page ' + p.id] + [''])]
  + [(b)-[:DIED_ON]->(e:Event)-[:CITED_IN]->(p:SourcePage) | 'Death record ' + coalesce(toString(e.date), '(no date)') + ', page ' + p.id]
  + [(b)-[h:HEIR_OF]->(o:Party) | 'Named as a legal heir of ' + o.name + ', page ' + h.page] AS on_b,
  [(a)-[:GRANTOR|GRANTEE]-(:Deed)-[:CITED_IN]->(p:SourcePage) | p.id]
  + [(a)-[:DIED_ON]->(:Event)-[:CITED_IN]->(p:SourcePage) | p.id] + [(a)-[h:HEIR_OF]->() | h.page]
  + [(b)-[:GRANTOR|GRANTEE]-(:Deed)-[:CITED_IN]->(p:SourcePage) | p.id]
  + [(b)-[:DIED_ON]->(:Event)-[:CITED_IN]->(p:SourcePage) | p.id] + [(b)-[h:HEIR_OF]->() | h.page] AS pages
RETURN 'R6' AS rule, 'medium' AS severity,
  CASE WHEN a.name = b.name
    THEN "Two records named '" + a.name + "' may be one person or two. They differ only in the documents they appear on, listed below."
    ELSE "'" + a.name + "' and '" + b.name + "' may be the same person. Confirm before relying on either name." END AS summary,
  m.reasons + ["Record 1, '" + a.name + "', appears on:"] + [x IN on_a | '  ' + x]
            + ["Record 2, '" + b.name + "', appears on:"] + [x IN on_b | '  ' + x] AS steps,
  [p IN pages WHERE p IS NOT NULL] AS pages,
  m.deeds AS deeds,
  [a.id, b.id] + m.parcels + m.deeds AS nodes,
  [{from: a.id, to: b.id, label: 'same person?'}] AS missing,
  "Ask the seller for identity documents showing whether '" + a.name + "' and '" + b.name + "' are one person." AS question
