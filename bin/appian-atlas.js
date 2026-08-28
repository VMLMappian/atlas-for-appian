#!/usr/bin/env node
"use strict";

const fs = require("fs");
const path = require("path");
const ZipReader = require("../js/zip-reader.js");
const AtlasModel = require("../js/atlas-model.js");
const AtlasPackage = require("../js/atlas-package.js");
const AtlasProcessResilience = require("../js/atlas-process-resilience.js");
const AtlasInspection = require("../js/atlas-inspection.js");
const AtlasAssurance = require("../js/atlas-assurance.js");
const AtlasTestPlanner = require("../js/atlas-test-planner.js");
const AtlasDependencies = require("../js/atlas-dependencies.js");
const AtlasImpact = require("../js/atlas-impact.js");
const AtlasFindings = require("../js/atlas-findings.js");
const AtlasDiff = require("../js/atlas-diff.js");
const AtlasRecords = require("../js/atlas-records.js");

const VERSION = "1.0.0";

function usage() {
  return `Atlas for Appian CLI ${VERSION}

Uso:
  atlas-for-appian analyze <paquete.zip> [opciones]
  atlas-for-appian compare <base.zip> <nuevo.zip> [opciones]
  atlas-for-appian records <paquete.zip> [opciones]

Opciones comunes:
  --format json|markdown|sarif Formato de salida (por defecto: json)
  --output <archivo>           Guarda el informe; sin esta opción usa stdout

Analyze:
  --inspection <resultado.json>  Respuesta de GET /inspections/{uuid}
  --tests <test-run.json>         TestRunResult de Expression Rules
  --target-version <versión>      Prepara revisiones de migración (p. ej. 26.3)
  --fail-on none|error|warning    Código 2 si se alcanza el umbral (error)

Compare:
  --fail-on none|breaking|high|any  Código 2 según impacto (breaking)

Ejemplos:
  atlas-for-appian analyze app.zip --inspection inspect.json --tests tests.json --output atlas-report.json
  atlas-for-appian compare release-1.zip release-2.zip --fail-on high --format markdown

El alias histórico appian-atlas continúa disponible por compatibilidad.
`;
}

function parseArguments(argv) {
  const values = [];
  const options = {};
  for (let index = 0; index < argv.length; index += 1) {
    const value = argv[index];
    if (!value.startsWith("--")) {
      values.push(value);
      continue;
    }
    const [rawKey, inlineValue] = value.slice(2).split(/=(.*)/s, 2);
    if (inlineValue !== undefined) options[rawKey] = inlineValue;
    else if (argv[index + 1] && !argv[index + 1].startsWith("--"))
      options[rawKey] = argv[++index];
    else options[rawKey] = true;
  }
  return { values, options };
}

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(path.resolve(filePath), "utf8"));
}

async function readPackage(filePath) {
  const absolute = path.resolve(filePath);
  const stat = fs.statSync(absolute);
  if (stat.size > 100 * 1024 * 1024)
    throw new Error(`El paquete ${path.basename(filePath)} supera 100 MB.`);
  return AtlasPackage.parse(fs.readFileSync(absolute), {
    zipApi: ZipReader,
    modelApi: AtlasModel,
    fileName: path.basename(filePath),
  });
}

function compactObject(object) {
  return {
    id: object.id,
    uuid: object.uuid,
    type: object.type,
    name: object.name,
    path: object.path,
    description: object.description,
    confidence: object.analysis?.confidence || "low",
    completeness: object.analysis?.completeness || 0,
    references: (object.references || []).map((reference) => ({
      kind: reference.kind,
      target: reference.targetName || reference.raw,
      field: reference.fieldName || "",
      resolved: reference.resolved,
      confidence: reference.confidence,
      sourcePath: reference.sourcePath,
      line: reference.locator?.line || null,
    })),
  };
}

function staticControlFindings(assurance, objects) {
  const byId = new Map(objects.map((object) => [object.id, object]));
  return assurance.controls
    .filter((control) => control.automaticStatus === "failed")
    .flatMap((control) => {
      const evidence = control.evidence.length ? control.evidence : [null];
      return evidence.map((item) => ({
        ruleId: `ci-${control.id}`,
        category: control.area,
        severity:
          control.id === "security-hardcoded-secrets" ||
          control.id === "testing-expression-run"
            ? "error"
            : "warning",
        title: control.title,
        message: `${control.description} ${control.guidance}`,
        object: item?.objectId ? byId.get(item.objectId) : null,
        confidence: item ? "high" : "medium",
        evidence: item
          ? {
              sourcePath: item.sourcePath,
              line: item.line,
              excerpt: item.excerpt,
              confidence: "high",
            }
          : null,
      }));
    });
}

function serializeFinding(finding) {
  return {
    id: finding.id,
    ruleId: finding.ruleId,
    source: finding.sources,
    official: finding.official,
    severity: finding.severity,
    category: finding.category,
    title: finding.title,
    message: finding.message,
    confidence: finding.confidence,
    object: finding.objectName || null,
    objectId: finding.objectId || null,
    evidence: finding.evidence,
    impact: finding.impact,
    status: finding.status,
  };
}

function analyzeMarkdown(report) {
  return [
    "# Atlas for Appian · Informe CI",
    "",
    `- Paquete: ${report.package.fileName}`,
    `- Objetos: ${report.summary.objects}`,
    `- Referencias: ${report.summary.references}`,
    `- Referencias no resueltas: ${report.summary.unresolvedReferences}`,
    `- Errores: ${report.summary.errors}`,
    `- Advertencias: ${report.summary.warnings}`,
    "",
    "## Hallazgos",
    ...(report.findings.length
      ? report.findings.flatMap((finding) => [
          `### [${finding.severity}] ${finding.title}`,
          `- Categoría: ${finding.category}`,
          `- Objeto: ${finding.object || "Paquete"}`,
          `- Confianza: ${finding.confidence}`,
          `- Evidencia: ${finding.evidence?.sourcePath || "Sin ruta"}${finding.evidence?.line ? `:${finding.evidence.line}` : ""}`,
          `- Detalle: ${finding.message}`,
          "",
        ])
      : ["- Sin hallazgos.", ""]),
    "## Controles",
    ...report.assurance.controls.map(
      (control) =>
        `- [${control.status}] ${control.area}: ${control.title} (${control.evidence.length} evidencias)`,
    ),
    "",
    "## Preparación técnica",
    `- Configuraciones ambientales candidatas: ${report.impact.environment.candidates}`,
    `- Candidatos probables sin uso interno: ${report.impact.unused.likely}`,
    `- Contratos Web API/integración: ${report.impact.contracts.total}`,
    `- Revisiones de migración: ${report.impact.migration.total}`,
  ].join("\n");
}

async function analyze(packagePath, options) {
  const model = await readPackage(packagePath);
  const inspection = options.inspection
    ? AtlasInspection.parse(readJson(options.inspection), model.objects)
    : null;
  const testRun = options.tests
    ? AtlasAssurance.parseTestRun(readJson(options.tests), model.objects)
    : null;
  const testPlan = AtlasTestPlanner.build(model.objects, testRun);
  const dependency = AtlasDependencies.analyze(model.objects);
  const environment = AtlasImpact.environment(model.objects, model.packageInfo);
  const unused = AtlasImpact.unused(model.objects, dependency);
  const contracts = AtlasImpact.apiContracts(model.objects);
  const migration = options["target-version"]
    ? AtlasImpact.migration(model.objects, options["target-version"])
    : [];
  const assurance = AtlasAssurance.build({
    objects: model.objects,
    inspection,
    testRun,
    decisions: {},
    testPlan,
  });
  const findings = AtlasFindings.buildFindings({
    audit: [
      ...staticControlFindings(assurance, model.objects),
      ...model.objects
        .filter((object) => object.type === "process")
        .flatMap((object) => AtlasProcessResilience.findings(object)),
      ...AtlasTestPlanner.findings(testPlan, model.objects),
      ...AtlasImpact.environmentFindings(model.objects, model.packageInfo),
    ],
    inspection: inspection?.findings || [],
    assurance: testRun?.findings || [],
    objects: model.objects,
    decisions: {},
  });
  const report = {
    schemaVersion: "1.0.0",
    command: "analyze",
    generatedAt: new Date().toISOString(),
    package: model.package,
    summary: {
      objects: model.summary.objects,
      references: model.summary.references,
      resolvedReferences: model.summary.resolvedReferences,
      unresolvedReferences: model.unresolvedReferences.length,
      findings: findings.length,
      errors: findings.filter((finding) => finding.severity === "error").length,
      warnings: findings.filter((finding) => finding.severity === "warning").length,
      controlsFailed: assurance.summary.failed,
      controlsPending: assurance.summary.pending,
    },
    objects: model.objects.map(compactObject),
    findings: findings.map(serializeFinding),
    assurance: {
      summary: assurance.summary,
      testPlan: testPlan.summary,
      controls: assurance.controls.map((control) => ({
        id: control.id,
        area: control.area,
        title: control.title,
        status: control.status,
        automaticStatus: control.automaticStatus,
        confidence: control.confidence,
        guidance: control.guidance,
        evidence: control.evidence,
      })),
    },
    inspection: inspection
      ? { status: inspection.status, summary: inspection.summary }
      : null,
    testRun: testRun
      ? { status: testRun.status, summary: testRun.summary }
      : null,
    impact: {
      environment: environment.summary,
      unused: {
        total: unused.length,
        likely: unused.filter((item) => item.classification === "Probablemente sin uso").length,
      },
      contracts: { total: contracts.length },
      migration: {
        target: options["target-version"] || null,
        total: migration.length,
        blockers: migration.filter((item) => item.status === "blocker").length,
      },
    },
  };
  const threshold = textOption(options["fail-on"] || "error");
  if (!["none", "error", "warning"].includes(threshold))
    throw new Error("--fail-on debe ser none, error o warning.");
  const failed =
    threshold === "error"
      ? report.summary.errors > 0
      : threshold === "warning"
        ? report.summary.errors + report.summary.warnings > 0
        : false;
  return { report, markdown: analyzeMarkdown(report), failed };
}

function compareMarkdown(report) {
  return [
    "# Atlas for Appian · Comparación semántica",
    "",
    `- Base: ${report.base.fileName}`,
    `- Nueva: ${report.next.fileName}`,
    `- Objetos con cambios: ${report.summary.changed}`,
    `- Cambios incompatibles: ${report.summary.breaking}`,
    `- Riesgo crítico: ${report.summary.critical}`,
    `- Riesgo alto: ${report.summary.high}`,
    "",
    ...report.changes.flatMap((entry) => [
      `## ${entry.name}`,
      `- Estado: ${entry.status}`,
      `- Riesgo: ${entry.risk.level}${entry.risk.breaking ? " · incompatible" : ""}`,
      `- Consumidores directos: ${entry.impact.direct.join(", ") || "ninguno"}`,
      `- Consumidores indirectos: ${entry.impact.transitive.join(", ") || "ninguno"}`,
      ...entry.changes.flatMap((change) =>
        change.detail.map((detail) => `- ${change.label}: ${detail}`),
      ),
      "",
    ]),
  ].join("\n");
}

async function compare(basePath, nextPath, options) {
  const base = await readPackage(basePath);
  const next = await readPackage(nextPath);
  const comparison = AtlasDiff.compare(base.objects, next.objects);
  const report = {
    schemaVersion: "1.0.0",
    command: "compare",
    generatedAt: new Date().toISOString(),
    base: base.package,
    next: next.package,
    summary: comparison.summary,
    changes: comparison.entries
      .filter((entry) => entry.status !== "unchanged")
      .map((entry) => ({
        key: entry.key,
        status: entry.status,
        name: entry.name,
        type: (entry.after || entry.before)?.type,
        path: (entry.after || entry.before)?.path,
        changes: entry.changes,
        impact: entry.impact,
        risk: entry.risk,
      })),
  };
  const threshold = textOption(options["fail-on"] || "breaking");
  if (!["none", "breaking", "high", "any"].includes(threshold))
    throw new Error("--fail-on debe ser none, breaking, high o any.");
  const failed =
    threshold === "breaking"
      ? report.summary.breaking > 0
      : threshold === "high"
        ? report.summary.critical + report.summary.high > 0
        : threshold === "any"
          ? report.summary.changed > 0
          : false;
  return { report, markdown: compareMarkdown(report), failed };
}

function recordsMarkdown(report) {
  return [
    "# Atlas for Appian · Diccionario de Record Types",
    "",
    `- Record Types: ${report.summary.records}`,
    `- Campos: ${report.summary.fields}`,
    `- Relaciones: ${report.summary.relationships}`,
    "",
    ...report.records.flatMap((record) => [
      `## ${record.name}`,
      "",
      record.description || "Sin descripción.",
      "",
      `Fuente: ${record.source.type} · ${record.source.name}`,
      "",
      "| Campo | Tipo | Clasificación | Consumidores |",
      "|---|---|---|---|",
      ...record.fields.map(
        (field) =>
          `| ${field.readableReference} | ${field.type} | ${field.roles.join(", ")} | ${field.consumers.map((consumer) => consumer.name).join(", ") || "—"} |`,
      ),
      "",
    ]),
  ].join("\n");
}

function sarifFor(report) {
  const findings =
    report.command === "analyze"
      ? report.findings.map((finding) => ({
          ruleId: finding.ruleId || finding.id,
          title: finding.title,
          message: finding.message,
          level:
            finding.severity === "error"
              ? "error"
              : finding.severity === "warning"
                ? "warning"
                : "note",
          path: finding.evidence?.sourcePath,
          line: finding.evidence?.line,
          properties: {
            category: finding.category,
            confidence: finding.confidence,
            object: finding.object,
            official: finding.official,
          },
        }))
      : report.command === "compare"
        ? report.changes.map((change) => ({
            ruleId: `semantic-${change.status}`,
            title: `Cambio semántico: ${change.status}`,
            message: `${change.name}: ${change.changes.flatMap((item) => item.detail).join("; ") || change.status}`,
            level:
              change.risk.breaking || /critical|high/.test(change.risk.level)
                ? "error"
                : change.risk.level === "medium"
                  ? "warning"
                  : "note",
            path: change.path,
            line: 1,
            properties: {
              risk: change.risk.level,
              breaking: change.risk.breaking,
              directConsumers: change.impact.direct,
              transitiveConsumers: change.impact.transitive,
            },
          }))
        : [];
  const rules = [
    ...new Map(
      findings.map((finding) => [
        finding.ruleId,
        {
          id: finding.ruleId,
          shortDescription: { text: finding.title },
          help: { text: finding.message, markdown: finding.message },
        },
      ]),
    ).values(),
  ];
  return {
    version: "2.1.0",
    $schema:
      "https://json.schemastore.org/sarif-2.1.0.json",
    runs: [
      {
        tool: {
          driver: {
            name: "Atlas for Appian",
            version: VERSION,
            informationUri: "https://docs.appian.com/",
            rules,
          },
        },
        results: findings.map((finding) => ({
          ruleId: finding.ruleId,
          level: finding.level,
          message: { text: finding.message },
          locations: finding.path
            ? [
                {
                  physicalLocation: {
                    artifactLocation: {
                      uri: String(finding.path).replace(/\\/g, "/"),
                    },
                    region: { startLine: Math.max(1, Number(finding.line) || 1) },
                  },
                },
              ]
            : [],
          properties: finding.properties,
        })),
      },
    ],
  };
}

async function records(packagePath) {
  const model = await readPackage(packagePath);
  const workbench = AtlasRecords.build(model.objects);
  const report = {
    schemaVersion: "1.0.0",
    command: "records",
    generatedAt: new Date().toISOString(),
    package: model.package,
    summary: workbench.summary,
    records: workbench.records,
  };
  return { report, markdown: recordsMarkdown(report), failed: false };
}

function textOption(value) {
  return String(value).trim().toLowerCase();
}

function writeResult(result, options) {
  const format = textOption(options.format || "json");
  if (!["json", "markdown", "sarif"].includes(format))
    throw new Error("--format debe ser json, markdown o sarif.");
  const content =
    format === "markdown"
      ? result.markdown
      : JSON.stringify(
          format === "sarif" ? sarifFor(result.report) : result.report,
          null,
          2,
        );
  if (options.output) {
    const target = path.resolve(options.output);
    fs.writeFileSync(target, content + "\n", "utf8");
    process.stderr.write(`Informe guardado en ${target}\n`);
  } else process.stdout.write(content + "\n");
}

async function main() {
  const { values, options } = parseArguments(process.argv.slice(2));
  const command = values.shift();
  if (options.version || command === "version") {
    process.stdout.write(VERSION + "\n");
    return;
  }
  if (!command || options.help || command === "help") {
    process.stdout.write(usage());
    return;
  }
  let result;
  if (command === "analyze" || command === "validate") {
    if (values.length !== 1) throw new Error("analyze requiere un paquete ZIP.");
    result = await analyze(values[0], options);
  } else if (command === "compare") {
    if (values.length !== 2)
      throw new Error("compare requiere los paquetes base y nuevo.");
    result = await compare(values[0], values[1], options);
  } else if (command === "records") {
    if (values.length !== 1) throw new Error("records requiere un paquete ZIP.");
    result = await records(values[0], options);
  } else throw new Error(`Comando desconocido: ${command}`);
  writeResult(result, options);
  if (result.failed) process.exitCode = 2;
}

main().catch((error) => {
  process.stderr.write(`Atlas for Appian: ${error.message}\n`);
  process.exitCode = 1;
});
