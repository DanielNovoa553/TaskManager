---
description: "Tareas de implementación del Task Manager adaptable"
---

# Tasks: Task Manager adaptable

**Input**: Documentos de diseño de `specs/001-responsive-task-manager/`

**Prerequisitos**: `plan.md`, `spec.md`, `research.md`, `data-model.md` y
`contracts/api-usage.md`

**Pruebas**: Incluidas porque la constitución exige pruebas enfocadas para
cambios de comportamiento y el plan define Vitest, Testing Library, MSW y
Playwright. Dentro de cada historia, los tests preceden a la implementación.

**Organización**: Tareas agrupadas por historia de usuario para entregar y
validar incrementos. Las tres historias son P1; la lista de tareas sirve como
MVP y las historias siguientes amplían esa base.

## Formato

- **[P]**: la tarea puede ejecutarse en paralelo con otras tareas marcadas
  `[P]` en su fase, porque modifica archivos distintos y no depende de ellas.
- **[US1]**, **[US2]**, **[US3]**: historia de usuario de la especificación.
- Cada tarea indica la ruta de archivo relativa a la raíz del repositorio.
- Las restricciones de campos se referencian en `data-model.md` para evitar
  mantener reglas duplicadas.

## Phase 1: Setup (Shared Infrastructure)

**Propósito**: Inicializar el proyecto y sus herramientas comunes.

- [X] T001 Crear `sources/front/package.json` y `sources/front/package-lock.json` con scripts `dev`, `build`, `test` y `test:e2e`; agregar `react`, `react-dom`, `vite`, `@vitejs/plugin-react`, `tailwindcss`, `@tailwindcss/vite`, `@fortawesome/fontawesome-svg-core`, `@fortawesome/free-solid-svg-icons`, `@fortawesome/react-fontawesome`, `aws-amplify`, `vitest`, `@testing-library/react`, `@testing-library/jest-dom`, `@testing-library/user-event`, `msw` y `@playwright/test`.
- [X] T002 [P] Configurar `sources/front/vite.config.js`, `sources/front/index.html`, `sources/front/src/main.jsx`, `sources/front/src/App.jsx` y la importación de `sources/front/src/styles/index.css` como entrada de la SPA con React y Tailwind.
- [X] T003 [P] Crear `sources/front/.env.example` comentado con `VITE_API_BASE_URL`, `VITE_COGNITO_USER_POOL_ID`, `VITE_COGNITO_USER_POOL_CLIENT_ID`, `VITE_COGNITO_DOMAIN`, `VITE_COGNITO_REDIRECT_SIGN_IN`, `VITE_COGNITO_REDIRECT_SIGN_OUT` y `VITE_COGNITO_OAUTH_SCOPES`; indicar que no se agregan secretos.
- [X] T004 Configurar `sources/front/vitest.config.js` y `sources/front/src/test/setup.js` para Vitest, React Testing Library y MSW usando las dependencias de T001.
- [X] T005 Configurar `sources/front/playwright.config.js`, `sources/front/vite.e2e.config.js`, `sources/front/e2e/authClientMock.js` y `sources/front/e2e/fixtures.js` para ejecutar pruebas de navegador con Cognito y API simulados solo en el entorno E2E, sin introducir un modo de autenticación simulada en el build de producción.

---

## Phase 2: Foundational (Blocking Prerequisites)

**Propósito**: Preparar autenticación, configuración, tipos y simulación HTTP;
esta fase bloquea las historias.

- [X] T006 Implementar `sources/front/src/config.js` para validar las variables públicas requeridas, rechazar valores faltantes y exponer solo configuración de cliente no secreta.
- [X] T007 Configurar `sources/front/src/auth/cognito.js` con el User Pool, App Client público, Managed Login de Google, scopes OAuth, authorization code con PKCE y almacenamiento Amplify en `sessionStorage`.
- [X] T008 Implementar `sources/front/src/auth/AuthProvider.jsx` con estados de sesión, atributos y acceso al ID token; tipar `Usuario.sub`, `Usuario.name`, `Usuario.email` y `Usuario.idToken` conforme a `data-model.md`.
- [X] T009 [P] Definir JSDoc typedefs en `sources/front/src/features/tasks/taskTypes.js` para `Tarea.id`, `Tarea.title`, `Tarea.description`, `Tarea.completed`, `Tarea.createdAt`, `Página.items` y `Página.nextCursor`, tomando cada campo de `data-model.md`.
- [X] T010 Configurar `sources/front/src/test/msw.js` y `sources/front/src/test/fixtures/tasks.js` con respuestas simuladas que respeten `Tarea.id`, `Tarea.title`, `Tarea.description`, `Tarea.completed`, `Tarea.createdAt`, `Página.items` y `Página.nextCursor` según `data-model.md`.

**Checkpoint**: La SPA, la sesión Cognito, los tipos JSDoc y las herramientas
de prueba están listas antes de iniciar las historias.

---

## Phase 3: User Story 1 - Consultar mis tareas y su estado (Priority: P1) 🎯 MVP

**Meta**: Iniciar sesión y consultar las tareas propias con estados correctos,
paginación y distinción entre carga, vacío y error.

**Prueba independiente**: Iniciar sesión con cuentas de prueba con tareas,
sin tareas y con errores simulados; comprobar datos, cursores, reintento y
aislamiento por sesión.

### Tests for User Story 1

- [X] T011 [P] [US1] Crear `sources/front/src/api/__tests__/taskAdapter.test.js` para verificar el ID token de `Usuario.idToken`, operaciones y errores según `contracts/api-usage.md`.
- [X] T012 [P] [US1] Crear `sources/front/src/features/tasks/__tests__/TaskPage.test.jsx` para verificar carga inicial, estado vacío, error/reintento, contenido, páginas adicionales, error de paginación, cursores sin duplicados y ausencia de cargas simultáneas con MSW.
- [X] T013 [P] [US1] Crear `sources/front/src/auth/__tests__/AuthViews.test.jsx` para verificar inicio con Google, nombre/correo de sesión, reautenticación ante 401 y limpieza de datos al cerrar sesión o cambiar de cuenta.

### Implementation for User Story 1

- [X] T014 [P] [US1] Crear `sources/front/src/auth/SignInPage.jsx` con la acción de inicio de sesión Google y estados accesibles de inicio/error.
- [X] T015 [P] [US1] Crear `sources/front/src/auth/UserHeader.jsx` para mostrar `Usuario.name` y `Usuario.email` de `data-model.md` y ofrecer cierre de sesión.
- [X] T016 [US1] Implementar `sources/front/src/api/taskAdapter.js` para las operaciones de `contracts/api-usage.md`, adjuntando `Usuario.idToken` de `data-model.md`, usando `Tarea.id` de `data-model.md` generado por el servicio y sin enviar `sub`, `X-User-Id` ni campos generados al crear.
- [X] T017 [US1] Implementar `sources/front/src/features/tasks/useTasks.js` para carga inicial, estados de lista y cursor, conservando `Página.items` y transmitiendo `Página.nextCursor` sin modificar, según `data-model.md`.
- [X] T018 [P] [US1] Crear `sources/front/src/features/tasks/formatTaskDate.js` para presentar `Tarea.createdAt` de `data-model.md` en la zona horaria local como fecha `dd-mmm-yy` y hora `hh:mm` en español.
- [X] T019 [P] [US1] Crear `sources/front/src/features/tasks/components/TaskListState.jsx` para presentar los estados de carga, vacío y error definidos en `data-model.md`, con reintento cuando corresponda.
- [X] T020 [US1] Crear `sources/front/src/features/tasks/components/TaskItem.jsx` para mostrar `Tarea.id`, `Tarea.title`, `Tarea.description`, `Tarea.completed` y `Tarea.createdAt` de `data-model.md`, usando el formato de T018 y tachando tareas completadas.
- [X] T021 [US1] Crear `sources/front/src/features/tasks/components/TaskList.jsx` para renderizar páginas, observar el centinela con `IntersectionObserver` y `rootMargin` positivo, pedir más solo con `Página.nextCursor`, evitar solicitudes simultáneas por cursor, limpiar el observer y ofrecer «Cargar más» y reintento.
- [X] T022 [US1] Integrar `sources/front/src/features/tasks/TaskPage.jsx` y `sources/front/src/App.jsx` con `AuthProvider`, `SignInPage`, `UserHeader`, `TaskList` y `TaskListState`; confirmar que una cuenta solo recibe su propia vista.

**Checkpoint**: La persona puede autenticarse, ver sus tareas paginadas y
distinguir correctamente carga, vacío y error.

---

## Phase 4: User Story 2 - Administrar mis tareas (Priority: P1)

**Meta**: Crear, completar/descompletar y eliminar tareas con confirmación y
errores visibles.

**Prueba independiente**: Con una sesión y una lista servida por MSW, crear
una tarea, cambiar su estado, cancelar y confirmar una eliminación, y
comprobar la respuesta visible tanto en éxito como en error.

### Tests for User Story 2

- [X] T023 [P] [US2] Crear `sources/front/src/features/tasks/components/__tests__/TaskForm.test.jsx` para verificar título vacío/solo espacios, límites de `Tarea.title` y `Tarea.description` según `data-model.md`, creación válida y `Tarea.completed` inicial según `data-model.md`; comprobar que id y fecha se generan en el servicio.
- [X] T024 [P] [US2] Crear `sources/front/src/features/tasks/__tests__/taskMutations.test.jsx` para verificar progreso, evitar envíos duplicados, errores de acción, toggle de `Tarea.completed` y eliminación con confirmación.

### Implementation for User Story 2

- [X] T025 [P] [US2] Crear `sources/front/src/features/tasks/components/TaskForm.jsx` para crear tareas y validar `Tarea.title` y `Tarea.description` conforme a sus reglas canónicas en `data-model.md`; mantener `Tarea.description` opcional y no enviar `Tarea.id`, `Tarea.createdAt` ni `Tarea.completed` al crear según `data-model.md`.
- [X] T026 [US2] Añadir a `sources/front/src/features/tasks/useTasks.js` acciones de crear, cambiar estado y eliminar; usar `Tarea.id` y `Tarea.completed` según `data-model.md`, actualizar solo tras éxito y volver a cargar la primera página tras crear para respetar orden y cursores.
- [X] T027 [US2] Añadir a `sources/front/src/features/tasks/components/TaskItem.jsx` controles para completar/descompletar y eliminar la tarea por `Tarea.id`, sincronizando el tachado con `Tarea.completed` según `data-model.md`.
- [X] T028 [P] [US2] Crear `sources/front/src/features/tasks/components/DeleteConfirmation.jsx` con acciones explícitas de confirmar y cancelar; cancelar no debe eliminar la tarea.
- [X] T029 [US2] Integrar `TaskForm`, `DeleteConfirmation` y estados de mutación en `sources/front/src/features/tasks/TaskPage.jsx`; mostrar errores sin éxito falso y pasar al estado vacío cuando se elimina la última tarea.

**Checkpoint**: Se pueden crear, completar/descompletar y eliminar tareas;
las acciones repetidas se bloquean mientras están pendientes y los errores
no desincronizan la lista.

---

## Phase 5: User Story 3 - Usar la lista desde el móvil (Priority: P1)

**Meta**: Completar los flujos principales desde móvil y escritorio con
transiciones suaves, controles accesibles y movimiento reducido.

**Prueba independiente**: Ejecutar los flujos de historias 1 y 2 a 320 px y
en escritorio; revisar área de interacción, desplazamiento horizontal y
preferencia de movimiento reducido.

### Tests for User Story 3

- [X] T030 [US3] Crear `sources/front/e2e/responsive.spec.js` con `sources/front/e2e/fixtures.js` para probar flujos de lista y acciones a 320 px y escritorio, ausencia de scroll horizontal, controles de 44 × 44 px, foco visible, anuncios accesibles, transiciones de estado/acciones y movimiento reducido.

### Implementation for User Story 3

- [X] T031 [US3] Implementar en `sources/front/src/styles/index.css` estilos globales Tailwind, transiciones de 150–250 ms, foco visible y reglas `prefers-reduced-motion`.
- [X] T032 [P] [US3] Adaptar `sources/front/src/features/tasks/TaskPage.jsx` y `sources/front/src/features/tasks/components/TaskList.jsx` para anchos móviles sin overflow, indicadores de carga legibles y centinela/botón accesibles.
- [X] T033 [P] [US3] Adaptar `sources/front/src/features/tasks/components/TaskItem.jsx` para envolver identificador y descripción largos y mantener acciones táctiles de 44 × 44 px.
- [X] T034 [P] [US3] Adaptar `sources/front/src/features/tasks/components/TaskForm.jsx` para uso móvil, foco visible, errores asociados a campos y controles de 44 × 44 px.
- [X] T035 [P] [US3] Adaptar `sources/front/src/features/tasks/components/DeleteConfirmation.jsx` para diálogo usable en pantalla estrecha, foco visible y controles táctiles de 44 × 44 px.
- [X] T036 [P] [US3] Adaptar `sources/front/src/auth/UserHeader.jsx` y `sources/front/src/features/tasks/components/TaskListState.jsx` para tamaños móviles y anuncios accesibles de estados.

**Checkpoint**: Todos los flujos de aceptación se pueden completar en móvil
y escritorio; las transiciones respetan movimiento reducido.

---

## Phase 6: Polish & Cross-Cutting Concerns

**Propósito**: Documentar configuración y comprobar el conjunto completo de
la funcionalidad.

- [X] T037 [P] Actualizar `README.md` con variables de `sources/front/.env.example`, inicio local, comandos de prueba/build y publicación de `dist/` en S3 privado detrás de CloudFront.
- [X] T038 Ejecutar en `sources/front` `npm test`, `npm run test:e2e` y `npm run build`; corregir fallos relacionados con esta funcionalidad y comprobar `sources/front/specs/001-responsive-task-manager/quickstart.md`.

---

## Dependencies & Execution Order

### Dependencias de fase

- **Setup (Phase 1)**: empieza sin prerrequisitos; T004 y T005 requieren las dependencias de T001.
- **Foundational (Phase 2)**: requiere Setup y bloquea todas las historias.
- **User Story 1 (Phase 3)**: requiere Foundational; es la primera entrega utilizable y el MVP.
- **User Story 2 (Phase 4)**: requiere US1 porque las acciones se integran en la lista y sus tareas visibles.
- **User Story 3 (Phase 5)**: requiere US1 y US2 porque adapta y valida todos sus flujos y componentes.
- **Polish (Phase 6)**: requiere las historias que se desean entregar.

### Dependencias entre tareas de configuración y base

- T001 desbloquea T004 y T005; T002 y T003 modifican archivos distintos y
  pueden ejecutarse en paralelo con T001.
- T006 depende de T003; T007 depende de T006; T008 depende de T007.
- T009 puede ejecutarse en paralelo con T006–T008.
- T010 requiere T004 y T009.

### Dependencias dentro de las historias

- **US1**: T011–T013 se escriben primero y pueden ejecutarse en paralelo.
  Después, T014–T016 y T018–T019 pueden avanzar en paralelo; T017 requiere
  T016; T020 requiere T018; T021 requiere T017, T019 y T020; T022 integra
  T014, T015 y T021.
- **US2**: T023 y T024 se escriben primero y pueden ejecutarse en paralelo.
  Después, T025, T026 y T028 pueden avanzar en paralelo; T027 requiere T026;
  T029 integra T025–T028.
- **US3**: T030 se ejecuta primero. T031 establece estilos base y después
  T032–T036 pueden ejecutarse en paralelo por modificar componentes distintos.
- **Polish**: T037 puede ejecutarse en paralelo con la preparación de T038;
  T038 es el gate final.

### Oportunidades de paralelismo

- Setup: T002 y T003 son independientes de T001; después de T001, T004 y T005
  configuran runners distintos.
- Foundational: T009 puede implementarse sin esperar la configuración OAuth.
- US1: T011, T012 y T013 cubren archivos de prueba distintos. Tras las
  pruebas, T014, T015, T016, T018 y T019 también son archivos independientes.
- US2: T023 y T024 son tests distintos; luego T025, T026 y T028 se pueden
  implementar en paralelo hasta integrar en T029.
- US3: tras T031, los cambios móviles T032–T036 se pueden repartir entre
  componentes diferentes.
- No se recomienda paralelizar historias: US2 integra la lista de US1 y US3
  valida componentes de ambas historias.

## Parallel Example: User Story 1

```text
Después de completar Foundational:
T011: prueba del Adapter en src/api/__tests__/taskAdapter.test.js
T012: pruebas de lista en src/features/tasks/__tests__/TaskPage.test.jsx
T013: pruebas de sesión en src/auth/__tests__/AuthViews.test.jsx

Después de completar esas pruebas:
T014: SignInPage.jsx
T015: UserHeader.jsx
T016: taskAdapter.js
T018: formatTaskDate.js
T019: TaskListState.jsx
```

## Parallel Example: User Story 2

```text
Después de completar US1:
T023: pruebas del formulario en TaskForm.test.jsx
T024: pruebas de mutaciones en taskMutations.test.jsx

Después de completar esas pruebas:
T025: TaskForm.jsx
T026: acciones de tareas en useTasks.js
T028: DeleteConfirmation.jsx
```

## Parallel Example: User Story 3

```text
Después de completar US1 y US2 y T031:
T032: TaskPage.jsx y TaskList.jsx
T033: TaskItem.jsx
T034: TaskForm.jsx
T035: DeleteConfirmation.jsx
T036: UserHeader.jsx y TaskListState.jsx
```

## Implementation Strategy

### MVP primero (solo User Story 1)

1. Completar Setup y Foundational.
2. Escribir T011–T013 y confirmar que fallan donde aún falta la interfaz.
3. Implementar US1 y ejecutar `npm test`.
4. Validar de manera independiente inicio de sesión, lista, paginación,
   carga/vacío/error y aislamiento de usuario.
5. Detenerse en el checkpoint de US1 si se necesita una primera demostración.

### Entrega incremental

1. Setup + Foundational → base de build, sesión y contratos.
2. US1 → consultar tareas; validar MVP.
3. US2 → crear/completar/descompletar/eliminar y validar mutaciones.
4. US3 → adaptar y validar móvil, transiciones y accesibilidad.
5. Polish → actualizar README y ejecutar suite, Playwright y build.

## Notas

- Cada tarea conserva checkbox, ID secuencial y ruta concreta; las historias
  usan `[US1]`, `[US2]` o `[US3]`.
- Las tareas con `[P]` solo comparten fase con tareas en archivos distintos y
  sin dependencia mutua.
- Las pruebas de cada historia preceden a su implementación.
- Las restricciones canónicas se consultan en `data-model.md`; no se
  redefinen de forma divergente en la lista de tareas.
- El despliegue de recursos Cognito, el proveedor Google, S3 y CloudFront está
  fuera de alcance; T037 documenta la publicación en recursos existentes.
