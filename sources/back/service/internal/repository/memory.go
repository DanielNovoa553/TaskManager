package repository

import (
	"context"
	"sort"
	"sync"

	"taskmanager/service/internal/task"
)

// MemoryTaskRepository implementa TaskRepository en memoria y se usa en las
// pruebas. Replica el orden descendente, la paginación por cursor y el
// aislamiento por userId del repositorio DynamoDB.
//
// PATTERN: Repository
type MemoryTaskRepository struct {
	mu    sync.RWMutex
	tasks map[string]map[string]task.Task
}

// Compila la implementación en memoria contra la interfaz del repositorio.
var _ TaskRepository = (*MemoryTaskRepository)(nil)

// NewMemoryTaskRepository crea un repositorio en memoria vacío.
func NewMemoryTaskRepository() *MemoryTaskRepository {
	return &MemoryTaskRepository{
		tasks: make(map[string]map[string]task.Task),
	}
}

// List devuelve las tareas del usuario en orden descendente de id.
//
// Recibe el contexto, el userId, el límite de la página y el id del cursor
// (vacío para la primera página). Devuelve las tareas de la página, el id de
// la última tarea devuelta si hay más páginas, o un error si el contexto se
// canceló.
func (r *MemoryTaskRepository) List(ctx context.Context, userID string, limit int, cursorID string) ([]task.Task, string, error) {
	if err := ctx.Err(); err != nil {
		return nil, "", err
	}

	r.mu.RLock()
	defer r.mu.RUnlock()

	userTasks := r.tasks[userID]
	items := make([]task.Task, 0, len(userTasks))
	for _, taskItem := range userTasks {
		if cursorID != "" && taskItem.ID >= cursorID {
			continue
		}
		items = append(items, taskItem)
	}

	sort.Slice(items, func(i, j int) bool {
		return items[i].ID > items[j].ID
	})

	nextID := ""
	if len(items) > limit {
		items = items[:limit]
		nextID = items[limit-1].ID
	}
	return items, nextID, nil
}

// Create guarda una tarea nueva del usuario; si el id ya existe, la reemplaza,
// igual que PutItem en DynamoDB.
//
// Recibe el contexto, el userId y la tarea. Devuelve un error si el contexto se
// canceló.
func (r *MemoryTaskRepository) Create(ctx context.Context, userID string, taskItem task.Task) error {
	if err := ctx.Err(); err != nil {
		return err
	}

	r.mu.Lock()
	defer r.mu.Unlock()

	if r.tasks[userID] == nil {
		r.tasks[userID] = make(map[string]task.Task)
	}
	r.tasks[userID][taskItem.ID] = taskItem
	return nil
}

// Update aplica un parche a una tarea existente del usuario.
//
// Recibe el contexto, el userId, el id y el parche. Devuelve la tarea
// actualizada o task.ErrNotFound si la tarea no existe para ese usuario.
func (r *MemoryTaskRepository) Update(ctx context.Context, userID, id string, patch task.TaskPatch) (task.Task, error) {
	if err := ctx.Err(); err != nil {
		return task.Task{}, err
	}

	r.mu.Lock()
	defer r.mu.Unlock()

	userTasks := r.tasks[userID]
	current, ok := userTasks[id]
	if !ok {
		return task.Task{}, task.ErrNotFound
	}
	if patch.Title != nil {
		current.Title = *patch.Title
	}
	if patch.Description != nil {
		current.Description = *patch.Description
	}
	if patch.Completed != nil {
		current.Completed = *patch.Completed
	}
	userTasks[id] = current
	return current, nil
}

// Delete elimina una tarea existente del usuario.
//
// Recibe el contexto, el userId y el id. Devuelve nil si la eliminó o
// task.ErrNotFound si la tarea no existe para ese usuario.
func (r *MemoryTaskRepository) Delete(ctx context.Context, userID, id string) error {
	if err := ctx.Err(); err != nil {
		return err
	}

	r.mu.Lock()
	defer r.mu.Unlock()

	userTasks := r.tasks[userID]
	if _, ok := userTasks[id]; !ok {
		return task.ErrNotFound
	}
	delete(userTasks, id)
	return nil
}
