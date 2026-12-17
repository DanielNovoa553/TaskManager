import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '../../../auth/AuthProvider.jsx';
import TaskPage from '../TaskPage.jsx';
import { createTask, createTaskPage } from '../../../test/fixtures/tasks.js';

const user = { sub: 'mutation-user', name: 'Persona', email: 'persona@example.test' };
const authClient = {
  getCurrentUser: vi.fn(async () => user),
  getIdToken: vi.fn(async () => 'token'),
  signInWithGoogle: vi.fn(async () => {}),
  signOut: vi.fn(async () => {}),
  listenToAuth: vi.fn(() => () => {}),
};

/**
 * Renderiza la página con un Adapter de tareas controlado por el test.
 * @param {object} adapter Operaciones de API simuladas.
 * @returns {import('@testing-library/react').RenderResult} Resultado de render.
 * @throws {Error} Si la vista no puede montarse.
 */
function renderTaskPage(adapter) {
  return render(
    <AuthProvider authClient={authClient}>
      <TaskPage user={user} adapter={adapter} />
    </AuthProvider>,
  );
}

/**
 * Crea una promesa controlable para observar una acción pendiente.
 * @returns {{promise: Promise<unknown>, resolve: Function, reject: Function}} Promesa y controles.
 * @throws {void} No lanza errores.
 */
function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

describe('mutaciones de tareas', () => {
  it('bloquea un toggle repetido y aplica el estado solo tras confirmación', async () => {
    const task = createTask(6);
    const update = deferred();
    const adapter = {
      listTasks: vi.fn(async () => createTaskPage([6])),
      createTask: vi.fn(),
      updateTask: vi.fn(() => update.promise),
      deleteTask: vi.fn(),
    };
    renderTaskPage(adapter);

    const toggle = await screen.findByRole('button', { name: 'Completar Tarea 6' });
    fireEvent.click(toggle);
    expect(toggle).toBeDisabled();
    expect(screen.getByRole('heading', { name: task.title }).querySelector('s')).toBeNull();
    expect(adapter.updateTask).toHaveBeenCalledWith(task.id, { completed: true });

    await act(async () => update.resolve({ ...task, completed: true }));
    expect(await screen.findByRole('button', { name: 'Marcar Tarea 6 como pendiente' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: task.title }).querySelector('s')).not.toBeNull();
  });

  it('mantiene el estado anterior y presenta error si falla el toggle', async () => {
    const task = createTask(7);
    const adapter = {
      listTasks: vi.fn(async () => createTaskPage([7])),
      createTask: vi.fn(),
      updateTask: vi.fn(async () => { throw new Error('No se pudo actualizar.'); }),
      deleteTask: vi.fn(),
    };
    renderTaskPage(adapter);

    fireEvent.click(await screen.findByRole('button', { name: 'Completar Tarea 7' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo actualizar.');
    expect(screen.getByRole('heading', { name: task.title }).querySelector('s')).toBeNull();
  });

  it('cancela una eliminación sin cambiar la lista y la confirma explícitamente', async () => {
    const task = createTask(8);
    const adapter = {
      listTasks: vi.fn(async () => createTaskPage([8])),
      createTask: vi.fn(),
      updateTask: vi.fn(),
      deleteTask: vi.fn(async () => undefined),
    };
    renderTaskPage(adapter);

    fireEvent.click(await screen.findByRole('button', { name: 'Eliminar Tarea 8' }));
    const dialog = screen.getByRole('alertdialog');
    fireEvent.click(within(dialog).getByRole('button', { name: /cancelar/i }));
    expect(screen.getByText(task.title)).toBeInTheDocument();
    expect(adapter.deleteTask).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Eliminar Tarea 8' }));
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: /eliminar tarea/i }));
    await waitFor(() => expect(adapter.deleteTask).toHaveBeenCalledWith(task.id));
    expect(await screen.findByText(/todavía no tienes tareas/i)).toBeInTheDocument();
  });
});
