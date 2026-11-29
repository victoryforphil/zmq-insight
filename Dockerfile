# syntax=docker/dockerfile:1
FROM oven/bun:1.3.14-debian AS frontend
WORKDIR /app
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile
COPY index.html tsconfig.json vite.config.ts ./
COPY shared ./shared
COPY src ./src
RUN bun run build

FROM rust:1.95-bookworm AS bridge
WORKDIR /app
COPY Cargo.toml Cargo.lock ./
COPY bridge ./bridge
COPY labs ./labs
COPY src-tauri/Cargo.toml src-tauri/build.rs ./src-tauri/
COPY src-tauri/src ./src-tauri/src
RUN cargo build --locked --release -p zmq-insight-bridge -p zmq-insight-labs

FROM debian:bookworm-slim AS lab
WORKDIR /app
COPY --from=bridge /app/target/release/lab-server /app/target/release/lab-client /usr/local/bin/
ENV LAB_BIND_REP=tcp://0.0.0.0:5555 LAB_BIND_PUB=tcp://0.0.0.0:5556
EXPOSE 5555 5556
USER 65534:65534
ENTRYPOINT ["lab-server"]

FROM debian:bookworm-slim AS app
WORKDIR /app
COPY --from=bridge /app/target/release/zmq-insight-bridge /usr/local/bin/
COPY --from=frontend /app/dist ./dist
ENV HOST=0.0.0.0 PORT=3000
EXPOSE 3000
USER 65534:65534
ENTRYPOINT ["zmq-insight-bridge"]
