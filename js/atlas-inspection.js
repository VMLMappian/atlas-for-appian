/* Atlas for Appian · importador de resultados oficiales de Inspect Package. */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.AppianAtlasInspection = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  function text(value) {
    return String(value == null ? "" : value);
  }

  function normalizeUuid(value) {
    return text(value).trim().replace(/^\{|\}$/g, "").toLowerCase();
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

  function problemCode(message) {
    const matches = [...text(message).matchAll(/\bAPNX-[A-Z0-9-]+\b/gi)];
    return matches.length ? matches.at(-1)[0].toUpperCase() : "";
  }

  function findObject(problem, objects) {
    const uuid = normalizeUuid(problem.objectUuid);
    const name = text(problem.objectName).trim().toLowerCase();
    return (
      objects.find((object) => uuid && normalizeUuid(object.uuid) === uuid) ||
      objects.find(
        (object) => name && text(object.name).trim().toLowerCase() === name,
      ) ||
      null
    );
  }

  function normalizeProblem(problem, severity, objects) {
    const message = text(
      severity === "error" ? problem.errorMessage : problem.warningMessage,
    ).trim();
    const code = problemCode(message);
    const object = findObject(problem, objects);
    const originalName = text(problem.objectName).trim();
    const originalUuid = text(problem.objectUuid).trim();
    return {
      ruleId: `inspect-${severity}-${code || hash(message)}-${normalizeUuid(originalUuid) || originalName.toLowerCase() || "package"}`,
      category: "deployment",
      severity,
      title: code
        ? `Inspect Package · ${code}`
        : `Inspect Package · ${severity === "error" ? "Error" : "Advertencia"}`,
      message: message || "Inspect Package no incluyó el detalle del problema.",
      object: object ||
        (originalName || originalUuid
          ? { name: originalName, uuid: originalUuid }
          : null),
      official: true,
      confidence: "verified",
      inspectionObjectName: originalName,
      inspectionObjectUuid: originalUuid,
      evidence: {
        sourcePath: "Resultado oficial de Inspect Package (JSON)",
        line: null,
        column: null,
        excerpt: message,
        confidence: "verified",
      },
      matched: Boolean(object),
    };
  }

  function parse(input, objects) {
    let payload = input;
    if (typeof payload === "string") {
      try {
        payload = JSON.parse(payload);
      } catch (error) {
        throw new Error("El archivo no contiene un JSON válido.");
      }
    }
    if (!payload || typeof payload !== "object" || Array.isArray(payload))
      throw new Error("El resultado de Inspect Package debe ser un objeto JSON.");
    const summary = payload.summary;
    if (!summary || typeof summary !== "object")
      throw new Error(
        "No se encontró summary. Usa la respuesta de GET /inspections/{uuid}.",
      );
    const problems = summary.problems || {};
    const errors = Array.isArray(problems.errors) ? problems.errors : [];
    const warnings = Array.isArray(problems.warnings) ? problems.warnings : [];
    const allObjects = Array.isArray(objects) ? objects : [];
    const findings = [
      ...errors.map((problem) => normalizeProblem(problem, "error", allObjects)),
      ...warnings.map((problem) =>
        normalizeProblem(problem, "warning", allObjects),
      ),
    ];
    const expected = summary.objectsExpected || {};
    const status = text(payload.status || "UNKNOWN").toUpperCase();
    return {
      schemaVersion: "1.0.0",
      status,
      inspectionUuid: text(payload.uuid || payload.inspectionUuid),
      summary: {
        objectsTotal: Number(expected.total) || 0,
        objectsImported: Number(expected.imported) || 0,
        objectsFailed: Number(expected.failed) || 0,
        objectsSkipped: Number(expected.skipped) || 0,
        totalErrors:
          Number(problems.totalErrors) ||
          findings.filter((finding) => finding.severity === "error").length,
        totalWarnings:
          Number(problems.totalWarnings) ||
          findings.filter((finding) => finding.severity === "warning").length,
        matched: findings.filter((finding) => finding.matched).length,
        unmatched: findings.filter((finding) => !finding.matched).length,
      },
      findings,
    };
  }

  return Object.freeze({ normalizeUuid, problemCode, parse });
});
