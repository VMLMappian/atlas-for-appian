const assert = require("assert");
const AtlasModel = require("../js/atlas-model.js");
const AtlasDiff = require("../js/atlas-diff.js");

const recordUuid = "e4a5e4bf-a864-4b17-b125-ed8188377f89";

function model(recordName, statusType, formattedRule) {
  return AtlasModel.createModel([
    {
      id: "record",
      uuid: recordUuid,
      type: "record",
      name: recordName,
      path: `record/${recordName}.xml`,
      description: "Expedientes",
      code: `<record><name>${recordName}</name><field>status:${statusType}</field></record>`,
      inputs: [],
      uses: [],
      meta: {
        fields: [
          { name: "id", type: "Integer", uuid: "field-id" },
          { name: "status", type: statusType, uuid: "field-status" },
        ],
      },
    },
    {
      id: "rule",
      uuid: "a516f2ee-1768-4a88-a754-a4514a92eca9",
      type: "expression",
      name: "APP_GetCase",
      path: "content/APP_GetCase.xml",
      description: "Consulta un expediente",
      code: `a!queryRecordType(recordType: recordType!${recordName})`,
      inputs: [["id", "Integer", "INPUT"]],
      uses: [recordName],
      meta: {},
    },
    {
      id: "process",
      uuid: "91b50d8a-6711-477b-a24f-780f0660a7e9",
      type: "process",
      name: "APP_CaseFlow",
      path: "process/APP_CaseFlow.xml",
      description: "Procesa expedientes",
      code: "rule!APP_GetCase(ri!id)",
      inputs: [["id", "Integer", "INPUT"]],
      uses: ["APP_GetCase"],
      meta: {},
    },
    {
      id: "format-only",
      uuid: "f366e502-f583-4229-8e97-3b248756482a",
      type: "expression",
      name: "APP_FormatOnly",
      path: "content/APP_FormatOnly.xml",
      description: "Prueba de formato",
      code: formattedRule,
      inputs: [],
      uses: [],
      meta: {},
    },
  ]).objects;
}

const base = model("APP_Case", "Text", "a!localVariables( 1 )");
const next = model("APP_CaseRenamed", "Integer", "a!localVariables(\n  1\n)");
const comparison = AtlasDiff.compare(base, next);
const recordChange = comparison.entries.find((entry) => entry.key === `uuid:${recordUuid}`);

assert(recordChange, "debe emparejar objetos por UUID");
assert.strictEqual(recordChange.status, "renamed");
assert(recordChange.changes.some((change) => change.kind === "contract"));
assert(recordChange.risk.breaking, "un cambio de tipo de campo es incompatible");
assert.strictEqual(recordChange.risk.level, "high");
assert.deepStrictEqual(recordChange.impact.direct, ["APP_GetCase"]);
assert.deepStrictEqual(recordChange.impact.transitive, ["APP_CaseFlow"]);

const formatOnly = comparison.entries.find((entry) => entry.name === "APP_FormatOnly");
assert.strictEqual(
  formatOnly.status,
  "unchanged",
  "un cambio exclusivo de espacios no debe aparecer como cambio semántico",
);
assert(comparison.summary.changed >= 2);
assert(comparison.summary.breaking >= 1);

console.log("Comparación semántica de Atlas: todas las pruebas pasaron.");
