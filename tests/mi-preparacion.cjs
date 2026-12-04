const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const { chromium } = require('playwright');

const origin = 'http://127.0.0.1:8086';
const layouts = [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
];

async function openPanel(browser, viewport) {
  const page = await browser.newPage({ viewport, serviceWorkers: 'block' });
  await page.route('**/*', route => {
    if (new URL(route.request().url()).origin === origin) return route.continue();
    return route.fulfill({ json: [] });
  });
  await page.goto(origin + '/#convocatorias');
  const menu = page.locator(viewport.width < 560 ? '.rumbo-section-nav' : '.sidebar');
  await menu.getByRole('link', { name: 'Mi preparación', exact: true }).click();
  await page.locator('#prep-summary').waitFor();
  assert.equal(await page.locator('#prep-register').getAttribute('open'),null);
  assert.equal(await page.locator('#prep-transfer').getAttribute('open'),null);
  assert.equal(await page.locator('#prep-summary').evaluate(e=>getComputedStyle(e).display),'grid');
  assert.equal(await page.locator('#prep-summary article').first().locator('.prep-metrics strong').first().innerText(),'—');
  assert.equal(await page.locator('#prep-summary .prep-segments').count(),0);
  await page.locator('#prep-new').click();
  await page.locator('#prep-form').waitFor();
  assert.equal(await page.locator('#prep-summary article').count(), 5);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  return page;
}

async function exportExample(browser, viewport) {
  const page = await openPanel(browser, viewport);
  const form = page.locator('#prep-form');
  const total = page.locator('#prep-total');
  await form.locator('[name=exam]').nth(2).check();
  await form.locator('[name=exam]').nth(4).check();
  for (const [level, date] of [['2', '2025-11-30'], ['4', '2025-12-01']]) {
    await form.locator('[name=unit]').fill('Archivo de prueba');
    await form.locator('[name=level]').selectOption(level);
    await form.locator('[name=date]').fill(date);
    await form.getByRole('button').click();
  }
  await page.locator('#prep-summary article').nth(4).getByRole('button',{name:'Definir total'}).click();
  assert.equal(await total.locator('select').inputValue(),'4');
  await total.locator('input').fill('4');
  await total.getByRole('button').click();
  await page.reload();
  await checkExample(page);
  await page.locator('#prep-transfer summary').click();
  const downloading = page.waitForEvent('download');
  await page.locator('#prep-export').click();
  const download = await downloading;
  assert.equal(download.suggestedFilename(), 'rumbo-preparacion.json');
  const json = await fs.readFile(await download.path(), 'utf8');
  assert.deepEqual(JSON.parse(json).totals, { 4: 4 });
  await page.context().close();
  return json;
}

async function checkExample(page) {
  const cards = page.locator('#prep-summary article');
  assert.match(await cards.nth(4).innerText(), /Consolidado: 25 % · Estudiado: 25 %/);
  assert.equal(await cards.nth(4).locator('.prep-segments span').count(),2);
  assert.match(await cards.nth(2).innerText(), /Sin porcentaje/);
  assert.equal(await page.locator('#prep-history article').count(), 2);
}

async function restoreExample(browser, viewport, json) {
  const page = await openPanel(browser, viewport);
  await page.locator('#prep-transfer summary').click();
  await page.locator('#prep-json').fill(json);
  page.once('dialog', dialog => dialog.dismiss());
  await page.locator('#prep-import').click();
  assert.equal(await page.locator('#prep-history article').count(), 0);
  for (let attempt = 0; attempt < 2; attempt++) {
    page.once('dialog', dialog => dialog.accept());
    await page.locator('#prep-import').click();
    await checkExample(page);
  }
  await page.locator('#prep-json').fill('{"units":[{}]}');
  await page.locator('#prep-import').click();
  assert.match(await page.locator('#prep-status').innerText(), /inválido/);
  await page.reload();
  await checkExample(page);
  await page.context().close();
}

(async () => {
  const path = process.env.CHROMIUM_PATH;
  const browser = await chromium.launch({
    executablePath: path === 'bundled' ? undefined : path || '/usr/bin/chromium',
    args: ['--no-sandbox'],
  });
  try {
    for (const [index, viewport] of layouts.entries()) {
      const json = await exportExample(browser, viewport);
      await restoreExample(browser, layouts[1 - index], json);
      console.log('PASS Mi preparación: exportación y restauración desde ' + viewport.width + ' px.');
    }
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
