/* Atlas for Appian · lector de paquetes reutilizable por navegador y CLI. */
(function (root, factory) {
  const api = factory(root);
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.AppianAtlasPackage = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function (root) {
  "use strict";

  const LIMITS = Object.freeze({
    maxEntries: 10000,
    maxEntryBytes: 12 * 1024 * 1024,
    maxTotalBytes: 120 * 1024 * 1024,
  });

  function text(value) {
    return String(value == null ? "" : value);
  }

  function basename(path) {
    return text(path)
      .replace(/\\/g, "/")
      .split("/")
      .pop()
      .replace(/\.[^.]+$/, "");
  }

  function tagValue(source, names) {
    for (const name of names) {
      const match = text(source).match(
        new RegExp(
          `<(?:[A-Za-z0-9_-]+:)?${name}(?:\\s[^>]*)?>\\s*(?:<!\\[CDATA\\[([\\s\\S]*?)\\]\\]>|([^<]*))<\\/(?:[A-Za-z0-9_-]+:)?${name}>`,
          "i",
        ),
      );
      const value = text(match?.[1] ?? match?.[2]).trim();
      if (value) return value;
    }
    return "";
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

  function tagAttribute(source, tagNames, attributeNames) {
    for (const tagName of tagNames) {
      const element = text(source).match(
        new RegExp(
          `<(?:[A-Za-z0-9_-]+:)?${tagName}(?=\\s|>)([^>]*)>`,
          "i",
        ),
      );
      if (!element) continue;
      for (const attributeName of attributeNames) {
        const attribute = element[1].match(
          new RegExp(
            `(?:^|\\s)(?:[A-Za-z0-9_-]+:)?${attributeName}\\s*=\\s*(["'])([\\s\\S]*?)\\1`,
            "i",
          ),
        );
        const value = decodeXml(attribute?.[2]).trim();
        if (value) return value;
      }
    }
    return "";
  }

  function webApiDetails(source) {
    const value = text(source);
    return {
      name: tagAttribute(value, ["webApi"], ["name"]),
      uuid: tagAttribute(value, ["webApi"], ["uuid"]),
      description: decodeXml(tagValue(value, ["description"])).trim(),
      endpoint: decodeXml(tagValue(value, ["urlAlias", "endpoint"])).trim(),
      method: decodeXml(tagValue(value, ["httpMethod", "method"]))
        .trim()
        .toUpperCase(),
      requestBodyType: decodeXml(tagValue(value, ["requestBodyType"])).trim(),
      loggingEnabled: decodeXml(tagValue(value, ["loggingEnabled"])).trim(),
      expression: tagValue(value, ["expression"]),
    };
  }

  function localizedTagValue(source, tagName) {
    const block = text(source).match(
      new RegExp(
        `<(?:[A-Za-z0-9_-]+:)?${tagName}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/(?:[A-Za-z0-9_-]+:)?${tagName}>`,
        "i",
      ),
    )?.[1];
    if (!block) return "";
    const values = [...block.matchAll(/<value(?:\s[^>]*)?>\s*(?:<!\[CDATA\[([\s\S]*?)\]\]>|([^<]*))<\/value>/gi)]
      .map((match) => decodeXml(match[1] ?? match[2]).trim())
      .filter(Boolean);
    if (values[0]) return values[0];
    const localized = block.match(
      /<(?:[A-Za-z0-9_-]+:)?(?:es|en|locale|string)(?:\s[^>]*)?>\s*(?:<!\[CDATA\[([\s\S]*?)\]\]>|([^<]*))<\/(?:[A-Za-z0-9_-]+:)?(?:es|en|locale|string)>/i,
    );
    if (localized)
      return decodeXml(localized[1] ?? localized[2]).trim();
    return decodeXml(block.replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
  }

  function processVariableType(block) {
    const raw = text(block).match(/\bxsi:type\s*=\s*["']([^"']+)["']/i)?.[1] || "";
    const value = raw.replace(/^.*:/, "").trim();
    const known = {
      boolean: "Boolean",
      date: "Date",
      datetime: "DateTime",
      decimal: "Decimal",
      double: "Number",
      float: "Number",
      int: "Integer",
      integer: "Integer",
      long: "Integer",
      string: "Text",
      time: "Time",
    };
    return known[value.toLowerCase()] || value || "Any Type";
  }

  function tagBlock(source, name) {
    const match = text(source).match(
      new RegExp(
        `<(?:[A-Za-z0-9_-]+:)?${name}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/(?:[A-Za-z0-9_-]+:)?${name}>`,
        "i",
      ),
    );
    return match ? match[1] : "";
  }

  function hasContentBlock(source, name) {
    const match = text(source).match(
      new RegExp(
        `<(?:[A-Za-z0-9_-]+:)?${name}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/(?:[A-Za-z0-9_-]+:)?${name}>`,
        "i",
      ),
    );
    return Boolean(match && text(match[1]).replace(/<[^>]+>|\s+/g, ""));
  }

  function booleanTag(source, names) {
    return /^(?:true|1)$/i.test(tagValue(source, names));
  }

  function exceptionDelay(block) {
    const units = [
      ["daysExpr", "días"],
      ["hoursExpr", "horas"],
      ["minutesExpr", "minutos"],
    ];
    for (const [tag, label] of units) {
      const value = decodeXml(tagValue(block, [tag])).replace(/^=/, "").trim();
      if (value) return `${value} ${label}`;
    }
    return "Configurado";
  }

  function processDetails(source) {
    const value = text(source);
    const declaredNodeCount = (
      value.match(
        /<(?:[A-Za-z0-9_-]+:)?node\b[^>]*\buuid=["'][^"']+["'][^>]*>/gi,
      ) || []
    ).length;
    const metaBlock = value.match(
      /<(?:[A-Za-z0-9_-]+:)?(?:pm|processModel)(?:\s[^>]*)?>[\s\S]*?<(?:[A-Za-z0-9_-]+:)?meta(?:\s[^>]*)?>([\s\S]*?)<\/(?:[A-Za-z0-9_-]+:)?meta>/i,
    )?.[1] || "";
    const variableMatches = [
      ...value.matchAll(
        /<(?:[A-Za-z0-9_-]+:)?pv\b([^>]*?)(?:\/\s*>|>([\s\S]*?)<\/(?:[A-Za-z0-9_-]+:)?pv>)/gi,
      ),
    ];
    const variables = variableMatches.map((match) => {
      const attributes = match[1] || "";
      const block = match[2] || "";
      const attribute = (name) => decodeXml(
        attributes.match(new RegExp(`\\b${name}\\s*=\\s*["']([^"']+)["']`, "i"))?.[1] || "",
      ).trim();
      const name = attribute("name");
      const explicitType = attribute("typeUuid") || attribute("type");
      const isInput = /^(?:true|1)$/i.test(attribute("parameter")) || /<parameter>\s*true\s*<\/parameter>/i.test(block);
      const isOutput = /^(?:true|1)$/i.test(attribute("output")) || /<output>\s*true\s*<\/output>/i.test(block);
      return {
        name,
        type: explicitType || processVariableType(block),
        direction: isInput && isOutput ? "INPUT_OUTPUT" : isInput ? "INPUT" : "OUTPUT",
      };
    }).filter((variable) => variable.name);
    const nodes = [];
    const edges = [];
    for (const match of value.matchAll(
      /<(?:[A-Za-z0-9_-]+:)?node\b[^>]*\buuid=["']([^"']+)["'][^>]*>([\s\S]*?)<\/(?:[A-Za-z0-9_-]+:)?node>/gi,
    )) {
      const block = match[2];
      const activity = tagBlock(block, "ac");
      const connectionsBlock = tagBlock(block, "connections");
      const exceptionBlock = tagBlock(block, "exception-flow");
      const escalationsBlock = tagBlock(block, "escalations");
      const deadlineBlock = tagBlock(block, "deadline");
      const guiValue = tagValue(block, ["guiId"]);
      const guiId = guiValue !== "" && Number.isFinite(Number(guiValue))
        ? Number(guiValue)
        : nodes.length + 1;
      const name = localizedTagValue(block, "fname") || localizedTagValue(block, "name") || `Nodo ${nodes.length + 1}`;
      const description = localizedTagValue(block, "desc") || localizedTagValue(block, "description");
      const localId = tagValue(activity || block, ["local-id", "localId"]);
      const activityClass = decodeXml(tagValue(activity, ["name"])).trim();
      const exceptionConnection = tagBlock(exceptionBlock, "connection");
      const exceptionTargetValue = tagValue(exceptionConnection, ["to"]);
      const exceptionTarget = Number(exceptionTargetValue);
      const hasExceptionFlow = Boolean(exceptionBlock.trim());
      const hasEscalation = Boolean(escalationsBlock.trim());
      const hasDeadline = booleanTag(deadlineBlock, ["enabled"]);
      const requiresUserInteraction = booleanTag(activity, ["requires-user-interaction"]);
      const runAsPerformer = text(
        activity.match(/<(?:[A-Za-z0-9_-]+:)?performer\b[^>]*\bid=["']([^"']+)["']/i)?.[1],
      ).trim();
      nodes.push({
        uuid: match[1],
        guiId,
        name,
        description,
        localId,
        activityClass,
        requiresUserInteraction,
        runAsPerformer,
        hasExceptionFlow,
        exceptionType: hasExceptionFlow
          ? /<(?:[A-Za-z0-9_-]+:)?timer-trigger\b/i.test(exceptionBlock)
            ? "timeout"
            : "exception"
          : "",
        exceptionDelay: hasExceptionFlow ? exceptionDelay(exceptionBlock) : "",
        exceptionTarget:
          exceptionTargetValue !== "" && Number.isFinite(exceptionTarget)
            ? exceptionTarget
            : null,
        hasEscalation,
        escalationCount: hasEscalation
          ? (escalationsBlock.match(/<(?:[A-Za-z0-9_-]+:)?(?:escalation|timer-trigger)\b/gi) || []).length || 1
          : 0,
        hasDeadline,
        notify: booleanTag(block, ["notify"]),
        x: Number(tagValue(block, ["x"])) || 0,
        y: Number(tagValue(block, ["y"])) || 0,
      });
      for (const connection of connectionsBlock.matchAll(
        /<(?:[A-Za-z0-9_-]+:)?connection(?:\s[^>]*)?>([\s\S]*?)<\/(?:[A-Za-z0-9_-]+:)?connection>/gi,
      )) {
        const to = Number(tagValue(connection[1], ["to"]));
        if (to) edges.push({
          from: guiId,
          to,
          condition: localizedTagValue(connection[1], "label"),
          type: "normal",
        });
      }
    }
    if (!edges.length) {
      for (const connection of value.matchAll(
        /<(?:[A-Za-z0-9_-]+:)?connection(?:\s[^>]*)?>([\s\S]*?)<\/(?:[A-Za-z0-9_-]+:)?connection>/gi,
      )) {
        const fromValue = tagValue(connection[1], ["from"]);
        const toValue = tagValue(connection[1], ["to"]);
        const from = Number(fromValue);
        const to = Number(toValue);
        if (fromValue !== "" && toValue !== "" && Number.isFinite(from) && Number.isFinite(to)) edges.push({
          from,
          to,
          condition: localizedTagValue(connection[1], "label"),
          type: "normal",
        });
      }
    }
    const exceptionEdges = nodes
      .filter((node) => node.exceptionTarget != null)
      .map((node) => ({
        from: node.guiId,
        to: node.exceptionTarget,
        condition:
          node.exceptionType === "timeout"
            ? `Timeout${node.exceptionDelay ? ` · ${node.exceptionDelay}` : ""}`
            : "Excepción",
        type: "exception",
      }));
    const notificationBlock = tagBlock(value, "pm-notification-settings");
    const hasClosedProcessStructure = /<(?:[A-Za-z0-9_-]+:)?process_model_port\b/i.test(value)
      ? /<\/(?:[A-Za-z0-9_-]+:)?process_model_port>/i.test(value)
      : /<(?:[A-Za-z0-9_-]+:)?processModelHaul\b/i.test(value)
        ? /<\/(?:[A-Za-z0-9_-]+:)?processModelHaul>/i.test(value)
        : /<\/(?:[A-Za-z0-9_-]+:)?(?:nodes|processModel)>/i.test(value);
    return {
      name: localizedTagValue(metaBlock, "name"),
      description: localizedTagValue(metaBlock, "desc") || localizedTagValue(metaBlock, "description"),
      uuid: tagAttribute(value, ["process_model_port", "processModel"], ["uuid"]) || tagValue(metaBlock, ["uuid"]),
      schemaVersion: tagAttribute(value, ["process_model_port", "processModel"], ["schemaVersion"]),
      variables,
      nodes,
      edges,
      exceptionEdges,
      parseComplete:
        declaredNodeCount > 0 &&
        nodes.length === declaredNodeCount &&
        hasClosedProcessStructure,
      notifications: {
        customized: booleanTag(notificationBlock, ["custom-settings"]),
        initiator: booleanTag(notificationBlock, ["notify-initiator"]),
        owner: booleanTag(notificationBlock, ["notify-owner"]),
      },
    };
  }

  function typeFor(path, name, source) {
    const locator = `${path} ${name}`.toLowerCase();
    const definition = text(source).slice(0, 5000).toLowerCase();
    if (/group\//.test(locator)) return "group";
    if (/webapi\/|web-api\//.test(locator)) return "webapi";
    if (/site\//.test(locator)) return "site";
    if (/aiskill|ai-skill/.test(locator)) return "aiSkill";
    if (/datastore|data-store/.test(locator)) return "dataStore";
    if (/application\//.test(locator)) return "application";
    if (/processmodelfolder|folder\//.test(locator)) return "folder";
    if (/constant\//.test(locator)) return "constant";
    if (/decision\/|decisiontable/.test(locator)) return "decision";
    if (/document\//.test(locator)) return "document";
    if (/recordtype|record-type|record\//.test(locator)) return "record";
    if (/datatype|data-type|cdt\//.test(locator)) return "cdt";
    if (/processmodel|process-model|process\//.test(locator)) return "process";
    if (/interface\/|sail/.test(locator)) return "interface";
    if (/integration|connected.?system/.test(locator)) return "integration";
    if (/content\//.test(locator)) {
      if (/<(?:[a-z0-9_-]+:)?(?:outboundintegration|integration|connectedsystem)(?=\s|>)/.test(definition))
        return "integration";
      if (/<(?:[a-z0-9_-]+:)?interface(?=\s|>)/.test(definition))
        return "interface";
      if (/<(?:[a-z0-9_-]+:)?constant(?=\s|>)/.test(definition))
        return "constant";
      if (/<(?:[a-z0-9_-]+:)?decision(?=\s|>)/.test(definition))
        return "decision";
      if (/<(?:[a-z0-9_-]+:)?document(?=\s|>)/.test(definition))
        return "document";
      return "expression";
    }
    const value = `${locator} ${definition}`;
    if (/<group\b/.test(value)) return "group";
    if (/<(?:[a-z0-9_-]+:)?webapi(?=\s|>)/.test(value)) return "webapi";
    if (/integration|connected.?system/.test(value)) return "integration";
    if (/<site\b/.test(value)) return "site";
    if (/<application\b/.test(value)) return "application";
    if (/<constant\b/.test(value)) return "constant";
    if (/<decision\b/.test(value)) return "decision";
    if (/<document\b/.test(value)) return "document";
    if (/<xs:schema|<xsd:schema/.test(value)) return "cdt";
    if (/<process\b/.test(value)) return "process";
    if (/a!formlayout|a!headercontentlayout|<interface\b/.test(value))
      return "interface";
    if (/expression|rule\//.test(value)) return "expression";
    return null;
  }

  function normalizeInput(field) {
    if (Array.isArray(field))
      return [
        text(field[0] || "field"),
        text(field[1] || "Any Type"),
        text(field[2] || "INPUT"),
      ];
    return [
      text(field?.name || field?.key || "field"),
      text(field?.type || "Any Type"),
      text(field?.direction || "INPUT"),
    ];
  }

  function xmlFields(source) {
    const fields = [];
    const blocks = [
      ...text(source).matchAll(
        /<(?:[A-Za-z0-9_-]+:)?field(?:\s[^>]*)?>([\s\S]*?)<\/(?:[A-Za-z0-9_-]+:)?field>/gi,
      ),
    ];
    blocks.forEach((match) => {
      const block = match[1];
      const name = tagValue(block, ["fieldName", "name"]);
      if (!name) return;
      fields.push({
        name,
        display: tagValue(block, ["displayName", "label"]) || name,
        type:
          tagValue(block, ["fieldType", "dataType", "sourceFieldType", "type"]) ||
          "Any Type",
        sourceType: tagValue(block, ["sourceFieldType"]),
        uuid: tagValue(block, ["uuid", "fieldUuid"]),
        source: tagValue(block, ["sourceFieldName"]),
        rel: tagValue(block, ["relationshipType"]),
        primary: /^true$/i.test(tagValue(block, ["isRecordId"])),
        unique: /^true$/i.test(tagValue(block, ["isUnique"])),
        custom: /^true$/i.test(tagValue(block, ["isCustomField"])),
      });
    });
    for (const match of text(source).matchAll(
      /<(?:xs|xsd):element\b[^>]*\bname="([^"]+)"[^>]*\btype="([^"]+)"/gi,
    ))
      fields.push({
        name: match[1],
        display: match[1],
        type: match[2].replace(/^.*:/, ""),
        sourceType: "",
        uuid: "",
        source: match[1],
        rel: "",
        primary: false,
        unique: false,
        custom: false,
      });
    const seen = new Set();
    return fields.filter((field) => {
      const key = `${field.uuid || ""}|${field.name.toLowerCase()}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }

  function xmlInputs(source) {
    const inputs = [];
    for (const match of text(source).matchAll(
      /<(?:[A-Za-z0-9_-]+:)?(?:ruleInput|parameter)(?:\s[^>]*)?>([\s\S]*?)<\/(?:[A-Za-z0-9_-]+:)?(?:ruleInput|parameter)>/gi,
    )) {
      const name = tagValue(match[1], ["name", "key"]);
      if (!name) continue;
      inputs.push([
        name,
        tagValue(match[1], ["type", "dataType"]) || "Any Type",
        tagValue(match[1], ["direction"]) || "INPUT",
      ]);
    }
    return inputs;
  }

  function xmlRelationships(source) {
    return [
      ...text(source).matchAll(
        /<(?:[A-Za-z0-9_-]+:)?recordRelationshipCfg(?:\s[^>]*)?>([\s\S]*?)<\/(?:[A-Za-z0-9_-]+:)?recordRelationshipCfg>/gi,
      ),
    ]
      .map((match) => ({
        name: tagValue(match[1], ["relationshipName", "name"]),
        targetUuid: tagValue(match[1], ["targetRecordTypeUuid"]),
        type: tagValue(match[1], ["relationshipType"]),
        sourceFieldUuid:
          tagValue(match[1], ["sourceRecordTypeFieldUuid"]) ||
          text(match[1].match(/"sourceRecordTypeFieldUuid"\s*:\s*"([^"]+)"/i)?.[1]),
        targetFieldUuid:
          tagValue(match[1], ["targetRecordTypeFieldUuid"]) ||
          text(match[1].match(/"targetRecordTypeFieldUuid"\s*:\s*"([^"]+)"/i)?.[1]),
      }))
      .filter((relationship) => relationship.name || relationship.targetUuid);
  }

  function stableId(type, uuid, name, path) {
    return `${type}:${uuid || name || basename(path)}`;
  }

  function normalizeObject(candidate, path, raw) {
    const object = candidate && typeof candidate === "object" ? candidate : {};
    const source = typeof raw === "string" ? raw : JSON.stringify(raw || object);
    const type = text(
      object.type || typeFor(path, object.name || object.displayName, source),
    );
    if (!type) return null;
    const api = type === "webapi" ? webApiDetails(source) : {};
    const process = type === "process" ? processDetails(source) : {};
    const structuralName =
      type === "record"
        ? tagAttribute(source, ["recordType"], ["name"])
        : type === "cdt"
          ? tagAttribute(source, ["complexType"], ["name"])
          : type === "site"
            ? tagAttribute(source, ["site"], ["name"])
            : "";
    const structuralUuid =
      type === "record"
        ? tagAttribute(source, ["recordType"], ["uuid"])
        : type === "webapi"
          ? api.uuid
          : "";
    const name = text(
      object.name ||
        object.displayName ||
        api.name ||
        process.name ||
        structuralName ||
        tagValue(source, ["objectName", "recordTypeName", "displayName"]) ||
        (type === "webapi" ? "" : tagValue(source, ["name"])) ||
        basename(path),
    ).trim();
    if (!name || !type) return null;
    const uuid = text(
      object.uuid ||
        object.id ||
        api.uuid ||
        process.uuid ||
        structuralUuid ||
        tagValue(source, ["uuid", "objectUuid"]),
    ).trim();
    const description = text(
      object.description ||
        api.description ||
        process.description ||
        tagValue(source, ["description", "documentation"]) ||
        `Detectado en ${path}`,
    ).trim();
    const recordFields =
      type === "record" || type === "cdt"
        ? Array.isArray(object.fields)
          ? object.fields.map((field) => ({
              name: text(field.name || field.key),
              display: text(field.display || field.label || field.name || field.key),
              type: text(field.type || "Any Type"),
              sourceType: text(field.sourceType || field.sourceFieldType),
              uuid: text(field.uuid || field.fieldUuid),
              source: text(field.source || field.sourceFieldName),
              rel: text(field.rel || field.relationshipType),
              primary: field.primary === true || field.isRecordId === true,
              unique: field.unique === true || field.isUnique === true,
              custom: field.custom === true || field.isCustomField === true,
            }))
          : xmlFields(source)
        : [];
    let inputs = arrayLike(object.inputs || object.input || object.parameters).map(
      normalizeInput,
    );
    if (!inputs.length && type === "process")
      inputs = process.variables.map((variable) => [
        variable.name,
        variable.type,
        variable.direction,
      ]);
    if (!inputs.length)
      inputs = recordFields.length
        ? recordFields.map((field) => [field.name, field.type, "OUTPUT"])
        : xmlInputs(source);
    const relationships =
      Array.isArray(object.relationships) && object.relationships.length
        ? object.relationships
        : xmlRelationships(source);
    const sourceUuid = tagValue(source, ["sourceUuid"]);
    const sourceUuidName = text(sourceUuid.split("@")[0]).split(".").pop();
    const meta = {
      ...(object.meta || {}),
      fields: recordFields,
      relationships,
      sourceType: text(
        object.sourceType || tagValue(source, ["sourceType", "recordDataSourceType"]),
      ),
      sourceName: text(
        object.sourceName ||
          tagValue(source, [
            "sourceName",
            "dataSourceName",
            "databaseTableName",
            "friendlyName",
          ]) ||
          sourceUuidName,
      ),
      sourceUuid,
    };
    if (type === "webapi") {
      meta.endpoint = api.endpoint;
      meta.httpMethod = api.method;
      meta.requestBodyType = api.requestBodyType;
      meta.loggingEnabled = api.loggingEnabled;
      meta.expression = api.expression;
    }
    if (type === "process") {
      meta.version = process.schemaVersion;
      meta.variables = process.variables;
      meta.processNodes = process.nodes;
      meta.processEdges = process.edges;
      meta.processExceptionEdges = process.exceptionEdges;
      meta.processNotifications = process.notifications;
      meta.processParseComplete = process.parseComplete;
    }
    const references = source.match(
      /(?:rule|cons|type|recordType)!(?:\{[^}\r\n]+\})?[A-Za-z0-9_!.{}:-]+/g,
    ) || [];
    const uses = [
      ...arrayLike(object.uses || object.dependencies).map(text),
      ...references,
    ];
    return {
      id: stableId(type, uuid, name, path),
      type,
      name,
      uuid: uuid || `file-${path}`,
      description,
      code: text(object.code || object.definition || source).slice(0, 2 * 1024 * 1024),
      inputs,
      uses: [...new Set(uses.filter(Boolean))],
      path,
      meta,
      relationships,
      fkFieldNames: arrayLike(object.fkFieldNames).map(text),
      fkFieldUuids: arrayLike(object.fkFieldUuids).map(text),
    };
  }

  function arrayLike(value) {
    if (Array.isArray(value)) return value;
    if (value && typeof value === "object") return Object.values(value);
    return value == null || value === "" ? [] : [value];
  }

  function dedupe(objects) {
    const seen = new Set();
    return objects.filter((object) => {
      const key =
        object.uuid && !object.uuid.startsWith("file-")
          ? `${object.type}:uuid:${object.uuid}`
          : `${object.type}:name:${object.name}:path:${object.path}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }

  async function parse(buffer, options = {}) {
    const zipApi = options.zipApi || root.JSZip;
    const modelApi = options.modelApi || root.AppianAtlasModel;
    if (!zipApi?.loadAsync) throw new Error("No hay un lector ZIP disponible.");
    if (!modelApi?.createModel) throw new Error("No hay un modelo canónico disponible.");
    const zip = await zipApi.loadAsync(buffer, LIMITS);
    const objects = [];
    let definitions = 0;
    const paths = Object.keys(zip.files);
    const fileEntries = paths.filter((path) => !zip.files[path].dir);
    for (const path of paths) {
      const entry = zip.files[path];
      if (entry.dir || !/\.(?:xml|xsd|json)$/i.test(path)) continue;
      definitions += 1;
      const raw = await entry.async("string");
      if (/\.json$/i.test(path)) {
        try {
          const parsed = JSON.parse(raw);
          arrayLike(parsed).forEach((candidate) => {
            const object = normalizeObject(candidate, path, candidate);
            if (object) objects.push(object);
          });
          continue;
        } catch (error) {
          // Algunos exports usan extensión JSON con contenido no estándar.
        }
      }
      const object = normalizeObject({}, path, raw);
      if (object) objects.push(object);
    }
    const model = modelApi.createModel(dedupe(objects));
    const pluginPath = fileEntries.find((path) => /(?:^|\/)plugins\.txt$/i.test(path));
    const plugins = pluginPath
      ? (await zip.files[pluginPath].async("string"))
          .split(/\r?\n/)
          .map((value) => value.trim())
          .filter((value) => value && !value.startsWith("#"))
      : [];
    const customizationFiles = fileEntries.filter((path) =>
      /(?:import.?custom|customization).*\.properties$/i.test(path),
    );
    const databaseScripts = fileEntries.filter((path) =>
      /\.(?:sql|ddl)$/i.test(path),
    );
    return {
      ...model,
      package: {
        fileName: text(options.fileName),
        entries: Number(zip.entryCount) || Object.keys(zip.files).length,
        definitions,
        totalUncompressed: Number(zip.totalUncompressed) || 0,
      },
      packageInfo: {
        fileName: text(options.fileName),
        entries: fileEntries.length,
        definitionFiles: definitions,
        hasCustomizationCandidate: customizationFiles.length > 0,
        customizationFiles,
        plugins,
        pluginManifest: pluginPath || "",
        databaseScripts,
        hasApplicationDescriptor: fileEntries.some((path) => /(?:^|\/)app\.xml$/i.test(path)),
      },
    };
  }

  return Object.freeze({
    LIMITS,
    typeFor,
    normalizeObject,
    parse,
    processDetails,
    webApiDetails,
  });
});
