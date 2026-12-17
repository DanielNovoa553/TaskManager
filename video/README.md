# Entregable `/video` — guía de grabación

En esta carpeta debe colocarse la grabación del proceso de desarrollo (por ejemplo `video/taskmanager-demo.mp4`). El video es un entregable del examen: debe mostrar el uso real de los agentes de IA, skills, prompts, BMad y SDD, además de la aplicación desplegada.

> **Pendiente:** el archivo de video debe ser grabado y agregado por la persona antes de la entrega final. Este README sirve como guion y checklist para que la grabación cubra todos los puntos evaluados.

## Recomendaciones técnicas

- Resolución 1080p, audio claro y duración sugerida de 8 a 12 minutos.
- Grabar la pantalla completa del IDE y del navegador; usar zoom de fuente legible.
- Tener abierto el repositorio en la raíz `TaskManager` y una terminal limpia.
- **No mostrar secretos:** cerrar archivos `.env`, `.env.production.local`, credenciales de AWS, tokens de sesión, Client ID/Secret de Google ni la consola con variables sensibles.
- Mostrar los archivos reales del repositorio y la aplicación pública en `https://d2o3pvplvd6xpr.cloudfront.net/`.

## Guion sugerido con marcas de tiempo

| Tiempo | Bloque | Qué mostrar | Evidencia |
|---|---|---|---|
| 0:00–0:45 | Presentación | Nombre, objetivo del examen, arquitectura general: React en S3/CloudFront, API Gateway + Lambda Node, Lambda Go con Function URL IAM/SigV4 y DynamoDB. | `README.md`, `sources/back/template.yaml`, diagrama de `architecture.md`. |
| 0:45–3:15 | **Backend con BMad** | Abrir `sources/back/_bmad/config.toml` y mostrar el equipo de agentes (Winston, Amelia, Mary, John, Sally). Abrir `architecture.md` y recorrer las ADR principales. Mostrar en `/ia/prompts.md` los prompts de arquitectura (Winston) e implementación test-first (Amelia) y en `/ia/agentes.md` el rol de cada agente. | `sources/back/_bmad/`, `sources/back/_bmad-output/planning-artifacts/architecture.md`, `ia/agentes.md`, `ia/prompts.md`. |
| 3:15–5:45 | **Frontend con SDD** | Mostrar `.specify/memory/constitution.md`, `specs/001-responsive-task-manager/spec.md`, `plan.md`, `tasks.md` (38 tareas `[X]`) y los skills en `.github/skills/speckit-*/SKILL.md`. Explicar el flujo constitución → spec → plan → tasks → implement → analyze y ejecutar `npm test` (25/25) y, si el tiempo lo permite, `npm run test:e2e` (5/5). | `sources/front/.specify/`, `sources/front/specs/001-responsive-task-manager/`, `sources/front/.github/skills/`, `ia/skills.md`. |
| 5:45–6:45 | **OAS con VibeCoding** | Abrir `oas/openapi.yaml`: endpoint `GET/POST /tasks` y `PATCH/DELETE /tasks/{id}`, paginación `limit`/`cursor`/`nextCursor`, errores `{code, message}` y seguridad bearer. Mostrar la validación con `openapi-spec-validator` (OpenAPI 3.0.3 válido). | `oas/openapi.yaml`, `ia/prompts.md` (sección VibeCoding). |
| 6:45–9:15 | **Demo desplegada** | Abrir `https://d2o3pvplvd6xpr.cloudfront.net/`. Mostrar que sin sesión no se puede entrar y que el login redirige a Google/Cognito. Tras iniciar sesión, señalar nombre y correo en el header. Crear una tarea (ID generado, título, descripción, fecha `dd-mmm-yy` y hora `hh:mm`). Marcarla como completada (tachado visible). Desmarcarla o eliminarla con la confirmación. Con suficientes tareas, bajar hasta el final para ver el scroll infinito pidiendo la siguiente página (revisar en DevTools Network `limit=20` y `cursor`). | Aplicación en CloudFront, `sources/front/src/features/tasks/`, `TaskItem.jsx`, `TaskList.jsx`, `useTasks.js`. |
| 9:15–10:45 | **Base de datos, despliegue y pruebas** | Mostrar `scripts-db/create-table.sh`, `table-definition.json` y `seed_tasks.py --help`; explicar claves `userId`/`id` UUIDv7 y seed de 60 tareas. Mostrar `sources/back/template.yaml` y mencionar el stack `taskmanager` (`UPDATE_COMPLETE`). Ejecutar o mostrar resultados de `cd sources/back/gateway && npm test` (10/10) y Go en Docker (`go test ./...`, todos `ok`). | `scripts-db/`, `sources/back/template.yaml`, terminal. |
| 10:45–12:00 | **Patrones y cierre** | Mostrar con `grep -R "PATTERN:"` los 2 patrones del front (Provider, Adapter) y los 4 del back (Chain of Responsibility, Facade, Repository, Dependency Injection). Mencionar los entregables `/sources`, `/oas`, `/scripts-db`, `/ia`, `/video`, `README.md` y aclarar que GraphQL (deseable) no está implementado y que las pruebas unitarias sí. | `sources/front/src/auth/AuthProvider.jsx`, `sources/front/src/api/taskAdapter.js`, `sources/back/gateway/src/app.js`, `sources/back/gateway/src/services/taskServiceClient.js`, `sources/back/service/cmd/api/main.go`, `sources/back/service/internal/repository/dynamodb.go`. |

## Comandos útiles para la grabación

```bash
# Desde la raíz del repositorio
grep -R "PATTERN:" sources/front/src sources/back/gateway/src sources/back/service --exclude-dir=node_modules

# Frontend
cd sources/front
npm test
npm run test:e2e
npm run build

# Gateway
cd ../back/gateway
npm test

# Servicio Go (Windows/Git Bash)
cd ../..
MSYS_NO_PATHCONV=1 docker run --rm \
  -v "E:/data/VSProjects/TaskManager/sources/back/service:/src" \
  -w /src golang:1.24-bookworm go test ./...

# Base de datos
py scripts-db/seed_tasks.py --help
bash -n scripts-db/create-table.sh
```

## Checklist antes de subir el video

- [ ] El archivo de video está en `video/` (por ejemplo `video/taskmanager-demo.mp4`).
- [ ] Se muestran los agentes BMad (Winston y Amelia como mínimo) y la salida de arquitectura.
- [ ] Se muestran los skills, prompts y artefactos SDD del frontend.
- [ ] Se explica la generación y validación del contrato OpenAPI.
- [ ] Se demuestra login con Google/Cognito, header con nombre y correo, crear, completar (tachado), eliminar y scroll infinito paginado.
- [ ] Se muestran los scripts de base de datos y el despliegue en AWS.
- [ ] Se muestran los patrones de diseño marcados en el código.
- [ ] No aparece ningún secreto, token ni archivo `.env` real.
- [ ] El audio es comprensible y la pantalla se lee con claridad.
