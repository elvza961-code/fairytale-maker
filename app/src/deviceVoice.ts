import * as Speech from "expo-speech";
import { VOICE_LANG } from "./i18n";
import { pickVoiceLanguage } from "./phoneLogic";
import type { Language } from "./story";

export { pickVoiceLanguage };

const cache = new Map<Language, string>();

/** Device voice language for a story language; cached after the first lookup. */
export async function deviceVoiceLanguage(lang: Language): Promise<string> {
  const hit = cache.get(lang);
  if (hit) return hit;
  let langs: string[] = [];
  try {
    langs = (await Speech.getAvailableVoicesAsync()).map((v) => v.language);
  } catch {
    // unknown: use the default
  }
  const pick = langs.length ? pickVoiceLanguage(lang, langs) : VOICE_LANG[lang];
  cache.set(lang, pick);
  return pick;
}

/** Synchronous best guess (after deviceVoiceLanguage has run once). */
export function cachedVoiceLanguage(lang: Language): string {
  return cache.get(lang) ?? VOICE_LANG[lang];
}
