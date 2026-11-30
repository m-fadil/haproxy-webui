# HAProxy WebUI

Web UI untuk mengelola satu file `haproxy.cfg`: lihat, edit, validasi, terapkan, dan reload HAProxy.

Fase 1 fokus pada fungsi: editor raw, validasi, backup, atomic write, reload, dan rollback. Belum ada auth, diff viewer, atau riwayat di UI.

## Stack

- **Backend**: Go (standard library), disusun sebagai aplikasi biasa dengan `cmd/` dan `internal/`.
- **Frontend**: Vite + React + TypeScript.
- **UI**: Tailwind CSS v4 + shadcn/ui (preset `radix-nova`), token di `src/index.css`, komponen di `src/components/ui`.
- **Toolchain**: Go dijalankan lewat `nix-shell -p go` karena Go tidak terpasang langsung di mesin ini.

## Struktur

```text
cmd/webui/main.go          entrypoint, signal, graceful shutdown
internal/config/           env, .env loader, validasi konfigurasi
internal/haproxy/          domain: meta, read, validate, apply, reload
internal/httpapi/          HTTP: router, handler, static SPA, middleware
Makefile                   dev, build, test, lint, clean
src/                       React + shadcn/ui
src/components/ui/         komponen shadcn
src/lib/utils.ts           cn()
examples/haproxy.cfg       contoh config
```

Pemisahan ini menjaga aturan bisnis HAProxy tetap di `internal/haproxy`, sedangkan HTTP hanya menerjemahkan request/response.

## Prasyarat

- Node.js 20.12+.
- `nix-shell` dengan Go (`nix-shell -p go --version`).
- Binary HAProxy untuk `haproxy -c` (versi harus sama dengan HAProxy yang berjalan).
- HAProxy dijalankan dengan master CLI socket (`-S`) untuk apply/reload.

## Menjalankan development

```bash
npm install
cp .env.example .env
cp examples/haproxy.cfg data/haproxy.cfg
make dev
# atau: npm run dev
```

- UI: <http://localhost:5173>
- API: <http://127.0.0.1:3001>
- `make dev` membangun `bin/haproxy-webui-dev`, menjalankannya bersama Vite, dan membersihkan kedua proses saat Ctrl+C.
- Perubahan backend memerlukan restart `make dev`; Vite tetap HMR untuk frontend.
- `make help` menampilkan target yang tersedia.

Menjalankan API saja:

```bash
make dev-api
# atau: npm run dev:api
```

## Build dan jalankan

```bash
make build
make start
# atau: npm run build && npm start
```

- `make build` menjalankan typecheck, build Vite ke `dist/`, lalu `go build` ke `bin/haproxy-webui`.
- `make start` menjalankan binary Go; UI dan API sama-sama di <http://127.0.0.1:3001>.
- Go membaca `.env` sendiri saat startup.

## Test dan lint

```bash
make test
make lint
# atau: npm run test:api && npm run lint
```

- `make test` menjalankan `go test ./...` via nix-shell.
- `make lint` menjalankan oxlint dan `go vet`.
- Test backend memakai fake binary HAProxy dan fake master socket; HAProxy nyata belum diuji di mesin ini.

## Docker

Build image:

```bash
docker build -t haproxy-webui:local .
```

Atau langsung lewat Compose:

```bash
cp .env.example .env
# isi TS_AUTHKEY
docker compose up -d --build
```

- `tailscale` menjadi pemilik network namespace.
- `webui` ikut `network_mode: service:tailscale`, jadi UI tersedia di `http://<TS_HOSTNAME>.<tailnet>.ts.net:9000` tanpa external network.
- `haproxy` juga ikut netns Tailscale dan menunggu `webui` sehat.
- Volume `haproxy-data` dipakai bersama: webui menulis `/config/haproxy.cfg`, HAProxy membaca `/usr/local/etc/haproxy:ro`.
- Volume `haproxy-run` membawa master CLI socket; HAProxy menulis socket, webui mengirim `reload`.
- Entrypoint webui mengisi config awal dari `examples/haproxy.cfg` jika volume masih kosong, lalu drop ke UID 1000/GID 99.
- Image final memakai basis `haproxy:3.0-alpine` agar binary HAProxy untuk `haproxy -c` selalu tersedia.

Untuk pengujian lokal tanpa Tailscale, gunakan file Compose terpisah yang mengganti service `tailscale` dengan netns owner sederhana dan mem-publish port `9000`.

## Konfigurasi

| Variabel | Default | Keterangan |
|---|---|---|
| `HOST` | `127.0.0.1` | Alamat listen API |
| `PORT` | `3001` | Port API |
| `WEB_DIR` | `./dist` | Direktori hasil build frontend |
| `HAPROXY_CONFIG` | `./data/haproxy.cfg` | File yang dikelola; harus writable |
| `HAPROXY_BIN` | `haproxy` | Binary untuk `haproxy -c` |
| `HAPROXY_MASTER_SOCKET` | `/var/run/haproxy/master.sock` | Socket master CLI |
| `HAPROXY_BACKUP_DIR` | `./data/backups` | Tempat backup |
| `HAPROXY_RELOAD_TIMEOUT_MS` | `15000` | Timeout reload |
| `HAPROXY_VALIDATE_TIMEOUT_MS` | `10000` | Timeout validasi |
| `VITE_API_TARGET` | `http://127.0.0.1:3001` | Target proxy Vite |

Gunakan path absolut di config HAProxy. Validasi berjalan di direktori config, sedangkan HAProxy di container bisa berjalan dari direktori lain.

## Integrasi dengan HAProxy

Container HAProxy harus membuka master CLI:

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

WebUI harus bisa:

- membaca dan menulis file config yang sama;
- mengakses socket master CLI.

Jika WebUI berjalan di host, mount direktori socket ke host dan arahkan `HAPROXY_MASTER_SOCKET` ke path host. Jika berjalan sebagai container, gunakan volume yang sama dan UID/GID yang cocok dengan opsi `uid`/`gid`.

Contoh untuk stack `tailscale-haproxy`:

```dotenv
HAPROXY_CONFIG=/home/fadil/Projects/docker-stacks/tailscale-haproxy/config/haproxy.cfg
HAPROXY_MASTER_SOCKET=/path/host/ke/haproxy-run/master.sock
HAPROXY_BIN=/usr/local/sbin/haproxy
```

Stack tersebut belum membuka master CLI; tambahkan `-S` dan volume socket terlebih dahulu.

## Alur apply

1. Config divalidasi dengan `haproxy -c`.
2. Config lama dibackup ke `HAPROXY_BACKUP_DIR`.
3. Config baru ditulis ke file sementara di direktori yang sama, lalu di-rename atomik.
4. WebUI mengirim `reload` ke master CLI.
5. Jika reload gagal, config lama dikembalikan dan reload dicoba lagi.

`Apply` diserialisasi dengan mutex agar dua request tidak saling menimpa.

## API

| Method | Path | Fungsi |
|---|---|---|
| `GET` | `/api/health` | Status path, binary, dan socket |
| `GET` | `/api/config` | Isi config saat ini |
| `POST` | `/api/validate` | Validasi `{ "content": "..." }` |
| `POST` | `/api/apply` | Validasi, backup, tulis, reload |
| `POST` | `/api/reload` | Reload tanpa mengubah config |

## shadcn dan token

- Token warna, radius, dan font ada di `src/index.css`.
- Tema aktif adalah dark (`<html class="dark">`).
- Komponen yang dipakai: Button, Card, Badge, Textarea, Alert, Separator, ScrollArea, Spinner.
- Tambah komponen dengan CLI, jangan menulis ulang komponen shadcn:

```bash
npx shadcn@latest add dialog table
```

## Keamanan

Fase 1 belum punya autentikasi. Backend default hanya listen di `127.0.0.1`.

Jangan expose UI ke jaringan publik. Jika perlu diakses dari Tailscale atau jaringan lain:

- tambahkan auth di reverse proxy atau aplikasi;
- batasi dengan Tailscale ACL;
- gunakan HTTPS;
- jangan beri akses Docker socket.

Siapa pun yang bisa membuka UI bisa mengubah config proxy dan me-reload HAProxy.

## Batasan Fase 1

- Editor raw; belum ada form mapping terstruktur.
- Belum ada diff viewer, riwayat di UI, atau multi-file config.
- Belum ada autentikasi dan audit log.
- Belum ada image Docker.
- Reload hanya lewat master CLI; belum ada fallback `kill -USR2`.
- Backend Go dan UI belum diuji terhadap HAProxy nyata; test memakai fake binary/socket.
