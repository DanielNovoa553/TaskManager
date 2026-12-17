// Package main arranca el servicio de tareas como servidor HTTP compatible con
// Lambda Web Adapter.
package main

import (
	"context"
	"log/slog"
	"net/http"
	"os"
	"time"

	awsconfig "github.com/aws/aws-sdk-go-v2/config"
	"github.com/aws/aws-sdk-go-v2/service/dynamodb"

	"taskmanager/service/internal/config"
	"taskmanager/service/internal/httpapi"
	"taskmanager/service/internal/repository"
)

// main arma las dependencias del servicio y escucha en 0.0.0.0:${PORT}.
//
// No recibe parámetros. Si la configuración, AWS o el servidor fallan, registra
// el error y termina el proceso con código 1.
//
// PATTERN: Dependency Injection
func main() {
	logger := slog.New(slog.NewJSONHandler(os.Stdout, nil))
	slog.SetDefault(logger)

	cfg, err := config.Load()
	if err != nil {
		logger.Error("configuración inválida", "error", err)
		os.Exit(1)
	}

	ctx := context.Background()
	awsCfg, err := awsconfig.LoadDefaultConfig(ctx, awsconfig.WithRegion(cfg.AWSRegion))
	if err != nil {
		logger.Error("no se pudo cargar la configuración de AWS", "error", err)
		os.Exit(1)
	}

	// Se inyectan el cliente DynamoDB en el repositorio y el repositorio en los
	// handlers para que la lógica no dependa de implementaciones concretas.
	repo := repository.NewDynamoDBTaskRepository(dynamodb.NewFromConfig(awsCfg), cfg.TableName)
	handler := httpapi.NewHandler(repo, logger)

	server := &http.Server{
		Addr:              "0.0.0.0:" + cfg.Port,
		Handler:           handler,
		ReadHeaderTimeout: 10 * time.Second,
	}
	logger.Info("servicio iniciado", "address", server.Addr)
	if err := server.ListenAndServe(); err != nil {
		logger.Error("el servidor se detuvo", "error", err)
		os.Exit(1)
	}
}
