/** Shared client-side story types and helpers (mirror server/src/story.ts). */
export type StoryLength = "short" | "medium" | "long";
export type Language = "en" | "sv";
export const LESSONS = ["kindness", "bravery", "sharing", "honesty", "patience", "friendship"] as const;
export type Lesson = (typeof LESSONS)[number];

export const LENGTH_PAGES: Record<StoryLength, string> = { short: "2-3", medium: "3-6", long: "6-10" };
export const CHILD_PLACEHOLDER = "{{CHILD}}";
export const MIN_AGE = 1;
export const MAX_AGE = 12;

export const MAX_THEMES = 5;
export const MAX_LESSONS = 3;

export interface StoryForm {
  childName: string;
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
  /** v1 stories stored a single theme. */
  theme?: string;
  /** Starred in the library; favourites are never trimmed away. */
  favourite?: boolean;
  /** Soothing-voice audio saved on the device for offline listening. */
  offlineAudio?: { texts: string[]; uris: string[] };
}

export function storyThemes(s: SavedStory): string[] {
  return s.themes?.length ? s.themes : s.theme ? [s.theme] : [];
}

/** Replace the placeholder with the child's name (or a friendly fallback). */
export function personalise(text: string, childName: string, language: Language): string {
  const name = childName.trim() || (language === "sv" ? "det lilla barnet" : "the little one");
  return text.split(CHILD_PLACEHOLDER).join(name);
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
  if (f.childName && !/^[\p{L}' -]{1,20}$/u.test(f.childName.trim())) errors.push("name");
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
