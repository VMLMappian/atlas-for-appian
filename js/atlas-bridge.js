/* Atlas for Appian · puente de contexto hacia Process Builder.
 * Solo conserva metadatos útiles; nunca código completo ni valores de constantes.
 */
(function (root, factory) {
  const api = factory(root);
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.AppianAtlasBridge = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function (root) {
  "use strict";

  const STORAGE_KEY = "appian_atlas_builder_context_v1";
  const ALLOWED_TYPES = new Set([
    "application",
    "cdt",
    "constant",
    "expression",
    "group",
    "integration",
    "interface",
    "process",
    "record",
    "webapi",
  ]);

  function text(value) {
    return String(value == null ? "" : value).trim();
  }

  function unique(values) {
    return [...new Set((values || []).filter(Boolean))];
  }

  function simpleInput(input) {
    const values = Array.isArray(input)
      ? input
      : [input?.name, input?.type, input?.direction];
    return {
      name: text(values[0] || "campo"),
      type: text(values[1] || "Any Type"),
      direction: text(values[2] || "INPUT").toUpperCase(),
    };
  }

  function minimalObject(object, typeByUuid) {
    const meta = object.meta || {};
    const inputs = (object.inputs || []).map(simpleInput).map((input) => ({
      ...input,
      type: typeByUuid.get(input.type.toLowerCase()) || input.type,
    }));
    const result = {
      id: text(object.id || object.uuid || `${object.type}:${object.name}`),
      uuid: text(object.uuid),
      type: text(object.type),
      name: text(object.name),
      description: text(object.description),
      inputs,
    };
    if (object.type === "record" || object.type === "cdt")
      result.fields = (meta.fields || []).slice(0, 300).map((field) => ({
        name: text(field.name),
        display: text(field.display || field.name),
        type: text(field.type || "Any Type"),
      }));
    if (object.type === "process") {
      result.nodes = (meta.processNodes || []).slice(0, 1000).map((node, index) => ({
        uuid: text(node.uuid),
        guiId: node.guiId == null ? index + 1 : node.guiId,
        name: text(node.name || `Nodo ${index + 1}`),
        description: text(node.description),
        localId: text(node.localId),
        assignee: text(node.assignee),
        x: Number(node.x) || 0,
        y: Number(node.y) || 0,
      }));
      result.edges = (meta.processEdges || []).slice(0, 3000).map((edge) => ({
        from: edge.from,
        to: edge.to,
        condition: text(edge.condition),
      }));
      result.roles = unique(meta.roles || []).slice(0, 100);
    }
    if (object.type === "webapi") {
      result.endpoint = text(meta.endpoint);
      result.method = text(meta.httpMethod);
    }
    return result;
  }

  function buildContext(objects, options = {}) {
    const items = Array.isArray(objects) ? objects : [];
    const typeByUuid = new Map();
    items
      .filter((object) => object.type === "record" || object.type === "cdt")
      .forEach((object) => {
        if (text(object.uuid))
          typeByUuid.set(text(object.uuid).toLowerCase(), text(object.name));
      });
    const safeObjects = items
      .filter((object) => ALLOWED_TYPES.has(object.type) && text(object.name))
      .map((object) => minimalObject(object, typeByUuid));
    const application = safeObjects.find((object) => object.type === "application");
    const packageName = text(options.packageName || options.fileName);
    const fallbackName = packageName.replace(/\.zip$/i, "");
    const prefix = text(
      options.prefix ||
        items.find((object) => object.type === "application")?.meta?.prefix,
    );
    const counts = safeObjects.reduce((result, object) => {
      result[object.type] = (result[object.type] || 0) + 1;
      return result;
    }, {});
    return {
      schemaVersion: "1.0.0",
      applicationName: text(options.applicationName || application?.name || fallbackName || "Aplicación Appian"),
      packageName,
      prefix,
      selectedProcessId: text(options.selectedProcessId),
      createdAt: new Date().toISOString(),
      counts,
      objects: safeObjects,
      processes: safeObjects.filter((object) => object.type === "process"),
      dataTypes: safeObjects.filter((object) => object.type === "record" || object.type === "cdt"),
    };
  }

  function inferNodeType(node) {
    const localId = text(node?.localId).toLowerCase();
    const name = text(node?.name).toLowerCase();
    if (localId === "core.0" || /^(start node|inicio)$/.test(name)) return "start";
    if (localId === "core.1" || /^(end node|fin)$/.test(name)) return "end";
    if (localId === "core.2" || /^(and|parallel)/.test(name)) return "parallel";
    if (localId === "core.4" || /^(xor|exclusive)/.test(name) || /\?$/.test(name)) return "exclusive";
    if (localId === "core.5" || /^(complex|inclusive)/.test(name)) return "inclusive";
    if (localId === "core.7" || /timer|temporizador|esperar/.test(`${localId} ${name}`)) return "timer";
    if (/assignee-pool/.test(localId)) return "userTask";
    if (/start-process|subprocess/.test(localId)) return "subprocess";
    if (/mail|email|correo|notificar|notify/.test(`${localId} ${name}`)) return "email";
    return "script";
  }

  function safeNodeId(value, index) {
    const id = text(value).replace(/[^A-Za-z0-9_-]+/g, "-");
    return id ? `atlas-${id}` : `atlas-node-${index + 1}`;
  }

  function toBuilderModel(process, context = {}) {
    if (!process || text(process.type) !== "process")
      throw new Error("Selecciona un Process Model válido.");
    const sourceNodes = Array.isArray(process.nodes) ? process.nodes : [];
    if (!sourceNodes.length)
      throw new Error("El paquete no contiene los nodos de este Process Model.");
    const idByGui = new Map();
    const nodes = sourceNodes.map((node, index) => {
      const id = safeNodeId(node.uuid || node.guiId, index);
      idByGui.set(String(node.guiId), id);
      return {
        id,
        name: text(node.name || `Nodo ${index + 1}`),
        type: inferNodeType(node),
        assignee: text(node.assignee),
        description: text(node.description),
        expression: "",
        nodeInputs: [],
        nodeOutputs: [],
      };
    });
    const connections = (process.edges || [])
      .map((edge, index) => ({
        id: `atlas-connection-${index + 1}`,
        from: idByGui.get(String(edge.from)),
        to: idByGui.get(String(edge.to)),
        condition: text(edge.condition),
      }))
      .filter((edge) => edge.from && edge.to);
    const inputs = (process.inputs || []).map((input, index) => {
      const normalized = simpleInput(input);
      return {
        id: `atlas-input-${index + 1}`,
        name: normalized.name,
        type: normalized.type,
        isArray: /\?list$/i.test(normalized.type),
        direction: /^(INPUT|OUTPUT|INPUT_OUTPUT)$/.test(normalized.direction)
          ? normalized.direction
          : "INPUT",
      };
    });
    const roleNames = unique([
      ...(process.roles || []),
      ...nodes.map((node) => node.assignee),
    ]).filter((role) => !/^(ADMIN_OWNER|EDITOR|VIEWER|MANAGER|INITIATOR|EXPLICIT_NONMEMBER)$/i.test(role));
    return {
      name: text(process.name || "ProcesoImportado").replace(/\s+/g, ""),
      description: text(process.description || `Importado desde ${context.applicationName || "Atlas for Appian"}`),
      inputs,
      nodes,
      connections,
      roles: roleNames.map((role, index) => ({
        id: `atlas-role-${index + 1}`,
        role,
        type: "Group",
        value: "",
      })),
      atlasSource: {
        applicationName: text(context.applicationName),
        packageName: text(context.packageName),
        processId: text(process.id),
        importedAt: new Date().toISOString(),
      },
    };
  }

  function referenceExpression(object) {
    const name = text(object?.name);
    if (!name) return "";
    if (object.type === "expression" || object.type === "interface") return `rule!${name}()`;
    if (object.type === "constant") return `cons!${name}`;
    if (object.type === "record") return `recordType!${name}`;
    if (object.type === "process") return `process!${name}`;
    return "";
  }

  function storage(candidate) {
    return candidate || root?.localStorage;
  }

  function saveContext(context, candidate) {
    storage(candidate)?.setItem(STORAGE_KEY, JSON.stringify(context));
    return context;
  }

  function loadContext(candidate) {
    try {
      const raw = storage(candidate)?.getItem(STORAGE_KEY);
      if (!raw) return null;
      const context = JSON.parse(raw);
      return context && context.schemaVersion === "1.0.0" ? context : null;
    } catch (error) {
      return null;
    }
  }

  function clearContext(candidate) {
    try {
      storage(candidate)?.removeItem(STORAGE_KEY);
    } catch (error) {}
  }

  return Object.freeze({
    STORAGE_KEY,
    buildContext,
    clearContext,
    inferNodeType,
    loadContext,
    referenceExpression,
    saveContext,
    toBuilderModel,
  });
});
