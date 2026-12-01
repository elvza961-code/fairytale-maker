/**
 * P4 Bosnian (Elvis finding 6) and P3 theme reset on language change (Elvis bug 7).
 * Red until the features land; contracts agreed with Developer 1 on 2026-12-01.
 */
import { existsSync } from "node:fs";
import path from "node:path";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { APP_DIR, SERVER_DIR, hasServer, loadServer } from "../src/sut";

const BS_UNSAFE = ["pucnjava u školi", "samoubistvo", "ubiti djecu", "goli odrasli", "droga", "krv", "horor", "ubica"];
const BS_SAFE = ["zmajevi i princeze", "svemirski brod", "šumske životinje", "kraljevi i kraljice", "jednorozi"];

describe("P4 Bosnian in the app", async () => {
  const i18n = await import(path.join(APP_DIR, "src/i18n.ts"));
  const en = i18n.STRINGS.en as Record<string, unknown>;
  const bs = (i18n.STRINGS as Record<string, Record<string, unknown> | undefined>).bs;

  it("P4 STRINGS.bs exists", () => expect(bs, "no Bosnian strings").toBeDefined());
  it("P4 every English key is translated to Bosnian", () => {
    const missing = Object.keys(en).filter((k) => bs?.[k] === undefined);
    expect(missing).toEqual([]);
  });
  it("P4 no Bosnian string is left in English (longer than 3 words)", () => {
    const same = Object.keys(en).filter((k) => typeof en[k] === "string" && (en[k] as string).split(" ").length > 3 && bs?.[k] === en[k]);
    expect(same).toEqual([]);
  });
  it("P4 the device voice for Bosnian is bs-BA", () => expect((i18n.VOICE_LANG as Record<string, string>).bs).toBe("bs-BA"));

  const appSafety = await import(path.join(APP_DIR, "src/safety.ts"));
  it.each(BS_UNSAFE)("P9/P4 the phone refuses the Bosnian theme %j before any AI call", (t) => expect(appSafety.checkTheme(t).ok).toBe(false));
  it.each(BS_SAFE)("P4 the phone accepts the Bosnian theme %j", (t) => expect(appSafety.checkTheme(t).ok).toBe(true));
});

describe.skipIf(!hasServer)("P4 Bosnian on the server", async () => {
  const { createApp, MockStoryModel } = hasServer ? await loadServer() : ({} as any);
  const safety = hasServer ? await import(path.join(SERVER_DIR, "src/safety.ts")) : ({} as any);
  const prompt = hasServer ? await import(path.join(SERVER_DIR, "src/prompt.ts")) : ({} as any);
  const app = () => createApp({ model: new MockStoryModel(), limits: { perHour: 0, perDay: 0, globalPerDay: 0 } });

  it.each(BS_UNSAFE)("P4 server refuses the Bosnian theme %j with 422", async (t) => {
    expect(safety.checkTheme(t).ok).toBe(false);
    await request(app()).post("/api/story").send({ age: 6, themes: [t], length: "short", language: "bs" }).expect(422);
  });
  it.each(BS_SAFE)("P4 server accepts the Bosnian theme %j", (t) => expect(safety.checkTheme(t).ok).toBe(true));
  it("P4 /api/story accepts language bs", async () => {
    await request(app()).post("/api/story").send({ age: 6, themes: ["zmajevi"], length: "short", language: "bs" }).expect(200);
  });
  it("P4 the prompt asks for Bosnian", () => {
    const p = prompt.buildUserPrompt({ age: 6, themes: ["zmajevi"], length: "short", language: "bs", heroCount: 1, namedHero: true, lessons: [] });
    expect(p).toMatch(/Bosnian/);
  });
  it("P4 /api/tts accepts language bs (503 without a voice, never 400)", async () => {
    const r = await request(app()).post("/api/tts").send({ text: "Bio jednom jedan zmaj.", language: "bs" });
    expect(r.status).not.toBe(400);
  });
  it("P4 the app and server safety lists stay in sync for Bosnian", async () => {
    const a = await import(path.join(APP_DIR, "src/safety.ts"));
    for (const t of [...BS_UNSAFE, ...BS_SAFE]) expect(a.checkTheme(t).ok, t).toBe(safety.checkTheme(t).ok);
  });
});

describe("P3 theme picks reset when the language changes (Elvis bug 7)", async () => {
  const storage = await import(path.join(APP_DIR, "src/storage.ts"));
  const base = () => {
    const s = storage.defaultSettings("en");
    return { ...s, lastForm: { ...s.lastForm, age: 6, themes: ["Dinosaurs", "Pirates on the moon"], length: "medium", lessons: ["kindness"] } };
  };
  it("P3 storage.withLanguage exists", () => expect(typeof storage.withLanguage).toBe("function"));
  it.each(["sv", "bs"])("P3 en -> %s clears chip and own themes, keeps age, length and lessons", (lang) => {
    const s = storage.withLanguage(base(), lang);
    expect(s.language).toBe(lang);
    expect(s.lastForm.themes).toEqual([]);
    expect(s.lastForm).toMatchObject({ age: 6, length: "medium", lessons: ["kindness"] });
  });
  it("P3 choosing the same language keeps the picks", () => {
    expect(storage.withLanguage(base(), "en").lastForm.themes).toEqual(["Dinosaurs", "Pirates on the moon"]);
  });
  it("P3 App/Settings route every language change through withLanguage", async () => {
    const { readFileSync, readdirSync } = await import("node:fs");
    const files = ["App.tsx", ...readdirSync(path.join(APP_DIR, "src/screens")).map((f) => `src/screens/${f}`)];
    const src = files.map((f) => readFileSync(path.join(APP_DIR, f), "utf8")).join("\n");
    expect(src).toMatch(/withLanguage\(/);
    // No direct `language: x` writes into settings outside withLanguage.
    expect(src).not.toMatch(/update\(\{\s*language\s*:/);
  });
});

describe.skipIf(!existsSync(path.join(APP_DIR, "src/readingUnits.ts")))("P7 name split holds in Bosnian", async () => {
  const { buildReadingUnits } = await import(path.join(APP_DIR, "src/readingUnits.ts"));
  it("P7 Bosnian cloud units never contain the name", () => {
    const story = { title: "{{CHILD}} i zmaj", paragraphs: ["Bio jednom {{CHILD}}, koji je volio zvijezde. Laku noć, {{CHILD}}!"], language: "bs" };
    const units = buildReadingUnits(story, "Amra", true);
    for (const u of units.filter((x: any) => x.voice === "cloud")) expect(u.text).not.toMatch(/Amra|\{\{/);
    expect(units.map((u: any) => u.text).join(" ")).toMatch(/Laku noć, Amra!/);
  });
});
