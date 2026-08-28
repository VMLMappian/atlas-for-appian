/* Mini escritor ZIP (sin compresión, método STORE) — sin dependencias externas.
 * Uso: AppianZip.build([{name, data(String|Uint8Array)}, ...]) -> Uint8Array */
(function (root) {
  'use strict';

  /* CRC-32 tabla */
  const CRC_TABLE = (function () {
    const table = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) {
        c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
      }
      table[n] = c >>> 0;
    }
    return table;
  })();

  function crc32(bytes) {
    let crc = 0xFFFFFFFF;
    for (let i = 0; i < bytes.length; i++) {
      crc = CRC_TABLE[(crc ^ bytes[i]) & 0xFF] ^ (crc >>> 8);
    }
    return (crc ^ 0xFFFFFFFF) >>> 0;
  }

  function toBytes(data) {
    if (data instanceof Uint8Array) return data;
    const str = String(data);
    if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(str);
    const bytes = new Uint8Array(str.length);
    for (let i = 0; i < str.length; i++) bytes[i] = str.charCodeAt(i) & 0xFF;
    return bytes;
  }

  function concat(arrays) {
    let total = 0;
    arrays.forEach(a => { total += a.length; });
    const out = new Uint8Array(total);
    let offset = 0;
    arrays.forEach(a => { out.set(a, offset); offset += a.length; });
    return out;
  }

  function build(files) {
    const parts = [];
    const central = [];
    let offset = 0;

    files.forEach((file, index) => {
      const data = toBytes(file.data);
      const name = file.name.replace(/\\/g, '/');
      const nameBytes = new Uint8Array(name.length);
      for (let i = 0; i < name.length; i++) nameBytes[i] = name.charCodeAt(i) & 0xFF;
      const crc = crc32(data);
      const mtime = new Date();
      const dosTime = ((mtime.getHours() << 11) | (mtime.getMinutes() << 5) | (mtime.getSeconds() >> 1)) & 0xFFFF;
      const dosDate = (((mtime.getFullYear() - 1980) << 9) | ((mtime.getMonth() + 1) << 5) | mtime.getDate()) & 0xFFFF;

      const local = new Uint8Array(30 + nameBytes.length);
      const dv = new DataView(local.buffer);
      dv.setUint32(0, 0x04034b50, true);       // firma local
      dv.setUint16(4, 20, true);              // versión
      dv.setUint16(6, 0x0800, true);          // flags (UTF-8)
      dv.setUint16(8, 0, true);               // método STORE
      dv.setUint16(10, dosTime, true);
      dv.setUint16(12, dosDate, true);
      dv.setUint32(14, crc, true);
      dv.setUint32(18, data.length, true);    // tamaño comprimido
      dv.setUint32(22, data.length, true);    // tamaño original
      dv.setUint16(26, nameBytes.length, true);
      dv.setUint16(28, 0, true);              // extra
      local.set(nameBytes, 30);

      parts.push(local, data);

      const cd = new Uint8Array(46 + nameBytes.length);
      const cv = new DataView(cd.buffer);
      cv.setUint32(0, 0x02014b50, true);      // firma central
      cv.setUint16(4, 20, true);             // versión creada
      cv.setUint16(6, 20, true);             // versión necesaria
      cv.setUint16(8, 0x0800, true);         // flags
      cv.setUint16(10, 0, true);             // método
      cv.setUint16(12, dosTime, true);
      cv.setUint16(14, dosDate, true);
      cv.setUint32(16, crc, true);
      cv.setUint32(20, data.length, true);
      cv.setUint32(24, data.length, true);
      cv.setUint16(28, nameBytes.length, true);
      cv.setUint16(30, 0, true);             // extra
      cv.setUint16(32, 0, true);             // comentario
      cv.setUint16(34, 0, true);             // disco
      cv.setUint16(36, 0, true);             // atributos internos
      cv.setUint32(38, 0, true);             // atributos externos
      cv.setUint32(42, offset, true);        // offset local
      cd.set(nameBytes, 46);
      central.push(cd);
      offset += local.length + data.length;
    });

    const centralSize = central.reduce((s, a) => s + a.length, 0);
    const eocd = new Uint8Array(22);
    const ev = new DataView(eocd.buffer);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(4, 0, true);
    ev.setUint16(6, 0, true);
    ev.setUint16(8, files.length, true);
    ev.setUint16(10, files.length, true);
    ev.setUint32(12, centralSize, true);
    ev.setUint32(16, offset, true);
    ev.setUint16(20, 0, true);

    return concat(parts.concat(central, [eocd]));
  }

  const api = { build };
  root.AppianZip = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
