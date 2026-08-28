/* AppianAI: genera el modelo de proceso Appian a partir de la descripción usando un LLM.
 *
 * Proveedores:
 *  - ollama            (local, gratis, sin clave; CORS habilitado por defecto)
 *  - anthropic         (nube, requiere clave API; soporta llamadas desde el navegador
 *                       mediante el header anthropic-dangerous-direct-browser-access)
 *  - openaiCompatible  (endpoints locales o gateway compatibles con OpenAI: LM Studio,
 *                       llama.cpp, vLLM… La nube de OpenAI bloqueó CORS en 2025, por eso
 *                       no se puede llamar desde el navegador directamente)
 *
 * El LLM devuelve JSON con la estructura del modelo (name, inputs, steps, branches).
 * jsonToModel() lo valida y lo convierte al mismo formato que AppianParser.parse(),
 * reutilizando buildConnections() para deducir las conexiones.
 */
(function (root) {
  'use strict';

  const STORAGE_KEY = 'apb_ai_config_v1';
  const SESSION_KEY = 'apb_ai_secret_v1';

  const PROVIDERS = {
    ollama: {
      label: 'Ollama (local — gratis y privado)',
      baseUrl: 'http://localhost:11434',
      model: 'qwen2.5:7b',
      needsKey: false,
      endpoint: '/api/chat'
    },
    anthropic: {
      label: 'Anthropic Claude (nube — requiere clave)',
      baseUrl: 'https://api.anthropic.com',
      model: 'claude-3-5-haiku-latest',
      needsKey: true,
      endpoint: '/v1/messages'
    },
    openaiCompatible: {
      label: 'OpenAI-compatible (LM Studio, llama.cpp, gateway…)',
      baseUrl: 'http://localhost:1234/v1',
      model: 'qwen2.5-7b-instruct',
      needsKey: false,
      endpoint: '/chat/completions'
    }
  };

  const DEFAULT_CONFIG = { provider: 'ollama', baseUrl: '', model: '', apiKey: '' };

  function getConfig() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return Object.assign({}, DEFAULT_CONFIG);
      const c = JSON.parse(raw);
      const legacyKey = c.apiKey || '';
      try {
        c.apiKey = sessionStorage.getItem(SESSION_KEY) || legacyKey;
        if (legacyKey) sessionStorage.setItem(SESSION_KEY, legacyKey);
      } catch (e) { c.apiKey = legacyKey; }
      if (legacyKey) {
        try { localStorage.setItem(STORAGE_KEY, JSON.stringify(Object.assign({}, c, { apiKey: '' }))); } catch (e) { /* ignorar */ }
      }
      return Object.assign({}, DEFAULT_CONFIG, c);
    } catch (e) {
      return Object.assign({}, DEFAULT_CONFIG);
    }
  }

  function saveConfig(cfg) {
    const safe = Object.assign({}, cfg, { apiKey: '' });
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(safe)); } catch (e) { /* ignorar */ }
    try {
      if (cfg && cfg.apiKey) sessionStorage.setItem(SESSION_KEY, cfg.apiKey);
      else sessionStorage.removeItem(SESSION_KEY);
    } catch (e) { /* ignorar */ }
  }

  /* Configuración efectiva (con los valores por defecto del proveedor) */
  function effective(cfg) {
    const p = PROVIDERS[cfg && cfg.provider] || PROVIDERS.ollama;
    return {
      provider: p === PROVIDERS.ollama ? 'ollama' : (cfg.provider === 'anthropic' ? 'anthropic' : 'openaiCompatible'),
      baseUrl: (cfg && cfg.baseUrl || p.baseUrl).replace(/\/+$/, ''),
      model: (cfg && cfg.model || p.model).trim(),
      apiKey: (cfg && cfg.apiKey || '').trim(),
      needsKey: p.needsKey,
      configured: !p.needsKey || !!((cfg && cfg.apiKey || '').trim())
    };
  }

  /* ---------- Prompt ---------- */
  function buildSystemPrompt() {
    return [
      'Eres un analista de procesos experto en Appian. Analizas la descripción de un proceso en lenguaje natural y produces un modelo estructurado en JSON.',
      '',
      'REGLAS DE SALIDA:',
      '- Devuelve ÚNICAMENTE un objeto JSON válido, sin texto adicional y sin bloques de código (sin ```json).',
      '- Usa el idioma de la descripción del usuario (español normalmente).',
      '- El objeto debe tener exactamente esta forma:',
      '{',
      '  "name": "NombreDelProcesoEnPascalCaseSinAcentosNiEspacios",',
      '  "description": "Resumen del proceso en una frase",',
      '  "inputs": [ {"name": "identificador", "type": "Text", "isArray": false, "direction": "INPUT"} ],',
      '  "steps": [',
      '    {"name": "Verbo en infinitivo", "type": "userTask", "assignee": "Rol o vacío", "description": "Detalle de la acción"},',
      '    {"name": "¿Pregunta?", "type": "exclusive", "assignee": "", "description": "Condición"}',
      '  ],',
      '  "branches": []',
      '}',
      '',
      'TIPOS DE PASO (campo type):',
      '- userInput: una persona introduce datos (solicitar, cumplimentar un formulario)',
      '- userTask: una persona revisa, aprueba, decide o resuelve manualmente',
      '- script: acción automática (calcular, actualizar, registrar, generar, rellenar un documento, obtener datos de una regla)',
      '- Si la descripción dice que la información viene «de una regla» o «usando la regla X» (p. ej. «rellenar un documento con información traída de una regla»), crea DOS pasos script consecutivos: primero «Obtener información de la regla» y después la acción que usa esos datos.',
      '- Si la descripción clasifica por tipo («se lee con IA y se clasifica según el tipo, hay 3 tipos»), crea un paso script de clasificación y después una compuerta exclusive con una rama por tipo.',
      '- email: notificación automática por correo',
      '- timer: espera o plazo (p. ej. «tras 5 días»)',
      '- exclusive: compuerta condicional (si… / si no…)',
      '- parallel: ramas simultáneas',
      '- subprocess: llamada a otro proceso',
      '',
      'TIPOS DE INPUT (campo type): Text, Integer, Number, Decimal, Boolean, Date, DateTime, Time, Password, Dictionary, User, Group, Document, DocumentFolder, Record, Any Type. «lista de X» → isArray true.',
      '',
      'COMPUERTAS Y RAMAS:',
      '- Cada compuerta es un paso (type exclusive o parallel). Declárala en "branches":',
      '  {"gateway": <índice del paso compuerta>, "kind": "exclusive"|"parallel", "condition": "pregunta", "a": [índices rama A], "b": [índices rama B o []], "after": <índice del primer paso tras las ramas o null>}',
      '- Los índices son posiciones 0-based dentro de "steps" (no cuentes Inicio ni Fin, los añade la app).',
      '- exclusive: "b" puede ser [] si no existe rama «no»; "after" une ambas ramas (null si no hay continuación).',
      '- parallel: todas las ramas van en "a", "b" suele ser [].',
      '- Compuertas con MÁS de dos ramas: en lugar de "a"/"b" usa "options": [ [índices rama 1], [índices rama 2], … ] con "labels": ["Tipo 1", "Tipo 2", …]. Cada rama puede tener varios pasos contiguos; después va el paso "after".',
      '- Los pasos van en orden cronológico real y las ramas de una compuerta deben ser contiguas: todos los pasos de la rama A, luego los de la B (o las de "options"), luego el paso "after".',
      '- NO anides compuertas dentro de ramas: si una rama necesita otra condición, simplifícala o divide el flujo.',
      '',
      'NOMBRES:',
      '- Pasos con verbo en infinitivo («Revisar solicitud», «Enviar correo»).',
      '- assignee: el rol que ejecuta la acción («Jefe de departamento», «RRHH», «Solicitante») o "" si es automático.',
      '- "name" del proceso en PascalCase, sin tildes ni espacios.',
      '',
      'Las condiciones con «si…», el paralelismo «en paralelo…», los plazos «tras N días» y los roles se extraen de la descripción y se reflejan en pasos y ramas.'
    ].join('\n');
  }

  /* Consejo accionable según el proveedor cuando falla la conexión */
  function providerHelp(provider) {
    if (provider === 'ollama') {
      return 'Instala Ollama (ollama.com), ábrelo una vez para que quede en segundo plano y descarga el modelo: «ollama pull qwen2.5:7b».';
    }
    if (provider === 'anthropic') return 'Revisa que la clave de API sea correcta y tenga saldo.';
    return 'Comprueba que el servidor local (LM Studio, llama.cpp…) esté arrancado y escuchando en la URL indicada.';
  }

  /* ---------- Llamada al proveedor ---------- */
  async function call(cfg, description, system) {
    const c = effective(cfg);
    if (c.provider === 'anthropic' && !c.apiKey) {
      throw new Error('Falta la clave de API de Anthropic. Configúrala en «✨ IA».');
    }
    const p = PROVIDERS[c.provider];
    const url = c.baseUrl + p.endpoint;
    const headers = { 'Content-Type': 'application/json' };
    let body;
    if (c.provider === 'ollama') {
      body = {
        model: c.model, stream: false, format: 'json',
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: description }
        ]
      };
    } else if (c.provider === 'anthropic') {
      headers['x-api-key'] = c.apiKey;
      headers['anthropic-version'] = '2023-06-01';
      headers['anthropic-dangerous-direct-browser-access'] = 'true';
      body = {
        model: c.model, max_tokens: 4096, system,
        messages: [{ role: 'user', content: description }]
      };
    } else {
      if (c.apiKey) headers['Authorization'] = 'Bearer ' + c.apiKey;
      body = {
        model: c.model, stream: false, temperature: 0.2,
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: description }
        ]
      };
    }

    let resp;
    try {
      resp = await fetch(url, { method: 'POST', headers, body: JSON.stringify(body) });
    } catch (e) {
      throw new Error('No se pudo conectar con ' + PROVIDERS[c.provider].label.split(' (')[0] + '. ' + providerHelp(c.provider));
    }
    if (!resp.ok) {
      let detail = '';
      try { detail = (await resp.text()).slice(0, 300); } catch (e) { /* ignorar */ }
      throw new Error('El proveedor respondió HTTP ' + resp.status + (detail ? ': ' + detail : ''));
    }
    const data = await resp.json();
    if (c.provider === 'ollama') return (data.message && data.message.content) || '';
    if (c.provider === 'anthropic') {
      return (data.content || []).filter(b => b.type === 'text').map(b => b.text).join('\n') || '';
    }
    return (data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content) || '';
  }

  /* ---------- Utilidades ---------- */
  let seq = 0;
  function uid(prefix) { seq += 1; return prefix + seq; }
  function cap(s) { return s ? s.charAt(0).toUpperCase() + s.slice(1) : s; }

  function extractJson(text) {
    const t = String(text || '').trim();
    if (!t) return '';
    const fence = t.match(/```(?:json)?\s*([\s\S]*?)```/i);
    const candidate = fence ? fence[1].trim() : t;
    const start = candidate.indexOf('{');
    const end = candidate.lastIndexOf('}');
    if (start === -1 || end === -1 || end <= start) return '';
    return candidate.slice(start, end + 1);
  }

  /* Normaliza el tipo que devuelve la IA a un id de NODE_TYPES */
  function normalizeType(t) {
    const s = String(t || '').toLowerCase().replace(/[^a-záéíóúñ0-9]/g, '');
    if (/^(start|eventodeinicio|inicio)$/.test(s)) return 'start';
    if (/^(userinput|entradadeusuario|entrada)$/.test(s)) return 'userInput';
    if (/^(usertask|tareadeusuario|tarea)$/.test(s)) return 'userTask';
    if (/^(script|scripttask|tareadescript|tareadeproceso|automatica)$/.test(s)) return 'script';
    if (/^(decision)$/.test(s)) return 'decision';
    if (/^(exclusive|exclusivegateway|compuertaexclusiva|compuerta|gatewayexclusivo|si)$/.test(s)) return 'exclusive';
    if (/^(parallel|parallelgateway|compuertaparalela|paralela)$/.test(s)) return 'parallel';
    if (/^(inclusive|inclusivegateway|compuertainclusiva)$/.test(s)) return 'inclusive';
    if (/^(timer|temporizador|espera|delay)$/.test(s)) return 'timer';
    if (/^(email|sendemail|enviarcorreo|correo|notificacion|notify)$/.test(s)) return 'email';
    if (/^(subprocess|subproceso)$/.test(s)) return 'subprocess';
    if (/^(end|eventodefin|fin)$/.test(s)) return 'end';
    return '';
  }

  const INPUT_TYPE_BY_WORD = {
    text: 'Text', texto: 'Text', string: 'Text', cadena: 'Text',
    integer: 'Integer', entero: 'Integer', int: 'Integer',
    number: 'Number', numero: 'Number', número: 'Number', numerico: 'Number', numérico: 'Number',
    decimal: 'Decimal', dinero: 'Number', moneda: 'Number', importe: 'Number', cantidad: 'Number',
    boolean: 'Boolean', booleano: 'Boolean', bool: 'Boolean',
    date: 'Date', fecha: 'Date',
    datetime: 'DateTime', 'fechayhora': 'DateTime',
    time: 'Time', hora: 'Time',
    password: 'Password', contrasena: 'Password', contraseña: 'Password',
    dictionary: 'Dictionary', diccionario: 'Dictionary', map: 'Dictionary',
    user: 'User', usuario: 'User',
    group: 'Group', grupo: 'Group',
    document: 'Document', documento: 'Document',
    documentfolder: 'DocumentFolder', carpeta: 'DocumentFolder',
    record: 'Record', registro: 'Record',
    'anytype': 'Any Type', cualquiera: 'Any Type', any: 'Any Type',
    id: 'Number', identificador: 'Number', codigo: 'Number', código: 'Number'
  };

  function normalizeInputType(t) {
    const s = String(t || '').toLowerCase().replace(/[^a-záéíóúñ0-9]/g, '');
    if (!s) return '';
    return INPUT_TYPE_BY_WORD[s] || '';
  }

  /* ---------- JSON de la IA -> modelo Appian ---------- */
  function jsonToModel(obj, warnings) {
    warnings = warnings || [];
    const P = root.AppianParser;
    if (!obj || typeof obj !== 'object') {
      warnings.push('La IA no devolvió un objeto JSON válido.');
      return null;
    }
    const steps = Array.isArray(obj.steps) ? obj.steps : [];
    if (!steps.length) {
      warnings.push('La IA no devolvió ningún paso; no se pudo crear el modelo.');
      return null;
    }

    /* Inputs */
    const inputs = (Array.isArray(obj.inputs) ? obj.inputs : []).map((inp, i) => {
      const type = normalizeInputType(inp && inp.type);
      if (!type) warnings.push('Input «' + (inp && inp.name || '') + '» con tipo desconocido «' + (inp && inp.type || '') + '»: se asignó Text.');
      const name = String(inp && inp.name || '').trim() || 'campo' + (i + 1);
      return {
        id: uid('i'), name,
        type: type || 'Text',
        isArray: !!(inp && inp.isArray),
        direction: (inp && (inp.direction === 'OUTPUT' || inp.direction === 'INPUT_OUTPUT')) ? inp.direction : 'INPUT'
      };
    });

    /* Nodos */
    const seen = new Set();
    const uniq = (name) => {
      const base = name || 'Paso';
      if (!seen.has(base.toLowerCase())) { seen.add(base.toLowerCase()); return base; }
      let i = 2;
      while (seen.has((base + ' ' + i).toLowerCase())) i++;
      const out = base + ' ' + i;
      seen.add(out.toLowerCase());
      return out;
    };
    const nodes = [
      { id: uid('n'), name: 'Inicio', type: 'start', assignee: '', description: 'Evento de inicio del proceso', gateway: null }
    ];
    const stepIds = [];
    steps.forEach((s, i) => {
      const rawType = normalizeType(s && s.type);
      let type = rawType;
      let typeWarn = '';
      if (!type) {
        type = P.detectNodeType(String(s && (s.name + ' ' + s.description) || ''), []);
        if (!type) { type = 'userTask'; }
        typeWarn = 'Paso ' + (i + 1) + ' («' + (s && s.name || '') + '») con tipo desconocido «' + (s && s.type || '') + '»: se asignó ' + type + '.';
      }
      if (type === 'start' || type === 'end') {
        warnings.push('Paso ' + (i + 1) + ': los eventos Inicio/Fin los añade la app; se omitió «' + (s && s.name || '') + '».');
        return;
      }
      if (typeWarn) warnings.push(typeWarn);
      const name = String(s && s.name || '').trim();
      const node = {
        id: uid('n'),
        name: uniq(name || ('Paso ' + (i + 1))),
        type,
        assignee: String(s && s.assignee || '').trim(),
        description: String(s && s.description || '').trim() || name,
        gateway: null
      };
      nodes.push(node);
      stepIds.push(node.id);
    });
    if (nodes.length === 1) {
      warnings.push('La IA no devolvió pasos válidos; no se pudo crear el modelo.');
      return null;
    }
    nodes.push({ id: uid('n'), name: 'Fin', type: 'end', assignee: '', description: 'Evento de fin del proceso', gateway: null });

    /* Ramas (índices 0-based sobre "steps") */
    (Array.isArray(obj.branches) ? obj.branches : []).forEach((br, bi) => {
      const gIdx = Number(br && br.gateway);
      const gNode = nodes[1 + gIdx]; // nodes[0] = Inicio
      if (!gNode || !/^(exclusive|parallel|inclusive|decision)$/.test(gNode.type)) {
        warnings.push('Rama ' + (bi + 1) + ': el índice de compuerta («' + (br && br.gateway) + '») no apunta a una compuerta válida. Se ignoró.');
        return;
      }
      const idxToId = (x) => (Number.isFinite(Number(x)) && Number(x) >= 0 && Number(x) < stepIds.length) ? stepIds[Number(x)] : null;
      const a = (Array.isArray(br.a) ? br.a : []).map(idxToId).filter(Boolean);
      const b = (Array.isArray(br.b) ? br.b : []).map(idxToId).filter(Boolean);
      const afterRaw = br.after;
      const after = (afterRaw === null || afterRaw === undefined || afterRaw === '') ? null : idxToId(afterRaw);
      const options = Array.isArray(br.options) ? br.options.map(opt => (Array.isArray(opt) ? opt : []).map(idxToId).filter(Boolean)).filter(ch => ch.length) : [];
      if (!a.length && !b.length && !options.length) {
        warnings.push('Rama ' + (bi + 1) + ' de «' + gNode.name + '» sin pasos: se ignoró.');
        return;
      }
      if (options.length) {
        /* Compuertas con más de dos ramas («hay 3 tipos») */
        const labels = Array.isArray(br.labels) ? br.labels : [];
        gNode.gateway = {
          a: options[0][0] || null,
          aChain: options[0] || [],
          b: options[1] ? options[1][0] : null,
          bChain: options[1] || [],
          branches: options.map((ch, oi) => ({
            node: ch[0] || null,
            chain: ch,
            condition: String(labels[oi] || '').trim() || 'Opción ' + (oi + 1)
          })),
          after,
          nextIsB: false,
          isParallel: gNode.type === 'parallel'
        };
      } else {
        gNode.gateway = {
          a: a[0] || null,
          aChain: a,
          b: b[0] || null,
          bChain: b,
          after,
          nextIsB: false,
          isParallel: gNode.type === 'parallel'
        };
      }
      const condition = String(br.condition || '').trim().replace(/^¿/, '').replace(/\?+$/, '').replace(/[.;,]+$/, '').trim();
      if (condition && gNode.type !== 'parallel') {
        const base = '¿' + cap(condition.slice(0, 50)) + '?';
        if (base.toLowerCase() !== gNode.name.toLowerCase()) gNode.name = uniq(base);
        if (!gNode.description) gNode.description = String(br.condition || '').trim();
      }
    });

    /* Modelo final: buildConnections deduce las conexiones a partir del orden y las ramas */
    const model = {
      name: String(obj.name || '').trim() || 'ProcesoNuevo',
      description: String(obj.description || '').trim().slice(0, 500),
      inputs,
      nodes,
      connections: P.buildConnections(nodes),
      roles: []
    };
    if (!model.connections.length) warnings.push('No se pudieron deducir conexiones: revisa la pestaña Flujo.');
    return { model: P.sanitizeModel(model), warnings };
  }

  /* ---------- API pública ---------- */
  async function generate(cfg, description) {
    const system = buildSystemPrompt();
    const text = await call(cfg, description, system);
    const json = extractJson(text);
    if (!json) throw new Error('La IA no devolvió JSON válido. Prueba otra vez o con otro modelo.');
    let obj;
    try { obj = JSON.parse(json); } catch (e) { throw new Error('La IA devolvió JSON inválido: ' + e.message); }
    const warnings = [];
    const res = jsonToModel(obj, warnings);
    if (!res) throw new Error('La IA no devolvió un modelo utilizable.');
    return res;
  }

  async function testConnection(cfg) {
    const c = effective(cfg);
    if (c.provider === 'anthropic' && !c.apiKey) throw new Error('Falta la clave de API de Anthropic.');
    const p = PROVIDERS[c.provider];
    const url = c.baseUrl + p.endpoint;
    const headers = { 'Content-Type': 'application/json' };
    let body;
    if (c.provider === 'ollama') {
      body = { model: c.model, stream: false, messages: [{ role: 'user', content: 'Responde solo: OK' }] };
    } else if (c.provider === 'anthropic') {
      headers['x-api-key'] = c.apiKey;
      headers['anthropic-version'] = '2023-06-01';
      headers['anthropic-dangerous-direct-browser-access'] = 'true';
      body = { model: c.model, max_tokens: 16, messages: [{ role: 'user', content: 'Responde solo: OK' }] };
    } else {
      if (c.apiKey) headers['Authorization'] = 'Bearer ' + c.apiKey;
      body = { model: c.model, stream: false, max_tokens: 16, messages: [{ role: 'user', content: 'Responde solo: OK' }] };
    }
    const t0 = Date.now();
    let resp;
    try {
      resp = await fetch(url, { method: 'POST', headers, body: JSON.stringify(body) });
    } catch (e) {
      throw new Error('No se pudo conectar con ' + PROVIDERS[c.provider].label.split(' (')[0] + '. ' + providerHelp(c.provider));
    }
    if (!resp.ok) throw new Error('HTTP ' + resp.status + ' — revisa la clave o la URL.');
    await resp.json();
    return { ms: Date.now() - t0, model: c.model };
  }

  const api = {
    PROVIDERS, DEFAULT_CONFIG, getConfig, saveConfig, effective,
    buildSystemPrompt, call, extractJson, normalizeType, normalizeInputType,
    jsonToModel, generate, testConnection, providerHelp, debug: { jsonToModel }
  };
  root.AppianAI = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
