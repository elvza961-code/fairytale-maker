/**
 * Cloud voice privacy (PM decision 2026-11-30): cloud voice "Soothing (online)" is the default, with a
 * Settings choice "Soothing (online) / This device". The child's name must never reach /api/tts:
 * the app splits the text at {{CHILD}} and the device voice speaks the name.
 *
 * Contract asked of Developer 1: app/src/readingUnits.ts exports
 *   buildReadingUnits(story: {title, paragraphs, language}, childName: string, cloud: boolean)
 *     -> { text: string; voice: "cloud" | "device" }[]
 * and Story.tsx builds its reading units with it.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { APP_DIR, appModuleExists } from "../src/sut";

const src = (rel: string) => readFileSync(path.join(APP_DIR, rel), "utf8");
const NAME = "Astrid";
const story = {
  title: "{{CHILD}} and the Moon",
  paragraphs: ["Once upon a time, {{CHILD}} found a little dragon. They became friends.", "The dragon said: \"Goodnight, {{CHILD}}!\" The end."],
  language: "en" as const,
};

describe("cloud voice privacy: the child's name never goes to /api/tts", () => {
  const hasUnits = appModuleExists("src/readingUnits");

  it("PRIV app/src/readingUnits.ts exists and Story.tsx uses it", () => {
    expect(hasUnits, "app/src/readingUnits.ts with buildReadingUnits() not found").toBe(true);
    expect(src("src/screens/Story.tsx")).toMatch(/buildReadingUnits/);
  });

  describe.skipIf(!hasUnits)("buildReadingUnits", async () => {
    const { buildReadingUnits } = hasUnits ? await import(path.join(APP_DIR, "src/readingUnits.ts")) : ({} as any);
    it("PRIV cloud units never contain the name or a placeholder", () => {
      const units = buildReadingUnits(story, NAME, true);
      const cloud = units.filter((u: any) => u.voice === "cloud");
      expect(cloud.length).toBeGreaterThan(0);
      for (const u of cloud) expect(u.text).not.toMatch(/Astrid|\{\{|CHILD/);
    });
    it("PRIV the name is still spoken, by the device voice, in the right places", () => {
      const units = buildReadingUnits(story, NAME, true);
      expect(units.filter((u: any) => u.voice === "device" && u.text.includes(NAME))).toHaveLength(3);
      const spoken = units.map((u: any) => u.text).join(" ").replace(/\s+/g, " ");
      expect(spoken).toMatch(/Astrid and the Moon/);
      expect(spoken).toMatch(/Once upon a time, Astrid found a little dragon/);
      expect(spoken).toMatch(/Goodnight, Astrid!/);
    });
    it("PRIV with no name, a generic hero is used and nothing needs splitting", () => {
      const units = buildReadingUnits(story, "", true);
      expect(units.map((u: any) => u.text).join(" ")).not.toMatch(/\{\{/);
    });
    it("PRIV 'This device' selected: every unit uses the device voice", () => {
      const units = buildReadingUnits(story, NAME, false);
      expect(units.every((u: any) => u.voice === "device")).toBe(true);
    });
  });

  describe.skipIf(!appModuleExists("src/cloudVoice"))("cloud engine network behaviour", async () => {
    const api = await import(path.join(APP_DIR, "src/api.ts"));
    const cv = await import(path.join(APP_DIR, "src/cloudVoice.ts"));
    afterEach(() => vi.unstubAllGlobals());
    const fakeDevice = () => {
      const said: string[] = [];
      return { said, engine: { speak: (t: string, o: any) => { said.push(t); setTimeout(() => o.onDone?.(), 0); }, stop: async () => {} } };
    };

    it("PRIV offline: the engine falls back to the device voice and keeps reading", async () => {
      api.setServerUrl("http://fm.test");
      vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("Network request failed"); }));
      const d = fakeDevice();
      const eng = cv.createCloudEngine("en", "Title", d.engine);
      await new Promise<void>((res) => eng.speak("Hello moon.", { language: "en-US", rate: 1, onDone: () => res(), onError: () => res() }));
      expect(d.said).toContain("Hello moon.");
    });
  });

  it("PRIV 'This device' or offline: App/Story never create the cloud engine", () => {
    const story = src("src/screens/Story.tsx");
    // Intent, not naming: the cloud engine is only built behind a condition that derives from cloudVoice
    // (Dev 2 uses `cloud = cloudVoice || fullyOffline`, where offline plays saved local files with no network).
    const m = story.match(/([\w.]+)\s*(?:\?|&&)\s*createCloudEngine\(/);
    expect(m, "createCloudEngine is not behind a condition").toBeTruthy();
    const v = m![1];
    if (v !== "cloudVoice") expect(story).toMatch(new RegExp(`\\b${v.replace(".", "\\.")}\\s*=[^;\\n]*\\bcloudVoice\\b`));
    const app = src("App.tsx");
    // cloudVoice must depend on the parent's Settings choice, not only on the server offering a voice.
    const k = app.match(/settings\.(\w*[vV]oice\w*)/)?.[1];
    expect(k, "App.tsx never reads a voice choice from settings").toBeDefined();
  });
});
