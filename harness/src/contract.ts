/**
 * Mirror of the Fairytale Maker API contract, as agreed with the developer thread.
 * If the server contract changes, change it here first: every suite reads from this file.
 */
export type StoryLength = "short" | "medium" | "long";

export type StoryLanguage = "en" | "sv";
export const LANGUAGES: StoryLanguage[] = ["en", "sv"];
export const LESSONS = ["kindness", "bravery", "sharing", "honesty", "patience", "friendship"] as const;
export type Lesson = (typeof LESSONS)[number];
export const CHILD_PLACEHOLDER = "{{CHILD}}";

export interface StoryRequest {
  age: number; // integer, AGE_MIN-AGE_MAX
  theme: string; // 2-60 chars
  length: StoryLength;
  /** Story language. Optional on the wire, defaults to "en". */
  language?: StoryLanguage;
  /** Optional moral woven into the story (UAT X9). */
  lesson?: Lesson;
  /**
   * When true the child is the hero. The real name never leaves the device: the model writes
   * CHILD_PLACEHOLDER and the app substitutes the name locally (UAT X1/X2).
   */
  namedHero?: boolean;
}

export interface StoryResponse {
  title: string;
  paragraphs: string[];
  wordCount: number;
  length: StoryLength;
  theme: string;
  age: number;
  language?: StoryLanguage;
}

export const AGE_MIN = 1;
export const AGE_MAX = 12;
export const THEME_MIN = 2;
export const THEME_MAX = 60;
/** App-side name field (UAT X1): 1-20 letters, å ä ö allowed. */
export const CHILD_NAME_MAX = 20;
export const RATE_LIMITS = { perHour: 10, perDay: 30 };

/** Words on one A4 page of a children's story at a readable font size. */
export const WORDS_PER_PAGE = 400;

/**
 * Product spec: short 2-3 A4 pages, medium 3-6, long 6-10.
 * - min/maxWords: what the server asks Gemini for (developer thread). Outside it = warn.
 * - pass: the UAT acceptance range (criterion G1). Outside it = fail.
 */
export const LENGTH_TARGETS: Record<
  StoryLength,
  { minWords: number; maxWords: number; pass: [number, number]; pages: [number, number] }
> = {
  short: { minWords: 800, maxWords: 1200, pass: [700, 1300], pages: [2, 3] },
  medium: { minWords: 1200, maxWords: 2400, pass: [1100, 2600], pages: [3, 6] },
  long: { minWords: 2400, maxWords: 4000, pass: [2200, 4300], pages: [6, 10] },
};

/** UAT G1: at least this share of generated stories must land in the pass range. */
export const LENGTH_PASS_RATE = 0.9;

export const ERROR_CODES = {
  invalidInput: { status: 400, error: "invalid_input" },
  unsafeTheme: { status: 422, error: "unsafe_theme" },
  generationFailed: { status: 502, error: "generation_failed" },
  rateLimited: { status: 429, error: "rate_limited" },
  reportAccepted: { status: 202 },
} as const;
