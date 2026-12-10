package config

import "testing"

func TestLoadAcceptsPasswordOnly(t *testing.T) {
	for _, password := range []string{"", "secret"} {
		t.Setenv("WEBUI_AUTH_PASSWORD", password)
		cfg, err := Load()
		if err != nil {
			t.Fatalf("load: %v", err)
		}
		if cfg.AuthPassword != password {
			t.Fatal("loaded password differs from the environment")
		}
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
