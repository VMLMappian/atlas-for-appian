/* Lógica principal de la interfaz. Depende de AppianParser, AppianGenerator, AppianDiagram, AppianZip. */
(function () {
  'use strict';
  const root = typeof window !== 'undefined' ? window : globalThis;

  const P = root.AppianParser;
  const G = root.AppianGenerator;
  const D = root.AppianDiagram;
  const Z = root.AppianZip;
  const AI = root.AppianAI;
  const EX = root.AppianExpressions;
  const T = root.AppianTemplates;
  const B = root.AppianBpmn;
  const AtlasZip = root.JSZip;
  const AtlasModel = root.AppianAtlasModel;
  const AtlasPackage = root.AppianAtlasPackage;
  const AtlasBridge = root.AppianAtlasBridge;

  const STORAGE_KEY = 'apb_state_v1';
  const MODELS_KEY = 'apb_models_v1';

  const EXAMPLES = {
    vacaciones: 'Proceso de solicitud de vacaciones. Inputs: empleado (texto), dias (número), fechaInicio (fecha), motivo (texto). ' +
      'El empleado solicita vacaciones. El jefe de departamento revisa la solicitud. ' +
      'Si la solicitud está aprobada, RRHH registra las vacaciones en el sistema y notifica al empleado. Si no, se notifica el rechazo al empleado. ' +
      'En paralelo se actualiza el calendario y se archiva el expediente. ' +
      'Tras 5 días se comprueba la correcta asignación. Fin.',
    compra: 'Proceso de compra. Inputs: pedido (documento), proveedor (texto), importe (número). ' +
      'El gestor de compras crea el pedido. El director aprueba el pedido. ' +
      'Si el importe supera 10000, el comité de compras revisa el pedido. Si no, se continúa. ' +
      'Se envía el pedido al proveedor. Fin.',
    incidencia: 'Proceso de gestión de incidencias. Inputs: incidencia (texto), prioridad (texto). ' +
      'El técnico registra la incidencia. Si es urgente, se notifica al responsable. ' +
      'El técnico resuelve la incidencia y actualiza el estado. Fin.',
    alta: 'Proceso de alta de empleado. Inputs: nombre (texto), dni (texto), puesto (texto). ' +
      'RRHH crea el expediente. En paralelo se genera la tarjeta y se da de alta en nómina. ' +
      'Después, se notifica al empleado. Fin.'
  };

  let state = {
    model: null,
    warnings: [],
    selectedNode: null,
    activeTab: 'inputs',
    atlasContext: AtlasBridge ? AtlasBridge.loadContext() : null
  };
  let renderTimer = null;
  let saveTimer = null;
  let aiConfig = AI.getConfig();
  let aiBusy = false;
  let aiFieldsDirty = false;

  /* ---------- Historial (deshacer / rehacer) ---------- */
  const undoStack = [];
  const redoStack = [];
  let editing = false;
  let zoom = 1;

  function snapshotModel() {
    return state.model ? JSON.parse(JSON.stringify(state.model)) : null;
  }

  function pushHistory() {
    if (!state.model) return;
    undoStack.push(snapshotModel());
    if (undoStack.length > 60) undoStack.shift();
    redoStack.length = 0;
    updateUndoUI();
  }

  function beginEdit() {
    if (editing) return;
    pushHistory();
    editing = true;
  }

  function undo() {
    if (!undoStack.length) return;
    editing = false;
    const prev = undoStack.pop();
    redoStack.push(snapshotModel());
    if (prev) {
      state.model = P.sanitizeModel(prev);
      state.warnings = [];
      renderAll();
      saveState();
    }
    updateUndoUI();
  }

  function redo() {
    if (!redoStack.length) return;
    editing = false;
    const next = redoStack.pop();
    undoStack.push(snapshotModel());
    if (next) {
      state.model = P.sanitizeModel(next);
      state.warnings = [];
      renderAll();
      saveState();
    }
    updateUndoUI();
  }

  function updateUndoUI() {
    const u = $('btnUndo'), r = $('btnRedo');
    if (u) u.disabled = !undoStack.length;
    if (r) r.disabled = !redoStack.length;
  }

  const $ = id => document.getElementById(id);

  /* ---------- Utilidades ---------- */
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function toast(msg, kind) {
    const el = $('toast');
    el.textContent = msg;
    el.className = 'toast ' + (kind || 'ok');
    clearTimeout(toast._t);
    toast._t = setTimeout(() => { el.className = 'toast hidden'; }, 3000);
  }

  function uniqueCopyName(name, nodes) {
    let base = name;
    let i = 2;
    while (nodes.some(n => n.name === base + ' ' + i)) i++;
    return base + ' ' + i;
  }

  function fileName(name, ext) {
    const base = (name || 'proceso').replace(/[^a-zA-Z0-9áéíóúñÁÉÍÓÚÑ_-]+/g, '_').replace(/^_+|_+$/g, '') || 'proceso';
    return base + ext;
  }

  function download(filename, content, mime) {
    const blob = content instanceof Uint8Array
      ? new Blob([content], { type: mime || 'application/octet-stream' })
      : new Blob([content], { type: mime || 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { document.body.removeChild(a); URL.revokeObjectURL(url); }, 100);
  }

  function copyText(text, okMsg) {
    const done = () => toast(okMsg || 'Copiado al portapapeles');
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, () => fallbackCopy(text, done));
    } else {
      fallbackCopy(text, done);
    }
  }
  function fallbackCopy(text, done) {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); done(); } catch (e) { toast('No se pudo copiar', 'error'); }
    document.body.removeChild(ta);
  }

  /* ---------- Persistencia ---------- */
  function saveState() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify({
          description: $('descriptionInput').value,
          model: state.model
        }));
      } catch (e) { /* sin espacio o modo privado: ignorar */ }
    }, 400);
  }

  function clearSaved() {
    try { localStorage.removeItem(STORAGE_KEY); } catch (e) { /* ignorar */ }
  }

  function loadSaved() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return false;
      const saved = JSON.parse(raw);
      if (!saved || !saved.model || !saved.model.nodes) return false;
      state.model = P.sanitizeModel(saved.model);
      if (!state.model.atlasSource) EX.fillDefaults(state.model);
      $('descriptionInput').value = saved.description || '';
      return true;
    } catch (e) { return false; }
  }

  /* ---------- Contexto compartido con Atlas for Appian ---------- */
  const ATLAS_TYPE_LABELS = {
    record: 'Record Types', cdt: 'Tipos de datos', expression: 'Reglas',
    interface: 'Interfaces', constant: 'Constantes', process: 'Process Models',
    webapi: 'Web APIs', integration: 'Integraciones', group: 'Grupos'
  };

  function atlasApplicationName(objects, file) {
    const application = (objects || []).find(object => object.type === 'application');
    return application?.name || String(file?.name || 'Aplicación Appian').replace(/\.zip$/i, '');
  }

  async function loadAtlasZip(file) {
    if (!file) return;
    if (!/\.zip$/i.test(file.name || '')) {
      toast('Selecciona un ZIP exportado de Appian', 'error');
      return;
    }
    if (!AtlasZip || !AtlasPackage || !AtlasModel || !AtlasBridge) {
      toast('No se pudo iniciar el lector de paquetes', 'error');
      return;
    }
    const button = $('btnAtlasZip');
    const previous = button.textContent;
    button.disabled = true;
    button.textContent = 'Analizando…';
    try {
      const parsed = await AtlasPackage.parse(await file.arrayBuffer(), {
        zipApi: AtlasZip,
        modelApi: AtlasModel,
        fileName: file.name
      });
      const application = parsed.objects.find(object => object.type === 'application');
      state.atlasContext = AtlasBridge.buildContext(parsed.objects, {
        packageName: file.name,
        applicationName: atlasApplicationName(parsed.objects, file),
        prefix: application?.meta?.prefix
      });
      AtlasBridge.saveContext(state.atlasContext);
      renderAtlasContext();
      renderInputs();
      renderDetail();
      toast('Aplicación conectada: ya puedes reutilizar sus objetos y procesos');
    } catch (error) {
      console.error(error);
      toast(error?.message || 'No se pudo leer el ZIP de Appian', 'error');
    } finally {
      button.disabled = false;
      button.textContent = previous;
      $('atlasZipInput').value = '';
    }
  }

  function selectedAtlasProcess() {
    const id = $('atlasProcessSelect')?.value;
    return state.atlasContext?.processes?.find(process => process.id === id) || null;
  }

  function importAtlasProcess(skipConfirmation) {
    const process = selectedAtlasProcess();
    if (!process) {
      toast('Selecciona un Process Model del paquete', 'error');
      return;
    }
    if (!skipConfirmation && state.model?.nodes?.length && !window.confirm('Se sustituirá el proceso actual por el seleccionado. ¿Continuar?')) return;
    try {
      pushHistory();
      state.model = P.sanitizeModel(AtlasBridge.toBuilderModel(process, state.atlasContext));
      state.warnings = [
        'Estructura importada desde Atlas for Appian. Revisa expresiones, asignaciones y configuración avanzada de cada nodo en Appian Designer.'
      ];
      state.selectedNode = null;
      state.atlasContext.selectedProcessId = process.id;
      AtlasBridge.saveContext(state.atlasContext);
      $('descriptionInput').value = process.description || '';
      renderAll();
      zoomFit();
      saveState();
      toast('Process Model cargado como base editable');
    } catch (error) {
      toast(error?.message || 'No se pudo cargar el Process Model', 'error');
    }
  }

  function disconnectAtlas() {
    state.atlasContext = null;
    AtlasBridge?.clearContext();
    renderAtlasContext();
    renderInputs();
    renderDetail();
    toast('Contexto de Atlas desconectado');
  }

  function renderAtlasContext() {
    const context = state.atlasContext;
    const empty = $('atlasContextEmpty');
    const loaded = $('atlasContextLoaded');
    if (!empty || !loaded) return;
    empty.classList.toggle('hidden', !!context);
    loaded.classList.toggle('hidden', !context);
    $('atlasContextStatus').textContent = context ? 'Conectada' : 'Sin conectar';
    $('atlasContextStatus').classList.toggle('connected', !!context);
    if (!context) return;
    $('atlasContextName').textContent = context.applicationName;
    $('atlasContextMeta').textContent = [context.packageName, context.prefix ? 'Prefijo ' + context.prefix : '']
      .filter(Boolean).join(' · ');
    const objectCount = context.objects?.length || 0;
    const processCount = context.processes?.length || 0;
    $('atlasContextCounts').innerHTML =
      '<b>' + objectCount + '</b> objetos · <b>' + processCount + '</b> procesos';
    const select = $('atlasProcessSelect');
    select.innerHTML = processCount
      ? '<option value="">Selecciona un Process Model…</option>' + context.processes.map(process =>
        '<option value="' + esc(process.id) + '"' + (process.id === context.selectedProcessId ? ' selected' : '') + '>' +
        esc(process.name) + ' · ' + process.nodes.length + ' nodos</option>'
      ).join('')
      : '<option value="">No se han detectado Process Models</option>';
    select.disabled = !processCount;
    $('btnAtlasProcess').disabled = !selectedAtlasProcess();
    $('atlasProcessHint').textContent = processCount
      ? 'Se conservan nombre, variables, nodos y conexiones detectadas.'
      : 'Puedes seguir creando un proceso nuevo con los tipos y objetos de esta aplicación.';
    const groups = Object.entries(context.counts || {})
      .filter(([type, count]) => count && ATLAS_TYPE_LABELS[type] && type !== 'process')
      .slice(0, 6);
    $('atlasContextObjects').innerHTML = groups.map(([type, count]) =>
      '<span><b>' + count + '</b> ' + esc(ATLAS_TYPE_LABELS[type]) + '</span>'
    ).join('');
  }

  function inputTypeOptions(selected) {
    const custom = (state.atlasContext?.dataTypes || [])
      .map(object => object.name)
      .filter(name => name && !P.APPIAN_TYPES.includes(name));
    const core = P.APPIAN_TYPES.includes(selected) || custom.includes(selected)
      ? P.APPIAN_TYPES
      : [...P.APPIAN_TYPES, selected].filter(Boolean);
    let html = '<optgroup label="Tipos Appian">' + core.map(type =>
      '<option value="' + esc(type) + '"' + (selected === type ? ' selected' : '') + '>' + esc(type) + '</option>'
    ).join('') + '</optgroup>';
    if (custom.length) html += '<optgroup label="Tipos de ' + esc(state.atlasContext.applicationName) + '">' + custom.map(type =>
      '<option value="' + esc(type) + '"' + (selected === type ? ' selected' : '') + '>' + esc(type) + '</option>'
    ).join('') + '</optgroup>';
    return html;
  }

  function atlasReferencePicker() {
    const objects = (state.atlasContext?.objects || []).filter(object =>
      AtlasBridge.referenceExpression(object)
    );
    if (!objects.length) return '';
    const order = ['expression', 'interface', 'constant', 'record', 'process'];
    const options = order.map(type => {
      const matching = objects.filter(object => object.type === type);
      if (!matching.length) return '';
      return '<optgroup label="' + esc(ATLAS_TYPE_LABELS[type] || type) + '">' + matching.map(object =>
        '<option value="' + esc(object.id) + '">' + esc(object.name) + '</option>'
      ).join('') + '</optgroup>';
    }).join('');
    return '<div class="atlas-reference-picker"><span>Insertar objeto de la aplicación</span><div>' +
      '<select class="det-atlas-ref"><option value="">Selecciona una regla, constante o Record Type…</option>' + options + '</select>' +
      '<button class="btn small det-atlas-insert">Insertar referencia</button></div></div>';
  }

  /* ---------- Generación desde texto ---------- */
  function generate() {
    const text = $('descriptionInput').value.trim();
    if (!text) { toast('Describe primero el proceso', 'error'); return; }
    const res = P.parse(text);
    pushHistory();
    state.model = P.sanitizeModel(res.model);
    EX.fillDefaults(state.model);
    state.warnings = res.warnings;
    state.selectedNode = null;
    renderAll();
    zoomFit();
    saveState();
    toast(res.warnings.length
      ? 'Modelo generado con ' + res.warnings.length + ' aviso(s). Revisa el editor.'
      : 'Modelo generado correctamente. Revisa y exporta.');
  }

  function reset() {
    pushHistory();
    state.model = P.emptyModel();
    state.model.name = 'ProcesoNuevo';
    state.warnings = [];
    state.selectedNode = null;
    clearSaved();
    renderAll();
  }

  /* ---------- IA ---------- */
  function openAIConfig() {
    $('aiProvider').value = aiConfig.provider || 'ollama';
    const def = AI.PROVIDERS[aiConfig.provider] || AI.PROVIDERS.ollama;
    $('aiModel').value = aiConfig.model || def.model;
    $('aiBaseUrl').value = aiConfig.baseUrl || def.baseUrl;
    $('aiApiKey').value = aiConfig.apiKey || '';
    $('aiTestResult').textContent = '';
    $('aiTestResult').className = 'hint ai-test-result';
    aiFieldsDirty = false;
    updateAIProviderUI();
    $('aiOverlay').classList.remove('hidden');
  }

  function closeAIConfig() { $('aiOverlay').classList.add('hidden'); }

  function updateAIProviderUI() {
    const prov = $('aiProvider').value;
    const def = AI.PROVIDERS[prov];
    if (!def) return;
    const model = $('aiModel');
    const base = $('aiBaseUrl');
    /* Si el usuario no ha tocado modelo/dirección, usar los valores por defecto del proveedor */
    if (!aiFieldsDirty) {
      model.value = def.model;
      base.value = def.baseUrl;
    }
    model.placeholder = def.model;
    base.placeholder = def.baseUrl;
    $('aiKeyRow').classList.toggle('hidden', !def.needsKey);
  }

  function saveAIConfig() {
    aiConfig = {
      provider: $('aiProvider').value,
      model: $('aiModel').value.trim(),
      baseUrl: $('aiBaseUrl').value.trim(),
      apiKey: $('aiApiKey').value.trim()
    };
    AI.saveConfig(aiConfig);
    closeAIConfig();
    toast(AI.effective(aiConfig).configured ? 'Configuración de IA guardada' : 'Configuración guardada: falta la clave de API');
  }

  async function testAIConnection() {
    const btn = $('aiTest');
    const res = $('aiTestResult');
    const cfg = {
      provider: $('aiProvider').value,
      model: $('aiModel').value.trim(),
      baseUrl: $('aiBaseUrl').value.trim(),
      apiKey: $('aiApiKey').value.trim()
    };
    btn.disabled = true;
    btn.textContent = 'Probando…';
    res.textContent = '';
    res.className = 'hint ai-test-result';
    try {
      const r = await AI.testConnection(cfg);
      res.textContent = '✓ Conexión correcta con ' + r.model + ' (' + r.ms + ' ms).';
      res.className = 'hint ai-test-result ok';
    } catch (e) {
      res.textContent = '✗ ' + (e.message || 'Error de conexión');
      res.className = 'hint ai-test-result err';
    } finally {
      btn.disabled = false;
      btn.textContent = 'Probar conexión';
    }
  }

  async function generateWithAI() {
    const text = $('descriptionInput').value.trim();
    if (!text) { toast('Describe primero el proceso', 'error'); return; }
    if (aiBusy) return;
    if (!AI.effective(aiConfig).configured) {
      toast('Configura primero la IA (botón «✨ IA» en la barra superior)', 'error');
      openAIConfig();
      return;
    }
    aiBusy = true;
    const btn = $('btnAIGenerate');
    const orig = btn.innerHTML;
    btn.disabled = true;
    btn.innerHTML = '⏳ Generando con IA…';
    try {
      const res = await AI.generate(aiConfig, text);
      pushHistory();
      state.model = P.sanitizeModel(res.model);
      EX.fillDefaults(state.model);
      state.warnings = res.warnings;
      state.selectedNode = null;
      renderAll();
      zoomFit();
      saveState();
      toast(res.warnings.length
        ? 'Modelo IA generado con ' + res.warnings.length + ' aviso(s). Revisa el editor.'
        : 'Modelo creado por IA. Revisa y exporta.');
    } catch (e) {
      toast(e.message || 'Error al generar con IA', 'error');
      if (/No se pudo conectar/.test(e.message || '')) openAIConfig();
    } finally {
      aiBusy = false;
      btn.disabled = false;
      btn.innerHTML = orig;
    }
  }

  /* ---------- Checklist de calidad ---------- */
  function qualityCheck() {
    const m = state.model;
    if (!m || !m.nodes.length) return [];
    const items = [];
    const ids = new Set(m.nodes.map(n => n.id));
    const start = m.nodes.find(n => n.type === 'start');
    const end = m.nodes.find(n => n.type === 'end');

    items.push({ label: 'Nombre definido', ok: !!(m.name && m.name !== 'ProcesoNuevo'), tab: 'nodes' });
    items.push({ label: 'Inicio', ok: !!start, tab: 'nodes' });
    items.push({ label: 'Fin', ok: !!end, tab: 'nodes' });
    items.push({ label: m.inputs.length === 1 ? '1 input' : m.inputs.length + ' inputs', ok: m.inputs.length > 0, tab: 'inputs' });

    const badConn = m.connections.filter(c => !ids.has(c.from) || !ids.has(c.to));
    const dupConn = m.connections.filter((c, i) => c.from === c.to || m.connections.findIndex(x => x.from === c.from && x.to === c.to) !== i);
    items.push({ label: m.connections.length + ' conexión(es)', ok: badConn.length === 0 && dupConn.length === 0 && m.connections.length > 0, tab: 'flow' });

    /* Conectividad desde Inicio */
    const reachable = new Set(start ? [start.id] : []);
    let changed = true;
    while (changed) {
      changed = false;
      m.connections.forEach(c => {
        if (reachable.has(c.from) && !reachable.has(c.to)) { reachable.add(c.to); changed = true; }
      });
    }
    const unreachable = m.nodes.filter(n => !reachable.has(n.id) && n.type !== 'start');
    items.push({ label: 'Flujo conectado', ok: unreachable.length === 0, tab: 'flow' });

    /* Compuertas con al menos 2 salidas */
    const gw = m.nodes.filter(n => /exclusive|parallel|inclusive/.test(n.type));
    const gwOk = gw.every(n => m.connections.filter(c => c.from === n.id).length >= 2);
    items.push({ label: 'Compuertas con 2+ salidas', ok: gw.length === 0 || gwOk, tab: 'flow' });

    /* Roles mapeados */
    const roleCount = (m.roles || []).length;
    const rolesEmpty = (m.roles || []).some(r => !r.value);
    items.push({ label: roleCount === 1 ? '1 rol Appian' : roleCount + ' roles Appian', ok: !rolesEmpty, tab: 'roles' });

    /* Identificadores Appian válidos (pv! sin tildes, espacios ni caracteres raros) */
    const badIds = m.inputs.filter(i => !P.isValidIdentifier(i.name));
    items.push({ label: 'Identificadores Appian', ok: badIds.length === 0, tab: 'inputs' });

    /* Expresiones Appian pre-rellenadas en los nodos que las necesitan */
    const missingExpr = m.nodes.filter(n => EX.needsExpression(n) && !String(n.expression || '').trim());
    items.push({ label: missingExpr.length === 1 ? '1 nodo sin expresión' : missingExpr.length + ' nodos sin expresión', ok: missingExpr.length === 0, tab: 'nodes' });

    return items;
  }

  /* ---------- Render ---------- */
  function renderAll() {
    renderAtlasContext();
    renderStatus();
    renderSummary();
    renderMeta();
    renderInputs();
    renderNodes();
    renderFlow();
    renderRoles();
    renderDiagram();
    renderWarnings();
    renderDetail();
  }

  function scheduleRender() {
    clearTimeout(renderTimer);
    renderTimer = setTimeout(() => {
      renderStatus();
      renderSummary();
      renderMeta();
      renderDiagram();
      saveState();
    }, 200);
  }

  function setTab(tab) {
    state.activeTab = tab;
    document.querySelectorAll('.tab').forEach(t => t.classList.toggle('active', t.dataset.tab === tab));
    document.querySelectorAll('.tab-panel').forEach(p => p.classList.toggle('active', p.id === 'tab-' + tab));
  }

  function renderStatus() {
    const items = qualityCheck();
    const msg = $('statusMsg');
    const chips = $('statusChips');
    if (!state.model || !state.model.nodes.length) {
      msg.textContent = 'Describe un proceso y pulsa «Generar modelo» para empezar';
      msg.className = 'status-msg';
      chips.innerHTML = '';
      return;
    }
    const pending = items.filter(i => !i.ok);
    if (pending.length === 0) {
      msg.textContent = '✓ Listo para exportar';
      msg.className = 'status-msg ok';
    } else {
      msg.textContent = 'Revisa ' + pending.length + (pending.length === 1 ? ' punto' : ' puntos') + ' antes de exportar:';
      msg.className = 'status-msg warn';
    }
    chips.innerHTML = items.map(item =>
      '<button class="check-chip ' + (item.ok ? 'ok' : 'warn') + '" data-tab="' + item.tab + '">' +
      (item.ok ? '✓' : '⚠') + ' ' + esc(item.label) + '</button>'
    ).join('');
  }

  function renderSummary() {
    const m = state.model;
    const el = $('summaryChips');
    if (!m || !m.nodes.length) { el.innerHTML = ''; return; }
    el.innerHTML =
      '<span class="summary-chip"><b>' + m.inputs.length + '</b> inputs</span>' +
      '<span class="summary-chip"><b>' + m.nodes.length + '</b> nodos</span>' +
      '<span class="summary-chip"><b>' + m.connections.length + '</b> conexiones</span>' +
      '<span class="summary-chip"><b>' + (m.roles || []).length + '</b> roles</span>';
  }

  function renderMeta() {
    const m = state.model;
    $('modelName').value = m ? m.name : '';
    $('modelDesc').value = m ? m.description : '';
  }

  function renderInputs() {
    const m = state.model;
    $('badgeInputs').textContent = m.inputs.length;
    $('inputsBody').innerHTML = m.inputs.map(inp => `
      <tr data-id="${esc(inp.id)}">
        <td><input class="inp-name" value="${esc(inp.name)}" placeholder="nombre"></td>
        <td><select class="inp-type">${inputTypeOptions(inp.type)}</select></td>
        <td class="cell-check"><input type="checkbox" class="inp-array"${inp.isArray ? ' checked' : ''}></td>
        <td><select class="inp-dir">
          ${['INPUT', 'OUTPUT', 'INPUT_OUTPUT'].map(d => `<option value="${d}"${inp.direction === d ? ' selected' : ''}>${d}</option>`).join('')}
        </select></td>
        <td nowrap>
          <button class="icon-btn dup-inp" title="Duplicar input">⧉</button>
          <button class="icon-btn del-inp" title="Eliminar input">🗑</button>
        </td>
      </tr>`).join('');
  }

  function nodeOptions(selectedId) {
    return state.model.nodes.map(n => `<option value="${esc(n.id)}"${n.id === selectedId ? ' selected' : ''}>${esc(n.name)}</option>`).join('');
  }

  function renderNodes() {
    const m = state.model;
    $('badgeNodes').textContent = m.nodes.length;
    $('nodesBody').innerHTML = m.nodes.map((node, i) => {
      const t = P.TYPE_BY_ID[node.type] || P.TYPE_BY_ID.userTask;
      return `
      <tr data-id="${esc(node.id)}">
        <td class="num-col">${i + 1}</td>
        <td><span class="node-dot" style="background:${t.color}" title="${esc(t.label)}"></span><input class="node-name" value="${esc(node.name)}"></td>
        <td><select class="node-type">
          ${P.NODE_TYPES.map(tt => `<option value="${tt.id}"${node.type === tt.id ? ' selected' : ''}>${esc(tt.label)}</option>`).join('')}
        </select></td>
        <td><input class="node-assignee" value="${esc(node.assignee || '')}" placeholder="rol / usuario"></td>
        <td nowrap>
          <button class="icon-btn copy-node" title="Copiar expresión o asignación Appian del nodo">📋</button>
          <button class="icon-btn move up" title="Subir" ${i === 0 ? 'disabled' : ''}>▲</button>
          <button class="icon-btn move down" title="Bajar" ${i === m.nodes.length - 1 ? 'disabled' : ''}>▼</button>
          <button class="icon-btn dup-node" title="Duplicar nodo">⧉</button>
          <button class="icon-btn del-node" title="Eliminar nodo">🗑</button>
        </td>
      </tr>`;
    }).join('');
  }

  function renderFlow() {
    const m = state.model;
    $('badgeFlow').textContent = m.connections.length;
    if (!m.nodes.length) { $('flowBody').innerHTML = ''; return; }
    $('flowBody').innerHTML = m.connections.map(c => `
      <tr data-id="${esc(c.id)}">
        <td><select class="flow-from">${nodeOptions(c.from)}</select></td>
        <td><select class="flow-to">${nodeOptions(c.to)}</select></td>
        <td><input class="flow-cond" value="${esc(c.condition || '')}" placeholder="Sí / No / condición"></td>
        <td><button class="icon-btn del-flow" title="Eliminar conexión">🗑</button></td>
      </tr>`).join('');
  }

  function renderRoles() {
    const m = state.model;
    const roles = m.roles || [];
    $('badgeRoles').textContent = roles.length;
    $('rolesBody').innerHTML = roles.map(r => `
      <tr data-id="${esc(r.id)}">
        <td><input class="role-name" value="${esc(r.role)}"></td>
        <td><select class="role-type">
          <option value="Group"${r.type === 'Group' ? ' selected' : ''}>Grupo (cons!)</option>
          <option value="User"${r.type === 'User' ? ' selected' : ''}>Usuario (user())</option>
        </select></td>
        <td><input class="role-value" value="${esc(r.value)}" placeholder="cons!GRUPO / user(\"mail\")"></td>
        <td><button class="icon-btn del-role" title="Eliminar rol">🗑</button></td>
      </tr>`).join('');
  }

  function renderDiagram() {
    const m = state.model;
    const svg = $('diagram');
    const empty = $('emptyState');
    if (!m || !m.nodes.length) {
      svg.removeAttribute('width');
      svg.removeAttribute('height');
      svg.removeAttribute('viewBox');
      svg.innerHTML = '';
      empty.classList.remove('hidden');
      $('zoomPct').textContent = '100%';
      return;
    }
    empty.classList.add('hidden');
    const layout = G.computeLayout(m);
    svg.setAttribute('width', Math.round(layout.width * zoom));
    svg.setAttribute('height', Math.round(layout.height * zoom));
    svg.setAttribute('viewBox', '0 0 ' + layout.width + ' ' + layout.height);
    svg.innerHTML = D.renderSVGContent(m, layout);
    svg.querySelectorAll('.diagram-node').forEach(g => {
      if (state.selectedNode === g.dataset.nodeId) g.classList.add('selected');
    });
    /* Resalta las conexiones que entran o salen del nodo seleccionado */
    svg.querySelectorAll('.edge-path').forEach(p => {
      p.classList.toggle('selected', !!state.selectedNode && (p.dataset.from === state.selectedNode || p.dataset.to === state.selectedNode));
    });
    $('zoomPct').textContent = Math.round(zoom * 100) + '%';
  }

  /* ---------- Zoom del diagrama ---------- */
  function applyZoom() {
    const m = state.model;
    if (!m || !m.nodes.length) return;
    const svg = $('diagram');
    const layout = G.computeLayout(m);
    svg.setAttribute('width', Math.round(layout.width * zoom));
    svg.setAttribute('height', Math.round(layout.height * zoom));
    svg.setAttribute('viewBox', '0 0 ' + layout.width + ' ' + layout.height);
    $('zoomPct').textContent = Math.round(zoom * 100) + '%';
  }

  function zoomIn() { zoom = Math.min(3, zoom * 1.25); applyZoom(); }
  function zoomOut() { zoom = Math.max(0.15, zoom / 1.25); applyZoom(); }

  function zoomFit() {
    const m = state.model;
    if (!m || !m.nodes.length) return;
    const wrap = $('diagramWrap');
    const layout = G.computeLayout(m);
    const w = Math.max(240, (wrap.clientWidth || 600) - 16);
    const h = Math.max(160, (wrap.clientHeight || 300) - 16);
    zoom = Math.max(0.1, Math.min(1, w / layout.width, h / layout.height));
    applyZoom();
  }

  function renderWarnings() {
    const box = $('warningsBox');
    if (!state.warnings.length) { box.classList.add('hidden'); box.innerHTML = ''; return; }
    box.classList.remove('hidden');
    box.innerHTML = '<strong>⚠️ Avisos del generador:</strong><ul>' +
      state.warnings.map(w => '<li>' + esc(w) + '</li>').join('') + '</ul>';
  }

  function pvOptions(selected) {
    const m = state.model;
    const opts = m.inputs.map(i => `<option value="${esc(i.name)}"${selected === i.name ? ' selected' : ''}>pv!${esc(i.name)}</option>`).join('');
    return '<option value="">— variable pv! —</option>' + opts;
  }

  function renderDetail() {
    const m = state.model;
    const body = $('detailBody');
    const hint = $('detailEmptyHint');
    if (!m || !state.selectedNode) {
      body.classList.add('hidden');
      body.innerHTML = '';
      hint.classList.remove('hidden');
      return;
    }
    const node = m.nodes.find(n => n.id === state.selectedNode);
    if (!node) { body.classList.add('hidden'); hint.classList.remove('hidden'); return; }
    const t = P.TYPE_BY_ID[node.type] || P.TYPE_BY_ID.userTask;
    const out = m.connections.filter(c => c.from === node.id);
    hint.classList.add('hidden');
    body.classList.remove('hidden');
    body.innerHTML = `
      <div class="detail-field">
        <label>Nombre</label>
        <input class="det-name" value="${esc(node.name)}">
      </div>
      <div class="detail-field">
        <label>Tipo (Appian: ${esc(t.appian)})</label>
        <select class="det-type">${P.NODE_TYPES.map(tt => `<option value="${tt.id}"${node.type === tt.id ? ' selected' : ''}>${esc(tt.label)} (${esc(tt.appian)})</option>`).join('')}</select>
      </div>
      <div class="detail-field">
        <label>Asignado a</label>
        <input class="det-assignee" value="${esc(node.assignee || '')}" placeholder="rol o usuario">
      </div>
      <div class="detail-field">
        <label>Descripción</label>
        <input class="det-desc" value="${esc(node.description || '')}">
      </div>
      ${EX.needsExpression(node) ? `
      <div class="detail-field">
        <label>Expresión Appian
          <button class="btn small ghost det-template" style="padding:2px 8px;font-size:11px">✦ Plantilla</button>
          <button class="btn small ghost det-copy-expr" style="padding:2px 8px;font-size:11px">⧉ Copiar</button>
        </label>
        <textarea class="det-expr" placeholder="${esc(EX.expressionFor(node, m))}">${esc(node.expression || '')}</textarea>
        ${atlasReferencePicker()}
      </div>` : ''}
      ${/^(userTask|userInput)$/.test(node.type) ? `
      <div class="detail-field">
        <label>Asignación Appian
          <button class="btn small ghost det-copy-assign" style="padding:2px 8px;font-size:11px">⧉ Copiar</button>
        </label>
        <code class="det-assign-code">${esc(EX.assignmentFor(node, m) || 'Sin rol asignado')}</code>
      </div>` : ''}
      <div class="detail-mapping">
        <h4>Variables de entrada del nodo (node inputs)</h4>
        <table class="grid"><tbody class="det-ins">
          ${(node.nodeInputs || []).map(ni => `
            <tr data-id="${esc(ni.id)}">
              <td><select class="det-in-var">${pvOptions(ni.variable)}</select></td>
              <td><input class="det-in-local" value="${esc(ni.localName)}" placeholder="local!nombre"></td>
              <td><button class="icon-btn det-in-del" title="Quitar">✕</button></td>
            </tr>`).join('')}
        </tbody></table>
        <button class="btn small det-in-add" style="margin-top:4px">+ Añadir variable</button>
      </div>
      <div class="detail-mapping">
        <h4>Variables de salida del nodo (node outputs)</h4>
        <table class="grid"><tbody class="det-outs">
          ${(node.nodeOutputs || []).map(no => `
            <tr data-id="${esc(no.id)}">
              <td><select class="det-out-var">${pvOptions(no.variable)}</select></td>
              <td><input class="det-out-local" value="${esc(no.localName)}" placeholder="local!nombre"></td>
              <td><button class="icon-btn det-out-del" title="Quitar">✕</button></td>
            </tr>`).join('')}
        </tbody></table>
        <button class="btn small det-out-add" style="margin-top:4px">+ Añadir variable</button>
      </div>
      <div class="detail-row"><dt>Salidas (${out.length})</dt><dd>${out.length ? out.map(c => {
        const to = m.nodes.find(n => n.id === c.to);
        return '→ ' + esc(to ? to.name : c.to) + (c.condition ? ' <em>(' + esc(c.condition) + ')</em>' : '');
      }).join('<br>') : '—'}</dd></div>`;
  }

  /* ---------- Eventos: editor ---------- */
  function bindEvents() {
    /* Navegación y contexto compartido con Atlas */
    $('builderMoreBtn').addEventListener('click', event => {
      event.stopPropagation();
      const menu = $('builderMoreDropdown');
      const open = menu.classList.toggle('hidden');
      $('builderMoreBtn').setAttribute('aria-expanded', String(!open));
    });
    document.addEventListener('click', event => {
      if (event.target.closest('.builder-more-menu')) return;
      $('builderMoreDropdown').classList.add('hidden');
      $('builderMoreBtn').setAttribute('aria-expanded', 'false');
    });
    $('builderMoreDropdown').addEventListener('click', () => {
      $('builderMoreDropdown').classList.add('hidden');
      $('builderMoreBtn').setAttribute('aria-expanded', 'false');
    });
    $('btnAtlasZip').addEventListener('click', () => $('atlasZipInput').click());
    $('atlasZipInput').addEventListener('change', event => loadAtlasZip(event.target.files?.[0]));
    $('atlasProcessSelect').addEventListener('change', () => {
      if (state.atlasContext) {
        state.atlasContext.selectedProcessId = $('atlasProcessSelect').value;
        AtlasBridge.saveContext(state.atlasContext);
      }
      $('btnAtlasProcess').disabled = !selectedAtlasProcess();
    });
    $('btnAtlasProcess').addEventListener('click', () => importAtlasProcess(false));
    $('btnAtlasDisconnect').addEventListener('click', disconnectAtlas);
    ['dragenter', 'dragover'].forEach(type => $('atlasContextCard').addEventListener(type, event => {
      event.preventDefault();
      $('atlasContextCard').classList.add('drag');
    }));
    ['dragleave', 'drop'].forEach(type => $('atlasContextCard').addEventListener(type, event => {
      event.preventDefault();
      $('atlasContextCard').classList.remove('drag');
    }));
    $('atlasContextCard').addEventListener('drop', event => loadAtlasZip(event.dataTransfer?.files?.[0]));

    $('btnGenerate').addEventListener('click', generate);
    $('btnAIGenerate').addEventListener('click', generateWithAI);
    $('btnAIConfig').addEventListener('click', openAIConfig);
    $('aiClose').addEventListener('click', closeAIConfig);
    $('aiCancel').addEventListener('click', closeAIConfig);
    $('aiSave').addEventListener('click', saveAIConfig);
    $('aiTest').addEventListener('click', testAIConnection);
    $('aiProvider').addEventListener('change', updateAIProviderUI);
    $('aiModel').addEventListener('input', () => { aiFieldsDirty = true; });
    $('aiBaseUrl').addEventListener('input', () => { aiFieldsDirty = true; });
    $('aiOverlay').addEventListener('click', e => { if (e.target === $('aiOverlay')) closeAIConfig(); });
    $('btnExample').addEventListener('click', () => {
      $('descriptionInput').value = EXAMPLES.vacaciones;
      generate();
    });
    $('btnNew').addEventListener('click', () => {
      $('descriptionInput').value = '';
      reset();
    });

    /* Deshacer / rehacer */
    $('btnUndo').addEventListener('click', undo);
    $('btnRedo').addEventListener('click', redo);

    /* Zoom del diagrama */
    $('btnZoomIn').addEventListener('click', zoomIn);
    $('btnZoomOut').addEventListener('click', zoomOut);
    $('btnZoomFit').addEventListener('click', zoomFit);
    $('diagramWrap').addEventListener('wheel', e => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      zoom = Math.min(3, Math.max(0.15, zoom * (e.deltaY < 0 ? 1.1 : 1 / 1.1)));
      applyZoom();
    }, { passive: false });

    /* Normalizar identificadores Appian */
    $('btnNormalizeNames').addEventListener('click', normalizeNames);

    /* Importar modelo desde JSON */
    $('btnImportJson').addEventListener('click', openImport);
    $('importOk').addEventListener('click', doImport);
    $('importClose').addEventListener('click', closeImport);
    $('importCancel').addEventListener('click', closeImport);
    $('importOverlay').addEventListener('click', e => { if (e.target === $('importOverlay')) closeImport(); });

    /* Importar BPMN 2.0 */
    $('btnImportBpmn').addEventListener('click', openBpmnImport);
    $('bpmnImportOk').addEventListener('click', doBpmnImport);
    $('bpmnClose').addEventListener('click', closeBpmnImport);
    $('bpmnCancel').addEventListener('click', closeBpmnImport);
    $('bpmnOverlay').addEventListener('click', e => { if (e.target === $('bpmnOverlay')) closeBpmnImport(); });
    $('bpmnFile').addEventListener('change', e => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => { $('bpmnBody').value = String(reader.result || ''); };
      reader.readAsText(file);
    });

    /* Asistente «Importar en Appian» */
    $('btnWizard').addEventListener('click', openWizard);
    $('wizardClose').addEventListener('click', closeWizard);
    $('wizardNext').addEventListener('click', () => {
      if (wizardStep >= WIZARD_STEPS.length - 1) { closeWizard(); return; }
      wizardStep++;
      renderWizard();
    });
    $('wizardPrev').addEventListener('click', () => {
      if (wizardStep > 0) { wizardStep--; renderWizard(); }
    });
    $('wizardOverlay').addEventListener('click', e => { if (e.target === $('wizardOverlay')) closeWizard(); });
    $('wizardBody').addEventListener('click', e => {
      const b = e.target.closest('.wizard-copy');
      if (b) {
        const txt = wizardCopyMap[b.dataset.copyId];
        if (txt) copyText(txt, 'Copiado: pégalo en Appian Designer');
      }
    });

    /* Plantillas */
    $('btnTemplates').addEventListener('click', openTemplates);
    $('templatesClose').addEventListener('click', closeTemplates);
    $('templatesCloseBtn').addEventListener('click', closeTemplates);
    $('templatesOverlay').addEventListener('click', e => { if (e.target === $('templatesOverlay')) closeTemplates(); });
    $('templatesList').addEventListener('click', e => {
      const btn = e.target.closest('.tpl-load');
      if (btn) loadTemplate(btn.dataset.key);
    });

    /* Mis modelos */
    $('btnModels').addEventListener('click', openModels);
    $('modelsClose').addEventListener('click', closeModels);
    $('modelsCloseBtn').addEventListener('click', closeModels);
    $('modelsOverlay').addEventListener('click', e => { if (e.target === $('modelsOverlay')) closeModels(); });
    $('modelsSave').addEventListener('click', saveCurrentModel);
    $('modelsName').addEventListener('keydown', e => { if (e.key === 'Enter') saveCurrentModel(); });
    $('modelsList').addEventListener('click', e => {
      const row = e.target.closest('.model-row');
      if (!row) return;
      const id = row.dataset.id;
      const btn = e.target.closest('button');
      if (!btn) return;
      if (btn.classList.contains('model-load')) loadModel(id);
      else if (btn.classList.contains('model-dup')) duplicateModel(id);
      else if (btn.classList.contains('model-rename')) renameModel(id);
      else if (btn.classList.contains('model-del')) deleteModel(id);
    });

    /* Expresiones Appian */
    $('btnFillExpressions').addEventListener('click', () => {
      if (!checkModel()) return;
      pushHistory();
      const n = EX.fillDefaults(state.model);
      renderNodes(); renderDetail(); scheduleRender();
      toast(n ? 'Expresiones pre-rellenadas en ' + n + ' nodo(s)' : 'Ya tienen expresión todos los nodos que la necesitan');
    });

    /* Manual de usuario */
    $('btnManual').addEventListener('click', openManual);
    $('manualClose').addEventListener('click', closeManual);
    $('manualCloseBtn').addEventListener('click', closeManual);
    $('manualOverlay').addEventListener('click', e => { if (e.target === $('manualOverlay')) closeManual(); });
    $('manualSearch').addEventListener('input', filterManual);
    $('manualBody').addEventListener('click', e => {
      const a = e.target.closest('a');
      if (!a) return;
      const href = a.getAttribute('href') || '';
      if (!href.startsWith('#')) return;
      e.preventDefault();
      const title = a.textContent.replace(/^\d+\.\s*/, '').trim().toLowerCase();
      const sec = Array.from(document.querySelectorAll('#manualBody .manual-section'))
        .find(s => (s.dataset.title || '').toLowerCase().includes(title));
      if (sec) sec.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });

    $('descriptionInput').addEventListener('keydown', e => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') generate();
    });

    /* Termina la edición en curso al salir de un campo (para el historial) */
    document.addEventListener('focusout', () => { editing = false; });

    /* Ejemplos */
    document.querySelectorAll('.chip[data-example]').forEach(chip => {
      chip.addEventListener('click', () => {
        $('descriptionInput').value = EXAMPLES[chip.dataset.example] || '';
        generate();
        window.scrollTo({ top: 0, behavior: 'smooth' });
      });
    });

    /* Checklist clicable */
    $('statusChips').addEventListener('click', e => {
      const chip = e.target.closest('.check-chip');
      if (!chip) return;
      setTab(chip.dataset.tab);
      document.getElementById('editorCard').scrollIntoView({ behavior: 'smooth', block: 'start' });
    });

    $('modelName').addEventListener('input', e => { beginEdit(); state.model.name = e.target.value; scheduleRender(); });
    $('modelDesc').addEventListener('input', e => { beginEdit(); state.model.description = e.target.value; scheduleRender(); });

    /* Tabs */
    $('tabs').addEventListener('click', e => {
      const btn = e.target.closest('.tab');
      if (btn) setTab(btn.dataset.tab);
    });

    /* Inputs */
    $('btnAddInput').addEventListener('click', () => {
      pushHistory();
      state.model.inputs.push({ id: 'i' + Date.now(), name: 'campo' + (state.model.inputs.length + 1), type: 'Text', isArray: false, direction: 'INPUT' });
      renderInputs(); scheduleRender();
    });
    $('inputsBody').addEventListener('click', e => {
      const btn = e.target.closest('.icon-btn');
      if (!btn) return;
      const id = btn.closest('tr').dataset.id;
      if (btn.classList.contains('del-inp')) {
        pushHistory();
        state.model.inputs = state.model.inputs.filter(i => i.id !== id);
        renderInputs(); scheduleRender();
      } else if (btn.classList.contains('dup-inp')) {
        pushHistory();
        const src = state.model.inputs.find(i => i.id === id);
        if (!src) return;
        const copy = JSON.parse(JSON.stringify(src));
        copy.id = 'i' + Date.now();
        copy.name = src.name + ' 2';
        state.model.inputs.splice(state.model.inputs.indexOf(src) + 1, 0, copy);
        renderInputs(); scheduleRender();
      }
    });
    $('inputsBody').addEventListener('change', e => {
      const tr = e.target.closest('tr');
      if (!tr) return;
      const inp = state.model.inputs.find(i => i.id === tr.dataset.id);
      if (!inp) return;
      if (e.target.classList.contains('inp-name')) return; // gestionado en 'input'
      pushHistory();
      if (e.target.classList.contains('inp-type')) inp.type = e.target.value;
      else if (e.target.classList.contains('inp-array')) inp.isArray = e.target.checked;
      else if (e.target.classList.contains('inp-dir')) inp.direction = e.target.value;
      scheduleRender();
    });
    $('inputsBody').addEventListener('input', e => {
      if (!e.target.classList.contains('inp-name')) return;
      beginEdit();
      const tr = e.target.closest('tr');
      const inp = state.model.inputs.find(i => i.id === tr.dataset.id);
      if (inp) { inp.name = e.target.value; scheduleRender(); }
    });

    /* Nodos */
    $('btnAddNode').addEventListener('click', () => {
      pushHistory();
      const name = 'Tarea ' + (state.model.nodes.length + 1);
      state.model.nodes.push({ id: 'n' + Date.now(), name, type: 'userTask', assignee: '', description: '', gateway: null, expression: '', nodeInputs: [], nodeOutputs: [] });
      renderNodes(); renderFlow(); scheduleRender();
    });
    $('nodesBody').addEventListener('click', e => {
      const tr = e.target.closest('tr');
      if (!tr) return;
      const id = tr.dataset.id;
      const idx = state.model.nodes.findIndex(n => n.id === id);
      if (idx === -1) return;
      const btn = e.target.closest('.icon-btn');
      if (btn) {
        if (btn.classList.contains('copy-node')) {
          const block = EX.nodeAppianBlock(state.model.nodes[idx], state.model);
          if (block) copyText(block, 'Expresión o asignación del nodo copiada');
          else toast('Este nodo no tiene expresión ni asignación que copiar', 'error');
          return;
        }
        if (btn.classList.contains('del-node')) {
          pushHistory();
          state.model.nodes.splice(idx, 1);
          state.model.connections = state.model.connections.filter(c => c.from !== id && c.to !== id);
          if (state.selectedNode === id) state.selectedNode = null;
          state.warnings = [];
          renderAll();
        } else if (btn.classList.contains('dup-node')) {
          pushHistory();
          const copy = JSON.parse(JSON.stringify(state.model.nodes[idx]));
          copy.id = 'n' + Date.now() + '_' + idx;
          copy.name = uniqueCopyName(copy.name, state.model.nodes);
          state.model.nodes.splice(idx + 1, 0, copy);
          state.warnings = [];
          renderNodes(); renderFlow(); scheduleRender();
        } else if (btn.classList.contains('up') && idx > 0) {
          pushHistory();
          [state.model.nodes[idx - 1], state.model.nodes[idx]] = [state.model.nodes[idx], state.model.nodes[idx - 1]];
          renderNodes(); renderFlow(); scheduleRender();
        } else if (btn.classList.contains('down') && idx < state.model.nodes.length - 1) {
          pushHistory();
          [state.model.nodes[idx + 1], state.model.nodes[idx]] = [state.model.nodes[idx], state.model.nodes[idx + 1]];
          renderNodes(); renderFlow(); scheduleRender();
        }
        return;
      }
      /* Clic en la fila (fuera de controles): selecciona el nodo en el diagrama */
      if (e.target.closest('input,select')) return;
      state.selectedNode = id;
      renderDiagram();
      renderDetail();
      document.getElementById('diagramCard').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    });
    $('nodesBody').addEventListener('change', e => {
      const tr = e.target.closest('tr');
      if (!tr) return;
      const node = state.model.nodes.find(n => n.id === tr.dataset.id);
      if (!node) return;
      pushHistory();
      if (e.target.classList.contains('node-type')) {
        node.type = e.target.value;
        const isGw = /exclusive|parallel|inclusive/.test(node.type);
        if (isGw && !node.gateway) node.gateway = { a: null, aChain: [], b: null, after: null, nextIsB: false, isParallel: node.type === 'parallel' };
        if (!isGw) node.gateway = null;
        renderFlow(); scheduleRender();
      } else if (e.target.classList.contains('node-assignee')) {
        node.assignee = e.target.value;
        P.sanitizeModel(state.model); /* añade el rol si falta */
        renderRoles(); scheduleRender();
      }
    });
    $('nodesBody').addEventListener('input', e => {
      const tr = e.target.closest('tr');
      if (!tr) return;
      const node = state.model.nodes.find(n => n.id === tr.dataset.id);
      if (!node) return;
      if (e.target.classList.contains('node-name')) { beginEdit(); node.name = e.target.value; scheduleRender(); }
      else if (e.target.classList.contains('node-assignee')) { beginEdit(); node.assignee = e.target.value; scheduleRender(); }
    });

    /* Flujo */
    $('btnAddFlow').addEventListener('click', () => {
      const nodes = state.model.nodes;
      if (nodes.length < 2) { toast('Necesitas al menos 2 nodos', 'error'); return; }
      pushHistory();
      state.model.connections.push({ id: 'c' + Date.now(), from: nodes[0].id, to: nodes[nodes.length - 1].id, condition: '' });
      state.warnings = [];
      renderFlow(); renderWarnings(); scheduleRender();
    });
    $('btnAutoFlow').addEventListener('click', () => {
      if (!state.model.nodes.length) { toast('No hay nodos', 'error'); return; }
      pushHistory();
      const nodes = P.sanitizeModel(state.model).nodes;
      state.model.connections = P.buildConnections(nodes);
      state.warnings = [];
      renderFlow(); renderWarnings(); scheduleRender();
      toast('Flujo reconstruido según el orden de los nodos');
    });
    $('flowBody').addEventListener('click', e => {
      const btn = e.target.closest('.del-flow');
      if (!btn) return;
      pushHistory();
      state.model.connections = state.model.connections.filter(c => c.id !== btn.closest('tr').dataset.id);
      state.warnings = [];
      renderFlow(); renderWarnings(); scheduleRender();
    });
    $('flowBody').addEventListener('change', e => {
      const tr = e.target.closest('tr');
      if (!tr) return;
      const c = state.model.connections.find(x => x.id === tr.dataset.id);
      if (!c) return;
      if (e.target.classList.contains('flow-cond')) { c.condition = e.target.value; scheduleRender(); return; }
      pushHistory();
      if (e.target.classList.contains('flow-from')) c.from = e.target.value;
      else if (e.target.classList.contains('flow-to')) c.to = e.target.value;
      scheduleRender();
    });
    $('flowBody').addEventListener('input', e => {
      if (!e.target.classList.contains('flow-cond')) return;
      beginEdit();
      const tr = e.target.closest('tr');
      const c = state.model.connections.find(x => x.id === tr.dataset.id);
      if (c) { c.condition = e.target.value; scheduleRender(); }
    });

    /* Roles */
    $('btnAddRole').addEventListener('click', () => {
      pushHistory();
      state.model.roles.push({ id: 'r' + Date.now(), role: 'Nuevo rol', type: 'Group', value: '' });
      renderRoles(); scheduleRender();
    });
    $('btnReseedRoles').addEventListener('click', () => {
      pushHistory();
      P.sanitizeModel(state.model);
      renderRoles(); scheduleRender();
      toast('Roles actualizados desde los nodos');
    });
    $('rolesBody').addEventListener('click', e => {
      const btn = e.target.closest('.del-role');
      if (!btn) return;
      pushHistory();
      state.model.roles = state.model.roles.filter(r => r.id !== btn.closest('tr').dataset.id);
      renderRoles(); scheduleRender();
    });
    $('rolesBody').addEventListener('input', e => {
      const tr = e.target.closest('tr');
      if (!tr) return;
      const role = (state.model.roles || []).find(r => r.id === tr.dataset.id);
      if (!role) return;
      beginEdit();
      if (e.target.classList.contains('role-name')) role.role = e.target.value;
      else if (e.target.classList.contains('role-value')) role.value = e.target.value;
      scheduleRender();
    });
    $('rolesBody').addEventListener('change', e => {
      const tr = e.target.closest('tr');
      if (!tr) return;
      const role = (state.model.roles || []).find(r => r.id === tr.dataset.id);
      if (!role) return;
      if (e.target.classList.contains('role-type')) {
        pushHistory();
        role.type = e.target.value;
        if (!role.value) role.value = role.type === 'User' ? 'user("")' : '';
        renderRoles(); scheduleRender();
      }
    });

    /* Diagrama: selección de nodo */
    $('diagram').addEventListener('click', e => {
      const g = e.target.closest('.diagram-node');
      if (!g) return;
      state.selectedNode = g.dataset.nodeId;
      renderDiagram();
      renderDetail();
    });

    /* Detalle editable */
    $('detailBody').addEventListener('input', e => {
      const node = state.model.nodes.find(n => n.id === state.selectedNode);
      if (!node) return;
      beginEdit();
      if (e.target.classList.contains('det-name')) node.name = e.target.value;
      else if (e.target.classList.contains('det-assignee')) { node.assignee = e.target.value; P.sanitizeModel(state.model); }
      else if (e.target.classList.contains('det-desc')) node.description = e.target.value;
      else if (e.target.classList.contains('det-expr')) node.expression = e.target.value;
      else if (e.target.classList.contains('det-in-local')) {
        const ni = node.nodeInputs.find(x => x.id === e.target.closest('tr').dataset.id);
        if (ni) ni.localName = e.target.value;
      } else if (e.target.classList.contains('det-out-local')) {
        const no = node.nodeOutputs.find(x => x.id === e.target.closest('tr').dataset.id);
        if (no) no.localName = e.target.value;
      }
      scheduleRender();
    });
    $('detailBody').addEventListener('change', e => {
      const node = state.model.nodes.find(n => n.id === state.selectedNode);
      if (!node) return;
      if (e.target.classList.contains('det-type')) {
        pushHistory();
        node.type = e.target.value;
        const isGw = /exclusive|parallel|inclusive/.test(node.type);
        if (isGw && !node.gateway) node.gateway = { a: null, aChain: [], b: null, after: null, nextIsB: false, isParallel: node.type === 'parallel' };
        if (!isGw) node.gateway = null;
        renderDetail(); renderFlow(); scheduleRender();
      } else if (e.target.classList.contains('det-in-var')) {
        pushHistory();
        const ni = node.nodeInputs.find(x => x.id === e.target.closest('tr').dataset.id);
        if (ni) { ni.variable = e.target.value; if (!ni.localName) ni.localName = e.target.value; renderDetail(); }
      } else if (e.target.classList.contains('det-out-var')) {
        pushHistory();
        const no = node.nodeOutputs.find(x => x.id === e.target.closest('tr').dataset.id);
        if (no) { no.variable = e.target.value; if (!no.localName) no.localName = e.target.value; renderDetail(); }
      }
      scheduleRender();
    });
    $('detailBody').addEventListener('click', e => {
      const node = state.model.nodes.find(n => n.id === state.selectedNode);
      if (!node) return;
      if (e.target.classList.contains('det-in-add') || e.target.classList.contains('det-out-add') ||
          e.target.classList.contains('det-in-del') || e.target.classList.contains('det-out-del') ||
          e.target.classList.contains('det-template') || e.target.classList.contains('det-atlas-insert')) {
        pushHistory();
      }
      if (e.target.classList.contains('det-in-add')) {
        node.nodeInputs.push({ id: 'v' + Date.now(), variable: '', localName: '' });
        renderDetail();
      } else if (e.target.classList.contains('det-out-add')) {
        node.nodeOutputs.push({ id: 'v' + Date.now(), variable: '', localName: '' });
        renderDetail();
      } else if (e.target.classList.contains('det-in-del')) {
        node.nodeInputs = node.nodeInputs.filter(x => x.id !== e.target.closest('tr').dataset.id);
        renderDetail();
      } else if (e.target.classList.contains('det-out-del')) {
        node.nodeOutputs = node.nodeOutputs.filter(x => x.id !== e.target.closest('tr').dataset.id);
        renderDetail();
      } else if (e.target.classList.contains('det-template')) {
        node.expression = EX.expressionFor(node, state.model);
        renderDetail();
        toast('Plantilla de ' + ((P.TYPE_BY_ID[node.type] || {}).label || 'nodo') + ' insertada');
      } else if (e.target.classList.contains('det-atlas-insert')) {
        const select = $('detailBody').querySelector('.det-atlas-ref');
        const object = state.atlasContext?.objects?.find(item => item.id === select?.value);
        const reference = object && AtlasBridge.referenceExpression(object);
        if (!reference) {
          toast('Selecciona primero un objeto de la aplicación', 'error');
        } else {
          const textarea = $('detailBody').querySelector('.det-expr');
          const start = textarea?.selectionStart ?? node.expression.length;
          const end = textarea?.selectionEnd ?? start;
          const prefix = node.expression.slice(0, start);
          const suffix = node.expression.slice(end);
          const separator = prefix && !/[\s,(]$/.test(prefix) ? ' ' : '';
          node.expression = prefix + separator + reference + suffix;
          renderDetail();
          toast('Referencia insertada: ' + reference);
        }
      } else if (e.target.classList.contains('det-copy-expr')) {
        if (node.expression) copyText(node.expression, 'Expresión del nodo copiada');
        else toast('Este nodo no tiene expresión', 'error');
      } else if (e.target.classList.contains('det-copy-assign')) {
        const a = EX.assignmentFor(node, state.model);
        if (a) copyText(a, 'Asignación Appian copiada');
        else toast('Este nodo no tiene rol asignado', 'error');
      }
      scheduleRender();
    });

    /* Exportación */
    $('btnAppian').addEventListener('click', () => exportFile('xml'));
    $('btnBpmn').addEventListener('click', () => exportFile('bpmn'));
    $('btnJson').addEventListener('click', () => exportFile('json'));
    $('btnZip').addEventListener('click', () => exportFile('zip'));
    $('btnGuide').addEventListener('click', () => exportFile('guide'));
    $('btnPNG').addEventListener('click', exportPNG);
    $('btnCsv').addEventListener('click', () => exportFile('csv'));
    $('btnCopyXml').addEventListener('click', () => { if (checkModel()) copyText(G.toAppianXML(state.model), 'XML de Appian copiado'); });
    $('btnCopyJson').addEventListener('click', () => { if (checkModel()) copyText(G.toJSON(state.model), 'JSON copiado'); });
    $('btnPreviewXml').addEventListener('click', () => openPreview('Appian XML', G.toAppianXML(state.model), 'xml'));
    $('btnPreviewBpmn').addEventListener('click', () => openPreview('BPMN 2.0', G.toBPMN(state.model), 'bpmn'));
    $('btnPreviewJson').addEventListener('click', () => openPreview('JSON', G.toJSON(state.model), 'json'));
    $('btnPreviewGuide').addEventListener('click', () => openPreview('Guía de montaje en Appian', G.toAppianGuide(state.model), 'md'));
  }

  function checkModel() {
    if (!state.model || !state.model.nodes.length) {
      toast('Genera primero un modelo', 'error');
      return false;
    }
    return true;
  }

  /* ---------- Modal de vista previa ---------- */
  let modalState = null;

  function openPreview(title, content, kind) {
    if (!checkModel()) return;
    const base = fileName(state.model.name, '');
    const filenames = {
      xml: base + '_processModel.xml', bpmn: base + '.bpmn', json: base + '.json', md: base + '_guia_appian.md'
    };
    modalState = {
      title: title + ' — ' + state.model.name,
      content: content,
      filename: filenames[kind] || base + '.txt',
      mime: kind === 'json' ? 'application/json' : (kind === 'md' ? 'text/markdown;charset=utf-8' : 'application/xml')
    };
    $('modalTitle').textContent = modalState.title;
    $('modalBody').textContent = content;
    $('modalOverlay').classList.remove('hidden');
  }

  function closePreview() {
    $('modalOverlay').classList.add('hidden');
    modalState = null;
  }

  /* ---------- Normalizar identificadores Appian ---------- */
  function normalizeNames() {
    if (!state.model) return;
    let n = 0;
    (state.model.inputs || []).forEach((inp, i) => {
      if (!P.isValidIdentifier(inp.name)) {
        const fixed = P.normalizeIdentifier(inp.name) || ('campo' + (i + 1));
        if (fixed !== inp.name) { inp.name = fixed; n++; }
      }
    });
    (state.model.roles || []).forEach(r => {
      if (r.type === 'Group' && r.value && !P.isValidIdentifier(r.value.replace(/^cons!/i, ''))) {
        r.value = P.defaultRoleValue(r.role);
        n++;
      }
    });
    if (n) {
      renderInputs(); renderRoles(); scheduleRender();
      toast(n === 1 ? 'Normalizado 1 nombre a identificador Appian válido' : 'Normalizados ' + n + ' nombres a identificadores Appian válidos');
    } else {
      toast('Ya están todos en formato Appian válido');
    }
  }

  /* ---------- Manual de usuario (modal con búsqueda) ---------- */
  function openManual() {
    $('manualSearch').value = '';
    filterManual();
    $('manualOverlay').classList.remove('hidden');
    $('manualBody').scrollTop = 0;
    $('manualSearch').focus();
  }

  function closeManual() {
    $('manualOverlay').classList.add('hidden');
  }

  function filterManual() {
    const q = $('manualSearch').value.trim().toLowerCase();
    let visible = 0, total = 0;
    document.querySelectorAll('#manualBody .manual-section').forEach(s => {
      const hit = !q || s.textContent.toLowerCase().includes(q);
      s.classList.toggle('hidden', !hit);
      if (hit) visible++;
      total++;
    });
    $('manualCount').textContent = q ? visible + ' de ' + total + ' secciones' : '';
  }

  /* ---------- Importar modelo desde JSON (round-trip con la exportación) ---------- */
  function openImport() {
    $('importBody').value = '';
    $('importOverlay').classList.remove('hidden');
    $('importBody').focus();
  }

  function closeImport() {
    $('importOverlay').classList.add('hidden');
  }

  function doImport() {
    const raw = $('importBody').value.trim();
    if (!raw) { toast('Pega un JSON primero', 'error'); return; }
    let parsed;
    try { parsed = JSON.parse(raw); }
    catch (e) { toast('El texto no es un JSON válido', 'error'); return; }
    if (!parsed || !Array.isArray(parsed.nodes)) {
      toast('No parece un JSON exportado de esta app (falta la lista «nodes»)', 'error');
      return;
    }
    pushHistory();
    state.model = P.sanitizeModel(parsed);
    EX.fillDefaults(state.model);
    state.warnings = [];
    state.selectedNode = null;
    renderAll();
    zoomFit();
    saveState();
    closeImport();
    toast('Modelo importado: ' + state.model.name + ' (' + state.model.nodes.length + ' nodos)');
  }

  /* ---------- Importar BPMN 2.0 ---------- */
  function openBpmnImport() {
    $('bpmnBody').value = '';
    $('bpmnFile').value = '';
    $('bpmnOverlay').classList.remove('hidden');
    $('bpmnBody').focus();
  }

  function closeBpmnImport() { $('bpmnOverlay').classList.add('hidden'); }

  function doBpmnImport() {
    const raw = $('bpmnBody').value.trim();
    if (!raw) { toast('Pega un BPMN (XML) o elige un archivo .bpmn primero', 'error'); return; }
    const res = B.parseBpmn(raw);
    if (!res || !res.model || !res.model.nodes.length) {
      toast(res && res.warnings && res.warnings[0] ? res.warnings[0] : 'No se pudo importar el BPMN', 'error');
      return;
    }
    pushHistory();
    state.model = P.sanitizeModel(res.model);
    EX.fillDefaults(state.model);
    state.warnings = res.warnings || [];
    state.selectedNode = null;
    renderAll();
    zoomFit();
    saveState();
    closeBpmnImport();
    toast('BPMN importado: ' + state.model.name + ' (' + state.model.nodes.length + ' nodos' + (state.warnings.length ? ', ' + state.warnings.length + ' aviso(s)' : '') + ')');
  }

  /* ---------- Asistente «Importar en Appian» ---------- */
  let wizardStep = 0;
  let wizardCopyMap = {};
  const WIZARD_STEPS = [
    { id: 'modelo', label: 'Modelo' },
    { id: 'variables', label: 'Variables pv!' },
    { id: 'roles', label: 'Roles' },
    { id: 'nodos', label: 'Nodos' },
    { id: 'conexiones', label: 'Conexiones y revisión' }
  ];

  function openWizard() {
    wizardStep = 0;
    renderWizard();
    $('wizardOverlay').classList.remove('hidden');
  }

  function closeWizard() { $('wizardOverlay').classList.add('hidden'); }

  function wizardSection(title, hintHtml) {
    return '<div class="wizard-section"><h4>' + esc(title) + '</h4>' + (hintHtml ? '<p class="hint">' + hintHtml + '</p>' : '') + '</div>';
  }

  function wizardCopyBtn(id, label) {
    return '<button class="btn small ghost wizard-copy" data-copy-id="' + id + '">⧉ ' + label + '</button>';
  }

  function wizardNodeBlock(node, m, i) {
    const t = P.TYPE_BY_ID[node.type] || P.TYPE_BY_ID.userTask;
    const lines = ['NODO ' + (i + 1), node.name + ' — ' + t.appian];
    if (node.assignee) {
      const r = ((m.roles) || []).find(x => x.role === node.assignee);
      const assign = r && r.value ? (r.type === 'User' ? r.value : 'user(' + r.value + ')') : node.assignee;
      lines.push('Asignación: ' + assign);
    }
    if (EX.needsExpression(node)) {
      const exp = (node.expression && String(node.expression).trim()) || EX.expressionFor(node, m);
      if (exp) lines.push('Expresión: ' + exp);
    }
    const outs = (m.connections || []).filter(c => c.from === node.id);
    if (outs.length) {
      lines.push('Salidas: ' + outs.map(c => {
        const to = (m.nodes || []).find(n => n.id === c.to);
        return (to ? to.name : c.to) + (c.condition ? ' [' + c.condition + ']' : '');
      }).join(' → '));
    }
    return lines.join('\n');
  }

  function wizardModelo(m) {
    const name = m.name || 'ProcesoNuevo';
    const desc = m.description || '';
    const cid = 'modelo';
    wizardCopyMap[cid] = name;
    return wizardSection('Paso 1 · Crea el modelo en Appian Designer',
      'En <strong>Designer</strong>, pulsa <strong>NEW → Process Model</strong>. Pega el nombre (y la descripción si quieres) y pulsa <strong>CREATE</strong>.') +
      '<div class="wizard-item"><div><b>Nombre del modelo</b><code>' + esc(name) + '</code></div>' + wizardCopyBtn(cid, 'Copiar nombre') + '</div>' +
      (desc ? '<div class="wizard-item"><div><b>Descripción</b><span>' + esc(desc) + '</span></div></div>' : '');
  }

  function wizardVariables(m) {
    const ins = m.inputs || [];
    const cid = 'variables';
    wizardCopyMap[cid] = ins.length
      ? ins.map(i => 'pv!' + i.name + ' — ' + (i.type || 'Text') + ' (' + (i.direction || 'INPUT') + (i.isArray ? ', múltiple' : '') + ')').join('\n')
      : '(sin variables)';
    if (!ins.length) {
      return wizardSection('Paso 2 · Variables de proceso (pv!)',
        'Este modelo no declara variables. Si el proceso necesita entradas (documento, nombre…), añádelas en la pestaña <strong>Inputs</strong> del editor y vuelve a abrir este asistente.') +
        '<p class="hint">0 variables</p>';
    }
    let rows = '';
    ins.forEach((i, idx) => {
      const rid = 'var' + idx;
      wizardCopyMap[rid] = 'pv!' + i.name + ' — ' + (i.type || 'Text') + ' (' + (i.direction || 'INPUT') + (i.isArray ? ', múltiple' : '') + ')';
      rows += '<div class="wizard-item"><div><code>pv!' + esc(i.name) + '</code><span>' + esc(i.type || 'Text') + ' · ' + esc(i.direction || 'INPUT') + (i.isArray ? ' · múltiple' : '') + '</span></div>' + wizardCopyBtn(rid, 'Copiar') + '</div>';
    });
    return wizardSection('Paso 2 · Variables de proceso (pv!)',
      'En el modelo, pestaña <strong>Process Variables</strong> → <strong>Add Variable</strong> por cada una: pega el nombre, elige el tipo y marca <em>Parameter</em> si es entrada.') +
      rows + '<div class="wizard-actions">' + wizardCopyBtn(cid, 'Copiar todas') + '</div>';
  }

  function wizardRoles(m) {
    const roles = m.roles || [];
    const cid = 'roles';
    wizardCopyMap[cid] = roles.length
      ? roles.map(r => r.role + ' = ' + (r.value || (r.type === 'User' ? 'user("...")' : 'cons!GRUPO')) + ' (' + (r.type === 'User' ? 'Usuario' : 'Grupo') + ')').join('\n')
      : '(sin roles)';
    if (!roles.length) {
      return wizardSection('Paso 3 · Roles y asignaciones',
        'Este modelo no tiene roles. Aparecen automáticamente desde los nodos asignados en la pestaña <strong>Roles Appian</strong>.') +
        '<p class="hint">0 roles</p>';
    }
    let rows = '';
    roles.forEach((r, idx) => {
      const rid = 'rol' + idx;
      wizardCopyMap[rid] = r.role + ' = ' + (r.value || (r.type === 'User' ? 'user("...")' : 'cons!GRUPO')) + ' (' + (r.type === 'User' ? 'Usuario' : 'Grupo') + ')';
      rows += '<div class="wizard-item"><div><b>' + esc(r.role) + '</b><code>' + esc(r.value || '') + '</code><span>' + (r.type === 'User' ? 'Usuario' : 'Grupo') + '</span></div>' + wizardCopyBtn(rid, 'Copiar') + '</div>';
    });
    return wizardSection('Paso 3 · Roles y asignaciones',
      'Crea los grupos/usuarios en la plataforma (o usa los que ya existan) con estos valores exactos, y úsalos en las asignaciones de los nodos.') +
      rows + '<div class="wizard-actions">' + wizardCopyBtn(cid, 'Copiar todos') + '</div>';
  }

  function wizardNodos(m) {
    const nodes = (m.nodes || []).filter(n => n.type !== 'start' && n.type !== 'end');
    const cid = 'nodos';
    wizardCopyMap[cid] = nodes.length
      ? nodes.map((n, i) => wizardNodeBlock(n, m, i)).join('\n\n')
      : '(sin nodos)';
    if (!nodes.length) {
      return wizardSection('Paso 4 · Nodos del proceso', 'El modelo no tiene nodos todavía.') + '<p class="hint">0 nodos</p>';
    }
    let rows = '';
    nodes.forEach((node, i) => {
      const rid = 'nodo' + i;
      wizardCopyMap[rid] = wizardNodeBlock(node, m, i);
      const t = P.TYPE_BY_ID[node.type] || P.TYPE_BY_ID.userTask;
      rows += '<div class="wizard-item nodo"><div><b>' + esc(node.name) + '</b><span class="wizard-type">' + esc(t.appian) + '</span>' +
        (node.assignee ? '<span class="wizard-assign">' + esc(node.assignee) + '</span>' : '') + '</div>' + wizardCopyBtn(rid, 'Copiar') + '</div>';
    });
    return wizardSection('Paso 4 · Nodos del proceso',
      'Crea cada nodo en el Modeler (doble clic para configurarlo), pega la asignación y la expresión, y conecta las salidas. El botón <strong>Copiar</strong> de cada nodo lleva todo su bloque listo.') +
      rows + '<div class="wizard-actions">' + wizardCopyBtn(cid, 'Copiar todos') + '</div>';
  }

  function wizardConexiones(m) {
    const conns = m.connections || [];
    const cid = 'conexiones';
    const nameOf = id => { const n = (m.nodes || []).find(x => x.id === id); return n ? n.name : id; };
    wizardCopyMap[cid] = conns.length
      ? conns.map(c => nameOf(c.from) + ' → ' + nameOf(c.to) + (c.condition ? ' [' + c.condition + ']' : '')).join('\n')
      : '(sin conexiones)';
    const check = qualityCheck();
    const pending = check.filter(i => !i.ok);
    let rows = '';
    conns.forEach(c => {
      rows += '<div class="wizard-item"><div><code>' + esc(nameOf(c.from)) + '</code><span>→</span><code>' + esc(nameOf(c.to)) + '</code>' +
        (c.condition ? '<em>' + esc(c.condition) + '</em>' : '') + '</div></div>';
    });
    return wizardSection('Paso 5 · Conexiones y revisión final',
      'Une los nodos arrastrando de la salida a la entrada; en las compuertas escribe la condición en cada conexión (las de las ramas se muestran entre corchetes).') +
      (conns.length ? rows + '<div class="wizard-actions">' + wizardCopyBtn(cid, 'Copiar todas') + '</div>' : '<p class="hint">Sin conexiones</p>') +
      '<div class="wizard-check"><h4>Revisión final</h4>' +
      (pending.length === 0
        ? '<p class="wizard-ok">✓ Todo listo: ' + check.length + ' comprobaciones correctas. Guarda y publica el modelo en Designer.</p>'
        : '<ul>' + pending.map(p => '<li>⚠ ' + esc(p.label) + '</li>').join('') + '</ul><p class="hint">Corrige los puntos pendientes desde la barra de estado del editor y vuelve a abrir este asistente.</p>') +
      '</div>';
  }

  function renderWizard() {
    const m = state.model;
    const total = WIZARD_STEPS.length;
    $('wizardSteps').innerHTML = WIZARD_STEPS.map((s, i) =>
      '<span class="wizard-step' + (i === wizardStep ? ' active' : '') + (i < wizardStep ? ' done' : '') + '">' +
      (i < wizardStep ? '✓ ' : (i + 1) + '. ') + esc(s.label) + '</span>'
    ).join('');
    wizardCopyMap = {};
    const id = WIZARD_STEPS[wizardStep].id;
    $('wizardBody').innerHTML = id === 'modelo' ? wizardModelo(m)
      : id === 'variables' ? wizardVariables(m)
        : id === 'roles' ? wizardRoles(m)
          : id === 'nodos' ? wizardNodos(m)
            : wizardConexiones(m);
    $('wizardPrev').disabled = wizardStep === 0;
    $('wizardNext').textContent = wizardStep === total - 1 ? 'Terminar ✓' : 'Siguiente →';
  }

  /* ---------- Plantillas ---------- */
  function openTemplates() {
    renderTemplates();
    $('templatesOverlay').classList.remove('hidden');
  }

  function closeTemplates() { $('templatesOverlay').classList.add('hidden'); }

  function renderTemplates() {
    $('templatesList').innerHTML = T.LIST.map(tpl => {
      const m = T.build(tpl.key);
      return `
      <div class="tpl-card">
        <div class="tpl-icon">${tpl.icon}</div>
        <div class="tpl-info">
          <h4>${esc(tpl.label)}</h4>
          <p>${esc(tpl.summary)}</p>
          <div class="tpl-tags">${(tpl.tags || []).map(t => `<span class="tpl-tag">${esc(t)}</span>`).join('')}</div>
          <div class="tpl-stats">${m.nodes.length} nodos · ${m.inputs.length} inputs · ${m.connections.length} conexiones</div>
        </div>
        <button class="btn small primary tpl-load" data-key="${esc(tpl.key)}">Cargar</button>
      </div>`;
    }).join('');
  }

  function loadTemplate(key) {
    const tpl = T.LIST.find(t => t.key === key);
    const model = T.build(key);
    if (!tpl || !model) return;
    pushHistory();
    state.model = P.sanitizeModel(model);
    EX.fillDefaults(state.model);
    state.warnings = [];
    state.selectedNode = null;
    $('descriptionInput').value = '';
    renderAll();
    zoomFit();
    saveState();
    closeTemplates();
    toast('Plantilla cargada: ' + tpl.label + '. Ajusta los detalles en el editor.');
  }

  /* ---------- Mis modelos ---------- */
  function getModels() {
    try {
      const raw = localStorage.getItem(MODELS_KEY);
      const arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr : [];
    } catch (e) { return []; }
  }

  function saveModels(arr) {
    try { localStorage.setItem(MODELS_KEY, JSON.stringify(arr)); } catch (e) { /* sin espacio o modo privado */ }
  }

  function openModels() {
    $('modelsName').value = (state.model && state.model.name) || 'MiModelo';
    renderModels();
    $('modelsOverlay').classList.remove('hidden');
  }

  function closeModels() { $('modelsOverlay').classList.add('hidden'); }

  function fmtDate(ts) {
    try { return new Date(ts).toLocaleString(); } catch (e) { return ''; }
  }

  function renderModels() {
    const arr = getModels();
    const list = $('modelsList');
    if (!arr.length) {
      list.innerHTML = '<p class="hint models-empty">Todavía no has guardado ningún modelo. Escribe un nombre arriba y pulsa «Guardar actual».</p>';
      return;
    }
    list.innerHTML = arr.map(mo => `
      <div class="model-row" data-id="${esc(mo.id)}">
        <div class="model-info">
          <h4>${esc(mo.name)}</h4>
          <span class="model-meta-line">${(mo.model && mo.model.nodes || []).length} nodos · guardado ${esc(fmtDate(mo.savedAt))}</span>
        </div>
        <div class="model-actions">
          <button class="btn small model-load">Cargar</button>
          <button class="btn small ghost model-dup">Duplicar</button>
          <button class="btn small ghost model-rename">Renombrar</button>
          <button class="btn small ghost model-del">Borrar</button>
        </div>
      </div>`).join('');
  }

  function saveCurrentModel() {
    if (!checkModel()) return;
    const name = $('modelsName').value.trim() || state.model.name || 'MiModelo';
    const arr = getModels();
    const now = Date.now();
    const existing = arr.find(m => m.name === name);
    const entry = { id: existing ? existing.id : 'm' + now, name, savedAt: now, model: snapshotModel() };
    if (existing) Object.assign(existing, entry);
    else arr.push(entry);
    saveModels(arr);
    renderModels();
    toast('Modelo guardado como «' + name + '»');
  }

  function loadModel(id) {
    const mo = getModels().find(m => m.id === id);
    if (!mo || !mo.model) return;
    pushHistory();
    state.model = P.sanitizeModel(mo.model);
    EX.fillDefaults(state.model);
    state.warnings = [];
    state.selectedNode = null;
    $('descriptionInput').value = '';
    renderAll();
    zoomFit();
    saveState();
    closeModels();
    toast('Cargado: ' + mo.name);
  }

  function duplicateModel(id) {
    const arr = getModels();
    const src = arr.find(m => m.id === id);
    if (!src) return;
    const copy = JSON.parse(JSON.stringify(src));
    copy.id = 'm' + Date.now();
    copy.name = src.name + ' (copia)';
    copy.savedAt = Date.now();
    arr.push(copy);
    saveModels(arr);
    renderModels();
    toast('Modelo duplicado como «' + copy.name + '»');
  }

  function renameModel(id, newName) {
    const arr = getModels();
    const mo = arr.find(m => m.id === id);
    if (!mo) return;
    let name;
    if (typeof newName === 'string') name = newName.trim();
    else name = (window.prompt('Nuevo nombre del modelo:', mo.name) || '').trim();
    if (!name) return;
    mo.name = name;
    mo.savedAt = Date.now();
    saveModels(arr);
    renderModels();
    toast('Modelo renombrado');
  }

  function deleteModel(id, force) {
    if (!force && window.confirm && !window.confirm('¿Borrar este modelo guardado?')) return;
    const arr = getModels().filter(m => m.id !== id);
    saveModels(arr);
    renderModels();
    toast('Modelo borrado');
  }

  /* ---------- Exportación ---------- */
  function exportFile(kind) {
    if (!checkModel()) return;
    const m = state.model;
    switch (kind) {
      case 'xml':
        download(fileName(m.name, '_processModel.xml'), G.toAppianXML(m), 'application/xml');
        break;
      case 'bpmn':
        download(fileName(m.name, '.bpmn'), G.toBPMN(m), 'application/xml');
        break;
      case 'json':
        download(fileName(m.name, '.json'), G.toJSON(m), 'application/json');
        break;
      case 'guide':
        download(fileName(m.name, '_guia_appian.md'), G.toAppianGuide(m), 'text/markdown;charset=utf-8');
        break;
      case 'csv':
        download(fileName(m.name, '_nodos.csv'), G.toNodesCSV(m), 'text/csv;charset=utf-8');
        break;
      case 'zip': {
        const readme = [
          'PAQUETE DE DEFINICIÓN — ' + m.name,
          'Generado por Appian Process Builder.',
          '',
          'Archivos:',
          '  guia_appian.md     -> PASO 1: guía de montaje en Appian Designer (síguela en orden).',
          '  manual_usuario.md  -> Manual de usuario completo de esta herramienta.',
          '  processModel.xml   -> XML orientado a Appian (processModel): variables, nodos, roles y conexiones.',
          '  processModel.bpmn  -> BPMN 2.0 estándar con diagrama (abre en bpmn.io, Camunda…).',
          '  processModel.json  -> Definición estructurada del modelo.',
          '  nodos.csv          -> Checklist de nodos (abre en Excel).',
          '',
          'Cómo usarlo en Appian:',
          '  Appian no permite importar XML arbitrario ni paquetes fabricados fuera de la',
          '  plataforma (la exportación oficial es un formato propietario que solo produce Appian).',
          '  Usa guia_appian.md como guía de montaje en Appian Designer: crea el modelo, añade',
          '  las variables (pv!), los roles (cons! / user()), los nodos con sus asignaciones y',
          '  mapeos (nodeInputs/nodeOutputs) y las conexiones con condiciones.',
          '',
          'Nombre: ' + m.name,
          'Descripción: ' + (m.description || '-')
        ].join('\n');
        const files = [
          { name: 'LEEME.txt', data: readme },
          { name: 'guia_appian.md', data: G.toAppianGuide(m) },
          { name: 'manual_usuario.md', data: (typeof window !== 'undefined' && window.__MANUAL_MD__) || 'Manual de usuario: ábrelo en la app con el botón «📖 Manual».' },
          { name: 'processModel.xml', data: G.toAppianXML(m) },
          { name: 'processModel.bpmn', data: G.toBPMN(m) },
          { name: 'processModel.json', data: G.toJSON(m) },
          { name: 'nodos.csv', data: G.toNodesCSV(m) }
        ];
        download(fileName(m.name, '.zip'), Z.build(files), 'application/zip');
        break;
      }
    }
    toast('Descargando ' + fileName(m.name, kind === 'xml' ? '_processModel.xml' : kind === 'guide' ? '_guia_appian.md' : kind === 'csv' ? '_nodos.csv' : '.' + kind));
  }

  /* ---------- Exportación: PNG del diagrama ---------- */
  function exportPNG() {
    if (!checkModel()) return;
    const svg = $('diagram');
    const vb = svg.viewBox && svg.viewBox.baseVal;
    const w = (vb && vb.width) ? vb.width : 1200;
    const h = (vb && vb.height) ? vb.height : 600;
    const scale = 2;
    const xml = new XMLSerializer().serializeToString(svg);
    const blob = new Blob([xml], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(w * scale);
      canvas.height = Math.round(h * scale);
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      canvas.toBlob(png => {
        URL.revokeObjectURL(url);
        if (!png) { toast('No se pudo generar el PNG', 'error'); return; }
        download(fileName(state.model.name, '_diagrama.png'), png, 'image/png');
        toast('Diagrama descargado en PNG');
      }, 'image/png');
    };
    img.onerror = () => { URL.revokeObjectURL(url); toast('No se pudo generar el PNG', 'error'); };
    img.src = url;
  }

  /* ---------- Arranque ---------- */
  $('legend').innerHTML = '● Inicio/Fin · ✎ Entrada · 👤 Tarea · ⚙ Script · ◇ Compuerta · ⏱ Temporizador · ✉ Correo';

  $('modalClose').addEventListener('click', closePreview);
  $('modalCloseBtn').addEventListener('click', closePreview);
  $('modalOverlay').addEventListener('click', e => { if (e.target === $('modalOverlay')) closePreview(); });
  $('modalCopy').addEventListener('click', () => { if (modalState) copyText(modalState.content, 'Copiado al portapapeles'); });
  $('modalDownload').addEventListener('click', () => { if (modalState) download(modalState.filename, modalState.content, modalState.mime); });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
      if (!$('builderMoreDropdown').classList.contains('hidden')) {
        $('builderMoreDropdown').classList.add('hidden');
        $('builderMoreBtn').setAttribute('aria-expanded', 'false');
        return;
      }
      if (!$('manualOverlay').classList.contains('hidden')) { closeManual(); return; }
      if (!$('aiOverlay').classList.contains('hidden')) { closeAIConfig(); return; }
      if (!$('importOverlay').classList.contains('hidden')) { closeImport(); return; }
      if (!$('templatesOverlay').classList.contains('hidden')) { closeTemplates(); return; }
      if (!$('modelsOverlay').classList.contains('hidden')) { closeModels(); return; }
      if (!$('bpmnOverlay').classList.contains('hidden')) { closeBpmnImport(); return; }
      if (!$('wizardOverlay').classList.contains('hidden')) { closeWizard(); return; }
      closePreview();
      return;
    }
    const inSource = document.activeElement === $('descriptionInput') || document.activeElement === $('importBody') || document.activeElement === $('bpmnBody') || document.activeElement === $('modelsName') || document.activeElement === $('manualSearch') || document.activeElement === $('aiApiKey') || document.activeElement === $('aiModel') || document.activeElement === $('aiBaseUrl');
    if ((e.ctrlKey || e.metaKey) && !inSource) {
      const k = e.key.toLowerCase();
      if (k === 'z' && !e.shiftKey) { e.preventDefault(); undo(); return; }
      if ((k === 'z' && e.shiftKey) || k === 'y') { e.preventDefault(); redo(); return; }
    }
  });

  bindEvents();

  const restored = loadSaved();
  if (!restored) {
    state.model = P.emptyModel();
    $('descriptionInput').value = '';
    state.warnings = [];
    renderAll();
  } else {
    state.warnings = [];
    renderAll();
  }
  const openedFromAtlas = new URLSearchParams(window.location.search).get('from') === 'atlas';
  if (openedFromAtlas && state.atlasContext?.selectedProcessId) {
    importAtlasProcess(true);
    try {
      history.replaceState(null, '', window.location.pathname + window.location.hash);
    } catch (error) { /* Algunos navegadores limitan history en file:// */ }
  }
})();
