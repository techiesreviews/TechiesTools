import { effectiveDeclarationIndex, parseCssDeclarationList } from "../framework/css-declarations/index.ts";
import { formatCss, formatHtml } from "../code-editor/format.ts";
import { cssTree } from "../shared/css-tree.ts";
import { getComponentDefinition } from "../framework/component-catalog/index.ts";
import type { PatternControl, PatternDefinition } from "./definition.ts";

export interface PatternState {
  source: string;
  nestedSource: string;
  supportSource: string;
  htmlSource: string;
  attributes: Readonly<Record<string, string | null>>;
  exportName: string;
}

export interface PatternCompilation {
  definition: PatternDefinition;
  state: PatternState;
  source: string;
  selector: string;
  inlineStyle: string;
  css: string;
  html: string;
}

const declarationsToSource = (declarations: readonly { property: string; value: string; important?: boolean }[]) =>
  declarations.map(({ property, value, important }) => `${property}: ${value}${important ? " !important" : ""};`).join("\n");

const normalizedValue = (property: string, value: string) => {
  const parsed = parseCssDeclarationList(`${property}: ${value};`);
  return parsed.success ? parsed.declarations[0]?.value : undefined;
};

const definitionClassName = (definition: PatternDefinition) => definition.selector.slice(1);

export const normalizePatternExportName = (definition: PatternDefinition, input: unknown) => {
  const fallback = definitionClassName(definition);
  if (typeof input !== "string") return fallback;
  const normalized = input
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64)
    .replace(/-+$/g, "");
  return /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(normalized) ? normalized : fallback;
};

const belongsToNamespace = (name: string, namespace: string) =>
  name === namespace || name.startsWith(`${namespace}__`) || name.startsWith(`${namespace}--`);

const rewriteHtmlNamespace = (source: string, from: string, to: string) => source.replace(/\bclass\s*=\s*(['"])(.*?)\1/gs, (_attribute, quote: string, classes: string) =>
  `class=${quote}${classes.split(/(\s+)/).map((name) => belongsToNamespace(name, from) ? `${to}${name.slice(from.length)}` : name).join("")}${quote}`);

interface SourceEdit { start:number; end:number; value:string; }

const applySourceEdits = (source: string, edits: readonly SourceEdit[]) => edits
  .slice()
  .sort((left, right) => right.start - left.start)
  .reduce((result, edit) => `${result.slice(0, edit.start)}${edit.value}${result.slice(edit.end)}`, source);

const replaceBareNamespace = (source: string, from: string, to: string) =>
  source.replace(new RegExp(`(^|[^a-zA-Z0-9_-])${escapedPattern(from)}(?=$|[^a-zA-Z0-9_-])`, "g"), `$1${to}`);

const isOwnedKeyframeName = (name: string, namespace: string) =>
  new RegExp(`^${escapedPattern(namespace)}--[a-z][a-z0-9-]*$`).test(name);

const rewriteOwnedKeyframeNames = (source: string, from: string, to: string) =>
  source.replace(new RegExp(`(^|[^a-zA-Z0-9_-])(${escapedPattern(from)}--[a-z][a-z0-9-]*)(?=$|[^a-zA-Z0-9_-])`, "g"), (_match, prefix: string, name: string) =>
    `${prefix}${to}${name.slice(from.length)}`);

const isKeyframeSelector = (value: string) => value.split(",").every((part) =>
  /^(?:from|to|(?:0|[1-9]\d*)(?:\.\d+)?%)$/.test(part.trim()));

/** Renames a Pattern's class namespace in a stylesheet, or returns null when the stylesheet cannot be parsed. */
const rewriteCssNamespace = (source: string, from: string, to: string): string | null => {
  if (from === to) return source;
  const { generate, parse, walk } = cssTree();
  try {
    const ast: any = parse(source, { context:"stylesheet", positions:true });
    const edits: SourceEdit[] = [];
    walk(ast, (node: any) => {
      if (node.type === "ClassSelector" && node.loc && belongsToNamespace(node.name, from)) {
        edits.push({ start:node.loc.start.offset, end:node.loc.end.offset, value:`.${to}${node.name.slice(from.length)}` });
      }
      const namesContainer = node.type === "Declaration" && ["container", "container-name"].includes(node.property.toLowerCase());
      const namesAnimation = node.type === "Declaration" && ["animation", "animation-name"].includes(node.property.toLowerCase());
      const namesContainerQuery = node.type === "Atrule" && node.name === "container";
      const namesKeyframes = node.type === "Atrule" && /keyframes$/i.test(node.name) && node.prelude
        && isOwnedKeyframeName(generate(node.prelude).trim(), from);
      const value = namesContainer || namesAnimation ? node.value : namesContainerQuery || namesKeyframes ? node.prelude : null;
      if (value?.loc) {
        const original = source.slice(value.loc.start.offset, value.loc.end.offset);
        const rewritten = namesAnimation || namesKeyframes
          ? rewriteOwnedKeyframeNames(original, from, to)
          : replaceBareNamespace(original, from, to);
        if (rewritten !== original) edits.push({ start:value.loc.start.offset, end:value.loc.end.offset, value:rewritten });
      }
    });
    return applySourceEdits(source, edits);
  } catch { return null; }
};

const attributeControls = (definition: PatternDefinition) => definition.controls.filter((control) => control.attribute);

const sanitizeAttributes = (definition: PatternDefinition, input: unknown) => {
  const received = input && typeof input === "object" ? input as Record<string, unknown> : {};
  const defaults = definition.defaultAttributes ?? {};
  return Object.freeze(Object.fromEntries(attributeControls(definition).flatMap((control) => {
    const name = control.attribute!;
    const candidate = Object.hasOwn(received, name) ? received[name] : defaults[name];
    const allowed = control.options.some((option) => option.attributeValue === candidate);
    return (typeof candidate === "string" || candidate === null) && allowed ? [[name, candidate]] : [];
  })));
};

const compilePatternHtml = (definition: PatternDefinition, htmlSource: string, attributes: Readonly<Record<string, string | null>>, exportName: string) => {
  const openingEnd = htmlSource.indexOf(">");
  if (openingEnd < 0) throw new Error(`Pattern '${definition.id}' HTML needs a root opening tag.`);
  let opening = htmlSource.slice(0, openingEnd);
  for (const control of attributeControls(definition)) {
    const name = control.attribute!;
    opening = opening.replace(new RegExp(`\\s${name}=(?:"[^"]*"|'[^']*')`, "g"), "");
    if (typeof attributes[name] === "string") opening += ` ${name}="${attributes[name]}"`;
  }
  return rewriteHtmlNamespace(`${opening}${htmlSource.slice(openingEnd)}`, definitionClassName(definition), exportName);
};

const escapedPattern = (source: string) => source.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const canonicalizeCssNamespace = (definition: PatternDefinition, source: string, exportName: string) =>
  rewriteCssNamespace(source, exportName, definitionClassName(definition)) ?? source;

const validateHtml = (definition: PatternDefinition, source: string) => {
  if (!source.trim() || source.length > 20_000) return "HTML must contain one component and stay under 20 KB.";
  if (/<\/?(?:script|style|iframe|object|embed|base|meta|link)\b/i.test(source)) return "Scripts, embedded documents, and document metadata are not allowed.";
  if (/\son[a-z]+\s*=|\ssrcdoc\s*=/i.test(source)) return "Event-handler and srcdoc attributes are not allowed.";
  if (/\s(?:href|src|action|formaction)\s*=\s*["']?\s*(?:javascript:|data:text\/html)/i.test(source)) return "Unsafe URLs are not allowed.";
  const rootClasses = source.match(/^\s*<[a-z][\w-]*\b([^>]*)>/i)?.[1]
    ?.match(/\bclass\s*=\s*(["'])(.*?)\1/is)?.[2]
    ?.split(/\s+/);
  if (!rootClasses?.includes(definitionClassName(definition))) return `HTML must keep the .${definitionClassName(definition)} root class.`;
  return null;
};

export type PatternEditResult = { success: true; state: PatternState } | { success: false; message: string };

const parseSafeStylesheet = (definition: PatternDefinition, source: string) => {
  const { generate, parse, walk } = cssTree();
  try {
    const ast: any = parse(source, { context: "stylesheet", positions:true });
    const namespace = new RegExp(`^\\.${escapedPattern(definitionClassName(definition))}(?=$|__|--|[^a-zA-Z0-9_-])`);
    const topLevelRules = new Set(ast.children.toArray().filter((node: any) => node.type === "Rule"));
    const keyframeRules = new Set<any>();
    let safe = true;
    walk(ast, (node: any) => {
      if (node.type === "Url" || (node.type === "Atrule" && ["import", "font-face", "page"].includes(node.name))) safe = false;
      if (node.type === "Atrule" && /keyframes$/i.test(node.name)) {
        const name = node.prelude ? generate(node.prelude).trim() : "";
        const frames = node.block?.children?.toArray?.() ?? [];
        if (!isOwnedKeyframeName(name, definitionClassName(definition))
          || !frames.length
          || !frames.every((frame: any) => frame.type === "Rule" && frame.prelude?.type === "SelectorList"
            && isKeyframeSelector(generate(frame.prelude).trim()))) safe = false;
        frames.forEach((frame: any) => keyframeRules.add(frame));
      }
      if (node.type === "Rule" && node.prelude?.type === "SelectorList") {
        if (keyframeRules.has(node)) return;
        const selectors = node.prelude.children.toArray();
        const isNested = [...topLevelRules].some((root: any) => root !== node && root.loc && node.loc
          && node.loc.start.offset > root.loc.start.offset && node.loc.end.offset < root.loc.end.offset);
        if (!selectors.every((selector: any) => {
          const value = generate(selector).trim();
          const usesSafeCombinators = selector.children.toArray().every((part: any) => part.type !== "Combinator" || [" ", ">"].includes(part.name));
          return usesSafeCombinators && (isNested ? /^&(?=$|[:[.\s>])/.test(value) : namespace.test(value));
        })) safe = false;
      }
    });
    return safe ? ast : null;
  } catch { return null; }
};

const safeSupportSource = (definition: PatternDefinition, source: string) => source.length <= 30_000 && Boolean(parseSafeStylesheet(definition, source));
const safeNestedSource = (definition: PatternDefinition, source: string) => source.length <= 30_000
  && Boolean(parseSafeStylesheet(definition, `${definition.selector} {\n${source}\n}`));

export const defaultPatternState = (definition: PatternDefinition): PatternState => ({
  source: definition.defaultCss,
  nestedSource: definition.nestedCss?.trim() ?? "",
  supportSource: definition.supportCss?.trim() ?? "",
  htmlSource: definition.html,
  attributes: sanitizeAttributes(definition, definition.defaultAttributes),
  exportName: definitionClassName(definition),
});

export const sanitizePatternState = (definition: PatternDefinition, input: Partial<PatternState> = {}): PatternState => {
  const defaults = defaultPatternState(definition);
  if (typeof input.source !== "string" || input.source.length > 8_000) return defaults;
  const parsed = parseCssDeclarationList(input.source);
  const nestedSource = typeof input.nestedSource === "string" && safeNestedSource(definition, input.nestedSource) ? input.nestedSource.trim() : defaults.nestedSource;
  const supportSource = typeof input.supportSource === "string" && safeSupportSource(definition, input.supportSource) ? input.supportSource.trim() : defaults.supportSource;
  const htmlSource = typeof input.htmlSource === "string" && !validateHtml(definition, input.htmlSource) ? input.htmlSource : defaults.htmlSource;
  return parsed.success ? {
    source: parsed.source,
    nestedSource,
    supportSource,
    htmlSource,
    attributes: sanitizeAttributes(definition, input.attributes),
    exportName: normalizePatternExportName(definition, input.exportName),
  } : defaults;
};

export type PatternCssRenamer = (source: string, from: string, to: string) => string | null;

export const compilePattern = (
  definition: PatternDefinition,
  input: Partial<PatternState> = {},
  renameCss: PatternCssRenamer = rewriteCssNamespace,
): PatternCompilation => {
  const sanitized = sanitizePatternState(definition, input);
  const canonicalName = definitionClassName(definition);
  const renamedNested = sanitized.nestedSource ? renameCss(sanitized.nestedSource, canonicalName, sanitized.exportName) : "";
  const renamedSupport = sanitized.supportSource ? renameCss(sanitized.supportSource, canonicalName, sanitized.exportName) : "";
  // A stylesheet that cannot be renamed keeps the original name everywhere, so
  // the exported CSS and HTML always use the same class names.
  const renamed = renamedNested !== null && renamedSupport !== null;
  const state = renamed ? sanitized : { ...sanitized, exportName: canonicalName };
  const parsed = parseCssDeclarationList(state.source);
  if (!parsed.success) throw new Error(`Sanitized CSS for '${definition.id}' must remain valid.`);
  const source = parsed.source;
  const exportDeclarations = parsed.declarations.map((declaration) => {
    const property = declaration.property.toLowerCase();
    if (["container", "container-name"].includes(property)) {
      return { ...declaration, value:replaceBareNamespace(declaration.value, canonicalName, state.exportName) };
    }
    if (["animation", "animation-name"].includes(property)) {
      return { ...declaration, value:rewriteOwnedKeyframeNames(declaration.value, canonicalName, state.exportName) };
    }
    return declaration;
  });
  const exportSource = declarationsToSource(exportDeclarations);
  const selector = `.${state.exportName}`;
  const inlineStyle = exportDeclarations
    .map(({ property, value, important }) => `${property}:${value}${important ? "!important" : ""}`)
    .join(";");
  const indented = exportSource.split("\n").map((line) => `  ${line}`).join("\n");
  const nestedCss = renamed ? renamedNested : state.nestedSource;
  const indentedNested = nestedCss.split("\n").map((line) => `  ${line}`).join("\n");
  const editableRule = `${selector} {\n${indented}${indentedNested ? `\n\n${indentedNested}` : ""}\n}`;
  const supportCss = (renamed ? renamedSupport : state.supportSource) || undefined;
  const css = formatCss(supportCss ? `${editableRule}\n\n${supportCss}` : editableRule);
  const { parse } = cssTree();
  try { parse(css, { context:"stylesheet" }); }
  catch { throw new Error(`Formatted CSS for '${definition.id}' must remain valid.`); }
  const html = formatHtml(compilePatternHtml(definition, state.htmlSource, state.attributes, state.exportName));
  return Object.freeze({
    definition,
    state: Object.freeze({ source, nestedSource: state.nestedSource, supportSource: state.supportSource, htmlSource: state.htmlSource, attributes: state.attributes, exportName: state.exportName }),
    source,
    selector,
    inlineStyle,
    css,
    html,
  });
};

/** Isolate author CSS inside its Pattern Preview without changing portable export bytes. */
export const scopePatternPreviewCss = (definition: PatternDefinition, css: string) =>
  `@scope ([data-pattern-scope="${definition.id}"]) {\n${(definition.dependencies ?? [])
    .map((id) => getComponentDefinition(id)?.css ?? "")
    .filter(Boolean)
    .map((dependency) => `@layer components {\n${dependency}\n}`)
    .join("\n\n")}${definition.dependencies?.length ? "\n\n" : ""}${css}\n}`;

export const setPatternHtml = (definition: PatternDefinition, input: Partial<PatternState>, html: string): PatternEditResult => {
  const state = sanitizePatternState(definition, input);
  const canonical = rewriteHtmlNamespace(html, state.exportName, definitionClassName(definition));
  const message = validateHtml(definition, canonical);
  return message ? { success: false, message } : { success: true, state: sanitizePatternState(definition, { ...state, htmlSource: canonical }) };
};

export const setPatternStylesheet = (definition: PatternDefinition, input: Partial<PatternState>, css: string): PatternEditResult => {
  const state = sanitizePatternState(definition, input);
  if (!css.trim() || css.length > 40_000) return { success: false, message: "CSS must contain the component stylesheet and stay under 40 KB." };
  const canonical = canonicalizeCssNamespace(definition, css, state.exportName);
  const ast = parseSafeStylesheet(definition, canonical);
  if (!ast) return { success: false, message: "The stylesheet contains invalid or unsafe CSS." };
  const { generate } = cssTree();
  const roots = ast.children.toArray().filter((node: any) => node.type === "Rule" && generate(node.prelude).trim() === definition.selector);
  if (roots.length !== 1) return { success: false, message: `CSS must contain exactly one ${definition.selector} rule.` };
  const root = roots[0];
  const rootChildren = root.block.children.toArray();
  const declarationSource = rootChildren.filter((node: any) => node.type === "Declaration").map((node: any) => `${generate(node)};`).join("\n");
  const parsed = parseCssDeclarationList(declarationSource);
  if (!parsed.success) return { success: false, message: parsed.issues[0]?.message ?? "The component rule is invalid." };
  const nestedSource = rootChildren.filter((node: any) => node.type !== "Declaration").map((node: any) => generate(node)).join("\n\n");
  const supportSource = `${canonical.slice(0, root.loc.start.offset)}${canonical.slice(root.loc.end.offset)}`.trim();
  return { success: true, state: sanitizePatternState(definition, { ...state, source: parsed.source, nestedSource, supportSource }) };
};

export const setPatternExportName = (definition: PatternDefinition, input: Partial<PatternState>, exportName: string) => {
  const state = sanitizePatternState(definition, input);
  return sanitizePatternState(definition, { ...state, exportName });
};

const findControl = (definition: PatternDefinition, controlId: string): PatternControl => {
  const control = definition.controls.find(({ id }) => id === controlId);
  if (!control) throw new Error(`Unknown '${definition.id}' Pattern control '${controlId}'.`);
  return control;
};

export const setPatternControl = (definition: PatternDefinition, source: string, controlId: string, optionId: string) => {
  const control = findControl(definition, controlId);
  if (control.attribute) throw new Error(`Pattern '${definition.id}' control '${controlId}' changes an attribute, not CSS.`);
  const option = control.options.find(({ id }) => id === optionId) ?? control.options[0];
  const parsed = parseCssDeclarationList(source);
  const parsedDefault = parseCssDeclarationList(definition.defaultCss);
  if (!parsedDefault.success) throw new Error(`Pattern '${definition.id}' default CSS must remain valid.`);
  const declarations = (parsed.success ? parsed.declarations : parsedDefault.declarations).map((declaration) => ({ ...declaration }));

  option.declarations!.forEach((change) => {
    const index = effectiveDeclarationIndex(declarations, change.property);
    const next = { property: change.property, value: change.value, important: false };
    if (index >= 0) declarations[index] = next;
    else declarations.push(next);
  });
  const nextSource = parseCssDeclarationList(declarationsToSource(declarations));
  if (!nextSource.success) throw new Error(`Pattern '${definition.id}' control '${controlId}' produced invalid CSS.`);
  return nextSource.source;
};

export const setPatternStateControl = (definition: PatternDefinition, input: Partial<PatternState>, controlId: string, optionId: string) => {
  const state = sanitizePatternState(definition, input);
  const control = findControl(definition, controlId);
  const option = control.options.find(({ id }) => id === optionId) ?? control.options[0];
  if (!control.attribute) return sanitizePatternState(definition, {
    ...state,
    source: setPatternControl(definition, state.source, controlId, option.id),
  });
  const attributes = { ...state.attributes };
  attributes[control.attribute] = option.attributeValue!;
  return sanitizePatternState(definition, { ...state, attributes });
};

export const selectedPatternOption = (definition: PatternDefinition, input: string | Partial<PatternState>, controlId: string) => {
  const control = findControl(definition, controlId);
  const state = typeof input === "string" ? sanitizePatternState(definition, { source: input }) : sanitizePatternState(definition, input);
  if (control.attribute) {
    const current = state.attributes[control.attribute] ?? null;
    return control.options.find((option) => option.attributeValue === current)?.id;
  }
  const parsed = parseCssDeclarationList(state.source);
  if (!parsed.success) return undefined;
  return control.options.find((option) => option.declarations!.every((change) => {
    const index = effectiveDeclarationIndex(parsed.declarations, change.property);
    return index >= 0 && parsed.declarations[index].value === normalizedValue(change.property, change.value);
  }))?.id;
};

export const patternStorageKey = (definition: PatternDefinition) => `techies-tools:pattern-${definition.id}:v${definition.storageVersion ?? 1}`;

export const serializePatternState = (definition: PatternDefinition, input: Partial<PatternState>) => JSON.stringify({
  version: 3,
  patternId: definition.id,
  state: sanitizePatternState(definition, input),
});

export const readPatternState = (definition: PatternDefinition, source: string | null) => {
  const fallback = { state: defaultPatternState(definition), readable: source === null };
  if (!source) return fallback;
  try {
    const parsed = JSON.parse(source) as { version?: number; patternId?: string; state?: Partial<PatternState> };
    const input = parsed.state;
    if (![1, 2, 3].includes(parsed.version ?? 0) || parsed.patternId !== definition.id || !input || typeof input !== "object" || Array.isArray(input)) return fallback;
    const state = sanitizePatternState(definition, input);
    const readable = typeof input.source === "string" && Object.entries(input).every(([key, value]) =>
      key === "attributes"
        ? value && typeof value === "object" && !Array.isArray(value) && Object.entries(value).every(([name, attr]) => state.attributes[name] === attr)
        : value === state[key as keyof PatternState]);
    return { state, readable };
  } catch {
    return fallback;
  }
};

export const parseStoredPatternState = (definition: PatternDefinition, source: string | null): PatternState =>
  readPatternState(definition, source).state;
