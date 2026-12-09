// What the papers cover. One row per kind of evidence, with a status:
//   supplied      the papers include it
//   partial       some of it is there, with named gaps
//   not_supplied  none of it is there; the checks that need it can't see it
//   not_needed    nothing in the papers calls for it
// It decides nothing and never changes the verdict. It says what the checks could and
// could not see, so "no problems found" is never read as "nothing is missing".
CALL {
  OPTIONAL MATCH (o:Offer)-[:SELLER]->(s:Party)
  OPTIONAL MATCH (o)-[:OF]->(c:Parcel)
  RETURN 1 AS k, 'The sale being checked' AS area,
    CASE WHEN o IS NULL THEN 'not_supplied' ELSE 'supplied' END AS status,
    CASE WHEN o IS NULL
      THEN "None entered. The checks look at the history, but not at who is selling now."
      ELSE s.name + ' is selling ' + c.label + '.' END AS detail,
    CASE WHEN o IS NULL THEN "Add the sale you are being offered, with the seller's name." ELSE '' END AS ask
  UNION ALL
  OPTIONAL MATCH (d:Deed) WHERE d.type IN ['Sale', 'Gift', 'Partition', 'Release', 'Inheritance']
  WITH count(d) AS docs, min(d.date) AS first, max(d.date) AS last
  RETURN 2 AS k, 'Ownership history' AS area,
    // There is always an oldest document: nobody can tell from the papers alone that nothing came before it.
    CASE WHEN docs = 0 THEN 'not_supplied' ELSE 'unverified' END AS status,
    CASE WHEN docs = 0 THEN 'No transfer documents.'
      ELSE toString(docs) + CASE WHEN docs = 1 THEN ' transfer document' ELSE ' transfer documents' END +
           CASE WHEN first IS NULL THEN '' WHEN first = last THEN ', dated ' + toString(first)
                ELSE ', dated ' + toString(first) + ' to ' + toString(last) END +
           '. Nothing older was supplied, so ownership before the first one is not checked.'
      END AS detail,
    'Ask for older documents that show how the first owner here got the land.' AS ask
  UNION ALL
  OPTIONAL MATCH (:Party)-[:DIED_ON]->(e:Event)
  WITH count(e) AS deaths, sum(CASE WHEN e IS NOT NULL AND e.date IS NULL THEN 1 ELSE 0 END) AS undated
  RETURN 3 AS k, 'Death records' AS area,
    CASE WHEN deaths = 0 THEN 'not_supplied' WHEN undated > 0 THEN 'partial' ELSE 'supplied' END AS status,
    CASE WHEN deaths = 0
      THEN "None supplied. Plot Twist can't tell whether anyone named here has died: the checks for a dead owner (R3, R7, R8) only see deaths that are entered."
      ELSE toString(deaths) + CASE WHEN deaths = 1 THEN ' death record' ELSE ' death records' END +
           CASE WHEN undated > 0 THEN ', ' + toString(undated) + ' without a date' ELSE '' END + '.' END AS detail,
    'For every earlier owner who may have died, ask for the death record.' AS ask
  UNION ALL
  // Heirs matter for owners who died: people who received land, or the person selling now.
  OPTIONAL MATCH (o:Party)-[:DIED_ON]->(:Event)
  OPTIONAL MATCH (o)<-[:GRANTEE]-(got:Deed)
  OPTIONAL MATCH (o)<-[:SELLER]-(offer:Offer)
  WITH o, count(got) + count(offer) AS held
  WITH o WHERE o IS NOT NULL AND held > 0
  OPTIONAL MATCH (h:Party)-[:HEIR_OF]->(o)
  WITH o, count(h) AS heirs
  WITH count(o) AS dead_owners, sum(heirs) AS listed,
       [x IN collect(CASE WHEN heirs = 0 THEN o.name END) WHERE x IS NOT NULL] AS none_for
  RETURN 4 AS k, 'Heirs' AS area,
    CASE WHEN dead_owners = 0 THEN 'not_needed'
         WHEN size(none_for) > 0 THEN 'partial' ELSE 'unverified' END AS status,
    CASE WHEN dead_owners = 0
      THEN 'No owner here has a recorded death, so no heirs were needed (as far as the death records go).'
      WHEN size(none_for) > 0
      THEN 'No heirs entered for ' + reduce(s = '', n IN none_for | s + CASE WHEN s = '' THEN '' ELSE ', ' END + n) +
           '. R7 can only check heirs who are entered.'
      ELSE toString(listed) + CASE WHEN listed = 1 THEN ' heir entered.' ELSE ' heirs entered.' END + ' Plot Twist checks that each one signed, but it cannot tell whether the list names every heir.'
      END AS detail,
    CASE WHEN dead_owners = 0 THEN '' ELSE 'Ask for the official list of legal heirs of each owner who died.' END AS ask
  UNION ALL
  OPTIONAL MATCH (l:Deed {type: 'Lien'})
  OPTIONAL MATCH (r:Deed {type: 'LienRelease'})-[:RELEASES]->(l)
  WITH count(DISTINCT l) AS loans, count(DISTINCT r) AS released
  RETURN 5 AS k, 'Loans on the land' AS area,
    CASE WHEN loans = 0 THEN 'not_supplied' ELSE 'supplied' END AS status,
    CASE WHEN loans = 0
      THEN "No loan records supplied. That does not mean there are no loans: Plot Twist can't see a loan that isn't entered."
      ELSE toString(loans) + CASE WHEN loans = 1 THEN ' loan, ' ELSE ' loans, ' END + toString(released) + ' released.' END AS detail,
    'Ask for an official search of loans registered on the land.' AS ask
  UNION ALL
  OPTIONAL MATCH (d:Deed) WHERE d.date IS NULL
  WITH count(d) AS undated
  OPTIONAL MATCH (c:Parcel)-[:SUBDIVIDED_INTO]-(:Parcel) WHERE c.area IS NULL
  WITH undated, count(DISTINCT c) AS no_area
  RETURN 6 AS k, 'Dates and areas' AS area,
    CASE WHEN undated + no_area = 0 THEN 'supplied' ELSE 'partial' END AS status,
    CASE WHEN undated + no_area = 0 THEN 'Every document has a date, and every divided parcel has an area.'
      ELSE toString(undated) + CASE WHEN undated = 1 THEN ' document' ELSE ' documents' END + ' without a date, ' +
           toString(no_area) + CASE WHEN no_area = 1 THEN ' divided parcel' ELSE ' divided parcels' END + ' without an area.'
      END AS detail,
    CASE WHEN undated + no_area = 0 THEN '' ELSE 'Ask for copies that show the missing dates and areas.' END AS ask
  UNION ALL
  // Documents, deaths and heirs must cite a page to be entered; parcels and the sale may not.
  OPTIONAL MATCH (x) WHERE x:Parcel OR x:Offer
  OPTIONAL MATCH (x)-[:CITED_IN]->(sp:SourcePage)
  WITH x, count(sp) AS cited
  WITH sum(CASE WHEN x IS NOT NULL AND cited = 0 THEN 1 ELSE 0 END) AS uncited
  RETURN 7 AS k, 'Source pages' AS area,
    CASE WHEN uncited = 0 THEN 'supplied' ELSE 'partial' END AS status,
    CASE WHEN uncited = 0 THEN 'Every fact points at the page it came from.'
      ELSE toString(uncited) + CASE WHEN uncited = 1 THEN ' parcel or sale record points' ELSE ' parcel or sale records point' END +
           ' at no page.' END AS detail,
    CASE WHEN uncited = 0 THEN '' ELSE 'Add the page each one comes from.' END AS ask
}
RETURN area, status, detail, ask
ORDER BY k
