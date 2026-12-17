# Modelo de datos y estados

Este documento describe los datos que la interfaz muestra y los estados de
interacción. El contrato de transporte se mantiene en
[OpenAPI](../../../../../oas/openapi.yaml).

## Usuario autenticado

Representa la cuenta cuya sesión vigente permite operar el front.

| Campo | Tipo | Regla |
|---|---|---|
| `sub` | Cadena | Identificador estable devuelto por la sesión; no se envía como identidad de autorización desde el cliente. |
| `name` | Cadena | Nombre para mostrar en el encabezado. |
| `email` | Cadena | Correo para mostrar en el encabezado. |
| `idToken` | Credencial | Se obtiene del proveedor de sesión al hacer una petición protegida; nunca se presenta en pantalla ni se registra. |

El estado de sesión distingue inicialización, cierre de sesión, sesión válida
y error de autenticación. La aplicación no muestra tareas hasta que la sesión
está lista.

Amplify guarda los tokens en `sessionStorage`, que se limpia al cerrar la
pestaña. El front obtiene el ID token desde el Provider para cada petición
protegida; no gestiona una segunda copia de las credenciales.

## Tarea

| Campo | Tipo | Regla |
|---|---|---|
| `id` | Cadena | Identificador UUIDv7 generado por el sistema; no editable. |
| `title` | Cadena | Obligatorio, entre 1 y 120 caracteres; los espacios externos se normalizan según el contrato. |
| `description` | Cadena | Opcional al crear; máximo 1000 caracteres; valor vacío cuando no se proporciona. |
| `completed` | Booleano | `false` al crear. `true` se representa con el título tachado. |
| `createdAt` | Fecha-hora | ISO 8601 UTC recibida del servicio; se presenta como fecha `dd-mmm-yy` y hora `hh:mm` en la zona horaria local. |

Cada tarea pertenece a la identidad verificada por el servicio. El front no
acepta ni envía un identificador de usuario como sustituto del token de sesión.

## Página de tareas

| Campo | Tipo | Regla |
|---|---|---|
| `items` | Lista de tareas | Puede estar vacía; conserva el orden descendente recibido. |
| `nextCursor` | Cadena o nulo | Opaco para el front. Se usa sin modificar para pedir la página siguiente; `null` significa que no hay más páginas. |

La primera petición solicita 20 tareas. La interfaz mantiene los elementos
ya recibidos durante la carga de páginas adicionales y evita solicitudes
simultáneas para el mismo cursor. Una carga de página fallida conserva los
elementos y permite reintentar.

## Estados de presentación

La vista de lista sigue estados mutuamente excluyentes para la carga inicial:

| Estado | Datos visibles | Transición permitida |
|---|---|---|
| `initial` | Ninguno | `loading` |
| `loading` | Indicador inicial | `loaded`, `empty` o `load-error` |
| `loaded` | Una o más tareas | `loading-more`, `empty` tras eliminar la última o `load-error` al refrescar |
| `empty` | Mensaje y acción para crear | `loading` o `loaded` tras crear |
| `load-error` | Mensaje y reintento | `loading` |

La carga de páginas posteriores y sus fallos son estados superpuestos al
contenido existente: `loading-more(items, cursor)` o
`pagination-error(items, cursor, error)`. No sustituyen la lista por una
pantalla de carga o error.

Cada acción de tarea mantiene estado propio (`idle`, `pending`, `success` o
`error`). Durante `pending` se muestra progreso y se bloquea el reenvío de
esa misma acción. El front confirma la creación, cambio o eliminación en la
interfaz tras el resultado del servicio; un error no se presenta como éxito.

Después de crear una tarea, la lista vuelve a cargar la primera página para
preservar orden y cursores. Completar o descompletar actualiza la tarea solo
tras una respuesta exitosa. Eliminar retira la tarea solo tras confirmación
del servicio.
