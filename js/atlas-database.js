/* Atlas for Appian · análisis estático de scripts MariaDB y contrato Appian. */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.AppianAtlasDatabase = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const TYPE_FAMILIES = Object.freeze({
    text: new Set(["char", "varchar", "tinytext", "text", "mediumtext", "longtext", "enum", "set", "binary", "varbinary"]),
    integer: new Set(["tinyint", "smallint", "mediumint", "int", "integer", "bigint"]),
    decimal: new Set(["decimal", "numeric", "float", "double", "real"]),
    boolean: new Set(["boolean", "bool", "bit", "tinyint"]),
    date: new Set(["date"]),
    time: new Set(["time"]),
    datetime: new Set(["datetime", "timestamp"]),
    json: new Set(["json", "text", "longtext"]),
  });

  function text(value) {
    return String(value == null ? "" : value);
  }

  function normalize(value) {
    return text(value)
      .trim()
      .replace(/^[`"']|[`"']$/g, "")
      .split(".")
      .pop()
      .replace(/^[`"']|[`"']$/g, "")
      .toLowerCase();
  }

  function displayIdentifier(value) {
    return text(value).trim().replace(/`/g, "");
  }

  function lineAt(source, index) {
    return text(source).slice(0, Math.max(0, index)).split("\n").length;
  }

  function finding(severity, category, title, message, extra = {}) {
    return { severity, category, title, message, ...extra };
  }

  function stripComments(source) {
    // Los dumps de MariaDB/MySQL envuelven DDL real en comentarios ejecutables
    // (/*!50003 ... */ o /*M!100103 ... */). Su contenido debe analizarse.
    const value = text(source)
      .replace(/\/\*![0-9]{5,6}\s*([\s\S]*?)\*\//g, "$1")
      .replace(/\/\*M![0-9]{5,6}\s*([\s\S]*?)\*\//gi, "$1");
    let output = "";
    let quote = "";
    let lineComment = false;
    let blockComment = false;
    for (let index = 0; index < value.length; index += 1) {
      const char = value[index];
      const next = value[index + 1];
      if (lineComment) {
        if (char === "\n") {
          lineComment = false;
          output += "\n";
        } else output += " ";
        continue;
      }
      if (blockComment) {
        if (char === "*" && next === "/") {
          output += "  ";
          index += 1;
          blockComment = false;
        } else output += char === "\n" ? "\n" : " ";
        continue;
      }
      if (quote) {
        output += char;
        if (char === "\\") {
          if (next) output += value[++index];
        } else if (char === quote) {
          if (next === quote && quote !== "`") output += value[++index];
          else quote = "";
        }
        continue;
      }
      if (char === "#" || (char === "-" && next === "-" && /\s/.test(value[index + 2] || " "))) {
        lineComment = true;
        output += char === "#" ? " " : "  ";
        if (char === "-") index += 1;
        continue;
      }
      if (char === "/" && next === "*") {
        blockComment = true;
        output += "  ";
        index += 1;
        continue;
      }
      if (char === "'" || char === '"' || char === "`") quote = char;
      output += char;
    }
    return { source: output, unclosedComment: blockComment, unclosedQuote: quote };
  }

  function splitStatements(source) {
    const cleaned = stripComments(source);
    const statements = [];
    let start = 0;
    let quote = "";
    let depth = 0;
    let delimiter = ";";
    let lineStart = true;
    for (let index = 0; index < cleaned.source.length; index += 1) {
      const char = cleaned.source[index];
      const next = cleaned.source[index + 1];
      if (quote) {
        if (char === "\\") index += 1;
        else if (char === quote) {
          if (next === quote && quote !== "`") index += 1;
          else quote = "";
        }
        lineStart = char === "\n";
        continue;
      }
      if (lineStart) {
        const directive = cleaned.source.slice(index).match(/^[ \t]*DELIMITER[ \t]+([^\s]+)[^\r\n]*(?:\r?\n|$)/i);
        if (directive) {
          const before = cleaned.source.slice(start, index).trim();
          if (before)
            statements.push({ raw: before, index: start, line: lineAt(cleaned.source, start) });
          delimiter = directive[1];
          index += directive[0].length - 1;
          start = index + 1;
          lineStart = true;
          continue;
        }
      }
      if (char === "'" || char === '"' || char === "`") {
        quote = char;
        lineStart = false;
        continue;
      }
      if (char === "(") depth += 1;
      if (char === ")") depth -= 1;
      if (depth === 0 && cleaned.source.startsWith(delimiter, index)) {
        const raw = cleaned.source.slice(start, index).trim();
        if (raw) statements.push({ raw, index: start, line: lineAt(cleaned.source, start) });
        index += delimiter.length - 1;
        start = index + 1;
        lineStart = false;
        continue;
      }
      lineStart = char === "\n";
    }
    const tail = cleaned.source.slice(start).trim();
    if (tail) statements.push({ raw: tail, index: start, line: lineAt(cleaned.source, start) });
    return { statements, depth, ...cleaned };
  }

  function databaseObjectFor(statement, context) {
    const source = text(statement).trim();
    const trigger = source.match(
      /^CREATE\s+(?:OR\s+REPLACE\s+)?(?:DEFINER\s*=\s*[^\s]+\s+)?TRIGGER\s+([^\s]+)\s+(BEFORE|AFTER)\s+(INSERT|UPDATE|DELETE)\s+ON\s+([^\s]+)\s+FOR\s+EACH\s+ROW\b/i,
    );
    if (trigger)
      return {
        kind: "trigger",
        name: displayIdentifier(trigger[1]),
        timing: trigger[2].toUpperCase(),
        event: trigger[3].toUpperCase(),
        table: displayIdentifier(trigger[4]),
        source,
        ...context,
      };
    const routine = source.match(
      /^CREATE\s+(?:OR\s+REPLACE\s+)?(?:DEFINER\s*=\s*[^\s]+\s+)?(PROCEDURE|FUNCTION|EVENT)\s+([^\s(]+)/i,
    );
    if (routine)
      return {
        kind: routine[1].toLowerCase(),
        name: displayIdentifier(routine[2]),
        source,
        ...context,
      };
    const view = source.match(
      /^CREATE\s+(?:OR\s+REPLACE\s+)?(?:ALGORITHM\s*=\s*\w+\s+)?(?:DEFINER\s*=\s*[^\s]+\s+)?(?:SQL\s+SECURITY\s+\w+\s+)?VIEW\s+([^\s(]+)\s+AS\s+/i,
    );
    if (view)
      return {
        kind: "view",
        name: displayIdentifier(view[1]),
        source,
        ...context,
      };
    return null;
  }

  function reviewIdempotency(statement, databaseObject, context, findings, safeDrops) {
    const source = text(statement).trim();
    const dropObject = source.match(/^DROP\s+(TRIGGER|PROCEDURE|FUNCTION|EVENT|VIEW)\s+(IF\s+EXISTS\s+)?([^\s;]+)/i);
    if (dropObject) {
      const key = `${dropObject[1].toLowerCase()}:${normalize(dropObject[3])}`;
      if (dropObject[2]) safeDrops.add(key);
      else
        findings.push(finding(
          "warning",
          "idempotency",
          "DROP no repetible",
          `${dropObject[1].toUpperCase()} ${displayIdentifier(dropObject[3])} puede fallar si el objeto no existe. Usa IF EXISTS.`,
          context,
        ));
      return;
    }
    if (/^CREATE\s+(?:TEMPORARY\s+)?TABLE\b/i.test(source) && !/^CREATE\s+(?:TEMPORARY\s+)?TABLE\s+IF\s+NOT\s+EXISTS\b/i.test(source))
      findings.push(finding(
        "warning",
        "idempotency",
        "CREATE TABLE no repetible",
        "Una segunda ejecución fallará si la tabla ya existe. Añade IF NOT EXISTS o convierte el script en una migración con precondiciones.",
        context,
      ));
    if (/^ALTER\s+TABLE\b/i.test(source)) {
      const match = source.match(/^ALTER\s+TABLE\s+([^\s]+)\s+([\s\S]+)$/i);
      splitTopLevel(match?.[2] || "").forEach((command) => {
        if (/^ADD\s+(?:COLUMN\s+)?/i.test(command) && !/^ADD\s+(?:COLUMN\s+)?IF\s+NOT\s+EXISTS\b/i.test(command))
          findings.push(finding(
            "warning",
            "idempotency",
            "ALTER ADD no repetible",
            `${displayIdentifier(match?.[1])}: la operación ADD puede fallar al repetir el despliegue. Usa IF NOT EXISTS cuando MariaDB lo admita o una precondición explícita.`,
            { ...context, table: displayIdentifier(match?.[1]) },
          ));
        if (/^DROP\s+(?:COLUMN\s+)?/i.test(command) && !/^DROP\s+(?:COLUMN\s+)?IF\s+EXISTS\b/i.test(command))
          findings.push(finding(
            "warning",
            "idempotency",
            "ALTER DROP no repetible",
            `${displayIdentifier(match?.[1])}: la operación DROP fallará al repetirse. Añade IF EXISTS además del plan de recuperación.`,
            { ...context, table: displayIdentifier(match?.[1]) },
          ));
      });
    }
    if (/^CREATE\s+(?:UNIQUE\s+)?INDEX\b/i.test(source) && !/^CREATE\s+(?:UNIQUE\s+)?INDEX\s+IF\s+NOT\s+EXISTS\b/i.test(source))
      findings.push(finding(
        "warning",
        "idempotency",
        "CREATE INDEX no repetible",
        "El índice puede existir en una segunda ejecución. Usa IF NOT EXISTS o verifica INFORMATION_SCHEMA antes de crearlo.",
        context,
      ));
    if (/^INSERT\s+INTO\b/i.test(source) && !/\bON\s+DUPLICATE\s+KEY\s+UPDATE\b/i.test(source))
      findings.push(finding(
        "warning",
        "idempotency",
        "INSERT sin estrategia de repetición",
        "El script puede duplicar filas o fallar por clave al repetirse. Usa INSERT IGNORE para datos semilla inmutables o ON DUPLICATE KEY UPDATE cuando deban reconciliarse.",
        context,
      ));
    if (databaseObject) {
      const key = `${databaseObject.kind}:${normalize(databaseObject.name)}`;
      const replaceable = /^CREATE\s+OR\s+REPLACE\b/i.test(source) || safeDrops.has(key);
      safeDrops.delete(key);
      if (!replaceable)
        findings.push(finding(
          "warning",
          "idempotency",
          `${databaseObject.kind === "trigger" ? "Trigger" : "Objeto programable"} no reemplazable`,
          `${databaseObject.name} puede fallar al desplegarse de nuevo. Usa CREATE OR REPLACE cuando sea compatible o un DROP IF EXISTS inmediatamente antes.`,
          { ...context, table: databaseObject.table || "" },
        ));
    }
  }

  function splitTopLevel(value) {
    const parts = [];
    let start = 0;
    let quote = "";
    let depth = 0;
    const source = text(value);
    for (let index = 0; index < source.length; index += 1) {
      const char = source[index];
      const next = source[index + 1];
      if (quote) {
        if (char === "\\") index += 1;
        else if (char === quote) {
          if (next === quote && quote !== "`") index += 1;
          else quote = "";
        }
        continue;
      }
      if (char === "'" || char === '"' || char === "`") quote = char;
      else if (char === "(") depth += 1;
      else if (char === ")") depth -= 1;
      else if (char === "," && depth === 0) {
        parts.push(source.slice(start, index).trim());
        start = index + 1;
      }
    }
    const tail = source.slice(start).trim();
    if (tail) parts.push(tail);
    return parts;
  }

  function parseSqlType(value) {
    const match = text(value).trim().match(/^([a-z]+(?:\s+(?:precision|varying))?)(?:\s*\(([^)]*)\))?/i);
    if (!match) return { name: "", args: [], raw: text(value).trim() };
    const name = match[1].toLowerCase().replace(/\s+/g, " ");
    return {
      name: name === "double precision" ? "double" : name === "character varying" ? "varchar" : name,
      args: text(match[2]).split(",").map((item) => Number(item.trim())).filter(Number.isFinite),
      raw: match[0].trim(),
    };
  }

  function parseColumn(definition, context = {}) {
    const source = text(definition).trim();
    if (/^(?:CONSTRAINT|PRIMARY|UNIQUE|FOREIGN|CHECK|KEY|INDEX|FULLTEXT|SPATIAL)\b/i.test(source)) return null;
    const nameMatch = source.match(/^(`[^`]+`|"[^"]+"|[A-Za-z_$][\w$]*)\s+([\s\S]+)$/);
    if (!nameMatch) return null;
    const type = parseSqlType(nameMatch[2]);
    if (!type.name) return null;
    const rest = nameMatch[2].slice(type.raw.length);
    const defaultMatch = rest.match(/\bDEFAULT\s+((?:'[^']*(?:''[^']*)*')|(?:"[^"]*")|[^\s,]+)/i);
    return {
      name: displayIdentifier(nameMatch[1]),
      key: normalize(nameMatch[1]),
      type,
      nullable: !/\bNOT\s+NULL\b/i.test(rest),
      primary: /\bPRIMARY\s+KEY\b/i.test(rest),
      autoIncrement: /\bAUTO_INCREMENT\b/i.test(rest),
      unsigned: /\bUNSIGNED\b/i.test(rest),
      defaultValue: defaultMatch ? defaultMatch[1] : "",
      source,
      ...context,
    };
  }

  function identifierList(value) {
    return splitTopLevel(value).map((item) => displayIdentifier(item.trim())).filter(Boolean);
  }

  function tableFor(tables, name, created, context) {
    const key = normalize(name);
    if (!tables.has(key)) {
      tables.set(key, {
        name: displayIdentifier(name),
        key,
        created: Boolean(created),
        columns: new Map(),
        primaryKey: [],
        foreignKeys: [],
        operations: [],
        scripts: new Set(),
        ...context,
      });
    }
    const table = tables.get(key);
    if (created) table.created = true;
    if (context?.script) table.scripts.add(context.script);
    return table;
  }

  function parseCreateTable(statement, tables, findings, context) {
    const match = statement.match(/^CREATE\s+(?:TEMPORARY\s+)?TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?([^\s(]+)\s*\(([\s\S]*)\)\s*[\s\S]*$/i);
    if (!match) {
      findings.push(finding("error", "syntax", "CREATE TABLE no interpretable", "No se ha podido identificar el nombre o cerrar correctamente la definición de columnas.", context));
      return;
    }
    const table = tableFor(tables, match[1], true, context);
    if (table.operations.some((operation) => operation.kind === "create")) {
      findings.push(finding("error", "schema", "Tabla creada más de una vez", `La tabla ${table.name} aparece en varios CREATE TABLE.`, { ...context, table: table.name }));
    }
    table.operations.push({ kind: "create", ...context });
    for (const definition of splitTopLevel(match[2])) {
      const primary = definition.match(/^(?:CONSTRAINT\s+[^\s]+\s+)?PRIMARY\s+KEY\s*\(([^)]+)\)/i);
      if (primary) {
        table.primaryKey = identifierList(primary[1]);
        continue;
      }
      const foreign = definition.match(/^(?:CONSTRAINT\s+([^\s]+)\s+)?FOREIGN\s+KEY\s*\(([^)]+)\)\s+REFERENCES\s+([^\s(]+)\s*\(([^)]+)\)/i);
      if (foreign) {
        table.foreignKeys.push({ name: displayIdentifier(foreign[1]), columns: identifierList(foreign[2]), targetTable: displayIdentifier(foreign[3]), targetColumns: identifierList(foreign[4]), ...context });
        continue;
      }
      const column = parseColumn(definition, context);
      if (!column) {
        if (!/^(?:CONSTRAINT|UNIQUE|CHECK|KEY|INDEX|FULLTEXT|SPATIAL)\b/i.test(definition))
          findings.push(finding("warning", "syntax", "Definición de tabla no reconocida", definition.slice(0, 180), { ...context, table: table.name }));
        continue;
      }
      if (table.columns.has(column.key))
        findings.push(finding("error", "schema", "Columna duplicada", `${table.name}.${column.name} se define más de una vez.`, { ...context, table: table.name, column: column.name }));
      table.columns.set(column.key, column);
      if (column.primary && !table.primaryKey.includes(column.name)) table.primaryKey.push(column.name);
    }
  }

  function parseAlterTable(statement, tables, findings, context) {
    const match = statement.match(/^ALTER\s+TABLE\s+([^\s]+)\s+([\s\S]+)$/i);
    if (!match) {
      findings.push(finding("error", "syntax", "ALTER TABLE no interpretable", "Falta el nombre de la tabla o la operación.", context));
      return;
    }
    const table = tableFor(tables, match[1], false, context);
    for (const command of splitTopLevel(match[2])) {
      const add = command.match(/^ADD\s+(?:COLUMN\s+)?(?:IF\s+NOT\s+EXISTS\s+)?([\s\S]+)$/i);
      const modify = command.match(/^MODIFY\s+(?:COLUMN\s+)?([\s\S]+)$/i);
      const drop = command.match(/^DROP\s+(?:COLUMN\s+)?([^\s,]+)/i);
      const primary = command.match(/^ADD\s+(?:CONSTRAINT\s+[^\s]+\s+)?PRIMARY\s+KEY\s*\(([^)]+)\)/i);
      if (primary) {
        table.primaryKey = identifierList(primary[1]);
        table.operations.push({ kind: "primary-key", ...context });
        continue;
      }
      if (add || modify) {
        const column = parseColumn((add || modify)[1], context);
        if (column) {
          table.columns.set(column.key, column);
          table.operations.push({ kind: add ? "add-column" : "modify-column", column: column.name, ...context });
          continue;
        }
      }
      if (drop) {
        const column = displayIdentifier(drop[1]);
        table.operations.push({ kind: "drop-column", column, ...context });
        findings.push(finding("error", "risk", "Eliminación de columna", `ALTER TABLE elimina ${table.name}.${column}. Requiere copia, análisis de consumidores y rollback explícito.`, { ...context, table: table.name, column }));
        continue;
      }
      if (/^ADD\s+(?:CONSTRAINT\s+[^\s]+\s+)?FOREIGN\s+KEY\b/i.test(command)) {
        table.operations.push({ kind: "foreign-key", ...context });
        continue;
      }
      table.operations.push({ kind: "unparsed-alter", source: command, ...context });
      findings.push(finding("review", "syntax", "Operación ALTER avanzada", `Revisa manualmente: ${command.slice(0, 180)}`, { ...context, table: table.name }));
    }
  }

  function parseScripts(files) {
    const scripts = Array.isArray(files) ? files : [];
    const tables = new Map();
    const findings = [];
    const databaseObjects = [];
    const safeDrops = new Set();
    let statementCount = 0;
    for (const file of scripts) {
      const name = text(file?.name || "script.sql");
      const source = text(file?.text);
      const split = splitStatements(source);
      statementCount += split.statements.length;
      if (split.unclosedQuote)
        findings.push(finding("error", "syntax", "Cadena o identificador sin cerrar", `Falta cerrar ${split.unclosedQuote} en ${name}.`, { script: name }));
      if (split.unclosedComment)
        findings.push(finding("error", "syntax", "Comentario sin cerrar", `Falta cerrar un comentario /* ... */ en ${name}.`, { script: name }));
      if (split.depth !== 0)
        findings.push(finding("error", "syntax", "Paréntesis desequilibrados", `El balance final de paréntesis es ${split.depth} en ${name}.`, { script: name }));
      if (/^\s*DELIMITER\b/im.test(source))
        findings.push(finding("review", "syntax", "Rutina con DELIMITER", "Procedimientos, funciones o triggers requieren validación con un parser/entorno MariaDB; Atlas solo revisa su envoltorio.", { script: name }));
      for (const entry of split.statements) {
        const statement = entry.raw.trim();
        const context = { script: name, line: entry.line };
        const databaseObject = databaseObjectFor(statement, context);
        if (databaseObject) databaseObjects.push(databaseObject);
        if (/^CREATE\s+(?:TEMPORARY\s+)?TABLE\b/i.test(statement)) parseCreateTable(statement, tables, findings, context);
        else if (/^ALTER\s+TABLE\b/i.test(statement)) parseAlterTable(statement, tables, findings, context);
        else if (databaseObject) {
          // Se inventaría una relación si intentásemos asociar rutinas o vistas a tablas
          // sin analizar todo su cuerpo. Los triggers sí exponen la tabla de forma explícita.
        }
        else if (/^DROP\s+(?:TRIGGER|PROCEDURE|FUNCTION|EVENT|VIEW)\b/i.test(statement))
          findings.push(finding("review", "risk", "Eliminación de objeto de base de datos", "Confirma consumidores, permisos y rollback antes de eliminar triggers, rutinas, eventos o vistas.", { ...context, excerpt: statement.slice(0, 180) }));
        else if (/^(?:DROP\s+DATABASE|CREATE\s+DATABASE|USE\s+|GRANT\s+|REVOKE\s+|CREATE\s+USER|DROP\s+USER|SET\s+GLOBAL|LOAD\s+DATA|SHUTDOWN\b)/i.test(statement))
          findings.push(finding("error", "cloud", "Sentencia no apta para despliegue automático", "La sentencia afecta al servidor, usuarios, privilegios o carga de archivos y debe retirarse o validarse expresamente para Appian Cloud.", { ...context, excerpt: statement.slice(0, 180) }));
        else if (/^(?:DROP\s+TABLE|TRUNCATE\s+(?:TABLE\s+)?)/i.test(statement))
          findings.push(finding("error", "risk", "Operación destructiva", "La sentencia elimina una tabla o todos sus datos. Requiere autorización y rollback verificable.", { ...context, excerpt: statement.slice(0, 180) }));
        else if (/^DELETE\s+FROM\b/i.test(statement) && !/\bWHERE\b/i.test(statement))
          findings.push(finding("error", "risk", "DELETE sin WHERE", "La sentencia eliminaría todas las filas de la tabla.", { ...context, excerpt: statement.slice(0, 180) }));
        else if (/^UPDATE\s+[^\s]+\s+SET\b/i.test(statement) && !/\bWHERE\b/i.test(statement))
          findings.push(finding("warning", "risk", "UPDATE sin WHERE", "La sentencia modificará todas las filas; confirma que sea intencionado.", { ...context, excerpt: statement.slice(0, 180) }));
        else if (/^(?:CREATE\s+(?:UNIQUE\s+)?INDEX|DROP\s+INDEX|INSERT\s+(?:IGNORE\s+)?INTO|REPLACE\s+INTO|UPDATE\s+|DELETE\s+FROM|RENAME\s+TABLE|CREATE\s+(?:OR\s+REPLACE\s+)?VIEW|DROP\s+VIEW|SET\s+|START\s+TRANSACTION|COMMIT|ROLLBACK|CALL\s+)/i.test(statement)) {
          // Sentencias conocidas que no modifican el contrato de columnas reconstruido.
        } else if (!/^DELIMITER\b/i.test(statement))
          findings.push(finding("review", "syntax", "Sentencia no reconocida por el analizador estático", statement.slice(0, 180), context));
        reviewIdempotency(statement, databaseObject, context, findings, safeDrops);
      }
    }
    return { scripts: scripts.map((file) => ({ name: text(file.name), bytes: text(file.text).length })), tables, findings, databaseObjects, statementCount };
  }

  function annotationArguments(block, annotation) {
    const source = text(block);
    const startMatch = new RegExp(`@${annotation}\\s*\\(`, "i").exec(source);
    if (!startMatch) return "";
    const start = startMatch.index + startMatch[0].length;
    let quote = "";
    let depth = 1;
    for (let index = start; index < source.length; index += 1) {
      const char = source[index];
      if (quote) {
        if (char === "\\") index += 1;
        else if (char === quote) quote = "";
        continue;
      }
      if (char === '"' || char === "'") quote = char;
      else if (char === "(") depth += 1;
      else if (char === ")" && --depth === 0) return source.slice(start, index);
    }
    return source.slice(start);
  }

  function annotationValue(block, annotation, property) {
    const argumentsText = annotationArguments(block, annotation);
    return text(argumentsText.match(new RegExp(`\\b${property}\\s*=\\s*["']([^"']+)["']`, "i"))?.[1]);
  }

  function appianFamily(type) {
    const value = text(type).replace(/^.*:/, "").toLowerCase().replace(/[\s_-]+/g, "");
    if (/extralongtext/.test(value)) return { family: "text", length: 64000 };
    if (/longtext/.test(value)) return { family: "text", length: 4000 };
    if (/user/.test(value)) return { family: "text", length: 255, uncertain: true };
    if (/encryptedtext|string|text|duration|char/.test(value)) return { family: "text", length: 255 };
    if (/boolean|bool/.test(value)) return { family: "boolean" };
    if (/datetime|timestamp/.test(value)) return { family: "datetime" };
    if (value === "date") return { family: "date" };
    if (value === "time") return { family: "time" };
    if (/decimal|double|float|numberdecimal/.test(value)) return { family: "decimal" };
    if (/integer|int|long|numberinteger/.test(value)) return { family: "integer" };
    if (/json/.test(value)) return { family: "json" };
    if (/document|folder|group/.test(value)) return { family: "integer", uncertain: true };
    return { family: "unknown", uncertain: true };
  }

  function xmlTagValue(source, names) {
    for (const name of names) {
      const match = text(source).match(
        new RegExp(`<(?:[A-Za-z0-9_-]+:)?${name}>\\s*(?:<!\\[CDATA\\[)?([^<\\]]+)`, "i"),
      );
      if (match?.[1]?.trim()) return match[1].trim();
    }
    return "";
  }

  function recordSourceName(object) {
    const source = text(object.code);
    const explicit = text(
      object.meta?.sourceName ||
        object.meta?.table ||
        xmlTagValue(source, ["sourceName", "databaseTableName", "friendlyName"]),
    );
    if (explicit) return explicit;
    const sourceUuid = text(object.meta?.sourceUuid || xmlTagValue(source, ["sourceUuid"]));
    return text(sourceUuid.split("@")[0]).split(".").pop();
  }

  function cdtContract(object) {
    const source = text(object.code);
    const explicitTable = annotationValue(source, "Table", "name") || text(object.meta?.sourceName || object.meta?.table);
    const table = explicitTable || object.name;
    const looksLikeView = /(?:^|_)(?:VIEW|VISTA)(?:_|$)/i.test(text(table || object.name));
    const fields = [];
    const pattern = /<(?:xs|xsd):element\b([^>]*\bname=["'][^"']+["'][^>]*?)(?:\/\s*>|>([\s\S]*?)<\/(?:xs|xsd):element>)/gi;
    for (const match of source.matchAll(pattern)) {
      const attributes = match[1];
      const block = match[2] || "";
      const name = text(attributes.match(/\bname=["']([^"']+)["']/i)?.[1]);
      if (!name) continue;
      const appianType = text(attributes.match(/\btype=["']([^"']+)["']/i)?.[1]).replace(/^.*:/, "") || "Any Type";
      const columnName = annotationValue(block, "Column", "name") || annotationValue(block, "JoinColumn", "name") || name;
      const columnDefinition = annotationValue(block, "Column", "columnDefinition");
      const annotationBlock = annotationArguments(block, "Column");
      fields.push({
        name,
        column: columnName,
        key: normalize(columnName),
        appianType,
        expected: columnDefinition ? { ...parseSqlType(columnDefinition), explicit: true } : appianFamily(appianType),
        nullable:
          !/\bnullable\s*=\s*false\b/i.test(annotationBlock) &&
          !/\bnillable=["']false["']/i.test(attributes),
        primary: /@Id\b/i.test(block),
        generated: /@GeneratedValue\b/i.test(block),
        unique: /\bunique\s*=\s*true\b/i.test(annotationBlock),
        sourceObject: object.name,
      });
    }
    return {
      name: table,
      key: normalize(table),
      sourceObjects: [object.name],
      fields,
      confidence: explicitTable ? "verified" : "inferred",
      generatable: Boolean(explicitTable) && !looksLikeView,
      sourceType: looksLikeView ? "CDT_VIEW" : explicitTable ? "CDT_TABLE" : "CDT_TRANSPORT",
    };
  }

  function recordContract(object) {
    const table = recordSourceName(object);
    if (!table) return null;
    const sourceType = text(object.meta?.sourceType || xmlTagValue(object.code, ["sourceType"]));
    const fields = (Array.isArray(object.meta?.fields) ? object.meta.fields : [])
      .filter((field) => field.custom !== true && text(field.source || field.sourceFieldName || field.name))
      .map((field) => {
        const sqlType = text(field.sourceType || field.sourceFieldType);
        const primaryKnown = typeof field.primary === "boolean" || typeof field.isRecordId === "boolean";
        return {
          name: text(field.name),
          uuid: text(field.uuid || field.fieldUuid),
          column: text(field.source || field.sourceFieldName || field.name),
          key: normalize(field.source || field.sourceFieldName || field.name),
          appianType: text(field.type || "Any Type"),
          expected: sqlType ? { ...parseSqlType(sqlType), explicit: true } : appianFamily(field.type),
          nullable: typeof field.nullable === "boolean" ? field.nullable : null,
          primary: primaryKnown
            ? field.primary === true || field.isRecordId === true
            : /^(?:id|identifier|uuid)$/i.test(text(field.name)),
          primaryInferred: !primaryKnown,
          generated: field.generated === true,
          unique: field.unique === true || field.isUnique === true,
          sourceObject: object.name,
        };
      });
    return {
      name: table,
      key: normalize(table),
      sourceObjects: [object.name],
      fields,
      confidence: "verified",
      generatable: !/VIEW|SERVICE|PROCESS/i.test(sourceType),
      sourceType: sourceType || "RDBMS_TABLE",
    };
  }

  function expectedSchema(objects) {
    const tables = new Map();
    for (const object of Array.isArray(objects) ? objects : []) {
      const contract = object.type === "cdt" ? cdtContract(object) : object.type === "record" ? recordContract(object) : null;
      if (!contract?.key) continue;
      if (!tables.has(contract.key)) tables.set(contract.key, contract);
      else {
        const current = tables.get(contract.key);
        current.sourceObjects.push(...contract.sourceObjects);
        for (const field of contract.fields) if (!current.fields.some((item) => item.key === field.key)) current.fields.push(field);
        if (contract.confidence === "verified") current.confidence = "verified";
        current.generatable = current.generatable || contract.generatable;
      }
    }
    for (const table of tables.values()) table.sourceObjects = [...new Set(table.sourceObjects)];
    return tables;
  }

  function quoteIdentifier(value) {
    return text(value)
      .split(".")
      .filter(Boolean)
      .map((part) => `\`${displayIdentifier(part).replace(/`/g, "``")}\``)
      .join(".");
  }

  function sqlTypeForField(field) {
    const expected = field.expected || {};
    if (expected.explicit && expected.raw) return { sql: expected.raw.toUpperCase(), inferred: false };
    const family = expected.family || "unknown";
    if (family === "text") {
      const length = Number(expected.length || 255);
      if (length > 4000) return { sql: "LONGTEXT", inferred: true };
      return { sql: `VARCHAR(${Math.max(1, length)})`, inferred: true };
    }
    if (family === "integer") return { sql: "INT", inferred: true };
    if (family === "decimal") return { sql: "DOUBLE", inferred: true };
    if (family === "boolean") return { sql: "BOOLEAN", inferred: true };
    if (family === "date") return { sql: "DATE", inferred: true };
    if (family === "time") return { sql: "TIME", inferred: true };
    if (family === "datetime") return { sql: "DATETIME", inferred: true };
    if (family === "json") return { sql: "JSON", inferred: true };
    return { sql: "VARCHAR(255)", inferred: true, unknown: true };
  }

  function safeFileName(value) {
    return text(value)
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^A-Za-z0-9_-]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 90) || "table";
  }

  function deploymentOrder(tables, objects) {
    const byKey = new Map(tables.map((table) => [table.key, table]));
    const records = (Array.isArray(objects) ? objects : []).filter((object) => object.type === "record");
    const byUuid = new Map(records.map((object) => [text(object.uuid).toLowerCase(), object]));
    const byName = new Map(records.map((object) => [text(object.name).toLowerCase(), object]));
    const tableKeyFor = (object) => normalize(recordSourceName(object));
    const dependencies = new Map(tables.map((table) => [table.key, new Set()]));
    const evidence = new Map(tables.map((table) => [table.key, []]));
    records.forEach((object) => {
      const sourceKey = tableKeyFor(object);
      if (!byKey.has(sourceKey)) return;
      const relationships = object.relationships || object.meta?.relationships || [];
      relationships.forEach((relationship) => {
        const target =
          byUuid.get(text(relationship.targetUuid).toLowerCase()) ||
          byName.get(text(relationship.targetName).toLowerCase());
        if (!target) return;
        const targetKey = tableKeyFor(target);
        if (!byKey.has(targetKey) || targetKey === sourceKey) return;
        const type = text(relationship.type).toUpperCase();
        if (/MANY_TO_MANY/.test(type)) return;
        const foreignKeyLivesOnTarget = type === "ONE_TO_MANY" ||
          (type === "ONE_TO_ONE" && !relationship.sourceFieldUuid && relationship.targetFieldUuid);
        const childKey = foreignKeyLivesOnTarget ? targetKey : sourceKey;
        const parentKey = foreignKeyLivesOnTarget ? sourceKey : targetKey;
        dependencies.get(childKey).add(parentKey);
        evidence.get(childKey).push({
          table: byKey.get(parentKey).name,
          relationship: text(relationship.name || type || "relación"),
        });
      });
    });
    const remaining = new Set(tables.map((table) => table.key));
    const ordered = [];
    while (remaining.size) {
      const ready = [...remaining]
        .filter((key) => [...dependencies.get(key)].every((dependency) => !remaining.has(dependency)))
        .sort((left, right) => byKey.get(left).name.localeCompare(byKey.get(right).name, "es"));
      if (!ready.length) break;
      ready.forEach((key) => {
        remaining.delete(key);
        ordered.push(byKey.get(key));
      });
    }
    const cycles = [...remaining].sort((left, right) => byKey.get(left).name.localeCompare(byKey.get(right).name, "es"));
    cycles.forEach((key) => ordered.push(byKey.get(key)));
    return {
      tables: ordered,
      cycles: cycles.map((key) => byKey.get(key).name),
      details: new Map(
        ordered.map((table, index) => [
          table.key,
          {
            order: index + 1,
            dependsOn: [...dependencies.get(table.key)].map((key) => byKey.get(key)?.name).filter(Boolean),
            evidence: evidence.get(table.key),
            confidence: evidence.get(table.key).length ? "high" : "inferred",
          },
        ]),
      ),
    };
  }

  function tableDdl(table, warnings) {
    const fields = table.fields.filter((field) => field.key && field.column);
    const primary = fields.filter((field) => field.primary);
    const unique = fields.filter((field) => field.unique && !field.primary);
    const lines = fields.map((field) => {
      const mapped = sqlTypeForField(field);
      if (mapped.inferred)
        warnings.push({
          table: table.name,
          column: field.column,
          severity: mapped.unknown ? "warning" : "review",
          message: mapped.unknown
            ? `${field.appianType || "Tipo desconocido"} no tiene un mapeo SQL verificable; se propone VARCHAR(255).`
            : `${field.column}: ${mapped.sql} se ha inferido desde ${field.appianType || "el tipo Appian"}.`,
        });
      if (field.primaryInferred)
        warnings.push({
          table: table.name,
          column: field.column,
          severity: "review",
          message: `${field.column} se ha considerado clave primaria por su nombre; confirma el identificador real.`,
        });
      const nullable = field.primary || field.nullable === false ? " NOT NULL" : " NULL";
      const generated = field.generated && /^(?:TINY|SMALL|MEDIUM|BIG)?INT\b/i.test(mapped.sql)
        ? " AUTO_INCREMENT"
        : "";
      const note = mapped.inferred ? ` /* REVISAR: inferido de ${text(field.appianType || "Any Type").replace(/\*\//g, "")} */` : "";
      return `  ${quoteIdentifier(field.column)} ${mapped.sql}${nullable}${generated}${note}`;
    });
    if (primary.length)
      lines.push(`  PRIMARY KEY (${primary.map((field) => quoteIdentifier(field.column)).join(", ")})`);
    else
      warnings.push({
        table: table.name,
        severity: "warning",
        message: "No se ha podido confirmar una clave primaria. Un Record Type sincronizado necesita un identificador estable.",
      });
    unique.forEach((field) => {
      const keyName = safeFileName(`uk_${table.name}_${field.column}`).slice(0, 60);
      lines.push(`  UNIQUE KEY ${quoteIdentifier(keyName)} (${quoteIdentifier(field.column)})`);
    });
    return [
      `-- ${table.sourceObjects.join(" · ")}`,
      `-- Contrato ${table.confidence === "verified" ? "extraído" : "inferido"} de ${table.sourceType || "Appian"}.`,
      "-- Idempotencia: IF NOT EXISTS evita fallos al repetir; no reconcilia una tabla existente distinta.",
      `CREATE TABLE IF NOT EXISTS ${quoteIdentifier(table.name)} (`,
      lines.join(",\n"),
      ") ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;",
      "",
    ].join("\n");
  }

  function inventorySqlFor(tables, dataMode, dataTables) {
    const names = tables.map((table) => table.name);
    const literals = names.map((name) => `'${text(name).replace(/'/g, "''")}'`).join(", ") || "''";
    const requestedData = Array.isArray(dataTables)
      ? dataTables.map((table) => typeof table === "string" ? table : table?.name).filter(Boolean)
      : dataMode === "structure-data" ? names : [];
    const dataLiterals = requestedData.map((name) => `'${text(name).replace(/'/g, "''")}'`).join(", ") || "''";
    const counts = requestedData.length
      ? [
          "SELECT TABLE_NAME, TABLE_ROWS AS estimated_rows, DATA_LENGTH, INDEX_LENGTH",
          "FROM information_schema.TABLES",
          "WHERE TABLE_SCHEMA = DATABASE()",
          `  AND TABLE_NAME IN (${dataLiterals})`,
          "ORDER BY TABLE_NAME;",
        ].join("\n")
      : "-- Ninguna tabla incluye datos: no se consulta su volumen.";
    return [
      "-- Atlas for Appian · Inventario previo en la MariaDB origen",
      "-- Ejecutar con permisos de lectura en phpMyAdmin o en un cliente autorizado.",
      "-- Este script no modifica datos.",
      "",
      "SELECT TRIGGER_NAME, EVENT_OBJECT_TABLE, ACTION_TIMING, EVENT_MANIPULATION, ACTION_STATEMENT",
      "FROM information_schema.TRIGGERS",
      "WHERE TRIGGER_SCHEMA = DATABASE()",
      `  AND EVENT_OBJECT_TABLE IN (${literals})`,
      "ORDER BY EVENT_OBJECT_TABLE, ACTION_TIMING, EVENT_MANIPULATION, TRIGGER_NAME;",
      "",
      "SELECT TABLE_NAME, VIEW_DEFINITION",
      "FROM information_schema.VIEWS",
      "WHERE TABLE_SCHEMA = DATABASE()",
      `  AND TABLE_NAME IN (${literals})`,
      "ORDER BY TABLE_NAME;",
      "",
      "SELECT ROUTINE_NAME, ROUTINE_TYPE, DATA_TYPE, SQL_DATA_ACCESS, SECURITY_TYPE, DEFINER, ROUTINE_DEFINITION",
      "FROM information_schema.ROUTINES",
      "WHERE ROUTINE_SCHEMA = DATABASE()",
      "ORDER BY ROUTINE_TYPE, ROUTINE_NAME;",
      "",
      "SELECT EVENT_NAME, STATUS, EVENT_TYPE, EXECUTE_AT, INTERVAL_VALUE, INTERVAL_FIELD, DEFINER, EVENT_DEFINITION",
      "FROM information_schema.EVENTS",
      "WHERE EVENT_SCHEMA = DATABASE()",
      "ORDER BY EVENT_NAME;",
      "",
      "SELECT tc.TABLE_NAME, tc.CONSTRAINT_NAME, tc.CONSTRAINT_TYPE,",
      "       kcu.COLUMN_NAME, kcu.REFERENCED_TABLE_NAME, kcu.REFERENCED_COLUMN_NAME",
      "FROM information_schema.TABLE_CONSTRAINTS tc",
      "LEFT JOIN information_schema.KEY_COLUMN_USAGE kcu",
      "  ON kcu.CONSTRAINT_SCHEMA = tc.CONSTRAINT_SCHEMA",
      " AND kcu.TABLE_NAME = tc.TABLE_NAME",
      " AND kcu.CONSTRAINT_NAME = tc.CONSTRAINT_NAME",
      "WHERE tc.CONSTRAINT_SCHEMA = DATABASE()",
      `  AND tc.TABLE_NAME IN (${literals})`,
      "ORDER BY tc.TABLE_NAME, tc.CONSTRAINT_TYPE, tc.CONSTRAINT_NAME, kcu.ORDINAL_POSITION;",
      "",
      "SELECT TABLE_NAME, INDEX_NAME, NON_UNIQUE, SEQ_IN_INDEX, COLUMN_NAME, INDEX_TYPE",
      "FROM information_schema.STATISTICS",
      "WHERE TABLE_SCHEMA = DATABASE()",
      `  AND TABLE_NAME IN (${literals})`,
      "ORDER BY TABLE_NAME, INDEX_NAME, SEQ_IN_INDEX;",
      "",
      "-- Volumen aproximado sin recorrer todas las filas (TABLE_ROWS puede ser estimado en InnoDB)",
      counts,
      "",
    ].join("\n");
  }

  function extractionScriptsFor(tables, views, dataMode, generatedAt, dataTables) {
    const tableNames = [...new Set(tables.map((table) => table.name).filter(Boolean))];
    const viewNames = [...new Set((views || []).map((view) => view.name).filter(Boolean))];
    const dataTableNames = [...new Set((Array.isArray(dataTables) ? dataTables : dataMode === "structure-data" ? tables : [])
      .map((table) => typeof table === "string" ? table : table?.name)
      .filter(Boolean))];
    const literals = (values) => values.length
      ? values.map((value) => `'${text(value).replace(/'/g, "''")}'`).join(", ")
      : "''";
    const qualified = (value) => `\`${text(value).replace(/`/g, "``")}\``;
    const tableList = literals(tableNames);
    const viewList = literals(viewNames);
    const tableOrder = tableNames.length
      ? `CASE TABLE_NAME ${tableNames.map((name, index) => `WHEN '${text(name).replace(/'/g, "''")}' THEN ${index + 1}`).join(" ")} ELSE 999 END`
      : "999";
    let helperHash = 2166136261;
    for (const char of `${generatedAt}|${tableNames.join("|")}`) {
      helperHash ^= char.charCodeAt(0);
      helperHash = Math.imul(helperHash, 16777619);
    }
    const helperName = `atlas_collect_${(helperHash >>> 0).toString(16)}`;
    const autoSql = [
      "-- Atlas for Appian · Extractor exacto de DDL para Appian Cloud / MariaDB",
      "-- No modifica datos de negocio. Crea una rutina auxiliar, la ejecuta y la elimina.",
      "-- Requiere Database Editor y MariaDB 10.6.2+ para preparar SHOW CREATE.",
      "-- El resultado contiene varios bloques: guarda las columnas CREATE como .sql y vuelve a añadirlas a Atlas.",
      "-- No despliegues cláusulas DEFINER; Appian recomienda eliminarlas.",
      "",
      "SELECT VERSION() AS mariadb_version, DATABASE() AS selected_schema;",
      `DROP PROCEDURE IF EXISTS ${helperName};`,
      "DELIMITER $$",
      `CREATE PROCEDURE ${helperName}()`,
      "SQL SECURITY INVOKER",
      "READS SQL DATA",
      "BEGIN",
      "  DECLARE finished INTEGER DEFAULT 0;",
      "  DECLARE object_kind VARCHAR(16);",
      "  DECLARE object_schema VARCHAR(64);",
      "  DECLARE object_name VARCHAR(64);",
      "  DECLARE sort_order INTEGER;",
      "  DECLARE ddl_cursor CURSOR FOR",
      "    SELECT target_kind, target_schema, target_name, target_order",
      "    FROM (",
      "      SELECT 'TABLE' AS target_kind, TABLE_SCHEMA AS target_schema, TABLE_NAME AS target_name,",
      `             ${tableOrder} AS target_order`,
      "      FROM information_schema.TABLES",
      "      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_TYPE = 'BASE TABLE'",
      `        AND TABLE_NAME IN (${tableList})`,
      ...(viewNames.length
        ? [
            "      UNION ALL",
            "      SELECT 'VIEW', TABLE_SCHEMA, TABLE_NAME, 2000",
            "      FROM information_schema.VIEWS",
            "      WHERE TABLE_SCHEMA = DATABASE()",
            `        AND TABLE_NAME IN (${viewList})`,
          ]
        : []),
      "      UNION ALL",
      "      SELECT 'TRIGGER', TRIGGER_SCHEMA, TRIGGER_NAME,",
      "             3000 + ACTION_ORDER",
      "      FROM information_schema.TRIGGERS",
      "      WHERE TRIGGER_SCHEMA = DATABASE()",
      `        AND EVENT_OBJECT_TABLE IN (${tableList})`,
      "    ) atlas_targets",
      "    ORDER BY target_order, target_name;",
      "  DECLARE CONTINUE HANDLER FOR NOT FOUND SET finished = 1;",
      "",
      "  OPEN ddl_cursor;",
      "  ddl_loop: LOOP",
      "    FETCH ddl_cursor INTO object_kind, object_schema, object_name, sort_order;",
      "    IF finished = 1 THEN LEAVE ddl_loop; END IF;",
      "    SET @atlas_show_sql = CONCAT(",
      "      'SHOW CREATE ', object_kind, ' `',",
      "      REPLACE(object_schema, '`', '``'), '`.`',",
      "      REPLACE(object_name, '`', '``'), '`'",
      "    );",
      "    PREPARE atlas_show_statement FROM @atlas_show_sql;",
      "    EXECUTE atlas_show_statement;",
      "    DEALLOCATE PREPARE atlas_show_statement;",
      "  END LOOP;",
      "  CLOSE ddl_cursor;",
      "",
      "  SELECT ROUTINE_TYPE AS candidate_type, ROUTINE_NAME AS candidate_name,",
      "         CONCAT('CALL AppianProcess.viewRoutineDefinition(''', LOWER(ROUTINE_TYPE),",
      "                ''',''', REPLACE(ROUTINE_SCHEMA, '''', ''''''), ''',''',",
      "                REPLACE(ROUTINE_NAME, '''', ''''''), ''');') AS run_to_get_exact_definition",
      "  FROM information_schema.ROUTINES",
      "  WHERE ROUTINE_SCHEMA = DATABASE()",
      "  ORDER BY ROUTINE_TYPE, ROUTINE_NAME;",
      "",
      "  SELECT 'EVENT' AS candidate_type, EVENT_NAME AS candidate_name,",
      "         CONCAT('SHOW CREATE EVENT `', REPLACE(EVENT_SCHEMA, '`', '``'),",
      "                '`.`', REPLACE(EVENT_NAME, '`', '``'), '`;') AS run_to_get_exact_definition",
      "  FROM information_schema.EVENTS",
      "  WHERE EVENT_SCHEMA = DATABASE()",
      "  ORDER BY EVENT_NAME;",
      "END$$",
      "DELIMITER ;",
      `CALL ${helperName}();`,
      `DROP PROCEDURE IF EXISTS ${helperName};`,
      "",
    ].join("\n");
    const readOnlySql = [
      "-- Atlas for Appian · Extractor DDL compatible con Database Viewer",
      "-- Solo lectura. SHOW CREATE devuelve la definición exacta de cada tabla o vista conocida.",
      "-- Las últimas consultas devuelven comandos adicionales para triggers, rutinas y eventos.",
      "-- Guarda las definiciones como .sql y vuelve a añadirlas a Atlas para validarlas.",
      "",
      "SELECT VERSION() AS mariadb_version, DATABASE() AS selected_schema;",
      "",
      "-- Tablas en el orden deducido por Atlas",
      ...tableNames.map((name) => `SHOW CREATE TABLE ${qualified(name)};`),
      ...(viewNames.length
        ? ["", "-- Vistas usadas como fuente por Record Types", ...viewNames.map((name) => `SHOW CREATE VIEW ${qualified(name)};`)]
        : []),
      "",
      "-- Ejecuta los comandos devueltos para recuperar los triggers de estas tablas",
      "SELECT TRIGGER_NAME, EVENT_OBJECT_TABLE, ACTION_TIMING, EVENT_MANIPULATION, ACTION_ORDER,",
      "       CONCAT('SHOW CREATE TRIGGER `', REPLACE(TRIGGER_SCHEMA, '`', '``'),",
      "              '`.`', REPLACE(TRIGGER_NAME, '`', '``'), '`;') AS run_to_get_exact_definition",
      "FROM information_schema.TRIGGERS",
      "WHERE TRIGGER_SCHEMA = DATABASE()",
      `  AND EVENT_OBJECT_TABLE IN (${tableList})`,
      "ORDER BY EVENT_OBJECT_TABLE, ACTION_TIMING, EVENT_MANIPULATION, ACTION_ORDER;",
      "",
      "-- Candidatos de todo el esquema: Atlas no inventa su asociación con la aplicación",
      "SELECT ROUTINE_TYPE, ROUTINE_NAME,",
      "       CONCAT('CALL AppianProcess.viewRoutineDefinition(''', LOWER(ROUTINE_TYPE),",
      "              ''',''', REPLACE(ROUTINE_SCHEMA, '''', ''''''), ''',''',",
      "              REPLACE(ROUTINE_NAME, '''', ''''''), ''');') AS run_to_get_exact_definition",
      "FROM information_schema.ROUTINES",
      "WHERE ROUTINE_SCHEMA = DATABASE()",
      "ORDER BY ROUTINE_TYPE, ROUTINE_NAME;",
      "",
      "SELECT EVENT_NAME, STATUS,",
      "       CONCAT('SHOW CREATE EVENT `', REPLACE(EVENT_SCHEMA, '`', '``'),",
      "              '`.`', REPLACE(EVENT_NAME, '`', '``'), '`;') AS run_to_get_exact_definition",
      "FROM information_schema.EVENTS",
      "WHERE EVENT_SCHEMA = DATABASE()",
      "ORDER BY EVENT_NAME;",
      "",
    ].join("\n");
    const readme = [
      "# Extractor de scripts desde la BBDD",
      "",
      `Alcance: estructura de ${tableNames.length} tablas y datos de ${dataTableNames.length}.`,
      `Tablas seleccionadas: ${tableNames.length}.`,
      `Tablas con datos: ${dataTableNames.length ? dataTableNames.join(", ") : "ninguna"}.`,
      `Vistas identificadas en el paquete: ${viewNames.length}.`,
      "",
      "## Opción recomendada · Database Editor",
      "",
      "Ejecuta `atlas-extractor-editor.sql` en phpMyAdmin. Crea una rutina auxiliar sin DEFINER, ejecuta SHOW CREATE para tablas, vistas y triggers, y la elimina al finalizar. No modifica tablas ni filas de negocio.",
      "",
      "## Alternativa · Database Viewer",
      "",
      "Ejecuta `atlas-extractor-viewer.sql`. Las tablas y vistas conocidas se obtienen directamente; para triggers, rutinas y eventos devuelve los comandos exactos que debes ejecutar después.",
      "",
      "## Preparar el despliegue",
      "",
      "1. Copia las columnas `Create Table`, `Create View` o `SQL Original Statement` a uno o varios archivos `.sql`.",
      "2. Añádelos de nuevo en el centro de base de datos de Atlas.",
      "3. Elimina cualquier cláusula `DEFINER`; no es portable entre entornos Appian Cloud.",
      "4. Corrige los hallazgos de idempotencia y respeta el orden propuesto por Atlas.",
      "5. Prueba los scripts en un entorno inferior antes de incorporarlos al despliegue Appian.",
      "",
      ...(dataTableNames.length
        ? [
            "## Datos",
            "",
            `El extractor no recorre ni copia filas. En phpMyAdmin exporta únicamente estas tablas en un segundo archivo SQL con INSERT IGNORE: ${dataTableNames.join(", ")}. Comprueba que tengan una clave única estable y que sus triggers no produzcan efectos secundarios al repetir la carga.`,
            "",
          ]
        : []),
      "Las rutinas y eventos se muestran como candidatos del esquema porque una referencia mediante SQL dinámico no puede asociarse con seguridad a un Record Type.",
    ].join("\n");
    return {
      editorSql: autoSql,
      viewerSql: readOnlySql,
      readme,
      targets: { tables: tableNames, views: viewNames },
      summary: { tables: tableNames.length, dataTables: dataTableNames.length, views: viewNames.length, helperName },
    };
  }

  function exportPlanFor(tables, details, dataMode, warnings, dataTables) {
    const selectedDataTables = Array.isArray(dataTables)
      ? dataTables
      : dataMode === "structure-data" ? tables : [];
    const dataKeys = new Set(selectedDataTables.map((table) => normalize(typeof table === "string" ? table : table?.name)));
    const includeData = dataKeys.size > 0;
    const quotedTables = tables
      .map((table) => `'${text(table.name).replace(/'/g, `'\\''`)}'`)
      .join(" ");
    const quotedDataTables = tables
      .filter((table) => dataKeys.has(normalize(table.name)))
      .map((table) => `'${text(table.name).replace(/'/g, `'\\''`)}'`)
      .join(" ");
    const metadataFlags = "--single-transaction --no-data --skip-add-drop-table --routines --triggers --events";
    const dataFlags = "--single-transaction --no-create-info --skip-triggers --insert-ignore --complete-insert --hex-blob";
    return [
      "# Plan de extracción MariaDB · Atlas for Appian",
      "",
      `- Alcance: estructura de ${tables.length} tablas; datos de ${dataKeys.size}`,
      `- Tablas: ${tables.length}`,
      `- Revisiones pendientes: ${warnings.length}`,
      "",
      "## Orden propuesto",
      "",
      ...tables.map((table, index) => {
        const detail = details.get(table.key);
        const content = dataKeys.has(normalize(table.name)) ? "estructura y datos" : "solo estructura";
        return `${index + 1}. **${table.name}** — ${content}${detail?.dependsOn?.length ? `; después de ${detail.dependsOn.join(", ")}` : "; sin dependencia previa detectada"}`;
      }),
      "",
      "El orden se deduce de las relaciones entre Record Types. Si existe un ciclo, crea o carga primero las tablas y aplica las claves foráneas al final.",
      "",
      "## Appian Cloud / phpMyAdmin",
      "",
      "1. Accede con un rol Database Viewer o Database Editor.",
      "2. Selecciona las tablas anteriores en el orden propuesto y abre **Exportar → Personalizado → SQL**.",
      `3. Exporta la **estructura** como referencia e incluye triggers, vistas, rutinas y eventos cuando estén disponibles.${includeData ? " Exporta los **datos** en un segundo archivo y activa INSERT IGNORE." : ""}`,
      "4. Vuelve a añadir el dump de referencia a Atlas para inventariar objetos y detectar operaciones no repetibles.",
      "5. Para desplegar, usa el DDL idempotente generado y los datos normalizados; configura la Data Source y deja que Appian cree el manifiesto oficial.",
      "",
      "## Cliente MariaDB autorizado",
      "",
      "Extrae primero la estructura y los objetos programables como evidencia. No despliegues este dump directamente: vuelve a importarlo en Atlas y convierte sus definiciones en operaciones repetibles.",
      "",
      "```bash",
      `mariadb-dump ${metadataFlags} --host="HOST_NAME" --user="USER_NAME" "DATABASE_NAME" ${quotedTables} > appian-database-structure-reference.sql`,
      "```",
      ...(includeData
        ? [
            "",
            "Para las filas, genera un archivo separado sin DDL. `--insert-ignore` permite repetirlo sin duplicar claves existentes:",
            "",
            "```bash",
            `mariadb-dump ${dataFlags} --host="HOST_NAME" --user="USER_NAME" "DATABASE_NAME" ${quotedDataTables} > appian-database-seed-data.sql`,
            "```",
            "",
            "`INSERT IGNORE` es apropiado para catálogos o datos semilla inmutables. Si una fila existente debe actualizarse, revisa el archivo y usa una clave estable con `ON DUPLICATE KEY UPDATE`.",
          ]
        : []),
      "",
      "## Idempotencia exigida",
      "",
      "- Tablas: `CREATE TABLE IF NOT EXISTS`; una tabla existente distinta requiere una migración `ALTER` con precondiciones.",
      "- Columnas e índices: `IF NOT EXISTS` cuando MariaDB lo permita.",
      "- Triggers, vistas y rutinas: `CREATE OR REPLACE` o `DROP IF EXISTS` seguido de `CREATE`.",
      "- Datos: `INSERT IGNORE` solo para semillas inmutables, o `ON DUPLICATE KEY UPDATE` para reconciliar valores.",
      "- Nunca uses `DROP TABLE` como atajo para conseguir repetibilidad en un despliegue con datos.",
      "",
      "## Límites",
      "",
      "- El ZIP de Appian no contiene las filas ni los triggers vivos de la base de datos.",
      "- Una relación de Record Type no demuestra que exista una FOREIGN KEY física.",
      "- Las rutinas pueden usar tablas mediante SQL dinámico; solo se asocian automáticamente los triggers porque declaran su tabla.",
    ].join("\n");
  }

  function generateDdl(objects, options = {}) {
    const dataMode = options.dataMode === "structure-data" ? "structure-data" : "structure";
    const requestedDataTables = Array.isArray(options.dataTables)
      ? new Set(options.dataTables.map((table) => normalize(typeof table === "string" ? table : table?.name || table?.key)))
      : null;
    const expected = expectedSchema(objects);
    const requested = Array.isArray(options.includeTables)
      ? new Set(options.includeTables.map(normalize))
      : null;
    const allTables = [...expected.values()];
    const sourceViews = allTables.filter(
      (table) => table.generatable === false && /VIEW/i.test(text(table.sourceType)) && table.name,
    );
    const skipped = [];
    const eligible = allTables.filter((table) => {
      if (requested && !requested.has(table.key)) return false;
      if (!table.generatable) {
        skipped.push({ table: table.name, reason: `fuente ${table.sourceType || "no tabular"}` });
        return false;
      }
      if (!table.fields.length) {
        skipped.push({ table: table.name, reason: "sin campos físicos interpretables" });
        return false;
      }
      return true;
    });
    const orderPlan = deploymentOrder(eligible, objects);
    const selected = orderPlan.tables;
    const selectedDataTables = selected.filter((table) =>
      requestedDataTables
        ? requestedDataTables.has(table.key) || requestedDataTables.has(normalize(table.name))
        : dataMode === "structure-data",
    );
    const effectiveDataMode = !selectedDataTables.length
      ? "structure"
      : selectedDataTables.length === selected.length ? "structure-data" : "mixed";
    const dataKeys = new Set(selectedDataTables.map((table) => table.key));
    const warnings = [];
    const scripts = selected.map((table, index) => ({
      name: `${String(index + 1).padStart(2, "0")}_create_${safeFileName(table.name)}.sql`,
      table: table.name,
      text: tableDdl(table, warnings),
    }));
    if (selected.some((table) => table.fields.some((field) => field.nullable == null && !field.primary)))
      warnings.push({
        table: "Todas las tablas",
        severity: "review",
        message: "El export de Record Types no confirma siempre la nulabilidad. Atlas usa NULL cuando no existe evidencia explícita.",
      });
    if (selected.length)
      warnings.push({
        table: "Todas las tablas",
        severity: "review",
        message: "Valores por defecto, índices de rendimiento y claves foráneas no se activan sin metadatos inequívocos; deben contrastarse con el esquema origen.",
      });
    selectedDataTables
      .filter((table) => !table.fields.some((field) => field.primary))
      .forEach((table) =>
        warnings.push({
          table: table.name,
          severity: "warning",
          message: "Se han solicitado datos, pero Atlas no ha confirmado una clave primaria. INSERT IGNORE solo evita duplicados cuando existe una clave única estable.",
        }),
      );
    if (orderPlan.cycles.length)
      warnings.push({
        table: orderPlan.cycles.join(", "),
        severity: "review",
        message: "Las relaciones forman un ciclo. Estas tablas quedan agrupadas al final y su orden debe confirmarse o sus claves foráneas aplicarse después de cargar los datos.",
      });
    const generatedAt = text(options.generatedAt || new Date().toISOString());
    const header = [
      "-- Atlas for Appian · DDL base para MariaDB",
      `-- Generado: ${generatedAt}`,
      "-- IDEMPOTENTE: puede repetirse sin recrear ni borrar tablas existentes.",
      "-- IMPORTANTE: IF NOT EXISTS no reconcilia diferencias; usa migraciones ALTER con precondiciones para evolucionar el esquema.",
      "-- Revisa este archivo en un entorno inferior antes de incorporarlo a un paquete Appian.",
      "-- Atlas no conoce el esquema actual del destino y no genera ALTER TABLE ni elimina datos.",
      "",
    ].join("\n");
    const sql = header + scripts.map((script) => script.text).join("\n");
    const review = [
      "# Revisión del DDL generado · Atlas for Appian",
      "",
      `- Tablas generadas: ${selected.length}`,
      `- Columnas: ${selected.reduce((total, table) => total + table.fields.length, 0)}`,
      `- Elementos por revisar: ${warnings.length}`,
      `- Tablas omitidas: ${skipped.length}`,
      `- Alcance solicitado: estructura de ${selected.length} tablas y datos de ${selectedDataTables.length} (los datos requieren extracción desde MariaDB)`,
      "- Idempotencia del DDL base: sí, mediante CREATE TABLE IF NOT EXISTS; no corrige drift existente",
      "",
      "## Antes del despliegue",
      "",
      "1. Compara el DDL con INFORMATION_SCHEMA del entorno destino; este es un script base, no una migración incremental.",
      "2. Confirma claves, nulabilidad, valores por defecto, índices y relaciones; cualquier ALTER debe incluir precondiciones repetibles.",
      "3. Ejecuta y prueba en un entorno inferior.",
      "4. Sube el SQL revisado al paquete desde DATABASE SCRIPTS y selecciona su Data Source.",
      "5. Deja que Appian cree el script-order.xml oficial durante el despliegue; no lo fabriques ni lo edites.",
      "",
      "## Revisiones",
      "",
      ...(warnings.length
        ? warnings.map((item) => `- **${item.table}${item.column ? `.${item.column}` : ""}**: ${item.message}`)
        : ["- Todos los tipos y claves incluidos proceden de metadatos explícitos del export."]),
      "",
      "## Omitidas",
      "",
      ...(skipped.length
        ? skipped.map((item) => `- **${item.table}**: ${item.reason}.`)
        : ["- Ninguna."]),
    ].join("\n");
    const inventorySql = inventorySqlFor(selected, effectiveDataMode, selectedDataTables);
    const exportPlan = exportPlanFor(selected, orderPlan.details, effectiveDataMode, warnings, selectedDataTables);
    const extractor = extractionScriptsFor(selected, sourceViews, effectiveDataMode, generatedAt, selectedDataTables);
    return {
      dialect: "MariaDB",
      dataMode: effectiveDataMode,
      dataTables: selectedDataTables.map((table) => table.name),
      generatedAt,
      sql,
      review,
      inventorySql,
      exportPlan,
      extractor,
      scripts,
      tables: selected.map((table) => ({
        name: table.name,
        key: table.key,
        sourceObjects: table.sourceObjects,
        sourceType: table.sourceType,
        confidence: table.confidence,
        fields: table.fields.length,
        primaryKeys: table.fields.filter((field) => field.primary).map((field) => field.column),
        inferredFields: table.fields.filter((field) => !field.expected?.explicit).length,
        dataMode: dataKeys.has(table.key) ? "structure-data" : "structure",
        ...orderPlan.details.get(table.key),
      })),
      warnings,
      skipped,
      summary: {
        tables: selected.length,
        columns: selected.reduce((total, table) => total + table.fields.length, 0),
        exactColumns: selected.reduce(
          (total, table) => total + table.fields.filter((field) => field.expected?.explicit).length,
          0,
        ),
        inferredColumns: selected.reduce(
          (total, table) => total + table.fields.filter((field) => !field.expected?.explicit).length,
          0,
        ),
        reviews: warnings.length,
        skipped: skipped.length,
        sourceViews: sourceViews.length,
        dataTables: selectedDataTables.length,
      },
    };
  }

  function removeDefiner(statement) {
    return text(statement).replace(
      /\bDEFINER\s*=\s*(?:`[^`]*`@`[^`]*`|'[^']*'@'[^']*'|[^\s]+)\s*/gi,
      "",
    );
  }

  function makeReplaceable(statement) {
    const source = removeDefiner(statement).trim();
    if (/^CREATE\s+OR\s+REPLACE\b/i.test(source)) return source;
    return source.replace(/^CREATE\s+/i, "CREATE OR REPLACE ");
  }

  function prepareDeployment(files, objects, options = {}) {
    const dataMode = options.dataMode === "structure-data" ? "structure-data" : "structure";
    const requestedDataTables = Array.isArray(options.dataTables)
      ? new Set(options.dataTables.map((table) => normalize(typeof table === "string" ? table : table?.name || table?.key)))
      : null;
    const allowedTables = Array.isArray(options.includeTables)
      ? new Set(options.includeTables.map(normalize))
      : null;
    const allowedObjects = Array.isArray(options.includeObjects)
      ? new Set(options.includeObjects.map(normalize))
      : null;
    const expected = [...expectedSchema(objects).values()].filter((table) => table.generatable !== false);
    const order = deploymentOrder(expected, objects);
    const orderByTable = new Map(order.tables.map((table, index) => [table.key, index]));
    const structure = [];
    const migrations = [];
    const viewsAndRoutines = [];
    const triggers = [];
    const data = [];
    const skipped = [];
    let sourceOrder = 0;
    (Array.isArray(files) ? files : []).forEach((file) => {
      const name = text(file?.name || "script.sql");
      splitStatements(file?.text).statements.forEach((entry) => {
        sourceOrder += 1;
        const original = entry.raw.trim();
        let statement = removeDefiner(original).trim();
        const context = { script: name, line: entry.line, sourceOrder };
        if (/^CREATE\s+(?:TEMPORARY\s+)?TABLE\b/i.test(statement)) {
          if (/^CREATE\s+TEMPORARY\s+TABLE\b/i.test(statement)) {
            skipped.push({ ...context, reason: "tabla temporal", statement: original.slice(0, 180) });
            return;
          }
          statement = statement
            .replace(/^CREATE\s+TABLE\s+(?!IF\s+NOT\s+EXISTS\b)/i, "CREATE TABLE IF NOT EXISTS ")
            .replace(/\sAUTO_INCREMENT\s*=\s*\d+\b/gi, "");
          const tableName = displayIdentifier(statement.match(/^CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?([^\s(]+)/i)?.[1]);
          if (allowedTables && !allowedTables.has(normalize(tableName))) {
            skipped.push({ ...context, reason: "tabla fuera de la selección Appian", table: tableName, statement: original.slice(0, 180) });
            return;
          }
          structure.push({ statement, table: tableName, order: orderByTable.get(normalize(tableName)) ?? 9999, ...context });
          return;
        }
        if (/^ALTER\s+TABLE\b/i.test(statement)) {
          const match = statement.match(/^ALTER\s+TABLE\s+([^\s]+)\s+([\s\S]+)$/i);
          const tableName = displayIdentifier(match?.[1]);
          if (allowedTables && !allowedTables.has(normalize(tableName))) {
            skipped.push({ ...context, reason: "tabla fuera de la selección Appian", table: tableName, statement: original.slice(0, 180) });
            return;
          }
          const command = text(match?.[2]);
          if (/^ADD\s+(?:COLUMN\s+)?(?!IF\s+NOT\s+EXISTS\b)(`[^`]+`|[A-Za-z_$][\w$]*)\s+/i.test(command))
            statement = statement.replace(
              /^(ALTER\s+TABLE\s+[^\s]+\s+ADD\s+(?:COLUMN\s+)?)(?!IF\s+NOT\s+EXISTS\b)/i,
              "$1IF NOT EXISTS ",
            );
          else if (/^ADD\s+(?:UNIQUE\s+)?(?:INDEX|KEY)\s+(?!IF\s+NOT\s+EXISTS\b)/i.test(command))
            statement = statement.replace(
              /^(ALTER\s+TABLE\s+[^\s]+\s+ADD\s+(?:UNIQUE\s+)?(?:INDEX|KEY)\s+)(?!IF\s+NOT\s+EXISTS\b)/i,
              "$1IF NOT EXISTS ",
            );
          else if (!/\bIF\s+(?:NOT\s+)?EXISTS\b/i.test(command)) {
            skipped.push({ ...context, reason: "ALTER sin precondición idempotente", table: tableName, statement: original.slice(0, 180) });
            return;
          }
          migrations.push({ statement, table: tableName, order: orderByTable.get(normalize(tableName)) ?? 9999, ...context });
          return;
        }
        if (/^CREATE\s+(?:UNIQUE\s+)?INDEX\b/i.test(statement)) {
          const indexTable = displayIdentifier(statement.match(/\bON\s+([^\s(]+)/i)?.[1]);
          if (allowedTables && indexTable && !allowedTables.has(normalize(indexTable))) {
            skipped.push({ ...context, reason: "índice de una tabla fuera de la selección Appian", table: indexTable, statement: original.slice(0, 180) });
            return;
          }
          statement = statement.replace(
            /^(CREATE\s+(?:UNIQUE\s+)?INDEX\s+)(?!IF\s+NOT\s+EXISTS\b)/i,
            "$1IF NOT EXISTS ",
          );
          migrations.push({ statement, table: "", order: 9999, ...context });
          return;
        }
        const databaseObject = databaseObjectFor(statement, context);
        if (databaseObject) {
          const associatedName = databaseObject.kind === "trigger"
            ? databaseObject.table
            : databaseObject.name;
          const allowed = databaseObject.kind === "trigger"
            ? !allowedTables || allowedTables.has(normalize(associatedName))
            : !allowedObjects || allowedObjects.has(normalize(associatedName));
          if (!allowed) {
            skipped.push({ ...context, reason: "objeto programable sin asociación confirmada con la selección Appian", object: databaseObject.name, statement: original.slice(0, 180) });
            return;
          }
          statement = makeReplaceable(statement);
          const entryValue = { statement, object: databaseObject.name, kind: databaseObject.kind, ...context };
          if (databaseObject.kind === "trigger") triggers.push(entryValue);
          else viewsAndRoutines.push(entryValue);
          return;
        }
        if (/^INSERT\s+(?:IGNORE\s+)?INTO\b/i.test(statement)) {
          const dataTable = displayIdentifier(statement.match(/^INSERT\s+(?:IGNORE\s+)?INTO\s+([^\s(]+)/i)?.[1]);
          if (allowedTables && !allowedTables.has(normalize(dataTable))) {
            skipped.push({ ...context, reason: "datos de una tabla fuera de la selección Appian", table: dataTable, statement: original.slice(0, 180) });
            return;
          }
          const includeTableData = requestedDataTables
            ? requestedDataTables.has(normalize(dataTable))
            : dataMode === "structure-data";
          if (!includeTableData) {
            skipped.push({ ...context, reason: `datos de ${dataTable || "la tabla"} excluidos por su alcance «solo estructura»`, table: dataTable, statement: original.slice(0, 180) });
            return;
          }
          statement = statement.replace(/^INSERT\s+INTO\b/i, "INSERT IGNORE INTO");
          data.push({ statement, ...context });
          return;
        }
        if (/^(?:DROP\s+(?:TABLE|VIEW|TRIGGER|PROCEDURE|FUNCTION|EVENT)|TRUNCATE|LOCK\s+TABLES|UNLOCK\s+TABLES|SET\s+|START\s+TRANSACTION|COMMIT|ROLLBACK)/i.test(statement)) {
          skipped.push({ ...context, reason: "envoltorio, operación destructiva o control de sesión omitido", statement: original.slice(0, 180) });
          return;
        }
        skipped.push({ ...context, reason: "sentencia no normalizada automáticamente", statement: original.slice(0, 180) });
      });
    });
    const byOrder = (left, right) => left.order - right.order || left.sourceOrder - right.sourceOrder;
    structure.sort(byOrder);
    migrations.sort(byOrder);
    const terminate = (statement) => `${text(statement).trim().replace(/;+\s*$/, "")};`;
    const programmable = (entry) => {
      const body = text(entry.statement).trim().replace(/;+\s*$/, "");
      return ["DELIMITER $$", `${body}$$`, "DELIMITER ;"].join("\n");
    };
    const generatedAt = text(options.generatedAt || new Date().toISOString());
    const lines = [
      "-- Atlas for Appian · SQL normalizado para despliegue MariaDB",
      `-- Generado: ${generatedAt}`,
      "-- Sin DEFINER. Operaciones destructivas y ALTER sin precondiciones se han omitido.",
      "-- Prueba el resultado en un entorno inferior y revisa el informe adjunto.",
      "",
      "-- 1. Tablas",
      ...structure.flatMap((entry) => [terminate(entry.statement), ""]),
      "-- 2. Migraciones e índices repetibles",
      ...migrations.flatMap((entry) => [terminate(entry.statement), ""]),
      "-- 3. Vistas, procedimientos, funciones y eventos",
      ...viewsAndRoutines.flatMap((entry) => [programmable(entry), ""]),
      "-- 4. Triggers asociados",
      ...triggers.flatMap((entry) => [programmable(entry), ""]),
      ...(requestedDataTables?.size || dataMode === "structure-data"
        ? ["-- 5. Datos semilla", ...data.flatMap((entry) => [terminate(entry.statement), ""])]
        : []),
    ];
    const sql = lines.join("\n");
    const validation = analyze([{ name: "atlas-normalized-deployment.sql", text: sql }], objects);
    const review = [
      "# Revisión del SQL normalizado",
      "",
      `- Tablas: ${structure.length}`,
      `- Migraciones e índices: ${migrations.length}`,
      `- Vistas y rutinas: ${viewsAndRoutines.length}`,
      `- Triggers: ${triggers.length}`,
      `- Bloques de datos: ${data.length}`,
      `- Sentencias omitidas: ${skipped.length}`,
      `- Problemas de idempotencia restantes: ${validation.summary.idempotencyIssues}`,
      "",
      "## Elementos omitidos",
      "",
      ...(skipped.length
        ? skipped.map((item) => `- **${item.script}:${item.line}** — ${item.reason}: \`${text(item.statement).replace(/`/g, "\\`")}\``)
        : ["- Ninguno."]),
      "",
      "## Límites",
      "",
      "- CREATE TABLE IF NOT EXISTS no actualiza una tabla existente diferente.",
      "- INSERT IGNORE exige claves únicas estables y puede ocultar diferencias de valores.",
      "- Los objetos programables deben probarse sin DEFINER en el entorno destino.",
    ].join("\n");
    return {
      sql,
      review,
      skipped,
      validation,
      summary: {
        tables: structure.length,
        migrations: migrations.length,
        programmableObjects: viewsAndRoutines.length + triggers.length,
        dataStatements: data.length,
        skipped: skipped.length,
        idempotencyIssues: validation.summary.idempotencyIssues,
      },
    };
  }

  function sqlFamily(type) {
    for (const [family, names] of Object.entries(TYPE_FAMILIES)) if (names.has(type.name)) return family;
    return "unknown";
  }

  function compareType(expected, actual) {
    const actualFamily = sqlFamily(actual);
    const expectedFamily = expected.family || sqlFamily(expected);
    if (expectedFamily === "unknown" || actualFamily === "unknown") return { level: "review", reason: "tipo no clasificado" };
    const compatible = expectedFamily === actualFamily || (expectedFamily === "boolean" && ["integer", "boolean"].includes(actualFamily)) || (expectedFamily === "time" && actualFamily === "datetime");
    if (!compatible) return { level: "error", reason: `${expectedFamily} no es compatible con ${actual.name}` };
    const expectedLength = Number(expected.length || expected.args?.[0] || 0);
    const actualLength = Number(actual.args?.[0] || 0);
    if (expectedFamily === "text" && expectedLength && actualLength && actualLength < expectedLength)
      return { level: "error", reason: `longitud ${actualLength}, esperada al menos ${expectedLength}` };
    return { level: expected.uncertain ? "review" : "ok", reason: expected.uncertain ? "mapeo Appian dependiente de configuración" : "compatible" };
  }

  function compareSchema(parsed, expected) {
    const findings = [];
    let matchedTables = 0;
    let matchedColumns = 0;
    for (const contract of expected.values()) {
      const table = parsed.tables.get(contract.key);
      if (!table) {
        findings.push(finding("review", "coverage", "Tabla no cubierta por los scripts", `${contract.name} es utilizada por ${contract.sourceObjects.join(", ")}, pero estos scripts no la crean ni modifican. Puede existir ya en el entorno.`, { table: contract.name, objects: contract.sourceObjects }));
        continue;
      }
      matchedTables += 1;
      for (const field of contract.fields) {
        const column = table.columns.get(field.key);
        if (!column) {
          if (table.created)
            findings.push(finding("error", "mapping", "Columna Appian ausente", `${contract.name}.${field.column} es requerida por ${field.sourceObject}, pero no aparece en el CREATE TABLE.`, { table: contract.name, column: field.column, object: field.sourceObject }));
          continue;
        }
        matchedColumns += 1;
        const compatibility = compareType(field.expected, column.type);
        if (compatibility.level !== "ok")
          findings.push(finding(compatibility.level, "mapping", compatibility.level === "error" ? "Tipo incompatible" : "Tipo por confirmar", `${contract.name}.${field.column}: ${field.appianType} frente a ${column.type.raw} (${compatibility.reason}).`, { table: contract.name, column: field.column, object: field.sourceObject, script: column.script, line: column.line }));
        if (field.nullable === true && column.nullable === false)
          findings.push(finding("warning", "mapping", "Nulabilidad más restrictiva en MariaDB", `${contract.name}.${field.column} admite nulo en Appian, pero el script declara NOT NULL.`, { table: contract.name, column: field.column, object: field.sourceObject }));
        if (field.primary && table.created && !column.primary && !table.primaryKey.some((name) => normalize(name) === field.key))
          findings.push(finding("error", "mapping", "Clave primaria no alineada", `${contract.name}.${field.column} parece identificador en Appian, pero no forma parte de la PRIMARY KEY del CREATE TABLE.`, { table: contract.name, column: field.column, object: field.sourceObject }));
        if (field.generated && table.created && !column.autoIncrement)
          findings.push(finding("error", "mapping", "Generación de identificador no alineada", `${contract.name}.${field.column} usa @GeneratedValue, pero el script no declara AUTO_INCREMENT.`, { table: contract.name, column: field.column, object: field.sourceObject }));
      }
      if (table.created) {
        for (const column of table.columns.values()) {
          if (!contract.fields.some((field) => field.key === column.key))
            findings.push(finding("review", "mapping", "Columna sin campo Appian asociado", `${table.name}.${column.name} aparece en el script, pero no se ha vinculado con los CDTs o Record Types del ZIP. Puede ser una columna técnica legítima.`, { table: table.name, column: column.name, script: column.script, line: column.line }));
        }
      }
    }
    for (const table of parsed.tables.values()) {
      if (!expected.has(table.key))
        findings.push(finding("review", "coverage", "Tabla sin objeto Appian asociado", `${table.name} aparece en los scripts, pero Atlas no ha encontrado un CDT o Record Type que la use.`, { table: table.name, scripts: [...table.scripts] }));
    }
    return { findings, matchedTables, matchedColumns };
  }

  function serializeTable(table) {
    return {
      name: table.name,
      key: table.key,
      created: table.created,
      columns: [...table.columns.values()],
      primaryKey: table.primaryKey,
      foreignKeys: table.foreignKeys,
      operations: table.operations,
      scripts: [...table.scripts],
    };
  }

  function analyze(files, objects) {
    const parsed = parseScripts(files);
    const expected = expectedSchema(objects);
    const physicalExpected = new Map(
      [...expected].filter(([, contract]) => contract.generatable !== false),
    );
    const compared = compareSchema(parsed, physicalExpected);
    const findings = [...parsed.findings, ...compared.findings];
    if (parsed.statementCount && !parsed.tables.size)
      findings.push(finding("review", "coverage", "Sin DDL de tablas reconstruible", "Los scripts contienen sentencias, pero no un CREATE TABLE o ALTER TABLE que permita contrastar columnas con Appian. Revisa manualmente las operaciones de datos, vistas, rutinas o índices."));
    const count = (severity) => findings.filter((item) => item.severity === severity).length;
    return {
      dialect: "MariaDB",
      scripts: parsed.scripts,
      tables: [...parsed.tables.values()].map(serializeTable),
      databaseObjects: parsed.databaseObjects,
      expectedTables: [...physicalExpected.values()],
      findings,
      summary: {
        scripts: parsed.scripts.length,
        statements: parsed.statementCount,
        tables: parsed.tables.size,
        columns: [...parsed.tables.values()].reduce((total, table) => total + table.columns.size, 0),
        expectedTables: physicalExpected.size,
        matchedTables: compared.matchedTables,
        matchedColumns: compared.matchedColumns,
        errors: count("error"),
        warnings: count("warning"),
        reviews: count("review"),
        idempotencyIssues: findings.filter((item) => item.category === "idempotency").length,
        triggers: parsed.databaseObjects.filter((item) => item.kind === "trigger").length,
        routines: parsed.databaseObjects.filter((item) => ["procedure", "function", "event"].includes(item.kind)).length,
        views: parsed.databaseObjects.filter((item) => item.kind === "view").length,
      },
    };
  }

  function toMarkdown(report) {
    const labels = { error: "ERROR", warning: "ADVERTENCIA", review: "REVISAR" };
    return [
      "# Atlas for Appian · Validación MariaDB",
      "",
      `- Scripts: ${report.summary.scripts}`,
      `- Sentencias: ${report.summary.statements}`,
      `- Tablas reconstruidas: ${report.summary.tables}`,
      `- Tablas Appian relacionadas: ${report.summary.matchedTables}/${report.summary.expectedTables}`,
      `- Errores: ${report.summary.errors}`,
      `- Advertencias: ${report.summary.warnings}`,
      `- Revisiones: ${report.summary.reviews}`,
      `- Problemas de idempotencia: ${report.summary.idempotencyIssues || 0}`,
      `- Triggers detectados: ${report.summary.triggers || 0}`,
      `- Rutinas o eventos detectados: ${report.summary.routines || 0}`,
      `- Vistas detectadas: ${report.summary.views || 0}`,
      "",
      "## Hallazgos",
      "",
      ...report.findings.flatMap((item) => [
        `### [${labels[item.severity] || item.severity}] ${item.title}`,
        item.message,
        ...(item.script ? [`- Script: ${item.script}${item.line ? `:${item.line}` : ""}`] : []),
        ...(item.table ? [`- Tabla: ${item.table}${item.column ? `.${item.column}` : ""}`] : []),
        "",
      ]),
      "## Triggers, rutinas, eventos y vistas",
      "",
      ...(report.databaseObjects?.length
        ? report.databaseObjects.flatMap((item) => [
            `### ${item.kind === "trigger" ? "Trigger" : item.kind === "view" ? "Vista" : item.kind === "event" ? "Evento" : "Rutina"}: ${item.name}`,
            ...(item.table ? [`- Tabla: ${item.table}`] : []),
            ...(item.timing || item.event ? [`- Ejecución: ${[item.timing, item.event].filter(Boolean).join(" ")}`] : []),
            `- Origen: ${item.script}${item.line ? `:${item.line}` : ""}`,
            "",
          ])
        : [
            "No aparecen objetos programables en los scripts importados. Esto no demuestra que no existan en la base de datos: ejecuta el inventario de INFORMATION_SCHEMA o importa un dump que incluya triggers, rutinas, eventos y vistas.",
            "",
          ]),
      "## Alcance",
      "",
      "Validación estática. No ejecuta SQL ni consulta el esquema real del entorno destino. Atlas solo confirma triggers, rutinas, eventos y vistas presentes en los scripts importados; el resto debe inventariarse en MariaDB/Appian Cloud.",
    ].join("\n");
  }

  return Object.freeze({ analyze, compareType, expectedSchema, generateDdl, parseScripts, prepareDeployment, toMarkdown });
});
