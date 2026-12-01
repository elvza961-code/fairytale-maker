/**
 * P10-P12: Azure becomes the default cloud voice (en, sv, bs); Settings keeps the choice, with the online option
 * labelled "Natural (Azure)"; the app falls back to the device voice when offline or on an Azure error.
 * Server env names assumed: TTS_PROVIDER=azure, AZURE_SPEECH_KEY, AZURE_SPEECH_REGION (confirm with Developer 2).
 */
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { APP_DIR, SERVER_DIR, hasServer } from "../src/sut";

const AZ_KEY = "FAKE-azure-test-Kp4Lq9Mr2Ns7Tt0U";

describe("P10 Settings voice choice", async () => {
  const storage = await import(path.join(APP_DIR, "src/storage.ts"));
  const i18n = await import(path.join(APP_DIR, "src/i18n.ts"));
  it("P10 the online (Azure) voice is the default", () => {
    for (const l of ["en", "sv", "bs"]) expect(storage.defaultSettings(l).voice).toBe("cloud");
  });
  it.each(["en", "sv", "bs"])("P10 %s labels the online option with Azure", (l) => {
    const s = i18n.STRINGS[l];
    expect(s, `no ${l} strings`).toBeDefined();
    expect(JSON.stringify(s)).toMatch(/Azure/);
  });
  it("P10 English label reads \"Natural (Azure)\"", () => expect(JSON.stringify(i18n.STRINGS.en)).toContain("Natural (Azure)"));
});

describe("P11 fallback to the device voice", async () => {
  const api = await import(path.join(APP_DIR, "src/api.ts"));
  const cv = await import(path.join(APP_DIR, "src/cloudVoice.ts"));
  afterEach(() => vi.unstubAllGlobals());
  const device = () => {
    const said: string[] = [];
    return { said, engine: { speak: (t: string, o: any) => { said.push(t); setTimeout(() => o.onDone?.(), 0); }, stop: async () => {} } };
  };
  const speakAll = async (eng: any, texts: string[]) => {
    for (const t of texts) await new Promise<void>((res) => eng.speak(t, { language: "bs-BA", rate: 1, onDone: () => res(), onError: () => res() }));
  };

  it.each([500, 503, 429])("P11 Azure error %i: the device voice reads it and keeps reading", async (status) => {
    api.setServerUrl("http://fm.test");
    const fetch = vi.fn(async (url: string) => new Response(JSON.stringify({ error: "tts_unavailable" }), { status, headers: { "content-type": "application/json" } }));
    vi.stubGlobal("fetch", fetch);
    const d = device();
    const eng = cv.createCloudEngine("bs", "Naslov", d.engine);
    await speakAll(eng, ["Bio jednom jedan zmaj.", "Laku noć."]);
    expect(d.said).toEqual(["Bio jednom jedan zmaj.", "Laku noć."]);
  });
  it("P11 after an Azure failure the rest of the story does not hammer /api/tts", async () => {
    api.setServerUrl("http://fm.test");
    const fetch = vi.fn(async () => new Response("{}", { status: 503 }));
    vi.stubGlobal("fetch", fetch);
    const d = device();
    const eng = cv.createCloudEngine("en", "Title", d.engine);
    await speakAll(eng, ["One.", "Two.", "Three.", "Four.", "Five."]);
    const ttsCalls = fetch.mock.calls.filter((c: any[]) => String(c[0]).includes("/api/tts")).length;
    expect(ttsCalls).toBeLessThanOrEqual(2);
    expect(d.said).toHaveLength(5);
  });
});

describe.skipIf(!hasServer)("P12 Azure voice on the server", async () => {
  const prov = hasServer ? await import(path.join(SERVER_DIR, "src/providers/index.ts")) : ({} as any);
  afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });
  const env = { TTS_PROVIDER: "azure", AZURE_SPEECH_KEY: AZ_KEY, AZURE_SPEECH_REGION: "westeurope" };

  it("P12 TTS_PROVIDER=azure builds an Azure voice", () => {
    const tts = prov.createTtsFromEnv(env);
    expect(tts?.name ?? "").toMatch(/azure/i);
  });
  it("P12 Azure is the default when an Azure key is set", () => {
    const tts = prov.createTtsFromEnv({ AZURE_SPEECH_KEY: AZ_KEY, AZURE_SPEECH_REGION: "westeurope" });
    expect(tts?.name ?? "").toMatch(/azure/i);
  });
  it.each([["en", /en-(GB|US)/], ["sv", /sv-SE/], ["bs", /bs-BA/]])("P12 %s uses a matching Azure neural voice, key only in the subscription header", async (lang, voice) => {
    const calls: { url: string; headers: Record<string, string>; body: string }[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init: any) => {
      const h: Record<string, string> = {};
      new Headers(init?.headers ?? {}).forEach((v, k) => (h[k] = v));
      calls.push({ url: String(url), headers: h, body: String(init?.body ?? "") });
      return new Response(new Uint8Array([0x49, 0x44, 0x33]), { status: 200, headers: { "content-type": "audio/mpeg" } });
    }));
    const logs: string[] = [];
    for (const m of ["log", "info", "warn", "error"] as const) vi.spyOn(console, m).mockImplementation((...a: unknown[]) => { logs.push(a.map(String).join(" ")); });
    const tts = prov.createTtsFromEnv(env);
    const out = await tts.synthesize("Once upon a time.", lang);
    expect(out.audio.length).toBeGreaterThan(0);
    expect(calls).toHaveLength(1);
    expect(new URL(calls[0].url).host).toMatch(/^westeurope\.tts\.speech\.microsoft\.com$/);
    expect(calls[0].body).toMatch(voice);
    expect(calls[0].body).not.toContain(AZ_KEY);
    expect(calls[0].url).not.toContain(AZ_KEY);
    expect(Object.values(calls[0].headers).join(" ")).toContain(AZ_KEY);
    expect(logs.join("\n")).not.toContain(AZ_KEY);
  });
  it("P12 an Azure error never logs the key or the text", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("Unauthorized " + AZ_KEY, { status: 401 })));
    const logs: string[] = [];
    for (const m of ["log", "info", "warn", "error"] as const) vi.spyOn(console, m).mockImplementation((...a: unknown[]) => { logs.push(a.map(String).join(" ")); });
    const tts = prov.createTtsFromEnv(env);
    await tts.synthesize("Amra i zmaj", "bs").catch((e: unknown) => console.error(e));
    expect(logs.join("\n")).not.toMatch(new RegExp(`${AZ_KEY}|Amra i zmaj`));
  });
});
