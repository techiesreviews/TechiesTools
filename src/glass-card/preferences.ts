import {
  defaultGlassCardSettings,
  sanitizeGlassCardSettings,
  type GlassCardSettings,
} from "./model.ts";

export const GLASS_CARD_STORAGE_KEY = "techies-tools:glass-card:v1";

interface StoredGlassCardSettings {
  version: 1;
  settings: GlassCardSettings;
}

export const serializeGlassCardSettings = (input: Partial<GlassCardSettings>) =>
  JSON.stringify({ version: 1, settings: sanitizeGlassCardSettings(input) } satisfies StoredGlassCardSettings);

const readSettings = (source: string) => {
  const parsed = JSON.parse(source) as Partial<StoredGlassCardSettings> | null;
  if (parsed?.version !== 1 || !parsed.settings || typeof parsed.settings !== "object" || Array.isArray(parsed.settings)) return null;
  return parsed.settings;
};

export const glassCardStore = {
  key: GLASS_CARD_STORAGE_KEY,
  readable(source: string) {
    const settings = readSettings(source);
    if (!settings) return false;
    const valid = sanitizeGlassCardSettings(settings);
    return Object.entries(settings).every(([key, value]) => value === valid[key as keyof GlassCardSettings]);
  },
};

export const parseStoredGlassCardSettings = (source: string | null): GlassCardSettings => {
  try {
    return sanitizeGlassCardSettings(source ? readSettings(source) ?? {} : {});
  } catch {
    return { ...defaultGlassCardSettings };
  }
};
