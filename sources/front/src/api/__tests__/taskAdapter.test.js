import { describe, expect, it, vi } from 'vitest';
import { createTaskAdapter, HttpError, NetworkError, UnauthorizedError } from '../taskAdapter.js';
import { createTask, createTaskPage } from '../../test/fixtures/tasks.js';

/**
 * Crea una respuesta HTTP pequeña para los tests del Adapter.
 * @param {number} status Código HTTP simulado.
 * @param {unknown} body Cuerpo serializado como JSON.
 * @returns {{status: number, ok: boolean, text: () => Promise<string>}} Respuesta simulada.
 * @throws {void} No lanza errores.
 */
function jsonResponse(status, body) {
  return {
    status,
    ok: status >= 200 && status < 300,
    text: async () => (status === 204 ? '' : JSON.stringify(body)),
  };
}

const adapterOptions = {
  apiBaseUrl: 'https://gateway.example.test/api',
  getIdToken: vi.fn(async () => 'id-token-test'),
};

describe('taskAdapter', () => {
  it('envía el ID token por GraphQL y conserva el cursor opaco', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse(200, { data: { tasks: createTaskPage([1], null) } }));
    const adapter = createTaskAdapter({ ...adapterOptions, getIdToken: vi.fn(async () => 'id-token-test'), fetchImpl });

    await expect(adapter.listTasks({ cursor: 'opaque +/token' })).resolves.toEqual(createTaskPage([1]));

    const [url, options] = fetchImpl.mock.calls[0];
    expect(new URL(url).pathname).toBe('/api/graphql');
    expect(options.headers.Authorization).toBe('Bearer id-token-test');
    expect(options.method).toBe('POST');
    expect(JSON.parse(options.body)).toMatchObject({
      operationName: 'ListTasks',
      variables: { limit: 20, cursor: 'opaque +/token' },
    });
  });

  it('no envía campos generados al crear una tarea', async () => {
    const created = createTask(4);
    const fetchImpl = vi.fn(async () => jsonResponse(200, { data: { createTask: created } }));
    const adapter = createTaskAdapter({ ...adapterOptions, fetchImpl });

    await expect(adapter.createTask({ title: 'Comprar pan', description: 'Integral' })).resolves.toEqual(created);

    const [, options] = fetchImpl.mock.calls[0];
    const request = JSON.parse(options.body);
    expect(request.operationName).toBe('CreateTask');
    expect(request.variables.input).toEqual({ title: 'Comprar pan', description: 'Integral' });
    expect(options.headers.Authorization).toBe('Bearer id-token-test');
  });

  it('expone errores 401 sin convertirlos en respuestas exitosas', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse(401, {
      code: 'UNAUTHORIZED',
      message: 'El token expiró.',
    }));
    const adapter = createTaskAdapter({ ...adapterOptions, fetchImpl });

    await expect(adapter.listTasks()).rejects.toBeInstanceOf(UnauthorizedError);
  });

  it('confirma una eliminación mediante el resultado booleano de GraphQL', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse(200, { data: { deleteTask: true } }));
    const adapter = createTaskAdapter({ ...adapterOptions, fetchImpl });

    await expect(adapter.deleteTask(createTask(1).id)).resolves.toBeUndefined();
  });

  it('mapea errores del contrato y fallos de red a errores explícitos', async () => {
    const failedResponse = vi.fn(async () => jsonResponse(400, {
      code: 'VALIDATION_ERROR',
      message: 'El título es obligatorio.',
    }));
    const networkFailure = vi.fn(async () => {
      throw new TypeError('network down');
    });

    await expect(createTaskAdapter({
      ...adapterOptions,
      fetchImpl: failedResponse,
    }).createTask({ title: 'Comprar pan' })).rejects.toBeInstanceOf(HttpError);
    await expect(createTaskAdapter({
      ...adapterOptions,
      fetchImpl: networkFailure,
    }).listTasks()).rejects.toBeInstanceOf(NetworkError);
  });

  it('mapea errores GraphQL aunque el transporte HTTP responda con éxito', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse(200, {
      data: { updateTask: null },
      errors: [{
        message: 'La tarea solicitada no existe.',
        path: ['updateTask'],
        extensions: { code: 'NOT_FOUND' },
      }],
    }));
    const adapter = createTaskAdapter({ ...adapterOptions, fetchImpl });

    await expect(adapter.updateTask(createTask(1).id, { completed: true })).rejects.toMatchObject({
      name: 'HttpError',
      status: 404,
      code: 'NOT_FOUND',
    });
  });
});
