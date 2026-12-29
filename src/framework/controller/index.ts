import { mergeChangedFields } from "../../shared/changed-fields.ts";
import { compileDraftSpecimen, compileFramework, primitiveTokensFromSnapshot, type CompileFrameworkInput, type FrameworkCompilation, type PrimitiveSnapshot } from "../compiler/index.ts";
import { effectiveDeclarationIndex } from "../css-declarations/index.ts";
import { parseRuleDeclarations, serializeRuleDeclarations } from "../element-authoring/index.ts";
import { deepFreeze, valueToCss, type Diagnostic, type ParseResult, type SelectedValue } from "../model/index.ts";
import {
  loadFrameworkPreferences,
  loadPrimitiveDiffs,
  loadRuleDrafts,
  nextElementSelection,
  nextRuleDeclarationSource,
  resetElement as removeElementDiffs,
  resetFramework as removeFrameworkDiffs,
  resetIntentGroup,
  saveElementDiffs,
  savePrimitiveDiffs,
  saveRuleDraft,
  withRuleDraft,
  type PreferenceStore,
} from "../preferences/index.ts";
import { prepareAccessibilityRepair, type AccessibilityRepair } from "../accessibility/index.ts";

export type FrameworkController = {
  current(): FrameworkCompilation;
  select(elementId: string, ruleId: string, property: string, value: SelectedValue): FrameworkCompilation;
  editRuleDeclarations(elementId: string, ruleId: string, source: string): FrameworkCompilation;
  ruleDeclarationSource(elementId: string, ruleId: string): ParseResult<string>;
  resetElement(elementId: string): FrameworkCompilation;
  resetGroup(groupId: string): FrameworkCompilation;
  resetFramework(storageCleared?: boolean): FrameworkCompilation;
  updatePrimitives(snapshot: PrimitiveSnapshot, baseline?: PrimitiveSnapshot): FrameworkCompilation;
  validateForExport(): FrameworkCompilation;
  acceptAccessibilityRepair(repair: AccessibilityRepair): FrameworkCompilation;
  draftSpecimen(elementId: string): ReturnType<typeof compileDraftSpecimen>;
};

const complete = (compilation: FrameworkCompilation) => compilation.preview.available
  && compilation.artifacts.tokens.available
  && compilation.artifacts.elements.available
  && compilation.artifacts.components.available
  && compilation.artifacts.context.available;

const retainPreview = (lastValid: FrameworkCompilation, attempt: FrameworkCompilation, diagnostics: readonly Diagnostic[]): FrameworkCompilation => {
  const primitivesChanged = JSON.stringify(attempt.resolved.primitives) !== JSON.stringify(lastValid.resolved.primitives);
  const useAttemptCompilation = complete(attempt) || (attempt.artifacts.tokens.available && primitivesChanged);
  return deepFreeze({
    ...attempt,
    resolved: useAttemptCompilation ? attempt.resolved : lastValid.resolved,
    identity: useAttemptCompilation ? attempt.identity : lastValid.identity,
    preview: useAttemptCompilation ? attempt.preview : lastValid.preview,
    artifacts: {
      ...attempt.artifacts,
      tokens: attempt.artifacts.tokens.available
        ? useAttemptCompilation ? attempt.artifacts.tokens : lastValid.artifacts.tokens
        : attempt.artifacts.tokens,
      elements: attempt.artifacts.elements.available
        ? useAttemptCompilation ? attempt.artifacts.elements : lastValid.artifacts.elements
        : attempt.artifacts.elements,
      components: attempt.artifacts.components.available
        ? useAttemptCompilation ? attempt.artifacts.components : lastValid.artifacts.components
        : attempt.artifacts.components,
      context: attempt.artifacts.context.available
        ? useAttemptCompilation ? attempt.artifacts.context : lastValid.artifacts.context
        : attempt.artifacts.context,
    },
    diagnostics,
  });
};

export const createFrameworkController = (initialInput: CompileFrameworkInput, preferences: Partial<PreferenceStore> = {}): FrameworkController => {
  let input = { ...initialInput };
  let baselineSnapshot: PrimitiveSnapshot | undefined;
  const configuredStore = () => ({ ...preferences, catalog: input.catalog });
  let loaded = loadFrameworkPreferences(configuredStore());
  let drafts = loadRuleDrafts(configuredStore());
  let diffs = initialInput.elementDiffs ?? loaded.elementDiffs;
  let primitiveDiffs = { ...(initialInput.primitiveDiffs ?? {}), ...loaded.primitiveDiffs };
  const cleanInitial = compileFramework({ ...input, elementDiffs: diffs, primitiveDiffs });
  // Rules whose invalid draft browser storage refused: the draft lives only in
  // memory, and its CSS error says so until it saves, clears, or its element is reset.
  const unsavedDrafts = new Set<string>();
  // The rule editor shows one problem, so the storage notice rides on the CSS
  // error: the message still says what is wrong, the repair adds the notice.
  const unsavedDraftDiagnostic = (elementId: string, rulePath: string, cssIssue: Diagnostic | undefined): Diagnostic => ({
    ...(cssIssue ?? { message: "This CSS is not valid yet.", repair: "Fix the CSS so it applies.", channels: ["preview", "elements", "context"] }),
    code: "preferences.draft-write",
    repair: `${cssIssue?.repair ?? "Fix the CSS so it applies."} This draft could not be saved in this browser and will be lost on reload: copy it before reloading, or allow site storage.`,
    elementId,
    ruleId: rulePath,
    severity: "error",
  });
  // Rules whose older draft stayed in storage after a valid edit: the warning
  // stays on the rule until a later edit or a reset removes that stored draft.
  const unclearedDrafts = new Map<string, string>();
  const unclearedDraftDiagnostics = (): Diagnostic[] => [...unclearedDrafts].map(([rulePath, elementId]) => ({
    code: "preferences.draft-clear",
    message: "Your change is saved, but an older draft could not be removed and may come back on reload.",
    repair: "Allow site storage, then edit this rule again to clear the old draft.",
    channels: ["preview", "elements", "context"],
    elementId,
    ruleId: rulePath,
    severity: "warning",
  }));
  const diagnosticsForDrafts = (tokens: FrameworkCompilation["resolved"]["primitives"]) => Object.entries(drafts.entries).flatMap(([elementId, rules]) => {
    const element = input.catalog.get(elementId);
    if (!element?.definition) return [];
    return Object.entries(rules).flatMap(([ruleId, source]) => {
      const parsed = parseRuleDeclarations({ catalog: input.catalog, rulePath: ruleId, source, tokens });
      if (parsed.success) return [];
      return unsavedDrafts.has(ruleId) ? [unsavedDraftDiagnostic(elementId, ruleId, parsed.diagnostics[0]), ...parsed.diagnostics] : parsed.diagnostics;
    });
  });
  let lastValid = complete(cleanInitial)
    ? cleanInitial
    : compileFramework({ ...input, elementDiffs: { schemaVersion: 2, entries: {} }, primitiveDiffs: {} });
  let current = loaded.diagnostics.length
    ? retainPreview(lastValid, compileFramework({ ...input, elementDiffs: diffs, primitiveDiffs, preferenceDiagnostics: loaded.diagnostics }), loaded.diagnostics)
    : cleanInitial;
  const initialDraftDiagnostics = diagnosticsForDrafts(lastValid.resolved.primitives);
  if (initialDraftDiagnostics.length) current = retainPreview(lastValid, current, [...current.diagnostics, ...initialDraftDiagnostics]);
  if (complete(current)) lastValid = current;

  const compileCandidate = (candidateDiffs = diffs, preferenceDiagnostics: readonly Diagnostic[] = []) =>
    compileFramework({ ...input, elementDiffs: candidateDiffs, primitiveDiffs, preferenceDiagnostics });
  const applyAttempt = (attempt: FrameworkCompilation) => {
    const draftDiagnostics = diagnosticsForDrafts(attempt.resolved.primitives);
    if (draftDiagnostics.length) {
      const diagnostics = [...attempt.diagnostics, ...draftDiagnostics];
      current = retainPreview(lastValid, { ...attempt, diagnostics }, diagnostics);
    } else if (complete(attempt)) {
      lastValid = attempt;
      current = attempt;
    } else {
      current = retainPreview(lastValid, attempt, attempt.diagnostics);
    }
    if (unclearedDrafts.size) current = deepFreeze({ ...current, diagnostics: [...current.diagnostics, ...unclearedDraftDiagnostics()] });
    return current;
  };
  // A reset clears the draft state of the elements it covers only. Other rules
  // keep their in-memory unsaved draft, and an old draft that could not be
  // cleared stays out of memory with its warning.
  const refresh = (covers: (elementId: string) => boolean) => {
    const previous = drafts;
    loaded = loadFrameworkPreferences(configuredStore());
    drafts = loadRuleDrafts(configuredStore());
    for (const [elementId, rules] of Object.entries(previous.entries)) {
      for (const [rulePath, source] of Object.entries(rules)) {
        if (!unsavedDrafts.has(rulePath)) continue;
        if (covers(elementId)) unsavedDrafts.delete(rulePath);
        else drafts = keepDraft(elementId, rulePath, source);
      }
    }
    for (const [rulePath, elementId] of unclearedDrafts) {
      if (covers(elementId)) unclearedDrafts.delete(rulePath);
      else if (!unsavedDrafts.has(rulePath)) drafts = keepDraft(elementId, rulePath, null);
    }
    // A covered draft still in storage is one the reset could not remove: it
    // stays out of memory, and its warning says it may come back on reload.
    for (const [elementId, rules] of Object.entries(drafts.entries)) {
      if (!covers(elementId)) continue;
      for (const rulePath of Object.keys(rules)) {
        drafts = keepDraft(elementId, rulePath, null);
        unclearedDrafts.set(rulePath, elementId);
      }
    }
    diffs = loaded.elementDiffs;
    return applyAttempt(compileCandidate(diffs, loaded.diagnostics));
  };
  const findDefinition = (id: string) => {
    const element = input.catalog.get(id);
    return element?.definition ? { ...element, definition: element.definition } : undefined;
  };
  // The in-memory draft follows the edit even when browser storage refuses it,
  // so the editor keeps the typed source for this session.
  const keepDraft = (elementId: string, rulePath: string, source: string | null) => withRuleDraft(drafts, elementId, rulePath, source);
  // A rejected edit still carries the compiler and draft problems of the other
  // rules, so their editors keep showing them. It becomes the current state, so
  // later reads see the same problems as the edit's own result. The rejected
  // rule shows only the rejection, since its editor shows one problem.
  const rejected = (rejection: readonly Diagnostic[]) => {
    const attempt = compileCandidate(diffs, loaded.diagnostics);
    const rejectedRules = new Set(rejection.flatMap((item) => item.ruleId ? [item.ruleId] : []));
    const otherRules = (item: Diagnostic) => !item.ruleId || !rejectedRules.has(item.ruleId);
    const compiled = attempt.diagnostics.filter(otherRules);
    const otherDrafts = diagnosticsForDrafts(attempt.resolved.primitives).filter(otherRules);
    const diagnostics = [...rejection, ...compiled, ...otherDrafts, ...unclearedDraftDiagnostics()];
    current = retainPreview(lastValid, { ...attempt, diagnostics }, diagnostics);
    return current;
  };

  return {
    current: () => current,
    select: (elementId, ruleId, property, value) => {
      const rulePath = `${elementId}/${ruleId}`;
      const definition = findDefinition(elementId);
      if (!definition || !input.catalog.rule(rulePath)) return rejected([{
        code: "controller.path",
        message: `${rulePath}/${property} is not an authored Element control.`,
        repair: "Use a generated control from the current Treatment Definition.",
        channels: ["preview", "elements", "context"],
        elementId,
        ruleId: rulePath,
        property,
      }]);
      const tokenRegistry = new Map(current.resolved.primitives.map((token) => [token.id, token.type] as const));
      const latest = loadFrameworkPreferences({ ...configuredStore(), tokenRegistry }).elementDiffs;
      const next = nextElementSelection(latest, definition, rulePath, property, value, tokenRegistry);
      if (!next.success) return rejected(next.diagnostics);
      const attempt = compileCandidate(next.store);
      if (!complete(attempt)) return applyAttempt(attempt);
      const saved = saveElementDiffs(next.store, { ...configuredStore(), tokenRegistry });
      if (!saved.ok) return rejected(saved.diagnostics);
      diffs = next.store;
      loaded = { ...loaded, elementDiffs: next.store, diagnostics: [] };
      return applyAttempt(attempt);
    },
    editRuleDeclarations: (elementId, ruleId, source) => {
      const rulePath = `${elementId}/${ruleId}`;
      const definition = findDefinition(elementId);
      if (!definition || !input.catalog.rule(rulePath)) return rejected([{
        code: "controller.path",
        message: `${rulePath} is not an authored Treatment Rule Path.`,
        repair: "Use a generated editor for the current Treatment Definition.",
        channels: ["preview", "elements", "context"],
        elementId,
        ruleId: rulePath,
      }]);
      const tokens = current.resolved.primitives;
      const parsed = parseRuleDeclarations({ catalog: input.catalog, rulePath, source, tokens });
      if (!parsed.success) {
        const savedDraft = saveRuleDraft(elementId, rulePath, source, configuredStore());
        if (savedDraft) {
          unsavedDrafts.delete(rulePath);
          unclearedDrafts.delete(rulePath);
        } else unsavedDrafts.add(rulePath);
        drafts = keepDraft(elementId, rulePath, source);
        return rejected(savedDraft ? parsed.diagnostics : [unsavedDraftDiagnostic(elementId, rulePath, parsed.diagnostics[0]), ...parsed.diagnostics]);
      }
      const tokenRegistry = new Map(tokens.map((token) => [token.id, token.type] as const));
      const starter = serializeRuleDeclarations({ catalog: input.catalog, rulePath, tokens });
      if (!starter.success) return rejected(starter.diagnostics);
      // Re-read through the migration boundary before replacing one rule. A
      // quarantined, unrelated persisted path must not veto this valid edit.
      const cleaned = loadFrameworkPreferences({ ...configuredStore(), tokenRegistry });
      const next = nextRuleDeclarationSource(cleaned.elementDiffs, definition, rulePath, source, starter.data);
      const attempt = compileCandidate(next, parsed.diagnostics);
      if (!complete(attempt)) return applyAttempt(attempt);
      const saved = saveElementDiffs(next, { ...configuredStore(), tokenRegistry });
      if (!saved.ok) return rejected(saved.diagnostics);
      diffs = next;
      loaded = { ...cleaned, elementDiffs: next, diagnostics: [] };
      // Valid source is persisted with the applied override. Draft storage is
      // reserved for invalid input, so an older invalid draft cannot win after
      // a valid blur commit and reload.
      unsavedDrafts.delete(rulePath);
      if (loadRuleDrafts(configuredStore()).entries[elementId]?.[rulePath] === undefined || saveRuleDraft(elementId, rulePath, null, configuredStore())) unclearedDrafts.delete(rulePath);
      else unclearedDrafts.set(rulePath, elementId);
      drafts = keepDraft(elementId, rulePath, null);
      return applyAttempt(attempt);
    },
    ruleDeclarationSource: (elementId, ruleId) => {
      const rulePath = `${elementId}/${ruleId}`;
      const definition = findDefinition(elementId);
      const resolvedRule = current.resolved.elements.find((item) => item.id === elementId)?.rules.find((item) => item.id === ruleId);
      if (!definition || !resolvedRule) return {
        success: false,
        diagnostics: [{ code: "controller.path", message: `${rulePath} is not an authored Treatment Rule Path.`, repair: "Choose a current listed rule.", channels: ["preview", "elements", "context"], elementId, ruleId: rulePath }],
      };
      const draft = drafts.entries[elementId]?.[rulePath];
      if (draft !== undefined) return { success: true, data: draft, diagnostics: [] };
      const css = diffs.entries[elementId]?.css?.[rulePath];
      if (css !== undefined) return { success: true, data: css, diagnostics: [] };
      return serializeRuleDeclarations({
        catalog: input.catalog,
        rulePath,
        values: Object.fromEntries(resolvedRule.declarations.filter((item) => item.value.kind !== "css").map((item) => [item.property, item.value])) as Readonly<Record<string, SelectedValue>>,
        tokens: current.resolved.primitives,
      });
    },
    resetElement: (elementId) => {
      removeElementDiffs(elementId, configuredStore());
      return refresh((id) => id === elementId);
    },
    resetGroup: (groupId) => {
      resetIntentGroup(groupId, input.catalog, configuredStore());
      return refresh((id) => input.catalog.get(id)?.group === groupId);
    },
    resetFramework: (storageCleared = false) => {
      if (storageCleared || removeFrameworkDiffs(configuredStore()).ok) {
        primitiveDiffs = {};
        if (baselineSnapshot) input = { ...input, primitiveSnapshot: baselineSnapshot };
      }
      return refresh(() => true);
    },
    updatePrimitives: (snapshot, baseline) => {
      if (baseline) {
        const defaults = new Map(primitiveTokensFromSnapshot(baseline).map((token) => [token.id, token.value]));
        const tokens = primitiveTokensFromSnapshot(snapshot);
        const next = Object.fromEntries(tokens
          .filter((token) => defaults.get(token.id) !== token.value)
          .map((token) => [token.id, token.value]));
        const latest = loadPrimitiveDiffs(configuredStore()).primitiveDiffs;
        const merged = mergeChangedFields(latest, primitiveDiffs, next);
        const saved = savePrimitiveDiffs(merged, configuredStore());
        if (!saved.ok) return rejected(saved.diagnostics);
        // Each scale depends on several controls. Compile the whole scale from this tab.
        baselineSnapshot = baseline;
        primitiveDiffs = next;
      }
      input = { ...input, primitiveSnapshot: snapshot, primitiveTokens: undefined, primitiveDefaults: undefined };
      return applyAttempt(compileCandidate());
    },
    validateForExport: () => applyAttempt(compileCandidate(diffs, loaded.diagnostics)),
    acceptAccessibilityRepair: (repair) => {
      const tokenRegistry = new Map(current.resolved.primitives.map((token) => [token.id, token.type] as const));
      const preferences = loadFrameworkPreferences({ ...configuredStore(), tokenRegistry });
      const latest = preferences.elementDiffs;
      const framework = compileCandidate(latest).resolved;
      const prepared = prepareAccessibilityRepair({ framework, repair });
      if (!prepared.success) {
        loaded = preferences;
        diffs = latest;
        return rejected(prepared.diagnostics);
      }
      const definition = findDefinition(prepared.data.elementId);
      if (!definition) return rejected([{
        code: "controller.path",
        message: `${prepared.data.elementId} is no longer an Active Treatment.`,
        repair: "Recalculate contrast improvements.",
        channels: ["preview", "elements", "context"],
        elementId: prepared.data.elementId,
        severity: "warning",
        portability: "app-only",
      }]);
      const cssSource = latest.entries[prepared.data.elementId]?.css?.[prepared.data.rulePath];
      let next;
      if (cssSource !== undefined) {
        const parsed = parseRuleDeclarations({ catalog: input.catalog, rulePath: prepared.data.rulePath, source: cssSource, tokens: framework.primitives });
        if (!parsed.success) return rejected(parsed.diagnostics);
        const tokenVariables = new Map(framework.primitives.map((token) => [token.id, token.cssName]));
        const repairedValue = valueToCss(prepared.data.value, tokenVariables);
        if (!repairedValue) return rejected([{
          code: "controller.repair-value",
          message: `${prepared.data.property} could not be serialized for the current Token registry.`,
          repair: "Recalculate contrast improvements.",
          channels: ["preview", "elements", "context"],
          elementId: prepared.data.elementId,
          ruleId: prepared.data.rulePath,
          property: prepared.data.property,
        }]);
        const effectiveTargetIndex = effectiveDeclarationIndex(parsed.data.declarations, prepared.data.property);
        const repairedSource = parsed.data.declarations
          .map((declaration, index) => `${declaration.property}: ${index === effectiveTargetIndex ? repairedValue : declaration.value}${declaration.important ? " !important" : ""};`)
          .join("\n");
        const starter = serializeRuleDeclarations({ catalog: input.catalog, rulePath: prepared.data.rulePath, tokens: framework.primitives });
        if (!starter.success) return rejected(starter.diagnostics);
        next = nextRuleDeclarationSource(latest, definition, prepared.data.rulePath, repairedSource, starter.data);
      } else {
        next = nextElementSelection(latest, definition, prepared.data.rulePath, prepared.data.property, prepared.data.value, tokenRegistry);
        if (!next.success) return rejected(next.diagnostics);
        next = next.store;
      }
      const attempt = compileCandidate(next);
      if (!complete(attempt)) return applyAttempt(attempt);
      const saved = saveElementDiffs(next, { ...configuredStore(), tokenRegistry });
      if (!saved.ok) return rejected(saved.diagnostics);
      diffs = next;
      loaded = { ...loaded, elementDiffs: next, diagnostics: [] };
      return applyAttempt(attempt);
    },
    draftSpecimen: (elementId) => {
      const element = input.catalog.get(elementId);
      return element?.lifecycle === "Draft"
        ? compileDraftSpecimen({ element, elementDiffs: diffs, primitives: current.resolved.primitives })
        : { css: "", diagnostics: [] };
    },
  };
};

