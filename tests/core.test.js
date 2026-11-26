const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../js/core.js');
const I = require('../js/i18n.js');

const TODAY = '2026-11-26';

test('i18n: ar and en have identical keys and no empty values', () => {
  assert.deepEqual(Object.keys(I.ar).sort(), Object.keys(I.en).sort());
  for (const l of ['ar', 'en']) for (const [k, v] of Object.entries(I[l])) assert.ok(v && v.length, l + '.' + k);
});

test('normSymptom validates name, date, clamps severity', () => {
  assert.equal(C.normSymptom({ name: '  ', date: TODAY }).error, 'name');
  assert.equal(C.normSymptom({ name: 'Cough', date: '2026-13-40' }).error, 'date');
  assert.equal(C.normSymptom({ name: 'Cough', date: 'nope' }).error, 'date');
  const r = C.normSymptom({ name: ' Cough ', date: TODAY, severity: 99 });
  assert.ok(r.ok); assert.equal(r.value.name, 'Cough'); assert.equal(r.value.severity, 10);
  assert.equal(C.normSymptom({ name: 'a', date: TODAY, severity: -4 }).value.severity, 1);
  assert.equal(C.normSymptom({ name: 'a', date: TODAY, severity: 'abc' }).value.severity, 1);
  assert.equal(C.normSymptom({ name: 'a', date: TODAY, time: '25x' }).value.time, '');
});

test('normVisit and normMed validate', () => {
  assert.equal(C.normVisit({ doctor: '', date: TODAY }).error, 'doctor');
  assert.ok(C.normVisit({ doctor: 'Dr A', date: TODAY, next: 'bad' }).ok);
  assert.equal(C.normVisit({ doctor: 'Dr A', date: TODAY, next: 'bad' }).value.next, '');
  assert.equal(C.normMed({ name: 'X', start: '2026-05-02', end: '2026-05-01' }).error, 'range');
  assert.equal(C.normMed({ name: 'X', start: TODAY }).value.end, '');
});

test('upsert and remove', () => {
  const l = [];
  C.upsert(l, { id: '1', a: 1 }); C.upsert(l, { id: '1', a: 2 }); C.upsert(l, { id: '2' });
  assert.equal(l.length, 2); assert.equal(l[0].a, 2);
  C.remove(l, '1'); assert.equal(l.length, 1); C.remove(l, 'zzz'); assert.equal(l.length, 1);
});

test('dates: addDays, daysBetween across month/year/leap', () => {
  assert.equal(C.addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(C.addDays('2028-03-01', -1), '2028-02-29');
  assert.equal(C.daysBetween('2026-11-01', '2026-11-26'), 25);
  assert.equal(C.todayStr(new Date(2026, 0, 5)), '2026-01-05');
});

test('medActive', () => {
  assert.ok(C.medActive({ start: '2026-11-01', end: '' }, TODAY));
  assert.ok(C.medActive({ start: '2026-11-01', end: TODAY }, TODAY));
  assert.ok(!C.medActive({ start: '2026-11-01', end: '2026-11-10' }, TODAY));
  assert.ok(!C.medActive({ start: '2026-12-01', end: '' }, TODAY));
});

test('timeline sorts newest first, filters by type and query', () => {
  const s = C.sampleState(TODAY);
  const all = C.timeline(s);
  assert.equal(all.length, s.symptoms.length + s.visits.length + s.meds.length);
  for (let i = 1; i < all.length; i++) assert.ok(all[i - 1].sort >= all[i].sort);
  assert.ok(C.timeline(s, { types: ['visit'] }).every(e => e.type === 'visit'));
  const q = C.timeline(s, { query: 'ophthalmology' });
  assert.equal(q.length, 1); assert.equal(q[0].type, 'visit');
  assert.equal(C.timeline(s, { query: 'zzzzzz' }).length, 0);
});

test('symptomStats groups case-insensitively with avg/max/count/range', () => {
  const sy = [
    { name: 'Headache', date: '2026-11-01', time: '', severity: 4 },
    { name: 'headache', date: '2026-11-05', time: '', severity: 8 },
    { name: 'Cough', date: '2026-11-03', time: '', severity: 2 }
  ];
  const g = C.symptomStats(sy);
  assert.equal(g.length, 2);
  assert.equal(g[0].count, 2); assert.equal(g[0].avg, 6); assert.equal(g[0].max, 8);
  assert.equal(g[0].first, '2026-11-01'); assert.equal(g[0].last, '2026-11-05');
  assert.equal(C.symptomStats(sy, '2026-11-04', '2026-11-30').length, 1);
});

test('trend detects up, down, flat', () => {
  const mk = a => a.map(n => ({ severity: n }));
  assert.equal(C.trend(mk([2, 2, 6, 7])), 'up');
  assert.equal(C.trend(mk([8, 7, 3, 2])), 'down');
  assert.equal(C.trend(mk([5, 5, 5, 6])), 'flat');
  assert.equal(C.trend(mk([1, 9])), 'flat');
});

test('chartSeries keeps max per day and respects range', () => {
  const sy = [{ name: 'A', date: '2026-11-01', severity: 3 }, { name: 'a', date: '2026-11-01', severity: 7 }, { name: 'A', date: '2026-11-09', severity: 2 }];
  const s = C.chartSeries(sy, 'A', null, null);
  assert.deepEqual(s, [{ date: '2026-11-01', severity: 7 }, { date: '2026-11-09', severity: 2 }]);
  assert.equal(C.chartSeries(sy, 'A', '2026-11-05', '2026-11-30').length, 1);
});

test('summary filters period, lists upcoming, overlaps meds', () => {
  const s = C.sampleState(TODAY);
  const sum = C.summary(s, C.addDays(TODAY, -3), TODAY, TODAY);
  assert.ok(sum.symptomCount > 0 && sum.symptomCount < s.symptoms.length);
  assert.equal(sum.visits.length, 0);
  assert.ok(sum.meds.some(m => m.name === 'Vitamin D3'));
  assert.ok(!sum.meds.some(m => m.name === 'Paracetamol'));
  const full = C.summary(s, C.addDays(TODAY, -30), TODAY, TODAY);
  assert.equal(full.visits.length, 2);
  assert.equal(full.upcoming.length, 1);
});

test('sanitize drops garbage and keeps valid rows', () => {
  const s = C.sanitize({ symptoms: [{ name: 'ok', date: TODAY }, { name: '', date: TODAY }, null, 5], visits: 'x', meds: [{ name: 'm', start: 'bad' }], profile: { name: 'A'.repeat(500) }, lang: 'fr' });
  assert.equal(s.symptoms.length, 1); assert.equal(s.visits.length, 0); assert.equal(s.meds.length, 0);
  assert.equal(s.profile.name.length, 80); assert.equal(s.lang, null);
  assert.equal(C.sanitize(null).symptoms.length, 0);
});

test('export/import round trip and rejects bad files', () => {
  const s = C.sampleState(TODAY);
  const r = C.importJSON(C.exportJSON(s));
  assert.ok(r.ok); assert.equal(r.state.symptoms.length, s.symptoms.length); assert.equal(r.state.meds[0].name, s.meds[0].name);
  assert.equal(C.importJSON('{not json').error, 'parse');
  assert.equal(C.importJSON('{"hello":1}').error, 'shape');
  assert.equal(C.importJSON('[1,2]').error, 'shape');
});

test('load/save with a fake storage, corrupt data falls back to empty', () => {
  const mem = {}; const st = { getItem: k => (k in mem ? mem[k] : null), setItem: (k, v) => { mem[k] = v; } };
  assert.equal(C.load(st).symptoms.length, 0);
  assert.ok(C.save(st, C.sampleState(TODAY)));
  assert.ok(C.load(st).symptoms.length > 5);
  mem[C.STORE_KEY] = '{{{'; assert.equal(C.load(st).symptoms.length, 0);
  assert.equal(C.save({ setItem() { throw new Error('quota'); } }, {}), false);
});

test('summaryText contains sections in both languages', () => {
  const sum = C.summary(C.sampleState(TODAY), C.addDays(TODAY, -30), TODAY, TODAY);
  for (const l of ['en', 'ar']) {
    const txt = C.summaryText(sum, I[l], d => d);
    assert.ok(txt.includes('Headache')); assert.ok(txt.includes(I[l].disclaimer)); assert.ok(txt.includes(I[l].meds.toUpperCase()));
  }
});

test('sample data is valid and clean', () => {
  const s = C.sampleState(TODAY);
  assert.equal(C.sanitize(s).symptoms.length, s.symptoms.length);
  assert.ok(!JSON.stringify(s).match(/lorem|asdf|xxx/i));
});

test('Arabic sample data translates every free-text field and stays valid', () => {
  const a = C.sampleState(TODAY, 'ar'), e = C.sampleState(TODAY, 'en');
  assert.equal(a.symptoms.length, e.symptoms.length);
  const latin = /[A-Za-z]{3,}/;
  for (const x of a.symptoms) for (const k of ['name', 'area', 'trigger', 'notes']) assert.ok(!latin.test(x[k]), k + ': ' + x[k]);
  for (const x of a.visits) for (const k of ['doctor', 'specialty', 'reason', 'diagnosis', 'advice']) assert.ok(!latin.test(x[k]), k + ': ' + x[k]);
  for (const x of a.meds) for (const k of ['name', 'dose', 'freq', 'reason', 'notes']) assert.ok(!latin.test(x[k]), k + ': ' + x[k]);
  assert.equal(C.sanitize(a).symptoms.length, a.symptoms.length);
});

test('impossible calendar dates are rejected (V8 Date.parse accepts 2026-02-30)', () => {
  const C = require('../js/core.js');
  assert.equal(C.normSymptom({ name: 'x', date: '2026-02-30', severity: 3 }).ok, false);
  assert.equal(C.normSymptom({ name: 'x', date: '2026-04-31', severity: 3 }).ok, false);
  assert.equal(C.normSymptom({ name: 'x', date: '2024-02-29', severity: 3 }).ok, true);
  const imp = C.importJSON(JSON.stringify({ symptoms: [{ name: 'a', date: '2026-02-31', severity: 4 }, { name: 'b', date: '2026-03-01', severity: 4 }] }));
  assert.equal(imp.state.symptoms.length, 1);
});
