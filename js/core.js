/* Se7ty core: pure data logic, no DOM. Works in browser (window.Se7tyCore) and Node (module.exports). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Se7tyCore = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var STORE_KEY = 'se7ty.v1';

  function emptyState() {
    return { version: 1, profile: { name: '', age: '', notes: '' }, symptoms: [], visits: [], meds: [], lang: null };
  }

  function uid() {
    return 'x' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }

  function clamp(n, a, b) { n = Number(n); if (isNaN(n)) n = a; return Math.min(b, Math.max(a, n)); }

  function isDate(s) { return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(Date.parse(s + 'T00:00:00Z')) && new Date(s + 'T00:00:00Z').toISOString().slice(0, 10) === s; }

  function str(v, max) { return String(v == null ? '' : v).trim().slice(0, max || 500); }

  /* ---- validators / normalizers: return {ok, value, error} ---- */
  function normSymptom(raw) {
    var name = str(raw.name, 80);
    if (!name) return { ok: false, error: 'name' };
    if (!isDate(raw.date)) return { ok: false, error: 'date' };
    var time = /^\d{2}:\d{2}$/.test(raw.time || '') ? raw.time : '';
    return {
      ok: true,
      value: {
        id: raw.id || uid(), name: name, date: raw.date, time: time,
        severity: clamp(Math.round(raw.severity == null ? 5 : raw.severity), 1, 10),
        area: str(raw.area, 60), trigger: str(raw.trigger, 120), notes: str(raw.notes, 1000)
      }
    };
  }

  function normVisit(raw) {
    var doctor = str(raw.doctor, 80);
    if (!doctor) return { ok: false, error: 'doctor' };
    if (!isDate(raw.date)) return { ok: false, error: 'date' };
    var next = isDate(raw.next) ? raw.next : '';
    return {
      ok: true,
      value: {
        id: raw.id || uid(), doctor: doctor, specialty: str(raw.specialty, 60), date: raw.date,
        reason: str(raw.reason, 200), diagnosis: str(raw.diagnosis, 400), advice: str(raw.advice, 1000), next: next
      }
    };
  }

  function normMed(raw) {
    var name = str(raw.name, 80);
    if (!name) return { ok: false, error: 'name' };
    if (!isDate(raw.start)) return { ok: false, error: 'date' };
    var end = isDate(raw.end) ? raw.end : '';
    if (end && end < raw.start) return { ok: false, error: 'range' };
    return {
      ok: true,
      value: {
        id: raw.id || uid(), name: name, dose: str(raw.dose, 60), freq: str(raw.freq, 80),
        start: raw.start, end: end, reason: str(raw.reason, 200), notes: str(raw.notes, 500)
      }
    };
  }

  /* ---- collection ops ---- */
  function upsert(list, item) {
    var i = list.findIndex(function (x) { return x.id === item.id; });
    if (i >= 0) list[i] = item; else list.push(item);
    return list;
  }
  function remove(list, id) {
    var i = list.findIndex(function (x) { return x.id === id; });
    if (i >= 0) list.splice(i, 1);
    return list;
  }

  function medActive(m, today) { return m.start <= today && (!m.end || m.end >= today); }

  /* ---- date helpers (all in local calendar terms, strings YYYY-MM-DD) ---- */
  function todayStr(d) {
    d = d || new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  function addDays(s, n) {
    var d = new Date(s + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n);
    return d.toISOString().slice(0, 10);
  }
  function daysBetween(a, b) { return Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400000); }

  /* ---- timeline ---- */
  function timeline(state, opts) {
    opts = opts || {};
    var types = opts.types || ['symptom', 'visit', 'med'];
    var q = (opts.query || '').toLowerCase().trim();
    var out = [];
    if (types.indexOf('symptom') >= 0) state.symptoms.forEach(function (s) {
      out.push({ type: 'symptom', date: s.date, sort: s.date + (s.time || '00:00'), item: s, text: [s.name, s.area, s.trigger, s.notes].join(' ') });
    });
    if (types.indexOf('visit') >= 0) state.visits.forEach(function (v) {
      out.push({ type: 'visit', date: v.date, sort: v.date + '12:00', item: v, text: [v.doctor, v.specialty, v.reason, v.diagnosis, v.advice].join(' ') });
    });
    if (types.indexOf('med') >= 0) state.meds.forEach(function (m) {
      out.push({ type: 'med', date: m.start, sort: m.start + '08:00', item: m, text: [m.name, m.dose, m.freq, m.reason, m.notes].join(' ') });
    });
    if (q) out = out.filter(function (e) { return e.text.toLowerCase().indexOf(q) >= 0; });
    out.sort(function (a, b) { return a.sort < b.sort ? 1 : a.sort > b.sort ? -1 : 0; });
    return out;
  }

  /* ---- statistics for the doctor summary ---- */
  function inRange(date, from, to) { return (!from || date >= from) && (!to || date <= to); }

  function symptomStats(symptoms, from, to) {
    var groups = {};
    symptoms.filter(function (s) { return inRange(s.date, from, to); }).forEach(function (s) {
      var k = s.name.toLowerCase();
      var g = groups[k] || (groups[k] = { name: s.name, entries: [], count: 0, sum: 0, max: 0, first: s.date, last: s.date });
      g.entries.push(s); g.count++; g.sum += s.severity;
      if (s.severity > g.max) g.max = s.severity;
      if (s.date < g.first) g.first = s.date;
      if (s.date > g.last) g.last = s.date;
    });
    var arr = Object.keys(groups).map(function (k) {
      var g = groups[k];
      g.avg = Math.round((g.sum / g.count) * 10) / 10;
      g.entries.sort(function (a, b) { return (a.date + a.time) < (b.date + b.time) ? -1 : 1; });
      g.trend = trend(g.entries);
      return g;
    });
    arr.sort(function (a, b) { return b.count - a.count || b.max - a.max || a.name.localeCompare(b.name); });
    return arr;
  }

  /* trend: compare average of first half vs second half of entries. */
  function trend(entries) {
    if (entries.length < 4) return 'flat';
    var h = Math.floor(entries.length / 2);
    var a = avg(entries.slice(0, h)), b = avg(entries.slice(entries.length - h));
    if (b - a >= 1) return 'up';
    if (a - b >= 1) return 'down';
    return 'flat';
  }
  function avg(list) { return list.reduce(function (s, x) { return s + x.severity; }, 0) / list.length; }

  /* chart points: one point per day (max severity that day) for a symptom name */
  function chartSeries(symptoms, name, from, to) {
    var key = name.toLowerCase(), byDay = {};
    symptoms.forEach(function (s) {
      if (s.name.toLowerCase() !== key || !inRange(s.date, from, to)) return;
      byDay[s.date] = Math.max(byDay[s.date] || 0, s.severity);
    });
    return Object.keys(byDay).sort().map(function (d) { return { date: d, severity: byDay[d] }; });
  }

  function summary(state, from, to, today) {
    today = today || todayStr();
    return {
      from: from, to: to, profile: state.profile,
      symptoms: symptomStats(state.symptoms, from, to),
      symptomCount: state.symptoms.filter(function (s) { return inRange(s.date, from, to); }).length,
      visits: state.visits.filter(function (v) { return inRange(v.date, from, to); }).sort(function (a, b) { return a.date < b.date ? -1 : 1; }),
      meds: state.meds.filter(function (m) { return m.start <= (to || today) && (!m.end || !from || m.end >= from); })
        .sort(function (a, b) { return a.name.localeCompare(b.name); }),
      upcoming: state.visits.filter(function (v) { return v.next && v.next >= today; }).map(function (v) { return { doctor: v.doctor, next: v.next }; })
        .sort(function (a, b) { return a.next < b.next ? -1 : 1; })
    };
  }

  /* ---- persistence ---- */
  function sanitize(obj) {
    var s = emptyState();
    if (!obj || typeof obj !== 'object') return s;
    if (obj.profile && typeof obj.profile === 'object') {
      s.profile = { name: str(obj.profile.name, 80), age: str(obj.profile.age, 3), notes: str(obj.profile.notes, 500) };
    }
    (Array.isArray(obj.symptoms) ? obj.symptoms : []).forEach(function (r) { var n = normSymptom(r || {}); if (n.ok) s.symptoms.push(n.value); });
    (Array.isArray(obj.visits) ? obj.visits : []).forEach(function (r) { var n = normVisit(r || {}); if (n.ok) s.visits.push(n.value); });
    (Array.isArray(obj.meds) ? obj.meds : []).forEach(function (r) { var n = normMed(r || {}); if (n.ok) s.meds.push(n.value); });
    s.lang = obj.lang === 'ar' || obj.lang === 'en' ? obj.lang : null;
    return s;
  }

  function load(storage) {
    try { var raw = storage.getItem(STORE_KEY); return raw ? sanitize(JSON.parse(raw)) : emptyState(); }
    catch (e) { return emptyState(); }
  }
  function save(storage, state) {
    try { storage.setItem(STORE_KEY, JSON.stringify(state)); return true; } catch (e) { return false; }
  }
  function exportJSON(state) { return JSON.stringify(state, null, 2); }
  function importJSON(text) {
    var obj;
    try { obj = JSON.parse(text); } catch (e) { return { ok: false, error: 'parse' }; }
    if (!obj || typeof obj !== 'object' || !('symptoms' in obj || 'visits' in obj || 'meds' in obj)) return { ok: false, error: 'shape' };
    return { ok: true, state: sanitize(obj) };
  }

  /* ---- plain-text summary for copy/share ---- */
  function summaryText(sum, t, fmtDate) {
    var L = [];
    L.push(t.summaryTitle);
    if (sum.profile.name) L.push(t.patient + ': ' + sum.profile.name + (sum.profile.age ? ' (' + sum.profile.age + ')' : ''));
    L.push(t.period + ': ' + (sum.from ? fmtDate(sum.from) : '...') + ' - ' + (sum.to ? fmtDate(sum.to) : '...'));
    L.push('');
    L.push(t.symptoms.toUpperCase());
    if (!sum.symptoms.length) L.push('- ' + t.none);
    sum.symptoms.forEach(function (g) {
      L.push('- ' + g.name + ': ' + g.count + 'x, ' + t.avg + ' ' + g.avg + '/10, ' + t.max + ' ' + g.max + '/10, ' + fmtDate(g.first) + ' > ' + fmtDate(g.last));
    });
    L.push('');
    L.push(t.meds.toUpperCase());
    if (!sum.meds.length) L.push('- ' + t.none);
    sum.meds.forEach(function (m) {
      L.push('- ' + m.name + (m.dose ? ' ' + m.dose : '') + (m.freq ? ', ' + m.freq : '') + ' (' + fmtDate(m.start) + (m.end ? ' > ' + fmtDate(m.end) : ' >') + ')');
    });
    L.push('');
    L.push(t.visits.toUpperCase());
    if (!sum.visits.length) L.push('- ' + t.none);
    sum.visits.forEach(function (v) {
      L.push('- ' + fmtDate(v.date) + ': ' + v.doctor + (v.specialty ? ' (' + v.specialty + ')' : '') + (v.reason ? ' - ' + v.reason : '') + (v.diagnosis ? ' | ' + v.diagnosis : ''));
    });
    L.push('');
    L.push(t.disclaimer);
    return L.join('\n');
  }

  /* ---- sample data (clean, relative to a given today) ---- */
  function sampleState(today, lang) {
    var d = function (n) { return addDays(today, -n); };
    var s = emptyState();
    s.profile = { name: 'Sara Ahmed', age: '34', notes: 'No known drug allergies' };
    var sy = [
      [26, 'Headache', 4, 'Forehead', 'Long screen time', ''], [23, 'Headache', 5, 'Forehead', 'Skipped lunch', ''],
      [20, 'Headache', 6, 'Temples', 'Poor sleep', 'Lasted about 3 hours'], [17, 'Headache', 7, 'Temples', 'Stress at work', 'Light bothered me'],
      [14, 'Headache', 7, 'Temples', '', 'Took paracetamol, partial relief'], [11, 'Headache', 5, 'Forehead', '', 'Better after eye test and new glasses'],
      [8, 'Headache', 4, 'Forehead', '', ''], [4, 'Headache', 3, 'Forehead', '', 'Mild only'],
      [21, 'Nausea', 3, 'Stomach', 'After spicy dinner', ''], [15, 'Nausea', 5, 'Stomach', 'With headache', 'Morning'],
      [9, 'Nausea', 2, 'Stomach', '', ''], [6, 'Fatigue', 6, 'Whole body', 'Poor sleep', 'Hard to focus after lunch'],
      [3, 'Fatigue', 5, 'Whole body', '', ''], [1, 'Fatigue', 4, 'Whole body', '', 'Slept 8 hours']
    ];
    sy.forEach(function (r, i) {
      s.symptoms.push({ id: 'sa' + i, name: r[1], date: d(r[0]), time: i % 2 ? '09:30' : '18:00', severity: r[2], area: r[3], trigger: r[4], notes: r[5] });
    });
    s.visits = [
      { id: 'va1', doctor: 'Dr. Mona Hassan', specialty: 'General practice', date: d(13), reason: 'Recurring headaches for two weeks', diagnosis: 'Tension type headache, eye strain suspected', advice: 'Drink more water, regular meals, eye test, screen breaks every hour', next: d(-10) },
      { id: 'va2', doctor: 'Dr. Karim Nabil', specialty: 'Ophthalmology', date: d(10), reason: 'Eye test', diagnosis: 'Mild astigmatism, new glasses prescribed', advice: 'Wear glasses for screen work', next: '' }
    ];
    s.meds = [
      { id: 'ma1', name: 'Paracetamol', dose: '500 mg', freq: 'When needed, max 3 per day', start: d(14), end: d(5), reason: 'Headache', notes: 'After food' },
      { id: 'ma2', name: 'Vitamin D3', dose: '1000 IU', freq: 'Once daily', start: d(12), end: '', reason: 'Low level in last blood test', notes: '' }
    ];
    if (lang === 'ar') {
      var M = {
        'Sara Ahmed': 'سارة أحمد', 'No known drug allergies': 'مفيش حساسية من أدوية', 'Headache': 'صداع', 'Nausea': 'غثيان', 'Fatigue': 'إرهاق',
        'Forehead': 'الجبهة', 'Temples': 'الصدغ', 'Stomach': 'المعدة', 'Whole body': 'الجسم كله', 'Long screen time': 'قعدة طويلة قدام الشاشة',
        'Skipped lunch': 'فوّت الغدا', 'Poor sleep': 'نوم قليل', 'Stress at work': 'ضغط في الشغل', 'After spicy dinner': 'بعد عشا حار', 'With headache': 'مع الصداع',
        'Lasted about 3 hours': 'استمر حوالي ٣ ساعات', 'Light bothered me': 'الضوء كان مضايقني', 'Took paracetamol, partial relief': 'أخدت باراسيتامول وارتحت شوية',
        'Better after eye test and new glasses': 'أحسن بعد كشف النظر والنظارة الجديدة', 'Mild only': 'خفيف بس', 'Morning': 'الصبح', 'Hard to focus after lunch': 'صعب أركز بعد الغدا', 'Slept 8 hours': 'نمت ٨ ساعات',
        'Dr. Mona Hassan': 'د. منى حسن', 'General practice': 'طب عام', 'Recurring headaches for two weeks': 'صداع متكرر من أسبوعين',
        'Tension type headache, eye strain suspected': 'صداع توتري ومشتبه في إجهاد العين', 'Drink more water, regular meals, eye test, screen breaks every hour': 'شرب مياه أكتر، وجبات منتظمة، كشف نظر، راحة من الشاشة كل ساعة',
        'Dr. Karim Nabil': 'د. كريم نبيل', 'Ophthalmology': 'عيون', 'Eye test': 'كشف نظر', 'Mild astigmatism, new glasses prescribed': 'استجماتيزم بسيط وتم وصف نظارة جديدة', 'Wear glasses for screen work': 'البس النظارة وقت الشاشة',
        'Paracetamol': 'باراسيتامول', '500 mg': '٥٠٠ مجم', 'When needed, max 3 per day': 'عند الحاجة، بحد أقصى ٣ في اليوم', 'After food': 'بعد الأكل',
        'Vitamin D3': 'فيتامين د٣', '1000 IU': '١٠٠٠ وحدة', 'Once daily': 'مرة يوميا', 'Low level in last blood test': 'نقص في آخر تحليل'
      };
      var tr = function (v) { return Object.prototype.hasOwnProperty.call(M, v) ? M[v] : v; };
      s.profile.name = tr(s.profile.name); s.profile.notes = tr(s.profile.notes);
      s.symptoms.forEach(function (x) { x.name = tr(x.name); x.area = tr(x.area); x.trigger = tr(x.trigger); x.notes = tr(x.notes); });
      s.visits.forEach(function (x) { ['doctor', 'specialty', 'reason', 'diagnosis', 'advice'].forEach(function (k) { x[k] = tr(x[k]); }); });
      s.meds.forEach(function (x) { ['name', 'dose', 'freq', 'reason', 'notes'].forEach(function (k) { x[k] = tr(x[k]); }); });
    }
    return s;
  }

  return {
    STORE_KEY: STORE_KEY, emptyState: emptyState, uid: uid, normSymptom: normSymptom, normVisit: normVisit, normMed: normMed,
    upsert: upsert, remove: remove, medActive: medActive, todayStr: todayStr, addDays: addDays, daysBetween: daysBetween,
    timeline: timeline, symptomStats: symptomStats, trend: trend, chartSeries: chartSeries, summary: summary,
    sanitize: sanitize, load: load, save: save, exportJSON: exportJSON, importJSON: importJSON,
    summaryText: summaryText, sampleState: sampleState
  };
});
