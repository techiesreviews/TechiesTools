import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";
import { elementFamilies, elementIdsIn } from "../src/framework/element-families.ts";

const knownIds = new Set(readdirSync(new URL("../src/content/elements/", import.meta.url)).filter((file) => file.endsWith(".md")).map((file) => file.slice(0, -3)));
const isKnown = (id) => knownIds.has(id);
const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("every single specimen shows the catalog Element it is named after", () => {
  for (const family of elementFamilies) {
    for (const specimen of family.specimens) {
      assert.ok(isKnown(specimen.id), `${family.id}: ${specimen.id} is not in the catalog`);
      assert.ok(elementIdsIn(specimen.html, isKnown).includes(specimen.id), `${family.id}: ${specimen.id} is missing from its own specimen`);
    }
  }
});

test("every family starts with a combination of several Elements", () => {
  for (const family of elementFamilies) {
    assert.ok(elementIdsIn(family.html, isKnown).length > 1, `${family.id} shows fewer than two Elements`);
  }
});

test("element ids come in reading order, once each, with the input type", () => {
  assert.deepEqual(elementIdsIn(`<p>A<br><input type="email"><input></p><p><b>x</b></p>`, (id) => id !== "br" && id !== "b"), ["p", "input-email", "input-text"]);
});

test("specimen field ids never repeat or clash with an Element's own link target", () => {
  const ids = elementFamilies.flatMap(({ html, specimens }) => [html, ...specimens.map((specimen) => specimen.html)])
    .flatMap((html) => [...html.matchAll(/\sid="([^"]+)"/g)].map((match) => match[1]));
  assert.equal(new Set(ids).size, ids.length);
  assert.deepEqual(ids.filter(isKnown), []);
});

test("the side panel reuses the Settings bar's editor and picker", () => {
  const panel = read("src/components/dashboard/ElementPanel.astro");
  assert.doesNotMatch(panel, /TreatmentCssEditor/);
  assert.match(panel, /framework-combobox:select/);
  assert.match(panel, /part\("style"\)\.append\(styleSettings\)/);
});
