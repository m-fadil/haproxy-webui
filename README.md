# HAProxy WebUI

Web UI for managing a single `haproxy.cfg` file: edit with a CodeMirror-based editor, normalize the file format, validate, apply, and reload HAProxy. A network panel shows the hostname, MagicDNS/tailnet name, and non-loopback interface addresses to use in `bind` and `server` directives. A bind panel lists every `bind` with its listening status and port conflicts.

WebUI compares unsaved edits with the current file on disk. It does not store a separate draft. Configs replaced by an apply can be loaded back into the editor from the backups list. A password is required to use the editor and management API.

## Stack

- **Backend**: Go (standard library), laid out as a conventional app with `cmd/` and `internal/`.
- **Frontend**: Vite + React + TypeScript.
- **UI**: Tailwind CSS v4 + shadcn/ui (preset `radix-nova`), tokens in `src/index.css`, components in `src/components/ui`.
- **Toolchain**: Go 1.24+ and Node 20.12+ on `PATH`; the Makefile calls `go` directly, overridable with `GO=/path/to/go`.

## Structure

```text
cmd/webui/main.go             entrypoint, signals, graceful shutdown
internal/config/              env, .env loader, config validation
internal/haproxy/             domain: meta, read, validate, apply, reload
internal/hostinfo/            hostname, interface addresses, MagicDNS name, TCP listeners, connection test
internal/httpapi/             HTTP: router, handlers, static SPA, middleware
Makefile                      dev, build, test, lint, clean
.github/workflows/            CI and release workflows
src/main.tsx                  React entrypoint
src/App.tsx                   app shell composition
src/api/haproxy.ts            API client
src/hooks/use-haproxy-config.ts  config state and actions
src/types/haproxy.ts          API types
src/components/haproxy/       config and network feature components
src/lib/binds.ts              bind and server parsing, listening status, port conflicts
src/lib/config-format.ts      LF/EOF/trailing-whitespace checks and formatting
src/lib/line-refs.ts          config line references in HAProxy output
src/components/layout/        app header and footer
src/components/ui/            shadcn components
src/lib/utils.ts              cn()
examples/haproxy.cfg          example config
```

This separation keeps HAProxy business rules in `internal/haproxy`, while HTTP only translates requests and responses. On the frontend, `App.tsx` only composes the shell; config state lives in `src/hooks`, API calls in `src/api`, and components in `src/components`.

## Prerequisites

- Go 1.24+ (`go version`; the Makefile uses `GO` and defaults to `go`).
- Node.js 20.12+.
- HAProxy binary for `haproxy -c` (version must match the running HAProxy).
- HAProxy running with the master CLI socket (`-S`) for apply/reload.

## Development

```bash
npm install
cp .env.example .env
mkdir -p data
cp examples/haproxy.cfg data/haproxy.cfg
make dev
# or: npm run dev
```

- UI: <http://localhost:5173>
- API: <http://127.0.0.1:3001>
- `make dev` builds `bin/haproxy-webui-dev`, runs it alongside Vite, and stops both processes on Ctrl+C.
- Backend changes require restarting `make dev`; Vite keeps HMR for the frontend.
- `make help` lists the available targets.

Run the API only:

```bash
make dev-api
# or: npm run dev:api
```

## Build and run

```bash
make build
make start
# or: npm run build && npm start
```

- `make build` runs the typecheck, builds Vite into `dist/`, then runs `go build` to `bin/haproxy-webui`.
- `make start` runs the Go binary; the UI and API are both served at <http://127.0.0.1:3001>.
- Go reads `.env` itself at startup.

## Tests and lint

```bash
make test
make test-web
make lint
# or: npm run test:api && npm run test:web && npm run lint
```

- `make test` runs `go test ./...`.
- `make test-web` runs the frontend tests with Vitest.
- `make lint` runs oxlint and `go vet`.
- Backend tests use a fake HAProxy binary and a fake master socket; real HAProxy has not been tested on this machine.

## CI

`.github/workflows/ci.yml` runs on pushes to `main` and on pull requests:

- `go vet ./...` and `go test ./...`
- `npm run test:web`
- `npm run build:web`
- oxlint
- Docker image build plus a `/api/health` smoke test

CI invokes Go and Node directly, the same binaries the Makefile uses by default.

## Release

`.github/workflows/release.yml` runs on `v*.*.*` tags, or manually against a tag. It:

1. verifies the tag matches the `version` in `package.json`;
2. runs the same checks as CI;
3. publishes Linux `amd64` and `arm64` tarballs (binary, `dist/`, README, changelog, example config) with SHA-256 checksums and build provenance;
4. pushes a multi-arch image to `ghcr.io/m-fadil/haproxy-webui`, tagged `X.Y.Z`, `X.Y`, `X`, and `latest` for stable releases.

Tag a release after bumping `package.json`:

```bash
# set "version" in package.json, e.g. 0.2.0
git tag v0.2.0
git push origin v0.2.0
```

The workflow fails when the tag and `package.json` version differ.

## Docker

Compose uses a prebuilt image and does not build the WebUI. Set `HAPROXY_WEBUI_IMAGE` to a compatible published tag and run `docker compose pull webui`, or build the default `haproxy-webui:local` separately:

```bash
docker build -t haproxy-webui:local .
cp .env.example .env
# fill in TS_AUTHKEY
docker compose up -d
```

- `tailscale` owns the network namespace.
- `webui` uses `network_mode: service:tailscale`, so the UI is available at `http://<TS_HOSTNAME>.<tailnet>.ts.net:9000` without an external network.
- `haproxy` also joins the Tailscale netns and waits for `webui` to become healthy.
- The shared `haproxy-data` volume is used by both: webui writes `/config/haproxy.cfg`, HAProxy reads `/usr/local/etc/haproxy:ro`.
- The `haproxy-run` volume carries the master CLI socket; HAProxy writes the socket, webui sends `reload`.
- The webui entrypoint seeds the initial config from `examples/haproxy.cfg` when the volume is empty, then drops to UID 1000/GID 99.
- The final image is based on `haproxy:3.0-alpine` so the HAProxy binary for `haproxy -c` is always available.
- If `WEBUI_AUTH_PASSWORD` is empty and no password has been saved, open the WebUI and enter the new password twice. No setup token is required. The first successful request claims the installation, so complete setup before making the WebUI broadly reachable.
- Use **Settings → Change password** to rotate the password. Other sessions are signed out; the current browser stays signed in. The new password remains in effect after restart.

The example keeps a loopback backend for local development and provides two DNS paths. Uncomment the listener you need and replace the backend hostname and port:

- Container backends inherit `resolvers container_dns` from `default-server`. Set its nameserver for your container runtime:
  - **Docker:** keep `127.0.0.11:53`, Docker's embedded DNS. The `tailscale` service and the container backends must share a user-defined network. Do not use the network gateway (for example `172.18.0.1`); it does not answer DNS.
  - **Podman:** replace the `docker` line with the commented `aardvark` line, and `10.89.1.1:53` with the Aardvark DNS endpoint of the network shared by HAProxy and the container backends.
- Tailnet backends override that default with `resolvers tailnet_dns` on their `server` line. This selects Tailscale MagicDNS (`100.100.100.100:53`), reachable from the Tailscale sidecar's network namespace.

If container backends work after a reload but go `DOWN for maintenance (DNS timeout status)` about 30 seconds later, check that `container_dns` uses the right nameserver and does not include MagicDNS. MagicDNS answers queries from one HAProxy socket in order, so a slow lookup for a stopped container delays all the others.

Servers configured with IP addresses do not query DNS. The inherited `init-addr none` lets HAProxy start without a DNS answer and use the selected resolver at runtime. No active health check is enabled by default. This does not fix a `bind` address that does not exist yet.

The image seeds the example only when `haproxy.cfg` is missing. To migrate an existing config in the editor, put the shared options on `default-server` in `defaults` and remove the redundant per-server options, including `check` where you want to disable active health checks.

For local testing without Tailscale, use a separate Compose file that replaces the `tailscale` service with a simple netns owner and publishes port `9000`.

### Optional: Parallel DNS

[`examples/haproxy-parallel-dns.cfg`](examples/haproxy-parallel-dns.cfg) is a standalone alternative, not the config seeded by the image. It defines one `parallel_dns` resolver group containing both the container DNS and MagicDNS. Hostname-based backends inherit that group from `default-server`, so their `server` lines do not need a `resolvers` option.

To try it, copy the example to your HAProxy config path and uncomment the listeners you need. Docker works with the default `127.0.0.11:53`; on Podman, switch to the `aardvark` line and set your network's Aardvark endpoint. Replace the example backend hostnames and ports. Both DNS endpoints must be reachable from HAProxy's network namespace.

HAProxy sends each hostname query to both nameservers and uses the first valid answer. This is not ordered fallback: listing the container DNS first does not give it priority. If both nameservers return different valid addresses for the same hostname, either address can win. Both nameservers also receive queries for both kinds of names. A backend whose container is stopped can therefore delay Tailnet lookups. Use the default example if you want container and Tailnet queries kept separate.

## Configuration

| Variable | Default | Description |
|---|---|---|
| `HOST` | `127.0.0.1` | API listen address |
| `PORT` | `3001` | API port |
| `WEB_DIR` | `./dist` | Frontend build output directory |
| `HAPROXY_CONFIG` | `./data/haproxy.cfg` | Managed file; must be writable |
| `HAPROXY_BIN` | `haproxy` | Binary for `haproxy -c` |
| `HAPROXY_MASTER_SOCKET` | `/var/run/haproxy/master.sock` | Master CLI socket |
| `HAPROXY_BACKUP_DIR` | `./data/backups` | Backup directory |
| `HAPROXY_RELOAD_TIMEOUT_MS` | `15000` | Reload timeout |
| `HAPROXY_VALIDATE_TIMEOUT_MS` | `10000` | Validation timeout |
| `VITE_API_TARGET` | `http://127.0.0.1:3001` | Vite proxy target |
| `ALLOWED_HOSTS` | empty | Extra allowed `Host` values, comma-separated |
| `WEBUI_AUTH_PASSWORD` | empty | Initial password, or the active password to migrate from an older release. Ignored once the password is saved in the current format. |

The API always allows `localhost`, loopback IPs, and `*.ts.net` hostnames. Add other hostnames (LAN IPs, reverse-proxy names) to `ALLOWED_HOSTS`.

Use absolute paths in the HAProxy config. Validation runs in the config directory, while HAProxy in the container may run from a different directory.

## HAProxy integration

The HAProxy container must expose the master CLI:

```yaml
command:
  - haproxy
  - -S
  - /var/run/haproxy/master.sock,uid,1000,gid,1000,mode,660,level,operator
  - -f
  - /usr/local/etc/haproxy/haproxy.cfg
volumes:
  - ./config:/usr/local/etc/haproxy:ro
  - haproxy-run:/var/run/haproxy
```

The WebUI must be able to:

- read and write the same config file;
- access the master CLI socket.

If the WebUI runs on the host, mount the socket directory onto the host and point `HAPROXY_MASTER_SOCKET` at the host path. If it runs as a container, use the same volume and a UID/GID that matches the `uid`/`gid` options.

Example for the `tailscale-haproxy` stack:

```dotenv
HAPROXY_CONFIG=/home/fadil/Projects/docker-stacks/tailscale-haproxy/config/haproxy.cfg
HAPROXY_MASTER_SOCKET=/path/on/host/to/haproxy-run/master.sock
HAPROXY_BIN=/usr/local/sbin/haproxy
```

That stack does not expose the master CLI yet; add `-S` and the socket volume first.

## Port conflicts

`haproxy -c` does not open sockets, so it accepts configs whose ports collide. The bind panel checks the editor content instead:

- **Conflict**: two sections bind the same address and port (HAProxy starts and connections are split between them), or another process already uses the port (the reload fails). Apply asks for confirmation.
- **Warning**: a wildcard bind overlaps a specific address, or a section repeats a bind.

Listening status comes from `/proc/net/tcp` and `/proc/net/tcp6`, so it is only meaningful when the WebUI shares HAProxy's network namespace, as in the Compose stack. Owners are shown by UID. Binds that use environment variables, hostnames, UNIX sockets, QUIC/UDP, `.if` blocks, `interface`, or `namespace` are listed but not checked for conflicts.

## Connection test

**Test** and **Test all** in the bind panel open a TCP connection from the WebUI to each `server` in the same `listen` section, then close it without sending data. Each attempt has a 3-second limit. A server without a port is tested on the bind port, or on the first port of a bind range.

- "Connected" means the port accepts connections, not that the application is healthy.
- Names are resolved by the WebUI's system resolver, not by a HAProxy `resolvers` section.
- Backends reached through `use_backend` or `default_backend`, and `server-template` lines, are not tested.

## Apply flow

1. The config is validated with `haproxy -c`.
2. If the file on disk no longer matches the version the editor loaded, the apply stops with HTTP 409 and nothing is written.
3. The previous config is backed up to `HAPROXY_BACKUP_DIR`. The newest 50 can be loaded into the editor or deleted from **Backups**.
4. The new config is written to a temporary file in the same directory, then renamed atomically.
5. The WebUI sends `reload` to the master CLI.
6. If the reload fails and a previous config exists, it is restored and the reload is retried. Without a previous config, the new file stays on disk and the failure is reported.

`Apply` is serialized with a mutex so two requests cannot overwrite each other.

## API

| Method | Path | Function |
|---|---|---|
| `GET` | `/api/health` | Public WebUI liveness check |
| `GET` | `/api/auth` | Session and initial setup status |
| `POST` | `/api/auth` | Sign in with `{ "password": "..." }` |
| `POST` | `/api/auth/setup` | Set the first password with `password` and `confirmPassword` |
| `POST` | `/api/auth/password` | Change the password with `currentPassword`, `password`, and `confirmPassword` |
| `GET` | `/api/config` | Current config contents |
| `GET` | `/api/backups` | Backup names and times, newest first |
| `GET` | `/api/backups/{name}` | Contents of one backup |
| `DELETE` | `/api/backups/{name}` | Permanently delete one backup |
| `GET` | `/api/network` | Hostname, interface addresses, MagicDNS/tailnet name, and TCP listeners |
| `POST` | `/api/test-connection` | Open and close a TCP connection to `{ "address": "host:port" }` |
| `POST` | `/api/validate` | Validate `{ "content": "..." }` |
| `POST` | `/api/apply` | Validate, back up, write, reload. Send the `revision` from `/api/config` as `baseRevision` to reject the apply if the file has changed; without it, the file is overwritten |
| `POST` | `/api/reload` | Reload without changing the config |

Configuration requests with bodies use `Content-Type: application/json` and a 2 MiB limit. Authentication uses a session cookie. Health, session status, login, and initial setup are accessible without a session.

## shadcn and tokens

- Color, radius, and font tokens live in `src/index.css`.
- The active theme is dark (`<html class="dark">`).
- Components in use: Button, Card, Badge, AlertDialog, Alert, Separator, ScrollArea, Spinner.
- Add components with the CLI; do not rewrite shadcn components:

```bash
npx shadcn@latest add dialog table
```

## Security

Login requires a password; there is no username. On upgrade from v0.3.0, keep `WEBUI_AUTH_PASSWORD` set for the first startup if it currently overrides a stored password. Once migrated, the password in the volume takes precedence and the environment value can be removed. If the password file cannot be read or is invalid, the WebUI refuses authentication rather than reopening setup. Fix or restore the file and restart the WebUI. The backend only listens on `127.0.0.1` unless configured otherwise.

Requests are rejected when the `Host` header is not loopback, `*.ts.net`, or listed in `ALLOWED_HOSTS`, and cross-site unsafe requests are rejected. This blocks DNS rebinding and CSRF; it does not replace authentication.

Do not expose the UI to a public network. If it must be reachable over Tailscale or another network:

- restrict access with Tailscale ACLs;
- use HTTPS;
- do not grant access to the Docker socket.

## Phase 1 limitations

- Raw editor only; no full structured form for every HAProxy directive yet.
- No persistent drafts, multi-file config, or audit log.
- Reload only through the master CLI; no `kill -USR2` fallback yet.
