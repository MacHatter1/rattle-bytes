'use strict'

// Browser model for the seven-byte example. The native implementation lives in src/.
function decode(frame, n, big) {
  if (!Array.isArray(frame) || frame.length !== 7 ||
      !frame.every(x => Number.isInteger(x) && x >= 0 && x <= 255) ||
      !Number.isInteger(n) || n < 0 || n > 7 || typeof big !== 'boolean') {
    throw new TypeError('Expected seven bytes, an available length and a byte order')
  }
  const steps = []
  const packet = new DataView(Uint8Array.from(frame).buffer, 0, n)
  function read(op, at, width, size, compute) {
    const ok = width <= size - at
    const value = ok ? compute() : null
    steps.push({op, at, next: ok ? at + width : at, value})
    return value
  }
  function parse() {
    if (read('read_u8', 0, 1, n, () => packet.getUint8(0)) === null) return false
    const count = read('read_u16_be', 1, 2, n, () => packet.getUint16(1, false))
    if (count === null) return false
    if (read('take_bytes', 3, count, n, () => count) === null) return false
    // Offset zero is relative to the new payload slice, not the outer packet.
    return read(big ? 'read_u32_be' : 'read_u32_le', 0, 4, count,
                () => packet.getUint32(3, !big)) !== null
  }
  return {frame, n, big, steps, accepted: parse()}
}

function parseHex(text) {
  if (!/^\s*(?:[0-9a-f]{2}\s*){7}$/i.test(text)) return null
  return text.match(/[0-9a-f]{2}/gi).map(pair => parseInt(pair, 16))
}

if (typeof module !== 'undefined') module.exports = {decode, parseHex}
