// Home: pick a region, then open a sample case, open the whole village, start a new case,
// reopen a saved one, or import one from a JSON file.
import { el, button, count } from "../ui.js";
import { listCases, deleteCase } from "../store.js";

const BLURB = {
  "us-impersonated-seller": "Vacant lot. Someone offers it for sale in the owner's name, but the owner died years ago.",
  "us-poa-after-death": "A son sells his mother's lot with her power of attorney, after she died.",
  "us-clean": "A simple chain with a loan taken and repaid. Nothing wrong.",
  "in-heir-and-split": "A father sells more of his plot than it has; after he dies, his son sells the rest without his sister. Both of Plot Twist's own checks fire.",
  "in-heir-missing": "An owner dies; one of the two listed heirs never signs, yet the plot is sold. (Whether the heir list itself is complete is not checked.)",
  "in-oversold-split": "A parcel is split into plots that add up to more land than it has.",
  "in-village": "A whole fictional village: 200+ documents, spelling variants, look-alike names and five hidden problems.",
  "ke-double-sale": "The same title is transferred to two different buyers.",
  "ke-unpaid-loan": "A charged parcel is sold with no discharge of the charge.",
};

// Two tabs: your own checks and the fictional samples ("mine"), and the real cases ("real"):
// fictional packets that follow the order of events in a published court case.
export async function renderHome(root, app, tab = "mine") {
  const tabs = el("nav", { class: "case-tabs home-tabs", "aria-label": "Case lists" },
    el("a", { href: "#/cases", "aria-current": tab === "mine" ? "page" : null }, "My investigations"),
    el("a", { href: "#/cases/real", "aria-current": tab === "real" ? "page" : null }, "Real cases",
      el("span", { class: "tab-count" }, String(app.samples.filter((s) => s.real).length))));
  if (tab === "real") return renderReal(root, app, tabs);
  const region = app.regions[app.homeRegion];
  const samples = app.samples.filter((s) => s.region === region.id && !s.real);
  const saved = (await listCases()).filter((c) => c.region === region.id);

  const picker = el("select", { id: "region-pick", "aria-label": "Where is the land?" },
    ...Object.values(app.regions).map((r) => el("option", { value: r.id }, r.name)));
  picker.value = region.id;
  picker.addEventListener("change", () => app.setHomeRegion(picker.value));

  const card = (s, featured) => el("li", { class: `case-card${featured ? " featured" : ""}${s.big ? " big" : ""}` },
    el("a", { href: `#/case/${encodeURIComponent(s.id)}` },
      el("span", { class: "case-name" }, s.name.replace(/ \(fictional\)$/, "")),
      el("span", { class: "case-blurb" }, BLURB[s.id] || ""),
      el("span", { class: "case-meta" }, `${count(s.documents, "document")}, ${count(s.people, "person", "people")}`)));

  const fileInput = el("input", { type: "file", accept: "application/json,.json", hidden: true });
  fileInput.addEventListener("change", async () => {
    const file = fileInput.files[0];
    fileInput.value = "";
    if (file) await app.importCase(await file.text(), file.name);
  });

  root.replaceChildren(el("div", { class: "home" }, tabs,
    el("section", { class: "home-intro" },
      el("h2", {}, "My investigations"),
      el("p", {}, "Plot Twist loads the facts from every document into a graph in your browser (Relate, " +
        "running as WebAssembly) and walks the chain link by link with fixed Cypher rules. It shows the link " +
        "that breaks, and the page it came from."),
      el("p", { class: "hint" }, "You enter the facts from the papers (or import a case as JSON); Plot Twist " +
        "does not read scans or PDFs. Region packs change the words and name clues, not the law: the same " +
        "checks run in every region."),
      el("label", { class: "region-pick" }, "Where is the land?", picker),
      el("p", { class: "hint" }, `Document names, parcel numbers (${region.terms.parcel_id}) and name clues follow ${region.name}.`)),

    el("section", {},
      el("h3", {}, "Your own checks"),
      el("div", { class: "home-actions" },
        el("a", { class: "btn primary", href: "#/new" }, "Start a property check"),
        button("Import a case (JSON)", () => fileInput.click()), fileInput),
      saved.length ? el("ul", { class: "saved" }, ...saved.map((c) => el("li", {},
        el("a", { href: `#/case/${encodeURIComponent(c.id)}` }, c.title),
        el("span", { class: "case-meta" },
          ` ${count(c.documents, "document")}, saved ${c.updated.slice(0, 16).replace("T", " ")}` + (c.source ? " (copy of a sample)" : "")),
        el("a", { class: "link-a", href: `#/new/${encodeURIComponent(c.id)}/2` }, "Edit step by step"),
        button("Delete", async () => {
          if (!confirm(`Delete "${c.title}" from this browser? This can't be undone.`)) return;
          await deleteCase(c.id);
          renderHome(root, app);
        }, { class: "link danger" })))) : el("div", { class: "empty" },
          el("p", { class: "empty-title" }, `No saved checks for ${region.name} yet.`),
          el("p", { class: "hint" }, "Start one, import a file, or open a sample below. Sample cases are saved here once you change them.")),
      el("p", { class: "hint storage-note" }, "Saved only in this browser on this device. Nothing is uploaded and nothing syncs " +
        "to other devices; clearing site data deletes it. Export a case as JSON to keep a copy.")),

    el("section", {},
      el("h3", {}, "Sample cases (fictional)"),
      samples.length
        ? el("ul", { class: "case-grid" }, ...samples.map((s, i) => card(s, i === 0 && !s.big)))
        : el("p", { class: "hint" }, "No sample cases for this region yet.")),

  ));
}

function renderReal(root, app, tabs) {
  const real = app.samples.filter((s) => s.real);
  root.replaceChildren(el("div", { class: "home" }, tabs,
    el("section", { class: "home-intro" },
      el("h2", {}, "Real cases"),
      el("p", {}, "Each case follows the order of events in a published court judgment or a US Justice " +
        "Department release. Names, plot numbers and exact dates are changed; the order of events and the " +
        "gaps between them are kept. Open one to see which check catches it."),
      el("p", { class: "hint" }, "Based on published cases. Names and details changed. This is not legal advice.")),
    el("section", {},
      el("ul", { class: "case-grid real-grid" }, ...real.map((s) => el("li", { class: "case-card" },
        el("a", { href: `#/case/${encodeURIComponent(s.id)}` },
          el("span", { class: "case-name" }, s.problem),
          el("span", { class: "case-blurb" }, s.name.replace(/ \(based on a published case\)$/, "")),
          el("span", { class: "case-meta" }, `${s.court}, ${s.year}. Should trigger ${s.expect.join(", ")}.`)),
        el("a", { class: "link-a source-link", href: s.url, target: "_blank", rel: "noopener noreferrer" },
          `Source: ${s.source}`)))))));
}
