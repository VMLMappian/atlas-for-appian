"use strict";

const assert = require("assert");
const AtlasBridge = require("../js/atlas-bridge.js");

function fixture() {
  return [
    {
      id: "application:app",
      uuid: "app-uuid",
      type: "application",
      name: "SEV Espacios",
      description: "Gestión de solicitudes",
      meta: { prefix: "SEV" },
    },
    {
      id: "record:request",
      uuid: "record-uuid",
      type: "record",
      name: "SEV Solicitud",
      description: "Solicitudes",
      code: "Este contenido no debe viajar al Builder",
      meta: {
        fields: [
          { name: "id", display: "Identificador", type: "Integer" },
          { name: "estado", display: "Estado", type: "Text" },
        ],
      },
    },
    {
      id: "constant:group",
      uuid: "constant-uuid",
      type: "constant",
      name: "SEV_GRP_GESTORES",
      description: "Grupo de gestores",
      code: "valor sensible",
    },
    {
      id: "expression:get",
      uuid: "expression-uuid",
      type: "expression",
      name: "SEV_GetSolicitud",
      description: "Obtiene la solicitud",
      code: "a!queryRecordType()",
    },
    {
      id: "process:review",
      uuid: "process-uuid",
      type: "process",
      name: "SEV_PM_RevisarSolicitud",
      description: "Revisa y resuelve una solicitud",
      inputs: [
        ["solicitud", "record-uuid", "INPUT"],
        ["resultado", "Text", "OUTPUT"],
      ],
      meta: {
        processNodes: [
          { uuid: "start", guiId: 1, name: "Inicio", localId: "core.0" },
          { uuid: "review", guiId: 2, name: "Revisar", localId: "assignee-pool" },
          { uuid: "decision", guiId: 3, name: "¿Aprobada?", localId: "core.4" },
          { uuid: "save", guiId: 4, name: "Guardar", localId: "smart-service" },
          { uuid: "end", guiId: 5, name: "Fin", localId: "core.1" },
        ],
        processEdges: [
          { from: 1, to: 2, condition: "" },
          { from: 2, to: 3, condition: "" },
          { from: 3, to: 4, condition: "Sí" },
          { from: 3, to: 5, condition: "No" },
          { from: 4, to: 5, condition: "" },
        ],
        roles: ["SEV Gestores"],
      },
    },
  ];
}

const context = AtlasBridge.buildContext(fixture(), {
  packageName: "sev.zip",
  selectedProcessId: "process:review",
});

assert.strictEqual(context.applicationName, "SEV Espacios");
assert.strictEqual(context.prefix, "SEV");
assert.strictEqual(context.counts.process, 1);
assert.strictEqual(context.dataTypes[0].fields.length, 2);
assert.strictEqual(context.processes[0].inputs[0].type, "SEV Solicitud");
assert.strictEqual(context.processes[0].nodes.length, 5);
assert.strictEqual(context.processes[0].edges.length, 5);
assert(!("code" in context.objects.find((object) => object.type === "constant")));

const model = AtlasBridge.toBuilderModel(context.processes[0], context);
assert.strictEqual(model.name, "SEV_PM_RevisarSolicitud");
assert.deepStrictEqual(
  model.nodes.map((node) => node.type),
  ["start", "userTask", "exclusive", "script", "end"],
);
assert.strictEqual(model.inputs[0].type, "SEV Solicitud");
assert.strictEqual(model.inputs[1].direction, "OUTPUT");
assert.strictEqual(model.connections.length, 5);
assert(model.connections.every((edge) => edge.from && edge.to));
assert.strictEqual(model.roles[0].role, "SEV Gestores");
assert.strictEqual(model.atlasSource.applicationName, "SEV Espacios");

assert.strictEqual(
  AtlasBridge.referenceExpression(context.objects.find((object) => object.type === "expression")),
  "rule!SEV_GetSolicitud()",
);
assert.strictEqual(
  AtlasBridge.referenceExpression(context.objects.find((object) => object.type === "constant")),
  "cons!SEV_GRP_GESTORES",
);

const memory = {
  value: null,
  setItem(_key, value) { this.value = value; },
  getItem() { return this.value; },
  removeItem() { this.value = null; },
};
AtlasBridge.saveContext(context, memory);
assert.strictEqual(AtlasBridge.loadContext(memory).applicationName, "SEV Espacios");
AtlasBridge.clearContext(memory);
assert.strictEqual(AtlasBridge.loadContext(memory), null);

console.log("Puente Atlas → Process Builder: todas las pruebas pasaron.");
