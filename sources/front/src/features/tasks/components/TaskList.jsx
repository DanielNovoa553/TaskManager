import { useEffect, useRef } from 'react';
import TaskItem from './TaskItem.jsx';

/**
 * Renderiza las tareas y controla la carga automática/manual de páginas.
 * @param {{tasks: import('../taskTypes.js').Task[], nextCursor: string | null, paginationStatus: string, paginationError: Error | null, onLoadMore: () => void, onRetryMore: () => void, onToggle?: Function, onDelete?: Function, actions?: object}} props Página actual y acciones disponibles.
 * @returns {JSX.Element} Lista paginada con controles accesibles.
 * @throws {void} No lanza errores.
 */
export default function TaskList({
  tasks,
  nextCursor,
  paginationStatus,
  paginationError,
  onLoadMore,
  onRetryMore,
  onToggle,
  onDelete,
  actions = {},
}) {
  const sentinelRef = useRef(null);

  useEffect(() => {
    if (!sentinelRef.current || nextCursor === null || paginationStatus !== 'idle') return undefined;
    if (!('IntersectionObserver' in window)) return undefined;

    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) onLoadMore();
    }, { rootMargin: '240px 0px' });
    observer.observe(sentinelRef.current);
    return () => observer.disconnect();
  }, [nextCursor, onLoadMore, paginationStatus]);

  return (
    <section className="task-list-section" aria-label="Lista de tareas">
      <ul className="task-list">
        {tasks.map((task) => (
          <TaskItem
            key={task.id}
            task={task}
            onToggle={onToggle}
            onDelete={onDelete}
            actionState={actions[task.id]}
          />
        ))}
      </ul>
      <div className="pagination-controls" ref={sentinelRef} data-testid="task-list-sentinel">
        {paginationStatus === 'loading' && (
          <p className="pagination-status" role="status">Cargando más tareas…</p>
        )}
        {paginationStatus === 'error' && (
          <div className="pagination-error" role="alert">
            <p>{paginationError?.message || 'No pudimos cargar más tareas.'}</p>
            <button className="button button-secondary" type="button" onClick={onRetryMore}>
              Reintentar cargar más
            </button>
          </div>
        )}
        {nextCursor !== null && paginationStatus === 'idle' && (
          <button className="button button-secondary load-more-button" type="button" onClick={onLoadMore}>
            Cargar más tareas
          </button>
        )}
      </div>
    </section>
  );
}
