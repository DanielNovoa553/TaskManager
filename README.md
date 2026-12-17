# Task Manager

Aplicación de gestión de tareas con login de Google (Amazon Cognito). El contrato HTTP está en `oas/openapi.yaml` y el diseño del back-end en `sources/back/_bmad-output/planning-artifacts/architecture.md`.

Estado actual del repositorio:

- `sources/back/gateway`: gateway Express con autenticación Cognito, CORS y cliente del servicio Go con firma SigV4.
- `sources/back/service`: servicio Go del CRUD de tareas, con paginación por cursor, repositorio DynamoDB, repositorio en memoria para pruebas, `Dockerfile` (Lambda Web Adapter) y `.env.example`.
- `scripts-db`: definición de la tabla DynamoDB, script para crearla con PITR y seed de 60 tareas de ejemplo para un `userId` configurable.

## Gateway Node (`sources/back/gateway`)

Requiere Node.js 24 y npm. El gateway acepta **ID tokens** de Cognito, no access tokens. Verifica firma, emisor, audiencia, tipo y expiración; usa el `sub` verificado como `X-User-Id` y nunca reenvía el token ni la identidad enviada por el cliente. El servicio Go valida los datos de las tareas y devuelve los errores del contrato.

| Variable | Obligatoria | Uso |
|---|---|---|
| `PORT` | Sí | Puerto HTTP de Express y del adaptador Lambda. |
| `TASK_SERVICE_URL` | Sí | URL base del servicio Go. Solo `localhost`, `127.0.0.1` y `::1` omiten SigV4; las URL remotas requieren HTTPS. |
| `COGNITO_USER_POOL_ID` | Sí | User Pool que emite los ID tokens. |
| `COGNITO_CLIENT_ID` | Sí | App Client cuya audiencia se acepta. |
| `ALLOWED_ORIGIN` | Sí | Origen exacto permitido por CORS. |
| `TASK_SERVICE_TIMEOUT_MS` | Sí | Tiempo máximo en milisegundos para la petición HTTP al servicio. |
| `AWS_REGION` | Sí para URL remota | Región utilizada para firmar la Function URL. Lambda la proporciona automáticamente. |

Los ejemplos comentados están en `sources/back/gateway/.env.example`. El proceso no carga `.env` automáticamente. No se guardan credenciales: para una Function URL remota se usa la cadena estándar de credenciales de AWS; en Lambda, el rol del gateway necesita `lambda:InvokeFunctionUrl` y `lambda:InvokeFunction` sobre el servicio. La Function URL debe usar `AWS_IAM`; no se debe exponer el servicio sin autenticación IAM.

### Ejecutar las pruebas

Desde PowerShell, en la raíz del proyecto:

```powershell
cd sources\back\gateway
npm ci
npm test
```

Las pruebas usan servidores y tokens RSA de prueba; no necesitan Cognito, credenciales de AWS ni DynamoDB. Cubren autenticación, CORS, aislamiento de identidad, reenvío, errores, timeout y firma SigV4. Las reglas de validación de tareas se prueban en el servicio Go como se indica más abajo.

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
