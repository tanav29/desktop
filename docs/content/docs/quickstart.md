---
title: Quickstart
description: Launch named Linux desktops, open noVNC, and give an agent access to the daemon.
---

Apps run as root in Docker with outbound network access by default. Use
`--workspace` for an editable copy of task files. Use `--bind-workspace` when
the desktop should edit an original host folder directly.
[Security model](/docs/self-hosting#security-model)

## Launch a named desktop

With [Docker](https://docs.docker.com/get-docker/) running and Node.js 20 or newer available, run:

```sh
npx @10xdevs/desktop new --name research --cpus 2 --memory 3g
```

The launcher builds the image the first time and reuses it for later desktops.
It reports elapsed time for each startup phase and displays the path to the
full build log when building. `Ready` means the published API health endpoint
and noVNC page have responded. Keep the printed API bearer token and noVNC
password private.

## Open the desktop

Open the printed noVNC URL and enter the viewer password. You can see and
interact with the same JWM session your agent controls.

## Connect your agent

On the Docker host, give your agent the commands printed by `new` to check
health, save a JPEG of the screen, and list `/workspace`. They look up the
endpoint and API token using the container ID.

For direct API access, point your agent at the printed URL and tell it to
read `GET /`. The response includes the `instructions` guide. Replace
`49152` with your printed API port:

```sh
curl http://127.0.0.1:49152/
curl http://127.0.0.1:49152/api/identity
```

In PowerShell, use `curl.exe`. These two endpoints are available without a
token. Supply the bearer token through your agent's secret configuration
for desktop actions, shell commands, and screenshots.

For a TypeScript client, see the [SDK reference](/docs/sdk).

## Add another desktop

Run:

```sh
npx @10xdevs/desktop new --name coding --cpus 1.5 --memory 4g
```

Use its printed URL and token to connect a second agent. Both desktops run
independently and write to separate host workspaces.

```sh
docker stop desktop-research
docker start desktop-research
```

Stopping and starting keeps the same container and workspace. After you remove
a container, launching the same name again reuses its workspace by default.
To discard a finished test desktop and its workspace, follow the
[cleanup steps](/docs/docker#remove-a-finished-desktop). For remote access, see
[Self-hosting and security](/docs/self-hosting).
