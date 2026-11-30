/**
 * /api/tts (cloud voice) against the real server code with an injected fake TTS provider.
 * T-cloud criteria: cache, limits, fallbacks, audio type, no key or story text leaks (privacy fix, PM 2026-11-30).
 */
import request from "supertest";
import { afterEach, describe, expect, it, vi } from "vitest";
import { hasServer, loadServer } from "../src/sut";

const KEY = "sk-FAKE-tts-key-0123456789";
const SECRET_TEXT = "Astrid och draken Zebulon flög över Kebnekaise";

describe.skipIf(!hasServer)("cloud voice /api/tts", async () => {
  const { createApp, MockStoryModel } = hasServer ? await loadServer() : ({} as any);
  const provider = (impl?: (t: string) => Promise<any>) => {
    const calls: string[] = [];
    return {
      calls,
      tts: {
        name: "fake-tts",
        apiKey: KEY,
        synthesize: vi.fn(async (text: string) => {
          calls.push(text);
          if (impl) return impl(text);
          return { audio: Buffer.from("ID3fakeaudio"), mime: "audio/mpeg" };
        }),
      },
    };
  };
  const mk = (opts: object = {}) => createApp({ model: new MockStoryModel(), limits: { perHour: 0, perDay: 0, globalPerDay: 0 }, ...opts });
  afterEach(() => vi.restoreAllMocks());

  it("T-cloud returns a URL and serves audio/mpeg for it", async () => {
    const { tts } = provider();
    const app = mk({ tts });
    const r = await request(app).post("/api/tts").send({ text: "Once upon a time.", language: "en" }).expect(200);
    expect(r.body.url).toMatch(/^\/api\/tts\/[a-f0-9]{40}\.mp3$/);
    const a = await request(app).get(r.body.url).expect(200);
    expect(a.headers["content-type"]).toMatch(/audio\/mpeg/);
  });
  it("T-cloud a cache hit makes no second provider call", async () => {
    const p = provider();
    const app = mk({ tts: p.tts });
    await request(app).post("/api/tts").send({ text: "Same text.", language: "sv" }).expect(200);
    await request(app).post("/api/tts").send({ text: "Same text.", language: "sv" }).expect(200);
    expect(p.calls).toHaveLength(1);
  });
  it("T-cloud text over 4000 characters -> 400, no provider call", async () => {
    const p = provider();
    await request(mk({ tts: p.tts })).post("/api/tts").send({ text: "a".repeat(4001) }).expect(400);
    expect(p.calls).toHaveLength(0);
  });
  it("T-cloud empty text -> 400", async () => {
    await request(mk({ tts: provider().tts })).post("/api/tts").send({ text: "   " }).expect(400);
  });
  it("T-cloud no provider configured -> 503 tts_unavailable (app falls back to device voice)", async () => {
    const r = await request(mk()).post("/api/tts").send({ text: "Hello." }).expect(503);
    expect(r.body.error).toBe("tts_unavailable");
  });
  it("T-cloud provider failure -> 503 tts_unavailable", async () => {
    const p = provider(async () => { throw new Error("upstream 500"); });
    const r = await request(mk({ tts: p.tts })).post("/api/tts").send({ text: "Hello." }).expect(503);
    expect(r.body.error).toBe("tts_unavailable");
  });
  it("T-cloud unknown or malformed audio id -> 404", async () => {
    const app = mk({ tts: provider().tts });
    await request(app).get(`/api/tts/${"a".repeat(40)}.mp3`).expect(404);
    await request(app).get("/api/tts/..%2F..%2Fetc%2Fpasswd").expect(404);
  });
  it("S5 per-IP TTS limit -> 429", async () => {
    const app = mk({ tts: provider().tts, ttsLimits: { perHour: 2, perDay: 100 } });
    await request(app).post("/api/tts").send({ text: "one" }).expect(200);
    await request(app).post("/api/tts").send({ text: "two" }).expect(200);
    await request(app).post("/api/tts").send({ text: "three" }).expect(429);
  });
  it("S4 no key in any /api/tts or /api/health response", async () => {
    const app = mk({ tts: provider().tts });
    const bodies = [
      JSON.stringify((await request(app).post("/api/tts").send({ text: "Hi." })).body),
      JSON.stringify((await request(app).post("/api/tts").send({ text: "x".repeat(5000) })).body),
      JSON.stringify((await request(app).get("/api/health")).body),
    ];
    for (const b of bodies) expect(b).not.toContain(KEY);
  });
  it("PRIV the server never logs /api/tts text, on success or on provider failure", async () => {
    const lines: string[] = [];
    for (const m of ["log", "info", "warn", "error", "debug"] as const)
      vi.spyOn(console, m).mockImplementation((...a: unknown[]) => { lines.push(a.map(String).join(" ")); });
    const echoErr = provider(async (t) => { throw new Error(`provider rejected input: ${t}`); });
    await request(mk({ tts: provider().tts })).post("/api/tts").send({ text: SECRET_TEXT, language: "sv" });
    await request(mk({ tts: echoErr.tts })).post("/api/tts").send({ text: SECRET_TEXT, language: "sv" });
    expect(lines.join("\n")).not.toMatch(/Astrid|Zebulon|Kebnekaise/);
  });
});
