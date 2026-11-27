import { createRequire } from "node:module";
import { readFile } from "node:fs/promises";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const { version } = JSON.parse(await readFile(new URL("../package.json", import.meta.url), "utf8"));
export const embedBuildOptions = {
  entryPoints: [fileURLToPath(new URL("../src/embed.tsx", import.meta.url))],
  bundle: true,
  format: "iife",
  platform: "browser",
  target: ["es2022"],
  minify: true,
  legalComments: "eof",
  loader: { ".css": "text" },
  alias: {
    "@norilu/client": fileURLToPath(new URL("../../client/src/index.ts", import.meta.url)),
    react: dirname(require.resolve("react/package.json")),
    "react-dom": dirname(require.resolve("react-dom/package.json")),
  },
  define: {
    "process.env.NODE_ENV": '"production"',
    __NORILU_VERSION__: JSON.stringify(version),
  },
  banner: { js: `/* Norilu embed ${version} */` },
};
