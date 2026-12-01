import { ApiError, type PreviousPart, type StoryResult } from "./api";
import { checkTheme } from "./safety";
import type { Language, Lesson, StoryLength } from "./story";
import { buildUserPrompt, GenerationError, generateStory, maxOutputTokens, parseStory, storyWordCount, SYSTEM_INSTRUCTION, type Story, type StoryModel, type StoryRequest } from "./storyCore";

/**
 * "Use my own AI key": the phone calls the AI company directly (Elvis's choice, 2026-12-01).
 * Same prompt, safety screens and length retry as our server (storyCore.ts).
 * Rules: the key goes only to that company, only in a header; the request carries
 * {{CHILD}} placeholders, never a name; nothing here logs, and errors never include the key
 * or the response text.
 */

export type ProviderId = "openai" | "anthropic" | "gemini" | "deepseek" | "qwen" | "mistral" | "xai" | "openrouter";

interface ProviderInfo {
  label: string;
  kind: "openai" | "anthropic" | "gemini";
  /** OpenAI-compatible base URL. */
  base?: string;
  defaultModel: string;
  /** Where a parent creates a key. */
  keyUrl: string;
  /** OpenAI's strict JSON schema; the other OpenAI-compatible APIs get plain JSON mode. */
  jsonSchema?: boolean;
}

export const PROVIDERS: Record<ProviderId, ProviderInfo> = {
  openai: { label: "ChatGPT (OpenAI)", kind: "openai", base: "https://api.openai.com/v1", defaultModel: "gpt-5-mini", keyUrl: "https://platform.openai.com/api-keys", jsonSchema: true },
  anthropic: { label: "Claude (Anthropic)", kind: "anthropic", defaultModel: "claude-sonnet-5-5", keyUrl: "https://console.anthropic.com/settings/keys" },
  gemini: { label: "Gemini (Google)", kind: "gemini", defaultModel: "gemini-2.5-flash", keyUrl: "https://aistudio.google.com/apikey" },
  deepseek: { label: "DeepSeek", kind: "openai", base: "https://api.deepseek.com/v1", defaultModel: "deepseek-chat", keyUrl: "https://platform.deepseek.com/api_keys" },
  qwen: { label: "Qwen (Alibaba)", kind: "openai", base: "https://dashscope-intl.aliyuncs.com/compatible-mode/v1", defaultModel: "qwen-plus", keyUrl: "https://modelstudio.console.alibabacloud.com/" },
  mistral: { label: "Mistral", kind: "openai", base: "https://api.mistral.ai/v1", defaultModel: "mistral-large-latest", keyUrl: "https://console.mistral.ai/api-keys" },
  xai: { label: "Grok (xAI)", kind: "openai", base: "https://api.x.ai/v1", defaultModel: "grok-4", keyUrl: "https://console.x.ai/" },
  openrouter: { label: "OpenRouter (many models)", kind: "openai", base: "https://openrouter.ai/api/v1", defaultModel: "openai/gpt-5-mini", keyUrl: "https://openrouter.ai/keys" },
};
export const PROVIDER_IDS = Object.keys(PROVIDERS) as ProviderId[];
export const isProvider = (p: string): p is ProviderId => p in PROVIDERS;

/** What went wrong with the parent's key, for a clear message in Settings and on the error screen. */
export type KeyProblem = "key_invalid" | "no_credit" | "rate_limited" | "model_not_found" | "offline" | "provider_error";

export class KeyError extends Error {
  constructor(public readonly problem: KeyProblem, public readonly status?: number) {
    // Never put the key or the provider's text in the message.
    super(`own-key ${problem}${status ? ` ${status}` : ""}`);
    this.name = "KeyError";
  }
}

/** Sorts an HTTP failure into a KeyProblem. Reads the error body only to classify it. */
async function problemFrom(res: Response): Promise<KeyError> {
  let text = "";
  try {
    text = (await res.text()).slice(0, 2000).toLowerCase();
  } catch {
    // no body
  }
  const s = res.status;
  if (s === 401 || s === 403 || /api[_ ]key[_ ]invalid|invalid[_ ]api[_ ]key|incorrect api key|authentication/.test(text)) return new KeyError("key_invalid", s);
  if (s === 402 || /insufficient[_ ](quota|balance)|credit balance|billing|payment required/.test(text)) return new KeyError("no_credit", s);
  if (s === 429) return new KeyError("rate_limited", s);
  if (s === 404 || /model[^.]{0,40}(not found|does not exist|not exist|invalid)|unknown model|no such model/.test(text)) return new KeyError("model_not_found", s);
  return new KeyError("provider_error", s);
}

async function call(url: string, init: RequestInit, timeoutMs: number): Promise<unknown> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  let res: Response;
  try {
    res = await fetch(url, { ...init, signal: ctrl.signal });
  } catch {
    throw new KeyError("offline");
  } finally {
    clearTimeout(timer);
  }
  if (!res.ok) throw await problemFrom(res);
  try {
    return await res.json();
  } catch {
    throw new GenerationError("bad_output", "Reply was not JSON");
  }
}

const SCHEMA = {
  type: "object",
  properties: { title: { type: "string" }, paragraphs: { type: "array", items: { type: "string" } }, summary: { type: "string" } },
  required: ["title", "paragraphs", "summary"],
  additionalProperties: false,
} as const;

/** One raw model call for each kind of API. */
export function directModel(provider: ProviderId, key: string, model?: string, timeoutMs = 120_000): StoryModel {
  const info = PROVIDERS[provider];
  const m = model?.trim() || info.defaultModel;
  return {
    async generate(req: StoryRequest, previousWordCount?: number): Promise<Story> {
      const user = buildUserPrompt(req, previousWordCount);
      if (info.kind === "anthropic") {
        const data = (await call(
          "https://api.anthropic.com/v1/messages",
          {
            method: "POST",
            headers: {
              "content-type": "application/json",
              "x-api-key": key,
              "anthropic-version": "2023-06-01",
              // Needed when the website calls Anthropic straight from the browser.
              "anthropic-dangerous-direct-browser-access": "true",
            },
            body: JSON.stringify({ model: m, max_tokens: 16000, system: SYSTEM_INSTRUCTION, messages: [{ role: "user", content: user }] }),
          },
          timeoutMs,
        )) as { content?: { type: string; text?: string }[]; stop_reason?: string };
        if (data.stop_reason === "refusal") throw new GenerationError("blocked", "Refused");
        if (data.stop_reason === "max_tokens") throw new GenerationError("bad_output", "Story was cut off");
        return parseStory((data.content ?? []).map((b) => (b.type === "text" ? (b.text ?? "") : "")).join(""));
      }
      if (info.kind === "gemini") {
        const data = (await call(
          `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(m)}:generateContent`,
          {
            method: "POST",
            headers: { "content-type": "application/json", "x-goog-api-key": key },
            body: JSON.stringify({
              systemInstruction: { parts: [{ text: SYSTEM_INSTRUCTION }] },
              contents: [{ role: "user", parts: [{ text: user }] }],
              safetySettings: ["HARM_CATEGORY_HARASSMENT", "HARM_CATEGORY_HATE_SPEECH", "HARM_CATEGORY_SEXUALLY_EXPLICIT", "HARM_CATEGORY_DANGEROUS_CONTENT"].map((category) => ({
                category,
                threshold: "BLOCK_LOW_AND_ABOVE",
              })),
              generationConfig: {
                temperature: 0.9,
                maxOutputTokens: maxOutputTokens(req),
                responseMimeType: "application/json",
                responseSchema: {
                  type: "OBJECT",
                  properties: { title: { type: "STRING" }, paragraphs: { type: "ARRAY", items: { type: "STRING" } }, summary: { type: "STRING" } },
                  required: ["title", "paragraphs", "summary"],
                  propertyOrdering: ["title", "paragraphs", "summary"],
                },
              },
            }),
          },
          timeoutMs,
        )) as { promptFeedback?: { blockReason?: string }; candidates?: { finishReason?: string; content?: { parts?: { text?: string }[] } }[] };
        if (data.promptFeedback?.blockReason) throw new GenerationError("blocked", "Prompt blocked");
        const c = data.candidates?.[0];
        if (c?.finishReason && ["SAFETY", "PROHIBITED_CONTENT", "BLOCKLIST", "SPII"].includes(c.finishReason)) throw new GenerationError("blocked", "Response blocked");
        return parseStory((c?.content?.parts ?? []).map((p) => p.text ?? "").join(""));
      }
      // OpenAI and OpenAI-compatible APIs (DeepSeek, Qwen, Mistral, Grok, OpenRouter).
      const data = (await call(
        `${info.base}/chat/completions`,
        {
          method: "POST",
          headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
          body: JSON.stringify({
            model: m,
            messages: [
              { role: "system", content: SYSTEM_INSTRUCTION },
              { role: "user", content: user },
            ],
            ...(info.jsonSchema
              ? { max_completion_tokens: maxOutputTokens(req) + 4000, response_format: { type: "json_schema", json_schema: { name: "fairytale", strict: true, schema: SCHEMA } } }
              : { max_tokens: maxOutputTokens(req), response_format: { type: "json_object" } }),
          }),
        },
        timeoutMs,
      )) as { choices?: { finish_reason?: string; message?: { content?: string | null; refusal?: string | null } }[] };
      const choice = data.choices?.[0];
      if (!choice) throw new GenerationError("bad_output", "No choices");
      if (choice.message?.refusal) throw new GenerationError("blocked", "Refused");
      if (choice.finish_reason === "content_filter") throw new GenerationError("blocked", "Content filter");
      if (choice.finish_reason === "length") throw new GenerationError("bad_output", "Story was cut off");
      return parseStory(choice.message?.content ?? "");
    },
  };
}

export type DirectBody = { age: number; themes: string[]; length: StoryLength; language: Language; heroCount: number; lessons: Lesson[]; previous?: PreviousPart };

/**
 * Writes a story with the parent's own key, straight from the phone. Same body as requestStory().
 * Unsafe themes are refused before any network call. Throws ApiError("unsafe") for unsafe themes or
 * output, KeyError for key/provider problems, ApiError("failed") otherwise.
 */
export async function requestStoryDirect(provider: string, key: string, body: DirectBody, model?: string): Promise<StoryResult> {
  if (!isProvider(provider)) throw new ApiError("invalid");
  const themes = body.themes.map((t) => t.replace(/\s+/g, " ").trim());
  if (!themes.length || !themes.every((t) => checkTheme(t).ok) || !checkTheme(themes.join(" ")).ok) throw new ApiError("unsafe");
  if (body.previous && !checkTheme(`${body.previous.title} ${body.previous.summary}`).ok) throw new ApiError("unsafe");
  const req: StoryRequest = { ...body, themes: [...new Set(themes)], lessons: [...new Set(body.lessons)] };
  try {
    const story = await generateStory(directModel(provider, key, model), req);
    return { ...story, wordCount: storyWordCount(story) };
  } catch (e) {
    if (e instanceof KeyError) throw e;
    if (e instanceof GenerationError && (e.reason === "blocked" || e.reason === "unsafe_output")) throw new ApiError("unsafe");
    throw new ApiError("failed");
  }
}

/**
 * "Test key": a cheap call that checks the key and the model without writing a story.
 * Resolves when both work; otherwise throws KeyError with the problem.
 */
export async function testKey(provider: ProviderId, key: string, model?: string): Promise<void> {
  const info = PROVIDERS[provider];
  const m = model?.trim() || info.defaultModel;
  if (info.kind === "gemini") {
    await call(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(m)}`, { headers: { "x-goog-api-key": key } }, 20_000);
    return;
  }
  if (info.kind === "anthropic") {
    // A one-token reply checks the key, the model and the account's credit in one go.
    await call(
      "https://api.anthropic.com/v1/messages",
      {
        method: "POST",
        headers: { "content-type": "application/json", "x-api-key": key, "anthropic-version": "2023-06-01", "anthropic-dangerous-direct-browser-access": "true" },
        body: JSON.stringify({ model: m, max_tokens: 1, messages: [{ role: "user", content: "Hi" }] }),
      },
      20_000,
    );
    return;
  }
  // OpenAI-compatible: a tiny completion checks key, model and credit (model lists don't show credit).
  await call(
    `${info.base}/chat/completions`,
    {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
      body: JSON.stringify({ model: m, messages: [{ role: "user", content: "Reply with OK" }], ...(info.jsonSchema ? { max_completion_tokens: 16 } : { max_tokens: 1 }) }),
    },
    20_000,
  );
}
