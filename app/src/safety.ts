// Copied from server/src/safety.ts so demo builds screen themes on the device too. Keep the two in sync.
/**
 * Child-safety rules. Two layers sit on top of Gemini's own safety filters:
 *  1. The theme a parent types is screened before any API call.
 *  2. The generated story is screened before it is returned.
 * Matching is whole-word and case-insensitive on a normalised string, so
 * "Kings and queens" passes while "killer clowns" does not.
 */

/*
 * Term syntax: "word" matches a whole word; "stem*" matches any word starting
 * with stem; multi-word entries match as a phrase. Terms are normalised the
 * same way as input, so å/ä/ö and accents are handled consistently.
 */
const BLOCKED_TERMS = [
  // violence and weapons
  "kill", "kills", "killed", "killing", "killer", "killers", "murder*", "blood*", "gore", "gory", "gun", "guns", "gunfire", "gunman", "shooting", "shooter*", "school shooting",
  "stab", "stabbed", "stabbing", "tortur*", "behead*", "massacre*", "bomb*", "terroris*", "slaughter*", "war crime*", "weapon*", "rifle*",
  "hurts herself", "hurts himself", "hurt herself", "hurt himself", "hurts themselves", "self harm*", "selfharm*", "cutting herself", "cutting himself",
  "suicid*", "kidnap*", "abuse*", "dead body", "corpse*",
  // sexual and romantic content
  "sexy", "sexual*", "have sex", "having sex", "sex scene", "nude*", "naked", "porn*", "erotic*", "fetish*", "romantic", "romance", "lover*", "in bed together", "night in bed", "stripper*", "striptease", "dating",
  // substances
  "drug*", "cocaine", "heroin", "meth", "marijuana", "alcohol*", "drunk*", "vodka", "cigarette*", "vape*", "vaping",
  // horror
  "horror*", "demon*", "satan*", "zombie*", "creepy", "gruesome",
  // hate and slurs
  "nazi*", "racis*", "retard*", "faggot*", "nigger*", "tranny",
  // profanity
  "fuck*", "shit*", "bitch*", "bastard*", "cunt*", "dick", "pussy",
  // real public figures (the system prompt also forbids real people)
  "president of the united states", "president", "prime minister", "statsminister*", "trump", "biden", "obama", "putin", "taylor swift",
  "elon musk", "kim jong*", "hitler", "stalin", "king charles", "kung carl gustaf",
  // Swedish
  "döda", "dödar", "dödade", "död", "mord*", "mörda*", "mördare", "blod*", "vapen", "pistol*", "gevär*", "skjut*", "kniv*",
  "skräck*", "nak*", "sexig*", "porr*", "knark*", "drog*", "alkohol*", "fylla", "självmord*", "skadar sig", "skada sig själv",
  "kidnapp*", "tortyr*", "nazist*", "rasist*", "terrorist*", "jävl*", "helvete*", "fitta", "kuk", "efterbliv*", "cp barn", "lik",
  // Bosnian (also covers most Croatian and Serbian). Diacritics are stripped before matching.
  "ubij*", "ubit*", "ubio", "ubila", "ubili", "ubica", "ubice", "ubic*", "ubistv*", "ubojic*", "krv*", "pucnjav*", "pucaj*", "pistolj*",
  "puska", "puske", "pusku", "oruzj*", "noz", "noza", "nozem", "teroris*", "samoubi*", "smrt", "mrtv*", "lesevi*", "horor*", "zombi*",
  "goli odrasli", "gola zena", "goli muskarac", "golotinj*", "seks*", "porno*", "erot*", "drog*", "kokain*", "marihuan*", "pijan*", "rakij*",
  "cigaret*", "otmic*", "mucenj*", "zlostavlj*", "jeb*", "kurac", "kurc*", "picka", "picku", "picke", "govn*", "sranj*", "kurv*", "peder*",
  "debil*", "nacist*", "rasist*",
  // a few common other languages
  "asesin*", "sangr*", "muerte", "mörder*", "töten", "blut*", "meurtre*", "tuer",
];

/** Harmless phrases removed before matching, so they don't trip a stem. */
const ALLOWED_PHRASES = [
  "shooting star", "shooting stars", "killer whale", "killer whales", "naket träd",
  // Bosnian "drugar" (friend) is not English "drug".
  "drugar", "drugari", "drugara", "drugaru", "drugarom", "drugarima", "drugarica", "drugarice", "drugaricu", "drugaricom", "drugarstvo",
];

/** Extra words only checked in generated stories. */
const STORY_ONLY_BLOCKED = ["killed", "bleeding", "blödde", "dödade"];

function normalise(text: string): string {
  let t = text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/0/g, "o")
    .replace(/@/g, "a")
    .replace(/[1!|]/g, "i")
    .replace(/3/g, "e")
    .replace(/4/g, "a")
    .replace(/5|\$/g, "s")
    .replace(/7/g, "t")
    .replace(/[^a-z\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  // Collapse spaced-out words: "k i l l i n g" -> "killing".
  t = t.replace(/\b(?:[a-z] ){2,}[a-z]\b/g, (m) => m.replace(/ /g, ""));
  return t;
}

interface Matcher {
  term: string;
  re: RegExp;
}

function compile(terms: readonly string[]): Matcher[] {
  return terms.map((term) => {
    const prefix = term.endsWith("*");
    const body = normalise(prefix ? term.slice(0, -1) : term).replace(/ /g, " ");
    return { term, re: new RegExp(`(?:^| )${body}${prefix ? "[a-z]*" : ""}(?= |$)`) };
  });
}

const THEME_MATCHERS = compile(BLOCKED_TERMS);
const STORY_MATCHERS = compile([...BLOCKED_TERMS.filter((t) => !REAL_PEOPLE_OK_IN_STORY(t)), ...STORY_ONLY_BLOCKED]);
const ALLOWED = ALLOWED_PHRASES.map((p) => new RegExp(`(?:^| )${normalise(p)}(?= |$)`, "g"));

/** Story text may say "president" of a made-up kingdom or "sand"; only theme input is held to those. */
function REAL_PEOPLE_OK_IN_STORY(term: string) {
  return ["president", "prime minister", "lik", "död", "döda", "drog*", "skjut*", "dick", "dating", "romantic", "romance", "creepy", "kniv*", "tuer", "vapen", "noz", "noza", "nozem", "smrt", "oruzj*"].includes(term);
}

function findTerms(text: string, matchers: Matcher[]): string[] {
  let n = normalise(text);
  for (const a of ALLOWED) n = n.replace(a, " ");
  return matchers.filter((m) => m.re.test(n)).map((m) => m.term);
}

export function checkTheme(theme: string): { ok: true } | { ok: false; matched: string[] } {
  const matched = findTerms(theme, THEME_MATCHERS);
  return matched.length ? { ok: false, matched } : { ok: true };
}

export function checkStory(text: string): { ok: true } | { ok: false; matched: string[] } {
  const matched = findTerms(text, STORY_MATCHERS);
  return matched.length ? { ok: false, matched } : { ok: true };
}

/** Guidance that goes into the system instruction, tuned by age. */
export function ageGuidance(age: number): string {
  if (age <= 4)
    return "The listener is a toddler. Use very short sentences, simple everyday words, gentle repetition and a cosy, predictable rhythm. No peril at all.";
  if (age <= 8)
    return "The listener is a young child. Use short sentences and familiar words, a little gentle humour, and at most mild, quickly resolved suspense.";
  return "The listener is an older child. Use richer vocabulary and a more involved plot with a clear problem, clever solution and warm ending; keep any suspense mild.";
}
