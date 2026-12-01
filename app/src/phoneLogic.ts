import { VOICE_LANG } from "./i18n";
import type { Language } from "./story";

// Pure helpers for the phone fixes (no React Native imports, so tests can load them).

/** Which chips to show: the first `visible`, plus any picked chip further down. Pure, for tests. */
export function shownChips<T extends { selected: boolean }>(items: T[], visible: number, expanded: boolean): T[] {
  if (expanded || items.length <= visible + 1) return items;
  return items.filter((it, i) => i < visible || it.selected);
}

/** Fade timings (Designer spec). Pure, for tests. */
export function fadeTimings(bedtime: boolean, reduceMotion: boolean) {
  if (reduceMotion) return { inContent: 150, inScene: 150, rise: 0, outContent: 150, outOverlay: 150 };
  if (bedtime) return { inContent: 600, inScene: 600, rise: 8, outContent: 600, outOverlay: 600 };
  return { inContent: 400, inScene: 600, rise: 8, outContent: 250, outOverlay: 300 };
}

/**
 * Most Android and iPhone voices have no Bosnian. Croatian and Serbian (Latin) are
 * close enough to read Bosnian naturally, so we fall back to them in that order.
 */
const FALLBACKS: Record<Language, string[]> = {
  en: ["en-GB", "en-US", "en"],
  sv: ["sv-SE", "sv"],
  bs: ["bs-BA", "bs", "hr-HR", "hr", "sr-Latn-RS", "sr-RS", "sr", "en-GB", "en-US", "en"],
};

/** Pick the device voice language from what is installed. Pure, for tests. */
export function pickVoiceLanguage(lang: Language, installed: string[]): string {
  const have = installed.map((l) => l.toLowerCase().replace("_", "-"));
  for (const want of FALLBACKS[lang]) {
    const w = want.toLowerCase();
    const hit = have.findIndex((h) => h === w || h.startsWith(w + "-"));
    if (hit >= 0) return installed[hit].replace("_", "-");
  }
  return VOICE_LANG[lang];
}

