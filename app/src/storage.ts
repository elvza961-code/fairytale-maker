import AsyncStorage from "@react-native-async-storage/async-storage";
import type { Language, SavedStory, Scene, StoryForm } from "./story";

export interface Settings {
  language: Language;
  gatePassed: boolean;
  aiConsent: boolean;
  bedtime: boolean;
  rate: number;
  textScale: number;
  lastForm: StoryForm;
  /** Story server address set by a grown-up; empty means the build default. */
  serverUrl: string;
  /** Storyteller voice: the soothing online voice (names stay on the device) or this device's voice. */
  voice: "cloud" | "device";
  /** Background scene, or "auto" to match the story's themes. */
  background: "auto" | Scene;
  /** New stories allowed per night (0 = no limit). */
  nightlyLimit: number;
  /** When stories were created, for the nightly limit (kept for two days). */
  storyLog: string[];
  /** Start the goodnight routine automatically when read-aloud finishes. */
  routineAfterStory: boolean;
  /** Send scrubbed crash reports to our server (grown-ups can turn it off). */
  crashReports: boolean;
  /** The parent's own AI company and model. The key itself is only in secure storage (keys.ts). */
  ownAi: { provider: string; model: string } | null;
}

/** Reading speeds offered in Settings. */
export const SPEEDS = { slow: 0.8, medium: 1, fast: 1.2 } as const;
export type Speed = keyof typeof SPEEDS;
export function speedFromRate(rate: number): Speed {
  return rate < 0.9 ? "slow" : rate > 1.1 ? "fast" : "medium";
}

const SETTINGS = "fm.settings.v1";
const LIBRARY = "fm.library.v1";

export const DEFAULT_FORM: StoryForm = { childNames: [""], age: null, themes: [], length: null, tts: false, lessons: [] };

export function defaultSettings(language: Language): Settings {
  return { language, gatePassed: false, aiConsent: false, bedtime: false, rate: 1, textScale: 1, lastForm: DEFAULT_FORM, serverUrl: "", background: "auto", voice: "cloud", nightlyLimit: 0, storyLog: [], routineAfterStory: false, crashReports: true, ownAi: null };
}

export async function loadSettings(fallbackLanguage: Language): Promise<Settings> {
  const d = defaultSettings(fallbackLanguage);
  try {
    const raw = await AsyncStorage.getItem(SETTINGS);
    if (!raw) return d;
    const s = JSON.parse(raw) as Partial<Settings>;
    // v1 saved a single theme/lesson; carry them over as one-item selections.
    const old = (s.lastForm ?? {}) as Partial<StoryForm> & { theme?: string; lesson?: StoryForm["lessons"][number] | null; childName?: string };
    const lastForm: StoryForm = {
      ...DEFAULT_FORM,
      ...old,
      themes: Array.isArray(old.themes) ? old.themes : old.theme ? [old.theme] : [],
      lessons: Array.isArray(old.lessons) ? old.lessons : old.lesson ? [old.lesson] : [],
      childNames: Array.isArray(old.childNames) && old.childNames.length ? old.childNames : [old.childName ?? ""],
    };
    delete (lastForm as { childName?: string }).childName;
    delete (lastForm as { theme?: string }).theme;
    delete (lastForm as { lesson?: unknown }).lesson;
    return { ...d, ...s, lastForm };
  } catch {
    return d;
  }
}

export async function saveSettings(s: Settings) {
  await AsyncStorage.setItem(SETTINGS, JSON.stringify(s));
}

export async function loadLibrary(): Promise<SavedStory[]> {
  try {
    const raw = await AsyncStorage.getItem(LIBRARY);
    return raw ? (JSON.parse(raw) as SavedStory[]) : [];
  } catch {
    return [];
  }
}

export async function saveLibrary(stories: SavedStory[]) {
  await AsyncStorage.setItem(LIBRARY, JSON.stringify(stories));
}

export function newId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Change the app language. Theme picks are reset (UAT P3, Elvis #7): chip and
 * typed-in themes are cleared, since they were in the old language.
 * Age, length, lessons and names are kept. Same language: nothing changes.
 */
export function withLanguage(settings: Settings, lang: Language): Settings {
  if (settings.language === lang) return settings;
  return { ...settings, language: lang, lastForm: { ...settings.lastForm, themes: [] } };
}
