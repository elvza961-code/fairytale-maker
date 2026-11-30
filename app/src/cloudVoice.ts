import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from "expo-audio";
import { apiUrl, requestTts } from "./api";
import type { SpeechEngine } from "./readAloud";
import type { Language } from "./story";

/**
 * Cloud storyteller voice: each unit (title or paragraph) is synthesized by the
 * server's soothing TTS voice and played with expo-audio. Supports real pause,
 * playback speed, volume fade, background play and lock-screen controls.
 * If the server voice fails, it hands the rest of the story to `fallback`
 * (the device voice) so reading never stops.
 */
export function createCloudEngine(
  language: Language,
  storyTitle: string,
  fallback: SpeechEngine,
  /** Offline voice: name-free unit text -> audio file saved on the device. Played first, no server needed. */
  local: Map<string, string> = new Map(),
): SpeechEngine {
  const urls = new Map<string, Promise<string>>();
  for (const [text, uri] of local) urls.set(text, Promise.resolve(uri));
  let player: AudioPlayer | null = null;
  let sub: { remove(): void } | null = null;
  let onFallbackNow = false;
  let cloudBroken = false;
  let run = 0;

  void setAudioModeAsync({ playsInSilentMode: true, shouldPlayInBackground: true, interruptionMode: "doNotMix" }).catch(() => {});

  const urlFor = (text: string) => {
    let p = urls.get(text);
    if (!p) {
      p = requestTts(text, language).then((u) => apiUrl(u));
      p.catch(() => urls.delete(text));
      urls.set(text, p);
    }
    return p;
  };

  /**
   * Units come from buildReadingUnits(), which never puts a name or placeholder in
   * cloud text. As a second guard, any placeholder that slips through is dropped
   * here, so it can never reach the server.
   */
  const segments = (text: string) => text.split(/\{\{CHILD2?\}\}/).filter((x) => x.trim() !== "");

  const release = () => {
    sub?.remove();
    sub = null;
    if (player) {
      try {
        player.pause();
        player.remove();
      } catch {
        // already released
      }
    }
    player = null;
  };

  return {
    speak(text, o) {
      release();
      const my = ++run;
      const segs = segments(text);
      let i = 0;
      const next = () => {
        if (my !== run) return;
        release();
        if (i >= segs.length) {
          o.onDone();
          return;
        }
        const seg = segs[i++];
        const device = (t: string) => {
          onFallbackNow = true;
          fallback.speak(t, { ...o, onDone: next });
        };
        if (cloudBroken && !local.has(seg)) return device(seg);
        onFallbackNow = false;
        urlFor(seg)
          .then((uri) => {
            if (my !== run) return;
            const p = createAudioPlayer({ uri });
            player = p;
            p.volume = o.volume;
            try {
              p.setPlaybackRate(o.rate);
            } catch {
              // some platforms only accept the rate after loading
            }
            try {
              p.setActiveForLockScreen(true, { title: storyTitle, artist: "Fairytale Maker" });
            } catch {
              // lock-screen controls are optional
            }
            sub = p.addListener("playbackStatusUpdate", (st) => {
              if (st.didJustFinish) next();
            });
            p.play();
          })
          .catch(() => {
            // Server voice unavailable: carry on with the device voice.
            cloudBroken = true;
            if (my === run) device(seg);
          });
      };
      next();
    },
    stop() {
      run++;
      release();
      void fallback.stop();
    },
    pause() {
      if (onFallbackNow || !player) return false;
      player.pause();
      return true;
    },
    resume() {
      if (onFallbackNow || !player) return false;
      player.play();
      return true;
    },
    prefetch(text) {
      if (cloudBroken) return;
      for (const seg of segments(text)) void urlFor(seg).catch(() => {});
    },
    setVolume(v) {
      if (player) player.volume = v;
    },
  };
}
