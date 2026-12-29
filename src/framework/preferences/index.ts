import {
  authoredRules,
  differsFromStarter,
  migrateStoredOverrides,
  parsePrimitiveOverrides,
  selectedValueIsAllowed,
  type Diagnostic,
  type ElementDefinition,
  type ElementOverrideStore,
  type SelectedValue,
  type TokenRegistry,
} from "../model/index.ts";
import type { ElementCatalog } from "../catalog/index.ts";
import { parseCssDeclarationList } from "../css-declarations/index.ts";
import { saveSettings, type SettingsStorage } from "../../shared/settings-storage.ts";

export type StorageLike = SettingsStorage;
export type PreferenceStore = { storage: StorageLike; catalog: ElementCatalog; tokenRegistry?: TokenRegistry };
const ELEMENT_KEY = "techies-tools:framework:element-diffs:v2";
const LEGACY_ELEMENT_KEY = "techies-tools:framework:element-diffs:v1";
const PRIMITIVE_KEY = "techies-tools:framework:primitive-diffs:v1";
const RULE_DRAFT_KEY = "techies-tools:framework:rule-drafts:v2";
const LEGACY_RULE_DRAFT_KEY = "techies-tools:framework:rule-drafts:v1";
export type RuleDraftStore = { schemaVersion: 2; entries: Record<string, Record<string, string>> };
const empty = (): ElementOverrideStore => ({ schemaVersion: 2, entries: {} });
const browserStore = (): StorageLike | null => {
  try { return globalThis.localStorage ?? null; } catch { return null; }
};
/** Saved Element edits and drafts may hold CSS the Framework parses when it opens; any saved entry counts. */
export const hasSavedElementEdits = (storage: StorageLike | null = browserStore()) => {
  try {
    return [ELEMENT_KEY, LEGACY_ELEMENT_KEY, RULE_DRAFT_KEY, LEGACY_RULE_DRAFT_KEY].some((key) => storage?.getItem(key) != null);
  } catch { return false; }
};
const resolve = (store?: Partial<PreferenceStore>): PreferenceStore | null => {
  const storage = store?.storage ?? browserStore();
  return storage && store?.catalog ? { storage, catalog: store.catalog, tokenRegistry: store.tokenRegistry } : null;
};
const definitionsFor = (catalog: ElementCatalog): readonly ElementDefinition[] => catalog.elements.flatMap((element) =>
  element.definition ? [{ ...element, definition: element.definition } as ElementDefinition] : []);
const cloneStore = (store: ElementOverrideStore): ElementOverrideStore => structuredClone(store);
const emptyDrafts = (): RuleDraftStore => ({ schemaVersion: 2, entries: {} });

const parseDrafts = (text: string, catalog: ElementCatalog) => {
  const raw = JSON.parse(text);
  const entries: RuleDraftStore["entries"] = {};
  const drafts: RuleDraftStore = { schemaVersion: 2, entries };
  if (![1, 2].includes(raw?.schemaVersion) || !raw.entries || typeof raw.entries !== "object" || Array.isArray(raw.entries)) {
    return { drafts, readable: false };
  }
  let readable = true;
  const definitions = new Map(definitionsFor(catalog).map(definition => [definition.id, new Set(authoredRules(definition).map(rule => definition.id + "/" + rule.key))]));
  for (const [elementId, rules] of Object.entries(raw.entries)) {
    if (!definitions.has(elementId) || !rules || typeof rules !== "object" || Array.isArray(rules)) {
      readable = false;
      continue;
    }
    for (const [id, source] of Object.entries(rules)) {
      const path = raw.schemaVersion === 1 && !id.startsWith(elementId + "/") ? elementId + "/" + id : id;
      if (definitions.get(elementId)?.has(path) && typeof source === "string" && source.length <= 20000) (entries[elementId] ??= {})[path] = source;
      else readable = false;
    }
  }
  return { drafts, readable };
};

export const loadRuleDrafts = (store?: Partial<PreferenceStore>): RuleDraftStore => {
  const resolved = resolve(store);
  if (!resolved) return emptyDrafts();
  try {
    const source = resolved.storage.getItem(RULE_DRAFT_KEY) ?? resolved.storage.getItem(LEGACY_RULE_DRAFT_KEY);
    return source ? parseDrafts(source, resolved.catalog).drafts : emptyDrafts();
  } catch { return emptyDrafts(); }
};

const draftStore = (catalog: ElementCatalog) => ({
  key: RULE_DRAFT_KEY, legacyKey: LEGACY_RULE_DRAFT_KEY,
  readable: (source: string) => parseDrafts(source, catalog).readable,
});
const elementStore = (catalog: ElementCatalog, tokenRegistry?: TokenRegistry) => ({
  key: ELEMENT_KEY, legacyKey: LEGACY_ELEMENT_KEY,
  readable: (source: string) => {
    const raw = JSON.parse(source);
    return raw !== null && !migrateStoredOverrides(raw, definitionsFor(catalog), tokenRegistry).diagnostics.length;
  },
});
const primitiveStore = {
  key: PRIMITIVE_KEY,
  readable: (source: string) => parsePrimitiveOverrides(JSON.parse(source)).success,
};
export const frameworkResetStores = (catalog: ElementCatalog) => [
  elementStore(catalog), primitiveStore, draftStore(catalog),
];

const writeRuleDrafts = (drafts: RuleDraftStore, store?: Partial<PreferenceStore>) => {
  const resolved = resolve(store);
  if (!resolved) return false;
  return saveSettings({
    storage: resolved.storage, ...draftStore(resolved.catalog),
  }, Object.keys(drafts.entries).length ? JSON.stringify(drafts) : null);
};

/** Set one rule's draft source, or clear it with `null`. Returns a new store and drops an Element left with no drafts. */
export const withRuleDraft = (drafts: RuleDraftStore, elementId: string, rulePath: string, source: string | null): RuleDraftStore => {
  const next = structuredClone(drafts);
  if (source !== null) (next.entries[elementId] ??= {})[rulePath] = source;
  else {
    delete next.entries[elementId]?.[rulePath];
    if (next.entries[elementId] && !Object.keys(next.entries[elementId]).length) delete next.entries[elementId];
  }
  return next;
};

export const saveRuleDraft = (elementId: string, rulePath: string, source: string | null, store?: Partial<PreferenceStore>) =>
  writeRuleDrafts(withRuleDraft(loadRuleDrafts(store), elementId, rulePath, source), store);

const readElements = (store?: Partial<PreferenceStore>): { store: ElementOverrideStore; diagnostics: readonly Diagnostic[] } => {
  const resolved = resolve(store);
  if (!resolved) return { store: empty(), diagnostics: [] };
  try {
    const source = resolved.storage.getItem(ELEMENT_KEY) ?? resolved.storage.getItem(LEGACY_ELEMENT_KEY);
    return source ? migrateStoredOverrides(JSON.parse(source), definitionsFor(resolved.catalog), resolved.tokenRegistry) : { store: empty(), diagnostics: [] };
  } catch {
    return {
      store: empty(),
      diagnostics: [{ code: "preferences.quarantined", message: "Saved Element preferences could not be parsed; no saved values were applied.", repair: "Reset Framework preferences or choose new listed values.", channels: ["elements", "context"] }],
    };
  }
};
const writeElements = (value: ElementOverrideStore, store?: Partial<PreferenceStore>) => {
  const resolved = resolve(store);
  if (!resolved) return { ok: false as const, diagnostics: [] as readonly Diagnostic[] };
  const ok = saveSettings({
    storage: resolved.storage, ...elementStore(resolved.catalog, resolved.tokenRegistry),
  }, Object.keys(value.entries).length ? JSON.stringify(value) : null);
  return ok ? { ok: true as const, diagnostics: [] as readonly Diagnostic[] }
    : { ok: false as const, diagnostics: [{ code: "preferences.write", message: "Element preferences could not be saved.", repair: "Allow local storage or retry in a writable browser context.", channels: ["preview", "elements", "context"] }] as readonly Diagnostic[] };
};

export type LoadedPreferences = { elementDiffs: ElementOverrideStore; primitiveDiffs: Record<string, string>; diagnostics: readonly Diagnostic[] };
export const loadFrameworkPreferences = (store?: Partial<PreferenceStore>): LoadedPreferences => {
  const loaded = readElements(store);
  const primitives = loadPrimitiveDiffs(store);
  return { elementDiffs: loaded.store, primitiveDiffs: primitives.primitiveDiffs, diagnostics: [...loaded.diagnostics, ...primitives.diagnostics] };
};

export const loadPrimitiveDiffs = (store?: Partial<PreferenceStore>): Pick<LoadedPreferences, "primitiveDiffs" | "diagnostics"> => {
  const resolved = resolve(store);
  if (!resolved) return { primitiveDiffs: {}, diagnostics: [] };
  try {
    const source = resolved.storage.getItem(PRIMITIVE_KEY);
    if (!source) return { primitiveDiffs: {}, diagnostics: [] };
    const primitive = parsePrimitiveOverrides(JSON.parse(source));
    return primitive.success
      ? { primitiveDiffs: { ...primitive.data.values }, diagnostics: [] }
      : { primitiveDiffs: {}, diagnostics: primitive.diagnostics };
  } catch {
    return { primitiveDiffs: {}, diagnostics: [{ code: "primitive-store.quarantined", message: "Saved Primitive differences could not be parsed.", repair: "Reset Primitive preferences.", channels: ["preview", "tokens", "elements", "context"] }] };
  }
};

export const savePrimitiveDiffs = (diffs: Record<string, string>, store?: Partial<PreferenceStore>) => {
  const resolved = resolve(store);
  const parsed = parsePrimitiveOverrides({ schemaVersion: 1, values: diffs });
  if (!resolved || !parsed.success) return { ok: false as const, diagnostics: parsed.success ? [] : parsed.diagnostics };
  const ok = saveSettings({
    storage: resolved.storage, ...primitiveStore,
  }, Object.keys(diffs).length ? JSON.stringify(parsed.data) : null);
  return { ok, diagnostics: [] as readonly Diagnostic[] };
};

export const nextElementSelection = (
  current: ElementOverrideStore,
  definition: ElementDefinition,
  rulePath: string,
  property: string,
  value: SelectedValue,
  tokenRegistry?: TokenRegistry,
): { success: true; store: ElementOverrideStore } | { success: false; diagnostics: readonly Diagnostic[] } => {
  const relativeRuleId = rulePath.slice(definition.id.length + 1);
  const rule = authoredRules(definition).find((item) => item.key === relativeRuleId)?.rule;
  const declaration = rule?.declarations[property];
  if (!declaration || !selectedValueIsAllowed(value, declaration, tokenRegistry)) return {
    success: false,
    diagnostics: [{ code: declaration?.control.kind === "length" ? "preferences.length" : "preferences.value", message: declaration?.control.kind === "length" ? `${rulePath}/${property} is not a safe reviewed CSS length.` : `${rulePath}/${property} is not an authored option.`, repair: declaration?.control.kind === "length" ? `Enter ${declaration.control.allowNegative ? "a signed" : "a nonnegative"} finite number with an admitted CSS length unit, unitless 0${declaration.control.keywords ? `, or ${declaration.control.keywords.join("/")}` : ""}; functions and percentages are not allowed.` : "Choose an exact listed value.", channels: ["preview", "elements", "context"], elementId: definition.id, ruleId: rulePath, property }],
  };
  const next = cloneStore(current);
  const entry = next.entries[definition.id] ?? { version: definition.version, rules: {} };
  const values = entry.rules[rulePath] ?? {};
  if (differsFromStarter(definition, relativeRuleId, property, value)) values[property] = value;
  else delete values[property];
  if (Object.keys(values).length) entry.rules[rulePath] = values;
  else delete entry.rules[rulePath];
  if (Object.keys(entry.rules).length || entry.css) next.entries[definition.id] = entry;
  else delete next.entries[definition.id];
  return { success: true, store: next };
};

/** Store authored source bytes only when their normalized declarations differ from Starter. */
export const nextRuleDeclarationSource = (
  current: ElementOverrideStore,
  definition: ElementDefinition,
  rulePath: string,
  source: string,
  starterSource: string,
): ElementOverrideStore => {
  const next = cloneStore(current);
  const entry = next.entries[definition.id] ?? { version: definition.version, rules: {} };
  const normalized = (value: string) => {
    const parsed = parseCssDeclarationList(value);
    return parsed.success ? parsed.source : value;
  };
  if (normalized(source) === normalized(starterSource)) delete entry.css?.[rulePath];
  else (entry.css ??= {})[rulePath] = source;
  if (entry.css && !Object.keys(entry.css).length) delete entry.css;
  if (Object.keys(entry.rules).length || entry.css) next.entries[definition.id] = entry;
  else delete next.entries[definition.id];
  return next;
};

export const saveElementDiffs = (diffs: ElementOverrideStore, store?: Partial<PreferenceStore>) => {
  const resolved = resolve(store);
  const validated = migrateStoredOverrides(diffs, resolved ? definitionsFor(resolved.catalog) : [], resolved?.tokenRegistry);
  return validated.diagnostics.length ? { ok: false as const, diagnostics: validated.diagnostics } : writeElements(validated.store, store);
};
/** Remove the saved edits and drafts of these Elements. The result reports the edits write only. */
const resetElements = (elementIds: readonly string[], store?: Partial<PreferenceStore>) => {
  const next = cloneStore(readElements(store).store);
  for (const elementId of elementIds) delete next.entries[elementId];
  const written = writeElements(next, store);
  const drafts = structuredClone(loadRuleDrafts(store));
  for (const elementId of elementIds) delete drafts.entries[elementId];
  writeRuleDrafts(drafts, store);
  return written;
};
export const resetElement = (elementId: string, store?: Partial<PreferenceStore>) => resetElements([elementId], store);
export const resetIntentGroup = (groupId: string, catalog: ElementCatalog, store?: Partial<PreferenceStore>) =>
  resetElements(definitionsFor(catalog).filter((entry) => entry.group === groupId).map((entry) => entry.id), store);
export const resetFramework = (store?: Partial<PreferenceStore>) => {
  const resolved = resolve(store);
  if (!resolved) return { ok: false as const };
  const elements = writeElements(empty(), resolved);
  const primitives = savePrimitiveDiffs({}, resolved);
  const drafts = writeRuleDrafts(emptyDrafts(), resolved);
  return { ok: elements.ok && primitives.ok && drafts };
};
