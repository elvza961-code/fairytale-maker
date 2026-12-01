/** Shared client-side story types and helpers (mirror server/src/story.ts). */
export type StoryLength = "short" | "medium" | "long";
export type Language = "en" | "sv" | "bs";
export const LANGUAGES: Language[] = ["en", "sv", "bs"];
export const LESSONS = ["kindness", "bravery", "sharing", "honesty", "patience", "friendship"] as const;
export type Lesson = (typeof LESSONS)[number];

export const LENGTH_PAGES: Record<StoryLength, string> = { short: "2-3", medium: "3-6", long: "6-10" };
export const CHILD_PLACEHOLDER = "{{CHILD}}";
export const CHILD2_PLACEHOLDER = "{{CHILD2}}";
export const MAX_HEROES = 2;
export const MIN_AGE = 1;
export const MAX_AGE = 12;

export const MAX_THEMES = 5;
export const MAX_LESSONS = 3;

export interface StoryForm {
  /** Up to two children (sibling mode). Kept on the device only. */
  childNames: string[];
  age: number | null;
  /** Selected themes: suggestion chips and/or the parent's own words. */
  themes: string[];
  length: StoryLength | null;
  tts: boolean;
  lessons: Lesson[];
}

/** As stored in the library: text keeps {{CHILD}}; the name is applied when shown. */
export interface SavedStory {
  id: string;
  createdAt: string;
  title: string;
  paragraphs: string[];
  age: number;
  themes: string[];
  lessons?: Lesson[];
  length: StoryLength;
  language: Language;
  tts: boolean;
  wordCount: number;
  /** Names of the heroes for this story (device only). */
  heroes?: string[];
  /** v1 stories stored a single theme. */
  theme?: string;
  /** Starred in the library; favourites are never trimmed away. */
  favourite?: boolean;
  /** Soothing-voice audio saved on the device for offline listening. */
  offlineAudio?: { texts: string[]; uris: string[] };
  /** Short recap written by the model (name-free); used to continue the story. */
  summary?: string;
  /** Continue-the-story: all parts of one tale share a seriesId; chapter starts at 1. */
  seriesId?: string;
  chapter?: number;
  /** Story picture on the server (name-free). Hidden if it can no longer be loaded. */
  imageUrl?: string;
}

export function storyThemes(s: SavedStory): string[] {
  return s.themes?.length ? s.themes : s.theme ? [s.theme] : [];
}

/** Placeholder -> name map for this device. Missing names get a friendly fallback. */
export function nameMap(childNames: string[], language: Language): Record<string, string> {
  const [a, b] = childNames.map((n) => n.trim());
  const one = { en: "the little one", sv: "det lilla barnet", bs: "mališan" }[language] ?? "the little one";
  const two = { en: "their sibling", sv: "syskonet", bs: "brat ili sestra" }[language] ?? "their sibling";
  return { [CHILD_PLACEHOLDER]: a || one, [CHILD2_PLACEHOLDER]: b || two };
}

/** Replace the placeholders with the children's names (or friendly fallbacks). */
export function personalise(text: string, childNames: string[] | string, language: Language): string {
  const map = nameMap(Array.isArray(childNames) ? childNames : [childNames], language);
  return text.replace(/\{\{CHILD2?\}\}/g, (m) => map[m]);
}

/** Names actually filled in (sibling mode can leave the second empty). */
export function heroNames(childNames: string[]): string[] {
  return childNames.map((n) => n.trim()).filter(Boolean).slice(0, MAX_HEROES);
}

export function normaliseTheme(theme: string): string {
  return theme.replace(/\s+/g, " ").trim();
}

export type FormError = "age" | "theme" | "themeLetters" | "length" | "name";

/** Checks one custom theme the parent typed. */
export function validateCustomTheme(theme: string): "theme" | "themeLetters" | null {
  const t = normaliseTheme(theme);
  if (t.length < 2 || t.length > 40) return "theme";
  if (!/\p{L}/u.test(t)) return "themeLetters";
  return null;
}

export function validateForm(f: StoryForm): FormError[] {
  const errors: FormError[] = [];
  if (f.age === null || !Number.isInteger(f.age) || f.age < MIN_AGE || f.age > MAX_AGE) errors.push("age");
  if (f.themes.length < 1 || f.themes.length > MAX_THEMES) errors.push("theme");
  else {
    const bad = f.themes.map(validateCustomTheme).find(Boolean);
    if (bad) errors.push(bad);
  }
  if (!f.length) errors.push("length");
  const names = f.childNames ?? [(f as { childName?: string }).childName ?? ""];
  if (names.some((n) => n.trim() && !/^[\p{L}' -]{1,20}$/u.test(n.trim()))) errors.push("name");
  return errors;
}

/** Pick a background scene from the theme text. */
export type Scene = "meadow" | "space" | "sea" | "castle" | "forest";
export function sceneForTheme(theme: string | string[]): Scene {
  const t = (Array.isArray(theme) ? theme.join(" ") : theme).toLowerCase();
  if (/space|star|planet|moon|rocket|astronaut|rymd|stjärn|planet|måne|raket/.test(t)) return "space";
  if (/magic|wizard|witch|fairy|magi|trollkarl|häx|fe\b|älv/.test(t)) return "meadow";
  if (/sea|ocean|fish|mermaid|whale|pirate|underwater|hav|fisk|sjöjungfru|val|pirat/.test(t)) return "sea";
  if (/king|queen|castle|princ|knight|dragon|kung|drottning|slott|riddare|drak/.test(t)) return "castle";
  if (/dino|jungle|forest|tree|animal|bear|fox|skog|djur|björn|räv|djungel/.test(t)) return "forest";
  return "meadow";
}
