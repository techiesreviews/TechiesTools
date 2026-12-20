// PROTOTYPE, throwaway (TOOLS-75). Compiles the real Framework CSS and collects the real Element Guidance.
import { readdirSync, readFileSync } from "node:fs";
import yaml from "js-yaml";
import { buildElementCatalog } from "../../src/framework/catalog/index.ts";
import { compileDraftSpecimen, compileFramework } from "../../src/framework/compiler/index.ts";
import { starterPrimitiveDefaults, starterTokenRegistry } from "../../src/framework/starter/index.ts";
import { treatmentModules } from "../../src/framework/treatments/index.ts";

const dir = new URL("../../src/content/elements/", import.meta.url);
const guidance = readdirSync(dir).filter((f) => f.endsWith(".md")).map((f) => ({
  id: f.slice(0, -3),
  ...yaml.load(readFileSync(new URL(f, dir), "utf8").split(/^---$/m)[1], { schema: yaml.JSON_SCHEMA }),
}));
const built = buildElementCatalog({ guidance, treatments: treatmentModules, tokens: starterTokenRegistry });
if (!built.success) throw new Error(JSON.stringify(built.diagnostics.slice(0, 3)));
const compiled = compileFramework({
  catalog: built.data, primitiveDefaults: starterPrimitiveDefaults,
  identity: { id: "techies", name: "Techies Framework" }, sourceRevision: "prototype", contextSchemaVersion: "2",
});
export { built, compiled, guidance, compileDraftSpecimen, starterPrimitiveDefaults };
