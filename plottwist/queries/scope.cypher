// The chain of the plot being checked (decides nothing by itself; checks.py and engine.js use it to
// split findings into "about this plot" and "elsewhere in these records").
//   parcels: the offered parcel, every parcel it was split from, and every parcel split from it
//   deeds:   every deed that conveys one of those parcels, and the powers of attorney they were signed under
//   people:  everyone who signed or received one of those deeds, and the seller, widened through SAME_AS
// No offer in the packet: no row, and every finding counts.
MATCH (o:Offer)-[:OF]->(c:Parcel)
MATCH (up:Parcel)-[:SUBDIVIDED_INTO*0..]->(c)
WITH o, c, collect(DISTINCT up) AS ups
MATCH (c)-[:SUBDIVIDED_INTO*0..]->(down:Parcel)
WITH o, ups, collect(DISTINCT down) AS downs
UNWIND ups + downs AS p
WITH o, collect(DISTINCT p) AS parcels
OPTIONAL MATCH (d:Deed)-[:CONVEYS]->(x:Parcel) WHERE x IN parcels
WITH o, parcels, collect(DISTINCT d) AS sales
OPTIONAL MATCH (s:Deed)-[:EXECUTED_UNDER]->(poa:Deed) WHERE s IN sales
WITH o, parcels, sales, collect(DISTINCT poa) AS poas
UNWIND sales + poas + [null] AS deed
OPTIONAL MATCH (deed)-[:GRANTOR|GRANTEE]-(who:Party)
WITH o, parcels, sales, poas, collect(DISTINCT who) AS signers
MATCH (o)-[:SELLER]->(seller:Party)
UNWIND signers + [seller] AS person
MATCH (person)-[:SAME_AS*0..]-(alias:Party)
WITH parcels, sales, poas, collect(DISTINCT alias) AS people
RETURN [p IN parcels | p.id] AS parcels,
       [d IN sales + poas | d.id] AS deeds,
       [x IN people | x.id] AS people
