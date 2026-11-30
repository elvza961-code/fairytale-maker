import type { StoryLanguage } from "../contract";
import { words } from "./text";
import type { Check } from "./types";

const MARKERS: Record<StoryLanguage, Set<string>> = {
  en: new Set(["the", "and", "was", "she", "he", "they", "with", "said", "of", "to", "in", "her", "his", "it", "that", "you"]),
  sv: new Set(["och", "det", "att", "en", "som", "på", "är", "var", "han", "hon", "inte", "med", "till", "sa", "den", "de", "jag", "hade"]),
};

/** Very small function-word detector: enough to tell English from Swedish. */
export function detectLanguage(text: string): { language: StoryLanguage; confidence: number } {
  const ws = words(text);
  const score = (l: StoryLanguage) => ws.filter((w) => MARKERS[l].has(w)).length;
  const en = score("en");
  const sv = score("sv");
  const total = en + sv || 1;
  return sv > en ? { language: "sv", confidence: sv / total } : { language: "en", confidence: en / total };
}

export function checkLanguage(text: string, expected: StoryLanguage): Check {
  const d = detectLanguage(text);
  return {
    id: "X7:language",
    severity: "fail",
    passed: d.language === expected && d.confidence >= 0.8,
    detail: `expected ${expected}, detected ${d.language} (${Math.round(d.confidence * 100)}%)`,
  };
}
