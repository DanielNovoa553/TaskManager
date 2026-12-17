package httpapi

import (
	"bytes"
	"encoding/json"
	"errors"
	"io"
	"net/http"
)

// errInvalidBody indica que el cuerpo no es un objeto JSON válido para el
// contrato.
var errInvalidBody = errors.New("cuerpo JSON inválido")

// decodeJSONObject lee el cuerpo de la petición como un único objeto JSON.
//
// Recibe la petición HTTP. Devuelve los campos del objeto con su JSON crudo o
// errInvalidBody si el cuerpo está vacío, no es un objeto, hay contenido extra
// o el JSON está mal formado.
func decodeJSONObject(r *http.Request) (map[string]json.RawMessage, error) {
	dec := json.NewDecoder(r.Body)
	var raw json.RawMessage
	if err := dec.Decode(&raw); err != nil {
		return nil, errInvalidBody
	}
	if err := dec.Decode(&struct{}{}); err != io.EOF {
		return nil, errInvalidBody
	}

	trimmed := bytes.TrimSpace(raw)
	if len(trimmed) == 0 || trimmed[0] != '{' {
		return nil, errInvalidBody
	}
	var fields map[string]json.RawMessage
	if err := json.Unmarshal(trimmed, &fields); err != nil || fields == nil {
		return nil, errInvalidBody
	}
	return fields, nil
}

// decodeStringField decodifica un campo JSON que debe ser string no nulo.
//
// Recibe el JSON crudo del campo. Devuelve el string o errInvalidBody si el
// valor es null o de otro tipo.
func decodeStringField(raw json.RawMessage) (string, error) {
	var value *string
	if err := json.Unmarshal(raw, &value); err != nil || value == nil {
		return "", errInvalidBody
	}
	return *value, nil
}

// decodeBoolField decodifica un campo JSON que debe ser booleano no nulo.
//
// Recibe el JSON crudo del campo. Devuelve el booleano o errInvalidBody si el
// valor es null o de otro tipo.
func decodeBoolField(raw json.RawMessage) (bool, error) {
	var value *bool
	if err := json.Unmarshal(raw, &value); err != nil || value == nil {
		return false, errInvalidBody
	}
	return *value, nil
}
