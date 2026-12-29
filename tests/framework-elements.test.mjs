import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { buildElementCatalog } from "../src/framework/catalog/index.ts";
import { actionsTreatments } from "../src/framework/treatments/actions/index.ts";
import { compileFramework } from "../src/framework/compiler/index.ts";
import { createFrameworkController } from "../src/framework/controller/index.ts";
import { parseRuleDeclarations, serializeRuleDeclarations } from "../src/framework/element-authoring/index.ts";
import { effectiveDeclarationIndex } from "../src/framework/css-declarations/index.ts";
import { loadFrameworkPreferences, loadRuleDrafts, nextElementSelection, saveRuleDraft, withRuleDraft } from "../src/framework/preferences/index.ts";
import { migrateStoredOverrides } from "../src/framework/model/index.ts";

const evidence = Object.fromEntries(["definition", "baseline", "nativeBehavior", "keyboard", "focus", "parity"].map((key) =>
  [key, { status: "pass", reference: `tests/${key}`, checkedAt: "2026-07-23" }]));
const guidance = (id, version = "1.0.0") => ({
  id,
  title: id === "a" ? "Link" : id === "button" ? "Button" : "Navigation",
  group: id === "nav" ? "Structure" : "Actions",
  tags: [id],
  capability: id === "nav" ? "structure" : "interactive",
  kind: id === "a" ? "actions" : "native",
  purpose: "Preserve native semantics.",
  treatment: "Use Framework tokens.",
  use: ["Use native HTML."],
  avoid: "Do not replace native behavior.",
  constraints: ["Preserve semantics."],
  accessibility: ["Preserve keyboard and focus behavior."],
  variants: id === "a" ? [{ name: "quiet", when: "Supporting action." }] : id === "button" ? [{ name: "secondary", when: "Secondary action." }] : [],
  defaultVariant: id === "a" || id === "button" ? "default" : undefined,
  semanticHtml: id === "a" ? '<a href="/">Home</a>' : id === "button" ? '<button type="button">Save</button>' : "<nav></nav>",
  version,
  baseline: { status: "widely-available", source: "mdn", sourceUrl: `https://developer.mozilla.org/${id}`, checkedAt: "2026-07-23" },
  activationEvidence: version.startsWith("1.") ? evidence : undefined,
  deprecated: false,
  order: id === "a" ? 10 : id === "button" ? 20 : 30,
  sourceUrl: `https://developer.mozilla.org/${id}`,
});
const primitiveDefaults = {
  "semantic.primary": "#1d4ed8",
  "semantic.action": "#2563eb",
  "semantic.surface": "#ffffff",
  "semantic.text": "#111827",
  "semantic.border": "#c7d2fe",
  "semantic.focus": "#2563eb",
  "typography.m": "1rem",
  "radius.m": "0.5rem",
  "spacing.3xs": "0.5rem",
  "spacing.s": "0.75rem",
};
const tokenRegistry = new Map(Object.keys(primitiveDefaults).map((id) => [id, id.startsWith("semantic.") ? "color" : "dimension"]));
const catalogResult = buildElementCatalog({
  guidance: [guidance("a"), guidance("button"), guidance("nav", "0.0.0")],
  treatments: actionsTreatments,
  tokens: tokenRegistry,
});
assert.equal(catalogResult.success, true, JSON.stringify(catalogResult.diagnostics));
const catalog = catalogResult.data;
const tokens = Object.entries(primitiveDefaults).map(([id, value]) => ({
  id,
  cssName: `--${id.replaceAll(".", "-")}`,
  value,
  type: id.startsWith("semantic.") ? "color" : "dimension",
}));
const input = () => ({
  catalog,
  primitiveDefaults,
  identity: { id: "techies", name: "Techies Framework" },
  sourceRevision: "test",
});
const memoryStorage = () => {
  const values = new Map();
  return { values, storage: { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => values.set(key, value), removeItem: (key) => values.delete(key) } };
};

test("catalog-driven compiler emits Active Treatments and excludes Native entries", () => {
  const compilation = compileFramework(input());
  assert.equal(compilation.artifacts.elements.available, true, JSON.stringify(compilation.diagnostics));
  assert.match(compilation.artifacts.elements.value.value, /a\/base/);
  assert.match(compilation.artifacts.elements.value.value, /button\/base/);
  assert.doesNotMatch(compilation.artifacts.elements.value.value, /nav\/base/);
  assert.match(compilation.artifacts.context.value.value, /Element Treatments/);
  assert.match(compilation.artifacts.context.value.value, /https:\/\/techies\.tools/);
});

test("generic declaration authoring resolves immutable Treatment Rule Paths", () => {
  const serialized = serializeRuleDeclarations({ catalog, rulePath: "button/base", tokens });
  assert.equal(serialized.success, true, JSON.stringify(serialized.diagnostics));
  assert.match(serialized.data, /background-color: var\(--semantic-action\);/);
  const parsed = parseRuleDeclarations({ catalog, rulePath: "button/base", source: serialized.data, tokens });
  assert.equal(parsed.success, true, JSON.stringify(parsed.diagnostics));
  assert.equal(parsed.data.rulePath, "button/base");
  assert.deepEqual(parsed.data.values["background-color"], { kind: "token", family: "semantic", name: "action" });
  assert.equal(parseRuleDeclarations({ catalog, rulePath: "button/missing", source: "color: red;", tokens }).success, false);
});

test("declaration authoring accepts arbitrary CSS without Catalog property or value validation", () => {
  for (const source of [
    "display: none;",
    "display: definitely-not-a-catalog-or-browser-value;",
    "background-color: var(--semantic-action) !important;",
    "background-color: red;",
    "background-color: var(--semantic-action); background-color: var(--semantic-primary);",
    "inline-size: min(100%, 42rem); transform: translateY(-1px);",
  ]) {
    const parsed = parseRuleDeclarations({ catalog, rulePath: "button/base", source, tokens });
    assert.equal(parsed.success, true, source);
  }
});

test("effective declaration order respects importance, CSS property casing, and custom-property casing", () => {
  const declarations = [
    { property: "COLOR", value: "red", important: true },
    { property: "color", value: "blue", important: false },
    { property: "--Tone", value: "red", important: false },
    { property: "--tone", value: "blue", important: true },
  ];
  assert.equal(effectiveDeclarationIndex(declarations, "color"), 0);
  assert.equal(effectiveDeclarationIndex(declarations, "--Tone"), 2);
  assert.equal(effectiveDeclarationIndex(declarations, "--tone"), 3);
});

test("v2 preferences store absolute Rule Paths and prune Starter values", () => {
  const definition = { ...catalog.get("a"), definition: catalog.get("a").definition };
  const changed = nextElementSelection(
    { schemaVersion: 2, entries: {} },
    definition,
    "a/base",
    "text-decoration-line",
    { kind: "choice", value: "none" },
    tokenRegistry,
  );
  assert.equal(changed.success, true);
  assert.deepEqual(changed.store.entries.a.rules["a/base"]["text-decoration-line"], { kind: "choice", value: "none" });
  const pruned = nextElementSelection(changed.store, definition, "a/base", "text-decoration-line", { kind: "choice", value: "underline" }, tokenRegistry);
  assert.equal(pruned.success, true);
  assert.deepEqual(pruned.store, { schemaVersion: 2, entries: {} });
});

test("v1 preferences migrate to v2 Rule Paths and rewrite on the next valid edit", () => {
  const { values, storage } = memoryStorage();
  values.set("techies-tools:framework:element-diffs:v1", JSON.stringify({
    schemaVersion: 1,
    entries: { a: { version: "1.0.0", rules: { base: { "text-decoration-line": { kind: "choice", value: "none" } } } } },
  }));
  const loaded = loadFrameworkPreferences({ storage, catalog, tokenRegistry });
  assert.equal(loaded.elementDiffs.schemaVersion, 2);
  assert.deepEqual(loaded.elementDiffs.entries.a.rules["a/base"]["text-decoration-line"], { kind: "choice", value: "none" });
  const controller = createFrameworkController(input(), { storage, catalog });
  controller.select("a", "base", "text-decoration-line", { kind: "choice", value: "underline" });
  assert.equal(values.has("techies-tools:framework:element-diffs:v1"), false);
});

test("v1 declaration drafts migrate to absolute Rule Paths and rewrite on the next valid edit", () => {
  const { values, storage } = memoryStorage();
  values.set("techies-tools:framework:rule-drafts:v1", JSON.stringify({
    schemaVersion: 1,
    entries: { button: { hover: "background-color: var(--semantic-primary);" } },
  }));
  const loaded = loadRuleDrafts({ storage, catalog });
  assert.equal(loaded.schemaVersion, 2);
  assert.equal(loaded.entries.button["button/hover"], "background-color: var(--semantic-primary);");
  saveRuleDraft("button", "button/hover", "background-color: var(--semantic-action);", { storage, catalog });
  assert.equal(values.has("techies-tools:framework:rule-drafts:v1"), false);
  assert.equal(JSON.parse(values.get("techies-tools:framework:rule-drafts:v2")).entries.button["button/hover"], "background-color: var(--semantic-action);");
});

test("a rule draft change returns a new store and drops an Element left with no drafts", () => {
  const start = { schemaVersion: 2, entries: { button: { "button/hover": "color: red" } } };
  const set = withRuleDraft(start, "button", "button/focus", "color: blue");
  assert.deepEqual(set.entries.button, { "button/hover": "color: red", "button/focus": "color: blue" });
  assert.deepEqual(start.entries.button, { "button/hover": "color: red" }, "the store passed in stays unchanged");
  const partly = withRuleDraft(set, "button", "button/hover", null);
  assert.deepEqual(partly.entries, { button: { "button/focus": "color: blue" } });
  assert.deepEqual(withRuleDraft(partly, "button", "button/focus", null).entries, {}, "an Element with no drafts left is removed");
  assert.deepEqual(withRuleDraft(start, "a", "a/base", null), start, "clearing a draft that is not there changes nothing");
});

test("stored differences revalidate across backward-compatible Treatment versions and quarantine major changes", () => {
  const base = { ...catalog.get("a"), definition: catalog.get("a").definition };
  const stored = {
    schemaVersion: 2,
    entries: { a: { version: "1.0.0", rules: { "a/base": { "text-decoration-line": { kind: "choice", value: "none" } } } } },
  };
  const minor = migrateStoredOverrides(stored, [{ ...base, version: "1.1.0" }], tokenRegistry);
  assert.equal(minor.diagnostics.length, 0);
  assert.equal(minor.store.entries.a.version, "1.1.0");
  const major = migrateStoredOverrides(stored, [{ ...base, version: "2.0.0" }], tokenRegistry);
  assert.ok(major.diagnostics.some((item) => item.code === "element-store.version"));
  assert.equal(major.store.entries.a, undefined);
});

test("controller edits a generic Rule Path, persists once, and reloads exact source", () => {
  const { storage } = memoryStorage();
  const controller = createFrameworkController({ ...input(), primitiveDefaults: undefined, primitiveTokens: tokens }, { storage, catalog });
  const source = "background-color: var(--semantic-primary);";
  const changed = controller.editRuleDeclarations("button", "hover", source);
  assert.equal(changed.artifacts.elements.available, true, JSON.stringify(changed.diagnostics));
  assert.match(changed.artifacts.elements.value.value, /background-color: var\(--semantic-primary\)/);
  const reloaded = createFrameworkController({ ...input(), primitiveDefaults: undefined, primitiveTokens: tokens }, { storage, catalog });
  assert.equal(reloaded.ruleDeclarationSource("button", "hover").data, source);
});

test("source that escapes the locked declaration boundary retains the last valid Preview and CSS", () => {
  const { storage } = memoryStorage();
  const controller = createFrameworkController({ ...input(), primitiveDefaults: undefined, primitiveTokens: tokens }, { storage, catalog });
  const before = controller.current().preview.value.css;
  const beforeElements = controller.current().artifacts.elements.value.value;
  const invalid = controller.editRuleDeclarations("button", "hover", "background-color: red; } body { color: blue;");
  assert.equal(invalid.preview.available, true);
  assert.equal(invalid.preview.value.css, before);
  assert.equal(invalid.artifacts.elements.available, true);
  assert.equal(invalid.artifacts.elements.value.value, beforeElements);
  assert.ok(invalid.diagnostics.some((item) => item.code.startsWith("authoring.")));
});

test("validated CSS-source rules retain arbitrary declarations when a contrast repair is accepted", () => {
  const { values, storage } = memoryStorage();
  const controller = createFrameworkController({
    ...input(),
    primitiveDefaults: { ...primitiveDefaults, "semantic.action": "#ffffff", "semantic.surface": "#ffffff" },
  }, { storage, catalog });
  const original = controller.ruleDeclarationSource("button", "base");
  assert.equal(original.success, true);
  const editedSource = original.data
    .replace("color: var(--semantic-surface);", "COLOR: var(--semantic-surface) !important;\ncolor: var(--semantic-text);")
    .replace("border-style: solid;", "border-style: dashed;");
  const edited = controller.editRuleDeclarations("button", "base", `${editedSource}\ntransform: translateY(-1px);`);
  const advisory = edited.accessibilityAdvisories.find((item) => item.id === "button-base-text");
  assert.ok(advisory);
  assert.ok(advisory.repairs.length > 0);
  const before = edited.artifacts.elements.value.value;
  const repair = advisory.repairs.find((item) => item.property === "color");
  assert.ok(repair);
  const repaired = controller.acceptAccessibilityRepair(repair);
  assert.equal(repaired.artifacts.elements.available, true);
  assert.notEqual(repaired.artifacts.elements.value.value, before);
  assert.match(repaired.artifacts.elements.value.value, /transform: translateY\(-1px\)/);
  assert.match(repaired.artifacts.elements.value.value, /color: var\(--semantic-text\);/);
  assert.match(repaired.artifacts.elements.value.value, new RegExp(`COLOR: var\\(--${repair.tokenId.replace(".", "-")}\\) !important;`));
  assert.equal(repaired.accessibilityAdvisories.some((item) => item.id === "button-base-text"), false);
  const persisted = JSON.parse(values.get("techies-tools:framework:element-diffs:v2"));
  assert.match(persisted.entries.button.css["button/base"], /transform: translateY\(-1px\)/);
  assert.match(persisted.entries.button.css["button/base"], /!important/);
});

const draftKey = "techies-tools:framework:rule-drafts:v2";
const storageWithBlockedDrafts = () => {
  const { values, storage } = memoryStorage();
  const state = { blocked: true };
  const blocked = (key) => { if (state.blocked && key === draftKey) throw new DOMException("Quota exceeded", "QuotaExceededError"); };
  return {
    values,
    state,
    storage: {
      getItem: storage.getItem,
      setItem: (key, value) => { blocked(key); storage.setItem(key, value); },
      removeItem: (key) => { blocked(key); storage.removeItem(key); },
    },
  };
};

test("a draft that cannot be saved shows an error on its rule editor and stays in the editor", () => {
  const { storage } = storageWithBlockedDrafts();
  const controller = createFrameworkController({ ...input(), primitiveDefaults: undefined, primitiveTokens: tokens }, { storage, catalog });
  const draft = "background-color: red; } body { color: blue;";
  const invalid = controller.editRuleDeclarations("button", "hover", draft);
  const issue = invalid.diagnostics.find((item) => item.code === "preferences.draft-write");
  assert.ok(issue, JSON.stringify(invalid.diagnostics));
  assert.equal(issue.elementId, "button");
  assert.equal(issue.ruleId, "button/hover");
  assert.equal(issue.severity, "error");
  assert.equal(invalid.diagnostics[0], issue, "the save error is the issue the rule editor shows first");
  const cssIssue = invalid.diagnostics.find((item) => item.code.startsWith("authoring."));
  assert.ok(cssIssue);
  assert.equal(issue.message, cssIssue.message, "the editor still says what is wrong with the CSS");
  assert.match(issue.repair, /could not be saved in this browser/);
  assert.equal(controller.ruleDeclarationSource("button", "hover").data, draft);
});

test("the unsaved-draft error stays on its rule through later updates until the draft saves", () => {
  const { storage, state } = storageWithBlockedDrafts();
  const controller = createFrameworkController({ ...input(), primitiveDefaults: undefined, primitiveTokens: tokens }, { storage, catalog });
  controller.editRuleDeclarations("button", "hover", "background-color: red; } body { color: blue;");
  const unsavedOn = (compilation, rulePath) => compilation.diagnostics.some((item) => item.code === "preferences.draft-write" && item.ruleId === rulePath);
  assert.ok(unsavedOn(controller.validateForExport(), "button/hover"), "an export check keeps the error");
  assert.ok(unsavedOn(controller.editRuleDeclarations("button", "base", "color: red; }"), "button/hover"), "a rejected edit elsewhere keeps the error");
  state.blocked = false;
  const saved = controller.editRuleDeclarations("button", "hover", "background-color: red; } body { color: blue;");
  assert.equal(unsavedOn(saved, "button/hover"), false, "the error goes once the draft saves");
});

test("a valid edit whose old draft cannot be cleared says so on the rule editor and does not show the old draft", () => {
  const { storage, state } = storageWithBlockedDrafts();
  state.blocked = false;
  const controller = createFrameworkController({ ...input(), primitiveDefaults: undefined, primitiveTokens: tokens }, { storage, catalog });
  controller.editRuleDeclarations("button", "hover", "background-color: red; } body { color: blue;");
  state.blocked = true;
  const source = "background-color: var(--semantic-primary);";
  const valid = controller.editRuleDeclarations("button", "hover", source);
  assert.equal(valid.artifacts.elements.available, true);
  const issue = valid.diagnostics.find((item) => item.code === "preferences.draft-clear");
  assert.ok(issue, JSON.stringify(valid.diagnostics));
  assert.equal(issue.ruleId, "button/hover");
  assert.equal(issue.severity, "warning");
  assert.ok(Object.isFrozen(valid.diagnostics), "the result is frozen like every other current state");
  assert.equal(controller.ruleDeclarationSource("button", "hover").data, source);
  const exported = controller.validateForExport();
  assert.ok(exported.diagnostics.some((item) => item.code === "preferences.draft-clear"), "the warning stays while the old draft is still stored");
  assert.equal(exported.artifacts.elements.available, true);
  const otherRule = controller.editRuleDeclarations("button", "base", "color: red; }");
  assert.ok(otherRule.diagnostics.some((item) => item.code === "preferences.draft-clear" && item.ruleId === "button/hover"), "a rejected edit elsewhere keeps the warning");
  state.blocked = false;
  const cleared = controller.editRuleDeclarations("button", "hover", source);
  assert.equal(cleared.diagnostics.some((item) => item.code === "preferences.draft-clear"), false, "a later successful clean-up removes the warning");
});

test("a valid edit with no stored old draft shows no old-draft warning while storage refuses drafts", () => {
  const { storage } = storageWithBlockedDrafts();
  const controller = createFrameworkController({ ...input(), primitiveDefaults: undefined, primitiveTokens: tokens }, { storage, catalog });
  const valid = controller.editRuleDeclarations("button", "hover", "background-color: var(--semantic-primary);");
  assert.equal(valid.artifacts.elements.available, true);
  assert.equal(valid.diagnostics.some((item) => item.code === "preferences.draft-clear"), false, JSON.stringify(valid.diagnostics));
});

test("a reset clears the old-draft warning", () => {
  const { storage, state } = storageWithBlockedDrafts();
  state.blocked = false;
  const controller = createFrameworkController({ ...input(), primitiveDefaults: undefined, primitiveTokens: tokens }, { storage, catalog });
  controller.editRuleDeclarations("button", "hover", "background-color: red; } body { color: blue;");
  state.blocked = true;
  const valid = controller.editRuleDeclarations("button", "hover", "background-color: var(--semantic-primary);");
  assert.ok(valid.diagnostics.some((item) => item.code === "preferences.draft-clear"));
  state.blocked = false;
  const reset = controller.resetElement("button");
  assert.equal(reset.diagnostics.some((item) => item.code === "preferences.draft-clear"), false);
});

for (const [name, reset] of [
  ["the rule's element", (controller) => controller.resetElement("button")],
  ["the rule's group", (controller) => controller.resetGroup("Actions")],
  ["the framework", (controller) => controller.resetFramework()],
]) {
  test(`resetting ${name} while draft storage refuses writes keeps the old draft out of the editor and keeps its warning`, () => {
    const { storage, state, values } = storageWithBlockedDrafts();
    state.blocked = false;
    const controller = createFrameworkController({ ...input(), primitiveDefaults: undefined, primitiveTokens: tokens }, { storage, catalog });
    const before = controller.ruleDeclarationSource("button", "hover");
    assert.equal(before.success, true);
    const old = "background-color: red; } body { color: blue;";
    controller.editRuleDeclarations("button", "hover", old);
    state.blocked = true;
    controller.editRuleDeclarations("button", "hover", "background-color: var(--semantic-primary);");
    const result = reset(controller);
    const after = controller.ruleDeclarationSource("button", "hover");
    assert.equal(after.success, true);
    assert.equal(after.data, before.data, "the editor shows the starter CSS, not the old draft");
    assert.equal(result.diagnostics.some((item) => item.ruleId === "button/hover" && item.code.startsWith("authoring.")), false, JSON.stringify(result.diagnostics));
    assert.ok(result.diagnostics.some((item) => item.code === "preferences.draft-clear" && item.ruleId === "button/hover"), JSON.stringify(result.diagnostics));
    state.blocked = false;
    const allowed = reset(controller);
    assert.equal(allowed.diagnostics.some((item) => item.code === "preferences.draft-clear"), false, JSON.stringify(allowed.diagnostics));
    assert.equal(JSON.parse(values.get(draftKey) ?? "{\"entries\":{}}").entries?.button, undefined, "the stored draft is gone");
  });
}

test("a reset that cannot remove a stored draft adds the old-draft warning", () => {
  const { storage, state } = storageWithBlockedDrafts();
  state.blocked = false;
  const controller = createFrameworkController({ ...input(), primitiveDefaults: undefined, primitiveTokens: tokens }, { storage, catalog });
  const before = controller.ruleDeclarationSource("button", "hover").data;
  controller.editRuleDeclarations("button", "hover", "background-color: red; } body { color: blue;");
  state.blocked = true;
  const result = controller.resetElement("button");
  assert.equal(controller.ruleDeclarationSource("button", "hover").data, before);
  assert.equal(result.diagnostics.some((item) => item.ruleId === "button/hover" && item.code.startsWith("authoring.")), false, JSON.stringify(result.diagnostics));
  assert.ok(result.diagnostics.some((item) => item.code === "preferences.draft-clear" && item.ruleId === "button/hover"), JSON.stringify(result.diagnostics));
});

test("resetting another element keeps an unsaved draft and its error on its rule", () => {
  const { storage } = storageWithBlockedDrafts();
  const controller = createFrameworkController({ ...input(), primitiveDefaults: undefined, primitiveTokens: tokens }, { storage, catalog });
  const draft = "background-color: red; } body { color: blue;";
  controller.editRuleDeclarations("button", "hover", draft);
  const reset = controller.resetElement("a");
  assert.equal(controller.ruleDeclarationSource("button", "hover").data, draft, "the typed draft stays in the editor");
  assert.ok(reset.diagnostics.some((item) => item.code === "preferences.draft-write" && item.ruleId === "button/hover"), JSON.stringify(reset.diagnostics));
});

test("resetting another element keeps the old-draft warning and does not bring the old draft back", () => {
  const { storage, state } = storageWithBlockedDrafts();
  state.blocked = false;
  const controller = createFrameworkController({ ...input(), primitiveDefaults: undefined, primitiveTokens: tokens }, { storage, catalog });
  controller.editRuleDeclarations("button", "hover", "background-color: red; } body { color: blue;");
  state.blocked = true;
  const source = "background-color: var(--semantic-primary);";
  controller.editRuleDeclarations("button", "hover", source);
  const reset = controller.resetElement("a");
  assert.equal(controller.ruleDeclarationSource("button", "hover").data, source, "the saved valid CSS stays in the editor");
  assert.ok(reset.diagnostics.some((item) => item.code === "preferences.draft-clear" && item.ruleId === "button/hover"), JSON.stringify(reset.diagnostics));
});

test("resetting another element keeps an unsaved draft typed after an old draft could not be cleared", () => {
  const { storage, state } = storageWithBlockedDrafts();
  state.blocked = false;
  const controller = createFrameworkController({ ...input(), primitiveDefaults: undefined, primitiveTokens: tokens }, { storage, catalog });
  controller.editRuleDeclarations("button", "hover", "background-color: red; } body { color: blue;");
  state.blocked = true;
  controller.editRuleDeclarations("button", "hover", "background-color: var(--semantic-primary);");
  const typed = "background-color: blue; } main { color: red;";
  controller.editRuleDeclarations("button", "hover", typed);
  const reset = controller.resetElement("a");
  assert.equal(controller.ruleDeclarationSource("button", "hover").data, typed, "the typed draft stays in the editor");
  assert.ok(reset.diagnostics.some((item) => item.code === "preferences.draft-write" && item.ruleId === "button/hover"), JSON.stringify(reset.diagnostics));
  assert.ok(reset.diagnostics.some((item) => item.code === "preferences.draft-clear" && item.ruleId === "button/hover"), JSON.stringify(reset.diagnostics));
});

test("resetting a group without the element keeps its unsaved draft", () => {
  const { storage } = storageWithBlockedDrafts();
  const controller = createFrameworkController({ ...input(), primitiveDefaults: undefined, primitiveTokens: tokens }, { storage, catalog });
  const draft = "background-color: red; } body { color: blue;";
  controller.editRuleDeclarations("button", "hover", draft);
  const reset = controller.resetGroup("Structure");
  assert.equal(controller.ruleDeclarationSource("button", "hover").data, draft);
  assert.ok(reset.diagnostics.some((item) => item.code === "preferences.draft-write" && item.ruleId === "button/hover"), JSON.stringify(reset.diagnostics));
});

test("resetting the element's own group clears its unsaved draft", () => {
  const { storage } = storageWithBlockedDrafts();
  const controller = createFrameworkController({ ...input(), primitiveDefaults: undefined, primitiveTokens: tokens }, { storage, catalog });
  controller.editRuleDeclarations("button", "hover", "background-color: red; } body { color: blue;");
  const reset = controller.resetGroup("Actions");
  assert.equal(reset.diagnostics.some((item) => item.code === "preferences.draft-write"), false, JSON.stringify(reset.diagnostics));
});

test("rule editor matches diagnostics by the full Rule Path the controller reports", () => {
  const editor = readFileSync(join(import.meta.dirname, "..", "src", "components", "dashboard", "TreatmentCssEditor.astro"), "utf8");
  assert.match(editor, /item\.ruleId === rulePath/);
  assert.match(editor, /const rulePath = `\$\{elementId\}\/\$\{ruleId\}`/);
});

test("after a rejected edit the controller's current state keeps the unsaved-draft error, as when the editor switches rules", () => {
  const { storage } = storageWithBlockedDrafts();
  const controller = createFrameworkController({ ...input(), primitiveDefaults: undefined, primitiveTokens: tokens }, { storage, catalog });
  const before = controller.current().preview.value.css;
  const rejected = controller.editRuleDeclarations("button", "hover", "background-color: red; } body { color: blue;");
  const current = controller.current();
  assert.equal(current, rejected, "current() returns what the rejected edit returned");
  assert.ok(current.diagnostics.some((item) => item.code === "preferences.draft-write" && item.ruleId === "button/hover"));
  assert.equal(current.preview.value.css, before, "the last valid Preview stays applied");
});

test("a rejected save clears from the current state once a later edit applies", () => {
  const { values, storage: base } = memoryStorage();
  let refuse = true;
  const storage = { ...base, setItem: (key, value) => { if (refuse && key.includes("element-diffs")) throw new DOMException("Quota exceeded", "QuotaExceededError"); values.set(key, value); } };
  const controller = createFrameworkController(input(), { storage, catalog });
  controller.select("a", "base", "text-decoration-line", { kind: "choice", value: "none" });
  assert.ok(controller.current().diagnostics.some((item) => item.code === "preferences.write"));
  assert.ok(controller.current().diagnostics.some((item) => item.code === "accessibility.contrast"), "problems without a rule stay next to the rejection");
  refuse = false;
  controller.select("a", "base", "text-decoration-line", { kind: "choice", value: "none" });
  assert.equal(controller.current().diagnostics.some((item) => item.code === "preferences.write"), false);
});

test("a rejected edit keeps the compiler's problems for other rules in the current state", () => {
  const { values, storage } = memoryStorage();
  values.set("techies-tools:framework:element-diffs:v2", JSON.stringify({
    schemaVersion: 2,
    entries: { button: { version: "1.0.0", rules: {}, css: { "button/base": "color: red; }" } } },
  }));
  const controller = createFrameworkController({ ...input(), primitiveDefaults: undefined, primitiveTokens: tokens }, { storage, catalog });
  const baseIssue = (compilation) => compilation.diagnostics.some((item) => item.code === "element-store.css" && item.ruleId === "button/base");
  assert.ok(baseIssue(controller.validateForExport()), "the saved CSS on button/base is flagged");
  controller.editRuleDeclarations("button", "hover", "color: red; }");
  assert.ok(baseIssue(controller.current()), "the rejected edit on button/hover keeps the button/base problem");
});

test("repairing Button contrast keeps Link CSS and newer Button declarations from another tab", () => {
  const { storage } = memoryStorage();
  const tab = () => createFrameworkController({
    ...input(), primitiveDefaults: { ...primitiveDefaults, "semantic.action": "#ffffff" },
  }, { storage, catalog });
  const a = tab(), b = tab();
  const repair = b.current().accessibilityAdvisories.find(item => item.id === "button-base-text")
    .repairs.find(item => item.property === "color");
  for (const id of ["a", "button"]) {
    a.editRuleDeclarations(id, "base", a.ruleDeclarationSource(id, "base").data + "\nopacity: 0.8;");
  }
  assert.match(tab().ruleDeclarationSource("a", "base").data, /opacity/);
  const repaired = b.acceptAccessibilityRepair(repair);
  assert.equal(repaired.accessibilityAdvisories.some(item => item.id === repair.checkId), false);
  const reloaded = tab();
  for (const id of ["a", "button"]) assert.match(reloaded.ruleDeclarationSource(id, "base").data, /opacity/);
});

test("a generated control preserves another tab's CSS when it returns to its default", () => {
  const { storage } = memoryStorage();
  const tab = () => createFrameworkController(input(), { storage, catalog });
  const a = tab(), b = tab();
  a.editRuleDeclarations("a", "hover", "opacity: 0.8;");
  assert.match(tab().ruleDeclarationSource("a", "hover").data, /opacity/);
  b.select("a", "base", "text-decoration-line", { kind: "choice", value: "underline" });
  assert.match(tab().ruleDeclarationSource("a", "hover").data, /opacity/);
});

test("an old contrast suggestion cannot replace a newer colour on the same rule", () => {
  const { storage } = memoryStorage();
  const tab = () => createFrameworkController({
    ...input(), primitiveDefaults: { ...primitiveDefaults, "semantic.action": "#ffffff" },
  }, { storage, catalog });
  const a = tab(), b = tab();
  const repair = b.current().accessibilityAdvisories.find(item => item.id === "button-base-text")
    .repairs.find(item => item.property === "color");
  const source = a.ruleDeclarationSource("button", "base").data.replace("color: var(--semantic-surface);", "color: var(--semantic-text);");
  a.editRuleDeclarations("button", "base", source);
  const result = b.acceptAccessibilityRepair(repair);
  assert.ok(result.diagnostics.some(item => item.code === "accessibility.repair-invalid"));
  assert.equal(tab().ruleDeclarationSource("button", "base").data, source);
  assert.deepEqual(b.current().accessibilityAdvisories, a.current().accessibilityAdvisories);
  assert.equal(b.ruleDeclarationSource("button", "base").data, source);
  assert.deepEqual(b.validateForExport().accessibilityAdvisories, a.current().accessibilityAdvisories);
});

for (const name of ["element-diffs:v2", "element-diffs:v1", "rule-drafts:v2", "rule-drafts:v1", "primitive-diffs:v1"]) {
  const key = "techies-tools:framework:" + name;
  const backup = key + ":backup";
  const edit = (tab) => {
    if (name.startsWith("primitive")) tab.updatePrimitives({ variables: { "--radius": "5px" } }, { variables: { "--radius": "1px" } });
    else tab.editRuleDeclarations("a", "base", name.startsWith("rule-drafts") ? "color: red; }" : "color: red;");
  };
  test(name + " keeps the exact unreadable text through edits, a second tab and reset", () => {
    for (const raw of ["", " { unfinished\n", '{"schemaVersion":99,"entries":{}}']) {
      const { storage, values } = memoryStorage();
      values.set(key, raw);
      const a = createFrameworkController(input(), { storage });
      const b = createFrameworkController(input(), { storage });
      edit(a);
      assert.equal(values.get(backup), raw);
      assert.notEqual(values.get(key), raw);
      edit(b);
      assert.equal(values.get(backup), raw);
      values.set(key, "new broken data");
      a.resetFramework();
      assert.equal(values.get(backup), "new broken data");
      assert.equal(values.has(key), false);
    }
  });
  test(name + " keeps the original when a backup fails and retries on the next save", () => {
    const { storage, values } = memoryStorage();
    values.set(key, "broken");
    values.set(backup, "earlier");
    const write = storage.setItem;
    storage.setItem = (k, text) => {
      if (k === backup) throw new Error("Full");
      write(k, text);
    };
    const tab = createFrameworkController(input(), { storage });
    edit(tab);
    assert.equal(values.get(key), "broken");
    assert.equal(values.get(backup), "earlier");
    values.set(backup, "broken");
    edit(tab);
    assert.notEqual(values.get(key), "broken", "the same backup needs no second write");
    assert.equal(values.get(backup), "broken");
  });
}
