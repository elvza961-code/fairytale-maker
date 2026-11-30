import { cleanForSpeech, splitSentences } from "./readAloud";
import { CHILD2_PLACEHOLDER, CHILD_PLACEHOLDER, nameMap, personalise, type Language } from "./story";

export interface ReadingUnit {
  text: string;
  /** "cloud" text goes to the server voice and never contains a name; "device" is spoken on the phone. */
  voice: "cloud" | "device";
  /** Paragraph this unit belongs to; -1 is the title. */
  para: number;
}

const PLACEHOLDER = /(\{\{CHILD2?\}\})/;

/**
 * The single source of reading units for the storyteller (PM decision: no name
 * ever reaches /api/tts).
 *
 * cloud = false: personalised sentences, all on the device voice.
 * cloud = true: whole paragraphs on the cloud voice, split at {{CHILD}}/{{CHILD2}};
 * each real name becomes its own short device-voice unit. When no name was given,
 * the generic hero ("the little one") is not personal, so it stays in the cloud text.
 */
export function buildReadingUnits(
  story: { title: string; paragraphs: string[]; language: Language },
  childNames: string | string[],
  cloud: boolean,
): ReadingUnit[] {
  const list = (Array.isArray(childNames) ? childNames : [childNames]).map((n) => (n ?? "").trim());
  const lang = story.language;
  const parts = [story.title, ...story.paragraphs];
  if (!cloud) {
    return parts.flatMap((raw, i) => {
      const text = personalise(raw, list, lang);
      const pieces = i === 0 ? [text] : splitSentences(text);
      return pieces.map((t) => ({ text: cleanForSpeech(t), voice: "device" as const, para: i - 1 })).filter((u) => u.text);
    });
  }
  const names = nameMap(list, lang);
  const given: Record<string, boolean> = { [CHILD_PLACEHOLDER]: !!list[0], [CHILD2_PLACEHOLDER]: !!list[1] };
  const out: ReadingUnit[] = [];
  parts.forEach((raw, i) => {
    // Generic heroes are inlined; real names are split out.
    const text = raw.replace(/\{\{CHILD2?\}\}/g, (m) => (given[m] ? m : names[m]));
    let buf = "";
    let lastName: ReadingUnit | null = null;
    const flush = () => {
      const t = cleanForSpeech(buf);
      // ReadAloud drops empty units, so never emit one (indexes must stay aligned).
      if (t && /[\p{L}\p{N}]/u.test(t)) out.push({ text: t, voice: "cloud", para: i - 1 });
      else if (t && lastName) lastName.text += t;
      buf = "";
    };
    for (const seg of text.split(PLACEHOLDER)) {
      if (seg in names && given[seg]) {
        flush();
        lastName = { text: names[seg], voice: "device", para: i - 1 };
        out.push(lastName);
      } else {
        // Punctuation right after a name ("Astrid!") belongs with the name.
        const lead = lastName && buf === "" ? /^[^\p{L}\p{N}\s]+/u.exec(seg)?.[0] : undefined;
        if (lead && lastName) {
          lastName.text += lead;
          buf += seg.slice(lead.length);
        } else buf += seg;
        if (/[\p{L}\p{N}]/u.test(buf)) lastName = null;
      }
    }
    flush();
  });
  return out;
}

/** Text the cloud voice will be asked for (used to match saved offline audio). */
export function cloudTexts(units: ReadingUnit[]): string[] {
  return units.filter((u) => u.voice === "cloud").map((u) => u.text);
}
