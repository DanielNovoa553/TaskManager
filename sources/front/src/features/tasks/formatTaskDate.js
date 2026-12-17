const monthLabels = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

/**
 * Formatea una fecha ISO usando la zona horaria local del navegador.
 * @param {string} createdAt Fecha ISO 8601 UTC de la tarea.
 * @returns {string} Fecha `dd-mmm-yy` y hora local `hh:mm`.
 * @throws {RangeError} Si la fecha no puede convertirse en una fecha válida.
 */
export function formatTaskDate(createdAt) {
  const date = new Date(createdAt);
  if (!Number.isFinite(date.getTime())) throw new RangeError('La fecha de la tarea no es válida.');

  const day = String(date.getDate()).padStart(2, '0');
  const month = monthLabels[date.getMonth()];
  const year = String(date.getFullYear()).slice(-2);
  const hour = String(date.getHours()).padStart(2, '0');
  const minute = String(date.getMinutes()).padStart(2, '0');
  return `${day}-${month}-${year} ${hour}:${minute}`;
}
