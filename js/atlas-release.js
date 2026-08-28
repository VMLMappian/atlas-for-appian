/* Atlas for Appian · preparación determinista de despliegues. */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.AppianAtlasRelease = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  function text(value) {
    return String(value == null ? "" : value);
  }

  function array(value) {
    return Array.isArray(value) ? value : [];
  }

  function build({ objects, packageInfo, dependency, inspection, testRun, resilience, environment, database } = {}) {
    const allObjects = array(objects);
    const info = packageInfo || {};
    const missing = array(dependency?.missing);
    const external = array(dependency?.external);
    const plugins = array(info.plugins);
    const databaseScripts = [
      ...new Set([
        ...array(info.databaseScripts),
        ...array(database?.scripts).map((script) => text(script?.name || script)).filter(Boolean),
      ]),
    ];
    const customizationFiles = array(info.customizationFiles);
    const environmentCandidates = Number(environment?.summary?.candidates) || 0;
    const explicitEnvironment = Number(environment?.summary?.explicit) || 0;
    const processReports = array(resilience);
    const exposedProcesses = processReports.filter(
      (entry) => entry.report?.stats?.unprotectedBoundaries > 0,
    );
    const riskKinds = new Set([
      "ai",
      "integration",
      "subprocess",
      "record-write",
      "document",
      "notification",
    ]);
    const exposedNodes = exposedProcesses.flatMap((entry) =>
      array(entry.report?.nodes).filter(
        (node) => riskKinds.has(node.kind) && node.protected === false,
      ),
    );
    const kindLabels = {
      ai: "nodos de IA",
      integration: "integraciones",
      subprocess: "llamadas a subprocesos",
      "record-write": "escrituras de datos",
      document: "operaciones con documentos",
      notification: "comunicaciones",
    };
    const exposedBreakdown = Object.entries(
      exposedNodes.reduce((counts, node) => {
        counts[node.kind] = (counts[node.kind] || 0) + 1;
        return counts;
      }, {}),
    ).map(([kind, count]) => `${count} ${kindLabels[kind] || kind}`);
    const actions = [];
    const add = (
      id,
      status,
      area,
      title,
      detail,
      evidence = [],
      action = "",
      help = null,
    ) =>
      actions.push({
        id,
        status,
        area,
        title,
        detail,
        evidence: array(evidence),
        action,
        help,
      });

    add(
      "package-descriptor",
      info.hasApplicationDescriptor === false ? "review" : "ready",
      "Paquete",
      info.hasApplicationDescriptor === false
        ? "Descriptor de aplicación no confirmado"
        : "Estructura de paquete reconocida",
      info.hasApplicationDescriptor === false
        ? "No se ha encontrado app.xml en el ZIP. Confirma que sea una exportación completa de Appian."
        : `${allObjects.length} objetos y ${info.definitionFiles || 0} definiciones detectadas.`,
      [],
      info.hasApplicationDescriptor === false ? "Exportar de nuevo la aplicación completa desde Appian Designer." : "",
    );

    add(
      "precedents",
      missing.length ? "review" : "ready",
      "Dependencias",
      missing.length
        ? `${missing.length} referencias no resueltas automáticamente`
        : "Precedentes locales resueltos",
      missing.length
        ? "Atlas no ha podido vincularlas con un objeto del ZIP ni con una aplicación compartida. Esta inferencia local no demuestra que falten en el entorno."
        : external.length
          ? `${external.length} referencias están clasificadas como dependencias de aplicaciones compartidas.`
          : "No se observan referencias locales sin resolver.",
      missing.slice(0, 20).map((item) => item.name),
      missing.length
        ? "Revisar el objeto de origen y confirmar el precedente mediante Inspect Package antes de tratarlo como ausente."
        : "",
    );

    const inspectionErrors = Number(inspection?.summary?.totalErrors || 0);
    const inspectionWarnings = Number(inspection?.summary?.totalWarnings || 0);
    add(
      "inspection",
      !inspection ? "review" : inspectionErrors ? "blocking" : "ready",
      "Validación oficial",
      !inspection
        ? "Inspect Package pendiente"
        : inspectionErrors
          ? `Inspect Package contiene ${inspectionErrors} errores`
          : "Inspect Package sin errores",
      !inspection
        ? "Atlas no puede validar permisos ni precedentes del entorno por sí solo."
        : `${inspectionErrors} errores y ${inspectionWarnings} advertencias importadas.`,
      [],
      !inspection ? "Ejecutar Inspect Package e importar aquí su JSON." : inspectionErrors ? "Resolver los errores oficiales y volver a inspeccionar." : "",
    );

    const failedTests = Number(testRun?.summary?.failed || 0) + Number(testRun?.summary?.errors || 0);
    add(
      "tests",
      !testRun ? "review" : failedTests ? "blocking" : "ready",
      "Pruebas",
      !testRun
        ? "Ejecución de pruebas pendiente"
        : failedTests
          ? `${failedTests} pruebas fallidas o con error`
          : "Pruebas importadas sin fallos",
      !testRun
        ? "No se ha adjuntado un TestRunResult de Expression Rules."
        : `${testRun.summary?.passed || 0}/${testRun.summary?.tests || 0} pruebas superadas.`,
      [],
      !testRun ? "Ejecutar las pruebas de las reglas afectadas e importar TestRunResult." : failedTests ? "Corregir los casos fallidos antes de promover el paquete." : "",
    );

    add(
      "environment",
      environmentCandidates && (!customizationFiles.length || explicitEnvironment) ? "review" : "ready",
      "Entorno",
      customizationFiles.length
        ? `${customizationFiles.length} archivo(s) de personalización detectado(s)`
        : environmentCandidates
          ? "Configuración por entorno pendiente de confirmar"
          : "Sin configuración ambiental evidente",
      customizationFiles.length
        ? customizationFiles.join(", ")
        : `${environmentCandidates} candidatos relevantes; ${explicitEnvironment} están marcados por Appian como específicos del entorno.`,
      customizationFiles,
      environmentCandidates && (!customizationFiles.length || explicitEnvironment)
        ? "Abrir Configuración por entorno, completar el ICF seguro y comprobar cada valor marcado en el destino."
        : "",
    );

    add(
      "plugins",
      plugins.length ? "review" : "ready",
      "Plugins",
      plugins.length ? `${plugins.length} plugins requieren validación en destino` : "Sin plugins declarados",
      plugins.length ? "Appian no valida la instalación del plugin como parte de Inspect Package." : "No se ha encontrado plugins.txt con entradas.",
      plugins,
      plugins.length ? "Confirmar versión, compatibilidad e instalación de cada plugin en el entorno destino." : "",
    );

    add(
      "database",
      !database
        ? "review"
        : Number(database.summary?.errors || 0)
          ? "blocking"
          : Number(database.summary?.warnings || 0) + Number(database.summary?.reviews || 0)
            ? "review"
            : "ready",
      "Base de datos",
      !database
        ? "Scripts de base de datos pendientes de aportar"
        : Number(database.summary?.errors || 0)
          ? `${database.summary.errors} errores en scripts o mapeos`
          : Number(database.summary?.idempotencyIssues || 0)
            ? `${database.summary.idempotencyIssues} operaciones no idempotentes por corregir`
          : Number(database.summary?.warnings || 0) + Number(database.summary?.reviews || 0)
            ? "Scripts analizados con revisiones pendientes"
            : "Scripts compatibles con el contrato Appian analizado",
      !database
        ? "El ZIP de objetos no contiene SQL/DDL: Appian los gestiona y exporta por separado. Adjunta los scripts para contrastarlos con CDTs y Record Types."
        : `${database.summary?.scripts || databaseScripts.length} scripts · ${database.summary?.statements || 0} sentencias · ${database.summary?.matchedTables || 0}/${database.summary?.expectedTables || 0} tablas Appian relacionadas · ${database.summary?.idempotencyIssues || 0} problemas de idempotencia · validación estática MariaDB.`,
      database
        ? array(database.findings).slice(0, 20).map((item) =>
            `${text(item.severity).toUpperCase()}: ${text(item.title)}${item.table ? ` · ${item.table}${item.column ? `.${item.column}` : ""}` : ""}`,
          )
        : [],
      !database
        ? "Abrir el validador, añadir .sql, .ddl o el ZIP de Database Scripts y revisar sus hallazgos."
        : Number(database.summary?.errors || 0)
          ? "Corregir los errores antes del despliegue y volver a analizar."
          : Number(database.summary?.idempotencyIssues || 0)
            ? "Hacer repetibles los CREATE, ALTER, objetos programables e inserciones señalados y volver a analizar."
          : Number(database.summary?.warnings || 0) + Number(database.summary?.reviews || 0)
            ? "Resolver o confirmar cada revisión y validar finalmente en un entorno MariaDB controlado."
            : "Confirmar data source, orden, backup y rollback; Atlas no ejecuta el SQL ni consulta el entorno destino.",
    );

    add(
      "shared-apps",
      external.length ? "review" : "ready",
      "Aplicaciones compartidas",
      external.length ? `${external.length} dependencias externas probables` : "Sin aplicaciones compartidas inferidas",
      external.length
        ? "Comprueba que sus versiones compatibles estén desplegadas antes que esta aplicación."
        : "El ZIP no contiene señales claras de dependencias compartidas.",
      [...new Set(external.map((item) => item.owner).filter(Boolean))],
      external.length ? "Confirmar aplicación propietaria, versión mínima y orden de despliegue." : "",
    );

    add(
      "process-resilience",
      exposedProcesses.length ? "review" : "ready",
      "Procesos",
      exposedProcesses.length
        ? `${exposedProcesses.length} procesos con recuperación no verificable automáticamente`
        : "Sin huecos estructurales críticos en procesos",
      exposedProcesses.length
        ? `Atlas ha encontrado ${exposedNodes.length || "varias"} operaciones que pueden depender de otro componente, pero no puede demostrar desde el XML cómo se recuperan ante un fallo. Es una recomendación de pruebas, no un error de despliegue.`
        : "El análisis estático no reemplaza las pruebas de fallos reales.",
      exposedProcesses.slice(0, 20).map((entry) => entry.object.name),
      exposedProcesses.length ? "Confirmar en una muestra representativa timeout, error funcional, permisos y recuperación." : "",
      exposedProcesses.length
        ? {
            title: "Cómo interpretar esta recomendación",
            intro:
              "Atlas la muestra cuando una operación de IA, integración, subproceso, documento, datos o comunicación no tiene un flujo de excepción, timeout o comprobación de resultado que pueda reconocer cerca del nodo.",
            breakdown: exposedBreakdown,
            causes: [
              "La operación no tiene una salida de excepción o un timeout configurado en el Process Model.",
              "El resultado no se comprueba mediante una decisión en los pasos inmediatamente posteriores.",
              "La recuperación puede estar dentro del subproceso, en otra aplicación o en un mecanismo central de monitorización que Atlas no puede ver.",
              "La llamada puede ser asíncrona o no necesitar recuperación local; en ese caso la señal puede aceptarse como observación.",
            ],
            note:
              "No significa que todos los procesos estén mal ni que vayan a fallar. Sirve para localizar dónde conviene documentar o probar el comportamiento ante errores.",
          }
        : null,
    );

    const summary = {
      blocking: actions.filter((item) => item.status === "blocking").length,
      review: actions.filter((item) => item.status === "review").length,
      ready: actions.filter((item) => item.status === "ready").length,
      total: actions.length,
    };
    const status = summary.blocking ? "blocked" : summary.review ? "review" : "ready";
    return {
      status,
      summary,
      actions,
      manifest: {
        objects: allObjects.length,
        definitions: Number(info.definitionFiles || 0),
        plugins,
        customizationFiles,
        databaseScripts,
        databaseAnalysis: database?.summary || null,
        externalApplications: [...new Set(external.map((item) => item.owner).filter(Boolean))],
      },
    };
  }

  function toMarkdown(model, packageName) {
    const labels = { blocking: "BLOQUEO", review: "REVISAR", ready: "LISTO" };
    return [
      "# Atlas for Appian · Preparación del despliegue",
      "",
      `- Paquete: ${text(packageName) || "No informado"}`,
      `- Estado: ${model.status}`,
      `- Bloqueos: ${model.summary.blocking}`,
      `- Revisiones: ${model.summary.review}`,
      "",
      "## Plan de acciones",
      "",
      ...model.actions.flatMap((item) => [
        `### [${labels[item.status]}] ${item.title}`,
        `- Área: ${item.area}`,
        `- Situación: ${item.detail}`,
        ...(item.action ? [`- Acción: ${item.action}`] : []),
        ...(item.evidence.length ? [`- Evidencia: ${item.evidence.join(", ")}`] : []),
        "",
      ]),
    ].join("\n");
  }

  return Object.freeze({ build, toMarkdown });
});
