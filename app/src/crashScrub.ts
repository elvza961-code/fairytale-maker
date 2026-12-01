/**
 * Scrubs a crash report on the device before it is sent: the child's name becomes {{CHILD}},
 * and anything that looks like an API key, email, phone number, URL query or quoted text is removed.
 * The server scrubs again; no story text is ever included.
 */
export interface CrashReport {
  message: string;
  stack?: string;
  kind: "global" | "promise" | "render";
  fatal?: boolean;
  platform: "ios" | "android" | "web" | "other";
  appVersion: string;
  route?: string;
}

const escapeRe = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export function scrubText(t: string, names: readonly string[], max = 300): string {
  let out = t;
  for (const n of names.map((x) => x.trim()).filter((x) => x.length >= 2)) {
    out = out.replace(new RegExp(`(?<![\\p{L}])${escapeRe(n)}(?![\\p{L}])`, "giu"), "{{CHILD}}");
  }
  return out
    // API keys (own-key feature): Bearer tokens, known prefixes, and long letter+digit runs.
    .replace(/\b(Bearer|Basic)\s+[^\s"'`,;]+/gi, "$1 <key>")
    .replace(/\b(sk-ant-|sk-proj-|sk-or-|sk-|AIza|xai-)[A-Za-z0-9_-]{8,}/g, "<key>")
    .replace(/[A-Za-z0-9_-]{24,}/g, (m) => (/[A-Za-z]/.test(m) && /\d/.test(m) ? "<key>" : m))
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, "<email>")
    .replace(/(https?:\/\/[^\s?#"')]+)[?#][^\s"')]*/g, "$1")
    .replace(/\+?\d[\d\s-]{7,}\d/g, "<number>")
    .replace(/\d{6,}/g, "<number>")
    .replace(/(["`])[^"`\n]{25,}\1/g, "$1…$1")
    .slice(0, max);
}

export function scrubReport(r: CrashReport, names: readonly string[]): CrashReport {
  const stack = r.stack
    ?.split("\n")
    .slice(0, 30)
    .map((l) => scrubText(l, names, 200))
    .join("\n")
    .slice(0, 4000);
  return { ...r, message: scrubText(r.message, names), ...(stack ? { stack } : {}), route: r.route && /^[a-z]{1,20}$/.test(r.route) ? r.route : undefined };
}

/** Sends at most `max` reports per app session, and never the same message twice. */
export function createCrashThrottle(max = 5) {
  const seen = new Set<string>();
  return (message: string) => {
    if (seen.size >= max || seen.has(message)) return false;
    seen.add(message);
    return true;
  };
}
