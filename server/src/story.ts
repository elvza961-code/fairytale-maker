import { z } from "zod";

/** About 400 words fit on one A4 page (12 pt, normal margins); matches the UAT criteria. */
export const WORDS_PER_A4_PAGE = 400;

/** min/max = what we ask the model for; passMin/passMax = what we accept (UAT G1 pass range). */
export const LENGTH_TARGETS = {
  short: { pages: "2-3", minWords: 800, maxWords: 1200, passMin: 700, passMax: 1300 },
  medium: { pages: "3-6", minWords: 1200, maxWords: 2400, passMin: 1100, passMax: 2600 },
  long: { pages: "6-10", minWords: 2400, maxWords: 4000, passMin: 2200, passMax: 4300 },
} as const;

export const LANGUAGES = ["en", "sv", "bs"] as const;
export type Language = (typeof LANGUAGES)[number];

export const LESSONS = ["kindness", "bravery", "sharing", "honesty", "patience", "friendship"] as const;
export type Lesson = (typeof LESSONS)[number];

export type StoryLength = keyof typeof LENGTH_TARGETS;

export const MIN_AGE = 1;

export const CHILD_PLACEHOLDER = "{{CHILD}}";
export const CHILD2_PLACEHOLDER = "{{CHILD2}}";
export const MAX_AGE = 12;

const themeItem = z
  .string()
  .transform((s) => s.replace(/\s+/g, " ").trim())
  .pipe(z.string().min(2).max(40));

export const storyRequestSchema = z
  .object({
    age: z.number().int().min(MIN_AGE).max(MAX_AGE),
    /** One or more themes, combined into one story. */
    themes: z.array(themeItem).min(1).max(5).optional(),
    /** Legacy single theme (v1 clients). */
    theme: z
      .string()
      .transform((s) => s.replace(/\s+/g, " ").trim())
      .pipe(z.string().min(2).max(60))
      .optional(),
    length: z.enum(["short", "medium", "long"]),
    language: z.enum(LANGUAGES).default("en"),
    lessons: z.array(z.enum(LESSONS)).max(3).optional(),
    /** Legacy single lesson (v1 clients). */
    lesson: z.enum(LESSONS).optional(),
    /**
     * When true the child is the hero. The child's name never reaches the server:
     * the model writes CHILD_PLACEHOLDER and the app substitutes the name on the device.
     */
    namedHero: z.boolean().optional(),
    /** How many children are heroes (sibling mode). 1 = {{CHILD}}, 2 = {{CHILD}} and {{CHILD2}}. */
    heroCount: z.number().int().min(0).max(2).optional(),
    /** Continue a previous story: its title and the summary the model wrote for it. */
    previous: z
      .object({
        title: z.string().trim().min(1).max(200),
        summary: z.string().trim().min(1).max(1500),
        chapter: z.number().int().min(1).max(50).default(1),
      })
      .optional(),
  })
  .refine((r) => (r.themes?.length ?? 0) > 0 || !!r.theme, { message: "themes is required", path: ["themes"] })
  .transform(({ theme, lesson, themes, lessons, namedHero, heroCount, ...rest }) => ({
    ...rest,
    heroCount: heroCount ?? (namedHero ? 1 : 0),
    themes: [...new Set(themes?.length ? themes : [theme!])],
    lessons: [...new Set(lessons ?? (lesson ? [lesson] : []))],
  }));

export type StoryRequest = z.infer<typeof storyRequestSchema>;

export interface Story {
  title: string;
  paragraphs: string[];
  /** 2-4 sentence recap the app sends back to continue the story later. */
  summary?: string;
}

export interface StoryResponse extends Story {
  wordCount: number;
  age: number;
  themes: string[];
  lessons: Lesson[];
  length: StoryLength;
  language: Language;
}

export function countWords(text: string): number {
  const m = text.trim().match(/\S+/g);
  return m ? m.length : 0;
}

export function storyWordCount(story: Story): number {
  return story.paragraphs.reduce((n, p) => n + countWords(p), 0);
}
