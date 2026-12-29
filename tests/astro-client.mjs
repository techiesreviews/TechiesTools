import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";

let mount = 0;

// Run the component's client script with its own imports and just the DOM it uses.
export async function runClient(t, component, globals) {
  const url = new URL("../src/components/" + component + ".astro", import.meta.url);
  const script = readFileSync(url, "utf8").match(/<script>([\s\S]*?)<\/script>/)[1];
  const code = stripTypeScriptTypes(script).replace(/(from |import )"(\.\.?\/[^"]+)"/g,
    (_, prefix, path) => prefix + JSON.stringify(new URL(path, url).href));
  for (const [name, value] of Object.entries(globals)) {
    const original = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { value, configurable: true });
    t.after(() => original ? Object.defineProperty(globalThis, name, original) : delete globalThis[name]);
  }
  await import("data:text/javascript," + encodeURIComponent(code + "\n//# sourceURL=" + url.href) + "#" + encodeURIComponent(t.name) + "-" + ++mount);
}
