"use strict";

const assert = require("assert");
const Planner = require("../js/atlas-test-planner.js");

const configuredRule = {
  id: "rule-1",
  uuid: "uuid-rule-1",
  type: "expression",
  name: "APP_ER_CalcularTotal",
  path: "content/rule-1.xml",
  inputs: [["importe", "Decimal", "INPUT"]],
  code: `<rule><definition>if(ri!importe &gt; 0, ri!importe, 0)</definition>
    <typedValue><type><name>RuleTestConfig?list</name></type><value>
      <el><a:name>Vacio</a:name><a:assertions xsi:nil="true"/><a:isDefault>true</a:isDefault></el>
      <el><a:name>Importe positivo</a:name><a:ruleInputTestConfigs><a:value>25</a:value><a:nameRef>importe</a:nameRef></a:ruleInputTestConfigs><a:assertions xsi:nil="true"/></el>
      <el><a:name>Importe negativo</a:name><a:ruleInputTestConfigs><a:value>-1</a:value><a:nameRef>importe</a:nameRef></a:ruleInputTestConfigs><a:assertions><a:resultAssertions><a:expectedValue>0</a:expectedValue></a:resultAssertions></a:assertions></el>
    </value></typedValue></rule>`,
};

const uncoveredRule = {
  id: "rule-2",
  uuid: "uuid-rule-2",
  type: "expression",
  name: "APP_ER_ObtenerPedido",
  path: "content/rule-2.xml",
  inputs: [["id", "Integer", "INPUT"]],
  code: "a!queryRecordType(recordType: recordType!Pedido, pagingInfo: a!pagingInfo(1, 20))",
};

const objects = [
  configuredRule,
  uncoveredRule,
  { id: "api", type: "webapi", name: "APP_API_Pedido", uses: ["APP_ER_ObtenerPedido"] },
  { id: "ui", type: "interface", name: "APP_UI_Pedido", uses: ["APP_ER_CalcularTotal"] },
];

const config = Planner.testConfiguration(configuredRule.code);
assert.strictEqual(config.container, true);
assert.strictEqual(config.cases.length, 3);
assert.strictEqual(config.effectiveCases, 2);
assert.strictEqual(config.assertionCases, 1);

const plan = Planner.build(objects, null, { changedObjectIds: ["rule-2"] });
const covered = plan.rules.find((rule) => rule.objectId === "rule-1");
const uncovered = plan.rules.find((rule) => rule.objectId === "rule-2");
assert.strictEqual(covered.status, "configured");
assert.strictEqual(covered.effectiveCases, 2);
assert.strictEqual(uncovered.status, "uncovered");
assert.strictEqual(uncovered.changed, true);
assert(["critical", "high"].includes(uncovered.priority));
assert(uncovered.scenarios.some((scenario) => scenario.name === "Consulta sin resultados"));
assert(Planner.findings(plan, objects).some((finding) => finding.object.id === "rule-2"));

const official = {
  rules: [{ matchedObjectId: "rule-1", tests: [{ status: "PASS" }, { status: "FAIL" }] }],
};
const executed = Planner.build(objects, official);
const executedRule = executed.rules.find((rule) => rule.objectId === "rule-1");
assert.strictEqual(executedRule.status, "failed");
assert.strictEqual(executedRule.officialCases, 2);
assert.strictEqual(executedRule.failedCases, 1);
assert(Planner.toCsv(executed).includes("Escenarios propuestos"));

console.log("Plan de pruebas por impacto: todas las pruebas pasaron.");
