// PROTOTYPE, throwaway (TOOLS-75).
import { readFileSync, writeFileSync } from "node:fs";
import { built, compiled, guidance, compileDraftSpecimen, starterPrimitiveDefaults } from "./data.mjs";
import { families } from "./families.mjs";

const rules = {};
const css = compiled.artifacts.elements.value.value;
for (const [, id, rule, body] of css.matchAll(/ {2}\/\* ([\w-]+)\/([\w-]+) \*\/\n([\s\S]*?)(?=\n {2}\/\* |\n\}\s*$)/g)) (rules[id] ??= []).push({ rule, css: body.replace(/^ {2}/gm, "") });
for (const element of built.data.elements.filter((item) => item.lifecycle === "Draft")) {
  const draft = compileDraftSpecimen({ element, primitives: starterPrimitiveDefaults }).css;
  const body = draft.replace(/^@layer elements \{\n|\n\}\n$/g, "").replaceAll(`[data-framework-draft-specimen="${element.id}"] `, "").replace(/ *\/\*.*?\*\/\n/g, "");
  if (body.trim()) rules[element.id] = [{ rule: "draft", css: body.replace(/^ {2}/gm, "") }];
}
const elements = Object.fromEntries(guidance.map((g) => [g.id, {
  title: g.title, purpose: g.purpose, use: g.use, avoid: g.avoid, constraints: g.constraints, accessibility: g.accessibility,
  version: g.version, draft: g.version.startsWith("0.") && g.version !== "0.0.0", native: g.version === "0.0.0", rules: rules[g.id] ?? [],
}]));
const data = JSON.stringify({ elements, families, tokens: starterPrimitiveDefaults }).replaceAll("<", "\\u003c");
const read = (name) => readFileSync(new URL(name, import.meta.url), "utf8");
writeFileSync(new URL("index.html", import.meta.url), read("template.html").replace("/*DATA*/", () => data));
console.log(Object.keys(rules).length, "styled;", Object.values(elements).filter((e) => e.draft).length, "drafts;", "missing:", families.flatMap((f) => f.single.map((s) => s[0])).filter((id) => !elements[id]));
