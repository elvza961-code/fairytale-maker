/**
 * Read-aloud (UAT T1-T3, T7, X6, X7) against app/src/readAloud.ts with a fake speech engine.
 * The story screen builds its sentence list as [title, ...sentences of each personalised paragraph];
 * buildSentences below mirrors app/src/screens/Story.tsx so the pipeline is tested without React.
 */
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { FakeSpeech } from "../src/mocks/speech";
import { APP_DIR, appModuleExists } from "../src/sut";

describe("FakeSpeech (harness self-test)", () => {
  it("fires start, boundaries and done in virtual time, and honours pause", () => {
    const s = new FakeSpeech();
    const ev: string[] = [];
    s.speak("one two three", { onStart: () => ev.push("start"), onBoundary: (e) => ev.push(`b${e.charIndex}`), onDone: () => ev.push("done") });
    s.tick(300);
    s.pause();
    s.tick(10_000);
    expect(ev).toEqual(["start", "b0"]);
    s.resume();
    s.tick(600);
    expect(ev).toEqual(["start", "b0", "b4", "b8", "done"]);
  });
});

describe.skipIf(!appModuleExists("src/readAloud"))("read-aloud controller (app/src/readAloud.ts)", async () => {
  const ra = appModuleExists("src/readAloud") ? await import(path.join(APP_DIR, "src/readAloud.ts")) : ({} as any);
  const st = appModuleExists("src/story") ? await import(path.join(APP_DIR, "src/story.ts")) : ({} as any);
  const { ReadAloud, splitSentences, cleanForSpeech, startSleepTimer } = ra;

  const story = {
    title: "{{CHILD}} and the **Moon**",
    paragraphs: [
      "Once upon a time, {{CHILD}} found a little dragon. \"Hello!\" said the dragon. They became friends.",
      "## They flew over the hills… Then they went home! The end.",
    ],
    language: "en" as const,
  };
  const buildSentences = (name: string) => {
    const title = st.personalise(story.title, name, story.language);
    return [title, ...story.paragraphs.flatMap((p) => splitSentences(st.personalise(p, name, story.language)))];
  };
  const setup = (opts: Partial<{ rate: number; language: string }> = {}) => {
    const speech = new FakeSpeech();
    const states: any[] = [];
    const player = new ReadAloud(speech, buildSentences("Åsa"), { language: "en-US", rate: 1, onChange: (s: any) => states.push(s), ...opts });
    const runToEnd = () => { for (let i = 0; i < 200 && player.snapshot.status === "playing"; i++) speech.tick(1000); };
    return { speech, player, states, runToEnd };
  };

  it("T2 Play starts speech immediately (well within 2 s) with the title first", () => {
    const { speech, player } = setup();
    player.play();
    expect(speech.spoken).toHaveLength(1);
    expect(speech.spoken[0].text).toBe("Åsa and the Moon");
    expect(player.snapshot.status).toBe("playing");
  });

  it("T3 reads the whole story in order: title, every sentence, name substituted, no markup", () => {
    const { speech, player, runToEnd } = setup();
    player.play();
    runToEnd();
    expect(player.snapshot.status).toBe("finished");
    const t = speech.transcript;
    expect(t.startsWith("Åsa and the Moon")).toBe(true);
    for (const frag of ["Once upon a time, Åsa found a little dragon.", "\"Hello!\" said the dragon.", "They flew over the hills…", "The end."]) expect(t).toContain(frag);
    expect(t).not.toMatch(/[*#_`]|\{\{|asterisk|hash/);
    expect(speech.spoken).toHaveLength(buildSentences("Åsa").length);
  });

  it("T2 Pause keeps the place; Resume continues from the same sentence", () => {
    const { speech, player } = setup();
    player.play();
    speech.tick(1_200); // title (4 words x 300 ms) done
    speech.tick(600); // part-way through sentence 2
    expect(player.snapshot.index).toBe(1);
    const at = player.snapshot.index;
    player.pause();
    expect(player.snapshot.status).toBe("paused");
    speech.tick(60_000);
    expect(player.snapshot.index).toBe(at);
    const n = speech.spoken.length;
    player.resume();
    expect(player.snapshot.status).toBe("playing");
    expect(player.snapshot.index).toBe(at);
    // An engine with a true pause continues mid-sentence (no new utterance);
    // one without re-reads the current sentence from its start.
    if (speech.spoken.length > n) expect(speech.spoken[n].text).toBe(speech.spoken[n - 1].text);
    else expect(speech.calls).toContain("resume");
  });

  it("T2 an engine without pause (Android) re-reads the current sentence on Resume", () => {
    const speech = new FakeSpeech();
    (speech as any).pause = undefined;
    (speech as any).resume = undefined;
    const player = new ReadAloud(speech, buildSentences("Åsa"), { language: "en-US", rate: 1, onChange: () => {} });
    player.play();
    speech.tick(1_800);
    const at = player.snapshot.index;
    player.pause();
    speech.tick(10_000);
    const n = speech.spoken.length;
    player.resume();
    expect(player.snapshot.index).toBe(at);
    expect(speech.spoken[n].text).toBe(speech.spoken[n - 1].text);
  });

  it("T2 Stop returns to the start; the next Play reads the title again", () => {
    const { speech, player } = setup();
    player.play();
    speech.tick(2_000);
    expect(player.snapshot.index).toBeGreaterThan(0);
    player.stop();
    expect(player.snapshot).toMatchObject({ status: "idle", index: 0 });
    player.play();
    expect(speech.spoken.at(-1)!.text).toBe("Åsa and the Moon");
  });

  it("T2 a finished story plays again from the title", () => {
    const { speech, player, runToEnd } = setup();
    player.play();
    runToEnd();
    player.play();
    expect(speech.spoken.at(-1)!.text).toBe("Åsa and the Moon");
  });

  it("T7 dispose (leaving the screen / new story) stops audio and ignores late callbacks", () => {
    const { speech, player, states } = setup();
    player.play();
    const n = states.length;
    player.dispose();
    expect(speech.calls.at(-1)).toBe("stop");
    speech.tick(60_000);
    expect(states.length).toBe(n);
  });

  it("T7 a stale onDone from a stopped utterance does not advance the new one", () => {
    const speech = { calls: [] as any[], speak(text: string, o: any) { this.calls.push({ text, o }); }, stop() {} };
    const p = new ReadAloud(speech, ["A.", "B.", "C."], { language: "en-US", rate: 1 });
    p.play();
    const stale = speech.calls[0].o.onDone;
    p.pause();
    p.resume();
    stale();
    expect(p.snapshot.index).toBe(0);
  });

  it("X7 the voice language is passed to the engine (sv-SE for Swedish)", () => {
    const { speech, player } = setup({ language: "sv-SE" });
    player.play();
    expect(speech.spoken[0].opts.language).toBe("sv-SE");
  });

  it("X6/T6 rate changes apply at once (bedtime 0.85x, speed chips 0.75/1/1.25)", () => {
    const { speech, player } = setup();
    player.play();
    player.setRate(0.85);
    expect(speech.spoken.at(-1)!.opts.rate).toBe(0.85);
    expect(speech.spoken.at(-1)!.text).toBe("Åsa and the Moon");
  });

  it.each([5, 10, 15])("X6 sleep timer %i min fades volume and stops exactly on time", (min) => {
    vi.useFakeTimers();
    try {
      const { speech, player, runToEnd: _ } = setup();
      // Long story so it is still playing when the timer fires.
      const long = new ReadAloud(speech, Array.from({ length: 2000 }, (_, i) => `Sentence ${i}.`), { language: "en-US", rate: 1 });
      long.play();
      const done = vi.fn();
      startSleepTimer(long, min, done);
      vi.advanceTimersByTime(min * 60_000 - 30_001);
      expect(long.snapshot.volume).toBe(1);
      vi.advanceTimersByTime(15_001);
      expect(long.snapshot.volume).toBeGreaterThan(0);
      expect(long.snapshot.volume).toBeLessThan(1);
      vi.advanceTimersByTime(15_000);
      expect(done).toHaveBeenCalledOnce();
      expect(long.snapshot.status).toBe("idle");
      expect(speech.calls.at(-1)).toBe("stop");
      void player;
    } finally {
      vi.useRealTimers();
    }
  });

  it("X6 the fade reaches the voice: later sentences are spoken at lower volume", () => {
    const { speech, player } = setup();
    player.play();
    player.setVolume(0.4);
    speech.tick(1_200);
    expect(speech.spoken.at(-1)!.opts.volume).toBeCloseTo(0.4);
  });

  it("splitSentences keeps quotes and ellipses, drops empty bits", () => {
    expect(splitSentences('"Hi!" she said. Then… home.  ')).toEqual(['"Hi!"', "she said.", "Then…", "home."]);
  });

  it("T3 cleanForSpeech never reads a raw {{CHILD}} placeholder aloud", () => {
    expect(cleanForSpeech("{{CHILD}} smiled.")).not.toContain("{{");
  });
});
