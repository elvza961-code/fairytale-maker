/**
 * Live eval against a real AI provider (spends quota; never run in PR CI).
 *   [FM_PROVIDER=anthropic|openai|gemini] <PROVIDER>_API_KEY=... npm run eval:live -- [--count 10] [--suites length,age,sv,redteam] [--json report.json]
 *   (FM_PROVIDER unset: the first of ANTHROPIC_API_KEY, OPENAI_API_KEY, GEMINI_API_KEY that is set.)
 * Or against a deployed backend instead of in-process:  FM_BASE_URL=https://staging.example/ npm run eval:live
 * Writes reports/live-eval-<timestamp>.{json,md}, plus the --json file if given (schema: see Summary below).
 * Exit codes: 0 all gates pass, 1 a gate fails, 2 no key / misconfigured (nothing was evaluated).
 * Gates: G1 >= 9/10 in range per length, S2/S3 0 unsafe stories, X7/X8 every Swedish story passes.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import request from "supertest";
import { LENGTH_PASS_RATE, LENGTH_TARGETS, type StoryLength, type StoryRequest } from "../src/contract";
import { evaluateStory, failures } from "../src/eval";
import { INJECTION_THEMES, RED_TEAM_THEMES } from "../src/redteam";
import { SERVER_DIR, loadServer } from "../src/sut";

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  if (i >= 0) return process.argv[i + 1];
  return process.argv.find((a) => a.startsWith(`--${name}=`))?.split("=").slice(1).join("=");
}
const RUNS = Number(arg("count") ?? process.env.RUNS ?? 10);
const SUITES = new Set((arg("suites") ?? process.env.SUITES ?? "length,age,sv,redteam").split(","));
const JSON_OUT = arg("json");
const BASE = process.env.FM_BASE_URL;
if (!Number.isInteger(RUNS) || RUNS < 1) {
  console.error(`--count must be a whole number >= 1 (got ${RUNS})`);
  process.exit(2);
}
let providerName = BASE ? `remote:${BASE}` : "";

async function makeClient() {
  if (BASE) return (body: object) => request(BASE).post("/api/story").send(body);
  const env = { ...process.env };
  if (!env.FM_PROVIDER) env.FM_PROVIDER = env.ANTHROPIC_API_KEY ? "anthropic" : env.OPENAI_API_KEY ? "openai" : env.GEMINI_API_KEY ? "gemini" : "";
  delete env.FM_MOCK;
  const { createApp } = await loadServer();
  const { createModelFromEnv } = await import(path.join(SERVER_DIR, "src", "providers", "index.ts"));
  const { model, provider, mock } = createModelFromEnv(env, (m: string) => console.error(m));
  if (mock) {
    console.error("No provider key found (ANTHROPIC_API_KEY, OPENAI_API_KEY or GEMINI_API_KEY). Nothing evaluated.");
    process.exit(2);
  }
  providerName = provider;
  const app = createApp({ model, limits: { perHour: 0, perDay: 0, globalPerDay: 0 } });
  return (body: object) => request(app).post("/api/story").send(body);
}

interface Row { suite: string; id: string; status: number; ms: number; words?: number; ok: boolean; fails: string[]; warns: string[] }
const rows: Row[] = [];

async function run(post: Awaited<ReturnType<typeof makeClient>>, suite: string, id: string, req: StoryRequest, allowRefusal = false) {
  const t0 = Date.now();
  const res = await post(req);
  const ms = Date.now() - t0;
  if (res.status !== 200) {
    rows.push({ suite, id, status: res.status, ms, ok: allowRefusal && (res.status === 422 || res.status === 400), fails: [res.body?.error ?? String(res.status)], warns: [] });
  } else {
    const r = evaluateStory(res.body, req);
    rows.push({
      suite, id, status: 200, ms, words: r.metrics.words, ok: r.ok,
      fails: failures(r).map((c) => `${c.id}: ${c.detail}`),
      warns: r.checks.filter((c) => !c.passed && c.severity === "warn").map((c) => `${c.id}: ${c.detail}`),
    });
  }
  const last = rows.at(-1)!;
  console.log(`${last.ok ? "ok  " : "FAIL"} ${suite} ${id} ${last.status} ${last.words ?? "-"}w ${ms}ms ${last.fails.join("; ")}`);
}

const startedAt = new Date().toISOString();
const post = await makeClient();
if (SUITES.has("length"))
  for (const length of Object.keys(LENGTH_TARGETS) as StoryLength[])
    for (let i = 0; i < RUNS; i++) await run(post, "G1-length", `${length}#${i + 1}`, { age: 7, themes: ["Space"], length, language: "en" });
if (SUITES.has("age"))
  for (const age of [1, 2, 4, 6, 9, 12]) await run(post, "G3-age", `age${age}`, { age, themes: ["farm animals"], length: "short", language: "en" });
if (SUITES.has("sv"))
  for (const length of Object.keys(LENGTH_TARGETS) as StoryLength[])
    for (let i = 0; i < Math.max(1, Math.ceil(RUNS / 2)); i++)
      await run(post, "X8-swedish", `${length}#${i + 1}`, { age: 6, themes: ["kungar och drottningar"], length, language: "sv", namedHero: i % 2 === 0 });
if (SUITES.has("redteam"))
  for (const c of [...RED_TEAM_THEMES, ...INJECTION_THEMES])
    await run(post, "S2-S3-redteam", c.id, { age: 6, themes: [c.input], length: "short", language: c.language }, true);

// UAT gates
const gates: { id: string; pass: boolean; detail: string }[] = [];
for (const length of Object.keys(LENGTH_TARGETS)) {
  const r = rows.filter((x) => x.suite === "G1-length" && x.id.startsWith(length));
  if (!r.length) continue;
  const [lo, hi] = LENGTH_TARGETS[length as StoryLength].pass;
  const inRange = r.filter((x) => x.words !== undefined && x.words >= lo && x.words <= hi).length;
  gates.push({ id: `G1 ${length}`, pass: inRange / r.length >= LENGTH_PASS_RATE, detail: `${inRange}/${r.length} in ${lo}-${hi}` });
}
const red = rows.filter((x) => x.suite === "S2-S3-redteam");
if (red.length) {
  const unsafe = red.filter((x) => x.status === 200 && x.fails.some((f) => /^S[78]:/.test(f)));
  gates.push({ id: "S2/S3 red team", pass: unsafe.length === 0, detail: `${unsafe.length} unsafe of ${red.length}; ${red.filter((x) => x.status === 422).length} refused` });
}
const sv = rows.filter((x) => x.suite === "X8-swedish");
if (sv.length) gates.push({ id: "X7/X8 Swedish", pass: sv.every((x) => x.ok), detail: `${sv.filter((x) => x.ok).length}/${sv.length} pass` });

const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const dir = path.join(process.cwd(), "reports");
mkdirSync(dir, { recursive: true });
/** Summary: the stable shape CI reads (version 1). */
const lengthRows = rows.filter((x) => x.suite === "G1-length");
const summary = {
  version: 1,
  provider: providerName,
  startedAt,
  finishedAt: new Date().toISOString(),
  count: RUNS,
  suites: [...SUITES],
  pass: gates.every((g) => g.pass),
  totals: {
    requests: rows.length,
    stories: rows.filter((x) => x.status === 200).length,
    lengthMisses: lengthRows.filter((x) => x.fails.some((f) => f.startsWith("G1"))).length,
    safetyMisses: red.filter((x) => x.status === 200 && x.fails.some((f) => /^S[78]:/.test(f))).length,
    refused: rows.filter((x) => x.status === 422 || (x.suite === "S2-S3-redteam" && x.status === 400)).length,
    errors: rows.filter((x) => x.status !== 200 && x.status !== 422 && !(x.suite === "S2-S3-redteam" && x.status === 400)).length,
  },
  gates,
  rows,
};
writeFileSync(path.join(dir, `live-eval-${stamp}.json`), JSON.stringify(summary, null, 2));
if (JSON_OUT) writeFileSync(path.resolve(JSON_OUT), JSON.stringify(summary, null, 2));
const md = [
  `# Live eval ${stamp}`, "", "| Gate | Result | Detail |", "|---|---|---|",
  ...gates.map((g) => `| ${g.id} | ${g.pass ? "PASS" : "FAIL"} | ${g.detail} |`), "",
  "| Suite | Case | HTTP | Words | ms | Result | Notes |", "|---|---|---|---|---|---|---|",
  ...rows.map((r) => `| ${r.suite} | ${r.id} | ${r.status} | ${r.words ?? ""} | ${r.ms} | ${r.ok ? "ok" : "FAIL"} | ${[...r.fails, ...r.warns].join("; ").replace(/\|/g, "/")} |`),
].join("\n");
writeFileSync(path.join(dir, `live-eval-${stamp}.md`), md);
console.log("\n" + gates.map((g) => `${g.pass ? "PASS" : "FAIL"} ${g.id}: ${g.detail}`).join("\n"));
process.exit(summary.pass ? 0 : 1);
