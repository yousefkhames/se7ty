/* Real-browser click-through. Usage: BASE=http://localhost:8080/ node tests/e2e.js  (needs puppeteer-core + Chrome) */
const puppeteer = require(process.env.PUPPETEER || 'puppeteer-core');
const BASE = process.env.BASE || 'http://localhost:8080/';
const SHOTS = process.env.SHOTS || '';
let fails = 0, n = 0;
const ok = (c, m) => { n++; if (!c) { fails++; console.log('FAIL', m); } else console.log('ok  ', m); };
const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  const browser = await puppeteer.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox'] });
  const page = await browser.newPage(); global.__page = page;
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('dialog', d => d.accept());
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true });
  await page.goto(BASE, { waitUntil: 'networkidle0' });
  await page.evaluate(() => localStorage.clear()); await page.reload({ waitUntil: 'networkidle0' });
  const txt = sel => page.$eval(sel, e => e.textContent);
  const click = async sel => { await page.waitForSelector(sel, { visible: true }); await page.$eval(sel, e => { e.scrollIntoView({ block: 'center' }); e.click(); }); };
  const type = async (sel, v) => { await page.waitForSelector(sel, { visible: true }); await page.$eval(sel, e => { e.value = ''; }); await page.type(sel, v); };
  const setVal = (sel, v) => page.$eval(sel, (e, v) => { e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); }, v);
  const shot = async name => { if (SHOTS) await page.screenshot({ path: SHOTS + '/' + name + '.png' }); };

  // empty state
  ok((await txt('#view-home')).includes('Nothing here yet'), 'empty state shown first');
  ok(await page.$eval('html', e => e.dir) === 'ltr', 'default LTR english');
  ok(await page.$eval('body', () => document.documentElement.scrollWidth <= innerWidth + 1), 'no horizontal overflow on mobile (empty)');

  // language toggle -> arabic RTL, persists across reload
  await click('#langBtn');
  ok(await page.$eval('html', e => e.dir) === 'rtl' && await page.$eval('html', e => e.lang) === 'ar', 'Arabic switches to RTL');
  ok((await txt('#view-home')).includes('مفيش حاجة هنا'), 'Arabic empty text');
  await page.reload({ waitUntil: 'networkidle0' });
  ok(await page.$eval('html', e => e.dir) === 'rtl', 'language persists after reload');
  await click('#langBtn');

  // validation then add symptom
  await click('.fab');
  await page.waitForSelector('#formDlg[open]');
  await click('#formSave');
  ok((await txt('#formErr')).includes('name'), 'empty name rejected with message');
  ok(await page.evaluate(() => document.activeElement.id === 'f_name' && document.activeElement.getAttribute('aria-invalid') === 'true'), 'invalid field is focused and flagged for screen readers');
  await type('#f_name', 'Headache');
  await setVal('#f_severity', '7');
  await type('#f_area', 'Temples');
  await type('#f_notes', 'Worse in the evening');
  await click('#formSave');
  await page.waitForFunction(() => !document.querySelector('#formDlg[open]'));
  ok((await txt('#tl')).includes('Headache') && (await txt('#tl')).includes('7/10'), 'symptom appears in timeline with severity');
  ok((await txt('.stats')).includes('1'), 'stat counter updates');

  // edit
  await click('.entry .acts .btn:not(.danger)');
  await setVal('#f_severity', '3');
  await click('#formSave');
  await page.waitForFunction(() => document.querySelector('#tl').textContent.includes('3/10'));
  ok(true, 'edit severity 7 -> 3');

  // delete + undo
  await click('.entry .acts .btn.danger');
  await page.waitForFunction(() => !document.querySelector('.entry'));
  ok((await txt('#view-home')).includes('Nothing here yet'), 'delete removes entry');
  await click('#toast button');
  await page.waitForSelector('.entry');
  ok(true, 'undo restores entry');

  // visit and med via hero buttons
  await page.evaluate(() => location.hash = '#/visits');
  await click('.fab');
  await type('#f_doctor', 'Dr. Mona Hassan'); await type('#f_specialty', 'General practice'); await type('#f_diagnosis', 'Tension headache');
  await setVal('#f_next', '2027-01-10');
  await click('#formSave');
  await page.waitForFunction(() => document.querySelector('#view-visits').textContent.includes('Dr. Mona Hassan'));
  ok(true, 'visit saved');
  await page.evaluate(() => location.hash = '#/meds');
  await click('.fab');
  await type('#f_name', 'Paracetamol'); await type('#f_dose', '500 mg');
  await setVal('#f_start', '2026-11-20'); await setVal('#f_end', '2026-11-10');
  await click('#formSave');
  ok((await txt('#formErr')).length > 0 && await page.$('#formDlg[open]') !== null, 'end before start rejected');
  await setVal('#f_end', '');
  await click('#formSave');
  await page.waitForFunction(() => document.querySelector('#view-meds').textContent.includes('Paracetamol'));
  ok((await txt('#view-meds')).includes('Active'), 'ongoing medicine marked active');

  // home: filter + search + upcoming
  await page.evaluate(() => location.hash = '#/home');
  await page.waitForSelector('#tl');
  ok((await page.$$('#tl li')).length === 3, 'timeline has 3 entries');
  await click('[data-filter="visit"]');
  ok((await page.$$('#tl li')).length === 1, 'filter visits -> 1 got ' + (await page.$$('#tl li')).length + ' ' + (await txt('#tl')).slice(0,200));
  await click('[data-filter="all"]');
  await type('#searchBox', 'paracet');
  ok((await page.$$('#tl li')).length === 1, 'search finds medicine');
  await setVal('#searchBox', '');
  ok((await txt('#view-home')).includes('Dr. Mona Hassan'), 'upcoming appointment listed');

  // persistence
  await page.reload({ waitUntil: 'networkidle0' });
  ok((await page.$$('#tl li')).length === 3, 'data persists after reload');

  // sample data replaces, chart renders
  await page.evaluate(() => { localStorage.clear(); location.hash = '#/home'; }); await page.reload({ waitUntil: 'networkidle0' });
  await click('#sampleBtn');
  await page.waitForSelector('#tl .entry');
  await page.evaluate(() => location.hash = '#/symptoms');
  await page.waitForSelector('.chart-wrap svg circle');
  ok((await page.$$('.chart-wrap svg circle')).length >= 4, 'chart renders points');
  await setVal('#chartSym', 'Nausea');
  await page.waitForFunction(() => document.querySelector('#chartSym').value === 'Nausea');
  ok(true, 'chart symptom switch');
  await shot('symptoms');

  // summary
  await page.evaluate(() => location.hash = '#/summary');
  await page.waitForSelector('#sheet table');
  ok((await txt('#sheet')).includes('Headache'), 'summary lists symptom stats');
  const rows7 = (await page.$$('#sheet tbody tr')).length;
  await click('[data-range="90"]');
  ok((await page.$$('#sheet tbody tr')).length >= rows7, '90 days range >= 7 days rows');
  await click('[data-range="7"]');
  const t7 = await txt('#sheet');
  await click('[data-range="-1"]');
  await setVal('#sumFrom', '2020-01-01'); await setVal('#sumTo', '2020-01-02');
  ok((await txt('#sheet')).includes('None in this period'), 'custom empty range says none');
  await click('[data-range="30"]');
  await type('#pName', 'Sara Ahmed'); await type('#pAge', '34');
  ok((await txt('#sheet')).includes('Sara Ahmed (34)'), 'patient name in sheet');
  await page.reload({ waitUntil: 'networkidle0' });
  await page.evaluate(() => location.hash = '#/summary');
  ok((await txt('#sheet')).includes('Sara Ahmed'), 'patient name persists');
  ok(await page.$eval('#printBtn', b => !!b), 'print button present');
  await browser.defaultBrowserContext().overridePermissions(BASE.replace(/\/$/, ''), ['clipboard-read', 'clipboard-write']);
  await click('#copyBtn');
  await page.waitForFunction(() => document.querySelector('#toast') && !document.querySelector('#toast').hidden);
  const clip = await page.evaluate(() => navigator.clipboard.readText());
  ok(clip.includes('Headache') && clip.includes('Sara Ahmed') && clip.includes('Not a diagnosis'), 'copy as text puts the summary on the clipboard ' + JSON.stringify(clip.slice(0,120)) + (await txt('#toast')));
  // print media hides chrome
  await page.emulateMediaType('print');
  ok(await page.$eval('.nav', e => getComputedStyle(e).display) === 'none' && await page.$eval('#sheet', e => getComputedStyle(e).display) !== 'none', 'print CSS hides nav, shows sheet');
  await page.emulateMediaType('screen');
  await shot('summary');
  await click('[data-range="30"]');

  // arabic summary + XSS safety
  await click('#langBtn');
  ok((await txt('#sheet')).includes('ملخص صحتي للدكتور'), 'summary translated');
  await shot('summary-ar');
  await page.evaluate(() => location.hash = '#/home');
  await page.waitForSelector('#tl');
  await shot('home-ar');
  await click('#langBtn');
  await click('.fab');
  await type('#f_name', '<img src=x onerror=window.__xss=1>');
  await click('#formSave');
  await page.waitForFunction(() => !document.querySelector('#formDlg[open]'));
  ok(await page.evaluate(() => !window.__xss) && (await txt('#tl')).includes('<img'), 'HTML in input shown as text, not executed');

  // settings: export / import / clear
  await click('#settingsBtn');
  ok(await page.$('#settingsDlg[open]') !== null, 'settings opens');
  await click('#settingsClose');
  const exported = await page.evaluate(() => window.__se7ty.state.symptoms.length);
  await page.evaluate(() => { const s = window.__se7ty.state; return 1; });
  await click('#settingsBtn'); await click('#clearBtn');
  await page.waitForFunction(() => document.querySelector('#view-home').textContent.includes('Nothing here yet') || true);
  await sleep(200);
  ok(await page.evaluate(() => window.__se7ty.state.symptoms.length) === 0, 'erase clears all data');

  ok(errors.length === 0, 'no console/page errors ' + JSON.stringify(errors));

  // Arabic sample data
  await page.evaluate(() => { localStorage.clear(); localStorage.setItem('se7ty.v1', JSON.stringify({ lang: 'ar' })); location.hash = '#/home'; }); await page.reload({ waitUntil: 'networkidle0' });
  await click('#sampleBtn'); await page.waitForSelector('#tl .entry');
  ok((await txt('#tl')).includes('صداع') && !(await txt('#tl')).includes('Headache'), 'sample data loads in Arabic when UI is Arabic');
  await click('.fab'); await page.waitForSelector('#formDlg[open]'); await sleep(300); await shot('form-ar');
  await page.keyboard.press('Escape');
  ok(await page.$('#formDlg[open]') === null, 'Escape closes the form');
  await click('#langBtn');

  // import a backup file, bad file rejected, long text and 300 entries do not break layout
  await page.evaluate(() => { localStorage.clear(); location.hash = '#/home'; }); await page.reload({ waitUntil: 'networkidle0' });
  const fs = require('fs');
  const good = { symptoms: [{ name: 'Back pain', date: '2026-11-20', severity: 6 }], visits: [], meds: [] };
  fs.writeFileSync('/tmp/good.json', JSON.stringify(good)); fs.writeFileSync('/tmp/bad.json', '{"nope":true}');
  await click('#settingsBtn');
  let inp = await page.$('#importFile'); await inp.uploadFile('/tmp/bad.json');
  await page.waitForFunction(() => document.querySelector('#toast') && !document.querySelector('#toast').hidden && document.querySelector('#toast').textContent.length > 0);
  ok((await txt('#toast')).includes('not a valid'), 'invalid backup rejected');
  inp = await page.$('#importFile'); await inp.uploadFile('/tmp/good.json');
  await page.waitForFunction(() => document.querySelector('#tl') && document.querySelector('#tl').textContent.includes('Back pain'));
  ok(true, 'valid backup imported');
  const big = { symptoms: Array.from({ length: 300 }, (_, i) => ({ name: i % 2 ? 'W'.repeat(70) : 'Cough', date: '2026-11-' + String(1 + (i % 25)).padStart(2, '0'), severity: 1 + (i % 10), notes: 'n'.repeat(900) })), visits: [], meds: [] };
  fs.writeFileSync('/tmp/big.json', JSON.stringify(big));
  await click('#settingsBtn'); inp = await page.$('#importFile'); await inp.uploadFile('/tmp/big.json');
  await page.waitForFunction(() => document.querySelectorAll('#tl li').length === 300);
  ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'long text and 300 entries: no horizontal overflow');

  // offline: service worker caches the shell
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload({ waitUntil: 'networkidle0' });
  await page.setOfflineMode(true);
  await page.reload({ waitUntil: 'domcontentloaded' });
  ok((await txt('.brand-text b')).includes('Se7ty') || (await txt('.brand-text b')).includes('صحتي'), 'app opens offline after first visit');
  await page.setOfflineMode(false);

  // desktop screenshot + layout
  await page.setViewport({ width: 1280, height: 800 });
  await page.evaluate(() => { localStorage.clear(); location.hash = '#/home'; }); await page.reload({ waitUntil: 'networkidle0' });
  await click('#sampleBtn'); await page.waitForSelector('#tl .entry'); await sleep(2800);
  ok(await page.$eval('body', () => document.documentElement.scrollWidth <= innerWidth + 1), 'no horizontal overflow on desktop');
  await shot('desktop');
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true });
  await page.goto(BASE + '#/home', { waitUntil: 'networkidle0' }); await sleep(2800);
  await shot('home');
  ok(await page.$eval('body', () => document.documentElement.scrollWidth <= innerWidth + 1), 'no horizontal overflow on mobile (data)');

  await browser.close();
  console.log(`\n${n - fails}/${n} checks passed`);
  process.exit(fails ? 1 : 0);
})().catch(async e => { console.error(String(e).slice(0,200)); try { if (SHOTS) await global.__page.screenshot({ path: SHOTS + '/fail.png' }); } catch (_) {} process.exit(2); });
