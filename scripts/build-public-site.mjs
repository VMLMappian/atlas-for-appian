import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const output = path.join(root, "dist");

if (path.basename(output) !== "dist" || path.dirname(output) !== root) {
  throw new Error("Ruta de salida pública no válida");
}

await rm(output, { recursive: true, force: true });
await mkdir(path.join(output, "atlas"), { recursive: true });
await mkdir(path.join(output, "process-builder"), { recursive: true });

const landing = await readFile(path.join(root, "public", "index.html"), "utf8");
const atlasSource = await readFile(path.join(root, "appian-architecture.html"), "utf8");
const builderSource = await readFile(path.join(root, "index.html"), "utf8");

const atlas = atlasSource.replace(
  'href="index.html?from=atlas"',
  'href="../process-builder/?from=atlas"'
);
const builder = builderSource.replaceAll(
  'href="appian-architecture.html"',
  'href="../atlas/"'
);

await writeFile(path.join(output, "index.html"), landing);
await writeFile(path.join(output, "atlas", "index.html"), atlas);
await writeFile(path.join(output, "process-builder", "index.html"), builder);
await writeFile(path.join(output, ".nojekyll"), "");
await cp(path.join(root, "js"), path.join(output, "atlas", "js"), { recursive: true });

console.log("Sitio público generado en dist/");

