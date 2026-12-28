# Changelog

## v0.6.1 - 2026-12-28

### Added

- Sort the bind ports panel by config order, port, name, or status.

### Changed

- The example configs use Docker's embedded DNS (`127.0.0.11`) by default, with Podman's Aardvark DNS as a commented alternative. Existing configs are not changed.

## v0.6.0 - 2026-12-28

### Added

- Test the TCP connection to the servers behind one bind, or behind all of them, from the bind ports panel.
- Delete one backup or all backups from **Backups**, after a confirmation.

## v0.5.0 - 2026-12-28

### Added

- Bind ports panel: every `bind` in the editor with its section, line, and listening status. Select one to jump to its line.
- Port conflict detection for binds shared by two sections and ports already used by another process, which `haproxy -c` does not report. Apply asks for confirmation when there is a conflict.
- Load an earlier config from **Backups** into the editor, review the diff, then apply it.
- Line references in validation and reload output are links that jump to the line in the editor.

### Changed

- Apply is rejected when `haproxy.cfg` changed on disk after it was loaded, for example from another tab. Your edits are kept and the diff switches to the new file.

### Fixed

- Long validation and reload output scrolls instead of being cut off.

## v0.4.0 - 2026-12-10

### Added

- Change the WebUI password from Settings. The current browser stays signed in and keeps unsaved editor changes; other sessions are signed out.

### Changed

- First-time setup asks for the new password twice and no longer requires a setup token. Anyone who can reach an uninitialized WebUI can claim it.
- `WEBUI_AUTH_PASSWORD` is now used only for initial setup or migration. Passwords saved in the data volume take precedence after restart.

## v0.3.0 - 2026-12-10

### Added

- See the diff between unsaved editor changes and the current `haproxy.cfg` without storing a separate draft.
- The example config shows how to defer Tailnet backend DNS so HAProxy can start when names are unresolved and recover backends as DNS becomes available.

### Changed

- WebUI now requires a password and no longer accepts `WEBUI_AUTH_USER`. Set `WEBUI_AUTH_PASSWORD` or complete first-time setup using the one-time token.
- `/api/health` remains unauthenticated and returns only `{"status":"ok"}`. Configuration and network details now require a session.
- Compose uses a prebuilt WebUI image. Set `HAPROXY_WEBUI_IMAGE` to a compatible published tag or load `haproxy-webui:local` on the Docker host.

## v0.2.0 - 2026-12-01

### Added

- `GET /api/network` and a network panel with hostname, FQDN, Tailscale tailnet domain, and non-loopback addresses for `bind`/`server` directives.
- IDE-style `haproxy.cfg` editor (CodeMirror): Ctrl+D multi-select of the next occurrence, Ctrl+F search, bracket matching, and line numbers.
- Tab inserts four-space indentation, Shift+Tab removes it, and `Ctrl+/` toggles `#` comments.
- Config format checks for CRLF, byte order marks, trailing whitespace, and a missing or extra newline at end of file, with one-click formatting and `Ctrl+Shift+F` (`Cmd+Shift+F` on macOS).

### Changed

- Format warnings render as an overlay inside the editor instead of an alert that shifts the layout.
- Apply moved to the editor header and only appears when there are unsaved changes; Actions keeps Reload from disk, Validate, and Reload HAProxy.
- Discarding unsaved changes asks for confirmation in a custom dialog instead of `window.confirm`.
- The Makefile defaults to `go` on PATH instead of wrapping Go through `nix-shell`.

### Removed

- Interactive sections panel and its add/edit/delete transforms; the raw editor is the single source of truth.

## v0.1.1 - 2026-11-30

### Changed

- Compose pulls the published `ghcr.io/m-fadil/haproxy-webui` image instead of building locally; override with `HAPROXY_WEBUI_IMAGE`.
- GitHub Actions use Node 24-compatible action majors, and Go module caching is disabled when no `go.sum` exists.

### Fixed

- Removed the Actions Node 20 deprecation and Go cache restore warnings.

## v0.1.0 - 2026-11-30

### Added

- Single-file HAProxy config editor: view, edit, validate, apply, atomic write, backup, reload, and rollback.
- Interactive sections panel for `global`, `defaults`, and `listen` blocks: add, edit, delete, and live sync with the raw editor.
- Optional HTTP Basic Auth (`WEBUI_AUTH_USER` / `WEBUI_AUTH_PASSWORD`) and a Host allowlist (`ALLOWED_HOSTS`).
- Tailscale Compose stack sharing the config volume and HAProxy master CLI socket.
- CI and release workflows: Linux `amd64`/`arm64` archives with SHA-256 checksums and build provenance, plus a multi-arch GHCR image.

### Changed

- Frontend restructured around a thin `App` shell, feature components, hooks, an API client, and shared types.
- UI, documentation, comments, and backend messages are in English.
- Reloads are serialized with applies; backups are pruned to the newest 50.
- The sections panel keeps `frontend`/`backend`/other blocks under Other without add buttons.

### Fixed

- Sections parser handles indented headers, preserves trailing comments, and uses stable section IDs.
- Reload and rollback failures are surfaced in the UI; failed applies no longer leave stale state.
- JSON content-type enforcement, 413 body limits, CSP, and server read/write timeouts.
- Serve failures now exit non-zero; `Reload file` asks before discarding unsaved edits.

### Security

- Host and Origin checks block DNS rebinding and cross-site state-changing requests.
- Optional Basic Auth, CSP, and Tailscale ACL guidance for exposed deployments.
