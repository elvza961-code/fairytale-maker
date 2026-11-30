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

export const RADIUS = 18;
export const MAX_WIDTH = 720;
