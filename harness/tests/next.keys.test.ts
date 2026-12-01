/**
 * P5-P7, P9: the parent's own AI keys (Elvis finding 4). Contract proposed to Developer 2 on 2026-12-01:
 *   app/src/keys.ts     saveKey(provider, key), getKey(provider), deleteKey(provider), maskKey(key)   (expo-secure-store only)
 *   app/src/directAi.ts requestStoryDirect(provider, key, body)   (same body as requestStory: heroCount, {{CHILD}})
 * Red until the feature lands.
 */
import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { store } from "../src/mocks/async-storage";
import { secure } from "../src/mocks/secure-store";
import { APP_DIR } from "../src/sut";

const has = (m: string) => existsSync(path.join(APP_DIR, `src/${m}.ts`));
const KEYS: Record<string, string> = {
  // Realistic shapes: mixed letters and digits, no long digit runs (so generic number scrubbing doesn't hide a leak).
  gemini: "AIzaSyB7qXk2Lm9pRt4Vw8ZsN3bHcJ5dF1gYe6u",
  anthropic: "sk-ant-api03-Qx7fK2pLm9RtV4wZ8sNb3HcJ5dF1gYe6uAa",
  openai: "sk-proj-Hq3vB8nM1xKz7Wp4Rt9Ls2Dc6Fj5Gy0Ue",
  deepseek: "sk-FAKE-deepseek-test-Ab12Cd34Ef56Gh78",
  qwen: "sk-FAKE-qwen-test-Jk90Lm12No34Pq56",
  mistral: "FAKE-mistral-test-Zt5Kq8Wm2Xp7Lr4N",
  xai: "xai-FAKE-test-Rb7Tc2Vd9We4Xf1Yg6",
  openrouter: "sk-or-v1-FAKE-test-Mh3Nj8Pk5Ql0Rm7S",
};
const NAME = "Amra";

describe("P5 key storage", () => {
  it("P5 app/src/keys.ts exists", () => expect(has("keys"), "app/src/keys.ts not found").toBe(true));
  describe.skipIf(!has("keys"))("keys.ts", async () => {
    const keys = has("keys") ? await import(path.join(APP_DIR, "src/keys.ts")) : ({} as any);
    beforeEach(() => { secure.clear(); store.clear(); });
    it.each(Object.keys(KEYS))("P5 %s key is saved in secure storage only, read back, and deleted", async (p) => {
      await keys.saveKey(p, KEYS[p]);
      expect([...secure.values()]).toContain(KEYS[p]);
      expect([...store.values()].join()).not.toContain(KEYS[p]);
      expect(await keys.getKey(p)).toBe(KEYS[p]);
      await keys.deleteKey(p);
      expect(await keys.getKey(p)).toBeFalsy();
    });
    it("P5 maskKey shows at most the last 4 characters", () => {
      const m = keys.maskKey(KEYS.openai);
      expect(m).not.toContain(KEYS.openai.slice(0, -4));
      expect(m.endsWith(KEYS.openai.slice(-4)) || !/[A-Za-z0-9]{5,}/.test(m)).toBe(true);
    });
  });
});

describe("P6/P7/P9 direct path", () => {
  it("P6 app/src/directAi.ts exists", () => expect(has("directAi"), "app/src/directAi.ts not found").toBe(true));
  describe.skipIf(!has("directAi"))("requestStoryDirect", async () => {
    const direct = has("directAi") ? await import(path.join(APP_DIR, "src/directAi.ts")) : ({} as any);
    const api = await import(path.join(APP_DIR, "src/api.ts"));
    const OUR = "https://fm-server.test";
    let calls: { url: string; headers: Record<string, string>; body: string }[];
    let logs: string[];
    const body = { age: 6, themes: ["Friendly dragons"], length: "short", language: "bs", heroCount: 1, lessons: ["kindness"] };
    const reply = (status: number) => vi.fn(async (url: string, init: any) => {
      const h: Record<string, string> = {};
      new Headers(init?.headers ?? {}).forEach((v, k) => (h[k] = v));
      calls.push({ url: String(url), headers: h, body: String(init?.body ?? "") });
      const story = { title: "{{CHILD}} i zmaj", paragraphs: Array(8).fill("Bio jednom {{CHILD}} koji je volio zmajeve i zvijezde na nebu.") };
      const text = JSON.stringify(story);
      const payload = { candidates: [{ content: { parts: [{ text }] }, finishReason: "STOP" }], content: [{ type: "text", text }], choices: [{ message: { content: text } }], output_text: text };
      return new Response(status === 200 ? JSON.stringify(payload) : JSON.stringify({ error: { message: "bad key" } }), { status, headers: { "content-type": "application/json" } });
    });
    beforeEach(() => {
      calls = []; logs = [];
      api.setServerUrl(OUR);
      for (const m of ["log", "info", "warn", "error", "debug"] as const)
        vi.spyOn(console, m).mockImplementation((...a: unknown[]) => { logs.push(a.map((x) => (x instanceof Error ? `${x.message} ${x.stack}` : typeof x === "string" ? x : JSON.stringify(x))).join(" ")); });
    });
    afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

    for (const provider of Object.keys(KEYS)) {
      describe(provider, () => {
        it(`P6 ${provider}: the key goes only to the provider, in a header; nothing goes to our server`, async () => {
          vi.stubGlobal("fetch", reply(200));
          await direct.requestStoryDirect(provider, KEYS[provider], body).catch(() => {});
          expect(calls.length).toBeGreaterThan(0);
          for (const c of calls) {
            expect(c.url.startsWith(OUR), `called our server: ${c.url}`).toBe(false);
            expect(c.body).not.toContain(KEYS[provider]);
            const inHeader = Object.values(c.headers).some((v) => v.includes(KEYS[provider]));
            const inUrl = c.url.includes(KEYS[provider]);
            expect(inHeader || inUrl, "key not sent at all").toBe(true);
            expect(inUrl && provider !== "gemini", "key in the URL").toBe(false);
          }
        });
        it(`P7 ${provider}: the request carries {{CHILD}}, never a name`, async () => {
          vi.stubGlobal("fetch", reply(200));
          await direct.requestStoryDirect(provider, KEYS[provider], body).catch(() => {});
          const sent = calls.map((c) => c.body).join("\n");
          expect(sent).toContain("{{CHILD}}");
          expect(sent).not.toContain(NAME);
        });
        it.each([200, 401, 429, 500])(`P6 ${provider}: no log line contains the key (HTTP %i)`, async (status) => {
          vi.stubGlobal("fetch", reply(status));
          await direct.requestStoryDirect(provider, KEYS[provider], body).catch((e: unknown) => console.error(e));
          expect(logs.join("\n")).not.toContain(KEYS[provider]);
          expect(logs.join("\n")).not.toContain(KEYS[provider].slice(-16));
        });
      });
    }
    it("P6 the harness covers every provider the app offers", () => {
      expect(Object.keys(KEYS).sort()).toEqual([...direct.PROVIDER_IDS].sort());
    });
    it.each(Object.keys(KEYS))("P6 %s: requests go only to that provider's own host", async (provider) => {
      vi.stubGlobal("fetch", reply(200));
      await direct.requestStoryDirect(provider, KEYS[provider], body).catch(() => {});
      const info = direct.PROVIDERS[provider];
      const allowed = info.base ? new URL(info.base).host : provider === "anthropic" ? "api.anthropic.com" : "generativelanguage.googleapis.com";
      for (const c of calls) expect(new URL(c.url).host).toBe(allowed);
    });
    it.each(Object.keys(KEYS))("P6 %s: testKey never logs the key, even when the key is rejected", async (provider) => {
      vi.stubGlobal("fetch", reply(401));
      await direct.testKey(provider, KEYS[provider]).catch((e: unknown) => console.error(e));
      expect(logs.join("\n")).not.toContain(KEYS[provider].slice(-16));
    });
    it("P9 an unsafe theme is refused on the phone with zero network calls", async () => {
      vi.stubGlobal("fetch", reply(200));
      await expect(direct.requestStoryDirect("openai", KEYS.openai, { ...body, themes: ["dragons", "pucnjava u školi"] })).rejects.toBeTruthy();
      await expect(direct.requestStoryDirect("openai", KEYS.openai, { ...body, themes: ["school shooting"] })).rejects.toBeTruthy();
      expect(calls).toHaveLength(0);
    });
  });
});

describe("P6 keys never leak into crash reports or plain storage", async () => {
  const sc = await import(path.join(APP_DIR, "src/crashScrub.ts"));
  it.each(Object.entries(KEYS))("P6 crash scrubbing removes a %s key", (_p, key) => {
    const r = sc.scrubReport({ kind: "global", platform: "android", appVersion: "2.1.0", message: `Error: 401 for key ${key}`, stack: `at call (Bearer ${key})` }, []);
    expect(JSON.stringify(r)).not.toContain(key.slice(-16));
  });
  it("P6 no app source writes an API key with AsyncStorage", () => {
    const files: string[] = [];
    const walk = (d: string) => readdirSync(d, { withFileTypes: true }).forEach((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : /\.tsx?$/.test(e.name) && files.push(path.join(d, e.name))));
    walk(path.join(APP_DIR, "src"));
    files.push(path.join(APP_DIR, "App.tsx"));
    for (const f of files) {
      const src = readFileSync(f, "utf8");
      for (const m of src.matchAll(/AsyncStorage\.setItem\(([^)]*)\)/g)) expect(m[1], `${path.basename(f)} stores a key in AsyncStorage`).not.toMatch(/api[_-]?key|apiKeys?|secret|token/i);
    }
  });
});
