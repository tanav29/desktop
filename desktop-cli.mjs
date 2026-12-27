#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const project = fileURLToPath(new URL(".", import.meta.url));
const version = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8")).version;
const usage = `Usage: npx @10xdevs/desktop [new] --name <name> [options]

  --token <token>     API bearer token (otherwise use DESKTOP_TOKEN or generate one)
  --cpus <count>      CPU limit (default: 2)
  --memory <size>     Memory limit (default: 3g)
  --api-port <port>   Host API port (default: Docker assigns one)
  --vnc-port <port>   Host noVNC port (default: Docker assigns one)
  --workspace <dir>   Host workspace (default: .desktop-workspaces/<name> in the current directory)
  --core              Use the smaller image without Chromium
  --build             Rebuild the desktop image before starting
  --help              Show this help`;

function docker(args, { env = process.env, inherit = false } = {}) {
  const result = spawnSync("docker", args, {
    cwd: project,
    encoding: "utf8",
    env,
    stdio: inherit ? "inherit" : ["ignore", "pipe", "pipe"],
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

function main() {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: {
      name: { type: "string" },
      token: { type: "string" },
      cpus: { type: "string", default: "2" },
      memory: { type: "string", default: "3g" },
      "api-port": { type: "string" },
      "vnc-port": { type: "string" },
      workspace: { type: "string" },
      core: { type: "boolean" },
      build: { type: "boolean" },
      help: { type: "boolean", short: "h" },
    },
  });
  if (values.help || process.argv.length === 2) {
    console.log(usage);
    return;
  }
  if (positionals.length > 1 || (positionals.length === 1 && positionals[0] !== "new")) {
    throw new Error("Expected 'new' or options. Run with --help for usage.");
  }

  const { name, cpus, memory } = values;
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

  const apiPort = publish(values["api-port"], 8095);
  const vncPort = publish(values["vnc-port"], 6080);
  const container = `desktop-${name}`;
  const target = values.core ? "core" : "desktop";
  const image = `create-desktop:${version}${values.core ? "-core" : ""}`;
  const workspace = values.workspace === undefined
    ? path.resolve(".desktop-workspaces", name)
    : path.resolve(values.workspace);

  if (docker(["container", "inspect", "--format", "{{.Id}}", container]).status === 0) {
    throw new Error(`A desktop container named ${container} already exists`);
  }
  if (values.build || docker(["image", "inspect", image]).status !== 0) {
    requireSuccess(docker(["build", "--load", "--target", target, "--tag", image, "."], { inherit: true }), "Desktop image build");
  }
  mkdirSync(workspace, { recursive: true });

  const vncPassword = randomBytes(6).toString("base64").replaceAll("/", "-");
  const id = requireSuccess(docker([
    "create", "--name", container, "--init", "--restart", "unless-stopped",
    "--cpus", cpus, "--memory", memory,
    "--publish", apiPort, "--publish", vncPort,
    "--volume", `${workspace}:/workspace`,
    "--env", `DESKTOP_NAME=${name}`, "--env", "DESKTOP_TOKEN", "--env", "DESKTOP_VNC_PASSWORD", image,
  ], { env: { ...process.env, DESKTOP_TOKEN: token, DESKTOP_VNC_PASSWORD: vncPassword } }), "Desktop creation");

  let ports;
  try {
    requireSuccess(docker(["start", id]), "Desktop start");
    const bindings = requireSuccess(docker(["container", "inspect", "--format", "{{json .NetworkSettings.Ports}}", id]), "Port lookup");
    ports = JSON.parse(bindings);
    if (!ports?.["8095/tcp"]?.[0]?.HostPort || !ports?.["6080/tcp"]?.[0]?.HostPort) {
      throw new Error(`Docker did not report both published ports for ${container}`);
    }
  } catch (err) {
    const cleanup = docker(["rm", "-f", id]);
    if (cleanup.status !== 0) console.error(`Could not remove failed container ${container}: ${cleanup.stderr.trim()}`);
    throw err;
  }

  console.log(`Started ${name} (${container})`);
  console.log(`API: http://127.0.0.1:${ports["8095/tcp"][0].HostPort}`);
  if (suppliedToken === undefined) console.log(`API token: ${token}`);
  console.log(`noVNC: http://127.0.0.1:${ports["6080/tcp"][0].HostPort}/vnc.html`);
  console.log(`noVNC password: ${vncPassword}`);
  console.log(`Workspace: ${workspace}`);
  console.log(`Check readiness: docker ps --filter name=${container}`);
}

try {
  main();
} catch (err) {
  console.error(`desktop-cli: ${err.message}`);
  process.exitCode = 1;
}
