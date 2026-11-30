import { LENGTH_TARGETS, WORDS_PER_PAGE, type StoryLength } from "../contract";
import type { Check } from "./types";

export function estimatePages(wordCount: number): number {
  return Math.round((wordCount / WORDS_PER_PAGE) * 10) / 10;
}

/** UAT G1. Fails outside the acceptance range, warns outside the server's own target band. */
export function checkLength(wordCount: number, length: StoryLength): Check {
  const t = LENGTH_TARGETS[length];
  const [lo, hi] = t.pass;
  const pages = estimatePages(wordCount);
  const detail = `${wordCount} words (~${pages} A4 pages); target ${t.minWords}-${t.maxWords}, pass ${lo}-${hi} for ${length}`;
  if (wordCount < lo || wordCount > hi) return { id: "G1:length", severity: "fail", passed: false, detail };
  if (wordCount < t.minWords || wordCount > t.maxWords)
    return { id: "G1:length", severity: "warn", passed: false, detail: `${detail} (off target, inside pass range)` };
  return { id: "G1:length", severity: "fail", passed: true, detail };
}
