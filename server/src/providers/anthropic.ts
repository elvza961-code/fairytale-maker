import Anthropic from "@anthropic-ai/sdk";
import { GenerationError, parseStory, type StoryModel } from "../generator.js";
import { buildUserPrompt, SYSTEM_INSTRUCTION } from "../prompt.js";
import type { Story, StoryRequest } from "../story.js";

const STORY_SCHEMA = {
  type: "object",
  properties: {
    title: { type: "string" },
    paragraphs: { type: "array", items: { type: "string" } },
    summary: { type: "string" },
  },
  required: ["title", "paragraphs", "summary"],
  additionalProperties: false,
} as const;

/**
 * Anthropic Claude provider (FM_PROVIDER=anthropic). Same contract as the
 * Gemini provider. Uses structured outputs for the JSON shape and server-side
 * refusal fallbacks so a classifier false positive retries on another model.
 */
export class AnthropicStoryModel implements StoryModel {
  private client: Anthropic;
  constructor(
    apiKey: string,
    private model: string,
    baseURL?: string,
  ) {
    this.client = new Anthropic({ apiKey, ...(baseURL ? { baseURL } : {}), maxRetries: 1, timeout: 120_000 });
  }

  async generate(req: StoryRequest, previousWordCount?: number): Promise<Story> {
    let res;
    try {
      // Streaming keeps long stories clear of HTTP timeouts; finalMessage() returns the whole reply.
      res = await this.client.beta.messages
        .stream({
          model: this.model,
          max_tokens: 16000,
          betas: ["server-side-fallback-2026-07-01"],
          fallbacks: "default",
          // Bedtime stories are not hard reasoning; low effort keeps latency and cost down.
          output_config: { effort: "low", format: { type: "json_schema", schema: STORY_SCHEMA } },
          system: SYSTEM_INSTRUCTION,
          messages: [{ role: "user", content: buildUserPrompt(req, previousWordCount) }],
        })
        .finalMessage();
    } catch (e) {
      if (e instanceof Anthropic.BadRequestError) throw new GenerationError("bad_output", `Anthropic rejected request: ${e.message}`);
      if (e instanceof Anthropic.RateLimitError) throw new GenerationError("upstream", "Anthropic rate limit");
      if (e instanceof Anthropic.APIError) throw new GenerationError("upstream", `Anthropic API error ${e.status}`);
      throw new GenerationError("upstream", `Anthropic request failed: ${(e as Error).message}`);
    }
    if (res.stop_reason === "refusal") throw new GenerationError("blocked", `Refused: ${res.stop_details?.category ?? "unknown"}`);
    if (res.stop_reason === "max_tokens") throw new GenerationError("bad_output", "Story was cut off");
    const text = res.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
    return parseStory(text);
  }
}
