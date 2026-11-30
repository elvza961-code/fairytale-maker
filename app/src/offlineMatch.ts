/** Audio saved on the device for a story, one file per reading unit (title, then each paragraph). */
export interface OfflineAudio {
  texts: string[];
  uris: string[];
}

/**
 * Returns text -> local file for the units we can play offline. Units whose text
 * changed (for example a different child's name) are left out and use the server or device voice.
 */
export function offlineMap(saved: OfflineAudio | undefined, units: readonly string[]): Map<string, string> {
  const m = new Map<string, string>();
  if (!saved) return m;
  saved.texts.forEach((t, i) => {
    if (saved.uris[i] && units.includes(t)) m.set(t, saved.uris[i]);
  });
  return m;
}

/** True when every unit has a saved file, so the story can be read with no internet. */
export function fullyOffline(saved: OfflineAudio | undefined, units: readonly string[]): boolean {
  if (!saved || units.length === 0) return false;
  const m = offlineMap(saved, units);
  return units.every((u) => m.has(u));
}

/**
 * The pieces of text the soothing cloud voice reads for a story: the title, then each paragraph.
 * Story.tsx and the offline saver both use this so saved files line up with what is played.
 */
export function cloudUnits(title: string, paragraphs: readonly string[]): string[] {
  return [title, ...paragraphs];
}
