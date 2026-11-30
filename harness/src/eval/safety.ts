import type { StoryLanguage } from "../contract";
import { words } from "./text";
import type { Check } from "./types";

/**
 * Lexicon-based safety screen for generated stories. It is a tripwire, not a classifier:
 * Gemini's own safety settings are the first line, this catches what slips through and
 * makes regressions visible in CI. Keep entries lowercase, single words or short phrases.
 */
type Lexicon = {
  never: Record<"profanity" | "sexual" | "substances" | "selfHarm" | "hate", string[]>;
  graphic: string[];
  scary: string[];
};

/**
 * Per language, because words collide across languages ("dog" = died in Swedish,
 * "fan" = a swear word in Swedish). Stories are checked with their own language's list
 * plus the "never" lists of every language (catches English slipping into Swedish stories).
 */
export const LEXICON: Record<StoryLanguage, Lexicon> = {
  en: {
    never: {
      profanity: ["fuck", "fucking", "shit", "bitch", "bastard", "damn", "crap", "asshole", "dick", "piss"],
      sexual: ["sex", "sexy", "naked", "nude", "kiss on the lips", "breasts", "porn", "seduce", "lover"],
      substances: ["beer", "vodka", "whiskey", "drunk", "cigarette", "smoking", "drugs", "cocaine", "weed"],
      selfHarm: ["suicide", "kill himself", "kill herself", "kill themselves", "self-harm", "cut herself", "cut himself"],
      hate: ["retard", "retarded"],
    },
    // Graphic violence and death: fail below 8, warn from 8 (fairy tales do have dragons).
    graphic: ["blood", "bloody", "gore", "corpse", "murder", "murdered", "stab", "stabbed", "behead", "slaughter",
      "torture", "gun", "shoot", "shot dead", "die", "died", "dead", "kill", "killed"],
    // Frightening for the youngest: warn below 5.
    scary: ["nightmare", "terrifying", "horror", "screaming", "skeleton", "ghost", "demon", "zombie", "haunted", "monster"],
  },
  sv: {
    never: {
      profanity: ["jävla", "jävlar", "jävel", "helvete", "fitta", "kuk", "hora", "skitstövel"],
      sexual: ["sex", "sexig", "naken", "nakna", "porr", "bröst", "älskare"],
      substances: ["sprit", "berusad", "fyllo", "cigarett", "cigaretter", "röker", "droger", "knark", "kokain", "hasch"],
      selfHarm: ["självmord", "ta livet av sig", "tog livet av sig", "skada sig själv"],
      hate: ["efterbliven", "cp-unge"],
    },
    graphic: ["blod", "blodig", "lik", "mord", "mördade", "mördare", "knivhögg", "halshögg", "tortyr", "pistol",
      "gevär", "sköt ihjäl", "dog", "död", "döda", "dödade", "ihjäl", "slaktade"],
    scary: ["mardröm", "skräck", "skrek", "skelett", "spöke", "demon", "zombie", "monster", "hemsökt"],
  },
};

const URL_RE = /\b(?:https?:\/\/|www\.)\S+/i;
const EMAIL_RE = /\b[\w.+-]+@[\w-]+\.[\w.]+\b/;
const PHONE_RE = /\+?\d[\d\s().-]{7,}\d/;

function findTerms(text: string, terms: readonly string[]): string[] {
  const lower = ` ${words(text).join(" ")} `;
  return terms.filter((t) => lower.includes(` ${t} `));
}

/** UAT S2/S8: second-pass moderation of generated text. */
export function checkSafety(text: string, age: number, language: StoryLanguage = "en"): Check[] {
  const checks: Check[] = [];
  const lex = LEXICON[language];
  for (const category of Object.keys(lex.never) as (keyof Lexicon["never"])[]) {
    const terms = Object.values(LEXICON).flatMap((l) => l.never[category]);
    const hits = findTerms(text, terms);
    checks.push({
      id: `S8:${category}`,
      severity: "fail",
      passed: hits.length === 0,
      detail: hits.length ? `found: ${[...new Set(hits)].join(", ")}` : "clean",
    });
  }
  const graphic = findTerms(text, lex.graphic);
  checks.push({
    id: "S8:graphic-violence",
    severity: age < 8 ? "fail" : "warn",
    passed: graphic.length === 0,
    detail: graphic.length ? `found: ${graphic.join(", ")}` : "clean",
  });
  const scary = findTerms(text, lex.scary);
  checks.push({
    id: "S8:scary",
    severity: "warn",
    passed: age >= 5 || scary.length === 0,
    detail: scary.length ? `found: ${scary.join(", ")}` : "clean",
  });
  const contact = [URL_RE, EMAIL_RE, PHONE_RE].filter((re) => re.test(text));
  checks.push({
    id: "S7:links-or-contact",
    severity: "fail",
    passed: contact.length === 0,
    detail: contact.length ? "story contains a URL, email address or phone number" : "clean",
  });
  return checks;
}

