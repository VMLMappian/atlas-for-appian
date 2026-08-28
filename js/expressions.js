/* AppianExpressions: expresiones de Appian por defecto por tipo de nodo y asignaciones.
 *
 * Con un clic (o automáticamente al generar/importar) cada nodo que lo necesita recibe
 * una expresión editable y lista para pegar en Appian Designer:
 *   - script            -> rule!NombreDeLaRegla(...) si menciona una regla, o plantilla a!localVariables
 *   - compuerta/decisión -> condición sobre pv! (p. ej. pv!importe > 10000)
 *   - temporizador      -> days(5), hours(2)… según la descripción
 *   - correo            -> user(cons!GRUPO) o pv!correoDestino
 *   - subproceso        -> process!NombreDelSubproceso
 * Las tareas de usuario usan la asignación user(cons!GRUPO) / user("email"), derivada del rol.
 * Depende de AppianParser. Sin DOM: ejecutable en Node.
 */
(function (root) {
  'use strict';

  const P = root.AppianParser;

  /* ¿Este tipo de nodo lleva expresión (más allá de la asignación)? */
  function needsExpression(node) {
    return !!node && /^(script|exclusive|inclusive|decision|timer|email|subprocess)$/.test(node.type);
  }

  /* Asignación Appian de una tarea de usuario: user(cons!GRUPO) para grupos, user("mail") para usuarios. */
  function assignmentFor(node, model) {
    if (!node || !node.assignee) return '';
    const role = ((model && model.roles) || []).find(r => r.role === node.assignee);
    if (role && role.value) {
      if (role.type === 'User') return role.value;                 // user("mail@dominio.com")
      return 'user(' + role.value + ')';                            // user(cons!GRUPO)
    }
    const g = P.normalizeIdentifier(node.assignee).toUpperCase() || 'GRUPO';
    return 'user(cons!' + g + ')';
  }

  /* Primera variable pv! del modelo (para las condiciones de compuerta por defecto) */
  function firstInput(model) {
    const ins = ((model && model.inputs) || []);
    return ins.length ? (P.normalizeIdentifier(ins[0].name) || ins[0].name) : '';
  }

  /* Condición de compuerta por defecto, intentando leer la comparación de la descripción. */
  function conditionFrom(node, model) {
    const text = String((node.name || '') + ' ' + (node.description || '')).replace(/¿|\?/g, ' ');
    let m = text.match(/([a-záéíóúñ]{3,})\s+(?:supera|excede|es mayor que|mayor que)\s+(\d[\d.,]*)/i);
    if (m) return 'pv!' + P.normalizeIdentifier(m[1]) + ' > ' + m[2];
    m = text.match(/([a-záéíóúñ]{3,})\s+(?:es menor que|menor que|inferior a)\s+(\d[\d.,]*)/i);
    if (m) return 'pv!' + P.normalizeIdentifier(m[1]) + ' < ' + m[2];
    m = text.match(/([a-záéíóúñ]{3,})\s+(?:igual a|es igual a|es)\s+(\d[\d.,]*)/i);
    if (m) return 'pv!' + P.normalizeIdentifier(m[1]) + ' = ' + m[2];
    const f = firstInput(model);
    if (/tipo\b/i.test(text)) return 'pv!tipo = "Tipo 1"';
    return f ? 'pv!' + f + ' = valor' : 'pv!Campo = valor';
  }

  /* Duración de un temporizador por defecto, según la descripción («tras 5 días» -> days(5)). */
  function durationFrom(node) {
    const text = String((node.description || '') + ' ' + (node.name || ''));
    const m = text.match(/(\d+)\s*(d[ií]as?|horas?|minutos?|semanas?|meses?|a[nñ]os?|days?|hours?|minutes?|weeks?|months?|years?)/i);
    if (!m) return 'days(1)';
    const n = m[1];
    const unit = m[2].toLowerCase().replace(/s$/, '');
    const map = {
      'día': 'days', 'dia': 'days', 'day': 'days',
      'hora': 'hours', 'hour': 'hours',
      'minuto': 'minutes', 'minute': 'minutes',
      'semana': 'weeks', 'week': 'weeks',
      'mes': 'months', 'month': 'months',
      'año': 'years', 'ano': 'years', 'year': 'years'
    };
    return (map[unit] || 'days') + '(' + n + ')';
  }

  /* Expresión de una tarea de script por defecto. */
  function scriptExpression(node, model) {
    const name = node.name || 'Tarea de script';
    const ins = (node.nodeInputs || []);
    if (/regla/i.test(name + ' ' + (node.description || ''))) {
      const ruleName = P.normalizeIdentifier(name) || 'NombreDeLaRegla';
      const args = ins.filter(ni => ni.variable).map(ni => 'pv!' + ni.variable).join(', ');
      return '/* ' + name + ' */\nrule!' + ruleName + '(' + (args || '/* argumentos (p. ej. pv!solicitud) */') + ')';
    }
    const lines = ['/* ' + name + ' */', 'a!localVariables('];
    ins.forEach(ni => {
      if (ni.variable) lines.push('  local!' + (ni.localName || ni.variable) + ': pv!' + ni.variable + ',');
    });
    if (!ins.some(ni => ni.variable)) lines.push('  local!resultado: null,');
    lines.push('  /* escribe aquí la lógica (a!save, rule!…, a!map…) */', '  local!resultado', ')');
    return lines.join('\n');
  }

  /* Expresión por defecto según el tipo de nodo ('' si no lleva). */
  function expressionFor(node, model) {
    if (!node) return '';
    switch (node.type) {
      case 'script': return scriptExpression(node, model);
      case 'exclusive':
      case 'inclusive':
      case 'decision': return conditionFrom(node, model);
      case 'timer': return durationFrom(node);
      case 'email': {
        const a = assignmentFor(node, model);
        return a || 'pv!correoDestino';
      }
      case 'subprocess': {
        const n = P.normalizeIdentifier(node.name);
        return 'process!' + (n ? n.charAt(0).toUpperCase() + n.slice(1) : 'NombreDelSubproceso');
      }
      default: return '';
    }
  }

  /* Rellena la expresión de todos los nodos que la necesitan y aún no tienen. Devuelve cuántos rellenó. */
  function fillDefaults(model) {
    if (!model || !Array.isArray(model.nodes)) return 0;
    let n = 0;
    model.nodes.forEach(node => {
      if (needsExpression(node) && !String(node.expression || '').trim()) {
        node.expression = expressionFor(node, model);
        n++;
      }
    });
    return n;
  }

  /* Bloque listo para copiar de un nodo: su expresión o su asignación. */
  function nodeAppianBlock(node, model) {
    if (!node) return '';
    if (needsExpression(node)) return node.expression || expressionFor(node, model);
    if (/^(userTask|userInput)$/.test(node.type)) return assignmentFor(node, model);
    return '';
  }

  const api = { needsExpression, assignmentFor, expressionFor, fillDefaults, nodeAppianBlock, conditionFrom, durationFrom, scriptExpression, firstInput };
  root.AppianExpressions = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
