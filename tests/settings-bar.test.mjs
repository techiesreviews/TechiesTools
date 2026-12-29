import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { runClient } from "./astro-client.mjs";

const root = process.cwd();
const read = (...parts) => readFileSync(join(root, ...parts), "utf8");

test("CSS declaration tooling uses the Cloudflare-safe css-tree ESM bundle", () => {
  const loader = read("src", "shared", "css-tree.ts");
  const eager = read("src", "shared", "css-tree-eager.ts");
  const sources = [
    loader,
    eager,
    read("src", "framework", "css-declarations", "index.ts"),
    read("src", "framework", "element-authoring", "index.ts"),
  ];

  assert.match(loader, /import\("css-tree\/dist\/csstree\.esm"\)/);
  assert.match(eager, /from "css-tree\/dist\/csstree\.esm"/);
  for (const source of sources) assert.doesNotMatch(source, /^import(?!\s+type\b)[^;]+from "css-tree";/m);
});

test("Settings bar owns its accessible fixed-region shell", () => {
  const source = read("src", "components", "settings", "SettingsBar.astro");

  assert.match(source, /path:\s*string/);
  assert.match(source, /title:\s*string/);
  assert.match(source, /ariaLabel:\s*string/);
  assert.match(source, /<aside[^>]+class="settings-bar"[^>]+aria-label=\{ariaLabel\}/s);
  assert.match(source, /Astro\.slots\.has\("headerAction"\)/);
  assert.match(source, /<slot name="content"\s*\/>/);
  assert.match(source, /Astro\.slots\.has\("footer"\)/);
  assert.match(source, /data-has-footer=\{hasFooter/);
  assert.match(source, /isolation:isolate/);
  assert.match(source, /grid-template-rows:auto minmax\(0,1fr\)/);
  assert.match(source, /\.settings-bar\[data-has-footer\] \{ grid-template-rows:auto minmax\(0,1fr\) auto; \}/);
  assert.match(source, /settings-bar__header \{ position:sticky; inset-block-start:0; z-index:3/);
  assert.match(source, /settings-bar__footer \{ position:relative; z-index:2/);
  assert.match(source, /\.settings-bar:has\(:popover-open\) \.settings-bar__content \{ overflow:hidden; \}/);
  assert.match(source, /--settings-bar-surface:var\(--semantic-surface\)/);
  assert.doesNotMatch(source, /--settings-bar-surface:var\(--muted\)/);

  const header = source.indexOf("settings-bar__header");
  const content = source.indexOf("settings-bar__content");
  const footer = source.indexOf("settings-bar__footer");
  assert.ok(header >= 0 && header < content && content < footer);

  assert.equal(source.match(/overflow(?:-block)?:\s*auto/g)?.length, 1);
  for (const variable of ["inline-size", "surface", "border", "text", "muted", "accent"]) {
    assert.match(source, new RegExp(`--settings-bar-${variable}`));
  }
});

test("Framework combobox uses a native anchored Popover overlay", () => {
  const source = read("src", "components", "dashboard", "FrameworkCombobox.astro");

  assert.match(source, /popover="manual"/);
  assert.match(source, /showPopover\(\)/);
  assert.match(source, /hidePopover\(\)/);
  assert.match(source, /anchor-name:/);
  assert.match(source, /position-anchor:/);
  assert.match(source, /top:anchor\(bottom\)/);
  assert.match(source, /inset:auto/);
  assert.match(source, /width:anchor-size\(width\)/);
  assert.match(source, /position-try-fallbacks:flip-block/);
  assert.doesNotMatch(source, /overlay\.hidden/);
  const setValueStart = source.indexOf('root.addEventListener("framework-combobox:set-value"');
  const setValueEnd = source.indexOf('input?.addEventListener("focus"', setValueStart);
  const setValueHandler = source.slice(setValueStart, setValueEnd);
  assert.ok(setValueStart >= 0 && setValueEnd > setValueStart);
  assert.match(setValueHandler, /item\.dataset\.value===next/);
  assert.match(setValueHandler, /setAttribute\("aria-selected",String\(item===option\)\)/);
  assert.match(setValueHandler, /input\.value=option\.dataset\.label/);
  assert.match(setValueHandler, /value\.textContent=formatMeta/);
  assert.match(setValueHandler, /applySelectedPreview\(option\)/);
  assert.match(source, /selectedPreview\.hidden=type==="type"/);
  assert.match(source, /selectedPreview\.className=`framework-combobox__selected-preview is-\$\{type\}`/);
  assert.match(source, /selectedPreview\.textContent=/);
  assert.match(source, /selectedPreview\.style\.setProperty\("--preview"/);
  assert.match(setValueHandler, /searchIcon\.hidden=true/);
  assert.doesNotMatch(setValueHandler, /framework-combobox:select|dispatchEvent/);
  assert.match(source, /framework-combobox:update-options/);
  assert.match(source, /framework-combobox:preview-options/);
  assert.match(source, /new IntersectionObserver/);
  assert.match(source, /entry\.isIntersecting/);
  assert.match(source, /data-selected-preview-type/);
  assert.match(source, /--font-preview-family/);
  assert.match(source, /const anchorId = id\.replace/);
  assert.match(source, /--framework-combobox-\$\{anchorId\}/);
  assert.match(source, /\[data-combobox-id="element-picker"\] input:placeholder-shown \{ grid-row:1\/3; align-self:center; text-align:left; \}/);
});


test("Framework settings composition retains Framework ownership", () => {
  const source = read("src", "components", "dashboard", "FrameworkSettingsBar.astro");
  const palettePreferences = read("src", "framework", "colors", "palette-preferences.ts");

  assert.match(source, /<SettingsBar path="Tools" title="Framework" ariaLabel="Framework settings">/);
  assert.match(source, /slot="headerAction"[^>]+data-framework-reset/);
  assert.match(source, /<Fragment slot="content">/);
  assert.match(source, /<FrameworkExportDialog slot="footer"\s*\/>/);
  assert.match(source, /parseSettings\(source \?\? localStorage\.getItem\(uiStore\.legacyKey\)\)/);
  assert.match(palettePreferences, /FRAMEWORK_LEGACY_STORAGE_KEY = "techies-tools:framework:v1"/);
  assert.match(palettePreferences, /FRAMEWORK_UI_DIFF_STORAGE_KEY = "techies-tools:framework:ui-diffs:v1"/);
  assert.match(source, /persistSettings\(localStorage, defaultState, previousState, collectState\(\), resetPending \? undefined : section\)/);
  assert.match(source, /persistState\("openAccordion"\)/);
  assert.match(source, /restoredColors\(state.colors\)/);
  assert.match(source, /mergeState\(defaultState/);
  assert.match(source, /framework-preview:update/);
  assert.match(source, /framework-export:request/);
  assert.match(source, /saveSettings\(uiStore, null\)/);
  assert.match(source, /framework-primitives:request-baseline/);
  assert.match(source, /publishAll\("baseline"\)/);
  assert.match(source, /document\.querySelector<HTMLElement>\("\[data-framework-settings\]"\)\?\.closest<HTMLElement>\("\[data-settings-bar\]"\)/);
  assert.match(source, /\.settings-bar \{ --line:var\(--settings-bar-border\); --muted:var\(--settings-bar-muted\); --ink:var\(--settings-bar-text\); --accent:var\(--settings-bar-accent\); \}/);
  assert.doesNotMatch(source, /:global\(\.settings-bar\)/);
});

test("the shared viewport reaches the scales without becoming exported variables", () => {
  const source = read("src", "components", "dashboard", "FrameworkSettingsBar.astro");
  const published = source.match(/const sectionWidthVariables = \(\) => \{[\s\S]*?\n  \};/)?.[0] ?? "";

  assert.deepEqual(published.match(/--[\w-]+/g), ["--section-min-width", "--section-max-width"]);
  assert.doesNotMatch(source, /--fluid-(?:min|max)-viewport/);
  for (const scale of ["type = ", "radii:", "spacing:"]) {
    assert.match(source, new RegExp(`\\b${scale}\\{[^;]*\\bminWidth,\\s*maxWidth\\b`), scale);
  }
});

test("Typography settings expose persisted Body, Heading, and Code Google Font families", () => {
  const source = read("src", "components", "dashboard", "FrameworkSettingsBar.astro");

  assert.match(source, /<FrameworkCombobox id="font-body" label="Body family"/);
  assert.match(source, /<FrameworkCombobox id="font-heading" label="Heading family"/);
  assert.match(source, /<FrameworkCombobox id="font-code" label="Code family"/);
  assert.match(source, /type="hidden" value="Inter" data-type-family/);
  assert.match(source, /type="hidden" value="Inter" data-type-heading-family/);
  assert.match(source, /type="hidden" value="Roboto Mono" data-type-code-family/);
  assert.match(source, /"data-google-fonts", "data-type-family", "data-type-heading-family", "data-type-code-family"/);
  assert.match(source, /fetch\("\/api\/google-fonts\.json"/);
  assert.match(source, /framework-combobox:update-options/);
  assert.match(source, /framework-combobox:preview-options/);
  assert.match(source, /const fontPickers = \[/);
  assert.match(source, /googleFontPreviewStylesheetUrl/);
  assert.match(source, /dataset\.googleFontPreview/);
  assert.match(source, /stylesheet\.addEventListener\("load"/);
  assert.match(source, /stylesheet\.addEventListener\("error"/);
  assert.match(source, /pendingFontPreviewWeights\.delete/);
  assert.match(source, /const headingFamily = root\?\.querySelector<HTMLInputElement>\("\[data-type-heading-family\]"\)\?\.value \|\| "Inter"/);
  assert.match(source, /headingFamily,/);
  assert.match(source, /headingWeights:\[700,800\]/);
});

test("Google Fonts API route keeps the key server-side and falls back safely", () => {
  const source = read("src", "pages", "api", "google-fonts.json.ts");

  assert.match(source, /GOOGLE_FONTS_API_KEY/);
  assert.match(source, /createGoogleFontCatalogCache/);
  assert.match(source, /fontOptionsForRole/);
  assert.match(source, /Cache-Control/);
  assert.doesNotMatch(source, /PUBLIC_GOOGLE_FONTS_API_KEY/);
});

test("Framework settings bar persists selected Element treatment UI through page navigation", () => {
  const settings = read("src", "components", "dashboard", "FrameworkSettingsBar.astro");
  const elements = read("src", "components", "dashboard", "ElementsAccordion.astro");

  assert.match(settings, /persistState\("elements"\)/);
  assert.match(settings, /window\.addEventListener\("framework-elements:state-change"/);
  assert.match(settings, /framework-elements:apply-ui-state/);
  assert.match(settings, /elements: elementUiState/);
  assert.doesNotMatch(elements, /localStorage/);
  assert.match(elements, /framework-elements:state-change/);
  assert.match(elements, /framework-elements:apply-ui-state/);
  assert.match(elements, /setTreatmentRule/);
});

test("migrated Framework path has no Sidebar compatibility alias", () => {
  assert.equal(existsSync(join(root, "src", "components", "dashboard", "FrameworkSidebar.astro")), false);

  const dashboard = read("src", "components", "dashboard", "DashboardShell.astro");
  const globalCss = read("src", "styles", "global.css");
  assert.match(dashboard, /import FrameworkSettingsBar from "\.\/FrameworkSettingsBar\.astro"/);
  assert.match(dashboard, /<FrameworkSettingsBar\s+slot="settings"\s*\/>/);
  assert.doesNotMatch(`${dashboard}\n${globalCss}`, /FrameworkSidebar|framework-sidebar/);
  assert.match(globalCss, /dashboard-shell__rail > \.dashboard-shell__settings/);
});

test("Element CSS authoring exposes catalog-generated interaction and accessible editor contracts", () => {
  const source = read("src", "components", "dashboard", "ElementsAccordion.astro");
  const treatmentEditor = read("src", "components", "dashboard", "TreatmentCssEditor.astro");
  const sharedEditor = read("src", "components", "code", "CodeEditorSurface.astro");
  const completionListbox = read("src", "components", "code", "CodeCompletionListbox.astro");
  const completionController = read("src", "code-editor", "completion-controller.ts");
  const editorContract = `${treatmentEditor}\n${sharedEditor}\n${completionListbox}\n${completionController}`;
  assert.match(source, /data-element-treatment/);
  assert.doesNotMatch(source, /data-element-treatment aria-live/);
  assert.match(source, /<legend class="sr-only">\{entry\.title\}<\/legend>/);
  assert.doesNotMatch(source, /elements-editor__treatment-heading|\{entry\.title\} treatment/);
  assert.match(source, /const \{ catalog \} = await elementGuidance\(\);/);
  assert.match(source, /<TreatmentCssEditor/);
  assert.match(source, /selector=\{rule\.selector\}/);
  assert.doesNotMatch(source, /lineCount/);
  assert.match(source, /data-element-reset/);
  assert.match(source, /data-treatment-state-select/);
  assert.match(source, /<span>State<\/span>/);
  assert.match(source, /entry\.rules\.map\(\(rule, ruleIndex\)/);
  assert.match(source, /<option value=\{rule\.key\}>\{rule\.label\}<\/option>/);
  assert.match(source, /hidden=\{ruleIndex > 0 \? true : undefined\}/);
  assert.match(source, /stateSelect\.addEventListener\("change"/);
  assert.match(source, /setTreatmentRule\(stateSelect\.dataset\.elementId \?\? "",stateSelect\.value\)/);
  assert.match(source, /framework-elements:request-state/);
  assert.doesNotMatch(source, /data-element-group-reset/);
  assert.doesNotMatch(source, /data-treatment-(?:control|token-control|length-control|length-input)/);
  assert.doesNotMatch(source, /framework-elements:select/);
  for (const label of ["Base", "Hover", "Focus visible", "Active", "Quiet", "Current navigation", "Disabled", "Secondary"]) assert.match(source, new RegExp(`[:\"]${label}`));
  assert.match(source, /framework-elements:reset-element/);
  assert.doesNotMatch(source, /localStorage/);

  assert.match(treatmentEditor, /data-treatment-css-editor/);
  assert.doesNotMatch(treatmentEditor, /data-editor-size|editorSize|lineCount/);
  assert.match(treatmentEditor, /data-locked-selector/);
  assert.match(treatmentEditor, /Locked selector/);
  assert.match(treatmentEditor, /<CodeEditorSurface[^>]+role="combobox"[^>]+ariaAutocomplete="list"/s);
  assert.match(treatmentEditor, /ariaControls=\{listboxId\}/);
  assert.match(editorContract, /data-syntax-overlay/);
  assert.match(treatmentEditor, /data-caret-anchor/);
  assert.match(editorContract, /role="listbox"/);
  assert.match(editorContract, /role="listbox"[^>]+popover="manual"/);
  assert.match(editorContract, /role="status" aria-live="polite"/);
  assert.match(treatmentEditor, /role="alert"/);
  assert.match(treatmentEditor, /data-diagnostic-checklist/);
  for (const key of ["ArrowDown", "ArrowUp", "Enter", "Escape", "Tab"]) assert.match(editorContract, new RegExp(`event\\.key === \"${key}\"|event\\.key===\"${key}\"`));
  assert.match(treatmentEditor, /framework-elements:edit-rule/);
  assert.match(treatmentEditor, /framework-elements:complete/);
  assert.match(treatmentEditor, /setAttribute\("fill"/);
  assert.match(treatmentEditor, /syntax-color-marker/);
  assert.match(treatmentEditor, /tokenSwatches/);
  assert.match(treatmentEditor, /marker\.setAttribute\("fill", swatch\)/);
  assert.doesNotMatch(treatmentEditor, /innerHTML[^\n]*swatch/);
  assert.doesNotMatch(treatmentEditor, /style=|\.style\b|setAttribute\("style"/);
  assert.doesNotMatch(treatmentEditor, /ResizeObserver|textarea\.style\.height/);
});

test("Treatment CSS editor uses one unrestricted content-sized surface for every Treatment", () => {
  const source = read("src", "components", "dashboard", "TreatmentCssEditor.astro");
  const shared = read("src", "components", "code", "CodeEditorSurface.astro");
  assert.match(source, /<CodeEditorSurface/);
  assert.match(source, /variant="compact"/);
  assert.match(shared, /data-code-editor-variant="compact"/);
  assert.doesNotMatch(source, /max-block-size|data-editor-size|editorSize|lineCount/);
  assert.match(shared, /\.code-editor-surface__syntax,\.code-editor-surface__caret,\.code-editor-surface textarea \{ position:absolute; inset:0;/);
  assert.doesNotMatch(source, /ResizeObserver|textarea\.style\.height/);
});

test("Treatment CSS editor keeps an inline fixed editable column and scrolls unwrapped long lines", () => {
  const source = read("src", "components", "dashboard", "TreatmentCssEditor.astro");
  const shared = read("src", "components", "code", "CodeEditorSurface.astro");
  assert.match(source, /\.treatment-css-editor__codeframe \{ min-inline-size:0; max-inline-size:100%; overflow:hidden; border:1px solid var\(--line\)/);
  assert.match(shared, /\.code-editor-surface__stage \{ position:relative; min-inline-size:0; min-block-size:0; overflow:hidden; \}/);
  assert.match(shared, /\.code-editor-surface textarea \{[^}]*overflow:auto;/);
  assert.match(shared, /white-space:pre;/);
  assert.match(source, /import \{ syncCodeEditorScroll \} from "\.\.\/\.\.\/code-editor\/scroll-sync"/);
  assert.match(source, /syncCodeEditorScroll\(\{ source:textarea, syntaxViewport, lineViewport, caretViewport:caretOverlay \}\)/);
  assert.match(shared, /\.code-editor-surface__lines code,\.code-editor-surface__syntax code \{[^}]*font:inherit;[^}]*white-space:inherit;/);
});

test("color values use a safe non-layout-shifting square source marker", () => {
  const source = read("src", "components", "dashboard", "TreatmentCssEditor.astro");
  assert.match(source, /syntax-color-marker/);
  assert.match(source, /viewBox", "0 0 8 8"/);
  assert.match(source, /marker\.setAttribute\("width", "8"\)/);
  assert.match(source, /marker\.setAttribute\("height", "8"\)/);
  assert.match(source, /value\.prepend\(icon\)/);
  assert.match(source, /\.syntax-color-marker[^}]*position:absolute[^}]*width:6px[^}]*height:6px/);
  assert.doesNotMatch(source, /syntax-color-marker[^}]*underline|syntax-color-marker[^}]*bottom:-2px|syntax-color-marker[^}]*height:2px/);
  assert.doesNotMatch(source, /innerHTML[^\n]*swatch|style=|\.style\b/);
  assert.match(source, /value\.classList\.add\("has-color-marker"\)/);
  assert.match(source, /\$\{escapeHtml\(colon\)\}<span class="syntax-value">/);
  assert.match(source, /syntax-value\.has-color-marker\) \{ position:relative; padding-inline-start:0; \}/);
  assert.match(source, /syntax-color-marker\) \{ position:absolute; inset-inline-start:-8px; top:50%; width:6px; height:6px;/);
  assert.equal(source.match(/syntax-value\.has-color-marker/g)?.length, 1);
  assert.equal(source.match(/syntax-color-marker\) \{/g)?.length, 1);
  assert.doesNotMatch(source, /:global\(\.syntax-value\)\s*\{[^}]*padding-inline-start/);
  assert.match(source, /syntax-color-marker[^}]*inset-inline-start:-8px/);
  assert.match(source, /CSS\.supports\("color", rawValue\)/);
  assert.match(source, /const literalSwatch = !cssName && CSS\.supports\("color", rawValue\) \? rawValue : undefined/);
  assert.match(source, /const swatch = tokenSwatch \?\? literalSwatch/);
  assert.match(source, /value\.textContent = item\.resolvedValue \?\? item\.detail/);
  assert.match(source, /\(\?:--\[a-z0-9-\]\+\|-\?\[a-z\]\[a-z0-9-\]\*\)/);
});

test("completion anchoring mirrors the real textarea caret without syntax decoration spacing", () => {
  const source = read("src", "components", "dashboard", "TreatmentCssEditor.astro");
  assert.match(source, /data-caret-overlay/);
  assert.match(source, /caretOverlay\.replaceChildren\(beforeCaret, caret, afterCaret/);
  assert.match(source, /syncCodeEditorScroll\(\{ source:textarea,[^}]+caretViewport:caretOverlay \}\)/);
  assert.doesNotMatch(source, /overlay\.innerHTML = [^\n]+data-caret-anchor/);
});

test("completion listbox stays closed at a blank declaration cursor", () => {
  const source = read("src", "components", "dashboard", "TreatmentCssEditor.astro");
  assert.match(source, /const completionSegment = \(\) => \{/);
  assert.match(source, /if \(!completionSegment\(\)\.trim\(\)\) \{ completionController\.close\(\); return; \}/);
  assert.match(source, /textarea\.addEventListener\("click", syncOverlay\);/);
  assert.doesNotMatch(source, /textarea\.addEventListener\("click",[^\n]*requestCompletions/);
});

test("completion listbox uses the top layer and preserves variable names over resolved-value overflow", () => {
  const completion = read("src", "components", "code", "CodeCompletionListbox.astro");
  const controller = read("src", "code-editor", "completion-controller.ts");
  assert.match(controller, /listbox\.showPopover\(\)/);
  assert.match(controller, /listbox\.hidePopover\(\)/);
  assert.match(controller, /listbox\.matches\(":popover-open"\)/);
  assert.doesNotMatch(controller, /listbox\.hidden/);
  assert.match(completion, /position:fixed/);
  assert.match(completion, /position-anchor:--treatment-caret/);
  assert.match(completion, /position-try-fallbacks:flip-block,flip-inline,flip-block flip-inline/);
  assert.match(completion, /width:min\(260px,calc\(100vw - 10px\)\); max-inline-size:calc\(100vw - 10px\)/);
  assert.match(completion, /grid-template-columns:max-content minmax\(0,1fr\)/);
  assert.match(completion, /\.completion-main\) \{ display:flex; align-items:center; gap:5px; min-width:max-content/);
  assert.match(completion, /\.completion-main\) code \{[^}]*white-space:nowrap/);
});

test("completion options retain a full accessible label while safely highlighting the typed fragment", () => {
  const source = read("src", "components", "dashboard", "TreatmentCssEditor.astro");
  const completion = read("src", "components", "code", "CodeCompletionListbox.astro");
  const controller = read("src", "code-editor", "completion-controller.ts");
  assert.match(source, /const appendHighlightedLabel =/);
  assert.match(source, /document\.createElement\("mark"\)/);
  assert.match(source, /target\.append\(document\.createTextNode/);
  assert.match(controller, /option\.setAttribute\("aria-label", item\.label\)/);
  assert.doesNotMatch(source, /innerHTML[^\n]*completion/);
  assert.match(controller, /setRangeText\(item\.insertText, range\.start, range\.end, "end"\)/);
  assert.match(completion, /min-height:24px; padding:3px 5px/);
  assert.match(completion, /\.completion-main\) code \{[^}]*font:600 12px\/1\.3/);
  assert.match(completion, /:global\(small\) \{[^}]*font-size:11px/);
  assert.match(completion, /:global\(mark\) \{[^}]*font-weight:850[^}]*text-decoration:underline/);
});

test("token completion rows hide resolved values and highlight the variable-name query without its command prefix", () => {
  const source = read("src", "components", "dashboard", "TreatmentCssEditor.astro");
  assert.match(source, /const completionFragment = \(\) => \{[^}]*startsWith\("--"\) \? raw\.slice\(2\)/s);
  assert.match(source, /if \(item\.kind !== "token"\) \{[^}]*value\.textContent = item\.resolvedValue \?\? item\.detail/s);
});

test("Settings bar is wide enough for authored token values and remains viewport-safe", () => {
  const source = read("src", "components", "settings", "SettingsBar.astro");
  assert.match(source, /--settings-bar-inline-size:320px/);
  assert.match(source, /inline-size:min\(var\(--settings-bar-inline-size\),100vw\)/);
  assert.doesNotMatch(source, /--settings-bar-inline-size:260px/);
});

test("locked selector, declaration source, and closing brace share one accessible code frame", () => {
  const source = read("src", "components", "dashboard", "TreatmentCssEditor.astro");
  assert.match(source, /<div class="treatment-css-editor__codeframe" data-treatment-codeframe>[\s\S]*data-locked-selector[\s\S]*<CodeEditorSurface[\s\S]*data-closing-brace[\s\S]*<\/div>/);
  assert.match(source, /label=\{`\$\{label\} declarations`\}/);
  assert.match(source, /data-locked-selector[\s\S]*<code aria-label=\{`Locked selector: \$\{selector\}`\}>/);
  assert.match(source, /\.treatment-css-editor__codeframe \{[^}]*border:1px solid var\(--line\)[^}]*border-radius:7px/);
  const selector = source.indexOf("data-locked-selector");
  const textarea = source.indexOf("<CodeEditorSurface");
  const brace = source.indexOf("data-closing-brace");
  assert.ok(selector >= 0 && selector < textarea && textarea < brace);
});

test("editor preserves invalid authored drafts and warnings do not set aria-invalid", () => {
  const source = read("src", "components", "dashboard", "TreatmentCssEditor.astro");
  assert.doesNotMatch(source, /dirty = false; closeListbox\(\);/);
  assert.match(source, /issue\?\.severity!=="warning"/);
  assert.match(source, /setAttribute\("role", issue\?\.severity==="warning" \? "status" : "alert"\)/);
  assert.match(source, /canonical !== undefined && \(detail\.reason !== "edit" \|\| !dirty\)/);
});

test("editor republishes its exact source on blur before a reload can restore it", () => {
  const source = read("src", "components", "dashboard", "TreatmentCssEditor.astro");
  assert.match(source, /textarea\.addEventListener\("blur", publishEdit\);/);
});

test("Element browser bootstrap uses inert serialized definitions and a bundled module", () => {
  const source = read("src", "components", "dashboard", "DashboardShell.astro");
  const browser = read("src", "framework", "controller", "browser.ts");
  const starter = read("src", "framework", "starter", "index.ts");
  assert.match(source, /type="application\/json"[^>]+data-element-guidance/);
  assert.match(source, /id="framework-element-guidance"/);
  assert.match(source, /import "\.\.\/\.\.\/framework\/controller\/browser\.ts"/);
  assert.doesNotMatch(source, /<script define:vars/);
  assert.doesNotMatch(source, /localStorage/);
  assert.match(browser, /document\.createElement\("style"\)/);
  assert.match(browser, /style\.dataset\.frameworkTreatmentPreview/);
  assert.match(read("src", "framework", "catalog", "guidance-payload.ts"), /starterTokenRegistry/);
  assert.match(browser, /starterPrimitiveDefaults, starterTokenRegistry/);
  assert.match(starter, /"spacing\.3xs": "0\.5rem"/);
  assert.match(starter, /"spacing\.s": "0\.875rem"/);
  assert.match(browser, /controller\.updatePrimitives\(candidate, completeSnapshot\(baselineSnapshot\)/);
  assert.match(browser, /frameworkDraftTreatmentPreview/);
  assert.match(browser, /controller\.draftSpecimen/);
  assert.match(browser, /type === "color" \? resolvedColorSwatch/);
  assert.match(browser, /resolvedColorSwatch/);
  assert.match(browser, /swatch: type === "color" \? resolvedColorSwatch\(id, compilation\.resolved\.primitives\) : value/);
  assert.match(browser, /framework-elements:edit-rule/);
  assert.match(browser, /controller\.editRuleDeclarations/);
  assert.match(browser, /framework-elements:complete/);
  assert.match(browser, /completeRuleDeclaration/);
  assert.match(browser, /framework-elements:completions/);
  assert.match(browser, /sources:/);
  assert.match(browser, /controller\.ruleDeclarationSource/);
  assert.doesNotMatch(browser, /framework-elements:select/);
  assert.doesNotMatch(browser, /\.style\b|setAttribute\("style"/);
  assert.doesNotMatch(browser, /Object\.assign\([^\n]+dataset/);
});

test("Element Reference exposes only explicit Draft Treatment specimens", () => {
  const source = read("src", "components", "dashboard", "ElementReference.astro");
  assert.match(source, /data-framework-draft-specimen=\{referenceState\(entry\) === "Draft" && treatmentModules\[entry\.id\] \? entry\.id : undefined\}/);
  assert.doesNotMatch(source, /entry\.data\.promoted|entry\.data\.treatmentDefinition/);
  assert.doesNotMatch(source, /ActionsStateNavigationPrototype|actionsPrototype/);
  assert.doesNotMatch(source, /ButtonCssAuthoring|buttonCssPrototype/);
  assert.equal(existsSync(join(root, "src", "components", "dashboard", "ButtonCssAuthoring.prototype.astro")), false);
});

test("Export implements selected Variant A as a read-only consumer of four compiler artifacts", () => {
  const source = read("src", "components", "dashboard", "FrameworkExportDialog.astro");
  const choice = read("src", "components", "settings", "SettingsExportChoice.astro");
  const choiceSet = read("src", "components", "settings", "SettingsExportChoiceSet.astro");
  const browser = read("src", "framework", "controller", "browser.ts");
  assert.match(source, /framework-elements:outputs/);
  assert.match(source, /framework-export:request/);
  assert.match(source, /selectDataAttribute="data-export-file"/);
  assert.match(source, /value: "tokens", selected: true/);
  assert.match(source, /value: "elements"/);
  assert.match(source, /value: "components"/);
  assert.match(source, /value: "context"/);
  assert.match(source, /downloadAllDataAttribute="data-export-all"/);
  assert.match(source, /diagnosticDataAttribute="data-export-card-diagnostic"/);
  assert.match(source, /itemProblem\.message/);
  assert.match(source, /data-export-direct-copy/);
  assert.match(source, /const copy = async/);
  assert.match(source, /Clipboard access is unavailable/);
  assert.match(source, /Could not copy/);
  assert.match(source, /const copyArtifact = async \(id: ArtifactId\)/);
  assert.match(source, /const saveArtifact = \(id: ArtifactId\)/);
  assert.match(source, /const continueWithContrastDecision = async \(action: \(\) => void \| Promise<void>, requiredArtifact\?: ArtifactId\) =>/);
  assert.match(source, /if \(!await validate\(\)\) \{[\s\S]*?\n\s*\}\n\s*const required = requiredArtifact \? channel\(requiredArtifact\) : undefined;/);
  assert.match(source, /if \(requiredArtifact && !required\?\.available\)/);
  assert.match(source, /continueWithContrastDecision\(\(\) => copyArtifact\(requested\), requested\)/);
  assert.match(source, /continueWithContrastDecision\(\(\) => saveArtifact\(requested\), requested\)/);
  assert.doesNotMatch(source, /const item = channel\(requested\);\s*if \(!item\?\.available\) return;/);
  assert.doesNotMatch(source, /continueWithContrastDecision\(async \(\) => reportCopy\(item\.value/);
  assert.doesNotMatch(source, /await navigator\.clipboard\?\.writeText/);
  assert.match(source, /<SettingsExportChoiceSet/);
  assert.match(choiceSet, /selected=\{choice\.selected\}/);
  assert.match(choice, /aria-pressed=\{role === "tab" \? undefined : selected\}/);
  assert.doesNotMatch(source, /aria-selected=/);
  assert.match(browser, /packageArtifacts\(compilation\.artifacts\)/);
  assert.match(browser, /framework-export:package-ready/);
  assert.match(browser, /framework-export:package-failed/);
  assert.match(browser, /framework-accessibility:failed/);
  assert.match(source, /framework-export:package-failed/);
  assert.match(source, /<dialog[^>]+data-contrast-dialog>[\s\S]*?role="status" data-contrast-feedback/);
  assert.match(source, /id="framework-contrast-title" tabindex="-1"/);
  assert.match(source, /data-contrast-dialog/);
  assert.match(source, /data-contrast-element/);
  assert.match(source, /data-contrast-measurement/);
  assert.match(source, /data-contrast-reference/);
  assert.match(source, /improvementsDialog\?\.showModal\(\)/);
  assert.match(source, /const cancelImprovements = \(\) =>/);
  assert.match(source, /improvementsDialog\?\.addEventListener\("cancel", cancelImprovements\)/);
  assert.doesNotMatch(source, /data-contrast-options/);
  assert.match(source, /Download started/);
  assert.match(source, /Could not start download/);
  assert.doesNotMatch(source, /DTCG|>text\/css<|>text\/markdown<|Ready with|Load order|Use CSS in order/);
  assert.doesNotMatch(source, /buildCss|buildDtcg|framework-preview:update/);
  assert.doesNotMatch(source, /currentCss|currentDtcg/);
});

test("dashboard reset rules exclude Framework Preview descendants", () => {
  const source = read("src", "styles", "global.css");
  assert.match(source, /\*:not\(\[data-framework-preview\], \[data-framework-preview\] \*\)/);
  assert.match(source, /:where\(button, input\):not\(\[data-framework-preview\] \*\)/);
  assert.match(source, /button:not\(\[data-framework-preview\] \*\)/);
  assert.match(source, /\[data-framework-preview\] \{[\s\S]*color: initial;[\s\S]*font: initial;/);
});

test("failed contrast repairs move focus to the new options and clear the message on close", async t => {
  const window = Object.assign(new EventTarget(), { setTimeout() {} });
  const status = {}, feedback = { setAttribute() {} }, show = new EventTarget();
  let buttons, focus;
  const dialog = Object.assign(new EventTarget(), {
    showModal() { this.open = true; },
    close() { this.open = false; this.dispatchEvent(new Event("close")); },
    querySelector(selector) {
      if (selector === "[data-contrast-feedback]") return status;
      if (selector === "[data-contrast-repairs] button") return buttons[0];
    },
  });
  const fields = {
    "[data-contrast-dialog]": dialog,
    "[data-contrast-show]": show,
    "[data-contrast-element]": {},
    "[data-contrast-measurement]": {},
    "[data-contrast-reference]": new EventTarget(),
    "[data-contrast-repairs]": { replaceChildren(...items) { buttons = items; } },
    "[data-export-feedback]": feedback,
  };
  const root = { querySelector: selector => fields[selector], querySelectorAll: () => [], setAttribute() {} };
  const document = {
    querySelector: () => root,
    createElement: () => Object.assign(new EventTarget(), { focus() { focus = this; } }),
  };
  await runClient(t, "dashboard/FrameworkExportDialog", { document, window });
  const advisory = { elementId: "button", ratio: 2, threshold: 4.5, repairs: [{ tokenId: "ink" }, { tokenId: "text" }] };
  window.dispatchEvent(new CustomEvent("framework-elements:outputs", { detail: { accessibilityAdvisories: [advisory] } }));
  show.dispatchEvent(new Event("click"));
  assert.ok(dialog.open);
  const old = buttons[0];
  old.focus();
  window.dispatchEvent(new Event("framework-accessibility:failed"));
  assert.match(status.textContent, /Could not apply/);
  assert.notEqual(buttons[0], old);
  assert.equal(focus, buttons[0]);
  dialog.close();
  assert.equal(status.textContent, "");
  window.dispatchEvent(new Event("framework-accessibility:failed"));
  assert.equal(feedback.textContent, "Could not apply that change.");
});
