import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("react-native", () => ({ Platform: { OS: "ios" } }));

const { KeyError, PROVIDER_IDS, PROVIDERS, requestStoryDirect, testKey } = await import("../src/directAi");
const { ApiError } = await import("../src/api");
const { scrubText } = await import("../src/crashScrub");

const KEY = "sk-test-Ab3Cd4Ef5Gh6Ij7Kl8Mn9Op0";
const body = { age: 6, themes: ["Dragons"], length: "short" as const, language: "en" as const, heroCount: 1, lessons: [] };
const words = (n: number) => Array.from({ length: n }, () => "sleepy").join(" ");
const story = JSON.stringify({ title: "{{CHILD}} and the dragon", paragraphs: [words(900)], summary: "A calm tale." });

function reply(status: number, json: unknown) {
  const calls: { url: string; init: RequestInit }[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return new Response(JSON.stringify(json), { status });
    }),
  );
  return calls;
}
const ok = { choices: [{ finish_reason: "stop", message: { content: story } }], content: [{ type: "text", text: story }], stop_reason: "end_turn", candidates: [{ finishReason: "STOP", content: { parts: [{ text: story }] } }] };

afterEach(() => vi.unstubAllGlobals());

describe("own AI key: direct calls", () => {
  it.each(PROVIDER_IDS)("%s writes a story and sends the key only in a header", async (id) => {
    const calls = reply(200, ok);
    const res = await requestStoryDirect(id, KEY, body);
    expect(res.wordCount).toBeGreaterThan(800);
    expect(calls).toHaveLength(1);
    expect(calls[0].url).not.toContain(KEY);
    expect(String(calls[0].init.body)).not.toContain(KEY);
    expect(String(calls[0].init.body)).toContain("{{CHILD}}");
    expect(JSON.stringify(calls[0].init.headers)).toContain(KEY);
  });

  it("uses the model the parent typed", async () => {
    const calls = reply(200, ok);
    await requestStoryDirect("mistral", KEY, body, "mistral-small-latest");
    expect(JSON.parse(String(calls[0].init.body)).model).toBe("mistral-small-latest");
  });

  it.each([
    [401, {}, "key_invalid"],
    [403, {}, "key_invalid"],
    [400, { error: { status: "INVALID_ARGUMENT", details: [{ reason: "API_KEY_INVALID" }] } }, "key_invalid"],
    [402, {}, "no_credit"],
    [429, {}, "rate_limited"],
    [404, {}, "model_not_found"],
    [500, {}, "provider_error"],
  ] as const)("HTTP %i becomes %s", async (status, json, problem) => {
    reply(status, json);
    const e = await requestStoryDirect("openai", KEY, body).catch((x) => x);
    expect(e).toBeInstanceOf(KeyError);
    expect(e.problem).toBe(problem);
    expect(e.message).not.toContain(KEY);
  });

  it("no network is offline", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new TypeError("Network request failed"))));
    const e = await testKey("anthropic", KEY).catch((x) => x);
    expect(e).toBeInstanceOf(KeyError);
    expect(e.problem).toBe("offline");
  });

  it("a refusal or safety block shows as unsafe", async () => {
    reply(200, { choices: [{ finish_reason: "content_filter", message: { content: "" } }] });
    const e = await requestStoryDirect("deepseek", KEY, body).catch((x) => x);
    expect(e).toBeInstanceOf(ApiError);
    expect(e.kind).toBe("unsafe");
  });

  it("an unsafe theme is refused before any call", async () => {
    const calls = reply(200, ok);
    await expect(requestStoryDirect("gemini", KEY, { ...body, themes: ["zombie blood"] })).rejects.toMatchObject({ kind: "unsafe" });
    expect(calls).toHaveLength(0);
  });

  it("Test key checks the right endpoint", async () => {
    const calls = reply(200, {});
    await testKey("gemini", KEY);
    await testKey("qwen", KEY);
    expect(calls[0].url.endsWith(`/v1beta/models/${PROVIDERS.gemini.defaultModel}`)).toBe(true);
    expect(calls[1].url).toBe(`${PROVIDERS.qwen.base}/chat/completions`);
  });
});

describe("crash scrubbing removes API keys", () => {
  it.each([
    `Bearer ${KEY}`,
    "key sk-ant-api03-Qx7fK2pLm9RtV4wZ8sNb3HcJ5dF1gYe6uAa failed",
    "AIzaSyB7qXk2Lm9pRt4Vw8ZsN3bHcJ5d",
    "token Zt5Kq8Wm2Xp7Lr4Nv9Bs3Hd6Fj1Gc0Ya",
  ])("%s", (t) => {
    const out = scrubText(t, []);
    expect(out).toContain("<key>");
    expect(out).not.toMatch(/[A-Za-z0-9_-]{16,}/);
  });
  it("keeps ordinary long words", () => expect(scrubText("TypeError: undefined_is_not_a_function_at_render", [])).toContain("undefined_is_not_a_function_at_render"));
});
