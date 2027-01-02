---
title: Introduction
description: Create multiple Linux desktops locally or on your own server and give agents full desktop control.
---

**Desktop** runs Linux desktops in Docker on your laptop or a server you
manage. Create a named desktop for each agent or task, then connect your
agent to its HTTP daemon. Open the same desktop in noVNC to watch or take
over in your browser.

## What ships with Desktop

| Component | What it does |
| --- | --- |
| [Desktop image](/docs/image) | Runs Debian, JWM, Chromium, and desktop automation tools |
| [Named launcher](/docs/docker#run-multiple-computers) | Creates desktops with independent workspaces, ports, credentials, and resource limits |
| [HTTP daemon](/docs/daemon) | Runs shell commands, launches apps, controls keyboard and mouse, and captures screenshots and recordings |
| [TypeScript SDK](/docs/sdk) | Calls the daemon from Node.js and supplies frames for vision models |
| [noVNC viewer](/docs/quickstart#open-the-desktop) | Lets you see and interact with the desktop in a browser |

## Choose where to run it

- **On your machine.** Start one or more named desktops and connect through
  localhost. [Quickstart](/docs/quickstart)
- **On your own server.** Keep the API and viewer on loopback and forward
  them over SSH. [Self-hosting and security](/docs/self-hosting)

The launcher generates a bearer token for the agent and a separate noVNC
password for you. A bearer token gives an agent full access to its desktop
and mounted workspace. Commands run as root inside the container, which can
make outbound connections under the host's Docker network policy.
`--workspace` gives the agent a copy of task files, while
`--bind-workspace` lets it edit an original host directory directly.
[Security model](/docs/self-hosting#security-model)

## Project development

The launcher, image, daemon, SDK, and docs are maintained in a public
repository. Recent updates added authenticated named desktops and a guide
that agents can read directly from the daemon. Follow changes in the
[commit history](https://github.com/tanav29/desktop/commits/main/) or share
feedback through [GitHub issues](https://github.com/tanav29/desktop/issues).
