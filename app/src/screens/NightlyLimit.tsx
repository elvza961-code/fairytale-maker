import { Ionicons } from "@expo/vector-icons";
import { Text, View } from "react-native";
import { Body, Button, FONT, Panel } from "../components/ui";
import type { Strings } from "../i18n";
import type { Palette } from "../theme";

/** Replaces Create when tonight's new-story limit is reached (design spec). */
export function NightlyLimitReached({ p, s, onLibrary }: { p: Palette; s: Strings; onLibrary: () => void }) {
  return (
    <Panel p={p} style={{ alignItems: "center", gap: 10, backgroundColor: p.chip }}>
      <Ionicons name="moon" size={40} color={p.accent} accessible={false} />
      <Text accessibilityRole="header" style={{ fontFamily: FONT, fontSize: 20, fontWeight: "700", color: p.text, textAlign: "center" }}>
        {s.limitTitle}
      </Text>
      <Body p={p} style={{ color: p.textMuted, textAlign: "center", fontSize: 15 }}>
        {s.limitBody}
      </Body>
      <View style={{ alignSelf: "stretch", marginTop: 6 }}>
        <Button p={p} kind="secondary" icon="book-outline" title={s.toLibrary} onPress={onLibrary} />
      </View>
    </Panel>
  );
}
