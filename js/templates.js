/* AppianTemplates: biblioteca de plantillas de procesos listas para usar.
 * Cada plantilla devuelve un modelo completo (mismo formato que AppianParser.parse)
 * construido con un pequeño builder para mantener las conexiones consistentes.
 * Sin DOM: ejecutable en Node.
 */
(function (root) {
  'use strict';

  /* Builder: añade nodos por clave, conecta por clave y registra roles sin duplicar. */
  function createBuilder(def) {
    const model = {
      name: def.name,
      description: def.description,
      inputs: (def.inputs || []).map((i, idx) => ({
        id: 'i' + (idx + 1), name: i.name, type: i.type, isArray: !!i.isArray, direction: i.direction || 'INPUT'
      })),
      nodes: [],
      connections: [],
      roles: []
    };
    const ids = {};
    let n = 0, c = 0, r = 0;

    const node = (key, type, name, opts) => {
      opts = opts || {};
      const id = 'n' + (++n);
      ids[key] = id;
      model.nodes.push({
        id, name, type,
        assignee: opts.assignee || '',
        description: opts.description || name,
        gateway: null,
        expression: opts.expression || '',
        nodeInputs: (opts.nodeInputs || []).map(x => ({ id: 'v' + (++c), variable: x.variable, localName: x.localName || x.variable })),
        nodeOutputs: (opts.nodeOutputs || []).map(x => ({ id: 'v' + (++c), variable: x.variable, localName: x.localName || x.variable }))
      });
      return id;
    };

    const conn = (fromKey, toKey, condition) => {
      const f = ids[fromKey], t = ids[toKey];
      if (f && t) model.connections.push({ id: 'c' + (++c), from: f, to: t, condition: condition || '' });
    };

    const role = (roleName, type, value) => {
      if (model.roles.some(x => x.role === roleName)) return;
      model.roles.push({ id: 'r' + (++r), role: roleName, type: type === 'User' ? 'User' : 'Group', value: value || '' });
    };

    return { model, node, conn, role };
  }

  /* ---------- Plantillas ---------- */

  function vacaciones() {
    const { model, node, conn, role } = createBuilder({
      name: 'SolicitudDeVacaciones',
      description: 'El empleado solicita días de vacaciones, el jefe de departamento los aprueba y RRHH registra y notifica el resultado.',
      inputs: [
        { name: 'empleado', type: 'Text' },
        { name: 'dias', type: 'Number' },
        { name: 'fechaInicio', type: 'Date' },
        { name: 'motivo', type: 'Text' }
      ]
    });
    role('Solicitante', 'User', 'user("solicitante@empresa.com")');
    role('Jefe de departamento', 'Group', 'cons!JEFE_DE_DEPARTAMENTO');
    role('RRHH', 'Group', 'cons!RRHH');
    node('start', 'start', 'Inicio');
    node('sol', 'userInput', 'Solicitar vacaciones', { assignee: 'Solicitante', description: 'El empleado introduce los días, la fecha de inicio y el motivo' });
    node('rev', 'userTask', 'Revisar solicitud', { assignee: 'Jefe de departamento', description: 'El jefe aprueba o rechaza la solicitud de vacaciones' });
    node('gw', 'exclusive', '¿Vacaciones aprobadas?', { description: 'El jefe de departamento decide si aprueba la solicitud' });
    node('reg', 'script', 'Registrar vacaciones', { description: 'Registra las vacaciones en el sistema de RRHH' });
    node('mailOk', 'email', 'Notificar aprobación', { assignee: 'RRHH', description: 'Correo al empleado confirmando las vacaciones' });
    node('mailNo', 'email', 'Notificar rechazo', { assignee: 'RRHH', description: 'Correo al empleado informando del rechazo' });
    node('end', 'end', 'Fin');
    conn('start', 'sol');
    conn('sol', 'rev');
    conn('rev', 'gw');
    conn('gw', 'reg', 'Sí');
    conn('gw', 'mailNo', 'No');
    conn('reg', 'mailOk');
    conn('mailOk', 'end');
    conn('mailNo', 'end');
    return model;
  }

  function compra() {
    const { model, node, conn, role } = createBuilder({
      name: 'SolicitudDeCompra',
      description: 'El gestor crea el pedido, el director lo aprueba y el comité revisa si el importe supera 10.000 € antes de enviarlo al proveedor.',
      inputs: [
        { name: 'pedido', type: 'Document' },
        { name: 'proveedor', type: 'Text' },
        { name: 'importe', type: 'Number' }
      ]
    });
    role('Gestor de compras', 'Group', 'cons!GESTOR_DE_COMPRAS');
    role('Director', 'Group', 'cons!DIRECTOR');
    role('Comité de compras', 'Group', 'cons!COMITE_DE_COMPRAS');
    node('start', 'start', 'Inicio');
    node('crear', 'userInput', 'Crear pedido', { assignee: 'Gestor de compras', description: 'El gestor introduce el pedido, el proveedor y el importe' });
    node('aprob', 'userTask', 'Aprobar pedido', { assignee: 'Director', description: 'El director aprueba la compra' });
    node('gw', 'exclusive', '¿El importe supera 10000?', { description: 'Si el importe supera 10000, el comité de compras revisa el pedido' });
    node('comite', 'userTask', 'Revisión del comité', { assignee: 'Comité de compras', description: 'Revisión del pedido por el comité de compras' });
    node('envio', 'script', 'Enviar pedido al proveedor', { description: 'Genera y envía el pedido al proveedor' });
    node('end', 'end', 'Fin');
    conn('start', 'crear');
    conn('crear', 'aprob');
    conn('aprob', 'gw');
    conn('gw', 'comite', 'Sí');
    conn('gw', 'envio', 'No');
    conn('comite', 'envio');
    conn('envio', 'end');
    return model;
  }

  function incidencia() {
    const { model, node, conn, role } = createBuilder({
      name: 'GestionDeIncidenciasTI',
      description: 'El técnico registra la incidencia, escala si es urgente, la resuelve, actualiza el estado y notifica el cierre.',
      inputs: [
        { name: 'incidencia', type: 'Text' },
        { name: 'prioridad', type: 'Text' },
        { name: 'solicitante', type: 'User' }
      ]
    });
    role('Técnico', 'Group', 'cons!TECNICO');
    role('Responsable', 'Group', 'cons!RESPONSABLE');
    node('start', 'start', 'Inicio');
    node('registro', 'userInput', 'Registrar incidencia', { assignee: 'Técnico', description: 'El técnico introduce la incidencia y su prioridad' });
    node('gw', 'exclusive', '¿Es urgente?', { description: 'Si la incidencia es urgente, se notifica al responsable' });
    node('escala', 'email', 'Notificar al responsable', { assignee: 'Responsable', description: 'Aviso automático de incidencia urgente' });
    node('resolver', 'userTask', 'Resolver incidencia', { assignee: 'Técnico', description: 'El técnico resuelve la incidencia' });
    node('estado', 'script', 'Actualizar estado', { description: 'Actualiza el estado de la incidencia en el sistema' });
    node('mail', 'email', 'Notificar cierre', { description: 'Correo al solicitante con el cierre de la incidencia' });
    node('end', 'end', 'Fin');
    conn('start', 'registro');
    conn('registro', 'gw');
    conn('gw', 'escala', 'Sí');
    conn('gw', 'resolver', 'No');
    conn('escala', 'resolver');
    conn('resolver', 'estado');
    conn('estado', 'mail');
    conn('mail', 'end');
    return model;
  }

  function alta() {
    const { model, node, conn, role } = createBuilder({
      name: 'AltaDeEmpleado',
      description: 'RRHH cumplementa los datos del empleado, crea el expediente y en paralelo genera la tarjeta y da de alta en nómina. Después notifica al empleado.',
      inputs: [
        { name: 'nombre', type: 'Text' },
        { name: 'dni', type: 'Text' },
        { name: 'puesto', type: 'Text' },
        { name: 'fechaInicio', type: 'Date' }
      ]
    });
    role('RRHH', 'Group', 'cons!RRHH');
    node('start', 'start', 'Inicio');
    node('datos', 'userInput', 'Cumplimentar datos del empleado', { assignee: 'RRHH', description: 'RRHH introduce los datos personales y el puesto' });
    node('expediente', 'script', 'Crear expediente', { assignee: 'RRHH', description: 'Crea el expediente del empleado' });
    node('par', 'parallel', 'En paralelo', { description: 'Se generan la tarjeta y el alta en nómina simultáneamente' });
    node('tarjeta', 'script', 'Generar tarjeta', { description: 'Genera la tarjeta de acceso del empleado' });
    node('nomina', 'script', 'Alta en nómina', { description: 'Da de alta al empleado en el sistema de nómina' });
    node('mail', 'email', 'Notificar al empleado', { description: 'Correo de bienvenida con los pasos siguientes' });
    node('end', 'end', 'Fin');
    conn('start', 'datos');
    conn('datos', 'expediente');
    conn('expediente', 'par');
    conn('par', 'tarjeta');
    conn('par', 'nomina');
    conn('tarjeta', 'mail');
    conn('nomina', 'mail');
    conn('mail', 'end');
    return model;
  }

  function aprobacion2() {
    const { model, node, conn, role } = createBuilder({
      name: 'AprobacionEnDosNiveles',
      description: 'El solicitante pide una aprobación; el nivel 1 decide y, si el importe supera 5.000 €, la solicitud sube al nivel 2. Después se registra y se notifica.',
      inputs: [
        { name: 'solicitante', type: 'User' },
        { name: 'importe', type: 'Number' },
        { name: 'concepto', type: 'Text' }
      ]
    });
    role('Solicitante', 'User', 'user("solicitante@empresa.com")');
    role('Jefe de departamento', 'Group', 'cons!JEFE_DE_DEPARTAMENTO');
    role('Dirección', 'Group', 'cons!DIRECCION');
    node('start', 'start', 'Inicio');
    node('solicitar', 'userInput', 'Solicitar aprobación', { assignee: 'Solicitante', description: 'El solicitante introduce el concepto y el importe' });
    node('nivel1', 'userTask', 'Aprobación nivel 1', { assignee: 'Jefe de departamento', description: 'Primera aprobación de la solicitud' });
    node('gw', 'exclusive', '¿Importe mayor que 5000?', { description: 'Si el importe supera 5000, la solicitud sube al nivel 2' });
    node('nivel2', 'userTask', 'Aprobación nivel 2', { assignee: 'Dirección', description: 'Aprobación de la dirección para importes altos' });
    node('registro', 'script', 'Registrar aprobación', { description: 'Registra el resultado de la aprobación' });
    node('mail', 'email', 'Notificar resultado', { description: 'Correo al solicitante con el resultado' });
    node('end', 'end', 'Fin');
    conn('start', 'solicitar');
    conn('solicitar', 'nivel1');
    conn('nivel1', 'gw');
    conn('gw', 'nivel2', 'Sí');
    conn('gw', 'registro', 'No');
    conn('nivel2', 'registro');
    conn('registro', 'mail');
    conn('mail', 'end');
    return model;
  }

  const LIST = [
    { key: 'vacaciones', icon: '🏖', label: 'Solicitud de vacaciones', summary: 'El empleado pide días, el jefe aprueba y RRHH registra y notifica. Incluye rama Sí/No.', tags: ['aprobación', 'correo'] },
    { key: 'compra', icon: '🛒', label: 'Solicitud de compra', summary: 'El gestor crea el pedido, el director aprueba y el comité revisa si el importe supera 10.000 €.', tags: ['condición importe', '2 aprobaciones'] },
    { key: 'incidencia', icon: '🛠', label: 'Gestión de incidencias TI', summary: 'Registro, escalado si es urgente, resolución, actualización de estado y cierre notificado.', tags: ['urgencia', 'correo'] },
    { key: 'alta', icon: '🧑‍💼', label: 'Alta de empleado', summary: 'RRHH crea el expediente y, en paralelo, genera la tarjeta y da de alta en nómina.', tags: ['paralelo'] },
    { key: 'aprobacion2', icon: '✅', label: 'Aprobación en 2 niveles', summary: 'Nivel 1 aprueba; si el importe supera 5.000 € sube al nivel 2. Después registra y notifica.', tags: ['aprobación escalada'] }
  ];

  const BUILDER = { vacaciones, compra, incidencia, alta, aprobacion2 };

  function build(key) {
    const fn = BUILDER[key];
    return fn ? fn() : null;
  }

  const api = { LIST, build };
  root.AppianTemplates = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
