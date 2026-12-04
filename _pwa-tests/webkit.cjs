'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const http = require('node:http');
const path = require('node:path');
const { webkit, devices } = require(process.env.PLAYWRIGHT_MODULE || 'playwright-core');

const root = path.resolve(__dirname, '..');
const mime = { '.html':'text/html; charset=utf-8', '.js':'text/javascript', '.css':'text/css',
  '.webmanifest':'application/manifest+json', '.webp':'image/webp', '.avif':'image/avif' };

async function run() {
  let cut = false;
  const server = http.createServer(async (req, res) => {
    if (cut) return req.socket.destroy();
    try {
      const url = new URL(req.url,'http://127.0.0.1');
      let file = path.resolve(root, '.' + url.pathname);
      if (file !== root && !file.startsWith(root + path.sep)) throw Error('missing');
      if (url.pathname.endsWith('/')) file = path.join(file,'index.html');
      const data = await fs.readFile(file);
      res.writeHead(200, {
        'Content-Type':mime[path.extname(file)] || 'application/octet-stream',
        'Cache-Control':'no-store'
      }).end(req.method === 'HEAD' ? undefined : data);
    } catch { res.writeHead(404).end(); }
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;
  let browser;
  try {
    browser = await webkit.launch();
    const context = await browser.newContext(devices['iPhone 14']);
    await context.route('**/*', route => new URL(route.request().url()).origin === origin
      ? route.continue() : route.abort());
    const page = await context.newPage();
    await page.goto(origin+'/');
    await page.waitForFunction(()=>!!navigator.serviceWorker.controller);
    assert.equal(await page.locator('link[rel="apple-touch-icon"]').getAttribute('sizes'), '180x180');
    cut = true; // Abrupt loss of the server transport; retain WebKit navigation events.
    for (const [lang, segment] of [['fr',''],['en','en/'],['ar','ar/']]) {
      await page.goto(`${origin}/${segment}?offline-fixture=1#extrait`, {waitUntil:'domcontentloaded'});
      assert.equal(await page.locator('html').getAttribute('lang'),lang);
      assert.equal(await page.locator('#extrait').count(),1);
      await page.locator(`footer a[href="/pwa/install-${lang}.html"]`).click();
      assert.equal(await page.locator('h1').count(),1);
      await page.goto(`${origin}/${segment}manifeste/`, {waitUntil:'domcontentloaded'});
      assert.equal(await page.locator('html').getAttribute('lang'),lang);
    }
    await page.goto(origin+'/ar/outside-reading-collection');
    assert.equal(await page.locator('html').getAttribute('dir'),'rtl');
    assert.match(await page.locator('h1').innerText(),/غير متصل/);
    console.log(`PASS WebKit ${browser.version()}, iPhone emulation: offline reading in all three languages, Apple touch icon and RTL fallback`);
    await context.close();
  } finally {
    if (browser) await browser.close();
    await new Promise(resolve=>server.close(resolve));
  }
}
run().catch(error=>{ console.error(error); process.exitCode = 1; });
