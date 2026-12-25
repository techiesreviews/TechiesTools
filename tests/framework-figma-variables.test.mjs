import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import test from "node:test";
import { primitiveTokensFromSnapshot } from "../src/framework/compiler/index.ts";
import { figmaVariables, packageFigmaVariables } from "../src/framework/figma/index.ts";

const scale = ["#dbeafe", "#bfdbfe", "#93c5fd", "#2563eb", "#1d4ed8", "#1e40af", "#1e3a8a"];
const snapshot = {
  variables: { "--shadow-gap": "12px", "--line": "1.5", "--half": "50%", "--accent": "var(--color-blue)", "--veil": "rgb(0 0 0 / 0.4)", "--lost": "var(--nowhere)" },
  colors: [{ name: "Blue", value: "#2563eb", variable: "--color-blue", scale }],
  semantics: { action: { role: "action", reference: "--color-blue", value: "#2563eb", variable: "--action" } },
  type: { label: "text", min: "1", max: "1.125", minRatio: "1.125", maxRatio: "1.333", baseIndex: "m", minWidth: 20, maxWidth: 80, tokens: [{ token: "m", min: 1, max: 1.125 }], family: "Inter", headingFamily: "Space Grotesk" },
  radii: { name: "radius", tokens: [{ token: "s", min: 0.25, max: 0.25 }], minWidth: 20, maxWidth: 80 },
  spacing: { name: "space", tokens: [{ token: "l", min: 1.5, max: 3 }], minWidth: 20, maxWidth: 80 },
};

/** Reads the files the way Figma's help page says it does: nested names joined with "/", and a variable only when it
 * is in every file with the same, supported type and value. */
const readAsFigma = (files) => {
  const supported = {
    color: (value) => value.colorSpace === "srgb" && value.components.length === 3 && value.components.every((part) => part >= 0 && part <= 1) && /^#[0-9A-F]{6}$/.test(value.hex),
    dimension: (value) => value.unit === "px" && Number.isFinite(value.value),
    fontFamily: (value) => typeof value === "string" && !value.includes(","),
    number: Number.isFinite,
    string: (value) => typeof value === "string",
  };
  const flat = (node, path = [], out = new Map()) => {
    if ("$value" in node) {
      assert.deepEqual(Object.keys(node), ["$type", "$value"], `${path.join("/")} holds a value and nothing else`);
      out.set(path.join("/"), node);
    } else for (const [name, child] of Object.entries(node)) {
      assert.doesNotMatch(name, /[{}.$]/, "a name without the signs the format reserves");
      flat(child, [...path, name], out);
    }
    return out;
  };
  const modes = files.map((file) => flat(JSON.parse(file.value)));
  const variables = {};
  for (const [name, first] of modes[0]) {
    variables[name] = modes.map((mode, index) => {
      const token = mode.get(name);
      assert.equal(token?.$type, first.$type, `${name} is in every file with the same type`);
      const alias = /^\{(.+)\}$/.exec(String(token.$value))?.[1].replaceAll(".", "/");
      if (alias) {
        assert.equal(modes[index].get(alias)?.$type, token.$type, `${name} points at ${alias}, which is there`);
        return `-> ${alias}`;
      }
      assert.ok(supported[token.$type](token.$value), `${name} is a ${token.$type} Figma reads`);
      return token.$value.hex ?? token.$value.value ?? token.$value;
    });
  }
  assert.deepEqual(modes.map((mode) => mode.size), modes.map(() => Object.keys(variables).length), "no variable in one file only");
  return variables;
};

test("every token arrives in Figma with a predictable name and a Phone and a Desktop value", () => {
  const result = figmaVariables(primitiveTokensFromSnapshot(snapshot));
  assert.deepEqual(result.files.map((file) => file.name), ["Phone.json", "Desktop.json"]);
  const variables = readAsFigma(result.files);
  assert.deepEqual(variables, {
    "custom/shadow-gap": [12, 12],
    "custom/line": [1.5, 1.5],
    "custom/accent": ["-> color/blue/base", "-> color/blue/base"],
    "color/blue/base": ["#2563EB", "#2563EB"],
    "color/blue/lightest": ["#DBEAFE", "#DBEAFE"],
    "color/blue/lighter": ["#BFDBFE", "#BFDBFE"],
    "color/blue/light": ["#93C5FD", "#93C5FD"],
    "color/blue/dark": ["#1D4ED8", "#1D4ED8"],
    "color/blue/darker": ["#1E40AF", "#1E40AF"],
    "color/blue/darkest": ["#1E3A8A", "#1E3A8A"],
    "semantic/action": ["-> color/blue/base", "-> color/blue/base"],
    "typography/family-body": ["Inter", "Inter"],
    "typography/family-heading": ["Space Grotesk", "Space Grotesk"],
    "typography/family-code": ["Roboto Mono", "Roboto Mono"],
    "typography/m": [16, 18],
    "radius/s": [4, 4],
    "spacing/l": [24, 48],
  });
  assert.equal(result.count, Object.keys(variables).length);
});

test("what Figma cannot hold is left out of both files and named with its reason", () => {
  const { skipped } = figmaVariables(primitiveTokensFromSnapshot(snapshot));
  assert.deepEqual(skipped, [
    { cssName: "--half", reason: "Figma has no variable for a size that depends on its surroundings." },
    { cssName: "--veil", reason: "Colors with transparency cannot be saved for Figma." },
    { cssName: "--lost", reason: "--nowhere does not exist." },
  ]);
});

test("a solid color in another notation gets its own reason, and links say what they link to", () => {
  const custom = { "--brand": "hsl(220 80% 50%)", "--solid": "hsla(220, 80%, 50%, 1)", "--clear": "transparent", "--glass": "#2563eb80", "--tint": "var(--glass)", "--gap": "var(--space-l)", "--odd": "0x10" };
  const { files, skipped } = figmaVariables(primitiveTokensFromSnapshot({ ...snapshot, variables: custom }));
  const notation = "Write the color as hex, rgb() or oklch() to save it for Figma.";
  const transparent = "Colors with transparency cannot be saved for Figma.";
  assert.deepEqual(skipped, [
    { cssName: "--brand", reason: notation },
    { cssName: "--solid", reason: notation },
    { cssName: "--clear", reason: transparent },
    { cssName: "--glass", reason: transparent },
    { cssName: "--tint", reason: "It links to --glass, which is left out too." },
  ]);
  const variables = readAsFigma(files);
  assert.deepEqual(variables["custom/gap"], ["-> spacing/l", "-> spacing/l"]);
  assert.equal(JSON.parse(files[0].value).custom.gap.$type, "dimension");
  assert.deepEqual(variables["custom/odd"], ["0x10", "0x10"]);
});

test("a role whose color cannot be linked keeps its own color, and a circle is left out", () => {
  const token = (id, cssName, value, extra = {}) => ({ id, cssName, value, type: "color", ...extra });
  const { files, skipped } = figmaVariables([
    token("semantic.action", "--action", "var(--gone)", { resolvedValue: "oklch(62.8% 0.2577 29.23)" }),
    token("color.a", "--a", "var(--b)"),
    token("color.b", "--b", "var(--a)"),
  ]);
  assert.deepEqual(readAsFigma(files), { "semantic/action": ["#FF0000", "#FF0000"] });
  assert.deepEqual(skipped.map((item) => item.cssName), ["--a", "--b"]);
});

test("the download is the same two files, byte for byte, every time", () => {
  const variables = figmaVariables(primitiveTokensFromSnapshot(snapshot));
  const one = packageFigmaVariables(variables);
  assert.equal(one.name, "figma-variables.zip");
  assert.deepEqual(one.value, packageFigmaVariables(figmaVariables(primitiveTokensFromSnapshot(snapshot))).value);
  const text = new TextDecoder().decode(one.value);
  for (const file of variables.files) assert.ok(text.includes(file.name) && text.includes(file.value));
});

test("the export cards mix their own quiet backgrounds: the Settings bar turns --muted and --accent into strong colors", async () => {
  for (const file of ["settings/SettingsExportChoice.astro", "dashboard/FigmaVariablesCard.astro"]) {
    const source = await readFile(new URL(`../src/components/${file}`, import.meta.url), "utf8");
    assert.doesNotMatch(source, /background(?:-color)?:[^;]*var\(--(?:muted|accent)\)/, file);
  }
});

test("the export window is wired to the Figma download", async () => {
  const read = (path) => readFile(new URL(`../src/${path}`, import.meta.url), "utf8");
  const [card, dialog, browser] = await Promise.all(["components/dashboard/FigmaVariablesCard.astro", "components/dashboard/FrameworkExportDialog.astro", "framework/controller/browser.ts"].map(read));
  assert.match(card, /<button[^>]*data-export-figma>/);
  assert.match(card, /role="status" data-export-figma-skipped/);
  assert.match(dialog, /framework-export:figma/);
  assert.match(dialog, /"\[data-export-figma\]"\)\?\.toggleAttribute\("disabled"/);
  assert.match(dialog, /name = "framework\.zip"/);
  assert.match(browser, /"framework-export:figma", afterStart\(/);
  assert.match(browser, /name: FIGMA_PACKAGE/);
});
