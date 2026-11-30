import { deflateSync } from "node:zlib";
import { GoogleGenAI } from "@google/genai";
import OpenAI from "openai";
import type { Language } from "./story.js";

export interface StoryImage {
  image: Buffer;
  mime: "image/png" | "image/jpeg";
}

/** Makes one gentle illustration for a story. */
export interface ImageProvider {
  readonly name: string;
  illustrate(prompt: string): Promise<StoryImage>;
}

/**
 * The picture prompt. Built only from the title, themes and the model's own
 * summary (names are placeholders and are removed), in a fixed soft style.
 */
export function buildImagePrompt(input: { title: string; summary?: string; themes: string[]; language: Language }): string {
  const clean = (s: string) => s.replace(/\{\{CHILD2?\}\}/g, "a child").replace(/"/g, "'");
  return [
    "A single gentle illustration for a children's bedtime picture book.",
    "Style: soft watercolour and pencil, warm muted pastel colours, rounded friendly shapes, cosy evening light, calm and safe mood.",
    "Strict rules: no text, letters, words or numbers anywhere in the image; no real people, celebrities, brands or logos; nothing scary, violent or sad; fully clothed characters; suitable for a 3-year-old.",
    `Story title (data): "${clean(input.title)}"`,
    `Themes (data): ${input.themes.map((t) => `"${clean(t)}"`).join(", ")}`,
    input.summary ? `What happens (data): "${clean(input.summary)}"` : "",
    "Show the main characters in one peaceful, happy moment from the story.",
  ]
    .filter(Boolean)
    .join("\n");
}

export class OpenAIImages implements ImageProvider {
  readonly name = "openai";
  private client: OpenAI;
  constructor(
    apiKey: string,
    private model = "gpt-image-1-mini",
    baseURL?: string,
  ) {
    this.client = new OpenAI({ apiKey, ...(baseURL ? { baseURL } : {}), maxRetries: 1, timeout: 120_000 });
  }
  async illustrate(prompt: string): Promise<StoryImage> {
    const res = await this.client.images.generate({
      model: this.model,
      prompt,
      size: "1536x1024",
      quality: "low",
      output_format: "jpeg",
      output_compression: 75,
      moderation: "auto",
      n: 1,
    });
    const b64 = res.data?.[0]?.b64_json;
    if (!b64) throw new Error("No image returned");
    return { image: Buffer.from(b64, "base64"), mime: "image/jpeg" };
  }
}

/** Gemini image model (works with a Google AI Studio key). */
export class GeminiImages implements ImageProvider {
  readonly name = "google";
  private ai: GoogleGenAI;
  constructor(
    apiKey: string,
    private model = "gemini-2.5-flash-image",
    baseUrl?: string,
  ) {
    this.ai = new GoogleGenAI({ apiKey, ...(baseUrl ? { httpOptions: { baseUrl } } : {}) });
  }
  async illustrate(prompt: string): Promise<StoryImage> {
    const res = await this.ai.models.generateContent({ model: this.model, contents: `${prompt}\nAspect ratio 16:10, landscape.` });
    const part = res.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data && p.inlineData.mimeType?.startsWith("image/"));
    if (!part?.inlineData?.data) throw new Error("No image returned");
    return { image: Buffer.from(part.inlineData.data, "base64"), mime: part.inlineData.mimeType === "image/jpeg" ? "image/jpeg" : "image/png" };
  }
}

/** Offline stand-in (IMAGE_PROVIDER=mock): a soft dusk gradient PNG. */
export class MockImages implements ImageProvider {
  readonly name = "mock";
  async illustrate(): Promise<StoryImage> {
    return { image: gradientPng(160, 100), mime: "image/png" };
  }
}

/** Tiny PNG encoder for the mock picture. */
export function gradientPng(w: number, h: number): Buffer {
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 3 + 1)] = 0;
    for (let x = 0; x < w; x++) {
      const o = y * (w * 3 + 1) + 1 + x * 3;
      const t = y / h;
      raw[o] = Math.round(180 + 60 * t);
      raw[o + 1] = Math.round(190 + 30 * (x / w));
      raw[o + 2] = Math.round(250 - 40 * t);
    }
  }
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(td) >>> 0);
    return Buffer.concat([len, td, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}

function crc32(buf: Buffer): number {
  let c = ~0;
  for (const b of buf) {
    c ^= b;
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return ~c;
}
