---
title: Self-hosting and security
description: Run desktops on your own Docker host and connect privately over SSH.
---

## Security model

- **Container isolation and root.** Each desktop has its own processes and
  writable container filesystem. Desktop apps and API commands run as root
  inside the container. The default Chromium image runs Chromium with its
  sandbox disabled. Use a trusted Docker host and trusted agents, and keep
  the Docker socket and host credentials outside the workspace. [Docker Engine security](https://docs.docker.com/engine/security/)
- **Workspace copy.** `--workspace <dir>` copies the source contents, including
  dotfiles, into a separate `.desktop-workspaces/<name>` directory and mounts
  that copy at `/workspace`. The desktop reads and edits the copy. Choose a
  source directory containing only files the agent should be able to read.
- **Direct workspace mount.** `--bind-workspace <dir>` mounts the original
  directory read-write at `/workspace`. Edits and deletions inside the desktop
  affect the host files immediately. [Docker bind mounts](https://docs.docker.com/engine/storage/bind-mounts/)
- **Network access.** The launcher binds incoming API and viewer connections
  to the Docker host's loopback interface. Container programs can still make
  outbound connections under the Docker host's network policy. Use the SSH
  tunnel below for private remote access. [Docker networking](https://docs.docker.com/engine/network/)

## Launch on your server

On a server you manage with Docker running and Node.js 20 or newer available,
launch a named desktop with fixed host ports:

```sh
npx @10xdevs/desktop new --name research --api-port 8095 --vnc-port 6080 --cpus 2 --memory 3g
```

The launcher publishes both services on the server's loopback interface.
Save the printed bearer token and noVNC password in your secret store. For
each additional desktop on the same host, use a unique name and a different
pair of ports, or let Docker pick free ports.

## Connect over SSH

From the machine where your agent or browser runs, forward both ports. Replace
`user@your-server` with your SSH login:

```sh
ssh -N -o ExitOnForwardFailure=yes -L 127.0.0.1:18095:127.0.0.1:8095 -L 127.0.0.1:16080:127.0.0.1:6080 user@your-server
```

Leave the SSH session running. Open
<http://127.0.0.1:16080/vnc.html> and enter the viewer password. Configure the
agent to use `http://127.0.0.1:18095` and supply the bearer token through its
secret configuration. Check the desktop's name with:

```sh
curl http://127.0.0.1:18095/api/identity
```

SSH encrypts the connection to the server. The daemon and viewer themselves
serve plain HTTP on loopback. Files written to `/workspace` stay on the Docker
host. Retrieve them separately over SSH if you need a local copy.

## What the credentials protect

| Control | Behavior |
| --- | --- |
| API bearer token | Required for desktop actions, shell commands, screen capture, and other protected requests. The root instructions, health, and identity can be read without it. |
| noVNC password | Separate credential for viewing and operating the desktop in a browser. |
| Per-desktop workspace and limits | Each named container has its own workspace by default and independent CPU and memory caps. |

The API token grants full access to its container and mounted files. Keep
both ports off the public internet.

The SDK's optional `live()` viewer starts a separate HTTP server without
authentication. If you use it, restrict access with the machine's firewall.
The noVNC viewer over SSH uses the desktop's viewer password.

## Use Docker Compose

The checked-in Compose file publishes the API and viewer on all host interfaces
and leaves both credentials unset by default. Before starting it on a server,
replace the service's `ports` block with:

```yaml
ports:
  - "127.0.0.1:${DESKTOP_VNC_PORT:-6080}:6080"
  - "127.0.0.1:${DESKTOP_API_PORT:-8095}:8095"
```

Set a unique `DESKTOP_TOKEN` and a separate `DESKTOP_VNC_PASSWORD` before running
`docker compose up -d --build`. The viewer password must be eight characters
using letters, digits, `+`, or `-`. If you set only the API token, the viewer
binds to loopback inside the container and is unreachable through the host
port. For multiple Compose instances, use a unique project name, ports,
credentials, and workspace per desktop. See [Docker setup](/docs/docker).
