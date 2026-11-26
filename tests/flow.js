/* Data-flow test: sample -> export -> wipe -> import round trip, replace-confirm, hostile and impossible-date rows, print. 
   Usage: BASE=http://localhost:8741/ node tests/flow.js  (needs puppeteer-core + Chrome) */
const puppeteer = require(process.env.PUPPETEER || 'puppeteer-core'); const fs = require('fs');
const BASE = process.env.BASE || 'http://localhost:8741/'; let n = 0, fails = 0;
const ok = (c, m) => { n++; if (!c) { fails++; console.log('FAIL', m); } else console.log('ok  ', m); }; const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const b = await puppeteer.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox'] });
  const p = await b.newPage(); await p.setViewport({ width: 390, height: 844 }); const errs = []; p.on('pageerror', e => errs.push(String(e)));
  let confirms = 0, answer = true; p.on('dialog', d => { if (d.type() === 'confirm') { confirms++; answer ? d.accept() : d.dismiss(); } else d.accept(); });
  await p.goto(BASE, { waitUntil: 'networkidle0' }); await p.evaluate(() => localStorage.clear()); await p.reload({ waitUntil: 'networkidle0' });
  const count = () => p.evaluate(() => { const s = JSON.parse(localStorage.getItem('se7ty.v1') || localStorage.getItem(Object.keys(localStorage).find(k => /se7ty/i.test(k) && k !== 'lang') || '') || '{}'); return (s.symptoms || []).length + '/' + (s.visits || []).length + '/' + (s.meds || []).length; });
  await p.click('#sampleBtn'); await sleep(300); const c1 = await count(); ok(/^[1-9]/.test(c1), 'sample loaded ' + c1);
  await p.click('#settingsBtn'); await sleep(200);
  const exp = await p.evaluate(async () => { let blob; const o = URL.createObjectURL; URL.createObjectURL = b => { blob = b; return o.call(URL, b) }; HTMLAnchorElement.prototype.click = function () { }; [...document.querySelectorAll('#settingsDlg button')].find(x => /export|تصدير/i.test(x.textContent)).click(); URL.createObjectURL = o; return await blob.text(); });
  const d = JSON.parse(exp); ok(d.symptoms && d.visits && d.meds, 'export has all three lists');
  fs.writeFileSync('/tmp/se-back.json', exp);
  fs.writeFileSync('/tmp/se-bad.json', JSON.stringify({ symptoms: [{ name: '<img src=x onerror=window.__pwn=1>', date: '2026-02-30', severity: 5 }, { name: '<b>ok</b>', date: '2026-03-01', severity: 99 }] }));
  fs.writeFileSync('/tmp/se-junk.json', '[1,2,3]');
  await p.evaluate(() => { const k = Object.keys(localStorage).find(k => /se7ty/i.test(k)); localStorage.setItem(k, JSON.stringify({ symptoms: [], visits: [], meds: [] })); }); await p.reload({ waitUntil: 'networkidle0' });
  ok(await count() === '0/0/0', 'wiped');
  await p.click('#settingsBtn'); await sleep(150); await (await p.$('#importFile')).uploadFile('/tmp/se-back.json'); await sleep(400);
  ok(await count() === c1, 'import restores the same counts ' + c1); ok(confirms === 0, 'no confirm when nothing to overwrite');
  await p.click('#settingsBtn'); await sleep(150); answer = false; await (await p.$('#importFile')).uploadFile('/tmp/se-bad.json'); await sleep(400);
  ok(confirms === 1 && await count() === c1, 'declining the replace confirm keeps data');
  await p.click('#settingsBtn').catch(() => { }); answer = true; await (await p.$('#importFile')).uploadFile('/tmp/se-bad.json'); await sleep(400);
  ok(await count() === '1/0/0', 'import keeps the valid row, drops the impossible date');
  ok(!(await p.evaluate(() => window.__pwn)), 'imported names are not executed as HTML');
  const sev = await p.evaluate(() => { const k = Object.keys(localStorage).find(k => /se7ty/i.test(k)); return JSON.parse(localStorage.getItem(k)).symptoms[0].severity; }); ok(sev >= 1 && sev <= 10, 'severity clamped to 1-10 (' + sev + ')');
  await (await p.$('#importFile')).uploadFile('/tmp/se-junk.json'); await sleep(300); ok(await count() === '1/0/0', 'junk file leaves data alone');
  ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'no horizontal overflow');
  ok(errs.length === 0, 'no page errors ' + errs.join('|')); console.log(n + ' checks, ' + fails + ' failed'); await b.close(); process.exit(fails ? 1 : 0);
})();
