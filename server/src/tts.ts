import { createHash } from "node:crypto";
import { GoogleGenAI, Modality } from "@google/genai";
import OpenAI from "openai";
import type { Language } from "./story.js";

export interface TtsAudio {
  audio: Buffer;
  mime: string;
}

/** Cloud text-to-speech. One soothing bedtime voice per provider. */
export interface TtsProvider {
  readonly name: string;
  synthesize(text: string, language: Language): Promise<TtsAudio>;
}

export const SOOTHING_INSTRUCTIONS =
  "Read this as a bedtime story for a young child: soft, warm and soothing, slow and calm, with gentle pauses between sentences and a quiet, smiling tone. Never sound excited or loud.";

/** OpenAI gpt-4o-mini-tts, voice "sage" with bedtime instructions. */
const TTS_LANGUAGE: Record<Language, string> = {
  en: "English",
  sv: "Swedish; use a natural Swedish accent",
  bs: "Bosnian; use a natural Bosnian (Sarajevo) accent",
};

export class OpenAITts implements TtsProvider {
  readonly name = "openai";
  private client: OpenAI;
  constructor(
    apiKey: string,
    private voice = "sage",
    private model = "gpt-4o-mini-tts",
    baseURL?: string,
  ) {
    this.client = new OpenAI({ apiKey, ...(baseURL ? { baseURL } : {}), maxRetries: 1, timeout: 60_000 });
  }
  async synthesize(text: string, language: Language): Promise<TtsAudio> {
    const res = await this.client.audio.speech.create({
      model: this.model,
      voice: this.voice,
      input: text,
      instructions: `${SOOTHING_INSTRUCTIONS} The text is in ${TTS_LANGUAGE[language]}.`,
      response_format: "mp3",
    });
    return { audio: Buffer.from(await res.arrayBuffer()), mime: "audio/mpeg" };
  }
}

/** Gemini TTS (works with a Google AI Studio key), warm voice "Sulafat". Returns WAV. */
export class GeminiTts implements TtsProvider {
  readonly name = "google";
  private ai: GoogleGenAI;
  constructor(
    apiKey: string,
    private voice = "Sulafat",
    private model = "gemini-2.5-flash-preview-tts",
    baseUrl?: string,
  ) {
    this.ai = new GoogleGenAI({ apiKey, ...(baseUrl ? { httpOptions: { baseUrl } } : {}) });
  }
  async synthesize(text: string, language: Language): Promise<TtsAudio> {
    const res = await this.ai.models.generateContent({
      model: this.model,
      contents: `${SOOTHING_INSTRUCTIONS} (${TTS_LANGUAGE[language]})\n\n${text}`,
      config: {
        responseModalities: [Modality.AUDIO],
        speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: this.voice } } },
      },
    });
    const part = res.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data);
    if (!part?.inlineData?.data) throw new Error("No audio returned");
    const rate = Number(/rate=(\d+)/.exec(part.inlineData.mimeType ?? "")?.[1] ?? 24000);
    return { audio: pcmToWav(Buffer.from(part.inlineData.data, "base64"), rate), mime: "audio/wav" };
  }
}

/** Wrap 16-bit mono PCM in a WAV header so every player can read it. */
export function pcmToWav(pcm: Buffer, sampleRate: number): Buffer {
  const h = Buffer.alloc(44);
  h.write("RIFF", 0);
  h.writeUInt32LE(36 + pcm.length, 4);
  h.write("WAVE", 8);
  h.write("fmt ", 12);
  h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20);
  h.writeUInt16LE(1, 22);
  h.writeUInt32LE(sampleRate, 24);
  h.writeUInt32LE(sampleRate * 2, 28);
  h.writeUInt16LE(2, 32);
  h.writeUInt16LE(16, 34);
  h.write("data", 36);
  h.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([h, pcm]);
}

/** Small in-memory LRU of synthesized audio, keyed by provider+language+text hash. */
export class AudioCache {
  private map = new Map<string, TtsAudio>();
  private bytes = 0;
  constructor(private maxBytes = 200 * 1024 * 1024) {}

  static key(provider: string, language: string, text: string): string {
    return createHash("sha256").update(`${provider}\n${language}\n${text}`).digest("hex").slice(0, 40);
  }
  get(k: string): TtsAudio | undefined {
    const v = this.map.get(k);
    if (v) {
      this.map.delete(k);
      this.map.set(k, v);
    }
    return v;
  }
  set(k: string, v: TtsAudio) {
    if (this.map.has(k)) return;
    this.map.set(k, v);
    this.bytes += v.audio.length;
    for (const [old, a] of this.map) {
      if (this.bytes <= this.maxBytes) break;
      this.map.delete(old);
      this.bytes -= a.audio.length;
    }
  }
}

/** Offline voice for tests and demos (TTS_PROVIDER=mock): a short gentle tone, scaled to text length. */
export class MockTts implements TtsProvider {
  readonly name = "mock";
  async synthesize(text: string): Promise<TtsAudio> {
    const rate = 8000;
    const seconds = Math.min(6, 0.5 + text.length / 60);
    const n = Math.floor(rate * seconds);
    const pcm = Buffer.alloc(n * 2);
    for (let i = 0; i < n; i++) pcm.writeInt16LE(Math.round(Math.sin((2 * Math.PI * 220 * i) / rate) * 1500), i * 2);
    return { audio: pcmToWav(pcm, rate), mime: "audio/wav" };
  }
}

/** Generic byte-bounded LRU (used for story pictures). */
export class BlobCache<T> {
  private map = new Map<string, T>();
  private bytes = 0;
  constructor(
    private size: (v: T) => number,
    private maxBytes: number,
  ) {}
  get(k: string): T | undefined {
    const v = this.map.get(k);
    if (v) {
      this.map.delete(k);
      this.map.set(k, v);
    }
    return v;
  }
  set(k: string, v: T) {
    if (this.map.has(k)) return;
    this.map.set(k, v);
    this.bytes += this.size(v);
    for (const [old, x] of this.map) {
      if (this.bytes <= this.maxBytes) break;
      this.map.delete(old);
      this.bytes -= this.size(x);
    }
  }
}
