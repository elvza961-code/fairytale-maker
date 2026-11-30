export interface Palette {
  mode: "light" | "dark" | "bedtime";
  text: string;
  textMuted: string;
  accent: string;
  onAccent: string;
  panel: string;
  panelBorder: string;
  field: string;
  chip: string;
  chipText: string;
  danger: string;
  highlight: string;
  /** Background scene colours: sky top, sky bottom, far hills, near hills, details. */
  sky: [string, string];
  hills: [string, string];
  detail: string;
  /** How strongly the scene shows through (0-1). */
  sceneOpacity: number;
  statusBar: "dark" | "light";
  /** Solid colour behind the tab bar and the bottom fade. */
  tabBar: string;
  fade: string;
}

export const LIGHT: Palette = {
  mode: "light",
  text: "#1C1C1E",
  textMuted: "#5A5A63",
  accent: "#5B4FD6",
  onAccent: "#FFFFFF",
  panel: "rgba(255,255,255,0.93)",
  panelBorder: "rgba(255,255,255,0.7)",
  field: "#F2F2F7",
  chip: "#EEEDFB",
  chipText: "#3E33B0",
  danger: "#C4314B",
  highlight: "#FFF1B8",
  sky: ["#CFE3FF", "#FDE8F1"],
  hills: ["#BFE3C7", "#9ED3AE"],
  detail: "#FFFFFF",
  sceneOpacity: 0.9,
  statusBar: "dark",
  tabBar: "#FFFFFF",
  fade: "#E4EFE3",
};

export const DARK: Palette = {
  mode: "dark",
  text: "#F5F5F7",
  textMuted: "#B1B1BA",
  accent: "#9D94FF",
  onAccent: "#14112E",
  panel: "rgba(28,28,32,0.92)",
  panelBorder: "rgba(255,255,255,0.08)",
  field: "#2C2C31",
  chip: "#2E2A52",
  chipText: "#D4D0FF",
  danger: "#FF8A9B",
  highlight: "#4A3F7A",
  sky: ["#141B3A", "#2D2150"],
  hills: ["#1E3A3A", "#173030"],
  detail: "#E9E4FF",
  sceneOpacity: 0.85,
  statusBar: "light",
  tabBar: "#1C1C20",
  fade: "#141B22",
};

export const BEDTIME: Palette = {
  mode: "bedtime",
  text: "#F3E3C9",
  textMuted: "#C9B394",
  accent: "#E2A65A",
  onAccent: "#241708",
  panel: "rgba(30,21,14,0.94)",
  panelBorder: "rgba(255,200,140,0.08)",
  field: "#3A2A1C",
  chip: "#3A2A1C",
  chipText: "#F3D3A5",
  danger: "#FF9F8A",
  highlight: "#5A3F1F",
  sky: ["#120C08", "#2A1A10"],
  hills: ["#21160E", "#1A110B"],
  detail: "#E2A65A",
  sceneOpacity: 0.55,
  statusBar: "light",
  tabBar: "#1E150E",
  fade: "#120C08",
};

// ---- Design tokens (docs/DESIGN.md) ---------------------------------------

/** 4-pt spacing scale. Use these instead of raw numbers. */
export const SPACE = { xxs: 4, xs: 8, sm: 12, md: 16, lg: 20, xl: 24, xxl: 32, xxxl: 48 } as const;

/** Corner radii: fields < buttons < panels; chips and tab pills are fully round. */
export const RADII = { field: 12, button: 14, thumb: 14, panel: 20, pill: 999 } as const;
export const RADIUS = RADII.panel;
export const MAX_WIDTH = 720;

/** Minimum touch target. Apple asks for 44; we use 48 because small hands are less precise. */
export const TOUCH = 48;

/**
 * Type scale (system font: SF Pro on iOS, Roboto on Android, system-ui on the web).
 * Sizes follow Apple's text styles; story text is larger and airier for reading aloud.
 */
export const TYPE = {
  largeTitle: { fontSize: 34, lineHeight: 41, fontWeight: "800", letterSpacing: -0.5 },
  title: { fontSize: 24, lineHeight: 30, fontWeight: "700", letterSpacing: -0.3 },
  headline: { fontSize: 17, lineHeight: 22, fontWeight: "600" },
  body: { fontSize: 16, lineHeight: 23, fontWeight: "400" },
  callout: { fontSize: 15, lineHeight: 20, fontWeight: "600" },
  caption: { fontSize: 13, lineHeight: 18, fontWeight: "500" },
  storyTitle: { fontSize: 28, lineHeight: 34, fontWeight: "800", letterSpacing: -0.4 },
  story: { fontSize: 20, lineHeight: 32, fontWeight: "400" },
} as const;

/** Motion: slow and soft. Everything respects Reduce Motion. */
export const MOTION = { press: 120, fade: 250, sheet: 350, drift: 40_000, breathe: 4_000, bedtimeFade: 3_000 } as const;

// ---- Background scenes ----------------------------------------------------

/** Colours for one illustrated scene. Night is used for dark and bedtime (bedtime adds an amber wash). */
export interface SceneColors {
  sky: [string, string];
  far: string;
  mid: string;
  near: string;
  /** Sun, moon, stars, bubbles and other light things. */
  glow: string;
  accentA: string;
  accentB: string;
  accentC: string;
  rainbow: string[];
  castle: string;
  castleShade: string;
  window: string;
  path: string;
  trunk: string;
}

const RAINBOW = ["#F7A8C4", "#FFCF94", "#FFF0A0", "#BDEBC8", "#AFD4FF", "#CDBFFF"];
const BASE_DAY = { rainbow: RAINBOW, castle: "#F4ECFF", castleShade: "#D9CCF2", window: "#B8A6E8", path: "#F6E7C1", trunk: "#B98B6B" };
const BASE_NIGHT = { rainbow: RAINBOW, castle: "#463F74", castleShade: "#37305F", window: "#FFD68A", path: "#38334F", trunk: "#3B2F2A" };

const SCENE_COLORS: Record<string, { day: SceneColors; night: SceneColors }> = {
  meadow: {
    day: { ...BASE_DAY, sky: ["#CFE6FF", "#FFF0F5"], far: "#C8E9CF", mid: "#A9DDB6", near: "#8BCF9D", glow: "#FFE29A", accentA: "#F7A8C4", accentB: "#C7B6FF", accentC: "#FFD37A" },
    night: { ...BASE_NIGHT, sky: ["#161D45", "#3A2D63"], far: "#25414B", mid: "#1F3A41", near: "#193337", glow: "#F4EBD0", accentA: "#A9789A", accentB: "#8577BE", accentC: "#B89A5A" },
  },
  space: {
    day: { ...BASE_DAY, sky: ["#C9C2FF", "#FFD6E8"], far: "#8E80E0", mid: "#A99CF0", near: "#FFB8CF", glow: "#FFF7E6", accentA: "#FF8FA3", accentB: "#FFFFFF", accentC: "#7FC8F8" },
    night: { ...BASE_NIGHT, sky: ["#0E1233", "#2A1F55"], far: "#3A2E74", mid: "#4B3C8A", near: "#6A3460", glow: "#ECE5CF", accentA: "#B0607A", accentB: "#C9C2F0", accentC: "#5E9CC8" },
  },
  sea: {
    day: { ...BASE_DAY, sky: ["#C4EDF8", "#62B5D8"], far: "#7CC3DF", mid: "#5FB98A", near: "#F6E3B4", glow: "#FFFFFF", accentA: "#FF9EAE", accentB: "#FFB45E", accentC: "#8FD3FF" },
    night: { ...BASE_NIGHT, sky: ["#11304C", "#08192C"], far: "#0E2740", mid: "#1F4A3C", near: "#2B2A26", glow: "#BFD9F0", accentA: "#6A3A48", accentB: "#7A5A3A", accentC: "#3E5D7A" },
  },
  castle: {
    day: { ...BASE_DAY, sky: ["#FFD9E6", "#FFF1D6"], far: "#D9C9F2", mid: "#B9E2C4", near: "#9DD4AE", glow: "#FFE29A", accentA: "#9E8CF0", accentB: "#F59BB8", accentC: "#FFC46B" },
    night: { ...BASE_NIGHT, sky: ["#1A1840", "#3D2A5C"], far: "#2D2852", mid: "#233A44", near: "#1C3138", glow: "#F4EBD0", accentA: "#6E5DB8", accentB: "#8A4A72", accentC: "#C79A4A" },
  },
  forest: {
    day: { ...BASE_DAY, sky: ["#D6F0E6", "#FFF6DF"], far: "#B5DEC3", mid: "#8FCBA4", near: "#6DB88A", glow: "#FFE29A", accentA: "#FF8C8C", accentB: "#FFD37A", accentC: "#FFE58A" },
    night: { ...BASE_NIGHT, sky: ["#0F2230", "#1F3340"], far: "#1D3A3C", mid: "#183234", near: "#132A2B", glow: "#F4EBD0", accentA: "#7A3A3A", accentB: "#7A6A3A", accentC: "#FFE58A" },
  },
};

export function sceneColors(scene: string, night: boolean): SceneColors {
  const set = SCENE_COLORS[scene] ?? SCENE_COLORS.meadow;
  return night ? set.night : set.day;
}
