import { Ionicons } from "@expo/vector-icons";
import type { ReactNode } from "react";
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";
import { RADIUS, SPACE, TOUCH, TYPE, type Palette } from "../theme";

export const FONT = Platform.select({
  ios: "System",
  android: "sans-serif",
  default: '-apple-system, BlinkMacSystemFont, "SF Pro Text", "Inter", "Segoe UI", Roboto, sans-serif',
});

export function Panel({ p, children, style }: { p: Palette; children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <View
      style={[
        {
          backgroundColor: p.panel,
          borderColor: p.panelBorder,
          borderWidth: StyleSheet.hairlineWidth,
          borderRadius: RADIUS,
          padding: 20,
          shadowColor: "#000",
          shadowOpacity: p.mode === "light" ? 0.08 : 0.3,
          shadowRadius: 24,
          shadowOffset: { width: 0, height: 8 },
          elevation: 3,
        },
        style,
      ]}
    >
      {children}
    </View>
  );
}

export function Label({ p, children, hint }: { p: Palette; children: string; hint?: string }) {
  return (
    <View style={{ marginBottom: 10 }}>
      <Text accessibilityRole="header" style={{ fontFamily: FONT, fontSize: 17, fontWeight: "600", color: p.text }}>
        {children}
      </Text>
      {hint ? <Text style={{ fontFamily: FONT, fontSize: 14, color: p.textMuted, marginTop: 2 }}>{hint}</Text> : null}
    </View>
  );
}

export function Body({ p, children, style }: { p: Palette; children: ReactNode; style?: object }) {
  return <Text style={[{ fontFamily: FONT, fontSize: 16, lineHeight: 23, color: p.text }, style]}>{children}</Text>;
}

export function ErrorText({ p, children }: { p: Palette; children?: string | null }) {
  if (!children) return null;
  return (
    <Text accessibilityLiveRegion="polite" style={{ fontFamily: FONT, color: p.danger, fontSize: 14, marginTop: 8 }}>
      {children}
    </Text>
  );
}

export function Button({
  p,
  title,
  onPress,
  kind = "primary",
  icon,
  disabled,
  loading,
  label,
  style,
}: {
  p: Palette;
  title: string;
  onPress: () => void;
  kind?: "primary" | "secondary" | "plain" | "danger";
  icon?: keyof typeof Ionicons.glyphMap;
  disabled?: boolean;
  loading?: boolean;
  label?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const bg = kind === "primary" ? p.accent : kind === "secondary" ? p.chip : "transparent";
  const fg = kind === "primary" ? p.onAccent : kind === "danger" ? p.danger : kind === "secondary" ? p.chipText : p.accent;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label ?? title}
      accessibilityState={{ disabled: !!disabled, busy: !!loading }}
      disabled={disabled || loading}
      onPress={onPress}
      style={({ pressed }) => [
        {
          minHeight: 50,
          minWidth: 44,
          borderRadius: 14,
          paddingHorizontal: 18,
          backgroundColor: bg,
          alignItems: "center",
          justifyContent: "center",
          flexDirection: "row",
          gap: 8,
          opacity: disabled ? 0.45 : pressed ? 0.8 : 1,
          transform: [{ scale: pressed ? 0.98 : 1 }],
        },
        style,
      ]}
    >
      {loading ? <ActivityIndicator color={fg} /> : icon ? <Ionicons name={icon} size={20} color={fg} /> : null}
      {title ? <Text style={{ fontFamily: FONT, color: fg, fontSize: 17, fontWeight: "600" }}>{title}</Text> : null}
    </Pressable>
  );
}

export function IconButton({ p, icon, label, onPress, size = 22, selected }: { p: Palette; icon: keyof typeof Ionicons.glyphMap; label: string; onPress: () => void; size?: number; selected?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: !!selected }}
      onPress={onPress}
      hitSlop={6}
      style={({ pressed }) => ({
        width: 44,
        height: 44,
        borderRadius: 22,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: selected ? p.accent : p.panel,
        opacity: pressed ? 0.7 : 1,
      })}
    >
      <Ionicons name={icon} size={size} color={selected ? p.onAccent : p.accent} />
    </Pressable>
  );
}

export function Chip({ p, label, selected, onPress, a11y }: { p: Palette; label: string; selected?: boolean; onPress: () => void; a11y?: string }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={a11y ?? label}
      accessibilityState={{ selected: !!selected }}
      onPress={onPress}
      style={({ pressed }) => ({
        minHeight: 44,
        minWidth: 44,
        paddingHorizontal: 14,
        borderRadius: 22,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: selected ? p.accent : p.chip,
        opacity: pressed ? 0.8 : 1,
      })}
    >
      <Text style={{ fontFamily: FONT, fontSize: 15, fontWeight: "600", color: selected ? p.onAccent : p.chipText }}>{label}</Text>
    </Pressable>
  );
}

export function Segmented<T extends string>({ p, options, value, onChange, label }: { p: Palette; options: { value: T; label: string }[]; value: T | null; onChange: (v: T) => void; label: string }) {
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={{ flexDirection: "row", backgroundColor: p.field, borderRadius: 12, padding: 3 }}>
      {options.map((o) => {
        const sel = o.value === value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="radio"
            accessibilityState={{ checked: sel }}
            accessibilityLabel={o.label}
            onPress={() => onChange(o.value)}
            style={{
              flex: 1,
              minHeight: 44,
              borderRadius: 10,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: sel ? (p.mode === "light" ? "#FFFFFF" : p.accent) : "transparent",
              shadowColor: "#000",
              shadowOpacity: sel ? 0.12 : 0,
              shadowRadius: 4,
              shadowOffset: { width: 0, height: 1 },
            }}
          >
            <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85} style={{ fontFamily: FONT, fontSize: 15, fontWeight: sel ? "700" : "500", color: sel ? (p.mode === "light" ? p.text : p.onAccent) : p.text }}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function ToggleRow({ p, label, hint, value, onChange }: { p: Palette; label: string; hint?: string; value: boolean; onChange: (v: boolean) => void }) {
  // The whole row (label, hint and switch) is one 48-pt+ target, announced as a switch.
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityHint={hint}
      accessibilityState={{ checked: value }}
      aria-checked={value}
      onPress={() => onChange(!value)}
      // Web: switches toggle with Space as well as Enter (react-native-web only maps Enter).
      {...(Platform.OS === "web"
        ? {
            onKeyDown: (e: { key?: string; nativeEvent?: { key?: string }; preventDefault?: () => void }) => {
              if ((e.key ?? e.nativeEvent?.key) === " ") {
                e.preventDefault?.();
                onChange(!value);
              }
            },
          }
        : {})}
      style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 12, minHeight: TOUCH, opacity: pressed ? 0.85 : 1 })}
    >
      <View style={{ flex: 1 }} pointerEvents="none">
        <Label p={p} hint={hint}>
          {label}
        </Label>
      </View>
      {/* Visual-only switch (no native input), so the row is the single focus stop and announcement. */}
      <View
        pointerEvents="none"
        aria-hidden
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={{ width: 51, height: 31, borderRadius: 16, padding: 2, backgroundColor: value ? p.accent : `${p.textMuted}B3`, justifyContent: "center" }}
      >
        <View
          style={{
            width: 27,
            height: 27,
            borderRadius: 14,
            backgroundColor: "#FFFFFF",
            alignSelf: value ? "flex-end" : "flex-start",
            shadowColor: "#000",
            shadowOpacity: 0.2,
            shadowRadius: 2,
            shadowOffset: { width: 0, height: 1 },
            elevation: 2,
          }}
        />
      </View>
    </Pressable>
  );
}

/**
 * Screen title on a frosted panel, so even the big title never sits straight on the scene
 * (DESIGN.md: "all text on a panel"). Optional subtitle and a right-hand accessory such as an IconButton.
 */
export function ScreenHeader({ p, title, subtitle, right }: { p: Palette; title: string; subtitle?: string; right?: ReactNode }) {
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: SPACE.sm,
        backgroundColor: p.panel,
        borderColor: p.panelBorder,
        borderWidth: StyleSheet.hairlineWidth,
        borderRadius: RADIUS,
        paddingVertical: SPACE.sm,
        paddingLeft: SPACE.lg,
        paddingRight: right ? SPACE.sm : SPACE.lg,
        shadowColor: "#000",
        shadowOpacity: p.mode === "light" ? 0.06 : 0.25,
        shadowRadius: 16,
        shadowOffset: { width: 0, height: 4 },
        elevation: 2,
      }}
    >
      <View style={{ flex: 1 }}>
        <Text accessibilityRole="header" style={{ fontFamily: FONT, ...TYPE.largeTitle, color: p.text }}>
          {title}
        </Text>
        {subtitle ? <Text style={{ fontFamily: FONT, ...TYPE.body, color: p.textMuted, marginTop: 2 }}>{subtitle}</Text> : null}
      </View>
      {right}
    </View>
  );
}
