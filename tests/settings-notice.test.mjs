import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { saveSettings, watchSettingsStorage } from "../src/shared/settings-storage.ts";
import { runClient } from "./astro-client.mjs";

test("the storage status stays mounted and reports originals, failed writes and retries", async t => {
  const source = readFileSync("src/components/settings/StorageNotice.astro", "utf8");
  const tag = source.match(/<p[^>]*role="status"[^>]*>/)[0];
  const message = {}, download = {};
  const notice = {
    hidden: /\bhidden\b/.test(tag),
    querySelector: selector => ({ span: message, a: download })[selector],
  };
  const header = ["title", "reset"];
  const host = { prepend: item => header.unshift(item), append: item => header.push(item) };
  const document = { querySelector: selector => ({ "[data-storage-notice]": notice, ".settings-bar__header": host })[selector] };
  await runClient(t, "settings/StorageNotice", { document, window: new EventTarget() });
  t.after(() => URL.revokeObjectURL(download.href));
  const events = [];
  watchSettingsStorage((originals, unsaved) => events.push([Object.fromEntries(originals), unsaved]));
  assert.deepEqual(events, [[{}, false]]);
  assert.deepEqual(header, ["title", "reset", notice]);
  assert.equal(notice.hidden, false);
  assert.equal(message.textContent, "");
  assert.equal(download.hidden, true);

  const first = "techies-tools:framework:ui-diffs:v1", second = "techies-tools:framework:rule-drafts:v2";
  const values = new Map([[first, "{ bad"], [second, "unreadable"]]);
  const storage = {
    getItem: key => values.get(key) ?? null,
    setItem(key, value) {
      if (this.blocked) throw new Error("Full");
      values.set(key, value);
    },
  };
  const save = key => saveSettings({ storage, key, readable: value => value === "valid" }, "valid");
  assert.ok(save(first));
  assert.deepEqual(events.at(-1), [{ [first]: "{ bad" }, false]);
  assert.equal(download.hidden, false);
  assert.equal(message.textContent, "Some saved settings could not be read. We kept a copy.");
  assert.equal(download.textContent, "Download original");
  assert.equal(download.download, "techies-tools-framework-ui-diffs-v1.txt");
  assert.equal(await (await fetch(download.href)).text(), "{ bad");
  const backup = first + ":backup";
  for (const newValue of ["another original", "{ bad"]) {
    values.set(backup, newValue);
    window.dispatchEvent(Object.assign(new Event("storage"), { key: backup, newValue }));
    assert.equal(message.textContent.includes("We kept a copy"), newValue === "{ bad");
  }
  assert.ok(save(second));
  const copies = { [first]: "{ bad", [second]: "unreadable" };
  assert.deepEqual(events.at(-1), [copies, false]);
  assert.equal(download.textContent, "Download originals");
  assert.equal(download.download, "framework-original-settings.json");
  assert.deepEqual(await (await fetch(download.href)).json(), copies);

  storage.blocked = true;
  assert.equal(save(first), false);
  assert.deepEqual(events.at(-1), [copies, true]);
  assert.equal(message.textContent, "Your browser did not save this change. Some saved settings could not be read. We kept a copy.");
  storage.blocked = false;
  assert.ok(save(first));
  assert.deepEqual(events.at(-1), [copies, false]);
  values.set("standalone", "broken");
  assert.ok(save("standalone"));
  assert.equal(download.download, "framework-settings-original-settings.json");
});

test("pages without a settings header put the notice first in main", async t => {
  const download = {};
  const notice = { querySelector: selector => selector === "a" ? download : {} };
  const main = { prepend: t.mock.fn(), append: t.mock.fn() };
  const document = { querySelector: selector => ({
    "[data-storage-notice]": notice, ".settings-bar__header": null, main,
  })[selector] };
  await runClient(t, "settings/StorageNotice", { document });
  t.after(() => { if (download.href) URL.revokeObjectURL(download.href); });
  assert.deepEqual(main.prepend.mock.calls.map(call => call.arguments), [[notice]]);
  assert.equal(main.append.mock.callCount(), 0);
});

test("the download link gets vertical spacing only when it wraps", () => {
  const source = readFileSync("src/components/settings/StorageNotice.astro", "utf8");
  const rule = source.match(/\[data-storage-notice\] \{([^}]+)\}/)[1];
  assert.match(rule, /display:flex/);
  assert.match(rule, /flex-wrap:wrap/);
  assert.match(rule, /gap:6px 4px/);
  assert.doesNotMatch(source, /margin-block-start/);
});

test("a page-only original needs a download until confirmed Reset removes just that key", async t => {
  const { requestSettingsReset } = await import("../src/shared/settings-reset.ts");
  const { resetDialog } = await import("./check-reset.mjs");
  const message = {}, download = {};
  const notice = { querySelector: selector => selector === "a" ? download : message };
  const key = "test:full", raw = "bad settings";
  const values = new Map([[key, raw]]);
  const storage = {
    getItem: name => values.get(name) ?? null,
    setItem() { throw new DOMException("Full", "QuotaExceededError"); },
    removeItem: name => values.delete(name),
  };
  const document = { querySelector: selector => selector === "[data-storage-notice]" ? notice : null };
  await runClient(t, "settings/StorageNotice", { document, localStorage: storage });
  const store = { key, readable: () => false };
  const otherCopies = download.hidden ? null : await (await fetch(download.href)).text();
  assert.equal(saveSettings(store, "edit"), false);
  assert.match(message.textContent, /no room.*download.*before you reload/i);
  assert.doesNotMatch(message.textContent, /We kept a copy/);
  const reset = new EventTarget();
  const { click, confirm } = resetDialog(reset);
  requestSettingsReset(reset, [store], () => {});
  click(confirm);
  assert.doesNotMatch(message.textContent, /no room|did not save/);
  if (otherCopies !== null) {
    assert.equal(await (await fetch(download.href)).text(), otherCopies);
    URL.revokeObjectURL(download.href);
  } else assert.equal(download.hidden, true);
});

test("Reset uses the dialog theme and distinguishes the destructive action in every state", () => {
  const source = readFileSync("src/components/settings/StorageNotice.astro", "utf8");
  const rule = selector => source.split(selector + " {")[1]?.split("}")[0] ?? "";
  assert.match(rule("[data-reset-dialog]"), /background:var\(--card\); color:var\(--semantic-text\)/);
  assert.match(rule("[data-reset-dialog] button"), /cursor:pointer/);
  for (const state of ["", ":hover", ":active"]) {
    assert.match(rule("[data-reset-dialog] button" + state), /background:/);
    const danger = rule("[data-reset-dialog] [data-reset-confirm]" + state);
    const hex = danger.match(/background:#([a-f0-9]{6})/)?.[1];
    assert.ok(hex);
    const linear = hex.match(/../g).map(pair => parseInt(pair, 16) / 255)
      .map(c => c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
    const luminance = linear[0] * 0.2126 + linear[1] * 0.7152 + linear[2] * 0.0722;
    assert.ok(1.05 / (luminance + 0.05) >= 4.5);
  }
  assert.match(rule("[data-reset-dialog] [data-reset-confirm]"), /color:white/);
});

test("the reset dialog describes its warning once and contains the recovery controls", () => {
  const source = readFileSync("src/components/settings/StorageNotice.astro", "utf8");
  const dialog = source.match(/<dialog [^>]*data-reset-dialog[^>]*>[\s\S]*?<\/dialog>/)[0];
  assert.match(dialog, /aria-describedby="reset-warning"/);
  assert.match(dialog, /<p id="reset-warning">/);
  assert.match(dialog, /<a[ >]/);
  for (const action of ["cancel", "confirm"]) assert.ok(dialog.includes("data-reset-" + action));
});

test("two client mounts in one test both run", async t => {
  const querySelector = t.mock.fn(() => null);
  for (let i = 0; i < 2; i++) await runClient(t, "settings/StorageNotice", { document: { querySelector } });
  assert.equal(querySelector.mock.callCount(), 2);
});
