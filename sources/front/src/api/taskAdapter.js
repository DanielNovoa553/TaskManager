// PATTERN: Adapter

const taskFields = new Set(['id', 'title', 'description', 'completed', 'createdAt']);
const taskIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const taskSelection = 'id title description completed createdAt';

/**
 * Error HTTP público producido por el gateway.
 */
export class HttpError extends Error {
  /**
   * Crea un error HTTP normalizado para la interfaz.
   * @param {number} status Código HTTP.
   * @param {string} code Código legible por máquina.
   * @param {string} message Mensaje seguro para la persona usuaria.
   * @returns {void} No devuelve valor.
   * @throws {TypeError} Si status, code o message tienen un tipo inválido.
   */
  constructor(status, code, message) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
    this.code = code;
  }
}

/**
 * Error específico de una sesión Cognito ausente o expirada.
 */
export class UnauthorizedError extends HttpError {
  /**
   * Crea el error de sesión no autorizada.
   * @returns {void} No devuelve valor.
   * @throws {void} No lanza errores.
   */
  constructor() {
    super(401, 'UNAUTHORIZED', 'Tu sesión expiró. Inicia sesión de nuevo.');
    this.name = 'UnauthorizedError';
  }
}

/**
 * Error de transporte que permite ofrecer reintento sin exponer detalles internos.
 */
export class NetworkError extends Error {
  /**
   * Crea un error recuperable de red.
   * @param {Error} cause Error de transporte original.
   * @returns {void} No devuelve valor.
   * @throws {TypeError} Si cause no es Error.
   */
  constructor(cause) {
    super('No pudimos conectar con el servidor. Comprueba tu conexión e inténtalo de nuevo.', { cause });
    this.name = 'NetworkError';
  }
}

/**
 * Error de respuesta que no cumple el contrato OpenAPI.
 */
export class InvalidResponseError extends Error {
  /**
   * Crea un error por una respuesta de servidor inválida.
   * @returns {void} No devuelve valor.
   * @throws {void} No lanza errores.
   */
  constructor() {
    super('El servidor devolvió una respuesta no válida. Inténtalo de nuevo.');
    this.name = 'InvalidResponseError';
  }
}

/**
 * Comprueba que un valor sea un objeto JSON no nulo.
 * @param {unknown} value Valor recibido.
 * @returns {value is Record<string, unknown>} Resultado de la comprobación.
 * @throws {void} No lanza errores.
 */
function isRecord(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Valida la forma pública de una tarea recibida del gateway.
 * @param {unknown} value Cuerpo JSON de tarea.
 * @returns {import('../features/tasks/taskTypes.js').Task} Tarea validada.
 * @throws {InvalidResponseError} Si la respuesta incumple el contrato.
 */
function parseTask(value) {
  if (!isRecord(value) || Object.keys(value).some((field) => !taskFields.has(field))) {
    throw new InvalidResponseError();
  }
  const { id, title, description, completed, createdAt } = value;
  if (
    typeof id !== 'string'
    || !taskIdPattern.test(id)
    || typeof title !== 'string'
    || title.length < 1
    || title.length > 120
    || typeof description !== 'string'
    || description.length > 1000
    || typeof completed !== 'boolean'
    || typeof createdAt !== 'string'
    || !Number.isFinite(Date.parse(createdAt))
  ) {
    throw new InvalidResponseError();
  }
  return { id, title, description, completed, createdAt };
}

/**
 * Valida una página de tareas sin alterar el cursor opaco.
 * @param {unknown} value Cuerpo JSON de página.
 * @returns {import('../features/tasks/taskTypes.js').TaskPage} Página validada.
 * @throws {InvalidResponseError} Si items o nextCursor incumplen el contrato.
 */
function parseTaskPage(value) {
  if (
    !isRecord(value)
    || !Array.isArray(value.items)
    || !(typeof value.nextCursor === 'string' || value.nextCursor === null)
  ) {
    throw new InvalidResponseError();
  }
  return { items: value.items.map(parseTask), nextCursor: value.nextCursor };
}

/**
 * Lee un cuerpo JSON y rechaza respuestas vacías o malformadas.
 * @param {Response} response Respuesta Fetch.
 * @returns {Promise<unknown>} JSON parseado.
 * @throws {InvalidResponseError} Si el cuerpo no contiene JSON válido.
 */
async function readJson(response) {
  const body = await response.text();
  if (!body) throw new InvalidResponseError();
  try {
    return JSON.parse(body);
  } catch {
    throw new InvalidResponseError();
  }
}

/**
 * Convierte una respuesta de error del contrato en un error de interfaz.
 * @param {number} status Código HTTP.
 * @param {unknown} payload JSON devuelto por el gateway.
 * @returns {HttpError} Error seguro y clasificado.
 * @throws {InvalidResponseError} Si el formato del error no es válido.
 */
function createHttpError(status, payload) {
  if (!isRecord(payload) || typeof payload.code !== 'string' || typeof payload.message !== 'string') {
    throw new InvalidResponseError();
  }
  if (status === 401 || payload.code === 'UNAUTHORIZED') return new UnauthorizedError();
  const publicMessages = {
    VALIDATION_ERROR: payload.message,
    NOT_FOUND: 'La tarea ya no existe o no está disponible.',
    INTERNAL_ERROR: 'No pudimos completar la solicitud. Inténtalo de nuevo.',
  };
  return new HttpError(
    status,
    payload.code,
    publicMessages[payload.code] || 'No pudimos completar la solicitud. Inténtalo de nuevo.',
  );
}

/**
 * Convierte el formato de error GraphQL en un error seguro para la interfaz.
 * @param {unknown} value Error de la respuesta GraphQL.
 * @returns {HttpError} Error clasificado por código.
 * @throws {InvalidResponseError} Si el error GraphQL está mal formado.
 */
function createGraphqlError(value) {
  if (!isRecord(value) || typeof value.message !== 'string') throw new InvalidResponseError();
  const extensions = isRecord(value.extensions) ? value.extensions : {};
  const code = typeof extensions.code === 'string'
    ? extensions.code
    : (value.path === undefined ? 'GRAPHQL_VALIDATION_ERROR' : 'INTERNAL_ERROR');
  if (code === 'UNAUTHORIZED') return new UnauthorizedError();
  const statusByCode = {
    VALIDATION_ERROR: 400,
    GRAPHQL_VALIDATION_ERROR: 400,
    NOT_FOUND: 404,
    INTERNAL_ERROR: 500,
  };
  const publicMessages = {
    VALIDATION_ERROR: value.message,
    GRAPHQL_VALIDATION_ERROR: 'La consulta de tareas no es válida.',
    NOT_FOUND: 'La tarea ya no existe o no está disponible.',
    INTERNAL_ERROR: 'No pudimos completar la solicitud. Inténtalo de nuevo.',
  };
  return new HttpError(
    statusByCode[code] || 500,
    code,
    publicMessages[code] || 'No pudimos completar la solicitud. Inténtalo de nuevo.',
  );
}

/**
 * Crea un Adapter GraphQL para las operaciones de tareas del gateway.
 * @param {{apiBaseUrl: string, getIdToken: () => Promise<string>, fetchImpl?: typeof fetch}} options URL base, proveedor de token y transporte inyectable.
 * @returns {{listTasks: Function, createTask: Function, updateTask: Function, deleteTask: Function}} Operaciones GraphQL protegidas.
 * @throws {TypeError} Si faltan dependencias válidas para crear el Adapter.
 */
export function createTaskAdapter({ apiBaseUrl, getIdToken, fetchImpl = globalThis.fetch }) {
  if (typeof apiBaseUrl !== 'string' || typeof getIdToken !== 'function' || typeof fetchImpl !== 'function') {
    throw new TypeError('El Adapter requiere apiBaseUrl, getIdToken y fetchImpl válidos.');
  }
  let baseUrl;
  try {
    baseUrl = new URL(apiBaseUrl);
  } catch {
    throw new TypeError('apiBaseUrl debe ser una URL absoluta.');
  }
  const localHosts = new Set(['localhost', '127.0.0.1', '[::1]']);
  const isLocalHttp = baseUrl.protocol === 'http:' && localHosts.has(baseUrl.hostname);
  if ((baseUrl.protocol !== 'https:' && !isLocalHttp) || baseUrl.username || baseUrl.password) {
    throw new TypeError('apiBaseUrl debe usar HTTPS, excepto en loopback local, y no incluir credenciales.');
  }
  const normalizedBaseUrl = `${baseUrl.origin}${baseUrl.pathname.replace(/\/+$/, '')}`;

  /**
   * Envía una operación GraphQL protegida y comprueba su respuesta.
   * @param {string} operationName Nombre estable de la operación.
   * @param {string} query Documento GraphQL.
   * @param {object} variables Variables GraphQL.
   * @returns {Promise<Record<string, unknown>>} Datos GraphQL validados estructuralmente.
   * @throws {UnauthorizedError|HttpError|NetworkError|InvalidResponseError} Si falla autenticación, transporte, contrato o servidor.
   */
  async function request(operationName, query, variables) {
    const token = await getIdToken();
    if (typeof token !== 'string' || !token.trim()) throw new UnauthorizedError();
    const headers = {
      Accept: 'application/json',
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    };
    const requestOptions = {
      method: 'POST',
      headers,
      body: JSON.stringify({ operationName, query, variables }),
    };

    let response;
    try {
      response = await fetchImpl(`${normalizedBaseUrl}/graphql`, requestOptions);
    } catch (error) {
      throw new NetworkError(error instanceof Error ? error : new Error('Fallo de red.'));
    }

    const payload = await readJson(response);
    if (!response.ok) throw createHttpError(response.status, payload);
    if (!isRecord(payload)) throw new InvalidResponseError();
    if (payload.errors !== undefined) {
      if (!Array.isArray(payload.errors) || payload.errors.length === 0) throw new InvalidResponseError();
      throw createGraphqlError(payload.errors[0]);
    }
    if (!isRecord(payload.data)) throw new InvalidResponseError();
    return payload.data;
  }

  /**
   * Solicita una página de tareas manteniendo intacto el cursor recibido.
   * @param {{limit?: number, cursor?: string | null}} [options] Límite y cursor opcionales.
   * @returns {Promise<import('../features/tasks/taskTypes.js').TaskPage>} Página de tareas.
   * @throws {RangeError|HttpError|NetworkError|InvalidResponseError} Si la consulta o respuesta falla.
   */
  async function listTasks({ limit = 20, cursor } = {}) {
    if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
      throw new RangeError('El límite de tareas debe ser un entero entre 1 y 100.');
    }
    if (cursor !== undefined && cursor !== null && typeof cursor !== 'string') {
      throw new TypeError('El cursor debe ser una cadena opaca o null.');
    }
    const data = await request(
      'ListTasks',
      `query ListTasks($limit: Int!, $cursor: String) {
        tasks(limit: $limit, cursor: $cursor) { items { ${taskSelection} } nextCursor }
      }`,
      { limit, cursor: cursor ?? null },
    );
    return parseTaskPage(data.tasks);
  }

  /**
   * Crea una tarea sin enviar campos generados por el servicio.
   * @param {{title: string, description?: string}} input Datos editables de la tarea.
   * @returns {Promise<import('../features/tasks/taskTypes.js').Task>} Tarea creada por el servicio.
   * @throws {RangeError|HttpError|NetworkError|InvalidResponseError} Si la entrada o creación falla.
   */
  async function createTask(input) {
    if (!isRecord(input) || typeof input.title !== 'string') {
      throw new TypeError('La creación requiere un título de texto.');
    }
    const title = input.title.trim();
    if (!title || title.length > 120) throw new RangeError('El título debe tener entre 1 y 120 caracteres.');
    const inputData = { title };
    if (input.description !== undefined) {
      if (typeof input.description !== 'string' || input.description.length > 1000) {
        throw new RangeError('La descripción no puede superar 1000 caracteres.');
      }
      inputData.description = input.description.trim();
    }
    const data = await request(
      'CreateTask',
      `mutation CreateTask($input: CreateTaskInput!) {
        createTask(input: $input) { ${taskSelection} }
      }`,
      { input: inputData },
    );
    return parseTask(data.createTask);
  }

  /**
   * Cambia el estado completado de una tarea existente.
   * @param {string} id Identificador UUIDv7 generado por el servicio.
   * @param {{completed: boolean}} changes Cambio parcial solicitado.
   * @returns {Promise<import('../features/tasks/taskTypes.js').Task>} Tarea confirmada por el servicio.
   * @throws {TypeError|HttpError|NetworkError|InvalidResponseError} Si los datos o la actualización fallan.
   */
  async function updateTask(id, changes) {
    if (typeof id !== 'string' || !taskIdPattern.test(id)) throw new TypeError('El identificador de tarea no es válido.');
    if (!isRecord(changes) || typeof changes.completed !== 'boolean' || Object.keys(changes).length !== 1) {
      throw new TypeError('La actualización requiere únicamente completed como valor booleano.');
    }
    const data = await request(
      'UpdateTask',
      `mutation UpdateTask($id: ID!, $completed: Boolean!) {
        updateTask(id: $id, completed: $completed) { ${taskSelection} }
      }`,
      { id, completed: changes.completed },
    );
    return parseTask(data.updateTask);
  }

  /**
   * Elimina una tarea tras la confirmación true de GraphQL.
   * @param {string} id Identificador UUIDv7 generado por el servicio.
   * @returns {Promise<void>} No devuelve valor tras la eliminación confirmada.
   * @throws {TypeError|HttpError|NetworkError|InvalidResponseError} Si la eliminación falla.
   */
  async function deleteTask(id) {
    if (typeof id !== 'string' || !taskIdPattern.test(id)) throw new TypeError('El identificador de tarea no es válido.');
    const data = await request(
      'DeleteTask',
      'mutation DeleteTask($id: ID!) { deleteTask(id: $id) }',
      { id },
    );
    if (data.deleteTask !== true) throw new InvalidResponseError();
  }

  return { listTasks, createTask, updateTask, deleteTask };
}
