"use strict";

const assert = require("assert");
const ProcessLayout = require("../js/atlas-process-layout.js");

const nodes = [
  { guiId: 0, name: "Start Node", localId: "core.0", x: 112, y: 112 },
  { guiId: 1, name: "End Node", localId: "core.1", x: 980, y: 112 },
  { guiId: 16, name: "Cancel?", localId: "core.4", x: 224, y: 112 },
  { guiId: 4, name: "Leer Excel", localId: "internal.16", x: 392, y: 112 },
  { guiId: 17, name: "Hay datos?", localId: "core.4", x: 476, y: 112 },
  { guiId: 2, name: "Cast data Local", localId: "internal.16", x: 616, y: 112 },
  { guiId: 3, name: "Escribir Locales", localId: "write-records", x: 756, y: 112 },
  { guiId: 21, name: "Final?", localId: "core.4", x: 868, y: 112 },
  { guiId: 8, name: "Incrementar iteración", localId: "internal.16", x: 392, y: 252 },
];
const edges = [
  { from: 0, to: 16 },
  { from: 16, to: 4 },
  { from: 16, to: 1 },
  { from: 4, to: 17 },
  { from: 17, to: 2 },
  { from: 17, to: 1 },
  { from: 2, to: 3 },
  { from: 3, to: 21 },
  { from: 21, to: 8 },
  { from: 21, to: 1 },
  { from: 8, to: 4 },
];

const result = ProcessLayout.layout(nodes, edges);
const start = result.nodes.find(ProcessLayout.isStart);
const end = result.nodes.find(ProcessLayout.isEnd);

assert.strictEqual(result.usedOriginalPositions, true);
assert.strictEqual(start.guiId, 0);
assert(end._cx > Math.max(...result.nodes.filter((node) => node !== end).map((node) => node._cx)));
assert(result.nodes.find((node) => node.name === "Incrementar iteración")._cy > start._cy);
assert(result.width > end._cx);

const fallback = ProcessLayout.layout(
  [
    { guiId: 0, name: "Inicio", localId: "core.0" },
    { guiId: 2, name: "Tarea" },
    { guiId: 1, name: "Fin", localId: "core.1" },
  ],
  [{ from: 0, to: 2 }, { from: 2, to: 1 }],
);
assert.strictEqual(fallback.usedOriginalPositions, false);
assert(fallback.nodes.find(ProcessLayout.isEnd)._cx > fallback.nodes.find((node) => node.name === "Tarea")._cx);

console.log("Layout de Process Models: todas las pruebas pasaron.");
