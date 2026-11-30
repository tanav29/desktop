import Link from "next/link";
import {
  ArrowRight,
  Boxes,
  Braces,
  Eye,
  Monitor,
  Server,
  Shield,
} from "lucide-react";

import { SiteHeader } from "@/components/site-header";
import { HeroTerminal } from "@/components/hero-terminal";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";

const features = [
  {
    icon: Monitor,
    title: "A full Linux desktop",
    body: "Run XFCE and Chromium in Docker. Set CPU and memory limits for each desktop.",
    href: "/docs/image",
    link: "The computer image",
  },
  {
    icon: Server,
    title: "Full desktop control",
    body: "Agents can run shell commands, launch apps, control keyboard and mouse, and inspect the screen through HTTP.",
    href: "/docs/daemon",
    link: "Daemon API",
  },
  {
    icon: Braces,
    title: "TypeScript SDK",
    body: "Connect to a named desktop from Node.js, batch input actions, and capture frames for vision models.",
    href: "/docs/sdk",
    link: "SDK reference",
  },
  {
    icon: Eye,
    title: "See and take over",
    body: "Open the same desktop your agent uses in noVNC and interact with it from your browser.",
    href: "/docs/quickstart#open-the-desktop",
    link: "Open the viewer",
  },
  {
    icon: Boxes,
    title: "Multiple named desktops",
    body: "Give each agent or task its own desktop, with separate ports, credentials, and persistent files.",
    href: "/docs/docker#run-multiple-computers",
    link: "Run multiple desktops",
  },
  {
    icon: Shield,
    title: "Private self-hosting",
    body: "The launcher binds to localhost and generates an API token and a separate viewer password. Connect remotely over SSH.",
    href: "/docs/self-hosting",
    link: "Self-hosting and security",
  },
];

const architecture = `Agent ── HTTP + bearer token ──> Daemon
                                    │
                               XFCE on Xvfb
                                    │
Browser ── viewer password ──────> noVNC

/workspace <── bind mount ──> Host workspace`;

const sdkExample = `import { Desktop } from "./dist/index.js";

const desktop = new Desktop({
  host: "127.0.0.1",
  port: 49152, // Replace with the printed API port
  token: process.env.DESKTOP_TOKEN,
  workspace: "../.desktop-workspaces/research",
});

await desktop.create("xterm", { title: "desktop-demo" });
await desktop.actions([
  { do: "wait_for", window: "desktop-demo" },
  { do: "focus", window: "desktop-demo" },
  { do: "type", text: "echo hello" },
  { do: "key", keys: "Return" },
]);
await desktop.screenshot("example.png");`;

export default function LandingPage() {
  return (
    <>
      <SiteHeader />

      <main className="flex-1">
        {/* Hero */}
        <section className="relative overflow-hidden border-b">
          <div
            aria-hidden
            className="bg-dots absolute inset-0 [mask-image:radial-gradient(ellipse_70%_60%_at_50%_0%,black_20%,transparent)]"
          />
          <div className="relative mx-auto max-w-5xl px-4 py-24 text-center sm:px-6 lg:px-8 lg:py-32">
            <h1 className="mx-auto max-w-3xl text-balance text-4xl font-semibold tracking-tighter sm:text-6xl">
              Linux desktops for agents
            </h1>
            <p className="mx-auto mt-6 max-w-xl text-pretty text-base leading-7 text-muted-foreground sm:text-lg">
              Run multiple desktops locally or on a server you control. Give
              each agent an HTTP API for apps, shell commands, and desktop
              input. Watch or take over from your browser.
            </p>
            <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
              <Button size="lg" asChild>
                <Link href="/docs/quickstart">
                  Start a local desktop
                  <ArrowRight data-icon="inline-end" />
                </Link>
              </Button>
              <Button size="lg" variant="outline" asChild>
                <Link href="/docs/self-hosting">Self-host Desktop</Link>
              </Button>
            </div>

            <HeroTerminal />

            <p className="mt-6 text-sm text-muted-foreground">
              Run these commands with Docker and Node.js 20 or newer.
            </p>
          </div>
        </section>

        {/* Features */}
        <section className="border-b">
          <div className="mx-auto max-w-screen-2xl px-4 py-16 sm:px-6 lg:px-8 lg:py-24">
            <div className="grid gap-px overflow-hidden rounded-xl border bg-border sm:grid-cols-2 lg:grid-cols-3">
              {features.map((feature) => (
                <Link
                  key={feature.title}
                  href={feature.href}
                  className="group relative flex flex-col gap-3 bg-background p-6 transition-colors hover:bg-muted/40"
                >
                  <feature.icon className="size-5 text-foreground" />
                  <div>
                    <p className="font-medium">{feature.title}</p>
                    <p className="mt-1.5 text-sm leading-6 text-muted-foreground">
                      {feature.body}
                    </p>
                  </div>
                  <span className="mt-auto pt-1 font-mono text-xs text-muted-foreground underline-offset-4 group-hover:underline">
                    {feature.link} →
                  </span>
                </Link>
              ))}
            </div>
          </div>
        </section>

        {/* Architecture */}
        <section className="border-b">
          <div className="mx-auto grid max-w-screen-2xl items-center gap-12 px-4 py-16 sm:px-6 lg:grid-cols-2 lg:px-8 lg:py-24">
            <div>
              <p className="font-mono text-xs uppercase tracking-widest text-muted-foreground">
                Architecture
              </p>
              <h2 className="mt-3 text-balance text-3xl font-semibold tracking-tighter sm:text-4xl">
                A daemon in every desktop
              </h2>
              <p className="mt-4 max-w-md text-pretty leading-7 text-muted-foreground">
                Every container runs its own daemon and XFCE session. Point
                your agent at the printed API URL and have it read{" "}
                <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-[13px]">GET /</code>{" "}
                for desktop control instructions.
              </p>
              <ul className="mt-8 space-y-5">
                {[
                  ["Agent", "Sends actions to its desktop through HTTP or the TypeScript SDK."],
                  ["Browser", "Connects through noVNC to view and operate the same desktop."],
                  ["Workspace", "Keeps files on the Docker host after the container is removed."],
                ].map(([title, body]) => (
                  <li key={title} className="flex gap-4">
                    <Separator orientation="vertical" className="!h-auto" />
                    <div>
                      <p className="text-sm font-medium">{title}</p>
                      <p className="mt-1 text-sm leading-6 text-muted-foreground">
                        {body}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            </div>

            <div className="overflow-x-auto rounded-xl border bg-muted/30 p-4 dark:bg-muted/20">
              <pre className="min-w-max p-2 font-mono text-[10.5px] leading-[1.55] sm:text-xs">
                {architecture}
              </pre>
            </div>
          </div>
        </section>

        {/* SDK example */}
        <section className="border-b">
          <div className="mx-auto grid max-w-screen-2xl items-center gap-12 px-4 py-16 sm:px-6 lg:grid-cols-2 lg:px-8 lg:py-24">
            <div className="order-last overflow-hidden rounded-xl border lg:order-first">
              <div className="flex items-center justify-between border-b bg-muted/40 px-4 py-2">
                <span className="font-mono text-xs text-muted-foreground">
                  sdk/drive.mjs
                </span>
                <Link
                  href="/docs/sdk"
                  className="font-mono text-xs text-muted-foreground hover:text-foreground"
                >
                  full API →
                </Link>
              </div>
              <pre className="overflow-x-auto p-5 font-mono text-xs leading-6 sm:text-[13px]">
                {sdkExample}
              </pre>
            </div>
            <div>
              <p className="font-mono text-xs uppercase tracking-widest text-muted-foreground">
                Drive it from code
              </p>
              <h2 className="mt-3 text-balance text-3xl font-semibold tracking-tighter sm:text-4xl">
                Control a desktop from Node.js
              </h2>
              <p className="mt-4 max-w-md text-pretty leading-7 text-muted-foreground">
                Launch a terminal, then wait for its window, focus it, and type
                a command in one request. The screenshot is saved in the
                desktop’s workspace.
              </p>
              <div className="mt-8 flex flex-wrap gap-3">
                <Button variant="outline" asChild>
                  <Link href="/docs/quickstart#connect-your-agent">
                    Connect with the SDK
                    <ArrowRight data-icon="inline-end" />
                  </Link>
                </Button>
              </div>
            </div>
          </div>
        </section>

        {/* CTA */}
        <section>
          <div className="mx-auto max-w-5xl px-4 py-24 text-center sm:px-6 lg:py-32">
            <h2 className="text-balance text-3xl font-semibold tracking-tighter sm:text-5xl">
              Developed in public
            </h2>
            <p className="mx-auto mt-4 max-w-lg text-pretty leading-7 text-muted-foreground">
              Browse the source, follow changes to the launcher and daemon,
              or report an issue on GitHub.
            </p>
            <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
              <Button size="lg" asChild>
                <Link href="https://github.com/tanav29/desktop">
                  View source
                  <ArrowRight data-icon="inline-end" />
                </Link>
              </Button>
              <Button size="lg" variant="ghost" asChild>
                <Link href="https://github.com/tanav29/desktop/issues">Project issues</Link>
              </Button>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t">
        <div className="mx-auto flex max-w-screen-2xl flex-col items-center justify-between gap-4 px-4 py-8 text-sm text-muted-foreground sm:flex-row sm:px-6 lg:px-8">
          <p>
            <span className="font-medium text-foreground">desktop</span>
          </p>
          <div className="flex items-center gap-6">
            <Link href="/docs/introduction" className="hover:text-foreground">
              Docs
            </Link>
            <Link href="/docs/docker" className="hover:text-foreground">
              Docker
            </Link>
            <Link href="/docs/sdk" className="hover:text-foreground">
              SDK
            </Link>
            <Link href="/docs/daemon" className="hover:text-foreground">
              Daemon
            </Link>
          </div>
        </div>
      </footer>
    </>
  );
}
