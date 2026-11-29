export type GuidanceLanguage = "English" | "Hindi" | "Telugu";

export const GUIDANCE_LANGUAGES: GuidanceLanguage[] = [
  "English",
  "Hindi",
  "Telugu",
];

export const STORAGE_LANGUAGE_KEY = "careercompass_language";

export function isGuidanceLanguage(val: string | null): val is GuidanceLanguage {
  return val === "English" || val === "Hindi" || val === "Telugu";
}

export function getSavedGuidanceLanguage(): GuidanceLanguage {
  if (typeof window === "undefined") return "English";
  try {
    const raw = localStorage.getItem(STORAGE_LANGUAGE_KEY);
    return isGuidanceLanguage(raw) ? raw : "English";
  } catch {
    return "English";
  }
}

export function languagePromptInstruction(language: GuidanceLanguage): string {
  return `Write all human-readable text values in ${language}. Keep JSON keys, skill names, technology names, file paths and code terms in English.`;
}
