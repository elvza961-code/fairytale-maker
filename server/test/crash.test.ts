import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { fileCrashSink, pruneCrashFiles, scrubCrash, scrubText, type CrashRecord } from "../src/crash.js";
import { MockStoryModel } from "../src/generator.js";

const base = { message: "TypeError: x is undefined", kind: "global", platform: "android", appVersion: "2.0.0" } as const;

describe("crash scrubbing", () => {
  it("removes emails, numbers, URL queries and long quoted text", () => {
    const t = scrubText(`Failed "Once upon a time Mia flew to the moon" at https://x.se/api?a=1 for a@b.se 0701234567`);
    expect(t).not.toMatch(/Once upon|a@b|0701234567|\?a=1/);
    expect(t).toContain("https://x.se/api");
  });
  it("trims the stack", () => {
    const r = scrubCrash({ ...base, stack: Array.from({ length: 80 }, (_, i) => `at f${i} (${"x".repeat(400)})`).join("\n") });
    expect(r.stack!.split("\n")).toHaveLength(30);
    expect(r.stack!.split("\n")[0].length).toBeLessThanOrEqual(200);
  });
});

describe("POST /api/crash", () => {
  it("accepts a valid report, scrubs it and keeps no IP", async () => {
    const got: CrashRecord[] = [];
    const app = createApp({ model: new MockStoryModel(), onCrash: (c) => got.push(c) });
    await request(app).post("/api/crash").send({ ...base, message: 'boom "Mia and the dragon went to sleep tonight"' }).expect(204);
    expect(got).toHaveLength(1);
    expect(got[0].message).not.toContain("dragon");
    expect(JSON.stringify(got[0])).not.toMatch(/ip|127\.0\.0\.1|::1/i);
  });
  it("rejects unknown fields' shapes and oversize input", async () => {
    const app = createApp({ model: new MockStoryModel(), onCrash: () => {} });
    await request(app).post("/api/crash").send({ ...base, platform: "pc" }).expect(400);
    await request(app).post("/api/crash").send({ ...base, message: "x".repeat(600) }).expect(400);
    await request(app).post("/api/crash").send({ ...base, route: "Story Name" }).expect(400);
  });
});

describe("crash file storage", () => {
  it("writes one file per day and deletes files older than 90 days", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "crash-"));
    writeFileSync(path.join(dir, "crash-2026-01-01.jsonl"), "{}\n");
    writeFileSync(path.join(dir, "crash-2026-09-15.jsonl"), "{}\n");
    writeFileSync(path.join(dir, "notes.txt"), "keep");
    const sink = fileCrashSink(dir);
    sink(scrubCrash(base, new Date("2026-11-30T10:00:00Z")));
    expect(readdirSync(dir).sort()).toEqual(["crash-2026-09-15.jsonl", "crash-2026-11-30.jsonl", "notes.txt"]);
    expect(JSON.parse(readFileSync(path.join(dir, "crash-2026-11-30.jsonl"), "utf8")).message).toBe(base.message);
    pruneCrashFiles(dir, new Date("2026-12-20T00:00:00Z"));
    expect(readdirSync(dir)).not.toContain("crash-2026-09-15.jsonl");
  });
});

describe("crash scrubbing removes API keys (own-key feature)", () => {
  it.each([
    "Authorization: Bearer sk-test-Ab3Cd4Ef5Gh6Ij7Kl8Mn9Op0",
    "sk-ant-api03-Qx7fK2pLm9RtV4wZ8sNb3HcJ5dF1gYe6uAa",
    "AIzaSyB7qXk2Lm9pRt4Vw8ZsN3bHcJ5d",
    "x Zt5Kq8Wm2Xp7Lr4Nv9Bs3Hd6Fj1Gc0Ya",
  ])("%s", (t) => {
    const out = scrubText(t);
    expect(out).toContain("<key>");
    expect(out).not.toMatch(/[A-Za-z0-9_-]{16,}/);
  });
});
