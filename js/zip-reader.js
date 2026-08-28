/* Dependency-free ZIP reader for Atlas for Appian. Supports stored and DEFLATE entries. */
(function (global) {
  "use strict";
  const SIG = { end: 0x06054b50, central: 0x02014b50, local: 0x04034b50 };
  const decoder = new TextDecoder("utf-8");

  function findEnd(view) {
    const minimum = Math.max(0, view.byteLength - 65_557);
    for (let offset = view.byteLength - 22; offset >= minimum; offset -= 1) {
      if (view.getUint32(offset, true) === SIG.end) return offset;
    }
    throw new Error("El archivo no contiene un directorio ZIP válido.");
  }

  async function inflate(bytes, expectedSize) {
    if (typeof DecompressionStream !== "function") {
      throw new Error("Este navegador no admite descompresión ZIP local.");
    }
    const reader = new Blob([bytes])
      .stream()
      .pipeThrough(new DecompressionStream("deflate-raw"))
      .getReader();
    const chunks = [];
    let total = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > expectedSize) {
        await reader.cancel();
        throw new Error(
          "El contenido descomprimido supera el tamaño declarado.",
        );
      }
      chunks.push(value);
    }
    const output = new Uint8Array(total);
    let offset = 0;
    chunks.forEach((chunk) => {
      output.set(chunk, offset);
      offset += chunk.byteLength;
    });
    return output;
  }

  class ZipEntry {
    constructor(buffer, metadata) {
      Object.assign(this, metadata);
      this.buffer = buffer;
    }
    async bytes() {
      const view = new DataView(this.buffer);
      if (view.getUint32(this.localOffset, true) !== SIG.local)
        throw new Error(`Entrada ZIP dañada: ${this.name}`);
      const nameLength = view.getUint16(this.localOffset + 26, true);
      const extraLength = view.getUint16(this.localOffset + 28, true);
      const start = this.localOffset + 30 + nameLength + extraLength;
      const compressed = new Uint8Array(
        this.buffer,
        start,
        this.compressedSize,
      );
      let output;
      if (this.method === 0) output = compressed.slice();
      else if (this.method === 8)
        output = await inflate(compressed, this.uncompressedSize);
      else
        throw new Error(
          `Método de compresión no compatible (${this.method}) en ${this.name}.`,
        );
      if (output.byteLength !== this.uncompressedSize)
        throw new Error(`Tamaño ZIP incoherente en ${this.name}.`);
      return output;
    }
    async async(kind) {
      const output = await this.bytes();
      if (kind === "uint8array") return output;
      if (kind === "arraybuffer")
        return output.buffer.slice(
          output.byteOffset,
          output.byteOffset + output.byteLength,
        );
      if (kind === "string" || kind === "text") return decoder.decode(output);
      throw new Error(`Formato de lectura no compatible: ${kind}`);
    }
  }

  async function loadAsync(source, limits = {}) {
    const buffer =
      source instanceof ArrayBuffer
        ? source
        : ArrayBuffer.isView(source)
          ? source.buffer.slice(source.byteOffset, source.byteOffset + source.byteLength)
          : await source.arrayBuffer();
    const view = new DataView(buffer);
    const end = findEnd(view);
    const entryCount = view.getUint16(end + 10, true);
    const centralSize = view.getUint32(end + 12, true);
    const centralOffset = view.getUint32(end + 16, true);
    let offset = centralOffset;
    if (
      entryCount === 0xffff ||
      centralSize === 0xffffffff ||
      offset === 0xffffffff
    )
      throw new Error("Los paquetes ZIP64 no están admitidos.");
    if (entryCount > (limits.maxEntries || 10_000))
      throw new Error(`El ZIP contiene demasiados archivos (${entryCount}).`);
    const files = Object.create(null);
    let totalUncompressed = 0;
    for (let index = 0; index < entryCount; index += 1) {
      if (view.getUint32(offset, true) !== SIG.central)
        throw new Error("El directorio central del ZIP está dañado.");
      const flags = view.getUint16(offset + 8, true);
      const method = view.getUint16(offset + 10, true);
      const compressedSize = view.getUint32(offset + 20, true);
      const uncompressedSize = view.getUint32(offset + 24, true);
      const nameLength = view.getUint16(offset + 28, true);
      const extraLength = view.getUint16(offset + 30, true);
      const commentLength = view.getUint16(offset + 32, true);
      const localOffset = view.getUint32(offset + 42, true);
      if (flags & 1) throw new Error("Los ZIP cifrados no están admitidos.");
      const name = decoder
        .decode(new Uint8Array(buffer, offset + 46, nameLength))
        .replace(/\\/g, "/");
      if (name.split("/").includes("..") || name.startsWith("/"))
        throw new Error("El ZIP contiene una ruta no segura.");
      if (uncompressedSize > (limits.maxEntryBytes || 12 * 1024 * 1024))
        throw new Error(`La entrada ${name} supera el límite permitido.`);
      totalUncompressed += uncompressedSize;
      if (totalUncompressed > (limits.maxTotalBytes || 120 * 1024 * 1024))
        throw new Error(
          "El contenido descomprimido supera el límite de seguridad.",
        );
      files[name] = new ZipEntry(buffer, {
        name,
        dir: name.endsWith("/"),
        method,
        compressedSize,
        uncompressedSize,
        localOffset,
      });
      offset += 46 + nameLength + extraLength + commentLength;
    }
    if (offset > centralOffset + centralSize + 4)
      throw new Error("El directorio ZIP tiene un tamaño incoherente.");
    return { files, entryCount, totalUncompressed };
  }

  const api = { loadAsync };
  global.JSZip = api;
  if (typeof module === "object" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
