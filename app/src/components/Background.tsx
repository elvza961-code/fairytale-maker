import { useEffect, useRef, useState, type ReactNode } from "react";
import { AccessibilityInfo, Animated, Easing, StyleSheet, useWindowDimensions, View } from "react-native";
import Svg, { Circle, Defs, Ellipse, G, LinearGradient, Path, Polygon, Rect, Stop } from "react-native-svg";
import type { Scene } from "../story";
import { sceneColors, type Palette, type SceneColors } from "../theme";

/**
 * Soft illustrated scenery behind the app (see docs/DESIGN.md, "Backgrounds").
 *
 * Rules the art follows so it never fights the words:
 * - All text sits on solid Panels on top; the art has no text and no hard black lines.
 * - Detail lives at the bottom and the top corners; the middle of the screen stays calm sky.
 * - Pastel by day, deep blue at night, and amber-dimmed in Bedtime mode.
 * - One slow drift layer (40 s each way), off when Reduce Motion is on or `still` is set.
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
  const art = sceneArt(scene, palette, W, H);
  const move = drift.interpolate({ inputRange: [0, 1], outputRange: [-art.driftBy, art.driftBy] });
  const transform = art.axis === "x" ? [{ translateX: move }] : [{ translateY: move }];

  return (
    <View
      pointerEvents="none"
      style={[StyleSheet.absoluteFill, { opacity: palette.sceneOpacity }]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Svg width={W} height={H} style={StyleSheet.absoluteFill}>
        {art.base}
      </Svg>
      <Animated.View style={[StyleSheet.absoluteFill, { transform }]}>
        <Svg width={W} height={H}>{art.drift}</Svg>
      </Animated.View>
      {palette.mode === "bedtime" && <View style={[StyleSheet.absoluteFill, { backgroundColor: BEDTIME_TINT }]} />}
    </View>
  );
}

/** Amber wash over the night art in Bedtime mode: warm and dim, no blue light. */
const BEDTIME_TINT = "rgba(58,30,10,0.42)";

/** A still miniature of a scene, for the background picker in Settings. */
export function SceneThumbnail({ palette, scene, width, height }: { palette: Palette; scene: Scene; width: number; height: number }) {
  const art = sceneArt(scene, palette, width, height);
  return (
    <View style={{ width, height, overflow: "hidden" }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Svg width={width} height={height}>
        {art.base}
        {art.drift}
        {palette.mode === "bedtime" && <Rect x={0} y={0} width={width} height={height} fill={BEDTIME_TINT} />}
      </Svg>
    </View>
  );
}

interface Art {
  base: ReactNode;
  drift: ReactNode;
  axis: "x" | "y";
  driftBy: number;
}

function sceneArt(scene: Scene, palette: Palette, W: number, H: number): Art {
  const night = palette.mode !== "light";
  const c = sceneColors(scene, night);
  // One size unit: ~1 on a phone, smaller in thumbnails, capped on big screens.
  const u = Math.max(0.22, Math.min(1.5, Math.min(W, H) / 420));
  const sky = (
    <>
      <Defs>
        <LinearGradient id={`sky-${scene}`} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={c.sky[0]} />
          <Stop offset="1" stopColor={c.sky[1]} />
        </LinearGradient>
      </Defs>
      <Rect x={0} y={0} width={W} height={H} fill={`url(#sky-${scene})`} />
    </>
  );
  const ctx: Ctx = { W, H, u, c, night };
  switch (scene) {
    case "space":
      return { base: <>{sky}{space(ctx)}</>, drift: spaceDrift(ctx), axis: "y", driftBy: 14 * u };
    case "sea":
      return { base: <>{sky}{sea(ctx)}</>, drift: seaDrift(ctx), axis: "x", driftBy: 22 * u };
    case "castle":
      return { base: <>{sky}{castle(ctx)}</>, drift: clouds(ctx), axis: "x", driftBy: 24 * u };
    case "forest":
      return { base: <>{sky}{forest(ctx)}</>, drift: night ? fireflies(ctx) : clouds(ctx), axis: night ? "y" : "x", driftBy: (night ? 10 : 24) * u };
    default:
      return { base: <>{sky}{meadow(ctx)}</>, drift: <>{clouds(ctx)}{!night && butterfly(ctx, 0.3, 0.36)}</>, axis: "x", driftBy: 24 * u };
  }
}

interface Ctx {
  W: number;
  H: number;
  u: number;
  c: SceneColors;
  night: boolean;
}

/** A soft rolling hill whose top sits at y (fraction of height). */
function hill({ W, H }: Ctx, y: number, amp: number, color: string, phase = 0) {
  const top = H * y;
  const a = H * amp;
  const s = phase ? -1 : 1;
  return (
    <Path
      d={`M0 ${top} C ${W * 0.2} ${top - a * s} ${W * 0.35} ${top - a * s} ${W * 0.5} ${top} S ${W * 0.8} ${top + a * s} ${W} ${top - a * 0.4} V ${H} H 0 Z`}
      fill={color}
    />
  );
}

/** Fixed pseudo-random stars so nothing shimmers between renders. */
function stars({ W, H, u, c }: Ctx, count: number, maxY = 0.55) {
  return Array.from({ length: count }, (_, i) => {
    const x = ((i * 97 + 13) % 100) / 100;
    const y = (((i * 57 + 7) % 100) / 100) * maxY;
    const r = ((i % 3) + 1) * 0.9 * u;
    return <Circle key={`s${i}`} cx={x * W} cy={y * H} r={r} fill={c.glow} opacity={0.35 + (i % 4) * 0.12} />;
  });
}

function sunOrMoon({ W, H, u, c, night }: Ctx) {
  const x = W * 0.84;
  const y = H * 0.1;
  const r = 30 * u;
  return night ? (
    <>
      <Circle cx={x} cy={y} r={r * 1.9} fill={c.glow} opacity={0.08} />
      <Circle cx={x} cy={y} r={r} fill={c.glow} opacity={0.85} />
      <Circle cx={x + r * 0.42} cy={y - r * 0.2} r={r * 0.85} fill={c.sky[0]} />
    </>
  ) : (
    <>
      <Circle cx={x} cy={y} r={r * 1.8} fill={c.glow} opacity={0.25} />
      <Circle cx={x} cy={y} r={r} fill={c.glow} />
    </>
  );
}

function cloud(x: number, y: number, s: number, color: string, opacity: number, key: string) {
  return (
    <G key={key} opacity={opacity}>
      <Ellipse cx={x} cy={y} rx={58 * s} ry={18 * s} fill={color} />
      <Circle cx={x - 20 * s} cy={y - 10 * s} r={20 * s} fill={color} />
      <Circle cx={x + 14 * s} cy={y - 16 * s} r={26 * s} fill={color} />
    </G>
  );
}

function clouds({ W, H, u, night }: Ctx) {
  const col = night ? "#E9E4FF" : "#FFFFFF";
  const o = night ? 0.12 : 0.85;
  return (
    <>
      {cloud(W * 0.16, H * 0.14, u, col, o, "c1")}
      {cloud(W * 0.62, H * 0.24, 0.7 * u, col, o, "c2")}
      {cloud(W * 0.92, H * 0.34, 0.55 * u, col, o * 0.8, "c3")}
    </>
  );
}

function butterfly({ W, H, u, c }: Ctx, fx: number, fy: number) {
  const x = W * fx;
  const y = H * fy;
  const s = 9 * u;
  return (
    <G opacity={0.75}>
      <Ellipse cx={x - s} cy={y - s * 0.4} rx={s} ry={s * 1.3} fill={c.accentA} transform={`rotate(-25 ${x - s} ${y})`} />
      <Ellipse cx={x + s} cy={y - s * 0.4} rx={s} ry={s * 1.3} fill={c.accentA} transform={`rotate(25 ${x + s} ${y})`} />
      <Ellipse cx={x - s * 0.8} cy={y + s} rx={s * 0.7} ry={s * 0.8} fill={c.accentB} />
      <Ellipse cx={x + s * 0.8} cy={y + s} rx={s * 0.7} ry={s * 0.8} fill={c.accentB} />
      <Rect x={x - 1.2 * u} y={y - s} width={2.4 * u} height={s * 2.4} rx={1.2 * u} fill={c.near} />
    </G>
  );
}

function flower(x: number, y: number, r: number, petal: string, centre: string, key: string) {
  return (
    <G key={key}>
      {[0, 72, 144, 216, 288].map((a) => {
        const rad = (a * Math.PI) / 180;
        return <Circle key={a} cx={x + Math.cos(rad) * r} cy={y + Math.sin(rad) * r} r={r * 0.85} fill={petal} />;
      })}
      <Circle cx={x} cy={y} r={r * 0.7} fill={centre} />
    </G>
  );
}

// ---- 1. Rainbow meadow ----------------------------------------------------
function meadow(ctx: Ctx) {
  const { W, H, u, c, night } = ctx;
  const bands = c.rainbow;
  const flowers = [0.07, 0.19, 0.33, 0.47, 0.6, 0.74, 0.88, 0.97];
  return (
    <>
      {night ? stars(ctx, 36) : null}
      {sunOrMoon(ctx)}
      {bands.map((col, i) => (
        <Path
          key={col}
          d={`M ${W * 0.04 + i * 12 * u} ${H * 0.82} A ${W * 0.42 - i * 12 * u} ${H * 0.36 - i * 12 * u} 0 0 1 ${W * 0.88 - i * 12 * u} ${H * 0.82}`}
          stroke={col}
          strokeWidth={12 * u}
          fill="none"
          opacity={night ? 0.14 : 0.5}
        />
      ))}
      {hill(ctx, 0.76, 0.05, c.far)}
      {hill(ctx, 0.83, 0.04, c.mid, 1)}
      {hill(ctx, 0.9, 0.03, c.near)}
      {flowers.map((p, i) =>
        flower(W * p, H * (0.89 + (i % 3) * 0.03), 4.5 * u, i % 2 ? c.accentA : c.accentB, c.glow, `f${i}`),
      )}
    </>
  );
}

// ---- 2. Starry space ------------------------------------------------------
function space(ctx: Ctx) {
  const { W, H, u, c } = ctx;
  const px = W * 0.2;
  const py = H * 0.8;
  const pr = 70 * u;
  return (
    <>
      {stars(ctx, 60, 1)}
      {/* little moon with craters, top right */}
      <Circle cx={W * 0.82} cy={H * 0.12} r={26 * u} fill={c.glow} opacity={0.9} />
      <Circle cx={W * 0.82 - 8 * u} cy={H * 0.12 - 6 * u} r={5 * u} fill={c.sky[0]} opacity={0.18} />
      <Circle cx={W * 0.82 + 9 * u} cy={H * 0.12 + 7 * u} r={7 * u} fill={c.sky[0]} opacity={0.15} />
      {/* ringed planet, bottom left */}
      <Ellipse cx={px} cy={py} rx={pr * 1.75} ry={pr * 0.32} fill="none" stroke={c.accentB} strokeWidth={6 * u} opacity={0.55} />
      <Circle cx={px} cy={py} r={pr} fill={c.mid} />
      <Path d={`M ${px - pr} ${py + pr * 0.15} Q ${px} ${py + pr * 0.45} ${px + pr} ${py + pr * 0.15}`} stroke={c.far} strokeWidth={9 * u} fill="none" opacity={0.6} />
      <Path d={`M ${px - pr * 0.25} ${py + pr * 0.32} A ${pr * 1.75} ${pr * 0.32} 0 0 0 ${px + pr * 1.75} ${py}`} stroke={c.accentB} strokeWidth={6 * u} fill="none" opacity={0.55} />
      {/* small pink planet, bottom right */}
      <Circle cx={W * 0.84} cy={H * 0.9} r={40 * u} fill={c.near} />
      <Circle cx={W * 0.84 - 12 * u} cy={H * 0.9 - 10 * u} r={8 * u} fill={c.far} opacity={0.5} />
    </>
  );
}

function spaceDrift({ W, H, u, c }: Ctx) {
  const x = W * 0.66;
  const y = H * 0.58;
  const s = u;
  return (
    <G transform={`rotate(-30 ${x} ${y})`} opacity={0.9}>
      <Path d={`M ${x - 7 * s} ${y + 24 * s} Q ${x} ${y + 44 * s} ${x + 7 * s} ${y + 24 * s} Z`} fill={c.accentB} opacity={0.8} />
      <Path d={`M ${x - 12 * s} ${y + 10 * s} L ${x - 20 * s} ${y + 26 * s} L ${x - 10 * s} ${y + 22 * s} Z`} fill={c.accentA} />
      <Path d={`M ${x + 12 * s} ${y + 10 * s} L ${x + 20 * s} ${y + 26 * s} L ${x + 10 * s} ${y + 22 * s} Z`} fill={c.accentA} />
      <Path d={`M ${x} ${y - 28 * s} C ${x + 16 * s} ${y - 12 * s} ${x + 13 * s} ${y + 14 * s} ${x + 10 * s} ${y + 24 * s} H ${x - 10 * s} C ${x - 13 * s} ${y + 14 * s} ${x - 16 * s} ${y - 12 * s} ${x} ${y - 28 * s} Z`} fill={c.glow} />
      <Circle cx={x} cy={y - 4 * s} r={5.5 * s} fill={c.accentC} />
      <Path d={`M ${x - 6 * s} ${y - 20 * s} Q ${x} ${y - 30 * s} ${x + 6 * s} ${y - 20 * s} Z`} fill={c.accentA} />
    </G>
  );
}

// ---- 3. Under the sea -----------------------------------------------------
function sea(ctx: Ctx) {
  const { W, H, u, c, night } = ctx;
  const weed = (fx: number, h: number, key: string) => (
    <Path
      key={key}
      d={`M ${W * fx} ${H} q ${-14 * u} ${-H * h * 0.25} 0 ${-H * h * 0.5} q ${14 * u} ${-H * h * 0.25} 0 ${-H * h * 0.5}`}
      stroke={c.mid}
      strokeWidth={9 * u}
      strokeLinecap="round"
      fill="none"
    />
  );
  return (
    <>
      {/* light rays from the surface */}
      {[0.15, 0.42, 0.7].map((p, i) => (
        <Polygon
          key={`r${i}`}
          points={`${W * p},0 ${W * (p + 0.12)},0 ${W * (p + 0.28)},${H * 0.75} ${W * (p + 0.06)},${H * 0.75}`}
          fill={c.glow}
          opacity={night ? 0.03 : 0.16}
        />
      ))}
      {weed(0.06, 0.22, "w1")}
      {weed(0.12, 0.15, "w2")}
      {weed(0.9, 0.2, "w3")}
      {weed(0.95, 0.13, "w4")}
      <Path d={`M0 ${H * 0.9} Q ${W * 0.3} ${H * 0.86} ${W * 0.58} ${H * 0.9} T ${W} ${H * 0.88} V ${H} H 0 Z`} fill={c.near} />
      {/* coral and shells on the sand */}
      <Path
        d={`M ${W * 0.3} ${H * 0.9} v ${-26 * u} m 0 ${10 * u} l ${-10 * u} ${-12 * u} m ${10 * u} ${6 * u} l ${10 * u} ${-14 * u}`}
        stroke={c.accentA}
        strokeWidth={6 * u}
        strokeLinecap="round"
        fill="none"
      />
      <Circle cx={W * 0.72} cy={H * 0.9} r={14 * u} fill={c.accentB} />
      <Circle cx={W * 0.76} cy={H * 0.905} r={10 * u} fill={c.accentA} opacity={0.8} />
      <Path d={`M ${W * 0.5 - 8 * u} ${H * 0.93} a ${8 * u} ${8 * u} 0 0 1 ${16 * u} 0 Z`} fill={c.glow} opacity={0.7} />
    </>
  );
}

function fish(x: number, y: number, s: number, color: string, flip: boolean, key: string) {
  const d = flip ? -1 : 1;
  return (
    <G key={key} opacity={0.85}>
      <Ellipse cx={x} cy={y} rx={16 * s} ry={10 * s} fill={color} />
      <Polygon points={`${x - 14 * s * d},${y} ${x - 26 * s * d},${y - 9 * s} ${x - 26 * s * d},${y + 9 * s}`} fill={color} />
      <Circle cx={x + 8 * s * d} cy={y - 2 * s} r={2 * s} fill="#2B2B3A" opacity={0.6} />
    </G>
  );
}

function seaDrift({ W, H, u, c }: Ctx) {
  return (
    <>
      {fish(W * 0.22, H * 0.62, u, c.accentB, false, "f1")}
      {fish(W * 0.78, H * 0.7, 0.75 * u, c.accentA, true, "f2")}
      {fish(W * 0.58, H * 0.18, 0.6 * u, c.accentC, false, "f3")}
      {[0.1, 0.3, 0.68, 0.88].map((p, i) => (
        <Circle key={`b${i}`} cx={W * p} cy={H * (0.3 + i * 0.1)} r={(5 + i * 2) * u} fill="none" stroke={c.glow} strokeWidth={1.5 * u} opacity={0.45} />
      ))}
    </>
  );
}

// ---- 4. Fairytale castle --------------------------------------------------
function castle(ctx: Ctx) {
  const { W, H, u, c, night } = ctx;
  const cx = W * 0.7;
  const base = H * 0.8;
  const s = u;
  const tower = (x: number, w: number, h: number, roof: string, key: string) => (
    <G key={key}>
      <Rect x={x - w / 2} y={base - h} width={w} height={h} fill={c.castle} />
      <Polygon points={`${x - w / 2 - 5 * s},${base - h} ${x},${base - h - w * 1.3} ${x + w / 2 + 5 * s},${base - h}`} fill={roof} />
      <Path d={`M ${x} ${base - h - w * 1.3} v ${-16 * s}`} stroke={c.castleShade} strokeWidth={2 * s} />
      <Polygon points={`${x},${base - h - w * 1.3 - 16 * s} ${x + 14 * s},${base - h - w * 1.3 - 11 * s} ${x},${base - h - w * 1.3 - 6 * s}`} fill={c.accentC} />
      <Rect x={x - 5 * s} y={base - h + 22 * s} width={10 * s} height={14 * s} rx={5 * s} fill={c.window} opacity={night ? 0.95 : 0.7} />
    </G>
  );
  return (
    <>
      {night ? stars(ctx, 30, 0.45) : null}
      {sunOrMoon(ctx)}
      {hill(ctx, 0.72, 0.04, c.far, 1)}
      {/* keep */}
      <Rect x={cx - 52 * s} y={base - 92 * s} width={104 * s} height={92 * s} fill={c.castle} />
      {[-44, -22, 0, 22].map((dx) => (
        <Rect key={dx} x={cx + dx * s} y={base - 102 * s} width={14 * s} height={12 * s} fill={c.castle} />
      ))}
      <Path d={`M ${cx - 16 * s} ${base} v ${-28 * s} a ${16 * s} ${16 * s} 0 0 1 ${32 * s} 0 v ${28 * s} Z`} fill={c.castleShade} />
      {tower(cx - 64 * s, 34 * s, 128 * s, c.accentA, "t1")}
      {tower(cx + 64 * s, 34 * s, 128 * s, c.accentB, "t2")}
      {tower(cx, 26 * s, 150 * s, c.accentA, "t3")}
      {hill(ctx, 0.8, 0.025, c.mid)}
      <Path d={`M ${cx} ${base} C ${cx - 40 * s} ${H * 0.88} ${W * 0.35} ${H * 0.9} ${W * 0.3} ${H}`} stroke={c.path} strokeWidth={22 * s} fill="none" strokeLinecap="round" />
      {hill(ctx, 0.92, 0.02, c.near, 1)}
    </>
  );
}

// ---- 5. Enchanted forest --------------------------------------------------
function forest(ctx: Ctx) {
  const { W, H, u, c, night } = ctx;
  const pine = (fx: number, base: number, h: number, color: string, key: string) => {
    const x = W * fx;
    const y = H * base;
    const w = h * 0.42;
    return (
      <G key={key}>
        <Rect x={x - 4 * u} y={y - 10 * u} width={8 * u} height={14 * u} fill={c.trunk} />
        <Polygon points={`${x - w},${y - 6 * u} ${x},${y - h * 0.62} ${x + w},${y - 6 * u}`} fill={color} />
        <Polygon points={`${x - w * 0.78},${y - h * 0.4} ${x},${y - h} ${x + w * 0.78},${y - h * 0.4}`} fill={color} />
      </G>
    );
  };
  const round = (fx: number, base: number, r: number, color: string, key: string) => (
    <G key={key}>
      <Rect x={W * fx - 4 * u} y={H * base - r} width={8 * u} height={r} fill={c.trunk} />
      <Circle cx={W * fx} cy={H * base - r * 1.5} r={r} fill={color} />
      <Circle cx={W * fx - r * 0.6} cy={H * base - r * 1.15} r={r * 0.7} fill={color} />
      <Circle cx={W * fx + r * 0.6} cy={H * base - r * 1.15} r={r * 0.7} fill={color} />
    </G>
  );
  const mushroom = (fx: number, s: number, key: string) => {
    const x = W * fx;
    const y = H * 0.93;
    return (
      <G key={key}>
        <Rect x={x - 4 * s} y={y - 14 * s} width={8 * s} height={14 * s} rx={3 * s} fill={c.glow} opacity={night ? 0.5 : 1} />
        <Path d={`M ${x - 14 * s} ${y - 12 * s} a ${14 * s} ${12 * s} 0 0 1 ${28 * s} 0 Z`} fill={c.accentA} />
        <Circle cx={x - 5 * s} cy={y - 18 * s} r={2.2 * s} fill="#FFFFFF" opacity={night ? 0.4 : 0.9} />
        <Circle cx={x + 5 * s} cy={y - 16 * s} r={1.8 * s} fill="#FFFFFF" opacity={night ? 0.4 : 0.9} />
      </G>
    );
  };
  return (
    <>
      {night ? stars(ctx, 24, 0.35) : null}
      {sunOrMoon(ctx)}
      {hill(ctx, 0.7, 0.04, c.far)}
      {[0.04, 0.16, 0.86, 0.96].map((p, i) => pine(p, 0.76, (110 + (i % 2) * 30) * u, c.far, `bp${i}`))}
      {hill(ctx, 0.8, 0.03, c.mid, 1)}
      {round(0.1, 0.86, 30 * u, c.mid, "r1")}
      {pine(0.24, 0.88, 130 * u, c.near, "p1")}
      {pine(0.8, 0.88, 150 * u, c.near, "p2")}
      {round(0.93, 0.88, 26 * u, c.mid, "r2")}
      {hill(ctx, 0.9, 0.02, c.near)}
      {mushroom(0.38, u, "m1")}
      {mushroom(0.44, 0.7 * u, "m2")}
      {mushroom(0.68, 0.85 * u, "m3")}
    </>
  );
}

function fireflies({ W, H, u, c }: Ctx) {
  return (
    <>
      {[
        [0.2, 0.62],
        [0.34, 0.74],
        [0.58, 0.68],
        [0.74, 0.58],
        [0.88, 0.72],
        [0.48, 0.8],
      ].map(([x, y], i) => (
        <G key={`ff${i}`}>
          <Circle cx={W * x} cy={H * y} r={7 * u} fill={c.accentC} opacity={0.15} />
          <Circle cx={W * x} cy={H * y} r={2.4 * u} fill={c.accentC} opacity={0.9} />
        </G>
      ))}
    </>
  );
}
