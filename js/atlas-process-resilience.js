/* Atlas for Appian · diagnóstico estático de resiliencia para Process Models. */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.AppianAtlasProcessResilience = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  function text(value) {
    return String(value == null ? "" : value).trim();
  }

  function key(value) {
    return String(value == null ? "" : value);
  }

  function classifyNode(node, normalEdges) {
    const localId = text(node?.localId).toLowerCase();
    const activity = text(node?.activityClass).toLowerCase();
    const name = text(node?.name).toLowerCase();
    const source = `${localId} ${activity} ${name}`;
    const outgoing = normalEdges.filter(
      (edge) => key(edge.from) === key(node?.guiId),
    ).length;
    if (localId === "core.0" || /^(?:start node|inicio)$/.test(name))
      return "start";
    if (localId === "core.1" || /^(?:end node|fin)$/.test(name))
      return "end";
    if (
      /^(?:core\.2|core\.4|core\.5)$/.test(localId) ||
      /\b(?:xor|and|or|gateway|compuerta|decisi[oó]n)\b/.test(source) ||
      outgoing > 1
    )
      return "gateway";
    if (/ai[_ -]?skill|generative ai|idp/.test(source)) return "ai";
    if (/integration|web.?service|\bhttp\b|connected.?system/.test(source))
      return "integration";
    if (/start-process|sub_proc|subprocess|subproceso/.test(source))
      return "subprocess";
    if (/write_records|delete_records|record.*source/.test(source))
      return "record-write";
    if (/document|docx|pdf|content/.test(source)) return "document";
    if (/mail|email|correo|notific/.test(source)) return "notification";
    if (node?.requiresUserInteraction || /user.?input|task|tarea|question/.test(source))
      return "user-task";
    return "automation";
  }

  function isRiskBoundary(kind) {
    return [
      "ai",
      "integration",
      "subprocess",
      "record-write",
      "document",
      "notification",
    ].includes(kind);
  }

  function nodeLabel(kind) {
    return {
      ai: "IA",
      integration: "Integración",
      subprocess: "Subproceso",
      "record-write": "Escritura de datos",
      document: "Documento",
      notification: "Comunicación",
      "user-task": "Tarea de usuario",
      automation: "Automatización",
      gateway: "Decisión",
      start: "Inicio",
      end: "Fin",
    }[kind] || "Nodo";
  }

  function pathExists(from, predicate, edges, blockedFirstHop) {
    const queue = [key(from)];
    const visited = new Set();
    while (queue.length) {
      const current = queue.shift();
      if (visited.has(current)) continue;
      visited.add(current);
      if (current !== key(from) && predicate(current)) return true;
      edges.forEach((edge) => {
        if (key(edge.from) !== current) return;
        if (
          current === key(from) &&
          blockedFirstHop != null &&
          key(edge.to) === key(blockedFirstHop)
        )
          return;
        const target = key(edge.to);
        if (!visited.has(target)) queue.push(target);
      });
    }
    return false;
  }

  function nextDecision(node, nodesById, normalEdges) {
    const direct = normalEdges
      .filter((edge) => key(edge.from) === key(node.guiId))
      .map((edge) => nodesById.get(key(edge.to)))
      .filter(Boolean);
    if (direct.some((candidate) => candidate.kind === "gateway")) return true;
    return direct.some((candidate) =>
      normalEdges
        .filter((edge) => key(edge.from) === key(candidate.guiId))
        .map((edge) => nodesById.get(key(edge.to)))
        .some((target) => target?.kind === "gateway"),
    );
  }

  function analyze(processObject) {
    const meta = processObject?.meta || processObject || {};
    const parseComplete = meta.processParseComplete === true;
    const normalEdges = (meta.processEdges || meta.edges || []).map((edge) => ({
      ...edge,
      type: edge.type || "normal",
    }));
    const exceptionEdges = (
      meta.processExceptionEdges || meta.exceptionEdges || []
    ).map((edge) => ({ ...edge, type: "exception" }));
    const nodes = (meta.processNodes || meta.nodes || []).map((node) => ({
      ...node,
      kind: classifyNode(node, normalEdges),
    }));
    const byId = new Map(nodes.map((node) => [key(node.guiId), node]));
    const ends = nodes.filter((node) => node.kind === "end");
    const endIds = new Set(ends.map((node) => key(node.guiId)));
    const starts = nodes.filter((node) => node.kind === "start");
    const boundaries = nodes.filter((node) => isRiskBoundary(node.kind));
    const userTasks = nodes.filter((node) => node.kind === "user-task");
    const allEdges = [...normalEdges, ...exceptionEdges];

    nodes.forEach((node) => {
      node.hasOutcomeCheck = isRiskBoundary(node.kind)
        ? nextDecision(node, byId, normalEdges)
        : false;
      node.hasTimeout = Boolean(
        node.hasExceptionFlow ||
          node.hasDeadline ||
          exceptionEdges.some((edge) => key(edge.from) === key(node.guiId)),
      );
      node.protected = isRiskBoundary(node.kind)
        ? node.hasTimeout || node.hasOutcomeCheck
        : Boolean(node.hasTimeout || node.hasEscalation);
    });

    const unprotectedBoundaries = boundaries.filter((node) => !node.protected);
    const withoutOutcomeCheck = boundaries.filter((node) => !node.hasOutcomeCheck);
    const withoutTimeout = boundaries.filter((node) => !node.hasTimeout);
    const userTasksWithoutSla = userTasks.filter(
      (node) => !node.hasDeadline && !node.hasEscalation && !node.hasExceptionFlow,
    );
    const deadEnds = nodes.filter((node) => {
      if (node.kind === "end") return false;
      return !allEdges.some((edge) => key(edge.from) === key(node.guiId));
    });
    const exceptionRoutes = exceptionEdges.map((edge) => {
      const target = byId.get(key(edge.to));
      const reachesEnd = target
        ? endIds.has(key(target.guiId)) ||
          pathExists(target.guiId, (id) => endIds.has(id), allEdges)
        : false;
      return {
        ...edge,
        sourceName: byId.get(key(edge.from))?.name || key(edge.from),
        targetName: target?.name || key(edge.to),
        reachesEnd,
      };
    });
    const brokenExceptionRoutes = exceptionRoutes.filter((route) => !route.reachesEnd);
    const unreachableEnds = ends.filter((end) =>
      starts.length
        ? !starts.some(
            (start) =>
              key(start.guiId) === key(end.guiId) ||
              pathExists(start.guiId, (id) => id === key(end.guiId), allEdges),
          )
        : true,
    );

    let score = parseComplete ? 100 : null;
    if (parseComplete) {
      if (!ends.length) score -= 35;
      score -= Math.min(42, unprotectedBoundaries.length * 9);
      score -= Math.min(18, userTasksWithoutSla.length * 3);
      score -= Math.min(24, deadEnds.length * 12);
      score -= Math.min(20, brokenExceptionRoutes.length * 10);
      score -= Math.min(12, unreachableEnds.length * 6);
      score = Math.max(0, score);
    }
    const level = !parseComplete
      ? "unknown"
      : score >= 82
        ? "controlled"
        : score >= 58
          ? "attention"
          : "high";

    const checks = [];
    const addCheck = (id, status, title, detail, node, confidence) =>
      checks.push({
        id,
        status,
        title,
        detail,
        nodeId: node ? key(node.guiId) : "",
        nodeName: node?.name || "",
        confidence,
      });
    if (!parseComplete) {
      addCheck(
        "partial-process-structure",
        "info",
        "Estructura del proceso interpretada parcialmente",
        "El XML disponible no permite demostrar el inicio, el final y todas las conexiones. Vuelve a importar el ZIP para completar el análisis; no se considera un fallo del Process Model.",
        null,
        "low",
      );
    } else {
      if (!ends.length)
        addCheck(
          "missing-end",
          "error",
          "El proceso no tiene un final reconocible",
          "Añade al menos un End Node alcanzable desde el inicio.",
          null,
          "high",
        );
      unprotectedBoundaries.forEach((node) =>
        addCheck(
          "unprotected-boundary",
          "warning",
          `${nodeLabel(node.kind)} sin control visible`,
          "No se detecta comprobación del resultado ni una salida por tiempo. Revisa el resultado, registra el fallo y define una recuperación limitada.",
          node,
          "medium",
        ),
      );
      if (userTasksWithoutSla.length) {
        const examples = userTasksWithoutSla
          .slice(0, 4)
          .map((node) => `«${node.name}»`)
          .join(", ");
        addCheck(
          "user-tasks-without-sla",
          "info",
          `${userTasksWithoutSla.length} tareas de usuario sin vencimiento observable`,
          `Valida si necesitan plazo, recordatorio, escalado o salida alternativa. Ejemplos: ${examples}${userTasksWithoutSla.length > 4 ? "…" : ""}.`,
          null,
          "medium",
        );
      }
      deadEnds.forEach((node) =>
        addCheck(
          "dead-end",
          "error",
          "Rama sin salida",
          "El nodo no tiene una conexión posterior y no es un End Node.",
          node,
          "high",
        ),
      );
      brokenExceptionRoutes.forEach((route) =>
        addCheck(
          "broken-exception-route",
          "warning",
          "Salida de excepción sin final verificable",
          `La ruta desde «${route.sourceName}» hacia «${route.targetName}» no alcanza un End Node reconocible.`,
          byId.get(key(route.from)),
          "high",
        ),
      );
    }
    if (!checks.length)
      addCheck(
        "resilience-baseline",
        "ok",
        "No se detectan huecos estructurales evidentes",
        "Confirma en pruebas los errores funcionales, permisos y fallos reales de los sistemas externos.",
      );

    return {
      score,
      level,
      nodes,
      normalEdges,
      exceptionEdges,
      exceptionRoutes,
      checks,
      stats: {
        nodes: nodes.length,
        starts: starts.length,
        ends: ends.length,
        boundaries: boundaries.length,
        protectedBoundaries: boundaries.length - unprotectedBoundaries.length,
        unprotectedBoundaries: unprotectedBoundaries.length,
        withoutOutcomeCheck: withoutOutcomeCheck.length,
        withoutTimeout: withoutTimeout.length,
        userTasks: userTasks.length,
        userTasksWithoutSla: userTasksWithoutSla.length,
        exceptionRoutes: exceptionRoutes.length,
        brokenExceptionRoutes: brokenExceptionRoutes.length,
        deadEnds: deadEnds.length,
        unreachableEnds: unreachableEnds.length,
        parseComplete,
      },
    };
  }

  function findings(processObject) {
    const report = analyze(processObject);
    return report.checks
      .filter((check) => check.status !== "ok")
      .map((check) => ({
        ruleId: `process-resilience-${check.id}-${check.nodeId || "process"}`,
        category: "deployment",
        severity: check.status === "error" ? "error" : check.status === "warning" ? "warning" : "info",
        title: check.title,
        message: `${check.nodeName ? `Nodo «${check.nodeName}». ` : ""}${check.detail}`,
        object: processObject,
        confidence:
          check.confidence ||
          (check.id === "unprotected-boundary" ? "medium" : "high"),
      }));
  }

  return Object.freeze({ analyze, classifyNode, findings, isRiskBoundary, nodeLabel });
});
