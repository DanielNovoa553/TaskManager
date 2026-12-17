import { useEffect, useRef, useState } from 'react';

/**
 * Valida y normaliza los campos editables antes de crear una tarea.
 * @param {string} title Título ingresado.
 * @param {string} description Descripción ingresada.
 * @returns {{title: string, description?: string, errors: Record<string, string>}} Entrada y errores de campo.
 * @throws {void} No lanza errores.
 */
function validateTaskInput(title, description) {
  const normalizedTitle = title.trim();
  const normalizedDescription = description.trim();
  const errors = {};

  if (!normalizedTitle) errors.title = 'El título es obligatorio.';
  else if (normalizedTitle.length > 120) errors.title = 'El título no puede superar 120 caracteres.';
  if (normalizedDescription.length > 1000) {
    errors.description = 'La descripción no puede superar 1000 caracteres.';
  }

  return {
    title: normalizedTitle,
    ...(normalizedDescription ? { description: normalizedDescription } : {}),
    errors,
  };
}

/**
 * Recoge y valida los campos editables para crear una tarea.
 * @param {{onSubmit: Function, onCancel?: Function, actionState?: object}} props Acción de creación, cancelación y estado de progreso.
 * @returns {JSX.Element} Formulario accesible de creación.
 * @throws {Error} Si la acción de creación falla de forma inesperada.
 */
export default function TaskForm({ onSubmit, onCancel, actionState = {} }) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [validationErrors, setValidationErrors] = useState({});
  const [submitError, setSubmitError] = useState(null);
  const titleRef = useRef(null);
  const isPending = actionState.status === 'pending';

  useEffect(() => {
    titleRef.current?.focus();
  }, []);

  /**
   * Valida los campos y envía solo los datos editables al Adapter.
   * @param {import('react').FormEvent<HTMLFormElement>} event Evento del formulario.
   * @returns {Promise<void>} Limpia el formulario tras confirmar la creación.
   * @throws {Error} Si el Adapter propaga un fallo no normalizado.
   */
  async function handleSubmit(event) {
    event.preventDefault();
    if (isPending) return;

    const input = validateTaskInput(title, description);
    setValidationErrors(input.errors);
    setSubmitError(null);
    if (Object.keys(input.errors).length > 0) return;

    try {
      const created = await onSubmit({
        title: input.title,
        ...(input.description ? { description: input.description } : {}),
      });
      if (created) {
        setTitle('');
        setDescription('');
        setValidationErrors({});
      }
    } catch {
      setSubmitError('No pudimos crear la tarea. Inténtalo de nuevo.');
    }
  }

  return (
    <form className="task-form" aria-label="Nueva tarea" onSubmit={handleSubmit} aria-busy={isPending}>
      <div className="form-heading">
        <div>
          <p className="eyebrow">Nueva tarea</p>
          <h2>¿Qué necesitas hacer?</h2>
        </div>
      </div>
      <div className="form-field">
        <label htmlFor="task-title">Título</label>
        <input
          ref={titleRef}
          id="task-title"
          name="title"
          type="text"
          autoComplete="off"
          maxLength={120}
          value={title}
          aria-invalid={Boolean(validationErrors.title)}
          aria-describedby={validationErrors.title ? 'task-title-error' : 'task-title-count'}
          onChange={(event) => setTitle(event.target.value)}
        />
        {validationErrors.title
          ? <p className="field-error" id="task-title-error">{validationErrors.title}</p>
          : <p className="field-hint" id="task-title-count">{title.trim().length}/120 caracteres</p>}
      </div>
      <div className="form-field">
        <label htmlFor="task-description">Descripción <span>(opcional)</span></label>
        <textarea
          id="task-description"
          name="description"
          rows="3"
          maxLength={1000}
          value={description}
          aria-invalid={Boolean(validationErrors.description)}
          aria-describedby={validationErrors.description ? 'task-description-error' : 'task-description-count'}
          onChange={(event) => setDescription(event.target.value)}
        />
        {validationErrors.description
          ? <p className="field-error" id="task-description-error">{validationErrors.description}</p>
          : <p className="field-hint" id="task-description-count">{description.length}/1000 caracteres</p>}
      </div>
      {(actionState.error || submitError) && (
        <p className="form-error" role="alert">{actionState.error?.message || submitError}</p>
      )}
      {actionState.status === 'success' && <p className="form-success" role="status">Tarea creada.</p>}
      <div className="form-actions">
        {onCancel && (
          <button className="button button-secondary" type="button" disabled={isPending} onClick={onCancel}>
            Cancelar
          </button>
        )}
        <button className="button button-primary" type="submit" disabled={isPending} aria-busy={isPending}>
          {isPending ? 'Creando tarea…' : 'Crear tarea'}
        </button>
      </div>
    </form>
  );
}
