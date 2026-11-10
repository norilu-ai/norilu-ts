import { readFile, writeFile } from "node:fs/promises";

const directory = new URL("../", import.meta.url);
const read = async (path) => JSON.parse(await readFile(new URL(path, directory), "utf8"));
const write = (path, value) => writeFile(new URL(path, directory), JSON.stringify(value, null, 2) + "\n");

const [command, value, ...extra] = process.argv.slice(2);
const setting = command === "set";
if ((!setting && command !== "check") || (setting && !value) || extra.length) {
  throw new Error("Use version:set -- <version> or version:check -- [tag]");
}

const root = await read("package.json");
const version = setting ? value : root.version;
if (!/^(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)(?:-preview\.[1-9]\d*)?$/.test(version)) {
  throw new Error("Use a version such as 0.1.0-preview.3 or 1.0.0");
}
if (!setting && value && value !== `v${version}`) {
  throw new Error(`Tag ${value} must match the package version v${version}`);
}

const workspaces = await Promise.all(root.workspaces.map(async (path) => ({
  path, manifest: await read(`${path}/package.json`),
})));
const names = new Set(workspaces.map(({ manifest }) => manifest.name));
const lock = await read("package-lock.json");
const projects = [{ path: "", manifest: root }, ...workspaces];

function pin(record, key, location) {
  if (setting) record[key] = version;
  else if (record[key] !== version) throw new Error(`${location} must be ${version}, found ${record[key]}`);
}

pin(lock, "version", "package-lock.json");
for (const { path, manifest } of projects) {
  const label = path || "root";
  const locked = lock.packages[path];
  if (!locked) throw new Error(`Missing ${label} in package-lock.json`);
  pin(manifest, "version", `${label} package version`);
  pin(locked, "version", `${label} lockfile version`);

  for (const field of ["dependencies", "devDependencies", "optionalDependencies", "peerDependencies"]) {
    const deps = manifest[field] ?? {};
    const resolved = locked[field] ?? {};
    for (const name of Object.keys(deps).filter((name) => names.has(name))) {
      pin(deps, name, `${label} dependency ${name}`);
      pin(resolved, name, `${label} lockfile dependency ${name}`);
    }
    if (setting && Object.keys(resolved).length) locked[field] = resolved;
  }
}

if (setting) {
  for (const { path, manifest } of projects) await write(path ? `${path}/package.json` : "package.json", manifest);
  await write("package-lock.json", lock);
}
console.log(`Norilu TypeScript SDK v${version}`);
