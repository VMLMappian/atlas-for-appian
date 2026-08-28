const assert = require("assert");
const AtlasModel = require("../js/atlas-model.js");
const AtlasFindings = require("../js/atlas-findings.js");

const objects = AtlasModel.createModel([
  {
    id: "interface-1",
    uuid: "1a5b18f2-11b6-4bd2-96e0-ecb65232b77f",
    type: "interface",
    name: "APP_RequestForm",
    path: "content/APP_RequestForm.xml",
    description: "Formulario de solicitud",
    code: "a!localVariables(\n  local!data: a!refreshVariable(value: 1, refreshAlways: true)\n)",
    inputs: [],
    uses: [],
    meta: {},
  },
  {
    id: "expression-1",
    uuid: "37edc132-8499-44d6-a166-0f65718a25ab",
    type: "expression",
    name: "APP_OpenRequest",
    path: "content/APP_OpenRequest.xml",
    description: "Abre el formulario",
    code: "rule!APP_RequestForm()",
    inputs: [],
    uses: ["APP_RequestForm"],
    meta: {},
  },
]).objects;

const rawFinding = {
  category: "performance",
  severity: "warning",
  title: "Refresh siempre activo",
  message: "Revisa si refreshAlways es necesario.",
  object: objects[0],
};

const first = AtlasFindings.buildFindings({
  audit: [rawFinding],
  bestPractices: [{ ...rawFinding, severity: "info" }],
  objects,
  decisions: {},
});

assert.strictEqual(first.length, 1, "debe fusionar la misma regla y objeto");
assert.deepStrictEqual(first[0].sources, ["audit", "best-practice"]);
assert.strictEqual(first[0].severity, "warning");
assert.strictEqual(first[0].evidence.sourcePath, "content/APP_RequestForm.xml");
assert.strictEqual(first[0].evidence.line, 2);
assert(first[0].evidence.excerpt.includes("refreshAlways"));
assert.strictEqual(first[0].confidence, "medium");
assert.strictEqual(
  first[0].tier,
  "observation",
  "una advertencia heurística de confianza media no debe alarmar por defecto",
);
assert.strictEqual(first[0].impact.consumers, 1);

const official = AtlasFindings.buildFindings({
  inspection: [
    {
      ruleId: "appian-inspection-error",
      category: "deployment",
      severity: "warning",
      title: "Advertencia oficial",
      message: "Inspect Package ha detectado una advertencia.",
      official: true,
      confidence: "verified",
    },
  ],
  objects,
});
assert.strictEqual(official[0].tier, "priority");
assert.strictEqual(AtlasFindings.summary(official).priority, 1);
assert.strictEqual(AtlasFindings.summary(official).official, 1);

const id = first[0].id;
const decided = AtlasFindings.buildFindings({
  audit: [rawFinding],
  objects,
  decisions: {
    [id]: {
      status: "accepted",
      note: "Validado en APP-142",
      updatedAt: "2026-08-27T10:00:00.000Z",
    },
  },
});

assert.strictEqual(decided[0].id, id, "la huella debe ser estable");
assert.strictEqual(decided[0].status, "accepted");
assert.strictEqual(decided[0].note, "Validado en APP-142");
assert.deepStrictEqual(AtlasFindings.summary(decided), {
  total: 1,
  open: 0,
  error: 0,
  warning: 0,
  priority: 0,
  observations: 0,
  official: 0,
  accepted: 1,
  resolved: 0,
  falsePositive: 0,
});

console.log("Centro de hallazgos de Atlas: todas las pruebas pasaron.");
