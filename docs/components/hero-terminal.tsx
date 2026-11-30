"use client";

import * as React from "react";
import { Check, Copy } from "lucide-react";

const commands = [
  "git clone https://github.com/tanav29/desktop.git",
  "cd desktop",
  "node desktop-cli.mjs new --name research",
  "node desktop-cli.mjs new --name coding",
];

export function HeroTerminal() {
  const [copied, setCopied] = React.useState(false);
  const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  React.useEffect(() => {
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  async function onCopy() {
    try {
      await navigator.clipboard.writeText(commands.join("\n"));
      setCopied(true);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(false), 1600);
    } catch {
      // clipboard unavailable — ignore
    }
  }

  return (
    <div className="relative mx-auto mt-12 w-full max-w-2xl overflow-hidden rounded-xl border bg-muted/40 text-left shadow-sm">
      <div className="flex items-center gap-1.5 border-b bg-background/60 px-4 py-2.5">
        <span className="size-2.5 rounded-full border" />
        <span className="size-2.5 rounded-full border" />
        <span className="size-2.5 rounded-full border" />
        <span className="ml-3 font-mono text-xs text-muted-foreground">
          your-machine
        </span>
        <button
          onClick={onCopy}
          aria-label={copied ? "Copied" : "Copy commands"}
          className="ml-auto flex items-center gap-1.5 rounded-md px-2 py-1 font-mono text-xs text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
        >
          {copied ? (
            <>
              <Check className="size-3.5" /> copied
            </>
          ) : (
            <>
              <Copy className="size-3.5" /> copy
            </>
          )}
        </button>
      </div>
      <pre className="overflow-x-auto p-5 font-mono text-[13px] leading-7 sm:text-sm">
        <code>
          {commands.map((command) => (
            <React.Fragment key={command}>
              <span aria-hidden className="text-muted-foreground">$ </span>
              {command}{"\n"}
            </React.Fragment>
          ))}
        </code>
      </pre>
    </div>
  );
}
