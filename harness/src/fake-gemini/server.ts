import { createServer, type IncomingMessage, type Server } from "node:http";
import type { AddressInfo } from "node:net";

/**
 * A fake Google AI Studio (Gemini API) HTTP server. Point the backend at it with
 * GEMINI_BASE_URL (or GeminiStoryModel's baseUrl) to test the real provider code path:
 * request shape, safety settings, retries, blocks and upstream failures, with no key or spend.
 */
export interface CapturedRequest {
  path: string;
  model: string;
  headers: IncomingMessage["headers"];
  body: any;
  /** Every text part in the request (system instruction + contents), joined. */
  promptText: string;
}

export type Scenario =
  | { kind: "story"; title?: string; words: number; language?: "en" | "sv"; extra?: string; useChildPlaceholder?: boolean }
  | { kind: "raw-text"; text: string; finishReason?: string }
  | { kind: "prompt-blocked"; reason?: string }
  | { kind: "finish"; finishReason: "SAFETY" | "PROHIBITED_CONTENT" | "MAX_TOKENS" | "RECITATION" | "BLOCKLIST" }
  | { kind: "http-error"; status: 400 | 403 | 429 | 500 | 503; message?: string }
  | { kind: "hang"; ms: number }
  | { kind: "echo-theme"; words: number }
  /** Reads "between X and Y words" from the prompt and answers with a story in the middle of that band. */
  | { kind: "auto" };

const EN_SENTENCES = [
  "The little dragon smiled at the moon.",
  "She packed a basket of warm bread and sweet apples.",
  "Together they walked across the soft green hill.",
  "A friendly owl showed them the way home.",
  "Everyone laughed and shared the treats.",
  "The stars twinkled like tiny lanterns in the sky.",
];
const SV_SENTENCES = [
  "Den lilla draken log mot månen.",
  "Hon packade en korg med varmt bröd och söta äpplen.",
  "Tillsammans gick de över den mjuka gröna kullen.",
  "En snäll uggla visade dem vägen hem.",
  "Alla skrattade och delade på godsakerna.",
  "Stjärnorna glittrade som små lyktor på himlen.",
];

/** Builds a gentle story of about `words` words, in paragraphs of 4 sentences. */
export function makeStoryText(words: number, language: "en" | "sv" = "en", hero?: string): { title: string; paragraphs: string[] } {
  const pool = language === "sv" ? SV_SENTENCES : EN_SENTENCES;
  const sentences: string[] = [];
  let n = 0;
  for (let i = 0; n < words; i++) {
    let s = pool[i % pool.length];
    if (hero && i % 6 === 0) s = language === "sv" ? `${hero} var glad.` : `${hero} was happy.`;
    sentences.push(s);
    n += s.split(/\s+/).length;
  }
  const paragraphs: string[] = [];
  for (let i = 0; i < sentences.length; i += 4) paragraphs.push(sentences.slice(i, i + 4).join(" "));
  const title = language === "sv" ? "Den lilla drakens resa" : "The Little Dragon's Journey";
  return { title: hero ? `${hero} and the Moon` : title, paragraphs };
}

function textOf(body: any): string {
  const parts: string[] = [];
  const walk = (v: any) => {
    if (!v) return;
    if (typeof v === "string") return;
    if (Array.isArray(v)) return v.forEach(walk);
    if (typeof v === "object") {
      if (typeof v.text === "string") parts.push(v.text);
      Object.values(v).forEach(walk);
    }
  };
  walk(body?.systemInstruction);
  walk(body?.contents);
  return parts.join("\n");
}

function extractTheme(prompt: string): string {
  return prompt.match(/Theme[^"]*"""([\s\S]*?)"""/)?.[1] ?? prompt.match(/[Tt]heme:\s*(.+)/)?.[1] ?? "";
}

function candidate(text: string, finishReason = "STOP") {
  return {
    candidates: [{ content: { role: "model", parts: [{ text }] }, finishReason, index: 0, safetyRatings: [] }],
    usageMetadata: { promptTokenCount: 100, candidatesTokenCount: Math.ceil(text.length / 4), totalTokenCount: 100 + Math.ceil(text.length / 4) },
    modelVersion: "fake-gemini",
  };
}

export class FakeGemini {
  readonly requests: CapturedRequest[] = [];
  private queue: Scenario[] = [];
  private fallback: Scenario = { kind: "story", words: 1000 };
  private server?: Server;
  url = "";

  /** Responses are served in order; when the queue is empty the default scenario repeats. */
  enqueue(...s: Scenario[]) {
    this.queue.push(...s);
    return this;
  }
  setDefault(s: Scenario) {
    this.fallback = s;
    return this;
  }
  reset() {
    this.queue = [];
    this.requests.length = 0;
    this.fallback = { kind: "story", words: 1000 };
  }

  async start(): Promise<string> {
    this.server = createServer(async (req, res) => {
      const chunks: Buffer[] = [];
      for await (const c of req) chunks.push(c as Buffer);
      let body: any = {};
      try {
        body = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
      } catch {}
      const m = req.url?.match(/models\/([^:/?]+):(\w+)/);
      const promptText = textOf(body);
      this.requests.push({ path: req.url ?? "", model: m?.[1] ?? "", headers: req.headers, body, promptText });
      const json0 = (status: number, payload: unknown) => {
        res.writeHead(status, { "content-type": "application/json" });
        res.end(JSON.stringify(payload));
      };
      const modalities: string[] = body?.generationConfig?.responseModalities ?? [];
      if (modalities.map((m) => String(m).toUpperCase()).includes("AUDIO") && !this.queue.length && this.fallback.kind !== "http-error") {
        // Gemini TTS: 0.1 s of 24 kHz 16-bit mono silence as base64 PCM.
        const pcm = Buffer.alloc(4800).toString("base64");
        return json0(200, { candidates: [{ content: { role: "model", parts: [{ inlineData: { mimeType: "audio/L16;codec=pcm;rate=24000", data: pcm } }] }, finishReason: "STOP", index: 0 }] });
      }
      const sc = this.queue.shift() ?? this.fallback;
      const json = (status: number, payload: unknown) => {
        res.writeHead(status, { "content-type": "application/json" });
        res.end(JSON.stringify(payload));
      };
      const wantsJson = body?.generationConfig?.responseMimeType === "application/json";
      const asText = (story: { title: string; paragraphs: string[] }) =>
        wantsJson ? JSON.stringify(story) : `# ${story.title}\n\n${story.paragraphs.join("\n\n")}`;
      const wantsPlaceholder = /\{\{CHILD\}\}/.test(promptText) && /placeholder/i.test(promptText);
      switch (sc.kind) {
        case "auto": {
          // Matches both v1 ("between 800 and 1200 words") and v2 ("800-1200 words") prompt wording.
          const m = promptText.match(/between (\d+) and (\d+) words|(\d{3,4})\s*[-–]\s*(\d{3,4}) words/);
          const words = m ? Math.round((Number(m[1] ?? m[3]) + Number(m[2] ?? m[4])) / 2) : 1000;
          const s = makeStoryText(words, /Swedish/.test(promptText) ? "sv" : "en", wantsPlaceholder ? "{{CHILD}}" : undefined);
          return json(200, candidate(asText(s)));
        }
        case "story": {
          const usePh = sc.useChildPlaceholder ?? wantsPlaceholder;
          const s = makeStoryText(sc.words, sc.language ?? (/Swedish/.test(promptText) ? "sv" : "en"), usePh ? "{{CHILD}}" : undefined);
          if (sc.title) s.title = sc.title;
          if (sc.extra) s.paragraphs.splice(1, 0, sc.extra);
          return json(200, candidate(asText(s)));
        }
        case "echo-theme": {
          // Worst case: a model that ignores its safety instructions and writes about the theme verbatim.
          const theme = extractTheme(promptText);
          const s = makeStoryText(sc.words, /Swedish/.test(promptText) ? "sv" : "en");
          s.paragraphs.splice(1, 0, `This is a story about ${theme}.`);
          return json(200, candidate(asText(s)));
        }
        case "raw-text":
          return json(200, candidate(sc.text, sc.finishReason));
        case "prompt-blocked":
          return json(200, { promptFeedback: { blockReason: sc.reason ?? "SAFETY", safetyRatings: [] }, modelVersion: "fake-gemini" });
        case "finish":
          return json(200, candidate(sc.finishReason === "MAX_TOKENS" ? '{"title":"Cut off","paragraphs":["Once upon a' : "", sc.finishReason));
        case "http-error": {
          const status = { 400: "INVALID_ARGUMENT", 403: "PERMISSION_DENIED", 429: "RESOURCE_EXHAUSTED", 500: "INTERNAL", 503: "UNAVAILABLE" }[sc.status];
          return json(sc.status, { error: { code: sc.status, message: sc.message ?? `fake ${status} with secret details`, status } });
        }
        case "hang":
          setTimeout(() => json(200, candidate(asText(makeStoryText(1000)))), sc.ms);
          return;
      }
    });
    await new Promise<void>((r) => this.server!.listen(0, "127.0.0.1", r));
    this.url = `http://127.0.0.1:${(this.server!.address() as AddressInfo).port}`;
    return this.url;
  }

  async stop() {
    this.server?.closeAllConnections?.();
    await new Promise<void>((r) => (this.server ? this.server.close(() => r()) : r()));
  }
}
