package httpapi

import (
	"context"
	"log/slog"
	"net/http"
	"strings"
	"time"
)

// contextKey es un tipo propio para no colisionar con claves de contexto de
// otros paquetes.
type contextKey string

const userIDContextKey contextKey = "userID"

// withUserID exige el header X-User-Id puesto por el gateway y lo guarda en el
// contexto de la petición.
//
// Recibe el siguiente handler y devuelve otro que responde 401 UNAUTHORIZED con
// el formato del OAS si el header falta o está vacío.
func withUserID(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		userID := strings.TrimSpace(r.Header.Get("X-User-Id"))
		if userID == "" {
			writeError(w, http.StatusUnauthorized, codeUnauthorized, "El encabezado X-User-Id es obligatorio.")
			return
		}
		ctx := context.WithValue(r.Context(), userIDContextKey, userID)
		next.ServeHTTP(w, r.WithContext(ctx))
	})
}

// userIDFromContext obtiene el userId validado por el middleware.
//
// Recibe el contexto de la petición. Devuelve el userId o "" si no está
// presente (no debería ocurrir en rutas protegidas).
func userIDFromContext(ctx context.Context) string {
	userID, _ := ctx.Value(userIDContextKey).(string)
	return userID
}

// statusRecorder guarda el status HTTP escrito por el handler para el log.
type statusRecorder struct {
	http.ResponseWriter
	status int
}

// WriteHeader registra el status y lo delega en el ResponseWriter original.
func (r *statusRecorder) WriteHeader(status int) {
	r.status = status
	r.ResponseWriter.WriteHeader(status)
}

// Write delega la escritura y asume 200 si el handler no llamó a WriteHeader.
func (r *statusRecorder) Write(body []byte) (int, error) {
	if r.status == 0 {
		r.status = http.StatusOK
	}
	return r.ResponseWriter.Write(body)
}

// withLogging registra cada petición en formato estructurado.
//
// Recibe el logger y el siguiente handler. Registra request id, método, ruta,
// status y duración; nunca registra tokens, cuerpos ni el userId.
func withLogging(logger *slog.Logger, next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		started := time.Now()
		recorder := &statusRecorder{ResponseWriter: w, status: http.StatusOK}
		next.ServeHTTP(recorder, r)
		logger.Info("petición procesada",
			"request_id", r.Header.Get("X-Request-Id"),
			"method", r.Method,
			"path", r.URL.Path,
			"status", recorder.status,
			"duration_ms", time.Since(started).Milliseconds(),
		)
	})
}
