"use strict";
const assert = require("assert");
const Impact = require("../js/atlas-impact.js");
const objects = [
 {id:"r",type:"expression",name:"rule_total",code:"a!queryRecordType(recordType!RT, fields: a!selectionFields())"},
 {id:"i",type:"interface",name:"SAIL_View",uses:["rule_total"],code:"rv!record"},
 {id:"c",type:"constant",name:"APP_URL",code:"https://dev.example.com"},
 {id:"p",type:"process",name:"PM_Main",uses:["SAIL_View"]},
 {id:"legacy",type:"integration",name:"APP_INT_Legacy",code:"<preferredEditor>legacy</preferredEditor>"},
 {id:"secret",type:"constant",name:"APP_API_TOKEN",code:"<constant><isEnvironmentSpecific>true</isEnvironmentSpecific><typedValue><type><name>string</name></type><value>real-secret-value</value></typedValue></constant>"},
 {id:"old",type:"expression",name:"APP_ER_Calculo_OLD",code:"1+1"},
];
const plan=Impact.testPlan(objects,null);
assert.strictEqual(plan[0].tested,false);
assert(plan[0].consumers>=1);
const env=Impact.environment(objects,{customizationFiles:[]});
assert(env.rows.some(x=>x.object.name==="APP_URL"));
assert(env.rows.find(x=>x.object.name==="APP_URL").values.length === 0 || !env.rows.find(x=>x.object.name==="APP_URL").values[0].includes("dev.example.com"));
assert.strictEqual(env.rows.find(x=>x.object.name==="APP_URL").explicit,false);
assert.strictEqual(env.rows.find(x=>x.object.name==="APP_API_TOKEN").explicit,true);
assert(!JSON.stringify(env).includes("real-secret-value"));
assert(env.template.includes("<CONFIGURE_IN_TARGET_ENVIRONMENT>"));
const unused=Impact.unused(objects,{edges:[{to:"rule_total"},{to:"SAIL_View"}],external:[]});
assert(unused.some(x=>x.object.name==="APP_URL"));
assert(unused.find(x=>x.object.name==="APP_URL").plan.includes("retirar"));
assert(unused.find(x=>x.object.name==="APP_URL").evidence.includes("sin consumidor"));
assert(unused.find(x=>x.object.name==="APP_URL").classification === "Evidencia insuficiente");
assert(unused.find(x=>x.object.name==="APP_ER_Calculo_OLD").classification === "Probablemente sin uso");
const entries=Impact.unused([{id:"api-entry",type:"webapi",name:"Public API"}],{edges:[]});
assert.strictEqual(entries[0].classification,"Punto de entrada externo");
const migration=Impact.migration(objects,"25.3");
assert(migration.length>=1);
assert(migration.every(x=>["blocker","review"].includes(x.status)));
const contracts=Impact.apiContracts([{id:"api",type:"webapi",name:"Orders API",meta:{method:"POST",endpoint:"/orders"},code:"oauth connectedSystem Orders headers: X-Correlation-Id 401 403"},{id:"consumer",type:"interface",name:"Orders UI",uses:["Orders API"]}]);
assert.strictEqual(contracts[0].method,"POST");
assert.strictEqual(contracts[0].endpoint,"/orders");
assert(contracts[0].auth.toLowerCase().includes("oauth"));
assert(contracts[0].consumers.includes("Orders UI"));
assert(Impact.postmanCollection([{type:"webapi",name:"Orders API",meta:{endpoint:"/orders"},code:""}]).item.length===1);
const integration=Impact.apiContracts([{id:"int",type:"integration",name:"Send Order",code:"<namedTypedValue><name>orderId</name><type><name>int</name></type></namedTypedValue><sharedConfigParameters><relativePath>orders</relativePath><authType>OAuth</authType></sharedConfigParameters><configParameters><method>PUT</method><timeout>15</timeout><body>{\"id\": ri!orderId}</body></configParameters><connectedSystemUuid>system-1</connectedSystemUuid>"}])[0];
assert.strictEqual(integration.method,"PUT");
assert.strictEqual(integration.endpoint,"/orders");
assert(integration.inputs.includes("orderId (int)"));
assert(integration.failures.includes("timeout configurado: 15 s"));
console.log("Impacto, entorno, pruebas, huérfanos y migración: todas las pruebas pasaron.");
