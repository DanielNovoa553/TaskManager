# Uso del contrato de tareas

El contrato autoritativo es [`oas/openapi.yaml`](../../../../../oas/openapi.yaml).
El front consume únicamente la URL base del gateway, nunca la URL del servicio
Go. La capa de cliente debe mantener una interfaz tipada separada de los
componentes y permitir un Adapter de prueba con el mismo comportamiento
observable.

## Autenticación

- Cognito con Google inicia una sesión de navegador y devuelve un **ID token**.
- Las peticiones protegidas envían `Authorization: Bearer <ID token>`.
- El cliente no envía `X-User-Id`, no conserva secretos y no interpreta el
  `sub` como sustituto de la autorización.
- El gateway valida la sesión e impone el aislamiento por usuario.

El gateway actual requiere específicamente `token_use=id`. Aunque la
recomendación general de AWS es usar access tokens para autorización de
recursos, este Adapter debe cumplir el verificador y OpenAPI existentes. La
decisión y su riesgo están documentados en [research.md](../research.md).

## Operaciones consumidas

El front envía operaciones GraphQL con `POST /graphql`; los resolvers del
gateway traducen las operaciones al contrato REST privado del servicio Go.
OpenAPI documenta ambos contratos HTTP.

| Acción de interfaz | Operación GraphQL | Resultado esperado |
|---|---|---|
| Cargar primera página o reintentar | `tasks(limit, cursor)` | `TaskPage`; items en orden descendente y `nextCursor` opaco o `null`. |
| Cargar más | `tasks(limit: 20, cursor: nextCursor)` | Se agregan los nuevos items sin duplicar los ya mostrados. |
| Crear | `createTask(input: {title, description})` | `Task`, con id y fecha generados por el servicio. |
| Completar o descompletar | `updateTask(id, completed)` | `Task`; aplicar el nuevo estado solo tras éxito. |
| Eliminar | `deleteTask(id)` | `true`; retirar la tarea tras éxito. |

La interfaz respeta los límites `title` 1–120 caracteres y `description`
hasta 1000 caracteres. No crea valores para `id`, `createdAt` o `completed`
al enviar una tarea nueva.

## Errores

Los errores de ejecución GraphQL usan `errors[].extensions.code`; el Adapter
reconoce `VALIDATION_ERROR`, `UNAUTHORIZED`, `NOT_FOUND`,
`GRAPHQL_VALIDATION_ERROR` e `INTERNAL_ERROR`. Los componentes presentan
mensajes en español y no exponen detalles internos. Una respuesta HTTP `401`
invalida la sesión actual y solicita autenticarse de nuevo. Errores de red se
presentan como error recuperable, sin convertir una carga fallida en lista
vacía.

## Paginación y concurrencia

- El límite inicial es 20, coherente con el contrato.
- El cursor se trata como opaco y se transmite sin decodificar ni alterar.
- Solo se pide otra página si `nextCursor` no es `null`.
- Una petición por cursor puede estar activa a la vez; una página fallida se
  puede reintentar sin borrar ni duplicar los items previos.
