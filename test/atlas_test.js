const assert = require("assert");
const fs = require("fs");
const path = require("path");
const AppianZip = require("../js/zip.js");

const root = path.join(__dirname, "..");
const html = fs.readFileSync(
  path.join(root, "appian-architecture.html"),
  "utf8",
);
const releaseSource = fs.readFileSync(
  path.join(root, "js", "atlas-release.js"),
  "utf8",
);

function test(name, fn) {
  return Promise.resolve()
    .then(fn)
    .then(() => console.log(`✓ ${name}`));
}

async function main() {
  await test("Atlas no carga scripts ni fuentes de terceros", () => {
    assert(!/cdn\.jsdelivr|fonts\.googleapis|fonts\.gstatic/.test(html));
    assert(html.includes('src="js/zip-reader.js"'));
    assert(html.includes('src="js/atlas-package.js"'));
    assert(html.includes('src="js/atlas-object-insights.js"'));
    assert(html.includes('src="js/atlas-dependencies.js"'));
    assert(html.includes('src="js/atlas-model.js"'));
    assert(html.includes('src="js/atlas-inspection.js"'));
    assert(html.includes('src="js/atlas-findings.js"'));
    assert(html.includes('src="js/atlas-diff.js"'));
    assert(html.includes('src="js/atlas-records.js"'));
    assert(html.includes('src="js/atlas-assurance.js"'));
    assert(html.includes('src="js/atlas-database.js"'));
    assert(fs.existsSync(path.join(root, "bin", "appian-atlas.js")));
    assert(fs.existsSync(path.join(root, "package.json")));
    assert(html.includes('src="js/docs-studio.js?v=2"'));
    assert(html.includes("connect-src 'none'"));
  });

  await test("Doc Studio separa perfiles y no presupone el entorno", () => {
    assert(html.includes('data-doc-profile="technical"'));
    assert(html.includes('data-doc-profile="functional"'));
    assert(html.includes('data-doc-profile="operations"'));
    assert(html.includes('data-doc-profile="complete"'));
    assert(!html.includes('id="docIncludeInventory"'));
    assert(!html.includes("Producción · post-despliegue"));
  });

  await test("la persistencia del paquete requiere consentimiento", () => {
    assert(html.includes('id="rememberPackage"'));
    assert(
      html.includes('localStorage.getItem("atlas-remember-package") === "1"'),
    );
    assert(html.includes("const saved = remember ? await dbLoad() : null"));
  });

  await test("la interfaz guía el flujo sin cargar una demo por sorpresa", () => {
    assert(html.includes('id="quickExplore"'));
    assert(html.includes('id="quickAudit"'));
    assert(html.includes('id="quickDocs"'));
    assert(html.includes('id="demoInlineBtn"'));
    assert(html.includes('id="workspaceStatus"'));
    assert(html.includes('id="analysisContent" class="hidden"'));
    assert(html.includes("Object.entries(TYPES).filter("));
    assert(/else \{\s*render\(\);\s*\}\s*\}\)\(\);/.test(html));
  });

  await test("la pantalla principal separa resumen y exploración", () => {
    assert(html.includes('id="overviewView"'));
    assert(html.includes('id="explorerView"'));
    assert(html.includes('id="backToOverview"'));
    assert(html.includes('id="objectTypeFilter"'));
    assert(html.includes('state.activeView = "explorer"'));
    assert(html.includes('state.activeView = "overview"'));
    assert(html.includes("Entender y buscar objetos"));
    assert(html.includes("1 · Buscar objetos"));
    assert(html.includes("2 · Entender el objeto"));
  });

  await test("el layout crítico sobrevive a un fallo en estilos avanzados", () => {
    assert(html.includes('id="atlas-critical-layout"'));
    assert(html.includes(".layout:not(.has-data) .sidebar"));
    assert(html.includes(".layout.has-data .sidebar"));
    assert(/@media \(max-width: 900px\)[\s\S]*#docsBtn,[\s\S]*#compareBtn/.test(html));
  });

  await test("los hallazgos de archivos no se insertan como HTML", () => {
    assert(html.includes("${esc(x.title)}"));
    assert(html.includes("${esc(x.message)}"));
  });

  await test("el centro de hallazgos permite filtrar y registrar decisiones", () => {
    assert(html.includes('id="auditFocus"'));
    assert(html.includes('<option value="priority">Prioritarios</option>'));
    assert(html.includes('id="auditStatus"'));
    assert(html.includes('id="auditSearch"'));
    assert(html.includes('id="auditScopeNote"'));
    assert(html.includes('finding.tier === "priority"'));
    assert(html.includes('data-audit-focus-target'));
    assert(html.includes('class="issue-status-select"'));
    assert(html.includes("state.issueDecisions"));
    assert(html.includes('ruleId: "hardcoded-secret-literal"'));
    assert(!html.includes('"Inspección oficial pendiente"'));
    assert(!/calidad estimada \/ 100/.test(html));
  });

  await test("los resultados oficiales de Inspect Package se pueden cruzar", () => {
    assert(html.includes('id="inspectionImport"'));
    assert(html.includes('id="inspectionInput"'));
    assert(html.includes('id="inspectionStatus"'));
    assert(html.includes("AppianAtlasInspection.parse"));
    assert(html.includes("state.inspectionResult?.findings"));
  });

  await test("los Process Models no se reanalizan con un XML truncado", () => {
    assert(html.includes("process.parseComplete"));
    assert(html.includes("process.nodes.length >= existingNodes.length"));
    assert(html.includes('type === "process" ? 2 * 1024 * 1024 : 9000'));
    assert(html.includes("meta.processParseComplete = preciseProcess.parseComplete"));
    assert(html.includes('unknown: "Estructura no evaluable"'));
  });

  await test("la revisión de procesos explica sus posibles falsos positivos", () => {
    assert(html.includes('class="release-help"'));
    assert(html.includes("ⓘ ¿Qué significa?"));
    assert(html.includes("Posibles causas o explicaciones"));
    assert(html.includes("item.help.breakdown"));
  });

  await test("las dependencias usan UUID reales y descartan tipos XML parciales", () => {
    assert(html.includes("const structuralUuid"));
    assert(html.includes("const embeddedUuid"));
    assert(html.includes("AppianAtlasPackage.normalizeObject("));
    assert(html.includes("(?:\\{[^}\\r\\n]+\\})?"));
  });

  await test("el parser conserva cada objeto de un array JSON por separado", () => {
    const matches = html.match(/normalizeObject\(x, path, x\)/g) || [];
    assert(matches.length >= 2);
  });

  await test("las Web APIs conservan su nombre y endpoint de Appian", () => {
    assert(html.includes("AppianAtlasPackage.webApiDetails"));
    assert(html.includes("/suite/webapi/${x.meta.endpoint}"));
    assert(html.includes('["Método HTTP", mm.httpMethod]'));
  });

  await test("la ficha prioriza información interpretada según el tipo", () => {
    assert(html.includes('id="objectInsightsSection"'));
    assert(html.includes('id="objectInsightsTitle"'));
    assert(html.includes("AppianObjectInsights.analyze"));
    assert(html.includes('id="codeDetails"'));
    assert(!html.includes("<h4>SAIL / definición original</h4>"));
  });

  await test("el paginador mantiene contraste en ambos temas", () => {
    assert(html.includes(":root[data-theme=\"dark\"] .page-size"));
    assert(!/:root\[data-theme="dark"\] \.table-toolbar select,\s*\.page-size/.test(html));
    assert(html.includes("color-scheme: light"));
    assert(html.includes("color-scheme: dark"));
  });

  await test("la comparación prioriza cambios semánticos e impacto", () => {
    assert(html.includes('id="diffRiskFilter"'));
    assert(html.includes('id="diffExport"'));
    assert(html.includes("AppianAtlasDiff.compare(base, next)"));
    assert(!html.includes("Diff SAIL/XML"));
  });

  await test("el Record Type Workbench usa referencias legibles", () => {
    assert(html.includes('id="recordWorkbenchBtn"'));
    assert(html.includes('id="recordWorkbenchOverlay"'));
    assert(html.includes('id="recordFieldRole"'));
    assert(html.includes('id="recordCatalogCount"'));
    assert(html.includes('id="recordCatalogSelect"'));
    assert(html.includes("field.readableReference"));
    assert(!html.includes("Campos del Record Type</th><th>UUID"));
  });

  await test("el centro de pruebas enlaza evidencia y resultados oficiales", () => {
    assert(html.includes('id="assuranceBtn"'));
    assert(html.includes('id="assuranceOverlay"'));
    assert(html.includes('id="testRunInput"'));
    assert(html.includes("AppianAtlasAssurance.parseTestRun"));
    assert(html.includes("state.assuranceDecisions"));
    assert(html.includes("state.testRunResult?.findings"));
  });

  await test("explica cómo obtener Inspect Package y TestRunResult", () => {
    assert(html.includes('id="evidenceHelpOverlay"'));
    assert(html.includes('id="inspectionHelp"'));
    assert(html.includes('id="testRunHelp"'));
    assert(html.includes('data-evidence-help="${item.id}"'));
    assert(html.includes("POST https://&lt;tu-sitio&gt;/suite/deployment-management/v3/inspections"));
    assert(html.includes("a!startRuleTestsApplications()"));
    assert(html.includes("a!testRunResultForId(testRunId)"));
    assert(html.includes("Appian elimina estos resultados después de 7 días"));
    assert(html.includes("grid-column: 2 / -1"));
    assert(html.includes('$("evidenceHelpContent").scrollTop = 0'));
  });

  await test("no da por confirmados scripts externos usando solo el ZIP", () => {
    assert(!html.includes("Sin scripts de base de datos incluidos"));
    assert(!html.includes("No se han detectado ficheros SQL/DDL en el paquete."));
    assert(releaseSource.includes("Appian los gestiona y exporta por separado"));
    assert(html.includes("/\\.(?:sql|ddl)$/i.test(path)"));
  });

  await test("integra la validación MariaDB con CDTs y Record Types", () => {
    assert(html.includes('id="databaseOverlay"'));
    assert(html.includes('id="databaseInput"'));
    assert(html.includes('id="databaseBtn"'));
    assert(html.includes("AppianAtlasDatabase.analyze(state.databaseSources, state.objects)"));
    assert(html.includes("script-order.xml"));
    assert(html.includes("No se afirma que falte en MariaDB"));
    assert(html.includes("Los scripts nunca se ejecutan"));
    assert(html.includes("1 · Configurar tablas"));
    assert(html.includes("2 · Descargar extractor"));
    assert(html.includes("3 · Añadir resultados o scripts"));
    assert(html.includes("4 · Crear paquete de despliegue"));
    assert(html.includes('id="databaseAdvancedActions"'));
    assert(html.includes("Descargar DDL base"));
    assert(html.includes("Descargar inventario SQL"));
    assert(html.includes('id="databaseGenerationMode"'));
    assert(html.includes("database-generation-table-mode"));
    assert(html.includes("databaseGenerationTableModes"));
    assert(html.includes("selectedGenerationDataTables"));
    assert(html.includes("dataTables: bundle.dataTables"));
    assert(html.includes('id="databaseDownloadExtractor"'));
    assert(html.includes('id="databaseDownloadPrepared"'));
    assert(html.includes('src="js/zip.js"'));
    assert(html.includes("AppianZip.build"));
    assert(html.includes("atlas-extractor-editor.sql"));
    assert(html.includes("Descargar extractor"));
    assert(html.includes("Crear paquete de despliegue"));
    assert(html.includes("Selecciona al menos una tabla para generar el paquete de despliegue."));
    assert(html.includes("prepareDeployment"));
    assert(html.includes("Estructura y datos"));
    assert(html.includes("Orden propuesto"));
    assert(html.includes("Idempotente · revisar"));
    assert(html.includes("problemas de idempotencia"));
    assert(html.includes("Triggers, rutinas, eventos y vistas"));
    assert(html.includes("databaseObjectsMarkup"));
    assert(html.includes("no es una migración incremental"));
    assert(html.includes("buildDatabaseGeneration"));
    const databaseStorageScope = html.slice(
      html.indexOf("async function dbSave("),
      html.indexOf("async function dbLoad("),
    );
    assert(!databaseStorageScope.includes("databaseSources"));
    assert(!databaseStorageScope.includes("databaseAnalysis"));
  });

  global.window = global;
  require("../js/zip-reader.js");

  await test("el lector ZIP local abre una definición Appian", async () => {
    const bytes = AppianZip.build([
      { name: "application/demo.json", data: JSON.stringify({ name: "DEMO" }) },
    ]);
    const zip = await global.JSZip.loadAsync(new Blob([bytes]));
    assert.strictEqual(
      await zip.files["application/demo.json"].async("string"),
      '{"name":"DEMO"}',
    );
  });

  await test("el lector rechaza rutas inseguras", async () => {
    const bytes = AppianZip.build([{ name: "../secret.xml", data: "<x/>" }]);
    await assert.rejects(
      () => global.JSZip.loadAsync(new Blob([bytes])),
      /ruta no segura/,
    );
  });

  await test("el lector aplica límites al contenido descomprimido", async () => {
    const bytes = AppianZip.build([{ name: "large.xml", data: "1234567890" }]);
    await assert.rejects(
      () => global.JSZip.loadAsync(new Blob([bytes]), { maxEntryBytes: 5 }),
      /supera el límite/,
    );
  });

  console.log("\nAtlas for Appian: todas las pruebas pasaron.");
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
