import { checkTheme } from "./safety";
import type { Language, Lesson, StoryLength } from "./story";

import { Platform } from "react-native";

/**
 * Story server address. The AI keys live only on that server.
 * Order: the address saved in Settings, then EXPO_PUBLIC_API_URL from the build,
 * then (website only) the site's own origin. With none, or in a demo build,
 * the app writes sample stories on the device.
 */
const BUILD_URL = (process.env.EXPO_PUBLIC_API_URL || "").trim();
const FORCE_DEMO = process.env.EXPO_PUBLIC_DEMO === "1";
let base = "";

export function setServerUrl(saved: string | undefined) {
  const web = Platform.OS === "web" && typeof window !== "undefined" ? window.location.origin : "";
  base = (saved?.trim() || BUILD_URL || web).replace(/\/+$/, "");
}
setServerUrl(undefined);

export function isDemo(): boolean {
  return FORCE_DEMO || !base;
}

/** Turns a server path such as /api/tts/abc.mp3 into a full URL. */
export function apiUrl(path: string): string {
  return /^https?:/.test(path) ? path : `${base}${path}`;
}

/** What the server offers: the soothing cloud voice and story pictures. */
export async function serverFeatures(): Promise<{ tts: boolean; images: boolean }> {
  if (isDemo()) return { tts: false, images: false };
  try {
    const res = await fetch(apiUrl("/api/health"));
    if (!res.ok) return { tts: false, images: false };
    const h = await res.json();
    return { tts: !!h.tts, images: !!h.images };
  } catch {
    return { tts: false, images: false };
  }
}

/** Asks the server whether the soothing cloud voice is available. */
export async function serverHasVoice(): Promise<boolean> {
  return (await serverFeatures()).tts;
}

/**
 * Asks for one gentle picture for a story. Sends only the name-free title
 * (with {{CHILD}} placeholders), the model's summary and the themes.
 * Returns an absolute URL, or null when pictures are off or it failed.
 */
export async function requestImage(input: { title: string; summary?: string; themes: string[]; language: Language }): Promise<string | null> {
  if (isDemo()) return null;
  try {
    const res = await fetch(apiUrl("/api/image"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...input, summary: input.summary?.slice(0, 1500) }),
    });
    if (!res.ok) return null;
    return apiUrl(((await res.json()) as { url: string }).url);
  } catch {
    return null;
  }
}

export async function requestTts(text: string, language: Language): Promise<string> {
  const res = await fetch(apiUrl("/api/tts"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text: text.slice(0, 4000), language }),
  });
  if (!res.ok) throw new ApiError(res.status === 429 ? "rate_limited" : "failed");
  return ((await res.json()) as { url: string }).url;
}

export interface StoryResult {
  title: string;
  paragraphs: string[];
  wordCount: number;
  summary?: string;
}

/** The part before, for "Continue the story". Name-free (placeholders only). */
export interface PreviousPart {
  title: string;
  summary: string;
  chapter: number;
}

export type ApiErrorKind = "offline" | "unsafe" | "rate_limited" | "invalid" | "failed";

export class ApiError extends Error {
  constructor(public kind: ApiErrorKind) {
    super(kind);
  }
}

export async function requestStory(
  body: { age: number; themes: string[]; length: StoryLength; language: Language; heroCount: number; lessons: Lesson[]; previous?: PreviousPart },
  signal?: AbortSignal,
  timeoutMs = 90_000,
): Promise<StoryResult> {
  if (isDemo()) return demoStory(body);
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  signal?.addEventListener("abort", () => ctrl.abort());
  let res: Response;
  try {
    res = await fetch(apiUrl("/api/story"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: ctrl.signal,
    });
  } catch {
    throw new ApiError(signal?.aborted ? "failed" : "offline");
  } finally {
    clearTimeout(timer);
  }
  if (res.ok) return (await res.json()) as StoryResult;
  if (res.status === 422) throw new ApiError("unsafe");
  if (res.status === 429) throw new ApiError("rate_limited");
  if (res.status === 400) throw new ApiError("invalid");
  throw new ApiError("failed");
}

export async function reportStory(r: { reason: string; title: string; paragraphs: string[]; language: Language }) {
  try {
    if (isDemo()) return;
    await fetch(apiUrl("/api/report"), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(r) });
  } catch {
    // Best effort; the user still sees a thank-you.
  }
}

/**
 * Demo build (EXPO_PUBLIC_DEMO=1): writes a sample story on the device with no
 * server, for previews where no API is reachable. Never used in real builds.
 */
const DEMO: Record<Language, {
  and: string; friend: string; end: string;
  title: (t: string) => string; part: (n: number) => string; summary: (h: string, t: string) => string;
  lines: (h: string, t: string) => string[];
}> = {
  en: {
    and: "and", friend: "a curious little friend", end: "And so, snug and happy, everyone drifted off to sleep. The end.",
    title: (t) => `The Little Tale of ${t}`, part: (n) => ` (part ${n})`, summary: (h, t) => `${h} helps someone in a land full of ${t}.`,
    lines: (h, t) => [
      `Once upon a time, in a land full of ${t}, ${h} lived in a little house with a bright red roof.`,
      `Every morning ${h} looked out of the window and wondered what the day might bring.`,
      `One day a small sound came from behind the hill, so ${h} tiptoed over to see.`,
      `There sat someone who needed a helping hand, and ${h} knew just what to do.`,
      `Together they fixed the problem, one step at a time, with patience and a big smile.`,
    ],
  },
  sv: {
    and: "och", friend: "en nyfiken liten vän", end: "Och så somnade alla, varma och glada. Snipp snapp snut, så var sagan slut.",
    title: (t) => `Sagan om ${t}`, part: (n) => ` (del ${n})`, summary: (h, t) => `${h} hjälper någon i ett land fullt av ${t}.`,
    lines: (h, t) => [
      `Det var en gång, i ett land fullt av ${t}, där ${h} bodde i ett litet hus med ett rött tak.`,
      `Varje morgon tittade ${h} ut genom fönstret och undrade vilket äventyr dagen skulle bjuda på.`,
      `En dag hördes ett litet ljud bakom kullen, och ${h} gick försiktigt dit för att se.`,
      `Där satt någon som behövde hjälp, och ${h} visste precis vad som skulle göras.`,
      `Tillsammans löste de problemet, steg för steg, med tålamod och ett stort leende.`,
    ],
  },
  bs: {
    and: "i", friend: "jedan znatiželjni mali prijatelj", end: "I tako su svi, topli i sretni, utonuli u san. Kraj.",
    title: (t) => `Mala priča o temi: ${t}`, part: (n) => ` (${n}. dio)`, summary: (h, t) => `${h} pomaže nekome u zemlji punoj tema: ${t}.`,
    lines: (h, t) => [
      `Bio jednom jedan kraj pun tema: ${t}, i tamo je ${h} živio u maloj kući s crvenim krovom.`,
      `Svakog jutra ${h} je gledao kroz prozor i pitao se kakvu će avanturu dan donijeti.`,
      `Jednog dana iza brežuljka se začuo tihi zvuk, pa je ${h} polako otišao da vidi.`,
      `Tamo je sjedio neko kome je trebala pomoć, a ${h} je tačno znao šta treba uraditi.`,
      `Zajedno su riješili problem, korak po korak, sa strpljenjem i velikim osmijehom.`,
    ],
  },
};

async function demoStory(req: { age: number; themes: string[]; length: StoryLength; language: Language; heroCount: number; previous?: PreviousPart }): Promise<StoryResult> {
  await new Promise((r) => setTimeout(r, 1500));
  if (!req.themes.every((t) => checkTheme(t).ok)) throw new ApiError("unsafe");
  const d = DEMO[req.language] ?? DEMO.en;
  const theme = req.themes.join(` ${d.and} `);
  const target = { short: 1000, medium: 1800, long: 3200 }[req.length];
  const hero = req.heroCount >= 2 ? `{{CHILD}} ${d.and} {{CHILD2}}` : req.heroCount === 1 ? "{{CHILD}}" : d.friend;
  const lines = d.lines(hero, theme.toLowerCase());
  const paragraphs: string[] = [];
  let words = 0;
  for (let i = 0; words < target; i++) {
    const para = [0, 1, 2, 3, 4].map((k) => lines[(i + k) % lines.length]).join(" ");
    paragraphs.push(para);
    words += para.split(/\s+/).length;
  }
  paragraphs.push(d.end);
  const t = theme.charAt(0).toUpperCase() + theme.slice(1);
  const part = req.previous ? d.part(req.previous.chapter + 1) : "";
  return { title: d.title(t) + part, paragraphs, wordCount: words + 12, summary: d.summary(hero, theme.toLowerCase()) };
}
