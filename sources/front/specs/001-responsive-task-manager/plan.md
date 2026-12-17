# Implementation Plan: Task Manager adaptable

**Branch**: `001-responsive-task-manager` | **Date**: 2026-12-16 | **Spec**: [spec.md](./spec.md)

## Summary

Construir una aplicación web adaptable para que cada persona inicie sesión
con Google mediante Cognito y gestione únicamente sus tareas. La interfaz
React consumirá `../../oas/openapi.yaml` a través de un Adapter HTTP,
presentará estados de carga, vacío y error, y solicitará páginas adicionales
al acercarse al final de la lista mediante `IntersectionObserver`. Se
publicará como sitio estático en S3 privado detrás de CloudFront.

## Technical Context

**Language/Version**: JavaScript con módulos ES y JSDoc; Node.js 24 LTS para
herramientas locales y build.

**Primary Dependencies**: React, Vite, Tailwind CSS, Font Awesome para React
y la biblioteca web soportada de AWS Amplify Auth para Cognito Managed Login
con Google (authorization code con PKCE). Amplify Auth usará `sessionStorage`
en vez del almacenamiento predeterminado `localStorage`. Se usarán las
versiones estables compatibles al iniciar la implementación y se registrarán
en `package-lock.json`. `IntersectionObserver` es una API nativa del
navegador; no se añadirá una dependencia de scroll infinito.

**Storage**: Sin almacenamiento propio de tareas en el navegador; tokens
gestionados por Amplify Auth en `sessionStorage` y datos de tareas mantenidos
en memoria desde la API.

**Testing**: Vitest, React Testing Library y MSW para pruebas unitarias,
componentes y Adapter; Playwright para flujos de navegador en tamaños móvil y
escritorio. Las pruebas usarán respuestas simuladas del contrato y no
requerirán credenciales AWS.

**Target Platform**: Navegadores modernos en móvil y escritorio; build
estático publicado en un bucket S3 privado servido por CloudFront.

**Project Type**: Aplicación web frontend de una sola página.

**Performance Goals**: Transiciones visuales de 150–250 ms, con respeto a la
preferencia de movimiento reducido. La lista se carga en páginas de 20 tareas
y solicita la siguiente página antes de que el usuario llegue al final.

**Constraints**:

- Cognito debe entregar un ID token al gateway; el front nunca llama al
  servicio Go ni envía una identidad de usuario independiente del token.
- El gateway de este repositorio requiere `token_use=id`. Esto se mantiene
  para cumplir el contrato actual, aunque la guía general de AWS recomienda
  access tokens para autorizar recursos; ver decisión y riesgo en
  [research.md](./research.md).
- `oas/openapi.yaml` es la fuente de verdad para operaciones, campos,
  validaciones, cursores y respuestas de error.
- Las variables `VITE_*` se compilan dentro de recursos públicos; solo pueden
  contener identificadores y URLs no secretos, nunca credenciales.
- `.env.example` documenta `VITE_API_BASE_URL`,
  `VITE_COGNITO_USER_POOL_ID`, `VITE_COGNITO_USER_POOL_CLIENT_ID`,
  `VITE_COGNITO_DOMAIN`, `VITE_COGNITO_REDIRECT_SIGN_IN`,
  `VITE_COGNITO_REDIRECT_SIGN_OUT` y `VITE_COGNITO_OAUTH_SCOPES`.
- Los flujos principales deben funcionar a 320 px de ancho, con objetivos de
  interacción mínimos de 44 × 44 px y sin desplazamiento horizontal.
- El cambio permanece en `sources/front`; no modifica el gateway, el servicio
  ni los recursos de AWS.
- La configuración y el despliegue de Cognito/Google, el bucket y la
  distribución se administran fuera de los archivos estáticos del front.
- El App Client de Cognito debe mapear los atributos `name` y `email` del
  proveedor Google; OAuth solicita `openid`, `email`, `profile` y
  `aws.cognito.signin.user.admin` (necesario para `GetUser`/perfil).

**Scale/Scope**: Un usuario autenticado a la vez en una SPA; operaciones de
listar con paginación, crear, completar/descompletar y eliminar. No se carga
la colección completa de tareas en memoria.

## Constitution Check

**GATE: PASS** — no hay excepciones a la constitución.

- **Responsabilidad única y cambios acotados**: separar sesión, Adapter HTTP,
  estado de tareas y componentes visuales; no añadir navegación o
  funcionalidades fuera de la especificación.
- **Seguridad e identidad por usuario**: Cognito Provider centraliza sesión;
  el Adapter adjunta el ID token y no acepta `X-User-Id` del cliente.
- **Contratos y dependencias explícitas**: el Adapter respeta OpenAPI y las
  pruebas MSW verifican la misma forma de datos y errores.
- **Comportamiento verificable**: Vitest/Testing Library cubre estados y
  acciones; Playwright verifica el flujo móvil y de navegador.
- **Simplicidad, documentación y configuración segura**: JSDoc y comentarios
  en español; `.env.example` y README documentan las variables; no se
  incorporan secretos. Los archivos de sesión y API llevan
  `// PATTERN: Provider` y `// PATTERN: Adapter`, respectivamente.

## Project Structure

### Documentation (this feature)

```text
specs/001-responsive-task-manager/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   └── api-usage.md
└── tasks.md
```

### Source Code

```text
sources/front/
├── .env.example
├── package.json
├── package-lock.json
├── index.html
├── vite.config.js
├── vite.e2e.config.js
├── src/
│   ├── main.jsx
│   ├── App.jsx
│   ├── auth/
│   │   ├── cognito.js
│   │   ├── AuthProvider.jsx
│   │   ├── SignInPage.jsx
│   │   └── UserHeader.jsx
│   ├── api/
│   │   └── taskAdapter.js
│   ├── features/
│   │   └── tasks/
│   │       ├── taskTypes.js
│   │       ├── TaskPage.jsx
│   │       ├── useTasks.js
│   │       ├── formatTaskDate.js
│   │       └── components/
│   │           ├── TaskList.jsx
│   │           ├── TaskItem.jsx
│   │           ├── TaskForm.jsx
│   │           ├── DeleteConfirmation.jsx
│   │           └── TaskListState.jsx
│   ├── styles/
│   │   └── index.css
│   └── test/
│       ├── setup.js
│       └── msw.js
├── e2e/
│   ├── authClientMock.js
│   ├── fixtures.js
│   └── responsive.spec.js
└── public/
```

**Structure Decision**: Un solo frontend dentro de `sources/front`; React
organiza la sesión y la funcionalidad de tareas por responsabilidad. El
Adapter de tareas concentra autenticación HTTP, mapeo de errores y contrato.
Los controles visuales de carga, vacío y error se comparten donde se
necesiten sin crear un sistema de diseño separado. No se añade backend ni
infraestructura de AWS a este árbol.

El proveedor Cognito y el App Client de navegador deben usar un cliente
público sin secreto, authorization code con PKCE y callbacks HTTPS de
CloudFront; configurar `state`, scopes
`openid email profile aws.cognito.signin.user.admin` y el mapeo de
atributos `name` y `email`. La configuración Google permanece en Cognito.
El centinela de paginación se observa con un `rootMargin` positivo; el hook
desconecta el observer al desmontar y no repite cursores activos. Un botón
«Cargar más» sirve de alternativa accesible y de reintento. El bucket S3 se
mantiene privado y accesible por CloudFront OAC. La SPA sirve la ruta raíz,
por lo que no se justifica una reescritura global de respuestas 403/404.

## Post-Design Constitution Check

**GATE: PASS** — el diseño conserva los cinco principios sin excepciones.

- Sesión, Adapter HTTP, estado de tareas y componentes quedan separados.
- Cognito centraliza sesión; las llamadas usan el ID token que exige el
  gateway y no envían `X-User-Id` del navegador.
- El Adapter consume las operaciones y errores del OpenAPI; MSW simula las
  mismas respuestas y Playwright prueba interacciones observables.
- El observer nativo tiene limpieza y guardas de concurrencia; el botón de
  carga manual cubre acceso alternativo y reintentos.
- La configuración pública se documenta en `.env.example` y README; no se
  publican secretos. Los riesgos y decisiones OAuth están anotados en
  [research.md](./research.md).

## Complexity Tracking

No hay violaciones de la constitución ni excepciones de complejidad que
justificar.
