const assert = require("assert");
const AtlasModel = require("../js/atlas-model.js");

const recordUuid = "b39501cf-b05f-4e20-8771-4ce9dadef4e2";
const fieldUuid = "1896eb7c-a00b-4058-b878-bb391b99a1fc";

const objects = [
  {
    id: "record-1",
    uuid: recordUuid,
    type: "record",
    name: "SEV_AnexosInicial",
    path: "record/SEV_AnexosInicial.xml",
    description: "Anexos iniciales",
    code: "<recordType />",
    inputs: [["id", "Integer", "OUTPUT"]],
    uses: [],
    meta: {
      fields: [{ name: "id", display: "Identificador", type: "Integer", uuid: fieldUuid }],
    },
  },
  {
    id: "rule-1",
    uuid: "30480bad-b4ed-4944-981b-d62d84dd3e1c",
    type: "expression",
    name: "SEV_ValidateCase",
    path: "content/SEV_ValidateCase.xml",
    description: "Valida el expediente",
    code: "true",
    inputs: [],
    uses: [],
    meta: {},
  },
  {
    id: "interface-1",
    uuid: "4879809c-7b72-4091-acbf-5d1ee93a3cc4",
    type: "interface",
    name: "SEV_CaseForm",
    path: "content/SEV_CaseForm.xml",
    description: "Formulario del expediente",
    code:
      "a!localVariables(\n" +
      `  local!id: recordType!{${recordUuid}}SEV_AnexosInicial.fields.{${fieldUuid}}id,\n` +
      "  rule!SEV_ValidateCase(local!id),\n" +
      "  cons!SEV_UNKNOWN_STATUS\n" +
      ")",
    inputs: [],
    uses: ["SEV_AnexosInicial", "SEV_ValidateCase"],
    meta: {},
  },
];

const model = AtlasModel.createModel(objects);

assert.strictEqual(model.schemaVersion, AtlasModel.SCHEMA_VERSION);
assert.strictEqual(model.summary.objects, 3);
assert(model.summary.references >= 3);
assert(model.summary.evidence >= model.summary.references);

const form = model.index.byId["interface-1"];
assert(form, "el índice canónico debe conservar el objeto");
assert.strictEqual(form.source.format, "xml");
assert.strictEqual(form.analysis.confidence, "verified");
assert(form.analysis.completeness >= 80);

const recordField = form.references.find(
  (reference) => reference.kind === "recordField",
);
assert(recordField, "debe detectar una referencia a campo de Record Type");
assert.strictEqual(recordField.targetId, "record-1");
assert.strictEqual(recordField.targetName, "SEV_AnexosInicial");
assert.strictEqual(recordField.fieldUuid, fieldUuid);
assert.strictEqual(recordField.fieldName, "id");
assert.strictEqual(recordField.confidence, "verified");

const ruleReference = form.references.find(
  (reference) => reference.targetId === "rule-1",
);
assert(ruleReference, "debe resolver una Expression Rule por nombre");
assert.strictEqual(ruleReference.confidence, "high");

const unresolved = form.references.find(
  (reference) => reference.raw === "cons!SEV_UNKNOWN_STATUS",
);
assert(unresolved, "debe conservar precedentes no incluidos en el paquete");
assert.strictEqual(unresolved.resolved, false);

const fieldEvidence = form.evidence.find(
  (item) => item.id === recordField.evidenceId,
);
assert(fieldEvidence, "cada referencia debe enlazar a su evidencia");
assert.strictEqual(fieldEvidence.sourcePath, "content/SEV_CaseForm.xml");
assert.strictEqual(fieldEvidence.locator.line, 2);
assert(fieldEvidence.excerpt.includes("SEV_AnexosInicial.fields"));

assert(
  model.index.incoming["record-1"].includes(recordField.id),
  "el índice debe permitir calcular consumidores",
);
assert(
  model.index.outgoing["interface-1"].includes(recordField.id),
  "el índice debe permitir calcular dependencias",
);

const again = AtlasModel.createModel(model.objects);
assert.strictEqual(
  again.objects.find((object) => object.id === "interface-1").references.length,
  form.references.length,
  "reenriquecer el modelo no debe duplicar referencias",
);

console.log("Modelo canónico de Atlas: todas las pruebas pasaron.");
