"use strict";

const assert = require("assert");
const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..");
const template = fs.readFileSync(path.join(root, "index.template.html"), "utf8");
const app = fs.readFileSync(path.join(root, "js", "app.js"), "utf8");
const build = fs.readFileSync(path.join(root, "build.py"), "utf8");
const atlas = fs.readFileSync(path.join(root, "appian-architecture.html"), "utf8");

[
  "atlasContextCard",
  "atlasZipInput",
  "atlasProcessSelect",
  "btnAtlasProcess",
  "atlasContextObjects",
  "builderMoreDropdown",
].forEach((id) => assert(template.includes(`id="${id}"`), `Falta ${id}`));

assert(app.includes("AtlasPackage.parse"));
assert(app.includes("AtlasBridge.toBuilderModel"));
assert(app.includes("inputTypeOptions(inp.type)"));
assert(app.includes("det-atlas-insert"));
assert(app.includes("state.model = P.emptyModel()"));
assert(!/if \(!restored\)[\s\S]{0,180}EXAMPLES\.vacaciones/.test(app));

assert(build.indexOf('"atlas-bridge.js"') < build.indexOf('"app.js"'));
assert(atlas.includes('<script src="js/atlas-bridge.js"></script>'));
assert(atlas.includes('<script src="js/atlas-process-layout.js"></script>'));
assert(atlas.includes('id="openInProcessBuilder"'));
assert(atlas.includes("saveProcessBuilderContext(process.id)"));
assert(atlas.includes('id="processBuilderLink"'));

console.log("Integración visual Atlas ↔ Process Builder: todas las pruebas pasaron.");
