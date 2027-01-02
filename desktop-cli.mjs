#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { closeSync, cpSync, mkdirSync, mkdtempSync, openSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const project = fileURLToPath(new URL(".", import.meta.url));
const version = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8")).version;
const usage = `Usage: npx @10xdevs/desktop <command> [options]

Commands:
  new                 Create and start a desktop
  ls                  List running desktops
  info <id>           Show a desktop's status and endpoints
  kill <id>           Stop a desktop
  agent <id> health   Check desktop health
  agent <id> observe <file>
                      Save a JPEG of the desktop to a new local file
  agent <id> cmd <command>
                      Run a shell command inside the desktop
  skill               Print the desktop automation SKILL.md

Examples:
  npx @10xdevs/desktop new --name research
  npx @10xdevs/desktop new --workspace <dir>
  npx @10xdevs/desktop info <id>
  npx @10xdevs/desktop skill > SKILL.md

The new command may be omitted when passing creation options.
kill stops the desktop and keeps its container and workspace.
To clean up, record the workspace with info <id>, stop with kill <id>, and run
docker container rm <id>. Delete disposable .desktop-workspaces folders separately.
The agent commands use the selected desktop's API settings from local Docker.

Create options:
  --name <name>       Desktop name (required unless --workspace is used)
  --token <token>     API bearer token (otherwise use DESKTOP_TOKEN or generate one)
  --cpus <count>      CPU limit (default: 2)
  --memory <size>     Memory limit (default: 3g)
  --api-port <port>   Host API port (default: Docker assigns one)
  --vnc-port <port>   Host noVNC port (default: Docker assigns one)
  --workspace <dir>   Copy a host directory into a new desktop workspace
  --bind-workspace <dir>
                      Mount a host directory directly as the workspace
  --core              Use the smaller image without Chromium
  --build             Rebuild the desktop image before starting
  --help, -h          Show this help`;

const apiPort = "8095/tcp";
const vncPort = "6080/tcp";
const desktopFormat = `{"id":{{json .Id}},"name":{{json .Name}},"status":{{json .State.Status}},"entrypoint":{{json .Path}},"exposed":{{json .Config.ExposedPorts}},"ports":{{json .NetworkSettings.Ports}},"mounts":{{json .Mounts}}}`;

function docker(args, { env = process.env, stdio = ["ignore", "pipe", "pipe"] } = {}) {
  const result = spawnSync("docker", args, {
    cwd: project,
    encoding: "utf8",
    env,
    stdio,
  });
  if (result.error) throw result.error;
  return result;
}

function requireSuccess(result, operation) {
  if (result.status !== 0) {
    throw new Error(result.stderr?.trim() || `${operation} failed (${result.signal ?? result.status})`);
  }
  return result.stdout?.trim();
}

function publish(port, target) {
  if (port !== undefined && (!/^\d+$/.test(port) || Number(port) < 1 || Number(port) > 65535)) {
    throw new Error(`Invalid ${target === 8095 ? "API" : "noVNC"} port: ${port}`);
  }
  return `127.0.0.1:${port ?? ""}:${target}`;
}

function inspectDesktops(ids) {
  const result = docker(["container", "inspect", "--format", desktopFormat, ...ids]);
  const output = requireSuccess(result, "Desktop inspection");
  // Match the shared image configuration used by both the launcher and Compose.
  return output.split(/\r?\n/).map(line => JSON.parse(line)).filter(desktop =>
    desktop.entrypoint === "/usr/local/bin/entrypoint.sh" &&
    Object.hasOwn(desktop.exposed ?? {}, apiPort) &&
    Object.hasOwn(desktop.exposed ?? {}, vncPort)
  );
}

function listDesktops() {
  const ids = requireSuccess(docker([
    "container", "ls", "--quiet", "--no-trunc", "--filter", "status=running", "--filter", `expose=${vncPort}`,
  ]), "Desktop listing");
  const desktops = ids ? inspectDesktops(ids.split(/\s+/)).filter(desktop => desktop.status === "running") : [];
  if (desktops.length === 0) {
    console.log("No running desktops.");
    return;
  }
  console.log("ID\t\tNAME");
  for (const desktop of desktops) {
    console.log(`${desktop.id.slice(0, 12)}\t${desktop.name.slice(1)}`);
  }
}

function endpointUrls(bindings, suffix = "") {
  return (bindings ?? []).map(({ HostIp, HostPort }) => {
    const host = HostIp === "0.0.0.0" ? "127.0.0.1" : HostIp;
    const address = host.includes(":") ? `[${host === "::" ? "::1" : host}]` : host;
    return `http://${address}:${HostPort}${suffix}`;
  });
}

function printEndpoint(label, bindings, suffix = "") {
  console.log(`${label}: ${endpointUrls(bindings, suffix).join(", ") || "not published"}`);
}

function buildImage(image, target, progress) {
  const logPath = path.join(mkdtempSync(path.join(tmpdir(), "desktop-build-")), "build.log");
  progress(`Building image (log: ${logPath})`);
  const log = openSync(logPath, "w", 0o600);
  try {
    requireSuccess(docker(
      ["build", "--progress=plain", "--load", "--target", target, "--tag", image, "."],
      { stdio: ["ignore", log, log] },
    ), "Desktop image build");
  } finally {
    closeSync(log);
  }
}

async function waitForDesktop(ports) {
  const [healthUrl] = endpointUrls(ports[apiPort], "/api/health");
  const [viewerUrl] = endpointUrls(ports[vncPort], "/vnc.html");
  const deadline = performance.now() + 45_000;

  async function probe(url, signal) {
    try {
      const response = await fetch(url, { signal, redirect: "error" });
      await response.body?.cancel();
      return response.ok;
    } catch {
      return false;
    }
  }

  for (let remaining = 45_000; remaining > 0; remaining = deadline - performance.now()) {
    const signal = AbortSignal.timeout(Math.min(1500, Math.ceil(remaining)));
    const [apiReady, viewerReady] = await Promise.all([probe(healthUrl, signal), probe(viewerUrl, signal)]);
    if (apiReady && viewerReady) return true;
    await delay(250);
  }
  return false;
}

function desktopById(id) {
  if (!/^[a-f0-9]{1,64}$/.test(id)) throw new Error("Expected a Docker container ID. Run 'ls' to see desktop IDs.");
  const [desktop] = inspectDesktops([id]);
  if (!desktop || !desktop.id.startsWith(id)) throw new Error(`No desktop found with ID ${id}`);
  return desktop;
}

function showDesktop(id) {
  const desktop = desktopById(id);
  console.log(`ID: ${desktop.id}`);
  console.log(`Name: ${desktop.name.slice(1)}`);
  console.log(`Status: ${desktop.status}`);
  printEndpoint("API", desktop.ports?.[apiPort]);
  printEndpoint("noVNC", desktop.ports?.[vncPort], "/vnc.html");
  const workspace = desktop.mounts?.find(mount => mount.Destination === "/workspace");
  if (workspace) console.log(`Workspace: ${workspace.Source}`);
}

function stopDesktop(id) {
  const desktop = desktopById(id);
  requireSuccess(docker(["container", "stop", desktop.id]), "Desktop stop");
  const shortId = desktop.id.slice(0, 12);
  console.log(`Stopped ${desktop.name.slice(1)} (${shortId})`);
  console.log(`To remove the stopped container, run docker container rm ${shortId}`);
}

async function agentCommand(id, action, argument) {
  const desktop = desktopById(id);
  if (desktop.status !== "running") throw new Error(`Desktop ${id} is ${desktop.status}`);
  const [api] = endpointUrls(desktop.ports?.[apiPort]);
  if (!api) throw new Error(`Desktop ${id} has no published API port`);

  const headers = {};
  if (action !== "health") {
    const env = requireSuccess(
      docker(["container", "inspect", "--format", "{{json .Config.Env}}", desktop.id]),
      "Desktop API configuration lookup",
    );
    const prefix = "DESKTOP_TOKEN=";
    const token = JSON.parse(env)?.find(entry => entry.startsWith(prefix))?.slice(prefix.length);
    if (token) headers.Authorization = `Bearer ${token}`;
  }

  const request = { headers, redirect: "error", signal: AbortSignal.timeout(action === "cmd" ? 125_000 : 15_000) };
  if (action === "cmd") {
    headers["Content-Type"] = "application/json";
    request.method = "POST";
    request.body = JSON.stringify({ cmd: argument });
  }

  const response = await fetch(`${api}/api/${action}`, request);
  if (!response.ok) {
    await response.body?.cancel();
    throw new Error(`Desktop ${action} failed (HTTP ${response.status})`);
  }
  if (action === "observe") {
    writeFileSync(argument, Buffer.from(await response.arrayBuffer()), { flag: "wx", mode: 0o600 });
    console.log(`Saved desktop screenshot to ${argument}`);
    return;
  }
  const result = await response.json();
  console.log(JSON.stringify(result));
  if (action === "cmd" && result.exit !== 0) process.exitCode = 1;
}

function workspaceSource(directory) {
  if (directory === "") throw new Error("--workspace needs a directory");
  const source = realpathSync(directory);
  if (!statSync(source).isDirectory()) throw new Error(`Workspace source is not a directory: ${directory}`);
  return source;
}

function copyWorkspaceContents(source, destination, workspaceRoot) {
  for (const entry of readdirSync(source)) {
    const from = path.join(source, entry);
    const to = path.join(destination, entry);
    const relative = path.relative(from, workspaceRoot);
    if (relative === "") continue;

    // Descend past any ancestors of the workspace root so we can skip the root itself.
    if (relative !== ".." && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative)) {
      mkdirSync(to);
      copyWorkspaceContents(from, to, workspaceRoot);
    } else {
      cpSync(from, to, { recursive: true, verbatimSymlinks: true, force: false, errorOnExist: true });
    }
  }
}

function createWorkspaceCopy(source, workspace) {
  const name = path.basename(workspace);
  const root = path.dirname(workspace);
  mkdirSync(root, { recursive: true });
  const workspaceRoot = realpathSync(root);
  if (path.relative(source, workspaceRoot) === "") {
    throw new Error("Choose a source directory other than the .desktop-workspaces root");
  }

  const destination = path.join(workspaceRoot, name);
  try {
    mkdirSync(destination);
  } catch (err) {
    if (err.code !== "EEXIST") throw err;
    throw new Error(`Workspace already exists at ${destination}. Use a different --name for a new copy.`);
  }
  try {
    copyWorkspaceContents(source, destination, workspaceRoot);
  } catch (err) {
    try {
      if (path.relative(workspaceRoot, realpathSync(destination)) === name) {
        rmSync(destination, { recursive: true, force: true });
      }
    } catch (cleanupError) {
      console.error(`Could not clean up incomplete workspace ${destination}: ${cleanupError.message}`);
    }
    throw err;
  }
}

async function createDesktop(values) {
  const startedAt = performance.now();
  const progress = message => console.error(`[${((performance.now() - startedAt) / 1000).toFixed(1)}s] ${message}`);
  if (values.workspace !== undefined && values["bind-workspace"] !== undefined) {
    throw new Error("Choose either --workspace or --bind-workspace");
  }
  const source = values.workspace === undefined ? undefined : workspaceSource(values.workspace);
  const { cpus = "2", memory = "3g" } = values;
  let name = values.name;
  if (name === undefined && source) {
    const basename = path.basename(source).toLowerCase()
      .replace(/[^a-z0-9_-]+/g, "-").replace(/^[^a-z0-9]+/, "").slice(0, 54);
    name = `${basename || "workspace"}-${randomBytes(4).toString("hex")}`;
  }
  if (!name || !/^[a-z0-9][a-z0-9_-]{0,62}$/.test(name)) {
    throw new Error("--name must start with a lowercase letter or digit and use up to 63 lowercase letters, digits, underscores or hyphens");
  }
  if (!/^\d+(\.\d+)?$/.test(cpus) || !Number.isFinite(Number(cpus)) || Number(cpus) <= 0) {
    throw new Error("--cpus must be a positive number");
  }
  if (!/^[1-9]\d*[bkmg]?$/i.test(memory)) {
    throw new Error("--memory must be a positive Docker memory limit, such as 3g or 512m");
  }
  const suppliedToken = values.token ?? (process.env.DESKTOP_TOKEN || undefined);
  const token = suppliedToken ?? randomBytes(32).toString("hex");
  if (!/^[A-Za-z0-9._~+/-]+=*$/.test(token)) throw new Error("--token must be a valid bearer token");

  const apiBinding = publish(values["api-port"], 8095);
  const vncBinding = publish(values["vnc-port"], 6080);
  const container = `desktop-${name}`;
  const target = values.core ? "core" : "desktop";
  const image = `create-desktop:${version}${values.core ? "-core" : ""}`;
  const workspace = values["bind-workspace"] === undefined
    ? path.resolve(".desktop-workspaces", name)
    : path.resolve(values["bind-workspace"]);

  if (docker(["container", "inspect", "--format", "{{.Id}}", container]).status === 0) {
    throw new Error(`A desktop container named ${container} already exists`);
  }
  if (values.build || docker(["image", "inspect", image]).status !== 0) {
    buildImage(image, target, progress);
  } else {
    progress("Using cached image");
  }
  progress("Starting desktop");
  if (source) {
    createWorkspaceCopy(source, workspace);
  } else {
    mkdirSync(workspace, { recursive: true });
  }

  const vncPassword = randomBytes(6).toString("base64").replaceAll("/", "-");
  const id = requireSuccess(docker([
    "create", "--name", container, "--init", "--restart", "unless-stopped",
    "--cpus", cpus, "--memory", memory,
    "--publish", apiBinding, "--publish", vncBinding,
    "--volume", `${workspace}:/workspace`,
    "--env", `DESKTOP_NAME=${name}`, "--env", "DESKTOP_TOKEN", "--env", "DESKTOP_VNC_PASSWORD", image,
  ], { env: { ...process.env, DESKTOP_TOKEN: token, DESKTOP_VNC_PASSWORD: vncPassword } }), "Desktop creation");

  let ports;
  try {
    requireSuccess(docker(["start", id]), "Desktop start");
    const bindings = requireSuccess(docker(["container", "inspect", "--format", "{{json .NetworkSettings.Ports}}", id]), "Port lookup");
    ports = JSON.parse(bindings);
    if (!ports?.[apiPort]?.[0]?.HostPort || !ports?.[vncPort]?.[0]?.HostPort) {
      throw new Error(`Docker did not report both published ports for ${container}`);
    }
  } catch (err) {
    const cleanup = docker(["rm", "-f", id]);
    if (cleanup.status !== 0) console.error(`Could not remove failed container ${container}: ${cleanup.stderr.trim()}`);
    throw err;
  }

  progress("Waiting for API and noVNC");
  const ready = await waitForDesktop(ports);
  if (ready) progress("Ready");

  console.log(`Started ${name} (${container})`);
  console.log(`ID: ${id}`);
  printEndpoint("API", ports[apiPort]);
  if (suppliedToken === undefined) console.log(`API token: ${token}`);
  printEndpoint("noVNC", ports[vncPort], "/vnc.html");
  console.log(`noVNC password: ${vncPassword}`);
  console.log(`Workspace: ${workspace}`);
  if (!ready) {
    throw new Error(`API and noVNC did not both respond within 45s. Inspect startup with: docker logs ${container}`);
  }

  const shortId = id.slice(0, 12);
  console.log("\nTry from the Docker host");
  console.log(`  npx @10xdevs/desktop agent ${shortId} health`);
  console.log(`  npx @10xdevs/desktop agent ${shortId} observe desktop-${shortId}.jpg`);
  console.log(`  npx @10xdevs/desktop agent ${shortId} cmd "ls /workspace"`);
}

async function main() {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: {
      name: { type: "string" },
      token: { type: "string" },
      cpus: { type: "string" },
      memory: { type: "string" },
      "api-port": { type: "string" },
      "vnc-port": { type: "string" },
      workspace: { type: "string" },
      "bind-workspace": { type: "string" },
      core: { type: "boolean" },
      build: { type: "boolean" },
      help: { type: "boolean", short: "h" },
    },
  });
  if (values.help || process.argv.length === 2) {
    console.log(usage);
    return;
  }

  const [command = "new", ...args] = positionals;
  if (command === "new" && args.length === 0) {
    await createDesktop(values);
  } else if (command === "ls" && args.length === 0 && Object.keys(values).length === 0) {
    listDesktops();
  } else if (command === "info" && args.length === 1 && Object.keys(values).length === 0) {
    showDesktop(args[0]);
  } else if (command === "kill" && args.length === 1 && Object.keys(values).length === 0) {
    stopDesktop(args[0]);
  } else if (command === "agent" && Object.keys(values).length === 0) {
    const [id, action, argument] = args;
    if (!((action === "health" && args.length === 2) ||
          (["observe", "cmd"].includes(action) && args.length === 3 && argument.trim()))) {
      throw new Error("Expected 'agent <id> health', 'agent <id> observe <file>', or 'agent <id> cmd <command>'.");
    }
    await agentCommand(id, action, argument);
  } else if (command === "skill" && args.length === 0 && Object.keys(values).length === 0) {
    process.stdout.write(readFileSync(new URL("./SKILL.md", import.meta.url), "utf8"));
  } else {
    throw new Error("Expected 'new', 'ls', 'info', 'kill', 'agent', or 'skill'. Run with --help for usage.");
  }
}

try {
  await main();
} catch (err) {
  console.error(`desktop-cli: ${err.message}`);
  process.exitCode = 1;
}
