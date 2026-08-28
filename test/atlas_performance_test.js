"use strict";

const assert = require("assert");
const Performance = require("../js/atlas-performance.js");

const record = {
  id: "record:orders",
  type: "record",
  name: "APP_Order",
  uuid: "11111111-1111-1111-1111-111111111111",
};
const object = {
  id: "interface:orders",
  type: "interface",
  name: "APP_OrderList",
  code: `a!localVariables(
    local!orders: a!refreshVariable(
      value: a!queryRecordType(
        recordType: recordType!{11111111-1111-1111-1111-111111111111}APP_Order,
        fields: {
          recordType!{11111111-1111-1111-1111-111111111111}APP_Order.fields.id,
          recordType!{11111111-1111-1111-1111-111111111111}APP_Order.fields.status
        },
        filters: a!queryFilter(field: recordType!APP_Order.fields.status, operator: "=", value: "OPEN"),
        pagingInfo: a!pagingInfo(startIndex: 1, batchSize: 20),
        fetchTotalCount: true
      ),
      refreshAlways: true
    ),
    local!orders
  )`,
};

const report = Performance.analyze(object, [record]);
assert.strictEqual(report.queries.length, 1);
assert.strictEqual(report.queries[0].recordType, "APP_Order");
assert.strictEqual(report.queries[0].fieldCount, 2);
assert.strictEqual(report.queries[0].batchSize, 20);
assert.strictEqual(report.queries[0].fetchTotalCount, true);
assert.strictEqual(report.refreshes.length, 1);
assert.strictEqual(report.refreshes[0].always, true);
assert(report.issues.some((issue) => issue.id === "refresh-always"));

const loop = {
  type: "expression",
  name: "APP_QueryEach",
  code: `a!forEach(items: ri!ids, expression: a!queryRecordType(
    recordType: recordType!APP_Order,
    pagingInfo: a!pagingInfo(startIndex: 1, batchSize: -1)
  ))`,
};
const risky = Performance.analyze(loop, [record]);
assert(risky.issues.some((issue) => issue.id === "query-in-loop"));
assert(risky.issues.some((issue) => issue.id === "unbounded-query"));
assert(risky.issues.some((issue) => issue.id === "broad-field-selection"));
assert(Performance.findings(loop, [record]).some((finding) => finding.severity === "error"));

const duplicate = { type: "interface", name: "APP_Duplicate", code: `a!localVariables(local!a: a!queryRecordType(recordType: recordType!APP_Order, fields: {recordType!APP_Order.fields.id}, pagingInfo: a!pagingInfo(startIndex: 1, batchSize: 20)), local!b: a!queryRecordType(recordType: recordType!APP_Order, fields: {recordType!APP_Order.fields.id}, pagingInfo: a!pagingInfo(startIndex: 1, batchSize: 20)))` };
const duplicateReport = Performance.analyze(duplicate, [record]);
assert.strictEqual(duplicateReport.stats.duplicateQueries, 1);
assert(duplicateReport.issues.some((issue) => issue.id === "duplicate-query"));

const conditional = { type: "interface", name: "APP_Conditional", code: `a!localVariables(local!show: true, if(local!show, a!queryRecordType(recordType: recordType!APP_Order, fields: {recordType!APP_Order.fields.id}), null))` };
assert(Performance.analyze(conditional, [record]).issues.some((issue) => issue.id === "conditional-query"));

console.log("Perfil semántico de rendimiento: todas las pruebas pasaron.");
