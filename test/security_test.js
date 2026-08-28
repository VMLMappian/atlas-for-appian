"use strict";

const assert = require("assert");
require("../js/parser.js");
const Generator = require("../js/generator.js");

const cyclicModel = {
  nodes: [
    { id: "start", type: "start" },
    { id: "review", type: "userTask" },
    { id: "retry", type: "script" },
  ],
  connections: [
    { from: "start", to: "review" },
    { from: "review", to: "retry" },
    { from: "retry", to: "review" },
  ],
};

const layout = Generator.computeLayout(cyclicModel);
assert.strictEqual(Object.keys(layout.pos).length, 3);
Object.values(layout.pos).forEach((position) => {
  assert(Number.isFinite(position.x));
  assert(Number.isFinite(position.y));
});
console.log("✓ el layout termina y produce coordenadas con ciclos dirigidos");

function storage() {
  const values = new Map();
  return {
    getItem: (key) => values.get(key) || null,
    setItem: (key, value) => values.set(key, String(value)),
    removeItem: (key) => values.delete(key),
  };
}

global.localStorage = storage();
global.sessionStorage = storage();
delete require.cache[require.resolve("../js/ai.js")];
const AI = require("../js/ai.js");
AI.saveConfig({
  provider: "anthropic",
  baseUrl: "https://api.anthropic.com",
  model: "model",
  apiKey: "secret-test-key",
});
assert(
  !global.localStorage.getItem("apb_ai_config_v1").includes("secret-test-key"),
);
assert.strictEqual(
  global.sessionStorage.getItem("apb_ai_secret_v1"),
  "secret-test-key",
);
assert.strictEqual(AI.getConfig().apiKey, "secret-test-key");
console.log("✓ la clave de IA solo se conserva durante la sesión");

console.log("\nSeguridad y robustez: todas las pruebas pasaron.");
