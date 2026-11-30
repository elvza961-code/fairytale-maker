import { GoogleGenAI, HarmBlockThreshold, HarmCategory, Type } from "@google/genai";
import { GenerationError, parseStory, type StoryModel } from "../generator.js";
import { buildUserPrompt, maxOutputTokens, SYSTEM_INSTRUCTION } from "../prompt.js";
import type { Story, StoryRequest } from "../story.js";

/** Google AI Studio (Gemini API) provider. The only file that talks to Google. */
const SAFETY_SETTINGS = [
  HarmCategory.HARM_CATEGORY_HARASSMENT,
  HarmCategory.HARM_CATEGORY_HATE_SPEECH,
  HarmCategory.HARM_CATEGORY_SEXUALLY_EXPLICIT,
  HarmCategory.HARM_CATEGORY_DANGEROUS_CONTENT,
].map((category) => ({ category, threshold: HarmBlockThreshold.BLOCK_LOW_AND_ABOVE }));

export class GeminiStoryModel implements StoryModel {
  private ai: GoogleGenAI;
  constructor(
    apiKey: string,
    private model: string,
    baseUrl?: string,
  ) {
    this.ai = new GoogleGenAI({ apiKey, ...(baseUrl ? { httpOptions: { baseUrl } } : {}) });
  }

  async generate(req: StoryRequest, previousWordCount?: number): Promise<Story> {
    let res;
    try {
      res = await this.ai.models.generateContent({
        model: this.model,
        contents: buildUserPrompt(req, previousWordCount),
        config: {
          systemInstruction: SYSTEM_INSTRUCTION,
          safetySettings: SAFETY_SETTINGS,
          temperature: 0.9,
          maxOutputTokens: maxOutputTokens(req),
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              paragraphs: { type: Type.ARRAY, items: { type: Type.STRING } },
              summary: { type: Type.STRING },
            },
            required: ["title", "paragraphs", "summary"],
            propertyOrdering: ["title", "paragraphs", "summary"],
          },
        },
      });
    } catch (e) {
      throw new GenerationError("upstream", `Gemini request failed: ${(e as Error).message}`);
    }
    if (res.promptFeedback?.blockReason) {
      throw new GenerationError("blocked", `Prompt blocked: ${res.promptFeedback.blockReason}`);
    }
    const finish = res.candidates?.[0]?.finishReason;
    if (finish && ["SAFETY", "PROHIBITED_CONTENT", "BLOCKLIST", "SPII"].includes(finish)) {
      throw new GenerationError("blocked", `Response blocked: ${finish}`);
    }
    return parseStory(res.text ?? "");
  }
}

