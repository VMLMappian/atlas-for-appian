"use strict";

const assert = require("assert");
const Dependencies = require("../js/atlas-dependencies.js");

const objects = [
  {
    id: "app",
    type: "application",
    name: "Solicitud de espacios",
    uuid: "app-uuid",
    uses: [],
    meta: { prefix: "SEV" },
  },
  {
    id: "record",
    type: "record",
    name: "SEV_Solicitud",
    uuid: "b39501cf-b05f-4e20-8771-4ce9dadef4e2",
    uses: [],
    meta: {},
  },
  {
    id: "renamed-record",
    type: "record",
    name: "SEV_CAT_NivelFirma",
    uuid: "aa1ed9a5-670f-4fd9-adde-9da252da1f75",
    uses: [],
    meta: {},
  },
  {
    id: "rule",
    type: "expression",
    name: "SEV_ConsultarSolicitud",
    uuid: "rule-uuid",
    uses: [
      "recordType!{b39501cf-b05f-4e20-8771-4ce9dadef4e2}SEV_Solicitud.fields.{field-uuid}id",
      "rule!SYSTEM_SYSRULES_fromJson_v1",
      "rule!UTIL_documentExists_ContentTools",
      "cons!ARCH_DEFAULT_PAGE_SIZE",
      "rule!SEV_ReglaNoIncluida",
      "type!Integer",
      "type!Text?list",
      "type!{http://www.appian.com/ae/types/2009}Integer",
      "type!{http:",
      "recordType!{aa1ed9a5-670f-4fd9-adde-9da252da1f75}SEV_NivelFirma.fields.{field-uuid}id",
    ],
    meta: {},
  },
];

const result = Dependencies.analyze(objects, {
  UTIL: "UTIL · Arquitectura corporativa",
});

assert.strictEqual(result.currentPrefix, "SEV");
assert.strictEqual(result.edges.length, 2);
assert(result.edges.some((edge) => edge.to === "SEV_Solicitud"));
assert(result.edges.some((edge) => edge.to === "SEV_CAT_NivelFirma"));
assert.strictEqual(result.external.length, 3);
assert.strictEqual(result.missing.length, 1);
assert.strictEqual(result.missing[0].name, "SEV_ReglaNoIncluida");
assert(!result.missing.some((item) => /http|NivelFirma/.test(item.name)));
assert(result.external.some((item) => item.name === "SYSTEM_SYSRULES_fromJson_v1" && item.confidence === "high"));
assert(result.external.some((item) => item.name === "UTIL_documentExists_ContentTools" && item.owner === "UTIL · Arquitectura corporativa" && item.ownerConfirmed));
assert(result.groups.some((group) => group.key === "ARCH"));
assert.strictEqual(result.summary.externalApplications, 3);

assert.strictEqual(
  Dependencies.referenceParts(
    "recordType!{b39501cf-b05f-4e20-8771-4ce9dadef4e2}SEV_Solicitud.fields.{field-uuid}id",
  ).name,
  "SEV_Solicitud",
);

console.log("Clasificación de dependencias compartidas: todas las pruebas pasaron.");
