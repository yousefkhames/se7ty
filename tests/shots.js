/* Generates README screenshots from clean sample data. BASE=... PUPPETEER=... node tests/shots.js */
const puppeteer = require(process.env.PUPPETEER || 'puppeteer-core');
const BASE = process.env.BASE || 'http://localhost:8741/';
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const b = await puppeteer.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox'] });
  const p = await b.newPage();
  async function setup(lang, w, h, hash) {
    await p.setViewport({ width: w, height: h, deviceScaleFactor: 2, isMobile: w < 600 });
    await p.goto(BASE, { waitUntil: 'networkidle0' });
    await p.evaluate(l => { localStorage.clear(); localStorage.setItem('se7ty.v1', JSON.stringify({ lang: l })); location.hash = '#/home'; }, lang);
    await p.reload({ waitUntil: 'networkidle0' });
    await p.$eval('#sampleBtn', e => e.click());
    await p.waitForSelector('#tl .entry');
    await p.evaluate(h2 => { location.hash = h2; document.getElementById('toast').hidden = true; }, hash);
    await sleep(2900);
    await p.evaluate(() => { document.getElementById('toast').hidden = true; });
  }
  await setup('en', 390, 844, '#/home'); await p.screenshot({ path: 'docs/home-en.png' });
  await setup('en', 390, 844, '#/symptoms'); await p.screenshot({ path: 'docs/symptoms-en.png' });
  await setup('en', 390, 844, '#/summary'); await p.evaluate(() => window.scrollTo(0, 560)); await sleep(200); await p.screenshot({ path: 'docs/summary-en.png' });
  await setup('ar', 390, 844, '#/home'); await p.screenshot({ path: 'docs/home-ar.png' });
  await setup('ar', 390, 844, '#/summary'); await p.evaluate(() => window.scrollTo(0, 560)); await sleep(200); await p.screenshot({ path: 'docs/summary-ar.png' });
  await setup('en', 1280, 800, '#/home'); await p.screenshot({ path: 'docs/desktop.png' });
  await b.close();
})();
