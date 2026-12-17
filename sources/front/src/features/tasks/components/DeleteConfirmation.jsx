import { useEffect, useRef } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faTriangleExclamation } from '@fortawesome/free-solid-svg-icons';

/**
 * Solicita confirmar una eliminación y permite cancelarla sin mutar datos.
 * @param {{task: object | null, onConfirm: () => Promise<void>, onCancel: () => void, actionState?: object}} props Tarea y acciones del diálogo.
 * @returns {JSX.Element | null} Diálogo modal o null cuando está cerrado.
 * @throws {void} No lanza errores.
 */
export default function DeleteConfirmation({ task, onConfirm, onCancel, actionState = {} }) {
  const cancelButtonRef = useRef(null);
  const isPending = actionState.status === 'pending';

  useEffect(() => {
    if (!task) return undefined;
    cancelButtonRef.current?.focus();
    /**
     * Cierra el diálogo al pulsar Escape si la eliminación aún no está en curso.
     * @param {KeyboardEvent} event Evento de teclado.
     * @returns {void} No devuelve valor.
     * @throws {void} No lanza errores.
     */
    function handleKeyDown(event) {
      if (event.key === 'Escape' && !isPending) onCancel();
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isPending, onCancel, task]);

  if (!task) return null;

  return (
    <div className="dialog-backdrop">
      <section
        className="confirmation-dialog"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="delete-dialog-heading"
        aria-describedby="delete-dialog-description"
        aria-busy={isPending}
      >
        <div className="dialog-icon" aria-hidden="true">
          <FontAwesomeIcon icon={faTriangleExclamation} />
        </div>
        <h2 id="delete-dialog-heading">¿Eliminar esta tarea?</h2>
        <p id="delete-dialog-description">
          Se eliminará <strong>{task.title}</strong>. Esta acción no se puede deshacer.
        </p>
        {actionState.error && <p className="form-error" role="alert">{actionState.error.message}</p>}
        <div className="dialog-actions">
          <button
            ref={cancelButtonRef}
            className="button button-secondary"
            type="button"
            disabled={isPending}
            onClick={onCancel}
          >
            Cancelar
          </button>
          <button
            className="button button-danger"
            type="button"
            disabled={isPending}
            aria-busy={isPending}
            onClick={onConfirm}
          >
            {isPending ? 'Eliminando…' : 'Eliminar tarea'}
          </button>
        </div>
      </section>
    </div>
  );
}
