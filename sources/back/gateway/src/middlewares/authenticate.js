'use strict';

const { sendError } = require('../errors');

/**
 * Crea el middleware que valida el ID token y obtiene la identidad confiable.
 * @param {object} verifier Verificador con el método asíncrono verify.
 * @returns {import('express').RequestHandler} Middleware de autenticación.
 * @throws {Error} Si falla la escritura de la respuesta.
 */
function authenticate(verifier) {
  return async (req, res, next) => {
    delete req.headers['x-user-id'];
    const match = /^Bearer ([^\s]+)$/i.exec(req.get('Authorization') || '');
    if (!match) {
      return sendError(res, 401, 'UNAUTHORIZED', 'El token de Cognito es obligatorio y debe ser válido.');
    }
    let payload;
    try {
      payload = await verifier.verify(match[1]);
    } catch (error) {
      return sendError(res, 401, 'UNAUTHORIZED', 'El token de Cognito es obligatorio y debe ser válido.');
    }
    if (payload?.token_use !== 'id' || typeof payload.sub !== 'string' || !payload.sub.trim() ||
        typeof payload.exp !== 'number' || !Number.isFinite(payload.exp) || payload.exp <= Date.now() / 1000) {
      return sendError(res, 401, 'UNAUTHORIZED', 'El token de Cognito es obligatorio y debe ser válido.');
    }
    req.userId = payload.sub;
    return next();
  };
}

module.exports = { authenticate };
