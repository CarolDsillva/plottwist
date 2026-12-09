// Draws the packet's Relate graph with Cytoscape and lights up one finding.
// It only draws. Which nodes light up, and which links are "missing", come from
// the Cypher rules (flag.nodes, flag.missing). Nothing here decides anything.

export const LABEL_COLOUR = {
  Party: "#7fb2e5", Deed: "#e3b55b", Parcel: "#8fd3a8",
  Event: "#b9a3e0", Offer: "#f2f5f3", SourcePage: "#6f7a75",
};

const STEP = 170;   // gap between documents on the time axis
const ROW = 210;    // gap between the people, documents and land rows

function caption(n, words) {
  const year = n.date ? n.date.slice(0, 4) : "no date";
  if (n.label === "Deed") return `${words[n.type] ?? n.type}\n${year}`;
  if (n.label === "Event") return `Died\n${year}`;
  if (n.label === "Offer") return "Sale being\nchecked";
  return n.name || n.id;
}

// Spread items along a row, keeping their order but placing them at least `gap` apart.
function spread(items, gap) {
  items.sort((a, b) => a.x - b.x);
  for (let i = 1; i < items.length; i++) {
    items[i].x = Math.max(items[i].x, items[i - 1].x + gap);
  }
}

// rows: the output of plottwist/queries/graph.cypher. Returns Cytoscape elements with
// positions set: documents on a time axis, people above them, land below, pages at the bottom.
// words: the region pack's deed_types, so a Lien shows as "Deed of trust", "Mortgage" or "Charge".
export function buildElements(rows, words = {}) {
  const nodes = rows.filter((r) => r.kind === "node");
  const edges = rows.filter((r) => r.kind === "edge");
  const pos = new Map();

  const timeline = nodes.filter((n) => n.label === "Deed" || n.label === "Event")
    .sort((a, b) => (a.date === null) - (b.date === null) ||
                    (a.date || "").localeCompare(b.date || "") || a.id.localeCompare(b.id));
  timeline.forEach((n, i) => pos.set(n.id, { x: i * STEP, y: 0 }));
  const offer = nodes.find((n) => n.label === "Offer");
  if (offer) pos.set(offer.id, { x: timeline.length * STEP + 40, y: 0 });

  // People and land sit above or below the documents they are linked to.
  const neighbours = new Map();
  for (const e of edges) {
    for (const [a, b] of [[e.source, e.target], [e.target, e.source]]) {
      if (!neighbours.has(a)) neighbours.set(a, []);
      neighbours.get(a).push(b);
    }
  }
  const placeRow = (label, y, gap) => {
    const items = nodes.filter((n) => n.label === label).map((n) => {
      const xs = (neighbours.get(n.id) || []).map((m) => pos.get(m)).filter(Boolean).map((p) => p.x);
      return { id: n.id, x: xs.length ? xs.reduce((s, v) => s + v, 0) / xs.length : 0 };
    });
    spread(items, gap);
    for (const it of items) pos.set(it.id, { x: it.x, y });
  };
  placeRow("Party", -ROW, 150);
  placeRow("Parcel", ROW, 170);
  placeRow("SourcePage", ROW * 2, 70);

  return [
    ...nodes.map((n) => ({
      group: "nodes",
      data: { id: n.id, label: n.label, caption: caption(n, words), row: n },
      position: pos.get(n.id) || { x: 0, y: 0 },
      classes: n.label === "SourcePage" ? "page" : "",
    })),
    ...edges.map((e, i) => ({
      group: "edges",
      data: { id: `e${i}`, source: e.source, target: e.target, rel: e.rel },
      classes: e.rel === "CITED_IN" ? "page" : "",
    })),
  ];
}

export const STYLE = [
  { selector: "node", style: {
    "background-color": (n) => LABEL_COLOUR[n.data("label")] || "#888",
    label: "data(caption)", "text-wrap": "wrap", "text-max-width": 110,
    "font-family": "Geist, Segoe UI, system-ui, sans-serif", "font-size": 12, color: "#dfe7e2",
    "text-valign": "bottom", "text-margin-y": 6, width: 34, height: 34,
    "border-width": 2, "border-color": "#070a09",
    "text-background-color": "#070a09", "text-background-opacity": 0.8, "text-background-padding": 2,
  } },
  { selector: "node[label = 'Deed']", style: { shape: "round-rectangle", width: 46, height: 30 } },
  { selector: "node[label = 'Parcel']", style: { shape: "round-hexagon", width: 44, height: 40 } },
  { selector: "node[label = 'Event']", style: { shape: "diamond", width: 36, height: 36 } },
  { selector: "node[label = 'Offer']", style: { shape: "star", width: 44, height: 44 } },
  { selector: "node[label = 'SourcePage']", style: { shape: "rectangle", width: 18, height: 24, "font-size": 10 } },
  { selector: "edge", style: {
    width: 1.5, "line-color": "#3d4f48", "target-arrow-color": "#3d4f48",
    "target-arrow-shape": "triangle", "arrow-scale": 0.8, "curve-style": "bezier",
    label: "data(rel)", "font-size": 9, color: "#7d8d86", "text-rotation": "autorotate",
    "text-background-color": "#070a09", "text-background-opacity": 1, "text-background-padding": 1,
  } },
  { selector: ".page", style: { display: "none" } },
  { selector: ".page.shown", style: { display: "element" } },
  { selector: "node:selected", style: { "border-color": "#9fe2c0", "border-width": 3 } },
  { selector: ".faded", style: { opacity: 0.14 } },
  { selector: "node.hit", style: { "border-color": "#ff6b5e", "border-width": 4 } },
  { selector: "edge.hit", style: {
    width: 3.5, "line-color": "#ff6b5e", "target-arrow-color": "#ff6b5e", color: "#ff6b5e" } },
  { selector: "edge.missing", style: {
    width: 3, "line-style": "dashed", "line-dash-pattern": [8, 5], "line-color": "#ff6b5e",
    "target-arrow-shape": "tee", "target-arrow-color": "#ff6b5e",
    label: "data(rel)", color: "#ff6b5e", "font-size": 12, "font-weight": 700,
    // arc away from the straight line, so it never hides the solid edges or the nodes it joins
    "curve-style": "unbundled-bezier", "control-point-distances": (e) => {
      // bow out in proportion to length, so a long arc clears the documents in between
      const a = e.source().position(), b = e.target().position();
      return [-Math.max(70, 0.4 * Math.hypot(a.x - b.x, a.y - b.y))];
    }, "control-point-weights": [0.5],
    "text-rotation": "none", "text-background-color": "#1a0c0b", "text-background-opacity": 1,
    "text-background-padding": 3, "text-border-color": "#ff6b5e", "text-border-width": 1,
    "text-border-opacity": 1,
  } },
  { selector: "node.ghost", style: {
    "background-opacity": 0, "border-style": "dashed", "border-color": "#ff6b5e", "border-width": 2,
    shape: "round-rectangle", width: 46, height: 30, color: "#ff6b5e",
    label: "data(caption)", "font-size": 11, "text-valign": "bottom", "text-margin-y": 4,
    "text-wrap": "wrap",
  } },
];

export function showPages(cy, on) {
  cy.elements(".page")[on ? "addClass" : "removeClass"]("shown");
}

export function clearHighlight(cy) {
  cy.batch(() => {
    cy.remove(".missing, .ghost");
    cy.elements().removeClass("faded hit");
  });
}

// Light up one finding: its nodes, the stored edges between them, and its missing links.
// Returns the lit nodes, so the caller can zoom to them.
export function highlight(cy, flag) {
  clearHighlight(cy);
  const ids = new Set(flag.nodes);
  cy.batch(() => {
    cy.elements().addClass("faded");
    const lit = cy.nodes().filter((n) => ids.has(n.id()));
    lit.union(lit.edgesWith(lit).filter((e) => !e.hasClass("page"))).removeClass("faded").addClass("hit");
    flag.missing.forEach((m, i) => {
      let target = m.to;
      if (!target) { // nothing in the packet to point at, so draw a placeholder
        const from = cy.getElementById(m.from).position();
        target = `ghost${i}`;
        cy.add({ group: "nodes", data: { id: target, caption: "not in\npacket" }, classes: "ghost",
                 position: { x: from.x, y: from.y + 140 } }); // halfway to the land row: no node lives there
      }
      cy.add({ group: "edges", classes: "missing",
               data: { id: `missing${i}`, source: m.from, target, rel: m.label } });
    });
  });
  return cy.nodes().filter((n) => ids.has(n.id()) || n.hasClass("ghost"));
}
