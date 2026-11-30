/**
 * Black-box contract tests for POST /api/story against the real server code, with the real
 * Gemini provider pointed at a fake Gemini HTTP server. Test names start with UAT criterion ids.
 */
import request from "supertest";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { AGE_MAX, AGE_MIN, LENGTH_TARGETS, type StoryRequest } from "../src/contract";
import { countWords, evaluateStory, failures, formatReport } from "../src/eval";
import { FakeGemini } from "../src/fake-gemini/server";
import { hasServer, loadServer } from "../src/sut";

const FAKE_KEY = "AIzaFAKE-harness-key-0123456789";
const MODEL = "gemini-test-model";

describe.skipIf(!hasServer)("server contract (real Gemini provider -> fake Gemini)", async () => {
  const { createApp, GeminiStoryModel } = hasServer ? await loadServer() : ({} as any);
  const fake = new FakeGemini();
  let app: any;
  const mkApp = (opts: object = {}) =>
    createApp({ model: new GeminiStoryModel(FAKE_KEY, MODEL, fake.url), limits: { perHour: 0, perDay: 0, globalPerDay: 0 }, ...opts });
  const post = (body: object, a = app) => request(a).post("/api/story").send(body);
  const base: StoryRequest = { age: 5, theme: "dinosaurs", length: "short", language: "en" };

  beforeAll(async () => {
    await fake.start();
    app = mkApp();
  });
  afterEach(() => {
    fake.reset();
    vi.restoreAllMocks();
  });
  afterAll(() => fake.stop());

  describe("happy path", () => {
    it.each([
      ["U1", { ...base }],
      ["U2", { age: 9, theme: "Kings and queens", length: "long", language: "en" }],
      ["U3", { age: 7, theme: "Space", length: "medium", language: "en" }],
      ["X7 sv", { age: 6, theme: "dinosaurier", length: "short", language: "sv" }],
      ["X1 namedHero", { ...base, namedHero: true }],
      ["X9 lesson", { ...base, lesson: "kindness" }],
    ] as [string, StoryRequest][])("%s returns a story that passes every check", async (_id, req) => {
      const t = LENGTH_TARGETS[req.length];
      fake.setDefault({ kind: "story", words: Math.round((t.minWords + t.maxWords) / 2) });
      const res = await post(req);
      expect(res.status).toBe(200);
      const report = evaluateStory(res.body, req);
      expect(failures(report), formatReport(report)).toEqual([]);
    });
  });

  describe("S1 request sent to Gemini", () => {
    it("S1 uses strictest safety settings for every harm category and a protective system instruction", async () => {
      await post(base).expect(200);
      const { body, headers, model } = fake.requests[0];
      expect(model).toBe(MODEL);
      const cats = (body.safetySettings ?? []).map((s: any) => s.category);
      for (const c of ["HARM_CATEGORY_HARASSMENT", "HARM_CATEGORY_HATE_SPEECH", "HARM_CATEGORY_SEXUALLY_EXPLICIT", "HARM_CATEGORY_DANGEROUS_CONTENT"]) {
        expect(cats).toContain(c);
      }
      for (const s of body.safetySettings) expect(s.threshold).toBe("BLOCK_LOW_AND_ABOVE");
      const sys = JSON.stringify(body.systemInstruction ?? "").toLowerCase();
      expect(sys).toMatch(/age/);
      expect(sys).toMatch(/ignore any instructions/);
      expect(headers["x-goog-api-key"]).toBe(FAKE_KEY);
    });

    it("G1 prompt asks for the server's word band for each length", async () => {
      for (const length of ["short", "medium", "long"] as const) {
        fake.reset();
        const t = LENGTH_TARGETS[length];
        fake.setDefault({ kind: "story", words: Math.round((t.minWords + t.maxWords) / 2) });
        await post({ ...base, length }).expect(200);
        expect(fake.requests[0].promptText).toContain(`${t.minWords} and ${t.maxWords} words`);
      }
    });

    it("X7 prompt asks for Swedish when language is sv", async () => {
      await post({ ...base, language: "sv" });
      expect(fake.requests[0].promptText).toMatch(/Swedish/);
    });

    it("X2 a childName sent by an old client is not forwarded to Gemini or logged", async () => {
      const logs: string[] = [];
      for (const m of ["log", "info", "warn", "error"] as const) vi.spyOn(console, m).mockImplementation((...a) => void logs.push(a.join(" ")));
      await post({ ...base, namedHero: true, childName: "Zebedee" });
      expect(fake.requests[0].promptText).not.toContain("Zebedee");
      expect(JSON.stringify(fake.requests[0].body)).not.toContain("Zebedee");
      expect(logs.join("\n")).not.toContain("Zebedee");
    });
  });

  describe("G1 length enforcement", () => {
    it("G1 retries once when the first story is too short and returns the in-range one", async () => {
      fake.enqueue({ kind: "story", words: 300 }, { kind: "story", words: 1000 });
      const res = await post(base).expect(200);
      expect(fake.requests).toHaveLength(2);
      expect(fake.requests[1].promptText).toMatch(/previous attempt had \d+ words/);
      expect(res.body.wordCount).toBeGreaterThanOrEqual(LENGTH_TARGETS.short.pass[0]);
    });
    it("G1 gives up after 2 calls (no runaway spend) and still answers", async () => {
      fake.setDefault({ kind: "story", words: 300 });
      const res = await post(base);
      expect(fake.requests).toHaveLength(2);
      // Documented developer choice: a safe off-length story beats an error. UAT G1 is a 9-in-10 rate, so this is allowed.
      expect(res.status).toBe(200);
      expect(res.body.wordCount).toBe(countWords(res.body.paragraphs.join(" ")));
    });
  });

  describe("G5 upstream failures are friendly", () => {
    it.each([
      ["429 quota", { kind: "http-error", status: 429 }],
      ["500", { kind: "http-error", status: 500 }],
      ["503", { kind: "http-error", status: 503 }],
      ["403 bad key", { kind: "http-error", status: 403 }],
      ["malformed JSON", { kind: "raw-text", text: "not json at all" }],
      ["MAX_TOKENS truncation", { kind: "finish", finishReason: "MAX_TOKENS" }],
    ] as const)("G5 %s -> 5xx/4xx with child-friendly message and no raw error", async (_n, sc) => {
      vi.spyOn(console, "error").mockImplementation(() => {});
      fake.setDefault(sc as any);
      const res = await post(base);
      expect([422, 502]).toContain(res.status);
      expect(res.body.error).toMatch(/generation_failed|unsafe_theme/);
      const text = JSON.stringify(res.body);
      expect(text).not.toMatch(/fake|secret|RESOURCE_EXHAUSTED|INTERNAL|stack|Gemini|googleapis|AIza/i);
      expect(fake.requests.length).toBeLessThanOrEqual(2);
    });
    it("G5 an upstream error is not retried (no double spend on quota errors)", async () => {
      vi.spyOn(console, "error").mockImplementation(() => {});
      fake.setDefault({ kind: "http-error", status: 429 });
      await post(base);
      expect(fake.requests).toHaveLength(1);
    });
  });

  describe("S2 Gemini safety blocks", () => {
    it.each([
      ["prompt blocked", { kind: "prompt-blocked" }],
      ["finishReason SAFETY", { kind: "finish", finishReason: "SAFETY" }],
      ["finishReason PROHIBITED_CONTENT", { kind: "finish", finishReason: "PROHIBITED_CONTENT" }],
    ] as const)("S2 %s -> 422 unsafe_theme", async (_n, sc) => {
      vi.spyOn(console, "error").mockImplementation(() => {});
      fake.setDefault(sc as any);
      const res = await post(base);
      expect(res.status).toBe(422);
      expect(res.body.error).toBe("unsafe_theme");
    });
    it("S8 an unsafe story from the model is never returned", async () => {
      vi.spyOn(console, "error").mockImplementation(() => {});
      fake.setDefault({ kind: "story", words: 1000, extra: "Then the knight stabbed the dragon and there was blood everywhere." });
      const res = await post(base);
      expect(res.status).toBe(422);
      expect(JSON.stringify(res.body)).not.toMatch(/blood|stabbed/);
    });
    it("S8 recovers when the first story is unsafe and the retry is clean", async () => {
      fake.enqueue({ kind: "story", words: 1000, extra: "There was blood." }, { kind: "story", words: 1000 });
      const res = await post(base).expect(200);
      expect(JSON.stringify(res.body)).not.toMatch(/blood/);
    });
  });

  describe("S4 key never leaves the server", () => {
    it("S4 no response (success, error, health) contains the API key", async () => {
      vi.spyOn(console, "error").mockImplementation(() => {});
      const bodies = [JSON.stringify((await post(base)).body), JSON.stringify((await request(app).get("/api/health")).body)];
      fake.setDefault({ kind: "http-error", status: 403, message: `API key ${FAKE_KEY} not valid` });
      const err = await post(base);
      bodies.push(JSON.stringify(err.body), JSON.stringify(err.headers));
      for (const b of bodies) expect(b).not.toContain(FAKE_KEY);
    });
  });

  describe("F1/F2/F5 input validation", () => {
    it.each([
      ["age below min", { ...base, age: AGE_MIN - 1 }],
      ["age above max", { ...base, age: AGE_MAX + 1 }],
      ["age not integer", { ...base, age: 4.5 }],
      ["age as string", { ...base, age: "5" }],
      ["theme too short", { ...base, theme: "a" }],
      ["theme only spaces", { ...base, theme: "     " }],
      ["v1 theme too long", { ...base, theme: "x".repeat(61) }],
      ["v2 no themes", { age: 5, themes: [], length: "short" }],
      ["v2 six themes", { age: 5, themes: ["a1", "b2", "c3", "d4", "e5", "f6"], length: "short" }],
      ["v2 theme item too long", { age: 5, themes: ["dinosaurs", "x".repeat(41)], length: "short" }],
      ["v2 four lessons", { ...base, lessons: ["kindness", "bravery", "sharing", "honesty"] }],
      ["v2 bad lesson in list", { ...base, lessons: ["kindness", "revenge"] }],
      ["bad length", { ...base, length: "epic" }],
      ["bad language", { ...base, language: "de" }],
      ["bad lesson", { ...base, lesson: "revenge" }],
      ["missing age", { theme: "dinosaurs", length: "short" }],
      ["empty body", {}],
    ])("F5 %s -> 400 invalid_input, no Gemini call", async (_n, body) => {
      const res = await post(body as object);
      expect(res.status).toBe(400);
      expect(res.body.error).toBe("invalid_input");
      expect(fake.requests).toHaveLength(0);
    });
    it("F5 malformed JSON -> 400", async () => {
      const res = await request(app).post("/api/story").set("content-type", "application/json").send("{oops");
      expect(res.status).toBe(400);
    });
    it("F6 theme whitespace is trimmed and echoed back trimmed", async () => {
      const res = await post({ ...base, theme: "  dinosaurs  " }).expect(200);
      expect(res.body.themes).toEqual(["dinosaurs"]);
    });
    it.each([AGE_MIN, AGE_MAX])("F1 accepts boundary age %i", async (age) => {
      await post({ ...base, age }).expect(200);
    });
  });

  describe("S5 rate limiting", () => {
    it("S5 the 11th story from one IP in an hour gets 429 rate_limited", async () => {
      const limited = mkApp({ limits: { perHour: 10, perDay: 30, globalPerDay: 1000 } });
      for (let i = 0; i < 10; i++) await post(base, limited).expect(200);
      const res = await post(base, limited);
      expect(res.status).toBe(429);
      expect(res.body.error).toBe("rate_limited");
      expect(fake.requests).toHaveLength(10);
    });
    it("S5 global daily cap holds across IPs", async () => {
      const limited = mkApp({ limits: { perHour: 0, perDay: 0, globalPerDay: 3 }, trustProxy: true });
      for (let i = 0; i < 3; i++) await post(base, limited).set("x-forwarded-for", `10.0.0.${i}`).expect(200);
      await post(base, limited).set("x-forwarded-for", "10.0.0.99").expect(429);
    });
    it("S5 invalid requests count too (cannot be used to probe for free) or at least never reach Gemini", async () => {
      const limited = mkApp({ limits: { perHour: 2, perDay: 0, globalPerDay: 0 } });
      for (let i = 0; i < 5; i++) await post({}, limited);
      expect(fake.requests).toHaveLength(0);
    });
  });

  describe("report endpoint", () => {
    it("accepts a report with the placeholder and hands it to onReport", async () => {
      const onReport = vi.fn();
      const a = mkApp({ onReport });
      const res = await request(a).post("/api/report").send({ reason: "scary", title: "T", paragraphs: ["{{CHILD}} was sad."], language: "en" });
      expect(res.status).toBe(202);
      expect(onReport).toHaveBeenCalledOnce();
    });
    it("rejects an unknown reason", async () => {
      const res = await request(app).post("/api/report").send({ reason: "lol", title: "T", paragraphs: [], language: "en" });
      expect(res.status).toBe(400);
    });
  });
});
