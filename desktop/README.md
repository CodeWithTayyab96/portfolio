# FocusForge Desktop (Windows)

Python desktop version of FocusForge, with the feature the web version cannot do: blocking social media during focus, with no admin rights.

## Run

```bash
pip install -r requirements.txt
python app.py
```

## Features

- Presets Sprint 15, Classic 25, Deep 50, Exam 90, plus custom focus and break lengths
- Task list with estimated sessions, daily goal bar, streak, 7 day chart, session history (JSON on your PC)
- Focus guard: starting a focus session starts a local proxy on 127.0.0.1:8899 and points the Windows per-user proxy at it. Instagram, Facebook, X and TikTok get blocked, YouTube is an optional toggle, and the blocklist is editable
- No admin, no certificate, no TLS interception. Your previous proxy settings are saved and restored when focus ends, you pause, or the app closes

## Honest limits

This is a focus guard, not an unbreakable lock. It filters apps that honour the Windows per-user proxy: Chrome, Edge and many Electron apps. Telegram, games and some native apps ignore it, and a VPN bypasses it. A strict mode with a signed admin helper is planned later.

## Tests

```bash
python -m unittest discover -s tests
```

Built by Muhammad Tayyab Imran - https://tayyabimran.cv
