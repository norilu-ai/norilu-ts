import assert from "node:assert/strict";
import { test } from "node:test";
import {
  NoriluClientError,
  computeAccentForeground,
  contrastRatio,
  createNoriluClient,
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

test("client.getTheme fetches GET /api/embed/v1/theme with browser token and validates returned tokens", async () => {
  const requests = [];
  const client = createNoriluClient({
    baseUrl: "https://app.example.test",
    getToken: async () => "nrl_bt_theme_token",
    transport: async (url, init) => {
      requests.push({ url: String(url), auth: new Headers(init?.headers).get("authorization") });
      return Response.json({
        version: 1,
        mode: "auto",
        colors: { accent: "#1d4ed8" },
        dark: { colors: { accent: "#93c5fd" } },
      });
    },
  });

  const theme = await client.getTheme();
  assert.equal(requests.length, 1);
  assert.equal(requests[0].url, "https://app.example.test/api/embed/v1/theme");
  assert.equal(requests[0].auth, "Bearer nrl_bt_theme_token");
  assert.equal(resolveNoriluTheme({}, theme, "light").colors.accent, "#1d4ed8");
  assert.equal(resolveNoriluTheme({}, theme, "dark").colors.accent, "#93c5fd");
  client.dispose();

  const malformed = createNoriluClient({
    baseUrl: "https://app.example.test",
    getToken: async () => "nrl_bt_theme_token",
    transport: async () => Response.json({ colors: { accent: "not-a-hex" } }),
  });
  await assert.rejects(
    () => malformed.getTheme(),
    (error) => error instanceof NoriluClientError && error.code === "invalid_response",
  );
  malformed.dispose();
});
