import { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Animated, Easing, StyleSheet, useWindowDimensions, View } from "react-native";
import Svg, { Circle, Defs, Ellipse, LinearGradient, Path, Polygon, Rect, Stop } from "react-native-svg";
import type { Scene } from "../story";
import type { Palette } from "../theme";

/**
 * Soft illustrated scenery behind the app. Deliberately low-detail and muted:
 * all text sits on solid panels on top, so the art never competes with words.
 * Motion is one slow drift layer, off when Reduce Motion is on or `still` is set.
 */
export function Background({ palette, scene, still }: { palette: Palette; scene: Scene; still?: boolean }) {
  const { width, height } = useWindowDimensions();
  const drift = useRef(new Animated.Value(0)).current;
  const [reduceMotion, setReduceMotion] = useState(false);

  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(setReduceMotion).catch(() => {});
    const sub = AccessibilityInfo.addEventListener("reduceMotionChanged", setReduceMotion);
    return () => sub.remove();
  }, []);

  const animate = !reduceMotion && !still;
  useEffect(() => {
    if (!animate) {
      drift.stopAnimation();
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(drift, { toValue: 1, duration: 40_000, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(drift, { toValue: 0, duration: 40_000, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [animate, drift]);

  const W = width;
  const H = Math.max(height, 600);
  const night = palette.mode !== "light" || scene === "space";
  const tx = drift.interpolate({ inputRange: [0, 1], outputRange: [-24, 24] });

  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { opacity: palette.sceneOpacity }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Svg width={W} height={H} style={StyleSheet.absoluteFill}>
        <Defs>
          <LinearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={scene === "sea" && palette.mode === "light" ? "#BFE6F5" : palette.sky[0]} />
            <Stop offset="1" stopColor={scene === "sea" && palette.mode === "light" ? "#7CC3DF" : palette.sky[1]} />
          </LinearGradient>
        </Defs>
        <Rect x={0} y={0} width={W} height={H} fill="url(#sky)" />
        {night && <Stars W={W} H={H} color={palette.detail} />}
        {night ? (
          <Circle cx={W * 0.82} cy={H * 0.12} r={Math.min(W, H) * 0.06} fill={palette.detail} opacity={0.5} />
        ) : (
          <Circle cx={W * 0.82} cy={H * 0.12} r={Math.min(W, H) * 0.07} fill="#FFE7A3" opacity={0.7} />
        )}
        <SceneArt scene={scene} W={W} H={H} palette={palette} />
      </Svg>
      {scene !== "space" && scene !== "sea" && (
        <Animated.View style={[StyleSheet.absoluteFill, { transform: [{ translateX: tx }] }]}>
          <Svg width={W} height={H}>
            <Cloud x={W * 0.12} y={H * 0.16} s={1} color={palette.detail} />
            <Cloud x={W * 0.6} y={H * 0.26} s={0.7} color={palette.detail} />
            {palette.mode === "light" && <Balloon x={W * 0.3} y={H * 0.34} color={palette.accent} />}
          </Svg>
        </Animated.View>
      )}
      {scene === "sea" && (
        <Animated.View style={[StyleSheet.absoluteFill, { transform: [{ translateY: tx }] }]}>
          <Svg width={W} height={H}>
            {[0.15, 0.3, 0.7, 0.85].map((p, i) => (
              <Circle key={i} cx={W * p} cy={H * (0.35 + i * 0.08)} r={6 + i * 2} fill="none" stroke={palette.detail} strokeWidth={2} opacity={0.35} />
            ))}
          </Svg>
        </Animated.View>
      )}
    </View>
  );
}

function Stars({ W, H, color }: { W: number; H: number; color: string }) {
  // Fixed pseudo-random layout so it doesn't shimmer between renders.
  const pts = Array.from({ length: 40 }, (_, i) => [((i * 97) % 100) / 100, ((i * 57) % 60) / 100, (i % 3) + 1] as const);
  return (
    <>
      {pts.map(([x, y, r], i) => (
        <Circle key={i} cx={x * W} cy={y * H} r={r} fill={color} opacity={0.35 + (i % 4) * 0.1} />
      ))}
    </>
  );
}

function Balloon({ x, y, color }: { x: number; y: number; color: string }) {
  return (
    <>
      <Ellipse cx={x} cy={y} rx={22} ry={27} fill={color} opacity={0.35} />
      <Path d={`M ${x - 16} ${y + 16} L ${x - 6} ${y + 40} M ${x + 16} ${y + 16} L ${x + 6} ${y + 40}`} stroke={color} strokeWidth={1.5} opacity={0.35} />
      <Rect x={x - 7} y={y + 40} width={14} height={10} rx={2} fill={color} opacity={0.4} />
    </>
  );
}

function Cloud({ x, y, s, color }: { x: number; y: number; s: number; color: string }) {
  return (
    <>
      <Ellipse cx={x} cy={y} rx={60 * s} ry={22 * s} fill={color} opacity={0.6} />
      <Ellipse cx={x + 30 * s} cy={y - 14 * s} rx={36 * s} ry={22 * s} fill={color} opacity={0.6} />
      <Ellipse cx={x - 24 * s} cy={y - 8 * s} rx={28 * s} ry={18 * s} fill={color} opacity={0.6} />
    </>
  );
}

function SceneArt({ scene, W, H, palette }: { scene: Scene; W: number; H: number; palette: Palette }) {
  const [far, near] = palette.hills;
  const hill = (y: number, amp: number, color: string) => (
    <Path d={`M0 ${H * y} Q ${W * 0.25} ${H * (y - amp)} ${W * 0.5} ${H * y} T ${W} ${H * y} V ${H} H 0 Z`} fill={color} />
  );
  switch (scene) {
    case "space":
      return (
        <>
          <Circle cx={W * 0.18} cy={H * 0.72} r={W * 0.22} fill={palette.mode === "light" ? "#C9B8F5" : "#4B3C8A"} opacity={0.7} />
          <Ellipse cx={W * 0.18} cy={H * 0.72} rx={W * 0.34} ry={W * 0.05} fill="none" stroke={palette.detail} strokeWidth={3} opacity={0.4} />
          <Circle cx={W * 0.78} cy={H * 0.88} r={W * 0.12} fill={palette.mode === "light" ? "#F7C6D9" : "#5A2F55"} opacity={0.7} />
        </>
      );
    case "sea":
      return (
        <>
          <Path d={`M0 ${H * 0.85} Q ${W * 0.3} ${H * 0.8} ${W * 0.6} ${H * 0.86} T ${W} ${H * 0.84} V ${H} H 0 Z`} fill={palette.mode === "light" ? "#F4E2B8" : "#2B2A22"} />
          {[0.1, 0.16, 0.86, 0.92].map((p, i) => (
            <Path key={i} d={`M ${W * p} ${H} q -12 -${H * 0.08} 0 -${H * 0.16} q 12 -${H * 0.06} 0 -${H * 0.12}`} stroke={palette.mode === "light" ? "#6DB68A" : "#2E5A45"} strokeWidth={8} fill="none" strokeLinecap="round" opacity={0.7} />
          ))}
        </>
      );
    case "castle": {
      const cx = W * 0.72;
      const base = H * 0.78;
      const c = palette.mode === "light" ? "#E6D7F5" : "#3A3160";
      return (
        <>
          {hill(0.8, 0.06, far)}
          <Rect x={cx - 60} y={base - 90} width={120} height={90} fill={c} />
          <Rect x={cx - 85} y={base - 130} width={34} height={130} fill={c} />
          <Rect x={cx + 51} y={base - 130} width={34} height={130} fill={c} />
          <Polygon points={`${cx - 90},${base - 130} ${cx - 68},${base - 170} ${cx - 46},${base - 130}`} fill={palette.accent} opacity={0.5} />
          <Polygon points={`${cx + 46},${base - 130} ${cx + 68},${base - 170} ${cx + 90},${base - 130}`} fill={palette.accent} opacity={0.5} />
          {hill(0.88, 0.04, near)}
        </>
      );
    }
    case "forest":
      return (
        <>
          {hill(0.78, 0.07, far)}
          {[0.08, 0.2, 0.8, 0.92].map((p, i) => (
            <Polygon key={i} points={`${W * p - 30},${H * 0.84} ${W * p},${H * (0.66 - (i % 2) * 0.04)} ${W * p + 30},${H * 0.84}`} fill={near} />
          ))}
          {hill(0.88, 0.05, near)}
        </>
      );
    default:
      return (
        <>
          {["#F7B5C8", "#FFD59E", "#FFF1A8", "#BDEBC8", "#B8D8FF", "#D3C4FF"].map((c, i) => (
            <Path
              key={c}
              d={`M ${W * 0.05 + i * 14} ${H * 0.8} A ${W * 0.4 - i * 14} ${H * 0.42 - i * 14} 0 0 1 ${W * 0.85 - i * 14} ${H * 0.8}`}
              stroke={c}
              strokeWidth={14}
              fill="none"
              opacity={palette.mode === "light" ? 0.45 : 0.15}
            />
          ))}
          {hill(0.78, 0.07, far)}
          {hill(0.88, 0.05, near)}
          {[0.15, 0.35, 0.62, 0.85].map((p, i) => (
            <Circle key={i} cx={W * p} cy={H * (0.92 + (i % 2) * 0.03)} r={5} fill={["#F7B5C8", "#FFE08A", "#C6B8FF", "#FFFFFF"][i]} opacity={0.8} />
          ))}
        </>
      );
  }
}
