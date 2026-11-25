/** Portable tokens shared with @norilu/client; no renderer or platform state. */
export const defaultNoriluTheme = {
  version: 1,
  mode: "auto",
  colors: {
    background: "#fafaf8",
    surface: "#ffffff",
    surfaceSubtle: "#efeeea",
    border: "#e3e1dc",
    text: "#18181b",
    textMuted: "#52525b",
    accent: "#4338ca",
    accentForeground: "#ffffff",
    danger: "#dc2626",
    success: "#2d6344",
  },
  radius: { sm: 6, md: 10, lg: 14 },
  spacing: { unit: 4 },
  typography: {
    fontFamily: "Inter",
    monoFontFamily: "JetBrains Mono",
    baseSize: 14,
    fontStylesheetUrl: null as string | null,
  },
} satisfies {
  version: number;
  mode: string;
  colors: Record<string, string>;
  radius: Record<string, number>;
  spacing: Record<string, number>;
  typography: {
    fontFamily: string;
    monoFontFamily: string;
    baseSize: number;
    fontStylesheetUrl: string | null;
  };
};
export type ThemeTokens = typeof defaultNoriluTheme;
export type ThemeOverrides = {
  [K in "colors" | "radius" | "spacing" | "typography"]?: Partial<ThemeTokens[K]>;
};
export type NoriluTheme = ThemeOverrides & {
  version?: 1;
  mode?: "light" | "dark" | "auto";
  light?: ThemeOverrides;
  dark?: ThemeOverrides;
};
export type ResolvedNoriluTheme = Omit<ThemeTokens, "version" | "mode"> & {
  version: 1;
  mode: "light" | "dark";
};

export const themeHexPattern = /^#(?:[\da-f]{3}|[\da-f]{6})$/i;
export function isAllowedFontStylesheetUrl(value: string) {
  try {
    const url = new URL(value);
    return (
      url.protocol === "https:" &&
      url.hostname === "fonts.googleapis.com" &&
      !url.port &&
      !url.username &&
      !url.password &&
      !url.hash &&
      ["/css", "/css2"].includes(url.pathname)
    );
  } catch {
    return false;
  }
}
function luminance(color: string) {
  if (!themeHexPattern.test(color))
    throw new Error("Theme colors must use 3 or 6 digit hex values");
  const hex =
    color.slice(1).length === 3
      ? color
          .slice(1)
          .split("")
          .map((c) => c + c)
          .join("")
      : color.slice(1);
  const rgb = [0, 2, 4].map((i) => {
    const n = parseInt(hex.slice(i, i + 2), 16) / 255;
    return n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
}
export function contrastRatio(first: string, second: string) {
  const a = luminance(first),
    b = luminance(second);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}
export function computeAccentForeground(accent: string) {
  return contrastRatio(accent, "#ffffff") >= contrastRatio(accent, "#000000")
    ? "#ffffff"
    : "#000000";
}
export function resolveNoriluTheme(
  local: NoriluTheme = {},
  space: NoriluTheme = {},
  colorScheme: "light" | "dark" = "light",
): ResolvedNoriluTheme {
  const mode = local.mode ?? space.mode ?? "auto";
  if (
    !["auto", "light", "dark"].includes(mode) ||
    (local.version !== undefined && local.version !== 1) ||
    (space.version !== undefined && space.version !== 1)
  )
    throw new Error("Unsupported Norilu theme");
  const scheme = mode === "auto" ? colorScheme : mode;
  const dark: ThemeOverrides = {
    colors: {
      background: "#18181b",
      surface: "#242427",
      surfaceSubtle: "#303034",
      border: "#45454b",
      text: "#fafaf8",
      textMuted: "#bcbcc5",
      accent: "#a5b4fc",
      accentForeground: "#000000",
      danger: "#f87171",
      success: "#86efac",
    },
  };
  const layers = [
    scheme === "dark" ? dark : {},
    space,
    space[scheme] ?? {},
    local,
    local[scheme] ?? {},
  ];
  const result: ResolvedNoriluTheme = {
    ...defaultNoriluTheme,
    version: 1,
    mode: scheme,
    colors: { ...defaultNoriluTheme.colors },
    radius: { ...defaultNoriluTheme.radius },
    spacing: { ...defaultNoriluTheme.spacing },
    typography: { ...defaultNoriluTheme.typography },
  };
  for (const layer of layers) {
    for (const key of ["colors", "radius", "spacing", "typography"] as const) {
      Object.assign(result[key], layer[key]);
    }
    if (layer.colors?.accent && !layer.colors.accentForeground)
      result.colors.accentForeground = computeAccentForeground(layer.colors.accent);
  }
  for (const color of Object.values(result.colors)) luminance(color);
  for (const value of [
    ...Object.values(result.radius),
    ...Object.values(result.spacing),
    result.typography.baseSize,
  ]) {
    if (!Number.isFinite(value) || value < 0 || value > 512)
      throw new Error("Theme dimensions must be numbers from 0 to 512");
  }
  if (result.typography.baseSize < 8 || result.spacing.unit < 1)
    throw new Error("Theme base size must be at least 8 and spacing unit at least 1");
  for (const family of [result.typography.fontFamily, result.typography.monoFontFamily]) {
    if (!family || family.length > 120 || /[\u0000-\u001f\u007f;{}<>]/.test(family))
      throw new Error("Invalid font family");
  }
  if (
    result.typography.fontStylesheetUrl !== null &&
    !isAllowedFontStylesheetUrl(result.typography.fontStylesheetUrl)
  )
    throw new Error("Font stylesheets must use the allowed HTTPS Google Fonts endpoint");
  if (contrastRatio(result.colors.accent, result.colors.accentForeground) < 4.5)
    result.colors.accentForeground = computeAccentForeground(result.colors.accent);
  return result;
}
/** Web adapter: callers apply these values to their own provider root. */
export function themeToCssVars(theme: ResolvedNoriluTheme): Record<string, string> {
  const output: Record<string, string> = {};
  const kebab = (value: string) => value.replace(/[A-Z]/g, (letter) => "-" + letter.toLowerCase());
  for (const [key, value] of Object.entries(theme.colors)) output["--norilu-" + kebab(key)] = value;
  for (const [key, value] of Object.entries(theme.radius))
    output["--norilu-radius-" + key] = value + "px";
  output["--norilu-spacing-unit"] = theme.spacing.unit + "px";
  output["--norilu-font-family"] = JSON.stringify(theme.typography.fontFamily);
  output["--norilu-mono-font-family"] = JSON.stringify(theme.typography.monoFontFamily);
  output["--norilu-base-size"] = theme.typography.baseSize + "px";
  return output;
}
