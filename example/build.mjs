import { execFileSync } from "node:child_process";
import { cp, mkdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const [destination] = process.argv.slice(2);
if (!destination) throw new Error("Pass a new output directory for the browser example.");
const output = resolve(destination);
const entry = fileURLToPath(new URL("./web/main.tsx", import.meta.url));

execFileSync(
  process.execPath,
  [
    fileURLToPath(new URL("../node_modules/typescript/bin/tsc", import.meta.url)),
    "--noEmit",
    "--strict",
    "--target",
    "ES2022",
    "--module",
    "ESNext",
    "--moduleResolution",
    "Bundler",
    "--jsx",
    "react-jsx",
    entry,
  ],
  { stdio: "inherit" },
);
await mkdir(output, { recursive: true });
await build({
  entryPoints: [entry],
  outfile: join(output, "main.js"),
  bundle: true,
  format: "esm",
  platform: "browser",
  target: "es2022",
  jsx: "automatic",
  minify: true,
});
await cp(new URL("./web/index.html", import.meta.url), join(output, "index.html"));
