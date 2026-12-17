import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Convierte un error desconocido a una instancia segura para renderizar.
 * @param {unknown} error Error de operación.
 * @returns {Error} Error utilizable por los componentes.
 * @throws {void} No lanza errores.
 */
function toError(error) {
  return error instanceof Error ? error : new Error('Ocurrió un error inesperado.');
}

/**
 * Indica si una respuesta requiere invalidar la sesión Cognito.
 * @param {unknown} error Error de Adapter.
 * @returns {boolean} Resultado de la clasificación.
 * @throws {void} No lanza errores.
 */
function isUnauthorized(error) {
  return error?.status === 401 || error?.name === 'UnauthorizedError';
}

/**
 * Combina páginas por ID sin alterar el orden descendente recibido.
 * @param {import('./taskTypes.js').Task[]} current Tareas visibles.
 * @param {import('./taskTypes.js').Task[]} incoming Tareas de la página nueva.
 * @returns {import('./taskTypes.js').Task[]} Tareas únicas en orden de llegada.
 * @throws {void} No lanza errores.
 */
function mergeUniqueTasks(current, incoming) {
  const ids = new Set(current.map((task) => task.id));
  const uniqueIncoming = incoming.filter((task) => {
    if (ids.has(task.id)) return false;
    ids.add(task.id);
    return true;
  });
  return [...current, ...uniqueIncoming];
}

/**
 * Gestiona la carga inicial y la paginación por cursor de tareas.
 * @param {{listTasks: Function}} adapter Adapter del contrato de tareas.
 * @param {{onUnauthorized: () => void}} options Acción que invalida la sesión.
 * @returns {object} Estado de lista, errores y acciones de carga.
 * @throws {TypeError} Si el Adapter no proporciona listTasks.
 */
export function useTasks(adapter, { onUnauthorized }) {
  const [tasks, setTasks] = useState([]);
  const [status, setStatus] = useState('initial');
  const [error, setError] = useState(null);
  const [nextCursor, setNextCursor] = useState(null);
  const [paginationStatus, setPaginationStatus] = useState('idle');
  const [paginationError, setPaginationError] = useState(null);
  const [actions, setActions] = useState({});
  const activeCursors = useRef(new Set());
  const completedCursors = useRef(new Set());
  const activeActions = useRef(new Set());
  const mounted = useRef(true);

  const handleError = useCallback((requestError) => {
    if (isUnauthorized(requestError)) {
      onUnauthorized();
      return;
    }
  }, [onUnauthorized]);

  const loadInitial = useCallback(async () => {
    setStatus('loading');
    setError(null);
    setPaginationError(null);
    setPaginationStatus('idle');
    activeCursors.current.clear();
    completedCursors.current.clear();
    try {
      const page = await adapter.listTasks({ limit: 20 });
      if (!mounted.current) return;
      setTasks(page.items);
      setNextCursor(page.nextCursor);
      setStatus(page.items.length === 0 ? 'empty' : 'loaded');
    } catch (requestError) {
      if (!mounted.current) return;
      handleError(requestError);
      setError(toError(requestError));
      setStatus('load-error');
    }
  }, [adapter, handleError]);

  const loadMore = useCallback(async () => {
    const cursor = nextCursor;
    if (
      cursor === null
      || paginationStatus === 'loading'
      || activeCursors.current.has(cursor)
      || completedCursors.current.has(cursor)
    ) return;

    activeCursors.current.add(cursor);
    setPaginationStatus('loading');
    setPaginationError(null);
    try {
      const page = await adapter.listTasks({ cursor, limit: 20 });
      if (!mounted.current) return;
      if (page.nextCursor !== null && (page.nextCursor === cursor || completedCursors.current.has(page.nextCursor))) {
        throw new Error('El servidor devolvió un cursor de paginación repetido.');
      }
      completedCursors.current.add(cursor);
      setTasks((current) => mergeUniqueTasks(current, page.items));
      setNextCursor(page.nextCursor);
      setPaginationStatus('idle');
    } catch (requestError) {
      if (!mounted.current) return;
      handleError(requestError);
      setPaginationError(toError(requestError));
      setPaginationStatus('error');
    } finally {
      activeCursors.current.delete(cursor);
    }
  }, [adapter, handleError, nextCursor, paginationStatus]);

  /**
   * Ejecuta una acción de tarea y conserva el último resultado confirmado.
   * @param {string} key Clave que evita repetir la misma acción.
   * @param {() => Promise<unknown>} operation Operación del Adapter.
   * @returns {Promise<unknown | null>} Resultado exitoso o null al fallar.
   * @throws {void} No propaga fallos porque se exponen en actions.
   */
  const runAction = useCallback(async (key, operation) => {
    if (activeActions.current.has(key)) return null;
    activeActions.current.add(key);
    setActions((current) => ({ ...current, [key]: { status: 'pending', error: null } }));
    try {
      const result = await operation();
      if (mounted.current) setActions((current) => ({ ...current, [key]: { status: 'success', error: null } }));
      return result;
    } catch (actionError) {
      if (!mounted.current) return null;
      handleError(actionError);
      setActions((current) => ({
        ...current,
        [key]: { status: 'error', error: toError(actionError) },
      }));
      return null;
    } finally {
      activeActions.current.delete(key);
    }
  }, [handleError]);

  /**
   * Crea la tarea y vuelve a cargar la primera página tras la confirmación.
   * @param {{title: string, description?: string}} input Campos editables.
   * @returns {Promise<import('./taskTypes.js').Task | null>} Tarea creada o null si falla.
   * @throws {void} No propaga fallos porque se exponen en actions.create.
   */
  const createTask = useCallback(
    (input) => runAction('create', async () => {
      const created = await adapter.createTask(input);
      await loadInitial();
      return created;
    }),
    [adapter, loadInitial, runAction],
  );

  /**
   * Alterna el estado de una tarea solo después de la respuesta exitosa.
   * @param {import('./taskTypes.js').Task} task Tarea que se quiere alternar.
   * @returns {Promise<import('./taskTypes.js').Task | null>} Tarea actualizada o null si falla.
   * @throws {void} No propaga fallos porque se exponen en actions[task.id].
   */
  const toggleTask = useCallback((task) => runAction(task.id, async () => {
    const updated = await adapter.updateTask(task.id, { completed: !task.completed });
    setTasks((current) => current.map((item) => (item.id === updated.id ? updated : item)));
    return updated;
  }), [adapter, runAction]);

  /**
   * Elimina una tarea tras la confirmación del servicio.
   * @param {import('./taskTypes.js').Task} task Tarea que se quiere eliminar.
   * @returns {Promise<boolean | null>} true tras éxito o null si falla.
   * @throws {void} No propaga fallos porque se exponen en actions[task.id].
   */
  const deleteTask = useCallback((task) => runAction(task.id, async () => {
    await adapter.deleteTask(task.id);
    setTasks((current) => current.filter((item) => item.id !== task.id));
    if (tasks.length === 1 && nextCursor !== null) {
      await loadInitial();
    } else if (tasks.length === 1) {
      setNextCursor(null);
      setStatus('empty');
    }
    return true;
  }), [adapter, loadInitial, nextCursor, runAction, tasks]);

  useEffect(() => {
    mounted.current = true;
    void loadInitial();
    return () => {
      mounted.current = false;
      activeCursors.current.clear();
      activeActions.current.clear();
    };
  }, [loadInitial]);

  return {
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
  };
}
