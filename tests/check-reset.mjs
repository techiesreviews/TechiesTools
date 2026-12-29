import assert from "node:assert/strict";
import { watchSettingsStorage } from "../src/shared/settings-storage.ts";

export function resetDialog(reset) {
  let focused, unsaved;
  watchSettingsStorage((_, failed) => { unsaved = failed; });
  const button = () => Object.assign(new EventTarget(), { focus() { focused = this; } });
  const cancel = button(), confirm = button(), download = {}, message = {};
  const dialog = Object.assign(new EventTarget(), {
    querySelector: selector => ({
      "[data-reset-cancel]": cancel, "[data-reset-confirm]": confirm,
      "a": download, "p": message,
    })[selector],
    showModal() { this.open = true; },
    close() { this.open = false; this.dispatchEvent(new Event("close")); },
  });
  reset.ownerDocument = { querySelector: selector => selector === "[data-reset-dialog]" ? dialog : null };
  reset.focus = () => { focused = reset; };
  const click = target => target.dispatchEvent(new Event("click"));
  return { dialog, download, confirm, cancel, message, click, focus: () => focused, failed: () => unsaved };
}

export async function checkReset(reset, key, storage) {
  const { dialog, download, confirm, cancel, message, click, focus, failed } = resetDialog(reset);
  const write = storage.setItem, remove = storage.removeItem;
  const raw = " { unreadable\n";
  const other = "unrelated";
  write.call(storage, other, "keep");
  write.call(storage, key, raw);
  storage.setItem = () => { throw new DOMException("Full", "QuotaExceededError"); };
  for (const dismiss of [() => click(cancel), () => dialog.close(), () => {
    if (dialog.dispatchEvent(new Event("cancel", { cancelable: true }))) dialog.close();
  }]) {
    click(reset);
    assert.equal(dialog.open, true);
    assert.equal(focus(), cancel);
    assert.equal(message.ariaLive, null);
    assert.match(message.textContent, /no room/i);
    assert.equal(await (await fetch(download.href)).text(), raw);
    assert.equal(download.download, key.replaceAll(":", "-") + ".txt");
    assert.equal(storage.getItem(key), raw);
    dismiss();
    assert.equal(dialog.open, false);
    assert.equal(focus(), reset);
    assert.equal(storage.getItem(key), raw);
  }
  click(reset);
  storage.removeItem = () => { throw new Error("Blocked"); };
  click(confirm);
  assert.equal(failed(), true);
  assert.equal(storage.getItem(key), raw);
  assert.equal(focus(), reset);
  storage.removeItem = remove;

  click(reset);
  write.call(storage, key, "new broken text");
  click(confirm);
  assert.equal(storage.getItem(key), "new broken text");
  assert.equal(dialog.open, true);
  assert.equal(focus(), cancel);
  assert.equal(message.ariaLive, "polite");
  assert.match(message.textContent, /changed/i);
  assert.equal(await (await fetch(download.href)).text(), "new broken text");
  click(confirm);
  assert.equal(dialog.open, false);
  assert.equal(focus(), reset);
  assert.equal(storage.getItem(key), null);
  assert.equal(storage.getItem(other), "keep");
  assert.equal(failed(), false);

  storage.setItem = write;
  storage.setItem(key, raw);
  click(reset);
  assert.equal(dialog.open, false);
  assert.equal(storage.getItem(key), null);
  assert.equal(storage.getItem(key + ":backup"), raw);
}
