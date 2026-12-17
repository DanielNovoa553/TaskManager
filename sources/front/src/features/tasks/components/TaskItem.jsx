import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faCheck, faTrashCan } from '@fortawesome/free-solid-svg-icons';
import { formatTaskDate } from '../formatTaskDate.js';

/**
 * Muestra los datos y el estado de una tarea en una fila accesible.
 * @param {{task: import('../taskTypes.js').Task, onToggle?: (task: object) => void, onDelete?: (task: object) => void, actionState?: object}} props Datos y acciones de la tarea.
 * @returns {JSX.Element} Elemento de lista con metadatos de la tarea.
 * @throws {RangeError} Si createdAt no es una fecha válida.
 */
export default function TaskItem({ task, onToggle, onDelete, actionState = {} }) {
  const isPending = actionState.status === 'pending';
  return (
    <li className={`task-card${task.completed ? ' task-card-completed' : ''}`} data-task-id={task.id}>
      <div className="task-card-content">
        <p className="task-id">ID: <span>{task.id}</span></p>
        <h3 className="task-title">
          {task.completed ? <s>{task.title}</s> : task.title}
        </h3>
        <p className="task-description">{task.description || 'Sin descripción'}</p>
        <time className="task-date" dateTime={task.createdAt}>{formatTaskDate(task.createdAt)}</time>
        {actionState.status === 'error' && <p className="inline-error" role="alert">{actionState.error.message}</p>}
        {actionState.status === 'success' && <p className="sr-only" role="status">Acción completada.</p>}
      </div>
      {(onToggle || onDelete) && (
        <div className="task-actions" aria-label={`Acciones para ${task.title}`}>
          {onToggle && (
            <button
              className="icon-button"
              type="button"
              aria-label={task.completed ? `Marcar ${task.title} como pendiente` : `Completar ${task.title}`}
              aria-busy={isPending}
              disabled={isPending}
              onClick={() => onToggle(task)}
            >
              <FontAwesomeIcon icon={faCheck} aria-hidden="true" />
            </button>
          )}
          {onDelete && (
            <button
              className="icon-button icon-button-danger"
              type="button"
              aria-label={`Eliminar ${task.title}`}
              aria-busy={isPending}
              disabled={isPending}
              onClick={() => onDelete(task)}
            >
              <FontAwesomeIcon icon={faTrashCan} aria-hidden="true" />
            </button>
          )}
          {isPending && <span className="sr-only" role="status">Procesando acción…</span>}
        </div>
      )}
    </li>
  );
}
