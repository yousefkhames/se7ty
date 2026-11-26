(function () {
  'use strict';
  var C = window.Se7tyCore, I18N = window.Se7tyI18n;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  var state = C.load(window.localStorage);
  var lang = state.lang || ((navigator.language || '').toLowerCase().indexOf('ar') === 0 ? 'ar' : 'en');
  var ui = { filter: 'all', query: '', chartName: '', chartRange: 30, sumRange: 30, sumFrom: '', sumTo: '' };
  var memoryOnly = false; // true when localStorage is unavailable

  function t(k) { return (I18N[lang] && I18N[lang][k]) || I18N.en[k] || k; }
  function persist() { state.lang = lang; if (!C.save(window.localStorage, state)) memoryOnly = true; }

  /* ---------- tiny DOM helper ---------- */
  function h(tag, attrs, kids) {
    var el = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      var v = attrs[k];
      if (v == null || v === false) return;
      if (k === 'class') el.className = v;
      else if (k === 'text') el.textContent = v;
      else if (k.slice(0, 2) === 'on') el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v === true ? '' : v);
    });
    (kids || []).forEach(function (c) { if (c == null) return; el.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return el;
  }

  function fmtDate(s) {
    if (!s) return '';
    try {
      return new Intl.DateTimeFormat(lang === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(s + 'T00:00:00Z'));
    } catch (e) { return s; }
  }
  function fmtShort(s) {
    try { return new Intl.DateTimeFormat(lang === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(s + 'T00:00:00Z')); } catch (e) { return s; }
  }
  function num(n) { return String(n); }

  /* ---------- toast ---------- */
  var toastTimer;
  function toast(msg, actionLabel, action) {
    var el = $('#toast'); el.textContent = ''; el.hidden = false;
    el.appendChild(h('span', { text: msg }));
    if (actionLabel) el.appendChild(h('button', { type: 'button', text: actionLabel, onclick: function () { el.hidden = true; action(); } }));
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.hidden = true; }, actionLabel ? 7000 : 2800);
  }

  /* ---------- static i18n ---------- */
  function applyStatic() {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
    document.title = lang === 'ar' ? 'صحتي - Se7ty' : 'Se7ty - صحتي';
    $$('[data-i18n]').forEach(function (el) { el.textContent = t(el.getAttribute('data-i18n')); });
  }

  /* ---------- routing ---------- */
  var ROUTES = ['home', 'symptoms', 'visits', 'meds', 'summary'];
  function route() {
    var r = (location.hash.replace(/^#\/?/, '') || 'home');
    return ROUTES.indexOf(r) >= 0 ? r : 'home';
  }
  function render() {
    applyStatic();
    var r = route();
    $$('.view').forEach(function (v) { v.hidden = v.getAttribute('data-view') !== r; });
    $$('#nav a').forEach(function (a) { if (a.getAttribute('data-route') === r) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
    var v = $('#view-' + r); v.textContent = '';
    ({ home: renderHome, symptoms: renderSymptoms, visits: renderVisits, meds: renderMeds, summary: renderSummary })[r](v);
    var old = $('.fab'); if (old) old.remove();
    var fabKind = { home: 'symptom', symptoms: 'symptom', visits: 'visit', meds: 'med' }[r];
    if (fabKind) document.body.appendChild(h('button', { class: 'fab no-print', type: 'button', 'aria-label': t({ symptom: 'addSymptom', visit: 'addVisit', med: 'addMed' }[fabKind]), text: '+', onclick: function () { openForm(fabKind); } }));
  }
  window.addEventListener('hashchange', function () { render(); window.scrollTo(0, 0); });

  /* ---------- shared pieces ---------- */
  function sevBadge(n) { return h('span', { class: 'sevbadge', dir: 'ltr', text: num(n) + '/10' }); }

  function actions(kind, item) {
    return h('div', { class: 'acts no-print' }, [
      h('button', { class: 'btn small', type: 'button', text: t('edit'), onclick: function () { openForm(kind, item); } }),
      h('button', { class: 'btn small danger', type: 'button', text: t('del'), onclick: function () { del(kind, item); } })
    ]);
  }

  function entryCard(e) {
    var it = e.item, a = [];
    if (e.type === 'symptom') {
      a.push(h('div', { class: 'row1' }, [h('h3', { text: it.name }), sevBadge(it.severity)]));
      var meta = fmtDate(it.date) + (it.time ? ' · ' + it.time : '') + (it.area ? ' · ' + it.area : '');
      a.push(h('div', { class: 'meta', text: meta }));
      if (it.trigger) a.push(h('p', { text: t('trigger') + ': ' + it.trigger }));
      if (it.notes) a.push(h('p', { text: it.notes }));
      a.push(actions('symptom', it));
      return h('article', { class: 'entry sev sev-' + it.severity }, a);
    }
    if (e.type === 'visit') {
      a.push(h('div', { class: 'row1' }, [h('h3', { text: it.doctor }), h('span', { class: 'tag', text: t('visit') })]));
      a.push(h('div', { class: 'meta', text: fmtDate(it.date) + (it.specialty ? ' · ' + it.specialty : '') }));
      if (it.reason) a.push(h('p', { text: t('reason') + ': ' + it.reason }));
      if (it.diagnosis) a.push(h('p', { text: t('diagnosis') + ': ' + it.diagnosis }));
      if (it.advice) a.push(h('p', { text: t('advice') + ': ' + it.advice }));
      if (it.next) a.push(h('p', { text: t('nextVisit') + ': ' + fmtDate(it.next) }));
      a.push(actions('visit', it));
      return h('article', { class: 'entry visit' }, a);
    }
    var on = C.medActive(it, C.todayStr());
    a.push(h('div', { class: 'row1' }, [h('h3', { text: it.name + (it.dose ? ' · ' + it.dose : '') }), h('span', { class: 'tag' + (on ? '' : ' off'), text: on ? t('active') : t('finished') })]));
    a.push(h('div', { class: 'meta', text: (it.freq ? it.freq + ' · ' : '') + fmtDate(it.start) + ' → ' + (it.end ? fmtDate(it.end) : t('ongoing')) }));
    if (it.reason) a.push(h('p', { text: t('reason') + ': ' + it.reason }));
    if (it.notes) a.push(h('p', { text: it.notes }));
    a.push(actions('med', it));
    return h('article', { class: 'entry med' }, a);
  }

  function emptyBlock() {
    var svg = '<svg viewBox="0 0 120 60" aria-hidden="true"><path d="M2 34h26l8-22 12 44 10-32 6 10h54" fill="none" stroke="#0f5c5c" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    var wrap = h('div', { class: 'card empty' });
    wrap.innerHTML = svg;
    wrap.appendChild(h('h2', { text: t('emptyTitle') }));
    wrap.appendChild(h('p', { class: 'note', text: t('emptyText') }));
    wrap.appendChild(h('div', { class: 'hero-actions', style: 'justify-content:center' }, [
      h('button', { class: 'btn primary', type: 'button', text: t('addSymptom'), onclick: function () { openForm('symptom'); } }),
      h('button', { class: 'btn', type: 'button', id: 'sampleBtn', text: t('loadSample'), onclick: loadSample })
    ]));
    return wrap;
  }

  function isEmpty() { return !state.symptoms.length && !state.visits.length && !state.meds.length; }

  function loadSample() {
    var keep = state.lang;
    state = C.sampleState(C.todayStr(), lang); state.lang = keep;
    persist(); render(); toast(t('sampleLoaded'));
  }

  /* ---------- chart ---------- */
  function sevColor(n) { return n <= 3 ? '#4caf8a' : n <= 5 ? '#9bc34b' : n <= 7 ? '#e8b730' : n <= 9 ? '#f08a3c' : '#d9432f'; }

  function chartSVG(series, from, to) {
    var W = 640, H = 240, pl = 34, pr = 14, pt = 14, pb = 30;
    var NS = 'http://www.w3.org/2000/svg';
    var svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H); svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', t('trendTitle'));
    function el(n, a, txt) { var e = document.createElementNS(NS, n); Object.keys(a).forEach(function (k) { e.setAttribute(k, a[k]); }); if (txt != null) e.textContent = txt; svg.appendChild(e); return e; }
    var span = Math.max(1, C.daysBetween(from, to));
    var X = function (d) { return pl + (C.daysBetween(from, d) / span) * (W - pl - pr); };
    var Y = function (s) { return pt + (1 - (s - 1) / 9) * (H - pt - pb); };
    [1, 4, 7, 10].forEach(function (g) {
      el('line', { x1: pl, x2: W - pr, y1: Y(g), y2: Y(g), stroke: '#e4dccb', 'stroke-width': 1, 'stroke-dasharray': g === 1 ? '' : '4 4' });
      el('text', { x: pl - 8, y: Y(g) + 4, 'text-anchor': 'end', 'font-size': 12, fill: '#47625f' }, num(g));
    });
    [0, 0.5, 1].forEach(function (f, i) {
      var d = C.addDays(from, Math.round(span * f));
      el('text', { x: pl + f * (W - pl - pr), y: H - 8, 'text-anchor': i === 0 ? 'start' : i === 2 ? 'end' : 'middle', 'font-size': 12, fill: '#47625f' }, fmtShort(d));
    });
    var pts = series.map(function (p) { return X(p.date).toFixed(1) + ',' + Y(p.severity).toFixed(1); });
    if (series.length > 1) el('polyline', { points: pts.join(' '), fill: 'none', stroke: '#0f5c5c', 'stroke-width': 3, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' });
    series.forEach(function (p) {
      var c = el('circle', { cx: X(p.date), cy: Y(p.severity), r: 6, fill: sevColor(p.severity), stroke: '#fff', 'stroke-width': 2 });
      var ti = document.createElementNS(NS, 'title'); ti.textContent = fmtDate(p.date) + ': ' + p.severity + '/10'; c.appendChild(ti);
    });
    return svg;
  }

  function miniSpark(entries) {
    var NS = 'http://www.w3.org/2000/svg';
    var svg = document.createElementNS(NS, 'svg'); svg.setAttribute('viewBox', '0 0 90 16'); svg.setAttribute('class', 'mini'); svg.setAttribute('aria-hidden', 'true');
    if (entries.length < 2) return svg;
    var n = entries.length;
    var pts = entries.map(function (e, i) { return (2 + i * 86 / (n - 1)).toFixed(1) + ',' + (14 - (e.severity - 1) / 9 * 12).toFixed(1); }).join(' ');
    var pl = document.createElementNS(NS, 'polyline'); pl.setAttribute('points', pts); pl.setAttribute('fill', 'none'); pl.setAttribute('stroke', '#0f5c5c'); pl.setAttribute('stroke-width', '2'); svg.appendChild(pl);
    return svg;
  }

  function chartCard() {
    var names = C.symptomStats(state.symptoms).map(function (g) { return g.name; });
    var card = h('div', { class: 'card chart-wrap' });
    card.appendChild(h('h2', { text: t('trendTitle') }));
    if (!names.length) { card.appendChild(h('p', { class: 'note', text: t('noChart') })); return card; }
    if (names.indexOf(ui.chartName) < 0) ui.chartName = names[0];
    var sel = h('select', { id: 'chartSym', 'aria-label': t('pickSymptom'), onchange: function (e) { ui.chartName = e.target.value; render(); } },
      names.map(function (n) { return h('option', { value: n, text: n, selected: n === ui.chartName }); }));
    var rng = h('select', { id: 'chartRange', 'aria-label': t('period'), onchange: function (e) { ui.chartRange = Number(e.target.value); render(); } }, [
      h('option', { value: 30, text: t('last30'), selected: ui.chartRange === 30 }), h('option', { value: 90, text: t('last90'), selected: ui.chartRange === 90 }), h('option', { value: 0, text: t('allTime'), selected: ui.chartRange === 0 })]);
    card.appendChild(h('div', { class: 'chart-ctl' }, [sel, rng]));
    var today = C.todayStr();
    var from = ui.chartRange ? C.addDays(today, -ui.chartRange) : null;
    var all = C.chartSeries(state.symptoms, ui.chartName, null, null);
    if (!from) from = all.length ? all[0].date : C.addDays(today, -30);
    var to = ui.chartRange ? today : (all.length ? all[all.length - 1].date : today);
    if (to <= from) to = C.addDays(from, 1);
    var series = C.chartSeries(state.symptoms, ui.chartName, from, to);
    if (!series.length) card.appendChild(h('p', { class: 'note', text: t('noChart') }));
    else card.appendChild(chartSVG(series, from, to));
    return card;
  }

  /* ---------- views ---------- */
  function head(title, hint, addKind) {
    return h('header', { class: 'vh' }, [
      h('div', null, [h('h1', { text: title }), h('p', { text: hint })]),
      addKind ? h('button', { class: 'btn coral no-print', type: 'button', text: '+ ' + t({ symptom: 'addSymptom', visit: 'addVisit', med: 'addMed' }[addKind]), onclick: function () { openForm(addKind); } }) : null
    ]);
  }

  function renderHome(v) {
    var ecg = '<svg class="ecg" viewBox="0 0 600 60" preserveAspectRatio="none" aria-hidden="true"><path d="M0 34h180l14-26 22 52 18-40 10 14h356" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    var hero = h('section', { class: 'hero' }, [
      h('h1', { text: t('heroTitle') }), h('p', { text: t('heroText') }),
      h('div', { class: 'hero-actions' }, [
        h('button', { class: 'btn coral', type: 'button', text: '+ ' + t('addSymptom'), onclick: function () { openForm('symptom'); } }),
        h('button', { class: 'btn', type: 'button', text: t('addVisit'), onclick: function () { openForm('visit'); } }),
        h('button', { class: 'btn', type: 'button', text: t('addMed'), onclick: function () { openForm('med'); } })
      ])
    ]);
    hero.insertAdjacentHTML('beforeend', ecg);
    v.appendChild(hero);
    var today = C.todayStr(), wk = C.addDays(today, -6);
    var stats = h('div', { class: 'stats' }, [
      stat(state.symptoms.length, t('statSymptoms')), stat(state.visits.length, t('statVisits')),
      stat(state.meds.filter(function (m) { return C.medActive(m, today); }).length, t('statMeds')),
      stat(state.symptoms.filter(function (s) { return s.date >= wk && s.date <= today; }).length, t('statLast'))
    ]);
    v.appendChild(stats);
    if (isEmpty()) { v.appendChild(emptyBlock()); return; }

    var left = h('div', { class: 'stack' });
    left.appendChild(h('h2', { text: t('timeline') }));
    var filters = h('div', { class: 'filters' });
    [['all', 'filterAll'], ['symptom', 'symptoms'], ['visit', 'visits'], ['med', 'meds']].forEach(function (f) {
      filters.appendChild(h('button', { class: 'chip', type: 'button', 'data-filter': f[0], 'aria-pressed': ui.filter === f[0] ? 'true' : 'false', text: t(f[1]), onclick: function () { ui.filter = f[0]; render(); } }));
    });
    filters.appendChild(h('input', { class: 'search', id: 'searchBox', type: 'search', placeholder: t('searchPh'), 'aria-label': t('search'), value: ui.query, oninput: function (e) { ui.query = e.target.value; drawTimeline(); } }));
    left.appendChild(filters);
    var tl = h('ol', { class: 'tl', id: 'tl' });
    left.appendChild(tl);

    var right = h('div', { class: 'stack' });
    right.appendChild(h('div', { class: 'alert' }, [h('div', null, [h('b', { text: t('emergencyTitle') }), h('span', { text: t('emergencyText') })])]));
    var up = h('div', { class: 'card' }, [h('h2', { text: t('upcoming') })]);
    var ups = C.summary(state, null, null, today).upcoming;
    if (!ups.length) up.appendChild(h('p', { class: 'note', text: t('noUpcoming') }));
    ups.forEach(function (u) { up.appendChild(h('p', null, [h('b', { text: fmtDate(u.next) }), ' · ' + u.doctor])); });
    right.appendChild(up);
    right.appendChild(chartCard());

    v.appendChild(h('div', { class: 'two' }, [left, right]));
    drawTimeline();
  }
  function stat(n, label) { return h('div', { class: 'stat' }, [h('b', { text: num(n) }), h('span', { text: label })]); }

  function drawTimeline() {
    var tl = $('#tl'); if (!tl) return; tl.textContent = '';
    var types = ui.filter === 'all' ? null : [ui.filter];
    var list = C.timeline(state, { types: types, query: ui.query });
    if (!list.length) tl.appendChild(h('li', null, [h('p', { class: 'note', text: t('none') })]));
    list.forEach(function (e) {
      tl.appendChild(h('li', null, [h('span', { class: 'dot ' + e.type, 'aria-hidden': 'true' }), entryCard(e)]));
    });
  }

  function listView(v, title, hint, kind, items) {
    v.appendChild(head(title, hint, kind));
    if (isEmpty()) { v.appendChild(emptyBlock()); return; }
    return items;
  }

  function renderSymptoms(v) {
    v.appendChild(head(t('symptomsTitle'), t('symptomsHint'), 'symptom'));
    if (isEmpty()) { v.appendChild(emptyBlock()); return; }
    v.appendChild(chartCard());
    var list = h('div', { class: 'stack', style: 'margin-top:14px' });
    C.timeline(state, { types: ['symptom'] }).forEach(function (e) { list.appendChild(entryCard(e)); });
    if (!state.symptoms.length) list.appendChild(h('p', { class: 'note', text: t('none') }));
    v.appendChild(list);
  }
  function renderVisits(v) {
    v.appendChild(head(t('visitsTitle'), t('visitsHint'), 'visit'));
    if (isEmpty()) { v.appendChild(emptyBlock()); return; }
    var list = h('div', { class: 'stack' });
    C.timeline(state, { types: ['visit'] }).forEach(function (e) { list.appendChild(entryCard(e)); });
    if (!state.visits.length) list.appendChild(h('p', { class: 'note', text: t('none') }));
    v.appendChild(list);
  }
  function renderMeds(v) {
    v.appendChild(head(t('medsTitle'), t('medsHint'), 'med'));
    if (isEmpty()) { v.appendChild(emptyBlock()); return; }
    var list = h('div', { class: 'stack' });
    var today = C.todayStr();
    state.meds.slice().sort(function (a, b) { var x = C.medActive(a, today), y = C.medActive(b, today); return x === y ? (a.start < b.start ? 1 : -1) : x ? -1 : 1; })
      .forEach(function (m) { list.appendChild(entryCard({ type: 'med', item: m })); });
    if (!state.meds.length) list.appendChild(h('p', { class: 'note', text: t('none') }));
    v.appendChild(list);
  }

  /* ---------- summary ---------- */
  function sumRange() {
    var today = C.todayStr();
    if (ui.sumRange === -1) return { from: ui.sumFrom || null, to: ui.sumTo || null };
    return { from: C.addDays(today, -(ui.sumRange - 1)), to: today };
  }

  function renderSummary(v) {
    v.appendChild(head(t('summaryTitle'), t('summaryHint')));
    var ctl = h('div', { class: 'card sum-ctl' });
    var chips = h('div', { class: 'range-chips' });
    [[7, 'last7'], [30, 'last30b'], [90, 'last90b'], [-1, 'custom']].forEach(function (r) {
      chips.appendChild(h('button', { class: 'chip', type: 'button', 'data-range': r[0], 'aria-pressed': ui.sumRange === r[0] ? 'true' : 'false', text: t(r[1]), onclick: function () { ui.sumRange = r[0]; render(); } }));
    });
    ctl.appendChild(chips);
    if (ui.sumRange === -1) {
      ctl.appendChild(h('div', { class: 'f2' }, [
        field(t('from'), h('input', { type: 'date', id: 'sumFrom', value: ui.sumFrom, onchange: function (e) { ui.sumFrom = e.target.value; render(); } })),
        field(t('to'), h('input', { type: 'date', id: 'sumTo', value: ui.sumTo, onchange: function (e) { ui.sumTo = e.target.value; render(); } }))
      ]));
    }
    ctl.appendChild(h('div', { class: 'f2' }, [
      field(t('patient'), h('input', { type: 'text', id: 'pName', value: state.profile.name, maxlength: 80, oninput: function (e) { state.profile.name = e.target.value; persist(); fillSheet(); } })),
      field(t('age'), h('input', { type: 'number', id: 'pAge', min: 0, max: 120, value: state.profile.age, oninput: function (e) { state.profile.age = e.target.value; persist(); fillSheet(); } }))
    ]));
    ctl.appendChild(field(t('profileNotes'), h('input', { type: 'text', id: 'pNotes', value: state.profile.notes, maxlength: 200, oninput: function (e) { state.profile.notes = e.target.value; persist(); fillSheet(); } })));
    ctl.appendChild(h('div', { class: 'sum-act' }, [
      h('button', { class: 'btn primary', id: 'printBtn', type: 'button', text: t('printBtn'), onclick: function () { window.print(); } }),
      h('button', { class: 'btn', id: 'copyBtn', type: 'button', text: t('copyBtn'), onclick: copySummary })
    ]));
    v.appendChild(ctl);
    v.appendChild(h('article', { class: 'sheet', id: 'sheet' }));
    fillSheet();
  }

  function fillSheet() {
    var s = $('#sheet'); if (!s) return; s.textContent = '';
    var r = sumRange(), today = C.todayStr();
    var sum = C.summary(state, r.from, r.to, today);
    s.appendChild(h('h2', { text: t('summaryTitle') }));
    var p = sum.profile;
    s.appendChild(h('p', { class: 'meta' }, [
      p.name ? h('b', { text: t('patient') + ': ' + p.name + (p.age ? ' (' + p.age + ')' : '') }) : '',
      p.name ? h('br') : '',
      p.notes ? t('profileNotes') + ': ' + p.notes : '', p.notes ? h('br') : '',
      t('period') + ': ' + (r.from ? fmtDate(r.from) : '...') + ' → ' + (r.to ? fmtDate(r.to) : '...') + ' · ' + sum.symptomCount + ' ' + t('entries')
    ]));

    s.appendChild(h('h3', { text: t('symptoms') }));
    if (!sum.symptoms.length) s.appendChild(h('p', { class: 'meta', text: t('none') }));
    else {
      var rows = sum.symptoms.map(function (g) {
        return h('tr', null, [
          h('td', null, [h('b', { text: g.name })]), h('td', { text: num(g.count) }), h('td', { class: 'num', dir: 'ltr', text: g.avg + '/10' }), h('td', { class: 'num', dir: 'ltr', text: g.max + '/10' }),
          h('td', { class: 'num', text: fmtShort(g.first) + ' → ' + fmtShort(g.last) }),
          h('td', null, [miniSpark(g.entries), h('span', { class: 'tr-' + g.trend, text: ' ' + t({ up: 'trendUp', down: 'trendDown', flat: 'trendFlat' }[g.trend]) })])
        ]);
      });
      s.appendChild(h('div', { class: 'tablewrap' }, [h('table', null, [
        h('thead', null, [h('tr', null, [h('th', { text: t('symptom') }), h('th', { text: t('times') }), h('th', { text: t('avg') }), h('th', { text: t('max') }), h('th', { text: t('period') }), h('th', { text: '' })])]),
        h('tbody', null, rows)])]));
    }

    s.appendChild(h('h3', { text: t('meds') }));
    if (!sum.meds.length) s.appendChild(h('p', { class: 'meta', text: t('none') }));
    else s.appendChild(h('div', { class: 'tablewrap' }, [h('table', null, [
      h('thead', null, [h('tr', null, [h('th', { text: t('medicine') }), h('th', { text: t('dose') }), h('th', { text: t('freq') }), h('th', { text: t('period') }), h('th', { text: t('reason') })])]),
      h('tbody', null, sum.meds.map(function (m) { return h('tr', null, [h('td', null, [h('b', { text: m.name })]), h('td', { text: m.dose }), h('td', { text: m.freq }), h('td', { class: 'num', text: fmtShort(m.start) + ' → ' + (m.end ? fmtShort(m.end) : t('ongoing')) }), h('td', { text: m.reason })]); }))])]));

    s.appendChild(h('h3', { text: t('visits') }));
    if (!sum.visits.length) s.appendChild(h('p', { class: 'meta', text: t('none') }));
    else s.appendChild(h('div', { class: 'tablewrap' }, [h('table', null, [
      h('thead', null, [h('tr', null, [h('th', { text: t('date') }), h('th', { text: t('doctor') }), h('th', { text: t('reason') }), h('th', { text: t('diagnosis') }), h('th', { text: t('advice') })])]),
      h('tbody', null, sum.visits.map(function (x) { return h('tr', null, [h('td', { text: fmtDate(x.date) }), h('td', null, [h('b', { text: x.doctor }), x.specialty ? h('div', { class: 'meta', text: x.specialty }) : '']), h('td', { text: x.reason }), h('td', { text: x.diagnosis }), h('td', { text: x.advice })]); }))])]));

    s.appendChild(h('p', { class: 'disc', text: t('generated') + ' ' + fmtDate(today) + '. ' + t('disclaimer') }));
  }

  function copySummary() {
    var r = sumRange(), sum = C.summary(state, r.from, r.to, C.todayStr());
    var txt = C.summaryText(sum, I18N[lang], fmtDate);
    var done = function () { toast(t('copied')); };
    var fallback = function () {
      var ta = h('textarea', { 'aria-hidden': 'true', style: 'position:fixed;opacity:0;top:0' }); ta.value = txt; document.body.appendChild(ta); ta.select();
      var okc = false; try { okc = document.execCommand('copy'); } catch (e) { okc = false; }
      ta.remove(); if (okc) done(); else toast(t('copyFail'));
    };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).then(done, fallback);
    else fallback();
  }

  /* ---------- forms ---------- */
  function field(label, input, id) {
    var lab = h('label', { text: label });
    if (input.id) lab.setAttribute('for', input.id);
    return h('div', { class: 'field' }, [lab, input]);
  }

  var form = { kind: null, item: null };
  var FORMS = {
    symptom: function (it) {
      it = it || { date: C.todayStr(), time: '', severity: 5 };
      var names = C.symptomStats(state.symptoms).map(function (g) { return g.name; });
      var dl = h('datalist', { id: 'symNames' }, names.map(function (n) { return h('option', { value: n }); }));
      var out = h('output', { id: 'sevOut', text: it.severity + '/10', class: 'sev-' + it.severity });
      var range = h('input', { type: 'range', id: 'f_severity', min: 1, max: 10, step: 1, value: it.severity, 'aria-label': t('severity'), oninput: function (e) { out.textContent = e.target.value + '/10'; out.className = 'sev-' + e.target.value; } });
      return [
        field(t('name'), h('input', { type: 'text', id: 'f_name', name: 'name', maxlength: 80, list: 'symNames', value: it.name || '', autocomplete: 'off' })), dl,
        h('div', { class: 'f2' }, [field(t('date'), h('input', { type: 'date', id: 'f_date', value: it.date })), field(t('time'), h('input', { type: 'time', id: 'f_time', value: it.time || '' }))]),
        h('div', { class: 'field' }, [h('label', { for: 'f_severity', text: t('severity') }), h('div', { class: 'sevrow' }, [range, out]),
          h('div', { class: 'sevlbl' }, [h('span', { text: '1 ' + t('sev1') }), h('span', { text: '5 ' + t('sev5') }), h('span', { text: '10 ' + t('sev10') })])]),
        field(t('area'), h('input', { type: 'text', id: 'f_area', maxlength: 60, value: it.area || '' })),
        field(t('trigger'), h('input', { type: 'text', id: 'f_trigger', maxlength: 120, value: it.trigger || '' })),
        field(t('notes'), h('textarea', { id: 'f_notes', maxlength: 1000, text: it.notes || '' }))
      ];
    },
    visit: function (it) {
      it = it || { date: C.todayStr() };
      return [
        field(t('doctor'), h('input', { type: 'text', id: 'f_doctor', maxlength: 80, value: it.doctor || '' })),
        h('div', { class: 'f2' }, [field(t('specialty'), h('input', { type: 'text', id: 'f_specialty', maxlength: 60, value: it.specialty || '' })), field(t('date'), h('input', { type: 'date', id: 'f_date', value: it.date }))]),
        field(t('reason'), h('input', { type: 'text', id: 'f_reason', maxlength: 200, value: it.reason || '' })),
        field(t('diagnosis'), h('input', { type: 'text', id: 'f_diagnosis', maxlength: 400, value: it.diagnosis || '' })),
        field(t('advice'), h('textarea', { id: 'f_advice', maxlength: 1000, text: it.advice || '' })),
        field(t('nextVisit'), h('input', { type: 'date', id: 'f_next', value: it.next || '' }))
      ];
    },
    med: function (it) {
      it = it || { start: C.todayStr() };
      return [
        field(t('name'), h('input', { type: 'text', id: 'f_name', maxlength: 80, value: it.name || '' })),
        h('div', { class: 'f2' }, [field(t('dose'), h('input', { type: 'text', id: 'f_dose', maxlength: 60, value: it.dose || '' })), field(t('freq'), h('input', { type: 'text', id: 'f_freq', maxlength: 80, value: it.freq || '' }))]),
        h('div', { class: 'f2' }, [field(t('startDate'), h('input', { type: 'date', id: 'f_start', value: it.start })), field(t('endDate'), h('input', { type: 'date', id: 'f_end', value: it.end || '' }))]),
        field(t('reason'), h('input', { type: 'text', id: 'f_reason', maxlength: 200, value: it.reason || '' })),
        field(t('notes'), h('textarea', { id: 'f_notes', maxlength: 500, text: it.notes || '' }))
      ];
    }
  };
  var TITLES = { symptom: ['addSymptom', 'edit'], visit: ['addVisit', 'edit'], med: ['addMed', 'edit'] };

  function openForm(kind, item) {
    form.kind = kind; form.item = item || null;
    var dlg = $('#formDlg');
    $('#formTitle').textContent = item ? t('edit') + ': ' + t({ symptom: 'symptom', visit: 'visit', med: 'medicine' }[kind]) : t(TITLES[kind][0]);
    var box = $('#formFields'); box.textContent = '';
    FORMS[kind](item).forEach(function (n) { box.appendChild(n); });
    $('#formErr').hidden = true;
    $('#formCancel').textContent = t('cancel'); $('#formSave').textContent = t('save');
    if (dlg.showModal) dlg.showModal(); else dlg.setAttribute('open', '');
    var first = box.querySelector('input,textarea'); if (first) first.focus();
  }
  function closeForm() { var d = $('#formDlg'); if (d.close) d.close(); else d.removeAttribute('open'); }
  var V = function (id) { var e = $('#' + id); return e ? e.value : ''; };

  function submitForm(ev) {
    ev.preventDefault();
    var k = form.kind, id = form.item ? form.item.id : undefined, res;
    if (k === 'symptom') res = C.normSymptom({ id: id, name: V('f_name'), date: V('f_date'), time: V('f_time'), severity: V('f_severity'), area: V('f_area'), trigger: V('f_trigger'), notes: V('f_notes') });
    else if (k === 'visit') res = C.normVisit({ id: id, doctor: V('f_doctor'), specialty: V('f_specialty'), date: V('f_date'), reason: V('f_reason'), diagnosis: V('f_diagnosis'), advice: V('f_advice'), next: V('f_next') });
    else res = C.normMed({ id: id, name: V('f_name'), dose: V('f_dose'), freq: V('f_freq'), start: V('f_start'), end: V('f_end'), reason: V('f_reason'), notes: V('f_notes') });
    if (!res.ok) {
      var key = { name: 'errName', date: 'errDate', doctor: 'errDoctor', range: 'errRange' }[res.error];
      var er = $('#formErr'); er.textContent = t(key); er.hidden = false;
      $$('#formFields [aria-invalid]').forEach(function (x) { x.removeAttribute('aria-invalid'); });
      var fid = { symptom: { name: 'f_name', date: 'f_date' }, visit: { doctor: 'f_doctor', date: 'f_date' }, med: { name: 'f_name', date: 'f_start', range: 'f_end' } }[k][res.error];
      var bad = fid && $('#' + fid); if (bad) { bad.setAttribute('aria-invalid', 'true'); bad.setAttribute('aria-describedby', 'formErr'); bad.focus(); }
      return;
    }
    C.upsert(listOf(k), res.value); persist(); closeForm(); render(); toast(t('saved'));
  }
  function listOf(k) { return k === 'symptom' ? state.symptoms : k === 'visit' ? state.visits : state.meds; }

  function del(kind, item) {
    var list = listOf(kind), idx = list.findIndex(function (x) { return x.id === item.id; });
    C.remove(list, item.id); persist(); render();
    toast(t('deleted'), t('undo'), function () { list.splice(Math.min(idx, list.length), 0, item); persist(); render(); });
  }

  /* ---------- settings ---------- */
  function exportBackup() {
    var blob = new Blob([C.exportJSON(state)], { type: 'application/json' });
    var a = h('a', { href: URL.createObjectURL(blob), download: 'se7ty-backup-' + C.todayStr() + '.json' });
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
  }
  function importBackup(file) {
    var fr = new FileReader();
    fr.onload = function () {
      var r = C.importJSON(String(fr.result));
      if (!r.ok) { toast(t('importFail')); return; }
      if ((state.symptoms.length || state.visits.length || state.meds.length) && !window.confirm(t('importConfirm'))) return;
      r.state.lang = lang; state = r.state; persist(); $('#settingsDlg').close(); render(); toast(t('imported'));
    };
    fr.readAsText(file);
  }

  /* ---------- wiring ---------- */
  $('#entryForm').addEventListener('submit', submitForm);
  $('#formCancel').addEventListener('click', closeForm);
  $('#langBtn').addEventListener('click', function () { lang = lang === 'ar' ? 'en' : 'ar'; persist(); render(); });
  $('#settingsBtn').addEventListener('click', function () { applyStatic(); $('#settingsDlg').showModal(); });
  $('#settingsClose').addEventListener('click', function () { $('#settingsDlg').close(); });
  $('#exportBtn').addEventListener('click', exportBackup);
  $('#importFile').addEventListener('change', function (e) { if (e.target.files[0]) importBackup(e.target.files[0]); e.target.value = ''; });
  $('#clearBtn').addEventListener('click', function () {
    if (window.confirm(t('confirmClear'))) { state = C.emptyState(); persist(); $('#settingsDlg').close(); render(); toast(t('cleared')); }
  });
  $$('#settingsDlg').forEach(function (d) { d.addEventListener('click', function (e) { if (e.target === d) d.close(); }); });

  if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(function () {});
  persist();
  render();
  window.__se7ty = { get state() { return state; } };
})();
