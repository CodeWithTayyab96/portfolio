# FocusForge

A free study focus timer for students. Pick one task, run a focus session, take a break, and watch your week fill up.

**Live:** https://tayyabimran.cv/portfolio/

## Features

- Presets: Sprint 15, Classic 25, Deep 50 and Exam 90, plus fully custom focus, break and long break lengths
- Task list with estimated sessions; finishing a focus session counts toward the task
- Daily goals for minutes and sessions, with progress bars
- Ambient sound generated in the browser with WebAudio: rain, ocean, brown noise, white noise and fireplace. No audio files, no downloads
- 7, 14 or 30 day chart with a daily goal line, totals, average, active days and best day
- Session history with per-session delete, CSV export, JSON backup and import
- Settings that persist on the device: auto start breaks or focus, sound, notifications, theme, ambient choice and volume
- Keyboard shortcuts: Space, R, S, 1/2/3, N, A, T and ? for help
- Installable PWA with a service worker, so it works offline after the first load
- Accurate timer based on end time, plus skip and +1 minute controls
- No account, no ads, no tracking. Data stays in your browser (localStorage)

## Tech

Plain HTML, CSS and JavaScript. No frameworks, no build step, no API keys. Hosted on GitHub Pages.

## Run locally

Open `index.html` in a browser, or serve the folder:

```bash
python3 -m http.server 8000
```

Built by Muhammad Tayyab Imran - https://tayyabimran.cv

## Desktop app (Windows)

Python + PySide6 version in `desktop/`, with no-admin social media blocking during focus. See `desktop/README.md`.
