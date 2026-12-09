// Saves cases in this browser, so a refresh never loses work.
// Uses the Origin Private File System (one JSON file per case). If the browser has no OPFS
// (or blocks it, e.g. some private windows), falls back to localStorage. Nothing leaves the device.
//
// A saved case: {id, title, region, source, facts, pageText, updated}
//   source:   the sample packet it was copied from (null for a case typed in by hand)
//   facts:    the same shape as packets/<name>/facts.json (the CLI reads an export directly)
//   pageText: {pageId: text} so source pages open offline and travel with an export

const DIR = "plottwist-cases";
const LS = "plottwist-case:";
const LAST = "plottwist-last-case";

async function folder() {
  if (!navigator.storage?.getDirectory) throw new Error("no OPFS");
  const root = await navigator.storage.getDirectory();
  return root.getDirectoryHandle(DIR, { create: true });
}

const fileName = (id) => `${encodeURIComponent(id)}.json`;

export async function saveCase(c) {
  const text = JSON.stringify({ ...c, updated: new Date().toISOString() });
  try {
    const fh = await (await folder()).getFileHandle(fileName(c.id), { create: true });
    const w = await fh.createWritable();
    await w.write(text);
    await w.close();
  } catch {
    localStorage.setItem(LS + c.id, text);
  }
  localStorage.setItem(LAST, c.id);
}

export async function loadCase(id) {
  try {
    const fh = await (await folder()).getFileHandle(fileName(id));
    return JSON.parse(await (await fh.getFile()).text());
  } catch {
    const text = localStorage.getItem(LS + id);
    return text ? JSON.parse(text) : null;
  }
}

export async function listCases() {
  const out = new Map();
  try {
    for await (const [name, handle] of (await folder()).entries()) {
      if (handle.kind !== "file" || !name.endsWith(".json")) continue;
      try {
        const c = JSON.parse(await (await handle.getFile()).text());
        out.set(c.id, c);
      } catch { /* a half-written file: skip it */ }
    }
  } catch { /* no OPFS */ }
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (key.startsWith(LS)) {
      const c = JSON.parse(localStorage.getItem(key));
      if (!out.has(c.id)) out.set(c.id, c);
    }
  }
  return [...out.values()]
    .map(({ id, title, region, source, updated, facts }) =>
      ({ id, title, region, source, updated, documents: facts.deeds.length }))
    .sort((a, b) => b.updated.localeCompare(a.updated));
}

export async function deleteCase(id) {
  try { await (await folder()).removeEntry(fileName(id)); } catch { /* not there */ }
  localStorage.removeItem(LS + id);
  if (localStorage.getItem(LAST) === id) localStorage.removeItem(LAST);
}

export const lastCaseId = () => localStorage.getItem(LAST);
