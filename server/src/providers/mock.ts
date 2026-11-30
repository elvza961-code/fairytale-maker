import type { StoryModel } from "../generator.js";
import { CHILD_PLACEHOLDER, LENGTH_TARGETS, type Story, type StoryRequest } from "../story.js";

/** Deterministic offline story for development, UI work and tests (FM_MOCK=1). */
export class MockStoryModel implements StoryModel {
  async generate(req: StoryRequest): Promise<Story> {
    const target = Math.round((LENGTH_TARGETS[req.length].minWords + LENGTH_TARGETS[req.length].maxWords) / 2);
    const hero = req.heroCount >= 2 ? `${CHILD_PLACEHOLDER} ${req.language === "sv" ? "och" : "and"} {{CHILD2}}` : req.heroCount === 1 ? CHILD_PLACEHOLDER : (req.language === "sv" ? "en nyfiken liten vän" : "a curious little friend");
    const sentence =
      req.language === "sv"
        ? `Det var en gång, i ett land fullt av ${req.themes.join(" and ")}, där ${hero} gav sig ut på ett litet äventyr och lärde sig att vänlighet gör varje dag ljusare.`
        : `Once upon a time, in a land full of ${req.themes.join(" and ")}, ${hero} went on a gentle adventure and learned that kindness makes every day brighter.`;
    const perSentence = sentence.split(/\s+/).length;
    const sentences = Math.ceil(target / perSentence);
    const paragraphs: string[] = [];
    for (let i = 0; i < sentences; i += 4) {
      paragraphs.push(Array(Math.min(4, sentences - i)).fill(sentence).join(" "));
    }
    paragraphs.push(
      req.language === "sv" ? "Och så somnade alla, varma och glada. Snipp snapp snut, så var sagan slut." : "And so, snug and happy, everyone drifted off to sleep. The end.",
    );
    const t = req.themes.join(" and ").charAt(0).toUpperCase() + req.themes.join(" and ").slice(1);
    const part = req.previous ? ` (${req.language === "sv" ? "del" : "part"} ${req.previous.chapter + 1})` : "";
    return {
      title: (req.language === "sv" ? `Sagan om ${t}` : `The Little Tale of ${t}`) + part,
      paragraphs,
      summary:
        req.language === "sv"
          ? `${hero} gav sig ut på ett litet äventyr bland ${req.themes.join(" och ")} och kom hem glad och trygg.`
          : `${hero} went on a gentle adventure among ${req.themes.join(" and ")} and came home happy and safe.`,
    };
  }
}

