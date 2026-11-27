import { build } from "esbuild";
import { embedBuildOptions } from "./embed-options.mjs";
import { execFileSync } from "node:child_process";
import { copyFile, mkdir, readdir, readFile, writeFile, rm } from "node:fs/promises";
import { join } from "node:path";

await rm("dist", { recursive: true, force: true });

for (const format of ["esm", "cjs"]) {
  execFileSync(
    "tsc",
    format === "esm"
      ? [
          "--module",
          "ESNext",
          "--moduleResolution",
          "Bundler",
          "--rootDir",
          "src",
          "--outDir",
          "dist/esm",
        ]
      : ["-p", "tsconfig.cjs.json"],
    { stdio: "inherit" },
  );
  await mkdir("dist/" + format, { recursive: true });
  await writeFile(
    "dist/" + format + "/package.json",
    JSON.stringify({ type: format === "esm" ? "module" : "commonjs" }) + "\n",
  );
  if (format === "esm")
    for (const file of await readdir("dist/esm")) {
      if (!file.endsWith(".js") && !file.endsWith(".d.ts")) continue;
      const path = join("dist/esm", file);
      const content = await readFile(path, "utf8");
      await writeFile(
        path,
        content.replace(/\b(from\s+["']|import\s*\(\s*["'])(\.\.?\/[^"']+)(["'])/g, "$1$2.js$3"),
      );
    }
}

await copyFile("src/styles.css", "dist/styles.css");

await build({ ...embedBuildOptions, outfile: "dist/embed.js" });
