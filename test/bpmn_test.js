/* Pruebas del importador BPMN — node test/bpmn_test.js */
'use strict';
const P = require('../js/parser.js');
const G = require('../js/generator.js');
const B = require('../js/bpmn.js');

let failures = 0;
function check(label, cond, extra) {
  console.log((cond ? 'OK  ' : 'FAIL') + ' ' + label + (extra ? ' — ' + extra : ''));
  if (!cond) failures++;
}

/* 1. Round-trip con nuestra propia exportación BPMN */
const src = P.parse('Proceso de compra. Inputs: importe (número). El gestor de compras crea el pedido. El director aprueba el pedido. Si el importe supera 10000, el comité de compras revisa el pedido. Si no, se continúa. Se envía el pedido al proveedor. Fin.');
const xml = G.toBPMN(src.model);
const imp = B.parseBpmn(xml);
check('roundtrip: modelo creado', !!imp && !!imp.model, imp && imp.warnings.join(' | '));
check('roundtrip: mismo número de nodos', imp.model.nodes.length === src.model.nodes.length, String(imp.model.nodes.length) + ' vs ' + src.model.nodes.length);
check('roundtrip: mismo número de conexiones', imp.model.connections.length === src.model.connections.length, String(imp.model.connections.length) + ' vs ' + src.model.connections.length);
check('roundtrip: tipo email conservado', !!imp.model.nodes.find(n => n.type === 'email'), imp.model.nodes.map(n => n.type).join(','));
check('roundtrip: asignaciones conservadas', imp.model.nodes.some(n => n.assignee === 'Director'), imp.model.nodes.map(n => n.assignee).join('|'));
check('roundtrip: asignación de nodo script conservada', imp.model.nodes.some(n => n.type === 'script' && n.assignee === 'Gestor de compras'), imp.model.nodes.map(n => n.type + '=' + n.assignee).join('|'));
check('roundtrip: condiciones Sí/No conservadas', imp.model.connections.filter(c => c.condition).length === src.model.connections.filter(c => c.condition).length, JSON.stringify(imp.model.connections.map(c => c.condition)));
check('roundtrip: nombre del proceso', imp.model.name === src.model.name, imp.model.name + ' vs ' + src.model.name);

/* 2. BPMN externo (Camunda: prefijos, autocerradas, conditionExpression) */
const ext = '<?xml version="1.0" encoding="UTF-8"?>\n' +
  '<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL" xmlns:camunda="http://camunda.org/schema/1.0/bpmn" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" id="d1">\n' +
  '  <process id="p1" name="Alta de cliente" isExecutable="true">\n' +
  '    <startEvent id="s1" name="Inicio"/>\n' +
  '    <userTask id="u1" name="Revisar datos" camunda:assignee="analista"/>\n' +
  '    <exclusiveGateway id="g1" name="¿Correcto?"/>\n' +
  '    <sequenceFlow id="f1" sourceRef="s1" targetRef="u1"/>\n' +
  '    <sequenceFlow id="f2" sourceRef="u1" targetRef="g1"/>\n' +
  '    <sequenceFlow id="f3" sourceRef="g1" targetRef="u2">\n' +
  '      <conditionExpression xsi:type="tFormalExpression">correcto == true</conditionExpression>\n' +
  '    </sequenceFlow>\n' +
  '    <userTask id="u2" name="Registrar"/>\n' +
  '    <endEvent id="e1" name="Fin"/>\n' +
  '    <sequenceFlow id="f4" sourceRef="u2" targetRef="e1"/>\n' +
  '  </process>\n' +
  '</definitions>';
const imp2 = B.parseBpmn(ext);
check('externo: nodos importados (5)', imp2.model.nodes.length === 5, String(imp2.model.nodes.length));
check('externo: condición leída', imp2.model.connections.some(c => c.condition === 'correcto == true'), JSON.stringify(imp2.model.connections.map(c => c.condition)));
check('externo: assignee camunda', imp2.model.nodes.some(n => n.assignee === 'analista'), imp2.model.nodes.map(n => n.assignee).join('|'));
check('externo: rol derivado', imp2.model.roles.some(r => r.role === 'analista'), JSON.stringify(imp2.model.roles));
check('externo: compuerta exclusiva', imp2.model.nodes.some(n => n.type === 'exclusive'), imp2.model.nodes.map(n => n.type).join(','));

/* 3. Temporizador */
const tmr = '<definitions><process id="p" name="P"><startEvent id="s"/><intermediateCatchEvent id="t" name="Esperar 5 días"><timerEventDefinition/></intermediateCatchEvent><endEvent id="e"/><sequenceFlow sourceRef="s" targetRef="t"/><sequenceFlow sourceRef="t" targetRef="e"/></process></definitions>';
const imp3 = B.parseBpmn(tmr);
check('timer: tipo timer importado', imp3.model.nodes.some(n => n.type === 'timer'), imp3.model.nodes.map(n => n.type).join(','));

/* 4. Casos inválidos */
check('sin <process>: null', B.parseBpmn('<foo/>') === null);
const broken = B.parseBpmn('<definitions><process id="p"><startEvent id="s"/><sequenceFlow sourceRef="s" targetRef="desconocido"/></process></definitions>');
check('conexión rota: se ignora con aviso', broken.model.connections.length === 0 && broken.warnings.length > 0, JSON.stringify(broken.warnings));

/* 5. Entidades XML en nombres, atributos y condiciones */
const entities = B.parseBpmn('<definitions><process id="p" name="Compras &amp; pagos"><startEvent id="s" name="Inicio"/><exclusiveGateway id="g" name="Importe &gt; límite"/><endEvent id="e" name="Fin"/><sequenceFlow sourceRef="s" targetRef="g"/><sequenceFlow sourceRef="g" targetRef="e"><conditionExpression>importe &lt; 2000 &amp;&amp; activo</conditionExpression></sequenceFlow></process></definitions>');
check('entidades XML: nombre decodificado', entities.model.description.includes('Compras & pagos'), entities.model.description);
check('entidades XML: atributo decodificado', entities.model.nodes.some(n => n.name === 'Importe > límite'), entities.model.nodes.map(n => n.name).join(' | '));
check('entidades XML: condición decodificada', entities.model.connections.some(c => c.condition === 'importe < 2000 && activo'), JSON.stringify(entities.model.connections.map(c => c.condition)));

console.log(failures ? '\n' + failures + ' FALLO(S)' : '\nTODO OK');
process.exit(failures ? 1 : 0);
