/* Atlas for Appian · modelo canónico de objetos, referencias y evidencias.
 * No accede al DOM ni a la red. Puede utilizarse en navegador y Node.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.AppianAtlasModel = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const SCHEMA_VERSION = "1.0.0";
  const CONFIDENCE_RANK = Object.freeze({
    low: 1,
    medium: 2,
    high: 3,
    verified: 4,
  });
  const DOMAIN_TYPE = Object.freeze({
    rule: "expression",
    cons: "constant",
    type: "cdt",
    recordType: "record",
    process: "process",
    integration: "integration",
    decision: "decision",
  });

  function text(value) {
    return String(value == null ? "" : value);
  }

  function hash(value) {
    let result = 2166136261;
    const source = text(value);
    for (let index = 0; index < source.length; index += 1) {
      result ^= source.charCodeAt(index);
      result = Math.imul(result, 16777619);
    }
    return (result >>> 0).toString(36);
  }

  function stableId(prefix, parts) {
    return `${prefix}-${hash(parts.map(text).join("\u241f"))}`;
  }

  function normalizedName(value) {
    return text(value)
      .trim()
      .replace(/^(?:rule|cons|type|recordType|process|integration|decision)!/i, "")
      .replace(/^\{[0-9a-f-]{36}\}/i, "")
      .toLowerCase();
  }

  function sourceFormat(path) {
    const extension = (text(path).match(/\.([^.\/]+)$/) || [])[1] || "";
    return extension.toLowerCase() || "unknown";
  }

  function locate(source, index) {
    const before = text(source).slice(0, Math.max(0, index));
    const lines = before.split("\n");
    return {
      offset: Math.max(0, index),
      line: lines.length,
      column: (lines[lines.length - 1] || "").length + 1,
    };
  }

  function excerpt(source, index, length) {
    const value = text(source);
    const start = Math.max(0, index - 72);
    const end = Math.min(value.length, index + Math.max(length, 1) + 72);
    return value
      .slice(start, end)
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 260);
  }

  function fieldFromObject(object, fieldUuid, fieldName) {
    const fields = object && object.meta && Array.isArray(object.meta.fields)
      ? object.meta.fields
      : [];
    return (
      fields.find(
        (field) =>
          fieldUuid &&
          text(field.uuid).toLowerCase() === text(fieldUuid).toLowerCase(),
      ) ||
      fields.find(
        (field) =>
          fieldName &&
          text(field.name).toLowerCase() === text(fieldName).toLowerCase(),
      ) ||
      null
    );
  }

  function registryFor(objects) {
    const byId = new Map();
    const byUuid = new Map();
    const byName = new Map();
    objects.forEach((object) => {
      byId.set(text(object.id), object);
      if (object.uuid)
        byUuid.set(text(object.uuid).replace(/[{}]/g, "").toLowerCase(), object);
      const names = new Set([
        text(object.name).toLowerCase(),
        normalizedName(object.name),
      ]);
      names.forEach((name) => {
        if (name && !byName.has(name)) byName.set(name, object);
      });
    });
    return { byId, byUuid, byName };
  }

  function explicitTokens(source) {
    const tokens = [];
    const expression = /(?:recordType!\s*(?:\{[0-9a-f-]{36}\})?[A-Za-z0-9_-]+(?:\.(?:fields|relationships)\.(?:\{[0-9a-f-]{36}\})?[A-Za-z0-9_-]+)*|(?:rule|cons|type|process|integration|decision)!\s*(?:\{[0-9a-f-]{36}\})?[A-Za-z0-9_.-]+)/gi;
    let match;
    while ((match = expression.exec(text(source)))) {
      tokens.push({ raw: match[0], index: match.index, length: match[0].length });
    }
    return tokens;
  }

  function parseToken(token, registry) {
    const raw = text(token.raw).replace(/\s+/g, "");
    const domainMatch = raw.match(
      /^(recordType|rule|cons|type|process|integration|decision)!/i,
    );
    if (!domainMatch) return null;
    const domain =
      Object.keys(DOMAIN_TYPE).find(
        (key) => key.toLowerCase() === domainMatch[1].toLowerCase(),
      ) || domainMatch[1];
    const afterDomain = raw.slice(domainMatch[0].length);
    const objectUuid =
      (afterDomain.match(/^\{([0-9a-f-]{36})\}/i) || [])[1] || "";
    const withoutUuid = afterDomain.replace(/^\{[0-9a-f-]{36}\}/i, "");
    const objectName = withoutUuid.split(/\.(?:fields|relationships)\./i)[0];
    const fieldMatch = withoutUuid.match(
      /\.fields\.(?:\{([0-9a-f-]{36})\})?([A-Za-z0-9_.-]+)/i,
    );
    const relationshipMatch = withoutUuid.match(
      /\.relationships\.(?:\{([0-9a-f-]{36})\})?([A-Za-z0-9_.-]+)/i,
    );
    const target =
      (objectUuid && registry.byUuid.get(objectUuid.toLowerCase())) ||
      registry.byName.get(text(objectName).toLowerCase()) ||
      registry.byName.get(normalizedName(objectName)) ||
      registry.byName.get(normalizedName(raw));
    const targetField = target
      ? fieldFromObject(target, fieldMatch && fieldMatch[1], fieldMatch && fieldMatch[2])
      : null;
    const kind = fieldMatch
      ? "recordField"
      : relationshipMatch
        ? "recordRelationship"
        : "object";
    return {
      raw,
      domain,
      kind,
      targetId: target ? text(target.id) : "",
      targetUuid: target ? text(target.uuid) : objectUuid,
      targetName: target ? text(target.name) : objectName,
      targetType: target ? text(target.type) : DOMAIN_TYPE[domain] || "",
      fieldUuid: targetField
        ? text(targetField.uuid)
        : fieldMatch
          ? text(fieldMatch[1])
          : "",
      fieldName: targetField
        ? text(targetField.name)
        : fieldMatch
          ? text(fieldMatch[2])
          : "",
      relationshipUuid: relationshipMatch ? text(relationshipMatch[1]) : "",
      relationshipName: relationshipMatch ? text(relationshipMatch[2]) : "",
      resolved: Boolean(target),
      confidence: target
        ? objectUuid
          ? "verified"
          : "high"
        : objectUuid
          ? "high"
          : "medium",
      origin: "explicit-reference",
    };
  }

  function evidenceFor(object, kind, value, source, index, confidence, field) {
    const position = locate(source, index);
    return {
      id: stableId("ev", [object.id, kind, field || "", value, position.offset]),
      objectId: text(object.id),
      kind,
      field: field || "",
      sourcePath: text(object.path),
      format: sourceFormat(object.path),
      excerpt: excerpt(source, index, text(value).length),
      locator: position,
      confidence: confidence || "medium",
    };
  }

  function referenceKey(reference) {
    return [
      reference.kind,
      reference.domain,
      reference.targetId || reference.targetUuid || normalizedName(reference.targetName),
      reference.fieldUuid || normalizedName(reference.fieldName),
      reference.relationshipUuid || normalizedName(reference.relationshipName),
    ].join("|");
  }

  function betterReference(current, candidate) {
    if (!current) return candidate;
    return CONFIDENCE_RANK[candidate.confidence] > CONFIDENCE_RANK[current.confidence]
      ? candidate
      : current;
  }

  function enrichObject(object, registry) {
    const source = text(object.code || object.description || "");
    const evidence = [];
    const referencesByKey = new Map();
    const definitionEvidence = evidenceFor(
      object,
      "definition",
      object.name,
      source || object.name,
      Math.max(0, (source || object.name).indexOf(text(object.name))),
      object.uuid && !/^local-|^file-/i.test(text(object.uuid)) ? "verified" : "high",
      "name",
    );
    evidence.push(definitionEvidence);

    explicitTokens(source).forEach((token) => {
      const parsed = parseToken(token, registry);
      if (!parsed) return;
      const itemEvidence = evidenceFor(
        object,
        "reference",
        parsed.raw,
        source,
        token.index,
        parsed.confidence,
        parsed.kind,
      );
      const reference = {
        id: stableId("ref", [object.id, parsed.raw, token.index]),
        sourceObjectId: text(object.id),
        evidenceId: itemEvidence.id,
        ...parsed,
      };
      const key = referenceKey(reference);
      const best = betterReference(referencesByKey.get(key), reference);
      referencesByKey.set(key, best);
      if (best === reference) evidence.push(itemEvidence);
    });

    (Array.isArray(object.uses) ? object.uses : []).forEach((rawValue) => {
      const raw = text(rawValue);
      const target =
        registry.byUuid.get(raw.replace(/[{}]/g, "").toLowerCase()) ||
        registry.byName.get(raw.toLowerCase()) ||
        registry.byName.get(normalizedName(raw));
      const parsed = {
        id: stableId("ref", [object.id, "legacy", raw]),
        sourceObjectId: text(object.id),
        evidenceId: "",
        raw,
        domain: (raw.match(/^([A-Za-z]+)!/) || [])[1] || "",
        kind: "object",
        targetId: target ? text(target.id) : "",
        targetUuid: target ? text(target.uuid) : "",
        targetName: target ? text(target.name) : raw,
        targetType: target ? text(target.type) : "",
        fieldUuid: "",
        fieldName: "",
        relationshipUuid: "",
        relationshipName: "",
        resolved: Boolean(target),
        confidence: target ? "medium" : "low",
        origin: "legacy-dependency",
      };
      const key = referenceKey(parsed);
      if (!referencesByKey.has(key)) {
        const itemEvidence = evidenceFor(
          object,
          "reference",
          raw,
          source || raw,
          Math.max(0, (source || raw).indexOf(raw)),
          parsed.confidence,
          "dependency",
        );
        parsed.evidenceId = itemEvidence.id;
        referencesByKey.set(key, parsed);
        evidence.push(itemEvidence);
      }
    });

    (Array.isArray(object.relationships) ? object.relationships : []).forEach(
      (relationship) => {
        const target =
          registry.byUuid.get(text(relationship.targetUuid).toLowerCase()) ||
          registry.byName.get(text(relationship.targetName).toLowerCase());
        const parsed = {
          id: stableId("ref", [object.id, "relationship", relationship.name]),
          sourceObjectId: text(object.id),
          evidenceId: "",
          raw: text(relationship.name || relationship.targetName),
          domain: "recordType",
          kind: "recordRelationship",
          targetId: target ? text(target.id) : "",
          targetUuid: target
            ? text(target.uuid)
            : text(relationship.targetUuid),
          targetName: target
            ? text(target.name)
            : text(relationship.targetName),
          targetType: target ? text(target.type) : "record",
          fieldUuid: text(relationship.sourceFieldUuid),
          fieldName: text(relationship.sourceFieldName),
          relationshipUuid: "",
          relationshipName: text(relationship.name),
          resolved: Boolean(target),
          confidence: target ? "verified" : "high",
          origin: "record-metadata",
        };
        const key = referenceKey(parsed);
        const existing = referencesByKey.get(key);
        if (!existing || betterReference(existing, parsed) === parsed) {
          const itemEvidence = evidenceFor(
            object,
            "metadata",
            parsed.raw,
            source || parsed.raw,
            Math.max(0, (source || parsed.raw).indexOf(parsed.raw)),
            parsed.confidence,
            "relationship",
          );
          parsed.evidenceId = itemEvidence.id;
          referencesByKey.set(key, parsed);
          evidence.push(itemEvidence);
        }
      },
    );

    const references = [...referencesByKey.values()];
    const resolved = references.filter((reference) => reference.resolved).length;
    const completenessSignals = [
      object.name,
      object.type,
      object.path,
      object.uuid,
      object.description,
      object.code,
      object.inputs && object.inputs.length,
    ];
    const completeness = Math.round(
      (completenessSignals.filter(Boolean).length / completenessSignals.length) * 100,
    );
    const objectConfidence =
      object.uuid && !/^local-|^file-/i.test(text(object.uuid)) && object.path
        ? "verified"
        : object.path
          ? "high"
          : "medium";

    return {
      ...object,
      schemaVersion: SCHEMA_VERSION,
      source: {
        path: text(object.path),
        format: sourceFormat(object.path),
        origin: object.path ? "appian-package" : "generated-or-demo",
      },
      references,
      evidence,
      analysis: {
        confidence: objectConfidence,
        completeness,
        referenceCount: references.length,
        resolvedReferences: resolved,
        unresolvedReferences: references.length - resolved,
      },
    };
  }

  function enrichObjects(input) {
    const objects = (Array.isArray(input) ? input : []).map((object) => ({
      ...object,
      inputs: Array.isArray(object.inputs) ? object.inputs : [],
      uses: Array.isArray(object.uses) ? object.uses : [],
      meta: object.meta || {},
    }));
    const registry = registryFor(objects);
    return objects.map((object) => enrichObject(object, registry));
  }

  function createModel(input) {
    const objects = enrichObjects(input);
    const references = objects.flatMap((object) => object.references || []);
    const evidence = objects.flatMap((object) => object.evidence || []);
    const incoming = {};
    const outgoing = {};
    const byId = {};
    const byUuid = {};
    objects.forEach((object) => {
      byId[object.id] = object;
      if (object.uuid) byUuid[object.uuid] = object.id;
      outgoing[object.id] = [];
      incoming[object.id] = [];
    });
    references.forEach((reference) => {
      (outgoing[reference.sourceObjectId] ||= []).push(reference.id);
      if (reference.targetId)
        (incoming[reference.targetId] ||= []).push(reference.id);
    });
    return {
      schemaVersion: SCHEMA_VERSION,
      generatedAt: new Date().toISOString(),
      objects,
      references,
      evidence,
      unresolvedReferences: references.filter((reference) => !reference.resolved),
      index: { byId, byUuid, incoming, outgoing },
      summary: {
        objects: objects.length,
        references: references.length,
        resolvedReferences: references.filter((reference) => reference.resolved).length,
        evidence: evidence.length,
      },
    };
  }

  return Object.freeze({
    SCHEMA_VERSION,
    CONFIDENCE_RANK,
    normalizedName,
    enrichObjects,
    createModel,
  });
});
