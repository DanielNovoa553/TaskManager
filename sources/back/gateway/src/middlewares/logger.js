'use strict';

const { randomUUID } = require('node:crypto');

/**
 * Registra metadatos de la petición sin registrar credenciales ni cuerpos.
 * @param {import('express').Request} req Petición HTTP.
 * @param {import('express').Response} res Respuesta HTTP.
 * @param {import('express').NextFunction} next Siguiente middleware.
 * @returns {void} No devuelve valor.
 * @throws {Error} Si falla la generación del identificador.
 */
function logger(req, res, next) {
  const started = Date.now();
  // El identificador se genera aquí para no confiar en datos del cliente.
  req.requestId = randomUUID();
  res.on('finish', () => {
    console.log(JSON.stringify({
      requestId: req.requestId, method: req.method, path: req.path,
      status: res.statusCode, durationMs: Date.now() - started,
    }));
  });
  next();
}

module.exports = { logger };
