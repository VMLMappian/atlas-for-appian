import { readdir, readFile, stat } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const skippedDirectories = new Set([".git", "dist", "node_modules"]);
const forbiddenExtensions = new Set([".zip", ".sql", ".dump", ".bak", ".sarif"]);
const findings = [];

async function inspect(directory) {
  for (const entry of await readdir(directory)) {
    if (skippedDirectories.has(entry)) continue;
    const target = path.join(directory, entry);
    const info = await stat(target);
    if (info.isDirectory()) {
      await inspect(target);
      continue;
    }

    const relative = path.relative(root, target);
    if (forbiddenExtensions.has(path.extname(entry).toLowerCase())) {
      findings.push(`${relative}: artefacto de proyecto o base de datos no publicable`);
      continue;
    }

    if (!/\.(?:html|js|mjs|css|json|md|py|yml|yaml|txt)$/i.test(entry)) continue;
    const content = await readFile(target, "utf8");
    const patterns = [
      [/\/Users\/[A-Za-z0-9._-]+\//, "ruta personal absoluta"],
      [/-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/, "clave privada"],
      [/(?:api[_-]?key|secret|token)\s*[:=]\s*["'][A-Za-z0-9_\-]{20,}["']/i, "secreto con valor"]
    ];
    for (const [pattern, label] of patterns) {
      if (pattern.test(content)) findings.push(`${relative}: contiene ${label}`);
    }
  }
}

await inspect(root);

if (findings.length) {
  console.error("El repositorio no es publicable:\n- " + findings.join("\n- "));
  process.exit(1);
}

console.log("Repositorio revisado: no contiene paquetes, dumps ni señales sensibles conocidas.");

