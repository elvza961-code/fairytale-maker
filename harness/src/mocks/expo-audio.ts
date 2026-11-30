/** expo-audio stand-in: records the URLs played, finishes instantly when ticked. */
export const played: string[] = [];
export async function setAudioModeAsync() {}
export function createAudioPlayer(src?: string | { uri: string }) {
  const listeners: ((s: any) => void)[] = [];
  const p: any = {
    playing: false, volume: 1, playbackRate: 1,
    replace(s: any) { played.push(typeof s === "string" ? s : s?.uri); },
    play() { p.playing = true; if (src) played.push(typeof src === "string" ? src : src.uri); setTimeout(() => listeners.forEach((l) => l({ didJustFinish: true, playing: false })), 0); },
    pause() { p.playing = false; }, remove() {}, seekTo() {}, setPlaybackRate(r: number) { p.playbackRate = r; },
    addListener(_e: string, l: (s: any) => void) { listeners.push(l); return { remove() {} }; },
  };
  return p;
}
