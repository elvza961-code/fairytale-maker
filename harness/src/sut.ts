import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Locates the code under test. The harness lives at fairytale-maker/harness, next to
 * server/ and app/. Override with FM_ROOT=/path/to/fairytale-maker.
 */
const here = path.dirname(fileURLToPath(import.meta.url));
export const FM_ROOT = path.resolve(process.env.FM_ROOT ?? path.join(here, "..", ".."));
export const SERVER_DIR = path.join(FM_ROOT, "server");
export const APP_DIR = path.join(FM_ROOT, "app");

export const hasServer = existsSync(path.join(SERVER_DIR, "src", "app.ts")) && existsSync(path.join(SERVER_DIR, "node_modules"));
export const hasApp = existsSync(path.join(APP_DIR, "package.json"));
export const appModule = (rel: string) => path.join(APP_DIR, rel);
export const appModuleExists = (rel: string) => [".ts", ".tsx", ""].some((ext) => existsSync(appModule(rel + ext)));

export async function loadServer() {
  const app = await import(path.join(SERVER_DIR, "src", "app.ts"));
  const gen = await import(path.join(SERVER_DIR, "src", "generator.ts"));
  return {
    createApp: app.createApp as (opts: any) => any,
    GeminiStoryModel: gen.GeminiStoryModel as new (key: string, model: string, baseUrl?: string) => any,
    MockStoryModel: gen.MockStoryModel as new () => any,
  };
}
