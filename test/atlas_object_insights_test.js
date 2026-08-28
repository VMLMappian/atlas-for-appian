"use strict";

const assert = require("assert");
const Insights = require("../js/atlas-object-insights.js");

function constantXml(name, type, value, environmentSpecific = false) {
  return `<contentHaul><constant><name>${name}</name><description>Configuración de prueba</description><typedValue><type><name>${type}</name></type><value>${value}</value></typedValue><isEnvironmentSpecific>${environmentSpecific}</isEnvironmentSpecific></constant></contentHaul>`;
}

function webApiXml() {
  return `<webApiHaul xmlns:a="urn:appian"><webApi a:uuid="api-1" name="APP Consultar solicitud"><a:description>Consulta una solicitud</a:description><a:expression><![CDATA[a!localVariables(
    local!body: a!fromJson(http!request.body),
    local!id: index(http!request.queryParameters, "id", null),
    local!token: http!request.headers.clientToken,
    a!httpResponse(
      statusCode: 200,
      headers: { a!httpHeader(name: "Content-Type", value: "application/json") },
      body: a!toJson({ result: local!id })
    )
  )]]></a:expression><a:urlAlias>consultarSolicitud</a:urlAlias><a:httpMethod>POST</a:httpMethod><a:requestBodyType>JSON</a:requestBodyType><a:loggingEnabled>true</a:loggingEnabled></webApi><typedValue><type><name>WebApiRequest?list</name></type><value><el><a:body>{"customerId":1,"active":true}</a:body></el></value></typedValue><roleMap><role name="web_api_viewer"><groups><groupUuid>group-1</groupUuid></groups></role></roleMap></webApiHaul>`;
}

function aiSkillXml() {
  const content = {
    ai_skill_type: "unstructured_doc_extraction",
    models: [
      {
        type: "genAI",
        model: "appian/example-model",
        operation_mode: "TEXT",
        prompt:
          "Extrae únicamente estos campos:\n- nombre(nombre):\n- fecha(fecha):\nDevuelve {\"resultado\": \"\"}",
        temperature: 5,
        examples: [],
        extended_thinking: true,
      },
    ],
    featuresEnabled: ["CUSTOM_ENTITY_EXTRACTION"],
  };
  return `<aiSkillRemoteHaul><remoteDesignObject><name>APP Extraer documento</name><content><![CDATA[${JSON.stringify(content)}]]></content><exportVersion>1.0</exportVersion></remoteDesignObject></aiSkillRemoteHaul>`;
}

const group = { id: "group-1", uuid: "group-1", name: "APP Usuarios API", type: "group", uses: [] };

const plainConstant = {
  id: "constant-1",
  type: "constant",
  name: "APP_CONS_MAX_RESULTS",
  description: "Número máximo de resultados",
  code: constantXml("APP_CONS_MAX_RESULTS", "int", "25", true),
  inputs: [],
  uses: [],
  meta: {},
};
const plain = Insights.analyze(plainConstant, [plainConstant]);
assert.strictEqual(plain.title, "Valor y configuración de la constante");
assert(plain.facts.some((item) => item.label === "Tipo de dato" && item.value === "Integer"));
assert(plain.facts.some((item) => item.label === "Específica del entorno" && item.value === "Sí"));
assert.deepStrictEqual(plain.sections[0].items, ["25"]);
assert(plain.code && plain.code.open === false);

const groupConstant = Insights.parseConstantSource(
  constantXml("APP_CONS_API_GROUP", "Group", "group-1"),
  { name: "APP_CONS_API_GROUP", description: "Grupo con acceso" },
  [group],
);
assert.deepStrictEqual(groupConstant.values, ["APP Usuarios API"]);

const secret = Insights.analyze(
  {
    ...plainConstant,
    name: "APP_CONS_SERVICE_PASSWORD",
    description: "Credencial técnica",
    code: constantXml("APP_CONS_SERVICE_PASSWORD", "Text?list", "<el>service-user</el><el>not-a-real-secret</el>"),
  },
  [],
);
assert.strictEqual(secret.sections[0].sensitive, true);
assert.deepStrictEqual(secret.sections[0].items, ["••••••••", "••••••••"]);
assert.strictEqual(secret.code, null);

const apiObject = {
  id: "api-1",
  uuid: "api-1",
  type: "webapi",
  name: "APP Consultar solicitud",
  description: "Consulta una solicitud",
  code: webApiXml(),
  inputs: [],
  uses: [],
  meta: {},
};
const api = Insights.analyze(apiObject, [apiObject, group]);
assert(api.facts.some((item) => item.label === "Método" && item.value === "POST"));
assert(api.facts.some((item) => item.value === "/suite/webapi/consultarSolicitud"));
assert(api.io.some((item) => item[0] === "id" && item[1] === "Query parameter"));
assert(api.io.some((item) => item[0] === "clientToken" && item[1] === "HTTP header"));
assert(api.io.some((item) => item[0] === "customerId" && item[1] === "Request body"));
assert(api.io.some((item) => item[0] === "result" && item[2] === "OUTPUT"));
assert(api.sections.some((section) => section.title === "Seguridad exportada" && section.items[0].includes("APP Usuarios API")));
assert(api.code.open && api.code.content.includes("a!httpResponse"));
assert(!api.code.content.includes("<webApiHaul"));

const aiParsed = Insights.parseAiSkillSource(aiSkillXml());
assert.strictEqual(aiParsed.skillType, "unstructured doc extraction");
assert.strictEqual(aiParsed.model, "appian/example-model");
assert(aiParsed.entityFields.includes("nombre"));
assert(aiParsed.entityFields.includes("fecha"));
const ai = Insights.analyze(
  {
    id: "ai-1",
    type: "aiSkill",
    name: "APP Extraer documento",
    description: "Extrae datos",
    code: aiSkillXml(),
    inputs: [],
    uses: [],
    meta: { aiSkill: aiParsed },
  },
  [],
);
assert.strictEqual(ai.code.title, "Prompt configurado");
assert(ai.code.content.includes("Extrae únicamente"));
assert(ai.io.some((item) => item[0] === "nombre" && item[2] === "OUTPUT"));

console.log("Interpretación especializada de objetos: todas las pruebas pasaron.");
