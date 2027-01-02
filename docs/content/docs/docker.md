---
title: Docker Setup
description: Compose anatomy, lifecycle commands, environment variables, and running multiple computers.
---

Use the [named launcher](#run-multiple-computers) to start multiple desktops or
manage containers directly with Docker Compose.

## Prerequisites

- [Docker](https://docs.docker.com/get-docker/) with Compose v2
  (Docker Desktop includes both)
- Enough Docker memory for your workload (the default per-desktop cap is 3 GB)

## Lifecycle

The checked-in Compose file publishes both ports on all interfaces with
credentials unset by default. See [Self-hosting and security](/docs/self-hosting#use-docker-compose)
for loopback bindings and authentication before starting it on a shared
network or server.

```bash
docker compose up -d --build   # build + start (first boot builds the image)
docker compose down            # stop and remove container (image kept)
docker compose logs -f         # watch the boot: Xvfb → JWM → x11vnc → websockify → daemon
docker compose ps
```

First build takes a few minutes; every start after that is seconds. Wait for
`healthy` in `docker compose ps`, then open <http://localhost:6080/vnc.html>.

## Reset semantics

- `./workspace` on your host **persists** across restarts and rebuilds — it's
  mounted at `/workspace` in the container.
- Everything else (installed packages, desktop state, window layout) is
  disposable:

```bash
docker compose down && docker compose up -d    # fresh computer, same files
```

The container also restarts itself (`restart: unless-stopped`) if any part of
the desktop stack dies — the entrypoint exits on purpose so tini/compose can
bring the whole box back up cleanly.

## Configure a desktop

Set these environment variables before `docker compose up -d --build`, or put
them in a `.env` file beside `docker-compose.yml` (see `.env.example`).

| Variable | Default | Purpose |
|---|---|---|
| `DESKTOP_NAME` | `default` | Name reported to the agent; use a unique name per desktop |
| `DESKTOP_TARGET` | `desktop` | Image target. Set `core` to omit Chromium |
| `DESKTOP_TOKEN` | unset | Require a bearer token for API access |
| `DESKTOP_VNC_PASSWORD` | unset | noVNC password of eight characters (letters, digits, `+` or `-`) |
| `DESKTOP_MEMORY_LIMIT` | `3g` | Maximum container memory, for example `4g` or `2048m` |
| `DESKTOP_CPUS` | `2` | Maximum CPU time in cores; fractional values such as `1.5` are allowed |
| `DESKTOP_API_PORT` | `8095` | Host port for the daemon |
| `DESKTOP_VNC_PORT` | `6080` | Host port for the viewer |
| `DESKTOP_WORKSPACE` | `./workspace` | Host directory mounted at `/workspace` |
| `GH_TOKEN` | empty | Git auth and GitHub API access inside the container |
| `GIT_AUTHOR_NAME` / `GIT_AUTHOR_EMAIL` | `eve-agent` / `eve@agent.local` | Commit identity |
| `GIT_COMMITTER_NAME` / `GIT_COMMITTER_EMAIL` | same as author | Commit identity |

The memory setting is a cap, not an allocation or a guarantee. Total host RAM
is determined by the machine and, with Docker Desktop, its configured resource
limits. Choose caps that fit the available Docker resources; running several
desktops requires enough resources for their combined workload. Use
`docker compose ps` and `docker stats` to inspect running containers.

To change a desktop's settings, update the environment and run `docker compose
up -d` again with the same project name. Compose recreates the container when
its configuration changes; files in the mounted workspace persist.

## Run multiple computers

Run the launcher with Docker running and Node.js 20 or newer.

```sh
npx @10xdevs/desktop new --name research --api-port 8095 --cpus 2 --memory 3g
npx @10xdevs/desktop new --name coding --api-port 8096 --cpus 1.5 --memory 4g
```

Each desktop keeps running in the background after `new` exits. Docker assigns
free localhost ports when you omit `--api-port` or `--vnc-port`.
Pass `--core` for tasks that do not need Chromium. The launcher builds the
selected image on first use and reuses it for later launches. It prints
elapsed startup phases and reports `Ready` after checking the API and noVNC.
Add `--build` after changing the image or daemon. Each desktop gets a bind-mounted
workspace at `.desktop-workspaces/<name>` in the current directory by default.
Desktop commands run as root inside the container, so package installation and
other administrative work can run directly.

```sh
npx @10xdevs/desktop new --workspace ./repo
```

`--workspace` copies the source directory's contents, including dotfiles, into
the desktop's workspace. It skips the launcher's `.desktop-workspaces` directory
if it falls inside the source. The CLI generates a name from the source folder
unless you pass `--name`. Changes made in `/workspace` stay in the copy.

Use `--name <name> --bind-workspace <dir>` for a direct mount. Edits to that
workspace are reflected in the mounted host directory.

Use the API token printed at launch, or provide a different token per desktop via
`--token` or `DESKTOP_TOKEN`. Open the printed noVNC URL and enter the separate
viewer password. The SDK connects using the published API port and token.

Run `npx @10xdevs/desktop ls` to find a running desktop's container ID. Run
`npx @10xdevs/desktop info <id>` with its short or full ID to find its status,
published API and noVNC URLs, and workspace.

Run `npx @10xdevs/desktop kill <id>` with the short or full ID to stop a
desktop. You can restart the same container with `docker start <id>`.

```ts
import { Desktop } from "computer-use-sdk";

const research = new Desktop({ port: 8095, token: process.env.RESEARCH_TOKEN });
const coding = new Desktop({ port: 8096, token: process.env.CODING_TOKEN });
console.log(await research.cmd("whoami"));
```

```sh
docker logs desktop-research
docker stop desktop-research
docker start desktop-research
docker port desktop-research
```

With Compose, give each desktop its own `-p` project name and set
`DESKTOP_NAME`, `DESKTOP_API_PORT`, `DESKTOP_VNC_PORT` and `DESKTOP_WORKSPACE` per
project. Set `DESKTOP_TOKEN` for API authentication and `DESKTOP_VNC_PASSWORD`
to allow viewer connections from outside the container when a token is set.

Give each agent the API URL and token for its assigned desktop. Use
`GET /api/identity` to check the name and `GET /` for agent instructions.
Open the launcher's noVNC URLs to switch between desktops in your browser.

## Remove a finished desktop

1. Find the container ID with `npx @10xdevs/desktop ls`. For a desktop you
   already stopped, find its ID with `docker container ls -a`.
2. Record the host workspace path with `npx @10xdevs/desktop info <id>`. Save
   any files you want to keep, then run `npx @10xdevs/desktop kill <id>` if the
   desktop is still running. Stopping keeps the container and workspace
   available for restart.
3. Run `docker container rm <id>` to remove the stopped container and its
   container-local files. Docker keeps the image and the mounted workspace.
4. If the workspace was a disposable default folder or a copy made with
   `--workspace`, delete that folder after checking it matches the path from
   step 2. Keep original directories supplied with `--bind-workspace`.

For example, if `info` reported the disposable folder
`.desktop-workspaces/research` under your current directory, delete it with
`rm -r -- .desktop-workspaces/research` on Linux or macOS, or
`Remove-Item -LiteralPath .desktop-workspaces/research -Recurse` in PowerShell.

## Verifying health

```bash
curl -sf http://localhost:6080/vnc.html >/dev/null && echo viewer-ok
curl -sf http://localhost:8095/api/health          # {"ok":true} only when X answers
docker compose exec desktop pgrep -x jwm   # desktop process alive
```

The image healthcheck requires both the viewer page and the daemon health
endpoint, so a dead desktop fails `docker ps` instead of passing with a static
page.

## Tips

- Chromium is the memory hog — raise `DESKTOP_MEMORY_LIMIT` if you see OOM kills.
- Watch first boot with `docker compose logs -f`; you should see the chain
  Xvfb → JWM → x11vnc → websockify → daemon come up in order.
- For manual GUI poking via `docker exec`, remember `DISPLAY=:99`.
