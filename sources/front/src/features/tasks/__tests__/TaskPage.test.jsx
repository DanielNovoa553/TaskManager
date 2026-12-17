import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { http, HttpResponse } from 'msw';
import { createTaskAdapter } from '../../../api/taskAdapter.js';
import { AuthProvider } from '../../../auth/AuthProvider.jsx';
import TaskPage from '../TaskPage.jsx';
import { createTask, createTaskPage } from '../../../test/fixtures/tasks.js';
import { server } from '../../../test/msw.js';

const testUser = {
  sub: 'test-user',
  name: 'Persona de prueba',
  email: 'persona@example.test',
};

const authClient = {
  getCurrentUser: vi.fn(async () => testUser),
  getIdToken: vi.fn(async () => 'test-id-token'),
  signInWithGoogle: vi.fn(async () => {}),
  signOut: vi.fn(async () => {}),
  listenToAuth: vi.fn(() => () => {}),
};

/**
 * Renderiza la lista con una sesión de prueba y un Adapter inyectado.
 * @param {object} adapter Operaciones de tareas simuladas.
 * @returns {import('@testing-library/react').RenderResult} Resultado de React Testing Library.
 * @throws {Error} Si el componente no se puede renderizar.
 */
function renderTaskPage(adapter) {
  return render(
    <AuthProvider authClient={authClient}>
      <TaskPage user={testUser} adapter={adapter} />
    </AuthProvider>,
  );
}

describe('TaskPage', () => {
  it('mantiene el estado de carga hasta que llega la primera página', async () => {
    let resolveList;
    const adapter = {
      listTasks: vi.fn(() => new Promise((resolve) => { resolveList = resolve; })),
      createTask: vi.fn(),
      updateTask: vi.fn(),
      deleteTask: vi.fn(),
    };

    renderTaskPage(adapter);
    expect(screen.getByRole('status')).toBeInTheDocument();

    await act(async () => resolveList(createTaskPage([1])));
    expect(await screen.findByText('Tarea 1')).toBeInTheDocument();
  });

  it('muestra vacío solo tras una respuesta exitosa sin tareas', async () => {
    renderTaskPage({
      listTasks: vi.fn(async () => createTaskPage([])),
      createTask: vi.fn(),
      updateTask: vi.fn(),
      deleteTask: vi.fn(),
    });

    expect(await screen.findByText(/todavía no tienes tareas/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /crear tu primera tarea/i })).toBeInTheDocument();
  });

  it('distingue un error inicial del estado vacío y permite reintentar', async () => {
    const listTasks = vi.fn()
      .mockRejectedValueOnce(new Error('No pudimos conectar con el servidor.'))
      .mockResolvedValueOnce(createTaskPage([2]));
    renderTaskPage({ listTasks, createTask: vi.fn(), updateTask: vi.fn(), deleteTask: vi.fn() });

    expect(await screen.findByRole('alert')).toHaveTextContent('No pudimos conectar con el servidor.');
    fireEvent.click(screen.getByRole('button', { name: /reintentar/i }));
    expect(await screen.findByText('Tarea 2')).toBeInTheDocument();
  });

  it('conserva tareas previas al paginar y no duplica IDs repetidos', async () => {
    const listTasks = vi.fn()
      .mockResolvedValueOnce(createTaskPage([1], 'opaque-next'))
      .mockResolvedValueOnce({ items: [createTask(1), createTask(2)], nextCursor: null });
    renderTaskPage({ listTasks, createTask: vi.fn(), updateTask: vi.fn(), deleteTask: vi.fn() });

    expect(await screen.findByText('Tarea 1')).toBeInTheDocument();
    const loadMore = screen.getByRole('button', { name: /cargar más/i });
    fireEvent.click(loadMore);

    expect(await screen.findByText('Tarea 2')).toBeInTheDocument();
    expect(screen.getAllByRole('listitem').map((item) => item.dataset.taskId))
      .toEqual([createTask(1).id, createTask(2).id]);
    await waitFor(() => expect(listTasks).toHaveBeenLastCalledWith({ cursor: 'opaque-next', limit: 20 }));
  });

  it('mantiene la lista visible y ofrece reintento tras fallar una página adicional', async () => {
    const listTasks = vi.fn()
      .mockResolvedValueOnce(createTaskPage([3], 'cursor-2'))
      .mockRejectedValueOnce(new Error('La página no está disponible.'))
      .mockResolvedValueOnce(createTaskPage([4]));
    const { container } = renderTaskPage({
      listTasks,
      createTask: vi.fn(),
      updateTask: vi.fn(),
      deleteTask: vi.fn(),
    });

    expect(await screen.findByText('Tarea 3')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /cargar más/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent('La página no está disponible.');
    expect(within(container).getByText('Tarea 3')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /reintentar cargar más/i }));
    expect(await screen.findByText('Tarea 4')).toBeInTheDocument();
  });

  it('consume mediante MSW la envoltura GraphQL del gateway', async () => {
    const apiBaseUrl = 'https://gateway.example.test';
    server.use(http.post(`${apiBaseUrl}/graphql`, async ({ request }) => {
      expect(request.headers.get('authorization')).toBe('Bearer id-token-test');
      const body = await request.json();
      expect(body.operationName).toBe('ListTasks');
      expect(body.variables).toEqual({ limit: 20, cursor: null });
      return HttpResponse.json({ data: { tasks: createTaskPage([5]) } });
    }));
    const adapter = createTaskAdapter({
      apiBaseUrl,
      getIdToken: async () => 'id-token-test',
      fetchImpl: fetch,
    });

    renderTaskPage(adapter);
    expect(await screen.findByText('Tarea 5')).toBeInTheDocument();
  });
});
