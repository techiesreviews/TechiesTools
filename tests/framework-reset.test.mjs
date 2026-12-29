import test from "node:test";
import assert from "node:assert/strict";
import { runClient } from "./astro-client.mjs";

test("Framework asks before giving up unreadable settings when storage is full", async t => {
  const { checkReset } = await import("./check-reset.mjs");
  const { uiStore } = await import("../src/framework/preferences/ui.ts");
  const values = new Map();
  const storage = {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: key => values.delete(key),
  };
  const reset = new EventTarget();
  const bar = Object.assign(new EventTarget(), {
    querySelector: selector => selector === "[data-framework-reset]" ? reset : null,
    querySelectorAll: () => [],
  });
  const fetchBlob = fetch;
  await runClient(t, "dashboard/FrameworkSettingsBar", {
    localStorage: storage, HTMLInputElement: class {}, HTMLElement: class {},
    document: { querySelector: () => ({ closest: () => bar }) },
    window: Object.assign(new EventTarget(), { setTimeout() {} }),
    fetch: url => String(url).startsWith("blob:") ? fetchBlob(url) : Promise.resolve({ ok: false }),
  });
  await checkReset(reset, uiStore.key, storage);
});

test("Framework Reset checks drafts, element edits and primitive values before removing any settings", async () => {
  const { frameworkResetStores } = await import("../src/framework/preferences/index.ts");
  const stores = frameworkResetStores({ elements: [] });
  assert.deepEqual(stores.flatMap(store => [store.key, store.legacyKey].filter(Boolean)).sort(), [
    "element-diffs:v1", "element-diffs:v2", "primitive-diffs:v1", "rule-drafts:v1", "rule-drafts:v2",
  ].map(name => "techies-tools:framework:" + name));
  for (const store of stores) assert.equal(store.readable('{"schemaVersion":99}'), false);
});

test("a full second backup leaves both Framework originals and the previous backup intact", async t => {
  const { resetDialog } = await import("./check-reset.mjs");
  const { requestSettingsReset } = await import("../src/shared/settings-reset.ts");
  const { uiStore } = await import("../src/framework/preferences/ui.ts");
  const { key, legacyKey } = uiStore;
  const values = new Map([[key, "bad"], [legacyKey, "old"], [key + ":backup", "earlier"]]);
  const before = new Map(values);
  const original = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  const storage = {
    getItem: name => values.get(name) ?? null,
    setItem(name, text) {
      if (name === legacyKey + ":backup") throw new DOMException("Full", "QuotaExceededError");
      values.set(name, text);
    },
    removeItem: name => values.delete(name),
  };
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: storage });
  t.after(() => original ? Object.defineProperty(globalThis, "localStorage", original) : delete globalThis.localStorage);
  const reset = new EventTarget();
  const { click, cancel, confirm, download, failed, dialog, message } = resetDialog(reset);
  const apply = t.mock.fn();
  const start = () => requestSettingsReset(reset, [uiStore], apply);
  start();
  assert.deepEqual(values, before);
  assert.deepEqual(await (await fetch(download.href)).json(), { [key]: "bad", [legacyKey]: "old" });
  click(cancel);
  assert.deepEqual(values, before);
  start();
  storage.removeItem = name => {
    if (name === legacyKey) throw new Error("Removal blocked");
    values.delete(name);
  };
  click(confirm);
  assert.deepEqual(values, before);
  assert.equal(failed(), true);
  assert.equal(apply.mock.callCount(), 0);

  values.clear();
  values.set(legacyKey, "old");
  start();
  values.set(legacyKey, JSON.stringify({ version: 1 }));
  click(confirm);
  assert.equal(download.hidden, true);
  assert.equal(confirm.textContent, "Reset anyway");
  assert.match(message.textContent, /new settings/);
  assert.equal(dialog.open, true);
  click(cancel);
  values.set(key, "bad");
  values.set(legacyKey, "old");

  // The first original already has a backup when this question opens.
  storage.removeItem = name => values.delete(name);
  values.set(key + ":backup", "bad");
  start();
  values.set(key + ":backup", "another tab's backup");
  click(confirm);
  assert.equal(dialog.open, true);
  assert.equal(values.get(key), "bad");
  assert.deepEqual(await (await fetch(download.href)).json(), { [key]: "bad", [legacyKey]: "old" });
  click(cancel);
});

test("if storage also refuses to restore an earlier removal, the original stays downloadable", async t => {
  const { resetDialog } = await import("./check-reset.mjs");
  const { requestSettingsReset } = await import("../src/shared/settings-reset.ts");
  const { watchSettingsStorage } = await import("../src/shared/settings-storage.ts");
  const { uiStore } = await import("../src/framework/preferences/ui.ts");
  const { key, legacyKey } = uiStore;
  const values = new Map([[key, "first original"], [legacyKey, "second original"]]);
  const original = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  const storage = {
    getItem: name => values.get(name) ?? null,
    setItem() { throw new DOMException("Full", "QuotaExceededError"); },
    removeItem(name) {
      if (name === legacyKey) throw new Error("Removal blocked");
      values.delete(name);
    },
  };
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: storage });
  t.after(() => original ? Object.defineProperty(globalThis, "localStorage", original) : delete globalThis.localStorage);
  const reset = new EventTarget();
  const { click, confirm, failed } = resetDialog(reset);
  let downloads;
  watchSettingsStorage(originals => { downloads = originals; });
  requestSettingsReset(reset, [uiStore], assert.fail);
  click(confirm);
  assert.equal(failed(), true);
  assert.equal(values.get(legacyKey), "second original");
  assert.equal(downloads.get(key), "first original");
});

test("a confirmed reset clears primitive values without another storage write", async () => {
  const { createFrameworkController } = await import("../src/framework/controller/index.ts");
  const { buildElementCatalog } = await import("../src/framework/catalog/index.ts");
  const catalog = buildElementCatalog({ guidance: [], treatments: [], tokens: new Map() }).data;
  const values = new Map();
  const storage = {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: key => values.delete(key),
  };
  const tab = createFrameworkController({ catalog, sourceRevision: "test", identity: { id: "demo", name: "Demo" } }, { storage });
  const radius = compilation => compilation.resolved.primitives.find(token => token.id === "variable.radius").value;
  tab.updatePrimitives({ variables: { "--radius": "5px" } }, { variables: { "--radius": "1px" } });
  assert.equal(radius(tab.current()), "5px");
  values.clear();
  let writes = 0;
  storage.setItem = storage.removeItem = () => { writes++; throw new Error("Blocked"); };
  assert.equal(radius(tab.resetFramework(true)), "1px");
  assert.equal(writes, 0);
});

test("Framework Reset downloads both theme and element originals without writing again", async t => {
  const { readFileSync, readdirSync } = await import("node:fs");
  const { parse } = await import("yaml");
  const { resetDialog } = await import("./check-reset.mjs");
  const { loadCssTree } = await import("../src/shared/css-tree.ts");
  await loadCssTree();
  const guidance = readdirSync("src/content/elements").filter(file => file.endsWith(".md")).map(file => ({
    id: file.slice(0, -3), ...parse(readFileSync("src/content/elements/" + file, "utf8").split("---")[1]),
  }));
  const reset = new EventTarget();
  const bar = Object.assign(new EventTarget(), {
    querySelector: selector => selector === "[data-framework-reset]" ? reset : null,
    querySelectorAll: () => [],
  });
  const values = new Map(), writes = [];
  const storage = {
    getItem: key => values.get(key) ?? null,
    setItem(key, value) {
      writes.push(key);
      if (this.full) throw new DOMException("Full", "QuotaExceededError");
      values.set(key, value);
    },
    removeItem(key) { writes.push(key); values.delete(key); },
  };
  const fetchBlob = fetch;
  await runClient(t, "dashboard/FrameworkSettingsBar", {
    localStorage: storage, HTMLInputElement: class {}, HTMLElement: class {},
    document: {
      querySelector: selector => selector === "[data-element-guidance]" ? { textContent: JSON.stringify(guidance) }
        : selector.startsWith("link") ? null : { closest: () => bar },
      documentElement: { dataset: {}, style: { setProperty() {}, removeProperty() {} } },
      createElement: () => ({ dataset: {} }), head: { appendChild() {}, append() {} },
    },
    window: Object.assign(new EventTarget(), { setTimeout() {}, clearTimeout() {} }),
    fetch: url => String(url).startsWith("blob:") ? fetchBlob(url) : Promise.resolve({ ok: false }),
  });
  await import("../src/framework/site-theme/browser.ts");
  await import("../src/framework/controller/browser.ts");
  window.dispatchEvent(new Event("framework-primitives:request-baseline"));
  window.dispatchEvent(new CustomEvent("framework-preview:update", { detail: { deferCompilation: true } }));
  const theme = "techies-tools:framework:site-theme:v1", elements = "techies-tools:framework:element-diffs:v2";
  values.set(theme, "bad theme");
  values.set(elements, "bad edits");
  storage.full = true;
  const { click, confirm, download } = resetDialog(reset);
  click(reset);
  assert.deepEqual(await (await fetch(download.href)).json(), { [theme]: "bad theme", [elements]: "bad edits" });
  writes.length = 0;
  click(confirm);
  assert.equal(values.has(theme), false);
  assert.equal(values.has(elements), false);
  assert.deepEqual(writes.sort(), [elements, theme]);
});
