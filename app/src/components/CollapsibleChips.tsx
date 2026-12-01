import { useEffect, useState } from "react";
import { AccessibilityInfo, LayoutAnimation, Platform, UIManager, View } from "react-native";
import type { Palette } from "../theme";
import { shownChips } from "../phoneLogic";
import { Chip } from "./ui";

export { shownChips };

export interface ChipItem {
  key: string;
  label: string;
  a11y?: string;
  selected: boolean;
  onPress: () => void;
}

if (Platform.OS === "android") UIManager.setLayoutAnimationEnabledExperimental?.(true);

/**
 * A chip row that stays short on phones: the first few chips, any picked ones,
 * then a "+N" chip that opens the rest in place (Designer spec, UAT P5).
 * On the web (wide screens) every chip shows, as before.
 */
export function CollapsibleChips({
  p,
  items,
  visible,
  moreA11y,
  lessLabel,
  groupLabel,
  radio,
}: {
  p: Palette;
  items: ChipItem[];
  visible: number;
  moreA11y: (n: number) => string;
  lessLabel: string;
  groupLabel: string;
  radio?: boolean;
}) {
  const compact = Platform.OS !== "web";
  const [expanded, setExpanded] = useState(false);
  const [reduceMotion, setReduceMotion] = useState(false);
  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled().then(setReduceMotion).catch(() => {});
  }, []);
  const toggle = (open: boolean) => {
    if (!reduceMotion) LayoutAnimation.configureNext({ ...LayoutAnimation.Presets.easeInEaseOut, duration: 200 });
    setExpanded(open);
  };
  const shown = compact ? shownChips(items, visible, expanded) : items;
  const hidden = items.length - shown.length;
  return (
    <View accessibilityRole={radio ? "radiogroup" : undefined} accessibilityLabel={groupLabel} style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
      {shown.map((it) => (
        <Chip key={it.key} p={p} label={it.label} a11y={it.a11y} selected={it.selected} onPress={it.onPress} />
      ))}
      {compact && hidden > 0 && <Chip p={p} label={`+${hidden}`} a11y={moreA11y(hidden)} onPress={() => toggle(true)} />}
      {compact && expanded && items.length > visible + 1 && <Chip p={p} label={lessLabel} onPress={() => toggle(false)} />}
    </View>
  );
}
