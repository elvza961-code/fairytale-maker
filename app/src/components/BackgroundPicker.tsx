import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import type { Scene } from "../story";
import { RADII, SPACE, TOUCH, TYPE, type Palette } from "../theme";
import { SceneThumbnail } from "./Background";
import { FONT } from "./ui";

const SCENES: Scene[] = ["meadow", "space", "sea", "castle", "forest"];
export type BackgroundChoice = "auto" | Scene;

/**
 * Settings: pick a background by its picture, not its name, so children can choose too.
 * Cards are 16:10 miniatures in the current mode (day, night or bedtime), 2 columns on a
 * phone and 3 on wider screens. The selected card gets an accent ring and a check badge.
 */
export function BackgroundPicker({
  p,
  value,
  onChange,
  labels,
  groupLabel,
}: {
  p: Palette;
  value: BackgroundChoice;
  onChange: (v: BackgroundChoice) => void;
  labels: Record<BackgroundChoice, string>;
  groupLabel: string;
}) {
  const [width, setWidth] = useState(0);
  const cols = width >= 520 ? 3 : 2;
  const gap = SPACE.sm;
  const cardW = width ? Math.floor((width - gap * (cols - 1)) / cols) : 0;
  const thumbH = Math.round(cardW * 0.62);

  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={groupLabel}
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      style={{ flexDirection: "row", flexWrap: "wrap", gap }}
    >
      {cardW > 0 &&
        (["auto", ...SCENES] as BackgroundChoice[]).map((b) => {
          const selected = value === b;
          return (
            <Pressable
              key={b}
              accessibilityRole="radio"
              accessibilityLabel={labels[b]}
              accessibilityState={{ checked: selected }}
              onPress={() => onChange(b)}
              style={({ pressed }) => ({
                width: cardW,
                minHeight: TOUCH,
                borderRadius: RADII.thumb + 4,
                padding: 3,
                borderWidth: 3,
                borderColor: selected ? p.accent : "transparent",
                opacity: pressed ? 0.85 : 1,
                transform: [{ scale: pressed ? 0.98 : 1 }],
              })}
            >
              <View style={{ borderRadius: RADII.thumb, overflow: "hidden", backgroundColor: p.field }}>
                {b === "auto" ? <AutoTile p={p} w={cardW - 12} h={thumbH} /> : <SceneThumbnail palette={p} scene={b} width={cardW - 12} height={thumbH} />}
              </View>
              <View style={{ flexDirection: "row", alignItems: "flex-start", gap: SPACE.xxs, paddingHorizontal: SPACE.xxs, paddingTop: SPACE.xs, paddingBottom: SPACE.xxs }}>
                <Text numberOfLines={2} style={{ flex: 1, fontFamily: FONT, ...TYPE.callout, color: selected ? p.chipText : p.text }}>
                  {labels[b]}
                </Text>
                {selected && <Ionicons name="checkmark-circle" size={20} color={p.accent} />}
              </View>
            </Pressable>
          );
        })}
    </View>
  );
}

/** "Match the story": the four other scenes in a 2x2 mosaic with a sparkle in the middle. */
function AutoTile({ p, w, h }: { p: Palette; w: number; h: number }) {
  const hw = Math.floor(w / 2);
  const hh = Math.floor(h / 2);
  return (
    <View style={{ width: w, height: h }}>
      <View style={{ flexDirection: "row" }}>
        <SceneThumbnail palette={p} scene="space" width={hw} height={hh} />
        <SceneThumbnail palette={p} scene="sea" width={w - hw} height={hh} />
      </View>
      <View style={{ flexDirection: "row" }}>
        <SceneThumbnail palette={p} scene="castle" width={hw} height={h - hh} />
        <SceneThumbnail palette={p} scene="forest" width={w - hw} height={h - hh} />
      </View>
      <View style={{ position: "absolute", left: w / 2 - 20, top: h / 2 - 20, width: 40, height: 40, borderRadius: 20, backgroundColor: p.tabBar, alignItems: "center", justifyContent: "center" }}>
        <Ionicons name="sparkles" size={20} color={p.accent} />
      </View>
    </View>
  );
}
