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
async function demoStory(req: { age: number; themes: string[]; length: StoryLength; language: Language; heroCount: number; previous?: PreviousPart }): Promise<StoryResult> {
  await new Promise((r) => setTimeout(r, 1500));
  if (!req.themes.every((t) => checkTheme(t).ok)) throw new ApiError("unsafe");
  const body = { ...req, theme: req.themes.join(req.language === "sv" ? " och " : " and ") };
  const target = { short: 1000, medium: 1800, long: 3200 }[body.length];
  const hero = body.heroCount >= 2 ? `{{CHILD}} ${req.language === "sv" ? "och" : "and"} {{CHILD2}}` : body.heroCount === 1 ? "{{CHILD}}" : body.language === "sv" ? "en nyfiken liten vän" : "a curious little friend";
  const sv = body.language === "sv";
  const lines = sv
    ? [
        `Det var en gång, i ett land fullt av ${body.theme.toLowerCase()}, där ${hero} bodde i ett litet hus med ett rött tak.`,
        `Varje morgon tittade ${hero} ut genom fönstret och undrade vilket äventyr dagen skulle bjuda på.`,
        `En dag hördes ett litet ljud bakom kullen, och ${hero} gick försiktigt dit för att se.`,
        `Där satt någon som behövde hjälp, och ${hero} visste precis vad som skulle göras.`,
        `Tillsammans löste de problemet, steg för steg, med tålamod och ett stort leende.`,
      ]
    : [
        `Once upon a time, in a land full of ${body.theme.toLowerCase()}, ${hero} lived in a little house with a bright red roof.`,
        `Every morning ${hero} looked out of the window and wondered what the day might bring.`,
        `One day a small sound came from behind the hill, so ${hero} tiptoed over to see.`,
        `There sat someone who needed a helping hand, and ${hero} knew just what to do.`,
        `Together they fixed the problem, one step at a time, with patience and a big smile.`,
      ];
  const paragraphs: string[] = [];
  let words = 0;
  for (let i = 0; words < target; i++) {
    const para = [0, 1, 2, 3, 4].map((k) => lines[(i + k) % lines.length]).join(" ");
    paragraphs.push(para);
    words += para.split(/\s+/).length;
  }
  paragraphs.push(sv ? "Och så somnade alla, varma och glada. Snipp snapp snut, så var sagan slut." : "And so, snug and happy, everyone drifted off to sleep. The end.");
  const t = body.theme.charAt(0).toUpperCase() + body.theme.slice(1);
  const base = sv ? `Sagan om ${t}` : `The Little Tale of ${t}`;
  const part = req.previous ? (sv ? ` (del ${req.previous.chapter + 1})` : ` (part ${req.previous.chapter + 1})`) : "";
  const summary = sv ? `${hero} hjälper någon i ett land fullt av ${body.theme.toLowerCase()}.` : `${hero} helps someone in a land full of ${body.theme.toLowerCase()}.`;
  return { title: base + part, paragraphs, wordCount: words + 12, summary };
}
