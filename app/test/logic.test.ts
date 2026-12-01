import { describe, expect, it, vi } from "vitest";
import { cleanForSpeech, ReadAloud, splitSentences, startSleepTimer, type SpeechEngine } from "../src/readAloud";
import { personalise, sceneForTheme, validateForm, type StoryForm } from "../src/story";

function fakeEngine() {
  const spoken: string[] = [];
  let pending: (() => void) | null = null;
  const engine: SpeechEngine = {
    speak: (t, o) => {
      spoken.push(t);
      pending = o.onDone;
    },
    stop: () => {
      pending = null;
    },
  };
  return { engine, spoken, finish: () => { const f = pending; pending = null; f?.(); } };
}

describe("ReadAloud", () => {
  const sentences = ["The Title", "One.", "Two.", "Three."];

  it("reads title first then every sentence, then finishes", () => {
    const f = fakeEngine();
    const r = new ReadAloud(f.engine, sentences, { language: "en-GB", rate: 1 });
    r.play();
    f.finish(); f.finish(); f.finish(); f.finish();
    expect(f.spoken).toEqual(sentences);
    expect(r.snapshot.status).toBe("finished");
  });

  it("pause keeps the position and resume continues; stop returns to the title", () => {
    const f = fakeEngine();
    const r = new ReadAloud(f.engine, sentences, { language: "en-GB", rate: 1 });
    r.play();
    f.finish();
    r.pause();
    f.finish(); // stale callback is ignored
    expect(r.snapshot).toMatchObject({ status: "paused", index: 1 });
    r.resume();
    expect(f.spoken.at(-1)).toBe("One.");
    r.stop();
    expect(r.snapshot).toMatchObject({ status: "idle", index: 0 });
    r.play();
    expect(f.spoken.at(-1)).toBe("The Title");
  });

  it("strips markup and placeholders before speaking", () => {
    expect(cleanForSpeech("**Hello** # there")).toBe("Hello there");
    expect(cleanForSpeech("Hi {{CHILD}}!")).toBe("Hi !");
  });

  it("splits sentences keeping quotes", () => {
    expect(splitSentences('“Hi!” said Bo. Then he slept… The end')).toEqual(["“Hi!”", "said Bo.", "Then he slept…", "The end"]);
  });

  it("sleep timer fades then stops", () => {
    vi.useFakeTimers();
    const player = { setVolume: vi.fn(), stop: vi.fn() };
    startSleepTimer(player, 1, undefined, 10_000);
    vi.advanceTimersByTime(55_000);
    expect(player.setVolume).toHaveBeenCalled();
    expect(player.stop).not.toHaveBeenCalled();
    vi.advanceTimersByTime(5_000);
    expect(player.stop).toHaveBeenCalledOnce();
    vi.useRealTimers();
  });
});

describe("form and story helpers", () => {
  const ok: StoryForm = { childNames: [""], age: 5, themes: ["Dinosaurs"], length: "short", tts: false, lessons: [] };
  it("validates", () => {
    expect(validateForm(ok)).toEqual([]);
    expect(validateForm({ ...ok, age: null, themes: [], length: null })).toEqual(["age", "theme", "length"]);
    expect(validateForm({ ...ok, themes: ["Magic", "🦖🦖🦖"] })).toEqual(["themeLetters"]);
    expect(validateForm({ ...ok, themes: ["a", "b", "c", "d", "e", "f"].map((x) => x + x) })).toEqual(["theme"]);
    expect(validateForm({ ...ok, themes: ["Magic", "Spaceships and space"], lessons: ["kindness", "bravery"] })).toEqual([]);
    expect(validateForm({ ...ok, childNames: ["<b>"] })).toEqual(["name"]);
    expect(validateForm({ ...ok, childNames: ["Åsa-Li", "Bo"] })).toEqual([]);
    expect(validateForm({ ...ok, childNames: ["Åsa", "x".repeat(21)] })).toEqual(["name"]);
  });
  it("substitutes the child's name on device", () => {
    expect(personalise("{{CHILD}} and {{CHILD}}", "Elsa", "en")).toBe("Elsa and Elsa");
    expect(personalise("{{CHILD}}", "", "sv")).toBe("det lilla barnet");
    expect(personalise("{{CHILD}} och {{CHILD2}}", ["Elsa", "Bo"], "sv")).toBe("Elsa och Bo");
  });
  it("picks scenes", () => {
    expect(sceneForTheme("Kings and queens")).toBe("castle");
    expect(sceneForTheme("Rymden")).toBe("space");
    expect(sceneForTheme("Under the sea")).toBe("sea");
    expect(sceneForTheme("Dinosaurs")).toBe("forest");
    expect(sceneForTheme("Cupcakes")).toBe("meadow");
    expect(sceneForTheme(["Magic", "Spaceships and space"])).toBe("space");
  });
});

describe("engines with real pause", () => {
  it("uses engine pause/resume instead of re-reading", () => {
    const calls: string[] = [];
    let done: (() => void) | null = null;
    const engine: SpeechEngine = {
      speak: (t, o) => { calls.push("speak:" + t); done = o.onDone; },
      stop: () => { calls.push("stop"); },
      pause: () => { calls.push("pause"); return true; },
      resume: () => { calls.push("resume"); return true; },
      prefetch: (t) => { calls.push("prefetch:" + t); },
    };
    const r = new ReadAloud(engine, ["Title", "Para one."], { language: "sv-SE", rate: 0.8 });
    r.play();
    r.pause();
    r.resume();
    expect(calls).toEqual(["prefetch:Para one.", "speak:Title", "pause", "resume"]);
    done!();
    expect(calls.at(-1)).toBe("speak:Para one.");
  });
});

import { buildReadingUnits } from "../src/readingUnits";
describe("buildReadingUnits (names never reach the cloud voice)", () => {
  const story = { title: "{{CHILD}} and {{CHILD2}}", paragraphs: ["Hello {{CHILD}}! Sleep well, {{CHILD2}}.", "The end."], language: "en" as const };
  it("splits names out to the device voice, punctuation kept with the name", () => {
    const u = buildReadingUnits(story, ["Elsa", "Bo"], true);
    expect(u.filter((x) => x.voice === "cloud").map((x) => x.text).join(" ")).not.toMatch(/Elsa|Bo\b|\{\{/);
    expect(u.map((x) => x.text)).toEqual(["Elsa", "and", "Bo", "Hello", "Elsa!", "Sleep well,", "Bo.", "The end."]);
    expect(u.map((x) => x.para)).toEqual([-1, -1, -1, 0, 0, 0, 0, 1]);
  });
  it("generic heroes stay inline in the cloud text", () => {
    const u = buildReadingUnits(story, ["", ""], true);
    expect(u.every((x) => x.voice === "cloud")).toBe(true);
    expect(u[0].text).toBe("the little one and their sibling");
  });
  it("device voice: personalised sentences only", () => {
    const u = buildReadingUnits(story, ["Elsa"], false);
    expect(u.every((x) => x.voice === "device")).toBe(true);
    expect(u[1].text).toBe("Hello Elsa!");
  });
});

import { fadeTimings, pickVoiceLanguage, shownChips } from "../src/phoneLogic";
import { STRINGS, translateThemes } from "../src/i18n";
describe("phone test fixes", () => {
  const items = Array.from({ length: 12 }, (_, i) => ({ k: i + 1, selected: i === 7 }));
  it("age row shows 1, 2, 3 plus the picked age, all when expanded", () => {
    expect(shownChips(items, 3, false).map((x) => x.k)).toEqual([1, 2, 3, 8]);
    expect(shownChips(items, 3, true)).toHaveLength(12);
    expect(shownChips(items.slice(0, 4), 3, false)).toHaveLength(4); // never "+1"
  });
  it("withLanguage clears theme picks and keeps the rest", async () => {
    const { withLanguage, defaultSettings } = await import("../src/storage");
    const st = defaultSettings("en");
    const s1 = { ...st, lastForm: { ...st.lastForm, age: 5, themes: ["Magic", "Pirates"] } };
    const s2 = withLanguage(s1, "bs");
    expect(s2.language).toBe("bs");
    expect(s2.lastForm.themes).toEqual([]);
    expect(s2.lastForm.age).toBe(5);
    expect(withLanguage(s1, "en")).toBe(s1);
  });
  it("Bosnian device voice ends in English when nothing close is installed", () => {
    expect(pickVoiceLanguage("bs", ["en-US", "de-DE"])).toBe("en-US");
  });
  it("theme picks follow the language, typed themes are dropped", () => {
    expect(translateThemes(["Magic", "Pirates", "Friendly dragons"], "en", "sv")).toEqual(["Magi", "Snälla drakar"]);
    expect(translateThemes(["Magi"], "sv", "bs")).toEqual(["Magija"]);
    expect(translateThemes(["Pirates"], "en", "en")).toEqual(["Pirates"]);
  });
  it("Bosnian strings are complete", () => {
    const keys = (o: object) => Object.keys(o).sort();
    expect(keys(STRINGS.bs)).toEqual(keys(STRINGS.en));
    expect(STRINGS.bs.chips).toHaveLength(STRINGS.en.chips.length);
  });
  it("Bosnian device voice falls back to Croatian, then Serbian", () => {
    expect(pickVoiceLanguage("bs", ["en-US", "hr-HR", "sr-RS"])).toBe("hr-HR");
    expect(pickVoiceLanguage("bs", ["en-US", "sr_RS"])).toBe("sr-RS");
    expect(pickVoiceLanguage("bs", ["bs-BA", "hr-HR"])).toBe("bs-BA");
    expect(pickVoiceLanguage("sv", ["en-US"])).toBe("sv-SE");
  });
  it("fades: bedtime is slower, reduce motion is short", () => {
    expect(fadeTimings(false, false).inContent).toBe(400);
    expect(fadeTimings(true, false).outContent).toBe(600);
    expect(fadeTimings(true, true).inContent).toBe(150);
  });
});
