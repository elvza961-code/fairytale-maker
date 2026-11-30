import { Ionicons } from "@expo/vector-icons";
import { Pressable, Text, View } from "react-native";
import { Body, FONT, IconButton, Panel } from "../components/ui";
import type { Strings } from "../i18n";
import { personalise, type SavedStory } from "../story";
import type { Palette } from "../theme";
import { StoryMeta } from "./Story";

export function Library({ p, s, stories, childNames, onOpen, onDelete }: { p: Palette; s: Strings; stories: SavedStory[]; childNames: string[]; onOpen: (st: SavedStory) => void; onDelete: (id: string) => void }) {
  return (
    <View style={{ gap: 12 }}>
      <Text accessibilityRole="header" style={{ fontFamily: FONT, fontSize: 34, fontWeight: "800", color: p.text, paddingHorizontal: 4 }}>
        {s.library}
      </Text>
      {stories.length === 0 ? (
        <Panel p={p} style={{ alignItems: "center", paddingVertical: 36 }}>
          <Text accessible={false} style={{ fontSize: 48 }}>
            📚
          </Text>
          <Body p={p} style={{ textAlign: "center", color: p.textMuted, marginTop: 10 }}>
            {s.libraryEmpty}
          </Body>
        </Panel>
      ) : (
        stories.map((st) => (
          <Panel key={st.id} p={p} style={{ padding: 0 }}>
            <View style={{ flexDirection: "row", alignItems: "center" }}>
              <Pressable accessibilityRole="button" onPress={() => onOpen(st)} style={({ pressed }) => ({ flex: 1, padding: 18, opacity: pressed ? 0.7 : 1 })}>
                <Text style={{ fontFamily: FONT, fontSize: 18, fontWeight: "700", color: p.text }} numberOfLines={2}>
                  {personalise(st.title, st.heroes ?? childNames, st.language)}
                </Text>
                <StoryMeta p={p} s={s} story={st} />
              </Pressable>
              {st.tts && <Ionicons name="volume-medium-outline" size={20} color={p.textMuted} accessibilityLabel={s.tts} />}
              <View style={{ padding: 8 }}>
                <IconButton p={p} icon="trash-outline" label={`${s.delete}: ${personalise(st.title, st.heroes ?? childNames, st.language)}`} onPress={() => onDelete(st.id)} />
              </View>
            </View>
          </Panel>
        ))
      )}
    </View>
  );
}
