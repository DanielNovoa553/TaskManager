// Package repository define el acceso a datos de las tareas y sus
// implementaciones (DynamoDB y memoria para pruebas).
package repository

import (
	"context"

	"taskmanager/service/internal/task"
)

// TaskRepository es la interfaz pequeña que la capa HTTP usa para persistir
// tareas. Todas las operaciones están aisladas por userID.
type TaskRepository interface {
	// List devuelve hasta limit tareas del usuario ordenadas por id descendente
	// (más recientes primero). Si cursorID no está vacío, solo devuelve tareas
	// con id estrictamente menor. El segundo resultado es el id de la última
	// tarea devuelta cuando existen más tareas antiguas, o "" si no hay más.
	List(ctx context.Context, userID string, limit int, cursorID string) ([]task.Task, string, error)

	// Create guarda una tarea nueva asociada al usuario.
	Create(ctx context.Context, userID string, taskItem task.Task) error

	// Update aplica un parche a la tarea del usuario y devuelve la tarea
	// actualizada. Devuelve task.ErrNotFound si la tarea no existe para ese usuario.
	Update(ctx context.Context, userID, id string, patch task.TaskPatch) (task.Task, error)

	// Delete elimina la tarea del usuario. Devuelve task.ErrNotFound si no existe.
	Delete(ctx context.Context, userID, id string) error
}
