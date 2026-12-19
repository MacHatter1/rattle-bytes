'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const {decode, parseHex} = require('../web/engine.js')
require('../web/traces.js')

test('all 80 native prefix and byte-order results match, including intermediate cursors', () => {
  assert.equal(NATIVE_TRACES.length, 80)
  const inputs = new Set()
  for (const trace of NATIVE_TRACES) {
    const {frame, n, big} = trace
    inputs.add([frame, n, big].join('/'))
    assert.deepEqual(decode(frame, n, big), trace)
  }
  assert.equal(inputs.size, 80)
})

test('preserve the cursor of every incomplete call, even for a zero-sized slice', () => {
  const frame = [0, 0, 0, 0, 0, 0, 0]
  for (let len = 0; len <= 65535; len++) {
    frame[1] = len >> 8
    frame[2] = len & 255
    const {steps, accepted} = decode(frame, 7, true)
    assert.equal(accepted, len === 4)
    assert.equal(steps[2].next, len <= 4 ? 3 + len : 3)
    if (!accepted) {
      const last = steps.at(-1)
      assert.equal(last.at, last.next)
      assert.equal(last.value, null)
    }
  }
})

test('unsigned results and endian order are correct for custom packets', () => {
  for (let i = 0; i < 256; i++) {
    const frame = [3, 0, 4, i, 7, 8, 255 - i]
    assert.equal(decode(frame, 7, true).steps.at(-1).value, i * 2 ** 24 + 7 * 65536 + 8 * 256 + 255 - i)
    assert.equal(decode(frame, 7, false).steps.at(-1).value, (255 - i) * 2 ** 24 + 8 * 65536 + 7 * 256 + i)
  }
})

test('the editor accepts complete byte pairs only', () => {
  for (const text of [' AB 00 00 00 ff 00 00 ', 'ab000000ff0000']) {
    assert.deepEqual(parseHex(text), [171,0,0,0,255,0,0])
  }
  for (const text of ['', '0x0403020100aabb', '0 4000000ffff00', '000000000000', '0000000000000g']) {
    assert.equal(parseHex(text), null)
  }
  assert.throws(() => decode([], 0, false), TypeError)
  assert.throws(() => decode(Array(7).fill(0), 8, false), TypeError)
})
