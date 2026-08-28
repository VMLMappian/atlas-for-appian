"use strict";

const assert = require("assert");
const AtlasPackage = require("../js/atlas-package.js");
const Resilience = require("../js/atlas-process-resilience.js");

const xml = `
<process_model_port uuid="pm-1" schemaVersion="4">
  <processModel><meta><name><value>PM_Resilience</value></name></meta></processModel>
  <node uuid="start"><guiId>1</guiId><fname><value>Start Node</value></fname>
    <ac><local-id>core.0</local-id><name>Start Node</name><requires-user-interaction>true</requires-user-interaction></ac>
    <connections><connection><to>2</to><label><value></value></label></connection></connections>
    <escalations/><exception-flow/>
  </node>
  <node uuid="integration"><guiId>2</guiId><fname><value>Consultar ERP</value></fname>
    <ac><local-id>internal3.integration</local-id><name>Call Integration</name><requires-user-interaction>false</requires-user-interaction></ac>
    <connections><connection><to>3</to><label><value></value></label></connection></connections>
    <escalations/>
    <exception-flow><timer-trigger><schedule><interval><minutesExpr>=5</minutesExpr></interval></schedule></timer-trigger><connection><to>4</to></connection></exception-flow>
  </node>
  <node uuid="xor"><guiId>3</guiId><fname><value>¿Resultado correcto?</value></fname>
    <ac><local-id>core.4</local-id><name>XOR</name></ac>
    <connections><connection><to>4</to></connection></connections><escalations/><exception-flow/>
  </node>
  <node uuid="end"><guiId>4</guiId><fname><value>End Node</value></fname>
    <ac><local-id>core.1</local-id><name>End Node</name></ac><connections/><escalations/><exception-flow/>
  </node>
</process_model_port>`;

const process = AtlasPackage.processDetails(xml);
assert.strictEqual(process.parseComplete, true);
assert.strictEqual(process.nodes.length, 4);
assert.strictEqual(process.edges.length, 3, "la excepción no debe contarse como flujo normal");
assert.strictEqual(process.exceptionEdges.length, 1);
assert.strictEqual(process.nodes[1].activityClass, "Call Integration");
assert.strictEqual(process.nodes[1].hasExceptionFlow, true);
assert.strictEqual(process.nodes[1].exceptionDelay, "5 minutos");
assert.strictEqual(process.nodes[1].exceptionTarget, 4);

const protectedReport = Resilience.analyze({
  name: "PM_Resilience",
  meta: {
    processParseComplete: true,
    processNodes: process.nodes,
    processEdges: process.edges,
    processExceptionEdges: process.exceptionEdges,
  },
});
assert.strictEqual(protectedReport.stats.boundaries, 1);
assert.strictEqual(protectedReport.stats.protectedBoundaries, 1);
assert.strictEqual(protectedReport.stats.exceptionRoutes, 1);
assert.strictEqual(protectedReport.stats.brokenExceptionRoutes, 0);
assert.strictEqual(protectedReport.nodes[1].kind, "integration");
assert.strictEqual(protectedReport.nodes[1].hasOutcomeCheck, true);

const exposed = JSON.parse(JSON.stringify(process));
exposed.nodes[1].hasExceptionFlow = false;
exposed.nodes[1].exceptionTarget = null;
exposed.exceptionEdges = [];
exposed.edges = exposed.edges.filter((edge) => edge.from !== 2 || edge.to !== 3);
exposed.edges.push({ from: 2, to: 4, type: "normal" });
const exposedReport = Resilience.analyze({
  meta: {
    processParseComplete: true,
    processNodes: exposed.nodes,
    processEdges: exposed.edges,
    processExceptionEdges: exposed.exceptionEdges,
  },
});
assert.strictEqual(exposedReport.stats.unprotectedBoundaries, 1);
assert(
  exposedReport.checks.some((check) => check.id === "unprotected-boundary"),
);
assert(
  Resilience.findings({ name: "PM_Exposed", meta: {
    processParseComplete: true,
    processNodes: exposed.nodes,
    processEdges: exposed.edges,
    processExceptionEdges: [],
  }}).some((finding) => finding.ruleId.includes("unprotected-boundary")),
);

const cutBeforeEnd = xml.slice(0, xml.indexOf('<node uuid="end">'));
const partial = AtlasPackage.processDetails(cutBeforeEnd);
assert.strictEqual(partial.parseComplete, false);
const partialFindings = Resilience.findings({
  name: "PM_Parcial",
  meta: {
    processParseComplete: false,
    processNodes: partial.nodes,
    processEdges: partial.edges,
    processExceptionEdges: partial.exceptionEdges,
  },
});
assert.strictEqual(partialFindings.length, 1);
assert.strictEqual(partialFindings[0].severity, "info");
assert.strictEqual(partialFindings[0].confidence, "low");
assert(!partialFindings[0].ruleId.includes("missing-end"));

const completeWithoutEnd = Resilience.findings({
  name: "PM_SinFinal",
  meta: {
    processParseComplete: true,
    processNodes: process.nodes.filter((node) => node.localId !== "core.1"),
    processEdges: process.edges.filter((edge) => edge.to !== 4),
    processExceptionEdges: [],
  },
});
const missingEnd = completeWithoutEnd.find((finding) =>
  finding.ruleId.includes("missing-end"),
);
assert(missingEnd, "solo una estructura completa puede confirmar que falta el final");
assert.strictEqual(missingEnd.severity, "error");
assert.strictEqual(missingEnd.confidence, "high");

console.log("Resiliencia de procesos: todas las pruebas pasaron.");
