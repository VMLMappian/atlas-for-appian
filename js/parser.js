/* Parser de lenguaje natural (español) a modelo de proceso Appian.
 * Uso: AppianParser.parse(texto) -> { model, warnings }
 * El modelo: { name, description, inputs, nodes, connections }
 */
(function (root) {
  'use strict';

  const APPIAN_TYPES = [
    'Text', 'Integer', 'Number', 'Decimal', 'Boolean', 'Date', 'DateTime', 'Time',
    'Password', 'Dictionary', 'User', 'Group', 'Document', 'DocumentFolder', 'Record', 'Any Type'
  ];

  const NODE_TYPES = [
    { id: 'start', label: 'Evento de inicio', appian: 'StartEvent', color: '#2f9e5f' },
    { id: 'userInput', label: 'Entrada de usuario', appian: 'UserInputTask', color: '#2f6fbf' },
    { id: 'userTask', label: 'Tarea de usuario', appian: 'UserTask', color: '#2f6fbf' },
    { id: 'script', label: 'Tarea de script', appian: 'ScriptTask', color: '#d98c1f' },
    { id: 'decision', label: 'Decisión', appian: 'Decision', color: '#7d5bb8' },
    { id: 'exclusive', label: 'Compuerta exclusiva', appian: 'ExclusiveGateway', color: '#7d5bb8' },
    { id: 'parallel', label: 'Compuerta paralela', appian: 'ParallelGateway', color: '#5b7bb8' },
    { id: 'inclusive', label: 'Compuerta inclusiva', appian: 'InclusiveGateway', color: '#5b7bb8' },
    { id: 'timer', label: 'Temporizador', appian: 'Timer', color: '#3f8f8f' },
    { id: 'email', label: 'Enviar correo', appian: 'SendEmail', color: '#b85b6b' },
    { id: 'subprocess', label: 'Subproceso', appian: 'SubProcess', color: '#6b7280' },
    { id: 'end', label: 'Evento de fin', appian: 'EndEvent', color: '#c0392b' }
  ];

  const TYPE_BY_ID = {};
  NODE_TYPES.forEach(t => { TYPE_BY_ID[t.id] = t; });

  /* ---------- Utilidades ---------- */
  let seq = 0;
  function uid(prefix) { seq += 1; return prefix + seq; }
  function cap(s) { return s ? s.charAt(0).toUpperCase() + s.slice(1) : s; }
  function clean(s) { return s.replace(/\s+/g, ' ').replace(/^\s+|\s+$/g, ''); }
  function stripPunct(s) { return s.replace(/[.,;:!?¿¡]+$/g, '').replace(/^\s+|\s+$/g, ''); }

  /* Mapa verbo en 3ª persona -> infinitivo (para nombres de nodo) */
  const VERB_INF = {
    solicita: 'Solicitar', revisa: 'Revisar', aprueba: 'Aprobar', valida: 'Validar',
    analiza: 'Analizar', evalúa: 'Evaluar', comprueba: 'Comprobar', verifica: 'Verificar',
    calcula: 'Calcular', actualiza: 'Actualizar', guarda: 'Guardar', almacena: 'Almacenar',
    registra: 'Registrar', notifica: 'Notificar', envía: 'Enviar', envia: 'Enviar',
    espera: 'Esperar', decide: 'Decidir', gestiona: 'Gestionar', tramita: 'Tramitar',
    atiende: 'Atender', inspecciona: 'Inspeccionar', contrasta: 'Contrastar',
    genera: 'Generar', consulta: 'Consultar', obtiene: 'Obtener', recupera: 'Recuperar',
    procesa: 'Procesar', transforma: 'Transformar', asigna: 'Asignar', crea: 'Crear',
    presenta: 'Presentar', comunica: 'Comunicar', avisa: 'Avisar', informa: 'Informar',
    remite: 'Remitir', convierte: 'Convertir', autoriza: 'Autorizar', supervisa: 'Supervisar',
    archiva: 'Archivar', exporta: 'Exportar', importa: 'Importar', elimina: 'Eliminar',
    añade: 'Añadir', modifica: 'Modificar', integra: 'Integrar', publica: 'Publicar',
    rechaza: 'Rechazar', acepta: 'Aceptar', confirma: 'Confirmar', cumplimenta: 'Cumplimentar',
    rellena: 'Rellenar', introduce: 'Introducir', entrega: 'Entregar', adjunta: 'Adjuntar',
    firma: 'Firmar', digitaliza: 'Digitalizar', clasifica: 'Clasificar', estudia: 'Estudiar',
    examina: 'Examinar', contabiliza: 'Contabilizar', factura: 'Facturar', paga: 'Pagar',
    cobra: 'Cobrar', compra: 'Comprar', vende: 'Vender', reserva: 'Reservar',
    cancela: 'Cancelar', amplia: 'Ampliar', reduce: 'Reducir', aumenta: 'Aumentar',
    descarga: 'Descargar', sube: 'Subir', carga: 'Cargar', imprime: 'Imprimir',
    lee: 'Leer', escribe: 'Escribir', termina: 'Terminar', extrae: 'Extraer',
    reconoce: 'Reconocer', escanea: 'Escanear', interpreta: 'Interpretar',
    detecta: 'Detectar', identifica: 'Identificar',
    resuelve: 'Resolver', contesta: 'Contestar', responde: 'Responder', soluciona: 'Solucionar',
    da: 'Dar', hace: 'Hacer', pone: 'Poner', tiene: 'Tener', busca: 'Buscar', abre: 'Abrir',
    cierra: 'Cerrar', instala: 'Instalar', configura: 'Configurar', define: 'Definir',
    prepara: 'Preparar', organiza: 'Organizar', planifica: 'Planificar', programa: 'Programar',
    emite: 'Emitir', expide: 'Expedir', inicia: 'Iniciar', finaliza: 'Finalizar', concluye: 'Concluir',
    /* inglés */
    submits: 'Submit', approves: 'Approve', reviews: 'Review', registers: 'Register',
    notifies: 'Notify', sends: 'Send', checks: 'Check', validates: 'Validate', generates: 'Generate',
    updates: 'Update', saves: 'Save', waits: 'Wait', calculates: 'Calculate', creates: 'Create',
    receives: 'Receive', processes: 'Process', assigns: 'Assign', deletes: 'Delete', confirms: 'Confirm',
    rejects: 'Reject', accepts: 'Accept', archives: 'Archive', transforms: 'Transform', converts: 'Convert',
    downloads: 'Download', uploads: 'Upload', prints: 'Print', signs: 'Sign', analyzes: 'Analyze',
    verifies: 'Verify', manages: 'Manage', decides: 'Decide', classifies: 'Classify', examines: 'Examine',
    notified: 'Notificar', sent: 'Enviar', registered: 'Registrar', approved: 'Aprobar', submitted: 'Solicitar',
    received: 'Recibir', updated: 'Actualizar', saved: 'Guardar', checked: 'Comprobar', generated: 'Generar',
    created: 'Crear', emailed: 'Enviar', filled: 'Rellenar', entered: 'Introducir', reviewed: 'Revisar'
  };
  const VERB_KEYS = Object.keys(VERB_INF).sort((a, b) => b.length - a.length);
  const VERB_SET = new Set(VERB_KEYS);
  /* Formas en infinitivo (para frases de título tipo «Proceso para rellenar…» o inglés) */
  const VERB_INF_FORMS = new Set(Object.values(VERB_INF).map(v => v.toLowerCase()));

  /* Futuros y subjuntivos irregulares (forma -> 3ª persona presente) */
  const IRREG_FUTURE = {
    tendrá: 'tiene', tendrán: 'tienen', hará: 'hace', harán: 'hacen',
    pondrá: 'pone', pondrán: 'ponen', saldrá: 'sale', saldrán: 'salen',
    vendrá: 'viene', vendrán: 'vienen', dirá: 'dice', dirán: 'dicen',
    dará: 'da', darán: 'dan', obtendrá: 'obtiene', obtendrán: 'obtienen',
    tendra: 'tiene', tendran: 'tienen', hara: 'hace', haran: 'hacen',
    pondra: 'pone', pondran: 'ponen', saldra: 'sale', saldran: 'salen',
    vendra: 'viene', vendran: 'vienen', dira: 'dice', diran: 'dicen',
    dara: 'da', daran: 'dan', obtendra: 'obtiene', obtendran: 'obtienen'
  };
  const IRREG_SUBJ = {
    tenga: 'tiene', tengan: 'tienen', haga: 'hace', hagan: 'hacen',
    ponga: 'pone', pongan: 'ponen', salga: 'sale', salgan: 'salen',
    venga: 'viene', vengan: 'vienen', diga: 'dice', digan: 'dicen',
    sepa: 'sabe', sepan: 'saben', dé: 'da', obtenga: 'obtiene', obtengan: 'obtienen',
    introduzca: 'introduce', reduzca: 'reduce'
  };

  /* Subjuntivos comunes que se usan en descripciones («una vez termine…», «cuando finalice…»).
   * Lista explícita a propósito: la generación automática choca con sustantivos
   * («informe» es el subjuntivo de «informa»). Solo formas seguras. */
  const SUBJ_MAP = {
    termine: 'termina', terminen: 'termina', finalice: 'finaliza', finalicen: 'finaliza',
    concluya: 'concluye', concluyan: 'concluye', acabe: 'acaba', acaben: 'acaba',
    complete: 'completa', completen: 'completa', clasifique: 'clasifica', clasifiquen: 'clasifica',
    envie: 'envía', envíe: 'envía', envien: 'envía', envíen: 'envía',
    lea: 'lee', lean: 'lee', suba: 'sube', suban: 'sube', escriba: 'escribe', escriban: 'escribe',
    cargue: 'carga', carguen: 'carga', pague: 'paga', paguen: 'paga',
    apruebe: 'aprueba', aprueben: 'aprueba', valide: 'valida', validen: 'valida',
    registre: 'registra', registren: 'registra', notifique: 'notifica', notifiquen: 'notifica',
    gestione: 'gestiona', gestionen: 'gestiona', tramite: 'tramita', tramiten: 'tramita',
    actualice: 'actualiza', actualicen: 'actualiza', genere: 'genera', generen: 'genera',
    procese: 'procesa', procesen: 'procesa', asigne: 'asigna', asignen: 'asigna',
    analice: 'analiza', analicen: 'analiza', evalue: 'evalúa', evalúe: 'evalúa',
    compruebe: 'comprueba', comprueben: 'comprueba', verifique: 'verifica', verifiquen: 'verifica',
    solicite: 'solicita', soliciten: 'solicita', revise: 'revisa', revisen: 'revisa',
    llame: 'llama', llamen: 'llama', ejecute: 'ejecuta', ejecuten: 'ejecuta',
    consulte: 'consulta', consulten: 'consulta', obtenga: 'obtiene', obtengan: 'obtiene'
  };

  /* Forma verbal -> 3ª persona presente: «subirá»->«sube», «termine»->«termina»,
   * «clasificarán»->«clasifican»… Se genera a partir de VERB_INF más las irregulares. */
  const VERB_CANON = (function () {
    const map = {};
    /* Primera escritura gana: las claves en español van antes en VERB_INF, así que
     * «enviará» se asigna a «envía» y no a la clave inglesa «emailed» (mismo infinitivo). */
    Object.keys(VERB_INF).forEach(k => {
      const lk = k.toLowerCase();
      if (!map[lk]) map[lk] = lk;
      const inf = VERB_INF[k].toLowerCase();
      if (!map[inf + 'á']) map[inf + 'á'] = lk;   // futuro 3ª sing. («subirá»)
      if (!map[inf + 'a']) map[inf + 'a'] = lk;   // idem sin tilde («subira»)
      if (!map[inf + 'án']) map[inf + 'án'] = lk; // futuro 3ª plur. («subirán»)
      if (!map[inf + 'an']) map[inf + 'an'] = lk; // idem sin tilde («subiran»)
    });
    Object.keys(IRREG_FUTURE).forEach(f => { map[f] = IRREG_FUTURE[f]; });
    Object.keys(IRREG_SUBJ).forEach(f => { map[f] = IRREG_SUBJ[f]; });
    Object.keys(SUBJ_MAP).forEach(f => { map[f] = SUBJ_MAP[f]; });
    return map;
  })();

  /* Reemplaza verbos conjugados por su 3ª persona presente («se clasificará» -> «se clasifica»).
   * Se usa solo para detección de tipo y separación de frases; el texto original se conserva
   * para nombres y descripciones. */
  function normalizeVerbs(text) {
    return String(text || '').replace(/[a-záéíóúñ]+/gi, (w) => {
      const canon = VERB_CANON[w.toLowerCase()];
      return canon || w;
    });
  }

  /* Detección de roles/asignados */
  const ROLE_RE = /^(?:(?:el|la|los|las|un|una|al|a la|por|the|a|an)\s+)?(?:(?:departamento|área|unidad|servicio|oficina|sección|department|area|unit|office)\s+(?:de|del|de la|of|the)\s+)?(?:rr\.?\s*hh\.?|recursos humanos|human resources|dirección|director[a]?|jefe[a]?|gerente|gestor[a]?|técnic[oa]|administrador[a]?|responsable|supervisor[a]?|comercial|contable|auditor[a]?|abogad[oa]|jurídic[oa]|médic[oa]|enfermer[oa]|operador[a]?|analista|consultor[a]?|coordinador[a]?|secretari[oa]|asistente|agente|cliente|empleado|solicitante|ciudadano|usuario|trabajador[a]?|informátic[oa]|prevención|calidad|compras|ventas|logística|finanzas|personal|plantilla|equipo|comit[eé]|gerencia|subdirección|negociado|registro|manager|director|supervisor|hr|employee|applicant|technician|analyst|coordinator|assistant|secretary|agent|clerk|accountant|auditor|lawyer|legal|quality|purchasing|sales|logistics|finance|operations|marketing|support|team|department|admin|administrator|reviewer|approver|operator|specialist|consultant|engineer|developer|designer)/i;
  const DEPT_ABSORB = new Set(['departamento', 'compras', 'ventas', 'personal', 'calidad', 'prevención', 'prevencion', 'rr.hh.', 'rrhh', 'logística', 'logistica', 'finanzas', 'jurídica', 'juridica', 'administración', 'administracion', 'gestión', 'gestion', 'recursos', 'recursos humanos', 'atención', 'atencion', 'sistemas', 'informática', 'informatica', 'producción', 'produccion', 'operaciones', 'marketing', 'contabilidad', 'tesorería', 'tesoreria', 'proyectos', 'innovación', 'innovacion', 'soporte', 'comunicación', 'comunicacion', 'ingeniería', 'ingenieria', 'mantenimiento', 'desarrollo', 'legal', 'exportación', 'exportacion', 'comercial', 'compras y suministros', 'gestión de riesgos', 'riesgos']);

  /* Referencia a una regla Appian: «información traída de una regla», «usando la regla X»,
   * «con datos de la regla». En un paso automático, la obtención de datos es un paso previo. */
  const RULE_REF_RE = /informaci[oó]n\s+(?:tra[ií]da|obtenida|recuperada|sacada|tomada)\s+de\s+(?:una|la)\s+regla|usando\s+(?:una\s+|la\s+)?regla|con\s+datos?\s+de\s+(?:una|la)\s+regla/i;
  /* Complemento «con datos/información…» o «usando la regla…» que sobra en el nombre del nodo */
  const CON_TRIM_RE = /\s+(?:con\s+(?:(?:la|el|los|las|una|un|su|sus)\s+)?(?:informaci[oó]n|datos?|contenido|resultados?|valores?|detalles?|campos?|importes?|c[oó]digos?|documentos?|nombres?|precios?)|usando\s+(?:una\s+|la\s+)?regla)/i;

  const NOISE_WORDS = new Set([
    'el proceso', 'la solicitud', 'el sistema', 'los pasos', 'las etapas', 'pasos', 'etapas',
    'nodos', 'el flujo', 'en el proceso', 'el modelo', 'proceso', 'a continuación', 'después',
    'luego', 'además', 'entonces', 'seguidamente', 'el', 'la', 'los', 'las', 'un', 'una',
    'y', 'se', 'de', 'del', 'para', 'con', 'que', 'por'
  ]);

  /* ---------- Tipos de input ---------- */
  const TYPE_MAP = [
    [/^texto$/i, 'Text'], [/^text$/i, 'Text'], [/^string$/i, 'Text'], [/^cadena$/i, 'Text'],
    [/^n[uú]mero$/i, 'Number'], [/^numeric$/i, 'Number'], [/^num[eé]ric[oa]$/i, 'Number'],
    [/^(dinero|moneda|importe|precio|coste|cantidad)$/i, 'Number'],
    [/^entero$/i, 'Integer'], [/^integer$/i, 'Integer'], [/^int$/i, 'Integer'],
    [/^decimal$/i, 'Decimal'],
    [/^booleano$/i, 'Boolean'], [/^boolean$/i, 'Boolean'], [/^bool$/i, 'Boolean'],
    [/^(s[ií]\/no|s[ií] o no)$/i, 'Boolean'],
    [/^fecha$/i, 'Date'], [/^date$/i, 'Date'],
    [/^fecha[- ]?y[- ]?hora$/i, 'DateTime'], [/^datetime$/i, 'DateTime'], [/^date[- ]?time$/i, 'DateTime'],
    [/^hora$/i, 'Time'], [/^time$/i, 'Time'],
    [/^contrase[nñ]a$/i, 'Password'], [/^password$/i, 'Password'],
    [/^diccionario/i, 'Dictionary'], [/^map$/i, 'Dictionary'],
    [/^usuario$/i, 'User'], [/^user$/i, 'User'],
    [/^grupo$/i, 'Group'], [/^group$/i, 'Group'],
    [/^documento$/i, 'Document'], [/^document$/i, 'Document'],
    [/^carpeta/i, 'DocumentFolder'], [/^folder$/i, 'DocumentFolder'],
    [/^registro$/i, 'Record'], [/^record$/i, 'Record'],
    [/^(cualquiera|any|any type|cualquier tipo)$/i, 'Any Type'],
    [/^(id|identificador|identificaci[oó]n|c[oó]digo)$/i, 'Number']
  ];
  const ARRAY_RE = /\b(lista|vector|array|conjunto|varios|m[uú]ltiples|colecci[oó]n|[]\[])\b/i;
  const DIRECTION_RE = /\b(salida|output|resultado)\b/i;

  function parseType(token) {
    for (let i = 0; i < TYPE_MAP.length; i++) {
      if (TYPE_MAP[i][0].test(token)) return TYPE_MAP[i][1];
    }
    return null;
  }

  function parseInputToken(tok) {
    tok = clean(tok.replace(/^pv!/i, ''));
    if (!tok || tok.length > 60) return null;
    let name = tok;
    let type = 'Text';
    let isArray = false;
    let direction = 'INPUT';
    let m = tok.match(/^(.+?)\s*\(\s*(.+?)\s*\)\s*$/);
    if (m) {
      name = m[1];
      const typeText = clean(m[2]);
      isArray = ARRAY_RE.test(typeText);
      let base = typeText.replace(ARRAY_RE, '').replace(/\bde\b/g, ' ').trim();
      type = parseType(base) || 'Text';
    } else {
      m = tok.match(/^(.+?)\s*[:=]\s*(.+?)\s*$/);
      if (m) {
        name = m[1];
        const typeText = clean(m[2]);
        isArray = ARRAY_RE.test(typeText);
        type = parseType(typeText.replace(ARRAY_RE, '').replace(/\bde\b/g, ' ').trim()) || 'Text';
      }
    }
    if (DIRECTION_RE.test(name) || DIRECTION_RE.test(tok)) direction = 'OUTPUT';
    name = clean(name).replace(/^(?:el|la|los|las|un|una|una lista de|varios|varias|varios datos de|unos)\s+/i, '');
    if (!name || name.length > 60) return null;
    return { name, type, isArray, direction };
  }

  function extractInputs(text, inputs, seen) {
    /* Declaraciones con dos puntos: "Inputs: a (texto), b (número)" */
    const declRe = /\b(inputs?|entradas?|variables?|par[áa]metros?|pv!)\s*:\s*([^.;\n]+)/gi;
    let m;
    while ((m = declRe.exec(text)) !== null) {
      const value = clean(m[2]);
      if (value.length < 2) continue;
      value.split(/,|;|\b y \b/i).map(clean).filter(Boolean).forEach(tok => {
        const parsed = parseInputToken(tok);
        if (parsed && !seen.has(parsed.name.toLowerCase())) {
          seen.add(parsed.name.toLowerCase());
          inputs.push(Object.assign({ id: uid('i') }, parsed));
        }
      });
    }
    /* Frase "el proceso recibe X, Y y Z" */
    const recRe = /\b(?:el\s+)?proceso\s+(?:recibe|receives)\s+(.+?)(?:\.|;|$)/i;
    const r = recRe.exec(text.replace(/\b(inputs?|entradas?|variables?|par[áa]metros?|pv!)\s*:.*?(?:\.|;|$)/gi, ''));
    if (r) {
      r[1].split(/,|;|\b y \b/i).map(clean).filter(Boolean).forEach(tok => {
        if (tok.split(/\s+/).some(w => VERB_SET.has(w.toLowerCase().replace(/[^a-záéíóúñ]/gi, '')))) return; // token con verbo -> no es input
        const parsed = parseInputToken(tok);
        if (parsed && !seen.has(parsed.name.toLowerCase())) {
          seen.add(parsed.name.toLowerCase());
          inputs.push(Object.assign({ id: uid('i') }, parsed));
        }
      });
    }
  }

  /* ---------- Nombre del proceso ---------- */
  function extractName(text) {
    let m = text.match(/\bproceso\s+(?:de|para|denominado|llamado)\s+([^.;\n]+)/i);
    let base = m ? m[1] : null;
    if (!base) {
      m = text.match(/\b([^.;\n]+?)\s+process\b/i);
      base = m ? m[1] : null;
    }
    if (!base) {
      m = text.match(/\b(?:modelar|crear|automatizar|generar)\s+(?:el\s+)?(?:proceso\s+)?(?:de\s+)?([^.;\n]+)/i);
      base = m ? m[1] : null;
    }
    if (!base) {
      const first = text.split(/[.;\n]/)[0] || text;
      if (/^(?:el\s+)?proceso\s+(?:recibe|receives)\b/i.test(first)) return 'ProcesoNuevo';
      base = first.replace(/\bproceso\b/i, '').trim();
    }
    base = clean(base).replace(/^(?:de|del|para)\s+/i, '');
    if (!base) return 'ProcesoNuevo';
    const stop = /^(de|del|de la|de los|de las|para|un|una|el|la|los|las|que|y|o|e|su|sus)\s+$/i;
    const words = base.split(/\s+/).filter(w => !stop.test(w));
    const name = words.map(w => cap(w.replace(/[^a-zA-ZáéíóúñÁÉÍÓÚÑ0-9]/g, ''))).join('');
    return name || 'ProcesoNuevo';
  }

  /* ---------- División en frases ---------- */
  function splitChunks(text) {
    let t = text.replace(/\s+/g, ' ').trim();
    t = t.replace(/\b(a continuación|entonces|seguidamente|después),?\b/gi, '. ');
    t = t.replace(/\b(además),?\b/gi, '. ');
    /* «X y una vez termine se hace Y» -> «X. una vez termine se hace Y» */
    t = t.replace(/\b,?\s+y\s+(una vez(?: que)?|cuando|al |tras |despu[eé]s de)\b/gi, '. $1');
    /* Separar cláusulas tras coma: «en PDF, esta solicitud se leerá…» */
    t = t.replace(/, (?=(?:esta|este|estos|estas|eso|ello|ella|dicha|dicho|el cual|la cual|los cuales|las cuales|el que|la que|lo que|lo cual|una vez|cuando|finalmente|por u[ú]ltimo|al final|as[ií]|en ese caso|por tanto|por eso|por ello)\b)/gi, '. ');
    const chunks = t.split(/[.;\n]+/).map(clean).filter(Boolean);
    /* Separar "hace A y hace B" cuando "y" va seguida de un verbo conocido (cualquier forma).
     * Ojo: \b es ASCII y no reconoce vocales acentuadas («clasificará»), por eso el límite
     * final se comprueba con (?![a-záéíóúñ0-9_]) en lugar de \b. */
    const verbAlt = Object.keys(VERB_CANON).sort((a, b) => b.length - a.length).join('|');
    const yRe = new RegExp('\\b y \\b(?=(?:se |el |la |los |las |un |una |le |al |a la |su |sus |nos |me |te |no |lo |esto |ello )?(' + verbAlt + ')(?![a-záéíóúñ0-9_]))', 'i');
    const out = [];
    chunks.forEach(chunk => {
      let rest = chunk;
      let m;
      while ((m = yRe.exec(rest))) {
        const before = rest.slice(0, m.index);
        if (clean(before)) out.push(clean(before));
        rest = rest.slice(m.index + m[0].length).replace(/^y\s+/i, '');
      }
      if (clean(rest)) out.push(clean(rest));
    });
    return out;
  }

  /* Tipo por verbo en infinitivo: «Proceso para rellenar un documento…» -> script */
  const INF_TYPE = {
    solicitar: 'userInput', cumplimentar: 'userInput', introducir: 'userInput', presentar: 'userInput', entregar: 'userInput',
    submit: 'userInput', enter: 'userInput', fill: 'userInput', subir: 'userInput',
    rellenar: 'script', leer: 'userTask', escribir: 'script',
    revisar: 'userTask', aprobar: 'userTask', validar: 'userTask', analizar: 'userTask',
    evaluar: 'userTask', comprobar: 'userTask', verificar: 'userTask', gestionar: 'userTask',
    tramitar: 'userTask', atender: 'userTask', inspeccionar: 'userTask', contrastar: 'userTask',
    autorizar: 'userTask', supervisar: 'userTask', clasificar: 'userTask', estudiar: 'userTask',
    examinar: 'userTask', firmar: 'userTask', resolver: 'userTask', contestar: 'userTask',
    responder: 'userTask', solucionar: 'userTask',
    review: 'userTask', approve: 'userTask', validate: 'userTask', analyze: 'userTask',
    verify: 'userTask', check: 'userTask', manage: 'userTask', supervise: 'userTask',
    decidir: 'decision', determinar: 'decision', decide: 'decision',
    calcular: 'script', actualizar: 'script', guardar: 'script', almacenar: 'script',
    registrar: 'script', generar: 'script', consultar: 'script', obtener: 'script',
    recuperar: 'script', procesar: 'script', transformar: 'script', convertir: 'script',
    asignar: 'script', crear: 'script', archivar: 'script', exportar: 'script',
    importar: 'script', eliminar: 'script', añadir: 'script', modificar: 'script',
    integrar: 'script', publicar: 'script', contabilizar: 'script', facturar: 'script',
    digitalizar: 'script', cargar: 'script', descargar: 'script', subir: 'script',
    imprimir: 'script', configurar: 'script', instalar: 'script', definir: 'script',
    preparar: 'script', organizar: 'script', planificar: 'script', programar: 'script',
    emitir: 'script', expedir: 'script', iniciar: 'script', finalizar: 'script',
    concluir: 'script', pagar: 'script', cobrar: 'script', comprar: 'script', vender: 'script',
    extraer: 'script', reconocer: 'script', escanear: 'script', interpretar: 'script',
    detectar: 'script', identificar: 'script',
    update: 'script', save: 'script', store: 'script', register: 'script', generate: 'script',
    create: 'script', process: 'script', calculate: 'script', convert: 'script', delete: 'script',
    archive: 'script', import: 'script', export: 'script', modify: 'script', download: 'script',
    upload: 'script', print: 'script', sign: 'script',
    notificar: 'email', enviar: 'email', comunicar: 'email', avisar: 'email',
    informar: 'email', remitir: 'email', notify: 'email', send: 'email', email: 'email',
    esperar: 'timer', wait: 'timer'
  };
  const INF_TYPE_RE = new RegExp('\\b(' + Object.keys(INF_TYPE).join('|') + ')\\b');

  /* ¿El resto de una frase de título («Proceso para …») contiene una acción real?
   * Solo los infinitivos cuentan: los títulos usan «de + sustantivo» («Proceso de compra»),
   * mientras que «para + infinitivo» («Proceso para rellenar un documento…») describe una acción. */
  function titleAction(rest) {
    return (rest || '').split(/\s+/).some(w => VERB_INF_FORMS.has(w.toLowerCase().replace(/[^a-záéíóúñ]/gi, '')));
  }

  /* ---------- Detección de tipo de nodo ---------- */
  function detectNodeType(chunk, warnings) {
    const c = ' ' + normalizeVerbs(chunk).toLowerCase() + ' ';
    if (/\b(espera|esperar|tras|al cabo de|despu[eé]s de|temporizador|plazo de|waits?|after|deadline)\b/.test(c) || /\b\d+\s*(d[ií]a|hora|minuto|semana|mes|a[nñ]o|day|hour|minute|week|month)s?\b/.test(c)) return 'timer';
    if (/\b(notifica|notified|notification|env[ií]a (un |el |una |la )?(correo|email|mail|mensaje|notificaci[oó]n|aviso|comunicaci[oó]n)|env[ií]a (?:el|la|los|las|un|una)? ?[a-záéíóúñ]+ (?:al|a la|a los|a las)|manda (un |el |una |la )?(correo|email)|avisa|informa (por correo|de|del)|comunica|remite|sends? (an? |the )?(email|notification|message)|emails?)\b/.test(c)) return 'email';
    if (/\b(en paralelo|simult[áa]neamente|a la vez|paralelamente|in parallel|simultaneously|at the same time)\b/.test(c)) return 'parallel';
    if (/\b(subproceso|llama al subproceso|invoca (el |un )?subproceso|ejecuta (el |un )?subproceso|sub[- ]?process)\b/.test(c)) return 'subprocess';
    /* Procesamiento automático: con IA, «el sistema», «automáticamente» («se lee con IA»,
     * «el sistema clasifica las solicitudes») */
    if (/\b(ia|ai|inteligencia artificial|el sistema|la aplicaci[oó]n|autom[áa]ticamente|de forma autom[áa]tica)\b/.test(c) && /\b(lee|leer|clasifica|clasificar|procesa|procesar|analiza|analizar|extrae|extraer|reconoce|reconocer|escanea|escanear|interpreta|interpretar|detecta|detectar|identifica|identificar)\b/.test(c)) return 'script';
    const infM = c.match(INF_TYPE_RE);
    if (infM) return INF_TYPE[infM[1]];
    /* «rellena un documento/informe» = automatización (script); «rellena un formulario» = humano */
    if (/\brellena (el|la|un|una) (documento|informe|plantilla|certificado|reporte|word)\b/.test(c)) return 'script';
    if (c.includes('resuelve') || c.includes('contesta') || c.includes('responde') || c.includes('soluciona')) return 'userTask';
    if (/\b(solicita|rellena|cumplimenta|introduce (los |sus |tus |todos los )?(datos|informaci[oó]n)|presenta (la |una |el |un )?(solicitud|petici[oó]n|instancia)|registra la solicitud|crea (la |una )?solicitud|env[ií]a la solicitud|sube (la |una |el |un |su |los |las )?(solicitud|documento|archivo|fichero|pdf|adjunto|imagen|formulario)|submits? (a|an|the)? ?(request|form|application)|uploads? (a |an |the )?(request|document|file|pdf|form)|fills? (in|out) (the |a )?form|enters? (the |their |all the )?data)\b/.test(c)) return 'userInput';
    if (/\b(revisa|aprueba|valida|analiza|eval[uú]a|gestiona|tramita|atiende|inspecciona|contrasta|verifica|autoriza|supervisa|clasifica|estudia|examina|firma|lee (el |la |un |una |los |las |sus |su )?(documento|solicitud|informe|contrato|informaci[oó]n|expediente|pedido|incidencia|correo|carta|reporte)|revisi[oó]n|reviews?|approves?|validates?|analy[sz]es?|checks?|verifies?|manages?|supervises?|decides?|examines?|classifies?|reads? (the |a |an )?(document|request|contract|report|letter|email)|processes? (a|an|the)? (request|claim|application))\b/.test(c)) return 'userTask';
    if (/\b(calcula|actualiza|guarda|almacena|registra (en|las|el|la|un|una)|llama a|ejecuta (la|el|un|una)|convierte|genera|consulta|obtiene|recupera|procesa|transforma|asigna|copia|integra|publica|elimina|archiva|exporta|importa|modifica|a[nñ]ade|persiste|escribe|escribir|escribe en (el |la |un |una )?(record|registro)|actualiza el record|actualizaci[oó]n|da de alta|crea (el|la|un|una) (registro|expediente|fichero|documento|pedido|orden|solicitud|incidencia|factura|informe|contrato|cuenta|tarjeta|expediente)|calculates?|updates?|saves?|stores?|registers?|generates?|queries?|retrieves?|transforms?|assigns?|copies?|integrates?|publishes?|deletes?|archives?|exports?|imports?|modifies?|writes? (the |a |an )?(record|result|data)|creates? (a|an|the) (record|file|document|request|order|invoice|ticket))\b/.test(c)) return 'script';
    if (/\b(decide si|eval[uú]a si|comprueba si|determina si|analiza si|verifica si|decides? if|checks? if|verifies? if|determines? if)\b/.test(c)) return 'decision';
    if (/^\s*(si|if|when|whenever)\b/i.test(chunk)) return 'exclusive';
    warnings.push('Nodo sin tipo reconocido, asignado como tarea de usuario: «' + chunk.slice(0, 80) + '»');
    return 'userTask';
  }

  /* ---------- Nombre legible de nodo ---------- */
  function nodeName(chunk, seenNames) {
    let c = clean(chunk).replace(/^[Ss]e\s+/, '').replace(/^[Nn]o\s+/, 'No ');
    const words = c.split(/\s+/);
    for (let i = 0; i < words.length; i++) {
      const w = words[i].toLowerCase().replace(/[^a-záéíóúñ]/gi, '');
      let inf = '';
      const canon = VERB_CANON[w];
      if (canon) inf = VERB_INF[canon] || cap(canon);
      else if (VERB_INF_FORMS.has(w)) inf = cap(w);
      if (inf) {
        const rest = words.slice(i + 1).join(' ')
          .replace(/^(se|el|la|los|las|un|una|al|a la)\s+/i, '')
          .replace(/^(el|la|los|las)\s+/, '')
          .replace(/^se\s+/, '')
          .trim();
        let name = cap((inf + (rest ? ' ' + rest : '')).trim());
        name = stripPunct(name);
        const conIdx = name.search(CON_TRIM_RE);
        if (conIdx !== -1) name = name.slice(0, conIdx);
        /* «para avisar/notificar…» al final sobra en el nombre («Enviar correo al gestor para avisar…») */
        name = name.replace(/\s+para\s+(?:avisar|notificar|informar|comunicar|confirmar|solicitar|pedir|registrar)\b.*$/i, '');
        /* Complementos finales «la información», «los datos»… («Escribir en el record de solicitud la información») */
        name = name.replace(/\s+(?:la|los|las|el|toda|toda la)\s+(?:informaci[oó]n|datos?|valores?|resultados?|variables?)$/i, '');
        if (name.length > 52) name = name.slice(0, 52).replace(/\s+\S*$/, '');
        return unique(name, seenNames);
      }
    }
    let fallback = cap(stripPunct(c));
    if (fallback.length > 52) fallback = fallback.slice(0, 52).replace(/\s+\S*$/, '');
    return unique(fallback || 'Tarea', seenNames);
  }

  function unique(name, seen) {
    if (!seen.has(name.toLowerCase())) { seen.add(name.toLowerCase()); return name; }
    let i = 2;
    while (seen.has((name + ' ' + i).toLowerCase())) i++;
    const out = name + ' ' + i;
    seen.add(out.toLowerCase());
    return out;
  }

  function extractAssignee(chunk, typeHint) {
    const trimmed = clean(chunk);
    const m = ROLE_RE.exec(trimmed);
    if (m) {
      let role = clean(m[0]).replace(/^(el|la|los|las|un|una|the|a|an)\s+/i, '');
      let rest = trimmed.slice(m[0].length).trim();
      /* Absorbe "de departamento", "de ventas", ... en el rol */
      const dm = rest.match(/^de\s+([a-záéíóúñ]{3,})/i);
      if (dm) {
        const candidate = dm[1].toLowerCase();
        if (DEPT_ABSORB.has(candidate)) {
          role = clean(role + ' de ' + candidate);
          rest = rest.slice(dm[0].length).trim();
        }
      }
      return { assignee: cap(role), rest };
    }
    /* Destinatario de un correo: «se envía un correo al gestor» -> assignee = Gestor */
    if (typeHint === 'email') {
      const dm = trimmed.match(/(?:^|\s)(?:al|a la|a los|a las)\s+([a-záéíóúñ]{3,})/i);
      if (dm) return { assignee: cap(clean(dm[1])), rest: clean(trimmed.replace(dm[0], ' ')) };
    }
    const m2 = chunk.match(/\basignad[oa] (?:a|al|a la)\s+([^,.;]+)/i);
    if (m2) return { assignee: cap(clean(m2[1])), rest: clean(chunk.replace(m2[0], '')) };
    return { assignee: '', rest: trimmed };
  }

  /* ---------- Constructor del modelo ---------- */
  function emptyModel(name) {
    return {
      name: name || 'ProcesoNuevo',
      description: '',
      inputs: [],
      nodes: [],
      connections: [],
      roles: []
    };
  }

  /* Valor por defecto de un rol en Appian (grupo cons!, sin tildes) */
  function defaultRoleValue(role) {
    const norm = String(role).normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    return 'cons!' + norm.replace(/[^a-zA-Z0-9]+/g, '_').toUpperCase();
  }

  /* Convierte un nombre a identificador Appian válido (camelCase, sin tildes ni espacios).
   * Ej.: "fecha de inicio" -> fechaDeInicio */
  function normalizeIdentifier(name) {
    const norm = String(name || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9]+/g, ' ');
    const words = norm.split(/\s+/).filter(Boolean);
    if (!words.length) return '';
    return words[0].toLowerCase() + words.slice(1).map(w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()).join('');
  }

  /* Un identificador Appian válido: letras/números/guion bajo, sin acentos, sin espacios */
  function isValidIdentifier(name) {
    const s = String(name || '');
    return /^[a-zA-Z_][a-zA-Z0-9_]*$/.test(s) && !/[áéíóúñÁÉÍÓÚÑ]/.test(s);
  }

  /* Construye las conexiones a partir del orden de nodos y de las ramas
   * de las compuertas (meta.gateway = {a, aChain, b, after, nextIsB}). */
  function buildConnections(nodes) {
    const cons = [];
    const add = (from, to, condition) => {
      if (!from || !to || from === to) return;
      if (cons.some(c => c.from === from && c.to === to)) return;
      cons.push({ id: uid('c'), from, to, condition: condition || '' });
    };
    const endNode = nodes.find(n => n.type === 'end');
    const branchInfo = {}; // id de nodo -> { g, kind: 'a'|'b'|'branch', last }
    const gateways = nodes.filter(n => n.gateway);
    gateways.forEach(g => {
      const meta = g.gateway;
      if (!meta.after && endNode) meta.after = endNode.id;
      if (!meta.after) meta.after = null;
      if (meta.branches && meta.branches.length) {
        meta.branches.forEach((br, bi) => {
          const chain = br.chain || (br.node ? [br.node] : []);
          chain.forEach((id, idx) => {
            branchInfo[id] = { g, kind: 'branch', branch: bi, chain, last: idx === chain.length - 1 };
          });
        });
      } else {
        (meta.aChain || []).forEach((id, idx) => {
          branchInfo[id] = { g, kind: 'a', last: idx === meta.aChain.length - 1 };
        });
        const bChain = meta.bChain || (meta.b ? [meta.b] : []);
        bChain.forEach((id, idx) => {
          branchInfo[id] = { g, kind: 'b', last: idx === bChain.length - 1 };
        });
      }
    });

    for (let i = 0; i < nodes.length - 1; i++) {
      const node = nodes[i];
      if (node.gateway) {
        const meta = node.gateway;
        const first = meta.aChain && meta.aChain[0];
        const b = meta.b || (meta.bChain && meta.bChain[0]);
        const after = meta.after;
        if (meta.branches && meta.branches.length) {
          meta.branches.forEach(br => {
            if (br.node) add(node.id, br.node, br.condition || (node.type === 'parallel' ? '' : 'Sí'));
          });
          if (!b && after && first !== after) add(node.id, after, node.type === 'parallel' ? '' : 'No');
        } else if (node.type === 'parallel') {
          if (first) add(node.id, first, '');
          if (b) add(node.id, b, '');
          if (!b && after && first !== after) add(node.id, after, '');
        } else {
          if (first) add(node.id, first, 'Sí');
          if (b) add(node.id, b, 'No');
          if (!b && after && first !== after) add(node.id, after, 'No');
        }
        continue;
      }
      const info = branchInfo[node.id];
      if (info) {
        if (info.kind === 'branch') {
          if (!info.last) {
            const idx = info.chain.indexOf(node.id);
            if (info.chain[idx + 1]) add(node.id, info.chain[idx + 1], '');
          } else if (info.g.gateway.after) {
            add(node.id, info.g.gateway.after, '');
          }
        } else if (info.kind === 'a' && !info.last) {
          const idx = info.g.gateway.aChain.indexOf(node.id);
          add(node.id, info.g.gateway.aChain[idx + 1], '');
        } else if (info.kind === 'b' && !info.last) {
          const bChain = info.g.gateway.bChain || [info.g.gateway.b];
          const idx = bChain.indexOf(node.id);
          if (bChain[idx + 1]) add(node.id, bChain[idx + 1], '');
        } else if (info.g.gateway.after) {
          add(node.id, info.g.gateway.after, '');
        }
        continue;
      }
      add(node.id, nodes[i + 1].id, '');
    }
    return cons;
  }

  /* ---------- Parseo principal ---------- */
  function parse(rawText) {
    seq = 0;
    const warnings = [];
    const text = rawText || '';
    const model = emptyModel();
    model.name = extractName(text);
    model.description = clean(text).slice(0, 500);

    const seen = new Set();
    extractInputs(text, model.inputs, seen);

    const seenNames = new Set();
    const nodes = model.nodes;
    nodes.push({ id: uid('n'), name: 'Inicio', type: 'start', assignee: '', description: 'Evento de inicio del proceso', gateway: null });

    const chunks = splitChunks(text);

    let pending = null; // compuerta abierta: {a, aChain, b, after, nextIsB}
    let branchPlan = null; // clasificación por tipos: { gw, state: 'tasks'|'merge' }
    let classIdx = -1, classN = 0;
    /* Pre-detección: «se clasifica según el tipo, hay N tipos» -> compuerta exclusiva con N ramas */
    const normChunks = chunks.map(c => normalizeVerbs(c));
    for (let i = 0; i < normChunks.length; i++) {
      const c1 = /clasifica\b[^.;]*?\b(?:seg[uú]n|por|en)\b[^.;]*?\btipo\b[^.;]*?\bhay\s+(uno|dos|tres|cuatro|cinco|seis|\d+)\s+tipos?/i.test(normChunks[i]);
      const c2 = /clasifica\b[^.;]*?\bhay\s+(uno|dos|tres|cuatro|cinco|seis|\d+)\s+tipos?/i.test(normChunks[i]);
      if (!c1 && !c2) continue;
      classIdx = i;
      let n = /hay\s+(uno|dos|tres|cuatro|cinco|seis|\d+)\s+tipos?/i.exec(normChunks[i]);
      if (!n && i + 1 < normChunks.length) n = /hay\s+(uno|dos|tres|cuatro|cinco|seis|\d+)\s+tipos?/i.exec(normChunks[i + 1]);
      if (!n) { classIdx = -1; continue; }
      const numWords = { uno: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6 };
      classN = numWords[String(n[1]).toLowerCase()] || parseInt(n[1], 10) || 0;
      if (classN >= 2 && classN <= 8) break;
      classIdx = -1;
    }

    const addActionOne = (chunk) => {
      chunk = clean(chunk);
      if (!chunk) return;
      /* «una vez termine», «cuando finalice»…: solo marcan continuación, no son nodos */
      chunk = chunk.replace(/\b(?:una vez(?: que)?|cuando|al|tras|despu[eé]s de)\s+(?:termine|finalice|concluya|acabe|complete|termine la (?:tarea|acci[oó]n|rama)|termine el (?:proceso|flujo))\b/gi, '');
      /* Marcadores de secuencia al inicio: «Primero el usuario…», «Finalmente…» */
      chunk = chunk.replace(/^(?:y\s+)?(?:primero|en primer lugar|en segundo lugar|en tercer lugar|finalmente|por u[ú]ltimo|al final|al terminar|al finalizar|a continuaci[oó]n|seguidamente|despu[eé]s|entonces|luego|una vez(?: que)?)\s*[,:]?\s+/i, '');
      chunk = clean(chunk);
      if (!chunk) return;
      let low = chunk.toLowerCase();
      if (/^(fin|final|fin del proceso|final del proceso|termina|termina el proceso|finaliza|finaliza el proceso|fin de flujo|fin del flujo|end|finish|end of process|complete the process|done)\b/.test(low)) return;
      if (NOISE_WORDS.has(low)) return;
      if (/^(el|la|los|las)\s+(proceso|sistema|modelo)\s*$/.test(low)) return;
      if (/^(inputs?|entradas?|variables?|par[áa]metros?|pv!)\s*:/i.test(low)) return;
      const tMatch = low.match(/^(?:proceso|el proceso|the process)\s+(?:de|para|of|to)\b\s*(.*)$/i);
      if (tMatch) {
        /* El título puede contener la acción del proceso («Proceso para rellenar un documento…»):
         * si el resto es una acción real se procesa como nodo; si no, es solo título y se descarta. */
        if (!titleAction(tMatch[1])) return;
        chunk = tMatch[1];
        low = chunk.toLowerCase();
      }
      if (/^(el\s+)?proceso\s+recibe\b/i.test(low)) return; // frase de inputs
      /* Frase descriptiva: «Cada tipo tendrá una tarea diferente» no crea nodo */
      if (/^(cada|los|las)\s+tipo\b.*\b(?:tendr[áa]|tiene|tienen)\s+una\s+(?:tarea|acci[oó]n|funci[oó]n|fase|etapa)\b/i.test(low)) return;
      if (/(^|\s)process$/i.test(low) && low.length < 60) return; // título en inglés
      if (/^(se\s+)?contin[uú]a\b/i.test(low)) { // «continúa»: no crea nodo, solo cierra la rama
        if (pending) pending.pendingAfter = true;
        return;
      }

      const type = detectNodeType(chunk, warnings);
      const ae = extractAssignee(chunk, type);
      const actionText = clean(ae.rest);

      if (type === 'parallel') {
        const gw = { id: uid('n'), name: 'En paralelo', type: 'parallel', assignee: '', description: chunk, gateway: { a: null, aChain: [], b: null, after: null, nextIsB: false, isParallel: true } };
        nodes.push(gw);
        if (pending && !pending.after) warnings.push('Compuerta paralela dentro de un condicional: revisa el flujo en el editor.');
        pending = gw.gateway;
        return;
      }

      const name = nodeName(chunk, seenNames);
      const node = { id: uid('n'), name, type, assignee: ae.assignee, description: chunk, gateway: null };
      const preNodes = [];
      /* «información traída de una regla»: primero se obtienen los datos de la regla
       * y luego se ejecuta la acción (rellenar el documento, generar el informe…). */
      if (type === 'script' && RULE_REF_RE.test(actionText)) {
        preNodes.push({ id: uid('n'), name: nodeName('Obtener información de la regla', seenNames), type: 'script', assignee: '', description: 'Recupera la información desde la regla de expresión', gateway: null });
      }
      preNodes.forEach(n => nodes.push(n));
      nodes.push(node);
      const branchNode = preNodes.length ? preNodes[0] : node;

      if (pending) {
        if (pending.pendingAfter) {
          pending.after = branchNode.id;
          pending = null;
          return;
        }
        if (pending.isParallel) {
          if (!pending.a) { pending.a = branchNode.id; pending.aChain = [branchNode.id]; }
          else if (!pending.b) { pending.b = branchNode.id; }
          else if (!pending.after) { pending.after = branchNode.id; pending = null; }
          else pending.aChain.push(branchNode.id);
        } else {
          if (!pending.a) { pending.a = branchNode.id; pending.aChain = [branchNode.id]; }
          else if (!pending.b && pending.nextIsB) { pending.b = branchNode.id; pending.nextIsB = false; }
          else if (!pending.b) { pending.aChain.push(branchNode.id); }
          else { pending.after = branchNode.id; pending = null; }
        }
      }
    };

    const addAction = (chunk) => {
      splitChunks(chunk).forEach(addActionOne);
    };

    /* «se clasifica según el tipo, hay N tipos»: script de clasificación + compuerta con N ramas */
    const handleClassification = (chunk) => {
      const base = clean(chunk.replace(/\bhay\s+(uno|dos|tres|cuatro|cinco|seis|\d+)\s+tipos?\b.*$/i, ''));
      const subject = String((/se clasifica(?:r[áa]n|r[áa])?\s+(?:la|el|las|los|esta|este|dicha|dicho)\s+([a-záéíóúñ]{3,})/i.exec(base) || [])[1] || 'solicitud').toLowerCase();
      const cls = { id: uid('n'), name: 'Clasificar ' + subject, type: 'script', assignee: '', description: base, gateway: null };
      nodes.push(cls);
      const gw = {
        id: uid('n'), name: '¿Tipo de ' + subject + '?', type: 'exclusive', assignee: '',
        description: 'Clasificación según el tipo de ' + subject + ' (' + classN + ' ramas)',
        gateway: { a: null, aChain: [], b: null, bChain: [], branches: [], after: null, nextIsB: false, isParallel: false }
      };
      nodes.push(gw);
      const tasks = [];
      for (let i = 1; i <= classN; i++) {
        const t = { id: uid('n'), name: unique('Tarea tipo ' + i, seenNames), type: 'userTask', assignee: '', description: 'Tarea específica para ' + subject + ' de tipo ' + i + ' (edítala)', gateway: null };
        tasks.push(t);
        nodes.push(t);
        gw.gateway.branches.push({ node: t.id, condition: 'Tipo ' + i });
      }
      gw.gateway.a = tasks[0].id;
      gw.gateway.aChain = [tasks[0].id];
      gw.gateway.b = tasks[1] ? tasks[1].id : null;
      gw.gateway.bChain = tasks[1] ? [tasks[1].id] : [];
      branchPlan = { gw, state: 'tasks' };
    };

    const openGateway = (chunk, parallel) => {
      if (pending && !pending.after) {
        if (pending.a && pending.b) {
          /* compuerta completa: la siguiente compuerta la cierra (actúa de continuación) */
        } else {
          warnings.push('Condicional o paralelismo abierto sin cerrar: «' + chunk.slice(0, 60) + '». Ajusta el flujo en el editor.');
          pending = null;
        }
      }
      let condition = chunk.replace(/^(si|siempre que|en caso de que|cuando|if|when|whenever)\s+/i, '').replace(/[.,;:]+$/g, '').trim();
      if (parallel) condition = '';
      const gw = {
        id: uid('n'),
        name: parallel ? 'En paralelo' : '¿' + cap(condition || 'Condición') + '?',
        type: parallel ? 'parallel' : 'exclusive',
        assignee: '',
        description: chunk,
        gateway: { a: null, aChain: [], b: null, after: null, nextIsB: false, isParallel: !!parallel }
      };
      nodes.push(gw);
      if (pending && !pending.after) pending.after = gw.id;
      pending = gw.gateway;
      return gw;
    };

    const processChunk = (chunk) => {
      const low = chunk.toLowerCase();

      if (/^(si no|en caso contrario|de lo contrario|si no es as[ií]|en otro caso|if not|otherwise|else|in any other case)\b/.test(low)) {
        if (pending) pending.nextIsB = true;
        const comma = chunk.indexOf(',');
        const colon = chunk.indexOf(':');
        const cut = comma !== -1 ? comma : (colon !== -1 ? colon : -1);
        if (cut !== -1) addAction(chunk.slice(cut + 1).trim());
        return;
      }

      if (/^(si|siempre que|en caso de que|cuando|if|when|whenever)\b/.test(low)) {
        const comma = chunk.indexOf(',');
        const colon = chunk.indexOf(':');
        let cut = -1;
        if (comma !== -1) cut = comma;
        else if (colon !== -1) cut = colon;
        else {
          const ent = chunk.search(/\b(entonces|then)\b/i);
          if (ent !== -1) cut = ent;
        }
        const condPart = cut !== -1 ? chunk.slice(0, cut) : chunk;
        openGateway(condPart);
        if (cut !== -1) {
          const action = chunk.slice(cut + 1).trim();
          if (action && !/^(si no|en caso contrario|de lo contrario|if not|otherwise|else|in any other case)/i.test(action)) addAction(action);
        }
        return;
      }

      if (/^(en paralelo|simult[áa]neamente|a la vez|paralelamente|in parallel|simultaneously|at the same time)\b/.test(low)) {
        openGateway(chunk, true);
        const remainder = chunk.replace(/^(en paralelo|simult[áa]neamente|a la vez|paralelamente|in parallel|simultaneously|at the same time)\b/i, '').replace(/^[,:\s]+/, '');
        if (remainder) addAction(remainder);
        return;
      }

      addAction(chunk);
    };

    chunks.forEach((chunk, ci) => {
      if (ci === classIdx && classN) { handleClassification(chunk); return; }
      if (branchPlan && branchPlan.state === 'tasks' && /^(cada|los|las)\s+tipo(s)?\b/i.test(chunk.toLowerCase()) && /\b(?:tarea|acci[oó]n|funci[oó]n|fase|etapa)\b/i.test(chunk)) {
        branchPlan.state = 'merge';
        return;
      }
      if (branchPlan && branchPlan.state === 'tasks') branchPlan.state = 'merge';
      const wasPlan = branchPlan && branchPlan.state === 'merge';
      const before = nodes.length;
      processChunk(chunk);
      if (wasPlan) {
        const made = nodes.slice(before);
        if (made.length) branchPlan.gw.gateway.after = made[0].id;
        branchPlan = null;
      }
    });

    /* Cierre del proceso */
    nodes.push({ id: uid('n'), name: 'Fin', type: 'end', assignee: '', description: 'Evento de fin del proceso', gateway: null });
    if (pending) pending.after = nodes[nodes.length - 1].id;

    model.connections = buildConnections(nodes);
    if (!model.connections.length) warnings.push('No se pudieron deducir conexiones: revisa la pestaña Flujo.');

    /* Nodos sin conexión de entrada o salida */
    const startId = nodes[0].id;
    const reachable = new Set([startId]);
    let changed = true;
    while (changed) {
      changed = false;
      model.connections.forEach(c => {
        if (reachable.has(c.from) && !reachable.has(c.to)) { reachable.add(c.to); changed = true; }
      });
    }
    nodes.forEach(node => {
      if (!reachable.has(node.id) && node.type !== 'start') warnings.push('El nodo «' + node.name + '» no queda conectado al flujo principal.');
    });

    /* Roles derivados de los asignados (mapeo a grupos/usuario de Appian) */
    const roleSeen = new Set();
    model.roles = [];
    nodes.forEach(node => {
      if (node.assignee && !roleSeen.has(node.assignee)) {
        roleSeen.add(node.assignee);
        model.roles.push({
          id: uid('r'),
          role: node.assignee,
          type: 'Group',
          value: defaultRoleValue(node.assignee)
        });
      }
    });

    return { model, warnings };
  }

  /* Normaliza un modelo (para uso en el editor) */
  function sanitizeModel(model) {
    const m = model || emptyModel();
    m.name = (m.name || 'ProcesoNuevo').trim() || 'ProcesoNuevo';
    m.description = m.description || '';
    m.inputs = (m.inputs || []).map(inp => ({
      id: inp.id || uid('i'), name: inp.name || 'campo', type: inp.type || 'Text',
      isArray: !!inp.isArray, direction: inp.direction || 'INPUT'
    }));
    m.nodes = (m.nodes || []).map(node => ({
      id: node.id || uid('n'), name: node.name || 'Nodo', type: node.type || 'userTask',
      assignee: node.assignee || '', description: node.description || '', gateway: node.gateway || null,
      expression: node.expression || '',
      nodeInputs: (node.nodeInputs || []).map(ni => ({
        id: ni.id || uid('v'), variable: ni.variable || '', localName: ni.localName || ni.variable || ''
      })),
      nodeOutputs: (node.nodeOutputs || []).map(no => ({
        id: no.id || uid('v'), variable: no.variable || '', localName: no.localName || no.variable || ''
      }))
    }));
    m.connections = (m.connections || []).map(c => ({
      id: c.id || uid('c'), from: c.from, to: c.to, condition: c.condition || ''
    }));
    /* Roles: conserva los existentes y añade los que falten por los asignados */
    m.roles = (m.roles || []).map(r => ({
      id: r.id || uid('r'), role: r.role || 'Rol',
      type: r.type === 'User' ? 'User' : 'Group',
      value: r.value || ''
    }));
    const roleNames = new Set(m.roles.map(r => r.role));
    (m.nodes || []).forEach(node => {
      if (node.assignee && !roleNames.has(node.assignee)) {
        m.roles.push({ id: uid('r'), role: node.assignee, type: 'Group', value: defaultRoleValue(node.assignee) });
        roleNames.add(node.assignee);
      }
    });
    return m;
  }

  const api = { parse, buildConnections, sanitizeModel, APPIAN_TYPES, NODE_TYPES, TYPE_BY_ID, emptyModel, extractAssignee, normalizeIdentifier, isValidIdentifier, defaultRoleValue, detectNodeType, parseInputToken, splitChunks, normalizeVerbs, debug: { roleRe: ROLE_RE, deptAbsorb: DEPT_ABSORB } };
  root.AppianParser = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
