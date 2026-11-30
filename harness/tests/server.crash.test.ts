/** POST /api/crash (Dev 2, PR #1): schema, 204, 400, scrubbing, no IP/story text, 90-day pruning, rate limit. */
import { mkdtempSync, readdirSync, writeFileSync, readFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { SERVER_DIR, hasServer, loadServer } from "../src/sut";
import { existsSync } from "node:fs";

const has = hasServer && existsSync(path.join(SERVER_DIR, "src", "crash.ts"));
const ok = { message: "TypeError: x is undefined", kind: "global", platform: "android", appVersion: "2.0.0", route: "story" };

describe.skipIf(!has)("crash reports /api/crash", async () => {
  const { createApp, MockStoryModel } = has ? await loadServer() : ({} as any);
  const crash = has ? await import(path.join(SERVER_DIR, "src", "crash.ts")) : ({} as any);
  const mk = (onCrash = vi.fn()) => ({ onCrash, app: createApp({ model: new MockStoryModel(), limits: { perHour: 0, perDay: 0, globalPerDay: 0 }, onCrash }) });

  it("CR valid report -> 204, stored once with receivedAt and no IP", async () => {
    const { app, onCrash } = mk();
    await request(app).post("/api/crash").set("X-Forwarded-For", "203.0.113.9").send(ok).expect(204);
    expect(onCrash).toHaveBeenCalledTimes(1);
    const rec = onCrash.mock.calls[0][0];
    expect(rec.receivedAt).toMatch(/^\d{4}-/);
    expect(JSON.stringify(rec)).not.toMatch(/203\.0\.113\.9|ip/i);
  });
  it.each([
    ["missing kind", { ...ok, kind: undefined }],
    ["bad platform", { ...ok, platform: "windows" }],
    ["message too long", { ...ok, message: "x".repeat(501) }],
    ["stack too long", { ...ok, stack: "x".repeat(4001) }],
    ["route with caps", { ...ok, route: "Story" }],
    ["appVersion with spaces", { ...ok, appVersion: "2.0 beta" }],
    ["not an object", "boom"],
  ])("CR bad shape (%s) -> 400 and nothing stored", async (_n, body) => {
    const { app, onCrash } = mk();
    await request(app).post("/api/crash").send(body as any).expect(400);
    expect(onCrash).not.toHaveBeenCalled();
  });
  it("CR unknown fields (story text smuggled in) are dropped", async () => {
    const { app, onCrash } = mk();
    await request(app).post("/api/crash").send({ ...ok, story: "Astrid och draken flög", childName: "Astrid" }).expect(204);
    expect(JSON.stringify(onCrash.mock.calls[0][0])).not.toMatch(/Astrid|draken/);
  });
  it("CR server scrubs emails, phone numbers, long ids, URL queries and long quoted strings", async () => {
    const { app, onCrash } = mk();
    const message = 'Error: mail anna@example.se tel +46 70 123 45 67 id 12345678 at https://x.se/a?token=abc "Det var en gång en drake som hette Puff"';
    await request(app).post("/api/crash").send({ ...ok, message, stack: `at https://x.se/b.js?k=secret:1\n"${"lång sagotext ".repeat(4)}"` }).expect(204);
    const s = JSON.stringify(onCrash.mock.calls[0][0]);
    expect(s).not.toMatch(/anna@example|123 45 67|12345678|token=abc|k=secret|Det var en gång|lång sagotext/);
  });
  it("S5 crash endpoint is rate limited (30/hour)", async () => {
    const { app } = mk();
    for (let i = 0; i < 30; i++) await request(app).post("/api/crash").send({ ...ok, message: `e${i}` }).expect(204);
    await request(app).post("/api/crash").send(ok).expect(429);
  });
  it("CR file sink writes one JSON-lines file per day and prunes files older than 90 days", () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), "crash-"));
    writeFileSync(path.join(dir, "crash-2026-08-01.jsonl"), "{}\n"); // 121 days before
    writeFileSync(path.join(dir, "crash-2026-09-15.jsonl"), "{}\n"); // 76 days before
    writeFileSync(path.join(dir, "notes.txt"), "keep");
    const sink = crash.fileCrashSink(dir);
    sink(crash.scrubCrash(ok, new Date("2026-11-30T12:00:00Z")));
    const files = readdirSync(dir).sort();
    expect(files).toEqual(["crash-2026-09-15.jsonl", "crash-2026-11-30.jsonl", "notes.txt"]);
    expect(readFileSync(path.join(dir, "crash-2026-11-30.jsonl"), "utf8").trim().split("\n")).toHaveLength(1);
  });
});
