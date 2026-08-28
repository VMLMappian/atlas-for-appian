/* Atlas for Appian · clasificación de dependencias internas, compartidas y pendientes. */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.AppianAtlasDependencies = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  function text(value) {
    return String(value == null ? "" : value).trim();
  }

  function referenceParts(rawValue) {
    const raw = text(rawValue);
    const familyMatch = raw.match(/^(rule|cons|type|recordType)!/i);
    const family = familyMatch ? familyMatch[1] : "";
    const uuid = text(raw.match(/\{([a-f0-9-]{20,})\}/i)?.[1]);
    let name = raw.replace(/^(?:rule|cons|type|recordType)!/i, "");
    name = name.replace(/^\{[^}]*\}/, "");
    name = name.replace(/\.(?:fields|relationships|actions|views)\.\{[^}]*\}.*$/i, "");
    name = name.replace(/\.(?:fields|relationships|actions|views)\..*$/i, "");
    return { raw, family, uuid, name: text(name) };
  }

  function prefixOf(name) {
    const value = text(name).replace(/^(?:rule|cons|type|recordType)!/i, "");
    const match = value.match(/^([A-Za-z][A-Za-z0-9]{1,15})(?:_|$)/);
    return match ? match[1].toUpperCase() : "";
  }

  function inferApplicationPrefix(objects) {
    const explicit = text(
      (objects || []).find((object) => object.type === "application")?.meta?.prefix,
    ).replace(/_+$/, "");
    if (explicit) return explicit.toUpperCase();
    const counts = new Map();
    (objects || []).forEach((object) => {
      const prefix = prefixOf(object.name);
      if (!prefix || /^(SYSTEM|APPIAN|FN|A)$/.test(prefix)) return;
      counts.set(prefix, (counts.get(prefix) || 0) + 1);
    });
    return [...counts.entries()].sort((left, right) => right[1] - left[1])[0]?.[0] || "";
  }

  function ownerSuggestion(prefix, name) {
    if (/^(?:SYSTEM|APPIAN)(?:_|$)/i.test(name) || prefix === "SYSTEM")
      return "Appian · reglas de sistema";
    if (/^(?:ARCH|ARCHITECTURE|ARQ|COMMON|SHARED|CORE|COE|UTIL|FOUNDATION)$/i.test(prefix))
      return "Aplicación de arquitectura compartida";
    return prefix
      ? `Aplicación compartida con prefijo ${prefix}`
      : "Aplicación compartida por confirmar";
  }

  const BUILT_IN_TYPES = new Set([
    "any type",
    "boolean",
    "date",
    "datetime",
    "decimal",
    "dictionary",
    "document",
    "double",
    "duration",
    "folder",
    "group",
    "integer",
    "int",
    "list",
    "long",
    "map",
    "number",
    "string",
    "text",
    "time",
    "user",
    "variant",
  ]);

  function isBuiltInReference(reference) {
    if (text(reference.family).toLowerCase() !== "type") return false;
    const normalizedName = text(reference.name)
      .replace(/\?list$/i, "")
      .replace(/\s+/g, " ")
      .toLowerCase();
    return BUILT_IN_TYPES.has(normalizedName);
  }

  function isMalformedReference(reference) {
    const name = text(reference.name);
    if (reference.uuid) return false;
    return (
      !name ||
      /[{}]/.test(name) ||
      /^(?:https?|urn):/i.test(name) ||
      /^[:/.\\]+$/.test(name)
    );
  }

  function analyze(objects, ownerMappings = {}) {
    const items = Array.isArray(objects) ? objects : [];
    const byName = new Map();
    const byUuid = new Map();
    items.forEach((object) => {
      byName.set(text(object.name).toLowerCase(), object);
      if (text(object.uuid)) byUuid.set(text(object.uuid).toLowerCase(), object);
    });
    const currentPrefix = inferApplicationPrefix(items);
    const internalEdges = [];
    const unresolvedByKey = new Map();

    items.forEach((source) => {
      (source.uses || []).forEach((raw) => {
        const reference = referenceParts(raw);
        if (!reference.raw || /^(?:fn|a)!|^urn:/i.test(reference.raw)) return;
        if (isMalformedReference(reference)) return;
        if (isBuiltInReference(reference)) return;
        const target =
          (reference.uuid && byUuid.get(reference.uuid.toLowerCase())) ||
          byName.get(reference.name.toLowerCase()) ||
          byName.get(reference.raw.toLowerCase());
        if (target) {
          internalEdges.push({
            from: source.name,
            to: target.name,
            raw: reference.raw,
            sourceId: source.id,
            targetId: target.id,
          });
          return;
        }
        if (!reference.family) return;
        const key = `${reference.family.toLowerCase()}!${reference.name || reference.uuid}`;
        const current = unresolvedByKey.get(key) || {
          key,
          name: reference.name || reference.uuid || reference.raw,
          raw: reference.raw,
          family: reference.family,
          uuid: reference.uuid,
          sources: [],
        };
        current.sources.push(source.name);
        current.sources = [...new Set(current.sources)];
        unresolvedByKey.set(key, current);
      });
    });

    const external = [];
    const missing = [];
    unresolvedByKey.forEach((dependency) => {
      const prefix = prefixOf(dependency.name);
      const system = /^(?:SYSTEM|APPIAN)(?:_|$)/i.test(dependency.name);
      const differentPrefix = Boolean(prefix && currentPrefix && prefix !== currentPrefix);
      const architecturePrefix = /^(?:ARCH|ARCHITECTURE|ARQ|COMMON|SHARED|CORE|COE|UTIL|FOUNDATION)$/i.test(
        prefix,
      );
      if (system || differentPrefix || architecturePrefix) {
        const ownerKey = system ? "SYSTEM" : prefix || "SHARED";
        const suggestedOwner = ownerSuggestion(ownerKey, dependency.name);
        external.push({
          ...dependency,
          prefix,
          ownerKey,
          owner: text(ownerMappings[ownerKey]) || suggestedOwner,
          ownerConfirmed: Boolean(text(ownerMappings[ownerKey])),
          confidence: system || architecturePrefix ? "high" : "medium",
          reason: system
            ? "Referencia a una regla de sistema de Appian"
            : architecturePrefix
              ? "El prefijo indica una biblioteca o aplicación de arquitectura"
              : `El prefijo ${prefix} es distinto del prefijo ${currentPrefix || "principal"}`,
        });
      } else {
        missing.push({
          ...dependency,
          prefix,
          confidence: "low",
          reason: currentPrefix && prefix === currentPrefix
            ? "Parece pertenecer a la misma aplicación, pero no está incluido en el ZIP"
            : "No se puede identificar la aplicación propietaria solo con el paquete",
        });
      }
    });

    const groups = [];
    const byOwner = new Map();
    external.forEach((dependency) => {
      const group = byOwner.get(dependency.ownerKey) || {
        key: dependency.ownerKey,
        prefix: dependency.prefix || dependency.ownerKey,
        owner: dependency.owner,
        ownerConfirmed: dependency.ownerConfirmed,
        dependencies: [],
        sources: [],
      };
      group.dependencies.push(dependency.name);
      group.sources.push(...dependency.sources);
      group.dependencies = [...new Set(group.dependencies)];
      group.sources = [...new Set(group.sources)];
      byOwner.set(dependency.ownerKey, group);
    });
    groups.push(...[...byOwner.values()].sort((a, b) => b.dependencies.length - a.dependencies.length));

    return {
      currentPrefix,
      edges: internalEdges,
      external,
      missing,
      groups,
      summary: {
        internal: internalEdges.length,
        external: external.length,
        missing: missing.length,
        externalApplications: groups.length,
      },
    };
  }

  return Object.freeze({
    analyze,
    inferApplicationPrefix,
    isBuiltInReference,
    isMalformedReference,
    prefixOf,
    referenceParts,
  });
});
