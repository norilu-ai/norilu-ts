import { execFileSync } from "node:child_process";
import { mkdir, readdir, readFile, writeFile, rm } from "node:fs/promises";
import { join } from "node:path";

await rm("dist", { recursive: true, force: true });

for (const format of ["esm", "cjs"]) {
  execFileSync(
    "tsc",
    [
      "--module",
      format === "esm" ? "ESNext" : "CommonJS",
      "--moduleResolution",
      format === "esm" ? "Bundler" : "Node",
      "--outDir",
      "dist/" + format,
    ],
    { stdio: "inherit" },
  );
  await mkdir("dist/" + format, { recursive: true });
  await writeFile(
    "dist/" + format + "/package.json",
    JSON.stringify({ type: format === "esm" ? "module" : "commonjs" }) + "\n",
  );
  // Native ESM needs extensions in imports and emitted import() type queries.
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
