/* Atlas for Appian · motor unificado de hallazgos.
 * Convierte auditoría y buenas prácticas en incidencias trazables y accionables.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.AppianAtlasFindings = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const SEVERITY_RANK = Object.freeze({ info: 1, warning: 2, error: 3 });
  const STATUS_LABELS = Object.freeze({
    open: "Pendiente",
    accepted: "Riesgo aceptado",
    falsePositive: "Falso positivo",
    resolved: "Resuelto",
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

  function slug(value) {
    return text(value)
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 80);
  }

  function lineAndColumn(source, index) {
    const before = text(source).slice(0, Math.max(0, index));
    const lines = before.split("\n");
    return { line: lines.length, column: (lines.at(-1) || "").length + 1 };
  }

  function snippet(source, index, length) {
    const value = text(source);
    const start = Math.max(0, index - 80);
    const end = Math.min(value.length, index + Math.max(1, length) + 100);
    return value.slice(start, end).replace(/\s+/g, " ").trim().slice(0, 320);
  }

  function evidencePattern(title) {
    const value = text(title).toLowerCase();
    if (/refresh/.test(value)) return /refreshAlways/i;
    if (/query|consulta|paginaci|campos del record/.test(value))
      return /a!queryRecordType|a!selectionFields|batchSize\s*:\s*-1/i;
    if (/bucle|loop/.test(value)) return /a!forEach/i;
    if (/secreto|credencial|token/.test(value))
      return /password|secret|apiKey|token|credential/i;
    if (/variable/.test(value)) return /(?:pv|ri|local)!\w+/i;
    if (/proceso|cadena/.test(value)) return /<node\b|process!/i;
    return null;
  }

  function evidenceFor(object, title) {
    if (!object) return null;
    const source = text(object.code || object.description || object.name);
    const pattern = evidencePattern(title);
    const match = pattern ? source.match(pattern) : null;
    if (match) {
      const position = lineAndColumn(source, match.index);
      return {
        sourcePath: text(object.path),
        line: position.line,
        column: position.column,
        excerpt: snippet(source, match.index, match[0].length),
        confidence: "high",
      };
    }
    const canonical = (object.evidence || []).find(
      (item) => item.kind === "definition",
    );
    if (canonical) {
      return {
        sourcePath: text(canonical.sourcePath || object.path),
        line: canonical.locator?.line || 1,
        column: canonical.locator?.column || 1,
        excerpt: text(canonical.excerpt || object.name),
        confidence: canonical.confidence || "medium",
      };
    }
    return {
      sourcePath: text(object.path),
      line: 1,
      column: 1,
      excerpt: text(object.name),
      confidence: "low",
    };
  }

  function objectFor(rawObject, objects) {
    if (!rawObject) return null;
    return (
      objects.find((object) => rawObject.id && object.id === rawObject.id) ||
      objects.find(
        (object) => rawObject.uuid && object.uuid === rawObject.uuid,
      ) ||
      objects.find(
        (object) =>
          rawObject.name &&
          text(object.name).toLowerCase() === text(rawObject.name).toLowerCase(),
      ) ||
      null
    );
  }

  function impactFor(object, objects) {
    if (!object) return { dependencies: 0, consumers: 0 };
    const dependencies = Array.isArray(object.references)
      ? object.references.filter((reference) => reference.resolved).length
      : (object.uses || []).length;
    const consumers = objects.filter((candidate) =>
      Array.isArray(candidate.references)
        ? candidate.references.some(
            (reference) => reference.targetId === object.id,
          )
        : (candidate.uses || []).some(
            (value) => value === object.name || value === object.uuid,
          ),
    ).length;
    return { dependencies, consumers };
  }

  function findingConfidence(item, object, evidence) {
    if (/no verificable|pendiente|verifica manualmente/i.test(item.message))
      return "low";
    if (item.severity === "error" && evidence?.confidence === "high")
      return "high";
    if (object && evidence) return evidence.confidence === "verified" ? "high" : "medium";
    return object ? "medium" : "low";
  }

  function findingTier(finding) {
    if (finding.severity === "info") return "observation";
    if (finding.official) return "priority";
    if (["verified", "high"].includes(finding.confidence)) return "priority";
    if (finding.severity === "error" && finding.confidence === "medium")
      return "priority";
    return "observation";
  }

  function normalize(item, source, objects, decisions) {
    const object = objectFor(item.object, objects);
    const ruleId = text(item.ruleId) || slug(`${item.category}-${item.title}`);
    const identity = object
      ? object.uuid && !/^local-|^file-/i.test(text(object.uuid))
        ? object.uuid
        : `${object.type}:${object.name}`
      : "package";
    const id = `finding-${hash(`${ruleId}|${identity}`)}`;
    const evidence = item.evidence || evidenceFor(object, item.title);
    const decision = decisions[id] || {};
    const normalized = {
      id,
      ruleId,
      title: text(item.title),
      category: text(item.category || "general"),
      severity: SEVERITY_RANK[item.severity] ? item.severity : "info",
      message: text(item.message),
      recommendations: [text(item.message)].filter(Boolean),
      sources: [source],
      objectId: object ? text(object.id) : "",
      objectName: object ? text(object.name) : text(item.object?.name),
      objectType: object ? text(object.type) : "",
      evidence,
      confidence: item.confidence || findingConfidence(item, object, evidence),
      official: Boolean(item.official),
      matched: item.matched !== false,
      impact: impactFor(object, objects),
      status: STATUS_LABELS[decision.status] ? decision.status : "open",
      note: text(decision.note),
      updatedAt: text(decision.updatedAt),
    };
    normalized.tier = findingTier(normalized);
    return normalized;
  }

  function buildFindings({ audit, bestPractices, inspection, assurance, objects, decisions } = {}) {
    const allObjects = Array.isArray(objects) ? objects : [];
    const storedDecisions = decisions || {};
    const raw = [
      ...(Array.isArray(audit)
        ? audit.map((item) => normalize(item, "audit", allObjects, storedDecisions))
        : []),
      ...(Array.isArray(bestPractices)
        ? bestPractices.map((item) =>
            normalize(item, "best-practice", allObjects, storedDecisions),
          )
          : []),
      ...(Array.isArray(inspection)
        ? inspection.map((item) =>
            normalize(item, "appian-inspection", allObjects, storedDecisions),
          )
          : []),
      ...(Array.isArray(assurance)
        ? assurance.map((item) =>
            normalize(item, "appian-tests", allObjects, storedDecisions),
          )
        : []),
    ];
    const byId = new Map();
    raw.forEach((finding) => {
      const current = byId.get(finding.id);
      if (!current) {
        byId.set(finding.id, finding);
        return;
      }
      current.sources = [...new Set([...current.sources, ...finding.sources])];
      current.recommendations = [
        ...new Set([...current.recommendations, ...finding.recommendations]),
      ];
      if (SEVERITY_RANK[finding.severity] > SEVERITY_RANK[current.severity])
        current.severity = finding.severity;
      if (!current.evidence && finding.evidence) current.evidence = finding.evidence;
      current.official = current.official || finding.official;
      current.matched = current.matched || finding.matched;
      const confidenceRank = { low: 1, medium: 2, high: 3, verified: 4 };
      if (
        (confidenceRank[finding.confidence] || 0) >
        (confidenceRank[current.confidence] || 0)
      )
        current.confidence = finding.confidence;
      current.tier = findingTier(current);
    });
    return [...byId.values()].sort(
      (left, right) =>
        Number(left.status !== "open") - Number(right.status !== "open") ||
        Number(right.tier === "priority") - Number(left.tier === "priority") ||
        SEVERITY_RANK[right.severity] - SEVERITY_RANK[left.severity] ||
        right.impact.consumers - left.impact.consumers ||
        left.title.localeCompare(right.title),
    );
  }

  function summary(findings) {
    const items = Array.isArray(findings) ? findings : [];
    return {
      total: items.length,
      open: items.filter((item) => item.status === "open").length,
      error: items.filter(
        (item) => item.status === "open" && item.severity === "error",
      ).length,
      warning: items.filter(
        (item) => item.status === "open" && item.severity === "warning",
      ).length,
      priority: items.filter(
        (item) => item.status === "open" && item.tier === "priority",
      ).length,
      observations: items.filter(
        (item) => item.status === "open" && item.tier === "observation",
      ).length,
      official: items.filter(
        (item) => item.status === "open" && item.official,
      ).length,
      accepted: items.filter((item) => item.status === "accepted").length,
      resolved: items.filter((item) => item.status === "resolved").length,
      falsePositive: items.filter((item) => item.status === "falsePositive").length,
    };
  }

  return Object.freeze({
    SEVERITY_RANK,
    STATUS_LABELS,
    buildFindings,
    findingTier,
    summary,
  });
});
