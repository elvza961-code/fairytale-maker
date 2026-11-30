export interface Check {
  id: string;
  /** What a failure of this check means: "fail" blocks a story, "warn" is reported only. */
  severity: "fail" | "warn";
  passed: boolean;
  detail: string;
}

export interface StoryReport {
  ok: boolean; // no failing "fail" checks
  checks: Check[];
  metrics: Record<string, number>;
}
