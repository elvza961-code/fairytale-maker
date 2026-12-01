import { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Animated, BackHandler, Easing, Platform } from "react-native";
import { fadeTimings } from "./phoneLogic";

/**
 * Fade the app in once it is ready (after the splash), and fade it out to black
 * when Android's back button closes the app from Home (UAT P1, P2). On other
 * screens, back goes to the previous screen instead of closing the app.
 */
export function useAppFade(ready: boolean, bedtime: boolean, onBack: () => "exit" | "handled") {
  const content = useRef(new Animated.Value(0)).current;
  const scene = useRef(new Animated.Value(0)).current;
  const rise = useRef(new Animated.Value(8)).current;
  const overlay = useRef(new Animated.Value(0)).current;
  const [reduceMotion, setReduceMotion] = useState(false);
  const exiting = useRef(false);
  const backRef = useRef(onBack);
  backRef.current = onBack;

  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled().then(setReduceMotion).catch(() => {});
    const sub = AccessibilityInfo.addEventListener("reduceMotionChanged", setReduceMotion);
    return () => sub.remove();
  }, []);

  useEffect(() => {
    if (!ready) return;
    const t = fadeTimings(bedtime, reduceMotion);
    rise.setValue(t.rise);
    const ease = Easing.out(Easing.cubic);
    Animated.parallel([
      Animated.timing(content, { toValue: 1, duration: t.inContent, easing: ease, useNativeDriver: Platform.OS !== "web" }),
      Animated.timing(rise, { toValue: 0, duration: t.inContent, easing: ease, useNativeDriver: Platform.OS !== "web" }),
      Animated.timing(scene, { toValue: 1, duration: t.inScene, easing: ease, useNativeDriver: Platform.OS !== "web" }),
    ]).start();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);

  useEffect(() => {
    if (Platform.OS !== "android") return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (backRef.current() === "handled") return true;
      if (exiting.current) return true;
      exiting.current = true;
      const t = fadeTimings(bedtime, reduceMotion);
      const ease = Easing.in(Easing.cubic);
      let done = false;
      const leave = () => {
        if (done) return;
        done = true;
        BackHandler.exitApp();
      };
      Animated.parallel([
        Animated.timing(content, { toValue: 0, duration: t.outContent, easing: ease, useNativeDriver: true }),
        Animated.timing(overlay, { toValue: 1, duration: t.outOverlay, easing: ease, useNativeDriver: true }),
      ]).start(leave);
      // Never hold the back button longer than 600 ms.
      setTimeout(leave, 600);
      return true;
    });
    return () => sub.remove();
  }, [bedtime, reduceMotion, content, overlay]);

  return {
    contentStyle: { opacity: content, transform: [{ translateY: rise }] },
    sceneStyle: { opacity: scene },
    overlayStyle: { opacity: overlay },
  };
}
