/* Pruebas del parser por reglas — node test/parser_test.js */
'use strict';
const P = require('../js/parser.js');

let failures = 0;
function check(label, cond, extra) {
  console.log((cond ? 'OK  ' : 'FAIL') + ' ' + label + (extra ? ' — ' + extra : ''));
  if (!cond) failures++;
}

const EXAMPLES = {
  vacaciones: 'Proceso de solicitud de vacaciones. Inputs: empleado (texto), dias (número), fechaInicio (fecha), motivo (texto). El empleado solicita vacaciones. El jefe de departamento revisa la solicitud. Si la solicitud está aprobada, RRHH registra las vacaciones en el sistema y notifica al empleado. Si no, se notifica el rechazo al empleado. En paralelo se actualiza el calendario y se archiva el expediente. Tras 5 días se comprueba la correcta asignación. Fin.',
  compra: 'Proceso de compra. Inputs: pedido (documento), proveedor (texto), importe (número). El gestor de compras crea el pedido. El director aprueba el pedido. Si el importe supera 10000, el comité de compras revisa el pedido. Si no, se continúa. Se envía el pedido al proveedor. Fin.',
  incidencia: 'Proceso de gestión de incidencias. Inputs: incidencia (texto), prioridad (texto). El técnico registra la incidencia. Si es urgente, se notifica al responsable. El técnico resuelve la incidencia y actualiza el estado. Fin.',
  alta: 'Proceso de alta de empleado. Inputs: nombre (texto), dni (texto), puesto (texto). RRHH crea el expediente. En paralelo se genera la tarjeta y se da de alta en nómina. Después, se notifica al empleado. Fin.'
};

for (const [k, t] of Object.entries(EXAMPLES)) {
  const r = P.parse(t);
  const orphan = r.model.nodes.filter(n => n.type !== 'start' && !r.model.connections.some(c => c.from === n.id || c.to === n.id));
  check('ejemplo ' + k + ': 0 avisos, 0 huérfanos', r.warnings.length === 0 && orphan.length === 0,
    r.warnings.join(' | ') + ' huérfanos:' + orphan.map(n => n.name).join(','));
}

/* Caso del usuario: información de una regla -> dos pasos script */
const regla = P.parse('Proceso para rellenar un documento de word con información traida de una regla.');
const names = regla.model.nodes.map(n => n.name);
check('regla: genera 4 nodos (Inicio+2+Fin)', regla.model.nodes.length === 4, String(regla.model.nodes.length));
check('regla: paso previo «Obtener información de la regla»', names.includes('Obtener información de la regla'), names.join(' | '));
check('regla: paso «Rellenar documento de word»', names.includes('Rellenar documento de word'), names.join(' | '));
check('regla: ambos script y sin avisos', regla.model.nodes.filter(n => n.type === 'script').length === 2 && regla.warnings.length === 0,
  'avisos:' + JSON.stringify(regla.warnings));
check('regla: flujo Inicio->Obtener->Rellenar->Fin', regla.model.connections.length === 3, String(regla.model.connections.length));

/* Variantes de la referencia a la regla */
const v1 = P.parse('El proceso obtiene los datos de la regla y rellena el informe. Fin.');
check('variante «datos de la regla»: obtener + rellenar', v1.model.nodes.filter(n => n.type === 'script').length === 2 && v1.model.nodes[1].name === 'Obtener datos de la regla' && v1.model.nodes[2].name === 'Rellenar informe', v1.model.nodes.map(n => n.name).join(' | '));
const v2 = P.parse('Proceso para generar el certificado usando la regla de cálculo. Fin.');
check('variante «usando la regla»: paso previo + nombre limpio', v2.model.nodes.some(n => n.name === 'Obtener información de la regla') && v2.model.nodes.some(n => n.name === 'Generar certificado'), v2.model.nodes.map(n => n.name).join(' | '));

/* Títulos */
const titulo = P.parse('Proceso de compra.');
check('título sin acción: solo Inicio+Fin', titulo.model.nodes.length === 2, String(titulo.model.nodes.length));
const accion = P.parse('Proceso para aprobar solicitudes de crédito.');
check('título con acción: nodo userTask', accion.model.nodes.some(n => n.type === 'userTask' && n.name === 'Aprobar solicitudes de crédito'), accion.model.nodes.map(n => n.name).join(' | '));

/* Nombre limpio con complemento «con datos…» en frase normal */
const limpio = P.parse('El sistema genera el informe con los datos del mes. Fin.');
check('nombre sin complemento «con los datos»', limpio.model.nodes.some(n => n.name === 'Generar informe'), limpio.model.nodes.map(n => n.name).join(' | '));

/* Tiempos verbales: futuro y subjuntivo (con y sin tilde) */
const fut = P.parse('El usuario subirá la solicitud. El sistema leerá el documento con IA y lo clasificará. Una vez termine, se notifica. Fin.');
check('futuro: «subirá» -> userInput', fut.model.nodes.some(n => n.name === 'Subir solicitud' && n.type === 'userInput'), fut.model.nodes.map(n => n.name + ':' + n.type).join(' | '));
check('futuro: «leerá con IA» -> script', fut.model.nodes.some(n => n.name === 'Leer documento con IA' && n.type === 'script'), fut.model.nodes.map(n => n.name + ':' + n.type).join(' | '));
check('futuro: «clasificará» reconocido', fut.model.nodes.some(n => n.name.startsWith('Clasificar')), fut.model.nodes.map(n => n.name).join(' | '));
check('subjuntivo «termine» no crea nodo', fut.warnings.length === 0 && !fut.model.nodes.some(n => n.name.startsWith('Terminar')), fut.model.nodes.map(n => n.name).join(' | ') + ' avisos:' + JSON.stringify(fut.warnings));

/* Correo con destinatario: nombre completo «Enviar correo al gestor» */
const mail = P.parse('Se enviará un correo al gestor para avisar de la nueva solicitud.');
check('correo: nombre completo y asignado', mail.model.nodes.some(n => n.type === 'email' && n.name === 'Enviar correo al gestor' && n.assignee === 'Gestor'), mail.model.nodes.map(n => n.name + ' (' + n.assignee + ')').join(' | '));

/* Clasificación por tipos: compuerta exclusiva con N ramas */
const cls = P.parse('Proceso para la creación de una solicitud. Primero el usuario subirá una solicitud en PDF, esta solicitud se leerá con IA y se clasificará según el tipo, hay 3 tipos. Cada tipo tendrá una tarea diferente, y una vez termine se escribirá en el record de solicitud la información y se enviará un correo al gestor para avisar de la nueva solicitud.');
const gw = cls.model.nodes.find(n => n.type === 'exclusive');
const fromGw = cls.model.connections.filter(c => c.from === gw.id);
check('clasificación: 0 avisos', cls.warnings.length === 0, JSON.stringify(cls.warnings));
check('clasificación: nodo «Clasificar solicitud» script', cls.model.nodes.some(n => n.name === 'Clasificar solicitud' && n.type === 'script'), cls.model.nodes.map(n => n.name).join(' | '));
check('clasificación: compuerta «¿Tipo de solicitud?»', gw && gw.name === '¿Tipo de solicitud?', gw && gw.name);
check('clasificación: 3 ramas con condiciones Tipo 1/2/3', fromGw.length === 3 && fromGw.map(c => c.condition).join(',') === 'Tipo 1,Tipo 2,Tipo 3', JSON.stringify(fromGw.map(c => c.condition)));
check('clasificación: tareas tipo 1/2/3', ['Tarea tipo 1', 'Tarea tipo 2', 'Tarea tipo 3'].every(n => cls.model.nodes.some(x => x.name === n)), cls.model.nodes.map(n => n.name).join(' | '));
const merge = cls.model.nodes.find(n => n.name === 'Escribir en el record de solicitud');
const mergeIns = cls.model.connections.filter(c => c.to === merge.id);
check('clasificación: las 3 ramas convergen en «Escribir en el record…»', mergeIns.length === 3, JSON.stringify(mergeIns.map(c => c.from)));
check('clasificación: correo final al gestor', cls.model.nodes.some(n => n.type === 'email' && n.name === 'Enviar correo al gestor'), cls.model.nodes.map(n => n.name).join(' | '));
check('clasificación: todos los nodos conectados (0 huérfanos)', cls.model.nodes.filter(n => n.type !== 'start' && !cls.model.connections.some(c => c.from === n.id || c.to === n.id)).length === 0, '');

/* Clasificación sin «Cada tipo»: ramas directas y siguiente nodo como continuación */
const cls2 = P.parse('Se clasifica según el tipo, hay 2 tipos. Después se archiva el expediente.');
const gw2 = cls2.model.nodes.find(n => n.type === 'exclusive');
check('clasificación 2 tipos sin «Cada tipo»', gw2 && cls2.model.connections.filter(c => c.from === gw2.id).length === 2 && cls2.model.connections.some(c => c.to === cls2.model.nodes.find(n => n.name === 'Archivar expediente').id && c.from !== gw2.id), '');

console.log(failures ? '\n' + failures + ' FALLO(S)' : '\nTODO OK');
process.exit(failures ? 1 : 0);
