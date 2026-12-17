package task

import (
	"encoding/base64"
	"strings"
	"testing"
)

// TestValidateTitle comprueba el recorte de espacios y los límites de longitud
// del título en caracteres Unicode.
func TestValidateTitle(t *testing.T) {
	cases := []struct {
		name    string
		input   string
		want    string
		wantErr bool
	}{
		{name: "recorta espacios", input: "  Comprar pan  ", want: "Comprar pan"},
		{name: "acepta 120 caracteres", input: strings.Repeat("á", 120), want: strings.Repeat("á", 120)},
		{name: "rechaza vacío", input: "   ", wantErr: true},
		{name: "rechaza 121 caracteres", input: strings.Repeat("a", 121), wantErr: true},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			got, err := ValidateTitle(tc.input)
			if tc.wantErr {
				if err == nil {
					t.Fatalf("se esperaba error y se obtuvo %q", got)
				}
				return
			}
			if err != nil {
				t.Fatalf("error inesperado: %v", err)
			}
			if got != tc.want {
				t.Fatalf("se esperaba %q y se obtuvo %q", tc.want, got)
			}
		})
	}
}

// TestValidateDescription comprueba el límite de 1000 caracteres Unicode de la
// descripción.
func TestValidateDescription(t *testing.T) {
	ok := strings.Repeat("é", 1000)
	if got, err := ValidateDescription(ok); err != nil || got != ok {
		t.Fatalf("se esperaba descripción válida; got=%q err=%v", got, err)
	}
	if got, err := ValidateDescription(ok + "x"); err == nil {
		t.Fatalf("se esperaba error para 1001 caracteres; got=%q", got)
	}
	if got, err := ValidateDescription(""); err != nil || got != "" {
		t.Fatalf("la descripción vacía debe ser válida; got=%q err=%v", got, err)
	}
}

// TestValidateID comprueba que solo se acepten UUIDv7 en minúsculas.
func TestValidateID(t *testing.T) {
	cases := []struct {
		name    string
		id      string
		wantErr bool
	}{
		{name: "uuidv7 válido", id: "0190f5c1-1a2b-7c3d-8e4f-5a6b7c8d9e0f"},
		{name: "mayúsculas", id: "0190F5C1-1A2B-7C3D-8E4F-5A6B7C8D9E0F", wantErr: true},
		{name: "versión 4", id: "0190f5c1-1a2b-4c3d-8e4f-5a6b7c8d9e0f", wantErr: true},
		{name: "variante inválida", id: "0190f5c1-1a2b-7c3d-ce4f-5a6b7c8d9e0f", wantErr: true},
		{name: "formato inválido", id: "no-es-uuid", wantErr: true},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			err := ValidateID(tc.id)
			if tc.wantErr && err == nil {
				t.Fatalf("se esperaba error para %q", tc.id)
			}
			if !tc.wantErr && err != nil {
				t.Fatalf("error inesperado para %q: %v", tc.id, err)
			}
		})
	}
}

// TestParseLimit comprueba el valor por defecto y los límites permitidos del
// parámetro limit.
func TestParseLimit(t *testing.T) {
	if got, err := ParseLimit("", false); err != nil || got != DefaultLimit {
		t.Fatalf("sin limit se esperaba %d; got=%d err=%v", DefaultLimit, got, err)
	}
	for _, raw := range []string{"1", "20", "100"} {
		want := 0
		for _, ch := range raw {
			want = want*10 + int(ch-'0')
		}
		if got, err := ParseLimit(raw, true); err != nil || got != want {
			t.Fatalf("limit=%q: se esperaba %d; got=%d err=%v", raw, want, got, err)
		}
	}
	for _, raw := range []string{"", "0", "-1", "101", "abc", "1.5"} {
		if got, err := ParseLimit(raw, true); err == nil {
			t.Fatalf("limit=%q debía ser inválido; got=%d", raw, got)
		}
	}
}

// TestCursor comprueba la compatibilidad con el ejemplo del OAS y el rechazo de
// cursores corruptos o con campos extra.
func TestCursor(t *testing.T) {
	const oasID = "0190f5c1-1a2b-7c3d-8e4f-5a6b7c8d9e0f"
	const oasCursor = "eyJpZCI6IjAxOTBmNWMxLTFhMmItN2MzZC04ZTRmLTVhNmI3YzhkOWUwZiJ9"

	if got := EncodeCursor(oasID); got != oasCursor {
		t.Fatalf("EncodeCursor = %q, se esperaba %q", got, oasCursor)
	}
	if got, err := DecodeCursor(oasCursor); err != nil || got != oasID {
		t.Fatalf("DecodeCursor = %q, err = %v", got, err)
	}

	encode := func(raw string) string {
		return base64.RawURLEncoding.EncodeToString([]byte(raw))
	}
	invalid := []string{
		"no-es-base64url!",
		encode(`{"id":"` + oasID + `","extra":1}`),
		encode(`{"id":"` + oasID + `"}{"id":"otro"}`),
		encode(`{"id":123}`),
		encode(`{"id":"no-es-uuid"}`),
		encode(`[]`),
	}
	for _, cursor := range invalid {
		if got, err := DecodeCursor(cursor); err == nil {
			t.Fatalf("cursor %q debía ser inválido; got=%q", cursor, got)
		}
	}
}

// TestTaskPatchEmpty comprueba la detección de parches vacíos.
func TestTaskPatchEmpty(t *testing.T) {
	if !(TaskPatch{}).Empty() {
		t.Fatal("un parche sin campos debe estar vacío")
	}
	title := "x"
	if (TaskPatch{Title: &title}).Empty() {
		t.Fatal("un parche con título no está vacío")
	}
	completed := false
	if (TaskPatch{Completed: &completed}).Empty() {
		t.Fatal("un parche con completed=false no está vacío")
	}
}
