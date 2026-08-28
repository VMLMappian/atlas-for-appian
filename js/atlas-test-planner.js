/* Atlas for Appian · cobertura efectiva y plan de pruebas por impacto. */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.AppianAtlasTestPlanner = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  function text(value) {
    return String(value == null ? "" : value);
  }

  function decode(value) {
    return text(value).replace(/&(?:lt|gt|amp|quot|apos);/gi, (entity) => ({
      "&lt;": "<", "&gt;": ">", "&amp;": "&", "&quot;": '"', "&apos;": "'",
    })[entity.toLowerCase()] || entity);
  }

  function tagValue(source, name) {
    const match = text(source).match(
      new RegExp(`<(?:[A-Za-z0-9_-]+:)?${name}(?:\\s[^>]*)?>\\s*(?:<!\\[CDATA\\[([\\s\\S]*?)\\]\\]>|([^<]*))<\\/(?:[A-Za-z0-9_-]+:)?${name}>`, "i"),
    );
    return decode(match?.[1] ?? match?.[2]).trim();
  }

  function testConfiguration(source) {
    const value = text(source);
    const typedValues = [...value.matchAll(/<(?:[A-Za-z0-9_-]+:)?typedValue(?:\s[^>]*)?>([\s\S]*?)<\/(?:[A-Za-z0-9_-]+:)?typedValue>/gi)];
    const config = typedValues.map((match) => match[1]).find((block) => /RuleTestConfig/i.test(block));
    if (!config) return { container: false, cases: [], effectiveCases: 0, assertionCases: 0 };
    const cases = [...config.matchAll(/<(?:[A-Za-z0-9_-]+:)?el(?:\s[^>]*)?>([\s\S]*?)<\/(?:[A-Za-z0-9_-]+:)?el>/gi)].map((match, index) => {
      const block = match[1];
      const name = tagValue(block, "name");
      const inputBlocks = [...block.matchAll(/<(?:[A-Za-z0-9_-]+:)?ruleInputTestConfigs(?:\s[^>]*)?>([\s\S]*?)<\/(?:[A-Za-z0-9_-]+:)?ruleInputTestConfigs>/gi)];
      const inputs = inputBlocks.map((input) => ({
        name: tagValue(input[1], "nameRef"),
        value: tagValue(input[1], "value"),
        configured: /<(?:[A-Za-z0-9_-]+:)?value\b/i.test(input[1]),
      })).filter((input) => input.name);
      const assertion = block.match(/<(?:[A-Za-z0-9_-]+:)?assertions\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:[A-Za-z0-9_-]+:)?assertions>)/i);
      const assertionBody = text(assertion?.[2]).replace(/<[^>]+>|\s+/g, "");
      const hasAssertion = Boolean(assertion && !/xsi:nil=["']true/i.test(assertion[1] || "") && assertionBody);
      const meaningfulName = Boolean(name && !/^(?:vac[ií]o|empty|caso de prueba sin nombre)$/i.test(name));
      const effective = meaningfulName || inputs.some((input) => input.configured) || hasAssertion;
      return {
        id: `case-${index + 1}`,
        name: name || "Caso sin nombre",
        inputs,
        hasAssertion,
        effective,
        defaultCase: /<(?:[A-Za-z0-9_-]+:)?isDefault>\s*true/i.test(block),
      };
    });
    return {
      container: true,
      cases,
      effectiveCases: cases.filter((item) => item.effective).length,
      assertionCases: cases.filter((item) => item.hasAssertion).length,
    };
  }

  function normalized(value) {
    return text(value).trim().replace(/^\{|\}$/g, "").toLowerCase();
  }

  function consumersOf(target, objects) {
    return (objects || []).filter((candidate) => {
      if (candidate.id === target.id) return false;
      if (Array.isArray(candidate.references) && candidate.references.some((reference) => reference.targetId === target.id)) return true;
      return (candidate.uses || []).some((reference) => {
        const value = text(reference).toLowerCase();
        return value === normalized(target.uuid) || value.includes(normalized(target.name));
      });
    });
  }

  function scenariosFor(object) {
    const scenarios = [{ name: "Camino principal", reason: "Resultado esperado con entradas válidas y representativas." }];
    const inputs = (object.inputs || []).filter((input) => input?.[0]);
    if (inputs.length)
      scenarios.push({ name: "Entradas nulas", reason: `Validar ausencia de ${inputs.slice(0, 3).map((input) => input[0]).join(", ")}.` });
    const types = inputs.map((input) => text(input[1]).toLowerCase()).join(" ");
    if (/text|string/.test(types)) scenarios.push({ name: "Texto vacío y límite", reason: "Probar cadena vacía, espacios y longitud máxima razonable." });
    if (/int|integer|decimal|number|long|double/.test(types)) scenarios.push({ name: "Valores numéricos frontera", reason: "Probar 0, negativos, máximo y valor fuera de rango." });
    if (/date|time/.test(types)) scenarios.push({ name: "Fechas frontera", reason: "Probar pasado, futuro, cambio de día y ausencia de fecha." });
    if (/\?list|list|array/.test(types)) scenarios.push({ name: "Colecciones", reason: "Probar lista vacía, un elemento y volumen representativo." });
    const code = text(object.code);
    if (/\bif\s*\(|a!match\s*\(|a!choose\s*\(/i.test(code)) scenarios.push({ name: "Cada rama de decisión", reason: "Ejecutar al menos un caso por resultado lógico observable." });
    if (/a!queryRecordType|a!queryEntity|a!queryRecordByIdentifier/i.test(code)) scenarios.push({ name: "Consulta sin resultados", reason: "Confirmar el contrato cuando no existen datos o el identificador no aparece." });
    if (/integration!|a!httpQuery|connectedSystem|webapi/i.test(code)) scenarios.push({ name: "Dependencia indisponible", reason: "Validar timeout, error funcional y respuesta no autorizada." });
    if (/loggedInUser|isUserMemberOfGroup|groupMembers/i.test(code)) scenarios.push({ name: "Permisos", reason: "Probar usuario autorizado, no autorizado y sin pertenencia esperada." });
    return scenarios.slice(0, 8);
  }

  function officialRule(object, testRun) {
    return testRun?.rules?.find((rule) =>
      (rule.matchedObjectId && rule.matchedObjectId === object.id) ||
      normalized(rule.uuid) === normalized(object.uuid) ||
      normalized(rule.name) === normalized(object.name),
    ) || null;
  }

  function build(objects, testRun, options = {}) {
    const allObjects = Array.isArray(objects) ? objects : [];
    const changedIds = new Set(options.changedObjectIds || []);
    const eligible = allObjects.filter((object) => ["expression", "integration"].includes(object.type));
    const rules = eligible.map((object) => {
      const config = testConfiguration(object.code);
      const consumers = consumersOf(object, allObjects);
      const official = officialRule(object, testRun);
      const officialCases = official?.tests || [];
      const failed = officialCases.filter((item) => item.status !== "PASS").length;
      const consumerWeight = consumers.reduce((total, consumer) => total + ({ webapi: 7, process: 6, interface: 5, integration: 5 }[consumer.type] || 2), 0);
      const branchCount = (text(object.code).match(/\bif\s*\(|a!match\s*\(|a!choose\s*\(/gi) || []).length;
      const changed = changedIds.has(object.id);
      const priorityScore = consumerWeight + Math.min(15, branchCount * 2) + (config.effectiveCases ? 0 : 18) + (changed ? 20 : 0) + (failed ? 25 : 0);
      const priority = priorityScore >= 45 ? "critical" : priorityScore >= 28 ? "high" : priorityScore >= 14 ? "medium" : "low";
      const status = failed ? "failed" : officialCases.length ? "executed" : config.effectiveCases ? "configured" : "uncovered";
      return {
        objectId: object.id,
        objectName: object.name,
        objectType: object.type,
        path: object.path,
        consumers: consumers.map((consumer) => ({ id: consumer.id, name: consumer.name, type: consumer.type })),
        consumerCount: consumers.length,
        branchCount,
        changed,
        priority,
        priorityScore,
        status,
        containerDetected: config.container,
        effectiveCases: config.effectiveCases,
        assertionCases: config.assertionCases,
        configuredCases: config.cases.filter((item) => item.effective),
        officialCases: officialCases.length,
        failedCases: failed,
        scenarios: scenariosFor(object),
      };
    }).sort((left, right) => right.priorityScore - left.priorityScore || left.objectName.localeCompare(right.objectName));
    const configured = rules.filter((rule) => rule.effectiveCases > 0).length;
    const executed = rules.filter((rule) => rule.officialCases > 0).length;
    return {
      rules,
      summary: {
        eligible: rules.length,
        configured,
        uncovered: rules.length - configured,
        executed,
        failed: rules.filter((rule) => rule.failedCases > 0).length,
        critical: rules.filter((rule) => rule.priority === "critical").length,
        effectiveCases: rules.reduce((total, rule) => total + rule.effectiveCases, 0),
        assertionCases: rules.reduce((total, rule) => total + rule.assertionCases, 0),
      },
    };
  }

  function findings(plan, objects) {
    const byId = new Map((objects || []).map((object) => [object.id, object]));
    return (plan?.rules || [])
      .filter((rule) => rule.status === "uncovered" && ["critical", "high"].includes(rule.priority))
      .slice(0, 40)
      .map((rule) => ({
        ruleId: `testing-uncovered-${rule.objectId}`,
        category: "testing",
        severity: rule.priority === "critical" ? "warning" : "info",
        title: "Regla de impacto alto sin casos efectivos",
        message: `${rule.consumerCount} consumidores y ${rule.branchCount} decisiones detectadas. Crea primero: ${rule.scenarios.slice(0, 3).map((scenario) => scenario.name).join(", ")}.`,
        object: byId.get(rule.objectId),
        confidence: "high",
      }));
  }

  function toCsv(plan) {
    const quote = (value) => `"${text(value).replace(/"/g, '""')}"`;
    const rows = [["Prioridad", "Objeto", "Tipo", "Estado", "Consumidores", "Casos efectivos", "Casos ejecutados", "Escenarios propuestos"]];
    (plan?.rules || []).forEach((rule) => rows.push([
      rule.priority, rule.objectName, rule.objectType, rule.status, rule.consumerCount,
      rule.effectiveCases, rule.officialCases, rule.scenarios.map((scenario) => scenario.name).join(" | "),
    ]));
    return rows.map((row) => row.map(quote).join(",")).join("\n");
  }

  return Object.freeze({ build, findings, testConfiguration, toCsv });
});
