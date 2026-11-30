import { Directory, File, Paths } from "expo-file-system";
import { Platform } from "react-native";
import { apiUrl, requestTts } from "./api";
import type { OfflineAudio } from "./offlineMatch";
import type { Language } from "./story";

/** Saving audio needs a real file system, so it is offered on iPhone and Android only. */
export const offlineVoiceSupported = Platform.OS !== "web";

const audioDir = (storyId: string) => new Directory(Paths.document, "audio", storyId.replace(/[^a-zA-Z0-9-]/g, ""));

/** Asks the server's soothing voice for every unit and saves the audio files with the story. */
export async function saveStoryAudio(storyId: string, units: string[], language: Language): Promise<OfflineAudio> {
  const dir = audioDir(storyId);
  if (dir.exists) dir.delete();
  dir.create({ intermediates: true });
  const uris: string[] = [];
  try {
    for (let i = 0; i < units.length; i++) {
      const remote = apiUrl(await requestTts(units[i], language));
      const ext = /\.wav(\?|$)/.test(remote) ? "wav" : "mp3";
      const file = await File.downloadFileAsync(remote, new File(dir, `${i}.${ext}`), { idempotent: true });
      uris.push(file.uri);
    }
  } catch (e) {
    deleteStoryAudio(storyId);
    throw e;
  }
  return { texts: units, uris };
}

export function deleteStoryAudio(storyId: string) {
  if (!offlineVoiceSupported) return;
  try {
    const dir = audioDir(storyId);
    if (dir.exists) dir.delete();
  } catch {
    // nothing saved
  }
}
