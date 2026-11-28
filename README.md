<p align="center"><img src="assets/logo.svg" width="96" alt="Se7ty logo"></p>

<h1 align="center">Se7ty - صحتي</h1>

<p align="center"><b>A symptom and doctor-visit diary you can show your doctor.</b><br>
Log symptoms with a date and severity, keep visit notes and medicines, then print one clean summary.<br>
Arabic and English, right-to-left ready, private by design.</p>

<p align="center"><a href="https://yousefkhames.github.io/se7ty/"><b>Open the live app</b></a> (demo host: GitHub Pages)</p>

<p align="center">
<img src="docs/home-en.png" width="230" alt="Diary home with timeline">
<img src="docs/symptoms-en.png" width="230" alt="Severity chart">
<img src="docs/summary-en.png" width="230" alt="Printable doctor summary">
</p>
<p align="center">
<img src="docs/home-ar.png" width="230" alt="Arabic right-to-left home">
<img src="docs/summary-ar.png" width="230" alt="Arabic summary">
</p>

## Screenshots

Captured from the live site (https://yousefkhames.github.io/se7ty/).

<p>
  <img src="docs/screenshots/live-desktop.png" alt="se7ty desktop view" width="640">
  <img src="docs/screenshots/live-mobile.png" alt="se7ty mobile view" width="200">
</p>

## The problem

In the doctor's room you are asked "since when?", "how bad?", "what did you take?". Most people answer from memory and forget half of it. Se7ty keeps the facts as they happen and turns them into one page you can hand over.

## Features

- **Symptom log**: name, date, optional time, severity 1 to 10, body area, possible trigger, notes. Suggests names you already used.
- **Severity chart**: per symptom, last 30 or 90 days or all time, one point per day (the worst entry of that day).
- **Doctor visits**: doctor, specialty, reason, diagnosis, advice and next appointment. Upcoming appointments show on the home screen.
- **Medicines**: dose, how often, start and end date, reason. Marked active or finished from the dates.
- **Timeline**: everything in one list, newest first, with type filters and text search.
- **Doctor summary**: pick the last 7, 30 or 90 days or a custom range. Groups symptoms with count, average, maximum, period and a trend (worse, steady, improving), plus medicines and visits. Print or save as PDF from the print dialog, or copy as plain text. Print styles hide everything except the sheet.
- **Arabic and English**: full translation, real RTL layout, numbers kept readable inside Arabic text. Sample data also loads in the language you are using.
- **Backup**: export and import JSON. Undo after delete. Erase everything in one tap.
- **Offline**: a service worker caches the app, so it opens without a connection after the first visit.
- Mobile first with a bottom tab bar, a side rail on desktop, keyboard and screen-reader friendly controls, no tracking, no accounts.

## Tech

Plain HTML, CSS and JavaScript. No framework, no build step, no server, no external requests. Data is stored in `localStorage` in your browser. All user text is inserted as text (never as HTML).

```
index.html        app shell
css/style.css     design, RTL via logical properties, print styles
js/core.js        pure data logic (validation, stats, summary, import/export)
js/i18n.js        English and Arabic strings
js/app.js         UI
sw.js             offline cache
tests/            unit tests (node:test) and a real-browser click-through
```

## Run it

```
python3 -m http.server 8741     # then open http://localhost:8741/
npm test                        # 17 unit tests, no dependencies
npm i && BASE=http://localhost:8741/ node tests/e2e.js   # browser click-through (needs Chrome)
npm i puppeteer-core && BASE=http://localhost:8741/ node tests/flow.js   # data flow: export, wipe, import, hostile rows (12 checks)
```

## Tests

- 17 unit tests cover validation, date math, timeline, statistics, trends, summary, import and export, corrupt storage and that Arabic and English keys match.
- A Chrome click-through (puppeteer-core) drives the real UI: language switch and RTL, form validation, add, edit, delete and undo, filters, search, persistence after reload, chart, summary ranges, print styles, backup import, 300 long entries without layout overflow, HTML injection staying inert, and offline start. It was run against the live GitHub Pages URL as well as locally.

## Honest limits

- **Not medical advice** and not a diagnosis. It stores what you write down and does arithmetic on it.
- **Data lives in one browser on one device.** Clearing site data, private browsing or a new phone loses it. There is no sync and no account. Export a backup to keep it.
- GitHub Pages is a demo host. For real personal health data, run it from your own device or host.
- The trend label is a simple comparison of the first and second half of your entries, not a clinical measure.
- No reminders or notifications. Dates are your device's local calendar dates.
- Printing relies on your browser's print dialog, so the PDF look depends on the browser.

## License

MIT


## Demo / portfolio project

Static GitHub Pages site. Data stays in your browser. Sample data is fictional and results are not professional, legal, medical or financial advice.

By Yousef Khames · من تطوير يوسف خميس
