import type { SavedStory } from "./story";

export type LibraryFilter = "all" | "favourites";
export const MAX_LIBRARY = 200;

export function toggleFavourite(stories: SavedStory[], id: string): SavedStory[] {
  return stories.map((s) => (s.id === id ? { ...s, favourite: !s.favourite } : s));
}

export function filterStories(stories: SavedStory[], filter: LibraryFilter): SavedStory[] {
  return filter === "favourites" ? stories.filter((s) => s.favourite) : stories;
}

/** Keeps the library under the cap by dropping the oldest stories that are not favourites. */
export function trimLibrary(stories: SavedStory[], max: number = MAX_LIBRARY): SavedStory[] {
  if (stories.length <= max) return stories;
  let extra = stories.length - max;
  const out: SavedStory[] = [];
  // Newest first, so walk from the end and drop non-favourites.
  for (let i = stories.length - 1; i >= 0; i--) {
    const s = stories[i];
    if (extra > 0 && !s.favourite) {
      extra--;
      continue;
    }
    out.push(s);
  }
  return out.reverse();
}
