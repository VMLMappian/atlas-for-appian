/* Atlas for Appian · interpretación útil de objetos exportados. */
(function (root, factory) {
  const api = factory(root);
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.AppianObjectInsights = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function (root) {
  "use strict";

  const TYPE_LABELS = Object.freeze({
    string: "Texto",
    text: "Texto",
    int: "Integer",
    integer: "Integer",
    long: "Integer (64 bits)",
    decimal: "Decimal",
    double: "Decimal",
    boolean: "Boolean",
    date: "Date",
    datetime: "Date and Time",
    user: "User",
    group: "Group",
    document: "Document",
  });

  function text(value) {
    return String(value == null ? "" : value);
  }

  function unique(values) {
    return [...new Set((values || []).map((value) => text(value).trim()).filter(Boolean))];
  }

  function decodeXml(value) {
    return text(value).replace(
      /&(?:#(\d+)|#x([0-9a-f]+)|amp|lt|gt|quot|apos);/gi,
      (entity, decimal, hexadecimal) => {
        if (decimal) return String.fromCodePoint(Number(decimal));
        if (hexadecimal) return String.fromCodePoint(parseInt(hexadecimal, 16));
        return {
          "&amp;": "&",
          "&lt;": "<",
          "&gt;": ">",
          "&quot;": '"',
          "&apos;": "'",
        }[entity.toLowerCase()] || entity;
      },
    );
  }

  function tagBlock(source, names) {
    for (const name of names) {
      const match = text(source).match(
        new RegExp(
          `<(?:[A-Za-z0-9_-]+:)?${name}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/(?:[A-Za-z0-9_-]+:)?${name}>`,
          "i",
        ),
      );
      if (match) return match[1];
    }
    return "";
  }

  function tagValue(source, names) {
    const value = tagBlock(source, names);
    if (!value) return "";
    const cdata = value.match(/^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/i);
    return decodeXml(cdata ? cdata[1] : value.replace(/<[^>]+>/g, "")).trim();
  }

  function tagValues(source, names) {
    const expression = new RegExp(
      `<(?:[A-Za-z0-9_-]+:)?(?:${names.join("|")})(?:\\s[^>]*)?>\\s*(?:<!\\[CDATA\\[([\\s\\S]*?)\\]\\]>|([^<]*))<\\/(?:[A-Za-z0-9_-]+:)?(?:${names.join("|")})>`,
      "gi",
    );
    return unique(
      [...text(source).matchAll(expression)].map((match) =>
        decodeXml(match[1] ?? match[2]).trim(),
      ),
    );
  }

  function tagAttribute(source, tagName, attributeName) {
    const element = text(source).match(
      new RegExp(
        `<(?:[A-Za-z0-9_-]+:)?${tagName}(?=\\s|>)([^>]*)>`,
        "i",
      ),
    );
    if (!element) return "";
    const attribute = element[1].match(
      new RegExp(
        `(?:^|\\s)(?:[A-Za-z0-9_-]+:)?${attributeName}\\s*=\\s*(["'])([\\s\\S]*?)\\1`,
        "i",
      ),
    );
    return decodeXml(attribute?.[2]).trim();
  }

  function typeLabel(value) {
    const raw = text(value).trim();
    const list = /\?list$/i.test(raw);
    const base = raw.replace(/\?list$/i, "").replace(/^.*:/, "");
    const label = TYPE_LABELS[base.toLowerCase()] || base || "Any Type";
    return list ? `${label} (lista)` : label;
  }

  function resolveUuid(value, objects) {
    const object = (objects || []).find(
      (candidate) => candidate.uuid === value || candidate.id === value,
    );
    return object ? object.name : "";
  }

  function isSensitiveConstant(object, constant) {
    const haystack = `${object?.name || ""} ${object?.description || ""} ${constant?.purpose || ""}`;
    return /password|passwd|pwd|secret|token|api.?key|credential|credencial|clave|usuario.?gen[eé]rico|authentication|autenticaci[oó]n/i.test(
      haystack,
    );
  }

  function constantPurpose(object, dataType) {
    const value = `${object?.name || ""} ${object?.description || ""} ${dataType}`;
    if (/group|grupo|role|rol|user|usuario/i.test(value)) return "Seguridad e identidad";
    if (/url|endpoint|host|domain|dominio|integration|integraci[oó]n/i.test(value))
      return "Integración y conectividad";
    if (/status|estado|task|tarea|process|proceso|id[_ -]?/i.test(value))
      return "Identificadores y estados";
    if (/mail|email|correo|template|plantilla/i.test(value)) return "Mensajería y plantillas";
    if (/limit|l[ií]mite|timeout|plazo|days|d[ií]as|number|n[uú]mero/i.test(value))
      return "Parámetros de negocio";
    return "Configuración de aplicación";
  }

  function parseConstantSource(source, object = {}, objects = []) {
    const constantBlock = tagBlock(source, ["constant"]) || text(source);
    const typedValue = tagBlock(constantBlock, ["typedValue"]);
    const typeBlock = tagBlock(typedValue, ["type"]);
    const rawType = tagValue(typeBlock, ["name"]);
    const valueBlock = tagBlock(typedValue, ["value"]);
    let values = tagValues(valueBlock, ["el"]);
    if (!values.length) {
      const scalar = decodeXml(valueBlock.replace(/<[^>]+>/g, "")).trim();
      if (scalar) values = [scalar];
    }
    if (!values.length && text(source).trim() && !/<constant(?=\s|>)/i.test(source))
      values = [text(source).trim()];
    const purpose = constantPurpose(object, rawType);
    const sensitive = isSensitiveConstant(object, { purpose });
    const resolvedValues = values.map((value) => resolveUuid(value, objects) || value);
    return {
      dataType: typeLabel(rawType),
      rawType,
      values: sensitive ? values.map(() => "••••••••") : resolvedValues,
      valueCount: values.length,
      sensitive,
      purpose,
      environmentSpecific:
        /^true$/i.test(tagValue(constantBlock, ["isEnvironmentSpecific"])) || false,
      empty: values.length === 0,
    };
  }

  function parseJsonCdata(source) {
    const content = text(source).match(
      /<(?:[A-Za-z0-9_-]+:)?content(?:\s[^>]*)?>\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*<\/(?:[A-Za-z0-9_-]+:)?content>/i,
    );
    if (!content) return null;
    try {
      return JSON.parse(content[1]);
    } catch (error) {
      return null;
    }
  }

  function parseAiSkillSource(source) {
    const json = parseJsonCdata(source) || {};
    const models = Array.isArray(json.models) ? json.models : [];
    const model = models.find((candidate) => candidate.prompt) || models[0] || {};
    const configuration = model.configuration || {};
    const prompt = text(model.prompt);
    const entityFields = unique([
      ...[...prompt.matchAll(/^\s*-\s*([A-Za-zÁÉÍÓÚÜÑáéíóúüñ_][\wÁÉÍÓÚÜÑáéíóúüñ-]*)\s*(?:\(|:)/gm)].map(
        (match) => match[1],
      ),
      ...[...prompt.matchAll(/"([A-Za-zÁÉÍÓÚÜÑáéíóúüñ_][\wÁÉÍÓÚÜÑáéíóúüñ-]*)"\s*:/g)].map(
        (match) => match[1],
      ),
    ]).slice(0, 80);
    const capabilities = Object.entries(configuration)
      .filter(([, enabled]) => enabled === true)
      .map(([name]) => name.replace(/([a-z])([A-Z])/g, "$1 $2"));
    return {
      skillType: text(json.ai_skill_type || model.type).replace(/_/g, " "),
      modelType: text(model.type),
      model: text(model.model),
      multimodalModel: text(model.multimodal_model),
      operationMode: text(model.operation_mode),
      prompt,
      temperature:
        model.temperature === undefined || model.temperature === null
          ? ""
          : text(model.temperature),
      extendedThinking: model.extended_thinking === true,
      templateVersion: text(model.template_version),
      examples: Array.isArray(model.examples) ? model.examples.length : 0,
      features: unique(json.featuresEnabled),
      capabilities: unique(capabilities),
      entityFields,
      exportVersion: tagValue(source, ["exportVersion"]),
      modelCount: models.length,
    };
  }

  function requestFieldMatches(expression, container) {
    const fields = [];
    const direct = new RegExp(
      `http!request\\.${container}\\.([A-Za-z_][A-Za-z0-9_]*)`,
      "gi",
    );
    for (const match of text(expression).matchAll(direct)) fields.push(match[1]);
    const indexed = new RegExp(
      `index\\s*\\(\\s*http!request\\.${container}\\s*,\\s*["']([^"']+)["']`,
      "gi",
    );
    for (const match of text(expression).matchAll(indexed)) fields.push(match[1]);
    return unique(fields);
  }

  function jsonKeys(value) {
    try {
      const parsed = JSON.parse(value);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed))
        return Object.keys(parsed);
    } catch (error) {}
    return [];
  }

  function parseWebApiSource(source, object = {}, objects = []) {
    const packageDetails = root.AppianAtlasPackage?.webApiDetails?.(source) || {};
    const expression =
      packageDetails.expression || tagValue(source, ["expression"]) || text(object.meta?.expression);
    const bodyExample = tagValue(source, ["body"]);
    const bodyFields = jsonKeys(bodyExample);
    for (const match of text(expression).matchAll(
      /index\s*\(\s*local![A-Za-z_][A-Za-z0-9_]*\s*,\s*["']([^"']+)["']/gi,
    ))
      bodyFields.push(match[1]);
    const responseFields = [];
    for (const match of text(expression).matchAll(
      /body\s*:\s*(?:#"[^"]*toJson[^"]*"|(?:a!|fn!)?toJson)\s*\(\s*\{([\s\S]*?)\}\s*\)/gi,
    )) {
      for (const field of match[1].matchAll(/(?:^|[,\n])\s*([A-Za-z_][A-Za-z0-9_]*)\s*:/g))
        responseFields.push(field[1]);
    }
    const statusCodes = unique(
      [...text(expression).matchAll(/statusCode\s*:\s*(\d{3})/gi)].map(
        (match) => match[1],
      ),
    );
    const responseHeaders = unique(
      [...text(expression).matchAll(/httpHeader\s*\([\s\S]{0,180}?name\s*:\s*["']([^"']+)/gi)].map(
        (match) => match[1],
      ),
    );
    const roleBlocks = [
      ...text(source).matchAll(/<role\b[^>]*\bname=["']([^"']+)["'][^>]*>([\s\S]*?)<\/role>/gi),
    ];
    const security = roleBlocks.map((match) => ({
      role: match[1],
      groups: tagValues(match[2], ["groupUuid"]).map(
        (uuid) => resolveUuid(uuid, objects) || uuid,
      ),
    }));
    return {
      name: packageDetails.name || tagAttribute(source, "webApi", "name") || object.name,
      endpoint:
        packageDetails.endpoint || tagValue(source, ["urlAlias", "endpoint"]) || object.meta?.endpoint,
      method:
        packageDetails.method || tagValue(source, ["httpMethod", "method"]) || object.meta?.httpMethod,
      requestBodyType:
        packageDetails.requestBodyType || tagValue(source, ["requestBodyType"]) || object.meta?.requestBodyType,
      loggingEnabled:
        packageDetails.loggingEnabled || tagValue(source, ["loggingEnabled"]) || object.meta?.loggingEnabled,
      expression: decodeXml(expression),
      queryParameters: requestFieldMatches(expression, "queryParameters"),
      headers: requestFieldMatches(expression, "headers"),
      bodyFields: unique(bodyFields),
      usesBody: /http!request\.body/i.test(expression),
      usesPathSegments: /http!request\.pathSegments/i.test(expression),
      responseFields: unique(responseFields),
      statusCodes,
      responseHeaders,
      security,
    };
  }

  function parseIntegrationSource(source, object = {}) {
    const shared = tagBlock(source, ["sharedConfigParameters"]);
    return {
      endpoint:
        tagValue(shared, ["relativePath", "url", "endpoint", "baseUrl"]) ||
        object.meta?.endpoint ||
        "",
      method: tagValue(shared, ["httpMethod", "method"]),
      authentication: tagValue(shared, ["authType", "authenticationType"]),
      contentType: tagValue(shared, ["contentType"]),
      connectedSystem: tagValue(source, ["connectedSystemUuid"]),
      inputs: (object.inputs || []).filter((input) => input?.[0] && input[0] !== "field"),
    };
  }

  function fact(label, value, options = {}) {
    if (value === "" || value == null) return null;
    return { label, value: text(value), ...options };
  }

  function codeConfig(object, title, content, open, hint) {
    return {
      title,
      content: text(content),
      open: Boolean(open),
      hint: hint || (open ? "Código relevante para entender el objeto" : "Consulta avanzada"),
    };
  }

  function analyze(object, objects = []) {
    const source = text(object?.code);
    const type = text(object?.type);
    const usedBy = (objects || []).filter((candidate) =>
      (candidate.uses || []).some(
        (reference) => reference === object.name || reference === object.uuid,
      ),
    ).length;
    const baseFacts = [
      fact("Tipo", type),
      fact("Dependencias", (object.uses || []).length),
      fact("Consumidores", usedBy),
    ].filter(Boolean);
    const result = {
      title: "Resumen interpretado",
      facts: baseFacts,
      sections: [],
      ioTitle: "Entradas / salidas detectadas",
      io: Array.isArray(object.inputs) ? object.inputs : [],
      code: codeConfig(object, "Definición original", source, false),
    };

    if (type === "constant") {
      const constant = parseConstantSource(source, object, objects);
      result.title = "Valor y configuración de la constante";
      result.facts = [
        fact("Finalidad probable", constant.purpose),
        fact("Tipo de dato", constant.dataType),
        fact("Específica del entorno", constant.environmentSpecific ? "Sí" : "No"),
        fact("Número de valores", constant.valueCount),
      ].filter(Boolean);
      result.sections.push({
        title: constant.sensitive ? "Valor protegido" : "Contenido",
        kind: "values",
        items: constant.empty ? ["Sin valor"] : constant.values,
        sensitive: constant.sensitive,
        note: constant.sensitive
          ? "El valor no se muestra porque el nombre o la descripción indican que puede contener credenciales."
          : "Valor exportado en el paquete.",
      });
      result.io = [];
      result.ioTitle = "Contrato de la constante";
      result.code = constant.sensitive
        ? null
        : codeConfig(object, "Ver XML original", source, false, "Normalmente no es necesario");
      return result;
    }

    if (type === "webapi") {
      const api = parseWebApiSource(source, object, objects);
      result.title = "Contrato HTTP de la Web API";
      result.facts = [
        fact("Método", api.method || "No detectado", { tone: "accent" }),
        fact("Endpoint", api.endpoint ? `/suite/webapi/${api.endpoint}` : "No detectado"),
        fact("Tipo de body", api.requestBodyType || (api.usesBody ? "Usado" : "No usado")),
        fact("Logging", /^true$/i.test(api.loggingEnabled) ? "Activado" : "Desactivado"),
      ].filter(Boolean);
      const requestItems = [
        ...api.queryParameters.map((name) => `Query · ${name}`),
        ...api.headers.map((name) => `Header · ${name}`),
        ...api.bodyFields.map((name) => `Body · ${name}`),
        ...(api.usesPathSegments ? ["Path · segmentos dinámicos"] : []),
      ];
      result.sections.push({
        title: "Entradas HTTP detectadas",
        kind: "list",
        items: requestItems.length ? requestItems : ["No se han podido inferir parámetros concretos"],
      });
      result.sections.push({
        title: "Respuesta HTTP detectada",
        kind: "list",
        items: [
          ...(api.responseFields.length
            ? api.responseFields.map((name) => `Campo de salida · ${name}`)
            : ["Cuerpo · construido dinámicamente"]),
          ...(api.statusCodes.length
            ? [`Status explícitos · ${api.statusCodes.join(", ")}`]
            : ["Status · 200 implícito si no se indica otro"]),
          ...api.responseHeaders.map((name) => `Header de respuesta · ${name}`),
        ],
      });
      if (api.security.length)
        result.sections.push({
          title: "Seguridad exportada",
          kind: "list",
          items: api.security.map(
            (entry) =>
              `${entry.role}: ${entry.groups.length ? entry.groups.join(", ") : "sin grupos explícitos"}`,
          ),
        });
      result.ioTitle = "Entradas y salidas HTTP";
      result.io = [
        ...api.queryParameters.map((name) => [name, "Query parameter", "INPUT"]),
        ...api.headers.map((name) => [name, "HTTP header", "INPUT"]),
        ...api.bodyFields.map((name) => [name, "Request body", "INPUT"]),
        ...api.responseFields.map((name) => [name, "Response body", "OUTPUT"]),
        ...api.statusCodes.map((status) => [status, "HTTP status", "OUTPUT"]),
      ];
      result.code = codeConfig(
        object,
        "Código de la Web API",
        api.expression || source,
        true,
        "Expresión ejecutada al recibir la petición",
      );
      return result;
    }

    if (type === "aiSkill") {
      const ai = object.meta?.aiSkill || parseAiSkillSource(source);
      result.title = "Configuración de la AI Skill";
      result.facts = [
        fact("Tipo de skill", ai.skillType || "No detectado"),
        fact("Modo", ai.operationMode || ai.modelType || "No detectado"),
        fact("Modelo", ai.multimodalModel || ai.model || "Gestionado por Appian"),
        fact("Temperatura", ai.temperature),
        fact("Ejemplos", ai.examples),
        fact("Razonamiento extendido", ai.extendedThinking ? "Activado" : "No"),
      ].filter(Boolean);
      if (ai.entityFields?.length)
        result.sections.push({
          title: "Campos de salida solicitados",
          kind: "chips",
          items: ai.entityFields,
        });
      if (ai.capabilities?.length || ai.features?.length)
        result.sections.push({
          title: "Capacidades activas",
          kind: "list",
          items: unique([...(ai.capabilities || []), ...(ai.features || [])]),
        });
      result.ioTitle = "Salida esperada de la AI Skill";
      result.io = (ai.entityFields || []).map((name) => [name, "Campo extraído", "OUTPUT"]);
      result.code = codeConfig(
        object,
        ai.prompt ? "Prompt configurado" : "Definición de la AI Skill",
        ai.prompt || source,
        Boolean(ai.prompt),
        ai.prompt ? "Instrucciones enviadas al modelo" : "No se detectó un prompt textual",
      );
      return result;
    }

    if (type === "integration") {
      const integration = parseIntegrationSource(source, object);
      result.title = "Configuración de la integración";
      result.facts = [
        fact("Ruta o endpoint", integration.endpoint || "No detectado"),
        fact("Método", integration.method || "Configurado dinámicamente"),
        fact("Autenticación", integration.authentication || "No detectada"),
        fact("Content-Type", integration.contentType || "No detectado"),
        fact("Parámetros", integration.inputs.length),
      ].filter(Boolean);
      result.ioTitle = "Parámetros de la integración";
      result.io = integration.inputs;
      return result;
    }

    if (type === "record" || type === "cdt") {
      const fields = object.meta?.fields || [];
      result.title = type === "record" ? "Modelo de datos del Record Type" : "Estructura del CDT";
      result.facts = [
        fact("Origen", object.meta?.sourceName || object.meta?.table || "No detectado"),
        fact("Tipo de origen", object.meta?.sourceType),
        fact("Campos", fields.length || object.inputs?.length || 0),
        fact("Relaciones", object.relationships?.length || object.meta?.relationships?.length || 0),
      ].filter(Boolean);
      result.ioTitle = "Campos detectados";
      return result;
    }

    if (type === "process") {
      result.title = "Estructura del Process Model";
      result.facts = [
        fact("Nodos", object.meta?.processNodes?.length || object.meta?.nodes?.length || 0),
        fact("Conexiones", object.meta?.processEdges?.length || 0),
        fact("Variables", object.meta?.variables?.length || object.inputs?.length || 0),
        fact("Roles", object.meta?.roles?.length || 0),
      ].filter(Boolean);
      result.ioTitle = "Variables de proceso";
      return result;
    }

    if (type === "site") {
      result.title = "Estructura del Site";
      result.facts = [fact("Páginas", object.meta?.pages?.length || 0)].filter(Boolean);
      if (object.meta?.pages?.length)
        result.sections.push({ title: "Páginas publicadas", kind: "list", items: object.meta.pages });
      result.io = [];
      return result;
    }

    if (type === "application") {
      result.title = "Configuración de la aplicación";
      result.facts = [
        fact("Prefijo", object.meta?.prefix || "No detectado"),
        fact("Objetos asociados", object.meta?.associated?.length || 0),
      ].filter(Boolean);
      result.io = [];
      return result;
    }

    if (type === "group") {
      result.title = "Configuración del grupo";
      result.facts = [fact("Tipo de grupo", object.meta?.groupType || "No detectado")].filter(Boolean);
      result.io = [];
      return result;
    }

    if (type === "expression" || type === "interface") {
      result.title = type === "interface" ? "Contrato de la interfaz" : "Contrato de la regla";
      result.facts = [
        fact("Parámetros", object.inputs?.length || 0),
        fact("Dependencias", object.uses?.length || 0),
        fact("Consumidores", usedBy),
      ].filter(Boolean);
      result.ioTitle = type === "interface" ? "Rule inputs de la interfaz" : "Rule inputs";
      result.code = codeConfig(
        object,
        type === "interface" ? "Código SAIL" : "Expresión",
        source,
        true,
      );
      return result;
    }

    return result;
  }

  return Object.freeze({
    analyze,
    parseAiSkillSource,
    parseConstantSource,
    parseIntegrationSource,
    parseWebApiSource,
    typeLabel,
  });
});
