const { chromium } = require('playwright-core')
const path = require('node:path')
const fs = require('node:fs')
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
async function main() {
  for (let attempt = 0; attempt < 16; attempt++) {
    try {
      if ((await fetch('http://127.0.0.1:9237/json/version')).ok) break
    } catch {
      await sleep(1000)
    }
  }
  const browser = await chromium.connectOverCDP('http://127.0.0.1:9237', { timeout: 30000 })
  const win = browser
    .contexts()
    .flatMap((c) => c.pages())
    .find((page) => new URL(page.url()).hostname === 'tauri.localhost')
  if (!win) throw Error('App webview missing')
  win.setDefaultTimeout(12000)
  if (await win.locator('.guide-close').isVisible()) await win.locator('.guide-close').click()
  await win.locator('.ws-quick button').first().click()
  const dialog = win.locator('dialog[open]')
  await dialog.locator('.ws-options').first().locator('button').nth(1).click()
  await dialog.getByText('PowerShell', { exact: true }).click()
  const project = path.join(process.env.RUNNER_TEMP, 'Example Project')
  await dialog.locator('input[list]').fill(project)
  await dialog.locator('button[type=submit]').click()
  const term = win.locator('.xterm-helper-textarea').first()
  await term.waitFor({ state: 'attached' })
  await sleep(2700)
  await term.focus()
  const tools = __dirname
  const command =
    "$env:Path='" + path.join(tools, 'node_modules', '.bin') + ';' + path.dirname(process.execPath) + ";'+$env:Path"
  for (const line of [command, 'pnpm dev']) {
    await win.keyboard.type(line, { delay: 5 })
    await win.keyboard.press('Enter')
    await sleep(500)
  }
  const proof = path.join(project, 'verified.txt')
  for (let i = 0; i < 60 && !fs.existsSync(proof); i++) await sleep(1000)
  if (!fs.existsSync(proof)) {
    console.log((await win.locator('.xterm-rows').first().innerText()).slice(-1350))
    throw Error('No pnpm proof')
  }
  console.log('PASS: pnpm dev executed the fixture and read the junction', fs.readFileSync(proof, 'utf8'))
  await browser.close()
}
main().then(
  () => process.exit(0),
  (e) => {
    console.error(e)
    process.exit(1)
  },
)
