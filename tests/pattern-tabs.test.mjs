import test from "node:test";
import assert from "node:assert/strict";
import { getPatternDefinition } from "../src/patterns/registry.ts";
import { parseStoredPatternState, selectedPatternOption } from "../src/patterns/engine.ts";

test("a pattern control and export rename keep changes saved before the storage event arrives", async t => {
  let stored = null;
  const definition = getPatternDefinition("button");
  const read = () => parseStoredPatternState(definition, stored);
  const storage = { getItem: () => stored, setItem: (_, value) => { stored = value; } };
  const globals = { localStorage: storage, document: {}, window: new EventTarget() };
  for (const [key, value] of Object.entries(globals)) {
    const original = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { configurable: true, value });
    t.after(() => original ? Object.defineProperty(globalThis, key, original) : delete globalThis[key]);
  }
  async function tab(id) {
    const root = new EventTarget();
    const name = new EventTarget();
    root.dataset = { patternId: "button" };
    root.querySelectorAll = () => [];
    const fields = new Map(["css-source", "html-source", "live-css"].map(key => [`[data-pattern-${key}]`, new EventTarget()]));
    fields.set("[data-pattern-export-name]", name);
    root.querySelector = selector => fields.get(selector);
    document.querySelector = () => root;
    await import(`../src/patterns/controller/browser.ts?tab=${id}`);
    return {
      rename(value) { name.value = value; name.dispatchEvent(new Event("change")); },
      choose(control, value) {
        root.dispatchEvent(new CustomEvent("settings-segmented:change", { detail: { name: "pattern-control-" + control, value } }));
      },
    };
  }
  const a = await tab("a"), b = await tab("b");
  a.choose("radius", "large");
  assert.equal(selectedPatternOption(definition, read(), "radius"), "large");
  b.rename("demo");
  assert.equal(selectedPatternOption(definition, read(), "radius"), "large");
  a.choose("treatment", "secondary");
  assert.equal(read().exportName, "demo");
});
