import { Platform } from "react-native";
import { apiUrl, isDemo } from "./api";
import { createCrashThrottle, scrubReport, type CrashReport } from "./crashScrub";

export interface CrashContext {
  enabled: boolean;
  /** Names to scrub (the child's name, and siblings when sibling mode lands). */
  names: string[];
  route?: string;
}

let context: () => CrashContext = () => ({ enabled: false, names: [] });
const allow = createCrashThrottle();
const APP_VERSION = "2.0.0";

export function setCrashContext(get: () => CrashContext) {
  context = get;
}

export function reportCrash(error: unknown, kind: CrashReport["kind"], fatal = false) {
  try {
    const ctx = context();
    if (!ctx.enabled || isDemo()) return;
    const e = error instanceof Error ? error : new Error(typeof error === "string" ? error : "Non-error thrown");
    const platform = (["ios", "android", "web"] as const).find((x) => x === Platform.OS) ?? "other";
    const report = scrubReport({ message: `${e.name}: ${e.message}`, stack: e.stack, kind, fatal, platform, appVersion: APP_VERSION, route: ctx.route }, ctx.names);
    if (!allow(report.message)) return;
    void fetch(apiUrl("/api/crash"), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(report) }).catch(() => {});
  } catch {
    // Crash reporting must never crash the app.
  }
}

/** Hooks the global JS error handler (iPhone/Android) and window errors (web). Call once. */
export function installCrashReporting() {
  const g = globalThis as unknown as {
    ErrorUtils?: { getGlobalHandler(): (e: unknown, fatal?: boolean) => void; setGlobalHandler(h: (e: unknown, fatal?: boolean) => void): void };
    addEventListener?: (type: string, h: (ev: { error?: unknown; reason?: unknown; message?: string }) => void) => void;
  };
  if (g.ErrorUtils) {
    const prev = g.ErrorUtils.getGlobalHandler();
    g.ErrorUtils.setGlobalHandler((e, fatal) => {
      reportCrash(e, "global", !!fatal);
      prev(e, fatal);
    });
  }
  if (Platform.OS === "web" && g.addEventListener) {
    g.addEventListener("error", (ev) => reportCrash(ev.error ?? ev.message, "global"));
    g.addEventListener("unhandledrejection", (ev) => reportCrash(ev.reason, "promise"));
  }
}
