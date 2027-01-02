# Desktop

Run multiple Linux desktops on your machine or self-host them on a server you
control. Each desktop is a Docker container with a JWM desktop, a noVNC viewer,
and an HTTP daemon that lets agents operate the whole desktop.

## Security model

Each desktop uses Docker container isolation. Apps and API commands run as
root inside the container, and outbound network access follows the Docker
host's network policy. The launcher binds the API and viewer to localhost.

`--workspace` copies files, including dotfiles, into a separate workspace
that the desktop can read and modify. `--bind-workspace` gives the desktop
read-write access to the original host directory. Give the desktop only
the files it needs and share its credentials with trusted agents.

See the [security model and remote access guide](docs/content/docs/self-hosting.md#security-model).

## Start two local desktops

Install and start Docker, install Node.js 20 or newer, then run:

```sh
npx @10xdevs/desktop new --name research --cpus 2 --memory 3g
npx @10xdevs/desktop new --name coding --core
```

The launcher builds the image on first use and reports elapsed time as it
starts the desktop. When it reports `Ready`, the API health check and noVNC
page have responded. Open the printed noVNC URL and enter its password. Build
details are saved to the log path shown during the build.
Use the desktop's **Apps** menu to open a terminal, workspace, or browser.
The default image includes Chromium. Use `--core` for tasks that only need
the desktop and agent tools. With Compose, set `DESKTOP_TARGET=core` in `.env`.
Pass `--build` when creating a desktop to refresh an existing local image.

Each desktop has its own ports, configurable CPU and memory limits, and a
workspace at `.desktop-workspaces/<name>` in your current directory mounted as
`/workspace`. Removing a container keeps its workspace on the host.

To start a desktop with a copy of a local repo, run:

```sh
npx @10xdevs/desktop new --workspace ./repo
```

The CLI generates a name from the source folder unless you pass `--name`.
Files edited in the desktop are saved in its workspace copy. To mount an
existing folder directly, use `--name <name> --bind-workspace <dir>`.

Use `npx @10xdevs/desktop ls` to see running desktops and their container IDs.
Use `npx @10xdevs/desktop info <id>` to look up a desktop's status, published
API and noVNC URLs, and workspace.
Use `npx @10xdevs/desktop kill <id>` to stop a desktop. Its container and
workspace are kept, so you can restart it with `docker start <id>`.
For a finished test, run `docker container rm <id>` after stopping it, then
delete the disposable workspace folder manually.
[Remove a finished desktop](docs/content/docs/docker.md#remove-a-finished-desktop)

Run `npx @10xdevs/desktop` for the command overview. To give an agent a
standalone skill for managing and controlling multiple desktops, save the
CLI's skill output with `npx @10xdevs/desktop skill > SKILL.md`.

See the [Docker guide](docs/content/docs/docker.md#run-multiple-computers) for fixed
ports, workspace settings, and lifecycle commands.

## Connect an agent

On the Docker host, copy the three commands printed by `new` to check health,
save a desktop screenshot, and list `/workspace`. The commands use the
container ID to look up the endpoint and authenticate automatically.

Give your agent the desktop's API URL and supply that desktop's bearer token
through its secret configuration for direct HTTP or SDK access. The `GET /` response
includes health information and a Markdown guide to operating the desktop.

| What the agent can do | Daemon endpoint |
| --- | --- |
| Launch GUI apps and run shell commands | `POST /api/create`, `POST /api/cmd` |
| Focus a window, type, paste, click, and drag in one request | `POST /api/actions` |
| Inspect windows and capture the current screen | `GET /api/windows`, `GET /api/observe` |
| Save screenshots and build recordings | `POST /api/screenshot`, `POST /api/record/build` |

Use any HTTP client or build the [TypeScript SDK](sdk/README.md) from source.
See the [Daemon API reference](docs/content/docs/daemon.md) for request and
response examples.

## Self-host and secure your desktops

Run the same launcher on a Docker host and reach each desktop through an SSH
tunnel. The launcher binds the API and noVNC ports to the host's loopback
interface and generates separate per-desktop credentials by default.

The bearer token grants full desktop access, including commands that run as
root inside the container. Give it to trusted agents and mount only a
dedicated workspace. The included Compose file publishes its ports on all
interfaces and leaves credentials unset by default. Follow the
[self-hosting guide](docs/content/docs/self-hosting.md) for encrypted remote
access and a loopback-only Compose configuration.

## Project source and maintenance

The image, launcher, daemon, SDK, and docs are developed in this public
repository. Recent changes added authenticated named desktops, configurable
resource limits, and agent instructions directly from the daemon. Follow the
[commit history](https://github.com/tanav29/desktop/commits/main/) or open an
[issue](https://github.com/tanav29/desktop/issues) to report a bug or suggest an
improvement.

| Directory | What it contains |
| --- | --- |
| [`daemon/`](daemon/) | Python HTTP daemon for desktop control |
| [`novnc/`](novnc/) | Browser viewer assets |
| [`sdk/`](sdk/) | TypeScript client for the daemon |
| [`docs/`](docs/) | Documentation site and Markdown guides |
