# Prompts usados durante el examen

Registro consolidado de los prompts operativos usados en cada fase, sin secretos ni datos personales. Los skills de BMad y Spec Kit se invocaron por su nombre y con el contexto indicado.

## 1. Prompt inicial del examen

```text
Construir una aplicación Task Manager (To-Do List) con:

Front-end React:
- Login con usuario de Google (SSO) mediante Amazon Cognito; no permitir usuarios no autenticados.
- Header con nombre y correo de la persona que inicia sesión.
- Ver lista de tareas, crear tarea, marcar como completada y eliminar tarea.
- Scroll infinito con paginación desde el back-end.
- Tareas completadas tachadas.
- Cada tarea muestra id generado por el sistema, título, descripción, fecha dd-mmm-yy y hora hh:mm.
- Usar Tailwind y Font Awesome.

Back-end:
- API pública con Node.js (API Gateway) que orquesta llamadas al servicio.
- Servicio en Go que maneja la lógica de negocio y accede a la base de datos.
- Base de datos DynamoDB con scripts para recrear estructura y datos.
- Desplegar backend y frontend en AWS.
- Backend desarrollado con IA usando BMad Method y al menos 2 agentes de IA.
- Frontend desarrollado con IA usando metodología SDD.
- Especificación OpenAPI REST generada con VibeCoding.
- Al menos 2 patrones de diseño en front y 2 en back, indicados en el código.
- Entregables: /sources público, /video, /oas, /scripts-db, /ia y readme.md.
- Deseable: GraphQL y pruebas unitarias.
```

**Resultado:** alcance consolidado en `AGENTS.md`, arquitectura BMad, especificación SDD del frontend y contrato OAS.

## 2. BMad — Arquitectura con Winston

```text
Usa BMad Method y actúa como Winston (System Architect, bmad-agent-architect).
Proyecto: Task Manager con frontend React, login Google vía Cognito, gateway Node/Express
en Lambda, servicio Go en Lambda y DynamoDB. El contrato está en oas/openapi.yaml.

Genera sources/back/_bmad-output/planning-artifacts/architecture.md con:
- Diagrama del flujo navegador → CloudFront/S3 → API Gateway → gateway → Function URL → Go → DynamoDB.
- Decisiones de despliegue con AWS SAM: Lambdas de contenedor, Lambda Web Adapter, API Gateway
  HTTP API, Function URL con AWS_IAM y firma SigV4, S3 privado con CloudFront OAC.
- Validación del ID token de Cognito en el gateway, aislamiento por sub y nunca confiar en
  X-User-Id enviado por el cliente.
- Paginación por cursor (limit, nextCursor) y aislamiento por usuario en DynamoDB
  (partition key userId, sort key id UUIDv7).
- ADR con alternativas y trade-offs, variables de entorno, .env.example y manejo de secretos
  solo como parámetro NoEcho de SAM.
```

**Resultado:** `sources/back/_bmad-output/planning-artifacts/architecture.md`.

## 3. BMad — Implementación test-first con Amelia

```text
Actúa como Amelia (Senior Software Engineer, bmad-agent-dev) y sigue AGENTS.md.
Implementa el backend según architecture.md y oas/openapi.yaml con disciplina test-first.

Servicio Go:
- internal/task: validaciones de título (1-120), descripción (máx. 1000), limit (1-100),
  UUIDv7 y cursor base64url.
- internal/repository: interfaz, implementación DynamoDB y repositorio en memoria con el
  mismo comportamiento para pruebas; orden descendente por id, lookahead limit+1.
- internal/httpapi: handlers 200/201/204 y errores 400/401/404/500 con {code, message}.
- cmd/api/main.go: inyección de dependencias y configuración por variables de entorno.
- Pruebas unitarias por paquete.

Gateway Node:
- Express con middlewares en cadena: CORS, autenticación Cognito (ID token), identidad
  (sub verificado en X-User-Id), rutas y errores.
- Cliente Facade hacia el servicio Go con SigV4 para Function URL AWS_IAM.
- Pruebas con node --test para autenticación, CORS, aislamiento, reenvío, errores, timeout y firma.
```

**Resultado:** código y pruebas de `sources/back/service` y `sources/back/gateway`; 10/10 pruebas del gateway y todos los paquetes Go en `ok`.

## 4. SDD — Constitución y especificación del frontend

```text
Skill: speckit-constitution
Crea la constitución del frontend React del Task Manager con principios de responsabilidad
única, seguridad e identidad por usuario, contratos explícitos, comportamiento verificable
y configuración segura sin secretos. El front solo consume el gateway.

Skill: speckit-specify
Entrada: "El Task Manager de AGENTS.md, con estados de carga, vacío y error, transiciones
suaves y diseño para móvil."
Incluye historias de usuario, criterios de aceptación, casos límite y criterios de éxito
medibles; respeta el contrato oas/openapi.yaml.
```

**Resultado:** `sources/front/.specify/memory/constitution.md` y `sources/front/specs/001-responsive-task-manager/spec.md`.

## 5. SDD — Plan, tareas, implementación y análisis

```text
Skill: speckit-plan
Genera plan.md, research.md, data-model.md, contracts/api-usage.md y quickstart.md para
React + Vite + Tailwind + Font Awesome + Amplify Auth (Cognito/Google), con Vitest/MSW y
Playwright. Decide IntersectionObserver, paginación por cursor, sessionStorage para tokens
y publicación en S3 privado + CloudFront.

Skill: speckit-tasks
Desglosa el plan en tareas ordenadas por dependencia e historia de usuario, con rutas de
archivo y pruebas antes de la implementación.

Skill: speckit-implement
Implementa todas las tareas de tasks.md en sources/front respetando la constitución y
oas/openapi.yaml. No avances si una prueba falla.

Skill: speckit-analyze
Revisa consistencia entre spec.md, plan.md y tasks.md; corrige hallazgos y confirma que
no queden tareas pendientes.
```

**Resultado:** 38/38 tareas completadas en `sources/front/specs/001-responsive-task-manager/tasks.md`, 25/25 pruebas Vitest y 5/5 pruebas E2E de Playwright.

## 6. VibeCoding — Especificación OpenAPI

```text
Genera oas/openapi.yaml en OpenAPI 3.0.3 para el Task Manager:
- GET /tasks: listado paginado por cursor con limit (1-100, default 20), nextCursor y
  items ordenados del más reciente al más antiguo.
- POST /tasks: crea tarea con title obligatorio y description opcional; el sistema genera
  id UUIDv7, createdAt y completed=false; responde 201.
- PATCH /tasks/{id}: actualización parcial de title, description y completed; responde 200.
- DELETE /tasks/{id}: elimina y responde 204 sin cuerpo.
- Seguridad bearer cognitoAuth con ID token de Cognito.
- Errores comunes {code, message} con códigos VALIDATION_ERROR, UNAUTHORIZED, NOT_FOUND e
  INTERNAL_ERROR, y respuestas 400, 401, 404 y 500 donde correspondan.
- Ejemplos realistas y restricciones de longitud alineadas con el servicio Go.
```

**Prompt de validación:**

```text
Valida oas/openapi.yaml con openapi-spec-validator y confirma que los ejemplos, límites de
limit, forma de los errores y códigos de estado coinciden con el gateway y el servicio Go.
```

**Resultado:** `oas/openapi.yaml` válido (OpenAPI 3.0.3, paths `/tasks` y `/tasks/{id}`).

## 7. Depuración del 404 en AWS Lambda

```text
El frontend funciona y la API responde 401 sin token, pero al pedir las tareas llega 404
desde el gateway. Revisa los logs de CloudWatch de GatewayFunction, identifica la ruta que
recibe Express y corrige la configuración sin cambiar el contrato OAS.
Redepliega el stack reutilizando los parámetros anteriores sin volver a introducir el
Client Secret de Google y verifica con el cliente real del gateway que GET /tasks responda
200 con items y nextCursor.
```

**Diagnóstico y resultado:**

- CloudWatch mostró que API Gateway entregaba `/Prod/tasks` a Express, que enruta `/tasks`.
- Se agregó `AWS_LWA_REMOVE_BASE_PATH: /Prod` a `GatewayFunction` en `sources/back/template.yaml`.
- Se redesplegó con SAM reutilizando parámetros previos (`UsePreviousValue`), sin pedir el secreto.
- Verificación: logs con `"path":"/tasks"`, invocación directa al servicio Go con `200`, cliente real del gateway con `{"items":[],"nextCursor":null}` y frontend operativo confirmado por el usuario.

## 8. Auditoría final de cumplimiento y cierre de entregables

```text
Valida que el proyecto cumpla todos los requisitos del examen (funcionales, no funcionales,
patrones, metodologías, despliegue y entregables). Ejecuta las pruebas y validaciones,
revisa el repositorio público y corrige o completa lo que falte.

Completa /ia con agentes, prompts, skills, MCP y herramientas; agrega una guía en /video;
actualiza README.md con URL pública, estructura de entregables, metodología y matriz de
cumplimiento; haz un ajuste mínimo para que Tailwind genere realmente .sr-only; reconstruye
y publica el frontend si cambia el CSS; y sube todo a GitHub.
```

**Resultado:** documentación de `/ia`, guía de `/video`, README actualizado, frontend republicado en CloudFront y cambios subidos a GitHub.
