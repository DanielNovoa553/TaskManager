'use strict';

const { sendError } = require('../errors');

/**
 * Registra un error interno y devuelve el mensaje público del contrato.
 * @param {Error} error Error original.
 * @param {import('express').Request} req Petición HTTP.
 * @param {import('express').Response} res Respuesta HTTP.
 * @param {import('express').NextFunction} next Siguiente manejador de errores.
 * @returns {void} No devuelve valor.
 * @throws {Error} Si falla la escritura de la respuesta.
 */
function errorHandler(error, req, res, next) {
  if (error instanceof URIError && error.status === 400 && !res.headersSent) {
    return sendError(res, 400, 'VALIDATION_ERROR', 'La ruta de la solicitud no es válida.');
  }
  if (error.type === 'entity.parse.failed' && !res.headersSent) {
    return sendError(res, 400, 'VALIDATION_ERROR', 'El cuerpo de la solicitud debe ser JSON válido.');
  }
  if (error.type === 'entity.too.large' && !res.headersSent) {
    return sendError(res, 413, 'VALIDATION_ERROR', 'El cuerpo de la solicitud supera el tamaño permitido.');
  }
  console.error(JSON.stringify({ requestId: req.requestId, error: error.message, stack: error.stack }));
  if (res.headersSent) return next(error);
  return sendError(res, 500, 'INTERNAL_ERROR', 'Ocurrió un error interno inesperado.');
}

module.exports = { errorHandler };
