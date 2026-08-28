"use strict";

const assert = require("assert");
const Release = require("../js/atlas-release.js");

const base = {
  objects: [
    { id: "constant:1", type: "constant", name: "APP_URL" },
    { id: "process:1", type: "process", name: "PM_Main" },
  ],
  packageInfo: {
    definitionFiles: 2,
    hasApplicationDescriptor: true,
    plugins: ["com.example.plugin"],
    databaseScripts: ["database/001.sql"],
    customizationFiles: [],
  },
  dependency: {
    missing: [{ name: "ARCH_CommonRule" }],
    external: [{ name: "UTIL_Log", owner: "UTIL" }],
  },
  inspection: null,
  testRun: null,
  resilience: [
    {
      object: { name: "PM_Main" },
      report: {
        stats: { unprotectedBoundaries: 2 },
        nodes: [
          { kind: "subprocess", protected: false },
          { kind: "ai", protected: false },
        ],
      },
    },
  ],
  environment: { summary: { candidates: 1, explicit: 1 } },
};

const blocked = Release.build(base);
assert.strictEqual(blocked.status, "review");
assert.strictEqual(blocked.summary.blocking, 0);
assert.strictEqual(blocked.actions.find((item) => item.id === "precedents").status, "review");
assert.match(
  blocked.actions.find((item) => item.id === "precedents").detail,
  /no demuestra que falten/i,
);
assert.strictEqual(blocked.actions.find((item) => item.id === "plugins").status, "review");
assert.strictEqual(blocked.actions.find((item) => item.id === "database").status, "review");
assert(Release.toMarkdown(blocked, "app.zip").includes("ARCH_CommonRule"));
const processReview = blocked.actions.find((item) => item.id === "process-resilience");
assert.match(processReview.title, /recuperación no verificable/i);
assert.match(processReview.detail, /recomendación de pruebas/i);
assert.strictEqual(processReview.help.breakdown.length, 2);
assert(processReview.help.causes.some((item) => /asíncrona/i.test(item)));

const reviewed = Release.build({
  ...base,
  packageInfo: {
    ...base.packageInfo,
    plugins: [],
    databaseScripts: [],
    customizationFiles: ["import-customization.properties"],
  },
  dependency: { missing: [], external: [] },
  inspection: { summary: { totalErrors: 0, totalWarnings: 0 } },
  testRun: { summary: { tests: 8, passed: 8, failed: 0, errors: 0 } },
  resilience: [],
  environment: { summary: { candidates: 0, explicit: 0 } },
});
assert.strictEqual(reviewed.status, "review");
assert.strictEqual(reviewed.summary.blocking, 0);
const databaseReview = reviewed.actions.find((item) => item.id === "database");
assert.strictEqual(databaseReview.status, "review");
assert.match(databaseReview.title, /pendientes de aportar/i);
assert.match(databaseReview.detail, /exporta por separado/i);
assert.match(databaseReview.action, /añadir .sql/i);

const databaseReady = Release.build({
  ...base,
  dependency: { missing: [], external: [] },
  inspection: { summary: { totalErrors: 0, totalWarnings: 0 } },
  testRun: { summary: { tests: 8, passed: 8, failed: 0, errors: 0 } },
  resilience: [],
  environment: { summary: { candidates: 0, explicit: 0 } },
  packageInfo: { ...base.packageInfo, plugins: [], customizationFiles: ["import-customization.properties"] },
  database: {
    scripts: [{ name: "01-schema.sql" }],
    findings: [],
    summary: { scripts: 1, statements: 2, matchedTables: 2, expectedTables: 2, errors: 0, warnings: 0, reviews: 0 },
  },
});
assert.strictEqual(databaseReady.actions.find((item) => item.id === "database").status, "ready");

const databaseBlocked = Release.build({
  ...base,
  database: {
    scripts: [{ name: "broken.sql" }],
    findings: [{ severity: "error", title: "Tipo incompatible", table: "app_case", column: "id" }],
    summary: { scripts: 1, statements: 1, matchedTables: 1, expectedTables: 2, errors: 1, warnings: 0, reviews: 0 },
  },
});
assert.strictEqual(databaseBlocked.actions.find((item) => item.id === "database").status, "blocking");

const databaseNotIdempotent = Release.build({
  ...base,
  database: {
    scripts: [{ name: "seed.sql" }],
    findings: [{ severity: "warning", category: "idempotency", title: "INSERT sin estrategia de repetición" }],
    summary: { scripts: 1, statements: 1, matchedTables: 1, expectedTables: 1, errors: 0, warnings: 1, reviews: 0, idempotencyIssues: 1 },
  },
});
const idempotencyReview = databaseNotIdempotent.actions.find((item) => item.id === "database");
assert.strictEqual(idempotencyReview.status, "review");
assert.match(idempotencyReview.title, /no idempotentes/i);
assert.match(idempotencyReview.action, /repetibles/i);

console.log("Release Cockpit: todas las pruebas pasaron.");
