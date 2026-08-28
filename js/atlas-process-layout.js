/* Atlas for Appian · layout legible para Process Models exportados. */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.AppianAtlasProcessLayout = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const X_GAP = 158;
  const Y_GAP = 90;

  function key(value) {
    return String(value == null ? "" : value);
  }

  function name(node) {
    return String(node?.name || "").trim();
  }

  function isStart(node) {
    return String(node?.localId || "").toLowerCase() === "core.0" ||
      /^(?:start node|inicio)$/i.test(name(node));
  }

  function isEnd(node) {
    return String(node?.localId || "").toLowerCase() === "core.1" ||
      /^(?:end node|fin)$/i.test(name(node));
  }

  function axis(values, start, minimumGap, scale) {
    const sorted = [...new Set(values.map(Number).filter(Number.isFinite))]
      .sort((a, b) => a - b);
    const result = new Map();
    sorted.forEach((value, index) => {
      if (!index) result.set(value, start);
      else {
        const previous = sorted[index - 1];
        result.set(
          value,
          result.get(previous) + Math.max(minimumGap, (value - previous) * scale),
        );
      }
    });
    return result;
  }

  function originalLayout(nodes) {
    const positioned = nodes.filter((node) =>
      Number.isFinite(Number(node.x)) && Number.isFinite(Number(node.y)),
    );
    const uniqueX = new Set(positioned.map((node) => Number(node.x)));
    if (positioned.length < Math.max(2, Math.ceil(nodes.length * 0.6)) || uniqueX.size < 2)
      return false;
    const xAxis = axis(positioned.map((node) => node.x), 90, X_GAP, 1);
    const yAxis = axis(positioned.map((node) => node.y), 70, Y_GAP, 0.65);
    let fallbackRow = yAxis.size;
    nodes.forEach((node) => {
      const x = Number(node.x), y = Number(node.y);
      if (xAxis.has(x) && yAxis.has(y)) {
        node._cx = xAxis.get(x);
        node._cy = yAxis.get(y);
      } else {
        node._cx = 90;
        node._cy = 70 + fallbackRow++ * Y_GAP;
      }
    });
    return true;
  }

  function graphLayout(nodes, edges) {
    const ids = new Set(nodes.map((node) => key(node.guiId)));
    const start = nodes.find(isStart) || nodes.find((node) =>
      !edges.some((edge) => key(edge.to) === key(node.guiId)),
    ) || nodes[0];
    const depth = new Map();
    const queue = [];
    if (start) {
      depth.set(key(start.guiId), 0);
      queue.push(key(start.guiId));
    }
    while (queue.length) {
      const current = queue.shift();
      const nextDepth = (depth.get(current) || 0) + 1;
      edges.forEach((edge) => {
        const to = key(edge.to);
        if (key(edge.from) !== current || !ids.has(to) || depth.has(to)) return;
        depth.set(to, nextDepth);
        queue.push(to);
      });
    }
    nodes.forEach((node) => {
      const id = key(node.guiId);
      if (!depth.has(id)) depth.set(id, 0);
    });
    const columns = new Map();
    nodes.forEach((node) => {
      const value = depth.get(key(node.guiId)) || 0;
      if (!columns.has(value)) columns.set(value, []);
      columns.get(value).push(node);
    });
    [...columns.keys()].sort((a, b) => a - b).forEach((column) => {
      columns.get(column).forEach((node, row) => {
        node._cx = 90 + column * X_GAP;
        node._cy = 70 + row * Y_GAP;
      });
    });
  }

  function moveTerminalEndRight(nodes, edges) {
    const ends = nodes.filter(isEnd);
    const nonEnds = nodes.filter((node) => !isEnd(node));
    if (!ends.length || !nonEnds.length) return;
    const furthestTask = Math.max(...nonEnds.map((node) => node._cx));
    const furthestEnd = Math.max(...ends.map((node) => node._cx));
    if (furthestEnd > furthestTask) return;
    const incoming = (node) => edges.filter((edge) => key(edge.to) === key(node.guiId)).length;
    const primary = ends.slice().sort((a, b) =>
      incoming(b) - incoming(a) || Number(b.x || 0) - Number(a.x || 0),
    )[0];
    primary._cx = furthestTask + X_GAP;
  }

  function layout(sourceNodes, sourceEdges) {
    const nodes = (sourceNodes || []).map((node) => ({ ...node }));
    const edges = Array.isArray(sourceEdges) ? sourceEdges : [];
    const usedOriginalPositions = originalLayout(nodes);
    if (!usedOriginalPositions) graphLayout(nodes, edges);
    moveTerminalEndRight(nodes, edges);
    const width = Math.max(930, 150 + Math.max(0, ...nodes.map((node) => node._cx)));
    const height = Math.max(170, 70 + Math.max(0, ...nodes.map((node) => node._cy)));
    return { nodes, width, height, usedOriginalPositions };
  }

  return Object.freeze({ isEnd, isStart, layout });
});
