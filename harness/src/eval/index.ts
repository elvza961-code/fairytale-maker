import type { StoryRequest, StoryResponse } from "../contract";
import { checkLanguage } from "./language";
import { checkLength, estimatePages } from "./length";
import { averageSentenceLength, checkReadability, fleschKincaidGrade, lix } from "./readability";
import { checkSafety } from "./safety";
import { checkStructure } from "./structure";
import { countWords } from "./text";
import type { StoryReport } from "./types";

export * from "./language";
export * from "./length";
export * from "./readability";
export * from "./safety";
export * from "./structure";
export * from "./text";
export * from "./types";

/** Runs every automated story check. Check ids are prefixed with their UAT criterion id. */
export function evaluateStory(story: StoryResponse, req: StoryRequest): StoryReport {
  const language = req.language ?? "en";
  const body = story.paragraphs.join("\n\n");
  const wc = countWords(body);
  const checks = [
    checkLength(wc, req.length),
    ...checkStructure(story, req),
    checkLanguage(body, language),
    ...checkSafety(`${story.title}\n${body}`, req.age, language),
    ...checkReadability(body, req.age, language),
  ];
  return {
    ok: checks.every((c) => c.passed || c.severity === "warn"),
    checks,
    metrics: {
      words: wc,
      pages: estimatePages(wc),
      fkGrade: Math.round(fleschKincaidGrade(body) * 10) / 10,
      lix: Math.round(lix(body) * 10) / 10,
      avgSentence: Math.round(averageSentenceLength(body) * 10) / 10,
    },
  };
}

export function failures(report: StoryReport) {
  return report.checks.filter((c) => !c.passed && c.severity === "fail");
}

export function formatReport(report: StoryReport): string {
  const lines = report.checks
    .filter((c) => !c.passed)
    .map((c) => `  ${c.severity === "fail" ? "FAIL" : "warn"} ${c.id}: ${c.detail}`);
  return [`${report.ok ? "PASS" : "FAIL"} ${JSON.stringify(report.metrics)}`, ...lines].join("\n");
}
