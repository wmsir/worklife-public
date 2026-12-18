export type LwThemeMode = "classic" | "warm" | "sage";
export type LwFontScale = "normal" | "comfort" | "large";

export interface LwAppearancePrefs {
  theme: LwThemeMode;
  fontScale: LwFontScale;
}

const APPEARANCE_KEY = "lw.appearance.v1";

export const DEFAULT_APPEARANCE: LwAppearancePrefs = {
  theme: "classic",
  fontScale: "normal",
};

export const THEME_OPTIONS: {
  id: LwThemeMode;
  label: string;
  desc: string;
  swatch: string;
  border: string;
}[] = [
  {
    id: "classic",
    label: "纯净清爽白",
    desc: "经典现代浅灰画布，清爽高对比",
    swatch: "#f5f7fa",
    border: "#e2e8f0",
  },
  {
    id: "warm",
    label: "暖纸护眼米",
    desc: "低蓝光羊皮纸暖底，久看更柔和",
    swatch: "#f6f1e6",
    border: "#e5dcc8",
  },
  {
    id: "sage",
    label: "豆沙护眼绿",
    desc: "经典柔和青绿底色，缓解视觉疲劳",
    swatch: "#eef5f0",
    border: "#d5e4d9",
  },
];

export const FONT_SCALE_OPTIONS: { id: LwFontScale; label: string; pct: string }[] = [
  { id: "normal", label: "标准紧凑", pct: "100%" },
  { id: "comfort", label: "舒适阅读", pct: "106%" },
  { id: "large", label: "大字清晰", pct: "112%" },
];

export function loadAppearancePrefs(): LwAppearancePrefs {
  if (typeof window === "undefined") return { ...DEFAULT_APPEARANCE };
  try {
    const raw = window.localStorage.getItem(APPEARANCE_KEY);
    if (!raw) return { ...DEFAULT_APPEARANCE };
    const p = JSON.parse(raw) as Partial<LwAppearancePrefs>;
    const theme: LwThemeMode =
      p.theme === "warm" || p.theme === "sage" || p.theme === "classic"
        ? p.theme
        : "classic";
    const fontScale: LwFontScale =
      p.fontScale === "comfort" || p.fontScale === "large" || p.fontScale === "normal"
        ? p.fontScale
        : "normal";
    return { theme, fontScale };
  } catch {
    return { ...DEFAULT_APPEARANCE };
  }
}

export function applyAppearancePrefs(prefs: LwAppearancePrefs) {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  root.setAttribute("data-lw-theme", prefs.theme);
  root.setAttribute("data-lw-scale", prefs.fontScale);
}

export function saveAppearancePrefs(prefs: LwAppearancePrefs) {
  applyAppearancePrefs(prefs);
  try {
    window.localStorage.setItem(APPEARANCE_KEY, JSON.stringify(prefs));
  } catch {
    // ignore storage errors
  }
}

export function initAppearanceOnStartup() {
  applyAppearancePrefs(loadAppearancePrefs());
}
