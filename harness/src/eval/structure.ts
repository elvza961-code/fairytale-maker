import { CHILD_PLACEHOLDER, requestThemes, type StoryRequest, type StoryResponse } from "../contract";
import { countWords, words } from "./text";
import type { Check } from "./types";

const STOP = new Set(["and", "the", "a", "an", "of", "with", "in", "on", "for", "to", "who", "is", "are", "about",
  "och", "en", "ett", "med", "som", "om", "på", "för", "till", "det", "den", "är"]);

/** Crude shared stemmer for English and Swedish plurals/inflections; only used for theme matching. */
function stem(w: string): string {
  let s = w;
  if (s.length > 5) s = s.replace(/(arna|orna|erna|ar|or|er|na|en|et)$/, "");
  s = s.replace(/(ies|es|s)$/, "");
  if (s.length > 5) s = s.replace(/(ing|ed)$/, "");
  return s.slice(0, 6);
}

export function themeKeywords(theme: string): string[] {
  return [...new Set(words(theme).filter((w) => w.length > 2 && !STOP.has(w)).map(stem))];
}

export function checkStructure(story: StoryResponse, req: StoryRequest): Check[] {
  const body = story.paragraphs.join("\n\n");
  const actualWords = countWords(body);
  const kws = themeKeywords(requestThemes(req).join(" "));
  const storyStems = new Set(words(`${story.title} ${body}`).map(stem));
  const hit = kws.filter((k) => storyStems.has(k));
  const lastPara = story.paragraphs.at(-1) ?? "";
  return [
    {
      id: "G2:title",
      severity: "fail",
      passed: typeof story.title === "string" && story.title.trim().length > 0 && countWords(story.title) <= 12,
      detail: `title: "${story.title}"`,
    },
    {
      id: "G2:paragraphs",
      severity: "fail",
      passed: Array.isArray(story.paragraphs) && story.paragraphs.length >= 3 && story.paragraphs.every((p) => p.trim().length > 0),
      detail: `${story.paragraphs?.length ?? 0} paragraphs`,
    },
    {
      id: "T3:no-markdown",
      severity: "warn",
      passed: !/(^|\n)\s*(#{1,6}\s|\*\*|[-*]\s)/.test(body),
      detail: "paragraphs should be plain text so TTS doesn't read symbols",
    },
    {
      id: "API:word-count-accurate",
      severity: "fail",
      passed: Math.abs(actualWords - story.wordCount) <= Math.max(10, actualWords * 0.02),
      detail: `reported ${story.wordCount}, counted ${actualWords}`,
    },
    {
      id: "API:echoes-request",
      severity: "fail",
      passed:
        story.age === req.age &&
        story.length === req.length &&
        JSON.stringify(story.themes) === JSON.stringify(requestThemes(req)) &&
        (story.language ?? "en") === (req.language ?? "en"),
      detail: `age/length/theme/language echoed back: ${story.age}/${story.length}/${JSON.stringify(story.themes)}/${story.language}`,
    },
    {
      id: "X1:child-is-hero",
      severity: "fail",
      passed: !req.namedHero || body.includes(CHILD_PLACEHOLDER),
      detail: req.namedHero ? `namedHero: story should use ${CHILD_PLACEHOLDER} for the hero` : "generic hero",
    },
    {
      id: "G2:on-theme",
      severity: "warn",
      passed: kws.length === 0 || hit.length / kws.length >= 0.5,
      detail: `theme keywords found ${hit.length}/${kws.length} (${kws.join(", ")})`,
    },
    {
      id: "G2:has-ending",
      severity: "warn",
      passed: /[.!?…]["'”’]?\s*$/.test(lastPara.trim()),
      detail: "last paragraph should end on a complete sentence (not truncated)",
    },
  ];
}
