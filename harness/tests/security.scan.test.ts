/**
 * UAT S4 / workflow asks: the Gemini key must never be shipped to a client.
 * Scans app sources, any built web bundle (app/dist, app/web-build) and env files.
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { APP_DIR, hasApp, SERVER_DIR } from "../src/sut";

const KEY_RE = /AIza[0-9A-Za-z_-]{35}/;
const SKIP = new Set(["node_modules", ".git", ".expo", "ios", "android"]);

function walk(dir: string, out: string[] = []): string[] {
  if (!existsSync(dir)) return out;
  for (const name of readdirSync(dir)) {
    if (SKIP.has(name)) continue;
    const p = path.join(dir, name);
    const st = statSync(p);
    if (st.isDirectory()) walk(p, out);
    else if (st.size < 5_000_000 && /\.(m?[jt]sx?|json|html|env.*|map)$|^\.env/.test(name)) out.push(p);
  }
  return out;
}

describe.skipIf(!hasApp)("S4 client never holds the Gemini key", () => {
  const files = walk(APP_DIR);

  it("S4 no Google API key literal in app sources or built bundles", () => {
    const hits = files.filter((f) => KEY_RE.test(readFileSync(f, "utf8")));
    expect(hits).toEqual([]);
  });

  it("S4 no EXPO_PUBLIC_* variable carries the Gemini key", () => {
    const bad: string[] = [];
    for (const f of files) {
      const src = readFileSync(f, "utf8");
      for (const m of src.matchAll(/EXPO_PUBLIC_[A-Z0-9_]*/g)) if (/GEMINI|GOOGLE|GENAI|API_KEY|SECRET/.test(m[0])) bad.push(`${path.relative(APP_DIR, f)}: ${m[0]}`);
      if (/^\.env/.test(path.basename(f))) for (const line of src.split("\n")) if (/^EXPO_PUBLIC_/.test(line) && KEY_RE.test(line)) bad.push(`${f}: ${line.split("=")[0]}`);
    }
    expect(bad).toEqual([]);
  });

  it("S4 the app never imports the Gemini SDK or calls Google directly", () => {
    // Exception: the "own AI key" path (Elvis, 2026-12-01) calls Google with the parent's own key
    // from secure storage. Only app/src/directAi.ts may, and it must not read any env variable.
    const OWN_KEY = path.join("src", "directAi.ts");
    const hits = files.filter((f) => /@google\/genai|generativelanguage\.googleapis\.com|GEMINI_API_KEY/.test(readFileSync(f, "utf8")));
    expect(hits.map((f) => path.relative(APP_DIR, f)).filter((f) => f !== OWN_KEY)).toEqual([]);
    const own = path.join(APP_DIR, OWN_KEY);
    if (existsSync(own)) expect(readFileSync(own, "utf8")).not.toMatch(/process\.env|EXPO_PUBLIC_|@google\/genai/);
  });

  it("X2 the child's name is never put in a request to the backend", () => {
    // Heuristic: any fetch/axios body built next to /api/story must not reference the stored name.
    const offenders = files.filter((f) => {
      const src = readFileSync(f, "utf8");
      return /\/api\/story/.test(src) && /JSON\.stringify\([^)]*(childName|child_name|heroName)/.test(src);
    });
    expect(offenders.map((f) => path.relative(APP_DIR, f))).toEqual([]);
  });
});

describe("S4 server side", () => {
  it.skipIf(!existsSync(SERVER_DIR))("S4 no key literal committed anywhere in the server", () => {
    const hits = walk(SERVER_DIR).filter((f) => KEY_RE.test(readFileSync(f, "utf8")));
    expect(hits).toEqual([]);
  });
});
