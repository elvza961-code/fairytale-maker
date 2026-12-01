import { appendFileSync, mkdirSync, readdirSync, rmSync } from "node:fs";
import path from "node:path";
import { z } from "zod";

/**
 * Privacy-safe crash reports. The app scrubs the child's name before sending; the server
 * scrubs again for anything that looks personal and keeps no IP address, no story text,
 * and no record older than 90 days.
 */
export const CRASH_RETENTION_DAYS = 90;

export const crashSchema = z.object({
  message: z.string().max(500),
  stack: z.string().max(4000).optional(),
  /** Where it happened: "global", "promise", "render". */
  kind: z.enum(["global", "promise", "render"]),
  fatal: z.boolean().optional(),
  platform: z.enum(["ios", "android", "web", "other"]),
  appVersion: z.string().max(20).regex(/^[0-9A-Za-z.+-]*$/),
  route: z.string().max(20).regex(/^[a-z]*$/).optional(),
});
export type CrashInput = z.infer<typeof crashSchema>;
export interface CrashRecord extends CrashInput {
  receivedAt: string;
}

/** Removes things that could identify a person or carry story text. */
export function scrubText(t: string, max = 300): string {
  return t
    // API keys (own-key feature): Bearer tokens, known prefixes, and long letter+digit runs.
    .replace(/\b(Bearer|Basic)\s+[^\s"'`,;]+/gi, "$1 <key>")
    .replace(/\b(sk-ant-|sk-proj-|sk-or-|sk-|AIza|xai-)[A-Za-z0-9_-]{8,}/g, "<key>")
    .replace(/[A-Za-z0-9_-]{24,}/g, (m) => (/[A-Za-z]/.test(m) && /\d/.test(m) ? "<key>" : m))
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, "<email>")
    .replace(/(https?:\/\/[^\s?#"')]+)[?#][^\s"')]*/g, "$1")
    .replace(/\+?\d[\d\s-]{7,}\d/g, "<number>")
    .replace(/\d{6,}/g, "<number>")
    // Long quoted strings are usually data (story text, input), not code.
    .replace(/(["`])[^"`\n]{25,}\1/g, "$1…$1")
    .slice(0, max);
}

export function scrubCrash(c: CrashInput, now = new Date()): CrashRecord {
  const stack = c.stack
    ?.split("\n")
    .slice(0, 30)
    .map((l) => scrubText(l, 200))
    .join("\n");
  return { ...c, message: scrubText(c.message), ...(stack !== undefined ? { stack } : {}), receivedAt: now.toISOString() };
}

/** Appends to one JSON-lines file per day in `dir`, deleting files older than the retention period. */
export function fileCrashSink(dir: string, retentionDays = CRASH_RETENTION_DAYS) {
  let lastPrune = "";
  return (r: CrashRecord) => {
    mkdirSync(dir, { recursive: true });
    const day = r.receivedAt.slice(0, 10);
    appendFileSync(path.join(dir, `crash-${day}.jsonl`), JSON.stringify(r) + "\n");
    if (lastPrune !== day) {
      lastPrune = day;
      pruneCrashFiles(dir, new Date(r.receivedAt), retentionDays);
    }
  };
}

export function pruneCrashFiles(dir: string, now: Date, retentionDays = CRASH_RETENTION_DAYS) {
  const cutoff = new Date(now.getTime() - retentionDays * 86_400_000).toISOString().slice(0, 10);
  for (const f of readdirSync(dir)) {
    const m = /^crash-(\d{4}-\d{2}-\d{2})\.jsonl$/.exec(f);
    if (m && m[1] < cutoff) rmSync(path.join(dir, f));
  }
}
