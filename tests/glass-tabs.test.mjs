import test from "node:test";
import assert from "node:assert/strict";
import { GLASS_CARD_STORAGE_KEY as key, parseStoredGlassCardSettings } from "../src/glass-card/preferences.ts";

function glassTabs(t) {
  const values = new Map();
  const read = () => parseStoredGlassCardSettings(values.get(key));
  const globals = {
    localStorage: {
      getItem: k => values.get(k) ?? null,
      setItem: (k, value) => values.set(k, value),
      removeItem: k => values.delete(k),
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
  return { tab, read, values };
}

test("glass inputs, light movement and scene changes keep other tabs' settings until reset", async t => {
  const { tab, read, values } = glassTabs(t);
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
  assert.equal(values.has(key), false);
  b.change("blur", "12");
  assert.equal(read().lightColor, "#ffffff");
  assert.equal(read().blur, 12);
});

test("Glass card keeps the original and another tab's changes when a backup is needed", async t => {
  const { tab, read, values } = glassTabs(t);
  values.set(key, " { lost\n");
  const a = await tab("first"), b = await tab("second");
  a.change("blur", "41");
  b.change("lightColor", "#123456");
  assert.equal(values.get(key + ":backup"), " { lost\n");
  assert.equal(read().blur, 41);
  assert.equal(read().lightColor, "#123456");
  values.set(key, '{"version":99}');
  a.reset.dispatchEvent(new Event("click"));
  assert.equal(values.get(key + ":backup"), '{"version":99}');
  assert.equal(values.has(key), false);
});

test("Glass Card asks before giving up an unreadable card when storage is full", async t => {
  const { checkReset } = await import("./check-reset.mjs");
  const { tab } = glassTabs(t);
  await checkReset((await tab("full")).reset, key, localStorage);
});
