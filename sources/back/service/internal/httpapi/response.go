package httpapi

import (
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"

	"taskmanager/service/internal/task"
)

const (
	codeValidation   = "VALIDATION_ERROR"
	codeUnauthorized = "UNAUTHORIZED"
	codeNotFound     = "NOT_FOUND"
	codeInternal     = "INTERNAL_ERROR"

	messageNotFound = "La tarea solicitada no existe."
	messageInternal = "Ocurrió un error interno inesperado."
)

// errorResponse es el formato único de error del contrato OpenAPI.
type errorResponse struct {
	Code    string `json:"code"`
	Message string `json:"message"`
}

// taskListResponse es la respuesta de GET /tasks del contrato OpenAPI.
type taskListResponse struct {
	Items      []task.Task `json:"items"`
	NextCursor *string     `json:"nextCursor"`
}

// writeJSON serializa payload como JSON y escribe el status indicado.
//
// Recibe el ResponseWriter, el status HTTP y el valor a serializar. Si la
// serialización falla responde 500 con el error interno del contrato.
func writeJSON(w http.ResponseWriter, status int, payload any) {
	body, err := json.Marshal(payload)
	if err != nil {
		http.Error(w, messageInternal, http.StatusInternalServerError)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_, _ = w.Write(body)
}

// writeError escribe una respuesta de error con el formato {code, message}.
//
// Recibe el ResponseWriter, el status HTTP, el código y el mensaje.
func writeError(w http.ResponseWriter, status int, code, message string) {
	writeJSON(w, status, errorResponse{Code: code, Message: message})
}

// writeDomainError traduce un error de dominio a la respuesta HTTP del OAS.
//
// Recibe el logger, el ResponseWriter y el error. Un *task.ValidationError se
// responde como 400 VALIDATION_ERROR, task.ErrNotFound como 404 NOT_FOUND y
// cualquier otro error como 500 INTERNAL_ERROR, registrando el detalle solo en
// el log.
func writeDomainError(logger *slog.Logger, w http.ResponseWriter, err error) {
	var validationErr *task.ValidationError
	switch {
	case errors.As(err, &validationErr):
		writeError(w, http.StatusBadRequest, codeValidation, validationErr.Message)
	case errors.Is(err, task.ErrNotFound):
		writeError(w, http.StatusNotFound, codeNotFound, messageNotFound)
	default:
		logger.Error("error interno al procesar la tarea", "error", err)
		writeError(w, http.StatusInternalServerError, codeInternal, messageInternal)
	}
}
