import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { join } from "node:path";

const source = readFileSync(join(process.cwd(), "src", "components", "dashboard", "DesignSystemPreview.astro"), "utf8");
const markup = source.match(/<article class="fp-role-specimen"[\s\S]*?<\/article>/)?.[0] ?? "";
const rules = source.split("\n").filter((line) => line.trimStart().startsWith(".fp-role-specimen")).join("\n");

test("the role specimen replaces the isolated focus strip after the contrast cards", () => {
  assert.doesNotMatch(source, /fp-focus-preview/);
  assert.match(source, /data-fp-contrast><\/div>\s*<article class="fp-role-specimen"/);
  assert.match(markup, /<h3>[^<]+<\/h3>\s*<p>[^<]+<\/p>/);
  assert.equal(markup.match(/<button /g)?.length, 2);
  assert.equal(markup.match(/is-focus-preview/g)?.length, 1);
});

test("the role specimen shows surface, text, action, border, and focus without correcting them", () => {
  for (const role of ["surface", "text", "action", "border", "focus"]) {
    assert.match(rules, new RegExp(`var\\(--semantic-${role}\\)`));
  }
  assert.doesNotMatch(rules, /#[0-9a-f]{3,8}\b|(?:rgba?|hsla?|oklch|color-mix|contrast-color|light-dark)\(|[:,(\s](?:white|black)(?![-\w])/i);
  assert.doesNotMatch(rules, /var\(--color-/);
});
