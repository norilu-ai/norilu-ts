import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, mkdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const temporary = await mkdtemp(join(tmpdir(), "norilu-sdk-pack-"));
try {
  const archives = [];
  let version;
  for (const name of ["client", "server", "react"]) {
    const [packed] = JSON.parse(
      execFileSync(
        "npm",
        ["pack", "--workspace", `@norilu/${name}`, "--pack-destination", temporary, "--json"],
        { encoding: "utf8" },
      ),
    );
    const archive = join(temporary, packed.filename);
    const manifest = JSON.parse(
      execFileSync("tar", ["-xOf", archive, "package/package.json"], { encoding: "utf8" }),
    );
    version ??= manifest.version;
    assert.equal(manifest.version, version);
    assert.equal(manifest.publishConfig.access, "public");
    assert.equal(manifest.publishConfig.registry, "https://registry.npmjs.org/");
    for (const group of ["dependencies", "optionalDependencies", "peerDependencies"])
      for (const specifier of Object.values(manifest[group] ?? {}))
        assert.doesNotMatch(specifier, /^(file|workspace|link):/);
    if (name === "react") assert.equal(manifest.dependencies["@norilu/client"], version);
    assert.ok(packed.files.some((file) => file.path === "dist/esm/index.js"));
    assert.ok(packed.files.some((file) => file.path === "dist/cjs/index.js"));
    archives.push(archive);
  }
  const consumer = join(temporary, "consumer");
  await mkdir(consumer);
  execFileSync(
    "npm",
    [
      "install",
      "--prefix",
      consumer,
      "--ignore-scripts",
      "--no-audit",
      "--no-fund",
      ...archives,
      "react@19",
    ],
    { stdio: "inherit" },
  );
  execFileSync(
    process.execPath,
    [
      "--input-type=module",
      "-e",
      'await Promise.all(["@norilu/client", "@norilu/server", "@norilu/react"].map((name) => import(name)))',
    ],
    { cwd: consumer, stdio: "inherit" },
  );
  execFileSync(
    process.execPath,
    [
      "-e",
      'for (const name of ["@norilu/client", "@norilu/server", "@norilu/react"]) require(name)',
    ],
    { cwd: consumer, stdio: "inherit" },
  );
  console.log("Packed SDKs install and load through ESM and CommonJS in a clean consumer.");
} finally {
  await rm(temporary, { recursive: true, force: true });
}
