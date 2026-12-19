'use strict'
const $=id=>document.getElementById(id)
function element(tag,cls,content){
 const node=document.createElement(tag)
 if(cls)node.className=cls
 if(content!==undefined)node.textContent=String(content)
 return node
}
function evidence(current,reference){
 const tag=$('evidence')
 const state=!reference?'custom':JSON.stringify(current)===JSON.stringify(reference)?'matched':'mismatch'
 tag.dataset.state=state
 tag.textContent={custom:'Custom input · JS',matched:'Native result matched',mismatch:'Native results disagree'}[state]
}
$('import').onclick=()=>$('setup').showModal()
$('dismiss').onclick=()=>$('setup').close()
$('setup').addEventListener('click',event=>{
 if (event.target!==$('setup')) return
 const r=$('setup').getBoundingClientRect()
 if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)$('setup').close()
})

const presets = ['Standard', 'Byte order', 'Oversized', 'Short field', 'Max value']
const frames = presets.map((_, i) => NATIVE_TRACES[i * 16].frame)
let big = false
let selected = -1
const hex = (value, width = 2) => value.toString(16).toUpperCase().padStart(width, '0')
const decimal = value => value.toLocaleString('en-US')
const field = i => i === 0 ? 'Tag' : i < 3 ? 'Length' : 'Payload'

function selectStep(index) {
  selected = index
  render()
}
for (let i = 0; i < 7; i++) {
  const button = element('button')
  button.append(element('strong'), element('small', '', '+' + i), element('span', 'sr'))
  button.onclick = () => selectStep(i === 0 ? 0 : i < 3 ? 1 : 2)
  $('cells').append(button)
}
presets.forEach((name, i) => {
  const button = element('button', '', name)
  button.onclick = () => {
    $('packet').value = frames[i].map(byte => hex(byte)).join(' ')
    $('avail').value = 7
    big = i === 1
    selectStep(-1)
  }
  $('presets').append(button)
})
for (let i = 0; i < 4; i++) {
  const button = element('button', 'call')
  button.append(element('span'), element('span'), element('span'))
  button.onclick = () => selectStep(i)
  $('calls').append(button)
}
$('packet').oninput = $('avail').oninput = () => selectStep(-1)
$('little').onclick = () => { big = false; selectStep(-1) }
$('big').onclick = () => { big = true; selectStep(-1) }

function render() {
  const frame = parseHex($('packet').value)
  const n = Number($('avail').value)
  $('size').textContent = n + ' / 7'
  $('avail').setAttribute('aria-valuetext', n + ' available bytes out of seven')
  $('little').setAttribute('aria-pressed', !big)
  $('big').setAttribute('aria-pressed', big)
  $('packet').setAttribute('aria-invalid', !frame)
  $('problem').hidden = !!frame
  $('details').hidden = !frame
  const preset = frames.findIndex(f => frame && String(f) === String(frame))
  ;[...$('presets').children].forEach((button, i) => button.setAttribute('aria-pressed', i === preset))
  const result = frame ? decode(frame, n, big) : null
  const steps = result?.steps || []
  const index = selected < 0 ? steps.length - 1 : Math.min(selected, steps.length - 1)
  const focus = steps[index]
  ;[...$('cells').children].forEach((button, i) => {
    const text = frame ? hex(frame[i]) : '–'
    button.disabled = !frame
    button.classList.toggle('cut', i >= n)
    button.classList.toggle('lit', !!focus && (index === 3 ? i < 3 + steps[2].value && i >= 3
      : i >= focus.at && i < (focus.value === null ? [1, 3, 7][index] : focus.next)))
    button.firstChild.textContent = text
    button.lastChild.textContent = ' ' + field(i) + ' at offset ' + i + (i < n ? '' : ', unavailable')
  })
  if (!result) {
    $('evidence').dataset.state = 'custom'
    $('evidence').textContent = 'Waiting for seven bytes'
    return
  }
  const reference = NATIVE_TRACES.find(r => r.big === big && r.n === n && String(r.frame) === String(frame))
  evidence(result, reference)
  $('offset').textContent = 'Packet cursor ' + steps[Math.min(steps.length - 1, 2)].next
  ;[...$('calls').children].forEach((button, i) => {
    const step = steps[i]
    button.hidden = !step
    if (!step) return
    button.classList.toggle('bad', step.value === null)
    button.setAttribute('aria-pressed', i === index)
    button.children[0].textContent = step.op
    button.children[1].textContent = step.at + ' → ' + step.next
    button.children[2].textContent = step.value === null ? 'None' :
      (i === 2 ? step.value + (step.value === 1 ? ' byte' : ' bytes') : decimal(step.value))
  })
  const width = [1, 2, steps[1]?.value, 4][index]
  const space = index === 3 ? steps[2].value : n - focus.at
  const unit = count => count === 1 ? ' byte' : ' bytes'
  const bad = focus.value === null
  const scope = index === 3 ? 'payload' : 'packet'
  $('output-label').textContent = ['Tag byte', 'Payload length', 'Borrowed slice', 'Decoded integer'][index]
  $('result-tag').textContent = bad ? 'Read rejected' : 'Read succeeded'
  $('value').textContent = bad ? 'None' : index === 2 ? focus.value + unit(focus.value) : decimal(focus.value)
  $('hex').textContent = bad ? 'cursor ' + focus.at + ' → ' + focus.next
    : index === 2 ? frame.slice(3, focus.next).map(b => hex(b)).join(' ') : '0x' + hex(focus.value, 2 * width)
  $('value').closest('section').classList.toggle('bad', bad)
  const success = [
    'The first byte identifies the packet. Reading it moves the packet cursor from 0 to 1.',
    'The next two bytes always use big-endian order. Their value tells the reader how many payload bytes to borrow.',
    'The packet cursor advances by the entire field length. The borrowed slice gets a separate cursor starting at 0.',
    (big ? 'The first byte is most significant.' : 'The last byte is most significant.') +
      ' This read uses a separate cursor inside the payload. Try removing one byte with the slider.'
  ]
  $('reason').textContent = bad ?
    'This call needs ' + decimal(width) + unit(width) + ' and has ' + space + '. The ' + scope +
    ' cursor stays at ' + focus.at + '.' + (index === 3 ? ' The packet cursor already advanced to ' + steps[2].next + '.' : '') :
    success[index]
  $('expression').textContent = [
    'read_u8(frame, &mut cursor)',
    'read_u16_be(frame, &mut cursor)',
    'take_bytes(frame, &mut cursor, len as usize)',
    focus.op + '(payload, &mut offset)'
  ][index]
}
render()
