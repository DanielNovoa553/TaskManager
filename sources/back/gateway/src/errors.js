'use strict';

/**
 * Envía un error con el formato común del contrato.
 * @param {import('express').Response} res Respuesta HTTP.
 * @param {number} status Código HTTP.
 * @param {string} code Código de error.
 * @param {string} message Mensaje público.
 * @returns {void} No devuelve valor.
 * @throws {Error} Si no es posible escribir la respuesta.
 */
function sendError(res, status, code, message) {
  res.status(status).json({ code, message });
}

module.exports = { sendError };
