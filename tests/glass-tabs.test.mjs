import test from "node:test";
import assert from "node:assert/strict";
import { parseStoredGlassCardSettings } from "../src/glass-card/preferences.ts";

test("glass inputs, light movement and scene changes keep other tabs' settings until reset", async t => {
  let stored = null;
  const read = () => parseStoredGlassCardSettings(stored);
  const globals = {
    localStorage: {
      getItem: () => stored,
      setItem: (_, value) => { stored = value; },
      removeItem: () => { stored = null; },
    },
    document: {}, requestAnimationFrame: () => 1, cancelAnimationFrame() {},
  };
  for (const [key, value] of Object.entries(globals)) {
    const original = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { configurable: true, value });
    t.after(() => original ? Object.defineProperty(globalThis, key, original) : delete globalThis[key]);
  }
  async function tab(id) {
    const inputs = ["blur", "lightColor", "lightY"].map(glassSetting =>
      Object.assign(new EventTarget(), { dataset: { glassSetting } }));
    const settings = Object.assign(new EventTarget(), { querySelectorAll: () => [] });
    const handle = Object.assign(new EventTarget(), { setAttribute() {} });
    const preview = { querySelectorAll: () => [], querySelector: key => key === "[data-glass-light-handle]" ? handle : null };
    const reset = new EventTarget();
    document.querySelectorAll = key => key === "[data-glass-setting]" ? inputs : [];
    document.querySelector = key => ({
      "[data-glass-preview]": preview, "[data-glass-settings]": settings, "[data-glass-reset]": reset,
    })[key];
    await import(`../src/glass-card/controller/browser.ts?tab=${id}`);
    return {
      change(key, value) {
        const input = inputs.find(item => item.dataset.glassSetting === key);
        input.value = value;
        input.dispatchEvent(new Event("input"));
        input.dispatchEvent(new Event("change"));
      },
      handle, settings, reset,
    };
  }
  const a = await tab("a"), b = await tab("b");
  a.change("blur", "52");
  b.change("lightColor", "#123456");
  assert.equal(read().blur, 52);
  a.change("lightY", "43");
  b.handle.dispatchEvent(Object.assign(new Event("keydown"), { key: "ArrowRight" }));
  assert.equal(read().lightY, 43);
  a.settings.dispatchEvent(new CustomEvent("settings-segmented:change", { detail: { name: "scene", value: "image" } }));
  assert.equal(read().lightX, 31);
  assert.equal(read().lightColor, "#123456");
  assert.equal(read().scene, "image");
  a.reset.dispatchEvent(new Event("click"));
  assert.equal(stored, null);
  b.change("blur", "12");
  assert.equal(read().lightColor, "#ffffff");
  assert.equal(read().blur, 12);
});
