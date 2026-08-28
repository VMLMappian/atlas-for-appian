/* Pruebas del módulo de IA (jsonToModel, ramas, casos límite) — node test/ai_test.js */
'use strict';
require('../js/parser.js');
const AI = require('../js/ai.js');

let failures = 0;
function check(label, cond, extra) {
  console.log((cond ? 'OK  ' : 'FAIL') + ' ' + label + (extra ? ' — ' + extra : ''));
  if (!cond) failures++;
}

const aiOut = {
  name: 'SolicitudDeVacaciones',
  description: 'Solicitud con aprobación y notificación.',
  inputs: [
    { name: 'empleado', type: 'Text' },
    { name: 'dias', type: 'Number' },
    { name: 'listaMotivos', type: 'Text', isArray: true }
  ],
  steps: [
    { name: 'Solicitar vacaciones', type: 'userInput', assignee: 'Empleado', description: 'El empleado introduce la solicitud' },
    { name: 'Revisar solicitud', type: 'userTask', assignee: 'Jefe de departamento', description: 'Revisión de la solicitud' },
    { name: '¿Aprobada?', type: 'exclusive', assignee: '', description: 'Condición de aprobación' },
    { name: 'Registrar vacaciones en el sistema', type: 'script', assignee: '', description: 'Registro automático' },
    { name: 'Notificar empleado', type: 'email', assignee: '', description: 'Correo de confirmación' },
    { name: 'Notificar rechazo', type: 'email', assignee: '', description: 'Correo de rechazo' },
    { name: 'En paralelo', type: 'parallel', assignee: '', description: 'Acciones simultáneas' },
    { name: 'Actualizar calendario', type: 'script', assignee: '', description: 'Actualización del calendario' },
    { name: 'Archivar expediente', type: 'script', assignee: '', description: 'Archivado' },
    { name: 'Comprobar asignación', type: 'timer', assignee: '', description: 'Tras 5 días' }
  ],
  branches: [
    { gateway: 2, kind: 'exclusive', condition: '¿La solicitud está aprobada?', a: [3, 4], b: [5], after: 6 },
    { gateway: 6, kind: 'parallel', condition: '', a: [7, 8], b: [], after: 9 }
  ]
};

const res = AI.jsonToModel(aiOut, []);
check('sin avisos en el caso feliz', res.warnings.length === 0, JSON.stringify(res.warnings));
check('12 nodos (Inicio+10 pasos+Fin)', res.model.nodes.length === 12, String(res.model.nodes.length));
check('3 inputs con tipos', res.model.inputs.length === 3 && res.model.inputs[2].isArray === true);

const nameOf = id => { const n = res.model.nodes.find(n => n.id === id); return n ? n.name : '?'; };
const conns = res.model.connections;
const has = (from, to, cond) => conns.some(c => nameOf(c.from) === from && nameOf(c.to) === to && (cond === undefined || c.condition === cond));

check('Inicio -> Solicitar vacaciones', has('Inicio', 'Solicitar vacaciones'));
check('exclusive -> rama Sí [Registrar]', has('¿La solicitud está aprobada?', 'Registrar vacaciones en el sistema', 'Sí'));
check('exclusive -> rama No [Notificar rechazo]', has('¿La solicitud está aprobada?', 'Notificar rechazo', 'No'));
check('rama A encadena Registrar -> Notificar', has('Registrar vacaciones en el sistema', 'Notificar empleado'));
check('rama A termina en paralelo', has('Notificar empleado', 'En paralelo'));
check('rama B termina en paralelo', has('Notificar rechazo', 'En paralelo'));
check('parallel -> Actualizar', has('En paralelo', 'Actualizar calendario'));
check('rama paralela se encadena', has('Actualizar calendario', 'Archivar expediente'));
check('paralelo converge en timer', has('Archivar expediente', 'Comprobar asignación'));
check('timer -> Fin', has('Comprobar asignación', 'Fin'));

const orphans = res.model.nodes.filter(n => n.type !== 'start' && !conns.some(c => c.from === n.id || c.to === n.id));
check('0 huérfanos', orphans.length === 0, orphans.map(o => o.name).join(','));
check('roles derivados (2)', res.model.roles.length === 2, res.model.roles.map(r => r.role + '=' + r.value).join(', '));

/* Casos límite */
const fenced = AI.extractJson('```json\n' + JSON.stringify({ name: 'X', steps: [{ name: 'A' }] }) + '\n```');
check('extractJson quita fences de markdown', fenced.startsWith('{'));

const broken = AI.jsonToModel({ steps: [{ name: 'A', type: 'bogus' }], branches: [{ gateway: 9, a: [0] }] }, []);
check('caso roto: avisa y sigue', broken.warnings.length >= 1 && broken.model.nodes.length === 3, JSON.stringify(broken.warnings));

const es = AI.jsonToModel({ steps: [{ name: 'Revisar', type: 'tarea de usuario' }] }, []);
check('tipo en español «tarea de usuario» -> userTask', es.model.nodes[1].type === 'userTask', es.model.nodes[1].type);

const noSteps = AI.jsonToModel({ name: 'X' }, []);
check('sin pasos -> null', noSteps === null);

const dup = AI.jsonToModel({ steps: [{ name: 'Revisar', type: 'userTask' }, { name: 'Revisar', type: 'userTask' }] }, []);
check('nombres duplicados se desambiguan', dup.model.nodes[1].name === 'Revisar' && dup.model.nodes[2].name === 'Revisar 2');

/* Compuerta con más de dos ramas (options) */
const multi = AI.jsonToModel({
  name: 'ClasificarSolicitudes',
  steps: [
    { name: 'Clasificar solicitud', type: 'script' },
    { name: '¿Tipo de solicitud?', type: 'exclusive' },
    { name: 'Tarea tipo 1', type: 'userTask' },
    { name: 'Tarea tipo 2', type: 'userTask' },
    { name: 'Tarea tipo 3', type: 'userTask' },
    { name: 'Escribir en el record', type: 'script' },
    { name: 'Enviar correo', type: 'email' }
  ],
  branches: [
    { gateway: 1, kind: 'exclusive', condition: '¿Tipo de solicitud?', options: [[2], [3], [4]], labels: ['Tipo 1', 'Tipo 2', 'Tipo 3'], after: 5 }
  ]
}, []);
check('options: 3 ramas creadas', multi.model.nodes.some(n => n.type === 'exclusive' && n.gateway && n.gateway.branches.length === 3), JSON.stringify(multi.model.nodes.find(n => n.type === 'exclusive').gateway.branches));
const mc = multi.model.connections;
const mname = id => { const n = multi.model.nodes.find(x => x.id === id); return n ? n.name : '?'; };
check('options: compuerta -> 3 ramas con condiciones', mc.filter(c => mname(c.from) === '¿Tipo de solicitud?').map(c => mname(c.to) + '=' + c.condition).join(',') === 'Tarea tipo 1=Tipo 1,Tarea tipo 2=Tipo 2,Tarea tipo 3=Tipo 3', JSON.stringify(mc.filter(c => mname(c.from) === '¿Tipo de solicitud?').map(c => mname(c.to) + '=' + c.condition)));
check('options: las 3 ramas convergen en «Escribir en el record»', mc.filter(c => mname(c.to) === 'Escribir en el record' && mname(c.from) !== '¿Tipo de solicitud?').length === 3, JSON.stringify(mc.filter(c => mname(c.to) === 'Escribir en el record').map(c => mname(c.from))));
check('options: sin avisos', multi.warnings.length === 0, JSON.stringify(multi.warnings));

/* Mensajes de error accionables para la conexión */
check('providerHelp de Ollama menciona ollama pull', /ollama pull/.test(AI.providerHelp('ollama')), AI.providerHelp('ollama'));
check('providerHelp de Anthropic menciona la clave', /clave/i.test(AI.providerHelp('anthropic')));

console.log(failures ? '\n' + failures + ' FALLO(S)' : '\nTODO OK');
process.exit(failures ? 1 : 0);
