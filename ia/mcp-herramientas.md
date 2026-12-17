# MCP y herramientas usados

## 1. Estado de MCP durante el examen

En el repositorio no se versionó ningún servidor MCP externo ni una configuración MCP activa. Las acciones del asistente de IA se ejecutaron con **tool calling nativo** del entorno: lectura y edición de archivos, ejecución de comandos en terminal, búsqueda en el código, solicitudes HTTP y consulta de APIs de GitHub.

Para que el flujo pueda reproducirse con MCP, se incluye [`mcp.example.json`](./mcp.example.json) con dos servidores MCP estándar:

| Servidor MCP de ejemplo | Uso equivalente durante el examen |
|---|---|
| `filesystem` (`@modelcontextprotocol/server-filesystem`) | Lectura y edición de archivos del repositorio con las herramientas nativas de archivos. |
| `playwright` (`@playwright/mcp`) | Validación de la interfaz y flujos de navegador; en el examen se usó Playwright CLI/E2E con `@playwright/test`. |

> La plantilla es una configuración reproducible de referencia; no se invocó un servidor MCP externo durante el examen. Si el cliente MCP no expande `${workspaceFolder}`, sustituirlo por la ruta absoluta del repositorio. No se incluyen tokens ni variables de entorno con credenciales.

## 2. Herramientas usadas

### Desarrollo y agentes

| Herramienta | Versión / referencia | Uso y evidencia |
|---|---|---|
| BMad Method | v6.12.4 (`sources/back/_bmad/bmm/config.yaml`) | Agentes y arquitectura del backend; ver `ia/agentes.md`. |
| GitHub Spec Kit | 1.5.1, integración Copilot (`sources/front/.specify/init-options.json`) | Flujo SDD del frontend y skills en `.github/skills/speckit-*`. |
| Asistente de IA con tool calling | Entorno de desarrollo con acceso a archivos, terminal, búsqueda y HTTP | Generación y revisión de código, prompts, pruebas, despliegue y documentación. |
| Git / GitHub | Git 2.53.0; repo público `DanielNovoa553/TaskManager` | Control de versiones, ramas y publicación de `/sources`. |
| GitHub CLI (`gh`) | No instalado | La API de GitHub se consultó con `curl` para verificar visibilidad y contenido del repo. |

### Frontend

| Herramienta | Versión | Uso y evidencia |
|---|---|---|
| Node.js / npm | v26.15.0 / 11.21.3 (requisito `>=24`) | Instalación, pruebas y build del frontend y del gateway. |
| React / React DOM | 19.3.1 | Interfaz SPA en `sources/front/src`. |
| Vite | 8.4.4 | Servidor de desarrollo y build de producción (`dist/`). |
| Tailwind CSS | 4.3.5 con `@tailwindcss/vite` | Estilos utilitarios; `.sr-only` generado por Tailwind en el CSS de producción. |
| Font Awesome | `@fortawesome` 7.3.1 / `react-fontawesome` 3.5.0 | Iconos en `SignInPage`, `UserHeader`, `TaskItem` y `DeleteConfirmation`. |
| AWS Amplify Auth | 6.22.3 | Login Google vía Cognito Managed Login (authorization code + PKCE). |
| Vitest / Testing Library / jsdom | Vitest 5.1.2 | 25/25 pruebas unitarias y de componentes. |
| MSW | 3.0.11 | Simulación del contrato HTTP en pruebas. |
| Playwright | 1.66.0 | 5/5 pruebas E2E (login simulado, paginación de 45 tareas, error/reintento, CRUD, 320 px y movimiento reducido). |

### Backend y base de datos

| Herramienta | Versión | Uso y evidencia |
|---|---|---|
| Node.js / Express | Node 24+ (ejecutado con v26.15.0); imágenes Node 24 | Gateway Lambda en `sources/back/gateway`. |
| Go | 1.24 (`golang:1.24-bookworm` en Docker) | Servicio Lambda en `sources/back/service`; pruebas `go test ./...`. |
| Docker Desktop | 29.9.2 | Construcción de imágenes para SAM y ejecución de Go en contenedor (`local` no tenía Go instalado). |
| DynamoDB | Tabla `TasksTable` del stack | Partition key `userId`, sort key `id` (UUIDv7), PITR. |
| Python | 3.14.0 | `scripts-db/seed_tasks.py`, `py_compile` y validación del OAS. |
| openapi-spec-validator | Instalado temporalmente con `pip` | Validación de `oas/openapi.yaml`: OpenAPI 3.0.3, paths `/tasks` y `/tasks/{id}`. |
| Bash | Git Bash | `bash -n scripts-db/create-table.sh` y comandos de desarrollo. |

### AWS y despliegue

| Herramienta / servicio | Versión / recurso | Uso y evidencia |
|---|---|---|
| AWS CLI | 2.36.1 | Consulta de salidas del stack, DynamoDB, CloudWatch Logs, S3 y CloudFront. |
| AWS SAM CLI | 1.175.0 | `sam validate --lint`, `sam build`, `sam deploy` y redeploy con parámetros previos. |
| AWS CloudFormation | Stack `taskmanager` en `us-east-1` (`UPDATE_COMPLETE`) | API Gateway HTTP API, Lambdas de contenedor, Cognito, DynamoDB, S3 y CloudFront. |
| Amazon Cognito | User Pool, dominio y proveedor Google | Login obligatorio con Google y perfil (nombre/correo). |
| Amazon API Gateway | HTTP API etapa `Prod` | URL pública `https://sn98gqj8l0.execute-api.us-east-1.amazonaws.com/Prod`; sin token responde `401`. |
| AWS Lambda + LWA | `GatewayFunction` (Node) y `TaskServiceFunction` (Go) | Gateway con `AWS_LWA_REMOVE_BASE_PATH=/Prod`; servicio con Function URL `AWS_IAM` y SigV4. |
| Amazon S3 + CloudFront | Frontend en `https://d2o3pvplvd6xpr.cloudfront.net/` | Bucket privado con OAC y distribución con fallback SPA; `aws s3 sync --delete` e invalidación. |
| CloudWatch Logs | Grupos `/aws/lambda/<stack>-GatewayFunction-*` y `TaskServiceFunction-*` | Diagnóstico del 404 (`/Prod/tasks`) y verificación de `"path":"/tasks"`. |
| `curl` | Incluido en el entorno | Verificación de frontend `200`, API sin token `401`, Function URL sin credenciales `403`. |

## 3. Comandos de verificación representativos

```bash
# Pruebas del frontend
cd sources/front
npm test
npm run test:e2e
npm run build

# Pruebas del gateway
cd sources/back/gateway
npm test

# Pruebas del servicio Go en Docker (en Windows/Git Bash con MSYS_NO_PATHCONV=1)
MSYS_NO_PATHCONV=1 docker run --rm \
  -v "E:/data/VSProjects/TaskManager/sources/back/service:/src" \
  -w /src golang:1.24-bookworm go test ./...

# Validación del OAS
PYTHONPATH="<carpeta-temp-con-openapi-spec-validator>" py -c \
  "from openapi_spec_validator import validate; from openapi_spec_validator.readers import read_from_filename; spec,_=read_from_filename('oas/openapi.yaml'); validate(spec); print(spec['openapi'])"

# Publicación del frontend
aws s3 sync sources/front/dist s3://<bucket-frontend> --delete
aws cloudfront create-invalidation --distribution-id <distribution-id> --paths "/*"
```

## 4. Seguridad y configuración

- El Client Secret de Google solo se pasa como parámetro `NoEcho` en el despliegue de SAM; no está en el repositorio ni en archivos `.env` versionados.
- `.env`, `.env.*` (excepto `.env.example`), `.aws-sam/`, `dist/` y `node_modules/` están ignorados por Git.
- Las variables públicas del frontend usan prefijo `VITE_*`; las credenciales de AWS se obtienen de la cadena estándar del SDK/CLI.
- Las pruebas de frontend, gateway y Go usan dobles de prueba; no requieren cuentas reales ni credenciales de AWS.
