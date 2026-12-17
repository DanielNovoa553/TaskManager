package config

import (
	"strings"
	"testing"
)

// setValidEnv define un entorno completo y válido para las pruebas de Load.
func setValidEnv(t *testing.T) {
	t.Helper()
	t.Setenv("PORT", "8081")
	t.Setenv("TABLE_NAME", "TaskManagerTasks")
	t.Setenv("AWS_REGION", "us-east-1")
}

// TestLoadValid comprueba que Load devuelva la configuración cuando el entorno
// está completo.
func TestLoadValid(t *testing.T) {
	setValidEnv(t)

	cfg, err := Load()
	if err != nil {
		t.Fatalf("error inesperado: %v", err)
	}
	if cfg.Port != "8081" || cfg.TableName != "TaskManagerTasks" || cfg.AWSRegion != "us-east-1" {
		t.Fatalf("configuración inesperada: %+v", cfg)
	}
}

// TestLoadMissingVars comprueba que Load falle indicando cada variable
// obligatoria ausente.
func TestLoadMissingVars(t *testing.T) {
	cases := []struct {
		name   string
		env    string
		expect string
	}{
		{name: "PORT", env: "PORT", expect: "PORT"},
		{name: "TABLE_NAME", env: "TABLE_NAME", expect: "TABLE_NAME"},
		{name: "AWS_REGION", env: "AWS_REGION", expect: "AWS_REGION"},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			setValidEnv(t)
			t.Setenv(tc.env, "")
			_, err := Load()
			if err == nil || !strings.Contains(err.Error(), tc.expect) {
				t.Fatalf("se esperaba error mencionando %s; err=%v", tc.expect, err)
			}
		})
	}
}

// TestLoadInvalidPort comprueba el rechazo de puertos fuera de rango o no
// numéricos.
func TestLoadInvalidPort(t *testing.T) {
	for _, port := range []string{"0", "65536", "-1", "abc"} {
		t.Run(port, func(t *testing.T) {
			setValidEnv(t)
			t.Setenv("PORT", port)
			if _, err := Load(); err == nil {
				t.Fatalf("PORT=%q debía ser inválido", port)
			}
		})
	}
}
