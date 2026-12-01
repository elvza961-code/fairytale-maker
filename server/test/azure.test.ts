import { afterEach, describe, expect, it, vi } from "vitest";
import { createTtsFromEnv } from "../src/providers/index.js";
import { AzureTts, azureSsml, FallbackTts, type TtsProvider } from "../src/tts.js";

afterEach(() => vi.unstubAllGlobals());

describe("Azure voice", () => {
  it("SSML uses the bedtime voice per language, a little slower, and escapes the text", () => {
    const en = azureSsml(`Tom & "Mia" <3`, "en");
    expect(en).toContain('xml:lang="en-US"');
    expect(en).toContain('<voice name="en-US-AvaNeural">');
    expect(en).toContain('<prosody rate="-12%">Tom &amp; &quot;Mia&quot; &lt;3</prosody>');
    expect(azureSsml("Hej", "sv")).toContain("sv-SE-SofieNeural");
    expect(azureSsml("Laku noć", "bs")).toContain('xml:lang="bs-BA"><voice name="bs-BA-VesnaNeural">');
  });

  it("calls the region endpoint with the key in a header only, and returns mp3", async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit) => (calls.push({ url, init }), new Response(new Uint8Array([1, 2, 3])))));
    const out = await new AzureTts("secret-key-123", "swedencentral").synthesize("Once upon a time", "en");
    expect(out.mime).toBe("audio/mpeg");
    expect(out.audio.length).toBe(3);
    expect(calls[0].url).toBe("https://swedencentral.tts.speech.microsoft.com/cognitiveservices/v1");
    expect((calls[0].init.headers as Record<string, string>)["Ocp-Apim-Subscription-Key"]).toBe("secret-key-123");
    expect(String(calls[0].init.body)).not.toContain("secret-key-123");
  });

  it("an Azure error carries only the status, never the text or key", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("quota", { status: 429 })));
    const e = await new AzureTts("secret-key-123", "northeurope").synthesize("A very private sentence", "sv").catch((x) => x);
    expect(e.message).toBe("Azure TTS HTTP 429");
    expect(e.status).toBe(429);
  });

  it("voices can be changed per language from env", () => {
    expect(azureSsml("x", "en", { en: "en-GB-SoniaNeural", sv: "sv-SE-SofieNeural", bs: "bs-BA-GoranNeural" })).toContain('xml:lang="en-GB"><voice name="en-GB-SoniaNeural">');
  });

  it("falls back to the next voice when Azure fails", async () => {
    const bad: TtsProvider = { name: "azure", synthesize: async () => Promise.reject(new Error("down")) };
    const good: TtsProvider = { name: "openai", synthesize: async () => ({ audio: Buffer.from("ok"), mime: "audio/mpeg" }) };
    const chain = new FallbackTts([bad, good]);
    expect(chain.name).toBe("azure");
    expect((await chain.synthesize("x", "bs")).audio.toString()).toBe("ok");
    await expect(new FallbackTts([bad]).synthesize("x", "en")).rejects.toThrow("down");
  });
});

describe("choosing the cloud voice from env", () => {
  const azure = { AZURE_SPEECH_KEY: "k", AZURE_SPEECH_REGION: "swedencentral" };
  it("Azure is the default when its key and region are set, with OpenAI as fallback", () => {
    const t = createTtsFromEnv({ ...azure, OPENAI_API_KEY: "o" });
    expect(t).toBeInstanceOf(FallbackTts);
    expect(t?.name).toBe("azure");
    expect(createTtsFromEnv(azure)).toBeInstanceOf(AzureTts);
  });
  it("without a region, Azure is off", () => {
    expect(createTtsFromEnv({ AZURE_SPEECH_KEY: "k", OPENAI_API_KEY: "o" })?.name).toBe("openai");
    expect(createTtsFromEnv({ AZURE_SPEECH_KEY: "k" })).toBeUndefined();
  });
  it("TTS_PROVIDER still wins", () => {
    expect(createTtsFromEnv({ ...azure, OPENAI_API_KEY: "o", TTS_PROVIDER: "openai" })?.name).toBe("openai");
    expect(createTtsFromEnv({ ...azure, TTS_PROVIDER: "none" })).toBeUndefined();
  });
});
