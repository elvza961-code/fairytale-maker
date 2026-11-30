/**
 * Read-aloud controller. Framework-free so it can be unit tested without a
 * device: the speech engine is injected (expo-speech in the app).
 *
 * The story is spoken one sentence at a time. That gives us sentence
 * highlighting, reliable pause/resume on every platform (Android has no
 * native pause), and a volume fade for the sleep timer.
 */

export interface SpeechEngine {
  speak(text: string, opts: { language: string; rate: number; volume: number; onDone: () => void; onStopped?: () => void; onError?: (e: unknown) => void }): void;
  stop(): void | Promise<void>;
  /** Optional true pause. Return false when the current utterance can't pause (then we stop and re-read the unit). */
  pause?(): boolean;
  resume?(): boolean;
  /** Optional hint to start preparing the next unit (e.g. fetch cloud audio). */
  prefetch?(text: string): void;
  setVolume?(volume: number): void;
}

export type PlayerStatus = "idle" | "playing" | "paused" | "finished";

export interface PlayerState {
  status: PlayerStatus;
  /** Index into the sentence list of the sentence being (or about to be) read. */
  index: number;
  total: number;
  volume: number;
}

export interface ReadAloudOptions {
  language: string;
  rate: number;
  onChange?: (s: PlayerState) => void;
}

/** Split text into sentences; keeps punctuation and quotes with each sentence. */
export function splitSentences(text: string): string[] {
  const parts = text.replace(/\s+/g, " ").trim().match(/[^.!?…]+(?:[.!?…]+["'”’»)]*|$)/g) ?? [];
  return parts.map((s) => s.trim()).filter((s) => /[\p{L}\p{N}]/u.test(s));
}

/**
 * Remove anything a voice would read out literally (markdown). Name
 * placeholders are kept: the cloud engine swaps them for the device voice.
 */
export function cleanForSpeech(text: string): string {
  return text
    // Never read a raw placeholder aloud (names are filled in before this point).
    .replace(/\{\{CHILD2?\}\}/g, "")
    .replace(/[*#`~>|]+/g, "")
    .replace(/(^|\s)_+|_+(\s|$)/g, "$1$2")
    .replace(/\s+/g, " ")
    .trim();
}

export class ReadAloud {
  private sentences: string[];
  private state: PlayerState;
  /** Bumped on every stop/pause so callbacks from an old utterance are ignored. */
  private token = 0;

  constructor(
    private engine: SpeechEngine,
    sentences: string[],
    private opts: ReadAloudOptions,
  ) {
    this.sentences = sentences.map(cleanForSpeech).filter(Boolean);
    this.state = { status: "idle", index: 0, total: this.sentences.length, volume: 1 };
  }

  get snapshot(): PlayerState {
    return { ...this.state };
  }

  setRate(rate: number) {
    this.opts.rate = rate;
    if (this.state.status === "playing") this.restartCurrent();
  }

  setVolume(volume: number) {
    this.state.volume = Math.max(0, Math.min(1, volume));
    this.engine.setVolume?.(this.state.volume);
    this.emit();
  }

  play() {
    if (this.state.status === "playing" || this.state.total === 0) return;
    if (this.state.status === "paused" && this.softPaused) {
      this.resume();
      return;
    }
    if (this.state.status === "finished") this.state.index = 0;
    this.state.status = "playing";
    this.emit();
    this.speakCurrent();
  }

  private softPaused = false;

  /**
   * Pause keeps the position. Engines with a real pause continue mid-sentence;
   * others re-read the current unit from its start on resume.
   */
  pause() {
    if (this.state.status !== "playing") return;
    this.state.status = "paused";
    if (this.engine.pause?.()) {
      this.softPaused = true;
    } else {
      this.token++;
      void this.engine.stop();
    }
    this.emit();
  }

  resume() {
    if (this.state.status !== "paused") return;
    if (this.softPaused && this.engine.resume?.()) {
      this.softPaused = false;
      this.state.status = "playing";
      this.emit();
      return;
    }
    this.softPaused = false;
    this.play();
  }

  toggle() {
    if (this.state.status === "playing") this.pause();
    else this.play();
  }

  /** Stop returns to the start (the title). */
  stop() {
    this.softPaused = false;
    this.token++;
    void this.engine.stop();
    this.state.status = "idle";
    this.state.index = 0;
    this.state.volume = 1;
    this.emit();
  }

  dispose() {
    this.token++;
    void this.engine.stop();
    this.opts.onChange = undefined;
  }

  private restartCurrent() {
    this.token++;
    void this.engine.stop();
    this.speakCurrent();
  }

  private speakCurrent() {
    const my = ++this.token;
    const text = this.sentences[this.state.index];
    const next = this.sentences[this.state.index + 1];
    if (next) this.engine.prefetch?.(next);
    this.engine.speak(text, {
      language: this.opts.language,
      rate: this.opts.rate,
      volume: this.state.volume,
      onDone: () => {
        if (my !== this.token || this.state.status !== "playing") return;
        if (this.state.index + 1 >= this.sentences.length) {
          this.state.status = "finished";
          this.emit();
          return;
        }
        this.state.index++;
        this.emit();
        this.speakCurrent();
      },
      onError: () => {
        if (my !== this.token) return;
        this.state.status = "paused";
        this.emit();
      },
    });
  }

  private emit() {
    this.opts.onChange?.(this.snapshot);
  }
}

/**
 * Sleep timer: after `minutes`, fade volume to zero over `fadeMs` then stop.
 * Returns a cancel function. Timers are injectable for tests.
 */
export function startSleepTimer(
  player: Pick<ReadAloud, "setVolume" | "stop">,
  minutes: number,
  onFinish?: () => void,
  fadeMs = 30_000,
  timers: { setTimeout: typeof setTimeout; clearTimeout: typeof clearTimeout } = { setTimeout, clearTimeout },
): () => void {
  const steps = 10;
  const handles: ReturnType<typeof setTimeout>[] = [];
  const start = Math.max(0, minutes * 60_000 - fadeMs);
  for (let i = 1; i <= steps; i++) {
    handles.push(
      timers.setTimeout(() => {
        if (i === steps) {
          player.stop();
          onFinish?.();
        } else player.setVolume(1 - i / steps);
      }, start + (fadeMs * i) / steps),
    );
  }
  return () => handles.forEach((h) => timers.clearTimeout(h));
}
