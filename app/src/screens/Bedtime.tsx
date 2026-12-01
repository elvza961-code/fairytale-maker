import * as Speech from "expo-speech";
import { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Animated, Easing, Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Button, FONT, Panel } from "../components/ui";
import { cachedVoiceLanguage } from "../deviceVoice";
import type { Strings } from "../i18n";
import type { Language } from "../story";
import { MOTION, SPACE, TYPE, type Palette } from "../theme";

/** Goodnight routine timings (ms). Breathing: 4s in, 4s out, five times = 40s; then six goodnights. */
export const BREATH_MS = MOTION.breathe;
export const BREATHS = 5;
export const GOODNIGHT_MS = 4500;
export const FADE_MS = MOTION.bedtimeFade;

type Phase = "breathe" | "goodnight" | "dark";

/**
 * A calm minute after the story: a breathing circle, then "goodnight to everything in the room",
 * then the screen fades to black. Shown full screen in the bedtime palette (design spec).
 */
export function Bedtime({
  p,
  s,
  childName,
  language,
  voice,
  rate,
  onDone,
}: {
  p: Palette;
  s: Strings;
  childName: string;
  language: Language;
  /** Say the lines aloud with the device voice. */
  voice: boolean;
  rate: number;
  onDone: () => void;
}) {
  const insets = useSafeAreaInsets();
  const [phase, setPhase] = useState<Phase>("breathe");
  const [step, setStep] = useState(0);
  const [reduceMotion, setReduceMotion] = useState(false);
  const scale = useRef(new Animated.Value(1)).current;
  const dark = useRef(new Animated.Value(0)).current;
  const lines = s.goodnights(childName.trim() || s.sleepyName);

  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled().then(setReduceMotion);
    const sub = AccessibilityInfo.addEventListener("reduceMotionChanged", setReduceMotion);
    return () => sub.remove();
  }, []);

  const say = (text: string) => {
    if (!voice) return;
    void Speech.stop();
    Speech.speak(text, { language: cachedVoiceLanguage(language), rate: Math.max(0.5, rate * 0.8) });
  };

  // Drive the phases with one timer per step, so Skip or leaving cleans up everything.
  useEffect(() => {
    let t: ReturnType<typeof setTimeout> | undefined;
    if (phase === "breathe") {
      say(step % 2 === 0 ? s.breatheIn : s.breatheOut);
      t = setTimeout(() => {
        if (step + 1 >= BREATHS * 2) {
          setPhase("goodnight");
          setStep(0);
        } else setStep(step + 1);
      }, BREATH_MS);
    } else if (phase === "goodnight") {
      say(lines[step]);
      t = setTimeout(() => {
        if (step + 1 >= lines.length) setPhase("dark");
        else setStep(step + 1);
      }, GOODNIGHT_MS);
    } else {
      Animated.timing(dark, { toValue: 1, duration: FADE_MS, easing: Easing.inOut(Easing.quad), useNativeDriver: true }).start();
    }
    return () => {
      if (t) clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, step]);

  // The breathing circle: 1 to 1.25 over 4s, back over 4s; still when Reduce Motion is on.
  useEffect(() => {
    if (phase !== "breathe" || reduceMotion) {
      scale.setValue(1);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(scale, { toValue: 1.25, duration: BREATH_MS, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(scale, { toValue: 1, duration: BREATH_MS, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [phase, reduceMotion, scale]);

  useEffect(() => () => void Speech.stop(), []);

  const finish = () => {
    void Speech.stop();
    onDone();
  };

  const text = phase === "breathe" ? (step % 2 === 0 ? s.breatheIn : s.breatheOut) : lines[Math.min(step, lines.length - 1)];

  return (
    <View style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }}>
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: SPACE.xl, gap: SPACE.xxl + SPACE.xs }}>
        <Animated.View
          accessible={false}
          style={{ width: 180, height: 180, borderRadius: 90, backgroundColor: p.accent, opacity: phase === "breathe" ? 0.25 : 0.12, transform: [{ scale }] }}
        />
        <Panel p={p} style={{ maxWidth: 420, width: "100%", alignItems: "center", paddingVertical: SPACE.xl }}>
          <Text accessibilityLiveRegion="polite" style={{ fontFamily: FONT, ...TYPE.title, fontSize: 22, fontWeight: "600", color: p.text, textAlign: "center" }}>
            {text}
          </Text>
        </Panel>
      </View>
      {phase !== "dark" && (
        <View style={{ position: "absolute", top: insets.top + SPACE.sm, right: SPACE.md }}>
          <Button p={p} kind="plain" title={s.skip} onPress={finish} />
        </View>
      )}
      <Animated.View pointerEvents={phase === "dark" ? "auto" : "none"} style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "#000", opacity: dark }}>
        <Pressable accessibilityRole="button" accessibilityLabel={s.tapToWake} onPress={finish} style={{ flex: 1 }} />
      </Animated.View>
    </View>
  );
}
