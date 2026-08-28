/* Pruebas de plantillas y expresiones Appian — node test/templates_test.js */
'use strict';
const P = require('../js/parser.js');
const T = require('../js/templates.js');
const EX = require('../js/expressions.js');

let failures = 0;
function check(label, cond, extra) {
  console.log((cond ? 'OK  ' : 'FAIL') + ' ' + label + (extra ? ' — ' + extra : ''));
  if (!cond) failures++;
}

/* ---------- Plantillas ---------- */
check('hay 5 plantillas', T.LIST.length === 5, String(T.LIST.length));

T.LIST.forEach(tpl => {
  const m = P.sanitizeModel(T.build(tpl.key));
  const ids = new Set(m.nodes.map(n => n.id));
  const bad = m.connections.filter(c => !ids.has(c.from) || !ids.has(c.to));
  const dup = m.connections.filter((c, i) => m.connections.findIndex(x => x.from === c.from && x.to === c.to) !== i);
  check('plantilla ' + tpl.key + ': start y end', m.nodes.some(n => n.type === 'start') && m.nodes.some(n => n.type === 'end'));
  check('plantilla ' + tpl.key + ': conexiones válidas y sin duplicados', bad.length === 0 && dup.length === 0, 'malas:' + bad.length + ' dup:' + dup.length);
  check('plantilla ' + tpl.key + ': nombre definido', !!m.name && m.name !== 'ProcesoNuevo');
  const start = m.nodes.find(n => n.type === 'start');
  const reach = new Set([start.id]);
  let changed = true;
  while (changed) {
    changed = false;
    m.connections.forEach(c => {
      if (reach.has(c.from) && !reach.has(c.to)) { reach.add(c.to); changed = true; }
    });
  }
  const unreachable = m.nodes.filter(n => !reach.has(n.id));
  check('plantilla ' + tpl.key + ': flujo conectado', unreachable.length === 0, unreachable.map(n => n.name).join(','));
  check('plantilla ' + tpl.key + ': roles con valor', (m.roles || []).every(r => !!r.value), JSON.stringify(m.roles));
});

/* ---------- Expresiones ---------- */
const m = P.sanitizeModel(T.build('vacaciones'));
const filled = EX.fillDefaults(m);
check('expresiones: rellena los nodos que lo necesitan', filled >= 4, 'rellenó ' + filled);
check('expresiones: script con rule! o a!localVariables', m.nodes.filter(n => n.type === 'script').every(n => /rule!|a!localVariables/.test(n.expression || '')), JSON.stringify(m.nodes.filter(n => n.type === 'script').map(n => n.expression)));
check('expresiones: compuerta con condición pv!', m.nodes.filter(n => n.type === 'exclusive').every(n => /^pv!/.test(n.expression || '')), JSON.stringify(m.nodes.filter(n => n.type === 'exclusive').map(n => n.expression)));
check('expresiones: correo con user(cons!)', m.nodes.filter(n => n.type === 'email').every(n => /user\(cons!/.test(n.expression || '')), JSON.stringify(m.nodes.filter(n => n.type === 'email').map(n => n.expression)));
check('expresiones: asignación de tarea de usuario', EX.assignmentFor(m.nodes.find(n => n.type === 'userTask'), m) === 'user(cons!JEFE_DE_DEPARTAMENTO)', EX.assignmentFor(m.nodes.find(n => n.type === 'userTask'), m));
check('expresiones: idempotente (segunda pasada rellena 0)', EX.fillDefaults(m) === 0);

/* Regla en script: pre-rellenado con rule! */
const regla = P.parse('Proceso para rellenar un documento de word con información traida de una regla.');
const mr = P.sanitizeModel(regla.model);
EX.fillDefaults(mr);
const obtiene = mr.nodes.find(n => n.name === 'Obtener información de la regla');
check('expresiones: nodo de regla con rule!', obtiene && /rule!obtenerInformacionDeLaRegla/.test(obtiene.expression || ''), obtiene && obtiene.expression);

/* Duración de temporizador */
check('expresiones: duración days(5)', EX.durationFrom({ description: 'Tras 5 días se comprueba', name: 'Esperar' }) === 'days(5)', EX.durationFrom({ description: 'Tras 5 días se comprueba', name: 'Esperar' }));
check('expresiones: duración por defecto', EX.durationFrom({ description: 'Esperar', name: 'Esperar' }) === 'days(1)', EX.durationFrom({ description: 'Esperar', name: 'Esperar' }));

/* Condición de compuerta con comparación */
const gw = EX.conditionFrom({ name: '¿El importe supera 10000?', description: 'Si el importe supera 10000' }, { inputs: [{ name: 'importe', type: 'Number' }] });
check('expresiones: condición con importe', gw === 'pv!importe > 10000', gw);

console.log(failures ? '\n' + failures + ' FALLO(S)' : '\nTODO OK');
process.exit(failures ? 1 : 0);
