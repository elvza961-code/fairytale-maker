import { describe, expect, it } from "vitest";
import { filterStories, toggleFavourite, trimLibrary } from "../src/favourites";
import { cloudUnits, fullyOffline, offlineMap } from "../src/offlineMatch";
import { escapeHtml, storyHtml } from "../src/pdfHtml";
import type { SavedStory } from "../src/story";
import { limitReached, nightStart, recordStory, storiesTonight } from "../src/usageCap";

const at = (h: number, m = 0, day = 10) => new Date(2026, 10, day, h, m);

describe("nightly story limit", () => {
  it("a night runs noon to noon", () => {
    expect(nightStart(at(19)).getTime()).toBe(at(12).getTime());
    expect(nightStart(at(1, 0, 11)).getTime()).toBe(at(12).getTime());
    expect(nightStart(at(12, 0, 11)).getTime()).toBe(at(12, 0, 11).getTime());
  });

  it("counts stories from this evening and after midnight together", () => {
    const log = [at(9).toISOString(), at(19).toISOString(), at(0, 30, 11).toISOString()];
    expect(storiesTonight(log, at(1, 0, 11))).toBe(2);
    expect(limitReached(log, 2, at(1, 0, 11))).toBe(true);
    expect(limitReached(log, 3, at(1, 0, 11))).toBe(false);
    expect(limitReached(log, 0, at(1, 0, 11))).toBe(false);
    expect(storiesTonight(log, at(13, 0, 11))).toBe(0);
  });

  it("ignores garbage and forgets old entries", () => {
    expect(storiesTonight(["nope", ""], at(20))).toBe(0);
    const log = recordStory([at(20, 0, 1).toISOString(), "nope"], at(20));
    expect(log).toEqual([at(20).toISOString()]);
  });
});

const story = (id: string, favourite = false): SavedStory => ({
  id, createdAt: "", title: id, paragraphs: [], age: 5, themes: ["Magic"], length: "short", language: "en", tts: false, wordCount: 1, favourite,
});

describe("favourites", () => {
  it("toggles and filters", () => {
    const lib = toggleFavourite([story("a"), story("b")], "b");
    expect(filterStories(lib, "favourites").map((s) => s.id)).toEqual(["b"]);
    expect(filterStories(lib, "all")).toHaveLength(2);
    expect(filterStories(toggleFavourite(lib, "b"), "favourites")).toHaveLength(0);
  });

  it("trimming the library never drops a favourite", () => {
    const lib = [story("new"), story("mid"), story("old-fav", true), story("oldest")];
    expect(trimLibrary(lib, 2).map((s) => s.id)).toEqual(["new", "old-fav"]);
    expect(trimLibrary(lib, 10)).toBe(lib);
  });
});

describe("PDF page", () => {
  it("escapes story text so it can't inject HTML", () => {
    expect(escapeHtml(`<b>"Tom" & 'Ann'</b>`)).toBe("&lt;b&gt;&quot;Tom&quot; &amp; &#39;Ann&#39;&lt;/b&gt;");
    const html = storyHtml({ title: "<script>x</script>", paragraphs: ["One <img src=x>", "Two"], language: "sv", footer: "F" });
    expect(html).not.toContain("<script>x");
    expect(html).not.toContain("<img");
    expect(html).toContain('lang="sv"');
    expect(html).toContain("size: A5");
    expect(html).toContain("#FFFBF3");
    expect((html.match(/<p>/g) ?? []).length).toBe(2);
  });
});

describe("offline voice", () => {
  const units = cloudUnits("Title", ["Para one.", "Para two."]);
  const saved = { texts: units, uris: ["f0", "f1", "f2"] };

  it("plays saved files for matching text", () => {
    expect(fullyOffline(saved, units)).toBe(true);
    expect(offlineMap(saved, units).get("Para two.")).toBe("f2");
  });

  it("only uses files whose text still matches (e.g. the child's name changed)", () => {
    const changed = cloudUnits("Title", ["Para one, Mia.", "Para two."]);
    expect(fullyOffline(saved, changed)).toBe(false);
    expect([...offlineMap(saved, changed).keys()]).toEqual(["Title", "Para two."]);
    expect(fullyOffline(undefined, units)).toBe(false);
  });
});

describe("offline voice privacy", () => {
  it("saves only name-free cloud texts, and they stay valid when the name changes", async () => {
    const { buildReadingUnits, cloudTexts } = await import("../src/readingUnits");
    const st = { title: "{{CHILD}} and the Moon", paragraphs: ["Once {{CHILD}} saw the moon. It smiled.", "Goodnight, {{CHILD}}!"], language: "en" as const };
    const mia = cloudTexts(buildReadingUnits(st, ["Mia"], true));
    expect(mia.join(" ")).not.toMatch(/Mia|\{\{CHILD/);
    const leo = cloudTexts(buildReadingUnits(st, ["Leo"], true));
    expect(leo).toEqual(mia);
    expect(fullyOffline({ texts: mia, uris: mia.map((_, i) => `f${i}`) }, leo)).toBe(true);
  });
});
