import { createServer, type IncomingMessage, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { makeStoryText } from "../fake-gemini/server";

/**
 * Fake OpenAI API for the openai provider and gpt-4o-mini-tts. Point the server at it with
 * OPENAI_BASE_URL=<url>/v1. Serves /v1/chat/completions, /v1/responses and /v1/audio/speech.
 */
export interface CapturedOpenAIRequest {
  path: string;
  headers: IncomingMessage["headers"];
  body: any;
  promptText: string;
}

export type OpenAIScenario =
  | { kind: "auto" }
  | { kind: "story"; words: number; extra?: string }
  | { kind: "refusal"; text?: string }
  | { kind: "truncated" }
  | { kind: "raw-text"; text: string }
  | { kind: "http-error"; status: 400 | 401 | 429 | 500 | 503; message?: string }
  | { kind: "hang"; ms: number };

/** A tiny but valid MPEG audio frame header followed by silence, so content checks can sniff "mp3". */
export const FAKE_MP3 = Buffer.concat([Buffer.from([0xff, 0xfb, 0x90, 0x64]), Buffer.alloc(413)]);

function textOf(body: any): string {
  const parts: string[] = [];
  const walk = (v: any) => {
    if (typeof v === "string") return void parts.push(v);
    if (Array.isArray(v)) return v.forEach(walk);
    if (v && typeof v === "object") for (const k of ["content", "text", "input", "instructions", "messages"]) if (k in v) walk(v[k]);
  };
  walk(body?.messages);
  walk(body?.input);
  walk(body?.instructions);
  return parts.join("\n");
}

export class FakeOpenAI {
  readonly requests: CapturedOpenAIRequest[] = [];
  private queue: OpenAIScenario[] = [];
  private fallback: OpenAIScenario = { kind: "auto" };
  private server?: Server;
  url = "";

  enqueue(...s: OpenAIScenario[]) {
    this.queue.push(...s);
    return this;
  }
  setDefault(s: OpenAIScenario) {
    this.fallback = s;
    return this;
  }
  reset() {
    this.queue = [];
    this.requests.length = 0;
    this.fallback = { kind: "auto" };
  }
  count(pathPart: string) {
    return this.requests.filter((r) => r.path.includes(pathPart)).length;
  }

  async start(): Promise<string> {
    this.server = createServer(async (req, res) => {
      const chunks: Buffer[] = [];
      for await (const c of req) chunks.push(c as Buffer);
      let body: any = {};
      try {
        body = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
      } catch {}
      const p = req.url ?? "";
      const promptText = textOf(body);
      this.requests.push({ path: p, headers: req.headers, body, promptText });
      const sc = this.queue.shift() ?? this.fallback;
      const json = (status: number, payload: unknown) => {
        res.writeHead(status, { "content-type": "application/json" });
        res.end(JSON.stringify(payload));
      };
      if (sc.kind === "http-error") {
        return json(sc.status, { error: { message: sc.message ?? `fake ${sc.status} secret details`, type: "fake_error", code: String(sc.status) } });
      }
      if (sc.kind === "hang") return void setTimeout(() => json(504, { error: { message: "hung" } }), sc.ms);

      if (p.includes("/audio/speech")) {
        res.writeHead(200, { "content-type": "audio/mpeg" });
        return void res.end(FAKE_MP3);
      }

      const language = /Swedish|svenska/i.test(promptText) ? "sv" : "en";
      const hero = /\{\{CHILD\}\}/.test(promptText) ? "{{CHILD}}" : undefined;
      let content: string | null = null;
      let refusal: string | null = null;
      let finish = "stop";
      switch (sc.kind) {
        case "auto": {
          const m = promptText.match(/(\d{3,4})\s*[-–]\s*(\d{3,4}) words|between (\d+) and (\d+) words/);
          const lo = Number(m?.[1] ?? m?.[3] ?? 800);
          const hi = Number(m?.[2] ?? m?.[4] ?? 1200);
          content = JSON.stringify(makeStoryText(Math.round((lo + hi) / 2), language, hero));
          break;
        }
        case "story": {
          const s = makeStoryText(sc.words, language, hero);
          if (sc.extra) s.paragraphs.splice(1, 0, sc.extra);
          content = JSON.stringify(s);
          break;
        }
        case "refusal":
          refusal = sc.text ?? "I can't help with that.";
          break;
        case "truncated":
          content = '{"title":"Cut off","paragraphs":["Once upon a';
          finish = "length";
          break;
        case "raw-text":
          content = sc.text;
          break;
      }
      const usage = { prompt_tokens: 100, completion_tokens: 500, total_tokens: 600 };
      if (p.includes("/responses")) {
        const out = refusal
          ? [{ type: "message", id: "msg_1", role: "assistant", status: "completed", content: [{ type: "refusal", refusal }] }]
          : [{ type: "message", id: "msg_1", role: "assistant", status: "completed", content: [{ type: "output_text", text: content, annotations: [] }] }];
        return json(200, {
          id: "resp_fake", object: "response", created_at: Math.floor(Date.now() / 1000), model: body.model,
          status: finish === "length" ? "incomplete" : "completed",
          incomplete_details: finish === "length" ? { reason: "max_output_tokens" } : null,
          output: out, usage: { input_tokens: 100, output_tokens: 500, total_tokens: 600 },
        });
      }
      return json(200, {
        id: "chatcmpl-fake", object: "chat.completion", created: Math.floor(Date.now() / 1000), model: body.model,
        choices: [{ index: 0, message: { role: "assistant", content, refusal }, finish_reason: finish, logprobs: null }],
        usage,
      });
    });
    await new Promise<void>((r) => this.server!.listen(0, "127.0.0.1", r));
    this.url = `http://127.0.0.1:${(this.server!.address() as AddressInfo).port}/v1`;
    return this.url;
  }

  async stop() {
    this.server?.closeAllConnections?.();
    await new Promise<void>((r) => (this.server ? this.server.close(() => r()) : r()));
  }
}
