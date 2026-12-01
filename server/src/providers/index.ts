import type { StoryModel } from "../generator.js";
import { GeminiImages, MockImages, OpenAIImages, type ImageProvider } from "../images.js";
import { AzureTts, FallbackTts, GeminiTts, MockTts, OpenAITts, type TtsProvider } from "../tts.js";
import { AnthropicStoryModel } from "./anthropic.js";
import { GeminiStoryModel } from "./gemini.js";
import { MockStoryModel } from "./mock.js";
import { OpenAIStoryModel } from "./openai.js";

export type Env = Record<string, string | undefined>;
export const PROVIDERS = ["gemini", "anthropic", "openai", "mock"] as const;

/**
 * Picks the story model from env. FM_PROVIDER = gemini (default) | anthropic | openai | mock.
 * A provider without its key falls back to mock with a warning, so the server
 * always starts and never fails on the first request because of config.
 */
export function createModelFromEnv(env: Env, warn: (m: string) => void = console.warn): { model: StoryModel; provider: string; mock: boolean } {
  const provider = (env.FM_PROVIDER || "gemini").toLowerCase();
  if (!(PROVIDERS as readonly string[]).includes(provider)) warn(`Unknown FM_PROVIDER "${provider}"; using mock.`);
  if (env.FM_MOCK === "1" || provider === "mock") return { model: new MockStoryModel(), provider: "mock", mock: true };
  if (provider === "anthropic" && env.ANTHROPIC_API_KEY)
    return { model: new AnthropicStoryModel(env.ANTHROPIC_API_KEY, env.ANTHROPIC_MODEL || "claude-opus-5-5", env.ANTHROPIC_BASE_URL), provider, mock: false };
  if (provider === "openai" && env.OPENAI_API_KEY)
    return { model: new OpenAIStoryModel(env.OPENAI_API_KEY, env.OPENAI_MODEL || "gpt-5-mini", env.OPENAI_BASE_URL), provider, mock: false };
  if (provider === "gemini" && env.GEMINI_API_KEY)
    return { model: new GeminiStoryModel(env.GEMINI_API_KEY, env.GEMINI_MODEL || "gemini-2.5-flash", env.GEMINI_BASE_URL), provider, mock: false };
  if ((PROVIDERS as readonly string[]).includes(provider)) warn(`No API key for FM_PROVIDER "${provider}"; running in mock mode.`);
  return { model: new MockStoryModel(), provider: "mock", mock: true };
}

/**
 * Picks the cloud voice. TTS_PROVIDER = azure | openai | google | mock | none.
 * If unset: Azure when AZURE_SPEECH_KEY and AZURE_SPEECH_REGION are set (Elvis's choice),
 * else OpenAI when OPENAI_API_KEY is, else Gemini TTS when GEMINI_API_KEY is, else none
 * (the app then reads with the device's own voice). With Azure, the other configured
 * voices are kept as fallbacks if an Azure request fails.
 */
export function createTtsFromEnv(env: Env): TtsProvider | undefined {
  const azure =
    env.AZURE_SPEECH_KEY && env.AZURE_SPEECH_REGION
      ? new AzureTts(env.AZURE_SPEECH_KEY, env.AZURE_SPEECH_REGION, { en: env.AZURE_VOICE_EN, sv: env.AZURE_VOICE_SV, bs: env.AZURE_VOICE_BS }, env.AZURE_SPEECH_RATE || "-12%")
      : undefined;
  const openai = env.OPENAI_API_KEY ? new OpenAITts(env.OPENAI_API_KEY, env.TTS_VOICE || "sage", env.OPENAI_TTS_MODEL || "gpt-4o-mini-tts", env.OPENAI_BASE_URL) : undefined;
  const google = env.GEMINI_API_KEY
    ? new GeminiTts(env.GEMINI_API_KEY, env.TTS_VOICE || "Sulafat", env.GEMINI_TTS_MODEL || "gemini-2.5-flash-preview-tts", env.GEMINI_BASE_URL)
    : undefined;
  const want = (env.TTS_PROVIDER || (azure ? "azure" : openai ? "openai" : google ? "google" : "none")).toLowerCase();
  if (want === "mock") return new MockTts();
  if (want === "azure" && azure) {
    const rest = [openai, google].filter((t): t is OpenAITts | GeminiTts => !!t);
    return rest.length ? new FallbackTts([azure, ...rest]) : azure;
  }
  if (want === "openai" && openai) return openai;
  if (want === "google" && google) return google;
  return undefined;
}

/**
 * Picks the illustrator. IMAGE_PROVIDER = openai | google | mock | none. If unset,
 * uses OpenAI when OPENAI_API_KEY is present, else Gemini when GEMINI_API_KEY is, else none.
 */
export function createImagesFromEnv(env: Env): ImageProvider | undefined {
  const want = (env.IMAGE_PROVIDER || (env.OPENAI_API_KEY ? "openai" : env.GEMINI_API_KEY ? "google" : "none")).toLowerCase();
  if (want === "mock") return new MockImages();
  if (want === "openai" && env.OPENAI_API_KEY) return new OpenAIImages(env.OPENAI_API_KEY, env.OPENAI_IMAGE_MODEL || "gpt-image-1-mini", env.OPENAI_BASE_URL);
  if (want === "google" && env.GEMINI_API_KEY) return new GeminiImages(env.GEMINI_API_KEY, env.GEMINI_IMAGE_MODEL || "gemini-2.5-flash-image", env.GEMINI_BASE_URL);
  return undefined;
}
