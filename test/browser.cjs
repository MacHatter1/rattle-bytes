'use strict'
const assert = require('node:assert/strict')
const {test, before, after} = require('node:test')
const {resolve} = require('node:path')
const {pathToFileURL} = require('node:url')
const playwright = require('playwright')
const {AxeBuilder} = require('@axe-core/playwright')
const engine = process.env.BROWSER || 'chromium'
const url = pathToFileURL(resolve(__dirname, '../index.html')).href
let browser

before(async () => {
  const executablePath = engine === 'chromium' ? process.env.CHROMIUM_PATH : undefined
  browser = await playwright[engine].launch({executablePath})
})
after(async () => { await browser?.close() })

async function open(t, width = 1290) {
  const context = await browser.newContext({
    offline: true,
    viewport: {width, height: 899},
    isMobile: width < 700 && engine !== 'firefox',
    hasTouch: width < 700,
    reducedMotion: 'reduce'
  })
  const errors = []
  const page = await context.newPage()
  page.setDefaultTimeout(6000)
  page.on('pageerror', error => errors.push(error.message))
  page.on('requestfailed', request => errors.push(request.url()))
  page.on('request', request => {
    if (/^https?:/.test(request.url())) errors.push(request.url())
  })
  t.after(async () => { await context.close(); assert.deepEqual(errors, []) })
  await page.goto(url)
  await evidence(page, 'matched')
  return page
}

async function evidence(page, state) {
  assert.equal(await page.getAttribute('#evidence', 'data-state'), state)
}

async function layout(page) {
  const clipping = await page.evaluate(() => {
    const root = document.documentElement
    return root.scrollWidth > root.clientWidth ? [root.scrollWidth, root.clientWidth] : []
  })
  assert.deepEqual(clipping, [])
}

async function scan(page) {
  const {violations} = await new AxeBuilder({page}).options({preload:false}).analyze()
  assert.deepEqual(violations.map(v => [v.id, v.nodes[0].target, v.nodes[0].failureSummary]), [])
}

const button = (page, name) => page.getByRole('button', {name, exact: true})

test('offline demo, keyboard import dialog and accessible labels', async t => {
  const page = await open(t)
  await scan(page)
  await button(page, 'Import').press('Enter')
  const dialog = page.getByRole('dialog')
  await dialog.waitFor()
  assert.match(await dialog.innerText(), /@rattle_bytes\/\/:rattle_bytes/)
  await scan(page)
  await page.keyboard.press('Escape')
  assert.equal(await dialog.isVisible(), false)
  assert.equal(await page.evaluate(() => document.activeElement.id), 'import')
})

test('the recorded examples work offline on touch screens and at narrow widths', async t => {
  const page = await open(t, 390)
  for (const width of [320, 390, 540, 768, 825, 960, 1140]) {
    await page.setViewportSize({width, height: 890})
    await layout(page)
    for (const example of await page.locator('#presets button').all()) {
      await example.tap()
      await evidence(page, 'matched')
      await layout(page)
    }
    if (width === 390) {
      await scan(page)
      await button(page, 'Import').tap()
      await layout(page)
      await button(page, 'Close').tap()
    }
  }
})

test('a changed native recording is distinguishable from agreement', async t => {
  const page = await open(t)
  await page.evaluate(() => { for (const row of NATIVE_TRACES) row.tampered = true })
  await page.locator('#presets button').first().click()
  await evidence(page, 'mismatch')
})

test('lost bytes roll back just the failed read', async t => {
  const page = await open(t)
  assert.equal(await page.innerText('#value'), '305,419,896')
  await button(page, 'Big-endian').click()
  assert.equal(await page.innerText('#value'), '2,018,915,346')
  await page.locator('#avail').press('ArrowLeft')
  assert.equal(await page.innerText('#hex'), 'cursor 3 → 3')
  await evidence(page, 'matched')
  await scan(page)
  await button(page, 'Short field').click()
  assert.equal(await page.innerText('#hex'), 'cursor 0 → 0')
  assert.match(await page.textContent('#offset'), /6$/)
  await page.getByRole('button', {name: /Length at offset 1/}).click()
  assert.equal(await page.innerText('#value'), '3')
  await page.fill('#packet', '00000400000002')
  await evidence(page, 'custom')
  assert.equal(await page.innerText('#value'), '33,554,432')
  await page.fill('#packet', 'invalid')
  assert.equal(await page.isVisible('#details'), false)
  assert.equal(await page.isVisible('#problem'), true)
  await button(page, 'Standard').click()
  await evidence(page, 'matched')
})
