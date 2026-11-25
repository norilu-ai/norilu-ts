import { execFileSync } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";
import openapiTS, { astToString } from "openapi-typescript";
const schemaUrl = new URL("../browser-v1.openapi.json", import.meta.url);
const output = new URL("../src/browser-v1.generated.ts", import.meta.url);
const schema = JSON.parse(await readFile(schemaUrl, "utf8"));
if (
  schema["x-norilu-audience"] !== "browser" ||
  !Object.keys(schema.paths).every((path) => path.startsWith("/api/embed/v1/")) ||
  Object.keys(schema.components.securitySchemes).join() !== "browserToken"
)
  throw new Error("Use only the browser-audience OpenAPI contract");
const generated =
  "/** Generated from browser-v1.openapi.json; run npm run generate:contract. */\n" +
  astToString(await openapiTS(schema));
const formatted = execFileSync("oxfmt", ["--stdin-filepath", "src/browser-v1.generated.ts"], {
  input: generated,
  encoding: "utf8",
});
if (process.argv.includes("--check")) {
  if (formatted !== (await readFile(output, "utf8")))
    throw new Error("Browser types differ from OpenAPI. Run npm run generate:contract.");
} else await writeFile(output, formatted);
