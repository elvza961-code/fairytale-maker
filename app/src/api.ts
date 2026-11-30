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

/** Asks the server whether the soothing cloud voice is available. */
export async function serverHasVoice(): Promise<boolean> {
  if (isDemo()) return false;
  try {
    const res = await fetch(apiUrl("/api/health"));
    return res.ok && !!(await res.json()).tts;
  } catch {
    return false;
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
}

export type ApiErrorKind = "offline" | "unsafe" | "rate_limited" | "invalid" | "failed";

export class ApiError extends Error {
  constructor(public kind: ApiErrorKind) {
    super(kind);
  }
}

export async function requestStory(
  body: { age: number; themes: string[]; length: StoryLength; language: Language; namedHero: boolean; lessons: Lesson[] },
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
async function demoStory(req: { age: number; themes: string[]; length: StoryLength; language: Language; namedHero: boolean }): Promise<StoryResult> {
  await new Promise((r) => setTimeout(r, 1500));
  if (!req.themes.every((t) => checkTheme(t).ok)) throw new ApiError("unsafe");
  const body = { ...req, theme: req.themes.join(req.language === "sv" ? " och " : " and ") };
  const target = { short: 1000, medium: 1800, long: 3200 }[body.length];
  const hero = body.namedHero ? "{{CHILD}}" : body.language === "sv" ? "en nyfiken liten vän" : "a curious little friend";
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
  return { title: sv ? `Sagan om ${t}` : `The Little Tale of ${t}`, paragraphs, wordCount: words + 12 };
}
