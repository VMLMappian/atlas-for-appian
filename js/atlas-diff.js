/* Atlas for Appian · comparación semántica e impacto.
 * Compara contratos, referencias, relaciones y lógica sin convertir el resultado
 * en un volcado de XML difícil de revisar.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.AppianAtlasDiff = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const RISK_RANK = Object.freeze({ low: 1, medium: 2, high: 3, critical: 4 });

  function text(value) {
    return String(value == null ? "" : value);
  }

  function identity(object) {
    const uuid = text(object?.uuid).toLowerCase();
    if (uuid && !/^(?:file|local)-/.test(uuid)) return `uuid:${uuid}`;
    return `object:${text(object?.type).toLowerCase()}:${text(object?.name).toLowerCase()}`;
  }

  function normalizedCode(value) {
    return text(value)
      .replace(/<!--[^]*?-->/g, "")
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/(^|\s)\/\/[^\n]*/g, "$1")
      .replace(/>\s+</g, "><")
      .replace(/\s+/g, "")
      .trim();
  }

  function sortedUnique(values) {
    return [...new Set(values.map(text).filter(Boolean))].sort((a, b) =>
      a.localeCompare(b),
    );
  }

  function contractFor(object) {
    const metaFields = Array.isArray(object?.meta?.fields)
      ? object.meta.fields.map((field) => ({
          name: text(field.name),
          display: text(field.display),
          type: text(field.type || "Any Type"),
          direction: "OUTPUT",
          uuid: text(field.uuid),
        }))
      : [];
    const inputs = (Array.isArray(object?.inputs) ? object.inputs : []).map(
      (field) => ({
        name: text(Array.isArray(field) ? field[0] : field?.name),
        display: text(Array.isArray(field) ? field[0] : field?.display),
        type: text(
          (Array.isArray(field) ? field[1] : field?.type) || "Any Type",
        ),
        direction: text(
          (Array.isArray(field) ? field[2] : field?.direction) || "INPUT",
        ),
        uuid: text(Array.isArray(field) ? field[4] : field?.uuid),
      }),
    );
    const preferred = metaFields.length ? metaFields : inputs;
    return preferred
      .filter((field) => field.name)
      .map((field) => ({
        ...field,
        key: field.uuid ? `uuid:${field.uuid.toLowerCase()}` : `name:${field.name.toLowerCase()}`,
      }))
      .sort((left, right) => left.key.localeCompare(right.key));
  }

  function relationshipsFor(object) {
    return (Array.isArray(object?.relationships) ? object.relationships : [])
      .map((relationship) => ({
        name: text(relationship.name),
        target: text(relationship.targetName || relationship.targetUuid),
        type: text(relationship.type),
        sourceField: text(
          relationship.sourceFieldName || relationship.sourceFieldUuid,
        ),
      }))
      .filter((relationship) => relationship.name || relationship.target)
      .sort((left, right) =>
        `${left.name}|${left.target}`.localeCompare(`${right.name}|${right.target}`),
      );
  }

  function dependenciesFor(object) {
    if (Array.isArray(object?.references) && object.references.length) {
      return sortedUnique(
        object.references.map((reference) => {
          const target = reference.targetName || reference.raw;
          return reference.kind === "recordField" && reference.fieldName
            ? `${target}.${reference.fieldName}`
            : target;
        }),
      );
    }
    return sortedUnique(object?.uses || []);
  }

  function indexByKey(items, keyOf) {
    return new Map(items.map((item) => [keyOf(item), item]));
  }

  function listDelta(before, after, keyOf, equal) {
    const oldItems = indexByKey(before, keyOf);
    const newItems = indexByKey(after, keyOf);
    const keys = sortedUnique([...oldItems.keys(), ...newItems.keys()]);
    const added = [];
    const removed = [];
    const modified = [];
    keys.forEach((key) => {
      const oldValue = oldItems.get(key);
      const newValue = newItems.get(key);
      if (!oldValue) added.push(newValue);
      else if (!newValue) removed.push(oldValue);
      else if (!equal(oldValue, newValue)) modified.push({ before: oldValue, after: newValue });
    });
    return { added, removed, modified };
  }

  function same(left, right) {
    return JSON.stringify(left) === JSON.stringify(right);
  }

  function contractDetail(delta) {
    const lines = [];
    delta.removed.forEach((field) =>
      lines.push(`Campo o parámetro eliminado: ${field.name} (${field.type})`),
    );
    delta.added.forEach((field) =>
      lines.push(`Campo o parámetro añadido: ${field.name} (${field.type})`),
    );
    delta.modified.forEach(({ before, after }) =>
      lines.push(
        `Contrato de ${after.name}: ${before.type}/${before.direction} → ${after.type}/${after.direction}`,
      ),
    );
    return lines;
  }

  function relationDetail(delta) {
    return [
      ...delta.removed.map(
        (item) => `Relación eliminada: ${item.name || item.target} → ${item.target}`,
      ),
      ...delta.added.map(
        (item) => `Relación añadida: ${item.name || item.target} → ${item.target}`,
      ),
      ...delta.modified.map(
        ({ before, after }) =>
          `Relación modificada: ${before.name || before.target} (${before.target}) → ${after.target}`,
      ),
    ];
  }

  function semanticChanges(before, after) {
    const changes = [];
    if (before.name !== after.name)
      changes.push({
        kind: "name",
        label: "Nombre",
        detail: [`${before.name} → ${after.name}`],
        breaking: false,
        weight: 20,
      });
    if (before.type !== after.type)
      changes.push({
        kind: "type",
        label: "Tipo de objeto",
        detail: [`${before.type} → ${after.type}`],
        breaking: true,
        weight: 80,
      });
    if (text(before.description).trim() !== text(after.description).trim())
      changes.push({
        kind: "documentation",
        label: "Documentación",
        detail: ["La descripción del objeto ha cambiado"],
        breaking: false,
        weight: 5,
      });

    const contract = listDelta(
      contractFor(before),
      contractFor(after),
      (field) => field.key,
      (left, right) =>
        left.name === right.name &&
        left.type === right.type &&
        left.direction === right.direction,
    );
    if (contract.added.length || contract.removed.length || contract.modified.length)
      changes.push({
        kind: "contract",
        label: "Contrato de datos",
        detail: contractDetail(contract),
        breaking: Boolean(contract.removed.length || contract.modified.length),
        weight: contract.removed.length || contract.modified.length ? 65 : 25,
      });

    const oldDependencies = dependenciesFor(before);
    const newDependencies = dependenciesFor(after);
    const dependencyDelta = listDelta(
      oldDependencies,
      newDependencies,
      (value) => value,
      (left, right) => left === right,
    );
    if (dependencyDelta.added.length || dependencyDelta.removed.length)
      changes.push({
        kind: "dependencies",
        label: "Dependencias",
        detail: [
          ...dependencyDelta.removed.map((value) => `Ya no usa ${value}`),
          ...dependencyDelta.added.map((value) => `Ahora usa ${value}`),
        ],
        breaking: false,
        weight: 35,
      });

    const relationships = listDelta(
      relationshipsFor(before),
      relationshipsFor(after),
      (relationship) => relationship.name || relationship.target,
      same,
    );
    if (relationships.added.length || relationships.removed.length || relationships.modified.length)
      changes.push({
        kind: "relationships",
        label: "Relaciones del Record Type",
        detail: relationDetail(relationships),
        breaking: Boolean(relationships.removed.length || relationships.modified.length),
        weight: 55,
      });

    if (normalizedCode(before.code) !== normalizedCode(after.code))
      changes.push({
        kind: "logic",
        label: "Lógica o configuración",
        detail: ["La definición ejecutable contiene cambios semánticos"],
        breaking: false,
        weight: 35,
      });
    return changes;
  }

  function graphFor(objects) {
    const byId = new Map(objects.map((object) => [object.id, identity(object)]));
    const byName = new Map(
      objects.map((object) => [text(object.name).toLowerCase(), identity(object)]),
    );
    const incoming = new Map(objects.map((object) => [identity(object), new Set()]));
    objects.forEach((source) => {
      const sourceKey = identity(source);
      const targets = new Set();
      if (Array.isArray(source.references))
        source.references.forEach((reference) => {
          const targetKey = byId.get(reference.targetId);
          if (targetKey) targets.add(targetKey);
        });
      (source.uses || []).forEach((value) => {
        const clean = text(value)
          .replace(/^(?:rule!|cons!|type!|recordType!)(?:\{[^}]+\})?/i, "")
          .split(".")[0]
          .toLowerCase();
        const targetKey = byName.get(clean);
        if (targetKey) targets.add(targetKey);
      });
      targets.forEach((targetKey) => incoming.get(targetKey)?.add(sourceKey));
    });
    return { incoming, objects: new Map(objects.map((object) => [identity(object), object])) };
  }

  function impactFor(key, graph) {
    const direct = [...(graph.incoming.get(key) || [])];
    const transitive = new Set();
    const queue = [...direct];
    while (queue.length) {
      const current = queue.shift();
      if (transitive.has(current) || current === key) continue;
      transitive.add(current);
      (graph.incoming.get(current) || []).forEach((consumer) => queue.push(consumer));
    }
    return {
      direct: direct.map((item) => graph.objects.get(item)?.name || item).sort(),
      transitive: [...transitive]
        .filter((item) => !direct.includes(item))
        .map((item) => graph.objects.get(item)?.name || item)
        .sort(),
    };
  }

  function riskFor(status, changes, impact) {
    const base =
      status === "removed"
        ? 100
        : status === "added"
          ? 10
          : Math.max(0, ...changes.map((change) => change.weight || 0));
    const score = Math.min(
      100,
      base + impact.direct.length * 10 + impact.transitive.length * 3,
    );
    const level = score >= 90 ? "critical" : score >= 60 ? "high" : score >= 25 ? "medium" : "low";
    return {
      level,
      score,
      breaking: status === "removed" || changes.some((change) => change.breaking),
    };
  }

  function compare(baseObjects, nextObjects) {
    const base = Array.isArray(baseObjects) ? baseObjects : [];
    const next = Array.isArray(nextObjects) ? nextObjects : [];
    const oldByKey = new Map(base.map((object) => [identity(object), object]));
    const newByKey = new Map(next.map((object) => [identity(object), object]));
    const oldGraph = graphFor(base);
    const newGraph = graphFor(next);
    const keys = sortedUnique([...oldByKey.keys(), ...newByKey.keys()]);
    const entries = keys.map((key) => {
      const before = oldByKey.get(key);
      const after = newByKey.get(key);
      const changes = before && after ? semanticChanges(before, after) : [];
      const status = !before
        ? "added"
        : !after
          ? "removed"
          : before.name !== after.name
            ? "renamed"
            : changes.length
              ? "changed"
              : "unchanged";
      const impact = impactFor(key, after ? newGraph : oldGraph);
      const risk = riskFor(status, changes, impact);
      return {
        key,
        status,
        name: after?.name || before?.name || "",
        before: before || null,
        after: after || null,
        changes,
        impact,
        risk,
      };
    });
    entries.sort(
      (left, right) =>
        Number(right.status !== "unchanged") - Number(left.status !== "unchanged") ||
        RISK_RANK[right.risk.level] - RISK_RANK[left.risk.level] ||
        left.name.localeCompare(right.name),
    );
    const changed = entries.filter((entry) => entry.status !== "unchanged");
    const count = (status) => entries.filter((entry) => entry.status === status).length;
    return {
      entries,
      summary: {
        total: entries.length,
        changed: changed.length,
        added: count("added"),
        removed: count("removed"),
        renamed: count("renamed"),
        modified: count("changed"),
        unchanged: count("unchanged"),
        breaking: changed.filter((entry) => entry.risk.breaking).length,
        critical: changed.filter((entry) => entry.risk.level === "critical").length,
        high: changed.filter((entry) => entry.risk.level === "high").length,
      },
    };
  }

  return Object.freeze({
    RISK_RANK,
    identity,
    normalizedCode,
    semanticChanges,
    compare,
  });
});
