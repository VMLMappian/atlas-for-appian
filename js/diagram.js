/* Renderizador del diagrama en SVG. Depende de AppianParser y AppianGenerator. */
(function (root) {
  'use strict';

  const P = root.AppianParser;
  const G = root.AppianGenerator;

  const ICONS = {
    start: '●', end: '●', userInput: '✎', userTask: '👤', script: '⚙',
    decision: '◆', exclusive: '✕', parallel: '═', inclusive: '◎',
    timer: '⏱', email: '✉', subprocess: '▤'
  };

  function escapeXml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function wrap(name, max) {
    if (name.length <= max) return [name];
    const words = name.split(/\s+/);
    const lines = [];
    let cur = '';
    words.forEach(w => {
      if ((cur + ' ' + w).trim().length > max) {
        if (cur) lines.push(cur);
        cur = w;
      } else {
        cur = (cur + ' ' + w).trim();
      }
    });
    if (cur) lines.push(cur);
    return lines.slice(0, 3);
  }

  /* Devuelve el string SVG completo del diagrama (con el elemento <svg> raíz) */
  function renderSVG(model) {
    const m = P.sanitizeModel(model);
    const layout = G.computeLayout(m);
    const W = layout.width, H = layout.height;
    return '<svg xmlns="http://www.w3.org/2000/svg" width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + ' ' + H + '" font-family="-apple-system,Segoe UI,Roboto,Arial,sans-serif">' + renderSVGContent(model, layout) + '</svg>';
  }

  /* Devuelve solo el contenido del diagrama (para inyectarlo en un <svg> existente) */
  function renderSVGContent(model, layout) {
    const m = P.sanitizeModel(model);
    const lay = layout || G.computeLayout(m);
    const W = lay.width, H = lay.height;
    const byId = {};
    m.nodes.forEach(n => { byId[n.id] = n; });

    const L = [];
    L.push('<defs><marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 z" fill="#8b95a3"/></marker></defs>');

    /* Conexiones */
    m.connections.forEach(c => {
      const a = lay.pos[c.from], b = lay.pos[c.to];
      if (!a || !b) return;
      const d = G.edgePath(a, b);
      L.push('<path class="edge-path" data-edge="' + c.id + '" data-from="' + c.from + '" data-to="' + c.to + '" d="' + d + '" marker-end="url(#arrow)"/>');
      if (c.condition) {
        const pt = G.edgeLabelPoint(a, b);
        L.push('<text class="edge-label" x="' + pt.x + '" y="' + pt.y + '" text-anchor="middle">' + escapeXml(c.condition) + '</text>');
      }
    });

    /* Nodos */
    m.nodes.forEach(node => {
      const t = P.TYPE_BY_ID[node.type] || P.TYPE_BY_ID.userTask;
      const pos = lay.pos[node.id];
      const icon = ICONS[node.type] || '▣';
      const isEvent = node.type === 'start' || node.type === 'end';
      const isGateway = /gateway|decision/.test(node.type);
      const lines = wrap(node.name, isEvent ? 16 : 24);

      L.push('<g class="diagram-node" data-node-id="' + node.id + '" transform="translate(' + pos.x + ',' + pos.y + ')">');

      if (isEvent) {
        const r = 20;
        const cx = r, cy = G.NODE_H / 2;
        L.push('<circle class="shape" cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="' + t.color + '" stroke="#fff" stroke-width="2"/>');
        if (node.type === 'end') {
          L.push('<circle cx="' + cx + '" cy="' + cy + '" r="' + (r - 6) + '" fill="none" stroke="#fff" stroke-width="2"/>');
        }
        const label = lines[0] || (node.type === 'start' ? 'Inicio' : 'Fin');
        L.push('<text class="node-label" x="' + cx + '" y="' + (cy + 4) + '" text-anchor="middle">' + escapeXml(label) + '</text>');
      } else if (isGateway) {
        const s = 26;
        const cx = G.NODE_W / 2, cy = G.NODE_H / 2;
        const pts = (cx) + ',' + (cy - s) + ' ' + (cx + s) + ',' + cy + ' ' + cx + ',' + (cy + s) + ' ' + (cx - s) + ',' + cy;
        L.push('<polygon class="shape" points="' + pts + '" fill="' + t.color + '" stroke="#fff" stroke-width="2"/>');
        if (node.type === 'parallel') {
          L.push('<polygon points="' + (cx - 6) + ',' + (cy - s + 6) + ' ' + (cx + s - 6) + ',' + (cy - 6) + ' ' + (cx + 6) + ',' + (cy + s - 6) + ' ' + (cx - s + 6) + ',' + (cy + 6) + '" fill="none" stroke="#fff" stroke-width="1.6"/>');
        }
        const label = lines[0] || node.name;
        L.push('<text class="node-label dark" x="' + cx + '" y="' + (cy + 4) + '" text-anchor="middle" font-size="10">' + escapeXml(label) + '</text>');
      } else {
        L.push('<rect class="shape" x="0" y="0" width="' + G.NODE_W + '" height="' + G.NODE_H + '" rx="10" fill="' + t.color + '" stroke="#fff" stroke-width="2"/>');
        const iconX = 14;
        L.push('<text class="node-label" x="' + iconX + '" y="' + (G.NODE_H / 2 + 4) + '" text-anchor="middle" font-size="14">' + icon + '</text>');
        const textX = 30;
        let y = 20;
        lines.forEach(line => {
          L.push('<text class="node-label" x="' + textX + '" y="' + y + '" font-size="11">' + escapeXml(line) + '</text>');
          y += 13;
        });
        if (node.assignee && lines.length < 3) {
          L.push('<text class="node-desc" x="' + textX + '" y="' + (y + 2) + '" font-size="9.5">' + escapeXml(node.assignee) + '</text>');
        }
      }
      L.push('</g>');
    });

    return L.join('\n');
  }

  root.AppianDiagram = { renderSVG, renderSVGContent, computeLayout: G.computeLayout };
})(typeof window !== 'undefined' ? window : globalThis);
