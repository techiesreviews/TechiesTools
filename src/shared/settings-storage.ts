export type SettingsStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;
export type SettingsStore = {
  key: string;
  legacyKey?: string;
  readable: (source: string) => boolean;
  storage?: SettingsStorage;
  expected?: string | null;
};

const originals = new Map<string, string>();
const pageOnly = new Set<string>();
const unsaved = new Set<string>();
const updates = new EventTarget();

export function watchSettingsStorage(render: (originals: ReadonlyMap<string, string>, unsaved: boolean, temporary: boolean) => void) {
  const update = () => render(originals, unsaved.size > 0, pageOnly.size > 0);
  updates.addEventListener("change", update);
  update();
}

export function reportSettingsSave(key: string, saved: boolean) {
  const changed = saved ? unsaved.delete(key) : !unsaved.has(key);
  if (!saved) unsaved.add(key);
  if (changed) updates.dispatchEvent(new Event("change"));
  return saved;
}

export function keepOriginal(name: string, source: string, stored = false) {
  if (stored) pageOnly.delete(name);
  else pageOnly.add(name);
  originals.set(name, source);
  updates.dispatchEvent(new Event("change"));
}

export function onBackupChange(event: StorageEvent) {
  if (event.storageArea && event.storageArea !== localStorage) return;
  if (!originals.size || (event.key && !event.key.endsWith(":backup"))) return;
  for (const [key, text] of originals) {
    if (event.key !== null && event.key !== key + ":backup") continue;
    if (event.newValue === text) pageOnly.delete(key);
    else pageOnly.add(key);
  }
  updates.dispatchEvent(new Event("change"));
}

export function forgetOriginals(keys: Iterable<string>) {
  for (const key of keys) {
    originals.delete(key);
    pageOnly.delete(key);
  }
  updates.dispatchEvent(new Event("change"));
}

// Check the text at save time. Another tab may already have replaced what we loaded.
export function saveSettings(store: SettingsStore, value: string | null) {
  const { key, legacyKey, readable } = store;
  try {
    const storage = store.storage ?? localStorage;
    const keys = legacyKey ? [key, legacyKey] : [key];
    const current = keys.map(name => storage.getItem(name));
    if (store.expected !== undefined && current[0] !== store.expected) return reportSettingsSave(key, false);
    for (const [index, name] of keys.entries()) {
      const source = current[index];
      if (source === null) continue;
      let valid;
      try { valid = readable(source); } catch { valid = false; }
      if (valid) continue;
      const backup = name + ":backup";
      let stored = false;
      try {
        if (storage.getItem(backup) !== source) {
          if (storage.getItem(name) !== source) return reportSettingsSave(key, false);
          storage.setItem(backup, source);
        }
        stored = storage.getItem(backup) === source;
        if (!stored) return reportSettingsSave(key, false);
      } finally {
        keepOriginal(name, source, stored);
      }
    }
    // Never replace a newer save made while we were keeping the original.
    if (keys.some((name, i) => storage.getItem(name) !== current[i])) return reportSettingsSave(key, false);
    if (value === null) storage.removeItem(key);
    else storage.setItem(key, value);
    if (legacyKey) {
      if (storage.getItem(legacyKey) !== current[1]) return reportSettingsSave(key, false);
      storage.removeItem(legacyKey);
    }
    return reportSettingsSave(key, true);
  } catch {
    return reportSettingsSave(key, false);
  }
}

export function setOriginalDownload(link: HTMLAnchorElement, originals: ReadonlyMap<string, string>) {
  link.hidden = !originals.size;
  if (link.href) URL.revokeObjectURL(link.href);
  if (!originals.size) return;
  const single = originals.size === 1;
  const text = single ? [...originals.values()][0] : JSON.stringify(Object.fromEntries(originals), null, 2);
  const keys = [...originals.keys()];
  const tools = new Set(keys.map(key => key.split(":")[1] || "settings"));
  link.download = single
    ? keys[0].replaceAll(":", "-") + ".txt"
    : [...tools].join("-") + "-original-settings.json";
  link.textContent = single ? "Download original" : "Download originals";
  link.href = URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" }));
}
