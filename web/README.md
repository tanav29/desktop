### Named desktops

From the repository root, give each desktop a unique name and API port.

```sh
node desktop-cli.mjs new --name research --api-port 8095
node desktop-cli.mjs new --name coding --api-port 8096
```

Set `COMPUTER_TOKENS` in `web/.env.local` to the API tokens printed by the
launcher, keyed by port.

```dotenv
COMPUTER_TOKENS='{"8095":"replace-with-research-token","8096":"replace-with-coding-token"}'
COMPUTER_PORT=8095
COMPUTER_WORKSPACE=../.desktop-workspaces/research
```

Tell Eve which desktop name to use. Eve discovers names on localhost ports
8095–8099. For other ports, set `COMPUTER_DISCOVERY_PORTS` to a comma-separated
list. Restart the web app after changing the environment.

The recording and share tools use the default API port (`COMPUTER_PORT`) and
workspace (`COMPUTER_WORKSPACE`, default `../workspace`). The embedded viewer
uses the existing Compose viewer on port 6080. To watch a desktop started by
the launcher, open its printed noVNC URL and enter its viewer password.
