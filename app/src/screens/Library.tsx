import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import { Body, FONT, IconButton, Panel, Segmented } from "../components/ui";
import { filterStories, type LibraryFilter } from "../favourites";
import type { Strings } from "../i18n";
import { personalise, type SavedStory } from "../story";
import type { Palette } from "../theme";
import { FavouriteButton } from "./FavouriteButton";
import { StoryMeta } from "./Story";

export type OfflineState = "none" | "saving" | "saved";

export function Library({
  p,
  s,
  stories,
  childNames,
  onOpen,
  onDelete,
  onFavourite,
  offlineState,
  onSaveOffline,
}: {
  p: Palette;
  s: Strings;
  stories: SavedStory[];
  childNames: string[];
  onOpen: (st: SavedStory) => void;
  onDelete: (id: string) => void;
  onFavourite: (id: string) => void;
  /** Offline voice per story; undefined when it can't be offered (web, or no cloud voice). */
  offlineState?: (st: SavedStory) => OfflineState | undefined;
  onSaveOffline: (st: SavedStory) => void;
}) {
  const [filter, setFilter] = useState<LibraryFilter>("all");
  const shown = filterStories(stories, filter);
  return (
    <View style={{ gap: 12 }}>
      <Text accessibilityRole="header" style={{ fontFamily: FONT, fontSize: 34, fontWeight: "800", color: p.text, paddingHorizontal: 4 }}>
        {s.library}
      </Text>
      {stories.length > 0 && (
        <Segmented<LibraryFilter>
          p={p}
          label={s.library}
          value={filter}
          onChange={setFilter}
          options={[
            { value: "all", label: s.all },
            { value: "favourites", label: s.favourites },
          ]}
        />
      )}
      {shown.length === 0 ? (
        <Panel p={p} style={{ alignItems: "center", paddingVertical: 36 }}>
          {filter === "favourites" ? (
            <Ionicons name="star-outline" size={52} color={p.accent} accessible={false} />
          ) : (
            <Text accessible={false} style={{ fontSize: 48 }}>
              📚
            </Text>
          )}
          <Body p={p} style={{ textAlign: "center", color: p.textMuted, marginTop: 10 }}>
            {filter === "favourites" ? s.favouritesEmpty : s.libraryEmpty}
          </Body>
        </Panel>
      ) : (
        shown.map((st) => {
          const title = personalise(st.title, st.heroes ?? childNames, st.language);
          const off = offlineState?.(st);
          return (
            <Panel key={st.id} p={p} style={{ padding: 0 }}>
              <View style={{ flexDirection: "row", alignItems: "center" }}>
                <Pressable accessibilityRole="button" onPress={() => onOpen(st)} style={({ pressed }) => ({ flex: 1, padding: 18, opacity: pressed ? 0.7 : 1 })}>
                  <Text style={{ fontFamily: FONT, fontSize: 18, fontWeight: "700", color: p.text }} numberOfLines={2}>
                    {title}
                  </Text>
                  <StoryMeta p={p} s={s} story={st} />
                </Pressable>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 2, paddingRight: 8 }}>
                  {off === "saving" ? (
                    <View style={{ width: 48, height: 48, alignItems: "center", justifyContent: "center" }}>
                      <ActivityIndicator color={p.accent} accessibilityLabel={s.savingOffline} />
                    </View>
                  ) : off === "saved" ? (
                    <View accessible accessibilityLabel={s.savedOffline} style={{ width: 48, height: 48, alignItems: "center", justifyContent: "center" }}>
                      <Ionicons name="cloud-done" size={22} color={p.accent} />
                    </View>
                  ) : off === "none" ? (
                    <IconButton p={p} icon="cloud-download-outline" label={`${s.saveOffline}: ${title}`} onPress={() => onSaveOffline(st)} />
                  ) : null}
                  <FavouriteButton p={p} s={s} on={!!st.favourite} title={title} onPress={() => onFavourite(st.id)} />
                  <IconButton p={p} icon="trash-outline" label={`${s.delete}: ${title}`} onPress={() => onDelete(st.id)} />
                </View>
              </View>
            </Panel>
          );
        })
      )}
    </View>
  );
}
