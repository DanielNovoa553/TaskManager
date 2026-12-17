package httpapi

import (
	"fmt"
	"log/slog"
	"net/http"
	"time"

	"github.com/google/uuid"

	"taskmanager/service/internal/repository"
	"taskmanager/service/internal/task"
)

const messageInvalidBody = "El cuerpo de la solicitud no es válido."

// Handler expone los endpoints HTTP del contrato OpenAPI y coordina la
// validación con el repositorio de tareas.
type Handler struct {
	repo     repository.TaskRepository
	logger   *slog.Logger
	newID    func() (string, error)
	now      func() time.Time
	dispatch http.Handler
}

// NewHandler construye el handler HTTP con las rutas del contrato OAS.
//
// Recibe el repositorio de tareas y el logger. Si logger es nil usa el logger
// por defecto de slog. Devuelve el handler listo para servir peticiones.
func NewHandler(repo repository.TaskRepository, logger *slog.Logger) *Handler {
	if logger == nil {
		logger = slog.Default()
	}
	h := &Handler{
		repo:   repo,
		logger: logger,
		newID: func() (string, error) {
			id, err := uuid.NewV7()
			if err != nil {
				return "", err
			}
			return id.String(), nil
		},
		now: time.Now,
	}

	mux := http.NewServeMux()
	mux.HandleFunc("/tasks", h.handleTasks)
	mux.HandleFunc("/tasks/{id}", h.handleTaskByID)
	mux.HandleFunc("/", h.handleNotFound)
	h.dispatch = withLogging(logger, withUserID(mux))
	return h
}

// ServeHTTP delega la petición en la cadena de middlewares y rutas.
func (h *Handler) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	h.dispatch.ServeHTTP(w, r)
}

// handleTasks despacha GET y POST sobre /tasks.
func (h *Handler) handleTasks(w http.ResponseWriter, r *http.Request) {
	switch r.Method {
	case http.MethodGet:
		h.listTasks(w, r)
	case http.MethodPost:
		h.createTask(w, r)
	default:
		writeError(w, http.StatusNotFound, codeNotFound, "La ruta solicitada no existe.")
	}
}

// handleTaskByID despacha PATCH y DELETE sobre /tasks/{id}.
func (h *Handler) handleTaskByID(w http.ResponseWriter, r *http.Request) {
	switch r.Method {
	case http.MethodPatch:
		h.updateTask(w, r)
	case http.MethodDelete:
		h.deleteTask(w, r)
	default:
		writeError(w, http.StatusNotFound, codeNotFound, "La ruta solicitada no existe.")
	}
}

// handleNotFound responde con el error OAS a cualquier ruta desconocida.
func (h *Handler) handleNotFound(w http.ResponseWriter, r *http.Request) {
	writeError(w, http.StatusNotFound, codeNotFound, "La ruta solicitada no existe.")
}

// listTasks implementa GET /tasks con paginación por cursor.
//
// Recibe limit (1-100, default 20) y cursor (opaco) por query. Devuelve 200 con
// items ordenados de más reciente a más antiguo y nextCursor, o 400 si los
// parámetros son inválidos.
func (h *Handler) listTasks(w http.ResponseWriter, r *http.Request) {
	query := r.URL.Query()
	limit, err := task.ParseLimit(query.Get("limit"), query.Has("limit"))
	if err != nil {
		writeDomainError(h.logger, w, err)
		return
	}

	cursorID := ""
	if rawCursor := query.Get("cursor"); rawCursor != "" {
		cursorID, err = task.DecodeCursor(rawCursor)
		if err != nil {
			writeDomainError(h.logger, w, err)
			return
		}
	}

	items, nextID, err := h.repo.List(r.Context(), userIDFromContext(r.Context()), limit, cursorID)
	if err != nil {
		writeDomainError(h.logger, w, err)
		return
	}
	if items == nil {
		items = make([]task.Task, 0)
	}

	var nextCursor *string
	if nextID != "" {
		encoded := task.EncodeCursor(nextID)
		nextCursor = &encoded
	}
	writeJSON(w, http.StatusOK, taskListResponse{Items: items, NextCursor: nextCursor})
}

// createTask implementa POST /tasks.
//
// Recibe un JSON con title obligatorio y description opcional, ambos estrictos.
// Genera id UUIDv7 y createdAt, crea la tarea con completed=false y responde
// 201 con la tarea o 400/500 con el error del OAS.
func (h *Handler) createTask(w http.ResponseWriter, r *http.Request) {
	fields, err := decodeJSONObject(r)
	if err != nil {
		writeDomainError(h.logger, w, task.NewValidationError(messageInvalidBody))
		return
	}
	for field := range fields {
		if field != "title" && field != "description" {
			writeDomainError(h.logger, w, task.NewValidationError(fmt.Sprintf("El campo %s no está permitido.", field)))
			return
		}
	}

	rawTitle, ok := fields["title"]
	if !ok {
		writeDomainError(h.logger, w, task.NewValidationError("El campo title es obligatorio."))
		return
	}
	title, err := decodeStringField(rawTitle)
	if err != nil {
		writeDomainError(h.logger, w, task.NewValidationError(messageInvalidBody))
		return
	}

	description := ""
	if rawDescription, ok := fields["description"]; ok {
		description, err = decodeStringField(rawDescription)
		if err != nil {
			writeDomainError(h.logger, w, task.NewValidationError(messageInvalidBody))
			return
		}
	}

	title, err = task.ValidateTitle(title)
	if err != nil {
		writeDomainError(h.logger, w, err)
		return
	}
	description, err = task.ValidateDescription(description)
	if err != nil {
		writeDomainError(h.logger, w, err)
		return
	}

	id, err := h.newID()
	if err != nil {
		writeDomainError(h.logger, w, fmt.Errorf("generar id: %w", err))
		return
	}
	created := task.Task{
		ID:          id,
		Title:       title,
		Description: description,
		Completed:   false,
		CreatedAt:   h.now().UTC().Format(time.RFC3339),
	}
	if err := h.repo.Create(r.Context(), userIDFromContext(r.Context()), created); err != nil {
		writeDomainError(h.logger, w, err)
		return
	}
	writeJSON(w, http.StatusCreated, created)
}

// updateTask implementa PATCH /tasks/{id}.
//
// Valida el UUIDv7 del path y un JSON estricto con al menos uno de title,
// description o completed. Devuelve 200 con la tarea actualizada, 400 si la
// entrada es inválida o 404 si la tarea no existe para el usuario.
func (h *Handler) updateTask(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	if err := task.ValidateID(id); err != nil {
		writeDomainError(h.logger, w, err)
		return
	}

	fields, err := decodeJSONObject(r)
	if err != nil {
		writeDomainError(h.logger, w, task.NewValidationError(messageInvalidBody))
		return
	}
	if len(fields) == 0 {
		writeDomainError(h.logger, w, task.NewValidationError("Debe indicar al menos un campo para actualizar."))
		return
	}
	for field := range fields {
		if field != "title" && field != "description" && field != "completed" {
			writeDomainError(h.logger, w, task.NewValidationError(fmt.Sprintf("El campo %s no está permitido.", field)))
			return
		}
	}

	patch := task.TaskPatch{}
	if rawTitle, ok := fields["title"]; ok {
		value, err := decodeStringField(rawTitle)
		if err != nil {
			writeDomainError(h.logger, w, task.NewValidationError(messageInvalidBody))
			return
		}
		title, err := task.ValidateTitle(value)
		if err != nil {
			writeDomainError(h.logger, w, err)
			return
		}
		patch.Title = &title
	}
	if rawDescription, ok := fields["description"]; ok {
		value, err := decodeStringField(rawDescription)
		if err != nil {
			writeDomainError(h.logger, w, task.NewValidationError(messageInvalidBody))
			return
		}
		description, err := task.ValidateDescription(value)
		if err != nil {
			writeDomainError(h.logger, w, err)
			return
		}
		patch.Description = &description
	}
	if rawCompleted, ok := fields["completed"]; ok {
		value, err := decodeBoolField(rawCompleted)
		if err != nil {
			writeDomainError(h.logger, w, task.NewValidationError(messageInvalidBody))
			return
		}
		patch.Completed = &value
	}

	updated, err := h.repo.Update(r.Context(), userIDFromContext(r.Context()), id, patch)
	if err != nil {
		writeDomainError(h.logger, w, err)
		return
	}
	writeJSON(w, http.StatusOK, updated)
}

// deleteTask implementa DELETE /tasks/{id}.
//
// Valida el UUIDv7 del path y elimina la tarea del usuario. Devuelve 204 sin
// cuerpo, 400 si el id es inválido o 404 si la tarea no existe para el usuario.
func (h *Handler) deleteTask(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	if err := task.ValidateID(id); err != nil {
		writeDomainError(h.logger, w, err)
		return
	}
	if err := h.repo.Delete(r.Context(), userIDFromContext(r.Context()), id); err != nil {
		writeDomainError(h.logger, w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
