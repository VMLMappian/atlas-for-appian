const assert = require("assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawnSync } = require("child_process");
const AppianZip = require("../js/zip.js");
const ZipReader = require("../js/zip-reader.js");
const AtlasModel = require("../js/atlas-model.js");
const AtlasPackage = require("../js/atlas-package.js");

function recordXml(name, fieldType) {
  return `<recordType>
    <name>${name}</name>
    <uuid>b39501cf-b05f-4e20-8771-4ce9dadef4e2</uuid>
    <description>Expedientes</description>
    <sourceType>Database</sourceType>
    <sourceName>app_case</sourceName>
    <field><fieldName>id</fieldName><fieldType>Integer</fieldType><uuid>field-id</uuid></field>
    <field><fieldName>status</fieldName><fieldType>${fieldType}</fieldType><uuid>field-status</uuid></field>
  </recordType>`;
}

function packageBytes(recordName, fieldType, includeSecret) {
  return AppianZip.build([
    { name: `record/${recordName}.xml`, data: recordXml(recordName, fieldType) },
    {
      name: "content/APP_GetCase.xml",
      data: `<expressionRule><name>APP_GetCase</name><uuid>rule-uuid</uuid><description>Consulta casos</description><definition>recordType!{b39501cf-b05f-4e20-8771-4ce9dadef4e2}${recordName}${includeSecret ? ' apiKey: "demo"' : ""}</definition></expressionRule>`,
    },
  ]);
}

function webApiXml() {
  return `<?xml version="1.0" encoding="UTF-8"?>
  <webApiHaul xmlns:a="http://www.appian.com/ae/types/2009">
    <webApi a:uuid="b0569fc7-5688-4eac-8b35-16c0f5f4c344" name="SEV Descargar Documento &amp; Anexo">
      <a:description>Descarga el documento solicitado</a:description>
      <a:expression>a!httpResponse(statusCode: 200)</a:expression>
      <a:urlAlias>descargarDocumentoSev</a:urlAlias>
      <a:httpMethod>POST</a:httpMethod>
      <a:requestBodyType>NONE</a:requestBodyType>
      <a:loggingEnabled>false</a:loggingEnabled>
    </webApi>
    <typedValue>
      <type><name>WebApiRequest?list</name></type>
    </typedValue>
  </webApiHaul>`;
}

function processXml() {
  return `<?xml version="1.0" encoding="UTF-8"?>
  <processModelHaul xmlns:a="http://www.appian.com/ae/types/2009">
    <processModel uuid="process-uuid" schemaVersion="3">
      <meta><name><es>SEV_PM_RevisarSolicitud</es></name><description><es>Revisa una solicitud</es></description></meta>
      <variables>
        <pv name="solicitud" type="Record Type" typeUuid="record-uuid" parameter="true" required="true" />
        <pv name="resultado" type="Text" output="true" />
      </variables>
      <nodes>
        <node uuid="node-start"><guiId>0</guiId><localId>core.0</localId><name><es>Inicio</es></name><position><x>20</x><y>30</y></position></node>
        <node uuid="node-task"><guiId>2</guiId><localId>assignee-pool</localId><name><es>Revisar solicitud</es></name><position><x>160</x><y>30</y></position></node>
      </nodes>
      <connections><connection><from>0</from><to>2</to><label><es>Continuar</es></label></connection></connections>
    </processModel>
  </processModelHaul>`;
}

async function main() {
  const parsed = await AtlasPackage.parse(packageBytes("APP_Case", "Text", false), {
    zipApi: ZipReader,
    modelApi: AtlasModel,
    fileName: "app.zip",
  });
  assert.strictEqual(parsed.summary.objects, 2);
  assert.strictEqual(parsed.package.definitions, 2);
  const record = parsed.objects.find((object) => object.type === "record");
  assert(record);
  assert.strictEqual(record.name, "APP_Case");
  assert.strictEqual(record.meta.fields.length, 2);
  assert.strictEqual(record.meta.sourceName, "app_case");
  const rule = parsed.objects.find((object) => object.name === "APP_GetCase");
  assert(rule.references.some((reference) => reference.targetId === record.id));

  const apiDetails = AtlasPackage.webApiDetails(webApiXml());
  assert.strictEqual(apiDetails.name, "SEV Descargar Documento & Anexo");
  assert.strictEqual(apiDetails.uuid, "b0569fc7-5688-4eac-8b35-16c0f5f4c344");
  assert.strictEqual(apiDetails.endpoint, "descargarDocumentoSev");
  assert.strictEqual(apiDetails.method, "POST");
  const webApi = AtlasPackage.normalizeObject(
    {},
    "webApi/b0569fc7-5688-4eac-8b35-16c0f5f4c344.xml",
    webApiXml(),
  );
  assert.strictEqual(webApi.name, "SEV Descargar Documento & Anexo");
  assert.notStrictEqual(webApi.name, "WebApiRequest?list");
  assert.strictEqual(webApi.meta.endpoint, "descargarDocumentoSev");
  assert.strictEqual(webApi.meta.httpMethod, "POST");

  const details = AtlasPackage.processDetails(processXml());
  assert.strictEqual(details.parseComplete, true);
  assert.strictEqual(details.name, "SEV_PM_RevisarSolicitud");
  assert.strictEqual(details.description, "Revisa una solicitud");
  assert.strictEqual(details.variables.length, 2);
  assert.strictEqual(details.nodes.length, 2);
  assert.strictEqual(details.nodes[0].guiId, 0);
  assert.strictEqual(details.edges.length, 1);
  assert.strictEqual(details.edges[0].condition, "Continuar");
  const processObject = AtlasPackage.normalizeObject(
    {},
    "processModel/process-uuid.xml",
    processXml(),
  );
  assert.strictEqual(processObject.name, "SEV_PM_RevisarSolicitud");
  assert.strictEqual(processObject.uuid, "process-uuid");
  assert.strictEqual(processObject.inputs[0][0], "solicitud");
  assert.strictEqual(processObject.meta.processNodes[1].name, "Revisar solicitud");
  assert.strictEqual(processObject.meta.processEdges[0].from, 0);
  assert.strictEqual(processObject.meta.processEdges[0].to, 2);
  assert.strictEqual(processObject.meta.processParseComplete, true);

  const attributeRecord = AtlasPackage.normalizeObject(
    {},
    "recordType/record-attribute.xml",
    '<recordType xmlns:a="http://www.appian.com/ae/types/2009" a:uuid="record-attribute-uuid" name="SEV_Solicitud"><field><name>id</name><type>Integer</type></field><typedValue><type><name>RecordType</name></type></typedValue></recordType>',
  );
  assert.strictEqual(attributeRecord.name, "SEV_Solicitud");
  assert.strictEqual(attributeRecord.uuid, "record-attribute-uuid");

  const databaseRecord = AtlasPackage.normalizeObject(
    {},
    "recordType/record-database.xml",
    `<recordType xmlns:a="http://www.appian.com/ae/types/2009" a:uuid="record-database-uuid" name="SEV_AnexosInicial">
      <a:sourceConfiguration>
        <sourceUuid>Appian.SEV_AnexosInicial@jdbc/Appian</sourceUuid>
        <sourceType>RDBMS_TABLE</sourceType>
        <friendlyName>SEV_AnexosInicial</friendlyName>
        <field><uuid>field-id</uuid><type>{http://www.appian.com/ae/types/2009}Integer</type><sourceFieldName>id</sourceFieldName><sourceFieldType>BIGINT</sourceFieldType><fieldName>id</fieldName><isRecordId>true</isRecordId><isUnique>true</isUnique><isCustomField>false</isCustomField></field>
        <field><uuid>field-calculated</uuid><type>{http://www.appian.com/ae/types/2009}Text</type><fieldName>calculated</fieldName><isCustomField>true</isCustomField></field>
      </a:sourceConfiguration>
    </recordType>`,
  );
  assert.strictEqual(databaseRecord.meta.sourceName, "SEV_AnexosInicial");
  assert.strictEqual(databaseRecord.meta.sourceUuid, "Appian.SEV_AnexosInicial@jdbc/Appian");
  assert.strictEqual(databaseRecord.meta.fields[0].sourceType, "BIGINT");
  assert.strictEqual(databaseRecord.meta.fields[0].primary, true);
  assert.strictEqual(databaseRecord.meta.fields[0].unique, true);
  assert.strictEqual(databaseRecord.meta.fields[1].custom, true);

  const temp = fs.mkdtempSync(path.join(os.tmpdir(), "appian-atlas-cli-"));
  try {
    const risky = path.join(temp, "risky.zip");
    const base = path.join(temp, "base.zip");
    const next = path.join(temp, "next.zip");
    fs.writeFileSync(risky, packageBytes("APP_Case", "Text", true));
    fs.writeFileSync(base, packageBytes("APP_Case", "Text", false));
    fs.writeFileSync(next, packageBytes("APP_CaseRenamed", "Integer", false));
    const cli = path.join(__dirname, "..", "bin", "appian-atlas.js");

    const analyze = spawnSync(
      process.execPath,
      [cli, "analyze", risky, "--format", "json"],
      { encoding: "utf8" },
    );
    assert.strictEqual(analyze.status, 2, analyze.stderr);
    const analyzeReport = JSON.parse(analyze.stdout);
    assert.strictEqual(analyzeReport.command, "analyze");
    assert(analyzeReport.summary.errors >= 1);
    assert(
      analyzeReport.findings.some(
        (finding) => finding.ruleId === "ci-security-hardcoded-secrets",
      ),
    );

    const sarif = spawnSync(
      process.execPath,
      [cli, "analyze", risky, "--format", "sarif", "--fail-on", "none"],
      { encoding: "utf8" },
    );
    assert.strictEqual(sarif.status, 0, sarif.stderr);
    const sarifReport = JSON.parse(sarif.stdout);
    assert.strictEqual(sarifReport.version, "2.1.0");
    assert.strictEqual(sarifReport.runs[0].tool.driver.name, "Atlas for Appian");
    assert(
      sarifReport.runs[0].results.some(
        (result) => result.ruleId === "ci-security-hardcoded-secrets",
      ),
    );

    const clean = spawnSync(
      process.execPath,
      [cli, "analyze", base, "--fail-on", "none"],
      { encoding: "utf8" },
    );
    assert.strictEqual(clean.status, 0, clean.stderr);

    const comparison = spawnSync(
      process.execPath,
      [cli, "compare", base, next, "--fail-on", "breaking"],
      { encoding: "utf8" },
    );
    assert.strictEqual(comparison.status, 2, comparison.stderr);
    const comparisonReport = JSON.parse(comparison.stdout);
    assert.strictEqual(comparisonReport.command, "compare");
    assert(comparisonReport.summary.breaking >= 1);
    const recordChange = comparisonReport.changes.find(
      (entry) => entry.name === "APP_CaseRenamed",
    );
    assert(recordChange);
    assert(recordChange.impact.direct.includes("APP_GetCase"));

    const records = spawnSync(
      process.execPath,
      [cli, "records", base, "--format", "markdown"],
      { encoding: "utf8" },
    );
    assert.strictEqual(records.status, 0, records.stderr);
    assert(records.stdout.includes("APP_Case.status"));
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }

  console.log("Lector de paquetes y CLI de Atlas: todas las pruebas pasaron.");
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
