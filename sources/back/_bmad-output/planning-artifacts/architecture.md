# Arquitectura del back-end — Task Manager en AWS con SAM

- **Rol:** Winston — System Architect (`bmad-agent-architect`)
- **Estado:** Borrador para revisión
- **Fecha:** 2026-12-16
- **Fuentes:** `AGENTS.md`, `oas/openapi.yaml`
- **Alcance:** diseño del back-end (gateway Node/Express + servicio Go + DynamoDB + infraestructura SAM). No incluye implementación de código ni el front.

> Nota de activación: en `sources/back/_bmad/` están la configuración y los manifiestos de BMAD, pero no el archivo `SKILL.md` del agente; la persona se toma de `sources/back/_bmad/config.toml` (Winston, System Architect, idioma español).

---

## 1. Resumen de la solución

```mermaid
flowchart LR
  U[Usuario] --> F[Front React<br/>S3 + CloudFront]
  F -->|"Authorization: Bearer &lt;ID token&gt;"| API[API Gateway<br/>HTTP API]
  API --> GW[Lambda Gateway<br/>Node/Express + LWA]
  GW -->|"X-User-Id: sub<br/>SigV4 + HTTPS"| URL[Function URL<br/>AuthType: AWS_IAM]
  URL --> SVC[Lambda Servicio<br/>Go + LWA]
  SVC --> DB[(DynamoDB<br/>PK userId · SK id UUIDv7)]
```

- Un solo stack SAM en `sources/back/template.yaml` con dos funciones Lambda empaquetadas como **imagen de contenedor** y **Lambda Web Adapter (LWA)** embebido como extensión.
- **API Gateway HTTP API** expone `/{proxy+}` y entrega todo al gateway Lambda.
- El **gateway** (Node + Express):
  1. atiende CORS,
  2. valida el **ID token** de Amazon Cognito (firma con JWKS, `iss`, `aud`, `token_use=id`, `exp`),
  3. obtiene el claim `sub`, elimina cualquier `X-User-Id` que venga del cliente y envía `X-User-Id: <sub>`,
  4. actúa como **Facade** hacia el servicio Go: reenvía método, ruta, query y cuerpo sin interpretarlos,
  5. firma la llamada HTTP con **SigV4** (`service=lambda`, credenciales del rol de ejecución) cuando `TASK_SERVICE_URL` no es `localhost`; si el host es `localhost`/`127.0.0.1`/`[::1]`, no firma.
- El **servicio Go** solo es invocable a través de su **Function URL con `AuthType: AWS_IAM`**. Implementa el CRUD del contrato OAS sobre DynamoDB, usando `X-User-Id` como `userId`.
- **DynamoDB**: una tabla, `userId` (partition key) + `id` (sort key, UUIDv7), sin GSIs, facturación bajo demanda. El aislamiento por usuario se garantiza en la propia clave de cada operación.

---

## 2. Requisitos y límites

### 2.1 Del contrato `oas/openapi.yaml`

| Método y ruta | Éxito | Errores de aplicación | Notas |
|---|---|---|---|
| `GET /tasks` | `200 TaskList` | `400`, `401`, `500` | `limit` 1–100 (default 20), `cursor` opaco; orden del más reciente al más antiguo; `nextCursor` es `null` en la última página. |
| `POST /tasks` | `201 Task` | `400`, `401`, `500` | `title` obligatorio (1–120), `description` opcional (máx. 1000, default `""`); `id` UUIDv7 y `createdAt` los genera el sistema; `completed=false`. |
| `PATCH /tasks/{id}` | `200 Task` | `400`, `401`, `404`, `500` | Cambio parcial de `title`, `description`, `completed`; al menos un campo. |
| `DELETE /tasks/{id}` | `204` sin cuerpo | `400`, `401`, `404`, `500` | Si no existe o es de otro usuario: `404`. |

- Todos los errores tienen el mismo formato: `{ "code": "...", "message": "..." }` (`VALIDATION_ERROR`, `UNAUTHORIZED`, `NOT_FOUND`, `INTERNAL_ERROR`).
- Seguridad del contrato: bearer JWT (`cognitoAuth`). **Esta arquitectura concreta que se valida el ID token de Cognito**, no el access token.
- El esquema `cognitoAuth` del OAS describe el ID token que valida el gateway.

### 2.2 Fuera de alcance / supuestos

- El front (React) no se implementa aquí; su build se publica en el bucket S3 privado y la distribución CloudFront que sí crea este stack, y se asume que envía `Authorization: Bearer <ID token>`. El origen del front (`https://<dominio CloudFront>`) se usa para CORS y para los callbacks del App Client.
- El **User Pool de Cognito, el dominio, el proveedor Google y el App Client público del front se crean en este mismo stack**. El secreto OAuth de Google entra como parámetro `NoEcho` (`GoogleClientSecret`) y nunca se versiona; las salidas del stack (`ApiBaseUrl`, `CognitoDomain`, `FrontendUrl`, `CognitoUserPoolId`, `CognitoUserPoolClientId`, etc.) configuran el front.
- Una sola región de AWS y un solo entorno desplegado (`Prod`). El nombre del stack, la región y los parámetros se definen en el despliegue; nada de eso queda escrito en el código.
- Sin dominio personalizado ni WAF en esta iteración (se pueden añadir después sin cambiar la arquitectura).
- Los errores generados por la plataforma (por ejemplo `429` de throttling de API Gateway, `413` por tamaño) quedan fuera del formato de error de la aplicación; el contrato cubre las respuestas de la aplicación y los `401` del gateway.

---

## 3. Decisiones de arquitectura

### ADR-01 — SAM con dos Lambdas de contenedor y LWA embebido

- **Decisión:** `sources/back/template.yaml` con `Transform: AWS::Serverless-2016-10-31`. Ambas funciones usan `PackageType: Image` (Dockerfile propio en `gateway/` y `service/`), arquitectura `x86_64`, con la extensión de LWA copiada en `/opt/extensions/lambda-adapter` (imagen pública `public.ecr.aws/awsguru/aws-lambda-adapter`, versión fijada `1.1.0`, no `latest`). Las apps escuchan en `0.0.0.0:8080` y LWA las expone como Lambda.
- **Por qué:** LWA permite conservar Express y `net/http` sin adaptadores específicos de Lambda; la imagen de contenedor evita depender de ARNs de capas por región y mantiene paridad entre local y AWS. La imagen pública de LWA es multi-arquitectura y permite bases que no son de AWS porque incluye el Runtime Interface Client.
- **Trade-offs:** `sam build`/`sam deploy` requieren Docker para construir imágenes y SAM crea repositorios ECR; el arranque en frío de imagen es algo mayor que un zip, aceptable para esta app. `x86_64` simplifica el build en el equipo Windows actual; `arm64` queda como optimización futura de costo.
- **Detalle LWA:** `PORT=8080` en el entorno; LWA usa `PORT` como fallback de `AWS_LWA_PORT`. El readiness check por defecto (`GET /`, estados 100–499) acepta el `404` JSON de la app, así que **no se agrega un endpoint `/health`** fuera del contrato. Las apps deben escuchar en `0.0.0.0`, no en `127.0.0.1`.
- **Stage en el path:** API Gateway HTTP API entrega el path con el prefijo de la etapa (`/Prod/tasks`); Express enruta `/tasks` sin ese prefijo. Por eso `GatewayFunction` define `AWS_LWA_REMOVE_BASE_PATH: /Prod` (coincide con `StageName`), y LWA quita el prefijo antes de reenviar a Express.

### ADR-02 — API Gateway HTTP API con proxy total al gateway

- **Decisión:** `AWS::Serverless::HttpApi` (payload v2) con etapa `Prod`, `DefinitionBody` OpenAPI explícito (SAM solo aplica `CorsConfiguration` si existe `DefinitionBody`) con CORS para el origen exacto del front (`https://<dominio CloudFront>`, métodos `GET, POST, PATCH, DELETE, OPTIONS`; headers `Authorization, Content-Type`) y una única ruta `ANY /{proxy+}` integrada al gateway Lambda. Express enruta según el OAS y devuelve `404 NOT_FOUND` en formato OAS para rutas desconocidas.
- **Por qué:** HTTP API es más barata y de menor latencia que REST API para este caso; el payload v2 es el que mejor soportan LWA y Function URLs. No se usa authorizer JWT en API Gateway porque el requerimiento pide que el gateway valide el ID token y normalice el `401` al formato del OAS; además el gateway necesita el `sub` para `X-User-Id`.
- **Trade-offs:** las peticiones sin token válido también invocan al gateway Lambda (costo mínimo, se mitiga con throttling de la etapa y logs). API Gateway puede responder `429`/errores de plataforma fuera del formato de la app. REST API tendría WAF/request validation nativos, innecesarios por ahora.
- **CORS:** la configuración del HTTP API responde los preflight `OPTIONS` y agrega los headers CORS a las respuestas reales (API Gateway ignora los headers CORS que devuelve la integración). Express mantiene su middleware CORS con `ALLOWED_ORIGIN` para uso local y para responder `OPTIONS` sin exigir token. No se usa `*` en producción.

### ADR-03 — Validación del ID token en el gateway

- **Decisión:** middleware de autenticación en Express con `aws-jwt-verify` (`CognitoJwtVerifier.create({ userPoolId, tokenUse: "id", clientId })`), instancia creada una sola vez a nivel de módulo para reutilizar caché de JWKS y conexiones entre invocaciones tibias.
  - Extraer bearer del header `Authorization`; si falta o está mal formado → `401 UNAUTHORIZED`.
  - Verificar firma RS256 contra JWKS del User Pool, `iss` del User Pool, `aud === COGNITO_CLIENT_ID`, `token_use === "id"` (rechaza access tokens) y `exp` (la librería lo valida).
  - Extraer `sub` (string no vacío); si no existe → `401`.
  - **Antes de autenticar**, eliminar del request entrante cualquier header `X-User-Id` (y variantes que Express normaliza); después de validar, establecer `X-User-Id: sub`. No reenviar `Authorization` ni tokens al servicio Go.
- **Por qué:** el `sub` de Cognito es el identificador estable del usuario (incluido login federado con Google) y coincide con la partition key. Validar en el gateway permite un único formato de error `401` y centraliza la identidad.
- **Trade-offs:** un JWT inválido consume una invocación del gateway; el costo es despreciable y simplifica el contrato. No se agrega ningún flag de "saltar auth" en runtime; en pruebas unitarias se inyecta un verificador falso.

### ADR-04 — Llamada del gateway a Go con Function URL `AWS_IAM` + SigV4

- **Decisión:** el servicio Go se publica con un recurso `AWS::Lambda::Url` con `AuthType: AWS_IAM` e `InvokeMode: BUFFERED` (sin CORS, es server-to-server). La URL se inyecta en el gateway como `TASK_SERVICE_URL` mediante `!GetAtt TaskServiceFunctionUrl.FunctionUrl`.
  - El gateway usa un cliente HTTP (Facade) con `@smithy/signature-v4` + `@aws-sdk/credential-provider-node` (cadena por defecto: en Lambda, credenciales del rol de ejecución; nunca claves en variables).
  - Firma SigV4 con `service: "lambda"`, región `AWS_REGION`, método, URL completa (host y path), query, headers firmados y hash SHA-256 del cuerpo exacto que se envía. Incluye `host`, `x-amz-date`, `x-amz-content-sha256` y `x-amz-security-token` cuando corresponda.
  - **Regla local:** se omite la firma **solo** si el `hostname` de `TASK_SERVICE_URL` (parseado con `new URL()`) es exactamente `localhost`, `127.0.0.1` o `[::1]`/`::1`. Cualquier otro host se firma siempre, sin flags adicionales. No usar comparaciones por substring (`localhost.algo.com` debe firmarse).
  - Para evitar que el cliente HTTP altere headers firmados, se envía el cuerpo como bytes sin reserializar y se usan exactamente los headers resultantes del firma (cliente `https.request` o `fetch` controlado; el `host` firmado debe coincidir con el enviado).
- **Por qué:** la Function URL con `AWS_IAM` no queda expuesta públicamente y solo el rol del gateway puede invocarla; SigV4 es el mecanismo nativo de autorización. En local, apuntar `TASK_SERVICE_URL` a `http://localhost:8081` permite trabajar sin credenciales AWS para la llamada.
- **IAM:** el rol del gateway necesita **ambas** acciones sobre el ARN de la función Go (desde octubre de 2025 las Function URLs nuevas las exigen):
  - `lambda:InvokeFunctionUrl` con condición `lambda:FunctionUrlAuthType: AWS_IAM`.
  - `lambda:InvokeFunction` con condición `lambda:InvokedViaFunctionUrl: "true"`.
  Al estar en la misma cuenta, la política de identidad del rol del gateway es suficiente; no se requiere política basada en recursos (`AWS::Lambda::Permission`) para la Function URL.
- **Trade-offs:** la URL de Function URL debe inyectarse como variable de entorno (sin ciclo: la URL depende de la función y el gateway depende de la URL). La Function URL no tiene CORS ni WAF, pero no es accesible sin IAM.

### ADR-05 — DynamoDB: una tabla, claves del OAS y cursor determinista

- **Decisión:** tabla DynamoDB con nombre físico generado por CloudFormation (nombre lógico `TasksTable`; en local `scripts-db` y `.env.example` usan un nombre configurable, por ejemplo `TaskManagerTasks`), `BillingMode: PAY_PER_REQUEST`, claves:
  - `userId` (S) — partition key = claim `sub`.
  - `id` (S) — sort key = UUIDv7 en minúsculas generado por el servicio Go.
  - Atributos: `title` (S), `description` (S), `completed` (BOOL), `createdAt` (S, ISO 8601 UTC).
  - Sin GSIs. `DeletionPolicy: Retain` y `UpdateReplacePolicy: Retain`; PITR habilitado. Cifrado por defecto de AWS (no se gestiona KMS propio).
- **Orden y paginación:** `GET /tasks` hace `Query` con `KeyConditionExpression: userId = :uid`, `ScanIndexForward: false`, `Limit = limit + 1` y `ExclusiveStartKey` si hay cursor. Si llegan más de `limit` elementos, se devuelve solo `limit` y `nextCursor`; si no, `nextCursor: null`. Así nunca hay una página extra vacía.
- **Cursor:** `base64url` sin padding de `{"id":"<uuidv7>"}` (formato compatible con el ejemplo del OAS), donde `id` es el último elemento **devuelto** de la página. Al recibirlo, se decodifica, se valida que sea un UUIDv7 y se usa `ExclusiveStartKey: {userId: sub, id: cursorId}`. El cursor no contiene `userId` (siempre sale de `X-User-Id`), por lo que no permite saltar a otro usuario.
- **Aislamiento:** todas las lecturas/escrituras usan `{userId: sub, id}`. `PATCH` y `DELETE` usan `ConditionExpression` de existencia (`attribute_exists(userId) AND attribute_exists(id)` con alias de nombres); si falla la condición → `404 NOT_FOUND`, sin distinguir si la tarea no existe o es de otro usuario.
- **Por qué:** UUIDv7 es ordenable por tiempo, por lo que ordenar por `id` descendente cumple "más recientes primero" usando la sort key indicada en AGENTS.md. El modelo de una tabla y una sola consulta por página es simple y barato.
- **Trade-offs:** el orden exacto dentro del mismo milisegundo depende del componente aleatorio de UUIDv7; es irrelevante para tareas creadas por un usuario. El cursor deja de ser válido si se corrompe (se responde `400`), pero no es un token de seguridad.

### ADR-06 — Validación y errores en el servicio Go; gateway como proxy

- **Decisión:** el gateway no parsea ni valida el cuerpo; lo reenvía como bytes exactos (necesario además para el hash SigV4). El servicio Go es dueño de la validación de negocio y de los errores `400`, `404` y `500` con el formato del OAS. El gateway produce `401` (autenticación), `404` de rutas desconocidas y `500 INTERNAL_ERROR` si el servicio no responde, hay timeout o la respuesta es inválida; para el resto reenvía status, `Content-Type` y cuerpo tal cual, agregando los headers CORS.
- **Por qué:** evita duplicar reglas de validación y mantiene el contrato en un solo lugar (servicio Go). El gateway queda enfocado en identidad, confianza y transporte.
- **Trade-offs:** un JSON mal formado llega hasta el servicio Go (una invocación extra), aceptable. Express no debe usar `express.json()` para estas rutas.

### ADR-07 — Entorno local sin firma hacia localhost

- **Decisión:** en local se ejecutan las dos apps directamente (`go run` en `:8081` y Express en `:8080`), sin LWA ni SAM. `TASK_SERVICE_URL=http://localhost:8081` hace que el cliente del gateway omita SigV4 y use HTTP simple hacia Go. El gateway **sigue validando el ID token real de Cognito** contra el User Pool configurado en `.env` (se obtiene iniciando sesión con el front local o con un usuario de prueba). No existe modo de autenticación falsa en runtime.
- **Por qué:** reproduce el flujo de identidad y contrato sin requerir AWS para la llamada gateway→servicio, tal como pide el requerimiento. Las imágenes de contenedor también pueden ejecutarse localmente si se desea probar LWA, pero no es obligatorio para desarrollar.
- **Configuración:** variables en `.env` (ignorado por Git) y `.env.example` con comentarios en cada carpeta que las use (`gateway/.env.example`, `service/.env.example`). Al implementar, actualizar también `README.md` según AGENTS.md.

---

## 4. Flujo de una petición autenticada

```mermaid
sequenceDiagram
  participant F as Front
  participant API as API Gateway (HTTP API)
  participant GW as Gateway Lambda (Express + LWA)
  participant COG as Cognito JWKS
  participant FU as Function URL (AWS_IAM)
  participant GO as Servicio Go (LWA)
  participant DB as DynamoDB

  F->>API: GET /tasks?limit=20<br/>Authorization: Bearer <ID token>
  API->>GW: Invoca HTTP (payload v2) → LWA → Express :8080
  GW->>GW: CORS y quitar X-User-Id entrante
  GW->>COG: JWKS (caché en memoria)
  GW->>GW: Verifica firma, iss, aud, token_use=id, exp y obtiene sub
  alt Token ausente o inválido
    GW-->>F: 401 {"code":"UNAUTHORIZED","message":"..."}
  else Token válido
    GW->>FU: HTTP/HTTPS + X-User-Id: sub<br/>SigV4 (se omite si TASK_SERVICE_URL es localhost)
    FU->>FU: Valida SigV4 y permisos IAM del rol del gateway
    FU->>GO: Invoca (LWA → net/http :8080)
    GO->>GO: Lee X-User-Id, valida ruta/query/cuerpo
    GO->>DB: Query PK=sub, SK descendente
    DB-->>GO: Items
    GO-->>GW: 200 {"items":[...],"nextCursor":...}
    GW-->>F: 200 (mismo cuerpo + CORS)
  end
```

- Si el token es válido pero la ruta no existe en Express: `404 NOT_FOUND` en formato OAS.
- Si Go devuelve `400`, `404` o `500`: el gateway reenvía el cuerpo y el status; el cuerpo ya viene en formato OAS.
- Si la llamada a Go falla por red, timeout (cliente HTTP a los 9 s), error TLS o respuesta no parseable como respuesta HTTP esperada: `500 INTERNAL_ERROR` y log del detalle en CloudWatch.
- Un intento de invocar la Function URL directamente sin credenciales IAM es rechazado por AWS (`403`, fuera del OAS); el front nunca conoce esa URL.

---

## 5. Diseño del gateway (Node/Express)

### 5.1 Responsabilidades y módulos

| Módulo | Responsabilidad |
|---|---|
| `server.js` | Arranca Express en `0.0.0.0:${PORT}`; carga de configuración desde entorno. |
| `config.js` | Lee y valida variables de entorno; falla al arrancar si falta una requerida. Sin valores de configuración embebidos. |
| `middlewares/` | Cadena de responsabilidad: request logger → CORS → autenticación → proxy de rutas → manejador de errores. Cada middleware hace una sola cosa. |
| `auth/cognitoVerifier.js` | Crea/reutiliza el verificador de ID token de Cognito y expone `verify(token)`; devuelve `sub` o lanza error de autenticación. |
| `services/taskServiceClient.js` | **Facade** hacia Go: construye la URL destino, inyecta `X-User-Id`, decide si firmar (host local vs SigV4), envía la petición y devuelve status/headers/cuerpo. |
| `signing/sigv4.js` | Firma una petición HTTP con SigV4 usando credenciales del proveedor por defecto; función pura y testeable. |
| `routes/tasks.js` | Rutas `GET/POST /tasks` y `PATCH/DELETE /tasks/:id` que delegan en el Facade. |
| `errors.js` | Construye respuestas `{code, message}` del OAS y centraliza el mapeo de errores. |

- Patrones a marcar en el código con `// PATTERN: Chain of Responsibility` (middlewares) y `// PATTERN: Facade` (cliente hacia Go).
- Express en modo producción no muestra la firma `X-Powered-By`; deshabilitar `x-powered-by`.
- Cuerpo: usar buffer crudo (`express.raw({ type: '*/*' })` o lectura de stream) solo para reenviar y firmar; no transformar JSON. Reenviar `Content-Type` y `Accept` relevantes.

### 5.2 Orden de la cadena de middlewares

1. **Request logger:** asigna/lee `X-Request-Id` (o usa el `requestContext.requestId` que provee API Gateway/LWA si está disponible) y registra al finalizar método, ruta, status y duración. Nunca registrar `Authorization`, cuerpo ni tokens.
2. **CORS:** agrega `Access-Control-Allow-Origin: <ALLOWED_ORIGIN>` y headers permitidos; responde `OPTIONS` con `204` sin pasar por autenticación.
3. **Autenticación:** valida ID token, extrae `sub`, borra `X-User-Id` entrante, deja `req.userId = sub`.
4. **Rutas de tareas:** delegan en el Facade con `req.userId`; cualquier método no soportado en `/tasks*` cae en `404 NOT_FOUND` (no `405`, para no agregar códigos fuera del contrato; alternativa a decidir en implementación, por defecto `404`).
5. **Manejador de errores:** convierte errores no controlados en `500 INTERNAL_ERROR` con el formato OAS y registra el stack en el log.

### 5.3 Contrato interno hacia el servicio Go

- Se reenvía el mismo método, path (`/tasks`, `/tasks/{id}`), query string original (`limit`, `cursor` sin re-codificar valores ya codificados) y cuerpo crudo.
- Headers hacia Go: `Content-Type`, `Accept`, `X-User-Id` (siempre el `sub` validado) y `X-Request-Id` para correlación. **No** se reenvía `Authorization`, cookies ni headers `X-*` del cliente.
- URL destino = `TASK_SERVICE_URL` sin `/` final + path + query original. (La Function URL de AWS trae `/` final; el join debe evitar doble slash.)
- La respuesta de Go se devuelve al cliente con su status, `Content-Type` y cuerpo; el gateway añade los headers CORS. En `204` no se envía cuerpo.
- Errores de red/timeout/respuesta inesperada se convierten en `500 INTERNAL_ERROR` (`{"code":"INTERNAL_ERROR","message":"Ocurrió un error interno inesperado."}`).

### 5.4 Firma SigV4 y comportamiento local

- Selección en tiempo de arranque o por petición (según `TASK_SERVICE_URL`, que no cambia en runtime): `isLocalhostUrl(taskServiceUrl)` usa `new URL(url).hostname` y compara contra `localhost`, `127.0.0.1`, `::1` o `[::1]`. Si es local, se envía HTTP/HTTPS sin firma; si no, se firma siempre.
- La firma cubre método, path y query exactos, headers firmados y hash SHA-256 del cuerpo (para `GET`/`DELETE` sin cuerpo, hash del cuerpo vacío o `UNSIGNED-PAYLOAD` solo si el emisor lo permite; se usa hash SHA-256 del cuerpo vacío para simplicidad y compatibilidad). El header `host` firmado debe ser el host de la URL de Function URL (`<id>.lambda-url.<region>.on.aws`) y no debe ser sobrescrito por el cliente HTTP.
- Credenciales: `@aws-sdk/credential-provider-node` (en Lambda, variables de entorno del rol; en local, perfil/SSO solo si se prueba contra la Function URL desplegada). Nunca se leen `AWS_ACCESS_KEY_ID`/secretos desde `.env` ni se versionan.
- Región: `AWS_REGION` (la inyecta Lambda; en local se define en el entorno si se firma contra AWS).

### 5.5 Errores del gateway

| Situación | Status | `code` |
|---|---|---|
| Sin `Authorization` o esquema distinto de Bearer | 401 | `UNAUTHORIZED` |
| Token inválido, expirado, firma incorrecta, `aud`/`iss` incorrectos, `token_use` distinto de `id` o sin `sub` | 401 | `UNAUTHORIZED` |
| Ruta desconocida | 404 | `NOT_FOUND` |
| Fallo de red/timeout/respuesta inválida hacia Go, error inesperado | 500 | `INTERNAL_ERROR` |
| `400`/`404` de negocio | Los produce Go y se reenvían | `VALIDATION_ERROR` / `NOT_FOUND` |

---

## 6. Diseño del servicio Go

### 6.1 Capas y patrones

- `cmd/api/main.go`: composición e **inyección de dependencias** (config → cliente DynamoDB → repositorio → servicio de tareas → handlers → servidor HTTP). `// PATTERN: Dependency Injection`.
- `internal/task` (o `domain`): modelo `Task`, `TaskPatch`, reglas de validación y errores de dominio (`ErrNotFound`, `ErrValidation`).
- `internal/repository`: interfaz pequeña de repositorio (`TaskRepository`) y su implementación DynamoDB. `// PATTERN: Repository`.
  ```go
  type TaskRepository interface {
      List(ctx context.Context, userID string, limit int, cursorID string) ([]Task, string, error)
      Create(ctx context.Context, task Task) error
      Update(ctx context.Context, userID, id string, patch TaskPatch) (Task, error)
      Delete(ctx context.Context, userID, id string) error
  }
  ```
  - La implementación DynamoDB usa AWS SDK for Go v2 (`config`, `service/dynamodb`, `feature/dynamodb/attributevalue`). No se usa ORM.
  - Los errores del repositorio se traducen a errores de dominio; `ConditionalCheckFailedException` → `ErrNotFound`; el resto → error interno.
  - Para pruebas, un repositorio en memoria debe comportarse igual que el real (mismo orden descendente, paginación con cursor, condición de existencia y aislamiento por `userId`). `// PATTERN: Repository` también en el fake si aplica.
- `internal/httpapi`: router `net/http` (patrones con método de Go 1.22+: `GET /tasks`, `POST /tasks`, `PATCH /tasks/{id}`, `DELETE /tasks/{id}`), handlers, middleware de lectura de `X-User-Id` y helpers de respuesta JSON/errores.
- Todas las funciones documentadas con GoDoc en español encima de cada función (qué hace, qué recibe, qué devuelve, qué errores puede dar), empezando con el nombre de la función.

### 6.2 Reglas de validación y negocio

- **Entrada de identidad:** `X-User-Id` obligatorio y no vacío en todas las rutas; si falta, `401 UNAUTHORIZED` (defensa en profundidad; en operación solo lo pone el gateway). No se acepta `userId` por query, path ni cuerpo.
- **`GET /tasks`:**
  - `limit`: si falta, `20`; debe ser entero entre `1` y `100`; si no, `400 VALIDATION_ERROR`.
  - `cursor`: si falta o está vacío, sin cursor; si viene, debe decodificar base64url a JSON `{"id":"<uuidv7>"}` con `id` válido; si no, `400 VALIDATION_ERROR`.
  - Devuelve `items` siempre como array (nunca `null`) y `nextCursor` string o `null`.
- **`POST /tasks`:**
  - Decodificar JSON estricto: rechazar JSON inválido, campos desconocidos, contenido extra después del objeto y tipos incorrectos → `400`.
  - `title`: obligatorio, string; recortar espacios en los extremos; si queda vacío o supera 120 caracteres (runas Unicode, no bytes) → `400`.
  - `description`: opcional, string, máximo 1000 runas; si falta, `""`.
  - El servicio genera `id` (UUIDv7, minúsculas), `createdAt` (UTC RFC 3339 con segundos, p. ej. `2026-12-16T15:10:00Z`) y fija `completed=false`; campos del sistema enviados por el cliente son desconocidos → `400`.
  - Respuesta `201` con el objeto `Task` completo.
- **`PATCH /tasks/{id}`:**
  - `id` de path debe cumplir el patrón UUIDv7 del OAS; si no, `400`.
  - Cuerpo JSON estricto con al menos uno de `title`, `description`, `completed`; objeto vacío, desconocidos o tipos incorrectos → `400`.
  - Validaciones por campo iguales al alta (`title` 1–120 runas tras recortar, `description` hasta 1000 runas, `completed` booleano).
  - `UpdateExpression` dinámico solo con los campos presentes usando `ExpressionAttributeNames`; `ConditionExpression` de existencia de `userId` e `id`; `ReturnValues: ALL_NEW`; si la condición falla → `404 NOT_FOUND`.
  - Respuesta `200` con la tarea actualizada.
- **`DELETE /tasks/{id}`:**
  - `id` UUIDv7 válido o `400`.
  - `DeleteItem` con clave `{userId, id}` y condición de existencia; si no existe → `404 NOT_FOUND`; si existe → `204` sin cuerpo.
- **Errores:** `Content-Type: application/json` en todas las respuestas JSON y de error; formato exacto `{code, message}` del OAS. `500` nunca expone detalles internos; el detalle se registra en CloudWatch con `X-Request-Id`.
- **Logs:** `log/slog` en JSON; incluir request id, método, ruta, status y duración; no registrar tokens, `X-User-Id` completo si se considera PII (se puede registrar hash o dejar fuera), ni títulos/descripciones.

### 6.3 Tabla DynamoDB (resumen)

| Atributo | Tipo | Rol |
|---|---|---|
| `userId` | S | Partition key (`sub` de Cognito) |
| `id` | S | Sort key (UUIDv7, minúsculas) |
| `title` | S | Título |
| `description` | S | Descripción (puede ser `""`) |
| `completed` | BOOL | Estado |
| `createdAt` | S | Fecha/hora ISO 8601 UTC |

- Acceso del servicio: `Query`, `PutItem`, `UpdateItem`, `DeleteItem` sobre el ARN de la tabla; sin `Scan`, sin permisos de administración.
- `PATCH`/`DELETE` usan alias de nombres para palabras potencialmente reservadas (`#userId`, `#id`, `#title`, `#description`, `#completed`).

---

## 7. Infraestructura SAM (`sources/back/template.yaml`)

### 7.1 Recursos

| Recurso lógico | Tipo | Propiedades clave |
|---|---|---|
| `CognitoUserPool` | `AWS::Cognito::UserPool` | Tier `ESSENTIALS`; atributos `email` y `name` obligatorios; sin usuarios locales (solo Google). |
| `GoogleIdentityProvider` | `AWS::Cognito::UserPoolIdentityProvider` | `ProviderName: Google`, `ProviderType: Google`; `client_id`/`client_secret` desde parámetros; scopes `openid email profile`; mapeo `email` y `name`. |
| `CognitoUserPoolDomain` | `AWS::Cognito::UserPoolDomain` | Dominio prefijo `!Ref CognitoDomainPrefix`; `ManagedLoginVersion: 1` (Hosted UI clásica, sin branding programático). |
| `FrontendUserPoolClient` | `AWS::Cognito::UserPoolClient` | Sin secreto; flujo `code` + PKCE; scopes `openid email profile aws.cognito.signin.user.admin` (el último habilita `GetUser`, usado por `fetchUserAttributes` de Amplify); proveedor `Google`; callbacks/logout `https://<dominio CloudFront>/`; `PreventUserExistenceErrors: ENABLED`; `WriteAttributes: email, name`. |
| `TasksTable` | `AWS::DynamoDB::Table` | `BillingMode: PAY_PER_REQUEST`; PK `userId` (S), SK `id` (S); PITR activo; `DeletionPolicy: Retain`, `UpdateReplacePolicy: Retain`. |
| `TaskApi` | `AWS::Serverless::HttpApi` | Etapa `Prod`; `DefinitionBody` OpenAPI 3.0.1 con `CorsConfiguration` para el dominio CloudFront; ruta `ANY /{proxy+}` hacia el gateway. |
| `GatewayFunction` | `AWS::Serverless::Function` | `PackageType: Image`; contexto `./gateway`; `Timeout: 15`, `MemorySize: 512`; evento `HttpApi` `ANY /{proxy+}` → `TaskApi`; variables de entorno de la tabla 7.2; política inline sobre la función Go (ver 7.3). |
| `TaskServiceFunction` | `AWS::Serverless::Function` | `PackageType: Image`; contexto `./service`; `Timeout: 10`, `MemorySize: 256`; variable `TABLE_NAME: !Ref TasksTable`; política inline DynamoDB (ver 7.3). Sin evento HTTP. |
| `TaskServiceFunctionUrl` | `AWS::Lambda::Url` | `TargetFunctionArn: !GetAtt TaskServiceFunction.Arn`; `AuthType: AWS_IAM`; `InvokeMode: BUFFERED`; sin CORS. |
| `FrontendBucket` | `AWS::S3::Bucket` | Acceso público bloqueado; cifrado SSE-S3 (`AES256`); `BucketOwnerEnforced`. |
| `FrontendOriginAccessControl` | `AWS::CloudFront::OriginAccessControl` | OAC tipo `s3`, `SigningBehavior: always`, `SigningProtocol: sigv4`. |
| `FrontendBucketPolicy` | `AWS::S3::BucketPolicy` | Permite `s3:GetObject` a `cloudfront.amazonaws.com` sobre el bucket, condicionado al ARN de la distribución. |
| `FrontendDistribution` | `AWS::CloudFront::Distribution` | Origen S3 con OAC; `DefaultRootObject: index.html`; HTTPS redirect; política `CachingOptimized`; errores 403/404 → `/index.html` con `200`. |
| Salidas | `Outputs` | `ApiBaseUrl`, `FrontendUrl`, `FrontendBucketName`, `FrontendDistributionId`, `CognitoUserPoolId`, `CognitoUserPoolClientId`, `CognitoDomain`, `GoogleRedirectUri` y `TaskServiceFunctionUrl`. |

- **Parámetros del stack:** `GoogleClientId` (público), `GoogleClientSecret` (`NoEcho: true`, único secreto; se captura al desplegar y no se guarda en el repositorio ni en `samconfig.toml`) y `CognitoDomainPrefix` (prefijo único en la región). Ya no se reciben como parámetros el User Pool, el App Client ni `AllowedOrigin`: los crea este stack.
- **Arquitectura de las funciones:** `x86_64`; ambas imágenes se construyen para `linux/amd64`.
- **Reloj/valores:** los ARNs se resuelven con `!GetAtt`/`!Ref`; nada de nombres de cuenta, región ni buckets escritos a mano.

### 7.2 Variables de entorno

**Gateway (`GatewayFunction`):**

| Variable | Origen / valor | Uso |
|---|---|---|
| `PORT` | `8080` | Puerto de escucha de Express y de LWA. |
| `AWS_LWA_REMOVE_BASE_PATH` | `/Prod` (coincide con `StageName`) | LWA quita el prefijo de la etapa de API Gateway antes de entregar la petición a Express. |
| `TASK_SERVICE_URL` | `!GetAtt TaskServiceFunctionUrl.FunctionUrl` en AWS; `http://localhost:8081` en local | Base del servicio Go; decide si se firma. |
| `COGNITO_USER_POOL_ID` | `!Ref CognitoUserPool` | Verificación del ID token (JWKS/issuer); la región se deriva del prefijo del User Pool ID. |
| `COGNITO_CLIENT_ID` | `!Ref FrontendUserPoolClient` | Validación de `aud` del ID token. |
| `ALLOWED_ORIGIN` | `!Sub "https://${FrontendDistribution.DomainName}"` | Origen exacto del front en CloudFront para CORS. |
| `TASK_SERVICE_TIMEOUT_MS` | `"9000"` en el template; `9000` en `.env.example` | Timeout del cliente HTTP hacia Go, menor que el `Timeout` del gateway (valor de entorno, no constante en código). |
| `AWS_REGION` | Inyectada por Lambda (no se define en el template) | Región con la que se firma SigV4 la Function URL. |

**Servicio Go (`TaskServiceFunction`):**

| Variable | Origen / valor | Uso |
|---|---|---|
| `PORT` | `8080` | Puerto de escucha de `net/http` y de LWA. |
| `TABLE_NAME` | `!Ref TasksTable` | Tabla DynamoDB. |
| `AWS_REGION` | Inyectada por Lambda; en local se define en `.env` | Cliente DynamoDB. |

- `AWS_LWA_PORT` no es necesario si coincide con `PORT` (LWA usa `PORT` como fallback). Si en el futuro se separan, se configura `AWS_LWA_PORT` y se documenta en `.env.example` y `README.md`.
- Cualquier variable nueva que se agregue durante la implementación debe ir en el `.env.example` correspondiente con comentarios y reflejarse en `README.md`.

### 7.3 Extracto del contrato SAM

```yaml
TaskServiceFunctionUrl:
  Type: AWS::Lambda::Url
  Properties:
    TargetFunctionArn: !GetAtt TaskServiceFunction.Arn
    AuthType: AWS_IAM
    InvokeMode: BUFFERED
```

```yaml
# GatewayFunction.Properties.Policies (rol de ejecución del gateway)
- Statement:
    - Effect: Allow
      Action: lambda:InvokeFunctionUrl
      Resource: !GetAtt TaskServiceFunction.Arn
      Condition:
        StringEquals:
          lambda:FunctionUrlAuthType: AWS_IAM
    - Effect: Allow
      Action: lambda:InvokeFunction
      Resource: !GetAtt TaskServiceFunction.Arn
      Condition:
        Bool:
          lambda:InvokedViaFunctionUrl: "true"
```

```yaml
# TaskServiceFunction.Properties.Policies (rol de ejecución del servicio)
- Statement:
    - Effect: Allow
      Action:
        - dynamodb:Query
        - dynamodb:PutItem
        - dynamodb:UpdateItem
        - dynamodb:DeleteItem
      Resource: !GetAtt TasksTable.Arn
```

```yaml
# GatewayFunction.Properties.Environment.Variables (extracto)
PORT: "8080"
TASK_SERVICE_URL: !GetAtt TaskServiceFunctionUrl.FunctionUrl
COGNITO_USER_POOL_ID: !Ref CognitoUserPool
COGNITO_CLIENT_ID: !Ref FrontendUserPoolClient
ALLOWED_ORIGIN: !Sub "https://${FrontendDistribution.DomainName}"
TASK_SERVICE_TIMEOUT_MS: "9000"
```

### 7.4 Imágenes y LWA

- **Gateway (`gateway/Dockerfile`):**
  - Base Node.js LTS (fijada, por ejemplo `node:24-slim` o equivalente), usuario no root, `npm ci --omit=dev`.
  - `COPY --from=public.ecr.aws/awsguru/aws-lambda-adapter:1.1.0 /lambda-adapter /opt/extensions/lambda-adapter`.
  - `ENV PORT=8080`, `EXPOSE 8080`, `CMD ["node", "src/server.js"]`.
- **Servicio (`service/Dockerfile`):**
  - Build multi-etapa con imagen oficial de Go fijada (`CGO_ENABLED=0`, `GOOS=linux`, `GOARCH=amd64`).
  - Runtime mínimo con certificados CA y zona horaria (por ejemplo `debian:bookworm-slim` o distroless static), usuario no root, binario `/app/server`.
  - Copia de la extensión LWA en `/opt/extensions/lambda-adapter`, `ENV PORT=8080`, `EXPOSE 8080`, `CMD ["/app/server"]`.
- El código de ambas apps debe escuchar en `0.0.0.0:${PORT}` y no depender de variables exclusivas de Lambda.

### 7.5 Flujo de build y despliegue

1. `sam validate --lint` en `sources/back` (requiere `cfn-lint`).
2. `sam build` (requiere Docker; construye ambas imágenes `linux/amd64`).
3. `sam deploy --stack-name <stack> --region <region> --resolve-s3 --resolve-image-repos --capabilities CAPABILITY_IAM --parameter-overrides GoogleClientId=... GoogleClientSecret=... CognitoDomainPrefix=...` sin `--guided` ni `--save-params`. `--resolve-image-repos` crea los repositorios ECR y sube las imágenes; el secreto se captura por consola, entra como parámetro `NoEcho` y nunca se guarda en `samconfig.toml`.
4. Las salidas del stack se leen con `aws cloudformation describe-stacks`; `ApiBaseUrl`, `CognitoUserPoolId`, `CognitoUserPoolClientId`, `CognitoDomain` y `FrontendUrl` se escriben como valores públicos en `sources/front/.env.production.local` (ignorado por Git). `GoogleRedirectUri` debe coincidir con el URI autorizado en Google Cloud.
5. En `sources/front`: `npm ci && npm run build`; subir `dist/` con `aws s3 sync ... --delete` al bucket `FrontendBucketName` e invalidar CloudFront (`FrontendDistributionId`). Los comandos exactos y la verificación están en `README.md`.

---

## 8. Configuración local

Ejemplo de `gateway/.env.example` (los valores son marcadores, no secretos reales):

```dotenv
# Puerto donde escucha Express en local (LWA usa 8080 en AWS).
PORT=8080
# URL del servicio Go en local: al ser localhost, el gateway NO firma con SigV4.
TASK_SERVICE_URL=http://localhost:8081
# User Pool y App Client de Cognito para validar el ID token (no son secretos).
COGNITO_USER_POOL_ID=region_xxxxxxxxx
COGNITO_CLIENT_ID=xxxxxxxxxxxxxxxxxxxxxxxxxx
# Origen del front local para CORS.
ALLOWED_ORIGIN=http://localhost:5173
# Timeout del cliente HTTP hacia Go en milisegundos.
TASK_SERVICE_TIMEOUT_MS=9000
```

Ejemplo de `service/.env.example`:

```dotenv
# Puerto donde escucha el servicio Go en local (LWA usa 8080 en AWS).
PORT=8081
# Nombre de la tabla DynamoDB (en AWS llega por variable de entorno del stack).
TABLE_NAME=TaskManagerTasks
# Región de AWS para DynamoDB en local (en Lambda la inyecta AWS).
AWS_REGION=us-east-1
```

- Los archivos `.env` reales no se versionan (ver `.gitignore`).
- Flujo local: DynamoDB (Local o tabla de desarrollo; el SDK de AWS puede apuntar a un endpoint local con variables estándar de AWS si se usa DynamoDB Local), `go run ./cmd/api` en `:8081`, `npm run dev` en `:8080` y front en `:5173`.
- Para probar la ruta firmada contra AWS desde local: apuntar `TASK_SERVICE_URL` a la Function URL desplegada y usar credenciales de AWS del desarrollador (perfil/SSO); no se guardan claves en el repo.
- La validación de Cognito en local usa un ID token real de un usuario de prueba; no se implementa un verificador falso en runtime (solo en tests unitarios).

---

## 9. Seguridad, IAM y operación

### 9.1 Principios

- **Mínimo privilegio:** el rol del gateway solo puede invocar la Function URL de Go (ambas acciones con condiciones) y escribir logs; el rol del servicio solo puede hacer `Query`, `PutItem`, `UpdateItem`, `DeleteItem` sobre `TasksTable` y escribir logs. Sin `*` en recursos.
- **Identidad no confiable del cliente:** `X-User-Id` entrante se elimina siempre; solo el valor derivado del `sub` verificado llega a Go. `Authorization` no se reenvía.
- **Superficie pública única:** API Gateway; la Function URL de Go exige IAM y SigV4. La URL no se publica en el front.
- **Secretos:** ninguno en template, código, `.env.example`, `samconfig.toml` ni repositorio. El secreto OAuth de Google entra como parámetro `NoEcho` (`GoogleClientSecret`) al crear el proveedor de Google en Cognito y se limpia tras el despliegue. Credenciales de Lambda por rol de ejecución; en local, las del perfil de AWS solo si se firma contra AWS. Las variables `VITE_*` son públicas y nunca contienen secretos.
- **Validación estricta:** el servicio Go rechaza JSON inválido, campos desconocidos y tipos/valores fuera de rango; límites de longitud en runas; UUIDv7 validado en path y cursor.
- **Aislamiento de datos:** todas las operaciones usan `userId` como partition key y el `id` como sort key; no existe forma de consultar o modificar tareas de otro usuario. Un `id` ajeno responde `404`, no `403`, para no filtrar existencia.
- **Logs sin datos sensibles:** no registrar tokens, cuerpos ni secretos; incluir `requestId` para correlación gateway→servicio (`X-Request-Id`).

### 9.2 Operación

- **Timeouts:** servicio Go `10 s`; gateway `15 s`; cliente HTTP del gateway `9 s` (timeout controlado antes que el Lambda); API Gateway HTTP API permite hasta 30 s. Memoria: gateway `512 MB`, servicio `256 MB`.
- **Logs:** CloudWatch Logs con retención definida en el template (por ejemplo 14 o 30 días; fijar en implementación). Formato JSON estructurado en ambos lenguajes.
- **Métricas/alarmas mínimas:** errores e invocaciones de ambas Lambdas, `5XX` de API Gateway y throttles; alarma de errores del gateway y del servicio. No se agrega X-Ray ni SDK de trazado en esta iteración para no sumar dependencias no pedidas; `X-Request-Id` permite correlacionar logs.
- **Recuperación:** DynamoDB con PITR y retención de tabla al actualizar/eliminar el stack. No hay backups manuales adicionales.

---

## 10. Estrategia de pruebas

- **Gateway (Node, `node --test`):**
  - Middleware de autenticación con verificador inyectado: token ausente, inválido, `token_use` incorrecto, `sub` ausente → `401` con formato OAS; éxito → `X-User-Id` correcto y eliminación del `X-User-Id` entrante.
  - Detección local: `http://localhost:8081`, `http://127.0.0.1:8081`, `http://[::1]:8081` no firman; `https://localhost.ejemplo.com` sí firma (caso de borde).
  - Firma SigV4 con credenciales fijas de prueba y comprobación de headers firmados; cuerpo sin reserializar.
  - Facade con servidor HTTP falso: reenvío de método/path/query/body, reenvío de status y cuerpo de Go, mapeo de timeout/error a `500 INTERNAL_ERROR`.
  - CORS/preflight `OPTIONS` sin token.
- **Servicio Go (`go test ./...`):**
  - Tabla de pruebas de validación de `POST`/`PATCH`/`GET`/`DELETE` y de errores OAS.
  - Casos de paginación: límite por defecto, límites 1 y 100, límites inválidos, cursor válido/inválido, última página con `nextCursor: null`, orden descendente.
  - Repositorio en memoria que replica el real (incluido `ErrNotFound` por usuario/tarea inexistente y aislamiento por `userId`).
  - Pruebas de handlers con `httptest` verificando status, `Content-Type` y cuerpo JSON.
- **Integración local:** gateway + servicio Go + DynamoDB local (o tabla de pruebas) con un ID token real de Cognito; verificar los cuatro endpoints y los códigos `400/401/404/500`.
- **Infraestructura:** `sam validate --lint` y `sam build` en CI/local antes de desplegar; smoke test post-despliegue con `GET /tasks` usando token e invocación directa a la Function URL sin credenciales para comprobar que AWS la rechaza.

---

## 11. Estructura de carpetas propuesta (implementación)

```text
sources/back/
├── template.yaml
├── gateway/
│   ├── Dockerfile
│   ├── package.json
│   ├── .env.example
│   ├── src/
│   │   ├── server.js
│   │   ├── app.js
│   │   ├── config.js
│   │   ├── errors.js
│   │   ├── auth/cognitoVerifier.js
│   │   ├── middlewares/ (logger, cors, authenticate, errorHandler)
│   │   ├── routes/tasks.js
│   │   ├── services/taskServiceClient.js
│   │   └── signing/sigv4.js
│   └── test/
├── service/
│   ├── Dockerfile
│   ├── go.mod
│   ├── go.sum
│   ├── .env.example
│   ├── cmd/api/main.go
│   └── internal/
│       ├── config/
│       ├── httpapi/ (router, handlers, responses, middleware)
│       ├── task/ (modelo, validación, errores)
│       └── repository/ (interfaz, dynamodb, memoria para pruebas)
└── _bmad-output/
    └── planning-artifacts/architecture.md
```

- Cada archivo con una responsabilidad (S de SOLID); interfaces pequeñas y dependencias hacia abstracciones (I y D); el repositorio de pruebas se comporta igual que el real (L de Liskov).
- Nombres claros; JSDoc en Node y GoDoc en Go, en español, indicando qué hace, qué recibe, qué devuelve y qué errores puede dar. Comentarios en español explicando el porqué.

---

## 12. Riesgos, supuestos y estado

1. **Cognito dentro del stack (resuelto):** la plantilla crea User Pool, proveedor Google, dominio con Hosted UI clásica (`ManagedLoginVersion: 1`) y App Client público. El secreto OAuth entra como parámetro `NoEcho`; si se requiere Managed Login v2 (branding editor), habría que crear un `AWS::Cognito::ManagedLoginBranding` para el App Client y cambiar `ManagedLoginVersion` a `2`.
2. **ID token vs access token:** el OAS y el gateway requieren ID tokens de Cognito; los access tokens se rechazan.
3. **Contrato de error de plataforma:** API Gateway puede devolver errores propios (`429`, `413`, etc.) fuera del formato OAS; si el front requiere uniformidad total, se puede configurar gateway responses o WAF/throttling más adelante.
4. **Stage y CORS:** se asume un único origen de front (`https://<dominio CloudFront>`) y etapa `Prod`; múltiples orígenes (por ejemplo varios entornos) requerirían lista configurable.
5. **Estado de la implementación:** la plantilla, el gateway, el servicio, el frontend y la documentación de despliegue ya están implementados. Mejoras futuras opcionales: Managed Login v2 con branding, WAF/throttling, alarmas de CloudWatch y CI/CD.
