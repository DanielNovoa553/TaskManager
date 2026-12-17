# Feature Specification: Task Manager adaptable

**Feature Branch**: `001-responsive-task-manager`

**Created**: 2026-12-16

**Status**: Draft

**Input**: User description: "El Task Manager de AGENTS.md, con estados de carga, vacío y error, transiciones suaves y diseño para móvil."

## User Scenarios & Testing *(mandatory)*

### Historia 1 - Consultar mis tareas y su estado (Prioridad: P1)

Como usuario que inició sesión, quiero ver mis tareas y saber qué está
ocurriendo mientras se cargan, para distinguir claramente una lista vacía de
un problema al obtener mis datos.

**Por qué tiene esta prioridad**: Consultar las tareas propias es la función
principal y establece el contexto para el resto de las acciones.

**Prueba independiente**: Iniciar sesión con una cuenta que tenga tareas, una
sin tareas y otra con una petición fallida; comprobar que cada caso muestra
su estado correcto y que cada cuenta solo ve sus propias tareas.

**Escenarios de aceptación**:

1. **Dado** un usuario sin sesión iniciada, **cuando** elige iniciar sesión
   con Google y la autenticación termina correctamente, **entonces** accede a
   sus tareas y ve su nombre y correo.
2. **Dado** un usuario autenticado, **cuando** abre la lista, **entonces**
   ve un indicador de carga hasta que llegan los datos y después ve sus tareas
   o el estado vacío; la pantalla no presenta brevemente un estado vacío
   mientras la petición sigue pendiente.
3. **Dado** que sus tareas se cargaron correctamente y no hay ninguna,
   **cuando** termina la carga, **entonces** ve un mensaje que explica que
   todavía no tiene tareas y una acción para crear la primera.
4. **Dado** que falla la carga inicial, **cuando** recibe el resultado,
   **entonces** ve un mensaje comprensible y una acción para volver a intentar,
   en lugar de un estado vacío.
5. **Dado** una tarea cargada, **cuando** la consulta, **entonces** ve su
   identificador, título, descripción, fecha `dd-mmm-yy` y hora `hh:mm`.
6. **Dado** que una página adicional está cargando, **cuando** llega al final
   de la lista, **entonces** ve el indicador junto a las tareas ya cargadas y
   estas permanecen visibles.
7. **Dado** que falla la carga de una página adicional, **cuando** se muestra
   el error, **entonces** las tareas existentes permanecen disponibles y el
   usuario puede volver a intentar cargar más.
8. **Dado** una tarea completada, **cuando** aparece en la lista, **entonces**
   su título se muestra tachado y se distingue de una tarea pendiente.
9. **Dado** que la sesión ya no es válida, **cuando** el usuario intenta
   consultar sus tareas, **entonces** se le indica que debe iniciar sesión de
   nuevo sin mostrar datos de otra cuenta.
10. **Dado** que el usuario llega al final mientras se carga una página,
    **cuando** vuelve a solicitarse la lista, **entonces** no se inicia una
    carga simultánea de esa misma página.

---

### Historia 2 - Administrar mis tareas (Prioridad: P1)

Como usuario autenticado, quiero crear tareas, cambiar su estado y eliminarlas,
para mantener mi lista al día.

**Por qué tiene esta prioridad**: Las acciones de gestión aportan el valor
principal una vez que el usuario puede consultar su lista.

**Prueba independiente**: Crear una tarea, cambiarla entre pendiente y
completada, y eliminarla; comprobar también los mensajes y la recuperación
cuando una acción falla.

**Escenarios de aceptación**:

1. **Dado** el formulario de creación, **cuando** envío un título válido y una
   descripción opcional, **entonces** aparece la nueva tarea con su
   identificador y fecha de creación generados por el sistema.
2. **Dado** un título vacío, compuesto solo por espacios o mayor de
   120 caracteres, **cuando** intento
   crear la tarea, **entonces** recibo una indicación clara y no se crea.
3. **Dado** una descripción mayor de 1000 caracteres, **cuando** intento
   crear la tarea, **entonces** recibo una indicación clara y no se crea.
4. **Dado** una tarea pendiente, **cuando** la marco como completada,
   **entonces** su estado cambia y su título se muestra tachado.
5. **Dado** una tarea completada, **cuando** la vuelvo a marcar como
   pendiente, **entonces** deja de mostrarse tachada.
6. **Dado** que confirmo la eliminación de una tarea, **cuando** la acción
   termina correctamente, **entonces** deja de aparecer en mi lista; si era
   la última, se muestra el estado vacío.
7. **Dado** que falla una creación, cambio de estado o eliminación, **cuando**
   recibo el error, **entonces** veo un mensaje comprensible y la lista no
   presenta falsamente la acción como completada.
8. **Dado** que envío una acción que modifica una tarea, **cuando** está en
   curso, **entonces** veo qué acción está procesándose y no puedo enviarla
   repetidamente.
9. **Dado** el diálogo de confirmación de eliminación, **cuando** cancelo,
   **entonces** la tarea permanece en mi lista.

---

### Historia 3 - Usar la lista desde el móvil (Prioridad: P1)

Como usuario desde un teléfono, quiero consultar y gestionar mis tareas sin
desplazamiento horizontal ni controles difíciles de pulsar, para completar
las mismas acciones que en una pantalla grande.

**Por qué tiene esta prioridad**: El diseño móvil y las transiciones claras
son requisitos explícitos y deben estar presentes en los flujos principales,
no añadirse como una mejora posterior.

**Prueba independiente**: Usar la lista y completar los flujos de las
historias anteriores en una ventana estrecha y en una pantalla amplia;
comprobar legibilidad, controles y transiciones.

**Escenarios de aceptación**:

1. **Dado** un dispositivo con una ventana de 320 píxeles de ancho,
   **cuando** consulto tareas y uso sus acciones, **entonces** el contenido
   cabe en pantalla y los controles se pueden accionar sin desplazamiento
   horizontal.
2. **Dado** que cambia el estado de carga, vacío, error o contenido,
   **cuando** aparece el nuevo estado, **entonces** la transición es suave y
   el contenido no salta ni queda superpuesto; agregar, completar o eliminar
   una tarea también produce una transición clara.
3. **Dado** que el dispositivo solicita movimiento reducido, **cuando** se
   producen transiciones, **entonces** se reducen o eliminan los efectos de
   movimiento.
4. **Dado** que uso un control principal en una pantalla móvil, **cuando**
   intento pulsarlo, **entonces** su área de interacción mide al menos
   44 por 44 píxeles.

### Edge Cases

- La respuesta de la primera carga contiene cero tareas; esto se trata como
  vacío solo después de confirmar que la carga fue exitosa.
- La carga inicial o de una página posterior tarda, falla o se interrumpe.
- El usuario llega al final mientras ya hay otra página en curso; no se
  inicia más de una carga simultánea de la misma página.
- La última página no tiene cursor siguiente; no se solicitan más páginas.
- El usuario elimina la última tarea visible o elimina la última tarea de su
  cuenta.
- Una acción de creación o cambio se envía varias veces durante una respuesta
  lenta; no se crean tareas duplicadas ni se aplican cambios duplicados.
- Una tarea tiene título largo, descripción vacía o descripción larga dentro
  del límite permitido; la información no desborda el diseño móvil.
- La sesión expira entre la apertura de la lista y una acción; no se muestra
  la acción como exitosa y se solicita autenticarse de nuevo.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: La aplicación DEBE requerir que el usuario inicie sesión con
  Google antes de mostrar o modificar tareas.
- **FR-002**: La aplicación DEBE mostrar el nombre y el correo de la cuenta
  autenticada y permitir cerrar sesión.
- **FR-003**: La aplicación DEBE mostrar únicamente las tareas de la cuenta
  autenticada.
- **FR-004**: Cada tarea DEBE mostrar el identificador generado por el
  sistema, título, descripción, fecha en formato `dd-mmm-yy` y hora en
  formato `hh:mm`.
- **FR-005**: La aplicación DEBE mostrar un estado de carga distinguible
  mientras espera los datos iniciales, solicita páginas adicionales o procesa
  una acción que modifica una tarea.
- **FR-006**: La aplicación DEBE mostrar el estado vacío únicamente después
  de una carga exitosa que no contenga tareas, e incluir una acción para crear
  la primera tarea.
- **FR-007**: La aplicación DEBE distinguir los errores de carga y de acciones
  del estado vacío, mostrar mensajes comprensibles y ofrecer reintento cuando
  la operación se pueda repetir.
- **FR-008**: Si falla una página adicional, la aplicación DEBE conservar las
  tareas que ya se muestran y permitir reintentar sin duplicarlas.
- **FR-009**: La lista DEBE cargar más tareas al avanzar hacia el final y
  dejar de solicitar páginas cuando no existan más resultados.
- **FR-010**: El usuario DEBE poder crear tareas con título obligatorio de
  1 a 120 caracteres y descripción opcional de hasta 1000 caracteres.
- **FR-011**: Al crear una tarea, el sistema DEBE generar su identificador y
  fecha de creación; la tarea nueva DEBE comenzar como pendiente.
- **FR-012**: El usuario DEBE poder marcar una tarea como completada o
  pendiente; las tareas completadas DEBEN mostrarse tachadas.
- **FR-013**: El usuario DEBE poder eliminar una tarea y confirmar la acción
  antes de eliminarla definitivamente.
- **FR-014**: Si una acción falla, la aplicación DEBE mostrar el fallo y
  conservar una representación coherente con el resultado confirmado, sin
  presentar la acción como exitosa.
- **FR-015**: La interfaz DEBE adaptarse a pantallas móviles y amplias; en
  320 píxeles de ancho debe poderse consultar y gestionar tareas sin
  desplazamiento horizontal de la página.
- **FR-016**: Los estados de carga, vacío, error y contenido DEBEN cambiar
  mediante transiciones visuales suaves; agregar, completar y eliminar una
  tarea también DEBE producir una transición clara, sin saltos ni
  superposiciones. Los efectos de movimiento DEBEN respetar la preferencia de
  movimiento reducido del dispositivo.
- **FR-017**: En móvil, los controles principales DEBEN tener un área de
  interacción de al menos 44 por 44 píxeles.
- **FR-018**: Durante una petición en curso, la aplicación DEBE prevenir
  envíos repetidos de la misma acción, mostrar cuál acción está procesándose y
  evitar cargas simultáneas de la misma página.

### Key Entities *(include if data involved)*

- **Usuario**: persona autenticada, identificada por su sesión, con nombre y
  correo visibles en el encabezado; solo puede consultar y gestionar sus
  propias tareas.
- **Tarea**: elemento perteneciente a un usuario, con identificador generado,
  título, descripción opcional, estado pendiente o completado y fecha de
  creación.
- **Estado de la lista**: condición visible de la consulta de tareas: carga,
  contenido, vacío o error; una carga posterior puede coexistir con contenido
  ya disponible.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: En todas las pruebas de carga, el resultado visible corresponde
  al estado real: pendiente mientras carga, vacío solo tras una respuesta
  exitosa sin tareas y error cuando la consulta falla; no hay falsos estados
  vacíos durante la carga.
- **SC-002**: El 100 % de las tareas cargadas en una lista de prueba de
  45 elementos puede alcanzarse mediante scroll, sin duplicados ni omisiones,
  y no se solicitan páginas después de la última.
- **SC-003**: En el 100 % de los casos de aceptación, crear, completar,
  descompletar y eliminar producen el resultado esperado o un error visible
  sin presentar falsamente éxito.
- **SC-004**: En una ventana de 320 píxeles de ancho, todos los flujos
  principales se pueden completar sin desplazamiento horizontal de la página
  y los controles principales cumplen el área mínima definida.
- **SC-005**: Las transiciones de estado y de tareas duran entre 150 y
  250 milisegundos cuando no se solicita movimiento reducido; con esa
  preferencia, los efectos de movimiento se eliminan o reducen.
- **SC-006**: Al menos 9 de cada 10 participantes de una prueba de uso pueden
  identificar si la lista está cargando, vacía o en error y completar una
  tarea de creación o cambio de estado sin ayuda.

## Assumptions

- El usuario cuenta con una conexión de red y una cuenta de Google habilitada
  para iniciar sesión.
- Se reutiliza el proceso de inicio y cierre de sesión existente del proyecto;
  esta funcionalidad no define la administración de cuentas.
- Las tareas se presentan en páginas sucesivas de hasta 20 elementos, de más
  recientes a más antiguas, y el servicio indica cuándo no quedan más.
- El usuario confirma la eliminación antes de que la tarea se elimine
  definitivamente.
- La abreviatura del mes mostrada en la fecha está en español; la hora usa
  formato de 24 horas.
- El contenido debe adaptarse desde 320 píxeles de ancho; no se exige una
  experiencia sin conexión.
- Los errores incluyen reintento para lecturas y permiten volver a intentar
  acciones fallidas sin duplicar operaciones.
