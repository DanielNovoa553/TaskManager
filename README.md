# Task Manager

Aplicación de gestión de tareas con login de Google (Amazon Cognito). El contrato HTTP está en `oas/openapi.yaml` y el diseño del back-end en `sources/back/_bmad-output/planning-artifacts/architecture.md`.

## Aplicación desplegada

| Recurso | URL / valor |
|---|---|
| Frontend (S3 privado + CloudFront) | https://d2o3pvplvd6xpr.cloudfront.net/ |
| API Gateway (etapa `Prod`) | https://sn98gqj8l0.execute-api.us-east-1.amazonaws.com/Prod |
| Repositorio público | https://github.com/DanielNovoa553/TaskManager |
| Stack AWS SAM | `taskmanager` en `us-east-1` (`UPDATE_COMPLETE`) |

El stack está desplegado y el frontend publicado. Las secciones siguientes describen cómo reproducir todo desde cero en una cuenta de AWS propia.

## Entregables

| Entregable | Ubicación | Contenido |
|---|---|---|
| Código fuente | [`sources/`](./sources) | Frontend React (`sources/front`) y backend Node/Go (`sources/back`). |
| Especificación OpenAPI | [`oas/openapi.yaml`](./oas/openapi.yaml) | Contrato OpenAPI 3.0.3 de la API. |
| Scripts de base de datos | [`scripts-db/`](./scripts-db) | Estructura de la tabla DynamoDB, PITR y seed de 60 tareas. |
| Evidencia de IA | [`ia/README.md`](./ia/README.md) | Agentes, prompts, skills, MCP y herramientas. |
| Video | [`video/README.md`](./video/README.md) | Guía de grabación y ubicación del archivo de video. |
| Instructivo | [`README.md`](./README.md) | Este documento. |

> **Video pendiente:** la grabación debe agregarse en `video/` siguiendo la guía; el resto de entregables están completos en el repositorio.

Estado actual del repositorio:

- `sources/front`: frontend React con Vite, Tailwind CSS y Font Awesome; login obligatorio con Google vía Cognito, header con nombre/correo, CRUD de tareas, tachado de completadas, scroll infinito con paginación por cursor, pruebas Vitest y E2E Playwright.
- `sources/back/template.yaml`: plantilla AWS SAM con Amazon Cognito (Google), API Gateway HTTP API, gateway Node y servicio Go en Lambda (Lambda Web Adapter), DynamoDB, S3 privado y CloudFront.
- `sources/back/gateway`: gateway Express con autenticación Cognito, CORS, API GraphQL para el frontend y cliente REST privado del servicio Go con firma SigV4.
- `sources/back/service`: servicio Go del CRUD de tareas, con paginación por cursor, repositorio DynamoDB, repositorio en memoria para pruebas, `Dockerfile` (Lambda Web Adapter) y `.env.example`.
- `scripts-db`: definición de la tabla DynamoDB, script para crearla con PITR y seed de 60 tareas de ejemplo para un `userId` configurable.
- `oas/openapi.yaml`, `ia/` y `video/README.md`: contrato, evidencia de IA y guía del video del examen.

## Despliegue en AWS con AWS SAM

`sources/back/template.yaml` crea el stack completo:

- **Cognito:** User Pool, proveedor de identidad de Google, dominio con Hosted UI clásica (`ManagedLoginVersion: 1`) y App Client público para el frontend. El App Client incluye los scopes `openid`, `email`, `profile` y `aws.cognito.signin.user.admin`; este último es necesario para que Amplify lea los atributos del usuario con `GetUser` (`fetchUserAttributes`).
- **API Gateway HTTP API** (`TaskApi`, etapa `Prod`) con ruta `ANY /{proxy+}` hacia el gateway y CORS restringido al dominio de CloudFront.
- **Dos funciones Lambda con imagen y Lambda Web Adapter:** `GatewayFunction` (Node/Express) y `TaskServiceFunction` (Go). El servicio Go se expone con una Function URL `AWS_IAM`; el rol del gateway solo puede invocarla con `lambda:InvokeFunctionUrl` y `lambda:InvokeFunction` (condiciones por `FunctionUrlAuthType` e `InvokedViaFunctionUrl`).
- **DynamoDB** `TasksTable` (`userId` partition key, `id` sort key, `PAY_PER_REQUEST`, PITR y retención al eliminar/reemplazar el stack).
- **S3 privado + CloudFront:** bucket sin acceso público, Origin Access Control (OAC), política de bucket para CloudFront y distribución con fallback a `index.html` para la SPA.
- **Salidas (`Outputs`)** para configurar el frontend y verificar el cliente de Google; se listan más abajo.

Flujo de una petición: navegador → CloudFront/S3 → API Gateway → gateway Lambda → Function URL con SigV4/IAM → servicio Go → DynamoDB. El login lo hace el navegador contra la Hosted UI de Cognito, que redirige a Google.

La plantilla recibe tres parámetros: `GoogleClientId` (público), `GoogleClientSecret` (`NoEcho: true`, secreto) y `CognitoDomainPrefix` (prefijo único del dominio de Cognito en la región).

### 1. Requisitos

- AWS CLI v2 configurado (`aws sts get-caller-identity` debe funcionar) y permisos para crear recursos de CloudFormation, IAM, Lambda, API Gateway, DynamoDB, S3, CloudFront, Cognito y ECR (el despliegue crea repositorios ECR para las imágenes).
- AWS SAM CLI (`sam --version`).
- Docker en ejecución (`docker info` funciona). Las imágenes se construyen para `linux/amd64`; en equipos ARM (por ejemplo Apple Silicon) define `$env:DOCKER_DEFAULT_PLATFORM = "linux/amd64"` en PowerShell (o `export DOCKER_DEFAULT_PLATFORM=linux/amd64` en Bash) antes de `sam build`.
- Node.js 24 o superior y npm para compilar el frontend.
- `cfn-lint` instalado y en el `PATH` para `sam validate --lint` (por ejemplo, `py -m pip install cfn-lint` en Windows o `python3 -m pip install cfn-lint` en Linux/macOS).

### 2. Elegir nombres y crear el cliente OAuth de Google

En PowerShell, desde la raíz del repositorio, define el nombre del stack, la región y un prefijo de dominio de Cognito único en la región (minúsculas, números y guiones; 1 a 63 caracteres):

```powershell
$region = "us-east-1"
$stack = "taskmanager"
$domainPrefix = "taskmanager-demo-2026"   # cámbialo por uno único en tu región
$googleRedirectUri = "https://$domainPrefix.auth.$region.amazoncognito.com/oauth2/idpresponse"
$googleRedirectUri
```

El valor impreso es el **Authorized redirect URI** que debes registrar en Google:

1. En Google Cloud Console, crea o selecciona un proyecto.
2. Configura la pantalla de consentimiento OAuth (`APIs & Services` → `OAuth consent screen`): tipo **External**, nombre y correo de soporte; agrega los scopes `openid`, `email` y `profile`. Si la app queda en estado **Testing**, agrega como test users las cuentas de Google que vas a usar, o publica la app.
3. En `Credentials` → `Create credentials` → `OAuth client ID`, elige **Web application**. En **Authorized redirect URIs** agrega exactamente el valor de `$googleRedirectUri` (no hace falta configurar Authorized JavaScript origins para este flujo de redirección).
4. Copia el **Client ID** y el **Client Secret**. El secreto solo se usará como parámetro `NoEcho` en el despliegue; no lo guardes en archivos del repositorio ni en `.env`.

El stack también publica la salida `GoogleRedirectUri`; después del despliegue debe coincidir exactamente con el Authorized redirect URI de Google. Si cambias la región o `CognitoDomainPrefix`, actualiza también el URI en Google.

### 3. Desplegar el stack con SAM

Desde la raíz del repositorio, en PowerShell:

```powershell
cd sources\back

sam validate --lint
sam build
```

`sam build` construye las imágenes de `gateway` y `service` con Docker y deja el resultado en `.aws-sam/build/` (ignorado por Git). No hace falta `sam build --use-container`.

Luego captura las credenciales de Google sin dejarlas en el historial y despliega. No uses `--guided` ni `--save-params`: este flujo no crea `samconfig.toml` y pasa el secreto solo como parámetro `NoEcho` de esta ejecución:

```powershell
$googleClientId = Read-Host "Pega el Google Client ID"
$secureSecret = Read-Host "Pega el Google Client Secret" -AsSecureString
$bstr = [System.Runtime.InteropServices.Marshal]::SecureStringToBSTR($secureSecret)
try {
  $googleClientSecret = [System.Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr)
} finally {
  [System.Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr)
  Remove-Variable secureSecret
}

try {
  sam deploy `
    --stack-name $stack `
    --region $region `
    --resolve-s3 `
    --resolve-image-repos `
    --capabilities CAPABILITY_IAM `
    --parameter-overrides `
      "GoogleClientId=$googleClientId" `
      "GoogleClientSecret=$googleClientSecret" `
      "CognitoDomainPrefix=$domainPrefix"
} finally {
  Remove-Variable googleClientSecret -ErrorAction SilentlyContinue
}
```

- `--resolve-s3` crea/usa el bucket administrado por SAM para artefactos; `--resolve-image-repos` crea los repositorios ECR de las dos imágenes y sube las imágenes construidas. Docker debe seguir en ejecución durante `sam deploy`.
- `--capabilities CAPABILITY_IAM` autoriza la creación de los roles de ejecución de las funciones.
- Si SAM pide confirmar el changeset, responde `y`.
- El parámetro `GoogleClientSecret` está marcado `NoEcho: true` en la plantilla; no debe aparecer en `Outputs`, `.env.example`, `README.md` ni en un `samconfig.toml` versionado o local.
- Para redesplegar después de cambios de código o plantilla, repite `sam build` y el bloque de `sam deploy` con los mismos tres parámetros; no guardes el secreto en `samconfig.toml`.

Variante para Git Bash, WSL o Linux/macOS (con `$region`, `$stack` y `$domainPrefix` adaptados a variables de Bash):

```bash
cd sources/back
sam validate --lint
sam build
read -r -p "Google Client ID: " googleClientId
read -r -s -p "Google Client Secret: " googleClientSecret; echo
sam deploy \
  --stack-name "$stack" \
  --region "$region" \
  --resolve-s3 \
  --resolve-image-repos \
  --capabilities CAPABILITY_IAM \
  --parameter-overrides \
    "GoogleClientId=$googleClientId" \
    "GoogleClientSecret=$googleClientSecret" \
    "CognitoDomainPrefix=$domainPrefix"
unset googleClientSecret
```

### 4. Leer las salidas y generar la configuración del frontend

Vuelve a la raíz (`cd ..\..` si seguiste el bloque de PowerShell) y consulta las salidas del stack:

```powershell
$stackOutputs = aws cloudformation describe-stacks `
  --stack-name $stack `
  --region $region `
  --query "Stacks[0].Outputs" `
  --output json | ConvertFrom-Json
$stackOutputs | Format-Table OutputKey, OutputValue -AutoSize

$outputs = @{}
$stackOutputs | ForEach-Object { $outputs[$_.OutputKey] = $_.OutputValue }
```

Correspondencia entre salidas y configuración:

| Salida del stack | Dónde se usa |
|---|---|
| `ApiBaseUrl` | `VITE_API_BASE_URL` (sin barra final). |
| `CognitoUserPoolId` | `VITE_COGNITO_USER_POOL_ID`. |
| `CognitoUserPoolClientId` | `VITE_COGNITO_USER_POOL_CLIENT_ID`. |
| `CognitoDomain` | `VITE_COGNITO_DOMAIN` (sin protocolo ni ruta). |
| `FrontendUrl` | `VITE_COGNITO_REDIRECT_SIGN_IN` y `VITE_COGNITO_REDIRECT_SIGN_OUT` (valor exacto, con `/` final). |
| `FrontendBucketName` | Destino de `aws s3 sync`; no va en el `.env` del frontend. |
| `FrontendDistributionId` | Invalidación de CloudFront; no va en el `.env` del frontend. |
| `GoogleRedirectUri` | Debe coincidir con el Authorized redirect URI de Google; no va en el `.env` del frontend. |
| `TaskServiceFunctionUrl` | URL interna del gateway; no va en el frontend ni se publica. |

Genera `sources/front/.env.production.local` (está ignorado por `.gitignore` y solo contiene valores públicos):

```powershell
@"
VITE_API_BASE_URL=$($outputs.ApiBaseUrl)
VITE_COGNITO_USER_POOL_ID=$($outputs.CognitoUserPoolId)
VITE_COGNITO_USER_POOL_CLIENT_ID=$($outputs.CognitoUserPoolClientId)
VITE_COGNITO_DOMAIN=$($outputs.CognitoDomain)
VITE_COGNITO_REDIRECT_SIGN_IN=$($outputs.FrontendUrl)
VITE_COGNITO_REDIRECT_SIGN_OUT=$($outputs.FrontendUrl)
VITE_COGNITO_OAUTH_SCOPES=openid,email,profile,aws.cognito.signin.user.admin
"@ | Set-Content -Encoding ascii sources\front\.env.production.local
```

Verifica que `$outputs.GoogleRedirectUri` sea igual al URI autorizado en Google; si no, corrígelo en Google Cloud Console antes de probar el login. Nunca agregues `GoogleClientSecret` a este archivo: todas las variables `VITE_*` se publican en el bundle del navegador.

### 5. Construir y publicar el frontend

```powershell
Push-Location sources\front
try {
  npm ci
  npm run build
} finally {
  Pop-Location
}

$bucket = $outputs.FrontendBucketName
$distributionId = $outputs.FrontendDistributionId
aws s3 sync sources\front\dist "s3://$bucket" --delete
aws cloudfront create-invalidation --distribution-id $distributionId --paths "/*"
```

`npm run build` lee `.env.production.local`; `aws s3 sync` sube `dist/` al bucket privado (solo CloudFront puede leerlo mediante OAC) y la invalidación hace que CloudFront sirva la nueva versión. La propagación puede tardar unos minutos.

### 6. Verificación

- Abre `$outputs.FrontendUrl` en el navegador e inicia sesión con Google. Debes volver al frontend con el nombre y correo en el header.
- Crea, completa (se muestra tachada) y elimina tareas; con suficientes tareas el scroll infinito pide páginas mediante `nextCursor`.
- Sin token, la API debe responder `401`:

```powershell
curl.exe -i "$($outputs.ApiBaseUrl)/tasks"
```

- La Function URL del servicio Go no debe ser accesible sin credenciales IAM (debe responder `403`):

```powershell
curl.exe -i $outputs.TaskServiceFunctionUrl
```

- Si el login falla por `redirect_uri_mismatch`, compara `$outputs.GoogleRedirectUri` con el Authorized redirect URI de Google. Si Google rechaza al usuario, revisa que la cuenta esté como test user o que la app esté publicada en la pantalla de consentimiento.
- Para errores `401`/`500` del gateway o del servicio, revisa los grupos de logs `/aws/lambda/<stack>-GatewayFunction-*` y `/aws/lambda/<stack>-TaskServiceFunction-*` en CloudWatch Logs.

## Frontend React (`sources/front`)

Requiere Node.js 24 o superior y npm. Desde PowerShell, en la raíz:

```powershell
cd sources\front
npm ci
Copy-Item .env.example .env
# Completar .env con identificadores y URLs públicos del entorno.
npm run dev
```

La aplicación usa la Hosted UI de Cognito con Google, authorization code y PKCE. El App Client del navegador no debe tener secreto, debe mapear los atributos `name` y `email` y debe permitir los scopes `openid`, `email`, `profile` y `aws.cognito.signin.user.admin`. Las variables `VITE_*` se publican dentro del bundle, por lo que solo deben contener configuración pública:

| Variable | Uso |
|---|---|
| `VITE_API_BASE_URL` | URL base HTTPS del gateway. |
| `VITE_COGNITO_USER_POOL_ID` | Identificador público del User Pool. |
| `VITE_COGNITO_USER_POOL_CLIENT_ID` | Identificador del App Client público, sin secreto. |
| `VITE_COGNITO_DOMAIN` | Dominio Cognito, sin protocolo ni ruta. |
| `VITE_COGNITO_REDIRECT_SIGN_IN` | URL de callback registrada en Cognito. |
| `VITE_COGNITO_REDIRECT_SIGN_OUT` | URL de salida registrada en Cognito. |
| `VITE_COGNITO_OAUTH_SCOPES` | Scopes separados por coma; incluye `openid,email,profile,aws.cognito.signin.user.admin` (`aws.cognito.signin.user.admin` permite leer el perfil con `GetUser`). |

El ejemplo comentado está en `sources/front/.env.example`. Nunca se deben agregar secretos de Google, credenciales de AWS ni secretos de App Client. El despliegue produce `dist/` para un bucket S3 privado servido por CloudFront OAC.

### Ejecutar las pruebas del frontend

Desde PowerShell, en `sources/front`:

```powershell
npm test
npx playwright install chromium  # una vez por máquina para las pruebas de navegador
npm run test:e2e
npm run build
```

Vitest, MSW y Playwright usan Cognito y API simulados; no requieren una cuenta real ni credenciales AWS. El proveedor de autenticación simulado se sustituye únicamente en la configuración E2E y no está disponible en el build de producción.

## Gateway Node (`sources/back/gateway`)

Requiere Node.js 24 y npm. El gateway acepta **ID tokens** de Cognito, no access tokens. Verifica firma, emisor, audiencia, tipo y expiración; usa el `sub` verificado como `X-User-Id` y nunca reenvía el token ni la identidad enviada por el cliente. El front consume `POST /graphql`; los resolvers traducen sus queries y mutaciones al contrato REST privado del servicio Go. También se conserva REST en el gateway para compatibilidad.

Las operaciones GraphQL son `tasks(limit, cursor)`, `createTask(input)`, `updateTask(id, completed)` y `deleteTask(id)`. Las llamadas al servicio mantienen la identidad Cognito verificada, y el schema limita cada solicitud a 30 campos y 1000 tokens GraphQL.

Ejemplo de consulta autenticada:

```powershell
curl.exe -X POST "$($outputs.ApiBaseUrl)/graphql" `
  -H "Authorization: Bearer <ID-token-de-Cognito>" `
  -H "Content-Type: application/json" `
  --data-raw '{"query":"query ListTasks($limit: Int!) { tasks(limit: $limit) { items { id title completed createdAt } nextCursor } }","variables":{"limit":20}}'
```

| Variable | Obligatoria | Uso |
|---|---|---|
| `PORT` | Sí | Puerto HTTP de Express y del adaptador Lambda. |
| `TASK_SERVICE_URL` | Sí | URL base del servicio Go. Solo `localhost`, `127.0.0.1` y `::1` omiten SigV4; las URL remotas requieren HTTPS. |
| `COGNITO_USER_POOL_ID` | Sí | User Pool que emite los ID tokens. |
| `COGNITO_CLIENT_ID` | Sí | App Client cuya audiencia se acepta. |
| `ALLOWED_ORIGIN` | Sí | Origen exacto permitido por CORS. |
| `TASK_SERVICE_TIMEOUT_MS` | Sí | Tiempo máximo en milisegundos para la petición HTTP al servicio. |
| `AWS_REGION` | Sí para URL remota | Región utilizada para firmar la Function URL. Lambda la proporciona automáticamente. |
| `AWS_LWA_REMOVE_BASE_PATH` | Solo en Lambda (`/Prod`) | Lambda Web Adapter quita el prefijo de la etapa de API Gateway antes de entregar la petición a Express. En local no se define porque la app recibe `/tasks` directamente. |

Los ejemplos comentados están en `sources/back/gateway/.env.example`. El proceso no carga `.env` automáticamente. No se guardan credenciales: para una Function URL remota se usa la cadena estándar de credenciales de AWS; en Lambda, el rol del gateway necesita `lambda:InvokeFunctionUrl` y `lambda:InvokeFunction` sobre el servicio. La Function URL debe usar `AWS_IAM`; no se debe exponer el servicio sin autenticación IAM.

### Ejecutar las pruebas

Desde PowerShell, en la raíz del proyecto:

```powershell
cd sources\back\gateway
npm ci
npm test
```

Las pruebas usan servidores y tokens RSA de prueba; no necesitan Cognito, credenciales de AWS ni DynamoDB. Cubren autenticación, CORS, aislamiento de identidad, operaciones GraphQL, reenvío REST, errores, timeout y firma SigV4. Las reglas de validación de tareas se prueban en el servicio Go como se indica más abajo.

### Ejecutar en local

```powershell
cd sources\back\gateway
npm ci
Copy-Item .env.example .env
# Editar .env con el User Pool y App Client reales.
Get-Content .env | Where-Object { $_ -match '^\s*[A-Za-z_][A-Za-z0-9_]*=' } | ForEach-Object {
  $name, $value = $_ -split '=', 2
  [Environment]::SetEnvironmentVariable($name.Trim(), $value, 'Process')
}
npm start
```

El servicio Go debe estar ejecutándose por separado. Incluso en local se necesita un ID token real del User Pool configurado; no existe un modo de omitir autenticación.

### Imagen Docker

```powershell
docker build --platform linux/amd64 -t taskmanager-gateway sources\back\gateway
```

La imagen usa Node 24, un usuario sin privilegios y Lambda Web Adapter; escucha en `PORT=8080`. `.dockerignore` excluye los archivos `.env`.

## Servicio Go (`sources/back/service`)

Requiere Go 1.24 o superior.

| Variable | Obligatoria | Uso |
|---|---|---|
| `PORT` | Sí | Puerto HTTP donde escucha el servicio. En local `8081`; la imagen y Lambda usan `8080` con LWA. |
| `TABLE_NAME` | Sí | Nombre de la tabla DynamoDB. |
| `AWS_REGION` | Sí | Región de AWS para el cliente DynamoDB. |

No hay secretos en el código ni en `.env.example`. Los valores locales de ejemplo están en `sources/back/service/.env.example`; copiar a `.env` (ignorado por Git) y exportar las variables antes de ejecutar.

### Ejecutar las pruebas

Desde la raíz del repositorio:

```bash
cd sources/back/service
go test ./...
```

Opciones útiles:

```bash
# Ver el detalle de cada prueba
go test -v ./...

# Evitar la caché de resultados
go test -count=1 ./...

# Probar solo un paquete
go test ./internal/httpapi
```

Las pruebas cubren:

- `internal/task`: validaciones de `title`, `description`, `limit`, UUIDv7 y cursor (incluido el ejemplo del OAS).
- `internal/repository`: repositorio en memoria con 60 tareas, orden descendente, lookahead `limit+1`, paginación por cursor, límites 1/20/100, aislamiento por `userId` y CRUD; además la expresión `SET` del repositorio DynamoDB.
- `internal/httpapi`: handlers con `httptest` para `201`, `200`, `204`, `400`, `401`, `404` y `500`, formato de error `{code, message}`, `items: []`, `nextCursor: null`, campos desconocidos, JSON estricto y aislamiento entre usuarios.
- `internal/config`: variables obligatorias y validación de `PORT`.

### Ejecutar en local

```bash
cd sources/back/service
cp .env.example .env
set -a; source .env; set +a   # Git Bash
go run ./cmd/api
```

Se necesita acceso a la tabla DynamoDB (credenciales/perfil de AWS o un endpoint local compatible). El servicio no lee `.env` por sí mismo: las variables deben estar exportadas en el entorno.

Prueba rápida con `curl` (el gateway es quien envía `X-User-Id` en AWS; en local se envía a mano):

```bash
curl -H "X-User-Id: usuario-de-ejemplo" "http://localhost:8081/tasks?limit=20"

curl -X POST "http://localhost:8081/tasks" \
  -H "X-User-Id: usuario-de-ejemplo" \
  -H "Content-Type: application/json" \
  -d '{"title":"Comprar pan","description":"Pan integral"}'
```

### Imagen Docker

```bash
docker build --platform linux/amd64 -t taskmanager-service sources/back/service
```

La imagen compila el binario para `linux/amd64`, usa un usuario sin privilegios, incluye certificados CA y zona horaria, copia Lambda Web Adapter en `/opt/extensions/lambda-adapter`, escucha en `PORT=8080` y ejecuta `/app/server`. `.dockerignore` excluye `.env` para no filtrar configuración local en la imagen.

## Base de datos (`scripts-db`)

Requiere AWS CLI v2 configurado (perfil/credenciales) y Python 3.10 o superior (`python` o `py` en Windows).

| Variable | Obligatoria | Uso |
|---|---|---|
| `TABLE_NAME` | Sí | Nombre de la tabla DynamoDB que se crea y donde se insertan las tareas. |
| `AWS_REGION` | Sí | Región de AWS de la tabla. |
| `DYNAMODB_ENDPOINT_URL` | No | Endpoint para DynamoDB Local; se usa en `create-table.sh`, `seed_tasks.py` y el CLI. Si está vacío se usa AWS. |
| `SEED_USER_ID` | Sí para el seed | `userId` destino (claim `sub` de Cognito) de las 60 tareas. Puede reemplazarse con `--user-id`. |

Los ejemplos comentados están en `scripts-db/.env.example`. Las variables ya exportadas en el entorno tienen prioridad sobre las del archivo `.env`.

### Crear la tabla

```bash
cd scripts-db
cp .env.example .env
# Editar .env con TABLE_NAME, AWS_REGION y, si corresponde, DYNAMODB_ENDPOINT_URL
./create-table.sh
```

El script usa `scripts-db/table-definition.json`: tabla bajo demanda (`PAY_PER_REQUEST`) con partition key `userId` (S), sort key `id` (S), sin GSIs. Espera hasta que la tabla esté activa y habilita Point-in-Time Recovery cuando no se usa un endpoint local.

### Insertar las 60 tareas de ejemplo

```bash
cd scripts-db
# Usa SEED_USER_ID, TABLE_NAME y AWS_REGION de .env o del entorno
python seed_tasks.py

# O indicar el userId directamente
python seed_tasks.py --user-id <sub-de-cognito>
```

En Windows, si `python` no está en el `PATH`, usar `py seed_tasks.py`.

El seed inserta 60 tareas en lotes de 25 (`batch-write-item`), con `id` UUIDv7 ordenable, `createdAt` en UTC, títulos y descripciones en español y estados `completed` variados. Reintenta los `UnprocessedItems` que devuelva DynamoDB y falla con código distinto de cero si no puede completar la carga.

## Metodología de IA

### Backend — BMad Method

- **Configuración:** `sources/back/_bmad/config.toml` define el equipo BMad (BMad Method v6.12.4) con los agentes Mary (Business Analyst), John (Product Manager), Sally (UX Designer), Winston (System Architect) y Amelia (Senior Software Engineer).
- **Arquitectura:** Winston produjo `sources/back/_bmad-output/planning-artifacts/architecture.md`, con el flujo de la solución y ADR sobre Lambda + Lambda Web Adapter, API Gateway HTTP API, validación del ID token de Cognito, Function URL con `AWS_IAM` y SigV4, DynamoDB y publicación S3 + CloudFront.
- **Implementación:** el rol de Amelia guió la implementación test-first del servicio Go y del gateway Node.
- **Detalle:** [`ia/agentes.md`](./ia/agentes.md), [`ia/prompts.md`](./ia/prompts.md) y [`ia/skills.md`](./ia/skills.md).

### Frontend — SDD con GitHub Spec Kit

- **Instalación:** `sources/front/.specify/` (Spec Kit 1.5.1, integración Copilot) y `sources/front/.github/skills/speckit-*/SKILL.md` con los nueve skills del flujo.
- **Artefactos de la feature:** `sources/front/specs/001-responsive-task-manager/` contiene `spec.md`, `plan.md`, `research.md`, `data-model.md`, `contracts/api-usage.md`, `quickstart.md` y `tasks.md`.
- **Estado:** las 38 tareas de `tasks.md` están completadas (`[X]`, 0 pendientes). La constitución del frontend está en `sources/front/.specify/memory/constitution.md`.

### OAS — VibeCoding

- El contrato `oas/openapi.yaml` se generó con VibeCoding y se validó con `openapi-spec-validator` (OpenAPI 3.0.3, paths `/tasks` y `/tasks/{id}`).
- Define `listTasks`, `createTask`, `updateTask` y `deleteTask`, paginación por cursor, esquemas de error `{code, message}` y seguridad bearer de Cognito.

### MCP y herramientas

- Las herramientas y versiones usadas están en [`ia/mcp-herramientas.md`](./ia/mcp-herramientas.md).
- Durante el examen no se configuró un servidor MCP externo: las operaciones se hicieron con tool calling nativo. Se incluye una plantilla reproducible en [`ia/mcp.example.json`](./ia/mcp.example.json).

## Patrones de diseño

| Capa | Patrón | Marcador en el código | Archivo |
|---|---|---|---|
| Frontend | Provider | `// PATTERN: Provider` | `sources/front/src/auth/AuthProvider.jsx` |
| Frontend | Adapter | `// PATTERN: Adapter` | `sources/front/src/api/taskAdapter.js` |
| Backend (Node) | Chain of Responsibility | `// PATTERN: Chain of Responsibility` | `sources/back/gateway/src/app.js` |
| Backend (Node) | Facade | `// PATTERN: Facade` | `sources/back/gateway/src/services/taskServiceClient.js` |
| Backend (Go) | Repository | `// PATTERN: Repository` | `sources/back/service/internal/repository/dynamodb.go` y `memory.go` |
| Backend (Go) | Dependency Injection | `// PATTERN: Dependency Injection` | `sources/back/service/cmd/api/main.go` |

## Pruebas y validaciones ejecutadas

| Suite / validación | Comando | Resultado |
|---|---|---|
| Frontend: pruebas unitarias y de componentes | `cd sources/front && npm test` | 7 archivos, 26/26 pruebas aprobadas |
| Frontend: pruebas E2E | `npm run test:e2e` | 5/5 Playwright (login, paginación de 45 tareas, error/reintento, CRUD, 320 px y movimiento reducido) |
| Frontend: build de producción | `npm run build` | Correcto; Tailwind genera `.sr-only` en el CSS |
| Gateway Node | `cd sources/back/gateway && npm test` | 14/14 (`node --test`), incluye queries, mutaciones, errores y aislamiento GraphQL |
| Servicio Go | `docker run --rm -v ".../sources/back/service:/src" -w /src golang:1.24-bookworm go test ./...` | Todos los paquetes `ok` (`config`, `httpapi`, `repository`, `task`) |
| Contrato OAS | `openapi-spec-validator` | Válido, OpenAPI 3.0.3; documenta REST y `POST /graphql` |
| Scripts de base de datos | `bash -n scripts-db/create-table.sh`, `py -m py_compile scripts-db/seed_tasks.py`, `py scripts-db/seed_tasks.py --help` | Sintaxis y ayuda OK |
| Despliegue AWS | `aws cloudformation describe-stacks --stack-name taskmanager` | Stack `UPDATE_COMPLETE`; frontend `200`; API sin token `401` |

## Matriz de cumplimiento de la rúbrica

### Requisitos funcionales

| Requisito | Peso | Estado | Evidencia |
|---|---|---|---|
| Login con cuentas de Google (SSO) | 4 | Cumplido | Cognito con proveedor Google en `sources/back/template.yaml`; `SignInPage.jsx`, `AuthProvider.jsx` y `cognito.js`; la app no muestra tareas sin sesión. |
| Header con nombre y correo del usuario de Google | 4 | Cumplido | `sources/front/src/auth/UserHeader.jsx` muestra `user.name` y `user.email`; atributos obtenidos con `fetchUserAttributes`. |
| Scroll infinito con paginación desde el backend | 5 | Cumplido | `TaskList.jsx` usa `IntersectionObserver`, `useTasks.js` encadena `nextCursor`, `taskAdapter.js` envía `limit`/`cursor`, el repositorio Go pagina con lookahead y el OAS define `nextCursor`. E2E con 45 tareas. |
| UI para ver, crear, completar y eliminar tareas | 5 | Cumplido | `TaskPage.jsx`, `TaskForm.jsx`, `TaskItem.jsx` y `DeleteConfirmation.jsx`; pruebas unitarias y E2E de CRUD. |
| Tareas completadas tachadas | 4 | Cumplido | `TaskItem.jsx` renderiza `<s>{task.title}</s>` y aplica `.task-card-completed`; verificado en pruebas. |
| Cada tarea indica id, título, descripción, fecha `dd-mmm-yy` y hora `hh:mm` | 5 | Cumplido | `TaskItem.jsx` muestra id, título, descripción y `<time>`; `formatTaskDate.js` devuelve `dd-mmm-yy hh:mm` con pruebas dedicadas. |
| El id de la tarea lo define el sistema | 4 | Cumplido | El servicio Go genera UUIDv7 con `uuid.NewV7()` en `internal/httpapi/handler.go`; validación de formato en `internal/task`; el cliente solo lo muestra. |

### Requisitos no funcionales

| Requisito | Peso | Estado | Evidencia |
|---|---|---|---|
| Backend desarrollado con IA usando BMad y al menos 2 agentes | 5 | Cumplido | 5 agentes configurados en `sources/back/_bmad/config.toml`; arquitectura de Winston en `architecture.md`; implementación guiada por Amelia; detalle en `ia/agentes.md` y `ia/prompts.md`. |
| Frontend React desarrollado con IA usando SDD | 5 | Cumplido | Spec Kit en `sources/front/.specify/`; `spec.md`, `plan.md`, `tasks.md` (38/38 tareas) y skills `speckit-*`; 25 pruebas unitarias y 5 E2E. |
| Uso de Tailwind y Font Awesome | 3 | Cumplido | Tailwind 4.3.5 con `@tailwindcss/vite` y `@import "tailwindcss"`; iconos de `@fortawesome` en login, header, tareas y confirmación; `.sr-only` generado por Tailwind. |
| Especificación OpenAPI REST con VibeCoding | 5 | Cumplido | `oas/openapi.yaml` (OpenAPI 3.0.3) validado con `openapi-spec-validator`; prompts en `ia/prompts.md`. |
| Servicios backend desplegados en AWS | 4 | Cumplido | Stack `taskmanager` (`UPDATE_COMPLETE`) con API Gateway HTTP API, Lambda Node y Lambda Go con Function URL `AWS_IAM` y SigV4. |
| Frontend desplegado en AWS | 4 | Cumplido | Bucket S3 privado con OAC y distribución CloudFront: https://d2o3pvplvd6xpr.cloudfront.net/ (`200`). |
| Base de datos DynamoDB con scripts de estructura y datos | 4 | Cumplido | Tabla `TasksTable` en la plantilla; `scripts-db/create-table.sh`, `table-definition.json` y `seed_tasks.py` (60 tareas, UUIDv7, reintentos). |
| Deseable: GraphQL y pruebas unitarias | 2 | Cumplido en código | Gateway GraphQL autenticado, Adapter de React, errores tipados, límites de consulta y pruebas unitarias/integración en frontend y gateway. |
| Al menos 2 patrones de diseño en front y 2 en back, marcados en el código | 4 | Cumplido | 2 en frontend (Provider, Adapter) y 4 en backend (Chain of Responsibility, Facade, Repository, Dependency Injection), marcados con `PATTERN:`. |
| Uso de las herramientas indicadas en pre-requisitos | 2 | Cumplido | Git/GitHub, Node/npm, Docker, Python, AWS CLI, SAM CLI, Go en Docker, Vitest, Playwright y validador OAS; detalle en `ia/mcp-herramientas.md`. |
| Completitud de requisitos funcionales y no funcionales | 4 | Cumplido salvo video | Los requisitos obligatorios y el deseable GraphQL están implementados en código; falta aportar la grabación. |
| Inicio y fin del examen en los tiempos solicitados | 2 | No verificable desde el repositorio | Los commits registran trabajo del 16 al 17 de diciembre de 2026; el cumplimiento del horario depende de la ejecución del examen. |
| Instructivo en `readme.md` para bajar, correr scripts y ejecutar el proyecto | 2 | Cumplido | Este `README.md` documenta despliegue SAM, frontend, gateway, servicio Go, scripts de base de datos, ejecución local y pruebas. |
| Creatividad visual: efectos, animaciones, transiciones, proporciones | 2 | Cumplido | Transiciones y animaciones CSS, spinner, diálogo animado, estados de carga/vacío/error, diseño adaptable desde 320 px y respeto a `prefers-reduced-motion`; E2E de responsive. |
| Simplicidad en la lógica de programación | 2 | Cumplido | Módulos pequeños con una responsabilidad, Adapter/Provider en frontend, Facade/middlewares en gateway y Repository/DI en Go. |
| Buenas prácticas: comentarios y configuración separada | 2 | Cumplido | JSDoc/GoDoc en español, comentarios del porqué, variables de entorno con `.env.example`, secretos fuera del repositorio y `.gitignore`. |
| Entregables en la estructura solicitada (`/sources`, `/video`, `/oas`, `/scripts-db`, `/ia`, `readme.md`) | 5 | Parcial: falta el archivo de video | `/sources` público en GitHub, `/oas/openapi.yaml`, `/scripts-db/`, `/ia/` y `README.md` completos; `/video/README.md` contiene la guía, pero la grabación debe ser aportada por la persona. |

## Notas de transparencia y pendientes

- **Video:** el archivo de grabación no puede ser generado desde el repositorio; debe grabarse siguiendo [`video/README.md`](./video/README.md) y colocarse en `video/`.
- **GraphQL:** ya está implementado en el gateway y el frontend; el stack AWS publicado debe actualizarse para exponer la nueva ruta en el entorno desplegado.
- **MCP:** no se utilizó un servidor MCP externo durante el examen; se documentaron las herramientas reales y una configuración MCP de ejemplo en `ia/`.
