// Package config carga la configuración del servicio desde variables de
// entorno.
package config

import (
	"fmt"
	"os"
	"strconv"
	"strings"
)

// Config contiene la configuración necesaria para arrancar el servicio.
type Config struct {
	Port      string
	TableName string
	AWSRegion string
}

// Load lee y valida las variables de entorno obligatorias del servicio.
//
// Recibe la configuración del proceso (PORT, TABLE_NAME y AWS_REGION). Devuelve
// la Config validada o un error descriptivo si falta alguna variable o PORT no
// es un puerto válido entre 1 y 65535.
func Load() (Config, error) {
	port := os.Getenv("PORT")
	tableName := os.Getenv("TABLE_NAME")
	region := os.Getenv("AWS_REGION")

	missing := make([]string, 0, 3)
	if port == "" {
		missing = append(missing, "PORT")
	}
	if tableName == "" {
		missing = append(missing, "TABLE_NAME")
	}
	if region == "" {
		missing = append(missing, "AWS_REGION")
	}
	if len(missing) > 0 {
		return Config{}, fmt.Errorf("faltan variables de entorno obligatorias: %s", strings.Join(missing, ", "))
	}

	portNumber, err := strconv.Atoi(port)
	if err != nil || portNumber < 1 || portNumber > 65535 {
		return Config{}, fmt.Errorf("PORT debe ser un puerto válido entre 1 y 65535")
	}

	return Config{Port: port, TableName: tableName, AWSRegion: region}, nil
}
