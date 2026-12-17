# Agentes de IA usados

El examen pide al menos dos agentes de IA para el backend con BMad Method y un desarrollo frontend guiado por especificaciones (SDD). En el proyecto se usaron los dos enfoques por separado.

## 1. Backend — equipo BMad Method

La configuración instalada está en `sources/back/_bmad/config.toml` (BMad Method v6.12.4 según `sources/back/_bmad/bmm/config.yaml`). El manifiesto de skills está en `sources/back/_bmad/_config/skill-manifest.csv` y las reglas del proyecto para la IA en `AGENTS.md`.

| Agente | Nombre | Rol | ID de configuración | Uso en el examen |
|---|---|---|---|---|
| Winston | System Architect | Arquitectura y decisiones técnicas | `bmad-agent-architect` | **Usado.** Produjo `sources/back/_bmad-output/planning-artifacts/architecture.md` con el diagrama de flujo, las decisiones de despliegue en AWS y las ADR. |
| Amelia | Senior Software Engineer | Implementación guiada por pruebas (red, green, refactor) | `bmad-agent-dev` | **Usado.** Rol de implementación test-first del gateway Node y del servicio Go; evidenciado en el código y en las suites de pruebas. |
| Mary | Business Analyst | Análisis de requisitos y alcance | `bmad-agent-analyst` | Configurada en el equipo BMad; el alcance funcional quedó consolidado en `AGENTS.md` y en la arquitectura. |
| John | Product Manager | Valor para el usuario y priorización | `bmad-agent-pm` | Configurado en el equipo BMad; los requisitos y pesos del examen guiaron el alcance. |
| Sally | UX Designer | Experiencia de usuario y estados visuales | `bmad-agent-ux-designer` | Configurada en el equipo BMad; sus criterios de estados de carga, vacío, error y móvil se reflejan en la especificación SDD del frontend. |

> Nota de instalación: la copia versionada de `sources/back/_bmad/` conserva la configuración, los manifiestos, los scripts y los shims de BMad; los archivos `SKILL.md` de cada agente se resuelven desde la instalación BMad referenciada por el manifiesto. Esta misma situación está anotada al inicio de `architecture.md`.

### Winston — System Architect

**Entradas:** `AGENTS.md`, requisitos del examen, `oas/openapi.yaml` y las restricciones de AWS.

**Salida:** `sources/back/_bmad-output/planning-artifacts/architecture.md`.

**Decisiones documentadas (ADR):**

- Stack SAM único con dos Lambdas de contenedor y Lambda Web Adapter (LWA) embebido.
- API Gateway HTTP API con proxy `ANY /{proxy+}` hacia el gateway Express.
- Validación del ID token de Cognito en el gateway y propagación de `X-User-Id` con el `sub` verificado.
- Comunicación gateway → servicio Go mediante Function URL con `AWS_IAM` y firma SigV4.
- DynamoDB con `userId` como partition key e `id` UUIDv7 como sort key.
- Paginación por cursor con `limit` y `nextCursor` en el contrato OAS.
- S3 privado con CloudFront y Origin Access Control para el frontend.
- Uso de `AWS_LWA_REMOVE_BASE_PATH=/Prod` para que Express reciba `/tasks` en lugar de `/Prod/tasks`.

### Amelia — Senior Software Engineer

**Entradas:** `architecture.md`, `oas/openapi.yaml`, `AGENTS.md`.

**Implementación realizada:**

- Servicio Go en `sources/back/service`:
  - Validaciones de tareas, UUIDv7 y cursor en `internal/task`.
  - Interfaz de repositorio con implementaciones DynamoDB y en memoria.
  - Handlers HTTP y errores del contrato en `internal/httpapi`.
  - Inyección de dependencias en `cmd/api/main.go`.
  - Pruebas unitarias por paquete (`*_test.go`).
- Gateway Node en `sources/back/gateway`:
  - Middlewares encadenados (CORS, autenticación, identidad, rutas y errores) en `src/app.js`.
  - Cliente Facade hacia el servicio Go con firma SigV4 en `src/services/taskServiceClient.js`.
  - Pruebas con `node --test` en `test/gateway.test.js` y `test/security.test.js`.
- Infraestructura y base de datos:
  - `sources/back/template.yaml`, `scripts-db/create-table.sh`, `scripts-db/seed_tasks.py` y `scripts-db/table-definition.json`.

**Evidencia de calidad:** 10/10 pruebas del gateway, todos los paquetes Go en `ok`, 25/25 pruebas unitarias del frontend y 5/5 pruebas E2E de Playwright.

## 2. Frontend — SDD con GitHub Spec Kit

La instalación de Spec Kit está en `sources/front/.specify/` (versión 1.5.1, integración `copilot` según `.specify/init-options.json`). Los skills quedaron en `sources/front/.github/skills/speckit-*`.

| Etapa SDD | Skill | Artefacto generado |
|---|---|---|
| Constitución | `speckit-constitution` | `sources/front/.specify/memory/constitution.md` con cinco principios: responsabilidad única, seguridad por usuario, contratos explícitos, comportamiento verificable y simplicidad/configuración segura. |
| Especificación | `speckit-specify` | `sources/front/specs/001-responsive-task-manager/spec.md` con tres historias de usuario (consultar tareas, administrarlas y usarlas en móvil). |
| Plan e investigación | `speckit-plan` y `speckit-clarify` | `plan.md`, `research.md`, `data-model.md`, `contracts/api-usage.md` y `quickstart.md`. |
| Tareas | `speckit-tasks` | `tasks.md` con 38 tareas dependientes entre sí y por historia; todas marcadas `[X]`. |
| Implementación | `speckit-implement` | Código React en `sources/front/src`, configuración Vite/Tailwind/Font Awesome, pruebas Vitest/MSW y E2E Playwright. |
| Análisis | `speckit-analyze` / `speckit-converge` | Revisión de consistencia entre especificación, plan y tareas; sin tareas pendientes. |

El agente SDD trabaja a partir de la especificación y del contrato `oas/openapi.yaml`; no se permitió al frontend llamar directamente al servicio Go ni enviar `X-User-Id` como identidad. El rol de agente de IA en esta etapa corresponde al asistente integrado con Copilot/Spec Kit configurado en `.specify/init-options.json`.

## 3. Flujo de colaboración entre agentes

```text
Requisitos del examen + AGENTS.md
        │
        ├── BMad backend ──► Winston: architecture.md (ADR y diagramas)
        │                        └──► Amelia: implementación Go + Node + pruebas
        │
        └── SDD frontend ──► constitución → spec → plan → tasks → implementación
                                 │
OAS (VibeCoding) ────────────────┴──► contrato compartido por gateway, servicio y frontend
```

Los patrones y reglas de `AGENTS.md` (SOLID, comentarios en español, configuración por variables de entorno, sin secretos) se aplicaron en ambas capas.

## 4. Evidencia versionada

| Evidencia | Ruta |
|---|---|
| Configuración de agentes BMad | `sources/back/_bmad/config.toml` |
| Manifiesto de skills BMad | `sources/back/_bmad/_config/skill-manifest.csv` |
| Arquitectura de Winston | `sources/back/_bmad-output/planning-artifacts/architecture.md` |
| Constitución y plantillas SDD | `sources/front/.specify/` |
| Skills Spec Kit | `sources/front/.github/skills/speckit-*/SKILL.md` |
| Especificación, plan y tareas SDD | `sources/front/specs/001-responsive-task-manager/` |
| Reglas del proyecto para la IA | `AGENTS.md` y `sources/front/AGENTS.md` |
