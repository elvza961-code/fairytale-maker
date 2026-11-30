import { checkStory } from "./safety.js";
import { LENGTH_TARGETS, storyWordCount, type Story, type StoryRequest } from "./story.js";

/**
 * One raw model call. This is the provider boundary: swap Gemini for another
 * LLM by adding a file under providers/ that implements it.
 */
export interface StoryModel {
  generate(req: StoryRequest, previousWordCount?: number): Promise<Story>;
}

export class GenerationError extends Error {
  constructor(
    public readonly reason: "blocked" | "unsafe_output" | "bad_output" | "upstream" | "length",
    message: string,
  ) {
    super(message);
  }
}

export function parseStory(text: string): Story {
  let data: unknown;
  try {
    data = JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/g, ""));
  } catch {
    throw new GenerationError("bad_output", "Model did not return JSON");
  }
  const d = data as { title?: unknown; paragraphs?: unknown; summary?: unknown };
  if (typeof d.title !== "string" || !Array.isArray(d.paragraphs)) {
    throw new GenerationError("bad_output", "Model JSON missing title/paragraphs");
  }
  const paragraphs = d.paragraphs
    .filter((p): p is string => typeof p === "string")
    .map((p) => p.trim())
    .filter(Boolean);
  if (!d.title.trim() || paragraphs.length === 0) throw new GenerationError("bad_output", "Empty story");
  const summary = typeof d.summary === "string" && d.summary.trim() ? d.summary.trim().slice(0, 1500) : undefined;
  return { title: d.title.trim(), paragraphs, ...(summary ? { summary } : {}) };
}

/**
 * Runs the model with guard rails: output safety screen and one retry if the
 * length is off or the output is unsafe/malformed. Returns the best attempt.
 */
export async function generateStory(model: StoryModel, req: StoryRequest, maxAttempts = 2): Promise<Story> {
  const { passMin: lo, passMax: hi } = LENGTH_TARGETS[req.length];
  let lastError: GenerationError | undefined;
  let fallback: Story | undefined;
  let previousWordCount: number | undefined;

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    let story: Story;
    try {
      story = await model.generate(req, previousWordCount);
    } catch (e) {
      if (e instanceof GenerationError && e.reason !== "upstream") {
        lastError = e;
        continue;
      }
      throw e;
    }
    const safety = checkStory(`${story.title}\n${story.paragraphs.join("\n")}\n${story.summary ?? ""}`);
    if (!safety.ok) {
      lastError = new GenerationError("unsafe_output", `Story contained: ${safety.matched.join(", ")}`);
      continue;
    }
    const words = storyWordCount(story);
    if (words >= lo && words <= hi) return story;
    fallback = story;
    previousWordCount = words;
    lastError = new GenerationError("length", `Story had ${words} words`);
  }
  // A safe story of the wrong length is better than nothing.
  if (fallback) return fallback;
  throw lastError ?? new GenerationError("bad_output", "No story generated");
}

export { GeminiStoryModel } from "./providers/gemini.js";
export { MockStoryModel } from "./providers/mock.js";
export { AnthropicStoryModel } from "./providers/anthropic.js";
export { OpenAIStoryModel } from "./providers/openai.js";
