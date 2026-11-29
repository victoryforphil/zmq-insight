# ZMQ Insight

![CI](https://github.com/victoryforphil/zmq-insight/actions/workflows/ci.yml/badge.svg)

A Redis Insight–style workbench for ZeroMQ. Save TCP endpoints, browse live PUB/SUB traffic, and send multipart REQ/REP requests. Inspect each received frame as JSON, text, or hex.

![ZMQ Insight showing live rover telemetry and an inspected JSON frame](docs/images/workbench.png)

- **Message browser:** Filter live messages by topic or payload, pause capture, and pin individual messages.
- **Request console:** Compose multipart requests, check round-trip latency, and inspect each reply frame.
- **Connections:** Save and edit TCP endpoints and subscription prefixes.

<details>
<summary>Request console screenshot</summary>

![Multipart request and reply shown side by side](docs/images/request-console.png)

</details>

The frontend uses Bun, React, Tailwind, and shadcn/ui, with Heimdall’s neutral palette and IBM Plex typography. The web and Tauri desktop apps share the same Rust bridge.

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

## Desktop

Install the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/) for your platform, then run:

```sh
bun run desktop dev
bun run desktop build
```

The desktop binary embeds the frontend and bridge. It starts its own loopback listener on an available port and stores connections in the app’s data directory. No separate bridge, Bun runtime, or Docker is needed after installation. Run `bun run lab` separately if you want the demo endpoints.

On Linux, `bun run desktop build --bundles deb -- --locked` builds a Debian package under `target/release/bundle/deb/`. Install it with `sudo apt install ./target/release/bundle/deb/*.deb`, then launch **ZMQ Insight** from your applications menu. The CI desktop job also publishes the `.deb` as a workflow artifact.

## Scope

- The workbench connects out as **SUB** or **REQ** over TCP. A SUB connection can match a literal topic prefix. It sees only messages published while it is connected.
- Capture holds the latest 300 messages in memory for the active view. Pause disconnects the subscription and keeps what was captured. The browser version saves connections in browser storage.
- Messages are limited to 32 frames and 64 KiB. Request input is UTF-8; the inspector can display binary replies or published frames as hex.
- The bridge is for local use. Keep the HTTP listener on loopback and connect only to trusted ZeroMQ endpoints.
