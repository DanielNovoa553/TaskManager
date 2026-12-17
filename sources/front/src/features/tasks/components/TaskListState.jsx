/**
 * Presenta los estados mutuamente excluyentes de la carga inicial.
 * @param {{status: string, error: Error | null, onRetry: () => void, onCreate: () => void}} props Estado y acciones de la lista.
 * @returns {JSX.Element | null} Estado visible o null cuando hay tareas.
 * @throws {void} No lanza errores.
 */
export default function TaskListState({ status, error, onRetry, onCreate }) {
  if (status === 'initial' || status === 'loading') {
    return (
      <section className="state-card" aria-busy="true">
        <div className="state-spinner" aria-hidden="true" />
        <p role="status">Cargando tus tareas…</p>
      </section>
    );
  }

  if (status === 'empty') {
    return (
      <section className="state-card empty-state" aria-labelledby="empty-heading">
        <div className="empty-illustration" aria-hidden="true">✓</div>
        <h2 id="empty-heading">Todavía no tienes tareas</h2>
        <p>Cuando agregues una, aparecerá aquí.</p>
        <button className="button button-primary" type="button" onClick={onCreate}>
          Crear tu primera tarea
        </button>
      </section>
    );
  }

  if (status === 'load-error') {
    return (
      <section className="state-card error-state" role="alert">
        <h2>No pudimos cargar tus tareas</h2>
        <p>{error?.message || 'Inténtalo de nuevo.'}</p>
        <button className="button button-primary" type="button" onClick={onRetry}>
          Reintentar
        </button>
      </section>
    );
  }

  return null;
}
