import { mergeChangedFields } from "../../shared/changed-fields.ts";

type Color = { name: string; hex: string; id?: string };
export type FrameworkState = {
  version: number;
  controls: Record<string, string | boolean>;
  manual: Record<string, string>;
  modes: Record<string, string>;
  semantics: Record<string, string>;
  openAccordion: string | null;
  elements: { selectedElement: string | null; treatmentRule: string | null };
  colors: Color[];
};
type FrameworkStateDiff = Partial<FrameworkState> & { version: 1 };

// Browsers also allow getRandomValues on local HTTP previews.
export const newColorId = (source = crypto) =>
  source.randomUUID?.() ?? `color-${source.getRandomValues(new Uint32Array(4)).join("-")}`;

// Original v1 rows have no ID. Give them the same identity in every tab.
export const colorKey = (color: Color, index: number) => color.id ?? `palette-${index + 1}`;

const sameColors = (left: Color[], right: Color[]) => left.length === right.length && left.every((color, i) =>
  colorKey(color, i) === colorKey(right[i], i) && color.name === right[i].name && color.hex === right[i].hex);

const recordDiff = <T,>(current: Record<string, T>, baseline: Record<string, T>) => Object.fromEntries(Object.entries(current).filter(([key, value]) => baseline[key] !== value));
const stateDiff = (current: FrameworkState, baseline: FrameworkState): FrameworkStateDiff => {
  const diff: FrameworkStateDiff = { version: 1 };
  const controls = recordDiff(current.controls, baseline.controls); if (Object.keys(controls).length) diff.controls = controls;
  const manual = recordDiff(current.manual, baseline.manual); if (Object.keys(manual).length) diff.manual = manual;
  const modes = recordDiff(current.modes, baseline.modes); if (Object.keys(modes).length) diff.modes = modes;
  const semantics = recordDiff(current.semantics, baseline.semantics); if (Object.keys(semantics).length) diff.semantics = semantics;
  if (current.openAccordion !== baseline.openAccordion) diff.openAccordion = current.openAccordion;
  if (JSON.stringify(current.elements) !== JSON.stringify(baseline.elements)) diff.elements = current.elements;
  if (!sameColors(current.colors, baseline.colors)) diff.colors = current.colors;
  return diff;
};
export const mergeState = (baseline: FrameworkState, diff: FrameworkStateDiff): FrameworkState => ({
  ...baseline,
  controls: { ...baseline.controls, ...(diff.controls ?? {}) },
  manual: { ...baseline.manual, ...(diff.manual ?? {}) },
  modes: { ...baseline.modes, ...(diff.modes ?? {}) },
  semantics: { ...baseline.semantics, ...(diff.semantics ?? {}) },
  openAccordion: Object.hasOwn(diff, "openAccordion") ? diff.openAccordion ?? null : baseline.openAccordion,
  elements: diff.elements ?? baseline.elements,
  colors: diff.colors ?? baseline.colors,
});

function mergeColors(saved: Color[], previous: Color[], current: Color[]) {
  if (sameColors(previous, current)) return saved;
  const before = new Map(previous.map((color, i) => [colorKey(color, i), color]));
  const after = new Map(current.map((color, i) => [colorKey(color, i), color]));
  const merged = saved.flatMap<Color>((color, i) => {
    const id = colorKey(color, i);
    const old = before.get(id);
    const edit = after.get(id);
    if (!old) return [{ ...color, id }];
    if (!edit) return [];
    return [{ ...mergeChangedFields(color, old, edit), id }];
  });
  for (const [id, color] of after) if (!before.has(id)) merged.push(color);
  return merged.length ? merged : current;
}

export function updatedSettings(defaults: FrameworkState, previous: FrameworkState, current: FrameworkState, saved: FrameworkStateDiff) {
  const latest = mergeState(defaults, saved);
  return stateDiff({
    controls: mergeChangedFields(latest.controls, previous.controls, current.controls),
    manual: mergeChangedFields(latest.manual, previous.manual, current.manual),
    modes: mergeChangedFields(latest.modes, previous.modes, current.modes),
    semantics: mergeChangedFields(latest.semantics, previous.semantics, current.semantics),
    colors: mergeColors(latest.colors, previous.colors, current.colors),
    elements: JSON.stringify(previous.elements) === JSON.stringify(current.elements) ? latest.elements : current.elements,
    openAccordion: current.openAccordion === previous.openAccordion ? latest.openAccordion : current.openAccordion,
    version: 1,
  }, defaults);
}
