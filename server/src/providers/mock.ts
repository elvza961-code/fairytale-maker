import type { StoryModel } from "../generator.js";
import { CHILD_PLACEHOLDER, LENGTH_TARGETS, type Language, type Story, type StoryRequest } from "../story.js";

const T: Record<Language, {
  and: string; friend: string; end: string; part: string;
  sentence: (themes: string, hero: string) => string; title: (t: string) => string; summary: (hero: string, themes: string) => string;
}> = {
  en: {
    and: "and", friend: "a curious little friend", part: "part",
    end: "And so, snug and happy, everyone drifted off to sleep. The end.",
    sentence: (th, h) => `Once upon a time, in a land full of ${th}, ${h} went on a gentle adventure and learned that kindness makes every day brighter.`,
    title: (t) => `The Little Tale of ${t}`,
    summary: (h, th) => `${h} went on a gentle adventure among ${th} and came home happy and safe.`,
  },
  sv: {
    and: "och", friend: "en nyfiken liten vän", part: "del",
    end: "Och så somnade alla, varma och glada. Snipp snapp snut, så var sagan slut.",
    sentence: (th, h) => `Det var en gång, i ett land fullt av ${th}, där ${h} gav sig ut på ett litet äventyr och lärde sig att vänlighet gör varje dag ljusare.`,
    title: (t) => `Sagan om ${t}`,
    summary: (h, th) => `${h} gav sig ut på ett litet äventyr bland ${th} och kom hem glad och trygg.`,
  },
  bs: {
    and: "i", friend: "jedan znatiželjni mali prijatelj", part: "dio",
    end: "I tako su svi, topli i sretni, utonuli u san. Kraj.",
    sentence: (th, h) => `Bio jednom jedan kraj pun tema: ${th}, a ${h} je krenuo u malu avanturu i naučio da dobrota svaki dan čini ljepšim.`,
    title: (t) => `Mala priča: ${t}`,
    summary: (h, th) => `${h} je krenuo u malu avanturu (${th}) i vratio se kući sretan i siguran.`,
  },
};

/** Deterministic offline story for development, UI work and tests (FM_MOCK=1). */
export class MockStoryModel implements StoryModel {
  async generate(req: StoryRequest): Promise<Story> {
    const L = T[req.language] ?? T.en;
    const target = Math.round((LENGTH_TARGETS[req.length].minWords + LENGTH_TARGETS[req.length].maxWords) / 2);
    const hero = req.heroCount >= 2 ? `${CHILD_PLACEHOLDER} ${L.and} {{CHILD2}}` : req.heroCount === 1 ? CHILD_PLACEHOLDER : L.friend;
    // Themes are joined with "and" in the sentence (as before) and with the local word in the summary.
    const sentence = L.sentence(req.themes.join(" and "), hero);
    const perSentence = sentence.split(/\s+/).length;
    const sentences = Math.ceil(target / perSentence);
    const paragraphs: string[] = [];
    for (let i = 0; i < sentences; i += 4) {
      paragraphs.push(Array(Math.min(4, sentences - i)).fill(sentence).join(" "));
    }
    paragraphs.push(L.end);
    const t = req.themes.join(" and ").charAt(0).toUpperCase() + req.themes.join(" and ").slice(1);
    const part = req.previous ? ` (${L.part} ${req.previous.chapter + 1})` : "";
    return { title: L.title(t) + part, paragraphs, summary: L.summary(hero, req.themes.join(` ${L.and} `)) };
  }
}
