const assert = require("assert");
const AtlasModel = require("../js/atlas-model.js");
const AtlasAssurance = require("../js/atlas-assurance.js");

const objects = AtlasModel.createModel([
  {
    id: "rule-risky",
    uuid: "_a-0000dbf6-6dd4-8000-643f-01ef9001ef90_4135",
    type: "expression",
    name: "APP_GetShipmentDate",
    path: "content/APP_GetShipmentDate.xml",
    description: "Consulta envíos",
    code: "a!queryRecordType(pagingInfo: a!pagingInfo(batchSize: -1)) & apiKey: \"demo\"",
    inputs: [],
    uses: [],
    meta: {},
  },
  {
    id: "interface-refresh",
    uuid: "29d11cef-3182-4ac1-9738-8014775304bf",
    type: "interface",
    name: "APP_ShipmentView",
    path: "content/APP_ShipmentView.xml",
    description: "Vista de envíos",
    code: "a!refreshVariable(value: 1, refreshAlways: true)",
    inputs: [],
    uses: [],
    meta: {},
  },
]).objects;

const payload = {
  id: 2,
  type: "Application Test",
  status: "FAIL",
  testCount: 2,
  passCount: 1,
  failureCount: 1,
  errorCount: 0,
  executedBy: "developer",
  applicationTestResults: [
    {
      name: "Shipping",
      problemObjectsTestResult: [
        {
          uuid: "_a-0000dbf6-6dd4-8000-643f-01ef9001ef90_4135",
          name: "APP_GetShipmentDate",
          testCasesResult: [
            {
              id: 11,
              name: "Returns expected date",
              status: "FAIL",
              failureMessage: "Expected 27/08 but received 28/08",
              executionTime: 0.004,
            },
          ],
        },
      ],
      passObjectsTestResult: [
        {
          uuid: "unmatched-pass-rule",
          name: "APP_PassingRule",
          testCasesResult: [{ id: 12, name: "Happy path", status: "PASS" }],
        },
      ],
    },
  ],
};

const testRun = AtlasAssurance.parseTestRun(JSON.stringify(payload), objects);
assert.strictEqual(testRun.status, "FAIL");
assert.strictEqual(testRun.summary.tests, 2);
assert.strictEqual(testRun.summary.passed, 1);
assert.strictEqual(testRun.summary.failed, 1);
assert.strictEqual(testRun.summary.rules, 2);
assert.strictEqual(testRun.summary.matchedRules, 1);
assert.strictEqual(testRun.findings.length, 1);
assert.strictEqual(testRun.findings[0].object.id, "rule-risky");
assert.strictEqual(testRun.findings[0].confidence, "verified");

const inspection = {
  status: "COMPLETED",
  summary: { totalErrors: 0, totalWarnings: 1 },
};
const model = AtlasAssurance.build({
  objects,
  inspection,
  testRun,
  decisions: {
    "performance-refresh-always": {
      status: "notApplicable",
      note: "Refresco requerido por el caso de uso",
      evidenceReference: "ARCH-77",
    },
  },
});

const testControl = model.controls.find(
  (control) => control.id === "testing-expression-run",
);
assert.strictEqual(testControl.status, "failed");
assert.strictEqual(testControl.confidence, "high");
const secretControl = model.controls.find(
  (control) => control.id === "security-hardcoded-secrets",
);
assert.strictEqual(secretControl.status, "failed");
assert.strictEqual(secretControl.evidence[0].objectId, "rule-risky");
const queryControl = model.controls.find(
  (control) => control.id === "performance-unbounded-queries",
);
assert.strictEqual(queryControl.status, "failed");
const overridden = model.controls.find(
  (control) => control.id === "performance-refresh-always",
);
assert.strictEqual(overridden.automaticStatus, "review");
assert.strictEqual(overridden.status, "notApplicable");
assert.strictEqual(overridden.manualStatus, "notApplicable");
assert.strictEqual(overridden.evidenceReference, "ARCH-77");

assert.throws(
  () => AtlasAssurance.parseTestRun('{"status":"PASS"}', objects),
  /TestRunResult/,
);

console.log("Pruebas y evidencias de Atlas: todas las pruebas pasaron.");
