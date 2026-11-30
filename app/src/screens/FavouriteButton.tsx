import { Ionicons } from "@expo/vector-icons";
import { Pressable } from "react-native";
import type { Strings } from "../i18n";
import { TOUCH, type Palette } from "../theme";

/** Star toggle: outline when off, filled in the accent colour when on (design spec). 48pt target. */
export function FavouriteButton({ p, s, on, title, onPress }: { p: Palette; s: Strings; on: boolean; title?: string; onPress: () => void }) {
  const label = on ? s.unfavourite : s.favourite;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title ? `${label}: ${title}` : label}
      accessibilityState={{ selected: on }}
      onPress={onPress}
      hitSlop={4}
      style={({ pressed }) => ({ width: TOUCH, height: TOUCH, borderRadius: TOUCH / 2, alignItems: "center", justifyContent: "center", opacity: pressed ? 0.6 : 1 })}
    >
      <Ionicons name={on ? "star" : "star-outline"} size={22} color={on ? p.accent : p.textMuted} />
    </Pressable>
  );
}
