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
export function createCloudEngine(language: Language, storyTitle: string, fallback: SpeechEngine, local: Map<string, string> = new Map()): SpeechEngine {
  const urls = new Map<string, Promise<string>>();
  // Audio saved on the device (offline voice) plays first and never needs the server.
  for (const [text, uri] of local) urls.set(text, Promise.resolve(uri));
  let player: AudioPlayer | null = null;
  let sub: { remove(): void } | null = null;
  let usingFallback = false;
  let cloudBroken = false;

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
      usingFallback = false;
      if (cloudBroken && !local.has(text)) {
        usingFallback = true;
        fallback.speak(text, o);
        return;
      }
      urlFor(text)
        .then((uri) => {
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
            if (st.didJustFinish) {
              release();
              o.onDone();
            }
          });
          p.play();
        })
        .catch(() => {
          // Server voice unavailable: carry on with the device voice.
          cloudBroken = true;
          usingFallback = true;
          fallback.speak(text, o);
        });
    },
    stop() {
      release();
      void fallback.stop();
    },
    pause() {
      if (usingFallback || !player) return false;
      player.pause();
      return true;
    },
    resume() {
      if (usingFallback || !player) return false;
      player.play();
      return true;
    },
    prefetch(text) {
      if (!cloudBroken) void urlFor(text).catch(() => {});
    },
    setVolume(v) {
      if (player) player.volume = v;
    },
  };
}
