/**
 * @typedef {object} Task
 * @property {string} id UUIDv7 generado por el servicio.
 * @property {string} title Título de la tarea.
 * @property {string} description Descripción o cadena vacía.
 * @property {boolean} completed Estado de finalización.
 * @property {string} createdAt Fecha ISO 8601 UTC generada por el servicio.
 */

/**
 * @typedef {object} TaskPage
 * @property {Task[]} items Tareas recibidas en orden descendente.
 * @property {string | null} nextCursor Cursor opaco o null al final.
 */

export {};
