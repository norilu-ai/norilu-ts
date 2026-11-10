import { readFile, writeFile } from "node:fs/promises";
import openapiTS, { astToString } from "openapi-typescript";

const contract = JSON.parse(await readFile(new URL("../packages/protocol/openapi.json", import.meta.url), "utf8"));
if (contract["x-norilu-audience"] !== "browser") {
  throw new Error("The browser SDK requires an application chat adapter contract.");
}
await writeFile(
  new URL("../packages/protocol/src/contract.ts", import.meta.url),
  astToString(await openapiTS(contract)),
);
