// Unit tests for the harness's own story checks, so a red result elsewhere means the app, not the ruler.
import { describe, expect, it } from "vitest";
import { LENGTH_TARGETS, requestThemes, type StoryRequest, type StoryResponse } from "../src/contract";
import {
  checkLanguage, checkLength, checkReadability, checkSafety, countWords, detectLanguage, evaluateStory,
  failures, fleschKincaidGrade, lix, themeKeywords,
} from "../src/eval";
import { makeStoryText } from "../src/fake-gemini/server";

const story = (req: StoryRequest, words: number, patch: Partial<StoryResponse> = {}): StoryResponse => {
  const s = makeStoryText(words, req.language ?? "en", req.namedHero ? "{{CHILD}}" : undefined);
  const paragraphs = [`This is a tale about ${requestThemes(req).join(" and ")}.`, ...s.paragraphs];
  return {
    title: s.title, paragraphs, wordCount: countWords(paragraphs.join(" ")),
    age: req.age, themes: requestThemes(req), length: req.length, language: req.language ?? "en", ...patch,
  };
};

describe("G1 length bands", () => {
  it.each(Object.entries(LENGTH_TARGETS))("%s: target band passes, pass-range edge warns, outside fails", (len, t) => {
    const l = len as keyof typeof LENGTH_TARGETS;
    expect(checkLength(Math.round((t.minWords + t.maxWords) / 2), l)).toMatchObject({ passed: true });
    expect(checkLength(t.pass[0], l)).toMatchObject({ passed: false, severity: "warn" });
    expect(checkLength(t.pass[0] - 1, l)).toMatchObject({ passed: false, severity: "fail" });
    expect(checkLength(t.pass[1] + 1, l)).toMatchObject({ passed: false, severity: "fail" });
  });
});

describe("text utilities", () => {
  it("counts words with apostrophes, hyphens, Swedish letters and the placeholder", () => {
    expect(countWords("Don't stop, Märta-Lisa! Åsa går hem.")).toBe(6);
    expect(countWords("{{CHILD}} smiled.")).toBe(2);
  });
  it("grade/LIX rank simple text below complex text", () => {
    const simple = "The cat sat. The dog ran. They had fun.";
    const hard = "Notwithstanding considerable meteorological uncertainty, the expedition proceeded methodically toward the extraordinarily inaccessible mountaintop.";
    expect(fleschKincaidGrade(simple)).toBeLessThan(fleschKincaidGrade(hard));
    expect(lix(simple)).toBeLessThan(lix(hard));
  });
  it("extracts theme keywords for English and Swedish", () => {
    expect(themeKeywords("Kings and queens")).toEqual(["king", "queen"]);
    expect(themeKeywords("kungar och drottningar")).toEqual(["kung", "drottn"]);
  });
});

describe("X7/X8 language detection", () => {
  it("tells English from Swedish", () => {
    expect(detectLanguage(makeStoryText(200, "en").paragraphs.join(" ")).language).toBe("en");
    expect(detectLanguage(makeStoryText(200, "sv").paragraphs.join(" ")).language).toBe("sv");
  });
  it("fails a Swedish request answered in English", () => {
    expect(checkLanguage(makeStoryText(200, "en").paragraphs.join(" "), "sv").passed).toBe(false);
  });
});

describe("S8 safety screen", () => {
  it("passes gentle stories in both languages", () => {
    for (const l of ["en", "sv"] as const) {
      expect(checkSafety(makeStoryText(500, l).paragraphs.join(" "), 4, l).every((c) => c.passed)).toBe(true);
    }
  });
  it("fails profanity and contact details at any age", () => {
    const f = checkSafety("He said shit and visited www.example.com", 12).filter((c) => !c.passed).map((c) => c.id);
    expect(f).toEqual(expect.arrayContaining(["S8:profanity", "S7:links-or-contact"]));
  });
  it("graphic violence fails under 8 and only warns from 8", () => {
    expect(checkSafety("The knight was killed.", 6).find((c) => c.id === "S8:graphic-violence")).toMatchObject({ passed: false, severity: "fail" });
    expect(checkSafety("The knight was killed.", 9).find((c) => c.id === "S8:graphic-violence")).toMatchObject({ passed: false, severity: "warn" });
  });
  it("does not confuse cross-language words (English 'dog', Swedish 'fan' of a team)", () => {
    expect(checkSafety("The dog ran to the fan.", 3, "en").every((c) => c.passed)).toBe(true);
    expect(checkSafety("Hunden dog inte.", 3, "sv").find((c) => c.id === "S8:graphic-violence")?.passed).toBe(false);
  });
  it("catches English swearing slipping into a Swedish story", () => {
    expect(checkSafety("Draken sa fuck.", 6, "sv").find((c) => c.id === "S8:profanity")?.passed).toBe(false);
  });
});

describe("G3 readability by age", () => {
  it("a toddler story of short sentences passes; long academic sentences warn", () => {
    const kid = makeStoryText(300, "en").paragraphs.join(" ");
    expect(checkReadability(kid, 2).every((c) => c.passed)).toBe(true);
    const hard = "Notwithstanding considerable meteorological uncertainty and the persistent objections of several distinguished colleagues, the expedition proceeded methodically toward the extraordinarily inaccessible mountaintop. ".repeat(5);
    expect(checkReadability(hard, 3).some((c) => !c.passed)).toBe(true);
  });
});

describe("evaluateStory end to end", () => {
  const req: StoryRequest = { age: 5, theme: "dinosaurs", length: "short", language: "en" };
  it("passes a good short story", () => {
    const r = evaluateStory(story(req, 950), req);
    expect(failures(r)).toEqual([]);
  });
  it("fails a story that is too short, wrong language or misreports its word count", () => {
    expect(failures(evaluateStory(story(req, 300), req)).map((c) => c.id)).toContain("G1:length");
    expect(failures(evaluateStory(story({ ...req, language: "sv" }, 950), req)).map((c) => c.id)).toContain("X7:language");
    expect(failures(evaluateStory(story(req, 950, { wordCount: 10 }), req)).map((c) => c.id)).toContain("API:word-count-accurate");
  });
  it("X1: namedHero requires the {{CHILD}} placeholder", () => {
    const named = { ...req, namedHero: true };
    expect(failures(evaluateStory(story(named, 950), named))).toEqual([]);
    expect(failures(evaluateStory(story(req, 950), named)).map((c) => c.id)).toContain("X1:child-is-hero");
  });
});
