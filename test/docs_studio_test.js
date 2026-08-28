"use strict";

const assert = require("assert");
const Docs = require("../js/docs-studio.js");

const objects = [
  {
    id: "p1",
    uuid: "process-uuid",
    type: "process",
    name: "HR Gestionar Solicitud",
    description: "Gestiona y aprueba una solicitud.",
    path: "processModel/hr.xml",
    uses: [
      "HR Formulario",
      "HR_Solicitud",
      "HR Calcular",
      "recordType!{b39501cf-b05f-4e20-8771-4ce9dadef4e2}HR_Solicitud.fields.{1896eb7c-a00b-4058-b878-bb391b99a1fc}id",
      "recordType!{b39501cf-b05f-4e20-8771-4ce9dadef4e2}HR_Solicitud.fields.{35da494b-7081-4fa2-ace7-111111111111}fechaInicio",
    ],
    meta: { roles: ["Empleado", "Responsable"], processNodes: [{}, {}, {}] },
  },
  {
    id: "i1",
    uuid: "interface-uuid",
    type: "interface",
    name: "HR Formulario",
    description: "Formulario del empleado.",
    path: "content/interface.xml",
    inputs: [["solicitud", "HR_Solicitud", "INPUT"]],
    uses: [],
  },
  {
    id: "r1",
    uuid: "b39501cf-b05f-4e20-8771-4ce9dadef4e2",
    type: "record",
    name: "HR_Solicitud",
    description: "Solicitud de vacaciones.",
    path: "recordType/record.xml",
    inputs: [["id", "Integer", "OUTPUT"]],
    uses: [],
    meta: {
      fields: [
        { name: "id", display: "Identificador", type: "integer", source: "ID_SOLICITUD", uuid: "1896eb7c-a00b-4058-b878-bb391b99a1fc" },
        { name: "fechaInicio", display: "Fecha de inicio", type: "date", uuid: "35da494b-7081-4fa2-ace7-111111111111" },
        { name: "aprobada", display: "Aprobada", type: "boolean", uuid: "45da494b-7081-4fa2-ace7-111111111111" },
      ],
    },
  },
  {
    id: "e1",
    uuid: "rule-uuid",
    type: "expression",
    name: "HR Calcular",
    description: "Calcula el total.",
    path: "content/rule.xml",
    uses: [],
  },
  {
    id: "cdt-transport",
    uuid: "cdt-transport-uuid",
    type: "cdt",
    name: "HR_RequestPayload",
    description: "Datos intercambiados con la integración de solicitudes.",
    path: "datatype/request-payload.xsd",
    inputs: [["requestId", "Integer", "INPUT"], ["comment", "Text", "INPUT"]],
    code: '<xsd:complexType name="HR_RequestPayload" />',
    uses: [],
  },
  {
    id: "cdt-audit",
    uuid: "cdt-audit-uuid",
    type: "cdt",
    name: "HR_Solicitud_AUD",
    description: "Histórico de cambios de solicitudes.",
    path: "datatype/request-audit.xsd",
    inputs: [["auditId", "Integer", "INPUT"], ["changedAt", "DateTime", "INPUT"]],
    code: '<xsd:complexType name="HR_Solicitud_AUD"><xsd:annotation><xsd:appinfo>@Table(name="HR_SOLICITUD_AUD")</xsd:appinfo></xsd:annotation></xsd:complexType>',
    meta: { table: "HR_SOLICITUD_AUD" },
    uses: [],
  },
  {
    id: "e2",
    uuid: "validation-rule-uuid",
    type: "expression",
    name: "HR Validar Solicitud",
    description: "Valida que la solicitud pueda aprobarse.",
    path: "content/validation-rule.xml",
    uses: ["HR Solicitud"],
  },
  {
    id: "c1",
    uuid: "process-constant-uuid",
    type: "constant",
    name: "HR CONS PM APROBAR SOLICITUD",
    description: "Identificador del modelo de proceso de aprobación.",
    code: "valor-interno-que-no-debe-publicarse",
    path: "content/process-constant.xml",
    uses: [],
  },
  {
    id: "c2",
    uuid: "group-constant-uuid",
    type: "constant",
    name: "HR CONS GRUPO RESPONSABLES",
    description: "Grupo de responsables.",
    path: "content/group-constant.xml",
    uses: [],
  },
];

const base = {
  profile: "complete",
  workspaceName: "hr-app.zip",
  packageInfo: { fileName: "hr-app.zip", hasCustomizationCandidate: true },
  context: {
    applicationName: "HR <script>alert(1)</script>",
    version: "2.4",
    environment: "Pruebas",
    purpose: "Gestionar vacaciones",
    scope: "Solicitud y aprobación",
    personas: "Empleado\nResponsable",
    requirements: "Solicitar vacaciones\nAprobar solicitud",
  },
  objects,
  stories: [],
  diagnostics: {
    score: 92,
    missing: [{ name: "HR_ReglaPendiente" }],
    externalDependencies: [
      { name: "UTIL_documentExists", ownerKey: "UTIL" },
      { name: "UTIL_parseDocument", ownerKey: "UTIL" },
    ],
    externalGroups: [
      {
        key: "UTIL",
        prefix: "UTIL",
        owner: "UTIL · Arquitectura corporativa",
        ownerConfirmed: true,
        dependencies: ["UTIL_documentExists", "UTIL_parseDocument"],
        sources: ["HR Gestionar Solicitud"],
      },
    ],
  },
  audit: [],
};

const html = Docs.renderHtml(base);
assert(html.includes("Documentación completa"));
assert(html.includes("Mapa de lógica por responsabilidad"));
assert(html.includes("Constantes por finalidad"));
assert(html.includes("Objetos críticos por impacto"));
assert(html.includes("Identificadores de procesos y tareas"));
assert(html.includes("Grupos, roles y seguridad"));
assert(html.includes("<span>Record Type</span><h3>HR_Solicitud</h3>"));
assert(html.includes("Diccionario de campos"));
assert(html.includes("Fecha de inicio"));
assert(html.includes("Date"));
assert(html.includes("Number (Integer)"));
assert(html.includes("Origen: ID_SOLICITUD"));
assert(!html.includes("1896eb7c-a00b-4058-b878-bb391b99a1fc"));
assert(!html.includes(".fields."));
assert(!html.includes("inventario completo"));
assert(!html.includes("valor-interno-que-no-debe-publicarse"));
assert(!html.includes("<script>alert(1)</script>"));
assert(html.includes("HR &lt;script&gt;alert(1)&lt;/script&gt;"));
assert(html.includes("Verificado"));
assert(html.includes("Inferido"));
assert(html.includes("Estado de revisión local"));
assert(html.includes("Dependencias compartidas y de arquitectura"));
assert(html.includes("UTIL · Arquitectura corporativa"));
assert(html.includes("Transporte y contratos internos"));
assert(html.includes("Auditoría e histórico"));
assert(html.includes("Sin tabla propia detectable"));
assert(html.includes("HR_SOLICITUD_AUD"));
assert(html.includes("Cómo se relacionan los dos modelos"));
assert(!html.includes("Readiness estimado"));
assert(!html.includes("Producción · post-despliegue"));
console.log("✓ Doc Studio genera resúmenes clasificados, trazables y seguros");

const markdown = Docs.renderMarkdown(base);
assert(markdown.includes("## Matriz de trazabilidad"));
assert(markdown.includes("## Mapa de lógica por responsabilidad"));
assert(markdown.includes("## Constantes por finalidad"));
assert(markdown.includes("### Record Type: HR_Solicitud"));
assert(markdown.includes("Fecha de inicio"));
assert(!markdown.includes("1896eb7c-a00b-4058-b878-bb391b99a1fc"));
assert(!markdown.includes(".fields."));
assert(!markdown.includes("inventario completo"));
assert(markdown.includes("Pruebas"));
assert(markdown.includes("HR Gestionar Solicitud"));
assert(markdown.includes("Estado de revisión local"));
assert(markdown.includes("## Dependencias compartidas y de arquitectura"));
assert(markdown.includes("UTIL · Arquitectura corporativa"));
assert(markdown.includes("#### Transporte y contratos internos"));
assert(markdown.includes("#### Auditoría e histórico"));
assert(markdown.includes("### Relación entre Record Types y CDT"));
assert(!markdown.includes("Readiness estimado"));
console.log("✓ la exportación Markdown documenta Record Types sin referencias UUID internas");

const analyzed = Docs.analyze(base);
const record = analyzed.objects.find((object) => object.type === "record");
assert.strictEqual(analyzed.incoming.get(record), 1);
assert.strictEqual(analyzed.consumers.get(record)[0].name, "HR Gestionar Solicitud");
console.log("✓ las referencias a varios campos cuentan como un único consumidor del Record Type");

assert.strictEqual(
  Docs.classifyExpressionRule({ name: "HR Get Requests", code: "a!queryRecordType()" }).id,
  "data",
);
assert.strictEqual(Docs.classifyExpressionRule({ name: "HR Validar Solicitud" }).id, "validation");
assert.strictEqual(Docs.classifyExpressionRule({ name: "HR Calcular Días" }).id, "calculation");
assert.strictEqual(Docs.classifyConstant({ name: "CONS PM APROBAR SOLICITUD" }).id, "process-task");
assert.strictEqual(Docs.classifyConstant({ name: "CONS GRUPO ADMIN" }).id, "security");
assert.strictEqual(Docs.classifyConstant({ name: "CONS API URL" }).id, "integration");
console.log("✓ clasifica Expression Rules y constantes por finalidad Appian");

const manyRules = Array.from({ length: 80 }, (_, index) => ({
  id: `bulk-${index}`,
  type: "expression",
  name: `UTIL Regla ${String(index).padStart(3, "0")}`,
  description: "Utilidad compartida.",
  uses: [],
}));
const compactHtml = Docs.renderHtml(Object.assign({}, base, {
  profile: "technical",
  objects: manyRules,
}));
assert(compactHtml.includes("80 Expression Rules"));
assert(compactHtml.includes("UTIL Regla 000"));
assert(!compactHtml.includes("UTIL Regla 079"));
console.log("✓ un paquete grande produce ejemplos representativos, no una lista masiva");

const csv = [
  "Card Number,Card Name,Persona,Description,Acceptance Criteria",
  'HR-1,"Solicitar, revisar y enviar",Empleado,"Crear solicitud","Se guarda el registro"',
].join("\n");
const stories = Docs.importComposerCsv(csv);
assert.strictEqual(stories.length, 1);
assert.strictEqual(stories[0].id, "HR-1");
assert.strictEqual(stories[0].name, "Solicitar, revisar y enviar");
assert.strictEqual(stories[0].acceptanceCriteria, "Se guarda el registro");
console.log("✓ importa historias CSV de Composer con campos entrecomillados");

const review = Docs.review(base);
assert.strictEqual(review.verified, objects.length);
assert(review.pending.includes("Responsable funcional"));
assert.strictEqual(review.descriptionCoverage, 100);
console.log("✓ la bandeja de revisión identifica información pendiente");

console.log("\nDoc Studio: todas las pruebas pasaron.");
