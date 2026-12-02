# ZMQ Insight

![CI](https://github.com/victoryforphil/zmq-insight/actions/workflows/ci.yml/badge.svg)
[![Release](https://img.shields.io/github/v/release/victoryforphil/zmq-insight)](https://github.com/victoryforphil/zmq-insight/releases/latest)

A desktop and web workbench for ZeroMQ. Capture PUB/SUB traffic, send multipart REQ/REP requests, and inspect each frame as JSON, text, or hex.

[Download for Linux](https://github.com/victoryforphil/zmq-insight/releases/latest) · [Run with Docker](#run-with-docker-compose) · [Report an issue](https://github.com/victoryforphil/zmq-insight/issues/new)

![ZMQ Insight showing live rover telemetry and an inspected JSON frame](docs/images/workbench.png)

- **Traffic:** Filter by topic or payload, preview the payload, pause capture, and pin messages.
- **Request and Reply:** Compose multipart requests, check round-trip latency, and inspect replies while capture keeps running.
- **Connections:** Save and edit TCP endpoints and subscription prefixes.
- **Docking:** Drag tabs to move or stack panes, drag dividers to resize, and reopen panes from the toolbar. Layout changes are saved separately for wide and compact windows. Use the reset button to restore the default layout.

<details>
<summary>Request console screenshot</summary>

![Multipart request and reply shown side by side](docs/images/request-console.png)

</details>

In the traffic pane, press `/` to focus the filter and use the arrow keys to step through focused rows. In the request editor, use `Ctrl+Enter` or `⌘+Enter` to send.

## Run with Docker Compose

```sh
docker compose up --build
```

Open [127.0.0.1:3000](http://127.0.0.1:3000). **Lab telemetry** subscribes to four rotating demo topics. **Lab echo** echoes each frame of a request unchanged.

```sh
docker compose exec -e LAB_REP_ENDPOINT=tcp://127.0.0.1:5555 lab lab-client request ping 'second frame'
docker compose exec -e LAB_PUB_ENDPOINT=tcp://127.0.0.1:5556 lab lab-client subscribe telemetry.
```

Set `INSIGHT_PORT`, `LAB_REP_PORT`, or `LAB_PUB_PORT` to change the published host ports. A standalone web image is also supported:

```sh
docker build -t zmq-insight .
docker run --rm -p 127.0.0.1:3000:3000 zmq-insight
```

Use addresses reachable from the bridge. In Compose, `tcp://lab:5556` is the bundled publisher; `tcp://host.docker.internal:<port>` can reach a host service listening on a Docker-reachable interface. Host loopback inside a container refers to that container.

## Develop locally

Install [Bun](https://bun.com/) and Rust with a C/C++ toolchain and `pkg-config`. The Rust build vendors libzmq.

```sh
bun install --frozen-lockfile
bun run lab       # terminal 1: REP on :5555, PUB on :5556
bun run dev:api   # terminal 2: Rust bridge on :3000
bun run dev       # terminal 3: frontend on :5173
```

```sh
bun run lab:client request ping 'second frame'
bun run lab:client subscribe telemetry.
bun run typecheck
```

For a local production web build, run `bun run build` then `bun run start`. Set `PORT` on the bridge and `BRIDGE_URL` on Vite if the default bridge port is taken. `LAB_BIND_REP` and `LAB_BIND_PUB` change where the lab listens; `LAB_REP_ENDPOINT` and `LAB_PUB_ENDPOINT` change where the client and workbench look for it.

## Refresh the shared frontend

The editable files in `src/components/instrument` come from the Instrument UI registry. To refresh them, run these commands from the repository root and review the changes with `bun run typecheck` and `bun run build`.

```sh
npx shadcn@4.23.1 add https://instrument-ui.victoryforphil.workers.dev/r/instrument-workspace.json --yes --overwrite
npx shadcn@4.23.1 add https://instrument-ui.victoryforphil.workers.dev/r/instrument-inspection.json --yes --overwrite
```

## Desktop

Download the `.deb` from [GitHub Releases](https://github.com/victoryforphil/zmq-insight/releases/latest) on Debian or Ubuntu (AMD64). Each release includes `SHA256SUMS`, which you can verify with `sha256sum -c SHA256SUMS`. Install the downloaded package with `sudo apt install ./zmq-insight_*_linux_amd64.deb`.

The desktop binary embeds the frontend and Rust bridge. It starts a loopback listener on an available port and stores connections and panel layouts in the app’s data directory. Run `bun run lab` separately if you want demo endpoints.

### Build from source

Install the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/) for your platform, then run:

```sh
bun run desktop dev
bun run desktop build
```

On Linux, `bun run desktop build --bundles deb -- --locked` builds the package under `target/release/bundle/deb/`. The same React frontend runs in the browser and the native webview.

## Scope

- The workbench connects out as **SUB** or **REQ** over TCP. A SUB connection can match a literal topic prefix. It sees only messages published while it is connected.
- Capture holds the latest 300 messages in memory for the selected SUB endpoint. Pause disconnects the subscription and keeps what was captured. The web app saves connections and layouts in browser storage.
- Messages are limited to 32 frames and 64 KiB. Request input is UTF-8; the inspector can display binary replies or published frames as hex.
- The bridge is for local use. Keep the HTTP listener on loopback and connect only to trusted ZeroMQ endpoints.

## Releases

Update the version in `package.json`, `src-tauri/Cargo.toml`, and `src-tauri/tauri.conf.json`, refresh the lockfiles, and commit the changes. Push a matching `vMAJOR.MINOR.PATCH` tag. GitHub Actions runs the web, Rust, and Compose checks before publishing the Linux AMD64 package and checksum. The project is [MIT licensed](LICENSE).
