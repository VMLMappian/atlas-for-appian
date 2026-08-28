"use strict";

const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");

const directory = __dirname;
const tests = fs
  .readdirSync(directory)
  .filter((file) => /_test\.js$/.test(file))
  .sort();

for (const test of tests) {
  const result = spawnSync(process.execPath, [path.join(directory, test)], {
    stdio: "inherit",
  });
  if (result.status !== 0) process.exit(result.status || 1);
}

console.log(`\n${tests.length} archivos de prueba ejecutados correctamente.`);

