/* AppianBpmn: importa un BPMN 2.0 (XML) al modelo de la app.
 *
 * Parser XML ligero sin DOM (regex + pila): soporta prefijos de espacio de nombres
 * arbitrarios (bpmn:, bpmn2:, camunda:…) y etiquetas autocerradas, y funciona en Node.
 * Los tipos se recuperan del atributo appian:type (lo escribe nuestra exportación)
 * o por inferencia del elemento BPMN (userTask, scriptTask, exclusiveGateway…).
 * Depende de AppianParser. Sin DOM: ejecutable en Node.
 */
(function (root) {
  'use strict';

  const P = root.AppianParser;

  function cap(s) { return s ? s.charAt(0).toUpperCase() + s.slice(1) : s; }

  function decodeXml(s) {
    return String(s || '').replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (_, entity) => {
      if (entity[0] === '#') {
        const hex = entity[1].toLowerCase() === 'x';
        const value = parseInt(entity.slice(hex ? 2 : 1), hex ? 16 : 10);
        return Number.isFinite(value) ? String.fromCodePoint(value) : _;
      }
      return ({ amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" })[entity.toLowerCase()] || _;
    });
  }

  /* ---------- Parser XML mínimo ---------- */
  function parseAttrs(raw) {
    const attrs = {};
    const re = /([A-Za-z_:][\w:.-]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g;
    let m;
    while ((m = re.exec(raw))) {
      attrs[m[1]] = decodeXml(m[2] !== undefined ? m[2] : (m[3] !== undefined ? m[3] : (m[4] || '')));
    }
    return attrs;
  }

  function parseXml(xml) {
    const text = String(xml || '').replace(/<!--[\s\S]*?-->/g, '').replace(/<\?[\s\S]*?\?>/g, '');
    const root = { tag: '#root', attrs: {}, children: [], text: '' };
    const stack = [root];
    const re = /<(\/?)([A-Za-z][\w.:-]*)((?:[^>"']|"[^"]*"|'[^']*')*?)(\/?)>/g;
    let last = 0, m;
    while ((m = re.exec(text))) {
      const between = text.slice(last, m.index);
      if (between && stack.length) stack[stack.length - 1].text += between;
      last = re.lastIndex;
      const closing = m[1] === '/';
      const tag = m[2].replace(/^.*:/, '');
      if (closing) {
        if (stack.length > 1) stack.pop();
        continue;
      }
      const selfClosing = m[4] === '/';
      const el = { tag, attrs: parseAttrs(m[3] || ''), children: [], text: '' };
      stack[stack.length - 1].children.push(el);
      if (!selfClosing) stack.push(el);
    }
    return root;
  }

  function childrenByTag(el, tag) {
    return (el.children || []).filter(c => c.tag === tag);
  }

  function findDescendant(el, tag) {
    if (!el) return null;
    const direct = (el.children || []).find(c => c.tag === tag);
    if (direct) return direct;
    for (const c of (el.children || [])) {
      const f = findDescendant(c, tag);
      if (f) return f;
    }
    return null;
  }

  function textOf(el) {
    return el ? decodeXml(el.text).trim() : '';
  }

  /* Tipo BPMN (etiqueta) -> tipo de la app, cuando no hay appian:type */
  const TAG_TO_TYPE = {
    startEvent: 'start',
    endEvent: 'end',
    userTask: 'userTask',
    scriptTask: 'script',
    serviceTask: 'script',
    businessRuleTask: 'script',
    task: 'script',
    manualTask: 'userTask',
    sendTask: 'email',
    receiveTask: 'userInput',
    exclusiveGateway: 'exclusive',
    parallelGateway: 'parallel',
    inclusiveGateway: 'inclusive',
    eventBasedGateway: 'exclusive',
    subProcess: 'subprocess'
  };

  /* ---------- Importación principal ---------- */
  function parseBpmn(xml) {
    const warnings = [];
    const root = parseXml(xml);
    const processEl = findDescendant(root, 'process');
    if (!processEl) {
      warnings.push('No se encontró ningún elemento <process> en el BPMN.');
      return null;
    }

    const procName = processEl.attrs.name || '';
    const name = procName
      ? cap(P.normalizeIdentifier(procName) || 'ProcesoImportado')
      : 'ProcesoImportado';

    const nodes = [];
    const byBpmnId = {};
    let nseq = 0, cseq = 0;
    const seenNames = new Set();

    const addNode = (bpmnId, type, nm, assignee) => {
      let base = nm || '';
      if (!base) {
        base = type === 'exclusive' ? '¿Condición?' : (type === 'start' ? 'Inicio' : type === 'end' ? 'Fin' : 'Nodo');
      }
      let u = base, i = 2;
      while (seenNames.has(u.toLowerCase())) { u = base + ' ' + i; i++; }
      seenNames.add(u.toLowerCase());
      const id = 'n' + (++nseq);
      byBpmnId[bpmnId] = id;
      nodes.push({
        id, name: u, type, assignee: assignee || '',
        description: base, gateway: null, expression: '', nodeInputs: [], nodeOutputs: []
      });
      return id;
    };

    /* Primer pase: nodos en orden de documento */
    processEl.children.forEach(el => {
      const appType = el.attrs['appian:type'];
      if (appType && /^(start|end|userInput|userTask|script|exclusive|parallel|inclusive|decision|timer|email|subprocess)$/.test(appType)) {
        addNode(el.attrs.id, appType, el.attrs.name, el.attrs['appian:assignee'] || '');
        return;
      }
      if (el.tag === 'intermediateCatchEvent') {
        const hasTimer = childrenByTag(el, 'timerEventDefinition').length > 0;
        if (!hasTimer) {
          warnings.push('Evento intermedio sin temporizador ignorado: «' + (el.attrs.name || el.attrs.id) + '».');
          return;
        }
        addNode(el.attrs.id, 'timer', el.attrs.name, '');
        return;
      }
      if (el.tag === 'subProcess') {
        addNode(el.attrs.id, 'subprocess', el.attrs.name, '');
        warnings.push('El subproceso «' + (el.attrs.name || el.attrs.id) + '» se importa como un solo nodo; su flujo interno se ignora.');
        return;
      }
      const type = TAG_TO_TYPE[el.tag];
      if (!type) return;
      const assignee = el.attrs['camunda:assignee'] || el.attrs['activiti:assignee'] || el.attrs['flowable:assignee'] || '';
      if (el.tag === 'task' || el.tag === 'receiveTask') {
        warnings.push('El elemento «' + (el.attrs.name || el.attrs.id) + '» (' + el.tag + ') se importó como ' + (el.tag === 'task' ? 'script' : 'entrada de usuario') + '; ajusta el tipo si procede.');
      }
      addNode(el.attrs.id, type, el.attrs.name, assignee);
    });

    if (!nodes.length) {
      warnings.push('El BPMN no contiene nodos de flujo reconocibles.');
      return null;
    }

    /* Segundo pase: conexiones */
    const conns = [];
    processEl.children.forEach(el => {
      if (el.tag !== 'sequenceFlow') return;
      const from = byBpmnId[el.attrs.sourceRef];
      const to = byBpmnId[el.attrs.targetRef];
      if (!from || !to) {
        warnings.push('Conexión «' + (el.attrs.id || '') + '» con extremos desconocidos ignorada.');
        return;
      }
      const condEl = childrenByTag(el, 'conditionExpression')[0];
      let condition = (textOf(condEl) || el.attrs.name || '').trim();
      if (condition === 'true()' || condition === 'true') condition = 'Sí';
      else if (condition === 'false()' || condition === 'false') condition = 'No';
      if (from === to) {
        warnings.push('Conexión de un nodo a sí mismo ignorada: «' + (el.attrs.id || '') + '».');
        return;
      }
      if (conns.some(x => x.from === from && x.to === to)) {
        warnings.push('Conexión duplicada ignorada: «' + (el.attrs.id || '') + '».');
        return;
      }
      conns.push({ id: 'c' + (++cseq), from, to, condition });
    });

    const model = {
      name,
      description: 'Importado desde BPMN' + (procName ? ' (' + procName + ')' : ''),
      inputs: [], nodes, connections: conns, roles: []
    };
    const sanitized = P.sanitizeModel(model);
    if (!sanitized.connections.length) warnings.push('No se encontraron conexiones entre los nodos.');
    return { model: sanitized, warnings };
  }

  const api = { parseBpmn, decodeXml };
  root.AppianBpmn = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
