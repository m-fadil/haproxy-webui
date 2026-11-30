package config

import "testing"

func TestLoadRejectsPartialAuth(t *testing.T) {
	t.Setenv("WEBUI_AUTH_USER", "admin")
	t.Setenv("WEBUI_AUTH_PASSWORD", "")

	if _, err := Load(); err == nil {
		t.Fatal("expected an error when only the auth user is set")
	}
}

func TestLoadAcceptsAuthPair(t *testing.T) {
	t.Setenv("WEBUI_AUTH_USER", "admin")
	t.Setenv("WEBUI_AUTH_PASSWORD", "secret")

	cfg, err := Load()
	if err != nil {
		t.Fatalf("load: %v", err)
	}
	if cfg.AuthUser != "admin" || cfg.AuthPassword != "secret" {
		t.Fatalf("unexpected auth config: %+v", cfg)
	}
}

func TestEnvList(t *testing.T) {
	t.Setenv("ALLOWED_HOSTS", " localhost , webui.example ,, ")

	got := envList("ALLOWED_HOSTS")
	want := []string{"localhost", "webui.example"}
	if len(got) != len(want) {
		t.Fatalf("envList = %v, want %v", got, want)
	}
	for index := range want {
		if got[index] != want[index] {
			t.Fatalf("envList = %v, want %v", got, want)
		}
	}
}
