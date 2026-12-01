/**
 * The "own AI key" path (app/src/directAi.ts) writes stories on the phone with a copy of the
 * server's prompt and generator (app/src/storyCore.ts). This test keeps the copy identical:
 * same prompt text, same token budget, same parsing, same length and safety retries.
 * If it fails, change app/src/storyCore.ts to match server/src (or the other way round).
 */
import path from "node:path";
import { describe, expect, it } from "vitest";
import { APP_DIR, SERVER_DIR, hasServer } from "../src/sut";

describe.skipIf(!hasServer)("app/src/storyCore.ts matches the server", async () => {
  const core = await import(path.join(APP_DIR, "src/storyCore.ts"));
  const prompt = await import(path.join(SERVER_DIR, "src/prompt.ts"));
  const gen = await import(path.join(SERVER_DIR, "src/generator.ts"));
  const story = await import(path.join(SERVER_DIR, "src/story.ts"));

  const requests: any[] = [];
  for (const language of story.LANGUAGES)
    for (const length of Object.keys(story.LENGTH_TARGETS))
      for (const [age, heroCount, lessons, themes] of [
        [3, 1, [], ["Magic"]],
        [7, 2, ["kindness", "bravery"], ["Spaceships and space", "Dragons"]],
        [11, 0, ["honesty"], ["Pirates"]],
      ] as const)
        requests.push({ age, heroCount, lessons, themes, length, language });
  requests.push({ ...requests[1], previous: { title: "{{CHILD}} and the moon", summary: "They found the moon's lost button." } });

  it("same system instruction", () => expect(core.SYSTEM_INSTRUCTION).toBe(prompt.SYSTEM_INSTRUCTION));
  it("same length targets", () => expect(core.LENGTH_TARGETS).toEqual(story.LENGTH_TARGETS));
  it.each(requests.map((r, i) => [i, r]))("same user prompt and token budget (request %i)", (_i, r) => {
    expect(core.buildUserPrompt(r)).toBe(prompt.buildUserPrompt(r));
    expect(core.buildUserPrompt(r, 450)).toBe(prompt.buildUserPrompt(r, 450));
    expect(core.maxOutputTokens(r)).toBe(prompt.maxOutputTokens(r));
  });

  const texts = [
    JSON.stringify({ title: "T", paragraphs: ["a b c", "d e"], summary: "s" }),
    "```json\n" + JSON.stringify({ title: "T", paragraphs: ["x"] }) + "\n```",
    "not json",
    JSON.stringify({ title: "", paragraphs: [] }),
    JSON.stringify({ title: "T", paragraphs: "one" }),
  ];
  it.each(texts.map((t, i) => [i, t]))("same parsing (sample %i)", (_i, t) => {
    const run = (f: (t: string) => unknown) => {
      try {
        return { ok: f(t) };
      } catch (e: any) {
        return { error: e?.reason ?? e?.name };
      }
    };
    expect(run(core.parseStory)).toEqual(run(gen.parseStory));
  });

  // A scripted model: the same replies go to both generators; both must call it the same way and agree.
  const words = (n: number) => Array.from({ length: n }, (_, i) => `word${i % 7}`).join(" ");
  const scripts: [string, any[]][] = [
    ["right length first time", [{ title: "{{CHILD}}", paragraphs: [words(900)] }]],
    ["too short, then right", [{ title: "A", paragraphs: [words(200)] }, { title: "B", paragraphs: [words(1000)] }]],
    ["too short twice", [{ title: "A", paragraphs: [words(200)] }, { title: "B", paragraphs: [words(300)] }]],
    ["unsafe output", [{ title: "A", paragraphs: [words(900) + " kill"] }, { title: "B", paragraphs: [words(900)] }]],
  ];
  it.each(scripts)("same generation and retries: %s", async (_name, replies) => {
    const run = async (generateStory: any) => {
      const calls: (number | undefined)[] = [];
      let i = 0;
      const model = { generate: async (_r: unknown, prev?: number) => (calls.push(prev), structuredClone(replies[Math.min(i++, replies.length - 1)])) };
      try {
        return { calls, ok: await generateStory(model, requests[0]) };
      } catch (e: any) {
        return { calls, error: e?.reason ?? e?.name };
      }
    };
    expect(await run(core.generateStory)).toEqual(await run(gen.generateStory));
  });
});
