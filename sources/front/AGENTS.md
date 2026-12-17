# Proyecto: Task Manager 
## Qué hace
- Login obligatorio con Google (Amazon Cognito).
- Header con nombre y correo del usuario.
- Ver, crear, completar y eliminar tareas.
- Las completadas se ven tachadas.
- Scroll infinito con paginación desde el back-end.
- Cada tarea muestra id (lo genera el sistema), título, descripción,
  fecha dd-mmm-yy y hora hh:mm.

## Tecnología
- Front (sources/front): React, Vite, Tailwind, Font Awesome. S3 + CloudFront.
- Gateway (sources/back/gateway): Node y Express en Lambda con API Gateway.
- Servicio (sources/back/service): Go en Lambda, solo lo llama el gateway.
- Base de datos: DynamoDB (userId como partition key, id UUIDv7 como sort key).
- Contrato de la API: oas/openapi.yaml.

## SOLID
- S: cada archivo hace una sola cosa.
- O: agregar funciones sin reescribir lo que ya sirve.
- L: el repositorio de pruebas se comporta igual que el real.
- I: interfaces pequeñas.
- D: la lógica depende de interfaces, no de DynamoDB.

## Patrones (marcar con // PATTERN: nombre)
- React: Provider (sesión) y Adapter (cliente de la API).
- Node: Chain of Responsibility (middlewares) y Facade (llamadas a Go).
- Go: Repository y Dependency Injection.

## Reglas para la IA
- Código simple, sin funciones que no se pidieron.
- Comentarios en español que expliquen el porqué.
- Configuración en variables de entorno; nunca subir secretos.
- Cada usuario solo ve sus propias tareas.
- Antes de programar, explica en palabras sencillas qué vas a hacer.

## Documentación y configuración
- Documentar en español cada función: qué hace, qué recibe,
  qué devuelve y qué errores puede dar.
- React y Node: JSDoc (@param, @returns, @throws).
- Go: comentario GoDoc encima de cada función, empezando con su nombre.
- Nombres de variables y funciones claros.
- Ningún valor de configuración ni secreto escrito en el código.
- Cada carpeta con variables tiene un .env.example con comentarios.
- Si agregas una variable, actualiza .env.example y readme.md.