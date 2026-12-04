'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const http = require('node:http');
const path = require('node:path');
const { chromium, devices } = require(process.env.PLAYWRIGHT_MODULE || 'playwright-core');

const root = path.resolve(__dirname, '..');
const mime = {
  '.html':'text/html; charset=utf-8', '.js':'text/javascript', '.css':'text/css',
  '.webmanifest':'application/manifest+json', '.png':'image/png', '.svg':'image/svg+xml',
  '.pdf':'application/pdf', '.mp4':'video/mp4', '.webp':'image/webp', '.avif':'image/avif'
};

async function run() {
  const requests = [];
  let workerVersion = 1;
  let server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    requests.push({path:url.pathname, method:req.method, range:req.headers.range});
    try {
      if (!/^\/[A-Za-z0-9._/-]*$/.test(url.pathname)) throw Error('missing');
      let file = path.resolve(root, '.' + url.pathname);
      if (!file.startsWith(root + path.sep) && file !== root) throw Error('missing');
      if ((await fs.stat(file)).isDirectory()) {
        if (!url.pathname.endsWith('/')) {
          res.writeHead(301, {Location:url.pathname + '/' + url.search}).end();
          return;
        }
        file = path.join(file, 'index.html');
      }
      let data = await fs.readFile(file);
      if (url.pathname === '/sw.js' && workerVersion !== 1) {
        data = Buffer.from(data.toString().replace('2026-12-04-v1', '2026-12-04-v2'));
      }
      if (req.headers.range === 'bytes=0-31' && url.pathname.endsWith('.mp4')) {
        res.writeHead(206, {'Content-Type':mime['.mp4'], 'Content-Range':`bytes 0-31/${data.length}`, 'Content-Length':32}).end(data.subarray(0,32));
        return;
      }
      res.writeHead(200, {
        'Content-Type':mime[path.extname(file)] || 'application/octet-stream',
        'Cache-Control':'no-store'
      }).end(req.method === 'HEAD' ? undefined : data);
    } catch { res.writeHead(404, {'Content-Type':'text/plain'}).end('Original 404'); }
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;
  let browser;
  try {
    browser = await chromium.launch({
      executablePath: process.env.CHROME_EXECUTABLE || undefined,
      args: ['--disable-background-networking', '--disable-quic', '--no-sandbox',
        '--proxy-server=http://127.0.0.1:1', '--proxy-bypass-list=127.0.0.1;localhost;[::1]',
        '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1, EXCLUDE localhost']
    });
    const newContext = async (options={}) => {
      const c = await browser.newContext(options);
      const thirdParty = [];
      await c.route('**/*', (route) => {
        const url = new URL(route.request().url());
        if (url.origin === origin) return route.continue();
        thirdParty.push(url.hostname);
        return route.abort();
      });
      return {c, thirdParty};
    };
    const {c, thirdParty} = await newContext();
    const page = await c.newPage();
    const visit = (target, url) => target.goto(origin+url, {waitUntil:'domcontentloaded'});
    await visit(page, '/');
    await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    assert.equal(await page.locator('#extrait').count(), 1);
    assert.equal(await page.locator('footer a[href="/pwa/install-fr.html"]').count(), 1);
    assert.equal(await page.evaluate(() => localStorage.getItem('hn-analytics-consent-v1')), null);
    assert.ok(!thirdParty.includes('static.cloudflareinsights.com'));
    const cdp = await c.newCDPSession(page);
    const manifest = await cdp.send('Page.getAppManifest');
    assert.equal(manifest.errors.length, 0, JSON.stringify(manifest.errors));
    assert.equal(JSON.parse(manifest.data).display, 'standalone');
    try {
      const status = await cdp.send('Page.getInstallabilityErrors');
      assert.deepEqual(status.installabilityErrors, [], JSON.stringify(status.installabilityErrors));
      console.log('PASS Chromium installability audit');
    } catch (e) {
      if (!/wasn.t found|not supported/.test(String(e))) throw e;
      console.log('NOT RUN Chromium installability audit: CDP command unavailable');
    }
    const icons = await page.evaluate(async () => {
      const manifest = await fetch('/manifest.webmanifest').then(r=>r.json());
      return Promise.all([...manifest.icons.map(i=>i.src),document.querySelector('[rel="apple-touch-icon"]').getAttribute('href')].map(async url => {
        const img = await createImageBitmap(await fetch(url).then(r=>r.blob()));
        return [img.width,img.height];
      }));
    });
    assert.deepEqual(icons, [[192,192],[512,512],[512,512],[180,180]]);
    console.log('PASS parsed manifest and four rendered icon sizes');
    const keys = () => page.evaluate(async () => (await (await caches.open((await caches.keys()).find(k=>k.startsWith('eclipse-ame-reading-')))).keys()).map(r=>new URL(r.url).pathname).sort());
    const originalKeys = await keys();
    assert.equal(originalKeys.length, 33);
    assert.ok(!originalKeys.some(p=>/\.(pdf|mp4|ics)$/.test(p)));
    const real404 = await visit(page, '/en/unlisted-reading-route');
    assert.equal(real404.status(), 404);
    await visit(page, '/');
    const media = await page.evaluate(async () => {
      const r = await fetch('/assets/bande-annonce.mp4', {headers:{Range:'bytes=0-31'}});
      const pdf = await fetch('/citations.pdf', {method:'HEAD'});
      return [r.status,(await r.arrayBuffer()).byteLength,pdf.status];
    });
    assert.deepEqual(media,[206,32,200]);
    assert.ok(requests.some(r=>r.range === 'bytes=0-31'));
    const enTab = await c.newPage();
    await visit(enTab, '/en/');
    await page.locator('#analytics-yes').click();
    await page.waitForFunction(() => !!document.querySelector('script[src*="cloudflareinsights"]'));
    assert.equal(await page.evaluate(() => localStorage.getItem('hn-analytics-consent-v1')), 'yes');
    await enTab.reload({waitUntil:'domcontentloaded'});
    await enTab.waitForFunction(() => !!document.querySelector('script[src*="cloudflareinsights"]'));
    assert.ok(thirdParty.includes('static.cloudflareinsights.com')); // blocked locally
    const revoked = page.waitForNavigation({waitUntil:'domcontentloaded'});
    await enTab.locator('#analytics-no').click();
    await revoked;
    assert.equal(await page.evaluate(() => localStorage.getItem('hn-analytics-consent-v1')), 'no');
    assert.equal(await page.locator('script[src*="cloudflareinsights"]').count(),0);
    await enTab.close();
    assert.deepEqual(await keys(), originalKeys);
    console.log('PASS consent, cross-tab revocation, online 404, PDF and video range passthrough');

    await c.setOffline(true);
    for (const [locale, home, intro, edition] of [
      ['fr','/','/manifeste/','/editions/fr/'],
      ['en','/en/','/en/manifeste/','/en/editions/ar/'],
      ['ar','/ar/','/ar/manifeste/','/ar/editions/ar/']
    ]) {
      const response = await visit(page, home);
      assert.equal(response.fromServiceWorker(), true);
      assert.equal(await page.locator('html').getAttribute('lang'), locale);
      if (locale==='ar') assert.equal(await page.locator('html').getAttribute('dir'), 'rtl');
      await page.locator('#read-prologue').click();
      assert.equal(new URL(page.url()).hash,'#extrait');
      assert.equal(await page.locator('#extrait').count(),1);
      await page.locator(`footer a[href="/pwa/install-${locale}.html"]`).click();
      assert.equal(await page.locator('h1').count(),1);
      for (const route of [intro, edition]) {
        const r = await visit(page, route);
        assert.equal(r.fromServiceWorker(),true);
        assert.equal(await page.locator('html').getAttribute('lang'),locale);
      }
    }
    await visit(page, '/en/index.html?fixture=1#extrait');
    assert.equal(await page.locator('#extrait').count(),1);
    assert.equal(await page.evaluate(async () => {
      const res = await fetch('/assets/couverture.webp');
      return res.ok && res.headers.get('content-type')==='image/webp';
    }),true);
    for (const [lang, fail] of [['fr','/fixture-miss'],['en','/en/fixture-miss'],['ar','/ar/fixture-miss']]) {
      await visit(page,fail);
      assert.equal(await page.locator('html').getAttribute('lang'),lang);
      assert.equal(await page.locator('h1').count(),1);
    }
    assert.equal(await page.evaluate(() => fetch('/citations.pdf').then(()=>false,()=>true)),true);
    assert.equal(await page.evaluate(() => fetch('/assets/bande-annonce.mp4',{headers:{Range:'bytes=0-31'}}).then(()=>false,()=>true)),true);
    assert.deepEqual(await keys(),originalKeys);
    console.log('PASS offline reading, deep links, RTL, localized fallback; no runtime cache writes');
    await c.setOffline(false);
    await visit(page, '/ar/');
    await page.evaluate(()=>caches.open('unrelated-fixture'));
    workerVersion = 2;
    await page.evaluate(async ()=>{
      const r = await navigator.serviceWorker.getRegistration();
      await r.update();
    });
    await page.waitForFunction(async () => !!(await navigator.serviceWorker.getRegistration())?.waiting);
    assert.ok((await page.evaluate(()=>caches.keys())).includes('eclipse-ame-reading-2026-12-04-v1'));
    const replacement = await c.newPage();
    await page.close();
    await visit(replacement,'/ar/');
    await replacement.waitForFunction(async () => {
      const keys = await caches.keys();
      return !!navigator.serviceWorker.controller && keys.includes('unrelated-fixture') &&
        keys.includes('eclipse-ame-reading-2026-12-04-v2') && !keys.includes('eclipse-ame-reading-2026-12-04-v1');
    });
    await c.close();
    console.log('PASS worker update retains unrelated caches and removes only old edition');
    workerVersion = 1;
    const {c: mobile} = await newContext(devices['Pixel 7']);
    const phone = await mobile.newPage();
    await visit(phone,'/ar/');
    await phone.waitForFunction(() => !!navigator.serviceWorker.controller);
    await mobile.setOffline(true);
    await visit(phone,'/ar/manifeste/');
    assert.equal(await phone.locator('html').getAttribute('dir'),'rtl');
    await mobile.close();
    console.log('PASS Android-shaped mobile Chromium reading offline (emulation)');
  } finally {
    if (browser) await browser.close();
    await new Promise(resolve=>server.close(resolve));
  }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
