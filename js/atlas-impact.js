/* Atlas for Appian · entorno, retirada segura, contratos y migración. */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.AppianAtlasImpact = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const text = (value) => String(value == null ? "" : value);
  const array = (value) => (Array.isArray(value) ? value : []);
  const normalized = (value) =>
    text(value).trim().replace(/^\{|\}$/g, "").toLowerCase();

  function decodeXml(value) {
    return text(value).replace(
      /&(?:lt|gt|amp|quot|apos|#39);/gi,
      (entity) =>
        ({
          "&lt;": "<",
          "&gt;": ">",
          "&amp;": "&",
          "&quot;": '"',
          "&apos;": "'",
          "&#39;": "'",
        })[entity.toLowerCase()] || entity,
    );
  }

  function tagValue(source, name) {
    const match = text(source).match(
      new RegExp(
        `<(?:[A-Za-z0-9_-]+:)?${name}(?:\\s[^>]*)?>\\s*(?:<!\\[CDATA\\[([\\s\\S]*?)\\]\\]>|([^<]*))<\\/(?:[A-Za-z0-9_-]+:)?${name}>`,
        "i",
      ),
    );
    return decodeXml(match?.[1] ?? match?.[2]).trim();
  }

  function tagBlock(source, name) {
    return (
      text(source).match(
        new RegExp(
          `<(?:[A-Za-z0-9_-]+:)?${name}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/(?:[A-Za-z0-9_-]+:)?${name}>`,
          "i",
        ),
      )?.[1] || ""
    );
  }

  function unique(values) {
    return [...new Set(values.map((value) => text(value).trim()).filter(Boolean))];
  }

  function objectRef(object) {
    return {
      id: object.id,
      uuid: object.uuid,
      type: object.type,
      name: object.name,
      path: object.path,
      description: object.description,
    };
  }

  function referenceMatches(reference, target) {
    if (reference?.targetId && reference.targetId === target.id) return true;
    const values = [
      reference?.targetName,
      reference?.targetUuid,
      reference?.raw,
      typeof reference === "string" ? reference : "",
    ].map(normalized);
    const names = [target.name, target.uuid, target.id].map(normalized).filter(Boolean);
    return values.some((value) =>
      names.some(
        (name) =>
          value === name ||
          value.includes(`!${name}`) ||
          value.includes(`{${name}}`) ||
          (name.length > 5 && value.includes(name)),
      ),
    );
  }

  function consumers(objects, target) {
    return array(objects).filter(
      (candidate) =>
        candidate.id !== target.id &&
        (array(candidate.references).some((reference) =>
          referenceMatches(reference, target),
        ) ||
          array(candidate.uses).some((reference) =>
            referenceMatches(reference, target),
          )),
    );
  }

  function testPlan(objects, testRun) {
    const all = array(objects);
    const official = new Map(
      array(testRun?.rules).flatMap((rule) =>
        [rule.name, rule.uuid]
          .map(normalized)
          .filter(Boolean)
          .map((key) => [key, rule]),
      ),
    );
    return all
      .filter((object) => object.type === "expression")
      .map((rule) => {
        const match = official.get(normalized(rule.name)) || official.get(normalized(rule.uuid));
        return {
          object: rule,
          consumers: consumers(all, rule).length,
          tested: Boolean(match),
          cases: match?.tests?.length || 0,
          scenarios: [
            "valor nulo",
            "valor límite",
            "dato inexistente",
            "permisos insuficientes",
            "error de dependencia",
          ],
        };
      })
      .sort(
        (left, right) =>
          Number(left.tested) - Number(right.tested) ||
          right.consumers - left.consumers,
      );
  }

  function constantInfo(object) {
    const source = text(object.code);
    const constant = tagBlock(source, "constant") || source;
    const typed = tagBlock(constant, "typedValue");
    const valueBlock = tagBlock(typed, "value");
    let values = [...valueBlock.matchAll(/<(?:[A-Za-z0-9_-]+:)?el(?:\s[^>]*)?>([\s\S]*?)<\/(?:[A-Za-z0-9_-]+:)?el>/gi)]
      .map((match) => decodeXml(match[1].replace(/<[^>]+>/g, "")).trim())
      .filter(Boolean);
    if (!values.length) {
      const scalar = decodeXml(valueBlock.replace(/<[^>]+>/g, "")).trim();
      if (scalar) values = [scalar];
    }
    if (!values.length && source && !/<constant(?=\s|>)/i.test(source)) values = [source.trim()];
    const nameAndDescription = `${object.name} ${object.description}`;
    const sensitive = /password|passwd|pwd|secret|token|api.?key|credential|credencial|private.?key|usuario.?gen[eé]rico/i.test(nameAndDescription);
    const explicit = /^true$/i.test(tagValue(constant, "isEnvironmentSpecific"));
    const dataType = tagValue(tagBlock(typed, "type"), "name") || "Any Type";
    const joined = `${nameAndDescription} ${values.join(" ")}`;
    let category = "Configuración general";
    if (/url|endpoint|host|domain|dominio|https?:\/\//i.test(joined)) category = "Conectividad";
    else if (/group|grupo|role|rol|user|usuario/i.test(joined)) category = "Identidad y seguridad";
    else if (/folder|carpeta|document|documento/i.test(joined)) category = "Documentos y carpetas";
    else if (/task|tarea|process|proceso|record|tipo.?registro|id[_ -]?/i.test(joined)) category = "Identificadores de objetos";
    else if (/mail|email|correo/i.test(joined)) category = "Mensajería";
    const hasEnvironmentSignal =
      explicit ||
      sensitive ||
      /https?:\/\/|\b(?:dev|test|uat|pre|pro|prod)[.-][A-Za-z0-9.-]+|@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/i.test(joined) ||
      /(?:^|_)(?:URL|HOST|ENDPOINT|DOMAIN|ENV|ENTORNO|TOKEN|SECRET|APIKEY|FOLDER|GROUP|USER)(?:_|$)/i.test(object.name);
    return { values, sensitive, explicit, dataType, category, hasEnvironmentSignal };
  }

  function maskedValue(value, secret) {
    if (secret) return "••••••••";
    const raw = text(value);
    if (/^https?:\/\//i.test(raw)) {
      try {
        const parsed = new URL(raw);
        const host = parsed.hostname;
        const safeHost = host.length < 5 ? "••••" : `${host[0]}${"•".repeat(Math.min(8, host.length - 2))}${host.at(-1)}`;
        return `${parsed.protocol}//${safeHost}${parsed.pathname === "/" ? "" : parsed.pathname}`;
      } catch (error) {
        return "<URL configurada>";
      }
    }
    if (/@/.test(raw)) return raw.replace(/^[^@]+/, "••••");
    return raw.length > 80 ? `${raw.slice(0, 77)}…` : raw;
  }

  function environment(objects, packageInfo) {
    const rows = [];
    array(objects).forEach((object) => {
      if (object.type === "constant") {
        const info = constantInfo(object);
        if (!info.hasEnvironmentSignal) return;
        const reasons = [];
        if (info.explicit) reasons.push("Appian la marca como específica del entorno");
        if (info.sensitive) reasons.push("el nombre sugiere información sensible");
        if (/https?:\/\//i.test(info.values.join(" "))) reasons.push("contiene una URL");
        if (!reasons.length) reasons.push(`posible ${info.category.toLowerCase()}`);
        rows.push({
          object: objectRef(object),
          explicit: info.explicit,
          secret: info.sensitive,
          values: info.values.map((value) => maskedValue(value, info.sensitive)),
          dataType: info.dataType,
          category: info.category,
          confidence: info.explicit ? "verificada" : info.sensitive ? "alta" : "media",
          reason: reasons.join("; "),
          action: info.explicit
            ? "Confirmar su entrada en el ICF del entorno destino"
            : "Decidir si debe marcarse como específica del entorno",
        });
        return;
      }
      if (["integration", "dataStore"].includes(object.type)) {
        const source = text(object.code);
        const endpoint = tagValue(source, "relativePath") || tagValue(source, "url");
        const connectedSystem = tagValue(source, "connectedSystemUuid");
        rows.push({
          object: objectRef(object),
          explicit: false,
          secret: false,
          values: unique([
            endpoint && `Ruta: ${endpoint}`,
            connectedSystem && `Connected System: ${maskedValue(connectedSystem, false)}`,
          ]),
          dataType: object.type,
          category: object.type === "integration" ? "Conectividad" : "Fuente de datos",
          confidence: endpoint || connectedSystem ? "alta" : "media",
          reason: endpoint || connectedSystem ? "depende de configuración externa" : "la conexión se resuelve en cada entorno",
          action: "Validar conexión, credenciales y disponibilidad en el destino",
        });
      }
    });
    rows.sort(
      (left, right) =>
        Number(right.secret) - Number(left.secret) ||
        Number(right.explicit) - Number(left.explicit) ||
        left.object.name.localeCompare(right.object.name),
    );
    const safeName = (value) => text(value).replace(/[^A-Za-z0-9_.-]/g, "_");
    const template = rows
      .filter((row) => row.object.type === "constant")
      .map(
        (row) =>
          `# ${row.category} · ${row.reason}\n${safeName(row.object.name)}=<CONFIGURE_IN_TARGET_ENVIRONMENT>`,
      )
      .join("\n\n");
    return {
      rows,
      customizationFiles: array(packageInfo?.customizationFiles),
      template,
      summary: {
        candidates: rows.length,
        explicit: rows.filter((row) => row.explicit).length,
        secrets: rows.filter((row) => row.secret).length,
        missingCustomization: rows.some((row) => row.explicit) && !array(packageInfo?.customizationFiles).length,
      },
    };
  }

  function environmentFindings(objects, packageInfo) {
    const model = environment(objects, packageInfo);
    return model.rows
      .filter((row) => row.object.type === "constant" && !row.explicit && (row.secret || row.category === "Conectividad"))
      .slice(0, 30)
      .map((row) => ({
        ruleId: `environment-${row.object.id}`,
        category: "deployment",
        severity: row.secret ? "warning" : "info",
        title: "Configuración ambiental por confirmar",
        message: `${row.reason}. ${row.action}. El valor sensible, si existe, permanece enmascarado.`,
        object: row.object,
        confidence: row.confidence === "alta" ? "high" : "medium",
      }));
  }

  function unused(objects, dependency) {
    const all = array(objects);
    const edges = array(dependency?.edges);
    const incomingFromGraph = (object) =>
      edges.filter((edge) =>
        [object.name, object.uuid, object.id]
          .map(normalized)
          .filter(Boolean)
          .some((target) => normalized(edge.to) === target),
      );
    const excluded = new Set(["application", "folder", "group", "dataStore"]);
    return all
      .filter((object) => !excluded.has(object.type))
      .filter(
        (object) =>
          !consumers(all, object).length && !incomingFromGraph(object).length,
      )
      .map((object) => {
        const definiteEntry = ["webapi", "site", "record"].includes(object.type);
        const possibleEntry = ["process", "interface"].includes(object.type);
        const shared = /(?:^|_)(?:SHARED|ARCH|COMMON|COMUN|CORE)(?:_|$)/i.test(object.name);
        const reusable = ["constant", "expression", "decision", "integration"].includes(object.type);
        const staleSignal = /(?:^|[_ -])(?:OLD|OBSOLETO|DEPRECATED|UNUSED|NO.?USAR|BORRAR|ELIMINAR|BACKUP|COPY|COPIA|TMP|TEMPORAL|PRUEBA)(?:$|[_ -])/i.test(`${object.name} ${object.description || ""}`);
        let classification = "Evidencia insuficiente";
        let confidence = "baja";
        let evidence = "sin consumidor interno resuelto en el ZIP";
        if (definiteEntry) {
          classification = "Punto de entrada externo";
          evidence = "puede ser invocado sin que exista una referencia interna";
        } else if (possibleEntry) {
          classification = "Posible punto de entrada";
          evidence = "puede publicarse en Site, Record Action, tarea o iniciarse externamente";
        } else if (shared) {
          classification = "Compartido o de arquitectura";
          evidence = "su nombre indica posible consumo desde otras aplicaciones";
        } else if (reusable && staleSignal) {
          classification = "Probablemente sin uso";
          confidence = "media";
          evidence = "sin consumidores internos resueltos y con nombre o descripción de objeto temporal, obsoleto o copiado";
        } else if (reusable) {
          classification = "Evidencia insuficiente";
          evidence = "objeto reutilizable sin consumidor interno resuelto, pero puede llamarse por UUID, nombre o desde otra aplicación";
        }
        return {
          object,
          confidence,
          classification,
          evidence,
          plan:
            "1) Buscar UUID y nombre en el entorno; 2) confirmar Sites, Record Actions, procesos y llamadas externas; 3) retirar publicación o permisos; 4) observar una ventana operativa; 5) eliminar solo con aprobación y copia recuperable",
        };
      })
      .sort((left, right) => {
        const rank = { "Probablemente sin uso": 0, "Evidencia insuficiente": 1, "Compartido o de arquitectura": 2, "Posible punto de entrada": 3, "Punto de entrada externo": 4 };
        return (rank[left.classification] ?? 9) - (rank[right.classification] ?? 9) || left.object.name.localeCompare(right.object.name);
      });
  }

  function namedInputs(source) {
    return unique(
      [...text(source).matchAll(/<(?:[A-Za-z0-9_-]+:)?namedTypedValue(?:\s[^>]*)?>([\s\S]*?)<\/(?:[A-Za-z0-9_-]+:)?namedTypedValue>/gi)].map(
        (match) => {
          const name = tagValue(match[1], "name");
          const type = tagValue(tagBlock(match[1], "type"), "name");
          return name ? `${name}${type ? ` (${type})` : ""}` : "";
        },
      ),
    );
  }

  function webApiInputs(source) {
    const query = [
      ...source.matchAll(/http!request\.queryParameters\.([A-Za-z_][A-Za-z0-9_]*)/gi),
      ...source.matchAll(/index\s*\(\s*http!request\.queryParameters\s*,\s*["']([^"']+)/gi),
    ].map((match) => `query.${match[1]}`);
    const headers = [
      ...source.matchAll(/http!request\.headers\.([A-Za-z_][A-Za-z0-9_-]*)/gi),
      ...source.matchAll(/index\s*\(\s*http!request\.headers\s*,\s*["']([^"']+)/gi),
    ].map((match) => `header.${match[1]}`);
    const body = [...source.matchAll(/index\s*\(\s*local![A-Za-z_][A-Za-z0-9_]*\s*,\s*["']([^"']+)/gi)].map(
      (match) => `body.${match[1]}`,
    );
    return unique([...query, ...headers, ...body]);
  }

  function responseFields(source) {
    const fields = [];
    for (const response of source.matchAll(/httpResponse[^\(]*\(([\s\S]*?)(?=\n\s*\),|\n\s*\)\s*\))/gi)) {
      const body = response[1].match(/body\s*:\s*(?:toJson[^\(]*\()?\s*\{([\s\S]*?)\}/i)?.[1] || "";
      for (const field of body.matchAll(/(?:^|[,\n{])\s*([A-Za-z_][A-Za-z0-9_]*)\s*:/g)) fields.push(field[1]);
    }
    return unique(fields);
  }

  function headerNames(source) {
    const headersBlock = tagBlock(source, "headers");
    const xmlNames = [...headersBlock.matchAll(/<(?:[A-Za-z0-9_-]+:)?name>([^<]+)<\/(?:[A-Za-z0-9_-]+:)?name>/gi)].map((match) => decodeXml(match[1]));
    const expressionNames = [...source.matchAll(/httpHeader[^\(]*\([\s\S]{0,160}?name\s*:\s*["']([^"']+)/gi)].map((match) => match[1]);
    return unique([...xmlNames, ...expressionNames]);
  }

  function apiContracts(objects) {
    const all = array(objects);
    return all
      .filter((object) => object.type === "webapi" || object.type === "integration")
      .map((object) => {
        const raw = text(object.code || object.raw);
        const source = object.type === "webapi" ? text(object.meta?.expression || raw) : raw;
        const meta = object.meta || {};
        const xmlMethod = tagValue(tagBlock(raw, "configParameters"), "method");
        const method = text(
          meta.httpMethod || meta.method || xmlMethod || (source.match(/\b(GET|POST|PUT|PATCH|DELETE)\b/i) || [])[1] || (object.type === "webapi" ? "POST" : "HTTP"),
        ).toUpperCase();
        const rawEndpoint =
          meta.endpoint ||
          meta.path ||
          tagValue(raw, "relativePath") ||
          tagValue(raw, "url") ||
          (source.match(/https?:\/\/[^\s"']+/i) || [])[0] ||
          "";
        let endpoint = text(rawEndpoint);
        if (object.type === "webapi" && endpoint && !endpoint.startsWith("/")) endpoint = `/suite/webapi/${endpoint}`;
        else if (endpoint && !/^https?:\/\//i.test(endpoint) && !endpoint.startsWith("/")) endpoint = `/${endpoint}`;
        if (!endpoint) endpoint = "Ruta no detectada";
        const inputs = object.type === "webapi" ? webApiInputs(source) : namedInputs(raw);
        const statuses = unique([...source.matchAll(/statusCode\s*:\s*(\d{3})/gi)].map((match) => match[1]));
        const outputFields = responseFields(source);
        const timeout = Number(tagValue(raw, "timeout")) || 0;
        const authType = tagValue(raw, "authType");
        const connectedSystemId = tagValue(raw, "connectedSystemUuid") || text(meta.connectedSystem || meta.connectedSystemName);
        const connectedSystemObject = all.find(
          (candidate) => normalized(candidate.uuid) === normalized(connectedSystemId),
        );
        const connectedSystem = connectedSystemObject?.name || connectedSystemId;
        const failures = [];
        statuses.filter((status) => Number(status) >= 400).forEach((status) => failures.push(`HTTP ${status}`));
        if (/onError/i.test(source)) failures.push("manejador onError");
        if (/onIncomplete/i.test(source)) failures.push("respuesta al superar el tiempo síncrono");
        if (timeout) failures.push(`timeout configurado: ${timeout} s`);
        const detectedAuth = (source.match(/\b(oauth2?|bearer|basic|api.?key)\b/i) || [])[1];
        const auth = object.type === "webapi"
          ? `Seguridad de objeto Appian${detectedAuth ? ` · ${detectedAuth}` : ""}`
          : authType || detectedAuth || (connectedSystem ? "Heredada del Connected System" : "No determinada");
        const bodyExpression = tagValue(raw, "body");
        const body = object.type === "webapi"
          ? /http!request\.body/i.test(source)
            ? "JSON leído desde http!request.body"
            : "Sin body detectado"
          : bodyExpression
            ? `JSON con ${unique([...bodyExpression.matchAll(/["']([^"']+)["']\s*:/g)].map((match) => match[1])).join(", ") || "expresión dinámica"}`
            : "Sin body detectado";
        const responses = [
          ...(statuses.length ? statuses.map((status) => `HTTP ${status}`) : ["HTTP 200/204 por confirmar"]),
          ...outputFields.map((field) => `campo ${field}`),
        ];
        const resolvedConsumers = consumers(all, object).map((item) => item.name);
        const safeEndpoint = endpoint === "Ruta no detectada" ? "/<ruta>" : endpoint;
        const curlHeaders = object.type === "webapi"
          ? " -H 'Appian-API-Key: <API_KEY>'"
          : auth !== "None" && auth !== "No determinada"
            ? " -H 'Authorization: Bearer <TOKEN>'"
            : "";
        return {
          object,
          method,
          endpoint,
          inputs,
          headers: headerNames(raw + source),
          body,
          responses: unique(responses),
          auth,
          connectedSystem: connectedSystem || (object.type === "webapi" ? "No aplica" : "No identificado"),
          timeout,
          failures: unique(failures),
          consumers: resolvedConsumers,
          curl: `curl -X ${method} 'https://<host>${safeEndpoint}'${curlHeaders}${body !== "Sin body detectado" ? " -H 'Content-Type: application/json' -d '<JSON>'" : ""}`,
          completeness: [endpoint !== "Ruta no detectada", method !== "HTTP", Boolean(inputs.length || body !== "Sin body detectado"), Boolean(responses.length), auth !== "No determinada"].filter(Boolean).length,
        };
      });
  }

  function postmanCollection(objects) {
    const contracts = apiContracts(objects);
    return {
      info: {
        name: "Atlas for Appian · contratos",
        schema: "https://schema.getpostman.com/json/collection/v2.1.0/collection.json",
      },
      variable: [{ key: "appianHost", value: "https://<host>" }],
      item: contracts.map((contract) => ({
        name: contract.object.name,
        request: {
          method: contract.method,
          header: unique([
            ...(contract.object.type === "webapi" ? ["Appian-API-Key"] : []),
            ...contract.headers,
          ]).map((key) => ({ key, value: `<${key.toUpperCase().replace(/-/g, "_")}>` })),
          body:
            contract.body !== "Sin body detectado"
              ? { mode: "raw", raw: "<JSON>", options: { raw: { language: "json" } } }
              : undefined,
          url: {
            raw: `{{appianHost}}${contract.endpoint === "Ruta no detectada" ? "/<ruta>" : contract.endpoint}`,
            host: ["{{appianHost}}"],
            path: (contract.endpoint === "Ruta no detectada" ? "<ruta>" : contract.endpoint.replace(/^\//, "")).split("/"),
          },
          description: `Autenticación: ${contract.auth}\nRespuestas: ${contract.responses.join(", ")}\nErrores: ${contract.failures.join(", ") || "Por confirmar"}`,
        },
      })),
    };
  }

  const migrationRules = [
    {
      id: "legacy-integration-editor",
      label: "Integración con editor heredado",
      severity: "alta",
      disposition: "blocker",
      minimumTarget: "25.3",
      types: ["integration"],
      pattern: /<preferredEditor>legacy<\/preferredEditor>/i,
      action: "Abrir y guardar la integración con el editor actual, repetir sus pruebas y validar autenticación, timeout y respuesta.",
    },
    {
      id: "deprecated-query-entity",
      label: "Consulta a Data Store heredada",
      severity: "alta",
      disposition: "blocker",
      minimumTarget: "25.3",
      types: ["expression", "interface"],
      pattern: /a!queryEntity\s*\(|\bqueryEntity\s*\(/i,
      action: "Confirmar soporte en la versión destino y planificar su sustitución por Record Types cuando sea viable.",
    },
    {
      id: "legacy-query-record",
      label: "Consulta de Record Type heredada",
      severity: "alta",
      disposition: "blocker",
      minimumTarget: "25.3",
      types: ["expression", "interface"],
      pattern: /a!queryRecord\s*\(/i,
      action: "Migrar a a!queryRecordType y comprobar campos, filtros, paginación y consumidores.",
    },
  ];

  function versionAtLeast(value, minimum) {
    const parts = (version) => text(version).split(".").map((item) => Number(item) || 0);
    const left = parts(value);
    const right = parts(minimum);
    return left[0] > right[0] || (left[0] === right[0] && left[1] >= right[1]);
  }

  function migration(objects, target) {
    const version = text(target || "No seleccionada");
    return array(objects)
      .flatMap((object) =>
        migrationRules
          .filter((rule) => versionAtLeast(version, rule.minimumTarget))
          .filter((rule) => !rule.types || rule.types.includes(object.type))
          .filter((rule) => rule.pattern.test(text(object.code)))
          .map((rule) => {
            const direct = consumers(objects, object).map((item) => item.name);
            return {
              ...rule,
              object,
              target: version,
              status: rule.disposition === "blocker" ? "blocker" : "review",
              evidence: text(object.code).match(rule.pattern)?.[0]?.replace(/\s+/g, " ").slice(0, 180) || "Coincidencia estática",
              consumers: direct,
              impact: direct.length
                ? `${direct.length} consumidores internos deben entrar en la regresión`
                : "Sin consumidores internos resueltos; confirmar entradas externas",
            };
          }),
      )
      .sort(
        (left, right) =>
          Number(right.disposition === "blocker") - Number(left.disposition === "blocker") ||
          right.consumers.length - left.consumers.length ||
          left.object.name.localeCompare(right.object.name),
      );
  }

  return Object.freeze({
    apiContracts,
    consumers,
    environment,
    environmentFindings,
    migration,
    postmanCollection,
    testPlan,
    unused,
  });
});
