/* Atlas for Appian · motor de documentación técnica y funcional.
 * No accede a red ni al DOM: recibe un modelo normalizado y devuelve HTML/Markdown.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.AppianDocStudio = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const PROFILE_LABELS = Object.freeze({
    technical: "Especificación técnica",
    functional: "Especificación funcional",
    operations: "Manual de operación",
    complete: "Documentación completa",
  });

  const TYPE_LABELS = Object.freeze({
    application: "Aplicación",
    site: "Site",
    interface: "Interface",
    process: "Process Model",
    expression: "Expression Rule",
    decision: "Decision",
    record: "Record Type",
    cdt: "CDT",
    dataStore: "Data Store",
    integration: "Integration / Connected System",
    webapi: "Web API",
    constant: "Constant",
    group: "Group",
    aiSkill: "AI Skill",
    document: "Document",
    folder: "Folder",
  });

  const EXPRESSION_CATEGORIES = Object.freeze([
    {
      id: "process",
      label: "Procesos y tareas",
      purpose: "Inicio de procesos, tareas, workflow y orquestación.",
      patterns: [/(?:^|\s)(?:process model|process|workflow|task|activity|node|proceso|flujo|tarea|actividad|nodo)(?:\s|$)/, /a!startprocess|process!/],
    },
    {
      id: "security",
      label: "Seguridad y permisos",
      purpose: "Autorización, pertenencia a grupos, roles y control de acceso.",
      patterns: [/(?:^|\s)(?:security|permission|authorization|access|role|group|member|seguridad|permiso|autorizacion|acceso|rol|grupo|miembro)(?:\s|$)/, /ismemberofgroup|userhas/],
    },
    {
      id: "integration",
      label: "Integraciones",
      purpose: "Llamadas, adaptación y tratamiento de sistemas externos.",
      patterns: [/(?:^|\s)(?:integration|connector|endpoint|external|api|http|sync|integracion|conector|externo|sincroniz)(?:\s|$)/, /integration!|a!httpquery/],
    },
    {
      id: "data",
      label: "Consulta y acceso a datos",
      purpose: "Búsqueda, consulta y recuperación de Records o entidades.",
      patterns: [/(?:^|\s)(?:get|find|search|query|list|load|fetch|retrieve|obtener|buscar|consultar|listar|cargar|recuperar)(?:\s|$)/, /a!queryrecordtype|a!queryentity|queryrecordtype|queryentity/],
    },
    {
      id: "validation",
      label: "Validación y reglas de negocio",
      purpose: "Condiciones, elegibilidad y validaciones funcionales.",
      patterns: [/(?:^|\s)(?:validate|validation|valid|check|eligible|eligibility|allowed|business rule|validar|validacion|valido|comprobar|elegible|permitido|regla negocio)(?:\s|$)/, /isvalid|can[a-z]/],
    },
    {
      id: "calculation",
      label: "Cálculo",
      purpose: "Importes, totales, fechas, puntuaciones y fórmulas.",
      patterns: [/(?:^|\s)(?:calculate|calculation|compute|total|amount|days|date|score|percentage|formula|calcular|calculo|importe|dias|fecha|puntuacion|porcentaje)(?:\s|$)/],
    },
    {
      id: "transformation",
      label: "Transformación y mapeo",
      purpose: "Conversión, normalización, formato y construcción de estructuras.",
      patterns: [/(?:^|\s)(?:format|map|transform|convert|cast|parse|normalize|build|serialize|formatear|mapear|transformar|convertir|normalizar|construir|serializar)(?:\s|$)/],
    },
    {
      id: "presentation",
      label: "Presentación e interfaz",
      purpose: "Apoyo a SAIL: etiquetas, colores, iconos y composición visual.",
      patterns: [/(?:^|\s)(?:ui|sail|display|label|color|icon|grid|rich text|view|presentacion|interfaz|etiqueta|vista)(?:\s|$)/, /a!(?:richtext|grid|card|section|form)display/],
    },
    {
      id: "document",
      label: "Documentos y ficheros",
      purpose: "Generación y tratamiento de documentos, plantillas y carpetas.",
      patterns: [/(?:^|\s)(?:document|pdf|excel|template|file|folder|documento|plantilla|fichero|archivo|carpeta)(?:\s|$)/],
    },
    {
      id: "general",
      label: "Utilidades reutilizables",
      purpose: "Lógica compartida sin una responsabilidad específica detectable.",
      patterns: [],
    },
  ]);

  const CONSTANT_CATEGORIES = Object.freeze([
    {
      id: "process-task",
      label: "Identificadores de procesos y tareas",
      purpose: "Referencias a Process Models, tareas, actividades o nodos.",
      patterns: [/(?:^|\s)(?:process model|process|workflow|task|activity|node|pm|proc|tsk|proceso|modelo proceso|flujo|tarea|actividad|nodo)(?:\s|$)/],
    },
    {
      id: "security",
      label: "Grupos, roles y seguridad",
      purpose: "Identificadores de grupos, roles, usuarios o permisos.",
      patterns: [/(?:^|\s)(?:group|role|user|security|permission|grp|grupo|rol|usuario|seguridad|permiso)(?:\s|$)/],
    },
    {
      id: "document",
      label: "Documentos, carpetas y plantillas",
      purpose: "Identificadores de documentos, carpetas y plantillas.",
      patterns: [/(?:^|\s)(?:document|folder|template|file|pdf|word|doc|fld|documento|carpeta|plantilla|fichero|archivo)(?:\s|$)/],
    },
    {
      id: "data",
      label: "Datos y Records",
      purpose: "Referencias a Record Types, Data Stores, CDT o entidades.",
      patterns: [/(?:^|\s)(?:record type|record|data store|database|entity|cdt|rt|ds|dse|dato|entidad|base datos)(?:\s|$)/],
    },
    {
      id: "integration",
      label: "Integraciones y endpoints",
      purpose: "URLs, Connected Systems, endpoints y configuración externa.",
      patterns: [/(?:^|\s)(?:url|uri|endpoint|api|integration|connected system|host|port|cs|int|integracion|sistema conectado|servidor|puerto)(?:\s|$)/, /https?:/],
    },
    {
      id: "feature-flag",
      label: "Flags de funcionalidad",
      purpose: "Activación, desactivación y comportamiento condicional.",
      patterns: [/(?:^|\s)(?:feature flag|flag|toggle|enabled|disabled|enable|disable|ff|habilitado|deshabilitado|activar|desactivar)(?:\s|$)/],
    },
    {
      id: "business-parameter",
      label: "Parámetros de negocio y SLA",
      purpose: "Límites, umbrales, plazos, estados y parámetros funcionales.",
      patterns: [/(?:^|\s)(?:limit|threshold|timeout|sla|days|hours|status|type|category|max|min|limite|umbral|plazo|dias|horas|estado|tipo|categoria)(?:\s|$)/],
    },
    {
      id: "message",
      label: "Mensajes y comunicaciones",
      purpose: "Plantillas de correo, asuntos, textos y destinatarios.",
      patterns: [/(?:^|\s)(?:message|email|mail|subject|recipient|notification|msg|notif|mensaje|correo|asunto|destinatario|notificacion)(?:\s|$)/],
    },
    {
      id: "environment",
      label: "Configuración general y de entorno",
      purpose: "Valores de configuración no clasificados en otra finalidad.",
      patterns: [],
    },
  ]);

  function text(value) {
    return String(value == null ? "" : value).trim();
  }

  function escapeHtml(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, (char) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    })[char]);
  }

  function escapeMarkdown(value) {
    return String(value == null ? "" : value)
      .replace(/\\/g, "\\\\")
      .replace(/\|/g, "\\|")
      .replace(/\r?\n/g, " ")
      .trim();
  }

  function htmlText(value, fallback) {
    const valueText = text(value);
    return escapeHtml(valueText || fallback || "Pendiente de completar").replace(/\r?\n/g, "<br>");
  }

  function markdownText(value, fallback) {
    return escapeMarkdown(text(value) || fallback || "Pendiente de completar");
  }

  function meaningfulDescription(value) {
    const valueText = text(value);
    if (!valueText) return "";
    if (/^(?:Archivo exportado de Appian|.+ detectado en .+)$/i.test(valueText)) return "";
    return valueText;
  }

  function searchableObjectText(object) {
    return [object && object.name, object && object.description, object && object.code, ...((object && object.uses) || [])]
      .map((value) => text(value))
      .join(" ")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[_./:!()[\]{}-]+/g, " ")
      .replace(/([a-z])([A-Z])/g, "$1 $2")
      .toLowerCase();
  }

  function classifyWith(object, categories) {
    const corpus = searchableObjectText(object);
    const category = categories.find((candidate) => candidate.patterns.some((pattern) => pattern.test(corpus)))
      || categories[categories.length - 1];
    return {
      id: category.id,
      label: category.label,
      purpose: category.purpose,
      object,
    };
  }

  function classifyExpressionRule(object) {
    return classifyWith(object || {}, EXPRESSION_CATEGORIES);
  }

  function classifyConstant(object) {
    return classifyWith(object || {}, CONSTANT_CATEGORIES);
  }

  function classificationGroups(objects, categories, classifier, incoming) {
    const groups = new Map(categories.map((category) => [category.id, {
      id: category.id,
      label: category.label,
      purpose: category.purpose,
      objects: [],
      count: 0,
    }]));
    objects.forEach((object) => {
      const classification = classifier(object);
      const group = groups.get(classification.id);
      group.objects.push(object);
      group.count += 1;
    });
    return [...groups.values()].filter((group) => group.count).map((group) => {
      group.objects.sort((a, b) => {
        const impact = (incoming.get(b) || 0) - (incoming.get(a) || 0);
        return impact || text(a.name).localeCompare(text(b.name), "es");
      });
      return group;
    });
  }

  function objectImpact(object, incoming) {
    const consumers = incoming.get(object) || 0;
    const dependencies = readableReferences(object.uses).length;
    const typeWeight = {
      process: 6,
      integration: 6,
      webapi: 6,
      record: 5,
      dataStore: 5,
      interface: 4,
      expression: 3,
      decision: 3,
      constant: 2,
      group: 2,
    }[object.type] || 0;
    return consumers * 4 + dependencies * 2 + typeWeight;
  }

  function mostRelevant(objects, incoming, limit) {
    return objects.slice().sort((a, b) => {
      const impact = objectImpact(b, incoming) - objectImpact(a, incoming);
      return impact || text(a.name).localeCompare(text(b.name), "es");
    }).slice(0, limit);
  }

  function appianReferenceParts(value) {
    const raw = text(value).replace(/\\_/g, "_");
    const match = raw.match(/^(recordType|rule|cons|type|fn)!\s*(?:\{([^}]*)\})?([^.\s,;()[\]]+)/i);
    if (!match) return { raw, kind: "", uuid: "", name: raw, path: [] };
    const path = [];
    const remainder = raw.slice(match[0].length);
    const segmentPattern = /\.(fields|relationships)\.\{[^}]*\}([^.\s,;()[\]]+)/gi;
    let segment;
    while ((segment = segmentPattern.exec(remainder))) {
      path.push({ kind: segment[1].toLowerCase(), name: segment[2] });
    }
    return {
      raw,
      kind: match[1].toLowerCase(),
      uuid: match[2] || "",
      name: match[3],
      path,
    };
  }

  function referenceObjectName(value) {
    const reference = appianReferenceParts(value);
    return reference.kind ? reference.name : reference.raw;
  }

  function humanizeAppianReference(value) {
    const reference = appianReferenceParts(value);
    if (!reference.kind) return reference.raw;
    if (reference.kind !== "recordtype") {
      return `${reference.kind}!${reference.name}`;
    }
    return reference.name;
  }

  function readableReferences(values) {
    return [...new Set((values || []).map(humanizeAppianReference).filter(Boolean))];
  }

  function appianFieldType(value) {
    const raw = text(value).replace(/^(?:xsd|xs):/i, "");
    if (!raw) return "Tipo no detectable";
    const normalized = raw.toLowerCase().replace(/[\s_-]+/g, "");
    const labels = {
      string: "Text",
      text: "Text",
      varchar: "Text",
      char: "Text",
      int: "Number (Integer)",
      integer: "Number (Integer)",
      long: "Number (Integer)",
      bigint: "Number (Integer)",
      decimal: "Number (Decimal)",
      double: "Number (Decimal)",
      float: "Number (Decimal)",
      number: "Number (Decimal)",
      boolean: "Boolean",
      bool: "Boolean",
      date: "Date",
      datetime: "Date and Time",
      timestamp: "Date and Time",
      time: "Time",
      user: "User",
      group: "Group",
      document: "Document",
      folder: "Folder",
      longtext: "Extra Long Text",
      extralongtext: "Extra Long Text",
      encryptedtext: "Encrypted Text",
      safeuri: "Safe URI",
      duration: "Duration",
    };
    if (labels[normalized]) return labels[normalized];
    if (/^\d+$/.test(normalized)) return `Tipo Appian interno ${raw}`;
    return raw;
  }

  function fieldsOfObject(object) {
    const metaFields = Array.isArray(object && object.meta && object.meta.fields)
      ? object.meta.fields
      : [];
    const source = metaFields.length
      ? metaFields.map((field) => ({
        name: text(field.name),
        display: text(field.display || field.displayName || field.name),
        type: appianFieldType(field.type),
        relationship: text(field.rel || field.relationship),
        uuid: text(field.uuid),
        source: text(field.source || field.sourceFieldName),
      }))
      : ((object && object.inputs) || []).map((field) => ({
        name: text(Array.isArray(field) ? field[0] : field.name),
        display: text(Array.isArray(field) ? field[0] : field.display || field.name),
        type: appianFieldType(Array.isArray(field) ? field[1] : field.type),
        relationship: "",
        uuid: "",
        source: "",
      }));
    const seen = new Set();
    return source.filter((field) => {
      const key = field.name.toLowerCase();
      if (!key || key === "field" || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }

  function fieldRole(object, field) {
    const foreignKeys = new Set((object.fkFieldNames || []).map((name) => text(name).toLowerCase()));
    const name = field.name.toLowerCase();
    if (foreignKeys.has(name)) return "Clave de relación";
    if (field.relationship) return `Relación ${field.relationship}`;
    if (name === "id" || /(?:^|_)id$/.test(name)) return "Identificador";
    return "Dato";
  }

  function slug(value) {
    return text(value || "appian-documentation")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "appian-documentation";
  }

  function normalizeHeader(value) {
    return text(value)
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, " ")
      .trim();
  }

  function parseCsv(csv) {
    const source = String(csv == null ? "" : csv).replace(/^\uFEFF/, "");
    const rows = [];
    let row = [];
    let field = "";
    let quoted = false;
    for (let index = 0; index < source.length; index += 1) {
      const char = source[index];
      if (quoted) {
        if (char === '"' && source[index + 1] === '"') {
          field += '"';
          index += 1;
        } else if (char === '"') quoted = false;
        else field += char;
      } else if (char === '"') quoted = true;
      else if (char === "," || char === ";") {
        row.push(field);
        field = "";
      } else if (char === "\n") {
        row.push(field.replace(/\r$/, ""));
        if (row.some((item) => text(item))) rows.push(row);
        row = [];
        field = "";
      } else field += char;
    }
    row.push(field.replace(/\r$/, ""));
    if (row.some((item) => text(item))) rows.push(row);
    return rows;
  }

  function importComposerCsv(csv) {
    const rows = parseCsv(csv);
    if (rows.length < 2) return [];
    const headers = rows[0].map(normalizeHeader);
    const aliases = {
      id: ["id", "story id", "card number", "numero", "numero de tarjeta"],
      name: ["name", "story", "story name", "action", "card name", "nombre", "historia", "accion"],
      activity: ["activity", "activity name", "actividad"],
      description: ["description", "descripcion", "details", "detalle"],
      persona: ["persona", "role", "rol"],
      acceptanceCriteria: ["acceptance criteria", "criterios de aceptacion", "acceptance", "criterios"],
      objectName: ["object name", "design object", "objeto", "nombre del objeto"],
      status: ["status", "estado"],
    };
    const column = {};
    Object.entries(aliases).forEach(([key, names]) => {
      column[key] = headers.findIndex((header) => names.includes(header));
    });
    const valueAt = (rowValue, key) => column[key] >= 0 ? text(rowValue[column[key]]) : "";
    return rows.slice(1).map((rowValue, index) => ({
      id: valueAt(rowValue, "id") || `STORY-${String(index + 1).padStart(3, "0")}`,
      name: valueAt(rowValue, "name") || valueAt(rowValue, "description").slice(0, 80),
      activity: valueAt(rowValue, "activity"),
      description: valueAt(rowValue, "description"),
      persona: valueAt(rowValue, "persona"),
      acceptanceCriteria: valueAt(rowValue, "acceptanceCriteria"),
      objectName: valueAt(rowValue, "objectName"),
      status: valueAt(rowValue, "status"),
      source: "Composer CSV",
    })).filter((story) => story.name || story.description);
  }

  function parseLines(value) {
    return String(value == null ? "" : value)
      .split(/\r?\n/)
      .map((line) => line.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, "").trim())
      .filter(Boolean);
  }

  function normalizeModel(input) {
    const model = input || {};
    const objects = Array.isArray(model.objects) ? model.objects : [];
    const context = Object.assign({
      applicationName: "",
      version: "",
      environment: "",
      functionalOwner: "",
      technicalOwner: "",
      purpose: "",
      scope: "",
      exclusions: "",
      personas: "",
      kpis: "",
      sla: "",
      externalSystems: "",
      constraints: "",
      requirements: "",
    }, model.context || {});
    const appObject = objects.find((object) => object.type === "application");
    const fallbackName = meaningfulDescription(appObject && appObject.name)
      || text(model.workspaceName).replace(/\.zip$/i, "")
      || "Aplicación Appian";
    if (!text(context.applicationName)) context.applicationName = fallbackName;
    return Object.assign({}, model, {
      objects,
      context,
      stories: Array.isArray(model.stories) ? model.stories : [],
      profile: PROFILE_LABELS[model.profile] ? model.profile : "technical",
      packageInfo: model.packageInfo || {},
      diagnostics: model.diagnostics || {},
      audit: Array.isArray(model.audit) ? model.audit : [],
      bestPractices: Array.isArray(model.bestPractices) ? model.bestPractices : [],
      diagrams: model.diagrams || {},
    });
  }

  function analyze(input) {
    const model = normalizeModel(input);
    const byName = new Map();
    const byUuid = new Map();
    model.objects.forEach((object) => {
      byName.set(text(object.name).toLowerCase(), object);
      byName.set(text(object.name).replace(/^(?:rule!|cons!|type!|recordType!)/i, "").toLowerCase(), object);
      if (text(object.uuid)) byUuid.set(text(object.uuid).toLowerCase(), object);
    });
    const resolveDependency = (name) => {
      const reference = appianReferenceParts(name);
      if (reference.uuid && byUuid.has(reference.uuid.toLowerCase())) {
        return byUuid.get(reference.uuid.toLowerCase());
      }
      const key = referenceObjectName(name).toLowerCase();
      return byName.get(key) || byName.get(key.replace(/^(?:rule!|cons!|type!|recordType!)/i, ""));
    };
    const incoming = new Map(model.objects.map((object) => [object, 0]));
    const consumers = new Map(model.objects.map((object) => [object, []]));
    model.objects.forEach((object) => {
      const resolvedForObject = new Set();
      (object.uses || []).forEach((name) => {
        const dependency = resolveDependency(name);
        if (dependency && dependency !== object && !resolvedForObject.has(dependency)) {
          resolvedForObject.add(dependency);
          incoming.set(dependency, (incoming.get(dependency) || 0) + 1);
          consumers.get(dependency).push(object);
        }
      });
    });
    const objectsByType = {};
    model.objects.forEach((object) => {
      (objectsByType[object.type] || (objectsByType[object.type] = [])).push(object);
    });
    Object.values(objectsByType).forEach((items) => items.sort((a, b) => text(a.name).localeCompare(text(b.name), "es")));

    const roles = new Set(parseLines(model.context.personas));
    (objectsByType.group || []).forEach((object) => roles.add(text(object.name)));
    (objectsByType.process || []).forEach((object) => {
      ((object.meta && object.meta.roles) || []).forEach((role) => roles.add(text(role)));
    });
    roles.delete("");

    const requirements = parseLines(model.context.requirements).map((requirement, index) => ({
      id: `REQ-${String(index + 1).padStart(3, "0")}`,
      name: requirement,
      description: requirement,
      source: "Declarado por el usuario",
    }));
    const declaredStories = [...model.stories, ...requirements];
    const processes = objectsByType.process || [];
    const inferredCapabilities = processes.map((process, index) => {
      const dependencies = (process.uses || []).map(resolveDependency).filter(Boolean);
      return {
        id: `FUN-${String(index + 1).padStart(3, "0")}`,
        name: text(process.name),
        description: meaningfulDescription(process.description) || "El propósito funcional no está documentado en el paquete.",
        persona: ((process.meta && process.meta.roles) || []).join(", "),
        process,
        interfaces: dependencies.filter((object) => object.type === "interface"),
        data: dependencies.filter((object) => object.type === "record" || object.type === "cdt"),
        rules: dependencies.filter((object) => object.type === "expression" || object.type === "decision"),
        evidence: "inferred",
      };
    });

    const pending = [];
    [
      ["purpose", "Objetivo de negocio"],
      ["scope", "Alcance funcional"],
      ["functionalOwner", "Responsable funcional"],
      ["technicalOwner", "Responsable técnico"],
      ["kpis", "KPI de éxito"],
      ["sla", "SLA o plazos comprometidos"],
    ].forEach(([key, label]) => {
      if (!text(model.context[key])) pending.push(label);
    });
    if (!declaredStories.length) pending.push("Requisitos o historias validados");
    if (!text(model.context.environment)) pending.push("Entorno al que corresponde el documento");

    const described = model.objects.filter((object) => meaningfulDescription(object.description)).length;
    const evidence = {
      verified: model.objects.length,
      inferred: inferredCapabilities.length + roles.size,
      pending,
      described,
      descriptionCoverage: model.objects.length ? Math.round((described / model.objects.length) * 100) : 0,
    };

    const expressionGroups = classificationGroups(
      objectsByType.expression || [],
      EXPRESSION_CATEGORIES,
      classifyExpressionRule,
      incoming,
    );
    const constantGroups = classificationGroups(
      objectsByType.constant || [],
      CONSTANT_CATEGORIES,
      classifyConstant,
      incoming,
    );
    const criticalObjects = model.objects.map((object) => ({
      object,
      consumers: incoming.get(object) || 0,
      dependencies: readableReferences(object.uses).length,
      impact: objectImpact(object, incoming),
    })).filter((item) => item.consumers || item.dependencies || item.impact >= 5)
      .sort((a, b) => b.impact - a.impact || text(a.object.name).localeCompare(text(b.object.name), "es"))
      .slice(0, 20);

    const traceability = [];
    declaredStories.forEach((story) => {
      const searchable = `${text(story.name)} ${text(story.description)} ${text(story.objectName)}`.toLowerCase();
      const related = model.objects.filter((object) => searchable.includes(text(object.name).toLowerCase()));
      traceability.push({
        id: text(story.id) || "REQ",
        requirement: text(story.name || story.description),
        persona: text(story.persona),
        objects: related,
        evidence: "declared",
      });
    });
    inferredCapabilities.forEach((capability) => {
      traceability.push({
        id: capability.id,
        requirement: capability.name,
        persona: capability.persona,
        objects: [capability.process, ...capability.interfaces, ...capability.rules, ...capability.data],
        evidence: "inferred",
      });
    });

    return Object.assign({}, model, {
      objectsByType,
      incoming,
      consumers,
      roles: [...roles].sort((a, b) => a.localeCompare(b, "es")),
      requirements,
      declaredStories,
      inferredCapabilities,
      traceability,
      evidence,
      expressionGroups,
      constantGroups,
      criticalObjects,
    });
  }

  function badge(kind, label) {
    const labels = { verified: "Verificado", inferred: "Inferido", declared: "Declarado", pending: "Pendiente" };
    return `<span class="doc-evidence ${escapeHtml(kind)}">${escapeHtml(label || labels[kind] || kind)}</span>`;
  }

  function tableHtml(headers, rows, className) {
    const head = headers.map((header) => `<th>${escapeHtml(header)}</th>`).join("");
    const body = rows.length
      ? rows.map((row) => `<tr>${row.map((cell) => `<td>${cell == null || cell === "" ? "—" : cell}</td>`).join("")}</tr>`).join("")
      : `<tr><td colspan="${headers.length}">Sin información detectable.</td></tr>`;
    return `<div class="doc-table-wrap"><table${className ? ` class="${escapeHtml(className)}"` : ""}><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>`;
  }

  function listHtml(items, emptyText) {
    if (!items.length) return `<p>${escapeHtml(emptyText || "Sin información detectable.")}</p>`;
    return `<ul>${items.map((item) => `<li>${item}</li>`).join("")}</ul>`;
  }

  function classificationRowsHtml(groups) {
    return groups.map((group) => [
      `<strong>${escapeHtml(group.label)}</strong>`,
      escapeHtml(group.purpose),
      String(group.count),
      group.objects.slice(0, 6).map((object) => `<code>${escapeHtml(object.name)}</code>`).join("<br>"),
    ]);
  }

  function limitedSelectionNote(shown, total, label) {
    if (shown >= total) return "";
    return `<p class="doc-caution">Se muestran los ${shown} ${escapeHtml(label)} de mayor impacto de ${total}. El resto permanece consultable en el inventario y el análisis de impacto de Atlas.</p>`;
  }

  const CDT_CATEGORIES = Object.freeze([
    {
      id: "transport",
      label: "Transporte y contratos internos",
      purpose: "Estructuras temporales para mover datos entre interfaces, reglas, procesos o integraciones; no implican una tabla propia.",
    },
    {
      id: "persistent",
      label: "Entidades persistentes heredadas",
      purpose: "CDT con anotación de tabla. Suele representar persistencia JPA o un modelo anterior a Record Types.",
    },
    {
      id: "view",
      label: "Lectura y vistas",
      purpose: "Estructuras orientadas a consultas, proyecciones o vistas de base de datos.",
    },
    {
      id: "audit",
      label: "Auditoría e histórico",
      purpose: "Estructuras destinadas a conservar cambios, versiones o trazabilidad.",
    },
  ]);

  function classifyCdt(object) {
    const name = text(object && object.name).toLowerCase();
    const code = text(object && object.code);
    const source = text(object && object.meta && (object.meta.table || object.meta.sourceName));
    if (/(?:^|_)(?:aud|audit|historico|history)(?:_|$)/i.test(name)) return CDT_CATEGORIES[3];
    if (/(?:^|_)(?:view|vista)(?:_|$)/i.test(name) || /\bVIEW\b/i.test(text(object && object.meta && object.meta.sourceType)))
      return CDT_CATEGORIES[2];
    if (source || /@Table\s*\(/i.test(code)) return CDT_CATEGORIES[1];
    return CDT_CATEGORIES[0];
  }

  function cdtSource(object, category) {
    const explicit = text(object && object.meta && (object.meta.table || object.meta.sourceName));
    if (explicit) return explicit;
    const match = text(object && object.code).match(/@Table\s*\(\s*name\s*=\s*["']([^"']+)/i);
    if (match) return match[1];
    return category.id === "transport" ? "Sin tabla propia detectable" : "Fuente por confirmar";
  }

  function cdtDocumentationHtml(data, cdts) {
    if (!cdts.length)
      return `<p>No se detectaron CDT en el paquete. El intercambio de datos puede realizarse directamente con Record Types o tipos primitivos.</p>`;
    const grouped = new Map(CDT_CATEGORIES.map((category) => [category.id, []]));
    cdts.forEach((object) => grouped.get(classifyCdt(object).id).push(object));
    const summary = CDT_CATEGORIES.map((category) => ({
      ...category,
      objects: grouped.get(category.id),
    })).filter((category) => category.objects.length);
    const sections = summary.map((category) => {
      const ordered = mostRelevant(category.objects, data.incoming, 60);
      const rows = ordered.map((object) => {
        const fields = fieldsOfObject(object);
        const consumers = (data.consumers.get(object) || []).slice(0, 5);
        const visibleFields = fields.slice(0, 8);
        const fieldText = visibleFields.length
          ? visibleFields
              .map((field) => `<code>${escapeHtml(field.name)}</code> <span class="subtext">${escapeHtml(field.type)}</span>`)
              .join(" · ") + (fields.length > visibleFields.length ? ` <span class="subtext">· +${fields.length - visibleFields.length} más</span>` : "")
          : "No se han podido interpretar los campos";
        return [
          `<strong>${escapeHtml(object.name)}</strong><span class="subtext">${htmlText(meaningfulDescription(object.description), category.purpose)}</span>`,
          fieldText,
          String(fields.length),
          consumers.length
            ? consumers.map((consumer) => `<code>${escapeHtml(consumer.name)}</code>`).join("<br>")
            : "Sin consumidor interno resuelto",
          escapeHtml(cdtSource(object, category)),
        ];
      });
      return `<h4>${escapeHtml(category.label)} · ${category.objects.length}</h4><p>${escapeHtml(category.purpose)}</p>${tableHtml(["CDT y finalidad", "Contrato de campos", "Campos", "Usado por", "Persistencia / fuente"], rows, "doc-cdt-overview")}${limitedSelectionNote(ordered.length, category.objects.length, `CDT de ${category.label.toLowerCase()}`)}`;
    }).join("");
    return `<p>Los CDT no se presentan como si todos fueran entidades de base de datos. Se separan por responsabilidad para distinguir persistencia, vistas, auditoría y estructuras que solo transportan datos.</p><div class="doc-meta">${summary.map((category) => `<div><b>${category.objects.length}</b>${escapeHtml(category.label)}</div>`).join("")}</div>${sections}<p class="doc-caution">${badge("inferred")} La categoría se obtiene del nombre, las anotaciones JPA, la fuente y los consumidores observables. Confirma los casos dudosos en Designer antes de retirar o modificar un CDT.</p>`;
  }

  function cdtDocumentationMarkdown(data, cdts) {
    if (!cdts.length) return "_No se detectaron CDT en el paquete._";
    const grouped = new Map(CDT_CATEGORIES.map((category) => [category.id, []]));
    cdts.forEach((object) => grouped.get(classifyCdt(object).id).push(object));
    return CDT_CATEGORIES.filter((category) => grouped.get(category.id).length).map((category) => {
      const objects = mostRelevant(grouped.get(category.id), data.incoming, 60);
      const rows = objects.map((object) => {
        const fields = fieldsOfObject(object);
        const consumers = (data.consumers.get(object) || []).slice(0, 5);
        return [
          object.name,
          meaningfulDescription(object.description) || category.purpose,
          fields.slice(0, 8).map((field) => `${field.name} (${field.type})`).join(", ") + (fields.length > 8 ? `, +${fields.length - 8} más` : ""),
          consumers.map((consumer) => consumer.name).join(", ") || "Sin consumidor interno resuelto",
          cdtSource(object, category),
        ];
      });
      return `#### ${category.label} · ${grouped.get(category.id).length}\n\n${category.purpose}\n\n${markdownTable(["CDT", "Finalidad", "Contrato de campos", "Usado por", "Persistencia / fuente"], rows)}`;
    }).join("\n\n");
  }

  function recordTypeDocumentationHtml(data, records) {
    if (!records.length) return `<p>No se detectaron Record Types en el paquete.</p>`;
    const relevant = mostRelevant(records, data.incoming, 15);
    const overviewRows = mostRelevant(records, data.incoming, 30).map((record) => {
      const fields = fieldsOfObject(record);
      const relationships = record.relationships || (record.meta && record.meta.relationships) || [];
      return [
        `<strong>${escapeHtml(record.name)}</strong>`,
        htmlText(meaningfulDescription(record.description), "Finalidad no descrita en el paquete"),
        String(fields.length),
        String(relationships.length),
        String(data.incoming.get(record) || 0),
      ];
    });
    const cards = relevant.map((record) => {
      const fields = fieldsOfObject(record);
      const visibleFields = fields.slice(0, 40);
      const relationships = record.relationships || [];
      const consumers = (data.consumers.get(record) || []).slice(0, 10);
      const source = [record.meta && record.meta.sourceType, record.meta && record.meta.sourceName, record.meta && record.meta.table]
        .map(text).filter(Boolean).join(" · ");
      const fieldRows = visibleFields.map((field) => [
        `<strong>${escapeHtml(field.display || field.name)}</strong>`,
        `<code>${escapeHtml(field.name)}</code>${field.source && field.source !== field.name ? `<span class="subtext">Origen: ${escapeHtml(field.source)}</span>` : ""}`,
        escapeHtml(field.type),
        escapeHtml(fieldRole(record, field)),
      ]);
      const relationshipRows = relationships.map((relationship) => [
        `<strong>${escapeHtml(relationship.name || "Relación")}</strong>`,
        escapeHtml(relationship.type || "Tipo no indicado"),
        escapeHtml(relationship.targetName || "Destino no resuelto"),
        escapeHtml(
          relationship.sourceFieldName
            || (record.meta && record.meta.fields || []).find((field) => field.uuid === relationship.sourceFieldUuid)?.name
            || "Campo no resuelto",
        ),
      ]);
      return `<article class="doc-record-card">
        <div class="doc-record-heading"><div><span>Record Type</span><h3>${escapeHtml(record.name)}</h3></div><div class="doc-record-stats"><b>${fields.length}</b> campos · <b>${relationships.length}</b> relaciones · <b>${data.incoming.get(record) || 0}</b> consumidores</div></div>
        <p>${htmlText(meaningfulDescription(record.description), "La finalidad de este Record Type no está descrita en el paquete.")}</p>
        ${source ? `<p><strong>Origen observable:</strong> ${escapeHtml(source)}</p>` : ""}
        <h4>Diccionario de campos</h4>
        ${tableHtml(["Campo", "Nombre técnico", "Tipo Appian", "Papel"], fieldRows, "doc-record-fields")}
        ${visibleFields.length < fields.length ? `<p class="doc-caution">Se muestran 40 de ${fields.length} campos.</p>` : ""}
        <h4>Relaciones</h4>
        ${relationships.length ? tableHtml(["Relación", "Cardinalidad", "Record Type destino", "Campo origen"], relationshipRows, "doc-record-relations") : "<p>Sin relaciones explícitas detectadas.</p>"}
        <h4>Consumido por</h4>
        ${consumers.length ? listHtml(consumers.map((object) => `<code>${escapeHtml(object.name)}</code> · ${escapeHtml(TYPE_LABELS[object.type] || object.type)}`)) : "<p>No se detectaron consumidores dentro del paquete.</p>"}
        ${(data.consumers.get(record) || []).length > consumers.length ? `<p class="doc-caution">… y ${(data.consumers.get(record) || []).length - consumers.length} consumidores más, consultables en el análisis de impacto.</p>` : ""}
      </article>`;
    }).join("");
    return `<h3>Resumen de Record Types</h3>
      ${tableHtml(["Record Type", "Qué representa", "Campos", "Relaciones", "Consumidores"], overviewRows, "doc-record-overview")}
      ${limitedSelectionNote(overviewRows.length, records.length, "Record Types en el resumen")}
      <h3>Detalle de los Record Types principales</h3>
      ${cards}
      ${limitedSelectionNote(relevant.length, records.length, "Record Types detallados")}`;
  }

  function coverHtml(data) {
    const context = data.context;
    const profile = PROFILE_LABELS[data.profile];
    const packageName = text(data.packageInfo.fileName || data.workspaceName) || "No informado";
    return `<div class="doc-cover">
      <div class="cover-brand">Atlas for Appian · Doc Studio</div>
      <h1 class="cover-title">${escapeHtml(context.applicationName)}</h1>
      <p class="cover-sub">${escapeHtml(profile)}</p>
      <div class="cover-meta">
        <div><span>Versión / release</span><b>${htmlText(context.version, "No informada")}</b></div>
        <div><span>Entorno</span><b>${htmlText(context.environment, "No informado")}</b></div>
        <div><span>Objetos</span><b>${data.objects.length}</b></div>
        <div><span>Paquete</span><b>${escapeHtml(packageName)}</b></div>
      </div>
      <div class="cover-doc-info"><p>Generado localmente a partir del paquete Appian y del contexto confirmado por el usuario. Las inferencias aparecen identificadas y deben revisarse antes de aprobar el documento.</p></div>
      <div class="doc-evidence-row">${badge("verified", `${data.evidence.verified} objetos`)} ${badge("inferred", `${data.evidence.inferred} candidatos`)} ${badge("pending", `${data.evidence.pending.length} pendientes`)}</div>
      <div class="cover-footer">Generado ${escapeHtml(data.generatedAt || new Date().toLocaleString("es-ES"))}</div>
    </div>`;
  }

  function contextHtml(data) {
    const c = data.context;
    return `<div class="doc-section"><h2>Contexto y alcance</h2>
      <p>${badge(c.purpose ? "declared" : "pending")} <strong>Objetivo.</strong> ${htmlText(c.purpose)}</p>
      <p>${badge(c.scope ? "declared" : "pending")} <strong>Alcance.</strong> ${htmlText(c.scope)}</p>
      <p>${badge(c.exclusions ? "declared" : "pending")} <strong>Fuera de alcance.</strong> ${htmlText(c.exclusions)}</p>
      <p>${badge(c.constraints ? "declared" : "pending")} <strong>Restricciones.</strong> ${htmlText(c.constraints)}</p>
      <div class="doc-meta"><div><b>${htmlText(c.functionalOwner, "Pendiente")}</b>Responsable funcional</div><div><b>${htmlText(c.technicalOwner, "Pendiente")}</b>Responsable técnico</div><div><b>${data.evidence.descriptionCoverage}%</b>Objetos con descripción</div></div>
    </div>`;
  }

  function technicalHtml(data, includeContext) {
    const showContext = includeContext !== false;
    const by = data.objectsByType;
    const typeRows = Object.keys(by).sort().map((type) => [
      `<strong>${escapeHtml(TYPE_LABELS[type] || type)}</strong>`,
      String(by[type].length),
      escapeHtml((data.types && data.types[type] && data.types[type].desc) || "Objeto de diseño Appian"),
    ]);
    const records = by.record || [];
    const cdts = by.cdt || [];
    const processes = by.process || [];
    const relevantProcesses = mostRelevant(processes, data.incoming, 25);
    const processRows = relevantProcesses.map((object) => [
      `<strong>${escapeHtml(object.name)}</strong>`,
      htmlText(meaningfulDescription(object.description), "Sin descripción"),
      String(((object.meta && object.meta.processNodes) || (object.meta && object.meta.nodes) || []).length),
      escapeHtml(((object.meta && object.meta.roles) || []).join(", ") || "No detectados"),
      escapeHtml(readableReferences(object.uses).join(", ") || "—"),
    ]);
    const integrationObjects = [...(by.integration || []), ...(by.webapi || [])];
    const relevantIntegrations = mostRelevant(integrationObjects, data.incoming, 25);
    const integrationRows = relevantIntegrations.map((object) => [
      `<strong>${escapeHtml(object.name)}</strong>`,
      escapeHtml(TYPE_LABELS[object.type] || object.type),
      `<code>${escapeHtml((object.meta && object.meta.endpoint) || "No visible en el paquete")}</code>`,
      htmlText(meaningfulDescription(object.description), "Sin descripción"),
    ]);
    const groups = by.group || [];
    const relevantGroups = mostRelevant(groups, data.incoming, 25);
    const groupRows = relevantGroups.map((object) => [
      `<strong>${escapeHtml(object.name)}</strong>`,
      escapeHtml((object.meta && object.meta.groupType) || "—"),
      htmlText(meaningfulDescription(object.description), "Sin descripción"),
    ]);
    const constants = by.constant || [];
    const expressionRows = classificationRowsHtml(data.expressionGroups);
    const constantRows = classificationRowsHtml(data.constantGroups);
    const criticalRows = data.criticalObjects.map((item) => [
      `<strong>${escapeHtml(item.object.name)}</strong>`,
      escapeHtml(TYPE_LABELS[item.object.type] || item.object.type),
      String(item.consumers),
      String(item.dependencies),
      item.consumers
        ? `Reutilizado por ${item.consumers} objeto${item.consumers === 1 ? "" : "s"}${item.dependencies ? ` y depende de ${item.dependencies}` : ""}.`
        : `Punto estructural ${escapeHtml(TYPE_LABELS[item.object.type] || item.object.type)} con ${item.dependencies} dependencias.`,
    ]);
    const diagnostics = data.diagnostics || {};
    const externalGroups = Array.isArray(diagnostics.externalGroups)
      ? diagnostics.externalGroups
      : [];
    const externalRows = externalGroups.map((group) => [
      `<strong>${escapeHtml(group.owner)}</strong>`,
      `<code>${escapeHtml(group.prefix || group.key)}</code>`,
      String((group.dependencies || []).length),
      escapeHtml((group.dependencies || []).slice(0, 8).join(", ") || "—"),
      group.ownerConfirmed ? badge("declared") : badge("inferred"),
    ]);
    const auditErrors = data.audit.filter((item) => item.severity === "error").length;
    const auditWarnings = data.audit.filter((item) => item.severity === "warning").length;
    const reviewStatus = auditErrors
      ? "Requiere corrección"
      : auditWarnings
        ? "Requiere revisión"
        : "Sin bloqueos locales";
    return `${showContext ? contextHtml(data) : ""}
      <div class="doc-section"><h2>Arquitectura de la solución</h2>${tableHtml(["Capa / tipo", "Objetos", "Responsabilidad"], typeRows)}${data.diagrams.architecture || ""}</div>
      <div class="doc-section"><h2>Mapa de lógica por responsabilidad</h2><p>${badge("inferred")} Las ${data.expressionGroups.reduce((total, group) => total + group.count, 0)} Expression Rules se agrupan por su finalidad probable; los ejemplos son representativos, no un inventario.</p>${tableHtml(["Responsabilidad", "Qué agrupa", "Reglas", "Ejemplos representativos"], expressionRows, "doc-classification")}</div>
      <div class="doc-section"><h2>Constantes por finalidad</h2><p>${badge("inferred")} La clasificación ayuda a localizar configuración de procesos, grupos, datos e integraciones. El documento nunca muestra los valores de las constantes.</p>${tableHtml(["Finalidad", "Qué agrupa", "Constantes", "Ejemplos representativos"], constantRows, "doc-classification")}</div>
      <div class="doc-section"><h2>Objetos críticos por impacto</h2><p>Priorizados por número de consumidores, dependencias y función estructural. Esta vista orienta el análisis de cambios y las pruebas de regresión.</p>${tableHtml(["Objeto", "Tipo", "Consumidores", "Dependencias", "Motivo"], criticalRows, "doc-critical-objects")}</div>
      <div class="doc-section"><h2>Modelo técnico de datos</h2>${recordTypeDocumentationHtml(data, records)}<h3>CDT y estructuras de transporte</h3>${cdtDocumentationHtml(data, cdts)}<h3>Cómo se relacionan los dos modelos</h3>${tableHtml(["Capa", "Responsabilidad", "Cuándo consultarla"], [[`<strong>Record Types · ${records.length}</strong>`, "Modelo de datos operativo: fuente, campos, relaciones, sincronización y seguridad de registros.", "Consultas, interfaces record-centric, procesos y persistencia principal."], [`<strong>CDT · ${cdts.length}</strong>`, "Contratos de datos heredados o temporales; algunos tienen tabla JPA y otros solo transportan valores.", "Reglas, variables de proceso, integraciones, transformaciones y compatibilidad heredada."]], "doc-data-layers")}<p class="doc-caution">${badge("inferred")} Los tipos y relaciones proceden del paquete exportado. La fuente, sincronización y seguridad efectiva del Record Type deben confirmarse en Designer.</p></div>
      <div class="doc-section"><h2>Process Models</h2>${tableHtml(["Proceso", "Descripción", "Nodos", "Roles", "Dependencias"], processRows, "proc-catalog")}${limitedSelectionNote(relevantProcesses.length, processes.length, "procesos")}${data.diagrams.processes || ""}</div>
      <div class="doc-section"><h2>Integraciones y APIs</h2>${tableHtml(["Objeto", "Tipo", "Endpoint", "Descripción"], integrationRows, "integration-catalog")}${limitedSelectionNote(relevantIntegrations.length, integrationObjects.length, "integraciones")}</div>
      <div class="doc-section"><h2>Dependencias compartidas y de arquitectura</h2><p>${badge("inferred")} Una referencia que no está en este ZIP puede pertenecer a otra aplicación desplegada en el mismo entorno. No se considera un error local mientras no lo confirme Inspect Package.</p>${tableHtml(["Aplicación propietaria", "Prefijo", "Referencias", "Objetos externos", "Fuente"], externalRows, "external-dependency-catalog")}<p class="doc-caution">${badge("pending")} Confirmar las aplicaciones propietarias y su versión mínima en cada entorno.</p></div>
      <div class="doc-section"><h2>Seguridad observable</h2>${tableHtml(["Grupo", "Tipo", "Descripción"], groupRows, "group-catalog")}${limitedSelectionNote(relevantGroups.length, groups.length, "grupos")}<p class="doc-caution">${badge("pending")} El inventario de grupos no demuestra los permisos efectivos. Deben revisarse los role maps de objetos, procesos y Record Types en el entorno.</p></div>
      <div class="doc-section"><h2>Configuración y despliegue</h2><ul><li>${constants.length} constantes detectadas.</li><li>ICF candidato en el paquete: ${data.packageInfo.hasCustomizationCandidate ? "sí" : "no detectado"}.</li><li>Entorno declarado: ${htmlText(data.context.environment, "pendiente")}. No se infiere el entorno a partir del nombre de los objetos.</li><li>Validar precedentes, propiedades específicas de entorno y seguridad antes del despliegue.</li></ul></div>
      <div class="doc-section"><h2>Calidad y pruebas</h2><div class="doc-meta"><div><b>${reviewStatus}</b>Estado de revisión local</div><div><b>${auditErrors}</b>Errores de auditoría</div><div><b>${auditWarnings}</b>Advertencias</div></div><p class="doc-caution">Este estado no certifica el despliegue: debe completarse con Inspect Package y la ejecución de pruebas en Appian.</p>${listHtml(data.audit.slice(0, 30).map((item) => `<strong>${escapeHtml(item.title)}</strong>${item.object ? ` · <code>${escapeHtml(item.object.name)}</code>` : ""}: ${escapeHtml(item.message)}`), "Sin hallazgos locales.")}</div>`;
  }

  function functionalHtml(data, includeContext) {
    const showContext = includeContext !== false;
    const by = data.objectsByType;
    const storyRows = data.declaredStories.map((story) => [
      `<code>${escapeHtml(story.id || "REQ")}</code>`,
      `<strong>${escapeHtml(story.name || story.description)}</strong>`,
      htmlText(story.description, "Sin detalle"),
      escapeHtml(story.persona || "Pendiente"),
      htmlText(story.acceptanceCriteria, "Pendiente de validar"),
      badge("declared"),
    ]);
    const capabilityRows = data.inferredCapabilities.map((capability) => [
      `<code>${escapeHtml(capability.id)}</code>`,
      `<strong>${escapeHtml(capability.name)}</strong>`,
      escapeHtml(capability.description),
      escapeHtml(capability.persona || "No observable"),
      escapeHtml(capability.interfaces.map((object) => object.name).join(", ") || "No detectadas"),
      badge("inferred"),
    ]);
    const personasRows = data.roles.map((role) => [
      `<strong>${escapeHtml(role)}</strong>`,
      "Responsabilidades por confirmar",
      escapeHtml((by.group || []).some((group) => group.name === role) ? role : "Rol de proceso"),
      badge(text(data.context.personas).includes(role) ? "declared" : "inferred"),
    ]);
    const functionalProcesses = mostRelevant(by.process || [], data.incoming, 25);
    const processRows = functionalProcesses.map((process) => [
      `<strong>${escapeHtml(process.name)}</strong>`,
      htmlText(meaningfulDescription(process.description), "Objetivo pendiente"),
      escapeHtml(((process.meta && process.meta.roles) || []).join(", ") || "No observables"),
      String(((process.meta && process.meta.processNodes) || (process.meta && process.meta.nodes) || []).length),
      badge("verified"),
    ]);
    const businessExpressions = data.expressionGroups
      .filter((group) => group.id === "validation" || group.id === "calculation")
      .flatMap((group) => group.objects);
    const ruleCandidates = mostRelevant([...(by.decision || []), ...businessExpressions], data.incoming, 30);
    const ruleRows = ruleCandidates.map((rule, index) => [
      `<code>BR-${String(index + 1).padStart(3, "0")}</code>`,
      `<strong>${escapeHtml(rule.name)}</strong>`,
      htmlText(meaningfulDescription(rule.description), "Significado funcional pendiente"),
      escapeHtml(TYPE_LABELS[rule.type] || rule.type),
      badge("inferred"),
    ]);
    const allScreenObjects = [...(by.site || []), ...(by.interface || [])];
    const screenObjects = mostRelevant(allScreenObjects, data.incoming, 25);
    const screenRows = screenObjects.map((screen) => [
      `<strong>${escapeHtml(screen.name)}</strong>`,
      escapeHtml(TYPE_LABELS[screen.type] || screen.type),
      htmlText(meaningfulDescription(screen.description), "Finalidad pendiente"),
      escapeHtml((screen.inputs || []).map((input) => Array.isArray(input) ? input[0] : input.name).filter(Boolean).join(", ") || "No detectados"),
      badge(screen.type === "interface" ? "inferred" : "verified"),
    ]);
    const allBusinessData = [...(by.record || []), ...(by.cdt || [])];
    const businessData = mostRelevant(allBusinessData, data.incoming, 25);
    const dataRows = businessData.map((object) => [
      `<strong>${escapeHtml(object.name)}</strong>`,
      htmlText(meaningfulDescription(object.description), "Definición de negocio pendiente"),
      escapeHtml((object.inputs || []).map((field) => Array.isArray(field) ? field[0] : field.name).filter(Boolean).join(", ") || "No detectados"),
      badge(meaningfulDescription(object.description) ? "verified" : "pending"),
    ]);
    const traceRows = data.traceability.map((trace) => [
      `<code>${escapeHtml(trace.id)}</code>`,
      escapeHtml(trace.requirement),
      escapeHtml(trace.persona || "Pendiente"),
      escapeHtml([...new Set(trace.objects.map((object) => object.name))].join(", ") || "Sin correspondencia automática"),
      badge(trace.evidence),
    ]);
    const externalSystems = parseLines(data.context.externalSystems);
    const kpis = parseLines(data.context.kpis);
    return `${showContext ? contextHtml(data) : ""}
      <div class="doc-section"><h2>Personas y responsabilidades</h2>${tableHtml(["Persona / rol", "Objetivo", "Correspondencia Appian", "Evidencia"], personasRows)}<p class="doc-caution">Los grupos y roles técnicos son candidatos a persona, no una definición funcional completa.</p></div>
      <div class="doc-section"><h2>Catálogo funcional declarado</h2>${storyRows.length ? tableHtml(["ID", "Funcionalidad", "Descripción", "Persona", "Criterios de aceptación", "Fuente"], storyRows) : `<p>${badge("pending")} No se han importado historias ni requisitos confirmados.</p>`}</div>
      <div class="doc-section"><h2>Capacidades inferidas del paquete</h2>${tableHtml(["ID", "Capacidad", "Descripción observable", "Persona", "Interfaces", "Fuente"], capabilityRows)}</div>
      <div class="doc-section"><h2>Procesos de negocio</h2>${tableHtml(["Proceso", "Objetivo observable", "Participantes", "Nodos", "Fuente"], processRows, "proc-catalog")}${limitedSelectionNote(functionalProcesses.length, (by.process || []).length, "procesos")}${data.diagrams.processes || ""}</div>
      <div class="doc-section"><h2>Reglas de negocio candidatas</h2>${tableHtml(["ID", "Regla", "Interpretación", "Objeto", "Fuente"], ruleRows)}${limitedSelectionNote(ruleCandidates.length, (by.decision || []).length + businessExpressions.length, "reglas candidatas")}<p class="doc-caution">${badge("inferred")} Solo se proponen Decisions y reglas clasificadas como validación o cálculo. El responsable funcional debe confirmar cuáles representan políticas de negocio.</p></div>
      <div class="doc-section"><h2>Pantallas y navegación</h2>${tableHtml(["Pantalla", "Tipo", "Finalidad", "Entradas observables", "Fuente"], screenRows)}${limitedSelectionNote(screenObjects.length, allScreenObjects.length, "pantallas")}</div>
      <div class="doc-section"><h2>Glosario de datos de negocio</h2>${tableHtml(["Entidad", "Definición", "Campos", "Fuente"], dataRows)}${limitedSelectionNote(businessData.length, allBusinessData.length, "entidades")}</div>
      <div class="doc-section"><h2>Integraciones, KPI y SLA</h2><h3>Sistemas externos</h3>${listHtml(externalSystems.map((item) => escapeHtml(item)), "Pendiente de confirmar.")}<h3>KPI</h3>${listHtml(kpis.map((item) => escapeHtml(item)), "Pendiente de definir.")}<h3>SLA</h3><p>${htmlText(data.context.sla)}</p></div>
      <div class="doc-section"><h2>Matriz de trazabilidad</h2>${tableHtml(["Requisito", "Funcionalidad", "Persona", "Objetos relacionados", "Fuente"], traceRows)}</div>
      <div class="doc-section"><h2>Información pendiente de validación</h2>${listHtml(data.evidence.pending.map((item) => `${badge("pending")} ${escapeHtml(item)}`), "La información mínima está completa.")}</div>`;
  }

  function operationsHtml(data) {
    const by = data.objectsByType;
    const integrations = [...(by.integration || []), ...(by.webapi || [])];
    const constants = by.constant || [];
    const missing = Array.isArray(data.diagnostics.missing) ? data.diagnostics.missing : [];
    const external = Array.isArray(data.diagnostics.externalDependencies)
      ? data.diagnostics.externalDependencies
      : [];
    return `<div class="doc-section"><h2>Alcance operativo</h2><p>Manual aplicable al entorno <strong>${htmlText(data.context.environment, "pendiente de confirmar")}</strong>. No se presupone que el paquete corresponda a producción.</p><div class="doc-meta"><div><b>${(by.process || []).length}</b>Procesos</div><div><b>${integrations.length}</b>Integraciones / APIs</div><div><b>${constants.length}</b>Constantes</div></div></div>
      <div class="doc-section"><h2>Procedimiento de diagnóstico</h2><ol><li>Identificar el Process Model, interfaz o Web API afectada.</li><li>Consultar sus dependencias y consumidores en el catálogo técnico.</li><li>Revisar procesos con problemas y alertas en Appian Monitor.</li><li>Validar conectividad, autenticación y respuesta de integraciones.</li><li>Comprobar constantes e ICF del entorno sin incluir secretos en este documento.</li><li>Escalar al responsable técnico: ${htmlText(data.context.technicalOwner, "pendiente de asignar")}.</li></ol></div>
      <div class="doc-section"><h2>Puntos críticos de operación</h2>${tableHtml(["Objeto", "Tipo", "Descripción"], integrations.map((object) => [`<strong>${escapeHtml(object.name)}</strong>`, escapeHtml(TYPE_LABELS[object.type] || object.type), htmlText(meaningfulDescription(object.description), "Sin descripción")]))}</div>
      <div class="doc-section"><h2>Comprobaciones posteriores al despliegue</h2><ol><li>Ejecutar inspección oficial de Appian y resolver errores.</li><li>Validar seguridad y grupos en el entorno destino.</li><li>Ejecutar tests de Expression Rules y flujos críticos.</li><li>Comprobar Web APIs e integraciones con datos no sensibles.</li><li>Confirmar que las aplicaciones compartidas cubren ${external.length} dependencias externas probables.</li><li>Revisar ${missing.length} precedentes que siguen sin aplicación propietaria identificada.</li></ol></div>`;
  }

  function renderHtml(input) {
    const data = analyze(input);
    let body = "";
    if (data.profile === "functional") body = functionalHtml(data);
    else if (data.profile === "operations") body = operationsHtml(data);
    else if (data.profile === "complete") body = `<div class="doc-part-title"><span>Parte I</span><h1>Especificación funcional</h1></div>${functionalHtml(data)}<div class="doc-part-title"><span>Parte II</span><h1>Especificación técnica</h1></div>${technicalHtml(data, false)}<div class="doc-part-title"><span>Parte III</span><h1>Operación y soporte</h1></div>${operationsHtml(data)}`;
    else body = technicalHtml(data);
    return `${coverHtml(data)}${body}`;
  }

  function markdownTable(headers, rows) {
    const normalizeCell = (cell) => escapeMarkdown(String(cell == null ? "—" : cell).replace(/<[^>]*>/g, "")) || "—";
    return `| ${headers.map(normalizeCell).join(" | ")} |\n|${headers.map(() => "---").join("|")}|\n${rows.length ? rows.map((row) => `| ${row.map(normalizeCell).join(" | ")} |`).join("\n") : `| ${headers.map((_, index) => index ? "" : "Sin información detectable").join(" | ")} |`}`;
  }

  function markdownList(items, emptyText) {
    return items.length ? items.map((item) => `- ${escapeMarkdown(item)}`).join("\n") : `- ${escapeMarkdown(emptyText || "Sin información detectable")}`;
  }

  function recordTypeDocumentationMarkdown(data, records) {
    if (!records.length) return "_No se detectaron Record Types en el paquete._";
    const overview = mostRelevant(records, data.incoming, 30).map((record) => [
      record.name,
      meaningfulDescription(record.description) || "Finalidad no descrita",
      fieldsOfObject(record).length,
      (record.relationships || []).length,
      data.incoming.get(record) || 0,
    ]);
    const relevant = mostRelevant(records, data.incoming, 15);
    const details = relevant.map((record) => {
      const fields = fieldsOfObject(record);
      const relationships = record.relationships || [];
      const consumers = (data.consumers.get(record) || []).slice(0, 10);
      const fieldRows = fields.slice(0, 40).map((field) => [
        field.display || field.name,
        field.source && field.source !== field.name ? `${field.name} (origen: ${field.source})` : field.name,
        field.type,
        fieldRole(record, field),
      ]);
      const relationshipRows = relationships.map((relationship) => [
        relationship.name || "Relación",
        relationship.type || "Tipo no indicado",
        relationship.targetName || "Destino no resuelto",
        relationship.sourceFieldName
          || (record.meta && record.meta.fields || []).find((field) => field.uuid === relationship.sourceFieldUuid)?.name
          || "Campo no resuelto",
      ]);
      return `### Record Type: ${escapeMarkdown(record.name)}\n\n${markdownText(meaningfulDescription(record.description), "La finalidad de este Record Type no está descrita en el paquete.")}\n\n- Campos: ${fields.length}\n- Relaciones: ${relationships.length}\n- Consumidores: ${data.incoming.get(record) || 0}\n\n#### Diccionario de campos\n\n${markdownTable(["Campo", "Nombre técnico", "Tipo Appian", "Papel"], fieldRows)}${fields.length > 40 ? `\n\n> Se muestran 40 de ${fields.length} campos.` : ""}\n\n#### Relaciones\n\n${relationships.length ? markdownTable(["Relación", "Cardinalidad", "Record Type destino", "Campo origen"], relationshipRows) : "_Sin relaciones explícitas detectadas._"}\n\n#### Consumido por\n\n${markdownList(consumers.map((object) => `${object.name} · ${TYPE_LABELS[object.type] || object.type}`), "No se detectaron consumidores dentro del paquete.")}`;
    }).join("\n\n");
    return `### Resumen de Record Types\n\n${markdownTable(["Record Type", "Qué representa", "Campos", "Relaciones", "Consumidores"], overview)}${records.length > overview.length ? `\n\n> Se muestran ${overview.length} de ${records.length} Record Types en el resumen.` : ""}\n\n### Detalle de los Record Types principales\n\n${details}${records.length > relevant.length ? `\n\n> Se detallan ${relevant.length} de ${records.length} Record Types; el resto permanece en el análisis de datos de Atlas.` : ""}`;
  }

  function technicalMarkdown(data) {
    const by = data.objectsByType;
    const records = by.record || [];
    const cdts = by.cdt || [];
    const allProcesses = by.process || [];
    const processRows = mostRelevant(allProcesses, data.incoming, 25).map((object) => [
      object.name,
      meaningfulDescription(object.description) || "Sin descripción",
      ((object.meta && object.meta.processNodes) || (object.meta && object.meta.nodes) || []).length,
      ((object.meta && object.meta.roles) || []).join(", ") || "No detectados",
      readableReferences(object.uses).join(", ") || "—",
    ]);
    const allIntegrations = [...(by.integration || []), ...(by.webapi || [])];
    const integrationRows = mostRelevant(allIntegrations, data.incoming, 25).map((object) => [
      object.name,
      TYPE_LABELS[object.type] || object.type,
      (object.meta && object.meta.endpoint) || "No visible",
      meaningfulDescription(object.description) || "Sin descripción",
    ]);
    const classificationRows = (groups) => groups.map((group) => [
      group.label,
      group.purpose,
      group.count,
      group.objects.slice(0, 6).map((object) => object.name).join(", "),
    ]);
    const criticalRows = data.criticalObjects.map((item) => [
      item.object.name,
      TYPE_LABELS[item.object.type] || item.object.type,
      item.consumers,
      item.dependencies,
      item.consumers
        ? `Reutilizado por ${item.consumers} objetos${item.dependencies ? `; depende de ${item.dependencies}` : ""}`
        : `Punto estructural con ${item.dependencies} dependencias`,
    ]);
    const relevantGroups = mostRelevant(by.group || [], data.incoming, 25);
    return `## Arquitectura y alcance técnico\n\n- Objetivo: ${markdownText(data.context.purpose)}\n- Alcance: ${markdownText(data.context.scope)}\n- Restricciones: ${markdownText(data.context.constraints)}\n- Responsable técnico: ${markdownText(data.context.technicalOwner)}\n\n## Mapa de lógica por responsabilidad\n\n${markdownTable(["Responsabilidad", "Qué agrupa", "Reglas", "Ejemplos representativos"], classificationRows(data.expressionGroups))}\n\n## Constantes por finalidad\n\n> Se clasifican las referencias, pero nunca se incluyen los valores de las constantes.\n\n${markdownTable(["Finalidad", "Qué agrupa", "Constantes", "Ejemplos representativos"], classificationRows(data.constantGroups))}\n\n## Objetos críticos por impacto\n\n${markdownTable(["Objeto", "Tipo", "Consumidores", "Dependencias", "Motivo"], criticalRows)}\n\n## Modelo técnico de datos\n\n${recordTypeDocumentationMarkdown(data, records)}\n\n### CDT y estructuras de transporte\n\nLos CDT se separan por responsabilidad para no confundir contratos temporales con entidades persistentes.\n\n${cdtDocumentationMarkdown(data, cdts)}\n\n### Relación entre Record Types y CDT\n\n${markdownTable(["Capa", "Responsabilidad", "Cuándo consultarla"], [[`Record Types · ${records.length}`, "Modelo operativo, relaciones, sincronización y seguridad de registros", "Consultas, interfaces record-centric y persistencia principal"], [`CDT · ${cdts.length}`, "Contratos heredados o temporales; con o sin tabla JPA", "Variables, reglas, integraciones y transformaciones"]])}\n\n## Process Models\n\n${markdownTable(["Proceso", "Descripción", "Nodos", "Roles", "Dependencias"], processRows)}\n\n${processRows.length < allProcesses.length ? `> Se muestran ${processRows.length} de ${allProcesses.length} procesos, priorizados por impacto.\n\n` : ""}## Integraciones y APIs\n\n${markdownTable(["Objeto", "Tipo", "Endpoint", "Descripción"], integrationRows)}\n\n${integrationRows.length < allIntegrations.length ? `> Se muestran ${integrationRows.length} de ${allIntegrations.length} integraciones, priorizadas por impacto.\n\n` : ""}## Seguridad\n\n> Pendiente de validación: los grupos observados no demuestran los permisos efectivos de los objetos ni de los registros.\n\n${markdownList(relevantGroups.map((object) => `${object.name}: ${meaningfulDescription(object.description) || "Sin descripción"}`), "No se detectaron grupos") }\n\n## Configuración y despliegue\n\n- Entorno declarado: ${markdownText(data.context.environment)}\n- Constantes detectadas: ${(by.constant || []).length}\n- ICF candidato: ${data.packageInfo.hasCustomizationCandidate ? "sí" : "no detectado"}\n- Validar precedentes, seguridad y propiedades específicas del entorno antes del despliegue.\n\n## Calidad y pruebas\n\n- Readiness estimado: ${typeof data.diagnostics.score === "number" ? data.diagnostics.score : "—"}\n- Hallazgos: ${data.audit.length}\n- Objetos con descripción: ${data.evidence.descriptionCoverage}%`;
  }

  function functionalMarkdown(data) {
    const by = data.objectsByType;
    const declaredRows = data.declaredStories.map((story) => [story.id || "REQ", story.name || story.description, story.description || "—", story.persona || "Pendiente", story.acceptanceCriteria || "Pendiente"]);
    const capabilities = data.inferredCapabilities.map((capability) => [capability.id, capability.name, capability.description, capability.persona || "No observable", capability.interfaces.map((object) => object.name).join(", ") || "No detectadas"]);
    const traceRows = data.traceability.map((trace) => [trace.id, trace.requirement, trace.persona || "Pendiente", [...new Set(trace.objects.map((object) => object.name))].join(", ") || "Sin correspondencia", trace.evidence]);
    const businessExpressions = data.expressionGroups
      .filter((group) => group.id === "validation" || group.id === "calculation")
      .flatMap((group) => group.objects);
    const ruleRows = mostRelevant([...(by.decision || []), ...businessExpressions], data.incoming, 30)
      .map((rule, index) => [`BR-${String(index + 1).padStart(3, "0")}`, rule.name, meaningfulDescription(rule.description) || "Significado pendiente", TYPE_LABELS[rule.type] || rule.type, "Inferido"]);
    return `## Objetivo y alcance funcional\n\n- Objetivo: ${markdownText(data.context.purpose)}\n- Alcance: ${markdownText(data.context.scope)}\n- Fuera de alcance: ${markdownText(data.context.exclusions)}\n- Responsable funcional: ${markdownText(data.context.functionalOwner)}\n\n## Personas\n\n${markdownList(data.roles, "No se detectaron personas o roles")}\n\n## Catálogo funcional declarado\n\n${markdownTable(["ID", "Funcionalidad", "Descripción", "Persona", "Criterios de aceptación"], declaredRows)}\n\n## Capacidades inferidas\n\n${markdownTable(["ID", "Capacidad", "Descripción observable", "Persona", "Interfaces"], capabilities)}\n\n## Reglas de negocio candidatas\n\n${markdownTable(["ID", "Regla", "Interpretación", "Objeto", "Fuente"], ruleRows)}\n\n## KPI y SLA\n\n### KPI\n\n${markdownList(parseLines(data.context.kpis), "Pendiente de definir")}\n\n### SLA\n\n${markdownText(data.context.sla)}\n\n## Matriz de trazabilidad\n\n${markdownTable(["Requisito", "Funcionalidad", "Persona", "Objetos", "Fuente"], traceRows)}\n\n## Información pendiente\n\n${markdownList(data.evidence.pending, "La información mínima está completa")}`;
  }

  function operationsMarkdown(data) {
    const by = data.objectsByType;
    return `## Alcance operativo\n\n- Entorno: ${markdownText(data.context.environment)}\n- Responsable técnico: ${markdownText(data.context.technicalOwner)}\n- Procesos: ${(by.process || []).length}\n- Integraciones / APIs: ${(by.integration || []).length + (by.webapi || []).length}\n\n## Procedimiento de diagnóstico\n\n1. Identificar el objeto afectado.\n2. Consultar dependencias y consumidores.\n3. Revisar procesos con problemas y alertas en Appian Monitor.\n4. Validar integraciones, constantes e ICF del entorno.\n5. Ejecutar las pruebas posteriores al despliegue.\n\n## Checklist posterior al despliegue\n\n- Ejecutar inspección oficial de Appian.\n- Validar seguridad y grupos.\n- Ejecutar tests de reglas y flujos críticos.\n- Comprobar Web APIs e integraciones.\n- Revisar dependencias ausentes.`;
  }

  function renderMarkdown(input) {
    const data = analyze(input);
    const packageName = text(data.packageInfo.fileName || data.workspaceName) || "No informado";
    const header = `# ${escapeMarkdown(data.context.applicationName)}\n\n**${PROFILE_LABELS[data.profile]}**\n\n| Campo | Valor |\n|---|---|\n| Versión / release | ${markdownText(data.context.version, "No informada")} |\n| Entorno | ${markdownText(data.context.environment, "No informado")} |\n| Responsable funcional | ${markdownText(data.context.functionalOwner)} |\n| Responsable técnico | ${markdownText(data.context.technicalOwner)} |\n| Paquete | ${escapeMarkdown(packageName)} |\n| Objetos analizados | ${data.objects.length} |\n| Generación | Local; contenido inferido identificado |\n\n> Alcance: el contenido verificado procede del paquete Appian. Las inferencias funcionales y la seguridad efectiva requieren revisión humana.\n`;
    let body = "";
    if (data.profile === "functional") body = functionalMarkdown(data);
    else if (data.profile === "operations") body = operationsMarkdown(data);
    else if (data.profile === "complete") body = `${functionalMarkdown(data)}\n\n---\n\n${technicalMarkdown(data)}\n\n---\n\n${operationsMarkdown(data)}`;
    else body = technicalMarkdown(data);
    const localReview = data.audit.some((item) => item.severity === "error")
      ? "Requiere corrección"
      : data.audit.some((item) => item.severity === "warning")
        ? "Requiere revisión"
        : "Sin bloqueos locales";
    body = body.replace(
      /- Readiness estimado: [^\n]+/g,
      `- Estado de revisión local: ${localReview}\n- Completar con Inspect Package y la ejecución de pruebas en Appian.`,
    );
    const externalRows = (data.diagnostics.externalGroups || []).map((group) => [
      group.owner,
      group.prefix || group.key,
      (group.dependencies || []).length,
      (group.dependencies || []).slice(0, 8).join(", "),
      group.ownerConfirmed ? "Declarado" : "Inferido",
    ]);
    if (body.includes("## Seguridad"))
      body = body.replace(
        "## Seguridad",
        `## Dependencias compartidas y de arquitectura\n\n> Una referencia ausente del ZIP puede pertenecer a otra aplicación del entorno. La clasificación es inferida hasta confirmarla o importar Inspect Package.\n\n${markdownTable(["Aplicación propietaria", "Prefijo", "Referencias", "Objetos externos", "Fuente"], externalRows)}\n\n## Seguridad`,
      );
    body = body.replace(
      "- Revisar dependencias ausentes.",
      `- Confirmar ${data.diagnostics.externalDependencies?.length || 0} dependencias externas probables con sus aplicaciones propietarias.\n- Revisar ${data.diagnostics.missing?.length || 0} precedentes que siguen sin propietaria identificada.`,
    );
    return `${header}\n${body}\n`;
  }

  function review(input) {
    const data = analyze(input);
    return {
      verified: data.evidence.verified,
      inferred: data.evidence.inferred,
      pending: data.evidence.pending.slice(),
      descriptionCoverage: data.evidence.descriptionCoverage,
      stories: data.declaredStories.length,
      expressionCategories: data.expressionGroups.length,
      constantCategories: data.constantGroups.length,
      filename: `${slug(data.context.applicationName)}-${data.profile}.md`,
    };
  }

  return Object.freeze({
    PROFILE_LABELS,
    analyze,
    classifyConstant,
    classifyExpressionRule,
    escapeHtml,
    importComposerCsv,
    parseCsv,
    renderHtml,
    renderMarkdown,
    review,
    slug,
  });
});
