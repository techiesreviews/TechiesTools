import { forgetOriginals, keepOriginal, reportSettingsSave, type SettingsStore } from "./settings-storage.ts";

type Snapshot = Map<string, string | null>;

function readReset(stores: SettingsStore[]) {
  const values: Snapshot = new Map();
  const copies = new Map<string, string>();
  const backups: Snapshot = new Map();
  for (const { key, legacyKey, readable } of stores) {
    for (const name of legacyKey ? [key, legacyKey] : [key]) {
      const text = localStorage.getItem(name);
      values.set(name, text);
      if (text === null) continue;
      let valid;
      try { valid = readable(text); } catch { valid = false; }
      if (!valid) {
        const backup = name + ":backup";
        const saved = localStorage.getItem(backup);
        backups.set(backup, saved);
        if (saved !== text) copies.set(name, text);
      }
    }
  }
  return { values, copies, backups };
}

const unchanged = (values: Snapshot) =>
  [...values].every(([key, text]) => localStorage.getItem(key) === text);

// Web Storage has no transactions. Undo only writes that still contain our value.
function restore(before: Snapshot, written: Snapshot) {
  let incomplete = false;
  for (const [key, text] of before) {
    try {
      if (localStorage.getItem(key) !== written.get(key)) {
        if (text !== null) keepOriginal(key, text);
        continue;
      }
      if (text === null) localStorage.removeItem(key);
      else localStorage.setItem(key, text);
      if (localStorage.getItem(key) !== text) throw new Error("Restore refused");
    } catch {
      // Keep the text available even if the browser now refuses every write.
      if (text !== null) keepOriginal(key, text);
      incomplete = true;
    }
  }
  if (incomplete) throw new Error("Could not restore all settings");
}

function keepCopies({ copies, backups }: ReturnType<typeof readReset>) {
  const before: Snapshot = new Map(), written: Snapshot = new Map();
  try {
    for (const [key, text] of copies) {
      const backup = key + ":backup";
      const old = localStorage.getItem(backup);
      if (old !== backups.get(backup) || localStorage.getItem(key) !== text) throw new Error("Settings changed");
      localStorage.setItem(backup, text);
      before.set(backup, old);
      written.set(backup, text);
      if (localStorage.getItem(backup) !== text) throw new Error("Backup unavailable");
    }
    return true;
  } catch (error) {
    restore(before, written);
    if (error instanceof DOMException && error.name === "QuotaExceededError") return false;
    throw error;
  }
}

function clearConfirmed({ values, copies }: ReturnType<typeof readReset>) {
  const removed: Snapshot = new Map(), written: Snapshot = new Map();
  try {
    // Leave the originals without a backup until all other removals have succeeded.
    for (const key of [...values.keys()].filter(key => !copies.has(key)).concat([...copies.keys()])) {
      const text = values.get(key);
      if (text == null) continue;
      if (localStorage.getItem(key) !== text) throw new Error("Settings changed");
      localStorage.removeItem(key);
      if (localStorage.getItem(key) !== null) throw new Error("Removal refused");
      removed.set(key, text);
      written.set(key, null);
    }
  } catch (error) {
    restore(removed, written);
    throw error;
  }
}

// Only an explicit Reset can ask to discard an original. Ordinary saves never do.
export function requestSettingsReset(button: HTMLElement, stores: SettingsStore[], apply: (cleared: boolean) => void) {
  const failed = () => reportSettingsSave(stores[0].key, false);
  let snapshot: ReturnType<typeof readReset>;
  try {
    snapshot = readReset(stores);
    if (keepCopies(snapshot)) {
      if (!unchanged(snapshot.values)) return failed();
      return apply(false);
    }
  } catch { return failed(); }

  const dialog = button.ownerDocument.querySelector<HTMLDialogElement>("[data-reset-dialog]");
  const cancel = dialog?.querySelector<HTMLButtonElement>("[data-reset-cancel]");
  const confirm = dialog?.querySelector<HTMLButtonElement>("[data-reset-confirm]");
  const link = dialog?.querySelector("a");
  const message = dialog?.querySelector("p");
  if (!dialog || !cancel || !confirm || !link || !message) return failed();

  const show = (changed: boolean) => {
    const { copies } = snapshot;
    message.textContent = (changed ? "The saved settings changed. " : "") + (copies.size
      ? "Your browser has no room to keep a copy of the old settings. Reset will permanently delete them."
      : "Reset will delete the new settings too.");
    if (link.href) URL.revokeObjectURL(link.href);
    link.hidden = !copies.size;
    if (copies.size) {
      const single = copies.size === 1;
      const text = single ? [...copies.values()][0] : JSON.stringify(Object.fromEntries(copies), null, 2);
      link.textContent = single ? "Download original" : "Download originals";
      link.download = single ? "original-settings.txt" : "original-settings.json";
      link.href = URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" }));
    }
    if (!dialog.open) dialog.showModal();
    cancel.focus();
  };
  const listeners = new AbortController();
  const options = { signal: listeners.signal };
  dialog.addEventListener("close", () => {
    listeners.abort();
    if (link.href) URL.revokeObjectURL(link.href);
    button.focus();
  }, options);
  cancel.addEventListener("click", () => dialog.close(), options);
  confirm.addEventListener("click", () => {
    try {
      if (!unchanged(snapshot.values) || !unchanged(snapshot.backups)) {
        snapshot = readReset(stores);
        show(true);
        return;
      }
      clearConfirmed(snapshot);
      forgetOriginals(snapshot.values.keys());
      for (const { key } of stores) reportSettingsSave(key, true);
      apply(true);
    } catch { failed(); }
    dialog.close();
  }, options);
  show(false);
}
