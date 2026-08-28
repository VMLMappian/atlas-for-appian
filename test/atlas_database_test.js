"use strict";

const assert = require("assert");
const Database = require("../js/atlas-database.js");

const objects = [
  {
    id: "record-case",
    type: "record",
    name: "APP_Case",
    meta: {
      sourceType: "Database",
      sourceName: "app_case",
      fields: [
        { name: "id", type: "Number (Integer)", source: "id" },
        { name: "status", type: "Text", source: "status" },
        { name: "createdOn", type: "DateTime", source: "created_on" },
      ],
    },
  },
  {
    id: "cdt-customer",
    type: "cdt",
    name: "APP_Customer",
    code: `<xsd:schema xmlns:xsd="http://www.w3.org/2001/XMLSchema">
      <xsd:complexType name="APP_Customer">
        <xsd:annotation><xsd:appinfo source="appian.jpa">@Table(name="app_customer")</xsd:appinfo></xsd:annotation>
        <xsd:sequence>
          <xsd:element name="id" type="xsd:int" nillable="false">
            <xsd:annotation><xsd:appinfo source="appian.jpa">@Id @GeneratedValue @Column(name="id", columnDefinition="INTEGER")</xsd:appinfo></xsd:annotation>
          </xsd:element>
          <xsd:element name="name" type="xsd:string" nillable="true">
            <xsd:annotation><xsd:appinfo source="appian.jpa">@Column(name="customer_name", columnDefinition="VARCHAR(255)")</xsd:appinfo></xsd:annotation>
          </xsd:element>
        </xsd:sequence>
      </xsd:complexType>
    </xsd:schema>`,
    meta: { fields: [] },
  },
];

const good = Database.analyze(
  [
    {
      name: "01-schema.sql",
      text: `CREATE TABLE app_case (
        id INTEGER NOT NULL AUTO_INCREMENT PRIMARY KEY,
        status VARCHAR(255),
        created_on DATETIME
      );
      CREATE TABLE app_customer (
        id INTEGER NOT NULL AUTO_INCREMENT PRIMARY KEY,
        customer_name VARCHAR(255)
      );`,
    },
  ],
  objects,
);

assert.strictEqual(good.summary.scripts, 1);
assert.strictEqual(good.summary.tables, 2);
assert.strictEqual(good.summary.matchedTables, 2);
assert.strictEqual(good.summary.errors, 0, JSON.stringify(good.findings, null, 2));
assert(good.tables.find((table) => table.name === "app_case").columns.length === 3);
assert.strictEqual(good.summary.idempotencyIssues, 2);

const shortText = Database.analyze(
  [{ name: "short.sql", text: "CREATE TABLE app_customer (id INTEGER NOT NULL AUTO_INCREMENT PRIMARY KEY, customer_name VARCHAR(80)) DEFAULT CHARSET=utf8mb4;" }],
  objects,
);
assert(shortText.findings.some((item) => item.title === "Tipo incompatible" && /longitud 80/.test(item.message)));

const bad = Database.analyze(
  [
    {
      name: "broken.sql",
      text: `CREATE TABLE app_case (
        id VARCHAR(20),
        extra_data TEXT
      );
      ALTER TABLE app_case DROP COLUMN status;
      DELETE FROM app_case;`,
    },
  ],
  objects,
);

assert(bad.summary.errors >= 4);
assert(bad.findings.some((item) => item.title === "Tipo incompatible"));
assert(bad.findings.some((item) => item.title === "Columna Appian ausente"));
assert(bad.findings.some((item) => item.title === "Eliminación de columna"));
assert(bad.findings.some((item) => item.title === "DELETE sin WHERE"));

const incremental = Database.analyze(
  [{ name: "02-add-status.sql", text: "ALTER TABLE app_case ADD COLUMN status VARCHAR(255);" }],
  objects,
);
assert.strictEqual(incremental.summary.errors, 0);
assert(!incremental.findings.some((item) => item.title === "Columna Appian ausente"));
assert(incremental.findings.some((item) => item.title === "ALTER ADD no repetible"));

const rerunnable = Database.analyze(
  [{
    name: "idempotent.sql",
    text: `CREATE TABLE IF NOT EXISTS app_case (id INTEGER PRIMARY KEY, status VARCHAR(255), created_on DATETIME);
ALTER TABLE app_case ADD COLUMN IF NOT EXISTS external_id VARCHAR(80);
INSERT IGNORE INTO app_case (id, status) VALUES (1, 'OPEN');
DROP TRIGGER IF EXISTS trg_case;
CREATE TRIGGER trg_case BEFORE UPDATE ON app_case FOR EACH ROW SET NEW.status = NEW.status;`,
  }],
  objects,
);
assert.strictEqual(rerunnable.summary.idempotencyIssues, 0, JSON.stringify(rerunnable.findings, null, 2));

const cloudRisk = Database.analyze(
  [{ name: "admin.sql", text: "CREATE USER demo IDENTIFIED BY 'secret';" }],
  objects,
);
assert(cloudRisk.findings.some((item) => item.category === "cloud" && item.severity === "error"));

const malformed = Database.analyze(
  [{ name: "malformed.sql", text: "CREATE TABLE demo (id INTEGER, name VARCHAR(20);" }],
  [],
);
assert(malformed.findings.some((item) => item.title === "Paréntesis desequilibrados"));

const dataOnly = Database.analyze(
  [{ name: "data.sql", text: "INSERT INTO app_case (id, status) VALUES (1, 'OPEN');" }],
  objects,
);
assert(dataOnly.findings.some((item) => item.title === "Sin DDL de tablas reconstruible"));

const programmable = Database.analyze(
  [{
    name: "03-database-objects.sql",
    text: `DELIMITER $$
CREATE TRIGGER trg_app_case_status BEFORE INSERT ON app_case
FOR EACH ROW BEGIN
  SET NEW.status = COALESCE(NEW.status, 'OPEN');
END$$
CREATE PROCEDURE refresh_case_status()
BEGIN
  UPDATE app_case SET status = status WHERE id > 0;
END$$
DELIMITER ;`,
  }],
  objects,
);
assert.strictEqual(programmable.summary.triggers, 1);
assert.strictEqual(programmable.summary.routines, 1);
assert.strictEqual(programmable.databaseObjects[0].table, "app_case");
assert.strictEqual(programmable.databaseObjects[0].event, "INSERT");
assert(!programmable.findings.some((item) => item.title === "Sentencia no reconocida por el analizador estático"));
assert(Database.toMarkdown(programmable).includes("trg_app_case_status"));

const executableComments = Database.analyze(
  [{
    name: "mariadb-dump.sql",
    text: `DELIMITER ;;
/*!50003 CREATE*/ /*!50017 DEFINER=\`appian\`@\`%\`*/ /*!50003 TRIGGER trg_dump BEFORE UPDATE ON app_case FOR EACH ROW BEGIN SET NEW.status = OLD.status; END */;;
DELIMITER ;
/*!50001 CREATE ALGORITHM=UNDEFINED */ /*!50013 DEFINER=\`appian\`@\`%\` SQL SECURITY DEFINER */ /*!50001 VIEW app_case_view AS SELECT id FROM app_case */;`,
  }],
  objects,
);
assert.strictEqual(executableComments.summary.triggers, 1);
assert.strictEqual(executableComments.summary.views, 1);
assert.strictEqual(executableComments.databaseObjects[0].table, "app_case");

assert(Database.toMarkdown(bad).includes("Validación estática"));

const exportedRecord = {
  id: "record-exported",
  uuid: "11111111-1111-1111-1111-111111111111",
  type: "record",
  name: "APP_Order",
  code: `<a:recordType xmlns:a="urn:test" name="APP_Order" a:uuid="11111111-1111-1111-1111-111111111111">
    <a:sourceConfiguration>
      <sourceUuid>Appian.APP_ORDER@jdbc/Appian</sourceUuid>
      <sourceType>RDBMS_TABLE</sourceType>
      <friendlyName>APP_ORDER</friendlyName>
    </a:sourceConfiguration>
  </a:recordType>`,
  meta: {
    sourceType: "RDBMS_TABLE",
    sourceName: "APP_ORDER",
    fields: [
      { name: "id", source: "ID", type: "Number (Integer)", sourceType: "BIGINT", primary: true, unique: true },
      { name: "description", source: "DESCRIPTION", type: "Text", sourceType: "VARCHAR(500)" },
      { name: "calculatedStatus", source: "", type: "Text", custom: true },
    ],
  },
};

const generated = Database.generateDdl([...objects, exportedRecord], {
  generatedAt: "2026-08-28T10:00:00.000Z",
  includeTables: ["app_order", "app_customer"],
});
assert.strictEqual(generated.summary.tables, 2);
assert(generated.sql.includes("CREATE TABLE IF NOT EXISTS `APP_ORDER`"));
assert(generated.sql.includes("`ID` BIGINT NOT NULL"));
assert(generated.sql.includes("`DESCRIPTION` VARCHAR(500) NULL"));
assert(generated.sql.includes("PRIMARY KEY (`ID`)"));
assert(!generated.sql.includes("calculatedStatus"));
assert(generated.review.includes("INFORMATION_SCHEMA"));
assert(generated.review.includes("script-order.xml"));

const transportOnly = Database.generateDdl([
  {
    type: "cdt",
    name: "APP_ImportPayload",
    code: '<xsd:complexType name="APP_ImportPayload"><xsd:sequence><xsd:element name="value" type="xsd:string" /></xsd:sequence></xsd:complexType>',
    meta: {},
  },
]);
assert.strictEqual(transportOnly.summary.tables, 0);
assert(transportOnly.skipped.some((item) => item.table === "APP_ImportPayload"));
assert(!transportOnly.sql.includes("CREATE TABLE"));

const recordFromSourceUuid = Database.expectedSchema([
  {
    type: "record",
    name: "APP_FromUuid",
    code: "<sourceUuid>Appian.APP_FROM_UUID@jdbc/Appian</sourceUuid><sourceType>RDBMS_TABLE</sourceType>",
    meta: { fields: [{ name: "id", source: "ID", type: "Integer", sourceType: "INT", primary: true }] },
  },
]);
assert(recordFromSourceUuid.has("app_from_uuid"));

const parentChild = Database.generateDdl([
  {
    type: "record",
    uuid: "parent-uuid",
    name: "APP_Parent",
    meta: {
      sourceName: "APP_PARENT",
      sourceType: "RDBMS_TABLE",
      fields: [{ name: "id", source: "ID", type: "Integer", sourceType: "INT", primary: true }],
      relationships: [],
    },
    relationships: [],
  },
  {
    type: "record",
    uuid: "child-uuid",
    name: "APP_Child",
    meta: {
      sourceName: "APP_CHILD",
      sourceType: "RDBMS_TABLE",
      fields: [
        { name: "id", source: "ID", type: "Integer", sourceType: "INT", primary: true },
        { name: "parentId", source: "PARENT_ID", type: "Integer", sourceType: "INT" },
      ],
      relationships: [{ name: "parent", type: "MANY_TO_ONE", targetUuid: "parent-uuid", sourceFieldUuid: "parent-id-field" }],
    },
    relationships: [{ name: "parent", type: "MANY_TO_ONE", targetUuid: "parent-uuid", sourceFieldUuid: "parent-id-field" }],
  },
], { dataMode: "structure-data", generatedAt: "2026-08-28T10:00:00.000Z" });
assert.deepStrictEqual(parentChild.tables.map((table) => table.name), ["APP_PARENT", "APP_CHILD"]);
assert.deepStrictEqual(parentChild.tables[1].dependsOn, ["APP_PARENT"]);
assert.strictEqual(parentChild.dataMode, "structure-data");
assert(parentChild.sql.includes("IDEMPOTENTE"));
assert(!/(?:^|\n)CREATE TABLE(?! IF NOT EXISTS)/i.test(parentChild.sql));
assert(parentChild.exportPlan.includes("estructura y datos"));
assert(parentChild.exportPlan.includes("después de APP_PARENT"));
assert(parentChild.exportPlan.includes("--insert-ignore"));
assert(parentChild.exportPlan.includes("ON DUPLICATE KEY UPDATE"));
assert(parentChild.extractor.editorSql.includes("SHOW CREATE "));
assert(parentChild.extractor.editorSql.includes("PREPARE atlas_show_statement"));
assert(parentChild.extractor.editorSql.includes("AppianProcess.viewRoutineDefinition"));
assert(parentChild.extractor.editorSql.includes("SQL SECURITY INVOKER"));
assert(parentChild.extractor.editorSql.includes("DROP PROCEDURE IF EXISTS atlas_collect_"));
assert(parentChild.extractor.viewerSql.includes("SHOW CREATE TABLE `APP_PARENT`;"));
assert(parentChild.extractor.viewerSql.includes("run_to_get_exact_definition"));
assert(parentChild.extractor.readme.includes("Database Viewer"));
const mixedScope = Database.generateDdl(objects, {
  dataTables: ["app_customer"],
  generatedAt: "2026-08-28T10:00:00.000Z",
});
assert.strictEqual(mixedScope.dataMode, "mixed");
assert.deepStrictEqual(mixedScope.dataTables, ["app_customer"]);
assert.strictEqual(mixedScope.summary.dataTables, 1);
assert.strictEqual(mixedScope.tables.find((table) => table.name === "app_case").dataMode, "structure");
assert.strictEqual(mixedScope.tables.find((table) => table.name === "app_customer").dataMode, "structure-data");
const mixedDataCommand = mixedScope.exportPlan
  .split("\n")
  .find((line) => line.includes("appian-database-seed-data.sql"));
assert(mixedDataCommand.includes("'app_customer'"));
assert(!mixedDataCommand.includes("'app_case'"));
assert(mixedScope.extractor.readme.includes("datos de 1"));
assert(parentChild.inventorySql.includes("information_schema.TRIGGERS"));
assert(parentChild.inventorySql.includes("information_schema.EVENTS"));
assert(parentChild.inventorySql.includes("information_schema.TABLE_CONSTRAINTS"));
assert(parentChild.inventorySql.includes("information_schema.STATISTICS"));
assert(parentChild.inventorySql.includes("TABLE_ROWS AS estimated_rows"));
const generatedAgain = Database.analyze(
  [{ name: "generated-idempotent.sql", text: parentChild.sql }],
  [
    {
      type: "record",
      uuid: "parent-uuid",
      name: "APP_Parent",
      meta: { sourceName: "APP_PARENT", sourceType: "RDBMS_TABLE", fields: [{ name: "id", source: "ID", type: "Integer", sourceType: "INT", primary: true }] },
    },
    {
      type: "record",
      uuid: "child-uuid",
      name: "APP_Child",
      meta: { sourceName: "APP_CHILD", sourceType: "RDBMS_TABLE", fields: [{ name: "id", source: "ID", type: "Integer", sourceType: "INT", primary: true }, { name: "parentId", source: "PARENT_ID", type: "Integer", sourceType: "INT" }] },
    },
  ],
);
assert.strictEqual(generatedAgain.summary.idempotencyIssues, 0, JSON.stringify(generatedAgain.findings, null, 2));

const prepared = Database.prepareDeployment(
  [{
    name: "phpmyadmin-export.sql",
    text: `CREATE TABLE app_case (id INT NOT NULL AUTO_INCREMENT PRIMARY KEY, status VARCHAR(255), created_on DATETIME) ENGINE=InnoDB AUTO_INCREMENT=72;
ALTER TABLE app_case ADD COLUMN external_id VARCHAR(80);
CREATE DEFINER=\`source_user\`@\`%\` TRIGGER trg_case BEFORE UPDATE ON app_case FOR EACH ROW SET NEW.status = NEW.status;
INSERT INTO app_case (id, status) VALUES (1, 'OPEN');
DROP TABLE IF EXISTS obsolete_table;`,
  }],
  objects,
  { dataMode: "structure-data", generatedAt: "2026-08-28T10:00:00.000Z" },
);
assert(prepared.sql.includes("CREATE TABLE IF NOT EXISTS app_case"));
assert(prepared.sql.includes("ALTER TABLE app_case ADD COLUMN IF NOT EXISTS external_id"));
assert(prepared.sql.includes("CREATE OR REPLACE TRIGGER trg_case"));
assert(prepared.sql.includes("INSERT IGNORE INTO app_case"));
assert(!prepared.sql.includes("DEFINER="));
assert(!prepared.sql.includes("DROP TABLE"));
assert(!prepared.sql.includes("AUTO_INCREMENT=72"));
assert.strictEqual(prepared.summary.idempotencyIssues, 0, JSON.stringify(prepared.validation.findings, null, 2));
assert(prepared.skipped.some((item) => /destructiva/.test(item.reason)));

const scopedPreparation = Database.prepareDeployment(
  [{
    name: "whole-schema.sql",
    text: `CREATE TABLE app_case (id INT PRIMARY KEY, status VARCHAR(255), created_on DATETIME);
CREATE TABLE architecture_shared (id INT PRIMARY KEY);
CREATE PROCEDURE architecture_refresh() SELECT 1;`,
  }],
  objects,
  { includeTables: ["app_case"], includeObjects: [], generatedAt: "2026-08-28T10:00:00.000Z" },
);
assert(scopedPreparation.sql.includes("app_case"));
assert(!scopedPreparation.sql.includes("architecture_shared"));
assert(!scopedPreparation.sql.includes("architecture_refresh"));
assert(scopedPreparation.skipped.filter((item) => /selección|asociación/.test(item.reason)).length >= 2);

const mixedPreparation = Database.prepareDeployment(
  [{
    name: "mixed-data.sql",
    text: `CREATE TABLE app_case (id INT PRIMARY KEY, status VARCHAR(255), created_on DATETIME);
CREATE TABLE app_customer (id INT PRIMARY KEY, customer_name VARCHAR(255));
INSERT INTO app_case (id, status) VALUES (1, 'OPEN');
INSERT INTO app_customer (id, customer_name) VALUES (1, 'Atlas');`,
  }],
  objects,
  {
    dataTables: ["app_customer"],
    includeTables: ["app_case", "app_customer"],
    generatedAt: "2026-08-28T10:00:00.000Z",
  },
);
assert(mixedPreparation.sql.includes("INSERT IGNORE INTO app_customer"));
assert(!mixedPreparation.sql.includes("INSERT IGNORE INTO app_case"));
assert(mixedPreparation.skipped.some((item) => item.table === "app_case" && /solo estructura/.test(item.reason)));

console.log("Validación MariaDB y contrato Appian: todas las pruebas pasaron.");
