import { test as base, expect } from '@playwright/test';

/**
 * Crea una tarea válida y determinista para el servidor HTTP simulado.
 * @param {number} index Sufijo único de la tarea.
 * @param {Partial<object>} overrides Campos que reemplazan valores de ejemplo.
 * @returns {object} Tarea del contrato OpenAPI.
 * @throws {TypeError} Si index no es un entero positivo.
 */
function createE2ETask(index, overrides = {}) {
  if (!Number.isInteger(index) || index < 1) throw new TypeError('index debe ser un entero positivo.');
  const suffix = String(index).padStart(12, '0');
  return {
    id: `0190f5c2-0000-7000-8000-${suffix}`,
    title: `Tarea E2E ${index}`,
    description: `Descripción de prueba para la tarea ${index}.`,
    completed: index % 4 === 0,
    createdAt: new Date(Date.UTC(2026, 11, 16, 12, 0) - index * 60_000).toISOString(),
    ...overrides,
  };
}

/**
 * Genera los datos paginados del API falso.
 * @param {number} count Cantidad de tareas iniciales.
 * @returns {object[]} Tareas ordenadas de más reciente a más antigua.
 * @throws {RangeError} Si count no es un entero no negativo.
 */
function createE2ETasks(count = 45) {
  if (!Number.isInteger(count) || count < 0) throw new RangeError('count debe ser un entero no negativo.');
  return Array.from({ length: count }, (_, index) => createE2ETask(index + 1));
}

/**
 * Completa una ruta Playwright con el formato JSON de la API.
 * @param {import('@playwright/test').Route} route Ruta interceptada.
 * @param {number} status Código HTTP.
 * @param {unknown} body Cuerpo JSON.
 * @returns {Promise<void>} Envía la respuesta al navegador.
 * @throws {Error} Si Playwright no consigue completar la ruta.
 */
async function fulfillJson(route, status, body) {
  await route.fulfill({
    status,
    contentType: 'application/json',
    body: JSON.stringify(body),
  });
}

/**
 * Simula las operaciones REST de tareas y permite inyectar errores de páginas.
 * @param {import('@playwright/test').Route} route Petición del Adapter.
 * @param {object} state Estado aislado de esta prueba.
 * @returns {Promise<void>} Responde según el método y la ruta.
 * @throws {Error} Si la petición no tiene un cuerpo JSON válido.
 */
async function routeTaskApi(route, state) {
  const request = route.request();
  const url = new URL(request.url());
  if (url.pathname !== '/api/tasks' && !url.pathname.startsWith('/api/tasks/')) {
    await route.fallback();
    return;
  }

  if (request.method() === 'GET' && url.pathname === '/api/tasks') {
    const cursor = url.searchParams.get('cursor');
    state.listRequests.push(cursor);
    if (state.failNextCursor !== null && state.failNextCursor === cursor) {
      state.failNextCursor = null;
      await fulfillJson(route, 500, {
        code: 'INTERNAL_ERROR',
        message: 'Ocurrió un error interno inesperado.',
      });
      return;
    }

    const limit = Number(url.searchParams.get('limit') || 20);
    const start = cursor === null ? 0 : Number(cursor.replace('cursor-', ''));
    const items = state.tasks.slice(start, start + limit);
    const nextStart = start + limit;
    await fulfillJson(route, 200, {
      items,
      nextCursor: nextStart < state.tasks.length ? `cursor-${nextStart}` : null,
    });
    return;
  }

  if (request.method() === 'POST' && url.pathname === '/api/tasks') {
    const input = request.postDataJSON();
    const task = createE2ETask(state.nextId, {
      title: input.title,
      description: input.description || '',
      completed: false,
    });
    state.nextId += 1;
    state.tasks.unshift(task);
    await fulfillJson(route, 201, task);
    return;
  }

  const id = decodeURIComponent(url.pathname.split('/').pop());
  const index = state.tasks.findIndex((task) => task.id === id);
  if (index < 0) {
    await fulfillJson(route, 404, { code: 'NOT_FOUND', message: 'La tarea solicitada no existe.' });
    return;
  }

  if (request.method() === 'PATCH') {
    const changes = request.postDataJSON();
    state.tasks[index] = { ...state.tasks[index], ...changes };
    await fulfillJson(route, 200, state.tasks[index]);
    return;
  }
  if (request.method() === 'DELETE') {
    state.tasks.splice(index, 1);
    await route.fulfill({ status: 204 });
    return;
  }
  await fulfillJson(route, 405, { code: 'VALIDATION_ERROR', message: 'Método no permitido.' });
}

/**
 * Registra el API falso como fixture aislado por página de Playwright.
 * @param {{page: import('@playwright/test').Page}} fixtures Fixtures base.
 * @param {(state: object) => Promise<void>} use Callback de Playwright.
 * @returns {Promise<void>} Entrega el estado de API a la prueba.
 * @throws {Error} Si no se puede instalar la intercepción HTTP.
 */
async function taskApiFixture({ page }, use) {
  const state = {
    tasks: createE2ETasks(),
    nextId: 46,
    listRequests: [],
    failNextCursor: null,
  };

  /**
   * Enruta las peticiones de API al estado de esta prueba.
   * @param {import('@playwright/test').Route} route Petición interceptada.
   * @returns {Promise<void>} Envía la respuesta simulada.
   * @throws {Error} Si el manejador no puede responder.
   */
  async function handleTaskRoute(route) {
    await routeTaskApi(route, state);
  }

  await page.route('**/api/tasks**', handleTaskRoute);
  await use(state);
}

export const test = base.extend({ taskApi: taskApiFixture });
export { expect };
