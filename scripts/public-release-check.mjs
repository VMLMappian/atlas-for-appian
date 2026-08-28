import { readdir, readFile, stat } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const output = path.join(root, "dist");
const errors = [];

async function filesBelow(directory) {
  const result = [];
  for (const entry of await readdir(directory)) {
    const target = path.join(directory, entry);
    const info = await stat(target);
    if (info.isDirectory()) result.push(...await filesBelow(target));
    else result.push(target);
  }
  return result;
}

const required = [
  "index.html",
  "atlas/index.html",
  "process-builder/index.html",
  "atlas/js/atlas-package.js",
  ".nojekyll"
];

for (const relative of required) {
  try { await stat(path.join(output, relative)); }
  catch { errors.push(`Falta el artefacto público: ${relative}`); }
}

for (const file of await filesBelow(output)) {
  if (!/\.(?:html|js|css|json|md|txt)$/i.test(file)) continue;
  const content = await readFile(file, "utf8");
  const relative = path.relative(root, file);

  const checks = [
    [/\/Users\/[A-Za-z0-9._-]+\//, "ruta local de usuario"],
    [/-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/, "clave privada"],
    [/(?:api[_-]?key|secret|token)\s*[:=]\s*["'][A-Za-z0-9_\-]{20,}["']/i, "secreto con valor"],
    [/@(?:gmail|outlook|hotmail|yahoo)\.[a-z]{2,}/i, "correo personal"],
    [/file:\/\/\//i, "enlace file:// local"]
  ];
  for (const [pattern, label] of checks) {
    if (pattern.test(content)) errors.push(`${relative}: contiene ${label}`);
  }
}

for (const relative of ["index.html", "atlas/index.html", "process-builder/index.html"]) {
  const content = await readFile(path.join(output, relative), "utf8");
  if (!/independiente/i.test(content)) {
    errors.push(`${relative}: no muestra el carácter independiente del proyecto`);
  }
}

if (errors.length) {
  console.error("La publicación necesita revisión:\n- " + errors.join("\n- "));
  process.exit(1);
}

console.log("Paquete público revisado: estructura, aviso y señales sensibles correctos.");

