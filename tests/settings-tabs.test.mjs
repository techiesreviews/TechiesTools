import test from "node:test";
import assert from "node:assert/strict";
import { runClient } from "./astro-client.mjs";
import { colorKey, mergeState, updatedSettings } from "../src/framework/preferences/ui.ts";

const defaults = {
  version: 1, controls: { type: "Inter", radius: "2" }, manual: {}, modes: {}, semantics: {},
  openAccordion: null, elements: { selectedElement: null, treatmentRule: null },
  colors: [{ name: "Primary", hex: "#2563EB" }],
};
const saved = { version: 1, controls: { type: "Mono" }, colors: [{ name: "Primary", hex: "#FF0000" }] };

test("opening a panel in an older tab keeps the saved v1 palette and type", () => {
  const diff = updatedSettings(defaults, defaults, { ...defaults, openAccordion: "type" }, saved);
  assert.deepEqual(diff, { ...saved, openAccordion: "type" });
});

test("a local edit back to defaults keeps newer controls, manual values and colour fields", () => {
  const previous = mergeState(defaults, { controls: { radius: "4" } });
  const current = { ...defaults, manual: { spacing: "8" }, colors: [{ ...defaults.colors[0], name: "Brand" }] };
  const diff = updatedSettings(defaults, previous, current, {
    ...saved, controls: { ...saved.controls, radius: "4" }, manual: { type: "15" },
  });
  assert.deepEqual(diff.controls, { type: "Mono" });
  assert.deepEqual(diff.manual, { type: "15", spacing: "8" });
  assert.equal(diff.colors[0].hex, "#FF0000");
  assert.equal(diff.colors[0].name, "Brand");
});

test("adding a colour keeps a concurrent addition and does not restore a removed row", () => {
  const extra = { name: "Extra", hex: "#123456", id: "extra" };
  const previous = { ...defaults, colors: [...defaults.colors, extra] };
  const added = { ...extra, id: "local" };
  const remote = { ...extra, id: "remote" };
  const diff = updatedSettings(defaults, previous, { ...previous, colors: [...previous.colors, added] },
    { version: 1, colors: [...defaults.colors, remote] });
  assert.deepEqual(diff.colors.map(row => row.id), ["palette-1", "remote", "local"]);
});

test("the compiled settings keep another tab's changes when a preview updates", async () => {
  const { createFrameworkController } = await import("../src/framework/controller/index.ts");
  const { buildElementCatalog } = await import("../src/framework/catalog/index.ts");
  const { loadFrameworkPreferences } = await import("../src/framework/preferences/index.ts");
  const catalog = buildElementCatalog({ guidance: [], treatments: [], tokens: new Map() }).data;
  const values = new Map();
  const storage = {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: key => values.delete(key),
  };
  const tab = () => createFrameworkController({ catalog, sourceRevision: "test", identity: { id: "demo", name: "Demo" } }, { storage });
  const a = tab(), b = tab();
  const baseline = { variables: { "--radius": "1px", "--spacing": "2px" } };
  a.updatePrimitives({ variables: { ...baseline.variables, "--radius": "5px" } }, baseline);
  b.updatePrimitives({ variables: { ...baseline.variables, "--spacing": "6px" } }, baseline);
  const savedValues = () => loadFrameworkPreferences({ storage, catalog }).primitiveDiffs;
  assert.deepEqual(savedValues(), { "variable.radius": "5px", "variable.spacing": "6px" });
  const radius = tab => tab.current().resolved.primitives.find(token => token.id === "variable.radius").value;
  assert.equal(radius(b), "1px");
  assert.match(b.validateForExport().artifacts.tokens.value.value, /--radius:\s*1px;/);

  // B changes the same scale. A's next edit only touches spacing.
  b.updatePrimitives({ variables: { "--radius": "7px", "--spacing": "6px" } }, baseline);
  a.updatePrimitives({ variables: { "--radius": "5px", "--spacing": "8px" } }, baseline);
  assert.deepEqual(savedValues(), { "variable.radius": "7px", "variable.spacing": "8px" });
  assert.equal(radius(a), "5px");
  assert.match(a.validateForExport().artifacts.tokens.value.value, /--radius:\s*5px;/);
  a.resetElement("button");
  assert.equal(radius(a), "5px");
  a.resetGroup("Actions");
  assert.equal(radius(a), "5px");
});

test("removing the middle legacy row preserves a rename of the third in another tab", () => {
  const legacy = [
    { name: "Brand", hex: "#123456" },
    { name: "Accent", hex: "#ABCDEF" },
    { name: "Paper", hex: "#FAFAFA" },
  ];
  // The settings bar assigns IDs before the user removes a row.
  const rows = legacy.map((color, i) => ({ ...color, id: colorKey(color, i) }));
  const previous = { ...defaults, colors: rows };
  const current = { ...previous, colors: [rows[0], rows[2]] };
  const saved = { version: 1, colors: [legacy[0], legacy[1], { ...legacy[2], name: "Canvas" }] };
  const diff = updatedSettings(defaults, previous, current, saved);
  assert.deepEqual(diff.colors, [
    { ...legacy[0], id: "palette-1" },
    { ...legacy[2], id: "palette-3", name: "Canvas" },
  ]);
});

test("returning a v1 colour to its default clears the palette difference", () => {
  const initial = { ...defaults, colors: [{ id: "palette-1", ...defaults.colors[0] }] };
  const previous = { ...initial, colors: [{ id: "palette-1", ...saved.colors[0] }] };
  const diff = updatedSettings(initial, previous, initial, saved);
  assert.equal(diff.colors, undefined);
});

test("if both tabs remove different rows, keep the last row visible in this tab", () => {
  const first = { id: "palette-1", ...defaults.colors[0] };
  const last = { id: "palette-2", name: "Accent", hex: "#123456" };
  const before = { ...defaults, colors: [first, last] };
  const diff = updatedSettings(defaults, before, { ...before, colors: [last] }, { version: 1, colors: [first] });
  assert.deepEqual(mergeState(defaults, diff).colors, [last]);
});

test("Add color gives each tab a distinct row ID when randomUUID is unavailable", async () => {
  const { newColorId } = await import("../src/framework/preferences/ui.ts");
  const source = { getRandomValues: values => crypto.getRandomValues(values) };
  const id = newColorId(source);
  const otherId = newColorId(source);
  assert.ok(id && otherId);
  assert.notEqual(id, otherId);
  assert.equal(newColorId({ randomUUID: () => "sample-id" }), "sample-id");
});

test("Framework reset returns Preview and export to baseline only after saved values clear", async () => {
  const { createFrameworkController } = await import("../src/framework/controller/index.ts");
  const { buildElementCatalog } = await import("../src/framework/catalog/index.ts");
  const catalog = buildElementCatalog({ guidance: [], treatments: [], tokens: new Map() }).data;
  const values = new Map();
  const storage = {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem(key) {
      if (this.blocked && key.includes("primitive-diffs")) throw new Error("Removal blocked");
      values.delete(key);
    },
  };
  const tab = createFrameworkController({ catalog, sourceRevision: "test", identity: { id: "demo", name: "Demo" } }, { storage });
  const radius = () => tab.current().resolved.primitives.find(token => token.id === "variable.radius").value;
  tab.updatePrimitives({ variables: { "--radius": "5px" } }, { variables: { "--radius": "1px" } });
  const before = new Map(values);
  storage.blocked = true;
  tab.resetFramework();
  assert.equal(radius(), "5px");
  assert.match(tab.validateForExport().artifacts.tokens.value.value, /--radius:\s*5px;/);
  assert.deepEqual(values, before);
  storage.blocked = false;
  tab.resetFramework();
  assert.equal(radius(), "1px");
  assert.match(tab.validateForExport().artifacts.tokens.value.value, /--radius:\s*1px;/);
  assert.equal(values.size, 0);
});

test("restoring legacy rows and opening a panel keeps a different tab's palette edit", async () => {
  const { persistSettings, restoredColors } = await import("../src/framework/preferences/ui.ts");
  const { FRAMEWORK_UI_DIFF_STORAGE_KEY: key } = await import("../src/framework/colors/palette-preferences.ts");
  const legacy = [...defaults.colors, { name: "Accent", hex: "#123456" }, { name: "Paper", hex: "#EEEEEE" }];
  const previous = { ...defaults, colors: restoredColors(legacy) };
  assert.deepEqual(previous.colors.map(row => row.id), ["palette-1", "palette-2", "palette-3"]);
  const values = new Map();
  const storage = {
    getItem: name => values.get(name) ?? null,
    setItem: (name, value) => values.set(name, value),
    removeItem: name => values.delete(name),
  };
  for (const raw of [" { bad", '{"version":99,"colors":42}']) {
    values.set(key, raw);
    const colors = previous.colors.map((row, i) => i === 1 ? { ...row, hex: "#ABCDEF" } : row);
    persistSettings(storage, defaults, defaults, { ...previous, colors });
    assert.equal(values.get(key + ":backup"), raw);
    persistSettings(storage, defaults, previous, { ...defaults, openAccordion: "type" }, "openAccordion");
    const result = JSON.parse(values.get(key));
    assert.equal(result.openAccordion, "type");
    assert.deepEqual(result.colors, colors);
    assert.equal(values.get(key + ":backup"), raw);
  }
});

test("a save interrupted by another tab leaves its new settings and backup alone", async () => {
  const { persistSettings, uiStore } = await import("../src/framework/preferences/ui.ts");
  const key = uiStore.key;
  const backup = key + ":backup";
  const values = new Map([[key, "bad"]]);
  const storage = {
    getItem(name) {
      if (name === backup && !values.has(backup)) {
        values.set(backup, "newer original");
        values.set(key, JSON.stringify(saved));
      }
      return values.get(name) ?? null;
    },
    setItem: (name, value) => values.set(name, value),
    removeItem: name => values.delete(name),
  };
  const result = persistSettings(storage, defaults, defaults, { ...defaults, openAccordion: "type" });
  assert.equal(result, defaults);
  assert.equal(values.get(key), JSON.stringify(saved));
  assert.equal(values.get(backup), "newer original");
});

async function refusedReset(t) {
  const { uiStore } = await import("../src/framework/preferences/ui.ts");
  const original = JSON.stringify({ version: 1, controls: { "data-type-min": "19" } });
  const values = new Map([[uiStore.key, original]]);
  const storage = {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem(key) {
      if (key === uiStore.key) throw new Error("Removal blocked");
      values.delete(key);
    },
  };
  class Input {}
  const type = Object.assign(new Input(), { value: "16" });
  const radius = Object.assign(new Input(), { value: "4" });
  const reset = new EventTarget();
  const bar = Object.assign(new EventTarget(), {
    querySelector: selector => ({
      "[data-type-min]": type, "[data-radius-min]": radius, "[data-framework-reset]": reset,
    })[selector],
    querySelectorAll: () => [],
  });
  await runClient(t, "dashboard/FrameworkSettingsBar", {
    localStorage: storage, HTMLInputElement: Input, HTMLElement: Input,
    document: { querySelector: () => ({ closest: () => bar }) },
    window: Object.assign(new EventTarget(), { setTimeout() {} }),
    fetch: async () => ({ ok: false }),
  });
  assert.equal(type.value, "19");
  reset.dispatchEvent(new Event("click"));
  assert.equal(type.value, "16");
  assert.equal(values.get(uiStore.key), original);
  return { bar, radius, values, key: uiStore.key, storage };
}

test("the first edit after a refused Framework Reset saves the reset too", async t => {
  const { bar, radius, values, key } = await refusedReset(t);
  radius.value = "7";
  bar.dispatchEvent(new Event("change"));
  assert.deepEqual(JSON.parse(values.get(key)).controls, { "data-radius-min": "7" });
});

test("panel and element changes retry a refused Reset until the full save succeeds", async t => {
  const { bar, radius, values, key, storage } = await refusedReset(t);
  const original = values.get(key);
  const select = () => window.dispatchEvent(new CustomEvent("framework-elements:state-change", {
    detail: { selectedElement: "button", treatmentRule: null },
  }));
  const write = storage.setItem;
  storage.setItem = () => { throw new Error("Write blocked"); };
  select();
  assert.equal(values.get(key), original);
  storage.setItem = write;
  bar.dispatchEvent(new Event("settings-accordion:change"));
  assert.deepEqual(JSON.parse(values.get(key)), {
    version: 1, elements: { selectedElement: "button", treatmentRule: null },
  });

  // Once saved, navigation must leave unfinished control edits alone.
  radius.value = "9";
  select();
  assert.equal(JSON.parse(values.get(key)).controls, undefined);
});

test("a stale save leaves the newer value and its backup untouched", async () => {
  const { saveSettings } = await import("../src/shared/settings-storage.ts");
  const key = "test:settings";
  const values = new Map([[key, "b"], [key + ":backup", "original"]]);
  const storage = {
    getItem: name => values.get(name) ?? null,
    setItem: (name, value) => values.set(name, value),
    removeItem: name => values.delete(name),
  };
  assert.equal(saveSettings({ key, storage, expected: "a", readable: () => false }, "x"), false);
  assert.equal(values.get(key), "b");
  assert.equal(values.get(key + ":backup"), "original");
});

test("menu toggles keep another tab's width, drags save the new width and broken settings get a copy", async t => {
  const key = "techies-tools:main-menu:v1";
  const values = new Map();
  const storage = {
    getItem: name => values.get(name) ?? null,
    setItem: (name, value) => values.set(name, value),
    removeItem: name => values.delete(name),
  };
  const button = Object.assign(new EventTarget(), {
    setAttribute() {}, setPointerCapture() {}, releasePointerCapture() {},
  });
  let width;
  const sidebar = {
    dataset: {},
    style: { setProperty: (_, value) => { width = parseFloat(value); } },
    getBoundingClientRect: () => ({ width }),
    querySelector: () => button,
  };
  await runClient(t, "dashboard/AppSidebar", {
    localStorage: storage,
    document: { documentElement: {}, querySelector: selector => selector === "#app-sidebar" ? sidebar : null },
    window: Object.assign(new EventTarget(), { setTimeout: fn => fn() }),
  });
  assert.equal(width, 200);
  values.set(key, JSON.stringify({ state: "expanded", width: 280 }));
  const toggle = () => button.dispatchEvent(new Event("click"));
  toggle();
  assert.deepEqual(JSON.parse(values.get(key)), { state: "collapsed", width: 280 });
  toggle();
  const pointer = (type, clientX) => button.dispatchEvent(Object.assign(new Event(type), { clientX, pointerId: 1 }));
  pointer("pointerdown", 200);
  pointer("pointermove", 250);
  pointer("pointerup", 250);
  assert.deepEqual(JSON.parse(values.get(key)), { state: "expanded", width: 250 });
  values.set(key, " { bad");
  toggle();
  assert.equal(values.get(key + ":backup"), " { bad");
});
