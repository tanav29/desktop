---
name: desktop-automation
description: Create, manage, and automate multiple containerized Linux desktops with the @10xdevs/desktop CLI and HTTP API.
---

# Desktop automation

Use this skill to create and operate separate Linux desktops for tasks. The host needs Node.js 20 or newer and a running Docker daemon. Run the CLI on the Docker host from the directory where you want its workspaces stored.

## CLI

```sh
npx @10xdevs/desktop                              # command overview
npx @10xdevs/desktop new --name research          # create and start
npx @10xdevs/desktop new --name coding --core     # another desktop, without Chromium
npx @10xdevs/desktop new --workspace ./repo       # create a copy of a directory
npx @10xdevs/desktop ls                           # list running desktops and IDs
npx @10xdevs/desktop info <id>                    # status, endpoints, workspace
npx @10xdevs/desktop kill <id>                    # stop, preserving container and workspace
npx @10xdevs/desktop skill                        # print this skill
npx @10xdevs/desktop --help                       # all creation options
```

`new` accepts `--name`, `--token`, `--cpus`, `--memory`, `--api-port`, `--vnc-port`, `--workspace`, `--bind-workspace`, `--core`, and `--build`. The `new` command can be omitted when passing creation options. `--workspace` copies a directory and generates a name unless one is supplied; `--bind-workspace` mounts a directory directly and requires a name. The two workspace options are mutually exclusive. Default workspaces are stored in `.desktop-workspaces/<name>` and mounted at `/workspace`.

## Manage multiple desktops

Create a desktop per independent task, with a distinct name. Docker chooses separate loopback ports by default. Record each creation output's ID, API URL, bearer token, noVNC URL, and viewer password securely; generated credentials are printed at creation and `info` does not recover them. Alternatively provide `--token` or set `DESKTOP_TOKEN` before creation. Keep each desktop's credentials and endpoint associated with its ID. Never expose tokens in task output or share them with untrusted parties.

Use `ls` and `info <id>` to find a running desktop and its endpoint. IDs are Docker container IDs or unique prefixes, not names. `kill <id>` stops the desktop without deleting its container or workspace; restart it with `docker start <id>`. Check readiness via `GET /api/health` before operating it.

For a finished test desktop, use `info <id>` to record the workspace path, stop it with `kill <id>`, then run `docker container rm <id>`. This removes container-local state and keeps the mounted files. Delete a disposable `.desktop-workspaces/<name>` folder separately after checking its path and saving any needed files. Keep original directories supplied through `--bind-workspace`.

Docker isolates each desktop's processes and writable container filesystem.
Commands run as root inside the container, with outbound network access
subject to the host's policy. A workspace copy exposes every copied file,
including dotfiles. A direct bind gives the desktop read-write access to the
original host directory. Use task-specific files and trusted agents.

## Control a desktop

On the Docker host, copy the commands printed by `new`. They look up the
desktop's API settings using its container ID.

```sh
npx @10xdevs/desktop agent <id> health
npx @10xdevs/desktop agent <id> observe desktop.jpg
npx @10xdevs/desktop agent <id> cmd "ls /workspace"
```

Open the saved JPEG to inspect the desktop. Use a fresh filename each time
you capture the screen.

The CLI manages desktop lifecycle; the desktop's HTTP daemon controls apps and input. For each desktop, use its own API URL and token. `GET /` returns current agent instructions, and `GET /api/health` reports readiness. Send `Authorization: Bearer <token>` to protected endpoints; the daemon can run commands as root inside the container. Use a trusted secret mechanism for tokens.

For example, after setting `DESKTOP_API` to the selected desktop's API URL and `DESKTOP_TOKEN` to its token:

```sh
curl -fsS "$DESKTOP_API/"
curl -fsS "$DESKTOP_API/api/cmd" \
  -H "Authorization: Bearer $DESKTOP_TOKEN" -H 'Content-Type: application/json' \
  -d '{"cmd":"ls /workspace"}'
curl -fsS "$DESKTOP_API/api/create" \
  -H "Authorization: Bearer $DESKTOP_TOKEN" -H 'Content-Type: application/json' \
  -d '{"command":"xterm -title task","title":"task","waitMs":2000}'
curl -fsS "$DESKTOP_API/api/actions" \
  -H "Authorization: Bearer $DESKTOP_TOKEN" -H 'Content-Type: application/json' \
  -d '{"actions":[{"do":"wait_for","window":"task"},{"do":"focus","window":"task"},{"do":"paste","text":"pwd"},{"do":"key","keys":"Return"}]}'
curl -fsS "$DESKTOP_API/api/observe" \
  -H "Authorization: Bearer $DESKTOP_TOKEN" -o desktop.jpg
```

Inspect the returned `exit` for commands and `ok` and `failedAt` for action batches. Observe the screen before and after interactions. Actions include `move`, `click`, `drag`, `scroll`, `type`, `key`, `paste`, `focus`, `wait`, and `wait_for`; batches allow up to 32 actions and 120 seconds. `POST /api/screenshot` with `{"name":"result.png"}` saves an image to the workspace. Use `GET /` for the daemon's current guidance and keep artifacts in `/workspace` when they should persist on the host.
