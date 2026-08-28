/* Generadores de exportación: XML orientado a Appian, BPMN 2.0 con DI, JSON y layout.
 * Depende de AppianParser (NODE_TYPES). No usa DOM: se puede ejecutar en Node. */
(function (root) {
  'use strict';

  const P = root.AppianParser;
  if (!P) throw new Error('AppianParser no encontrado. Carga parser.js antes que generator.js');

  const TYPE_BY_ID = P.TYPE_BY_ID;

  /* ---------- Utilidades XML ---------- */
  function xmlEscape(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&apos;');
  }

  function attr(name, value) {
    return ' ' + name + '="' + xmlEscape(value) + '"';
  }

  function ident(id) {
    return (id || '').replace(/[^a-zA-Z0-9_]/g, '');
  }

  function camel(name) {
    const base = String(name || 'proceso')
      .replace(/[^a-zA-Z0-9áéíóúñÁÉÍÓÚÑ\s]/g, '')
      .split(/\s+/)
      .map(w => w.charAt(0).toUpperCase() + w.slice(1))
      .join('');
    return (base.charAt(0) || 'p').toLowerCase() + base.slice(1) || 'proceso';
  }

  function pascal(name) {
    const c = camel(name);
    return c.charAt(0).toUpperCase() + c.slice(1);
  }

  function nodeTypeOf(node) {
    return (TYPE_BY_ID[node.type] || TYPE_BY_ID.userTask).appian;
  }

  /* ---------- Layout jerárquico (capa + fila) ---------- */
  const NODE_W = 170;
  const NODE_H = 54;
  const GAP_X = 90;
  const GAP_Y = 46;
  const PAD = 30;

  function computeLayout(model) {
    const nodes = model.nodes;
    const conns = model.connections;
    const byId = {};
    nodes.forEach(n => { byId[n.id] = n; });

    /* Capa = distancia máxima desde el inicio */
    const start = nodes.find(n => n.type === 'start') || nodes[0];
    const layer = {};
    nodes.forEach(n => { layer[n.id] = 0; });
    if (start) layer[start.id] = 0;
    /* Relajación acotada: calcula capas largas en flujos normales y termina
     * incluso cuando el modelo contiene un bucle dirigido. */
    let changed = true;
    for (let pass = 0; pass < Math.max(0, nodes.length - 1) && changed; pass++) {
      changed = false;
      conns.forEach(c => {
        if (!(c.from in layer) || !(c.to in layer)) return;
        const target = layer[c.from] + 1;
        if (target > layer[c.to]) { layer[c.to] = target; changed = true; }
      });
    }

    /* Fila dentro de cada capa: por orden de aparición en el flujo */
    const row = {};
    const rowCount = {};
    nodes.forEach(n => {
      const l = layer[n.id] || 0;
      const r = rowCount[l] || 0;
      rowCount[l] = r + 1;
      row[n.id] = r;
    });

    /* Posición: x por capa, y por fila */
    const pos = {};
    nodes.forEach(n => {
      const l = layer[n.id] || 0;
      const r = row[n.id] || 0;
      pos[n.id] = { x: PAD + l * (NODE_W + GAP_X), y: PAD + r * (NODE_H + GAP_Y) };
    });

    let maxX = 0, maxY = 0;
    nodes.forEach(n => {
      maxX = Math.max(maxX, pos[n.id].x + NODE_W);
      maxY = Math.max(maxY, pos[n.id].y + NODE_H);
    });
    return { pos, width: maxX + PAD, height: maxY + PAD, nodeW: NODE_W, nodeH: NODE_H, layers: layer };
  }

  /* Ruta ortogonal entre dos nodos (salida derecha -> entrada izquierda) */
  function edgePath(a, b) {
    const ax = a.x + NODE_W, ay = a.y + NODE_H / 2;
    const bx = b.x, by = b.y + NODE_H / 2;
    const midX = (ax + bx) / 2;
    if (Math.abs(ay - by) < 4) {
      return 'M ' + ax + ' ' + ay + ' L ' + bx + ' ' + by;
    }
    const seg = Math.max(22, Math.min(46, Math.abs(bx - ax) / 3));
    const ay2 = ay + (by > ay ? seg : -seg);
    const by2 = by + (by > ay ? -seg : seg);
    return 'M ' + ax + ' ' + ay +
      ' L ' + (ax + seg) + ' ' + ay +
      ' L ' + (ax + seg) + ' ' + ay2 +
      ' L ' + (bx - seg) + ' ' + by2 +
      ' L ' + (bx - seg) + ' ' + by +
      ' L ' + bx + ' ' + by;
  }

  function edgeLabelPoint(a, b) {
    const ax = a.x + NODE_W, ay = a.y + NODE_H / 2;
    const bx = b.x, by = b.y + NODE_H / 2;
    const midX = (ax + bx) / 2;
    if (Math.abs(ay - by) < 4) return { x: midX, y: ay - 8 };
    const seg = Math.max(22, Math.min(46, Math.abs(bx - ax) / 3));
    const ay2 = ay + (by > ay ? seg : -seg);
    return { x: ax + seg, y: ay2 - 8 };
  }

  /* ---------- Exportación: XML orientado a Appian ---------- */
  function toAppianXML(model) {
    const m = P.sanitizeModel(model);
    const layout = computeLayout(m);
    const roleMap = {};
    (m.roles || []).forEach(r => { roleMap[r.role] = r; });
    const L = [];
    L.push('<?xml version="1.0" encoding="UTF-8"?>');
    L.push('<!-- Generado por Appian Process Builder. Guía para montar el modelo en Appian Designer. -->');
    L.push('<processModel xmlns="http://www.appian.com/2007/processmodel/1.0" version="1">');
    L.push('  <processDefinition version="1" name="' + xmlEscape(ident(pascal(m.name)) || 'Proceso') + '">');
    L.push('    <description>' + xmlEscape(m.description || '') + '</description>');
    L.push('    <processVariables>');
    (m.inputs || []).forEach(inp => {
      L.push('      <processVariable' + attr('name', ident(inp.name) || 'variable')
        + attr('type', inp.type || 'Text')
        + attr('direction', inp.direction || 'INPUT')
        + attr('isArray', inp.isArray ? 'true' : 'false') + '/>');
    });
    L.push('    </processVariables>');
    L.push('    <roles>');
    (m.roles || []).forEach(r => {
      L.push('      <role' + attr('name', r.role) + attr('type', r.type === 'User' ? 'User' : 'Group')
        + (r.value ? attr('value', r.value) : '') + '/>');
    });
    L.push('    </roles>');
    L.push('    <processNodes>');
    (m.nodes || []).forEach(node => {
      const pos = layout.pos[node.id] || { x: 0, y: 0 };
      L.push('      <processNode' + attr('id', node.id) + attr('name', node.name) + attr('type', nodeTypeOf(node)) + '>');
      L.push('        <description>' + xmlEscape(node.description || '') + '</description>');
      if (node.assignee) {
        const r = roleMap[node.assignee];
        if (r && r.value) {
          L.push('        <assignees' + attr('type', r.type === 'User' ? 'User' : 'Group') + attr('value', r.value) + '/>');
        } else {
          L.push('        <assignees>' + xmlEscape(node.assignee) + '</assignees>');
        }
      }
      if (node.nodeInputs && node.nodeInputs.length) {
        L.push('        <nodeInputs>');
        node.nodeInputs.forEach(ni => {
          if (ni.variable) L.push('          <nodeInput' + attr('variable', ni.variable) + attr('localName', ni.localName || ni.variable) + '/>');
        });
        L.push('        </nodeInputs>');
      }
      if (node.type === 'script') {
        L.push('        <expressions>');
        L.push('          <expression language="SAIL">' + xmlEscape(node.expression || '/* Escribe aquí la expresión de Appian (tarea de script) */') + '</expression>');
        L.push('        </expressions>');
      }
      if (node.nodeOutputs && node.nodeOutputs.length) {
        L.push('        <nodeOutputs>');
        node.nodeOutputs.forEach(no => {
          if (no.variable) L.push('          <nodeOutput' + attr('variable', no.variable) + attr('localName', no.localName || no.variable) + '/>');
        });
        L.push('        </nodeOutputs>');
      }
      L.push('        <coordinates' + attr('x', Math.round(pos.x)) + attr('y', Math.round(pos.y)) + '/>');
      const out = (m.connections || []).filter(c => c.from === node.id);
      if (out.length) {
        L.push('        <outgoingConnections>');
        out.forEach(c => {
          const target = (m.nodes || []).find(n => n.id === c.to);
          L.push('          <connection' + attr('to', c.to)
            + (target ? attr('targetName', target.name) : '')
            + (c.condition ? attr('condition', c.condition) : '') + '/>');
        });
        L.push('        </outgoingConnections>');
      }
      L.push('      </processNode>');
    });
    L.push('    </processNodes>');
    L.push('  </processDefinition>');
    L.push('</processModel>');
    return L.join('\n');
  }

  /* ---------- Exportación: BPMN 2.0 con diagrama ---------- */
  const BPMN_TYPE = {
    start: 'startEvent', end: 'endEvent', userInput: 'userTask', userTask: 'userTask',
    script: 'scriptTask', decision: 'exclusiveGateway', exclusive: 'exclusiveGateway',
    parallel: 'parallelGateway', inclusive: 'inclusiveGateway', timer: 'intermediateCatchEvent',
    email: 'serviceTask', subprocess: 'subProcess'
  };

  function toBPMN(model) {
    const m = P.sanitizeModel(model);
    const layout = computeLayout(m);
    const byId = {};
    m.nodes.forEach(n => { byId[n.id] = n; });
    const processId = camel(m.name) || 'proceso';
    const L = [];
    L.push('<?xml version="1.0" encoding="UTF-8"?>');
    L.push('<bpmn:definitions xmlns:bpmn="http://www.omg.org/spec/BPMN/20100524/MODEL"');
    L.push('  xmlns:bpmndi="http://www.omg.org/spec/BPMN/20100524/DI"');
    L.push('  xmlns:dc="http://www.omg.org/spec/DD/20100524/DC"');
    L.push('  xmlns:di="http://www.omg.org/spec/DD/20100524/DI"');
    L.push('  xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"');
    L.push('  xmlns:appian="http://appian.com/process/builder"');
    L.push('  id="Definitions_' + processId + '" targetNamespace="http://appian.process.builder">');
    L.push('  <bpmn:process id="Process_' + processId + '" name="' + xmlEscape(m.name) + '" isExecutable="true">');

    (m.nodes || []).forEach(node => {
      const type = BPMN_TYPE[node.type] || 'task';
      const nid = 'Node_' + node.id;
      const at = ' appian:type="' + node.type + '"';
      switch (type) {
        case 'startEvent':
          L.push('    <bpmn:startEvent id="' + nid + '" name="' + xmlEscape(node.name) + '"' + at + '/>');
          break;
        case 'endEvent':
          L.push('    <bpmn:endEvent id="' + nid + '" name="' + xmlEscape(node.name) + '"' + at + '/>');
          break;
        case 'intermediateCatchEvent':
          L.push('    <bpmn:intermediateCatchEvent id="' + nid + '" name="' + xmlEscape(node.name) + '"' + at + '>');
          L.push('      <bpmn:timerEventDefinition/>');
          L.push('    </bpmn:intermediateCatchEvent>');
          break;
        case 'exclusiveGateway':
          L.push('    <bpmn:exclusiveGateway id="' + nid + '" name="' + xmlEscape(node.name) + '" gatewayDirection="Diverging"' + at + '/>');
          break;
        case 'parallelGateway':
          L.push('    <bpmn:parallelGateway id="' + nid + '" name="' + xmlEscape(node.name) + '" gatewayDirection="Diverging"' + at + '/>');
          break;
        case 'inclusiveGateway':
          L.push('    <bpmn:inclusiveGateway id="' + nid + '" name="' + xmlEscape(node.name) + '" gatewayDirection="Diverging"' + at + '/>');
          break;
        case 'serviceTask':
          L.push('    <bpmn:serviceTask id="' + nid + '" name="' + xmlEscape(node.name) + '"' + at + '>');
          L.push('      <bpmn:extensionElements>');
          L.push('        <bpmn:ioSpecification>');
          L.push('          <bpmn:dataInput id="DataInput_' + node.id + '" name="email"/>');
          L.push('          <bpmn:inputSet/>');
          L.push('        </bpmn:ioSpecification>');
          L.push('      </bpmn:extensionElements>');
          L.push('    </bpmn:serviceTask>');
          break;
        case 'subProcess':
          L.push('    <bpmn:subProcess id="' + nid + '" name="' + xmlEscape(node.name) + '" triggeredByEvent="false"' + at + '/>');
          break;
        case 'scriptTask':
          L.push('    <bpmn:scriptTask id="' + nid + '" name="' + xmlEscape(node.name) + '"' + (node.assignee ? ' appian:assignee="' + xmlEscape(node.assignee) + '"' : '') + at + '/>');
          break;
        case 'userTask':
          L.push('    <bpmn:userTask id="' + nid + '" name="' + xmlEscape(node.name) + '"' + (node.assignee ? ' appian:assignee="' + xmlEscape(node.assignee) + '"' : '') + at + '/>');
          break;
        default:
          L.push('    <bpmn:task id="' + nid + '" name="' + xmlEscape(node.name) + '"' + (node.assignee ? ' appian:assignee="' + xmlEscape(node.assignee) + '"' : '') + at + '/>');
      }
    });

    (m.connections || []).forEach(c => {
      const cid = 'Flow_' + c.id;
      L.push('    <bpmn:sequenceFlow id="' + cid + '" sourceRef="Node_' + c.from + '" targetRef="Node_' + c.to + '"'
        + (c.condition ? ' name="' + xmlEscape(c.condition) + '"' : '') + '>');
      if (c.condition && byId[c.from] && /gateway|decision/i.test(BPMN_TYPE[byId[c.from].type] || '')) {
        L.push('      <bpmn:conditionExpression xsi:type="bpmn:tFormalExpression">' + (c.condition === 'Sí' ? 'true()' : c.condition === 'No' ? 'false()' : xmlEscape(c.condition)) + '</bpmn:conditionExpression>');
      }
      L.push('    </bpmn:sequenceFlow>');
    });

    L.push('  </bpmn:process>');

    /* Diagrama (BPMNDI) con las mismas posiciones que el preview */
    L.push('  <bpmndi:BPMNDiagram id="BPMNDiagram_1">');
    L.push('    <bpmndi:BPMNPlane id="BPMNPlane_1" bpmnElement="Process_' + processId + '">');
    (m.nodes || []).forEach(node => {
      const pos = layout.pos[node.id] || { x: 0, y: 0 };
      const isGateway = /Gateway/.test(BPMN_TYPE[node.type] || '');
      const w = isGateway ? 50 : NODE_W;
      const h = isGateway ? 50 : NODE_H;
      L.push('      <bpmndi:BPMNShape id="Shape_' + node.id + '" bpmnElement="Node_' + node.id + '">');
      L.push('        <dc:Bounds x="' + Math.round(pos.x) + '" y="' + Math.round(pos.y) + '" width="' + w + '" height="' + h + '"/>');
      L.push('      </bpmndi:BPMNShape>');
    });
    (m.connections || []).forEach(c => {
      const a = layout.pos[c.from], b = layout.pos[c.to];
      const d = 'M ' + (a.x + NODE_W) + ' ' + (a.y + NODE_H / 2) + ' L ' + b.x + ' ' + (b.y + NODE_H / 2);
      L.push('      <bpmndi:BPMNEdge id="Edge_' + c.id + '" bpmnElement="Flow_' + c.id + '">');
      d.replace(/M\s+([\d.]+)\s+([\d.]+)\s+L\s+([\d.]+)\s+([\d.]+)/, (mm, x1, y1, x2, y2) => {
        L.push('        <di:waypoint x="' + x1 + '" y="' + y1 + '"/>');
        L.push('        <di:waypoint x="' + x2 + '" y="' + y2 + '"/>');
        return mm;
      });
      L.push('      </bpmndi:BPMNEdge>');
    });
    L.push('    </bpmndi:BPMNPlane>');
    L.push('  </bpmndi:BPMNDiagram>');
    L.push('</bpmn:definitions>');
    return L.join('\n');
  }

  /* ---------- Exportación: JSON ---------- */
  function toJSON(model) {
    const m = P.sanitizeModel(model);
    const out = {
      name: m.name,
      description: m.description,
      inputs: (m.inputs || []).map(i => ({ name: i.name, type: i.type, isArray: i.isArray, direction: i.direction })),
      roles: (m.roles || []).map(r => ({ role: r.role, type: r.type, value: r.value })),
      nodes: (m.nodes || []).map(n => ({
        id: n.id, name: n.name, type: n.type, appianType: nodeTypeOf(n),
        assignee: n.assignee || '', description: n.description || '',
        expression: n.expression || '',
        nodeInputs: (n.nodeInputs || []).map(ni => ({ variable: ni.variable, localName: ni.localName })),
        nodeOutputs: (n.nodeOutputs || []).map(no => ({ variable: no.variable, localName: no.localName }))
      })),
      connections: (m.connections || []).map(c => ({ from: c.from, to: c.to, condition: c.condition || '' }))
    };
    return JSON.stringify(out, null, 2);
  }

  /* ---------- Exportación: guía de montaje en Appian (Markdown) ---------- */
  function toAppianGuide(model) {
    const m = P.sanitizeModel(model);
    const roleMap = {};
    (m.roles || []).forEach(r => { roleMap[r.role] = r; });
    const L = [];
    const push = (s) => L.push(s);

    push('# Guía de montaje en Appian — ' + m.name);
    push('');
    push('> Generada por Appian Process Builder. Sigue los pasos en orden para crear el modelo en Appian Designer tal cual.');
    push('');
    push('## 1 · Crea el modelo');
    push('');
    push('1. En **Appian Designer**, abre la aplicación destino y crea un **Modelo de proceso** con nombre `' + m.name + '`.');
    push('2. Guarda el borrador (no es necesario publicar todavía).');
    push('');
    push('## 2 · Variables de proceso (pv!)');
    push('');
    push('Añade en la pestaña *Process Variables* del modelo:');
    push('');
    push('| Nombre | Tipo | Dirección | Vector |');
    push('|---|---|---|---|');
    if (!(m.inputs || []).length) push('| _(sin variables)_ | | | |');
    (m.inputs || []).forEach(inp => {
      push('| ' + inp.name + ' | ' + (inp.type || 'Text') + ' | ' + (inp.direction || 'INPUT') + ' | ' + (inp.isArray ? 'Sí' : 'No') + ' |');
    });
    push('');
    push('## 3 · Roles y asignaciones');
    push('');
    push('Crea los grupos/usuarios en la plataforma y usa estas constantes en las asignaciones de tareas:');
    push('');
    push('| Rol | Asignación en Appian |');
    push('|---|---|');
    if (!(m.roles || []).length) push('| _(sin roles)_ | |');
    (m.roles || []).forEach(r => {
      push('| ' + r.role + ' | `' + (r.value || (r.type === 'User' ? 'user("...")' : 'cons!GRUPO')) + '` (' + (r.type === 'User' ? 'Usuario' : 'Grupo') + ') |');
    });
    push('');
    push('## 4 · Nodos del proceso');
    push('');
    (m.nodes || []).forEach((node, i) => {
      const t = nodeTypeOf(node);
      const outs = (m.connections || []).filter(c => c.from === node.id);
      push('### 4.' + (i + 1) + ' ' + node.name + ' — ' + t);
      push('');
      if (node.description) push('- Descripción: ' + node.description);
      if (node.assignee) {
        const r = roleMap[node.assignee];
        push('- Asignado a: ' + (r && r.value ? '`' + r.value + '`' : node.assignee) + (r ? ' (' + (r.type === 'User' ? 'Usuario' : 'Grupo') + ')' : ''));
      }
      if (node.nodeInputs && node.nodeInputs.length) {
        const ins = node.nodeInputs.filter(ni => ni.variable).map(ni => '`pv!' + ni.variable + '` → `local!' + (ni.localName || ni.variable) + '`').join(', ');
        push('- Variables de entrada: ' + ins);
      }
      if (node.nodeOutputs && node.nodeOutputs.length) {
        const outsMap = node.nodeOutputs.filter(no => no.variable).map(no => '`local!' + (no.localName || no.variable) + '` → `pv!' + no.variable + '`').join(', ');
        push('- Variables de salida: ' + outsMap);
      }
      if (outs.length) {
        push('- Salidas: ' + outs.map(c => {
          const to = (m.nodes || []).find(n => n.id === c.to);
          return '`' + (to ? to.name : c.to) + '`' + (c.condition ? ' (condición: ' + c.condition + ')' : '');
        }).join(', '));
      }
      push('');
    });
    push('## 5 · Expresiones y asignaciones (listas para copiar)');
    push('');
    const exprNodes = (m.nodes || []).filter(n => n.type !== 'start' && n.type !== 'end' && ((n.expression && String(n.expression).trim()) || n.assignee));
    if (!exprNodes.length) push('_(ninguna: añade las expresiones y asignaciones en el editor)_');
    exprNodes.forEach(n => {
      push('### ' + n.name + ' — ' + nodeTypeOf(n));
      push('');
      if (n.assignee) {
        const r = roleMap[n.assignee];
        const assign = (r && r.value) ? (r.type === 'User' ? r.value : 'user(' + r.value + ')') : n.assignee;
        push('- **Asignación:** `' + assign + '`');
      }
      if (n.expression && String(n.expression).trim()) {
        push('- **Expresión:**');
        push('');
        push('```');
        push(String(n.expression).trim());
        push('```');
      }
      push('');
    });
    push('## 6 · Conexiones y condiciones');
    push('');
    push('| Desde | Hacia | Condición |');
    push('|---|---|---|');
    if (!(m.connections || []).length) push('| _(sin conexiones)_ | | |');
    (m.connections || []).forEach(c => {
      const f = (m.nodes || []).find(n => n.id === c.from);
      const t = (m.nodes || []).find(n => n.id === c.to);
      push('| ' + (f ? f.name : c.from) + ' | ' + (t ? t.name : c.to) + ' | ' + (c.condition || '—') + ' |');
    });
    push('');
    push('## 7 · Checklist final');
    push('');
    push('- [ ] Modelo creado con nombre `' + m.name + '`');
    push('- [ ] Variables de proceso añadidas (' + (m.inputs || []).length + ')');
    push('- [ ] Grupos/roles creados y referenciados (' + (m.roles || []).length + ')');
    push('- [ ] Nodos añadidos (' + (m.nodes || []).length + '): tipos, asignaciones y descripciones');
    push('- [ ] Conexiones enlazadas (' + (m.connections || []).length + '), condiciones de compuertas configuradas');
    push('- [ ] Variables de entrada/salida mapeadas en los nodos');
    push('- [ ] Expresiones y asignaciones pegadas en los nodos');
    push('- [ ] Modelo validado (sin errores) y guardado');
    push('');
    push('## Nota sobre despliegue automático');
    push('');
    push('Appian no ofrece ninguna vía para importar un modelo creado fuera de la plataforma (verificado en la documentación oficial): la exportación de aplicaciones (zip con `app.xml`) es un formato propietario que solo puede producir Appian; el Appian MCP Server solo puede *invocar* modelos ya existentes (no crearlos); y las herramientas DevOps de Appian automatizan exportaciones que genera la propia plataforma. Por eso esta guía (y el asistente «📥 Importar en Appian» de la aplicación) es la referencia fiel para montar el modelo en Appian Designer con copiar/pegar.');
    return L.join('\n');
  }

  /* ---------- Exportación: CSV de nodos (checklist de montaje) ---------- */
  function toNodesCSV(model) {
    const m = P.sanitizeModel(model);
    const rows = [];
    rows.push(['#', 'Nodo', 'Tipo Appian', 'Asignado a', 'Descripcion', 'Salidas'].join(';'));
    (m.nodes || []).forEach((n, i) => {
      const outs = (m.connections || []).filter(c => c.from === n.id).map(c => {
        const t = (m.nodes || []).find(x => x.id === c.to);
        return (t ? t.name : c.to) + (c.condition ? ' (' + c.condition + ')' : '');
      }).join(' | ');
      rows.push([i + 1, n.name, nodeTypeOf(n), n.assignee || '', String(n.description || '').replace(/;/g, ','), outs].join(';'));
    });
    return '\uFEFF' + rows.join('\n');
  }

  const api = { toAppianXML, toBPMN, toJSON, toAppianGuide, toNodesCSV, computeLayout, edgePath, edgeLabelPoint, NODE_W, NODE_H, camel, ident, xmlEscape, pascal };
  root.AppianGenerator = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
