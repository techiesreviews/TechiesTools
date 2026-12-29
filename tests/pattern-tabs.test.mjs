import test from "node:test";
import assert from "node:assert/strict";
import { getPatternDefinition } from "../src/patterns/registry.ts";
import { parseStoredPatternState, patternStorageKey, selectedPatternOption } from "../src/patterns/engine.ts";

let tabId = 0;
function patternTabs(t, patternId = "button") {
  const values = new Map();
  const definition = getPatternDefinition(patternId);
  const read = () => parseStoredPatternState(definition, values.get(patternStorageKey(definition)));
  const storage = {
    full: false,
    getItem: key => values.get(key) ?? null,
    setItem(key, value) {
      if (this.full) throw new DOMException("Storage full", "QuotaExceededError");
      values.set(key, value);
    },
    removeItem(key) { values.delete(key); },
  };
  const globals = { localStorage: storage, document: {}, window: new EventTarget() };
  globals.window.matchMedia = () => ({ matches: false });
  for (const [key, value] of Object.entries(globals)) {
    const original = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { configurable: true, value });
    t.after(() => original ? Object.defineProperty(globalThis, key, original) : delete globalThis[key]);
  }
  async function tab() {
    const field = () => Object.assign(new EventTarget(), { setAttribute() {}, setSelectionRange() {} });
    const root = field(), name = field(), html = field(), css = field(), open = field(), specimen = field();
    const button = Object.assign(field(), { parentElement: specimen });
    specimen.children = [button];
    specimen.contains = target => target === button;
    specimen.querySelector = () => button;
    specimen.querySelectorAll = selector => selector === "*" ? [button] : [];
    root.dataset = { patternId };
    root.querySelectorAll = () => [];
    const fields = {
      reset: field(), "css-source": css, "html-source": html, "live-css": field(), "export-name": name,
      "advanced-open": open, "advanced-drawer": { hidden: true }, specimen,
    };
    root.querySelector = selector => fields[selector.slice("[data-pattern-".length, -1)];
    document.querySelector = () => root;
    await import(`../src/patterns/controller/browser.ts?tab=${++tabId}`);
    return {
      openDrawer() { open.dispatchEvent(new Event("click")); },
      editHtml(text) { html.value = html.value.replace("Create pattern", text); html.dispatchEvent(new Event("input")); },
      editCss() { css.value = css.value.replace("var(--radius-m)", "var(--radius-s)"); css.dispatchEvent(new Event("input")); },
      rename(value) { name.value = value; name.dispatchEvent(new Event("change")); },
      choose(control, value) {
        root.dispatchEvent(new CustomEvent("settings-segmented:change", { detail: { name: "pattern-control-" + control, value } }));
      },
      css, reset: fields.reset,
    };
  }
  return { tab, read, storage, selected: control => selectedPatternOption(definition, read(), control) };
}

test("a pattern control and export rename keep changes saved before the storage event arrives", async t => {
  const { tab, read, selected } = patternTabs(t);
  const a = await tab(), b = await tab();
  a.choose("radius", "large");
  assert.equal(selected("radius"), "large");
  b.rename("demo");
  assert.equal(selected("radius"), "large");
  a.choose("treatment", "secondary");
  assert.equal(read().exportName, "demo");
});

test("editing the selected HTML keeps the radius saved by the other tab", async t => {
  const { tab, read, selected } = patternTabs(t);
  const a = await tab(), b = await tab();
  a.openDrawer();
  b.choose("radius", "large");
  a.editHtml("Save example");
  assert.match(read().htmlSource, /Save example/);
  assert.equal(selected("radius"), "large");
});

test("editing the selected CSS keeps another tab's HTML", async t => {
  const { tab, read, selected } = patternTabs(t);
  const a = await tab(), b = await tab();
  a.openDrawer();
  b.openDrawer();
  b.editHtml("Save example");
  a.editCss();
  assert.equal(selected("radius"), "small");
  assert.match(read().htmlSource, /Save example/);
});

test("a failed second write keeps the unsaved radius through later edits and a retry", async t => {
  const { tab, read, storage, selected } = patternTabs(t);
  const a = await tab();
  a.rename("sample");
  storage.full = true;
  a.choose("radius", "large");
  a.choose("treatment", "secondary");
  assert.match(a.css.value, /--btn-radius:\s*var\(--radius-l\)/);
  assert.equal(selected("radius"), "medium");
  a.openDrawer();
  a.editHtml("Save example");
  storage.full = false;
  a.rename("retry");
  assert.equal(selected("radius"), "large");
  assert.equal(selected("treatment"), "secondary");
  assert.match(read().htmlSource, /Save example/);
  assert.equal(read().exportName, "retry");
});

test("retrying a pattern edit keeps attributes saved by the other tab", async t => {
  const { tab, storage, selected } = patternTabs(t, "listing-card");
  const a = await tab(), b = await tab();
  storage.full = true;
  a.choose("density", "compact");
  storage.full = false;
  b.choose("tone", "accent");
  a.rename("retry");
  assert.equal(selected("density"), "compact");
  assert.equal(selected("tone"), "accent");
});

for (const id of ["button", "listing-card", "stacked-scroll-panel"]) {
  test(id + " keeps unreadable settings across tabs, even after a blocked save", async t => {
    const { tab, storage, read } = patternTabs(t, id);
    const key = patternStorageKey(getPatternDefinition(id));
    const a = await tab(), b = await tab();
    for (const raw of [" { bad", JSON.stringify({ version: 99, patternId: id, state: {} })]) {
      storage.setItem(key, raw);
      storage.full = true;
      a.rename("first");
      assert.equal(storage.getItem(key), raw);
      storage.full = false;
      a.rename("second");
      assert.equal(storage.getItem(key + ":backup"), raw);
      b.rename("third");
      assert.equal(read().exportName, "third");
      assert.equal(storage.getItem(key + ":backup"), raw);
    }
  });
}

test("Pattern asks before giving up an unreadable pattern when storage is full", async t => {
  const { checkReset } = await import("./check-reset.mjs");
  const { tab, storage } = patternTabs(t);
  await checkReset((await tab()).reset, patternStorageKey(getPatternDefinition("button")), storage);
});
