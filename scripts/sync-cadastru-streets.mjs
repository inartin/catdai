// Copy the worker resolver without maintaining a second implementation.
// pnpm exec node scripts/sync-cadastru-streets.mjs ../catdai-api
import { readFile, writeFile, mkdir, copyFile } from "node:fs/promises";
import { resolve } from "node:path";
import { createHash } from "node:crypto";
const dataOnly = process.argv.includes("--data-only");
const [sourcePath = "../catdai-api"] = process.argv.slice(2).filter(arg => arg !== "--data-only");
const source = resolve(sourcePath, "services/cadastru");
const target = new URL("../src/lib/cadastru-streets/", import.meta.url);
await mkdir(new URL("data/", target), { recursive: true });
let hashes;
if (dataOnly) {
  hashes = JSON.parse(await readFile(new URL("source-hashes.json", target), "utf8"));
} else {
  const original = await readFile(`${source}/street-resolver.js`, "utf8");
  const loader = 'const readData = (name) => JSON.parse(readFileSync(new URL(`./data/${name}`, import.meta.url), "utf8"));';
  if (!original.includes(loader)) throw new Error("Worker loader changed; review the sync adapter");
  const adapted = original.replace('import { readFileSync } from "node:fs";',
    'import streets from "./data/streets.json";\nimport corrections from "./data/street-corrections.json";')
    .replace(loader, 'const readData = (name) => name === "streets.json" ? streets : corrections;');
  await writeFile(new URL("street-resolver.js", target), adapted);
  const localitySource = await readFile(`${source}/locality-catalogue.js`, "utf8");
  await writeFile(new URL("locality-catalogue.js", target), localitySource.replace('import { readFileSync } from "node:fs";', 'import catalogue from "./data/localities.json";').replace(/^const catalogue = .*;$/m, ''));
  hashes = { "locality-catalogue.js": createHash("sha256").update(localitySource).digest("hex"), "street-resolver.js": createHash("sha256").update(original).digest("hex") };
}
for (const name of dataOnly ? ["data/streets.json", "data/street-corrections.json"] : ["data/localities.json", "supported-cities.js", "data/streets.json", "data/street-corrections.json"]) {
  await copyFile(`${source}/${name}`, new URL(name, target));
  hashes[name] = createHash("sha256").update(await readFile(`${source}/${name}`)).digest("hex");
}
await writeFile(new URL("source-hashes.json", target), JSON.stringify(hashes, null, 2) + "\n");
console.log(dataOnly ? "Synced the worker street snapshot." : "Synced worker street resolver and dictionary.");
