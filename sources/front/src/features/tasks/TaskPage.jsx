import { useMemo, useState } from 'react';
import { createTaskAdapter } from '../../api/taskAdapter.js';
import { getApiBaseUrl } from '../../config.js';
import { useAuth } from '../../auth/AuthProvider.jsx';
import { useTasks } from './useTasks.js';
import TaskList from './components/TaskList.jsx';
import TaskListState from './components/TaskListState.jsx';
import TaskForm from './components/TaskForm.jsx';
import DeleteConfirmation from './components/DeleteConfirmation.jsx';
import UserHeader from '../../auth/UserHeader.jsx';

/**
 * Compone la sesión autenticada con la lista de tareas paginada.
 * @param {{user: object, adapter?: object}} props Usuario autenticado y Adapter opcional para pruebas.
 * @returns {JSX.Element} Vista principal de tareas.
 * @throws {Error} Si la configuración pública o el Adapter son inválidos.
 */
export default function TaskPage({ user, adapter }) {
  const { getIdToken, handleUnauthorized, signOut } = useAuth();
  const [createRequested, setCreateRequested] = useState(false);
  const [taskToDelete, setTaskToDelete] = useState(null);
  const taskAdapter = useMemo(
    () => adapter || createTaskAdapter({ apiBaseUrl: getApiBaseUrl(), getIdToken }),
    [adapter, getIdToken],
  );
  const {
    tasks,
    status,
    error,
    nextCursor,
    paginationStatus,
    paginationError,
    actions,
    loadInitial,
    loadMore,
    createTask,
    toggleTask,
    deleteTask,
  } = useTasks(taskAdapter, { onUnauthorized: handleUnauthorized });
  const visibleStatus = status === 'loaded' && tasks.length === 0 && nextCursor === null ? 'empty' : status;

  /**
   * Crea una tarea y cierra el formulario solo después de confirmar el éxito.
   * @param {{title: string, description?: string}} input Campos editables.
   * @returns {Promise<object | null>} Tarea creada o null si la operación falla.
   * @throws {void} Los errores de API se guardan en el estado de acción.
   */
  async function handleCreate(input) {
    const created = await createTask(input);
    if (created) setCreateRequested(false);
    return created;
  }

  /**
   * Elimina la tarea seleccionada y cierra el diálogo tras el éxito.
   * @returns {Promise<void>} No devuelve valor.
   * @throws {void} Los errores de API permanecen en el diálogo.
   */
  async function handleConfirmDelete() {
    if (!taskToDelete) return;
    const deleted = await deleteTask(taskToDelete);
    if (deleted) setTaskToDelete(null);
  }

  return (
    <main className="app-shell">
      <UserHeader user={user} onSignOut={signOut} />
      <section className="tasks-page" aria-labelledby="tasks-heading">
        <div className="tasks-heading-row">
          <div>
            <p className="eyebrow">Tu espacio personal</p>
            <h1 id="tasks-heading">Mis tareas</h1>
          </div>
          {visibleStatus === 'loaded' && (
            <p className="task-count" aria-live="polite">
              {tasks.length} {tasks.length === 1 ? 'tarea' : 'tareas'}
            </p>
          )}
          {visibleStatus === 'loaded' && (
            <button className="button button-primary add-task-button" type="button" onClick={() => setCreateRequested(true)}>
              Agregar tarea
            </button>
          )}
        </div>
        <TaskListState
          status={visibleStatus}
          error={error}
          onRetry={loadInitial}
          onCreate={() => setCreateRequested(true)}
        />
        {createRequested && (
          <TaskForm
            onSubmit={handleCreate}
            onCancel={() => setCreateRequested(false)}
            actionState={actions.create}
          />
        )}
        {visibleStatus === 'loaded' && (
          <TaskList
            tasks={tasks}
            nextCursor={nextCursor}
            paginationStatus={paginationStatus}
            paginationError={paginationError}
            onLoadMore={loadMore}
            onRetryMore={loadMore}
            onToggle={toggleTask}
            onDelete={setTaskToDelete}
            actions={actions}
          />
        )}
      </section>
      <DeleteConfirmation
        task={taskToDelete}
        onConfirm={handleConfirmDelete}
        onCancel={() => setTaskToDelete(null)}
        actionState={taskToDelete ? actions[taskToDelete.id] : undefined}
      />
    </main>
  );
}
