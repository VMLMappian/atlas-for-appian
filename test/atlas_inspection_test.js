const assert = require("assert");
const AtlasModel = require("../js/atlas-model.js");
const AtlasInspection = require("../js/atlas-inspection.js");
const AtlasFindings = require("../js/atlas-findings.js");

const objects = AtlasModel.createModel([
  {
    id: "data-store",
    uuid: "_a-0000d6a7-d30b-8000-ee2a-010000010000_2357",
    type: "dataStore",
    name: "APP Data Store",
    path: "datastore/APP Data Store.xml",
    description: "Data store principal",
    code: "<dataStore />",
    inputs: [],
    uses: [],
    meta: {},
  },
  {
    id: "rule",
    uuid: "917ad3e7-3fa4-441e-b2ec-58942d3318cc",
    type: "expression",
    name: "APP_GetCustomer",
    path: "content/APP_GetCustomer.xml",
    description: "Consulta clientes",
    code: "true",
    inputs: [],
    uses: [],
    meta: {},
  },
]).objects;

const officialJson = {
  uuid: "378271a6-ca0d-4466-bac9-385e4fcb951a",
  status: "COMPLETED",
  summary: {
    objectsExpected: { total: 22, imported: 20, failed: 2, skipped: 0 },
    problems: {
      totalErrors: 2,
      totalWarnings: 1,
      errors: [
        {
          errorMessage:
            "A required precedent cannot be found. (APNX-1-4070-001)",
          objectName: "APP Data Store",
          objectUuid: "_a-0000d6a7-d30b-8000-ee2a-010000010000_2357",
        },
        {
          errorMessage: "Unknown object cannot be imported. (APNX-1-9999-001)",
          objectName: "APP Missing Object",
          objectUuid: "missing-uuid",
        },
      ],
      warnings: [
        {
          warningMessage: "Review security roles before deployment.",
          objectName: "APP_GetCustomer",
          objectUuid: "",
        },
      ],
    },
  },
};

const inspection = AtlasInspection.parse(JSON.stringify(officialJson), objects);
assert.strictEqual(inspection.status, "COMPLETED");
assert.strictEqual(inspection.inspectionUuid, officialJson.uuid);
assert.strictEqual(inspection.summary.objectsFailed, 2);
assert.strictEqual(inspection.summary.totalErrors, 2);
assert.strictEqual(inspection.summary.totalWarnings, 1);
assert.strictEqual(inspection.summary.matched, 2);
assert.strictEqual(inspection.summary.unmatched, 1);
assert.strictEqual(inspection.findings[0].object.id, "data-store");
assert.strictEqual(inspection.findings[0].confidence, "verified");
assert.strictEqual(inspection.findings[0].official, true);
assert.strictEqual(
  AtlasInspection.problemCode(inspection.findings[0].message),
  "APNX-1-4070-001",
);

const unified = AtlasFindings.buildFindings({
  inspection: inspection.findings,
  objects,
  decisions: {},
});
assert.strictEqual(unified.length, 3);
assert(unified.every((finding) => finding.official));
assert(unified.every((finding) => finding.confidence === "verified"));
assert(unified.some((finding) => finding.objectId === "rule"));
assert(
  unified.some(
    (finding) =>
      finding.evidence.sourcePath ===
      "Resultado oficial de Inspect Package (JSON)",
  ),
);

assert.throws(
  () => AtlasInspection.parse('{"status":"COMPLETED"}', objects),
  /summary/,
);

console.log("Importación de Inspect Package: todas las pruebas pasaron.");
