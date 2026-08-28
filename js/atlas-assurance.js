/* Atlas for Appian · pruebas y evidencias de seguridad/rendimiento. */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.AppianAtlasAssurance = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const STATUS_LABELS = Object.freeze({
    pending: "Pendiente",
    passed: "Validado",
    failed: "No conforme",
    review: "Revisión manual",
    notApplicable: "No aplica",
  });

  function text(value) {
    return String(value == null ? "" : value);
  }

  function normalized(value) {
    return text(value).trim().replace(/^\{|\}$/g, "").toLowerCase();
  }

  function findObject(raw, objects) {
    const uuid = normalized(raw?.uuid || raw?.objectUuid);
    const name = normalized(raw?.name || raw?.objectName);
    return (
      objects.find((object) => uuid && normalized(object.uuid) === uuid) ||
      objects.find((object) => name && normalized(object.name) === name) ||
      null
    );
  }

  function array(value) {
    return Array.isArray(value) ? value : value ? [value] : [];
  }

  function parseTestRun(input, objects) {
    let payload = input;
    if (typeof payload === "string") {
      try {
        payload = JSON.parse(payload);
      } catch (error) {
        throw new Error("El archivo de pruebas no contiene un JSON válido.");
      }
    }
    if (!payload || typeof payload !== "object" || Array.isArray(payload))
      throw new Error("El resultado debe ser un objeto TestRunResult.");
    const applications = array(payload.applicationTestResults);
    if (!applications.length && !Number.isFinite(Number(payload.testCount)))
      throw new Error(
        "No parece un TestRunResult: falta applicationTestResults o testCount.",
      );
    const allObjects = Array.isArray(objects) ? objects : [];
    const rulesByKey = new Map();
    applications.forEach((application) => {
      [
        ...array(application.problemObjectsTestResult),
        ...array(application.passObjectsTestResult),
      ].forEach((rule) => {
        const key = normalized(rule.uuid) || normalized(rule.name);
        if (!key || rulesByKey.has(key)) return;
        const object = findObject(rule, allObjects);
        const tests = array(rule.testCasesResult).map((test) => ({
          id: text(test.id),
          name: text(test.name || "Caso sin nombre"),
          status: text(test.status || "UNKNOWN").toUpperCase(),
          errorMessage: text(test.errorMessage),
          failureMessage: text(test.failureMessage),
          executionTime: Number(test.executionTime) || 0,
          elapsedTime: Number(test.elapsedTime) || 0,
        }));
        rulesByKey.set(key, {
          uuid: text(rule.uuid),
          name: text(rule.name),
          version: text(rule.version),
          matchedObjectId: text(object?.id),
          matched: Boolean(object),
          totalExecutionTime: Number(rule.totalExecutionTime) || 0,
          lastModifiedBy: text(rule.lastModifiedBy),
          lastModifiedOn: text(rule.lastModifiedOn),
          tests,
        });
      });
    });
    const rules = [...rulesByKey.values()];
    const findings = rules.flatMap((rule) =>
      rule.tests
        .filter((test) => test.status !== "PASS")
        .map((test) => {
          const message =
            test.errorMessage ||
            test.failureMessage ||
            `La prueba terminó con estado ${test.status}.`;
          const object = rule.matchedObjectId
            ? allObjects.find((item) => item.id === rule.matchedObjectId)
            : { name: rule.name, uuid: rule.uuid };
          return {
            ruleId: `test-${normalized(rule.uuid || rule.name)}-${test.id || normalized(test.name)}`,
            category: "testing",
            severity: /ERROR|TIMEOUT/.test(test.status) ? "error" : "warning",
            title: `${test.status === "FAIL" ? "Prueba fallida" : test.status === "TIMEOUT" ? "Prueba agotó el tiempo" : "Error de prueba"} · ${test.name}`,
            message,
            object,
            official: true,
            confidence: "verified",
            evidence: {
              sourcePath: "TestRunResult oficial de Appian (JSON)",
              line: null,
              excerpt: `${rule.name} · ${test.name} · ${test.status} · ${message}`,
              confidence: "verified",
            },
          };
        }),
    );
    const tests = rules.flatMap((rule) =>
      rule.tests.map((test) => ({ ...test, ruleName: rule.name, ruleUuid: rule.uuid })),
    );
    const countStatus = (status) =>
      tests.filter((test) => test.status === status).length;
    return {
      schemaVersion: "1.0.0",
      id: text(payload.id),
      type: text(payload.type),
      status: text(payload.status || "UNKNOWN").toUpperCase(),
      executedBy: text(payload.executedBy),
      startTime: text(payload.startTime),
      endTime: text(payload.endTime),
      totalExecutionTime: Number(payload.totalExecutionTime) || 0,
      summary: {
        tests: Number(payload.testCount) || tests.length,
        passed: Number(payload.passCount) || countStatus("PASS"),
        failed: Number(payload.failureCount) || countStatus("FAIL"),
        errors: Number(payload.errorCount) || countStatus("ERROR") + countStatus("TIMEOUT"),
        timeout: countStatus("TIMEOUT"),
        rules: rules.length,
        matchedRules: rules.filter((rule) => rule.matched).length,
      },
      rules,
      findings,
    };
  }

  function sourceEvidence(object, pattern) {
    const code = text(object.code);
    const match = code.match(pattern);
    if (!match) return null;
    const before = code.slice(0, match.index);
    return {
      objectId: text(object.id),
      objectName: text(object.name),
      sourcePath: text(object.path),
      line: before.split("\n").length,
      excerpt: code
        .slice(Math.max(0, match.index - 70), match.index + match[0].length + 100)
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 280),
    };
  }

  function control(id, area, title, description, automaticStatus, evidence, guidance) {
    return {
      id,
      area,
      title,
      description,
      automaticStatus,
      evidence: evidence.filter(Boolean),
      guidance,
      confidence: evidence.length ? "high" : "low",
    };
  }

  function build({ objects, inspection, testRun, decisions, testPlan } = {}) {
    const allObjects = Array.isArray(objects) ? objects : [];
    const incoming = (target) => allObjects.filter((candidate) => (candidate.uses || []).some((reference) => String(reference).includes(String(target.name)) || String(reference) === String(target.uuid))).length;
    const impactedBy = (target) => allObjects.filter((candidate) => candidate !== target && (candidate.uses || []).some((reference) => String(reference).includes(String(target.name)) || String(reference) === String(target.uuid))).map((candidate) => ({ id: candidate.id, name: candidate.name, type: candidate.type }));
    const stored = decisions || {};
    const expressions = allObjects.filter((object) => object.type === "expression");
    const detectedTestRules = testPlan
      ? expressions.filter((object) =>
          testPlan.rules.some(
            (rule) => rule.objectId === object.id && rule.effectiveCases > 0,
          ),
        )
      : expressions.filter((object) =>
          /<testCases?|testCaseUuid|assertionType|testCasesResult/i.test(text(object.code)),
        );
    const impactPlan = testPlan ? testPlan.rules : expressions.map((object) => {
      const consumers = impactedBy(object);
      const official = testRun?.rules?.find((rule) => normalized(rule.name || rule.uuid) === normalized(object.name) || normalized(rule.uuid) === normalized(object.uuid));
      const cases = official?.tests || [];
      return { objectId: text(object.id), objectName: text(object.name), consumers, consumerCount: consumers.length, tested: Boolean(official), effectiveCases: cases.length, containerDetected: detectedTestRules.includes(object), priority: consumers.length * 10 + (official ? 0 : 20) + (cases.length ? 0 : 10), scenarios: ["nulos", "límites", "errores de dependencia", "permisos", "datos inexistentes"] };
    }).sort((a, b) => b.priority - a.priority);
    const secrets = allObjects
      .map((object) =>
        sourceEvidence(
          object,
          /(?:password|secret|apiKey|token|credential)\s*[:=]/i,
        ),
      )
      .filter(Boolean);
    const unlimitedQueries = allObjects
      .map((object) => sourceEvidence(object, /batchSize\s*:\s*-1/i))
      .filter(Boolean);
    const refreshAlways = allObjects
      .map((object) => sourceEvidence(object, /refreshAlways/i))
      .filter(Boolean);
    const denseInterfaces = allObjects
      .filter(
        (object) =>
          object.type === "interface" &&
          (text(object.code).match(/a!queryRecordType\s*\(/g) || []).length > 3,
      )
      .map((object) => ({
        objectId: text(object.id),
        objectName: text(object.name),
        sourcePath: text(object.path),
        line: 1,
        excerpt: `${(text(object.code).match(/a!queryRecordType\s*\(/g) || []).length} consultas directas en la misma interfaz`,
      }));
    const exposed = allObjects
      .filter((object) => ["webapi", "site", "integration", "group"].includes(object.type))
      .map((object) => ({
        objectId: text(object.id),
        objectName: text(object.name),
        sourcePath: text(object.path),
        line: 1,
        excerpt: "Requiere validar permisos y grupos en el entorno destino.",
      }));
    const inspectionEvidence = inspection
      ? [
          {
            objectName: "Inspect Package",
            sourcePath: "Resultado oficial de Inspect Package (JSON)",
            line: null,
            excerpt: `${inspection.status}: ${inspection.summary.totalErrors} errores y ${inspection.summary.totalWarnings} advertencias`,
          },
        ]
      : [];
    const testEvidence = testRun
      ? [
          {
            objectName: "TestRunResult",
            sourcePath: "Resultado oficial de pruebas Appian (JSON)",
            line: null,
            excerpt: `${testRun.status}: ${testRun.summary.passed}/${testRun.summary.tests} pruebas superadas`,
          },
        ]
      : [];
    const controls = [
      control(
        "testing-expression-run",
        "testing",
        "Ejecución reciente de Expression Rules",
        "Confirma que los casos de prueba se han ejecutado antes del despliegue.",
        !testRun
          ? "pending"
          : /ERROR|FAIL/.test(testRun.status)
            ? "failed"
            : testRun.status === "PASS"
              ? "passed"
              : "review",
        testEvidence,
        "Importa el TestRunResult de Start Application Rule Tests o Start All Rule Tests.",
      ),
      control(
        "testing-expression-coverage",
        "testing",
        "Cobertura de reglas de expresión",
        testPlan
          ? `${expressions.length} reglas detectadas; ${detectedTestRules.length} tienen al menos un caso efectivo en el export.`
          : `${expressions.length} reglas detectadas; ${detectedTestRules.length} incluyen señales de casos de prueba en el export.`,
        expressions.length && detectedTestRules.length < expressions.length
          ? "review"
          : "passed",
        detectedTestRules.slice(0, 30).map((object) => ({
          objectId: text(object.id),
          objectName: text(object.name),
          sourcePath: text(object.path),
          line: 1,
          excerpt: "El export contiene metadatos compatibles con casos de prueba.",
        })),
        testPlan
          ? "Prioriza reglas sin casos efectivos por consumidores, decisiones y cambios; confirma la ejecución con TestRunResult."
          : "La ausencia de metadatos en el ZIP no demuestra ausencia de pruebas; confírmalo en Manage Test Cases.",
      ),
      control(
        "security-official-inspection",
        "security",
        "Inspección oficial de seguridad y despliegue",
        "Usa Inspect Package como evidencia oficial para seguridad, pruebas y precedentes.",
        !inspection
          ? "pending"
          : inspection.status !== "COMPLETED"
            ? "review"
            : inspection.summary.totalErrors
              ? "failed"
              : "passed",
        inspectionEvidence,
        "Importa el resultado de GET /inspections/{uuid} en el Centro de hallazgos.",
      ),
      control(
        "security-hardcoded-secrets",
        "security",
        "Credenciales o tokens incrustados",
        "Busca asignaciones con nombres sensibles en definiciones exportadas.",
        secrets.length ? "failed" : "passed",
        secrets,
        "Mueve secretos a Connected Systems o configuración segura del entorno.",
      ),
      control(
        "security-object-permissions",
        "security",
        "Permisos de objetos y acceso a Record Types",
        `${exposed.length} objetos expuestos o relacionados con acceso requieren revisión contextual.`,
        "review",
        exposed.slice(0, 40),
        "Valida grupos, seguridad de Record Types, record actions, Web APIs e integraciones en el entorno destino.",
      ),
      control(
        "performance-unbounded-queries",
        "performance",
        "Consultas sin límite",
        "Detecta batchSize: -1 en reglas e interfaces.",
        unlimitedQueries.length ? "failed" : "passed",
        unlimitedQueries,
        "Define pagingInfo y un límite apropiado para el caso de uso.",
      ),
      control(
        "performance-refresh-always",
        "performance",
        "Refrescos forzados",
        "Identifica refreshAlways, que puede provocar reevaluaciones costosas.",
        refreshAlways.length ? "review" : "passed",
        refreshAlways,
        "Sustituye refreshAlways por refreshOnVarChange o refresco explícito cuando sea posible.",
      ),
      control(
        "performance-query-density",
        "performance",
        "Densidad de consultas en interfaces",
        "Señala interfaces con más de tres consultas directas a Record Types.",
        denseInterfaces.length ? "review" : "passed",
        denseInterfaces,
        "Agrupa consultas, reutiliza datos ya cargados y revisa el comportamiento de refresco.",
      ),
    ].map((item) => {
      const decision = stored[item.id] || {};
      return {
        ...item,
        status: STATUS_LABELS[decision.status]
          ? decision.status
          : item.automaticStatus,
        note: text(decision.note),
        evidenceReference: text(decision.evidenceReference),
        manualStatus: STATUS_LABELS[decision.status] ? decision.status : "",
        manuallyReviewed: Boolean(decision.status || decision.note || decision.evidenceReference),
      };
    });
    const count = (status) => controls.filter((item) => item.status === status).length;
    return {
      controls,
      testRun,
      impactPlan,
      summary: {
        total: controls.length,
        pending: count("pending") + count("review"),
        passed: count("passed"),
        failed: count("failed"),
        manual: controls.filter((item) => item.manuallyReviewed).length,
        evidence: controls.reduce((total, item) => total + item.evidence.length, 0),
        impactRules: impactPlan.length,
        impactUntested: impactPlan.filter((item) =>
          testPlan ? !item.officialCases : !item.tested,
        ).length,
      },
    };
  }

  return Object.freeze({ STATUS_LABELS, parseTestRun, build });
});
