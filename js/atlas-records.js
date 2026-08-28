/* Atlas for Appian · Record Type Workbench. */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.AppianAtlasRecords = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const ROLE_LABELS = Object.freeze({
    identifier: "Identificador",
    relationship: "Clave de relación",
    status: "Estado",
    audit: "Auditoría",
    task: "Tarea o proceso",
    document: "Documento",
    personal: "Posible dato personal",
    business: "Dato de negocio",
  });

  function text(value) {
    return String(value == null ? "" : value);
  }

  function normalize(value) {
    return text(value)
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase();
  }

  function classifyField(field, record) {
    const name = normalize(field.name);
    const display = normalize(field.display);
    const type = normalize(field.type);
    const source = normalize(field.source);
    const haystack = `${name} ${display} ${source}`;
    const roles = [];
    const fkNames = new Set(
      (record.fkFieldNames || []).map((value) => normalize(value)),
    );
    const fkUuids = new Set(
      (record.fkFieldUuids || []).map((value) => normalize(value)),
    );
    if (
      /^(id|identifier|uuid)$/.test(name) ||
      /(?:^|_)(id|identifier|uuid)$/.test(source)
    )
      roles.push("identifier");
    if (
      fkNames.has(name) ||
      fkUuids.has(normalize(field.uuid)) ||
      /(?:id|key)$/.test(name) && !roles.includes("identifier")
    )
      roles.push("relationship");
    if (/status|state|estado|situacion/.test(haystack)) roles.push("status");
    if (
      /created|updated|modified|audit|creado|actualizado|modificado/.test(
        haystack,
      )
    )
      roles.push("audit");
    if (/task|process|proceso|tarea|activity/.test(haystack)) roles.push("task");
    if (/document|file|attachment|anexo|archivo/.test(haystack) || /document/.test(type))
      roles.push("document");
    if (/email|phone|mobile|address|nombre|name|surname|dni|nif|passport/.test(haystack))
      roles.push("personal");
    if (!roles.length) roles.push("business");
    return [...new Set(roles)];
  }

  function rawFields(record) {
    const metadataFields = Array.isArray(record?.meta?.fields)
      ? record.meta.fields
      : [];
    const inputFields = (Array.isArray(record?.inputs) ? record.inputs : []).map(
      (field) => ({
        name: Array.isArray(field) ? field[0] : field?.name,
        display: Array.isArray(field) ? field[0] : field?.display,
        type: Array.isArray(field) ? field[1] : field?.type,
        uuid: Array.isArray(field) ? field[4] : field?.uuid,
        source: Array.isArray(field) ? field[6] : field?.source,
      }),
    );
    return (metadataFields.length ? metadataFields : inputFields)
      .filter((field) => field && field.name && field.name !== "field")
      .map((field) => ({
        name: text(field.name),
        display: text(field.display || field.name),
        type: text(field.type || "Any Type"),
        uuid: text(field.uuid),
        source: text(field.source),
      }));
  }

  function matchesField(reference, field) {
    return Boolean(
      (field.uuid && reference.fieldUuid === field.uuid) ||
        (field.name && normalize(reference.fieldName) === normalize(field.name)),
    );
  }

  function consumerFor(object, references) {
    const evidences = references
      .map((reference) =>
        (object.evidence || []).find(
          (evidence) => evidence.id === reference.evidenceId,
        ),
      )
      .filter(Boolean);
    return {
      id: text(object.id),
      name: text(object.name),
      type: text(object.type),
      references: references.length,
      lines: [...new Set(evidences.map((evidence) => evidence.locator?.line).filter(Boolean))],
    };
  }

  function analyzeRecord(record, objects) {
    const otherObjects = objects.filter((object) => object.id !== record.id);
    const objectReferences = otherObjects
      .map((object) => ({
        object,
        references: (object.references || []).filter(
          (reference) => reference.targetId === record.id,
        ),
      }))
      .filter(({ object, references }) =>
        references.length ||
        (object.uses || []).some(
          (value) => value === record.name || value === record.uuid,
        ),
      );
    const fields = rawFields(record).map((field) => {
      const consumers = objectReferences
        .map(({ object, references }) => ({
          object,
          references: references.filter((reference) =>
            matchesField(reference, field),
          ),
        }))
        .filter(({ references }) => references.length)
        .map(({ object, references }) => consumerFor(object, references));
      return {
        ...field,
        readableReference: `${record.name}.${field.name}`,
        roles: classifyField(field, record),
        consumers,
        usageCount: consumers.reduce(
          (total, consumer) => total + consumer.references,
          0,
        ),
      };
    });
    const queries = objectReferences
      .filter(({ object }) => /a!queryRecordType|a!queryRecordByIdentifier/i.test(text(object.code)))
      .map(({ object, references }) => ({
        id: text(object.id),
        name: text(object.name),
        type: text(object.type),
        queryKind: /a!queryRecordByIdentifier/i.test(text(object.code))
          ? "Por identificador"
          : "Consulta de Record Type",
        fields: [...new Set(references.map((reference) => reference.fieldName).filter(Boolean))],
        paginated: /pagingInfo|a!pagingInfo/i.test(text(object.code)),
        unlimited: /batchSize\s*:\s*-1/i.test(text(object.code)),
      }));
    const relationships = (record.relationships || record.meta?.relationships || [])
      .map((relationship) => ({
        name: text(relationship.name),
        type: text(relationship.type || "Relación"),
        sourceField: text(
          relationship.sourceFieldName || relationship.sourceFieldUuid,
        ),
        target: text(
          relationship.targetName || relationship.targetUuid || "No resuelto",
        ),
        resolved: Boolean(relationship.targetName),
      }))
      .filter((relationship) => relationship.name || relationship.target);
    const recommendations = [];
    if (!fields.some((field) => field.roles.includes("identifier")))
      recommendations.push("No se ha identificado claramente el campo identificador.");
    if (!text(record.meta?.sourceName))
      recommendations.push("La fuente de datos no se ha podido identificar en el export.");
    if (queries.some((query) => query.unlimited))
      recommendations.push("Hay consultas con batchSize -1; revisa su límite antes de producción.");
    if (relationships.some((relationship) => !relationship.resolved))
      recommendations.push("Hay relaciones cuyo Record Type destino no está incluido o no se ha resuelto.");
    return {
      id: text(record.id),
      uuid: text(record.uuid),
      name: text(record.name),
      description: text(record.description),
      source: {
        type: text(record.meta?.sourceType || "No detectado"),
        name: text(record.meta?.sourceName || record.meta?.table || "No detectada"),
      },
      fields,
      relationships,
      queries,
      consumers: objectReferences.map(({ object, references }) =>
        consumerFor(object, references),
      ),
      recommendations,
      summary: {
        fields: fields.length,
        referencedFields: fields.filter((field) => field.usageCount > 0).length,
        relationships: relationships.length,
        consumers: objectReferences.length,
        queries: queries.length,
        personalFields: fields.filter((field) => field.roles.includes("personal"))
          .length,
      },
    };
  }

  function build(objects) {
    const all = Array.isArray(objects) ? objects : [];
    const records = all
      .filter((object) => object.type === "record")
      .map((record) => analyzeRecord(record, all))
      .sort((left, right) => left.name.localeCompare(right.name));
    return {
      records,
      summary: {
        records: records.length,
        fields: records.reduce((total, record) => total + record.summary.fields, 0),
        relationships: records.reduce(
          (total, record) => total + record.summary.relationships,
          0,
        ),
        queries: records.reduce((total, record) => total + record.summary.queries, 0),
      },
    };
  }

  return Object.freeze({ ROLE_LABELS, classifyField, analyzeRecord, build });
});
