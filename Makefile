SHELL := $(shell command -v bash)
.DEFAULT_GOAL := help

GO ?= nix-shell -p go --run
VITE ?= ./node_modules/.bin/vite
BIN := ./bin/haproxy-webui
BIN_DEV := ./bin/haproxy-webui-dev
GO_SOURCES := $(shell find cmd internal -name '*.go' -type f)

.PHONY: help dev dev-api dev-web build build-web build-api start test test-web lint fmt install clean

help:
	@printf '%s\n' \
		'make dev       Build and run Go API + Vite' \
		'make dev-api   Run Go API with nix-shell' \
		'make dev-web   Run Vite only' \
		'make build     Build frontend and Go binary' \
		'make test      Run Go tests' \
		'make test-web  Run frontend tests' \
		'make lint      Run oxlint and go vet' \
		'make start     Run the built binary' \
		'make fmt       Format Go sources' \
		'make clean     Remove bin/ and dist/'

dev: $(BIN_DEV)
	@set -euo pipefail; \
	api=; web=; \
	cleanup() { [ -n "$$api" ] && kill "$$api" 2>/dev/null || true; [ -n "$$web" ] && kill "$$web" 2>/dev/null || true; }; \
	trap cleanup INT TERM EXIT; \
	$(BIN_DEV) & api=$$!; \
	$(VITE) & web=$$!; \
	wait -n

$(BIN_DEV): $(GO_SOURCES) go.mod
	@mkdir -p $(dir $(BIN_DEV))
	$(GO) 'CGO_ENABLED=0 go build -o $(BIN_DEV) ./cmd/webui'

dev-api:
	$(GO) 'CGO_ENABLED=0 go run ./cmd/webui'

dev-web:
	$(VITE)

build: build-web build-api

build-web:
	npm run build:web

build-api:
	@mkdir -p $(dir $(BIN))
	$(GO) 'CGO_ENABLED=0 go build -trimpath -o $(BIN) ./cmd/webui'

$(BIN): $(GO_SOURCES) go.mod
	@mkdir -p $(dir $(BIN))
	$(GO) 'CGO_ENABLED=0 go build -trimpath -o $(BIN) ./cmd/webui'

start: $(BIN)
	$(BIN)

test:
	$(GO) 'go test ./...'

test-web:
	./node_modules/.bin/vitest run

lint:
	./node_modules/.bin/oxlint
	$(GO) 'go vet ./...'

fmt:
	$(GO) 'gofmt -w $$(find cmd internal -name "*.go")'

install:
	npm install

clean:
	rm -rf bin dist
