/**
 * Fake of expo-speech / Web Speech API for read-aloud unit tests (UAT T1-T7, X6).
 * Time is virtual: call tick(ms) to advance; each word "takes" msPerWord / rate.
 */
export interface SpeakOptions {
  language?: string;
  rate?: number;
  pitch?: number;
  voice?: string;
  volume?: number;
  onStart?: () => void;
  onDone?: () => void;
  onStopped?: () => void;
  onBoundary?: (e: { charIndex: number; charLength?: number }) => void;
  onError?: (e: Error) => void;
}

interface Utterance { text: string; opts: SpeakOptions; pos: number; started: boolean }

export class FakeSpeech {
  readonly spoken: { text: string; opts: SpeakOptions }[] = [];
  readonly calls: string[] = [];
  private queue: Utterance[] = [];
  paused = false;
  msPerWord = 300;

  speak = (text: string, opts: SpeakOptions = {}) => {
    this.calls.push("speak");
    this.spoken.push({ text, opts });
    this.queue.push({ text, opts, pos: 0, started: false });
  };
  stop = async () => {
    this.calls.push("stop");
    const q = this.queue;
    this.queue = [];
    this.paused = false;
    q.forEach((u) => u.opts.onStopped?.());
  };
  pause = async () => {
    this.calls.push("pause");
    this.paused = true;
  };
  resume = async () => {
    this.calls.push("resume");
    this.paused = false;
  };
  isSpeakingAsync = async () => this.queue.length > 0 && !this.paused;

  /** Advance virtual time, firing onStart/onBoundary/onDone like a real engine. */
  tick(ms: number) {
    let budget = ms;
    while (budget > 0 && !this.paused && this.queue.length) {
      const u = this.queue[0];
      if (!u.started) {
        u.started = true;
        u.opts.onStart?.();
      }
      const words = [...u.text.matchAll(/\S+/g)];
      const perWord = this.msPerWord / (u.opts.rate ?? 1);
      while (budget >= perWord && u.pos < words.length) {
        const w = words[u.pos++];
        u.opts.onBoundary?.({ charIndex: w.index!, charLength: w[0].length });
        budget -= perWord;
      }
      if (u.pos >= words.length) {
        this.queue.shift();
        u.opts.onDone?.();
      } else break;
    }
  }

  /** Everything spoken so far, in order, as one string. */
  get transcript() {
    return this.spoken.map((s) => s.text).join(" ");
  }
}
