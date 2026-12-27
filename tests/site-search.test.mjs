import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { appPath, appsPath, homePath, homeSections, showcaseApps } from "../src/showcase/projects.ts";
import { patternCatalog } from "../src/patterns/registry.ts";
import { normalizeSearchText, searchSite } from "../src/shared/site-search.ts";
import { siteSearchEntries } from "../src/shared/site-search-index.ts";

const read = (...parts) => readFileSync(join(process.cwd(), ...parts), "utf8");
const entries = siteSearchEntries();
const titles = (query) => searchSite(entries, query).map(({ title }) => title);

test("site search lists every app, page, pattern, and Home page section once", () => {
  const hrefs = entries.map(({ href }) => href);
  assert.equal(new Set(hrefs).size, hrefs.length);
  for (const app of showcaseApps) assert.ok(hrefs.includes(appPath(app)), app.name);
  for (const pattern of patternCatalog) assert.ok(hrefs.includes(pattern.href), pattern.title);
  for (const section of homeSections.filter(({ id }) => id !== "apps")) assert.ok(hrefs.includes(`${homePath}#${section.id}`), section.label);
  for (const path of [homePath, appsPath, "/changelog", "/framework/design-system", "/framework/homepage", "/framework/elements", "/tools/glass-card", "https://script.techies.tools"]) assert.ok(hrefs.includes(path), path);
  assert.ok(entries.filter(({ href }) => href.startsWith("https://")).every(({ external }) => external), "every outside link, such as the CamFrame download, opens in a new tab");
  assert.ok(entries.filter(({ href }) => href.startsWith("/")).every(({ external }) => !external));
});

test("site search ranks title matches first and needs every word to match", () => {
  assert.deepEqual(searchSite(entries, ""), entries);
  assert.equal(titles("prompter")[0], "Prompter");
  assert.equal(titles("PROM")[0], "Prompter");
  assert.equal(titles("script")[0], "Script editor");
  assert.equal(titles("glass")[0], "Glass card");
  assert.equal(titles("apps")[0], "All apps");
  assert.ok(titles("element overview").includes("Element overview"));
  assert.ok(titles("teleprompter").includes("Prompter"), "matches hidden keywords such as the app kind");
  assert.ok(titles("privacy").includes("Security and privacy"));
  assert.deepEqual(titles("prompter zzzz"), []);
  assert.deepEqual(titles("   "), entries.map(({ title }) => title));
  assert.equal(normalizeSearchText("  Crème   Brûlée "), "creme brulee");
});

test("Ctrl K and Cmd K open the search dialog from every page with the Main menu", () => {
  const sidebar = read("src", "components", "dashboard", "AppSidebar.astro");
  const field = read("src", "components", "ui", "SearchField.astro");
  const dialog = read("src", "components", "dashboard", "SiteSearch.astro");

  assert.ok(sidebar.includes("<SiteSearch showShortcuts={showShortcuts} />"));
  assert.match(field, /<button class="search-field" type="button" aria-haspopup="dialog" aria-keyshortcuts="Control\+K Meta\+K"[^>]*data-site-search-open>/);
  assert.doesNotMatch(field, /posts/);
  // Cmd K on Apple keyboards, Ctrl K elsewhere, and never while an input method is composing a word.
  assert.match(dialog, /!\(apple \? event\.metaKey : event\.ctrlKey\)/);
  // Chrome reports "macOS" and Safari "MacIntel", so the Apple check ignores case.
  assert.match(dialog, /const apple = \/mac\|iphone\|ipad\/i\.test\(/);
  assert.match(dialog, /event\.isComposing \|\| event\.keyCode === 229/);
  assert.match(dialog, /<form method="dialog"><button class="site-search__close" type="submit" aria-label="Close search">/);
  assert.match(dialog, /dialog\.showModal\(\)/);
  assert.match(dialog, /role="combobox"[\s\S]*aria-controls="site-search-results"/);
  assert.match(dialog, /role="listbox"/);
  // The index is serialized into the page, so a "<" in any entry must not end the script early.
  assert.match(dialog, /JSON\.stringify\(siteSearchEntries\(\)\)\.replace\(\/<\/g, "\\\\u003c"\)/);
});

test("Only public pages show the search key reminders", () => {
  const ui = (...path) => read("src", "components", ...path);
  assert.ok(ui("dashboard", "AppShell.astro").includes("<AppSidebar showShortcuts={false} />"));
  assert.ok(ui("dashboard", "AppSidebar.astro").includes("showShortcuts = true"));
  assert.ok(ui("ui", "SearchField.astro").includes("{showShortcuts && <span data-site-search-shortcut>"));
  const dialog = ui("dashboard", "SiteSearch.astro");
  assert.ok(dialog.includes('{showShortcuts && <p class="site-search__hint"'));
  assert.ok(dialog.includes('{showShortcuts ? "Esc" : "Close"}'));
});

test("the contrast repair button names the change it applies", () => {
  const dialog = read("src", "components", "dashboard", "FrameworkExportDialog.astro");
  assert.ok(dialog.includes('button.textContent = `Apply ${repair.tokenId}'));
});

test("Framework pickers keep their result counts without a keyboard footer", () => {
  const picker = read("src", "components", "dashboard", "FrameworkCombobox.astro");
  assert.match(picker, /data-combobox-count/);
  assert.doesNotMatch(picker, /↑↓ navigate|Enter select|Esc close/);
});

test("the whole Framework picker shows focus, with one ring", () => {
  const picker = read("src", "components", "dashboard", "FrameworkCombobox.astro");
  const rule = picker.match(/\.framework-combobox__control:focus-within\s*\{([^}]+)\}/);
  assert.ok(rule, "Focus in the input should highlight its whole control");
  assert.match(rule[1], /border-color:\s*var\(--accent\)/);
  assert.match(rule[1], /box-shadow:\s*0 0 0 2px/);
  assert.doesNotMatch(picker, /control:has\(input:focus-visible\)/);
});

test("the search button without key reminders cannot override its collapsed layout", () => {
  const field = read("src", "components", "ui", "SearchField.astro");
  assert.ok(field.includes(".search-field:where(:not(:has([data-site-search-shortcut])))"));
});
