package httpapi

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"taskmanager/service/internal/task"
)

// TestUnauthorized comprueba el 401 UNAUTHORIZED cuando falta X-User-Id en
// todas las rutas del contrato.
func TestUnauthorized(t *testing.T) {
	env := newTestEnv(t)
	cases := []struct {
		method string
		target string
		body   string
	}{
		{method: http.MethodGet, target: "/tasks"},
		{method: http.MethodPost, target: "/tasks", body: `{"title":"x"}`},
		{method: http.MethodPatch, target: "/tasks/" + testID(1), body: `{"completed":true}`},
		{method: http.MethodDelete, target: "/tasks/" + testID(1)},
	}

	for _, tc := range cases {
		t.Run(tc.method+" "+tc.target, func(t *testing.T) {
			rec := env.do(tc.method, tc.target, "", tc.body)
			assertJSONError(t, rec, http.StatusUnauthorized, codeUnauthorized)

			req := httptest.NewRequest(tc.method, tc.target, strings.NewReader(tc.body))
			req.Header.Set("X-User-Id", "   ")
			rec = httptest.NewRecorder()
			env.handler.ServeHTTP(rec, req)
			assertJSONError(t, rec, http.StatusUnauthorized, codeUnauthorized)
		})
	}
}

// TestCreateTaskValidation comprueba el rechazo de cuerpos inválidos, campos
// desconocidos, null y tipos incorrectos en POST /tasks.
func TestCreateTaskValidation(t *testing.T) {
	env := newTestEnv(t)
	long := strings.Repeat("a", 121)
	longDescription := strings.Repeat("a", 1001)
	cases := []struct {
		name string
		body string
	}{
		{name: "sin título", body: `{}`},
		{name: "título vacío", body: `{"title":""}`},
		{name: "título solo espacios", body: `{"title":"   "}`},
		{name: "título largo", body: fmt.Sprintf(`{"title":%q}`, long)},
		{name: "título numérico", body: `{"title":123}`},
		{name: "título null", body: `{"title":null}`},
		{name: "descripción numérica", body: `{"title":"ok","description":123}`},
		{name: "descripción null", body: `{"title":"ok","description":null}`},
		{name: "descripción larga", body: fmt.Sprintf(`{"title":"ok","description":%q}`, longDescription)},
		{name: "campo completed desconocido", body: `{"title":"ok","completed":true}`},
		{name: "campo id desconocido", body: `{"title":"ok","id":"` + testID(1) + `"}`},
		{name: "campo userId desconocido", body: `{"title":"ok","userId":"otro"}`},
		{name: "JSON mal formado", body: `{"title":`},
		{name: "arreglo", body: `[]`},
		{name: "null", body: `null`},
		{name: "cuerpo vacío", body: ``},
		{name: "contenido extra", body: `{"title":"ok"} {"title":"extra"}`},
		{name: "coma final", body: `{"title":"ok",}`},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			rec := env.do(http.MethodPost, "/tasks", "user-a", tc.body)
			assertJSONError(t, rec, http.StatusBadRequest, codeValidation)
		})
	}

	items, _, err := env.repo.List(context.Background(), "user-a", 20, "")
	if err != nil {
		t.Fatalf("listar: %v", err)
	}
	if len(items) != 0 {
		t.Fatalf("no se debió crear ninguna tarea; got=%d", len(items))
	}
}

// TestListTasksInvalidParams comprueba el 400 para limit y cursor inválidos.
func TestListTasksInvalidParams(t *testing.T) {
	env := newTestEnv(t)
	encode := func(raw string) string {
		return base64.RawURLEncoding.EncodeToString([]byte(raw))
	}
	targets := []string{
		"/tasks?limit=0",
		"/tasks?limit=101",
		"/tasks?limit=-1",
		"/tasks?limit=abc",
		"/tasks?limit=",
		"/tasks?cursor=no-es-base64url!",
		"/tasks?cursor=" + encode(`{"id":"no-es-uuid"}`),
		"/tasks?cursor=" + encode(`{"id":"`+testID(1)+`","extra":1}`),
	}

	for _, target := range targets {
		t.Run(target, func(t *testing.T) {
			rec := env.do(http.MethodGet, target, "user-a", "")
			assertJSONError(t, rec, http.StatusBadRequest, codeValidation)
		})
	}
}

// TestUpdateTaskValidation comprueba el 400 para id inválido y para cuerpos
// inválidos o vacíos en PATCH /tasks/{id}.
func TestUpdateTaskValidation(t *testing.T) {
	env := newTestEnv(t)
	seedHandlerTasks(t, env.repo, "user-a", 1)
	longTitle := strings.Repeat("a", 121)
	longDescription := strings.Repeat("a", 1001)

	pathCases := []string{
		"/tasks/no-es-uuid",
		"/tasks/" + strings.ToUpper(testID(1)),
		"/tasks/0190f5c1-1a2b-4c3d-8e4f-5a6b7c8d9e0f",
	}
	for _, target := range pathCases {
		t.Run("path "+target, func(t *testing.T) {
			rec := env.do(http.MethodPatch, target, "user-a", `{"title":"x"}`)
			assertJSONError(t, rec, http.StatusBadRequest, codeValidation)
		})
	}

	bodyCases := []struct {
		name string
		body string
	}{
		{name: "objeto vacío", body: `{}`},
		{name: "campo desconocido", body: `{"foo":"bar"}`},
		{name: "título vacío", body: `{"title":""}`},
		{name: "título solo espacios", body: `{"title":"   "}`},
		{name: "título null", body: `{"title":null}`},
		{name: "título numérico", body: `{"title":123}`},
		{name: "título largo", body: fmt.Sprintf(`{"title":%q}`, longTitle)},
		{name: "descripción null", body: `{"description":null}`},
		{name: "descripción numérica", body: `{"description":123}`},
		{name: "descripción larga", body: fmt.Sprintf(`{"description":%q}`, longDescription)},
		{name: "completed string", body: `{"completed":"true"}`},
		{name: "completed null", body: `{"completed":null}`},
		{name: "completed número", body: `{"completed":1}`},
		{name: "campo id desconocido", body: `{"id":"` + testID(1) + `"}`},
		{name: "campo createdAt desconocido", body: `{"createdAt":"2026-12-16T15:10:00Z"}`},
		{name: "campo userId desconocido", body: `{"userId":"otro"}`},
		{name: "JSON mal formado", body: `{"title":`},
		{name: "arreglo", body: `[]`},
		{name: "null", body: `null`},
		{name: "cuerpo vacío", body: ``},
		{name: "contenido extra", body: `{"completed":true} {"completed":false}`},
	}
	for _, tc := range bodyCases {
		t.Run(tc.name, func(t *testing.T) {
			rec := env.do(http.MethodPatch, "/tasks/"+testID(1), "user-a", tc.body)
			assertJSONError(t, rec, http.StatusBadRequest, codeValidation)
		})
	}

	// La tarea original no debe haberse modificado por los intentos fallidos.
	rec := env.do(http.MethodGet, "/tasks", "user-a", "")
	page := decodeTaskList(t, rec)
	if len(page.Items) != 1 || page.Items[0].Title != "Tarea 1" || page.Items[0].Completed {
		t.Fatalf("la tarea no debió cambiar: %+v", page.Items)
	}
}

// TestUpdateAndDeleteNotFound comprueba el 404 cuando el id es válido pero no
// existe para el usuario.
func TestUpdateAndDeleteNotFound(t *testing.T) {
	env := newTestEnv(t)

	rec := env.do(http.MethodPatch, "/tasks/"+testID(99), "user-a", `{"completed":true}`)
	assertJSONError(t, rec, http.StatusNotFound, codeNotFound)

	rec = env.do(http.MethodDelete, "/tasks/"+testID(99), "user-a", "")
	assertJSONError(t, rec, http.StatusNotFound, codeNotFound)
}

// TestUnknownRoutesAndMethods comprueba el 404 NOT_FOUND en rutas y métodos no
// soportados, siempre con formato OAS.
func TestUnknownRoutesAndMethods(t *testing.T) {
	env := newTestEnv(t)
	cases := []struct {
		method string
		target string
	}{
		{method: http.MethodGet, target: "/"},
		{method: http.MethodGet, target: "/tareas"},
		{method: http.MethodPut, target: "/tasks"},
		{method: http.MethodDelete, target: "/tasks"},
		{method: http.MethodGet, target: "/tasks/" + testID(1)},
		{method: http.MethodPost, target: "/tasks/" + testID(1)},
		{method: http.MethodGet, target: "/tasks/" + testID(1) + "/extra"},
	}
	for _, tc := range cases {
		t.Run(tc.method+" "+tc.target, func(t *testing.T) {
			rec := env.do(tc.method, tc.target, "user-a", "")
			assertJSONError(t, rec, http.StatusNotFound, codeNotFound)
		})
	}

	// Sin X-User-Id el middleware responde 401 incluso en rutas desconocidas.
	rec := env.do(http.MethodGet, "/desconocida", "", "")
	assertJSONError(t, rec, http.StatusUnauthorized, codeUnauthorized)
}

// failingRepo simula errores internos del repositorio en todas las operaciones.
type failingRepo struct {
	err error
}

// List devuelve el error interno configurado.
func (f failingRepo) List(context.Context, string, int, string) ([]task.Task, string, error) {
	return nil, "", f.err
}

// Create devuelve el error interno configurado.
func (f failingRepo) Create(context.Context, string, task.Task) error {
	return f.err
}

// Update devuelve el error interno configurado.
func (f failingRepo) Update(context.Context, string, string, task.TaskPatch) (task.Task, error) {
	return task.Task{}, f.err
}

// Delete devuelve el error interno configurado.
func (f failingRepo) Delete(context.Context, string, string) error {
	return f.err
}

// TestInternalError comprueba que los fallos del repositorio respondan 500 con
// el mensaje genérico del OAS sin filtrar el detalle interno.
func TestInternalError(t *testing.T) {
	internalErr := errors.New("detalle interno secreto")
	logger := slog.New(slog.NewJSONHandler(io.Discard, nil))
	h := NewHandler(failingRepo{err: internalErr}, logger)

	cases := []struct {
		method string
		target string
		body   string
	}{
		{method: http.MethodGet, target: "/tasks"},
		{method: http.MethodPost, target: "/tasks", body: `{"title":"Tarea"}`},
		{method: http.MethodPatch, target: "/tasks/" + testID(1), body: `{"completed":true}`},
		{method: http.MethodDelete, target: "/tasks/" + testID(1)},
	}
	for _, tc := range cases {
		t.Run(tc.method+" "+tc.target, func(t *testing.T) {
			req := httptest.NewRequest(tc.method, tc.target, strings.NewReader(tc.body))
			req.Header.Set("X-User-Id", "user-a")
			rec := httptest.NewRecorder()
			h.ServeHTTP(rec, req)

			assertJSONError(t, rec, http.StatusInternalServerError, codeInternal)
			if strings.Contains(rec.Body.String(), "secreto") {
				t.Fatalf("la respuesta no debe filtrar el error interno: %s", rec.Body.String())
			}
			var body errorResponse
			if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil || body.Message != messageInternal {
				t.Fatalf("mensaje interno inesperado: %+v err=%v", body, err)
			}
		})
	}
}

// TestCreateTaskIDGenerationError comprueba que un fallo al generar el UUIDv7
// responda 500 INTERNAL_ERROR.
func TestCreateTaskIDGenerationError(t *testing.T) {
	env := newTestEnv(t)
	env.handler.newID = func() (string, error) {
		return "", errors.New("sin entropía")
	}

	rec := env.do(http.MethodPost, "/tasks", "user-a", `{"title":"Tarea"}`)
	assertJSONError(t, rec, http.StatusInternalServerError, codeInternal)
}
