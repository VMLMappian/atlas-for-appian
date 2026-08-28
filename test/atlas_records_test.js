const assert = require("assert");
const AtlasModel = require("../js/atlas-model.js");
const AtlasRecords = require("../js/atlas-records.js");

const recordUuid = "b39501cf-b05f-4e20-8771-4ce9dadef4e2";
const statusUuid = "35da494b-7081-4fa2-ace7-b6bb2897f19f";

const objects = AtlasModel.createModel([
  {
    id: "record-case",
    uuid: recordUuid,
    type: "record",
    name: "SEV_Case",
    path: "record/SEV_Case.xml",
    description: "Expedientes",
    code: "<record />",
    inputs: [],
    uses: ["SEV_Customer"],
    meta: {
      sourceType: "Database",
      sourceName: "sev_case",
      fields: [
        { name: "id", display: "Identificador", type: "Integer", uuid: "field-id" },
        { name: "status", display: "Estado", type: "Text", uuid: statusUuid },
        { name: "taskId", display: "Id tarea", type: "Integer", uuid: "field-task" },
        { name: "createdOn", display: "Fecha creación", type: "DateTime", uuid: "field-created" },
        { name: "email", display: "Correo", type: "Text", uuid: "field-email" },
      ],
    },
    relationships: [
      {
        name: "customer",
        type: "MANY_TO_ONE",
        sourceFieldName: "customerId",
        targetName: "SEV_Customer",
      },
    ],
    fkFieldNames: ["customerId"],
  },
  {
    id: "record-customer",
    uuid: "927f718f-4c24-416d-9d4e-c32335a167a1",
    type: "record",
    name: "SEV_Customer",
    path: "record/SEV_Customer.xml",
    description: "Clientes",
    code: "<record />",
    inputs: [["id", "Integer", "OUTPUT"]],
    uses: [],
    meta: {},
  },
  {
    id: "interface-grid",
    uuid: "52289a5e-bbe2-4218-b1ee-bdc9ea98f3bc",
    type: "interface",
    name: "SEV_CaseGrid",
    path: "content/SEV_CaseGrid.xml",
    description: "Listado de expedientes",
    code:
      `a!queryRecordType(recordType: recordType!{${recordUuid}}SEV_Case, ` +
      `fields: recordType!{${recordUuid}}SEV_Case.fields.{${statusUuid}}status, ` +
      "pagingInfo: a!pagingInfo(startIndex: 1, batchSize: 25))",
    inputs: [],
    uses: ["SEV_Case"],
    meta: {},
  },
]).objects;

const workbench = AtlasRecords.build(objects);
assert.strictEqual(workbench.summary.records, 2);
const record = workbench.records.find((item) => item.name === "SEV_Case");
assert(record);
assert.deepStrictEqual(record.source, { type: "Database", name: "sev_case" });
assert.strictEqual(record.summary.fields, 5);
assert.strictEqual(record.summary.relationships, 1);
assert.strictEqual(record.summary.queries, 1);

const status = record.fields.find((field) => field.name === "status");
assert.strictEqual(status.readableReference, "SEV_Case.status");
assert(status.roles.includes("status"));
assert.strictEqual(status.usageCount, 1);
assert.strictEqual(status.consumers[0].name, "SEV_CaseGrid");
assert(status.consumers[0].lines.length > 0);

assert(record.fields.find((field) => field.name === "id").roles.includes("identifier"));
assert(record.fields.find((field) => field.name === "taskId").roles.includes("task"));
assert(record.fields.find((field) => field.name === "createdOn").roles.includes("audit"));
assert(record.fields.find((field) => field.name === "email").roles.includes("personal"));
assert.deepStrictEqual(record.queries[0].fields, ["status"]);
assert.strictEqual(record.queries[0].paginated, true);

console.log("Record Type Workbench: todas las pruebas pasaron.");
