/**
 * Crea una tarea válida para pruebas del contrato.
 * @param {number} index Sufijo único usado para el identificador de prueba.
 * @param {Partial<import('../../features/tasks/taskTypes.js').Task>} overrides Campos que reemplazan los valores base.
 * @returns {import('../../features/tasks/taskTypes.js').Task} Tarea de prueba.
 * @throws {TypeError} Si index no es entero positivo.
 */
export function createTask(index, overrides = {}) {
  if (!Number.isInteger(index) || index < 1) throw new TypeError('index debe ser un entero positivo.');
  const suffix = String(index).padStart(12, '0');
  return {
    id: `0190f5c2-0000-7000-8000-${suffix}`,
    title: `Tarea ${index}`,
    description: `Descripción ${index}`,
    completed: false,
    createdAt: `2026-12-${String(16 - (index % 10)).padStart(2, '0')}T12:30:00Z`,
    ...overrides,
  };
}

/**
 * Crea una página con elementos de prueba.
 * @param {number[]} indexes Índices de las tareas incluidas.
 * @param {string | null} nextCursor Cursor siguiente opaco o null.
 * @returns {import('../../features/tasks/taskTypes.js').TaskPage} Página de prueba.
 * @throws {TypeError} Si indexes no es un arreglo.
 */
export function createTaskPage(indexes, nextCursor = null) {
  if (!Array.isArray(indexes)) throw new TypeError('indexes debe ser un arreglo.');
  return {
    items: indexes.map((index) => createTask(index)),
    nextCursor,
  };
}
