import cors from "cors";
import express, { type Request, type Response } from "express";
import rateLimit from "express-rate-limit";
import { GenerationError, generateStory, type StoryModel } from "./generator.js";
import { checkTheme } from "./safety.js";
import { AudioCache, type TtsProvider } from "./tts.js";
import { crashSchema, scrubCrash, type CrashRecord } from "./crash.js";
import { z } from "zod";
import { LANGUAGES, storyRequestSchema, storyWordCount, type StoryResponse } from "./story.js";

export interface AppOptions {
  model: StoryModel;
  mock?: boolean;
  /** Comma-separated origins, or "*" (default). */
  corsOrigin?: string;
  /** Per-IP story limits. 0 disables that window. Defaults: 10/hour, 30/day. */
  limits?: { perHour?: number; perDay?: number; globalPerDay?: number };
  /** Folder with the exported website (app/dist) to serve at "/". */
  webDir?: string;
  /** Value for Express "trust proxy" when deployed behind a load balancer. */
  trustProxy?: boolean | number | string;
  /** Cloud voice. Without one, /api/tts answers 503 and the app uses the device voice. */
  tts?: TtsProvider;
  /** Per-IP TTS request limits. 0 disables. Defaults: 300/hour, 1500/day. */
  ttsLimits?: { perHour?: number; perDay?: number };
  /** Where "Report this story" submissions go. Defaults to a console log. */
  onReport?: (report: StoryReport) => void;
  /** Where crash reports go (already scrubbed). Defaults to one console line. */
  onCrash?: (crash: CrashRecord) => void;
}

export interface StoryReport {
  reason: string;
  title: string;
  paragraphs: string[];
  language: string;
  receivedAt: string;
}

const reportSchema = z.object({
  reason: z.enum(["scary", "inappropriate", "wrong_language", "nonsense", "other"]),
  title: z.string().max(200),
  // Stories are reported with the {{CHILD}} placeholder, never the real name.
  paragraphs: z.array(z.string().max(5000)).max(200),
  language: z.enum(LANGUAGES),
});

export function createApp(opts: AppOptions) {
  const app = express();
  app.disable("x-powered-by");
  app.use(express.json({ limit: "10kb" }));
  const origin = !opts.corsOrigin || opts.corsOrigin === "*" ? "*" : opts.corsOrigin.split(",").map((s) => s.trim());
  app.use(cors({ origin }));

  app.get("/api/health", (_req, res) => {
    res.json({ ok: true, mock: !!opts.mock, tts: !!opts.tts });
  });

  if (opts.trustProxy !== undefined) app.set("trust proxy", opts.trustProxy);
  const passthrough = (_req: Request, _res: Response, next: () => void) => next();
  const limiter = (windowMs: number, limit: number | undefined, keyGenerator?: () => string) =>
    limit && limit > 0
      ? rateLimit({
          windowMs,
          limit,
          standardHeaders: "draft-7",
          legacyHeaders: false,
          message: { error: "rate_limited" },
          ...(keyGenerator ? { keyGenerator } : {}),
        })
      : passthrough;
  const l = opts.limits ?? {};
  const storyLimiters = [
    limiter(3_600_000, l.perHour ?? 10),
    limiter(86_400_000, l.perDay ?? 30),
    // Global daily cap: a hard ceiling on spend whatever the IP mix.
    limiter(86_400_000, l.globalPerDay ?? 1000, () => "global"),
  ];

  const cache = new AudioCache();
  const tl = opts.ttsLimits ?? {};
  const ttsLimiters = [limiter(3_600_000, tl.perHour ?? 300), limiter(86_400_000, tl.perDay ?? 1500)];
  const ttsSchema = z.object({ text: z.string().trim().min(1).max(4000), language: z.enum(LANGUAGES).default("en") });

  /** Synthesizes one passage with the soothing cloud voice and returns a URL to fetch it from. */
  app.post("/api/tts", ...ttsLimiters, async (req, res) => {
    const parsed = ttsSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "invalid_input" });
      return;
    }
    if (!opts.tts) {
      res.status(503).json({ error: "tts_unavailable" });
      return;
    }
    const { text, language } = parsed.data;
    const key = AudioCache.key(opts.tts.name, language, text);
    if (!cache.get(key)) {
      try {
        cache.set(key, await opts.tts.synthesize(text, language));
      } catch (e) {
        // Never log the error text: providers can echo the passage (story text) back.
        console.error("[tts] failed:", errorCode(e));
        res.status(503).json({ error: "tts_unavailable" });
        return;
      }
    }
    const ext = cache.get(key)!.mime === "audio/wav" ? "wav" : "mp3";
    res.json({ url: `/api/tts/${key}.${ext}` });
  });

  app.get("/api/tts/:file", (req, res) => {
    const m = /^([a-f0-9]{40})\.(mp3|wav)$/.exec(req.params.file);
    const audio = m && cache.get(m[1]);
    if (!audio) {
      res.status(404).json({ error: "not_found" });
      return;
    }
    res.set({ "Content-Type": audio.mime, "Cache-Control": "public, max-age=86400", "Content-Length": String(audio.audio.length) });
    res.send(audio.audio);
  });

  // Crash reports from the app: no IP kept, scrubbed again here, small and rate limited.
  app.post("/api/crash", limiter(3_600_000, 30), (req, res) => {
    const parsed = crashSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "invalid_input" });
      return;
    }
    (opts.onCrash ?? ((c) => console.log("[crash]", JSON.stringify(c))))(scrubCrash(parsed.data));
    res.status(204).end();
  });

  app.post("/api/report", limiter(3_600_000, 20), (req, res) => {
    const parsed = reportSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "invalid_input" });
      return;
    }
    const report = { ...parsed.data, receivedAt: new Date().toISOString() };
    (opts.onReport ?? ((r) => console.log("[report]", JSON.stringify(r))))(report);
    res.status(202).json({ ok: true });
  });

  app.post("/api/story", ...storyLimiters, async (req, res) => {
    const parsed = storyRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: "invalid_input",
        details: parsed.error.issues.map((i) => ({ field: i.path.join("."), message: i.message })),
      });
      return;
    }
    const input = parsed.data;
    if (!input.themes.every((t) => checkTheme(t).ok) || !checkTheme(input.themes.join(" ")).ok) {
      res.status(422).json({ error: "unsafe_theme", message: "Let's pick a gentler theme for a bedtime story." });
      return;
    }
    try {
      const story = await generateStory(opts.model, input);
      const body: StoryResponse = { ...story, wordCount: storyWordCount(story), ...input };
      res.json(body);
    } catch (e) {
      const reason = e instanceof GenerationError ? e.reason : "upstream";
      console.error("[story] generation failed:", reason, errorCode(e));
      if (reason === "blocked" || reason === "unsafe_output") {
        res.status(422).json({ error: "unsafe_theme", message: "Let's pick a gentler theme for a bedtime story." });
        return;
      }
      res.status(502).json({ error: "generation_failed", message: "The storyteller is resting. Please try again." });
    }
  });

  // Optional: serve the exported website from the same origin (Docker image).
  if (opts.webDir) {
    app.use(express.static(opts.webDir, { index: "index.html", maxAge: "1h" }));
    app.get(/^\/(?!api\/).*/, (_req, res) => res.sendFile("index.html", { root: opts.webDir }));
  }

  // Malformed JSON bodies and other errors.
  app.use((err: Error & { type?: string }, _req: Request, res: Response, _next: () => void) => {
    if (err.type === "entity.parse.failed") {
      res.status(400).json({ error: "invalid_input", details: [{ field: "", message: "Body must be JSON" }] });
      return;
    }
    console.error("[server] error:", errorCode(err));
    res.status(500).json({ error: "internal" });
  });

  return app;
}

/** A log-safe summary of an error: its class and HTTP status or code, never its message (which can echo user text). */
export function errorCode(e: unknown): string {
  if (!e || typeof e !== "object") return "unknown";
  const o = e as { name?: unknown; status?: unknown; code?: unknown; constructor?: { name?: string } };
  const name = typeof o.name === "string" ? o.name : (o.constructor?.name ?? "Error");
  const status = typeof o.status === "number" ? o.status : undefined;
  const code = typeof o.code === "string" && /^[A-Za-z0-9_.-]{1,40}$/.test(o.code) ? o.code : typeof o.code === "number" ? o.code : undefined;
  return [name.replace(/[^A-Za-z0-9_]/g, "").slice(0, 40) || "Error", status, code].filter((x) => x !== undefined).join(" ");
}
