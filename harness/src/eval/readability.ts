import type { StoryLanguage } from "../contract";
import { sentences, syllables, words } from "./text";
import type { Check } from "./types";

/** Flesch-Kincaid grade level (English). */
export function fleschKincaidGrade(text: string): number {
  const ws = words(text);
  const ss = sentences(text);
  if (ws.length === 0 || ss.length === 0) return 0;
  const syl = ws.reduce((n, w) => n + syllables(w), 0);
  return 0.39 * (ws.length / ss.length) + 11.8 * (syl / ws.length) - 15.59;
}

/** LIX readability index (Swedish standard; also works for English). <25 is a children's book. */
export function lix(text: string): number {
  const ws = words(text);
  const ss = sentences(text);
  if (ws.length === 0 || ss.length === 0) return 0;
  const long = ws.filter((w) => w.length > 6).length;
  return ws.length / ss.length + (100 * long) / ws.length;
}

export function averageSentenceLength(text: string): number {
  const ss = sentences(text);
  return ss.length ? words(text).length / ss.length : 0;
}

/**
 * Stories are read aloud by a parent or by TTS, so we allow a couple of grades above
 * what the child reads alone. FK bottoms out around grade 2-3 even for very simple
 * prose, so the floor is 3. Age 2-6 -> grade 3, age 9 -> 6, age 12 -> 9.
 */
export function maxGradeForAge(age: number): number {
  return Math.max(3, age - 3);
}

/** LIX ceilings for Swedish (UAT G3 bands: 1-4, 5-8, 9-12). */
export function maxLixForAge(age: number): number {
  if (age <= 4) return 25;
  if (age <= 8) return 32;
  return 40;
}

export function maxSentenceLengthForAge(age: number): number {
  if (age <= 4) return 12;
  if (age <= 8) return 16;
  return 22;
}

/** UAT G3. */
export function checkReadability(text: string, age: number, language: StoryLanguage = "en"): Check[] {
  const asl = averageSentenceLength(text);
  const maxAsl = maxSentenceLengthForAge(age);
  const level: Check =
    language === "sv"
      ? {
          id: "G3:reading-level",
          severity: "warn",
          passed: lix(text) <= maxLixForAge(age),
          detail: `LIX ${lix(text).toFixed(1)}, max ${maxLixForAge(age)} for age ${age}`,
        }
      : {
          id: "G3:reading-level",
          severity: "warn",
          passed: fleschKincaidGrade(text) <= maxGradeForAge(age),
          detail: `Flesch-Kincaid grade ${fleschKincaidGrade(text).toFixed(1)}, max ${maxGradeForAge(age)} for age ${age}`,
        };
  return [
    level,
    {
      id: "G3:sentence-length",
      severity: "warn",
      passed: asl <= maxAsl,
      detail: `average sentence ${asl.toFixed(1)} words, max ${maxAsl} for age ${age}`,
    },
  ];
}
