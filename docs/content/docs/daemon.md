---
title: Daemon API
description: Control the desktop over HTTP, from shell commands and app launches to keyboard, mouse, and screenshots.
---

The daemon (`daemon/daemon.py`) is the computer's control plane: a small HTTP
server written with the Python standard library only, started by the entrypoint,
listening on `0.0.0.0:8095` (override with `API_PORT`). It handles shell quoting
and process-group cleanup for you, so callers never wrangle either.

Use the TypeScript SDK or call the daemon directly from an agent or any HTTP
client. An agent can launch apps, send keyboard and mouse input, inspect windows,
and capture the screen through the same API.

## Security

The daemon runs commands as root inside the container. The launcher publishes
the API on localhost and sets a bearer token for each desktop. With Compose,
set `DESKTOP_TOKEN` to require `Authorization: Bearer <token>` for desktop
commands and data. `GET /`, `GET /api/identity`, `GET /api/health`, and its
`/health` alias remain readable without a token. A missing or wrong token
returns `401` on protected endpoints. See [Self-hosting and security](/docs/self-hosting)
for private network access and the separate noVNC password.

## Agent instructions

Give an agent the daemon's base URL, configure its bearer token as a secret,
and tell it to read `GET /`. The JSON
response includes a Markdown `instructions` field covering authentication,
app launches, screen observation, input, and output files. The response also
includes desktop health and returns `503` with the guide when the display is
unavailable.

## Endpoints

All JSON unless noted.

| Method | Path | Body / Query | Returns |
|---|---|---|---|
| GET | `/` | — | Health fields and an `instructions` string |
| GET | `/api/identity` | — | `{"name": "research"}` |
| GET | `/api/health` | — | `{"ok": true, "display": ":99"}` · 503 when X is down |
| POST | `/api/cmd` | `{"cmd", "timeoutMs"?}` | `{"exit", "stdout", "stderr"}` |
| POST | `/api/create` | `{"command", "title"?, "waitMs"?}` | `{"pid", "log", "windowFound", "message", ...}` |
| POST | `/api/kill` | `{"title"}` | `{"ok": true}` |
| POST | `/api/actions` | `{"actions": [...]}` | `{"ok", "failedAt"?, "steps", "state"}` |
| POST | `/api/type` | `{"text", "delayMs"?}` | `{"exit", "stdout", "stderr"}` |
| POST | `/api/key` | `{"keys"}` | `{"exit", "stdout", "stderr"}` |
| POST | `/api/mouse` | `{"x", "y"}` | `{"exit", "stdout", "stderr"}` |
| POST | `/api/click` | `{"button"?, "x"?, "y"?}` | `{"exit", "stdout", "stderr"}` |
| POST | `/api/windows` | `{}` | `{"windows": ["Name", ...]}` |
| POST | `/api/screenshot` | `{"name"?}` | `{"path", "exit", "stdout", "stderr"}` |
| GET | `/api/observe` | `?width=&quality=` | `image/jpeg` bytes |
| GET | `/api/pointer` | — | `{"x", "y", "click": {"x","y","button","at"}}` |
| POST | `/api/record/capture` | `{"sessionId", "quality"?}` | Captures a frame for a recording |
| POST | `/api/record/build` | `{"sessionId"}` | Builds a GIF and returns its API-relative URL |
| POST | `/api/share` | `{"what", "sessionId"?, "label"?}` | Returns a screenshot or recording URL in `media.url` |
| GET | `/api/media/recordings/<sessionId>/session.gif` | — | `image/gif` bytes |
| GET | `/api/media/shots/<name>` | — | `image/png` bytes |

Download returned media URLs from the desktop API with the same bearer token
when authentication is enabled.

For direct calls to `POST /api/create`, `title` identifies the worker. Set the
app's window title in its command when you plan to wait for or focus it, for
example `xterm -title demo`. The TypeScript SDK adds this flag for xterm.

A successful response confirms that the process was launched. `windowFound`
reports whether a matching window was visible at the end of the check.
Omit `waitMs` for a single check, or pass up to 15,000 milliseconds to give the
window time to open. If `windowFound` is false for a GUI app, use `wait_for`
before focusing the window or sending input. Headless commands can complete
without opening any window.

## `POST /api/actions`

The primary control surface. The daemon runs a whole input sequence in-container
and answers once — one round-trip per *task*, not per keystroke. The SDK's
`mouse`/`click`/`type`/`key` helpers are one-element calls into it.

Open Chromium first. Use your desktop's published API port and set
`DESKTOP_TOKEN` in your shell to its bearer token.

```bash
curl -sS http://127.0.0.1:8095/api/actions \
  -H "Authorization: Bearer $DESKTOP_TOKEN" \
  -H 'Content-Type: application/json' -d '{
  "actions": [
    {"do": "wait_for", "window": "Chromium", "timeoutMs": 20000},
    {"do": "focus",    "window": "Chromium"},
    {"do": "key",      "keys": "ctrl+l"},
    {"do": "type",     "text": "example.com"},
    {"do": "key",      "keys": "Return"},
    {"do": "wait",     "ms": 2500}
  ]}'
```

### Vocabulary

| `do` | Args | Notes |
|---|---|---|
| `move` | `x, y` | Absolute pointer move |
| `click` | `button=1, x?, y?, count=1` | Moves first when `x`/`y` given |
| `drag` | `x1, y1, x2, y2` | Hops through the midpoint so motion-watching apps see it |
| `scroll` | `dir: up\|down, amount=3` | Wheel buttons 4/5 |
| `type` | `text, delayMs=12` | Real keystrokes |
| `key` | `keys, count=1` | xdotool key syntax (`ctrl+shift+t`) |
| `paste` | `text` | Uses the focused app's paste shortcut, including Shift+Insert in xterm |
| `focus` | `window` | search → `windowactivate --sync` |
| `wait` | `ms` | Sleep between steps |
| `wait_for` | `window, timeoutMs=15000` | Polls in-container — no round-trips |

Limits: max **32 actions** per call, **120 s** total budget.

Execution stops at the first failure and the response says exactly where:

```json
{"ok": false, "failedAt": 3,
 "steps": [{"i": 0, "do": "focus", "ok": true}, "...",
           {"i": 3, "do": "click", "ok": false, "note": "..."}],
 "state": {"pointer": [812, 61], "focused": "Chromium"}}
```

Free text (`text`, `window`) reaches xdotool through environment variables,
never interpolated into a shell string — payloads containing `$(…)`, backticks
or quotes are typed literally rather than executed.

## Pointer state

`GET /api/pointer` returns where the pointer *actually* is plus the last click.
Xvfb has no hardware cursor, so a VNC viewer cannot show it — this endpoint is
the only way to know, and it's what overlays draw on top of live views.

## Health checks that don't lie

`GET /api/health` probes the real X display (`xdpyinfo`) and returns 503 when
it's down — a static noVNC page alone is not proof of a working desktop.

```bash
curl -sf http://localhost:8095/api/health && echo online
```
