package httpapi

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"
	"time"

	"taskmanager/service/internal/repository"
	"taskmanager/service/internal/task"
)

// testID genera un UUIDv7 determinista y ordenable para las pruebas HTTP.
func testID(seq int) string {
	return fmt.Sprintf("0190f5c2-%04x-7000-8000-%012x", seq, seq)
}

// testEnv agrupa el handler y el repositorio en memoria usados en una prueba.
type testEnv struct {
	handler *Handler
	repo    *repository.MemoryTaskRepository
	seq     int
}

// newTestEnv crea un handler con repositorio en memoria, ids secuenciales y
// reloj fijo para que las pruebas sean deterministas.
func newTestEnv(t *testing.T) *testEnv {
	t.Helper()
	repo := repository.NewMemoryTaskRepository()
	logger := slog.New(slog.NewJSONHandler(io.Discard, nil))
	h := NewHandler(repo, logger)
	env := &testEnv{handler: h, repo: repo}
	h.newID = func() (string, error) {
		env.seq++
		return testID(env.seq), nil
	}
	h.now = func() time.Time {
		return time.Date(2026, 12, 16, 15, 10, 0, 0, time.UTC)
	}
	return env
}

// do envía una petición al handler y devuelve la respuesta grabada.
func (e *testEnv) do(method, target, userID, body string) *httptest.ResponseRecorder {
	var reader io.Reader
	if body != "" {
		reader = strings.NewReader(body)
	}
	req := httptest.NewRequest(method, target, reader)
	if userID != "" {
		req.Header.Set("X-User-Id", userID)
	}
	rec := httptest.NewRecorder()
	e.handler.ServeHTTP(rec, req)
	return rec
}

// seedHandlerTasks inserta count tareas con ids crecientes para un usuario.
func seedHandlerTasks(t *testing.T, repo *repository.MemoryTaskRepository, userID string, count int) {
	t.Helper()
	for seq := 1; seq <= count; seq++ {
		item := task.Task{
			ID:          testID(seq),
			Title:       fmt.Sprintf("Tarea %d", seq),
			Description: fmt.Sprintf("Descripción %d", seq),
			Completed:   seq%2 == 0,
			CreatedAt:   "2026-12-16T15:10:00Z",
		}
		if err := repo.Create(context.Background(), userID, item); err != nil {
			t.Fatalf("crear tarea %d: %v", seq, err)
		}
	}
}

// assertJSONError comprueba status, Content-Type y el formato {code, message}
// del OAS.
func assertJSONError(t *testing.T, rec *httptest.ResponseRecorder, status int, code string) {
	t.Helper()
	if rec.Code != status {
		t.Fatalf("status = %d, se esperaba %d; body=%s", rec.Code, status, rec.Body.String())
	}
	if ct := rec.Header().Get("Content-Type"); ct != "application/json" {
		t.Fatalf("Content-Type = %q, se esperaba application/json", ct)
	}
	var body errorResponse
	if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
		t.Fatalf("respuesta de error no es JSON válido: %v; body=%s", err, rec.Body.String())
	}
	if body.Code != code {
		t.Fatalf("code = %q, se esperaba %q", body.Code, code)
	}
	if body.Message == "" {
		t.Fatal("el mensaje de error no debe estar vacío")
	}
}

// decodeTask decodifica una respuesta JSON de tarea.
func decodeTask(t *testing.T, rec *httptest.ResponseRecorder) task.Task {
	t.Helper()
	var got task.Task
	if err := json.Unmarshal(rec.Body.Bytes(), &got); err != nil {
		t.Fatalf("decodificar tarea: %v; body=%s", err, rec.Body.String())
	}
	return got
}

// decodeTaskList decodifica una respuesta JSON de lista de tareas.
func decodeTaskList(t *testing.T, rec *httptest.ResponseRecorder) taskListResponse {
	t.Helper()
	var got taskListResponse
	if err := json.Unmarshal(rec.Body.Bytes(), &got); err != nil {
		t.Fatalf("decodificar lista: %v; body=%s", err, rec.Body.String())
	}
	return got
}

// TestCreateTask comprueba el alta con title recortado, description opcional,
// id UUIDv7 del sistema, createdAt UTC y completed=false.
func TestCreateTask(t *testing.T) {
	env := newTestEnv(t)

	rec := env.do(http.MethodPost, "/tasks", "user-a", `{"title":"  Comprar pan  ","description":"Pan integral"}`)
	if rec.Code != http.StatusCreated {
		t.Fatalf("status = %d, se esperaba 201; body=%s", rec.Code, rec.Body.String())
	}
	if ct := rec.Header().Get("Content-Type"); ct != "application/json" {
		t.Fatalf("Content-Type = %q", ct)
	}

	var raw map[string]json.RawMessage
	if err := json.Unmarshal(rec.Body.Bytes(), &raw); err != nil {
		t.Fatalf("JSON inválido: %v", err)
	}
	if len(raw) != 5 {
		t.Fatalf("se esperaban 5 campos en la tarea; got=%v", raw)
	}
	for _, key := range []string{"id", "title", "description", "completed", "createdAt"} {
		if _, ok := raw[key]; !ok {
			t.Fatalf("falta el campo %q en la respuesta", key)
		}
	}

	got := decodeTask(t, rec)
	want := task.Task{
		ID:          testID(1),
		Title:       "Comprar pan",
		Description: "Pan integral",
		Completed:   false,
		CreatedAt:   "2026-12-16T15:10:00Z",
	}
	if got != want {
		t.Fatalf("tarea = %+v, se esperaba %+v", got, want)
	}
	if err := task.ValidateID(got.ID); err != nil {
		t.Fatalf("el id generado no es UUIDv7: %v", err)
	}

	rec = env.do(http.MethodPost, "/tasks", "user-a", `{"title":"Solo título"}`)
	if rec.Code != http.StatusCreated {
		t.Fatalf("status = %d, se esperaba 201; body=%s", rec.Code, rec.Body.String())
	}
	got = decodeTask(t, rec)
	if got.ID != testID(2) || got.Title != "Solo título" || got.Description != "" || got.Completed {
		t.Fatalf("tarea sin description inesperada: %+v", got)
	}
}

// TestListTasksPagination60 recorre las tres páginas de 60 tareas usando el
// cursor opaco y comprueba orden descendente y nextCursor null al final.
func TestListTasksPagination60(t *testing.T) {
	env := newTestEnv(t)
	seedHandlerTasks(t, env.repo, "user-a", 60)

	cursor := ""
	pages := 0
	ids := make([]string, 0, 60)
	for {
		target := "/tasks?limit=20"
		if cursor != "" {
			target += "&cursor=" + url.QueryEscape(cursor)
		}
		rec := env.do(http.MethodGet, target, "user-a", "")
		if rec.Code != http.StatusOK {
			t.Fatalf("página %d: status = %d; body=%s", pages+1, rec.Code, rec.Body.String())
		}
		if ct := rec.Header().Get("Content-Type"); ct != "application/json" {
			t.Fatalf("Content-Type = %q", ct)
		}

		page := decodeTaskList(t, rec)
		pages++
		if len(page.Items) != 20 {
			t.Fatalf("página %d: se esperaban 20 tareas; got=%d", pages, len(page.Items))
		}
		for _, item := range page.Items {
			ids = append(ids, item.ID)
		}

		if pages < 3 {
			if page.NextCursor == nil {
				t.Fatalf("página %d: nextCursor no debe ser null", pages)
			}
			decoded, err := task.DecodeCursor(*page.NextCursor)
			if err != nil {
				t.Fatalf("página %d: cursor inválido: %v", pages, err)
			}
			if decoded != page.Items[len(page.Items)-1].ID {
				t.Fatalf("página %d: el cursor debe ser el id del último elemento", pages)
			}
			cursor = *page.NextCursor
		} else if page.NextCursor != nil {
			t.Fatalf("última página: nextCursor debe ser null; got=%q", *page.NextCursor)
		}

		if page.NextCursor == nil {
			break
		}
		if pages > 3 {
			t.Fatalf("se esperaban 3 páginas y se llegó a la %d", pages)
		}
	}

	if pages != 3 || len(ids) != 60 {
		t.Fatalf("se esperaban 3 páginas y 60 tareas; pages=%d len=%d", pages, len(ids))
	}
	for i, id := range ids {
		want := testID(60 - i)
		if id != want {
			t.Fatalf("posición %d: id = %q, se esperaba %q", i, id, want)
		}
	}
}

// TestListTasksLimits comprueba el límite por defecto (20), limit=1 y
// limit=100.
func TestListTasksLimits(t *testing.T) {
	env := newTestEnv(t)
	seedHandlerTasks(t, env.repo, "user-a", 60)

	rec := env.do(http.MethodGet, "/tasks", "user-a", "")
	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d; body=%s", rec.Code, rec.Body.String())
	}
	defaultPage := decodeTaskList(t, rec)
	if len(defaultPage.Items) != 20 || defaultPage.NextCursor == nil {
		t.Fatalf("limit por defecto inesperado: len=%d next=%v", len(defaultPage.Items), defaultPage.NextCursor)
	}
	if defaultPage.Items[0].ID != testID(60) || defaultPage.Items[19].ID != testID(41) {
		t.Fatalf("orden inesperado en la primera página")
	}

	rec = env.do(http.MethodGet, "/tasks?limit=1", "user-a", "")
	one := decodeTaskList(t, rec)
	if rec.Code != http.StatusOK || len(one.Items) != 1 || one.Items[0].ID != testID(60) || one.NextCursor == nil {
		t.Fatalf("limit=1 inesperado: status=%d len=%d next=%v", rec.Code, len(one.Items), one.NextCursor)
	}

	rec = env.do(http.MethodGet, "/tasks?limit=100", "user-a", "")
	all := decodeTaskList(t, rec)
	if rec.Code != http.StatusOK || len(all.Items) != 60 || all.NextCursor != nil {
		t.Fatalf("limit=100 inesperado: status=%d len=%d next=%v", rec.Code, len(all.Items), all.NextCursor)
	}
}

// TestListTasksEmpty comprueba que items sea [] (no null) y nextCursor null
// cuando no hay tareas.
func TestListTasksEmpty(t *testing.T) {
	env := newTestEnv(t)

	rec := env.do(http.MethodGet, "/tasks", "user-a", "")
	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d; body=%s", rec.Code, rec.Body.String())
	}
	if got := rec.Body.String(); got != `{"items":[],"nextCursor":null}` {
		t.Fatalf("body = %s", got)
	}
	if ct := rec.Header().Get("Content-Type"); ct != "application/json" {
		t.Fatalf("Content-Type = %q", ct)
	}
}

// TestListTasksOASCursor comprueba que el cursor de ejemplo del OAS se acepte y
// filtre por id.
func TestListTasksOASCursor(t *testing.T) {
	const oasCursor = "eyJpZCI6IjAxOTBmNWMxLTFhMmItN2MzZC04ZTRmLTVhNmI3YzhkOWUwZiJ9"
	lowID := "0190f5c1-0000-7000-8000-000000000001"
	highID := "0190f5c2-0001-7000-8000-000000000001"
	env := newTestEnv(t)
	for _, id := range []string{lowID, highID} {
		if err := env.repo.Create(context.Background(), "user-a", task.Task{ID: id, Title: "Tarea"}); err != nil {
			t.Fatalf("crear tarea: %v", err)
		}
	}

	rec := env.do(http.MethodGet, "/tasks?cursor="+oasCursor, "user-a", "")
	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d; body=%s", rec.Code, rec.Body.String())
	}
	page := decodeTaskList(t, rec)
	if len(page.Items) != 1 || page.Items[0].ID != lowID || page.NextCursor != nil {
		t.Fatalf("el cursor del OAS debe devolver solo la tarea anterior; got=%+v", page)
	}

	rec = env.do(http.MethodGet, "/tasks", "user-a", "")
	page = decodeTaskList(t, rec)
	if len(page.Items) != 2 || page.Items[0].ID != highID || page.Items[1].ID != lowID {
		t.Fatalf("sin cursor se esperaban ambas tareas ordenadas; got=%+v", page)
	}
}

// TestUpdateTask comprueba parches parciales, recorte de title y conservación
// de los campos no enviados.
func TestUpdateTask(t *testing.T) {
	env := newTestEnv(t)
	original := task.Task{
		ID:          testID(1),
		Title:       "Original",
		Description: "Descripción original",
		Completed:   false,
		CreatedAt:   "2026-12-16T15:10:00Z",
	}
	if err := env.repo.Create(context.Background(), "user-a", original); err != nil {
		t.Fatalf("crear tarea: %v", err)
	}

	rec := env.do(http.MethodPatch, "/tasks/"+original.ID, "user-a", `{"title":"  Nuevo título  ","completed":true}`)
	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d; body=%s", rec.Code, rec.Body.String())
	}
	if ct := rec.Header().Get("Content-Type"); ct != "application/json" {
		t.Fatalf("Content-Type = %q", ct)
	}
	got := decodeTask(t, rec)
	want := task.Task{
		ID:          original.ID,
		Title:       "Nuevo título",
		Description: "Descripción original",
		Completed:   true,
		CreatedAt:   original.CreatedAt,
	}
	if got != want {
		t.Fatalf("tarea = %+v, se esperaba %+v", got, want)
	}

	rec = env.do(http.MethodPatch, "/tasks/"+original.ID, "user-a", `{"description":""}`)
	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d; body=%s", rec.Code, rec.Body.String())
	}
	got = decodeTask(t, rec)
	if got.Description != "" || got.Title != "Nuevo título" || !got.Completed {
		t.Fatalf("parche de description inesperado: %+v", got)
	}

	rec = env.do(http.MethodPatch, "/tasks/"+original.ID, "user-a", `{"completed":false}`)
	got = decodeTask(t, rec)
	if rec.Code != http.StatusOK || got.Completed {
		t.Fatalf("parche de completed inesperado: status=%d got=%+v", rec.Code, got)
	}
}

// TestTaskIsolationAcrossUsers comprueba que cada usuario solo liste y
// modifique sus propias tareas.
func TestTaskIsolationAcrossUsers(t *testing.T) {
	env := newTestEnv(t)
	seedHandlerTasks(t, env.repo, "user-a", 2)

	rec := env.do(http.MethodGet, "/tasks", "user-b", "")
	otherList := decodeTaskList(t, rec)
	if rec.Code != http.StatusOK || len(otherList.Items) != 0 || otherList.NextCursor != nil {
		t.Fatalf("user-b no debe ver tareas de user-a: status=%d page=%+v", rec.Code, otherList)
	}

	rec = env.do(http.MethodPatch, "/tasks/"+testID(1), "user-b", `{"title":"Intruso"}`)
	assertJSONError(t, rec, http.StatusNotFound, codeNotFound)

	rec = env.do(http.MethodDelete, "/tasks/"+testID(1), "user-b", "")
	assertJSONError(t, rec, http.StatusNotFound, codeNotFound)

	rec = env.do(http.MethodGet, "/tasks", "user-a", "")
	ownerList := decodeTaskList(t, rec)
	if len(ownerList.Items) != 2 || ownerList.Items[1].Title != "Tarea 1" {
		t.Fatalf("las tareas de user-a no deben cambiar: %+v", ownerList.Items)
	}
}

// TestDeleteTask comprueba el 204 sin cuerpo, el 404 al repetir y el 400 con id
// inválido.
func TestDeleteTask(t *testing.T) {
	env := newTestEnv(t)
	seedHandlerTasks(t, env.repo, "user-a", 1)

	rec := env.do(http.MethodDelete, "/tasks/"+testID(1), "user-a", "")
	if rec.Code != http.StatusNoContent {
		t.Fatalf("status = %d; body=%s", rec.Code, rec.Body.String())
	}
	if rec.Body.Len() != 0 {
		t.Fatalf("204 no debe tener cuerpo; got=%q", rec.Body.String())
	}

	rec = env.do(http.MethodDelete, "/tasks/"+testID(1), "user-a", "")
	assertJSONError(t, rec, http.StatusNotFound, codeNotFound)

	rec = env.do(http.MethodDelete, "/tasks/no-es-uuid", "user-a", "")
	assertJSONError(t, rec, http.StatusBadRequest, codeValidation)
}
