import assert from "node:assert/strict";
import { test } from "node:test";
import {
  computeAccentForeground,
  contrastRatio,
  resolveNoriluTheme,
  themeToCssVars,
} from "../dist/esm/index.js";

test("WCAG foreground uses relative luminance, including saturated colors and midtones", () => {
  assert.equal(computeAccentForeground("#000"), "#ffffff");
  assert.equal(computeAccentForeground("#fff"), "#000000");
  assert.equal(computeAccentForeground("#ff0000"), "#000000");
  assert.equal(computeAccentForeground("#00ff00"), "#000000");
  assert.equal(computeAccentForeground("#0000ff"), "#ffffff");
  assert.equal(contrastRatio("#000", "#fff"), 21);
  assert.ok(contrastRatio("#777777", computeAccentForeground("#777777")) >= 4.5);
});
test("theme merges space and local scheme layers, preserves input and corrects unreadable foreground", () => {
  const space = {
    colors: { accent: "#123456", background: "#eeeeee" },
    radius: { sm: 2 },
    dark: { colors: { background: "#101010" } },
  };
  const local = {
    mode: "auto",
    colors: { accent: "#fefefe", accentForeground: "#ffffff" },
    radius: { md: 12 },
    dark: { radius: { lg: 20 } },
  };
  const before = JSON.stringify({ space, local });
  const theme = resolveNoriluTheme(local, space, "dark");
  assert.equal(theme.mode, "dark");
  assert.equal(theme.colors.background, "#101010");
  assert.equal(theme.colors.accent, "#fefefe");
  assert.equal(theme.colors.accentForeground, "#000000");
  assert.deepEqual(theme.radius, { sm: 2, md: 12, lg: 20 });
  assert.equal(JSON.stringify({ space, local }), before);
  const css = themeToCssVars(theme);
  assert.equal(css["--norilu-radius-md"], "12px");
  assert.equal(css["--norilu-accent"], "#fefefe");
  assert.equal(
    resolveNoriluTheme({ colors: { accent: "#000000", accentForeground: "#eeeeee" } }).colors
      .accentForeground,
    "#eeeeee",
  );
});
test("portable tokens reject CSS values, non-finite dimensions, unsafe URLs and font injection", () => {
  for (const colors of [{ accent: "var(--accent)" }, { background: "red" }, { accent: "#12" }])
    assert.throws(() => resolveNoriluTheme({ colors }));
  for (const md of ["10px", NaN, -1, Infinity])
    assert.throws(() => resolveNoriluTheme({ radius: { md } }));
  for (const fontStylesheetUrl of [
    "http://fonts.googleapis.com/css2?family=Inter",
    "https://evil.example/css",
    "https://fonts.googleapis.com.evil.example/css2",
    "https://user@fonts.googleapis.com/css2",
    "https://fonts.googleapis.com/css2#secret",
  ])
    assert.throws(() => resolveNoriluTheme({ typography: { fontStylesheetUrl } }));
  assert.match(
    resolveNoriluTheme({
      typography: { fontStylesheetUrl: "https://fonts.googleapis.com/css2?family=Inter" },
    }).typography.fontStylesheetUrl,
    /^https:/,
  );
  assert.throws(() => resolveNoriluTheme({ typography: { fontFamily: "x; color:red" } }));
});
