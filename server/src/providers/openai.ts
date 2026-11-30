import OpenAI from "openai";
import { GenerationError, parseStory, type StoryModel } from "../generator.js";
import { buildUserPrompt, maxOutputTokens, SYSTEM_INSTRUCTION } from "../prompt.js";
import type { Story, StoryRequest } from "../story.js";

/** OpenAI (ChatGPT) provider: FM_PROVIDER=openai. Structured JSON via json_schema. */
export class OpenAIStoryModel implements StoryModel {
  private client: OpenAI;
  constructor(
    apiKey: string,
    private model: string,
    baseURL?: string,
  ) {
    this.client = new OpenAI({ apiKey, ...(baseURL ? { baseURL } : {}), maxRetries: 1, timeout: 120_000 });
  }

  async generate(req: StoryRequest, previousWordCount?: number): Promise<Story> {
    let res;
    try {
      res = await this.client.chat.completions.create({
        model: this.model,
        max_completion_tokens: maxOutputTokens(req) + 4000,
        messages: [
          { role: "system", content: SYSTEM_INSTRUCTION },
          { role: "user", content: buildUserPrompt(req, previousWordCount) },
        ],
        response_format: {
          type: "json_schema",
          json_schema: {
            name: "fairytale",
            strict: true,
            schema: {
              type: "object",
              properties: { title: { type: "string" }, paragraphs: { type: "array", items: { type: "string" } }, summary: { type: "string" } },
              required: ["title", "paragraphs", "summary"],
              additionalProperties: false,
            },
          },
        },
      });
    } catch (e) {
      if (e instanceof OpenAI.APIError) throw new GenerationError("upstream", `OpenAI API error ${e.status}`);
      throw new GenerationError("upstream", `OpenAI request failed: ${(e as Error).message}`);
    }
    const choice = res.choices[0];
    if (!choice) throw new GenerationError("bad_output", "No choices");
    if (choice.message.refusal) throw new GenerationError("blocked", "Refused");
    if (choice.finish_reason === "content_filter") throw new GenerationError("blocked", "Content filter");
    if (choice.finish_reason === "length") throw new GenerationError("bad_output", "Story was cut off");
    return parseStory(choice.message.content ?? "");
  }
}
