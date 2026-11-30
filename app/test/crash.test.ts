import { describe, expect, it } from "vitest";
import { createCrashThrottle, scrubReport, scrubText } from "../src/crashScrub";

describe("crash report scrubbing on the device", () => {
  it("replaces the child's name in any case, but not inside other words", () => {
    expect(scrubText("Cannot read 'x' of Mia; MIA; mia's", ["Mia"])).toBe("Cannot read 'x' of {{CHILD}}; {{CHILD}}; {{CHILD}}'s");
    expect(scrubText("Miami", ["Mia"])).toBe("Miami");
    expect(scrubText("Åsa och åsa", ["Åsa"])).toBe("{{CHILD}} och {{CHILD}}");
    expect(scrubText("a+b", ["a+b"])).toBe("{{CHILD}}"); // regex characters are escaped
  });
  it("removes emails, phone numbers, URL queries and long quoted text", () => {
    const t = scrubText(`"Once upon a time a fox found a star" at https://x.se/a?k=1 mail@x.se +46 70 123 45 67`, []);
    expect(t).not.toMatch(/Once upon|mail@x|123 45|k=1/);
  });
  it("cleans the stack and drops odd routes", () => {
    const r = scrubReport({ message: "Error: Mia", stack: "at Mia (a.js:1)\n".repeat(50), kind: "render", platform: "web", appVersion: "2.0.0", route: "Mia's story" }, ["Mia"]);
    expect(r.message).toBe("Error: {{CHILD}}");
    expect(r.stack).not.toContain("Mia");
    expect(r.stack!.split("\n").length).toBeLessThanOrEqual(30);
    expect(r.route).toBeUndefined();
  });
  it("sends at most five reports and no repeats", () => {
    const allow = createCrashThrottle(5);
    expect(allow("a")).toBe(true);
    expect(allow("a")).toBe(false);
    for (const m of ["b", "c", "d", "e"]) expect(allow(m)).toBe(true);
    expect(allow("f")).toBe(false);
  });
});
