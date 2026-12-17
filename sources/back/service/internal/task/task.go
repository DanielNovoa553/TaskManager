// Package task contiene el modelo, las validaciones, el cursor y los errores
// de dominio de las tareas.
package task

import (
	"bytes"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"regexp"
	"strconv"
	"strings"
	"unicode/utf8"
)

const (
	// DefaultLimit es la cantidad de tareas por página cuando no se envía limit.
	DefaultLimit = 20
	// MaxLimit es el máximo de tareas permitidas por página.
	MaxLimit = 100
	// MaxTitleLength es la longitud máxima del título en caracteres Unicode.
	MaxTitleLength = 120
	// MaxDescriptionLength es la longitud máxima de la descripción en caracteres Unicode.
	MaxDescriptionLength = 1000
)

// ErrNotFound indica que la tarea solicitada no existe para el usuario.
var ErrNotFound = errors.New("tarea no encontrada")

// uuidV7Pattern valida el formato UUIDv7 en minúsculas que exige el contrato OAS.
var uuidV7Pattern = regexp.MustCompile(`^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$`)

// ValidationError representa un error de validación de entrada.
type ValidationError struct {
	Message string
}

// Error devuelve el mensaje de validación listo para enviar al cliente.
func (e *ValidationError) Error() string {
	return e.Message
}

// NewValidationError crea un error de validación con el mensaje indicado.
//
// Recibe un mensaje en español y devuelve un *ValidationError.
func NewValidationError(message string) *ValidationError {
	return &ValidationError{Message: message}
}

// Task representa una tarea tal como la expone el contrato OpenAPI.
type Task struct {
	ID          string `json:"id" dynamodbav:"id"`
	Title       string `json:"title" dynamodbav:"title"`
	Description string `json:"description" dynamodbav:"description"`
	Completed   bool   `json:"completed" dynamodbav:"completed"`
	CreatedAt   string `json:"createdAt" dynamodbav:"createdAt"`
}

// TaskPatch contiene los cambios parciales de una tarea. Un campo nil significa
// que no se modificó.
type TaskPatch struct {
	Title       *string
	Description *string
	Completed   *bool
}

// Empty indica si el parche no contiene ningún campo para actualizar.
func (p TaskPatch) Empty() bool {
	return p.Title == nil && p.Description == nil && p.Completed == nil
}

// ValidateTitle valida y normaliza el título de una tarea.
//
// Recibe el título crudo, recorta espacios de los extremos y verifica que tenga
// entre 1 y 120 caracteres Unicode. Devuelve el título normalizado o un
// *ValidationError si está vacío o es demasiado largo.
func ValidateTitle(raw string) (string, error) {
	title := strings.TrimSpace(raw)
	if title == "" {
		return "", NewValidationError("El campo title es obligatorio.")
	}
	if utf8.RuneCountInString(title) > MaxTitleLength {
		return "", NewValidationError(fmt.Sprintf("El campo title no puede superar los %d caracteres.", MaxTitleLength))
	}
	return title, nil
}

// ValidateDescription valida la descripción de una tarea.
//
// Recibe la descripción cruda y verifica que no supere los 1000 caracteres
// Unicode. Devuelve la descripción sin cambios o un *ValidationError.
func ValidateDescription(raw string) (string, error) {
	if utf8.RuneCountInString(raw) > MaxDescriptionLength {
		return "", NewValidationError(fmt.Sprintf("El campo description no puede superar los %d caracteres.", MaxDescriptionLength))
	}
	return raw, nil
}

// ValidateID valida que el id recibido sea un UUIDv7 en minúsculas.
//
// Recibe el id y devuelve nil si es válido o un *ValidationError si no cumple
// el formato del contrato.
func ValidateID(id string) error {
	if !uuidV7Pattern.MatchString(id) {
		return NewValidationError("El parámetro id debe ser un UUIDv7 válido.")
	}
	return nil
}

// ParseLimit interpreta el parámetro de consulta limit.
//
// Recibe el valor crudo y si el parámetro estaba presente en la query. Si no
// estaba presente devuelve DefaultLimit; si está presente debe ser un entero
// entre 1 y 100. Devuelve el límite o un *ValidationError.
func ParseLimit(raw string, present bool) (int, error) {
	if !present {
		return DefaultLimit, nil
	}
	limit, err := strconv.Atoi(raw)
	if err != nil || limit < 1 || limit > MaxLimit {
		return 0, NewValidationError(fmt.Sprintf("El parámetro limit debe ser un entero entre 1 y %d.", MaxLimit))
	}
	return limit, nil
}

// cursorPayload es el contenido interno del cursor opaco del OAS.
type cursorPayload struct {
	ID string `json:"id"`
}

// EncodeCursor codifica el id de la última tarea devuelta como cursor opaco.
//
// Recibe un UUIDv7 y devuelve base64url sin padding de {"id":"<uuid>"}. El
// marshalling de un struct simple no puede fallar.
func EncodeCursor(id string) string {
	payload, _ := json.Marshal(cursorPayload{ID: id})
	return base64.RawURLEncoding.EncodeToString(payload)
}

// DecodeCursor decodifica y valida un cursor opaco.
//
// Recibe el cursor en base64url sin padding, verifica que contenga únicamente
// el campo id y que sea un UUIDv7 válido. Devuelve el id o un *ValidationError
// si el cursor está corrupto.
func DecodeCursor(cursor string) (string, error) {
	invalid := NewValidationError("El parámetro cursor no es válido.")
	decoded, err := base64.RawURLEncoding.DecodeString(cursor)
	if err != nil {
		return "", invalid
	}
	dec := json.NewDecoder(bytes.NewReader(decoded))
	dec.DisallowUnknownFields()
	var payload cursorPayload
	if err := dec.Decode(&payload); err != nil {
		return "", invalid
	}
	if err := dec.Decode(&struct{}{}); err != io.EOF {
		return "", invalid
	}
	if !uuidV7Pattern.MatchString(payload.ID) {
		return "", invalid
	}
	return payload.ID, nil
}
