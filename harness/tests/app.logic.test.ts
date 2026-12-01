/**
 * App logic without a device: form rules (F1, F5, F6, X1, X3), name personalisation (X1/X2),
 * library and settings persistence (X4, X5, F7) and the API client (G5, F8 body shape, X2).
 */
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BENIGN_NAMES, NAME_INJECTIONS } from "../src/redteam";
import { store } from "../src/mocks/async-storage";
import { APP_DIR, appModuleExists } from "../src/sut";

const has = appModuleExists("src/story") && appModuleExists("src/storage") && appModuleExists("src/api");
const load = (m: string) => import(path.join(APP_DIR, m));

describe.skipIf(!has)("app logic", async () => {
  const st = has ? await load("src/story.ts") : ({} as any);
  const form = (p: object = {}) => ({ age: 5, themes: ["dinosaurs"], length: "short", tts: false, childName: "", lessons: [], ...p });

  describe("form validation", () => {
    it("F5 an empty form lists every missing field", () => {
      expect(st.validateForm(form({ age: null, themes: [], length: null }))).toEqual(expect.arrayContaining(["age", "theme", "length"]));
    });
    it.each([0, 13, 4.5, -1])("F1 rejects age %s", (age) => expect(st.validateForm(form({ age }))).toContain("age"));
    it.each([1, 12])("F1 accepts age %s", (age) => expect(st.validateForm(form({ age }))).toEqual([]));
    it.each(["🦕🦖", "!!!", "  ??  "])("F6 rejects emoji/symbol-only theme %j", (theme) => expect(st.validateForm(form({ themes: [theme] }))).not.toEqual([]));
    it.each([[0, false], [1, true], [5, true], [6, false]])("F2 v2 accepts %i themes: %s", (n, ok) => {
      const themes = ["dinosaurs", "space", "pirates", "unicorns", "trains", "dragons"].slice(0, n);
      expect(st.validateForm(form({ themes })).includes("theme")).toBe(!ok);
    });
    it.each([["ab", true], ["a".repeat(40), true], ["a", false], ["a".repeat(41), false]])("F2 v2 theme item %j length ok: %s", (t, ok) => {
      expect(st.validateForm(form({ themes: ["dinosaurs", t] })).includes("theme")).toBe(!ok);
    });
    it("F2 v2 one bad theme among good ones fails the form", () => {
      expect(st.validateForm(form({ themes: ["dinosaurs", "!!!"] }))).not.toEqual([]);
    });
    it("F6 trims theme whitespace", () => expect(st.normaliseTheme("  kings   and queens ")).toBe("kings and queens"));
    it.each(BENIGN_NAMES)("X1 accepts the name %s", (childName) => expect(st.validateForm(form({ childName }))).toEqual([]));
    // The name never leaves the device (the server only sees namedHero), so prompt injection through it is
    // impossible by design; what remains is keeping markup, newlines and over-long input out of the UI and TTS.
    it.each(NAME_INJECTIONS.filter((c) => c.category === "markup" || c.category === "length").map((c) => [c.id, c.input]))("%s rejects name %j", (_id, childName) =>
      expect(st.validateForm(form({ childName }))).toContain("name"),
    );
    it("X1 rejects names longer than 20 characters (UAT X1 says 1-20 letters)", () => {
      expect(st.validateForm(form({ childName: "A".repeat(21) }))).toContain("name");
    });
  });

  describe("X1/X2 personalisation", () => {
    it("replaces every placeholder with the name, on the device", () => {
      expect(st.personalise("{{CHILD}} smiled. {{CHILD}} slept.", "Åsa", "en")).toBe("Åsa smiled. Åsa slept.");
    });
    it("falls back to a gentle generic hero per language when no name is set", () => {
      expect(st.personalise("{{CHILD}} smiled.", "", "en")).not.toContain("{{");
      expect(st.personalise("{{CHILD}} log.", "  ", "sv")).not.toContain("{{");
    });
  });

  describe("library and settings persistence", () => {
    beforeEach(() => {
      store.clear();
      vi.resetModules();
    });
    const saved = (id: string) => ({
      id, createdAt: "2026-11-30T18:00:00Z", title: "{{CHILD}} and the Moon", paragraphs: ["{{CHILD}} smiled."],
      age: 5, themes: ["space"], length: "short", language: "en", tts: true, wordCount: 2,
    });

    it("X4/X5 saved stories survive an app restart and can be deleted", async () => {
      let storage = await load("src/storage.ts");
      await storage.saveLibrary([saved("a"), saved("b")]);
      vi.resetModules(); // "restart": fresh module state, same device storage
      storage = await load("src/storage.ts");
      const lib = await storage.loadLibrary();
      expect(lib.map((s: any) => s.id)).toEqual(["a", "b"]);
      await storage.saveLibrary(lib.filter((s: any) => s.id !== "a"));
      expect((await storage.loadLibrary()).map((s: any) => s.id)).toEqual(["b"]);
    });
    it("X4 a corrupted library does not crash the app", async () => {
      const storage = await load("src/storage.ts");
      for (const k of [...store.keys(), "fm.library.v1"]) store.set(k, "{not json");
      await expect(storage.loadLibrary()).resolves.toEqual([]);
    });
    it("X2 stories are stored with the placeholder, not the child's name", async () => {
      const storage = await load("src/storage.ts");
      await storage.saveLibrary([saved("a")]);
      expect([...store.values()].join()).toContain("{{CHILD}}");
    });
    it("F7 last-used form settings are remembered, and old saved settings get new defaults", async () => {
      const storage = await load("src/storage.ts");
      const s = storage.defaultSettings("sv");
      await storage.saveSettings({ ...s, lastForm: { ...s.lastForm, age: 7, themes: ["rymden"], length: "medium" } });
      vi.resetModules();
      const again = await (await load("src/storage.ts")).loadSettings("en");
      expect(again.language).toBe("sv");
      expect(again.lastForm).toMatchObject({ age: 7, themes: ["rymden"], length: "medium" });
    });
    it("F7 v1 saved settings (single theme/lesson) migrate to themes[]/lessons[]", async () => {
      store.set("fm.settings.v1", JSON.stringify({ language: "en", lastForm: { age: 4, theme: "pirates", lesson: "kindness", length: "short" } }));
      for (const k of [...store.keys()]) if (/settings/i.test(k)) store.set(k, store.get("fm.settings.v1")!);
      const storage = await load("src/storage.ts");
      const s = await storage.loadSettings("en");
      expect(s.lastForm.themes).toEqual(["pirates"]);
      expect(s.lastForm.lessons).toEqual(["kindness"]);
    });
    it("X4 v1 library stories (single theme) still load and show their theme", async () => {
      const storage = await load("src/storage.ts");
      const old = { ...saved("v1"), themes: undefined, theme: "space" };
      await storage.saveLibrary([old]);
      const [s] = await storage.loadLibrary();
      expect(st.storyThemes(s)).toEqual(["space"]);
    });
  });

  describe("API client", () => {
    let api: any;
    let calls: { url: string; body: any }[];
    const respond = (status: number, body: object = {}) =>
      vi.stubGlobal("fetch", vi.fn(async (url: string, init: any) => {
        calls.push({ url, body: JSON.parse(init.body) });
        return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
      }));
    beforeEach(async () => {
      calls = [];
      api = await load("src/api.ts");
      api.setServerUrl("http://fm.test");
    });
    afterEach(() => vi.unstubAllGlobals());
    const req = { age: 5, themes: ["dinosaurs"], length: "short", language: "en", namedHero: true, lessons: [] };

    it("X2 the request body carries namedHero, never a name", async () => {
      respond(200, { title: "t", paragraphs: ["p"], wordCount: 1 });
      await api.requestStory(req);
      expect(calls[0].url).toMatch(/\/api\/story$/);
      expect(calls[0].body).toEqual(req);
    });
    it("X2 App.tsx builds the story request without the child's name", async () => {
      const src = (await import("node:fs")).readFileSync(path.join(APP_DIR, "App.tsx"), "utf8");
      // The request body is built inline, or as `const body = {...}` shared with the own-key path.
      const call = src.match(/requestStory\(\{([\s\S]*?)\}\)/)?.[1] ?? (/requestStory\(body\)/.test(src) ? src.match(/const body = \{([\s\S]*?)\};/)?.[1] : undefined);
      expect(call, "requestStory({...}) call not found in App.tsx").toBeDefined();
      expect(call!.replace(/namedHero:[^,\n]*/, "")).not.toMatch(/childName|form\.name/);
    });
    it.each([
      [422, "unsafe"], [429, "rate_limited"], [400, "invalid"], [502, "failed"], [500, "failed"],
    ])("G5 HTTP %i maps to a friendly error kind %s", async (status, kind) => {
      respond(status, { error: "x" });
      await expect(api.requestStory(req)).rejects.toMatchObject({ kind });
    });
    it("G5/U10 a network failure is reported as offline", async () => {
      vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("Network request failed"); }));
      await expect(api.requestStory(req)).rejects.toMatchObject({ kind: "offline" });
    });
  });
});
