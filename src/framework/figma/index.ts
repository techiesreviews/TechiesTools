/**
 * The Framework's tokens as design token files that Figma's own "drop files into the Variables view" reads.
 * Figma makes one mode per file and only keeps a variable that is in every file with the same type, so the sizes that
 * grow with the screen become two modes: Phone (the smallest size) and Desktop (the largest).
 * Its rules: https://help.figma.com/hc/en-us/articles/15343816063383-Modes-for-variables
 */
import type { PrimitiveToken } from "../compiler/index.ts";
import { parseColor } from "../colors/contrast.ts";
import { packageTextFiles, type PackagedTextFiles } from "../../shared/package-text-files.ts";

export const FIGMA_MODES = ["Phone", "Desktop"] as const;
export type FigmaMode = typeof FIGMA_MODES[number];
export type FigmaFile = { name: `${FigmaMode}.json`; mode: FigmaMode; value: string };
export type FigmaSkipped = { cssName: string; reason: string };
export type FigmaVariables = { files: readonly FigmaFile[]; count: number; skipped: readonly FigmaSkipped[] };

type FigmaValue = { type: "color" | "dimension" | "fontFamily" | "number" | "string"; phone: unknown; desktop: unknown };

const ROOT_FONT_PX = 16;
const round = (value: number, digits: number) => Number(value.toFixed(digits));
const px = (value: string) => {
  const match = /^([+-]?(?:\d+(?:\.\d+)?|\.\d+))(rem|px)$/i.exec(value.trim());
  return match ? { value: round(Number(match[1]) * (match[2].toLowerCase() === "rem" ? ROOT_FONT_PX : 1), 3), unit: "px" } : undefined;
};

const colorValue = (source: string) => {
  const linear = parseColor(source);
  if (!linear) return undefined;
  const components = linear.map((channel) => round(channel <= 0.0031308 ? 12.92 * channel : 1.055 * channel ** (1 / 2.4) - 0.055, 5));
  const hex = `#${components.map((channel) => Math.round(channel * 255).toString(16).padStart(2, "0")).join("")}`.toUpperCase();
  return { colorSpace: "srgb", components, alpha: 1, hex };
};

const alphaOf = (source: string) => {
  const value = source.trim();
  if (/^transparent$/i.test(value)) return 0;
  const hex = /^#(?:[0-9a-f]{3}([0-9a-f])|[0-9a-f]{6}([0-9a-f]{2}))$/i.exec(value);
  if (hex) return hex[1] ? Number.parseInt(hex[1], 16) / 15 : Number.parseInt(hex[2], 16) / 255;
  const alpha = /(?:\/|^(?:rgb|hsl)a?\([^,]+,[^,]+,[^,]+,)\s*([\d.]+)(%?)\s*\)$/i.exec(value);
  return alpha ? Number(alpha[1]) / (alpha[2] ? 100 : 1) : 1;
};
const IN_A_CIRCLE = "It refers to itself.";

const directValue = (token: PrimitiveToken, value: string): FigmaValue | string => {
  if (token.type === "color") {
    const color = colorValue(value);
    return color ? { type: "color", phone: color, desktop: color }
      : alphaOf(value) < 1 ? "Colors with transparency cannot be saved for Figma."
      : "Write the color as hex, rgb() or oklch() to save it for Figma.";
  }
  if (token.type === "dimension") {
    const fluid = /^clamp\(([^,]+),.*,([^,]+)\)$/.exec(value);
    const [phone, desktop] = fluid ? [px(fluid[1]), px(fluid[2])] : [px(value), px(value)];
    return phone && desktop ? { type: "dimension", phone, desktop } : "Figma has no variable for a size that depends on its surroundings.";
  }
  if (token.id.startsWith("typography.family-")) {
    const family = value.split(",")[0].trim().replace(/^['"]|['"]$/g, "");
    return { type: "fontFamily", phone: family, desktop: family };
  }
  if (/^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/.test(value.trim())) return { type: "number", phone: Number(value), desktop: Number(value) };
  return { type: "string", phone: value, desktop: value };
};

const referenceOf = (value: string) => /^var\((--[a-z0-9-]+)\)$/i.exec(value)?.[1];

export const figmaVariables = (primitives: readonly PrimitiveToken[]): FigmaVariables => {
  const byCssName = new Map(primitives.map((token) => [token.cssName, token]));
  // A design token cannot hold a value and other tokens at once, so "color.brand" becomes "color.brand.base" beside
  // "color.brand.light".
  const paths = new Map(primitives.map((token) => {
    const id = token.id.replace(/^variable\./, "custom.");
    return [token.cssName, (primitives.some((other) => other.id.startsWith(`${token.id}.`)) ? `${id}.base` : id).split(".")];
  }));

  const resolve = (token: PrimitiveToken, seen: ReadonlySet<string>): FigmaValue | string => {
    if (seen.has(token.cssName)) return IN_A_CIRCLE;
    const reference = referenceOf(token.value);
    if (!reference) return directValue(token, token.value);
    const target = byCssName.get(reference);
    const found = target ? resolve(target, new Set([...seen, token.cssName])) : `${reference} does not exist.`;
    if (target && typeof found !== "string") {
      const alias = `{${paths.get(target.cssName)!.join(".")}}`;
      return { type: found.type, phone: alias, desktop: alias };
    }
    if (token.resolvedValue) return directValue(token, token.resolvedValue);
    return target && found !== IN_A_CIRCLE ? `It links to ${reference}, which is left out too.` : found;
  };

  const skipped: FigmaSkipped[] = [];
  const trees: Record<"phone" | "desktop", Record<string, unknown>> = { phone: {}, desktop: {} };
  let count = 0;
  for (const token of primitives) {
    const value = resolve(token, new Set());
    if (typeof value === "string") {
      skipped.push({ cssName: token.cssName, reason: value });
      continue;
    }
    const path = paths.get(token.cssName)!;
    for (const mode of ["phone", "desktop"] as const) {
      let group = trees[mode];
      for (const part of path.slice(0, -1)) group = (group[part] ??= {}) as Record<string, unknown>;
      group[path[path.length - 1]] = { $type: value.type, $value: value[mode] };
    }
    count += 1;
  }

  const file = (mode: FigmaMode): FigmaFile => ({
    name: `${mode}.json`,
    mode,
    value: `${JSON.stringify(mode === "Phone" ? trees.phone : trees.desktop, null, 2)}\n`,
  });
  return { files: FIGMA_MODES.map(file), count, skipped };
};

export const packageFigmaVariables = (variables: FigmaVariables): PackagedTextFiles =>
  packageTextFiles("figma-variables.zip", variables.files.map(({ name, value }) => ({ name, value })));
