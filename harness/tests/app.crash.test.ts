/** App-side crash scrubbing and opt-out (PR #1): the child's name never leaves the device in a crash report. */
import { existsSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { APP_DIR } from "../src/sut";

const has = existsSync(path.join(APP_DIR, "src/crashScrub.ts")) && existsSync(path.join(APP_DIR, "src/crashReport.ts"));

describe.skipIf(!has)("app crash reports", async () => {
  const sc = has ? await import(path.join(APP_DIR, "src/crashScrub.ts")) : ({} as any);
  const storage = has ? await import(path.join(APP_DIR, "src/storage.ts")) : ({} as any);
  const base = { kind: "render", platform: "ios", appVersion: "2.0.0" } as const;

  it.each([
    ["Astrid", "Cannot render Astrid's dragon"],
    ["Astrid", "ASTRID is undefined"],
    ["Åsa", "Error in Åsa: åsa failed"],
    ["Märta-Lisa", "Märta-Lisa not found"],
    ["D'Arcy", "D'Arcy broke"],
  ])("PRIV name %s is removed from message and stack: %s", (name, msg) => {
    const r = sc.scrubReport({ ...base, message: msg, stack: `Error: ${msg}\n    at Story (${name}.tsx:1)` }, [name]);
    expect(JSON.stringify(r).toLowerCase()).not.toContain(name.toLowerCase());
  });
  it("PRIV a name inside a longer word is left alone (Ann vs Annual)", () => {
    expect(sc.scrubText("Annual report for Ann", ["Ann"])).toBe("Annual report for {{CHILD}}");
  });
  it("PRIV several names (siblings) are all removed", () => {
    expect(sc.scrubText("Liam and Elsa crashed", ["Liam", "Elsa"])).not.toMatch(/Liam|Elsa/);
  });
  it("PRIV route outside a-z is dropped", () => {
    expect(sc.scrubReport({ ...base, message: "x", route: "story/Astrid" }, ["Astrid"]).route).toBeUndefined();
  });
  it("CR at most 5 reports per session, never the same message twice", () => {
    const allow = sc.createCrashThrottle();
    expect(allow("a")).toBe(true);
    expect(allow("a")).toBe(false);
    for (const m of ["b", "c", "d", "e"]) expect(allow(m)).toBe(true);
    expect(allow("f")).toBe(false);
  });

  describe("opt-out", () => {
    afterEach(() => vi.unstubAllGlobals());
    it("CR the crash setting exists in grown-up settings (default recorded in the run log)", () => {
      expect(typeof storage.defaultSettings("en").crashReports).toBe("boolean");
    });
    it("CR with crash reports off, nothing is sent", async () => {
      const api = await import(path.join(APP_DIR, "src/api.ts"));
      api.setServerUrl("http://fm.test");
      const cr = await import(path.join(APP_DIR, "src/crashReport.ts"));
      const fetch = vi.fn(async () => new Response(null, { status: 204 }));
      vi.stubGlobal("fetch", fetch);
      cr.setCrashContext(() => ({ enabled: false, names: ["Astrid"] }));
      cr.reportCrash(new Error("off test"), "global");
      expect(fetch).not.toHaveBeenCalled();
      cr.setCrashContext(() => ({ enabled: true, names: ["Astrid"] }));
      cr.reportCrash(new Error("Astrid on test"), "global");
      expect(fetch).toHaveBeenCalledTimes(1);
      const body = JSON.parse((fetch.mock.calls[0] as any)[1].body);
      expect(JSON.stringify(body)).not.toContain("Astrid");
    });
  });
});

/** PM decision 2026-11-30: crash reports stay on by default but are shown as one line with a toggle on the first-run consent screen, in en and sv. */
describe.skipIf(!existsSync(path.join(APP_DIR, "src/screens/Gate.tsx")))("first-run consent shows the crash-report choice", async () => {
  const { readFileSync } = await import("node:fs");
  const gate = readFileSync(path.join(APP_DIR, "src/screens/Gate.tsx"), "utf8");
  const consent = gate.slice(gate.indexOf("export function AiConsent"), gate.indexOf("export function", gate.indexOf("export function AiConsent") + 10) >>> 0 || undefined);
  it("CR the AiConsent screen renders the crash-report line", () => {
    expect(consent).toMatch(/s\.(crashReports|consentCrash)\b/);
  });
  it("CR the AiConsent screen has a toggle bound to the crashReports setting", () => {
    expect(consent).toMatch(/<Switch|role="switch"|accessibilityRole="switch"|Toggle/);
    expect(consent).toMatch(/crashReports/);
  });
  it("CR the toggle defaults to on (PM: on by default, shown at first run)", async () => {
    const storage = await import(path.join(APP_DIR, "src/storage.ts"));
    expect(storage.defaultSettings("en").crashReports).toBe(true);
    expect(storage.defaultSettings("sv").crashReports).toBe(true);
  });
  it.each(["en", "sv"])("CR %s has the crash-report label and hint", async (lang) => {
    const i18n = await import(path.join(APP_DIR, "src/i18n.ts"));
    const s = (i18n.STRINGS ?? i18n.default)[lang];
    expect(s.crashReports?.length).toBeGreaterThan(3);
    expect(s.crashReportsHint?.length).toBeGreaterThan(10);
    if (s.consentCrash !== undefined) {
      expect(s.consentCrash.length).toBeGreaterThan(10);
      expect(s.consentCrash).toMatch(lang === "en" ? /no names|never.*name/i : /inga namn|aldrig.*namn/i);
    }
  });
});
