package repository

import (
	"context"
	"errors"
	"fmt"
	"testing"

	"taskmanager/service/internal/task"
)

// testTaskID genera un UUIDv7 determinista y ordenable para las pruebas.
func testTaskID(seq int) string {
	return fmt.Sprintf("0190f5c2-%04x-7000-8000-%012x", seq, seq)
}

// seedTasks inserta count tareas con ids crecientes (1..count) para el usuario.
func seedTasks(t *testing.T, repo *MemoryTaskRepository, userID string, count int) {
	t.Helper()
	for seq := 1; seq <= count; seq++ {
		item := task.Task{
			ID:          testTaskID(seq),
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

// TestMemoryListPagination comprueba el orden descendente, el lookahead
// (limit+1), las páginas de 60 tareas y el aislamiento por userId.
func TestMemoryListPagination(t *testing.T) {
	ctx := context.Background()
	repo := NewMemoryTaskRepository()
	seedTasks(t, repo, "user-a", 60)
	seedTasks(t, repo, "user-b", 5)

	cursor := ""
	page := 0
	var got []task.Task
	for {
		items, nextID, err := repo.List(ctx, "user-a", 20, cursor)
		if err != nil {
			t.Fatalf("listar página %d: %v", page+1, err)
		}
		page++
		got = append(got, items...)

		switch page {
		case 1:
			if len(items) != 20 || items[0].ID != testTaskID(60) || items[19].ID != testTaskID(41) {
				t.Fatalf("página 1 inesperada: len=%d", len(items))
			}
			if nextID != testTaskID(41) {
				t.Fatalf("nextID de página 1 = %q, se esperaba %q", nextID, testTaskID(41))
			}
		case 2:
			if len(items) != 20 || items[0].ID != testTaskID(40) || items[19].ID != testTaskID(21) {
				t.Fatalf("página 2 inesperada: len=%d", len(items))
			}
			if nextID != testTaskID(21) {
				t.Fatalf("nextID de página 2 = %q, se esperaba %q", nextID, testTaskID(21))
			}
		case 3:
			if len(items) != 20 || items[0].ID != testTaskID(20) || items[19].ID != testTaskID(1) {
				t.Fatalf("página 3 inesperada: len=%d", len(items))
			}
			if nextID != "" {
				t.Fatalf("la última página no debe tener nextID; got=%q", nextID)
			}
		default:
			t.Fatalf("se esperaban 3 páginas y se llegó a la %d", page)
		}

		if nextID == "" {
			break
		}
		cursor = nextID
	}

	if page != 3 {
		t.Fatalf("se esperaban 3 páginas; got=%d", page)
	}
	if len(got) != 60 {
		t.Fatalf("se esperaban 60 tareas; got=%d", len(got))
	}
	for i := 1; i < len(got); i++ {
		if got[i-1].ID <= got[i].ID {
			t.Fatalf("el orden no es descendente en la posición %d: %s <= %s", i, got[i-1].ID, got[i].ID)
		}
	}

	otherItems, otherNext, err := repo.List(ctx, "user-b", 20, "")
	if err != nil {
		t.Fatalf("listar user-b: %v", err)
	}
	if len(otherItems) != 5 || otherNext != "" {
		t.Fatalf("user-b debe ver solo sus 5 tareas; len=%d next=%q", len(otherItems), otherNext)
	}

	unknownItems, unknownNext, err := repo.List(ctx, "user-c", 20, "")
	if err != nil {
		t.Fatalf("listar user-c: %v", err)
	}
	if unknownItems == nil || len(unknownItems) != 0 || unknownNext != "" {
		t.Fatalf("user-c debe recibir una lista vacía no nil; items=%v next=%q", unknownItems, unknownNext)
	}
}

// TestMemoryListEdgeCases comprueba múltiplos exactos del límite, límites 1 y
// 100, y el filtro por cursor.
func TestMemoryListEdgeCases(t *testing.T) {
	ctx := context.Background()
	repo := NewMemoryTaskRepository()
	seedTasks(t, repo, "user-a", 40)

	first, next, err := repo.List(ctx, "user-a", 20, "")
	if err != nil {
		t.Fatalf("página 1: %v", err)
	}
	if len(first) != 20 || next != testTaskID(21) {
		t.Fatalf("página 1 inesperada: len=%d next=%q", len(first), next)
	}
	second, next, err := repo.List(ctx, "user-a", 20, next)
	if err != nil {
		t.Fatalf("página 2: %v", err)
	}
	if len(second) != 20 || next != "" {
		t.Fatalf("con 40 tareas la página 2 debe ser la última; len=%d next=%q", len(second), next)
	}

	one, next, err := repo.List(ctx, "user-a", 1, "")
	if err != nil {
		t.Fatalf("limit 1: %v", err)
	}
	if len(one) != 1 || one[0].ID != testTaskID(40) || next != testTaskID(40) {
		t.Fatalf("limit 1 inesperado: len=%d next=%q", len(one), next)
	}

	all, next, err := repo.List(ctx, "user-a", 100, "")
	if err != nil {
		t.Fatalf("limit 100: %v", err)
	}
	if len(all) != 40 || next != "" {
		t.Fatalf("limit 100 debe devolver todas y no tener siguiente; len=%d next=%q", len(all), next)
	}

	afterCursor, next, err := repo.List(ctx, "user-a", 20, testTaskID(5))
	if err != nil {
		t.Fatalf("con cursor: %v", err)
	}
	if len(afterCursor) != 4 || afterCursor[0].ID != testTaskID(4) || afterCursor[3].ID != testTaskID(1) || next != "" {
		t.Fatalf("resultado con cursor inesperado: len=%d next=%q", len(afterCursor), next)
	}
}

// TestMemoryCRUDAndIsolation comprueba crear, actualizar, eliminar y que las
// operaciones de un usuario no afecten a otro.
func TestMemoryCRUDAndIsolation(t *testing.T) {
	ctx := context.Background()
	repo := NewMemoryTaskRepository()
	id := testTaskID(1)
	original := task.Task{
		ID:          id,
		Title:       "Original",
		Description: "Descripción original",
		Completed:   false,
		CreatedAt:   "2026-12-16T15:10:00Z",
	}
	if err := repo.Create(ctx, "user-a", original); err != nil {
		t.Fatalf("crear: %v", err)
	}

	// Otro usuario no puede actualizar ni eliminar la tarea.
	title := "Cambio"
	completed := true
	if _, err := repo.Update(ctx, "user-b", id, task.TaskPatch{Title: &title}); !errors.Is(err, task.ErrNotFound) {
		t.Fatalf("update de otro usuario debe dar ErrNotFound; err=%v", err)
	}
	if err := repo.Delete(ctx, "user-b", id); !errors.Is(err, task.ErrNotFound) {
		t.Fatalf("delete de otro usuario debe dar ErrNotFound; err=%v", err)
	}

	description := "Descripción nueva"
	updated, err := repo.Update(ctx, "user-a", id, task.TaskPatch{
		Title:       &title,
		Description: &description,
		Completed:   &completed,
	})
	if err != nil {
		t.Fatalf("actualizar: %v", err)
	}
	if updated.Title != title || updated.Description != description || !updated.Completed || updated.CreatedAt != original.CreatedAt {
		t.Fatalf("tarea actualizada inesperada: %+v", updated)
	}

	// Un parche parcial conserva los demás campos.
	falseValue := false
	partial, err := repo.Update(ctx, "user-a", id, task.TaskPatch{Completed: &falseValue})
	if err != nil {
		t.Fatalf("actualizar parcial: %v", err)
	}
	if partial.Completed || partial.Title != title || partial.Description != description {
		t.Fatalf("parche parcial inesperado: %+v", partial)
	}

	// La misma clave en otro usuario es otra tarea.
	if err := repo.Create(ctx, "user-b", task.Task{ID: id, Title: "De user-b"}); err != nil {
		t.Fatalf("crear tarea de user-b: %v", err)
	}
	if err := repo.Delete(ctx, "user-a", id); err != nil {
		t.Fatalf("eliminar: %v", err)
	}
	if err := repo.Delete(ctx, "user-a", id); !errors.Is(err, task.ErrNotFound) {
		t.Fatalf("segundo delete debe dar ErrNotFound; err=%v", err)
	}
	items, _, err := repo.List(ctx, "user-b", 20, "")
	if err != nil || len(items) != 1 || items[0].Title != "De user-b" {
		t.Fatalf("la tarea de user-b no debe verse afectada; items=%+v err=%v", items, err)
	}
	if _, err := repo.Update(ctx, "user-a", testTaskID(99), task.TaskPatch{Title: &title}); !errors.Is(err, task.ErrNotFound) {
		t.Fatalf("update de tarea inexistente debe dar ErrNotFound; err=%v", err)
	}
}

// TestMemoryCanceledContext comprueba que todas las operaciones respeten un
// contexto cancelado.
func TestMemoryCanceledContext(t *testing.T) {
	repo := NewMemoryTaskRepository()
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	id := testTaskID(1)
	title := "x"

	if _, _, err := repo.List(ctx, "user-a", 20, ""); !errors.Is(err, context.Canceled) {
		t.Fatalf("List debe devolver context.Canceled; err=%v", err)
	}
	if err := repo.Create(ctx, "user-a", task.Task{ID: id, Title: title}); !errors.Is(err, context.Canceled) {
		t.Fatalf("Create debe devolver context.Canceled; err=%v", err)
	}
	if _, err := repo.Update(ctx, "user-a", id, task.TaskPatch{Title: &title}); !errors.Is(err, context.Canceled) {
		t.Fatalf("Update debe devolver context.Canceled; err=%v", err)
	}
	if err := repo.Delete(ctx, "user-a", id); !errors.Is(err, context.Canceled) {
		t.Fatalf("Delete debe devolver context.Canceled; err=%v", err)
	}
}
